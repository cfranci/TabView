// ── Elements ──
const grid = document.getElementById("grid");
const tabCountEl = document.getElementById("tabCount");
const captureBtn = document.getElementById("captureAll");
const mergeBtn = document.getElementById("mergeWindows");
const toastEl = document.getElementById("toast");
const actionBar = document.getElementById("actionBar");
const selectedCountEl = document.getElementById("selectedCount");
const searchInput = document.getElementById("searchInput");
const aiSearchToggle = document.getElementById("aiSearchToggle");
const sessionsPanel = document.getElementById("sessionsPanel");
const toggleSessionsBtn = document.getElementById("toggleSessions");
const saveSessionBtn = document.getElementById("saveSession");
const settingsPanel = document.getElementById("settingsPanel");
const openSettingsBtn = document.getElementById("openSettings");
const apiKeyInput = document.getElementById("apiKeyInput");
const saveApiKeyBtn = document.getElementById("saveApiKey");
const clearApiKeyBtn = document.getElementById("clearApiKey");
const sessionOnlyKeys = document.getElementById("sessionOnlyKeys");
const clearAllKeysBtn = document.getElementById("clearAllKeys");
const keyStorageStatus = document.getElementById("keyStorageStatus");
const apiKeyStatus = document.getElementById("apiKeyStatus");
const providerSelect = document.getElementById("providerSelect");
const anthropicSettings = document.getElementById("anthropicSettings");
const openrouterSettings = document.getElementById("openrouterSettings");
const openrouterKeyInput = document.getElementById("openrouterKeyInput");
const saveOpenrouterKeyBtn = document.getElementById("saveOpenrouterKey");
const clearOpenrouterKeyBtn = document.getElementById("clearOpenrouterKey");
const openrouterModelSelect = document.getElementById("openrouterModelSelect");
const refreshModelsBtn = document.getElementById("refreshModels");
const openrouterStatus = document.getElementById("openrouterStatus");
const localSettings = document.getElementById("localSettings");
const localModelSelect = document.getElementById("localModelSelect");
const refreshLocalModelsBtn = document.getElementById("refreshLocalModels");
const localStatus = document.getElementById("localStatus");
const localHostInput = document.getElementById("localHostInput");
const localKeyInput = document.getElementById("localKeyInput");
const localPreset = document.getElementById("localPreset");
const connectLocalBtn = document.getElementById("connectLocal");
const DEFAULT_LOCAL_HOST = "http://localhost:11434";
const promptSelect = document.getElementById("promptSelect");
const promptText = document.getElementById("promptText");
const savePromptBtn = document.getElementById("savePrompt");
const resetPromptBtn = document.getElementById("resetPrompt");
const promptStatus = document.getElementById("promptStatus");
const autoRefreshInput = document.getElementById("autoRefreshMinutes");
const saveAutoRefreshBtn = document.getElementById("saveAutoRefresh");
const aiAutoGroupBtn = document.getElementById("aiAutoGroup");
const aiSuggestClosesBtn = document.getElementById("aiSuggestCloses");
const aiModal = document.getElementById("aiModal");
const aiModalTitle = document.getElementById("aiModalTitle");
const aiModalBody = document.getElementById("aiModalBody");
const aiModalFooter = document.getElementById("aiModalFooter");
const aiModalClose = document.getElementById("aiModalClose");
const aiLoading = document.getElementById("aiLoading");
const aiLoadingText = document.getElementById("aiLoadingText");
const hoverTooltip = document.getElementById("hoverTooltip");

// ── State ──
let allWindows = [];
let managerTabId = null;
let managerWindowId = null;
let previews = {};
let previewTimestamps = {};
let selectedTabs = new Set();
let tabMemory = {};
let collapsedWindows = new Set();
let windowNames = {};
let tabGroupInfo = {};
let searchQuery = "";
let aiSearchMode = false;
let aiSearchResults = null; // { tabId: rank }
let aiCloseFlags = new Set();
let summaryCache = {}; // tabId -> string
let summaryInflight = new Set();
let hasApiKey = false;        // active provider is configured (gates AI features)
let aiProvider = "anthropic";
let hasOpenrouterKey = false;
let hasLocalModel = false;
let autoRefreshMinutes = 5;
let promptDefaults = {};   // key -> default guidance, fetched from background
let promptOverrides = {};  // key -> user override (only set keys present)
let lastFocusTimestamp = Date.now();

// ── Load saved prefs ──
try {
  const saved = localStorage.getItem("tabview_windowNames");
  if (saved) windowNames = JSON.parse(saved);
} catch (_) {}

