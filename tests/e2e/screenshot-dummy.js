// Not a test (no .test.js suffix): renders the manager with dummy fixture tabs
// and writes screenshot.png. Usage: node tests/e2e/screenshot-dummy.js [out.png]
const { launch } = require("./harness");
const out = process.argv[2] || "screenshot.png";
(async () => {
  const h = await launch();
  try {
    const titles = ["Quarterly Planning Doc", "Inbox (3)", "Team Calendar", "Design Mockups", "Project Roadmap", "Release Notes v2", "Budget Spreadsheet", "Research Notes", "Sprint Board", "Style Guide", "Meeting Agenda", "Photo Gallery"];
    await h.open(titles.map((t, i) => ({ url: h.fixture(`demo${i}`, t) + "&fs=44&m=90&c=1" })));
    await h.page.click("#captureAll").catch(() => {});
    await h.settled();
    await h.page.waitForFunction(() => document.getElementById("toast").classList.contains("hidden") && getComputedStyle(document.getElementById("toast")).opacity === "0");
    await h.page.setViewportSize({ width: 1700, height: 1150 });
    await h.page.screenshot({ path: out });
    console.log("wrote", out);
  } finally { await h.close(); }
})();
