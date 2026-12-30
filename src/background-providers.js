// Fetch OpenRouter's live model catalog and tag each free vs paid by pricing.
// The /models endpoint is public (no key needed).
async function fetchOpenrouterModels() {
  try {
    const res = await fetch("https://openrouter.ai/api/v1/models");
    if (!res.ok) return { success: false, error: `HTTP ${res.status}` };
    const data = await res.json();
    const models = (data.data || []).map(m => {
      const p = m.pricing || {};
      const free = parseFloat(p.prompt || "0") === 0 && parseFloat(p.completion || "0") === 0;
      return { id: m.id, name: m.name || m.id, free };
    });
    // Free first, then alphabetical by name.
    models.sort((a, b) => (a.free === b.free ? a.name.localeCompare(b.name) : (a.free ? -1 : 1)));
    return { success: true, models };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

// ── Local model servers ──
// Works with Ollama and with anything that speaks the OpenAI API: LM Studio,
// llama.cpp server, Jan, vLLM, LiteLLM, a model on another machine.

// "localhost:1234/v1/" -> "http://localhost:1234"
function normalizeLocalHost(host) {
  let h = String(host || "").trim();
  if (!h) return OLLAMA_DEFAULT_HOST;
  if (!/^https?:\/\//i.test(h)) h = "http://" + h;
  return h.replace(/\/+$/, "").replace(/\/v1$/i, "");
}

// API keys are in chrome.storage.local, or chrome.storage.session when the user
// chose "forget my keys when the browser closes". Both are readable only from
// TabView's own contexts; the session area is explicitly locked to them too.
const KEY_NAMES = ["tabview_api_key", "tabview_openrouter_key", "tabview_local_key"];
chrome.storage.local.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" });
chrome.storage.session.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" });

async function readKeys() {
  const [persisted, session] = await Promise.all([
    chrome.storage.local.get(KEY_NAMES),
    chrome.storage.session.get(KEY_NAMES),
  ]);
  return { ...persisted, ...session };
}
async function readKey(name) {
  const all = await readKeys();
  return { [name]: all[name] };
}

async function getLocalServer(hostOverride) {
  const data = { ...(await chrome.storage.local.get(["tabview_local_host"])), ...(await readKey("tabview_local_key")) };
  return {
    host: normalizeLocalHost(hostOverride || data.tabview_local_host),
    key: data.tabview_local_key || "",
  };
}

function localAuthHeaders(key) {
  return key ? { Authorization: `Bearer ${key}` } : {};
}

function localHttpError(status, host) {
  if (status === 401) return `The server at ${host} wants an API key. Add one under Settings.`;
  if (status === 403) return `The server at ${host} refused the request (403). If it is Ollama, set OLLAMA_ORIGINS to chrome-extension://* and restart it.`;
  return `The server at ${host} answered HTTP ${status}.`;
}

// List the models a local server offers. Tries Ollama's own listing first,
// then the OpenAI-style one every other local server uses.
async function fetchOllamaModels(hostOverride) {
  const { host, key } = await getLocalServer(hostOverride);
  const headers = localAuthHeaders(key);
  let lastStatus = null;
  let reached = false;
  for (const [path, pick] of [
    ["/api/tags", d => (d.models || []).map(m => m.name)],
    ["/v1/models", d => (d.data || []).map(m => m.id)],
  ]) {
    try {
      const res = await fetch(host + path, { headers });
      reached = true;
      if (!res.ok) { lastStatus = res.status; continue; }
      const names = pick(await res.json()).filter(Boolean);
      const models = names.map(n => ({ id: n, name: n, free: true })).sort((a, b) => a.name.localeCompare(b.name));
      return { success: true, models, host, kind: path === "/api/tags" ? "ollama" : "openai" };
    } catch (_) {}
  }
  if (!reached) return { success: false, error: `Can't reach a model server at ${host}. Is it running?` };
  return { success: false, error: localHttpError(lastStatus, host) };
}

// ── Auto-save (crash recovery) ──