// Card size preference
const CARD_SIZES = { small: 240, medium: 320, large: 440 };
let cardSize = localStorage.getItem("tabview_cardSize") || "medium";
if (!CARD_SIZES[cardSize]) cardSize = "medium";
function applyCardSize(size) {
  cardSize = size;
  document.documentElement.style.setProperty("--card-min", CARD_SIZES[size] + "px");
  document.querySelectorAll(".size-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.size === size);
  });
  localStorage.setItem("tabview_cardSize", size);
}
applyCardSize(cardSize);
document.querySelectorAll(".size-btn").forEach(b => {
  b.addEventListener("click", () => applyCardSize(b.dataset.size));
});

// Sort preference: "default" (Chrome order, groups kept) | "ram" | "lastused" | "lastused-new"
const sortSelect = document.getElementById("sortSelect");
let sortMode = localStorage.getItem("tabview_sortMode") || "default";
if (sortSelect) {
  if (!["default", "ram", "lastused", "lastused-new"].includes(sortMode)) sortMode = "default";
  sortSelect.value = sortMode;
  sortSelect.classList.toggle("active", sortMode !== "default");
  sortSelect.addEventListener("change", () => {
    sortMode = sortSelect.value;
    localStorage.setItem("tabview_sortMode", sortMode);
    sortSelect.classList.toggle("active", sortMode !== "default");
    renderAll();
  });
}

// ── API key storage ──
// Keys live in chrome.storage.local (persistent) or, if the user opts in, in
// chrome.storage.session (memory only, gone when the browser closes). Both are
// readable only from TabView's own pages, never from web pages. Reads merge the
// two; a write goes to the chosen area and removes the key from the other.
const KEY_NAMES = ["tabview_api_key", "tabview_openrouter_key", "tabview_local_key"];
const SESSION_ONLY_PREF = "tabview_keys_session_only";

async function readKeys() {
  const [persisted, session] = await Promise.all([
    chrome.storage.local.get(KEY_NAMES),
    chrome.storage.session.get(KEY_NAMES),
  ]);
  return { ...persisted, ...session };
}

async function keysSessionOnly() {
  return !!(await chrome.storage.local.get(SESSION_ONLY_PREF))[SESSION_ONLY_PREF];
}

async function saveKeys(values) {
  const sessionOnly = await keysSessionOnly();
  const [keep, drop] = sessionOnly ? [chrome.storage.session, chrome.storage.local]
                                   : [chrome.storage.local, chrome.storage.session];
  await keep.set(values);
  await drop.remove(Object.keys(values));
}

async function removeKeys(names) {
  await Promise.all([chrome.storage.local.remove(names), chrome.storage.session.remove(names)]);
}

// ── Load all windows ──
async function loadAllWindows() {
  const windows = await chrome.windows.getAll({ populate: true });
  allWindows = windows.map(win => ({
    id: win.id,
    tabs: win.tabs.filter(t => t.id !== managerTabId),
  })).filter(win => win.tabs.length > 0);

  await loadTabGroupInfo();
  updateTabCount();
  renderAll();
}

async function loadTabGroupInfo() {
  tabGroupInfo = {};
  try {
    const groups = await chrome.tabGroups.query({});
    for (const group of groups) {
      tabGroupInfo[group.id] = { title: group.title, color: group.color };
    }
  } catch (_) {}
}

function updateTabCount() {
  const totalTabs = allWindows.reduce((sum, w) => sum + w.tabs.length, 0);
  const totalMem = Object.values(tabMemory).reduce((sum, m) => sum + m, 0);
  const memStr = totalMem ? ` | ${formatMemory(totalMem)}` : "";
  tabCountEl.textContent = `${totalTabs} tabs across ${allWindows.length} window${allWindows.length !== 1 ? "s" : ""}${memStr}`;
}

