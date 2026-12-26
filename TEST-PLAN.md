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

## Covered by existing tests, token not yet added (Round 2: add tokens when each test is next touched, to avoid marker-only diffs)

- REQ-001#13d7, REQ-002#2c4c, REQ-003#62c6, REQ-004#f91d, REQ-005#ce57, REQ-006#8733, REQ-007#e1a8 | unit | `tests/unit/organize.test.js` (smart/account/project mode, parseRules, detectAccounts, detectProjects, suggestCloses, never-suggest rules)
- REQ-015#ed9c | e2e | `tests/e2e/ai.test.js` ("with no key, AI buttons are disabled...")
- REQ-016#6a94 | e2e | `tests/e2e/sessions.test.js`
- REQ-017#d079 | e2e | `tests/e2e/tab-actions.test.js`, `tests/e2e/manager.test.js`
- REQ-018#080f | e2e | `tests/e2e/local-models.test.js`

## Round 1 results

- Unit: 27 tests (20 existing + 7 new) in 6 batches of 5: all pass.
- E2E: 123 tests in 27 batches of 5 (prefix replay): all pass. Whole-suite run: 123/123.
- Batch-of-5 finding: the first e2e batch run in isolation failed in batch 3 of `ai.test.js` (tests 11 to 15). Drill-down showed all five fail when run without the earlier tests in the file, because they depend on state (the fake model setup and saved settings) left by earlier tests. That breaks the "order-independent" rule in TESTING-METHODOLOGY section 5. The runner now replays prior tests per batch; the underlying order dependence is listed for Round 2.

- [ ] `flow check` trace clean: new REQ tokens present; existing REQs UNCOVERED (warn on MVP)
- [ ] Stale or removed requirements: none removed in this round
- [ ] Bug: none
- [ ] Manual: confirm in Chrome that a DEV/TEST build (when one exists) shows a framed icon; none exists today
