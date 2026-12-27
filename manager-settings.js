// Settings panel, API keys UI, and the AI prompt editor. Split out of manager.js; loaded after it by manager.html (shares its globals).

// ── Settings ──
async function loadSettings() {
  const data = await chrome.storage.local.get([
    "tabview_api_key",
    "tabview_provider",
    "tabview_openrouter_key",
    "tabview_openrouter_model",
    "tabview_local_model",
    "tabview_local_host",
    "tabview_local_key",
    "tabview_autorefresh_min",
    SESSION_ONLY_PREF,
  ]);
  Object.assign(data, await readKeys());
  sessionOnlyKeys.checked = !!data[SESSION_ONLY_PREF];
  let provider = data.tabview_provider;
  if (provider !== "anthropic" && provider !== "openrouter" && provider !== "local") {
    // Infer from whichever key exists so a saved OpenRouter key works without
    // also flipping the provider toggle.
    provider = (data.tabview_openrouter_key && !data.tabview_api_key) ? "openrouter" : "anthropic";
  }
  aiProvider = provider;
  hasOpenrouterKey = !!data.tabview_openrouter_key;
  hasLocalModel = !!data.tabview_local_model;
  const hasAnthropicKey = !!data.tabview_api_key;
  hasApiKey = aiProvider === "openrouter" ? hasOpenrouterKey
            : aiProvider === "local" ? hasLocalModel
            : hasAnthropicKey;

  providerSelect.value = aiProvider;
  setModelSelectValue(data.tabview_openrouter_model || "");
  setLocalModelValue(data.tabview_local_model || "");
  localHostInput.value = data.tabview_local_host || DEFAULT_LOCAL_HOST;
  localKeyInput.placeholder = data.tabview_local_key ? "••••••••••••••• (saved)" : "Leave empty for Ollama and LM Studio";
  if (typeof data.tabview_autorefresh_min === "number") {
    autoRefreshMinutes = data.tabview_autorefresh_min;
  }
  autoRefreshInput.value = autoRefreshMinutes;
  updateProviderUI();
  updateApiKeyUI();
  await loadPrompts();
}

// Show the saved model id as the selected option even before the full catalog
// is fetched, so the current choice is never lost.
function setModelSelectValue(modelId) {
  if (!modelId) return;
  const exists = [...openrouterModelSelect.options].some(o => o.value === modelId);
  if (!exists) {
    const opt = document.createElement("option");
    opt.value = modelId;
    opt.textContent = modelId + " (saved)";
    openrouterModelSelect.insertBefore(opt, openrouterModelSelect.firstChild);
  }
  openrouterModelSelect.value = modelId;
}

function setLocalModelValue(modelId) {
  if (!modelId) return;
  const exists = [...localModelSelect.options].some(o => o.value === modelId);
  if (!exists) {
    const opt = document.createElement("option");
    opt.value = modelId;
    opt.textContent = modelId + " (saved)";
    localModelSelect.insertBefore(opt, localModelSelect.firstChild);
  }
  localModelSelect.value = modelId;
}

async function refreshLocalModels() {
  refreshLocalModelsBtn.disabled = true;
  refreshLocalModelsBtn.textContent = "…";
  localStatus.textContent = "Looking for the server…";
  localStatus.className = "settings-status";
  const resp = await chrome.runtime.sendMessage({ type: "getOllamaModels" });
  refreshLocalModelsBtn.disabled = false;
  refreshLocalModelsBtn.textContent = "Refresh";
  if (!resp || !resp.success) {
    localStatus.textContent = resp?.error || "Couldn't reach the server. Is it running?";
    localStatus.className = "settings-status err";
    return false;
  }
  if (!resp.models.length) {
    localStatus.textContent = resp.kind === "ollama"
      ? "Ollama is running but has no models. Run: ollama pull llama3.2"
      : "The server is running but has no model loaded. Load one, then press Refresh.";
    localStatus.className = "settings-status err";
    return false;
  }
  const saved = (await chrome.storage.local.get("tabview_local_model")).tabview_local_model || "";
  localModelSelect.innerHTML = "";
  resp.models.forEach(m => {
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = m.name;
    localModelSelect.appendChild(opt);
  });
  // Keep the saved model if this server has it; otherwise (first run, or a
  // different server) fall back to the first one it offers.
  const pick = resp.models.some(m => m.id === saved) ? saved : resp.models[0].id;
  setLocalModelValue(pick);
  if (pick !== saved) await chrome.storage.local.set({ tabview_local_model: pick });
  hasLocalModel = true;
  if (aiProvider === "local") { hasApiKey = true; updateApiKeyUI(); }
  const n = resp.models.length;
  localStatus.textContent = `Connected to ${resp.host}. ${n} model${n !== 1 ? "s" : ""} available, using ${pick}.`;
  localStatus.className = "settings-status ok";
  return true;
}

