import {
  getLogiProviderDefinition,
  logiProviderRequiresKey,
  normalizeLogiProviderAuthType,
  normalizeLogiProviderBaseUrl,
  originPatternForLogiProvider
} from '../../shared/logi/logiProviderRegistry.js';
import { dedupeLogiModels } from '../../shared/logi/logiModelResolution.js';
import { buildProviderAuthHeaders } from '../../shared/logi/logiProviderAuth.js';
// A static import: service workers do not allow dynamic `import()`. The adapter no longer
// imports this module (it uses logiProviderAuth.js), so there is no cycle to work around.
import { streamAiProviderCompletion } from '../../shared/logi/aiProviderAdapters.js';

export { buildProviderAuthHeaders };

export const LOGI_PROVIDER_SETTINGS_KEY = 'sfoc_logi_provider_settings';
const MAX_CONFIGS = 12;
const MODEL_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
/** Minimal real completion used by "Test": a few output tokens, no tools. */
export const LOGI_PROVIDER_TEST_MAX_TOKENS = 16;
const modelCache = new Map();

/** @param {unknown} raw */
function normalizeModelCatalog(raw) {
  if (!Array.isArray(raw)) return [];
  return dedupeLogiModels(raw).slice(0, 500);
}

/** @param {string} url */
function originOf(url) {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}

/** @param {unknown} raw */
function normalizeProviderConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const input = /** @type {Record<string, unknown>} */ (raw);
  const definition = getLogiProviderDefinition(input.provider);
  if (!definition) return null;
  const baseUrl = normalizeLogiProviderBaseUrl(input.baseUrl || definition.defaultBaseUrl);
  if (!baseUrl) return null;
  const authType = normalizeLogiProviderAuthType(input.authType || definition.authTypes[0]);
  if (!definition.authTypes.includes(authType)) return null;
  const id = String(input.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!id) return null;
  const name = String(input.name || definition.label).trim().slice(0, 80) || definition.label;
  const apiKey = authType === 'none' ? '' : typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
  const model = String(input.model || '').trim().slice(0, 160);
  const models = normalizeModelCatalog(input.models);
  const modelsEndpoint = input.modelsEndpoint ? normalizeLogiProviderBaseUrl(input.modelsEndpoint) : null;
  // The models endpoint receives the same credentials: it must live on the same origin.
  if (modelsEndpoint && originOf(modelsEndpoint) !== originOf(baseUrl)) return null;
  const customHeaderName = authType === 'custom' ? String(input.customHeaderName || '').trim().toLowerCase() : '';
  if (authType === 'custom' && !/^[a-z0-9-]{1,64}$/.test(customHeaderName)) return null;
  if (logiProviderRequiresKey(definition.id, authType) && !apiKey) return null;
  return { id, provider: definition.id, name, baseUrl, apiKey, model, models, modelsEndpoint, authType, customHeaderName };
}

/** @param {unknown} raw */
function normalizeStore(raw) {
  const values = Array.isArray(raw) ? raw : [];
  const seen = new Set();
  const out = [];
  for (const value of values) {
    const config = normalizeProviderConfig(value);
    if (!config || seen.has(config.id)) continue;
    seen.add(config.id); out.push(config);
    if (out.length >= MAX_CONFIGS) break;
  }
  return out;
}

/** True when this config can be used right now (key present, or keyless auth). */
export function isLogiProviderConfigured(config) {
  if (!config) return false;
  return config.authType === 'none' ? true : Boolean(config.apiKey);
}

export function sanitizeLogiProviderConfig(config) {
  return {
    id: config.id, provider: config.provider, name: config.name, baseUrl: config.baseUrl,
    model: config.model, models: config.models, modelsEndpoint: config.modelsEndpoint, authType: config.authType,
    customHeaderName: config.customHeaderName,
    configured: isLogiProviderConfigured(config),
    keySuffix: config.apiKey ? config.apiKey.slice(-4) : ''
  };
}

export async function getLogiProviderSettings() {
  const stored = await chrome.storage.local.get(LOGI_PROVIDER_SETTINGS_KEY);
  return normalizeStore(stored?.[LOGI_PROVIDER_SETTINGS_KEY]);
}

