// ──────────────────────────────────────────────────────────────
// AI features
// ──────────────────────────────────────────────────────────────

// Resolve the active provider and its credentials/model from storage.
const OLLAMA_DEFAULT_HOST = "http://localhost:11434";

async function getAIConfig() {
  const data = await chrome.storage.local.get([
    "tabview_provider",
    "tabview_openrouter_model",
    "tabview_local_model",
    "tabview_local_host",
  ]);
  Object.assign(data, await readKeys());
  let provider = data.tabview_provider;
  if (provider !== "anthropic" && provider !== "openrouter" && provider !== "local") {
    // No explicit choice yet: infer from whichever key exists so a saved
    // OpenRouter key works without separately flipping the provider toggle.
    provider = (data.tabview_openrouter_key && !data.tabview_api_key) ? "openrouter" : "anthropic";
  }
  if (provider === "openrouter") {
    return {
      provider,
      key: data.tabview_openrouter_key || null,
      model: data.tabview_openrouter_model || "",
    };
  }
  if (provider === "local") {
    return {
      provider,
      key: "local", // sentinel: no key needed, but passes the "key set" check
      model: data.tabview_local_model || "",
      host: normalizeLocalHost(data.tabview_local_host),
      localKey: data.tabview_local_key || "",
    };
  }
  return { provider: "anthropic", key: data.tabview_api_key || null, model: AI_MODEL };
}

function shortDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function tabBriefLine(t) {
  const domain = shortDomain(t.url);
  const title = (t.title || "").slice(0, 120);
  return `[${t.id}] ${domain} — ${title}`;
}

async function callClaude({ system, user, maxTokens = 2000 }) {
  const cfg = await getAIConfig();
  if (!cfg.key) return { success: false, error: "No API key set" };
  if ((cfg.provider === "openrouter" || cfg.provider === "local") && !cfg.model) {
    const what = cfg.provider === "local" ? "a local model" : "an OpenRouter model";
    return { success: false, error: `No model selected — open Settings → AI and pick ${what}.` };
  }
  const openAIShaped = cfg.provider === "openrouter" || cfg.provider === "local";

  try {
    let res;
    if (cfg.provider === "local") {
      // OpenAI-compatible endpoint: Ollama, LM Studio, llama.cpp and the rest all serve it.
      res = await fetch(`${cfg.host}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...localAuthHeaders(cfg.localKey) },
        body: JSON.stringify({
          model: cfg.model,
          max_tokens: maxTokens,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        }),
      });
    } else if (cfg.provider === "openrouter") {
      res = await fetch(OPENROUTER_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${cfg.key}`,
          "HTTP-Referer": "https://github.com/cfranci/TabView",
          "X-Title": "TabView",
        },
        body: JSON.stringify({
          model: cfg.model,
          max_tokens: maxTokens,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        }),
      });
    } else {
      res = await fetch(AI_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": cfg.key,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify({
          model: cfg.model,
          max_tokens: maxTokens,
          system,
          messages: [{ role: "user", content: user }],
        }),
      });
    }

    if (!res.ok) {
      const text = await res.text();
      let errMsg = cfg.provider === "local" ? localHttpError(res.status, cfg.host) : `HTTP ${res.status}`;
      try {
        const j = JSON.parse(text);
        if (j.error && j.error.message) errMsg = j.error.message;
        else if (typeof j.error === "string" && j.error) errMsg = j.error;
      } catch {}
      return { success: false, error: errMsg };
    }

    const data = await res.json();
    // Anthropic: content[0].text. OpenAI-shaped (OpenRouter/Ollama): choices[0].message.content.
    const content = openAIShaped
      ? data.choices?.[0]?.message?.content
      : data.content?.[0]?.text;
    if (!content) return { success: false, error: "Empty response" };
    return { success: true, text: content };
  } catch (e) {
    if (cfg.provider === "local") {
      return { success: false, error: `Can't reach a model server at ${cfg.host}. Is it running? (${e.message})` };
    }
    return { success: false, error: e.message };
  }
}

function extractJson(text) {
  // Try to extract a JSON object from the response (Claude often wraps it)
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : text;
  const trimmed = raw.trim();
  // Find first { or [
  const firstObj = trimmed.indexOf("{");
  const firstArr = trimmed.indexOf("[");
  let start;
  if (firstObj === -1) start = firstArr;
  else if (firstArr === -1) start = firstObj;
  else start = Math.min(firstObj, firstArr);
  if (start === -1) return null;
  const sub = trimmed.slice(start);
  try {
    return JSON.parse(sub);
  } catch {
    return null;
  }
}

