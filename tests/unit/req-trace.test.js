// REQ-traced tests (see ../../REQUIREMENTS.md). Token = REQ id + hash of the requirement line.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const O = require("../../organize.js");

const ROOT = path.resolve(__dirname, "../..");
const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
const manifest = JSON.parse(read("manifest.json"));

test("REQ-008#a29a empty tab list gives empty results and does not throw", () => {
  assert.deepEqual(O.sortTabs([], "smart", [], O.detectAccounts([]), O.detectProjects([])), []);
  assert.deepEqual(O.suggestCloses([], Date.now()), []);
});

test("REQ-009#a976 tabs with no URL or title are handled and keep tab order", () => {
  const tabs = [{ id: 1, index: 0 }, { id: 2, index: 1, url: "", title: "" }, { id: 3, index: 2 }];
  const sorted = O.sortTabs(tabs, "smart", [], O.detectAccounts(tabs), O.detectProjects(tabs));
  assert.deepEqual(sorted.map(t => t.id), [1, 2, 3]);
  assert.deepEqual(O.suggestCloses(tabs, Date.now()), []);
});

test("REQ-010#d0d3 production manifest has a plain name and an unframed 128px PNG icon", () => {
  assert.equal(manifest.name, "TabView");
  assert.doesNotMatch(manifest.name, /\b(dev|test)\b/i);
  assert.equal(manifest.icons["128"], "icon128.png");
  const png = fs.readFileSync(path.join(ROOT, "icon128.png"));
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [128, 128]);
});

test("REQ-011#ec43 manifest has no banned permission and no required wildcard host", () => {
  for (const banned of ["nativeMessaging", "contextMenus", "webRequest", "cookies", "history"]) {
    assert.ok(!manifest.permissions.includes(banned), `banned permission: ${banned}`);
  }
  const wide = ["<all_urls>", "*://*/*", "http://*/*", "https://*/*"];
  assert.deepEqual(manifest.host_permissions.filter(h => wide.includes(h)), []);
  assert.ok(manifest.optional_host_permissions.includes("https://*/*"));
});

test("REQ-012#b216 store zip file list exists and excludes dev, test, and native files", () => {
  const list = read("scripts/build-store-zip.sh").match(/^FILES=\(([^)]*)\)/m);
  assert.ok(list, "FILES=(...) not found in build script");
  const files = list[1].trim().split(/\s+/);
  assert.ok(files.includes("manifest.json"));
  for (const f of files) {
    assert.ok(fs.existsSync(path.join(ROOT, f)), `missing: ${f}`);
    assert.doesNotMatch(f, /^(tests|swipe-helper|build)\/|\.(py|sh|command|bat|swift)$/);
  }
});

test("REQ-013#310d every env var the helper reads is listed in .env.example without a value", () => {
  const used = new Set([...read("swipe-helper/TabSwipe.swift").matchAll(/environment\["([A-Z0-9_]+)"\]/g)].map(m => m[1]));
  assert.ok(used.size > 0, "expected the helper to read at least one env var");
  const example = read(".env.example").split("\n").filter(l => /^[A-Z0-9_]+=/.test(l));
  const listed = new Map(example.map(l => l.split("=", 2)));
  for (const name of used) {
    assert.ok(listed.has(name), `${name} missing from .env.example`);
    assert.equal(listed.get(name), "", `${name} must not carry a value`);
  }
});

test("REQ-014#4928 CI runs the unit suite with node --test on a pinned Node version", () => {
  const wf = read(".github/workflows/test.yml");
  assert.match(wf, /node-version:\s*\d+/);
  assert.match(wf, /node --test\s+"unit\/\*\.test\.js"/);
  assert.match(wf, /pull_request/);
});
