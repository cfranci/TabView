// Rendering: the grid, window bodies, group clusters, tab cards, and selection.
// Loaded after manager.js (shares its globals); only declares functions.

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
