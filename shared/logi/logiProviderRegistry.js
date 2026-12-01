/** Provider metadata shared by settings and the service worker. */
export const LOGI_PROVIDER_IDS = Object.freeze([
  'openai',
  'anthropic',
  'gemini',
  'openrouter',
  'openai-compatible'
]);

/**
 * `capabilities` are PROVIDER-level defaults (streaming / tools / jsonMode / usage).
 * Per-model refinements (reasoning models, `:free` OpenRouter ids, ...) live in
 * logiModelCapabilities.js, which starts from these flags.
 * Gemini declares `tools:false`: its Interactions tool-call stream shape is not
 * verified, so chat runs without local tools there and tells the user.
 */
export const LOGI_PROVIDER_DEFINITIONS = Object.freeze({
  openai: {
    id: 'openai', label: 'OpenAI', defaultBaseUrl: 'https://api.openai.com/v1',
    keyUrl: 'https://platform.openai.com/api-keys', authTypes: ['bearer'],
    keyRequired: true,
    capabilities: Object.freeze({ streaming: true, tools: true, jsonMode: true, usage: true })
  },
  anthropic: {
    id: 'anthropic', label: 'Anthropic · Claude', defaultBaseUrl: 'https://api.anthropic.com/v1',
    keyUrl: 'https://platform.claude.com/settings/keys', authTypes: ['x-api-key'],
    keyRequired: true,
    capabilities: Object.freeze({ streaming: true, tools: true, jsonMode: false, usage: true })
  },
  gemini: {
    id: 'gemini', label: 'Google · Gemini', defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    keyUrl: 'https://aistudio.google.com/app/apikey', authTypes: ['api-key'],
    keyRequired: true,
    capabilities: Object.freeze({ streaming: true, tools: false, jsonMode: false, usage: false })
  },
  openrouter: {
    id: 'openrouter', label: 'OpenRouter', defaultBaseUrl: 'https://openrouter.ai/api/v1',
    keyUrl: 'https://openrouter.ai/settings/keys', authTypes: ['bearer'],
    keyRequired: true,
    capabilities: Object.freeze({ streaming: true, tools: true, jsonMode: true, usage: true })
  },
  'openai-compatible': {
    id: 'openai-compatible', label: 'Compatible con OpenAI', defaultBaseUrl: '',
    keyUrl: '', authTypes: ['bearer', 'x-api-key', 'api-key', 'custom', 'none'],
    // Ollama / LM Studio / vLLM on localhost usually need no key: authType 'none' validates keyless.
    keyRequired: false,
    capabilities: Object.freeze({ streaming: true, tools: true, jsonMode: false, usage: true })
  }
});

/** @param {unknown} providerId */
export function getLogiProviderDefinition(providerId) {
  const id = String(providerId || '').trim();
  return LOGI_PROVIDER_DEFINITIONS[id] || null;
}

/**
 * Only HTTPS endpoints are accepted, apart from loopback for local OpenAI
 * compatible servers. Credentials, query strings and fragments are forbidden.
 * @param {unknown} raw
 */
export function normalizeLogiProviderBaseUrl(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  let url;
  try { url = new URL(text); } catch { return null; }
  const localHttp = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
  if (url.protocol !== 'https:' && !localHttp) return null;
  if (url.username || url.password || url.search || url.hash) return null;
  return url.toString().replace(/\/$/, '');
}

/** @param {unknown} raw */
export function normalizeLogiProviderAuthType(raw) {
  const value = String(raw || '').trim().toLowerCase();
  return ['bearer', 'x-api-key', 'api-key', 'custom', 'none'].includes(value) ? value : 'bearer';
}

/** @param {unknown} raw */
export function originPatternForLogiProvider(raw) {
  const baseUrl = normalizeLogiProviderBaseUrl(raw);
  if (!baseUrl) return null;
  const url = new URL(baseUrl);
  return `${url.protocol}//${url.host}/*`;
}

/**
 * Whether a config for this provider + auth type needs an API key.
 * Only `openai-compatible` with `authType: 'none'` (Ollama, LM Studio, ...) is keyless.
 * @param {unknown} providerId
 * @param {unknown} authType
 */
export function logiProviderRequiresKey(providerId, authType) {
  const definition = getLogiProviderDefinition(providerId);
  if (!definition) return true;
  if (normalizeLogiProviderAuthType(authType) === 'none') return definition.keyRequired === true;
  return true;
}
