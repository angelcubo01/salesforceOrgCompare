import { classifyLlmTransportFailure } from '../aiTransport.js';
import { normalizeUsage } from './aiProviderStream.js';
import { estimateLogiCost } from './logiModelPricing.js';
import { classifyLogiErrorSource, extractLogiReasonCode } from './logiErrors.js';
import { sanitizeLogiTelemetryProps } from './logiTelemetrySanitize.js';

export { sanitizeLogiTelemetryProps };

/** Longest `sfoc_transport` value we keep (`provider:openai-compatible` is 26). */
export const LOGI_TRANSPORT_MAX_LENGTH = 32;

/** @param {string} sessionKey */
export function hashLogiSessionKey(sessionKey) {
  const s = String(sessionKey || '').trim();
  if (!s) return '';
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0').slice(0, 16);
}

/**
 * @param {object[] | undefined} toolCalls
 */
export function countLogiToolCalls(toolCalls) {
  /** @type {{ total: number, fetch_log: number, fetch_section: number, org_query: number }} */
  const counts = { total: 0, fetch_log: 0, fetch_section: 0, org_query: 0 };
  for (const tc of toolCalls || []) {
    const name = tc?.function?.name || '';
    counts.total += 1;
    if (name === 'fetch_log_lines') counts.fetch_log += 1;
    else if (name === 'fetch_parsed_section') counts.fetch_section += 1;
    else if (name === 'org_query') counts.org_query += 1;
  }
  return counts;
}

/**
 * Provider label shared by `sfoc_provider` and `$ai_provider`:
 * `openai | anthropic | gemini | openrouter | openai-compatible | proxy`.
 * `provider:<id>` transports resolve to `<id>`; the legacy BYOK/direct OpenRouter
 * path resolves to `openrouter`; the Free Cloudflare proxy resolves to `proxy`.
 * @param {{ provider?: unknown, transport?: unknown, result?: { provider?: unknown } | null }} input
 * @returns {string}
 */
export function resolveLogiProviderLabel(input = {}) {
  const explicit = String(input.provider || input.result?.provider || '').trim();
  if (explicit) return explicit.slice(0, 32);
  const transport = String(input.transport || '').trim();
  if (transport.startsWith('provider:')) return transport.slice('provider:'.length).slice(0, 32);
  if (transport === 'proxy') return 'proxy';
  if (transport === 'byok' || transport === 'direct' || transport === 'openrouter_direct') return 'openrouter';
  return '';
}

/**
 * Canonical usage + cost for one result, whatever the transport returned.
 * Never invents numbers: a missing side stays missing, an unknown price yields
 * `costSource: 'unknown'` and no cost.
 * @param {any} result
 * @param {{ provider?: string, model?: string }} ctx
 */
export function resolveLogiUsageAndCost(result, ctx = {}) {
  const usage = normalizeUsage(result?.usage);
  const hasUsage = Object.keys(usage).length > 0;
  const usageSource = hasUsage ? 'provider' : 'missing';
  const providerCost = result?.cost != null && Number(result.cost) > 0 ? Number(result.cost) : undefined;
  const { cost, costSource } = estimateLogiCost({
    provider: ctx.provider,
    model: ctx.model,
    usage: hasUsage ? usage : null,
    providerCost
  });
  return { usage, usageSource, cost, costSource };
}

/**
 * @param {import('./aiTransport.js').ChatCompletionResponse} result
 * @param {import('./apexLogAiAdvisorConfig.js').LogiAdvisorConfig} config
 * @param {object} [context]
 * @returns {Record<string, string | number | boolean>}
 */