/**
 * Does a manifest match pattern (`https://*.salesforce.com/*`, `https://openrouter.ai/*`)
 * cover an exact origin pattern (`https://api.example.com/*`)? Scheme must match; the host
 * matches exactly, or as a subdomain/apex when the manifest host starts with `*.`; a bare `*`
 * host covers everything. Ports are ignored (match patterns do not constrain them).
 * @param {string} manifestPattern
 * @param {string} originPattern
 */
export function manifestPatternCoversOrigin(manifestPattern, originPattern) {
  const parse = (pattern) => {
    const m = /^(\*|https?|wss?|ftp):\/\/([^/]*)\/(.*)$/.exec(String(pattern || ''));
    if (!m) return null;
    return { scheme: m[1], host: m[2].replace(/:\d+$/, '').toLowerCase() };
  };
  const manifest = parse(manifestPattern);
  const origin = parse(originPattern);
  if (!manifest || !origin) return false;
  if (manifest.scheme !== '*' && manifest.scheme !== origin.scheme) return false;
  if (manifest.host === '*') return true;
  if (manifest.host.startsWith('*.')) {
    const base = manifest.host.slice(2);
    return origin.host === base || origin.host.endsWith(`.${base}`);
  }
  return manifest.host === origin.host;
}

/** Required (non-removable) hosts declared in the manifest. */
function manifestRequiredHosts() {
  try {
    const hosts = chrome.runtime?.getManifest?.()?.host_permissions;
    return Array.isArray(hosts) ? hosts : [];
  } catch {
    return [];
  }
}

/**
 * Best-effort: drops the runtime host grant of a provider origin that is no longer used, so a
 * deleted or re-pointed provider does not leave a standing permission behind. Never throws.
 * Skipped when another saved provider still uses the same origin, or when the origin is part
 * of the manifest's REQUIRED host_permissions (those cannot and must not be removed).
 * The fixed optional hosts (api.openai.com, api.anthropic.com, generativelanguage.googleapis.com)
 * are removable: saving a provider requests them again.
 *
 * @param {string | null | undefined} oldBaseUrl
 * @param {Array<{ baseUrl: string }>} remaining providers as stored AFTER the change
 * @returns {Promise<{ removed: boolean, pattern: string | null, reason?: string }>}
 */
export async function releaseProviderOriginPermission(oldBaseUrl, remaining) {
  try {
    const pattern = originPatternForLogiProvider(oldBaseUrl);
    if (!pattern) return { removed: false, pattern: null, reason: 'invalid-url' };
    const inUse = (remaining || []).some((item) => originPatternForLogiProvider(item.baseUrl) === pattern);
    if (inUse) return { removed: false, pattern, reason: 'in-use' };
    if (manifestRequiredHosts().some((hostPattern) => manifestPatternCoversOrigin(hostPattern, pattern))) {
      return { removed: false, pattern, reason: 'required-host' };
    }
    if (typeof chrome?.permissions?.remove !== 'function') {
      return { removed: false, pattern, reason: 'unsupported' };
    }
    const removed = await chrome.permissions.remove({ origins: [pattern] });
    return { removed: removed === true, pattern };
  } catch {
    return { removed: false, pattern: null, reason: 'error' };
  }
}

/**
 * Fields the settings UI may omit on a re-save (they are kept from the stored
 * config instead of being wiped): models, modelsEndpoint, customHeaderName.
 * The API key is the exception: an empty key keeps the stored one ONLY while the
 * credentials keep going to the same origin.
 * @param {unknown} raw
 */
