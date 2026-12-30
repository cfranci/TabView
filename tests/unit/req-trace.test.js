// REQ-traced tests (see ../../REQUIREMENTS.md). Token = REQ id + hash of the requirement line.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const O = require("../../src/organize.js");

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

// ── DEV/TEST environment frame (REQ-019..021). Needs python3 + Pillow, a maintainer tool. ──
const { spawnSync } = require("node:child_process");
const os = require("node:os");
const py = (...args) => {
  const r = spawnSync("python3", [path.join(ROOT, "scripts/build-env.py"), ...args], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};
const inspect = png => JSON.parse(py("--inspect", png));
const buildEnv = env => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), `tabview-${env}-`));
  py(env, "--out", out);
  return out;
};

test("REQ-019#a475 DEV and TEST builds get a marked name and a solid colored frame on all four edges", () => {
  for (const [env, label] of [["dev", "DEV"], ["test", "TEST"]]) {
    const out = buildEnv(env);
    const m = JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8"));
    assert.equal(m.name, `TabView (${label})`);
    const ring = inspect(path.join(out, "icon128.png"));
    assert.deepEqual(ring.size, [128, 128]);
    assert.equal(ring.edge_colors.length, 1, "one solid color all around the edge");
    assert.match(ring.edge_colors[0], /ff$/, "fully opaque frame");
  }
});

test("REQ-020#8710 the DEV and TEST frame colors differ from each other and from the production icon edge", () => {
  const dev = inspect(path.join(buildEnv("dev"), "icon128.png")).edge_colors;
  const tst = inspect(path.join(buildEnv("test"), "icon128.png")).edge_colors;
  const prod = inspect(path.join(ROOT, "icon128.png")).edge_colors;
  assert.notDeepEqual(dev, tst);
  for (const c of [...dev, ...tst]) assert.ok(!prod.includes(c), `${c} appears on the production edge`);
});

test("REQ-021#ce5f building DEV or TEST leaves the committed manifest and icon untouched", () => {
  const before = ["manifest.json", "icon128.png"].map(f => fs.readFileSync(path.join(ROOT, f)));
  const out = buildEnv("dev");
  const after = ["manifest.json", "icon128.png"].map(f => fs.readFileSync(path.join(ROOT, f)));
  assert.deepEqual(after, before);
  assert.notDeepEqual(fs.readFileSync(path.join(out, "icon128.png")), before[1], "the built icon is a different file");
  assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8")).name, "TabView");
  assert.throws(() => { py("prod"); }, /Usage|Build a loadable|status/s, "unknown env is refused");
});

test("REQ-022#7531 every script manager.html loads is in the store zip list and the DEV/TEST builder", () => {
  const html = read("manager.html");
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  assert.ok(scripts.includes("src/manager.js") && scripts.length >= 2);
  const zip = read("scripts/build-store-zip.sh").match(/^FILES=\(([^)]*)\)/m)[1].trim().split(/\s+/);
  const env = [...read("scripts/build-env.py").match(/^FILES = \[([^\]]*)\]/m)[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
  for (const f of scripts) {
    assert.ok(zip.includes(f), `${f} missing from build-store-zip.sh`);
    assert.ok(env.includes(f), `${f} missing from build-env.py`);
    assert.ok(fs.existsSync(path.join(ROOT, f)), `${f} does not exist`);
  }
  assert.deepEqual([...zip].sort(), [...env].sort(), "zip and DEV/TEST builder ship the same files");
  // The service worker loads its feature files with importScripts; they must ship too.
  const sw = read("src/background.js").match(/importScripts\(([^)]*)\)/)[1];
  const swFiles = [...sw.matchAll(/"([^"]+)"/g)].map(m => "src/" + m[1]);
  assert.ok(swFiles.length >= 4);
  for (const f of swFiles) {
    assert.ok(zip.includes(f), `${f} missing from build-store-zip.sh`);
    assert.ok(env.includes(f), `${f} missing from build-env.py`);
    assert.ok(fs.existsSync(path.join(ROOT, f)), `${f} does not exist`);
  }
});
