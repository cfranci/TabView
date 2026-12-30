// Organize, rule-based cleanup, and the URL sidebar. Split out of manager.js; loaded after it by manager.html (shares its globals).

// ── Organize (no AI): reorder tabs so related ones sit next to each other ──
const organizeSelect = document.getElementById("organizeSelect");
const quickSuggestClosesBtn = document.getElementById("quickSuggestCloses");
const orderRulesInput = document.getElementById("orderRulesText");
const ORGANIZE_LABELS = { smart: "type and site", account: "logged-in account", project: "project" };
let orderRulesText = TabOrganize.DEFAULT_RULES_TEXT;
let lastOrganizeSnapshot = null; // [{ windowId, units }] as they were before the last organize
let bulkMoving = false;

chrome.storage.local.get("tabview_order_rules").then(data => {
  if (typeof data.tabview_order_rules === "string") orderRulesText = data.tabview_order_rules;
  orderRulesInput.value = orderRulesText;
});

// A window's unpinned tabs as movable units, in tab-strip order: a loose tab,
// or a whole Chrome tab group (moved as one so it never gets split).
function windowUnits(tabs) {
  const units = [];
  const seenGroups = new Set();
  for (const tab of tabs.slice().sort((a, b) => a.index - b.index)) {
    if (tab.pinned) continue;
    if (tab.groupId !== -1) {
      if (!seenGroups.has(tab.groupId)) {
        seenGroups.add(tab.groupId);
        units.push({ groupId: tab.groupId });
      }
    } else {
      units.push({ tabId: tab.id });
    }
  }
  return units;
}

const sameUnits = (a, b) => a.length === b.length &&
  a.every((u, i) => u.tabId === b[i].tabId && u.groupId === b[i].groupId);

// Rebuild a window's order by sending each unit to the end in turn. Appending
// never drops a tab into the middle of a group, so groups stay intact.
async function applyUnitOrder(units) {
  for (const unit of units) {
    try {
      if (unit.groupId !== undefined) await chrome.tabGroups.move(unit.groupId, { index: -1 });
      else await chrome.tabs.move(unit.tabId, { index: -1 });
    } catch (_) {} // tab or group closed since the order was computed
  }
}

async function organizeTabs(mode) {
  const rules = TabOrganize.parseRules(orderRulesText);
  const wins = await chrome.windows.getAll({ populate: true, windowTypes: ["normal"] });
  const everyTab = wins.flatMap(w => w.tabs);
  const accounts = TabOrganize.detectAccounts(everyTab);
  const projects = TabOrganize.detectProjects(everyTab);

  const plans = [];
  for (const win of wins) {
    const before = windowUnits(win.tabs);
    // Only loose tabs get re-sorted. Groups and the TabView tab keep their slots.
    const sortable = win.tabs.filter(t => !t.pinned && t.groupId === -1 && t.id !== managerTabId);
    const sorted = TabOrganize.sortTabs(sortable, mode, rules, accounts, projects);
    let next = 0;
    const after = before.map(u =>
      (u.tabId !== undefined && u.tabId !== managerTabId) ? { tabId: sorted[next++].id } : u);
    if (!sameUnits(before, after)) plans.push({ windowId: win.id, before, after });
  }

  if (plans.length === 0) {
    toast(`Already organized by ${ORGANIZE_LABELS[mode]}`);
    return;
  }

  bulkMoving = true;
  try {
    for (const plan of plans) await applyUnitOrder(plan.after);
  } finally {
    bulkMoving = false;
  }
  lastOrganizeSnapshot = plans.map(p => ({ windowId: p.windowId, units: p.before }));

  // Show the result in real tab order, not a RAM / last-used ranking.
  if (sortMode !== "default") {
    sortMode = "default";
    sortSelect.value = "default";
    sortSelect.classList.remove("active");
    localStorage.setItem("tabview_sortMode", "default");
  }
  await loadAllWindows();
  const n = plans.length;
  toast(`Organized ${n} window${n !== 1 ? "s" : ""} by ${ORGANIZE_LABELS[mode]}. Undo is in the Organize menu.`);
}

async function undoOrganize() {
  if (!lastOrganizeSnapshot) {
    toast("Nothing to undo");
    return;
  }
  bulkMoving = true;
  try {
    for (const snap of lastOrganizeSnapshot) await applyUnitOrder(snap.units);
  } finally {
    bulkMoving = false;
  }
  lastOrganizeSnapshot = null;
  await loadAllWindows();
  toast("Tab order restored");
}

function openOrderRules() {
  settingsPanel.classList.remove("hidden");
  document.getElementById("orderRulesHeading").scrollIntoView({ behavior: "smooth", block: "start" });
  orderRulesInput.focus({ preventScroll: true });
}

organizeSelect.addEventListener("change", async () => {
  const choice = organizeSelect.value;
  organizeSelect.value = ""; // it is a menu, not a setting
  if (choice === "undo") return undoOrganize();
  if (choice === "rules") return openOrderRules();
  if (!ORGANIZE_LABELS[choice]) return;
  organizeSelect.disabled = true;
  try {
    await organizeTabs(choice);
  } catch (e) {
    toast("Could not organize: " + e.message);
  } finally {
    organizeSelect.disabled = false;
  }
});

