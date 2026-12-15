/**
 * Single execution layer for every Logi LLM request (chat, summarize, one-shot
 * actions). It owns:
 *   - which path runs: a saved direct provider or the legacy Free/OpenRouter path;
 *   - the BYOK gate: a saved provider only applies while `modes.byok.enabled`
 *     (remote flag) allows it and the coerced user mode is `byok`;
 *   - model resolution (one function, per-provider selection, models[0] fallback);
 *   - capability handling: no tools for models that cannot use them, with a
 *     `toolsSupported:false` flag for the UI, and a one-shot downgrade when an
 *     unknown server rejects tools;
 *   - transient retry/backoff (429 without billing problem, 5xx, connection)
 *     and NO retry of deterministic client errors or daily quotas.
 *
 * Errors thrown here always carry a stable `LOGI_*` code (see logiErrors.js).
 */
import { resolveLogiRuntime, coerceLogiUserMode } from '../../shared/logi/apexLogAiAdvisorConfig.js';
import { getModelCapabilities, isToolsUnsupportedError, recordLearnedToolSupport } from '../../shared/logi/logiModelCapabilities.js';
import { resolveLogiProviderModel } from '../../shared/logi/logiModelResolution.js';
import {
  isLogiDeterministicClientError,
  isLogiRetryableProviderError,
  LogiReasonError
} from '../../shared/logi/logiErrors.js';
import { streamAiProviderCompletion } from '../../shared/logi/aiProviderAdapters.js';
import { createChatCompletion } from '../../shared/aiTransport.js';
import { getLogiProviderSettings, isLogiProviderConfigured } from './logiProviderSettings.js';
import { logiCompatibleImageContent } from '../../shared/logi/logiImages.js';

const FREE_VISION_MODELS = new Set([
  'google/gemma-4-26b-a4b-it:free',
  'google/gemma-4-31b-it:free',
  'openrouter/free'
]);

/** Extra attempts after the first one, for transient direct-provider failures. */
export const LOGI_PROVIDER_MAX_RETRIES = 2;
export const LOGI_PROVIDER_RETRY_BASE_MS = 800;

/** @param {number} ms @param {AbortSignal} [signal] */
function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const e = new Error('LOGI_CANCELLED');
      e.name = 'AbortError';
      reject(e);
      return;
    }
    const timer = setTimeout(() => { signal?.removeEventListener?.('abort', onAbort); resolve(undefined); }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      const e = new Error('LOGI_CANCELLED');
      e.name = 'AbortError';
      reject(e);
    };
    signal?.addEventListener?.('abort', onAbort, { once: true });
  });
}

/** @param {unknown} err */
function isAbort(err) {
  const msg = String(/** @type {any} */ (err)?.message || err || '');
  return /** @type {any} */ (err)?.name === 'AbortError' && !msg.includes('LOGI_TIMEOUT');
}

/**
 * Direct-provider path allowed? Needs a saved provider id, remote BYOK enabled
 * and a coerced user mode of `byok`. Anything else falls back to the legacy path
 * (so switching BYOK off remotely stops direct-provider traffic immediately).
 * @param {import('../../shared/logi/apexLogAiAdvisorConfig.js').LogiAdvisorConfig} config
 * @param {{ logiProviderId?: string | null, logiMode?: string }} userSettings
 */
export function isDirectProviderAllowed(config, userSettings) {
  const providerId = typeof userSettings?.logiProviderId === 'string' ? userSettings.logiProviderId.trim() : '';
  if (!providerId) return false;
  if (config?.modes?.byok?.enabled !== true) return false;
  return coerceLogiUserMode(config, userSettings?.logiMode) === 'byok';
}

/**
 * Resolves HOW a request will run, without doing it.
 *
 * @param {import('../../shared/logi/apexLogAiAdvisorConfig.js').LogiAdvisorConfig} config
 * @param {ReturnType<typeof import('../../shared/logi/logiUserSettings.js').normalizeLogiUserSettings>} userSettings
 * @param {{ requestedModel?: string | null, strict?: boolean, ignoreLegacySelection?: boolean }} [opts]
 * @returns {Promise<{
 *   kind: 'provider' | 'legacy',
 *   provider: any | null,
 *   providerLabel: string,
 *   transport: string,
 *   model: string | null,
 *   models: string[],
 *   runtime: import('../../shared/logi/apexLogAiAdvisorConfig.js').LogiRuntime,
 *   capabilities: import('../../shared/logi/logiModelCapabilities.js').LogiModelCapabilities,
 *   toolsSupported: boolean,
 *   modelSource: string
 * }>}
 */
