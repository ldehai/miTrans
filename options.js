const SHORTCUTS_URL = "chrome://extensions/shortcuts";
const COMMAND_NAME = "translate-page";

const shortcutText = document.querySelector("#shortcut");
const openShortcutsButton = document.querySelector("#open-shortcuts");

chrome.commands.getAll((commands) => {
  const command = commands.find((item) => item.name === COMMAND_NAME);
  shortcutText.textContent = command?.shortcut
    ? `当前快捷键：${command.shortcut}`
    : "当前未设置快捷键";
});

openShortcutsButton.addEventListener("click", () => {
  chrome.tabs.create({ url: SHORTCUTS_URL });
});