export function buildLogiAiMetrics(result, config, context = {}) {
  const toolCounts = countLogiToolCalls(result?.tool_calls);
  const transport =
    context.actualTransport ||
    (config?.transport === 'proxy' && config?.proxyUrl ? 'proxy' : 'direct');
  const configuredModel = String(context.modelConfigured ?? config?.model ?? '').slice(0, 120);
  const resolvedModel = String(context.modelResolved || context.modelSelected || configuredModel).slice(0, 120);
  const model = String(result?.model || resolvedModel || configuredModel).slice(0, 120);
  const provider = resolveLogiProviderLabel({ provider: context.provider, transport, result });

  /** @type {Record<string, string | number | boolean>} */
  const out = {
    sfoc_model: model,
    sfoc_model_configured: configuredModel,
    sfoc_model_resolved: resolvedModel,
    sfoc_latency_ms: Math.round(Number(result?.latencyMs) || 0),
    sfoc_transport: String(transport).slice(0, LOGI_TRANSPORT_MAX_LENGTH),
    sfoc_tool_calls_count: toolCounts.total,
    sfoc_tool_fetch_log: toolCounts.fetch_log,
    sfoc_tool_fetch_section: toolCounts.fetch_section,
    sfoc_tool_org_query: toolCounts.org_query
  };
  if (provider) out.sfoc_provider = provider;

  const { usage, usageSource, cost, costSource } = resolveLogiUsageAndCost(result, { provider, model });
  if (usage.prompt_tokens != null) out.sfoc_prompt_tokens = Number(usage.prompt_tokens);
  if (usage.completion_tokens != null) out.sfoc_completion_tokens = Number(usage.completion_tokens);
  if (usage.total_tokens != null) out.sfoc_total_tokens = Number(usage.total_tokens);
  if (usage.reasoning_tokens != null) out.sfoc_reasoning_tokens = Number(usage.reasoning_tokens);
  out.sfoc_usage_source = usageSource;
  if (cost != null) out.sfoc_total_cost_usd = cost;
  out.sfoc_cost_source = costSource;
  if (result?.finish_reason) out.sfoc_finish_reason = String(result.finish_reason).slice(0, 64);

  const toolsSupported = context.toolsSupported ?? result?.toolsSupported;
  if (typeof toolsSupported === 'boolean') out.sfoc_tools_supported = toolsSupported;
  const retryCount = Number(context.retryCount ?? result?.retryCount);
  if (Number.isFinite(retryCount) && retryCount >= 0) out.sfoc_retry_count = Math.floor(retryCount);

  if (context.iteration != null) out.sfoc_iteration = Number(context.iteration);
  if (context.logId) out.sfoc_log_id = String(context.logId).slice(0, 64);
  if (context.isNewChat) out.sfoc_is_new_chat = true;
  if (context.sessionKey) out.sfoc_session_key = hashLogiSessionKey(context.sessionKey);
  if (context.logiMode) out.sfoc_logi_mode = String(context.logiMode).slice(0, 16);
  if (context.requestedMode) out.sfoc_logi_mode_requested = String(context.requestedMode).slice(0, 16);
  if (context.modeFallback) out.sfoc_mode_fallback = true;
  if (context.modelSelected) out.sfoc_model_selected = String(context.modelSelected).slice(0, 120);
  if (context.modelSource) out.sfoc_model_source = String(context.modelSource).slice(0, 32);

  return out;
}

/**
 * Inverse of `resolveLogiProviderLabel`: the transport string for a provider label.
 * Direct BYOK providers -> `provider:<id>`; the Free Cloudflare proxy -> `proxy`; the
 * legacy OpenRouter-key path -> `byok`. Unknown/empty -> '' (caller default applies).
 * @param {unknown} provider
 */
export function transportForProviderLabel(provider) {
  const label = String(provider || '').trim();
  if (!label) return '';
  if (label === 'proxy') return 'proxy';
  if (label === 'openrouter') return 'byok';
  return `provider:${label}`.slice(0, LOGI_TRANSPORT_MAX_LENGTH);
}

