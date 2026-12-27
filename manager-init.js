// Startup: runs last, after every manager-*.js file has defined its functions and listeners. Split out of manager.js; loaded after it by manager.html (shares its globals).

// ── Init ──
(async () => {
  const self = await chrome.tabs.getCurrent();
  managerTabId = self.id;
  managerWindowId = self.windowId;

  await loadSettings();
  await loadAllWindows();
  await captureAllPreviews();
  checkForCrashRecovery();
  setupAutoRefresh();
})();
