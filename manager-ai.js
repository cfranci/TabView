// AI features: auto-group, suggest closes, summaries, natural-language search, and the AI modal. Split out of manager.js; loaded after it by manager.html (shares its globals).

// ── AI: Auto-Group ──
aiAutoGroupBtn.addEventListener("click", async () => {
  if (!hasApiKey) return;
  showAiLoading("Analyzing your tabs...");

  const tabs = allWindows.flatMap(w => w.tabs.map(t => ({
    id: t.id, title: t.title, url: t.url, windowId: w.id,
  })));

  try {
    const result = await chrome.runtime.sendMessage({
      type: "aiAutoGroup",
      tabs: tabs.map(t => ({ id: t.id, title: t.title, url: t.url })),
    });
    hideAiLoading();
    if (!result || !result.success) {
      toast(result?.error || "AI request failed");
      return;
    }
    showAutoGroupModal(result.groups, tabs);
  } catch (e) {
    hideAiLoading();
    toast("AI request failed: " + e.message);
  }
});

function showAutoGroupModal(groups, tabs) {
  const tabMap = new Map(tabs.map(t => [t.id, t]));
  aiModalTitle.textContent = "✨ Proposed Groups";
  aiModalBody.innerHTML = `<p style="margin-bottom:14px;color:#aaa;font-size:13px">
    AI suggests organizing your tabs into ${groups.length} groups. Uncheck any you don't want, or edit names. Click Apply to create them.
  </p>`;

  groups.forEach((g, gi) => {
    const color = g.color && groupColorMap[g.color] ? g.color : groupColorList[gi % groupColorList.length];
    const accentHex = groupColorMap[color];
    const block = document.createElement("div");
    block.className = "ai-group-proposal";
    block.dataset.idx = gi;
    block.style.setProperty("--group-accent", accentHex);
    block.innerHTML = `
      <div class="ai-group-proposal-header">
        <input type="checkbox" class="ai-group-include" checked>
        <input type="text" class="ai-group-name" value="${escapeHtml(g.name)}">
        <span class="ai-group-proposal-count">${g.tabIds.length} tabs</span>
      </div>
      <div class="ai-group-proposal-tabs"></div>
    `;
    block.dataset.color = color;
    const tabsList = block.querySelector(".ai-group-proposal-tabs");
    for (const tid of g.tabIds) {
      const t = tabMap.get(tid);
      if (!t) continue;
      const row = document.createElement("div");
      row.className = "ai-group-proposal-tab";
      row.innerHTML = `${t.favIconUrl ? `<img src="${escapeHtml(t.favIconUrl)}">` : ""}<span>${escapeHtml(t.title || t.url)}</span>`;
      tabsList.appendChild(row);
    }
    aiModalBody.appendChild(block);
  });

  aiModalFooter.innerHTML = `
    <button id="aiCancel">Cancel</button>
    <button id="aiApply" class="primary">Apply Groups</button>
  `;
  document.getElementById("aiCancel").addEventListener("click", closeAiModal);
  document.getElementById("aiApply").addEventListener("click", () => applyAutoGroups(groups));
  aiModal.classList.remove("hidden");
}

async function applyAutoGroups(groups) {
  const blocks = aiModalBody.querySelectorAll(".ai-group-proposal");
  closeAiModal();
  showAiLoading("Creating groups...");
  let created = 0;
  for (const block of blocks) {
    const include = block.querySelector(".ai-group-include").checked;
    if (!include) continue;
    const idx = parseInt(block.dataset.idx);
    const name = block.querySelector(".ai-group-name").value.trim();
    const color = block.dataset.color;
    const g = groups[idx];

    // Group per window (Chrome tab groups must be within one window)
    const byWindow = new Map();
    for (const tabId of g.tabIds) {
      const win = allWindows.find(w => w.tabs.some(t => t.id === tabId));
      if (!win) continue;
      if (!byWindow.has(win.id)) byWindow.set(win.id, []);
      byWindow.get(win.id).push(tabId);
    }
    for (const [winId, tabIds] of byWindow) {
      try {
        const groupId = await chrome.tabs.group({ tabIds, createProperties: { windowId: winId } });
        await chrome.tabGroups.update(groupId, {
          title: name || `Group ${idx + 1}`,
          color,
        });
        created++;
      } catch (_) {}
    }
  }
  hideAiLoading();
  await loadAllWindows();
  toast(`Created ${created} groups`);
}

// ── AI: Suggest Closes ──
aiSuggestClosesBtn.addEventListener("click", async () => {
  if (!hasApiKey) return;
  showAiLoading("Looking for tabs you can close...");
  const tabs = allWindows.flatMap(w => w.tabs.map(t => ({
    id: t.id, title: t.title, url: t.url,
  })));
  try {
    const result = await chrome.runtime.sendMessage({
      type: "aiSuggestCloses",
      tabs,
    });
    hideAiLoading();
    if (!result || !result.success) {
      toast(result?.error || "AI request failed");
      return;
    }
    showCloseSuggestionsModal(result.suggestions, tabs);
  } catch (e) {
    hideAiLoading();
    toast("AI request failed: " + e.message);
  }
});

