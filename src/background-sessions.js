chrome.alarms.create("autosave", { periodInMinutes: AUTOSAVE_INTERVAL });

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "autosave") autoSaveSnapshot();
});

chrome.runtime.onStartup.addListener(() => {
  autoSaveSnapshot();
});

async function autoSaveSnapshot() {
  const windows = await chrome.windows.getAll({ populate: true });
  const snapshot = windows.map(win => ({
    windowId: win.id,
    tabs: win.tabs
      .filter(t => !t.url.startsWith("chrome-extension://"))
      .map(t => ({
        url: t.url,
        title: t.title,
        favIconUrl: t.favIconUrl,
        pinned: t.pinned,
        groupId: t.groupId,
      })),
  })).filter(w => w.tabs.length > 0);

  let groups = {};
  try {
    const allGroups = await chrome.tabGroups.query({});
    for (const g of allGroups) {
      groups[g.id] = { title: g.title, color: g.color };
    }
  } catch (_) {}

  const entry = {
    id: `auto_${Date.now()}`,
    timestamp: Date.now(),
    windows: snapshot,
    groups,
    tabCount: snapshot.reduce((sum, w) => sum + w.tabs.length, 0),
  };

  const data = await chrome.storage.local.get("tabview_autosaves");
  let autosaves = data.tabview_autosaves || [];
  autosaves.unshift(entry);
  autosaves = autosaves.slice(0, MAX_AUTOSAVES);
  await chrome.storage.local.set({ tabview_autosaves: autosaves });
}

async function getAutoSaves() {
  const data = await chrome.storage.local.get("tabview_autosaves");
  return data.tabview_autosaves || [];
}

async function restoreAutoSave(id) {
  const data = await chrome.storage.local.get("tabview_autosaves");
  const autosaves = data.tabview_autosaves || [];
  const save = autosaves.find(s => s.id === id);
  if (!save) return { success: false };
  return await restoreWindowSet(save);
}

async function saveSession(name) {
  const windows = await chrome.windows.getAll({ populate: true });
  const snapshot = windows.map(win => ({
    windowId: win.id,
    tabs: win.tabs
      .filter(t => !t.url.startsWith("chrome-extension://"))
      .map(t => ({
        url: t.url,
        title: t.title,
        favIconUrl: t.favIconUrl,
        pinned: t.pinned,
        groupId: t.groupId,
      })),
  })).filter(w => w.tabs.length > 0);

  let groups = {};
  try {
    const allGroups = await chrome.tabGroups.query({});
    for (const g of allGroups) {
      groups[g.id] = { title: g.title, color: g.color };
    }
  } catch (_) {}

  const entry = {
    id: `session_${Date.now()}`,
    name,
    timestamp: Date.now(),
    windows: snapshot,
    groups,
    tabCount: snapshot.reduce((sum, w) => sum + w.tabs.length, 0),
  };

  const data = await chrome.storage.local.get("tabview_sessions");
  const sessions = data.tabview_sessions || [];
  sessions.unshift(entry);
  await chrome.storage.local.set({ tabview_sessions: sessions });
  return { success: true, id: entry.id };
}

async function getSessions() {
  const data = await chrome.storage.local.get("tabview_sessions");
  return data.tabview_sessions || [];
}

async function deleteSession(id) {
  const data = await chrome.storage.local.get("tabview_sessions");
  let sessions = data.tabview_sessions || [];
  sessions = sessions.filter(s => s.id !== id);
  await chrome.storage.local.set({ tabview_sessions: sessions });
  return { success: true };
}

async function restoreSession(id) {
  const data = await chrome.storage.local.get("tabview_sessions");
  const sessions = data.tabview_sessions || [];
  const session = sessions.find(s => s.id === id);
  if (!session) return { success: false };
  return await restoreWindowSet(session);
}

async function restoreWindowSet(save) {
  let totalRestored = 0;
  for (const win of save.windows) {
    if (win.tabs.length === 0) continue;
    const newWin = await chrome.windows.create({ url: win.tabs[0].url });
    totalRestored++;
    const additionalUrls = win.tabs.slice(1);
    const createdTabIds = [newWin.tabs[0].id];
    for (const tab of additionalUrls) {
      const created = await chrome.tabs.create({
        windowId: newWin.id,
        url: tab.url,
        pinned: tab.pinned,
      });
      createdTabIds.push(created.id);
      totalRestored++;
    }
    if (save.groups) {
      const groupMap = {};
      for (let i = 0; i < win.tabs.length; i++) {
        const origGroupId = win.tabs[i].groupId;
        if (origGroupId && origGroupId !== -1 && save.groups[origGroupId]) {
          if (!groupMap[origGroupId]) groupMap[origGroupId] = [];
          groupMap[origGroupId].push(createdTabIds[i]);
        }
      }
      for (const [origId, tabIds] of Object.entries(groupMap)) {
        try {
          const newGroupId = await chrome.tabs.group({ tabIds, createProperties: { windowId: newWin.id } });
          const info = save.groups[origId];
          await chrome.tabGroups.update(newGroupId, { title: info.title, color: info.color });
        } catch (_) {}
      }
    }
  }
  return { success: true, restored: totalRestored };
}

// ── Screenshot capture ──
