const CAPTURE_TIMEOUT_MS = 6000;   // per-tab ceiling so one bad tab can't stall a refresh
const CAPTURE_CONCURRENCY = 5;     // tabs captured in parallel
const RESTRICTED_URL_RE = /^(chrome|edge|about|devtools|chrome-extension|view-source|file):/i;

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(label || "Timed out")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Returns true if a tab can't possibly produce a screenshot (no live renderer or
// a page the debugger can't attach to). These show up as blank previews, so we
// skip them up front and let the card keep its favicon placeholder.
function uncapturableReason(tab) {
  if (!tab) return "gone";
  if (tab.discarded) return "paused";
  if (tab.status === "unloaded") return "unloaded";
  const url = tab.url || "";
  if (RESTRICTED_URL_RE.test(url)) return "restricted";
  if (/^https:\/\/(chrome\.google\.com\/webstore|chromewebstore\.google\.com)/.test(url)) return "restricted";
  return null;
}

async function captureTabViaDebugger(tabId) {
  let tab;
  try {
    tab = await chrome.tabs.get(tabId);
  } catch {
    return { success: false, error: "gone", skipped: true, jsHeapUsed: 0 };
  }
  const skip = uncapturableReason(tab);
  if (skip) return { success: false, error: skip, skipped: true, jsHeapUsed: 0 };

  let attached = false;
  try {
    await withTimeout(chrome.debugger.attach({ tabId }, "1.3"), CAPTURE_TIMEOUT_MS, "attach timeout");
    attached = true;

    // Bound the capture to the viewport so background/long pages don't render a
    // giant full-document image (slow + memory-heavy).
    let clip;
    try {
      const lm = await withTimeout(
        chrome.debugger.sendCommand({ tabId }, "Page.getLayoutMetrics"),
        CAPTURE_TIMEOUT_MS, "layout timeout"
      );
      const vp = lm.cssVisualViewport || lm.visualViewport || lm.cssLayoutViewport || lm.layoutViewport || {};
      const w = Math.round(vp.clientWidth || 1280);
      const h = Math.round(vp.clientHeight || 800);
      clip = { x: 0, y: 0, width: w, height: h, scale: 1 };
    } catch (_) {}

    // captureBeyondViewport:true uses the document-render path, which produces a
    // real image for backgrounded tabs instead of the blank compositor surface.
    const shotParams = { format: "jpeg", quality: 55, captureBeyondViewport: true };
    if (clip) shotParams.clip = clip;

    const result = await withTimeout(
      chrome.debugger.sendCommand({ tabId }, "Page.captureScreenshot", shotParams),
      CAPTURE_TIMEOUT_MS, "screenshot timeout"
    );

    let jsHeapUsed = 0;
    try {
      await chrome.debugger.sendCommand({ tabId }, "Performance.enable");
      const metrics = await chrome.debugger.sendCommand({ tabId }, "Performance.getMetrics");
      await chrome.debugger.sendCommand({ tabId }, "Performance.disable");
      const heap = metrics.metrics.find(m => m.name === "JSHeapUsedSize");
      if (heap) jsHeapUsed = heap.value;
    } catch (_) {}

    return {
      success: true,
      dataUrl: "data:image/jpeg;base64," + result.data,
      jsHeapUsed,
    };
  } catch (e) {
    return { success: false, error: e.message, jsHeapUsed: 0 };
  } finally {
    if (attached) {
      try { await chrome.debugger.detach({ tabId }); } catch (_) {}
    }
  }
}

// Capture a batch with bounded concurrency. A worker pool pulls from the queue
// so the slowest tab never blocks the others, and each tab is timeout-guarded.
async function captureAllTabs(tabIds) {
  const results = {};
  const queue = tabIds.slice();
  async function worker() {
    while (queue.length) {
      const tabId = queue.shift();
      try {
        results[tabId] = await captureTabViaDebugger(tabId);
      } catch (e) {
        results[tabId] = { success: false, error: e.message, jsHeapUsed: 0 };
      }
    }
  }
  const pool = Array.from(
    { length: Math.min(CAPTURE_CONCURRENCY, tabIds.length) },
    () => worker()
  );
  await Promise.all(pool);
  return results;
}

async function getTabMemory(tabId) {
  try {
    await chrome.debugger.attach({ tabId }, "1.3");
    await chrome.debugger.sendCommand({ tabId }, "Performance.enable");
    const metrics = await chrome.debugger.sendCommand({ tabId }, "Performance.getMetrics");
    await chrome.debugger.sendCommand({ tabId }, "Performance.disable");
    await chrome.debugger.detach({ tabId });
    const heap = metrics.metrics.find(m => m.name === "JSHeapUsedSize");
    return heap ? heap.value : 0;
  } catch (e) {
    try { await chrome.debugger.detach({ tabId }); } catch (_) {}
    return 0;
  }
}

async function getTabsMemory(tabIds) {
  const results = {};
  for (const tabId of tabIds) {
    results[tabId] = await getTabMemory(tabId);
  }
  return results;
}