/**
 * Properties for `logi_usage` actions `insight_run` / `assist_run` (and the extra
 * props of the matching `$ai_generation`). Additive only, content-free.
 *
 * @param {{
 *   surfaceId: string, actionId: string, promptVersion?: number | string,
 *   outputMode?: 'json' | 'markdown' | 'fallback' | string,
 *   provider?: string, model?: string, result?: any,
 *   config?: any, transport?: string, dataClass?: string, truncated?: boolean,
 *   sessionKey?: string, logiMode?: string, requestedMode?: string, modeFallback?: boolean,
 *   retryCount?: number, toolsSupported?: boolean, iteration?: number
 * }} input
 * @returns {Record<string, string | number | boolean>}
 */
export function buildLogiActionTelemetry(input) {
  const result = input?.result || {};
  const transport = input?.transport || transportForProviderLabel(input?.provider);
  const metrics = buildLogiAiMetrics(
    { ...result, model: result?.model || input?.model },
    input?.config || null,
    {
      iteration: input?.iteration ?? 0,
      actualTransport: transport || undefined,
      provider: input?.provider,
      sessionKey: input?.sessionKey,
      logiMode: input?.logiMode,
      requestedMode: input?.requestedMode,
      modeFallback: input?.modeFallback ?? result?.modeFallback,
      retryCount: input?.retryCount,
      toolsSupported: input?.toolsSupported ?? false,
      modelConfigured: input?.modelConfigured,
      modelResolved: input?.model,
      modelSelected: input?.modelSelected,
      modelSource: input?.modelSource
    }
  );
  /** @type {Record<string, unknown>} */
  const extra = {
    sfoc_surface: input?.surfaceId,
    sfoc_action_id: input?.actionId,
    sfoc_prompt_version: input?.promptVersion,
    sfoc_output_mode: input?.outputMode,
    sfoc_data_class: input?.dataClass,
    sfoc_context_truncated: input?.truncated === undefined ? undefined : Boolean(input.truncated)
  };
  return sanitizeLogiTelemetryProps({ ...metrics, ...extra });
}

/**
 * Additive extra props for the `$ai_generation` event of an action/chat turn.
 * @param {{ surfaceId?: string, actionId?: string, promptVersion?: number | string, outputMode?: string, provider?: string, costSource?: string, usageSource?: string, toolsSupported?: boolean, retryCount?: number }} input
 * @returns {Record<string, string | number | boolean>}
 */
export function buildLogiGenerationExtraProps(input = {}) {
  return sanitizeLogiTelemetryProps({
    sfoc_surface: input.surfaceId,
    sfoc_action_id: input.actionId,
    sfoc_prompt_version: input.promptVersion,
    sfoc_output_mode: input.outputMode,
    sfoc_provider: input.provider,
    $ai_provider: input.provider,
    sfoc_cost_source: input.costSource,
    sfoc_usage_source: input.usageSource,
    sfoc_tools_supported: input.toolsSupported,
    sfoc_retry_count: input.retryCount
  });
}

const LIMIT_REASONS = new Set([
  'MAX_CHATS_USER',
  'MAX_CHATS_DAY',
  'MAX_CHATS_MONTH',
  'MAX_ITERATIONS'
]);

const CONFIG_REASONS = new Set(['LOGI_DISABLED', 'TELEMETRY_REQUIRED']);

/**
 * @param {string} msg
 */
function parseLogiErrorCode(msg) {
  const m = String(msg || '');
  const explicit = m.match(/\b(LOGI_[A-Z0-9_]+)\b/);
  if (explicit) return explicit[1].slice(0, 64);
  if (/model|provider|endpoint|unavailable|overloaded/i.test(m)) return 'LLM_MODEL_EXHAUSTED';
  return 'UNKNOWN';
}

/**
 * @param {string} msg
 */
function parseHttpStatus(msg) {
  const m = String(msg || '').match(/HTTP_(\d{3})/);
  return m ? Number(m[1]) : undefined;
}

/**
 * `provider` for LOGI_PROVIDER_* (direct BYOK providers), `proxy`, `network`,
 * `entitlement`, `config`, `limit`, `openrouter` (legacy direct OpenRouter), `model`.
 * @param {string} msg
 * @param {string} [classified]
 */