function showCloseSuggestionsModal(suggestions, tabs, opts = {}) {
  const tabMap = new Map(tabs.map(t => [t.id, t]));
  aiModalTitle.textContent = opts.title || "✨ Suggested Closes";

  if (suggestions.length === 0) {
    aiModalBody.innerHTML = `<p style="color:#aaa;font-size:14px">No tabs flagged for closing. Everything looks worth keeping.</p>`;
    aiModalFooter.innerHTML = `<button id="aiCancel" class="primary">OK</button>`;
    document.getElementById("aiCancel").addEventListener("click", closeAiModal);
    aiModal.classList.remove("hidden");
    return;
  }

  // Flag in main view too
  aiCloseFlags = new Set(suggestions.map(s => s.tabId));
  renderAll();

  aiModalBody.innerHTML = `<p style="margin-bottom:14px;color:#aaa;font-size:13px">
    ${opts.intro || `AI flagged ${suggestions.length} tabs as candidates to close.`} Uncheck any you want to keep.
  </p>`;

  suggestions.forEach((s) => {
    const t = tabMap.get(s.tabId);
    if (!t) return;
    const row = document.createElement("div");
    row.className = "ai-close-row";
    row.dataset.tabId = s.tabId;
    row.innerHTML = `
      <input type="checkbox" class="ai-close-include" checked>
      <div class="ai-close-row-content">
        <div class="ai-close-row-title">
          ${t.favIconUrl ? `<img src="${escapeHtml(t.favIconUrl)}">` : ""}
          <span title="${escapeHtml(t.url || "")}">${escapeHtml(t.title || t.url)}</span>
        </div>
        <div class="ai-close-row-reason">${escapeHtml(s.reason || "Flagged")}</div>
      </div>
    `;
    aiModalBody.appendChild(row);
  });

  aiModalFooter.innerHTML = `
    <button id="aiCancel">Cancel</button>
    <button id="aiApply" class="primary">Close Selected</button>
  `;
  document.getElementById("aiCancel").addEventListener("click", () => {
    aiCloseFlags.clear();
    renderAll();
    closeAiModal();
  });
  document.getElementById("aiApply").addEventListener("click", applyCloseSuggestions);
  aiModal.classList.remove("hidden");
}

async function applyCloseSuggestions() {
  const rows = aiModalBody.querySelectorAll(".ai-close-row");
  const toClose = [];
  for (const row of rows) {
    if (row.querySelector(".ai-close-include").checked) {
      toClose.push(parseInt(row.dataset.tabId));
    }
  }
  closeAiModal();
  aiCloseFlags.clear();
  let closed = 0;
  for (const id of toClose) {
    try {
      await chrome.tabs.remove(id);
      delete previews[id];
      delete tabMemory[id];
      closed++;
    } catch (_) {}
  }
  await loadAllWindows();
  toast(`Closed ${closed} tabs`);
}

// ── AI: Tab summaries on hover ──
async function showHoverSummary(tab, card) {
  const cached = summaryCache[tab.id];
  if (cached) {
    showTooltipContent(tab, cached);
    return;
  }
  showTooltipContent(tab, null);
  if (summaryInflight.has(tab.id)) return;
  summaryInflight.add(tab.id);
  try {
    const result = await chrome.runtime.sendMessage({
      type: "aiTabSummary",
      tab: { id: tab.id, title: tab.title, url: tab.url },
    });
    summaryInflight.delete(tab.id);
    if (result && result.success) {
      summaryCache[tab.id] = result.summary;
      // Only update if still hovering same tab
      if (hoverTooltip.dataset.tabId == tab.id && !hoverTooltip.classList.contains("hidden")) {
        showTooltipContent(tab, result.summary);
      }
    }
  } catch (_) {
    summaryInflight.delete(tab.id);
  }
}

function showTooltipContent(tab, summary) {
  hoverTooltip.dataset.tabId = tab.id;
  if (summary === null) {
    hoverTooltip.innerHTML = `
      <div class="hover-tooltip-label">✨ AI Summary</div>
      <div class="hover-tooltip-loading">Reading tab...</div>
    `;
  } else {
    hoverTooltip.innerHTML = `
      <div class="hover-tooltip-label">✨ AI Summary</div>
      <div>${escapeHtml(summary)}</div>
    `;
  }
  hoverTooltip.classList.remove("hidden");
}

function hideHoverSummary() {
  hoverTooltip.classList.add("hidden");
  hoverTooltip.dataset.tabId = "";
}

function positionTooltip(e) {
  const x = e.clientX + 16;
  const y = e.clientY + 16;
  const maxX = window.innerWidth - 340;
  const maxY = window.innerHeight - 100;
  hoverTooltip.style.left = Math.min(x, maxX) + "px";
  hoverTooltip.style.top = Math.min(y, maxY) + "px";
}

// ── AI: Natural-language search ──
async function runAiSearch() {
  if (!hasApiKey || !searchQuery) return;
  showAiLoading("Searching...");
  const tabs = allWindows.flatMap(w => w.tabs.map(t => ({
    id: t.id, title: t.title, url: t.url,
  })));
  try {
    const result = await chrome.runtime.sendMessage({
      type: "aiSearch",
      query: searchQuery,
      tabs,
    });
    hideAiLoading();
    if (!result || !result.success) {
      toast(result?.error || "AI search failed");
      return;
    }
    aiSearchResults = {};
    result.matches.forEach((tabId, idx) => {
      aiSearchResults[tabId] = idx;
    });
    renderAll();
    toast(`Found ${result.matches.length} matches`);
  } catch (e) {
    hideAiLoading();
    toast("AI search failed");
  }
}

// ── AI Modal helpers ──
function closeAiModal() {
  aiModal.classList.add("hidden");
}
aiModalClose.addEventListener("click", closeAiModal);
aiModal.addEventListener("click", (e) => {
  if (e.target === aiModal) closeAiModal();
});

function showAiLoading(text) {
  aiLoadingText.textContent = text || "Thinking...";
  aiLoading.classList.remove("hidden");
}
function hideAiLoading() {
  aiLoading.classList.add("hidden");
}
