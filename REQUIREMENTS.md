# REQUIREMENTS — TabView

- **Question 1 — MVP?** yes (formalization build; existing codebase kept, not rewritten). The repo name does not end in `-mvp`; see Open questions.
- **Tier:** MVP / prototype
- **Project type:** Browser extension (Chrome, Manifest V3) with an optional macOS swipe helper
- **Branch rule:** MVP = through `dev`, skip `testing`, then CF chooses `dev` or `main`. No `dev` branch exists yet, and nothing is pushed until CF chooses.
- **Goal:** Show every open Chrome tab as a visual preview grid so the user can see, search, organize, group, and close tabs and windows from one place.
- **YouTrack prefix:** TABV
- **Platforms:** Chrome (MV3 extension); macOS helper (`swipe-helper/`, optional, not in the store zip)
- **Stack:** Vanilla JavaScript (no build step), Node `node:test` for unit tests, Playwright for browser tests
- **Repos:** `cfranci/TabView` (single repo; no backend)

## Account manifest

Names only. No secrets.

| Service | Account / org / project | Notes |
|---|---|---|
| GitHub | cfranci/TabView | Source of truth for code |
| Domain / Cloudflare | none | Privacy policy not yet hosted (TABV-12) |
| Database | none | All data in `chrome.storage` on the device |
| Hosting | Chrome Web Store | Listing not yet published |
| Email | none | |
| Payments | none | |
| Auth | none | User supplies their own AI key or local model |
| Analytics | none | The extension sends no telemetry |

## Roles

- User: installs the extension and manages their own tabs.

## Use cases

### UC-1 See and act on all tabs
- **Actor:** User
- **Flow:** Open TabView, see a preview card per tab, search, select, group, discard, close, merge windows.
- **Edge cases:** Discarded tabs, many windows, tabs with empty URLs.

### UC-2 Organize tabs without AI
- **Actor:** User
- **Flow:** Choose smart, account, or project order; apply order rules; review rule-based close suggestions.
- **Edge cases:** Empty tab list, tabs with no URL, ties.

### UC-3 Organize tabs with AI
- **Actor:** User
- **Flow:** Add an Anthropic or OpenRouter key, or point at a local model; use auto-group, search, and summaries.
- **Edge cases:** No key, wrong key prefix, no model chosen.

### UC-4 Ship to the Chrome Web Store
- **Actor:** Maintainer
- **Flow:** Build the store zip from committed files and check its permissions.
- **Edge cases:** Dev or native files leaking into the zip.

## Non-goals

