// Window actions (merge, move, close) and the selection action bar. Split out of manager.js; loaded after it by manager.html (shares its globals).

// ── Window actions ──
async function handleWindowAction(action, windowId) {
  if (action === "add-selected") return addSelectedToWindow(windowId);
  if (action === "move-here") return moveWindowHere(windowId);
  if (action === "group-all") return groupAllInWindow(windowId);
  if (action === "pause-all") return pauseAllInWindow(windowId);
  if (action === "close-all") return closeAllInWindow(windowId);
}

async function pauseAllInWindow(windowId) {
  const win = allWindows.find(w => w.id === windowId);
  if (!win) return;
  const candidateIds = win.tabs.filter(t => !t.active && !t.discarded).map(t => t.id);
  if (candidateIds.length === 0) {
    toast("Nothing to pause in this window");
    return;
  }
  await pauseTabIds(candidateIds, "window");
}

async function pauseTabIds(tabIds, label) {
  let paused = 0;
  let freedMem = 0;
  for (const id of tabIds) {
    if (tabMemory[id]) freedMem += tabMemory[id];
    try {
      await chrome.tabs.discard(id);
      paused++;
      delete tabMemory[id];
    } catch (_) {}
  }
  await loadAllWindows();
  const memStr = freedMem ? ` (~${formatMemory(freedMem)} freed)` : "";
  toast(`Paused ${paused} tab${paused !== 1 ? "s" : ""}${memStr}`);
}

async function addSelectedToWindow(targetWindowId) {
  if (selectedTabs.size === 0) {
    toast("Select some tabs first");
    return;
  }
  const tabIds = Array.from(selectedTabs).filter(id => {
    const win = allWindows.find(w => w.tabs.some(t => t.id === id));
    return win && win.id !== targetWindowId;
  });
  if (tabIds.length === 0) {
    toast("Selected tabs are already in this window");
    return;
  }
  let moved = 0;
  for (const id of tabIds) {
    try {
      await chrome.tabs.move(id, { windowId: targetWindowId, index: -1 });
      moved++;
    } catch (_) {}
  }
  selectedTabs.clear();
  updateActionBar();
  await loadAllWindows();
  toast(`Moved ${moved} tabs into window`);
}

async function moveWindowHere(sourceWindowId) {
  const win = allWindows.find(w => w.id === sourceWindowId);
  if (!win) return;
  let moved = 0;
  for (const tab of win.tabs) {
    try {
      await chrome.tabs.move(tab.id, { windowId: managerWindowId, index: -1 });
      moved++;
    } catch (_) {}
  }
  await loadAllWindows();
  toast(`Moved ${moved} tabs to current window`);
}

async function groupAllInWindow(windowId) {
  const win = allWindows.find(w => w.id === windowId);
  if (!win) return;
  const name = prompt("Group name for all tabs in this window (leave empty for none):");
  if (name === null) return;
  const tabIds = win.tabs.map(t => t.id);
  try {
    const groupId = await chrome.tabs.group({ tabIds, createProperties: { windowId } });
    if (name) {
      const color = groupColorList[Math.floor(Math.random() * groupColorList.length)];
      await chrome.tabGroups.update(groupId, { title: name, color });
    }
    await loadAllWindows();
    toast(`Grouped ${tabIds.length} tabs`);
  } catch (e) {
    toast("Failed to group");
  }
}

async function closeAllInWindow(windowId) {
  const win = allWindows.find(w => w.id === windowId);
  if (!win) return;
  if (!confirm(`Close all ${win.tabs.length} tabs in this window?`)) return;
  let closed = 0;
  for (const tab of win.tabs) {
    try {
      await chrome.tabs.remove(tab.id);
      delete previews[tab.id];
      delete tabMemory[tab.id];
      selectedTabs.delete(tab.id);
      closed++;
    } catch (_) {}
  }
  updateActionBar();
  await loadAllWindows();
  toast(`Closed ${closed} tabs`);
}

async function ungroupTabs(tabIds) {
  try {
    await chrome.tabs.ungroup(tabIds);
    await loadAllWindows();
    toast(`Ungrouped ${tabIds.length} tabs`);
  } catch (_) {
    toast("Failed to ungroup");
  }
}

async function closeTabIds(tabIds) {
  if (!confirm(`Close ${tabIds.length} tabs?`)) return;
  let closed = 0;
  for (const id of tabIds) {
    try {
      await chrome.tabs.remove(id);
      delete previews[id];
      delete tabMemory[id];
      selectedTabs.delete(id);
      closed++;
    } catch (_) {}
  }
  updateActionBar();
  await loadAllWindows();
  toast(`Closed ${closed} tabs`);
}

