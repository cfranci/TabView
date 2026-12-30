# Test plan TABV-round-1 (cf-flow MVP formalization)

Tier: MVP. Tokens from `flow trace --token`. Commands (from `tests/`): `npm run test:unit`, `npm run test:e2e`, or batches of 5: `npm run batches:unit` or `npm run batches:e2e`.

## Traced by new tests (tokened, `tests/unit/req-trace.test.js`)

- REQ-008#a29a | happy | unit | `tests/unit/req-trace.test.js::empty tab list...`
- REQ-009#a976 | edge | unit | `tests/unit/req-trace.test.js::tabs with no URL or title...`
- REQ-010#d0d3 | happy | unit | `tests/unit/req-trace.test.js::production manifest has a plain name...` (production identity: unframed icon, no DEV/TEST name)
- REQ-011#ec43 | happy | unit | `tests/unit/req-trace.test.js::manifest has no banned permission...`
- REQ-012#b216 | happy | unit | `tests/unit/req-trace.test.js::store zip file list...`
- REQ-013#310d | happy | unit | `tests/unit/req-trace.test.js::every env var the helper reads...`
- REQ-014#4928 | happy | unit | `tests/unit/req-trace.test.js::CI runs the unit suite...`
- REQ-019#a475 | happy | unit | `tests/unit/req-trace.test.js::DEV and TEST builds get a marked name and a solid colored frame...` (builds via `scripts/build-env.py`)
- REQ-020#8710 | edge | unit | `tests/unit/req-trace.test.js::the DEV and TEST frame colors differ...` (fail-before: set TEST color equal to DEV, test fails)
- REQ-021#ce5f | edge | unit | `tests/unit/req-trace.test.js::building DEV or TEST leaves the committed manifest and icon untouched`
- REQ-022#7531 | edge | unit | `tests/unit/req-trace.test.js::every script manager.html loads is in the store zip list...` (fail-before: drop manager-init.js, or a background-*.js file the service worker imports, from the zip list; test fails)
- REQ-023#51d8 | happy | e2e | `tests/e2e/manager.test.js` (render, manager tab hidden, search by title/URL, HTML escaped)
- REQ-023#1b5d | edge | e2e | `tests/e2e/manager.test.js::the idle badge sits on the preview and never overlaps the RAM badge` (fail-before: idle badge `bottom: 8px` overlapped the info bar)
- REQ-024#9bf6 | happy | e2e | `tests/e2e/manager.test.js` (Refresh All Captures; chrome:// tab reported skipped)

## Covered by existing tests, token not yet added (Round 2: add tokens when each test is next touched, to avoid marker-only diffs)

- REQ-001#13d7, REQ-002#2c4c, REQ-003#62c6, REQ-004#f91d, REQ-005#ce57, REQ-006#8733, REQ-007#e1a8 | unit | TOKENED in Round 4 in test names in `tests/unit/organize.test.js` (smart/account/project mode, parseRules, detectAccounts, detectProjects, suggestCloses, never-suggest rules)
- REQ-015#ed9c | e2e | `tests/e2e/ai.test.js` ("with no key, AI buttons are disabled...")
- REQ-016#6a94 | e2e | `tests/e2e/sessions.test.js`
- REQ-017#d079 | e2e | TOKENED in Round 4 (group, discard, close, merge test names) | `tests/e2e/tab-actions.test.js`, `tests/e2e/manager.test.js`
- REQ-018#080f | e2e | TOKENED in Round 4 (connect tests) | `tests/e2e/local-models.test.js`

## Round 3 results

- Unit: 31 tests in 7 batches of 5: all pass.
- E2E: 123 tests in 27 batches of 5, each run alone: all pass; the manager page logged no errors.
- `manager.js` split by section into `manager-settings.js`, `manager-ai.js`, `manager-organize.js`, `manager-actions.js`, `manager-sessions.js`, `manager-init.js` (startup, loads last) next to `manager-dnd.js`; `manager.js` went from 2257 to 848 lines. REQ-022 guards the file lists.
- Batch-of-5 failure on the second split: ai batch 1 failed (5 tests, cards never rendered). Drill-down showed the page threw `mergeAllWindows is not defined`: the Button listeners block in `manager.js` ran before the new file defined the function. Root cause fixed by moving that block into `manager-actions.js`; rerun passed. Rule: top-level code that wires a listener to a function must live in the same file or a later one.
- All JavaScript moved to `src/` (manifest, HTML, CSS, icon stay at the root so Load unpacked on the repo folder is unchanged). Unit 31/31 and e2e 123/123 pass in batches of 5 after the move.
- Build: `scripts/build-store-zip.sh` packages `src/` files and passes its checks.

## Round 2 results (historical)

- Unit: 30 tests (27 + 3 new frame tests) in 6 batches of 5: all pass.
- E2E: 123 tests in 27 batches of 5, each batch run alone (no prior-test replay): all pass. Whole-suite run also passes.
- Coupling fixed: `ai.test.js` tests 11-15 now reset their own state (`resetForAi`); tests 16 and 19 seed their own provider and key state; `sessions.test.js` tests 7, 8, 9 seed a session (`seedSession`). Isolated batch failures found and fixed on the way: ai batch 3 (5 tests), ai batch 4 (2 tests), sessions batch 19 (3 tests).
- `manager.js` drag and drop moved to `manager-dnd.js` with no behavior change; the drag and drop e2e tests still pass.
- Manual: open `build/TabView-DEV` and `build/TabView-TEST` unpacked in Chrome and confirm the toolbar icon shows the orange or blue frame (style confirmation is a Needs CF item).

