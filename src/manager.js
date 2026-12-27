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

// ── Render ──
function renderAll() {
  grid.innerHTML = "";
  getSortedWindows().forEach(win => {
    const filteredTabs = win.tabs.filter(tabMatchesSearch);
    if (filteredTabs.length === 0 && searchQuery && !aiSearchMode) return;

    const section = document.createElement("div");
    section.className = "window-section";
    if (win.id === managerWindowId) section.classList.add("current-window");
    section.dataset.windowId = win.id;

    const isCollapsed = collapsedWindows.has(win.id);
    const isCurrent = win.id === managerWindowId;
    const name = windowNames[win.id] || (isCurrent ? "Current Window" : "Window");
    const displayCount = searchQuery && !aiSearchMode ? filteredTabs.length : win.tabs.length;

    // Per-window RAM total + staleness (how long since any tab here was touched)
    const winMem = windowTotalMem(win);
    const winMemStr = formatMemory(winMem);
    const winMemBadge = winMemStr
      ? `<span class="window-mem${winMem > 500 * 1024 * 1024 ? " mem-high" : ""}" title="Total measured RAM (JS heap) for this window">${winMemStr}</span>`
      : "";
    const winRecent = windowMostRecent(win);
    const winIdle = formatIdle(winRecent);
    const winIdleOld = winRecent && (Date.now() - winRecent) > IDLE_OLD_MS;
    const winIdleBadge = winIdle
      ? `<span class="window-idle${winIdleOld ? " idle-old" : ""}" title="Longest since any tab in this window was active">idle ${winIdle}</span>`
      : "";

    // Header
    const header = document.createElement("div");
    header.className = "window-header";

    const visibleTabs = (searchQuery && !aiSearchMode) ? filteredTabs : win.tabs;
    const allSelected = visibleTabs.length > 0 && visibleTabs.every(t => selectedTabs.has(t.id));
    const someSelected = visibleTabs.some(t => selectedTabs.has(t.id));

    header.innerHTML = `
      <button class="collapse-toggle" title="${isCollapsed ? "Expand" : "Collapse"}">
        <span class="collapse-arrow ${isCollapsed ? "collapsed" : ""}">&#9660;</span>
      </button>
      <input type="checkbox" class="window-select-all" title="Select all in this window">
      <span class="window-name">${escapeHtml(name)}</span>
      ${isCurrent ? `<span class="window-current-badge">This Window</span>` : ""}
      <span class="window-tab-count">(${displayCount})</span>
      ${winMemBadge}
      ${winIdleBadge}
      <span class="window-spacer"></span>
      <div class="window-actions">
        <button class="window-action-btn primary" data-action="add-selected" title="Move currently selected tabs into this window">+ Add Selected</button>
        ${!isCurrent ? `<button class="window-action-btn" data-action="move-here" title="Move all tabs from this window into the TabView window">⇆ Move Here</button>` : ""}
        <button class="window-action-btn" data-action="group-all" title="Put all tabs in this window into a Chrome tab group">⊞ Group All</button>
        <button class="window-action-btn" data-action="pause-all" title="Unload all tabs in this window from RAM (they reload when visited)">⏸ Pause All</button>
        <button class="window-action-btn danger" data-action="close-all" title="Close every tab in this window">× Close All</button>
      </div>
    `;

    const selAll = header.querySelector(".window-select-all");
    selAll.checked = allSelected;
    selAll.indeterminate = !allSelected && someSelected;
    selAll.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleSelectAllInWindow(win.id, e.target.checked);
    });

    header.querySelector(".collapse-toggle").addEventListener("click", () => {
      if (collapsedWindows.has(win.id)) collapsedWindows.delete(win.id);
      else collapsedWindows.add(win.id);
      renderAll();
    });

    const nameEl = header.querySelector(".window-name");
    nameEl.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      const input = document.createElement("input");
      input.type = "text";
      input.className = "window-name-input";
      input.value = windowNames[win.id] || name;
      nameEl.replaceWith(input);
      input.focus();
      input.select();
      // Escape re-renders, which removes the input and fires blur. Without this
      // flag that blur would save the edit the user just cancelled.
      let cancelled = false;
      const save = () => {
        if (cancelled) return;
        const newName = input.value.trim() || name;
        windowNames[win.id] = newName;
        localStorage.setItem("tabview_windowNames", JSON.stringify(windowNames));
        renderAll();
      };
      input.addEventListener("blur", save);
      input.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") save();
        if (ev.key === "Escape") { cancelled = true; renderAll(); }
      });
    });

    header.querySelectorAll(".window-action-btn").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        handleWindowAction(btn.dataset.action, win.id);
      });
    });

    section.appendChild(header);

    if (!isCollapsed) {
      const windowGrid = document.createElement("div");
      windowGrid.className = "window-grid";
      renderWindowBody(windowGrid, visibleTabs, win.id);
      section.appendChild(windowGrid);
    }

    // Drop anywhere in this window (header, empty space, collapsed strip) to move
    // the dragged tab/group into it. Card/cluster drops stopPropagation, so this
    // only fires for drops that didn't land on a specific card or group.
    attachSectionDropHandlers(section, win.id);

    grid.appendChild(section);
  });
  renderSidebar();
}

