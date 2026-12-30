#!/usr/bin/env node
// Batch-of-5 failure isolation. Usage: node run-batches.js unit|e2e|<glob dir>
// Runs tests five at a time. When a batch fails, stops, re-runs each of those five
// alone to name the exact failing tests, and exits 1.
// Every batch runs alone. Pass --replay to run each batch after the tests before it in the
// same file instead (a fallback for debugging a test that really needs earlier state).
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const dir = path.join(__dirname, process.argv[2] || "unit");
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const files = fs.readdirSync(dir).filter(f => f.endsWith(".test.js")).sort();
const ordered = process.argv.includes("--replay");
const jobs = [];
for (const f of files) {
  const names = [...fs.readFileSync(path.join(dir, f), "utf8").matchAll(/^test\((["'])(.*?)\1\s*,/gm)].map(m => m[2]);
  for (let i = 0; i < names.length; i += 5) jobs.push({ file: path.join(dir, f), names: names.slice(i, i + 5), prior: ordered ? names.slice(0, i) : [] });
}
// A hung Chromium must fail a test, not stall the whole run forever (node's default is no limit).
const TEST_TIMEOUT_MS = process.env.TABVIEW_TEST_TIMEOUT_MS || "300000";
const run = (file, names) => spawnSync(process.execPath,
  ["--test", `--test-timeout=${TEST_TIMEOUT_MS}`, ...names.map(n => `--test-name-pattern=^${esc(n)}$`), file],
  { cwd: __dirname, encoding: "utf8" });
let batch = 0, total = 0;
for (const job of jobs) {
  batch++;
  const r = run(job.file, [...job.prior, ...job.names]);
  const ok = r.status === 0;
  total += job.names.length;
  console.log(`batch ${batch} [${path.basename(job.file)}] ${job.names.length} tests: ${ok ? "PASS" : "FAIL"}`);
  if (ok) continue;
  console.log("drilling into this batch:");
  for (const n of job.names) {
    const one = run(job.file, [...job.prior, n]);
    console.log(`  ${one.status === 0 ? "PASS" : "FAIL"}  ${n}`);
    if (one.status !== 0) console.log((one.stdout || one.stderr).split("\n").filter(l => /error|expected|actual|not ok|✖/i.test(l)).slice(0, 8).map(l => "      " + l).join("\n"));
  }
  process.exit(1);
}
console.log(`all ${batch} batches passed (${total} tests)`);
