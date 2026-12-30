# TabView

Chrome MV3 extension: visual tab grid, organizer, AI features. No build step, no backend. Layout: `manifest.json`, `manager.html`, `manager.css`, `icon128.png` at the root (so Load unpacked on the repo folder still works); all JavaScript in `src/`. Source files in `src/`: `manager.js` (core state, sorting, search, capture, tab events), `manager-render.js` (grid, cards, selection), `manager-dnd.js`, `manager-settings.js`, `manager-actions.js`, `manager-sessions.js`, `manager-ai.js`, `manager-organize.js`, `manager-init.js` (loads last), `organize.js`, `background.js` (service-worker entry and message router; loads `background-providers.js`, `background-sessions.js`, `background-capture.js`, `background-ai.js` with `importScripts`, which are not in `manager.html`). Add any new script to `manager.html` (as `src/...`), `scripts/build-store-zip.sh`, and `scripts/build-env.py` (REQ-022 checks this). Scripts share globals and load in the order in `manager.html`; top-level code that wires a listener to a function must be in the same file as that function or a later one.

## cf-flow

Follows `~/Projects/cf-flow` (`WORKFLOW.md`, `TESTING-METHODOLOGY.md`). Tier: MVP.

- Requirements: `REQUIREMENTS.md` (`REQ-###` lines). Test plan: `TEST-PLAN.md`. Tag tests with `REQ-####hash` (`flow trace --token REQ-###`).
- Branches: MVP goes through `dev`, then CF chooses `dev` or `main`. Never push or merge without CF.
- Tests (from `tests/`): `npm run test:unit`, `npm run test:e2e`. Batches of 5 for failure isolation: `npm run batches:unit` or `npm run batches:e2e`.
- Environment icon rule: any non-production build or account icon must carry a visible DEV or TEST border frame. An unframed icon means production (`icon128.png`). `python3 scripts/build-env.py dev|test` builds a framed copy under `build/` (needs Pillow).
- Open product questions are in `REQUIREMENTS.md` under Open questions; do not guess them.