// ── Render a window's body: walk tabs in Chrome's tab-strip order, render
//    group clusters in-place wherever a grouped tab first appears ──
function renderWindowBody(container, tabs, windowId) {
  // AI search mode: ignore Chrome tab order, sort by AI rank for clear ranked results
  if (aiSearchMode && aiSearchResults) {
    const ranked = tabs.slice().sort((a, b) => {
      const ra = aiSearchResults[a.id] ?? 999;
      const rb = aiSearchResults[b.id] ?? 999;
      return ra - rb;
    });
    ranked.forEach(tab => container.appendChild(createTabCard(tab, tab.index, windowId)));
    return;
  }

  // Sort modes (RAM / last-used): render a flat ranked list, ignoring group
  // clustering so the ordering is unambiguous top-to-bottom for closing stale tabs.
  if (sortMode !== "default") {
    sortTabsForMode(tabs).forEach(tab => container.appendChild(createTabCard(tab, tab.index, windowId)));
    return;
  }

  // Default: render in Chrome's actual tab order, with grouped runs as clusters
  const sortedTabs = tabs.slice().sort((a, b) => a.index - b.index);
  const rendered = new Set();
  for (const tab of sortedTabs) {
    if (rendered.has(tab.id)) continue;
    if (tab.groupId !== -1 && tabGroupInfo[tab.groupId]) {
      const gtabs = sortedTabs.filter(t => t.groupId === tab.groupId);
      renderGroupCluster(container, tab.groupId, gtabs, windowId);
      gtabs.forEach(t => rendered.add(t.id));
    } else {
      container.appendChild(createTabCard(tab, tab.index, windowId));
      rendered.add(tab.id);
    }
  }
}