// A server on another machine needs the user's OK before the extension may
// talk to it. This machine (localhost) is allowed from the start.
async function ensureLocalHostPermission(host) {
  const u = new URL(host);
  if (u.hostname === "localhost" || u.hostname === "127.0.0.1") return true;
  const origins = [`${u.protocol}//${u.hostname}/*`];
  if (await chrome.permissions.contains({ origins })) return true;
  return chrome.permissions.request({ origins });
}

function normalizeLocalHostInput(raw) {
  let h = raw.trim() || DEFAULT_LOCAL_HOST;
  if (!/^https?:\/\//i.test(h)) h = "http://" + h;
  h = h.replace(/\/+$/, "").replace(/\/v1$/i, "");
  return new URL(h).origin === "null" ? null : h; // throws on garbage
}

async function connectLocalServer() {
  let host;
  try { host = normalizeLocalHostInput(localHostInput.value); } catch (_) { host = null; }
  if (!host) {
    localStatus.textContent = "That doesn't look like an address. Example: http://localhost:11434";
    localStatus.className = "settings-status err";
    return;
  }
  localHostInput.value = host;
  let allowed = false;
  try { allowed = await ensureLocalHostPermission(host); } catch (_) {}
  if (!allowed) {
    localStatus.textContent = `TabView needs your permission to reach ${new URL(host).hostname}. Press Connect again and choose Allow.`;
    localStatus.className = "settings-status err";
    return;
  }
  await chrome.storage.local.set({ tabview_local_host: host });
  const key = localKeyInput.value.trim();
  if (key) await saveKeys({ tabview_local_key: key });
  if (key) {
    localKeyInput.value = "";
    localKeyInput.placeholder = "••••••••••••••• (saved)";
  }
  // A different server has different models: stop using the old one until this connects.
  hasLocalModel = false;
  if (aiProvider === "local") { hasApiKey = false; updateApiKeyUI(); }
  connectLocalBtn.disabled = true;
  const ok = await refreshLocalModels();
  connectLocalBtn.disabled = false;
  if (ok) toast(`Connected to ${host}`);
}

async function refreshModels() {
  refreshModelsBtn.disabled = true;
  refreshModelsBtn.textContent = "…";
  openrouterStatus.textContent = "Loading models…";
  openrouterStatus.className = "settings-status";
  const resp = await chrome.runtime.sendMessage({ type: "getOpenrouterModels" });
  refreshModelsBtn.disabled = false;
  refreshModelsBtn.textContent = "Refresh";
  if (!resp || !resp.success) {
    openrouterStatus.textContent = `Couldn't load models: ${resp?.error || "unknown error"}`;
    openrouterStatus.className = "settings-status err";
    return;
  }
  const data = await chrome.storage.local.get("tabview_openrouter_model");
  const current = data.tabview_openrouter_model || "";

  const free = resp.models.filter(m => m.free);
  const paid = resp.models.filter(m => !m.free);
  openrouterModelSelect.innerHTML = "";
  const mkOption = (m) => {
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = `${m.name} — ${m.free ? "free" : "paid"}`;
    return opt;
  };
  const mkGroup = (label, list) => {
    if (!list.length) return;
    const og = document.createElement("optgroup");
    og.label = label;
    list.forEach(m => og.appendChild(mkOption(m)));
    openrouterModelSelect.appendChild(og);
  };
  mkGroup(`Free (${free.length})`, free);
  mkGroup(`Paid (${paid.length})`, paid);

  if (current) {
    setModelSelectValue(current);
    openrouterStatus.textContent = `Loaded ${resp.models.length} models (${free.length} free).`;
    openrouterStatus.className = "settings-status ok";
  } else {
    // Nothing chosen yet — auto-select a reputable free model so it works
    // out of the box. The user can change it from the dropdown.
    const pick = free.find(m => /gpt-oss|llama|deepseek|gemini|qwen|mistral/.test(m.id)
                                 && !/guard|safety|vision|embed/.test(m.id))
              || free[0] || resp.models[0];
    if (pick) {
      setModelSelectValue(pick.id);
      await chrome.storage.local.set({ tabview_openrouter_model: pick.id });
      openrouterStatus.textContent = `Loaded ${resp.models.length} models. Auto-picked free: ${pick.id}`;
      openrouterStatus.className = "settings-status ok";
    }
  }
}

// ── AI prompt editor ──
const PROMPT_LABELS = {
  autogroup: "Auto-group",
  suggestcloses: "Suggest closes",
  summary: "Tab summary",
  search: "Search",
};

async function loadPrompts() {
  promptDefaults = (await chrome.runtime.sendMessage({ type: "getPromptDefaults" })) || {};
  const data = await chrome.storage.local.get("tabview_prompts");
  promptOverrides = data.tabview_prompts || {};
  renderPrompt();
}

function renderPrompt() {
  const key = promptSelect.value;
  const overridden = typeof promptOverrides[key] === "string" && promptOverrides[key].trim();
  promptText.value = overridden ? promptOverrides[key] : (promptDefaults[key] || "");
  if (overridden) {
    promptStatus.textContent = "Custom prompt in use";
    promptStatus.className = "settings-status ok";
  } else {
    promptStatus.textContent = "Using default";
    promptStatus.className = "settings-status";
  }
}

function updateProviderUI() {
  anthropicSettings.classList.toggle("hidden", aiProvider !== "anthropic");
  openrouterSettings.classList.toggle("hidden", aiProvider !== "openrouter");
  localSettings.classList.toggle("hidden", aiProvider !== "local");
}

function updateApiKeyUI() {
  // Anthropic section status
  if (aiProvider === "anthropic" && hasApiKey) {
    apiKeyStatus.textContent = "✓ Key saved";
    apiKeyStatus.className = "settings-status ok";
    apiKeyInput.placeholder = "••••••••••••••• (saved)";
    apiKeyInput.value = "";
  } else {
    apiKeyStatus.textContent = aiProvider === "anthropic"
      ? "No key set — AI features disabled" : "";
    apiKeyStatus.className = "settings-status";
  }

  // OpenRouter section status
  if (hasOpenrouterKey) {
    openrouterStatus.textContent = "✓ Key saved";
    openrouterStatus.className = "settings-status ok";
    openrouterKeyInput.placeholder = "••••••••••••••• (saved)";
    openrouterKeyInput.value = "";
  } else {
    openrouterStatus.textContent = aiProvider === "openrouter"
      ? "No key set — AI features disabled" : "";
    openrouterStatus.className = "settings-status";
  }

  // Local (Ollama) section status
  if (aiProvider === "local") {
    if (hasLocalModel && localModelSelect.value) {
      localStatus.textContent = `✓ Using ${localModelSelect.value}`;
      localStatus.className = "settings-status ok";
    } else if (!localStatus.textContent) {
      localStatus.textContent = "Press Connect to load this server's models";
      localStatus.className = "settings-status";
    }
  }

  aiAutoGroupBtn.disabled = !hasApiKey;
  aiSuggestClosesBtn.disabled = !hasApiKey;
  aiSearchToggle.style.opacity = hasApiKey ? "1" : "0.5";
}

openSettingsBtn.addEventListener("click", () => {
  settingsPanel.classList.toggle("hidden");
});

providerSelect.addEventListener("change", async () => {
  const v = providerSelect.value;
  aiProvider = (v === "openrouter" || v === "local") ? v : "anthropic";
  await chrome.storage.local.set({ tabview_provider: aiProvider });
  // Recompute whether the now-active provider is configured.
  const data = { ...(await chrome.storage.local.get(["tabview_local_model"])), ...(await readKeys()) };
  hasOpenrouterKey = !!data.tabview_openrouter_key;
  hasLocalModel = !!data.tabview_local_model;
  hasApiKey = aiProvider === "openrouter" ? hasOpenrouterKey
            : aiProvider === "local" ? hasLocalModel
            : !!data.tabview_api_key;
  updateProviderUI();
  updateApiKeyUI();
  const label = aiProvider === "openrouter" ? "OpenRouter" : aiProvider === "local" ? "Local model" : "Anthropic";
  toast(`Provider: ${label}`);
});

sessionOnlyKeys.addEventListener("change", async () => {
  const sessionOnly = sessionOnlyKeys.checked;
  await chrome.storage.local.set({ [SESSION_ONLY_PREF]: sessionOnly });
  const current = await readKeys(); // move whatever is saved into the chosen area
  if (Object.keys(current).length) await saveKeys(current);
  keyStorageStatus.textContent = sessionOnly
    ? "Keys are now kept in memory only and will be forgotten when the browser closes."
    : "Keys are now saved on this device between sessions.";
  keyStorageStatus.className = "settings-status ok";
});

clearAllKeysBtn.addEventListener("click", async () => {
  await removeKeys(KEY_NAMES);
  hasOpenrouterKey = false;
  hasApiKey = aiProvider === "local" ? hasLocalModel : false;
  apiKeyInput.placeholder = "sk-ant-...";
  openrouterKeyInput.placeholder = "sk-or-...";
  localKeyInput.placeholder = "Leave empty for Ollama and LM Studio";
  updateApiKeyUI();
  keyStorageStatus.textContent = "All saved API keys were removed from this browser.";
  keyStorageStatus.className = "settings-status ok";
  toast("All API keys cleared");
});

saveApiKeyBtn.addEventListener("click", async () => {
  const key = apiKeyInput.value.trim();
  if (!key) {
    apiKeyStatus.textContent = "Enter a key first";
    apiKeyStatus.className = "settings-status err";
    return;
  }
  if (!key.startsWith("sk-ant-")) {
    apiKeyStatus.textContent = "Keys start with sk-ant-";
    apiKeyStatus.className = "settings-status err";
    return;
  }
  await saveKeys({ tabview_api_key: key });
  if (aiProvider === "anthropic") hasApiKey = true;
  updateApiKeyUI();
  toast("Anthropic key saved");
});

clearApiKeyBtn.addEventListener("click", async () => {
  await removeKeys(["tabview_api_key"]);
  if (aiProvider === "anthropic") hasApiKey = false;
  apiKeyInput.placeholder = "sk-ant-...";
  updateApiKeyUI();
  toast("Anthropic key cleared");
});

saveOpenrouterKeyBtn.addEventListener("click", async () => {
  const key = openrouterKeyInput.value.trim();
  if (!key) {
    openrouterStatus.textContent = "Enter a key first";
    openrouterStatus.className = "settings-status err";
    return;
  }
  // Saving an OpenRouter key also selects OpenRouter as the active provider, so
  // the AI features start using it immediately.
  await saveKeys({ tabview_openrouter_key: key });
  await chrome.storage.local.set({ tabview_provider: "openrouter" });
  hasOpenrouterKey = true;
  aiProvider = "openrouter";
  hasApiKey = true;
  providerSelect.value = "openrouter";
  updateProviderUI();
  updateApiKeyUI();
  toast("OpenRouter key saved — provider set to OpenRouter. Click Refresh to pick a model.");
});

clearOpenrouterKeyBtn.addEventListener("click", async () => {
  await removeKeys(["tabview_openrouter_key"]);
  hasOpenrouterKey = false;
  if (aiProvider === "openrouter") hasApiKey = false;
  openrouterKeyInput.placeholder = "sk-or-...";
  updateApiKeyUI();
  toast("OpenRouter key cleared");
});

refreshModelsBtn.addEventListener("click", refreshModels);

openrouterModelSelect.addEventListener("change", async () => {
  const model = openrouterModelSelect.value;
  if (!model) return;
  await chrome.storage.local.set({ tabview_openrouter_model: model });
  toast(`Model: ${model}`);
});

refreshLocalModelsBtn.addEventListener("click", refreshLocalModels);
connectLocalBtn.addEventListener("click", connectLocalServer);
localHostInput.addEventListener("keydown", (e) => { if (e.key === "Enter") connectLocalServer(); });
localPreset.addEventListener("change", () => {
  if (localPreset.value) localHostInput.value = localPreset.value;
  localPreset.value = "";
});

localModelSelect.addEventListener("change", async () => {
  const model = localModelSelect.value;
  if (!model) return;
  await chrome.storage.local.set({ tabview_local_model: model });
  hasLocalModel = true;
  if (aiProvider === "local") { hasApiKey = true; updateApiKeyUI(); }
  toast(`Local model: ${model}`);
});

promptSelect.addEventListener("change", renderPrompt);

savePromptBtn.addEventListener("click", async () => {
  const key = promptSelect.value;
  const text = promptText.value.trim();
  if (!text) {
    promptStatus.textContent = "Prompt can't be empty — use Reset for the default";
    promptStatus.className = "settings-status err";
    return;
  }
  promptOverrides[key] = text;
  await chrome.storage.local.set({ tabview_prompts: promptOverrides });
  renderPrompt();
  toast(`${PROMPT_LABELS[key]} prompt saved`);
});

resetPromptBtn.addEventListener("click", async () => {
  const key = promptSelect.value;
  if (!confirm(`Are you sure you want to reset the ${PROMPT_LABELS[key]} prompt to default?`)) return;
  delete promptOverrides[key];
  await chrome.storage.local.set({ tabview_prompts: promptOverrides });
  renderPrompt();
  toast(`${PROMPT_LABELS[key]} prompt reset to default`);
});

saveAutoRefreshBtn.addEventListener("click", async () => {
  const n = parseInt(autoRefreshInput.value, 10);
  if (isNaN(n) || n < 0 || n > 60) {
    toast("Enter a number 0-60");
    return;
  }
  autoRefreshMinutes = n;
  await chrome.storage.local.set({ tabview_autorefresh_min: n });
  toast(`Auto-refresh: ${n === 0 ? "off" : `after ${n} min away`}`);
});

document.querySelectorAll(".settings-link").forEach(el => {
  el.addEventListener("click", () => {
    chrome.tabs.create({ url: el.dataset.url });
  });
});
