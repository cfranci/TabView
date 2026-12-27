// Not a test (no .test.js suffix): renders the manager with dummy fixture tabs
// and writes screenshot.png. Usage: node tests/e2e/screenshot-dummy.js [out.png]
const { launch } = require("./harness");
const out = process.argv[2] || "screenshot.png";
(async () => {
  const h = await launch();
  try {
    const titles = ["Quarterly Planning Doc", "Inbox (3)", "Team Calendar", "Design Mockups", "Project Roadmap", "Release Notes v2", "Budget Spreadsheet", "Research Notes", "Sprint Board", "Style Guide", "Meeting Agenda", "Photo Gallery"];
    await h.open(titles.map((t, i) => ({ slug: `demo${i}`, title: t })));
    await h.page.click("#captureAll").catch(() => {});
    await h.settled();
    await h.page.setViewportSize({ width: 1700, height: 900 });
    await h.page.screenshot({ path: out });
    console.log("wrote", out);
  } finally { await h.close(); }
})();
