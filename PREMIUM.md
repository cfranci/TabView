# PREMIUM — TabView

- **Status:** DEV / DRAFT for CF's review (CF-140). Nothing here is implemented. TabView 4.0.0 remains fully unlocked.
- **Base:** TabView 4.0.0 (`4f5b80e`)
- **Goal:** Keep everyday tab management free and charge for AI and advanced organization.
- **Payments:** Polar.sh (planned), the provider SimpleDictation already uses. Stripe and Square are not to be used.
- **Page:** `site/upgrade.html` (static draft, no checkout)

This proposal follows the style of `REQUIREMENTS.md`. The feature decisions below are recommendations for CF; none of them changes an existing acceptance criterion.

## Proposed free vs premium split

All features in this table exist in TabView 4.0.0.

| Feature | Free | Premium | Reference |
|---|---|---|---|
| Visual preview cards for every open window and tab, live updates, card sizes | Yes | Yes | REQ-023, REQ-024 |
| Jump to a tab, close one tab or selected tabs, copy URLs from the sidebar | Yes | Yes | UC-1, REQ-017 |
| Search by title or URL | Yes | Yes | REQ-023 |
| Sort by window order, RAM, or last used | Yes | Yes | UC-1 |
| Organize by type and site, using the default order rules (Gmail, Calendar), with undo | Yes | Yes | REQ-001 |
| Cleanup suggestions without AI: duplicates, empty new tabs, old search results, tabs not opened in a week (pinned, active, and audible tabs are never suggested) | Yes | Yes | REQ-006, REQ-007 |
| RAM usage and idle badges, discard tabs or pause a window or group | Yes | Yes | REQ-017, REQ-024 |
| Manual Chrome tab groups, drag and drop, rename windows, merge windows, export to a new window | Yes | Yes | REQ-017 |
| Crash recovery snapshots (auto-saved every 2 minutes), saving and restoring | Yes | Yes | REQ-016 |
| Clear saved API keys at any time | Yes | Yes | `PRIVACY.md` |
| Organize by logged-in account or by project | No | Yes | REQ-002, REQ-004, REQ-005 |
| Custom order rules | No | Yes | REQ-003 |
| AI auto-group, AI close suggestions, natural-language AI search, and hover summaries, using the user's own Anthropic or OpenRouter key or a local model (Ollama, LM Studio, llama.cpp, Jan) | No | Yes | UC-3, REQ-015, REQ-018 |
| Edit and reset custom AI prompts | No | Yes | UC-3 |
| Save new named sessions | No | Yes | REQ-016 |
| View, restore, or delete sessions that were already saved | Yes | Yes | REQ-016 |

- **No tab or window limits:** free users see every window and every tab.
- **AI costs:** Premium does not include AI usage credits. Users bring their own key (paid to Anthropic or OpenRouter) or run a local model.
- **Data safety:** ending a trial or subscription never closes tabs, deletes saved sessions, or deletes custom rules. Existing sessions remain restorable and deletable.
- **macOS swipe helper:** not assigned to a tier. Whether it is part of the product is still an open question in `REQUIREMENTS.md` (→ Needs CF).

## Future ideas (not built)

- **Future:** cross-device sync of saved sessions.
- **Future:** team or shared sessions.

## 30-day free trial

- Starts when the user chooses to start it, once per install.
- Unlocks all Premium features for 30 days.
- No card and no account required.
- Does not convert to a paid plan automatically. At the end, TabView returns to Free unless the user has bought Premium.
- Users who never start the trial can use Free indefinitely.

These trial details (opt-in start, no card, no automatic charge) are proposed defaults for CF to confirm.

## Pricing

**All prices are PLACEHOLDERS.** The billing options themselves also need CF's decision.

| Plan | Price | Checkout |
|---|---|---|
| Free | Free | None |
| Premium monthly | PLACEHOLDER: $X/mo | Polar.sh |
| Premium yearly | PLACEHOLDER: $Y/yr | Polar.sh |
| Premium lifetime (optional) | PLACEHOLDER: TBD | Polar.sh |

## Future license checks (not implemented)

Polar supports a [License Keys benefit](https://polar.sh/docs/features/benefits/license-keys), which issues a key to each buyer that the software can validate against Polar's API without running a separate license server.

1. The user buys Premium through a Polar.sh hosted checkout.
2. Polar issues a license key. The user pastes it into TabView Settings.
3. TabView validates the key with Polar, activates it if an activation limit is set, and stores the key and the last successful check in `chrome.storage.local`.
4. TabView checks periodically, for example once every 7 days (TBD). A refund, revocation, or ended subscription returns the user to Free.
5. If the device is offline, the cached result keeps Premium working for a grace period (length TBD).
6. The user manages or cancels the purchase and removes device activations through the Polar customer portal.
7. The trial start time is stored locally. This is simple but can be reset by reinstalling; acceptable for a low-friction trial unless CF decides otherwise.

Consequences to approve before building:

- `manifest.json` would need a host permission for Polar's license API. No Polar secret or organization access token may be shipped in the extension.
- `REQUIREMENTS.md` currently says the extension talks only to the user's chosen AI provider, and `PRIVACY.md` says no data leaves the device without AI. Both, plus `store-assets/listing.md`, would need updates before release. License checks must never send tab titles, URLs, screenshots, or AI keys.
- Test with Polar's sandbox before any live checkout.

## Packaging and open source

- `scripts/build-store-zip.sh` and `scripts/build-env.py` copy an explicit list of extension files. Neither includes `site/` or this document.
- TabView is distributed under the MIT License (`LICENSE`). A paywall in the store build would not prevent people from building the source themselves. See Open questions.

## Proposed acceptance criteria (draft only)

Unnumbered until CF approves. If approved, add them to `REQUIREMENTS.md` as new REQ IDs, starting at REQ-025.

- [proposed] Given a free user, When TabView opens, Then every window and tab is visible and switching, closing, basic sorting, organizing by type and site, and rule-based Cleanup work.
- [proposed] Given a user without a license, When the user starts the trial, Then all Premium features work for 30 days without a card.
- [proposed] Given a trial or license that has ended, When TabView opens, Then Premium actions are locked to free behavior and all saved sessions remain restorable.
- [proposed] Given a valid Polar license key, When the user activates it, Then Premium features unlock.

## Open questions

Each unanswered item is a `Needs CF` item in the style of `REQUIREMENTS.md`. Do not guess.

- [ ] Approve this free vs premium split? → Needs CF
- [ ] Should organizing by account or project be free, since neither uses AI? → Needs CF
- [ ] Should free users get one saved session, or any saved sessions? → Needs CF
- [ ] Should local-model AI stay free because it costs the user and TabView nothing? → Needs CF
- [ ] What are the prices, and which billing options should be offered (monthly, yearly, lifetime)? → Needs CF
- [ ] Should the 30-day trial start on request or automatically on install, and is a no-card trial acceptable? → Needs CF
- [ ] Should existing users keep everything free when Premium launches, or for a limited time? → Needs CF
- [ ] Are Polar license checks, and the related permission and privacy policy changes, acceptable? → Needs CF
- [ ] How many devices or browser profiles per license, and how long should the offline grace period be? → Needs CF
- [ ] Keep the MIT license for future releases, or change licensing? → Needs CF
- [ ] What is the refund policy, and where will the upgrade page be hosted? → Needs CF