- A hosted backend or OpenAPI service (the extension talks only to the user's chosen AI provider).
- Telemetry or analytics.
- Supporting browsers other than Chrome.

## Integrations

- Anthropic API and OpenRouter, using the user's own key.
- Local OpenAI-compatible servers (Ollama, LM Studio, llama.cpp, Jan) on localhost or the user's network.

## OpenAPI contract

- Stub: none (frontend-only MVP; no backend exists).

## Environment identity (CF standing rule)

Any app or account icon for a non-production environment must carry a visible **DEV** or **TEST** border frame. An unframed icon means production. `icon128.png` is the production icon and stays unframed. A dev or test build must ship a framed icon and a name with a DEV or TEST marker. `scripts/build-env.py dev|test` builds a loadable copy under `build/` with an orange (DEV) or blue (TEST) 10px border and a labeled bottom band (default style chosen in Round 2; style confirmation is a Needs CF item).

## Acceptance criteria

One line each (the check hashes the line). Never reuse or renumber an ID; mark `[removed]` or `[superseded:REQ-###]` instead of deleting.

- REQ-001 [active] Given tabs and order rules, When sorted in smart mode, Then rule matches come first, then type, then site, then account, and ties keep tab order.
- REQ-002 [active] Given tabs with detected accounts or projects, When sorted in account or project mode, Then each group stays together and unknown ones come last.
- REQ-003 [active] Given order-rule text, When parsed, Then names, patterns, comments, and bare patterns are read and empty input gives no rules.
- REQ-004 [active] Given Gmail-style titles and URLs, When accounts are detected, Then each tab maps to its email by its /u/N index.
- REQ-005 [active] Given repo, dev-server, and hosting tabs, When projects are detected, Then related tabs share a project and very short names are not spread.
- REQ-006 [active] Given duplicate tabs, When close suggestions are built, Then the most recently used or pinned or active copy is kept and the rest are flagged with a reason.
- REQ-007 [active] Given pinned, active, or audible tabs, When close suggestions are built, Then they are never suggested.
- REQ-008 [active] Given no tabs, When sorted or checked for close suggestions, Then the result is empty and nothing throws.
- REQ-009 [active] Given a tab with no URL or title, When sorted or checked for close suggestions, Then it is handled without throwing and keeps a stable place.
- REQ-010 [active] Given the production manifest, When inspected, Then its name is exactly TabView with no DEV or TEST marker and its icon is the unframed 128x128 production icon.
- REQ-011 [active] Given the production manifest, When inspected, Then it requests no banned permission and declares no wildcard host except as optional.
- REQ-012 [active] Given the store zip file list in the build script, When compared with the repo, Then every listed file exists and no dev, test, or native file is listed.
- REQ-013 [active] Given the macOS helper reads an environment variable, When a maintainer looks for it, Then `.env.example` lists it with a one-line purpose and no secret value.
- REQ-014 [active] Given the unit tests, When CI runs on push or pull request, Then it runs `node --test` for the unit suite on a pinned Node version.
- REQ-015 [active] Given no AI key, When the manager page loads, Then AI buttons are disabled and the AI search toggle points to Settings.
- REQ-016 [active] Given saved sessions, When the user saves and restores, Then the tabs are recreated and crash-recovery snapshots stay local.
- REQ-017 [active] Given selected tabs, When the user groups, discards, closes, or merges windows, Then the real Chrome tabs and groups change to match.
- REQ-018 [active] Given a local model server address, When the user connects, Then models are listed, the first is picked, and AI features are enabled.
- REQ-019 [active] Given a DEV or TEST build is made with `scripts/build-env.py`, When its manifest and icon are inspected, Then the name carries a DEV or TEST marker and the 128px icon has a solid colored border on all four edges with a DEV or TEST label.
- REQ-020 [active] Given the DEV frame, the TEST frame, and the production icon, When their outer edge pixels are compared, Then the DEV and TEST colors differ from each other and from every production edge pixel.
- REQ-021 [active] Given a DEV or TEST build is made, When it finishes, Then the committed manifest.json and icon128.png are unchanged and the output is a separate folder under build/.
- REQ-022 [active] Given the scripts that manager.html loads, When compared with the store zip file list, Then every local script is packaged and the DEV/TEST builder copies the same files.
- REQ-023 [active] Given open tabs, When the manager page loads or the user searches, Then one card per tab shows its title and URL, the idle badge never overlaps the RAM badge, the manager tab is never listed, search filters by title or URL, and HTML in a title is shown as text.
- REQ-024 [active] Given open tabs, When the user refreshes captures, Then every capturable tab gets a real screenshot and a RAM reading, and tabs that cannot be captured are reported as skipped, not failed.

## Open questions

Each unanswered item is a `Needs CF` YouTrack task. Do not guess.

- [ ] Should the repo be renamed with a `-mvp` suffix, or is TabView treated as production (dev → testing → main)? → Needs CF
- [ ] Which release source for the store: branch v3.2 or main v3.1 (existing TABV-4)? → TABV-4
- [ ] Create `dev` branch from `main`, and push this work branch? → Needs CF
- [x] `screenshot.png` compressed (Round 2) and replaced with dummy tab titles (Round 4, `tests/e2e/screenshot-dummy.js`). Confirm it is fine for the public listing → Needs CF
- [ ] Is the macOS swipe helper in scope for the product, or a separate project? → Needs CF
- [ ] Confirm the DEV/TEST frame style (orange DEV, blue TEST, 10px border plus labeled band, `scripts/build-env.py`) or give a different style → Needs CF