export async function saveLogiProviderSetting(raw) {
  const previous = await getLogiProviderSettings();
  const requested = raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...raw } : raw;
  const requestedId = typeof requested?.id === 'string' ? requested.id.trim() : '';
  const previousConfig = previous.find((item) => item.id === requestedId);
  if (previousConfig && requested && typeof requested === 'object') {
    const nextBase = normalizeLogiProviderBaseUrl(requested.baseUrl || previousConfig.baseUrl);
    const nextProvider = String(requested.provider || previousConfig.provider);
    const nextAuthType = normalizeLogiProviderAuthType(requested.authType || previousConfig.authType);
    const suppliedKey = typeof requested.apiKey === 'string' ? requested.apiKey.trim() : '';
    const endpointChanged = nextBase !== normalizeLogiProviderBaseUrl(previousConfig.baseUrl);
    const identityChanged =
      nextProvider !== previousConfig.provider ||
      endpointChanged ||
      nextAuthType !== previousConfig.authType ||
      (suppliedKey && suppliedKey !== previousConfig.apiKey);
    const keyOmitted = requested.apiKey === undefined || (typeof requested.apiKey === 'string' && !requested.apiKey.trim());
    if (keyOmitted) {
      const nextBase = normalizeLogiProviderBaseUrl(requested.baseUrl || previousConfig.baseUrl);
      const sameOrigin = Boolean(nextBase) && originOf(nextBase) === originOf(previousConfig.baseUrl);
      const sameProvider = !requested.provider || requested.provider === previousConfig.provider;
      // SECURITY: never forward the stored key to a different host or provider.
      if (sameOrigin && sameProvider) requested.apiKey = previousConfig.apiKey;
      else if (logiProviderRequiresKey(requested.provider || previousConfig.provider, requested.authType || previousConfig.authType)) {
        throw new Error('LOGI_PROVIDER_KEY_REQUIRED');
      }
    }
    if (identityChanged) {
      // Catalogs and model selections are credential/endpoint specific. A changed identity
      // must be configured again before it can become active.
      requested.model = '';
      requested.models = [];
      if (nextProvider !== previousConfig.provider || endpointChanged) {
        requested.modelsEndpoint = null;
      }
    } else if (requested.models === undefined) requested.models = previousConfig.models;
    if (!identityChanged && requested.modelsEndpoint === undefined && previousConfig.modelsEndpoint) {
      requested.modelsEndpoint = previousConfig.modelsEndpoint;
    }
    if (requested.authType === undefined) requested.authType = previousConfig.authType;
    if (requested.customHeaderName === undefined && previousConfig.customHeaderName) {
      requested.customHeaderName = previousConfig.customHeaderName;
    }
  }
  const config = normalizeProviderConfig(requested);
  if (!config) {
    const authType = normalizeLogiProviderAuthType(requested?.authType);
    const missingKey =
      requested && typeof requested === 'object' &&
      logiProviderRequiresKey(requested.provider, authType) &&
      !(typeof requested.apiKey === 'string' && requested.apiKey.trim());
    throw new Error(missingKey ? 'LOGI_PROVIDER_KEY_REQUIRED' : 'LOGI_PROVIDER_INVALID');
  }
  const pattern = originPatternForLogiProvider(config.baseUrl);
  if (!pattern) throw new Error('LOGI_PROVIDER_URL_INVALID');
  // The optional-origin prompt must be triggered by the click in the settings
  // page. A service-worker message is no longer a user gesture in Chrome.
  // Keep this check so internal messages cannot store an unapproved host.
  const granted = await chrome.permissions.contains({ origins: [pattern] });
  if (!granted) throw new Error('LOGI_PROVIDER_HOST_PERMISSION_DENIED');
  const index = previous.findIndex((item) => item.id === config.id);
  if (index >= 0) previous[index] = config;
  else previous.push(config);
  if (previous.length > MAX_CONFIGS) throw new Error('LOGI_PROVIDER_LIMIT');
  await chrome.storage.local.set({ [LOGI_PROVIDER_SETTINGS_KEY]: previous });
  // New key / host / endpoint: a cached listing could belong to another account.
  modelCache.delete(config.id);
  // The provider moved to another origin: drop the grant of the old one (best effort).
  if (previousConfig && originOf(previousConfig.baseUrl) !== originOf(config.baseUrl)) {
    await releaseProviderOriginPermission(previousConfig.baseUrl, previous);
  }
  return sanitizeLogiProviderConfig(config);
}

/** @param {unknown} id */
export async function deleteLogiProviderSetting(id) {
  const value = String(id || '').trim();
  const previous = await getLogiProviderSettings();
  const removedConfig = previous.find((item) => item.id === value);
  const next = previous.filter((item) => item.id !== value);
  await chrome.storage.local.set({ [LOGI_PROVIDER_SETTINGS_KEY]: next });
  modelCache.delete(value);
  // Best effort, never blocks the delete: release the host grant nobody uses any more.
  if (removedConfig) await releaseProviderOriginPermission(removedConfig.baseUrl, next);
  return next.length !== previous.length;
}