document.getElementById("saveOrderRules").addEventListener("click", async () => {
  orderRulesText = orderRulesInput.value;
  await chrome.storage.local.set({ tabview_order_rules: orderRulesText });
  const n = TabOrganize.parseRules(orderRulesText).length;
  toast(`Saved ${n} order rule${n !== 1 ? "s" : ""}`);
});

document.getElementById("resetOrderRules").addEventListener("click", async () => {
  orderRulesText = TabOrganize.DEFAULT_RULES_TEXT;
  orderRulesInput.value = orderRulesText;
  await chrome.storage.local.remove("tabview_order_rules");
  toast("Order rules reset to default");
});

// ── Cleanup: close suggestions from plain rules, no AI ──
quickSuggestClosesBtn.addEventListener("click", () => {
  const tabs = allWindows.flatMap(w => w.tabs);
  const suggestions = TabOrganize.suggestCloses(tabs);
  showCloseSuggestionsModal(suggestions, tabs, {
    title: "Cleanup",
    intro: `${suggestions.length} tab${suggestions.length !== 1 ? "s look" : " looks"} safe to close: duplicates, empty tabs, old searches, and tabs untouched for a week.`,
  });
});

// ── Sidebar: every open URL in one list ──
const sidebar = document.getElementById("sidebar");
const sidebarList = document.getElementById("sidebarList");
const sidebarTitle = document.getElementById("sidebarTitle");
const toggleSidebarBtn = document.getElementById("toggleSidebar");
let sidebarOpen = localStorage.getItem("tabview_sidebarOpen") === "1";

function setSidebarOpen(open) {
  sidebarOpen = open;
  localStorage.setItem("tabview_sidebarOpen", open ? "1" : "0");
  sidebar.classList.toggle("hidden", !open);
  document.body.classList.toggle("sidebar-open", open);
  toggleSidebarBtn.classList.toggle("active", open);
  renderSidebar();
}

// Tabs the sidebar lists: same windows and search filter as the grid.
function sidebarTabs() {
  return getSortedWindows().map(win => ({
    win,
    tabs: win.tabs.filter(tabMatchesSearch).sort((a, b) => a.index - b.index),
  })).filter(g => g.tabs.length > 0);
}

function renderSidebar() {
  if (!sidebarOpen) return;
  const groups = sidebarTabs();
  const total = groups.reduce((sum, g) => sum + g.tabs.length, 0);
  sidebarTitle.textContent = `Open tabs (${total})`;
  sidebarList.innerHTML = "";
  if (total === 0) {
    sidebarList.innerHTML = `<p class="sidebar-empty">No tabs match your search.</p>`;
    return;
  }
  const accounts = TabOrganize.detectAccounts(allWindows.flatMap(w => w.tabs));

  for (const { win, tabs } of groups) {
    const isCurrent = win.id === managerWindowId;
    const heading = document.createElement("div");
    heading.className = "sidebar-window";
    heading.textContent = `${windowNames[win.id] || (isCurrent ? "Current Window" : "Window")} · ${tabs.length}`;
    sidebarList.appendChild(heading);

    for (const tab of tabs) {
      const account = accounts.get(tab.id);
      const row = document.createElement("div");
      row.className = "sidebar-row" + (tab.discarded ? " paused" : "");
      row.title = tab.url || "";
      const shortUrl = (tab.url || "").replace(/^https?:\/\/(www\.)?/, "");
      row.innerHTML = `
        ${tab.favIconUrl ? `<img src="${escapeHtml(tab.favIconUrl)}" alt="">` : `<span class="sidebar-noicon"></span>`}
        <div class="sidebar-text">
          <div class="sidebar-title">${escapeHtml(tab.title || tab.url)}</div>
          <div class="sidebar-url">${account ? `<span class="sidebar-account">${escapeHtml(account)}</span> · ` : ""}${escapeHtml(shortUrl)}</div>
        </div>
        <button class="sidebar-close" title="Close this tab">&times;</button>
      `;
      const img = row.querySelector("img");
      if (img) img.addEventListener("error", () => img.replaceWith(Object.assign(document.createElement("span"), { className: "sidebar-noicon" })));
      row.addEventListener("click", () => {
        chrome.tabs.update(tab.id, { active: true });
        chrome.windows.update(win.id, { focused: true });
      });
      row.querySelector(".sidebar-close").addEventListener("click", (e) => {
        e.stopPropagation();
        chrome.tabs.remove(tab.id).catch(() => {});
      });
      sidebarList.appendChild(row);
    }
  }
}

toggleSidebarBtn.addEventListener("click", () => setSidebarOpen(!sidebarOpen));
document.getElementById("sidebarClose").addEventListener("click", () => setSidebarOpen(false));
document.getElementById("sidebarCopy").addEventListener("click", async () => {
  const urls = sidebarTabs().flatMap(g => g.tabs.map(t => t.url)).filter(Boolean);
  try {
    await navigator.clipboard.writeText(urls.join("\n"));
    toast(`Copied ${urls.length} URL${urls.length !== 1 ? "s" : ""}`);
  } catch (_) {
    toast("Could not copy to the clipboard");
  }
});
setSidebarOpen(sidebarOpen);
