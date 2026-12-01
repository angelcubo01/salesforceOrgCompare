/**
 * Declared capabilities per provider x model.
 *
 *   getModelCapabilities(provider, modelId, opts?) ->
 *     { streaming, tools, jsonMode, reasoning, usage }
 *
 * Sources, in priority order: `opts.probed` (result of a "Test" probe), the
 * model listing (`opts.supportedParameters`), id-pattern rules, then the
 * provider defaults from logiProviderRegistry.js. Anything not verified is
 * declared `false` rather than guessed:
 *  - Gemini: its Interactions tool-call stream shape is unverified, so `tools:false`.
 *  - OpenRouter `:free` models: tools / JSON are frequently missing -> `false`.
 *
 * `jsonMode` means "the provider natively supports a structured-output switch
 * the adapter MAY use". The direct adapters currently rely on prompt + tolerant
 * parser, so Insight actions work either way (Markdown fallback).
 *
 * Contract used by chat: when `tools` is false the request is sent WITHOUT tools
 * and the UI-facing result carries `toolsSupported:false`.
 */

import { getLogiProviderDefinition } from './logiProviderRegistry.js';

/**
 * @typedef {object} LogiModelCapabilities
 * @property {boolean} streaming  SSE streaming works for this provider/model.
 * @property {boolean} tools      Function/tool calling is usable.
 * @property {boolean} jsonMode   Native JSON / structured-output switch exists.
 * @property {boolean} reasoning  Reasoning ("thinking") model: extra params, thinking tokens in usage.
 * @property {boolean} usage      The provider reports token usage in the stream.
 */

/** @type {Readonly<LogiModelCapabilities>} */
export const UNKNOWN_MODEL_CAPABILITIES = Object.freeze({
  streaming: true,
  tools: false,
  jsonMode: false,
  reasoning: false,
  usage: false
});

/**
 * Tool support learned at runtime (a server answered "tools not supported", or the
 * "Test" probe saw it). Keyed by provider + baseUrl + model, in memory only: the
 * service worker simply re-learns it after a restart.
 * @type {Map<string, boolean>}
 */
const learnedTools = new Map();

/** @param {string} provider @param {string} modelId @param {string} [baseUrl] */
export function capabilityKey(provider, modelId, baseUrl = '') {
  return `${normId(provider)}|${normId(baseUrl).replace(/\/+$/, '')}|${normId(modelId)}`;
}

/** Records that this exact model does (or does not) accept tools. */
export function recordLearnedToolSupport(provider, modelId, baseUrl, supported) {
  learnedTools.set(capabilityKey(provider, modelId, baseUrl), supported === true);
}

/** Tests only. */
export function resetLearnedCapabilitiesForTests() {
  learnedTools.clear();
}

const NON_CHAT_RE = /(embedding|embed-|whisper|tts|dall-e|gpt-image|moderation|transcribe|realtime|audio-preview|rerank)/i;
const OPENAI_REASONING_RE = /(^|[/:])(o\d(?:-|$|\b)|gpt-5)/i;
const ANTHROPIC_REASONING_RE = /(opus-4|sonnet-4|opus-5|sonnet-5|fable|mythos|3-7-sonnet|3\.7-sonnet|haiku-4-5|haiku-5)/i;
const GENERIC_REASONING_RE = /(reason|thinking|\br1\b|deepseek-r1|qwq|o1|o3|o4)/i;

/**
 * @param {unknown} value
 * @returns {string}
 */
function normId(value) {
  return String(value ?? '').trim();
}

/** @param {string} id */
function isFreeOpenRouterModel(id) {
  return /:free$/i.test(id);
}

/**
 * Provider-level flags come from the registry (single source of truth); only the
 * per-model refinements are decided here.
 * @param {string} provider
 * @param {string} id
 * @returns {LogiModelCapabilities}
 */
