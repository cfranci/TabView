// Drag & drop for tab cards and groups. Split out of manager.js; loaded before it by manager.html.
// Declarations only: nothing here runs until manager.js calls it, and it reads manager.js globals at call time.

// ── Drag & Drop (tabs and groups) ──
let dragSrcType = null;       // "tab" | "group"
let dragSrcId = null;          // tab id
let dragSrcGroupId = null;     // group id
let dragSrcWindowId = null;

function onDragStart(e) {
  dragSrcType = "tab";
  dragSrcId = this.dataset.tabId;
  dragSrcWindowId = this.dataset.windowId;
  dragSrcGroupId = null;
  this.classList.add("dragging");
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/plain", "tab:" + dragSrcId);
}
function onDragEnd() {
  this.classList.remove("dragging");
  document.querySelectorAll(".drag-over").forEach(c => c.classList.remove("drag-over"));
  dragSrcType = null;
}
function onDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = "move";
}
function onDragEnter(e) {
  e.preventDefault();
  this.classList.add("drag-over");
}
function onDragLeave() {
  this.classList.remove("drag-over");
}
async function onDrop(e) {
  e.preventDefault();
  e.stopPropagation(); // handled here — don't let the window section also catch it
  this.classList.remove("drag-over");
  const targetWindowId = parseInt(this.dataset.windowId);
  const targetWin = allWindows.find(w => w.id === targetWindowId);
  if (!targetWin) return;
  const targetTab = targetWin.tabs.find(t => t.id === parseInt(this.dataset.tabId));
  if (!targetTab) return;
  // dragend fires while the awaits below are pending and clears the drag
  // state, so take a copy now.
  const src = { type: dragSrcType, id: dragSrcId, groupId: dragSrcGroupId };

  // Group-aware tab drops: dropping a tab onto a card that lives in a group adds
  // it to that group; dropping it onto a loose (ungrouped) card pulls it out of
  // whatever group it was in. Same-group drops fall through to a plain reorder.
  if (dragSrcType === "tab") {
    const draggedId = parseInt(dragSrcId);
    if (draggedId === targetTab.id) return;
    const targetGroupId = (targetTab.groupId !== -1 && tabGroupInfo[targetTab.groupId]) ? targetTab.groupId : null;
    const draggedTab = findTab(draggedId);
    const draggedGroupId = draggedTab ? draggedTab.groupId : -1;
    if (targetGroupId !== null && draggedGroupId !== targetGroupId) {
      await joinGroup(draggedId, targetGroupId, targetWindowId);
      return;
    }
    if (targetGroupId === null && draggedGroupId !== -1) {
      try { await chrome.tabs.ungroup(draggedId); } catch (_) {}
    }
  }

  await moveDragged(targetWindowId, targetTab.index, src);
}

// Find a tab object by id across all windows (for group-membership checks)
function findTab(tabId) {
  for (const w of allWindows) {
    const t = w.tabs.find(t => t.id === tabId);
    if (t) return t;
  }
  return null;
}

// Add a dragged tab into an existing group, moving it across windows first if
// needed (Chrome groups can't span windows). Joining a new group automatically
// removes the tab from whatever group it was in before.
async function joinGroup(tabId, groupId, targetWindowId) {
  try {
    const t = findTab(tabId);
    const srcWindowId = t ? t.windowId : parseInt(dragSrcWindowId);
    if (srcWindowId !== targetWindowId) {
      await chrome.tabs.move(tabId, { windowId: targetWindowId, index: -1 });
    }
    await chrome.tabs.group({ groupId, tabIds: [tabId] });
    await loadAllWindows();
    toast("Tab moved into group");
  } catch (err) {
    toast("Couldn't add to group: " + err.message);
  }
}