// ── Memory ──
function formatMemory(bytes) {
  if (!bytes) return "";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${Math.round(mb)} MB`;
}

// ── Sort / staleness helpers ──
const IDLE_OLD_MS = 3 * 24 * 60 * 60 * 1000; // 3 days = "stale"

// Compact idle string from a lastAccessed timestamp: "now", "5m", "3h", "2d", "3w", "2mo"
function formatIdle(ts) {
  if (!ts) return "";
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 90) return "now";
  const m = s / 60;
  if (m < 60) return `${Math.round(m)}m`;
  const h = m / 60;
  if (h < 24) return `${Math.round(h)}h`;
  const d = h / 24;
  if (d < 7) return `${Math.round(d)}d`;
  const w = d / 7;
  if (w < 5) return `${Math.round(w)}w`;
  return `${Math.round(d / 30)}mo`;
}

function windowTotalMem(win) {
  return win.tabs.reduce((sum, t) => sum + (tabMemory[t.id] || 0), 0);
}
// Most recent activity in a window (max lastAccessed) — used to rank windows by staleness
function windowMostRecent(win) {
  return win.tabs.reduce((max, t) => Math.max(max, t.lastAccessed || 0), 0);
}

// Windows in display order for the current sort mode (does not mutate allWindows)
function getSortedWindows() {
  const wins = allWindows.slice();
  if (sortMode === "ram") {
    wins.sort((a, b) => windowTotalMem(b) - windowTotalMem(a));
  } else if (sortMode === "lastused") {
    wins.sort((a, b) => windowMostRecent(a) - windowMostRecent(b)); // stalest window first
  } else if (sortMode === "lastused-new") {
    wins.sort((a, b) => windowMostRecent(b) - windowMostRecent(a));
  }
  return wins;
}

// Tabs sorted for a flat (non-default) sort mode
function sortTabsForMode(tabs) {
  const t = tabs.slice();
  if (sortMode === "ram") {
    t.sort((a, b) => (tabMemory[b.id] || 0) - (tabMemory[a.id] || 0));
  } else if (sortMode === "lastused") {
    t.sort((a, b) => (a.lastAccessed || 0) - (b.lastAccessed || 0)); // oldest first
  } else if (sortMode === "lastused-new") {
    t.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  }
  return t;
}

// ── Group color map ──
const groupColorMap = {
  grey: "#5f6368",
  blue: "#5b8def",
  red: "#e53935",
  yellow: "#f9ab00",
  green: "#34a853",
  pink: "#e91e8a",
  purple: "#a142f4",
  cyan: "#24c1e0",
  orange: "#e8a040",
};
const groupColorList = ["blue", "red", "yellow", "green", "pink", "purple", "cyan", "orange"];

// ── Search ──
searchInput.addEventListener("input", (e) => {
  searchQuery = e.target.value.trim();
  if (!aiSearchMode) renderAll();
});

searchInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && aiSearchMode && searchQuery) {
    runAiSearch();
  }
});

aiSearchToggle.addEventListener("click", () => {
  if (!hasApiKey) {
    toast("Set an API key in Settings first");
    settingsPanel.classList.remove("hidden");
    return;
  }
  aiSearchMode = !aiSearchMode;
  aiSearchToggle.classList.toggle("active", aiSearchMode);
  searchInput.classList.toggle("ai-mode", aiSearchMode);
  searchInput.placeholder = aiSearchMode
    ? "Describe what you're looking for (Enter to search)..."
    : "Search tabs by title or URL...";
  aiSearchResults = null;
  renderAll();
});

// Shift-held: reveal all checkboxes and enable shift-click-anywhere selection
document.addEventListener("keydown", (e) => {
  if (e.key === "Shift") document.body.classList.add("shift-held");
});
document.addEventListener("keyup", (e) => {
  if (e.key === "Shift") document.body.classList.remove("shift-held");
});
window.addEventListener("blur", () => document.body.classList.remove("shift-held"));

// OS detection so shortcut hints show the right modifier (Chrome exposes this).
const IS_MAC = (navigator.userAgentData?.platform || navigator.platform || "").toLowerCase().includes("mac");
const MOD_LABEL = IS_MAC ? "⌘" : "Ctrl+";
captureBtn.title = `Re-capture a fresh screenshot of every tab (${MOD_LABEL}R)`;

// Cmd+R (mac) / Ctrl+R (Windows) refreshes captures instead of reloading the page.
document.addEventListener("keydown", (e) => {
  const mod = IS_MAC ? e.metaKey : e.ctrlKey;
  if (mod && !e.shiftKey && (e.key === "r" || e.key === "R")) {
    e.preventDefault();
    if (!captureBtn.disabled) captureAllPreviews();
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "/" && document.activeElement !== searchInput) {
    e.preventDefault();
    searchInput.focus();
  }
  if (e.key === "Escape") {
    if (document.activeElement === searchInput) {
      searchInput.value = "";
      searchQuery = "";
      aiSearchResults = null;
      searchInput.blur();
      renderAll();
    } else if (!aiModal.classList.contains("hidden")) {
      closeAiModal();
    } else if (!helpModal.classList.contains("hidden")) {
      closeHelp();
    } else if (!settingsPanel.classList.contains("hidden")) {
      settingsPanel.classList.add("hidden");
    }
  }
});

function tabMatchesSearch(tab) {
  if (!searchQuery || aiSearchMode) return true;
  const q = searchQuery.toLowerCase();
  const title = (tab.title || "").toLowerCase();
  const url = (tab.url || "").toLowerCase();
  return title.includes(q) || url.includes(q);
}

// ── Capture previews ──
async function captureAllPreviews(opts = {}) {
  captureBtn.disabled = true;
  captureBtn.textContent = "Capturing...";
  if (!opts.silent) grid.classList.add("capturing"); // blur + shimmer while loading

  try {
    const allTabs = allWindows.flatMap(w => w.tabs);
    let tabIds;
    if (opts.staleOnly) {
      const cutoff = Date.now() - 30 * 60 * 1000;
      tabIds = allTabs
        .filter(t => !previews[t.id] || !previewTimestamps[t.id] || previewTimestamps[t.id] < cutoff)
        .map(t => t.id);
    } else {
      tabIds = allTabs.map(t => t.id);
    }

    if (tabIds.length === 0) return;

    let results;
    try {
      results = await chrome.runtime.sendMessage({ type: "captureAllTabs", tabIds });
    } catch (e) {
      if (!opts.silent) toast("Capture failed: " + e.message);
      return;
    }

    if (!results) {
      if (!opts.silent) toast("Capture failed");
      return;
    }

    let captured = 0, skipped = 0, failed = 0;
    for (const [tabId, result] of Object.entries(results)) {
      if (result.success) {
        previews[tabId] = result.dataUrl;
        previewTimestamps[tabId] = Date.now();
        captured++;
      } else if (result.skipped) {
        skipped++;
      } else {
        failed++;
      }
      if (result.jsHeapUsed) tabMemory[tabId] = result.jsHeapUsed;
    }
    updateTabCount();
    renderAll();

    if (!opts.silent) {
      let msg = `Captured ${captured} preview${captured !== 1 ? "s" : ""}`;
      const extras = [];
      if (skipped) extras.push(`${skipped} skipped`);
      if (failed) extras.push(`${failed} failed`);
      if (extras.length) msg += ` (${extras.join(", ")})`;
      toast(msg);
    }
  } finally {
    captureBtn.textContent = "↻ Refresh All Captures";
    captureBtn.disabled = false;
    grid.classList.remove("capturing");
  }
}

// ── Auto-refresh on focus ──
function setupAutoRefresh() {
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState === "visible") {
      const awayMin = (Date.now() - lastFocusTimestamp) / 60000;
      if (autoRefreshMinutes > 0 && awayMin >= autoRefreshMinutes) {
        await loadAllWindows();
        captureAllPreviews({ staleOnly: false, silent: true })
          .then(() => toast(`Auto-refreshed (was away ${Math.round(awayMin)} min)`));
      }
      lastFocusTimestamp = Date.now();
    } else {
      lastFocusTimestamp = Date.now();
    }
  });
  window.addEventListener("focus", () => { lastFocusTimestamp = Date.now(); });
}

// ── Helpers ──
function escapeHtml(str) {
  const d = document.createElement("div");
  d.textContent = str == null ? "" : str;
  // textContent->innerHTML escapes < > & only; also escape quotes so the
  // result is safe inside quoted HTML attributes (title="", src="", value="").
  return d.innerHTML.replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove("hidden");
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toastEl.classList.add("hidden"), 2200);
}

// ── Tab events ──
chrome.tabs.onRemoved.addListener((tabId) => {
  if (tabId !== managerTabId) {
    delete previews[tabId];
    delete tabMemory[tabId];
    selectedTabs.delete(tabId);
    updateActionBar();
    loadAllWindows();
  }
});
chrome.tabs.onCreated.addListener(() => loadAllWindows());
chrome.tabs.onMoved.addListener(() => { if (!bulkMoving) loadAllWindows(); });
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  // A card first drawn with an empty URL (e.g. a new blank tab) must pick up its
  // real URL, or features that read it (Cleanup's empty-tab check) see it as unknown.
  if (changeInfo.url) {
    const card = document.querySelector(`.tab-card[data-tab-id="${tabId}"]`);
    if (card && !card.dataset.url) { loadAllWindows(); return; }
  }
  if (changeInfo.groupId !== undefined || changeInfo.title || changeInfo.discarded !== undefined) {
    loadAllWindows();
  }
});
