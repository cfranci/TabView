// Saved sessions and crash recovery. Split out of manager.js; loaded after it by manager.html (shares its globals).

// ── Sessions ──
toggleSessionsBtn.addEventListener("click", () => {
  sessionsPanel.classList.toggle("hidden");
  if (!sessionsPanel.classList.contains("hidden")) loadSessionsPanel();
});

saveSessionBtn.addEventListener("click", async () => {
  const name = prompt("Session name:");
  if (!name) return;
  saveSessionBtn.disabled = true;
  saveSessionBtn.textContent = "Saving...";
  const result = await chrome.runtime.sendMessage({ type: "saveSession", name });
  if (result && result.success) {
    toast(`Session "${name}" saved`);
    if (!sessionsPanel.classList.contains("hidden")) loadSessionsPanel();
  } else {
    toast("Failed to save session");
  }
  saveSessionBtn.textContent = "Save Session";
  saveSessionBtn.disabled = false;
});

async function loadSessionsPanel() {
  const [sessions, autoSaves] = await Promise.all([
    chrome.runtime.sendMessage({ type: "getSessions" }),
    chrome.runtime.sendMessage({ type: "getAutoSaves" }),
  ]);
  renderSessionsList("savedSessionsList", sessions, true);
  renderSessionsList("autoSavesList", autoSaves, false);
}

function renderSessionsList(containerId, items, canDelete) {
  const container = document.getElementById(containerId);
  if (!items || items.length === 0) {
    container.innerHTML = `<p class="sessions-empty">None yet</p>`;
    return;
  }
  container.innerHTML = "";
  items.forEach(item => {
    const row = document.createElement("div");
    row.className = "session-row";
    const date = new Date(item.timestamp);
    const timeStr = date.toLocaleDateString("en-US", {
      month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
    });
    const windowCount = item.windows ? item.windows.length : 0;
    const label = item.name || `Auto-save`;
    row.innerHTML = `
      <div class="session-info">
        <span class="session-name">${escapeHtml(label)}</span>
        <span class="session-meta">${timeStr} &middot; ${item.tabCount} tabs &middot; ${windowCount} window${windowCount !== 1 ? "s" : ""}</span>
      </div>
      <div class="session-actions">
        <button class="session-restore" title="Restore this session">Restore</button>
        ${canDelete ? `<button class="session-delete" title="Delete this session">&times;</button>` : ""}
      </div>
    `;
    row.querySelector(".session-restore").addEventListener("click", async () => {
      const msgType = canDelete ? "restoreSession" : "restoreAutoSave";
      const result = await chrome.runtime.sendMessage({ type: msgType, id: item.id });
      if (result && result.success) {
        toast(`Restored ${result.restored} tabs`);
        await loadAllWindows();
      } else {
        toast("Restore failed");
      }
    });
    if (canDelete) {
      row.querySelector(".session-delete").addEventListener("click", async () => {
        await chrome.runtime.sendMessage({ type: "deleteSession", id: item.id });
        toast("Session deleted");
        loadSessionsPanel();
      });
    }
    container.appendChild(row);
  });
}

async function checkForCrashRecovery() {
  const autoSaves = await chrome.runtime.sendMessage({ type: "getAutoSaves" });
  if (!autoSaves || autoSaves.length === 0) return;
  const latest = autoSaves[0];
  const age = Date.now() - latest.timestamp;
  const totalCurrentTabs = allWindows.reduce((sum, w) => sum + w.tabs.length, 0);
  if (latest.tabCount > totalCurrentTabs + 5 && age < 10 * 60 * 1000) {
    const diff = latest.tabCount - totalCurrentTabs;
    const shouldRestore = confirm(
      `It looks like you may have lost ${diff} tabs since your last session.\n\n` +
      `Last auto-save: ${latest.tabCount} tabs (${new Date(latest.timestamp).toLocaleTimeString()})\n` +
      `Current: ${totalCurrentTabs} tabs\n\n` +
      `Would you like to restore the previous session?`
    );
    if (shouldRestore) {
      const result = await chrome.runtime.sendMessage({ type: "restoreAutoSave", id: latest.id });
      if (result && result.success) {
        toast(`Recovered ${result.restored} tabs`);
        await loadAllWindows();
      }
    }
  }
}
