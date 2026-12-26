# TabView Privacy Policy

_Last updated: 2026-12-25_

TabView is a visual tab manager for Chrome. This policy explains what data it
touches and where that data goes. The short version: your data stays on your
device, except for optional AI requests that you trigger yourself.

## What TabView accesses

- **Tab information** (titles, URLs, favicons) for your open tabs, used to build
  the visual grid, search, grouping, and session features.
- **Tab screenshots and memory readings**, captured locally to show preview cards
  and per tab memory use.
- **Your settings, saved sessions, and crash recovery snapshots.**
- **An API key you optionally provide** for AI features.

## Where your data goes

- **Stays on your device by default.** Tab data, screenshots, settings, sessions,
  and your API key are stored locally in Chrome storage on your computer. TabView
  does not run any server and does not send your data to us. We never receive it.
- **Optional AI features.** If you enable AI (auto group, suggest closes, tab
  summaries, or natural language search) you supply your own API key for Anthropic
  or OpenRouter. Only when you click an AI action does TabView send the relevant
  tab titles and URLs to the provider you selected, solely to produce that result.
  Your key is sent only to the provider it belongs to. Those providers handle that
  data under their own privacy policies (Anthropic: https://www.anthropic.com/legal/privacy,
  OpenRouter: https://openrouter.ai/privacy).
- If you do not enable AI features, no data leaves your device at all.

## How your API keys are handled

- A key is stored only in TabView's own extension storage in your browser
  (`chrome.storage`), which web pages and other extensions cannot read. It is never
  written to a file, synced to a server, or logged.
- By default it is kept between sessions. In Settings > Key storage you can choose
  "Forget my keys when the browser closes" and TabView keeps keys in memory only.
- Settings > Key storage > "Clear all keys" removes every key at once, and each
  provider also has its own Clear button.
- A key is sent only to the provider it belongs to (Anthropic, OpenRouter, or the
  model server you entered), and only when you run an AI action.
- Anyone with access to your unlocked browser profile and its developer tools could
  read keys stored in your profile, so use a key with a spending limit.

## What we do not do

- We do not sell or share your data.
- We do not use your data for advertising or analytics.
- We do not track you, and we operate no backend that collects your information.

## Contact

Questions about this policy: chaseefrancis1@gmail.com

## Changes

If this policy changes, the updated version will be posted at this same location
with a new date.