function inferErrorSource(msg, classified) {
  const m = String(msg || '');
  const specific = classifyLogiErrorSource(m);
  if (specific) return specific;
  if (m.includes('LOGI_PROXY') || m.includes('LOGI_NO_PROXY')) return 'proxy';
  if (m.includes('LOGI_OPENROUTER')) return 'openrouter';
  if (classified === 'LLM_MODEL_EXHAUSTED' || parseLogiErrorCode(m) === 'LLM_MODEL_EXHAUSTED') {
    return 'model';
  }
  if (m.includes('LOGI_TIMEOUT') || m.includes('LOGI_NETWORK') || classified === 'LLM_TIMEOUT') {
    return 'network';
  }
  if (classified === 'LLM_PROXY_BLOCKED') return 'proxy';
  // Legacy default kept on purpose: existing dashboards bucket unclassified failures as 'network'.
  return 'network';
}

/**
 * @param {unknown} err
 * @param {object} [context]
 * @returns {Record<string, string | number | boolean>}
 */
export function buildLogiErrorMetrics(err, context = {}) {
  const reason = context.reason ? String(context.reason) : '';
  const msg = String(err?.message || err || reason || '');
  const provider = resolveLogiProviderLabel({ provider: context.provider, transport: context.transport });
  /** @type {Record<string, string | number | boolean>} */
  const additive = {};
  if (provider) additive.sfoc_provider = provider;
  if (typeof context.toolsSupported === 'boolean') additive.sfoc_tools_supported = context.toolsSupported;
  if (Number.isFinite(Number(context.retryCount))) additive.sfoc_retry_count = Math.floor(Number(context.retryCount));

  if (LIMIT_REASONS.has(reason)) {
    return {
      sfoc_error_reason: reason,
      sfoc_error_code: reason,
      sfoc_error_source: 'limit',
      sfoc_limit_reason: reason,
      ...additive
    };
  }

  if (CONFIG_REASONS.has(reason)) {
    return {
      sfoc_error_reason: reason,
      sfoc_error_code: reason,
      sfoc_error_source: 'config',
      ...additive
    };
  }

  if (reason === 'ORG_QUERY_FAILED' || context.errorSource === 'org_query') {
    return {
      sfoc_error_reason: 'ORG_QUERY_FAILED',
      sfoc_error_code: String(context.errorCode || 'ORG_QUERY_FAILED').slice(0, 64),
      sfoc_error_source: 'org_query',
      ...(context.orgQueryVariant
        ? { sfoc_org_query_variant: String(context.orgQueryVariant).slice(0, 32) }
        : {}),
      ...additive
    };
  }

  if (reason === 'BOOTSTRAP_FAILED' || context.errorSource === 'bootstrap') {
    return {
      sfoc_error_reason: 'BOOTSTRAP_FAILED',
      sfoc_error_code: parseLogiErrorCode(msg),
      sfoc_error_source: 'bootstrap',
      ...additive
    };
  }

  const classified = reason || classifyLlmTransportFailure(err);
  const errorCode = extractLogiReasonCode(msg) || parseLogiErrorCode(msg);
  const httpStatus = parseHttpStatus(msg);

  /** @type {Record<string, string | number | boolean>} */
  const out = {
    sfoc_error_reason: String(classified).slice(0, 64),
    sfoc_error_code: errorCode,
    sfoc_error_source: inferErrorSource(`${msg} ${reason}`, String(classified)),
    ...additive
  };

  if (httpStatus != null) out.sfoc_http_status = httpStatus;
  if (context.transport) out.sfoc_transport = String(context.transport).slice(0, LOGI_TRANSPORT_MAX_LENGTH);
  if (context.modelConfigured) {
    out.sfoc_model_configured = String(context.modelConfigured).slice(0, 120);
  }
  if (context.retryExhausted) out.sfoc_retry_exhausted = true;
  if (context.latencyMs != null) out.sfoc_latency_ms = Math.round(Number(context.latencyMs));

  return out;
}