function defaultsFor(provider, id) {
  const base = getLogiProviderDefinition(provider)?.capabilities;
  if (!base) return { ...UNKNOWN_MODEL_CAPABILITIES };
  if (NON_CHAT_RE.test(id)) {
    return { streaming: false, tools: false, jsonMode: false, reasoning: false, usage: false };
  }
  /** @type {LogiModelCapabilities} */
  const caps = {
    streaming: base.streaming === true,
    tools: base.tools === true,
    jsonMode: base.jsonMode === true,
    reasoning: false,
    usage: base.usage === true
  };
  switch (provider) {
    case 'openai':
      caps.reasoning = OPENAI_REASONING_RE.test(id);
      break;
    case 'anthropic':
      caps.reasoning = ANTHROPIC_REASONING_RE.test(id);
      break;
    case 'gemini':
      caps.reasoning = /gemini-(2\.5|3)/i.test(id);
      break;
    case 'openrouter':
      // Free community models often lack tool calling and JSON mode: do not claim them.
      if (isFreeOpenRouterModel(id)) {
        caps.tools = false;
        caps.jsonMode = false;
      }
      caps.reasoning = GENERIC_REASONING_RE.test(id) || OPENAI_REASONING_RE.test(id);
      break;
    case 'openai-compatible':
      caps.reasoning = GENERIC_REASONING_RE.test(id);
      break;
    default:
      break;
  }
  return caps;
}

/**
 * @param {string} provider
 * @param {string} modelId
 * @param {{
 *   supportedParameters?: string[] | null,
 *   probed?: Partial<LogiModelCapabilities> | null,
 *   baseUrl?: string
 * }} [opts]
 * @returns {LogiModelCapabilities}
 */
export function getModelCapabilities(provider, modelId, opts = {}) {
  const providerId = normId(provider);
  const id = normId(modelId);
  const definition = getLogiProviderDefinition(providerId);
  if (!definition) return { ...UNKNOWN_MODEL_CAPABILITIES };

  /** @type {LogiModelCapabilities} */
  const caps = { ...defaultsFor(providerId, id) };

  const params = Array.isArray(opts?.supportedParameters)
    ? opts.supportedParameters.map((p) => String(p).toLowerCase())
    : null;
  if (params && params.length) {
    caps.tools = params.includes('tools');
    caps.jsonMode = params.includes('response_format') || params.includes('structured_outputs');
    if (params.includes('reasoning') || params.includes('include_reasoning')) caps.reasoning = true;
  }

  const learned = learnedTools.get(capabilityKey(providerId, id, opts?.baseUrl));
  if (typeof learned === 'boolean') caps.tools = learned;

  const probed = opts?.probed;
  if (probed && typeof probed === 'object') {
    for (const key of /** @type {const} */ (['streaming', 'tools', 'jsonMode', 'reasoning', 'usage'])) {
      if (typeof probed[key] === 'boolean') caps[key] = probed[key];
    }
  }
  return caps;
}

/** Convenience: does chat need to drop tools for this model? */
export function modelSupportsTools(provider, modelId, opts) {
  return getModelCapabilities(provider, modelId, opts).tools === true;
}

/**
 * Error from a provider that says "this model does not accept tools". Used to
 * degrade ONCE (resend without tools) for servers whose capability we could not
 * know in advance (OpenAI-compatible hosts, Ollama, odd OpenRouter models).
 * @param {unknown} err
 */
export function isToolsUnsupportedError(err) {
  const msg = String(/** @type {any} */ (err)?.message || err || '');
  if (!/HTTP_(?:400|404|422)\b/.test(msg)) return false;
  return /(does not support|doesn'?t support|not support(?:ed)?|unsupported|no endpoints found|invalid)[^.]{0,60}\b(tools?|function[ _-]?calling|tool[ _-]?use|tool_choice)\b|\b(tools?|function[ _-]?calling|tool_choice)\b[^.]{0,60}(not supported|unsupported|not allowed|invalid)/i.test(msg);
}