## Round 1 results (historical)

- Unit: 27 tests (20 existing + 7 new) in 6 batches of 5: all pass.
- E2E: 123 tests in 27 batches of 5 (prefix replay): all pass. Whole-suite run: 123/123.
- Batch-of-5 finding: the first e2e batch run in isolation failed in batch 3 of `ai.test.js` (tests 11 to 15). Drill-down showed all five fail when run without the earlier tests in the file, because they depend on state (the fake model setup and saved settings) left by earlier tests. That breaks the "order-independent" rule in TESTING-METHODOLOGY section 5. The runner now replays prior tests per batch; the underlying order dependence is listed for Round 2.

- [ ] `flow check` trace clean: new REQ tokens present; existing REQs UNCOVERED (warn on MVP)
- [ ] Stale or removed requirements: none removed in this round
- [ ] Bug: none
- [ ] Manual: confirm in Chrome that a DEV/TEST build (when one exists) shows a framed icon; none exists today


## Round 4

- Tokens added to test names: REQ-001..007 (unit `organize.test.js`), REQ-017 (`tab-actions.test.js`), REQ-018 (`local-models.test.js`); `tests/e2e/organize.test.js` header carries REQ-001/002. Existing tests only; no new tests were needed.
- `screenshot.png` regenerated with dummy tab titles via `node tests/e2e/screenshot-dummy.js ../screenshot.png` (run from `tests/`). Not uploaded anywhere.
- Superseded in Round 5: `manager.test.js` is now tokened (REQ-023/024). `harness.js`, `run-batches.js` and `package.json` are test support, not behavior under test, so they carry no REQ token.

## Round 5

- Blocker from the Round 4 review: no fully green e2e run. Evidence: machine load average was 90 to 215 on an 18-core Mac (`uptime`, 32 logged-in users, other apps busy), and failures were timeouts that moved between files. Under that load, `manager.test.js` failed 9 of 23 tests with the old harness; the same file passed 23/23 after the harness change below, with no assertion edited.
- Harness changes (assertions identical; waits only get longer and stop as soon as true): every wait and Playwright default timeout is multiplied by a load scale (`os.loadavg()` over core count, 1 to 8, or `TABVIEW_TIMEOUT_SCALE`); explicit per-test timeouts (the four 30000 ms toast waits) scale too; `waitToast` now reads a toast log kept by an in-page MutationObserver, because the toast is on screen only ~2.2 s and 100 ms polling missed it under load; a toast dismissed on purpose by a test is forgotten, so a wait never returns the previous action's toast; `chrome://theme/` console lines (Chromium's own logo fetch) are not counted as page errors; `test:e2e` runs files one at a time (`--test-concurrency=1`).
- One real failure was found on the way (`organizing twice reports there is nothing to do`): my first `waitToast` rewrite returned the previous toast. Fixed in the harness (dismissals), not by editing the test.
- New requirements REQ-023 (render, search, escape) and REQ-024 (capture, skipped not failed) tokened in `tests/e2e/manager.test.js`. All 24 REQs now have a token.
- `src/manager.js` split: 849 to 461 lines; rendering, cards and selection moved unchanged into `src/manager-render.js` (389 lines), added to `manager.html`, the store zip list and the DEV/TEST builder (REQ-022 guards this).
- `screenshot.png` retaken (`tests/e2e/screenshot-dummy.js`): toast gone, titles centered and not clipped, all 12 cards visible, 45 KB. The fixture server takes optional `fs`, `m`, `c` query params for heading size only.

## Round 6

- `src/background.js` (755 lines) split with no logic change into the entry/message router (`background.js`, 91 lines) and `background-providers.js` (model lists, API keys, local servers), `background-sessions.js` (auto-save and saved sessions), `background-capture.js` (screenshots and RAM), `background-ai.js` (AI features). The service worker loads them with `importScripts` (shared global scope, same order as before). Line multiset of the old file equals the new files except 4 added lines (header comment, importScripts).
- REQ-022 test now also reads the `importScripts` list from `background.js` and requires each file in the zip list, the DEV/TEST builder and on disk. `build-store-zip.sh`, `build-env.py` and `CLAUDE.md` updated.
- Card layout bug: the idle badge ("now") was positioned against the card and sat on the info bar over the RAM badge ("1 MB"); it now sits on the preview. New e2e test REQ-023#1b5d checks the boxes do not intersect.
- `waitToast`: a toast already matched by an earlier wait is spent, so a same-text toast from the previous action within 2.2s cannot satisfy a later wait. No assertion changed.
- Open product questions and branch/merge decisions are unchanged and left for CF.
- Hang found and fixed during Round 6: the first `waitToast` tightening (spent toasts) made `Cmd/Ctrl+R re-captures...` wait forever, because the in-page observer did not log a same-text toast re-shown while the old one was still visible (`toast()` rewrites the text but the words match). The observer now logs any text rewrite of the toast element. No assertion changed. `run-batches.js` and `test:e2e` also pass `--test-timeout=300000` so a stuck Chromium fails a test instead of hanging the run (before, node's default was no limit).
- Round 6 results: unit 7 batches / 31 tests pass; e2e 27 batches / 124 tests pass; full `npm run test:e2e` 124 pass, 0 fail, 0 skipped, 0 todo.
- Round 6 screenshot.png retaken: idle badge no longer overlaps RAM badge.