// ── Auto-group ──
// ── Editable system prompts ──
// The guidance half of each prompt is user-editable (Settings → AI Prompts).
// The format footer below is appended automatically so the JSON contract the
// parsers rely on can't be edited away.
const DEFAULT_PROMPTS = {
  autogroup: `You organize browser tabs into meaningful groups. Group by topic, task, or purpose — not by domain alone. Skip tabs that don't fit a group (don't force everything into a group). Use 2-7 groups total. Group names should be short (1-3 words).`,
  suggestcloses: `You help users prune their browser tabs. Identify tabs that are good candidates to close:
- Duplicate or near-duplicate tabs (same page or same content)
- Empty/new tabs (about:blank, chrome://newtab)
- Settings or temporary tabs that look done
- Old searches/results pages the user likely doesn't need
- Tabs that appear stale or one-off

Be CONSERVATIVE. Don't flag tabs that look like active reading, documents, code, or long-form content. Only flag tabs you're confident the user is done with. If nothing is worth flagging, return an empty list.`,
  summary: `You write one-sentence summaries (under 25 words) of what a web page is likely about, based on its title and URL. Be specific and useful. No filler ("This page is...", "A page about..."). Just the content.`,
  search: `You are a semantic tab finder. Given a user query in natural language and a list of open browser tabs, return the tab IDs that best match the query, ordered by relevance (most relevant first). Include only tabs that genuinely match — be selective. Return up to 10.`,
};

function autogroupFormat(colors) {
  return `Pick a color from: ${colors.join(", ")}.

Respond with ONLY a JSON object in this exact format, no prose, no markdown:
{"groups": [{"name": "Short Name", "color": "blue", "tabIds": [1, 2, 3], "reason": "brief why"}]}`;
}
const SUGGESTCLOSES_FORMAT = `Respond with ONLY a JSON object, no markdown:
{"suggestions": [{"tabId": 123, "reason": "Why this tab can probably be closed (1 short sentence)"}]}`;
const SEARCH_FORMAT = `Respond with ONLY a JSON object, no markdown:
{"matches": [tabId1, tabId2, ...]}`;

// Returns the user's override for a prompt, or the default if none/blank.
async function getGuidance(key) {
  const data = await chrome.storage.local.get("tabview_prompts");
  const overrides = data.tabview_prompts || {};
  const v = overrides[key];
  return (typeof v === "string" && v.trim()) ? v : DEFAULT_PROMPTS[key];
}

async function aiAutoGroup(tabs) {
  const VALID_COLORS = ["grey", "blue", "red", "yellow", "green", "pink", "purple", "cyan", "orange"];
  const briefs = tabs.map(tabBriefLine).join("\n");

  const guidance = await getGuidance("autogroup");
  const system = `${guidance}\n\n${autogroupFormat(VALID_COLORS)}`;

  const user = `Here are ${tabs.length} open tabs. Group them:\n\n${briefs}`;

  const result = await callClaude({ system, user, maxTokens: 3000 });
  if (!result.success) return result;

  const parsed = extractJson(result.text);
  if (!parsed || !Array.isArray(parsed.groups)) {
    return { success: false, error: "AI returned malformed response" };
  }

  // Validate
  const validTabIds = new Set(tabs.map(t => t.id));
  const groups = parsed.groups
    .map(g => ({
      name: String(g.name || "Group"),
      color: VALID_COLORS.includes(g.color) ? g.color : null,
      tabIds: (g.tabIds || []).filter(id => validTabIds.has(id)),
      reason: g.reason || "",
    }))
    .filter(g => g.tabIds.length >= 2);

  return { success: true, groups };
}

// ── Suggest closes ──
async function aiSuggestCloses(tabs) {
  const briefs = tabs.map(tabBriefLine).join("\n");

  const guidance = await getGuidance("suggestcloses");
  const system = `${guidance}\n\n${SUGGESTCLOSES_FORMAT}`;

  const user = `Here are ${tabs.length} open tabs. Flag any that look like good candidates to close:\n\n${briefs}`;

  const result = await callClaude({ system, user, maxTokens: 2500 });
  if (!result.success) return result;

  const parsed = extractJson(result.text);
  if (!parsed || !Array.isArray(parsed.suggestions)) {
    return { success: false, error: "AI returned malformed response" };
  }

  const validTabIds = new Set(tabs.map(t => t.id));
  const suggestions = parsed.suggestions
    .filter(s => validTabIds.has(s.tabId))
    .map(s => ({ tabId: s.tabId, reason: String(s.reason || "Flagged") }));

  return { success: true, suggestions };
}

// ── Per-tab summary ──
async function aiTabSummary(tab) {
  const system = await getGuidance("summary");
  const user = `Title: ${tab.title || "(none)"}\nURL: ${tab.url || "(none)"}\n\nOne-sentence summary:`;
  const result = await callClaude({ system, user, maxTokens: 100 });
  if (!result.success) return result;
  return { success: true, summary: result.text.trim() };
}

// ── Natural-language search ──
async function aiSearch(query, tabs) {
  const briefs = tabs.map(tabBriefLine).join("\n");
  const guidance = await getGuidance("search");
  const system = `${guidance}\n\n${SEARCH_FORMAT}`;
  const user = `Query: "${query}"\n\nTabs:\n${briefs}`;
  const result = await callClaude({ system, user, maxTokens: 1000 });
  if (!result.success) return result;

  const parsed = extractJson(result.text);
  if (!parsed || !Array.isArray(parsed.matches)) {
    return { success: false, error: "AI returned malformed response" };
  }
  const validTabIds = new Set(tabs.map(t => t.id));
  const matches = parsed.matches.filter(id => validTabIds.has(id)).slice(0, 10);
  return { success: true, matches };
}