export async function resolveLogiExecution(config, userSettings, opts = {}) {
  const requested = typeof opts.requestedModel === 'string' ? opts.requestedModel.trim() : '';
  const legacySelection = opts.ignoreLegacySelection ? null : userSettings?.logiSelectedByokModel;
  const baseRuntime = resolveLogiRuntime(config, { ...userSettings, logiSelectedByokModel: legacySelection });

  const providerId = typeof userSettings?.logiProviderId === 'string' ? userSettings.logiProviderId.trim() : '';
  if (providerId && isDirectProviderAllowed(config, userSettings)) {
    const provider = (await getLogiProviderSettings()).find((item) => item.id === providerId);
    if (!provider || !isLogiProviderConfigured(provider)) {
      if (opts.strict !== false) throw new LogiReasonError('LOGI_PROVIDER_NOT_CONFIGURED');
    } else {
      const resolved = resolveLogiProviderModel(provider, {
        requested,
        selectedByProvider: userSettings.logiSelectedModelByProvider,
        allowCustom: config?.modes?.byok?.allowCustomModelId !== false
      });
      if (!resolved.model) throw new LogiReasonError('LOGI_PROVIDER_MODEL_REQUIRED');
      const capabilities = getModelCapabilities(provider.provider, resolved.model, { baseUrl: provider.baseUrl });
      const runtime = {
        ...baseRuntime,
        mode: /** @type {'byok'} */ ('byok'),
        requestedMode: /** @type {'byok'} */ ('byok'),
        modeFallback: false,
        fallbackReason: null,
        models: resolved.models,
        selectedModel: resolved.model,
        byokActive: true,
        apiKeySource: /** @type {'user'} */ ('user'),
        transport: `provider:${provider.provider}`,
        providerId: provider.id
      };
      return {
        kind: 'provider',
        provider,
        providerLabel: provider.provider,
        transport: `provider:${provider.provider}`,
        model: resolved.model,
        models: resolved.models,
        runtime,
        capabilities,
        toolsSupported: capabilities.tools === true,
        modelSource: resolved.source
      };
    }
  }

  // Legacy: Free proxy or the user's OpenRouter key. The per-chat picker only
  // applies in legacy BYOK, where `logiSelectedByokModel` is an OpenRouter id.
  const transport =
    baseRuntime.transport === 'openrouter_direct' && baseRuntime.apiKeySource === 'user'
      ? 'byok'
      : config?.transport === 'proxy' && config?.proxyUrl
        ? 'proxy'
        : 'direct';
  const providerLabel = transport === 'proxy' ? 'proxy' : 'openrouter';
  // Legacy per-chat pick (already validated against the remote allow-list by the caller):
  // applied through the runtime so the model chain starts with it.
  const legacyRuntime =
    requested && !opts.ignoreLegacySelection
      ? resolveLogiRuntime(config, { ...userSettings, logiSelectedByokModel: legacySelection }, requested)
      : baseRuntime;
  const model = legacyRuntime.selectedModel || legacyRuntime.models?.[0] || null;
  return {
    kind: 'legacy',
    provider: null,
    providerLabel,
    transport,
    model,
    models: legacyRuntime.models || [],
    runtime: legacyRuntime,
    capabilities: getModelCapabilities('openrouter', model || '', {}),
    // The legacy path always sends tools: Free models are curated by the flag payload.
    toolsSupported: true,
    modelSource: legacyRuntime.selectedModel ? 'selected' : 'chain'
  };
}

/** Quotas follow the resolved transport, including an effective Free fallback. */
export function isFreeLogiExecution(execution) {
  return execution?.kind !== 'provider' && execution?.transport !== 'byok';
}