function renderGroupCluster(container, groupId, gtabs, windowId) {
  const info = tabGroupInfo[groupId];
  const color = groupColorMap[info.color] || "#5f6368";
  const cluster = document.createElement("div");
  cluster.className = "group-cluster";
  cluster.dataset.tabCount = gtabs.length;
  cluster.style.setProperty("--group-accent", color);
  cluster.style.setProperty("--group-bg", hexToRgba(color, 0.06));
  cluster.style.setProperty("--group-border", hexToRgba(color, 0.3));

  const allGroupSelected = gtabs.every(t => selectedTabs.has(t.id));
  const someGroupSelected = gtabs.some(t => selectedTabs.has(t.id));
  const allPaused = gtabs.every(t => t.discarded);

  cluster.innerHTML = `
    <div class="group-cluster-header" title="Drag to reorder this group in the Chrome tab strip">
      <input type="checkbox" class="window-select-all" title="Select every tab in this group">
      <span class="group-cluster-name" title="${escapeHtml(info.title || "Group")}">${escapeHtml(info.title || "Group")}</span>
      <span class="group-cluster-count" title="Number of tabs in this group">${gtabs.length} tab${gtabs.length !== 1 ? "s" : ""}</span>
      <div class="group-cluster-actions">
        <button class="window-action-btn" data-action="pause-group" title="${allPaused ? "Already paused" : "Free RAM by unloading these tabs — visiting reloads them"}" ${allPaused ? "disabled" : ""}>${allPaused ? "Paused" : "⏸ Pause"}</button>
        <button class="window-action-btn" data-action="ungroup" title="Remove these tabs from the group">Ungroup</button>
        <button class="window-action-btn danger" data-action="close-group" title="Close all tabs in this group">Close Group</button>
      </div>
    </div>
    <div class="group-cluster-grid"></div>
  `;

  const groupSel = cluster.querySelector(".window-select-all");
  groupSel.checked = allGroupSelected;
  groupSel.indeterminate = !allGroupSelected && someGroupSelected;
  groupSel.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleSelectTabs(gtabs.map(t => t.id), e.target.checked);
  });

  cluster.querySelectorAll(".window-action-btn").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const action = btn.dataset.action;
      if (action === "ungroup") ungroupTabs(gtabs.map(t => t.id));
      else if (action === "close-group") closeTabIds(gtabs.map(t => t.id));
      else if (action === "pause-group") pauseTabIds(gtabs.map(t => t.id), "group");
    });
  });

  const grid = cluster.querySelector(".group-cluster-grid");
  gtabs.forEach(tab => grid.appendChild(createTabCard(tab, tab.index, windowId)));

  // Make the cluster header a drag handle; allow dropping tabs/other groups onto the cluster
  const headerEl = cluster.querySelector(".group-cluster-header");
  attachGroupDragHandlers(cluster, headerEl, groupId, gtabs, windowId);

  container.appendChild(cluster);
}