async function moveDragged(targetWindowId, targetIndex, src = { type: dragSrcType, id: dragSrcId, groupId: dragSrcGroupId }) {
  try {
    if (src.type === "tab") {
      if (src.id === null) return;
      await chrome.tabs.move(parseInt(src.id), {
        windowId: targetWindowId,
        index: targetIndex,
      });
      await loadAllWindows();
      toast("Tab moved");
    } else if (src.type === "group") {
      if (src.groupId === null) return;
      await chrome.tabGroups.move(parseInt(src.groupId), {
        windowId: targetWindowId,
        index: targetIndex,
      });
      await loadAllWindows();
      toast("Group moved");
    }
  } catch (err) {
    toast("Move failed: " + err.message);
  }
}

// Window-section drop target: dropping a tab/group anywhere in a window (that
// isn't a specific card or cluster) appends it to the end of that window.
function attachSectionDropHandlers(section, windowId) {
  section.addEventListener("dragover", (e) => {
    if (!dragSrcType) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  });
  section.addEventListener("dragenter", (e) => {
    if (!dragSrcType) return;
    // Only highlight when dragging from a different window — same-window appends
    // are handled fine, but the highlight is most useful for cross-window moves.
    e.preventDefault();
    section.classList.add("drag-over");
  });
  section.addEventListener("dragleave", (e) => {
    // Ignore leave events bubbling up from children
    if (e.target === section) section.classList.remove("drag-over");
  });
  section.addEventListener("drop", async (e) => {
    if (!dragSrcType) return;
    e.preventDefault();
    section.classList.remove("drag-over");
    // index -1 == append to the end of the target window
    await moveDragged(windowId, -1);
  });
}

// Group cluster drag handlers (attached when the cluster is rendered)
function attachGroupDragHandlers(cluster, headerEl, groupId, gtabs, windowId) {
  headerEl.draggable = true;
  headerEl.style.cursor = "grab";

  headerEl.addEventListener("dragstart", (e) => {
    // Don't start group drag if the user grabbed a button or checkbox
    if (e.target.closest("button, input")) {
      e.preventDefault();
      return;
    }
    e.stopPropagation();
    dragSrcType = "group";
    dragSrcGroupId = groupId;
    dragSrcWindowId = windowId;
    dragSrcId = null;
    cluster.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", "group:" + groupId);
  });

  headerEl.addEventListener("dragend", () => {
    cluster.classList.remove("dragging");
    document.querySelectorAll(".drag-over").forEach(el => el.classList.remove("drag-over"));
    dragSrcType = null;
  });

  // Cluster as a drop target (lets you drop a tab/group ONTO a group to reorder)
  cluster.addEventListener("dragover", (e) => {
    if (!dragSrcType) return;
    if (dragSrcType === "group" && dragSrcGroupId === groupId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  });
  cluster.addEventListener("dragenter", (e) => {
    if (!dragSrcType) return;
    if (dragSrcType === "group" && dragSrcGroupId === groupId) return;
    e.preventDefault();
    cluster.classList.add("drag-over");
  });
  cluster.addEventListener("dragleave", (e) => {
    if (e.target === cluster) cluster.classList.remove("drag-over");
  });
  cluster.addEventListener("drop", async (e) => {
    if (!dragSrcType) return;
    if (dragSrcType === "group" && dragSrcGroupId === groupId) return;
    e.preventDefault();
    e.stopPropagation();
    cluster.classList.remove("drag-over");
    if (dragSrcType === "tab") {
      const draggedId = parseInt(dragSrcId);
      const draggedTab = findTab(draggedId);
      if (draggedTab && draggedTab.groupId === groupId) {
        // already in this group — reorder to the front of the group
        const firstIndex = Math.min(...gtabs.map(t => t.index));
        await moveDragged(windowId, firstIndex);
      } else {
        await joinGroup(draggedId, groupId, windowId);
      }
      return;
    }
    // a group dropped onto another group: reorder the whole group to that spot
    const firstIndex = Math.min(...gtabs.map(t => t.index));
    await moveDragged(windowId, firstIndex);
  });
}
