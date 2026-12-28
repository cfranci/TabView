// Background service worker: entry point. Registers the toolbar button and the message router,
// and loads the feature files with importScripts (they share this global scope).
// Feature files: background-providers.js, background-sessions.js, background-capture.js, background-ai.js.

// ── Auto-save interval (minutes) ──
const AUTOSAVE_INTERVAL = 2;
const MAX_AUTOSAVES = 10;

// ── AI models / endpoints ──
const AI_MODEL = "claude-haiku-4-5-20251001";
const AI_API_URL = "https://api.anthropic.com/v1/messages";
const OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions";

importScripts("background-providers.js", "background-sessions.js", "background-capture.js", "background-ai.js");

chrome.action.onClicked.addListener(async (tab) => {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  const existing = tabs.find(t => t.url && t.url.startsWith(chrome.runtime.getURL("manager.html")));
  if (existing) {
    chrome.tabs.update(existing.id, { active: true });
    return;
  }
  chrome.tabs.create({ url: "manager.html" });
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "captureTab") {
    captureTabViaDebugger(msg.tabId).then(sendResponse);
    return true;
  }
  if (msg.type === "captureAllTabs") {
    captureAllTabs(msg.tabIds).then(sendResponse);
    return true;
  }
  if (msg.type === "getTabsMemory") {
    getTabsMemory(msg.tabIds).then(sendResponse);
    return true;
  }
  if (msg.type === "saveSession") {
    saveSession(msg.name).then(sendResponse);
    return true;
  }
  if (msg.type === "getSessions") {
    getSessions().then(sendResponse);
    return true;
  }
  if (msg.type === "deleteSession") {
    deleteSession(msg.id).then(sendResponse);
    return true;
  }
  if (msg.type === "restoreSession") {
    restoreSession(msg.id).then(sendResponse);
    return true;
  }
  if (msg.type === "getAutoSaves") {
    getAutoSaves().then(sendResponse);
    return true;
  }
  if (msg.type === "restoreAutoSave") {
    restoreAutoSave(msg.id).then(sendResponse);
    return true;
  }
  if (msg.type === "aiAutoGroup") {
    aiAutoGroup(msg.tabs).then(sendResponse);
    return true;
  }
  if (msg.type === "aiSuggestCloses") {
    aiSuggestCloses(msg.tabs).then(sendResponse);
    return true;
  }
  if (msg.type === "aiTabSummary") {
    aiTabSummary(msg.tab).then(sendResponse);
    return true;
  }
  if (msg.type === "aiSearch") {
    aiSearch(msg.query, msg.tabs).then(sendResponse);
    return true;
  }
  if (msg.type === "getPromptDefaults") {
    sendResponse(DEFAULT_PROMPTS);
    return false;
  }
  if (msg.type === "getOpenrouterModels") {
    fetchOpenrouterModels().then(sendResponse);
    return true;
  }
  if (msg.type === "getOllamaModels") {
    fetchOllamaModels(msg.host).then(sendResponse);
    return true;
  }
});