// ── Action bar handlers ──
async function groupSelectedTabs() {
  if (selectedTabs.size === 0) return;
  const name = prompt("Group name (leave empty for none):");
  if (name === null) return;
  const ids = Array.from(selectedTabs);
  try {
    // chrome.tabs.group can't span windows, so bucket the selection by window
    // and make one group per window (same name + color for consistency).
    const byWindow = {};
    const tabObjs = await Promise.all(ids.map(id => chrome.tabs.get(id).catch(() => null)));
    for (const t of tabObjs) {
      if (!t) continue;
      (byWindow[t.windowId] ||= []).push(t.id);
    }
    const color = groupColorList[Math.floor(Math.random() * groupColorList.length)];
    let grouped = 0;
    for (const [winId, winTabIds] of Object.entries(byWindow)) {
      const groupId = await chrome.tabs.group({ tabIds: winTabIds, createProperties: { windowId: Number(winId) } });
      if (name) await chrome.tabGroups.update(groupId, { title: name, color });
      grouped += winTabIds.length;
    }
    selectedTabs.clear();
    updateActionBar();
    await loadAllWindows();
    const winCount = Object.keys(byWindow).length;
    toast(`Grouped ${grouped} tabs${winCount > 1 ? ` across ${winCount} windows` : ""}`);
  } catch (e) {
    toast("Failed to group tabs");
  }
}

async function discardSelectedTabs() {
  if (selectedTabs.size === 0) return;
  let discarded = 0;
  for (const tabId of selectedTabs) {
    try {
      await chrome.tabs.discard(tabId);
      discarded++;
    } catch (_) {}
  }
  selectedTabs.clear();
  updateActionBar();
  await loadAllWindows();
  toast(`Discarded ${discarded} tabs -- RAM freed`);
}

async function exportSelectedToWindow() {
  if (selectedTabs.size === 0) return;
  const tabIds = Array.from(selectedTabs);
  try {
    const newWin = await chrome.windows.create({ tabId: tabIds[0] });
    for (const id of tabIds.slice(1)) {
      try { await chrome.tabs.move(id, { windowId: newWin.id, index: -1 }); } catch (_) {}
    }
    selectedTabs.clear();
    updateActionBar();
    await loadAllWindows();
    toast(`Exported ${tabIds.length} tab${tabIds.length !== 1 ? "s" : ""} to new window`);
  } catch (e) {
    toast("Export failed: " + e.message);
  }
}

async function closeSelectedTabs() {
  if (selectedTabs.size === 0) return;
  const count = selectedTabs.size;
  for (const tabId of selectedTabs) {
    try { await chrome.tabs.remove(tabId); } catch (_) {}
    delete previews[tabId];
    delete tabMemory[tabId];
  }
  selectedTabs.clear();
  updateActionBar();
  await loadAllWindows();
  toast(`Closed ${count} tabs`);
}

async function mergeAllWindows() {
  if (allWindows.length <= 1) {
    toast("Only one window open");
    return;
  }
  mergeBtn.disabled = true;
  mergeBtn.textContent = "Merging...";
  let moved = 0;
  for (const win of allWindows) {
    if (win.id === managerWindowId) continue;

    // Move whole tab groups first. Moving grouped tabs individually with
    // chrome.tabs.move ungroups them; chrome.tabGroups.move carries the group
    // (membership, title, color) into the target window intact.
    const groupIds = [...new Set(
      win.tabs.map(t => t.groupId).filter(gid => gid !== undefined && gid !== -1)
    )];
    for (const gid of groupIds) {
      try {
        await chrome.tabGroups.move(gid, { windowId: managerWindowId, index: -1 });
        moved += win.tabs.filter(t => t.groupId === gid).length;
      } catch (_) {}
    }

    // Then move the ungrouped tabs.
    for (const tab of win.tabs) {
      if (tab.groupId !== undefined && tab.groupId !== -1) continue;
      try {
        await chrome.tabs.move(tab.id, { windowId: managerWindowId, index: -1 });
        moved++;
      } catch (_) {}
    }
  }
  mergeBtn.textContent = "Merge Windows";
  mergeBtn.disabled = false;
  await loadAllWindows();
  toast(`Merged ${moved} tabs`);
}

async function closeTab(tabId, card) {
  card.classList.add("closing");
  selectedTabs.delete(tabId);
  updateActionBar();
  await new Promise(r => setTimeout(r, 250));
  try { await chrome.tabs.remove(tabId); } catch (_) {}
  delete previews[tabId];
  delete tabMemory[tabId];
  await loadAllWindows();
  toast("Tab closed");
}

// ── Button listeners ──
captureBtn.addEventListener("click", () => captureAllPreviews());
mergeBtn.addEventListener("click", mergeAllWindows);
document.getElementById("groupSelected").addEventListener("click", groupSelectedTabs);
document.getElementById("exportSelected").addEventListener("click", exportSelectedToWindow);
document.getElementById("discardSelected").addEventListener("click", discardSelectedTabs);
document.getElementById("closeSelected").addEventListener("click", closeSelectedTabs);

// Help modal
const helpModal = document.getElementById("helpModal");
const helpBtn = document.getElementById("helpBtn");
function openHelp() { helpModal.classList.remove("hidden"); }
function closeHelp() { helpModal.classList.add("hidden"); }
helpBtn.addEventListener("click", openHelp);
document.getElementById("helpModalClose").addEventListener("click", closeHelp);
document.getElementById("helpModalDone").addEventListener("click", closeHelp);
helpModal.addEventListener("click", (e) => { if (e.target === helpModal) closeHelp(); });
