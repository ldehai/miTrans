(() => {
  if (window.__mitransContentLoaded) {
    return;
  }
  window.__mitransContentLoaded = true;

  const MESSAGE_RUN = "mitrans:run";
  const MESSAGE_TRANSLATE = "mitrans:translate";
  const SKIP_TAGS = new Set([
    "SCRIPT",
    "STYLE",
    "NOSCRIPT",
    "TEXTAREA",
    "INPUT",
    "CODE",
    "PRE"
  ]);

  const translatedNodes = new Set();
  const originalText = new WeakMap();

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || message.type !== MESSAGE_RUN) {
      return;
    }

    translatePage(message.options)
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));

    return true;
  });

  async function translatePage(options) {
    if (translatedNodes.size) {
      restorePage();
      return;
    }

    const targetLang = options?.targetLang || "zh-CN";
    const onlyVisible = options?.onlyVisible !== false;
    const textNodes = collectTextNodes(document.body, onlyVisible);
    const shortNodes = [];
    const longNodes = [];

    for (const node of textNodes) {
      const text = node.nodeValue.trim();
      if (text.length > 900) {
        longNodes.push(node);
      } else {
        shortNodes.push(node);
      }
    }

    for (const batch of createBatches(shortNodes)) {
      const translations = await translateTexts(batch.texts, targetLang);
      applyTranslations(batch.nodes, translations);
    }

    for (const node of longNodes) {
      const text = node.nodeValue.trim();
      const pieces = splitText(text, 900);
      const translations = await translateTexts(pieces, targetLang);
      applyTranslations([node], [translations.join("")]);
    }
  }

  function collectTextNodes(root, onlyVisible) {
    const nodes = [];
    if (!root) {
      return nodes;
    }

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => {
        if (!node.nodeValue || !node.nodeValue.trim()) {
          return NodeFilter.FILTER_REJECT;
        }
        const parent = node.parentElement;
        if (!parent || SKIP_TAGS.has(parent.tagName)) {
          return NodeFilter.FILTER_REJECT;
        }
        if (translatedNodes.has(node)) {
          return NodeFilter.FILTER_REJECT;
        }
        if (onlyVisible && !isVisible(parent)) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    let current = walker.nextNode();
    while (current) {
      nodes.push(current);
      current = walker.nextNode();
    }

    return nodes;
  }

  function createBatches(nodes) {
    const batches = [];
    let currentNodes = [];
    let currentTexts = [];
    let totalLength = 0;

    for (const node of nodes) {
      const text = node.nodeValue.trim();
      const length = text.length;
      if (currentTexts.length >= 30 || totalLength + length > 3000) {
        batches.push({ nodes: currentNodes, texts: currentTexts });
        currentNodes = [];
        currentTexts = [];
        totalLength = 0;
      }

      currentNodes.push(node);
      currentTexts.push(text);
      totalLength += length;
    }

    if (currentTexts.length) {
      batches.push({ nodes: currentNodes, texts: currentTexts });
    }

    return batches;
  }

  async function translateTexts(texts, targetLang) {
    if (!texts.length) {
      return [];
    }

    return sendMessage({
      type: MESSAGE_TRANSLATE,
      texts,
      targetLang
    });
  }

  function applyTranslations(nodes, translations) {
    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      const translated = translations[i];
      if (!translated) {
        continue;
      }

      if (!originalText.has(node)) {
        originalText.set(node, node.nodeValue);
      }
      node.nodeValue = translated;
      translatedNodes.add(node);
    }
  }

  function restorePage() {
    for (const node of translatedNodes) {
      if (originalText.has(node)) {
        node.nodeValue = originalText.get(node);
      }
    }
    translatedNodes.clear();
  }

  function sendMessage(message) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (!response || !response.ok) {
          reject(new Error(response?.error || "Translation failed"));
          return;
        }
        resolve(response.translations || []);
      });
    });
  }

  function isVisible(element) {
    const style = window.getComputedStyle(element);
    if (style.visibility === "hidden" || style.display === "none" || style.opacity === "0") {
      return false;
    }

    const rects = element.getClientRects();
    if (!rects.length) {
      return false;
    }

    const rect = rects[0];
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;

    return rect.bottom > 0 && rect.right > 0 && rect.top < viewportHeight && rect.left < viewportWidth;
  }

  function splitText(text, maxLength) {
    if (text.length <= maxLength) {
      return [text];
    }

    const parts = [];
    let current = "";
    const tokens = text.split(/(\s+)/);

    for (const token of tokens) {
      if ((current + token).length > maxLength) {
        if (current) {
          parts.push(current);
          current = "";
        }
      }
      current += token;
    }

    if (current) {
      parts.push(current);
    }

    return parts;
  }
})();