/** @param {string} base @param {string} path */
function providerUrl(base, path) {
  return `${String(base).replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

/** @param {unknown} id */
export async function requireLogiProvider(id) {
  const config = (await getLogiProviderSettings()).find((item) => item.id === String(id || '').trim());
  if (!config) throw new Error('LOGI_PROVIDER_NOT_FOUND');
  return config;
}

/**
 * OpenAI lists embeddings, audio, image and moderation models too; only chat
 * models are useful for Logi. Other providers already list chat models.
 * @param {string} provider
 * @param {string[]} models
 */
function filterChatModels(provider, models) {
  if (provider !== 'openai') return models;
  return models.filter((id) => /^(gpt-|o\d|chatgpt-)/i.test(id) && !/(embedding|whisper|tts|dall-e|image|audio|realtime|transcribe|moderation|search)/i.test(id));
}

/**
 * @param {unknown} id
 * @param {{ force?: boolean }} [opts]
 */
export async function listLogiProviderModels(id, opts = {}) {
  const config = await requireLogiProvider(id);
  const cached = modelCache.get(config.id);
  if (!opts.force && cached && Date.now() - cached.at < MODEL_CACHE_TTL_MS) return [...cached.models];
  const endpoint = config.modelsEndpoint || providerUrl(config.baseUrl, 'models');
  const headers = { Accept: 'application/json', ...buildProviderAuthHeaders(config) };
  if (config.provider === 'anthropic') {
    headers['anthropic-version'] = '2023-06-01';
    headers['anthropic-dangerous-direct-browser-access'] = 'true';
  }
  const response = await fetch(endpoint, { headers, redirect: 'error' });
  if (!response.ok) throw new Error(`LOGI_PROVIDER_MODELS_HTTP_${response.status}`);
  const data = await response.json();
  const raw = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [];
  const models = filterChatModels(
    config.provider,
    dedupeLogiModels(
      raw
        .map((item) => typeof item === 'string' ? item : String(item?.id || item?.name || ''))
        // Gemini lists `models/<id>`; requests take the bare id.
        .map((model) => model.trim().replace(/^models\//, ''))
    )
  ).slice(0, 500);
  modelCache.set(config.id, { at: Date.now(), models });
  const settings = await getLogiProviderSettings();
  const index = settings.findIndex((item) => item.id === config.id);
  if (index >= 0) {
    settings[index] = { ...settings[index], models };
    await chrome.storage.local.set({ [LOGI_PROVIDER_SETTINGS_KEY]: settings });
  }
  return [...models];
}

/**
 * "Test" = one real, minimal completion (no tools, a few output tokens) against
 * the persisted configured model, so a cached model listing can never report
 * success for a revoked key or an unusable draft model.
 *
 * @param {unknown} id
 * @param {{ complete?: (provider: string, config: object, request: object, opts: object) => Promise<any>, model?: string }} [deps]
 */
export async function testLogiProviderSetting(id, deps = {}) {
  const config = await requireLogiProvider(id);
  const models = [...(config.models || [])];
  const model = String(config.model || '').trim();
  if (!model) throw new Error('LOGI_PROVIDER_MODEL_REQUIRED');
  const complete = deps.complete || streamAiProviderCompletion;
  const started = Date.now();
  const result = await complete(
    config.provider,
    config,
    {
      model,
      max_tokens: LOGI_PROVIDER_TEST_MAX_TOKENS,
      messages: [{ role: 'user', content: 'Reply with the single word: ok' }]
    },
    { timeoutMs: 30_000 }
  );
  return {
    ok: true,
    model: String(result?.model || model),
    models: models.slice(0, 20),
    latencyMs: Math.round(Number(result?.latencyMs) || Date.now() - started),
    usageReported: result?.usageSource === 'provider'
  };
}

/** Tests only. */
export function resetLogiProviderModelCacheForTests() {
  modelCache.clear();
}