/**
 * Executes one completion for a resolved execution, applying capability
 * handling and bounded retries. Never retries user cancellations, timeouts,
 * deterministic 4xx, billing 429s or the proxy's daily quota.
 *
 * @param {Awaited<ReturnType<typeof resolveLogiExecution>>} exec
 * @param {{ messages: object[], tools?: object[], max_tokens?: number }} request
 * @param {{
 *   config: any, signal?: AbortSignal, installId?: string, onDelta?: (t: string) => void,
 *   beforeProviderRequest?: () => Promise<boolean>,
 *   sleepFn?: typeof sleep, completeProvider?: typeof streamAiProviderCompletion, completeLegacy?: typeof createChatCompletion
 * }} deps
 * @returns {Promise<any>} completion result + `toolsSupported`, `retryCount`, `provider`
 */
export async function runLogiCompletion(exec, request, deps) {
  const doSleep = deps.sleepFn || sleep;
  const completeProvider = deps.completeProvider || streamAiProviderCompletion;
  const completeLegacy = deps.completeLegacy || createChatCompletion;
  const wantsTools = Array.isArray(request.tools) && request.tools.length > 0;
  const hasImages = request.messages.some((message) => message.role === 'user' && message.images?.length);
  const visionModels = hasImages && isFreeLogiExecution(exec)
    ? exec.models.filter((id) => FREE_VISION_MODELS.has(id))
    : [];
  const models = visionModels.length ? visionModels : exec.models;
  const messages = hasImages && exec.kind !== 'provider'
    ? request.messages.map(({ images, ...message }) => images?.length && message.role === 'user'
      ? { ...message, content: logiCompatibleImageContent(message.content, images) }
      : message)
    : request.messages;
  let useTools = wantsTools && exec.toolsSupported;
  let toolsDowngraded = false;
  let retryCount = 0;

  for (let attempt = 0; ; attempt += 1) {
    if (deps.beforeProviderRequest && !await deps.beforeProviderRequest()) throw new LogiReasonError('LOGI_RECORD_ACCESS_CHANGED');
    const body = {
      messages,
      max_tokens: request.max_tokens,
      ...(useTools ? { tools: request.tools } : {})
    };
    try {
      let result;
      if (exec.kind === 'provider') {
        result = await completeProvider(
          exec.provider.provider,
          exec.provider,
          { ...body, model: exec.model },
          { signal: deps.signal, onDelta: deps.onDelta }
        );
      } else {
        result = await completeLegacy(
          deps.config,
          { ...body, models },
          { signal: deps.signal, installId: deps.installId, runtime: exec.runtime, onDelta: deps.onDelta }
        );
      }
      return {
        ...result,
        provider: result?.provider || exec.providerLabel,
        toolsSupported: wantsTools ? useTools : exec.toolsSupported,
        retryCount,
        ...(toolsDowngraded ? { toolsDowngraded: true } : {})
      };
    } catch (err) {
      if (isAbort(err) || deps.signal?.aborted) throw err;
      if (hasImages && /HTTP_(?:400|404|422)\b/i.test(err?.message) &&
          /(?:image|vision|multimodal|modalit)/i.test(err?.message) &&
          /(?:not support|unsupported|text.only|no endpoints|invalid)/i.test(err?.message)) {
        throw new LogiReasonError('LOGI_IMAGES_UNSUPPORTED');
      }

      // An unknown server (Ollama, odd OpenRouter model) may reject tools: learn it and
      // resend ONCE without them instead of failing the whole chat.
      if (useTools && !toolsDowngraded && exec.kind === 'provider' && isToolsUnsupportedError(err)) {
        recordLearnedToolSupport(exec.provider.provider, exec.model, exec.provider.baseUrl, false);
        useTools = false;
        toolsDowngraded = true;
        continue;
      }

      if (exec.kind === 'provider' && !isLogiDeterministicClientError(err) && isLogiRetryableProviderError(err) && retryCount < LOGI_PROVIDER_MAX_RETRIES) {
        retryCount += 1;
        await doSleep(LOGI_PROVIDER_RETRY_BASE_MS * 2 ** (retryCount - 1), deps.signal);
        continue;
      }
      /** @type {any} */ (err).retryCount = retryCount;
      throw err;
    }
  }
}
