const TARGET_LANG = "zh-CN";
const MESSAGE_RUN = "mitrans:run";
const MESSAGE_TRANSLATE = "mitrans:translate";

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) {
    return;
  }
  await runWithBadge(tab.id);
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "translate-page") {
    return;
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) {
    return;
  }
  await runWithBadge(tab.id);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== MESSAGE_TRANSLATE) {
    return;
  }

  const texts = Array.isArray(message.texts) ? message.texts : [];
  const targetLang = message.targetLang || TARGET_LANG;

  translateTexts(texts, targetLang)
    .then((translations) => {
      sendResponse({ ok: true, translations });
    })
    .catch((error) => {
      sendResponse({ ok: false, error: error.message });
    });

  return true;
});

async function runWithBadge(tabId) {
  await setBadge(tabId, "...", "#2563eb");

  try {
    const result = await sendToAllFrames(tabId);
    await setBadge(tabId, result.sent ? "OK" : "ERR", result.sent ? "#16a34a" : "#dc2626");
    setTimeout(() => setBadge(tabId, "", "#2563eb"), 1500);
  } catch (error) {
    console.error("MiTrans failed:", error);
    await setBadge(tabId, "ERR", "#dc2626");
    setTimeout(() => setBadge(tabId, "", "#2563eb"), 2500);
  }
}

async function sendToAllFrames(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    files: ["content.js"]
  });

  const frames = await chrome.webNavigation.getAllFrames({ tabId }).catch(() => []);
  const options = {
    targetLang: TARGET_LANG,
    onlyVisible: false
  };
  const targetFrames = frames.length ? frames : [{ frameId: 0 }];
  const responses = [];

  await Promise.all(
    targetFrames.map((frame) =>
      chrome.tabs
        .sendMessage(tabId, { type: MESSAGE_RUN, options }, { frameId: frame.frameId })
        .then((response) => {
          responses.push(response);
        })
        .catch((error) => {
          console.warn(`MiTrans could not reach frame ${frame.frameId}:`, error.message);
        })
    )
  );

  return {
    sent: responses.some((response) => response?.ok),
    responses
  };
}

async function translateTexts(texts, targetLang) {
  if (!texts.length) {
    return [];
  }

  return Promise.all(texts.map((text) => translateText(text, targetLang)));
}

async function translateText(text, targetLang) {
  const url = new URL("https://translate.googleapis.com/translate_a/single");
  url.searchParams.set("client", "gtx");
  url.searchParams.set("sl", "auto");
  url.searchParams.set("tl", targetLang);
  url.searchParams.set("dt", "t");
  url.searchParams.set("q", text);

  const response = await fetch(url.toString());
  if (!response.ok) {
    throw new Error(`Translation request failed (${response.status})`);
  }

  const data = await response.json();
  const segments = Array.isArray(data[0]) ? data[0] : [];

  return segments
    .map((segment) => (Array.isArray(segment) ? segment[0] : ""))
    .join("");
}

async function setBadge(tabId, text, color) {
  await chrome.action.setBadgeText({ tabId, text }).catch(() => null);
  await chrome.action.setBadgeBackgroundColor({ tabId, color }).catch(() => null);
}