// ── Create a tab card ──
function createTabCard(tab, index, windowId) {
  const card = document.createElement("div");
  card.className = `tab-card${selectedTabs.has(tab.id) ? " selected" : ""}`;
  if (tab.discarded) card.classList.add("paused");
  if (aiCloseFlags.has(tab.id)) card.classList.add("ai-flagged-close");
  if (aiSearchMode && aiSearchResults && aiSearchResults[tab.id] !== undefined && aiSearchResults[tab.id] < 5) {
    card.classList.add("ai-rank-top");
  }
  card.draggable = true;
  card.dataset.tabId = tab.id;
  card.dataset.index = index;
  card.dataset.windowId = windowId;
  // Embed the full title and URL invisibly on the card (not just the visible/
  // truncated title). Present in the DOM for search, copy, and recovery; never shown.
  card.dataset.url = tab.url || "";
  card.dataset.title = tab.title || "";

  const preview = previews[tab.id];
  const previewAge = previewTimestamps[tab.id] ? (Date.now() - previewTimestamps[tab.id]) : null;
  const isStale = previewAge !== null && previewAge > 30 * 60 * 1000; // 30 min
  const previewHtml = preview
    ? `<img src="${escapeHtml(preview)}" alt="Preview">${isStale ? `<span class="preview-stale-tag">stale</span>` : ""}`
    : `<div class="placeholder">
         ${tab.favIconUrl ? `<img src="${escapeHtml(tab.favIconUrl)}" alt="">` : ""}
         <span>Capturing...</span>
       </div>`;

  const memText = formatMemory(tabMemory[tab.id]);
  const memHigh = (tabMemory[tab.id] || 0) > 100 * 1024 * 1024;

  // Highlight search matches in title
  const titleText = tab.title || "Untitled";
  const displayTitle = searchQuery && !aiSearchMode
    ? highlightMatch(titleText, searchQuery)
    : escapeHtml(titleText);

  const rankBadge = aiSearchMode && aiSearchResults && aiSearchResults[tab.id] !== undefined
    ? `<span class="ai-rank-badge">#${aiSearchResults[tab.id] + 1}</span>`
    : "";

  const pausedBadge = tab.discarded ? `<span class="paused-badge" title="Paused — unloaded from RAM. Click to reload.">⏸ Paused</span>` : "";

  // Idle badge: how long since this tab was last active (turns red once stale)
  const idleText = formatIdle(tab.lastAccessed);
  const idleOld = tab.lastAccessed && (Date.now() - tab.lastAccessed) > IDLE_OLD_MS;
  const idleBadge = idleText
    ? `<span class="idle-badge${idleOld ? " idle-old" : ""}" title="Last active ${idleText} ago">${idleText}</span>`
    : "";

  card.innerHTML = `
    <input type="checkbox" class="tab-checkbox" title="Select this tab (Shift+click anywhere on the card also works)" ${selectedTabs.has(tab.id) ? "checked" : ""}>
    <span class="index-badge" title="Tab position in the window">${index + 1}</span>
    <button class="close-btn" title="Close this tab">&times;</button>
    <div class="preview" title="Click to switch to this tab">${previewHtml}</div>
    ${rankBadge}
    ${pausedBadge}
    ${idleBadge}
    <div class="info">
      ${tab.favIconUrl ? `<img class="favicon" src="${escapeHtml(tab.favIconUrl)}" alt="">` : ""}
      <span class="title" title="${escapeHtml(tab.url || "")}">${displayTitle}</span>
      <span class="ram-badge${memHigh ? " ram-high" : ""}">${memText}</span>
    </div>
  `;

  // Shift+click anywhere on the card toggles selection (catches before title/preview handlers)
  card.addEventListener("click", (e) => {
    if (!e.shiftKey) return;
    if (e.target.closest(".tab-checkbox") || e.target.closest(".close-btn")) return;
    e.preventDefault();
    e.stopPropagation();
    toggleSelect(tab.id);
  }, true);

  card.querySelector(".tab-checkbox").addEventListener("change", (e) => {
    e.stopPropagation();
    toggleSelect(tab.id);
  });

  card.querySelector(".title").addEventListener("click", (e) => {
    e.stopPropagation();
    chrome.tabs.update(tab.id, { active: true });
    chrome.windows.update(windowId, { focused: true });
  });

  card.querySelector(".close-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    closeTab(tab.id, card);
  });

  card.querySelector(".preview").addEventListener("click", () => {
    chrome.tabs.update(tab.id, { active: true });
    chrome.windows.update(windowId, { focused: true });
  });

  // Hover summary
  let hoverTimer;
  card.addEventListener("mouseenter", (e) => {
    if (!hasApiKey) return;
    hoverTimer = setTimeout(() => showHoverSummary(tab, card), 600);
  });
  card.addEventListener("mouseleave", () => {
    clearTimeout(hoverTimer);
    hideHoverSummary();
  });
  card.addEventListener("mousemove", (e) => {
    if (!hoverTooltip.classList.contains("hidden")) {
      positionTooltip(e);
    }
  });

  card.addEventListener("dragstart", onDragStart);
  card.addEventListener("dragend", onDragEnd);
  card.addEventListener("dragover", onDragOver);
  card.addEventListener("dragenter", onDragEnter);
  card.addEventListener("dragleave", onDragLeave);
  card.addEventListener("drop", onDrop);

  return card;
}

function highlightMatch(text, query) {
  const escaped = escapeHtml(text);
  const escapedQuery = escapeHtml(query);
  const regex = new RegExp(`(${escapedQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi");
  return escaped.replace(regex, `<mark>$1</mark>`);
}

function hexToRgba(hex, alpha) {
  const h = hex.replace("#", "");
  const r = parseInt(h.substring(0, 2), 16);
  const g = parseInt(h.substring(2, 4), 16);
  const b = parseInt(h.substring(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// ── Selection ──
function toggleSelect(tabId) {
  if (selectedTabs.has(tabId)) selectedTabs.delete(tabId);
  else selectedTabs.add(tabId);
  renderAll();
  updateActionBar();
}

function toggleSelectTabs(tabIds, checked) {
  for (const id of tabIds) {
    if (checked) selectedTabs.add(id);
    else selectedTabs.delete(id);
  }
  renderAll();
  updateActionBar();
}

function toggleSelectAllInWindow(windowId, checked) {
  const win = allWindows.find(w => w.id === windowId);
  if (!win) return;
  toggleSelectTabs(win.tabs.map(t => t.id), checked);
}

function updateActionBar() {
  const count = selectedTabs.size;
  if (count === 0) {
    actionBar.classList.add("hidden");
  } else {
    actionBar.classList.remove("hidden");
    selectedCountEl.textContent = `${count} selected`;
  }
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
