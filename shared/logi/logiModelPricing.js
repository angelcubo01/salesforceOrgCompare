/**
 * Precios OpenRouter (USD) para UI de preferencias BYOK.
 * La API pública expone pricing.prompt / pricing.completion como USD por token.
 */

/** @typedef {{ promptPer1M: number, completionPer1M: number, source: 'live' | 'fallback' }} LogiModelPricing */

/**
 * Fallback aproximado cuando la API no responde o el id ya no está en catálogo.
 * Valores en USD por 1M tokens (in / out).
 * @type {Readonly<Record<string, { promptPer1M: number, completionPer1M: number }>>}
 */
export const FALLBACK_LOGI_MODEL_PRICING = Object.freeze({
  'anthropic/claude-opus-4': { promptPer1M: 15, completionPer1M: 75 },
  'anthropic/claude-sonnet-4': { promptPer1M: 3, completionPer1M: 15 },
  'anthropic/claude-3.7-sonnet': { promptPer1M: 3, completionPer1M: 15 },
  'anthropic/claude-3.5-sonnet': { promptPer1M: 3, completionPer1M: 15 },
  'anthropic/claude-3.5-haiku': { promptPer1M: 0.8, completionPer1M: 4 },
  'openai/gpt-4o': { promptPer1M: 2.5, completionPer1M: 10 },
  'openai/gpt-4o-mini': { promptPer1M: 0.15, completionPer1M: 0.6 },
  'openai/gpt-4-turbo': { promptPer1M: 10, completionPer1M: 30 },
  'openai/o1': { promptPer1M: 15, completionPer1M: 60 },
  'openai/o3-mini': { promptPer1M: 1.1, completionPer1M: 4.4 },
  'google/gemini-2.5-pro-preview': { promptPer1M: 1.25, completionPer1M: 10 },
  'qwen/qwen3-coder': { promptPer1M: 0.3, completionPer1M: 1 }
});

/**
 * @param {unknown} perToken
 * @returns {number | null}
 */
export function openRouterPerTokenToPer1M(perToken) {
  const n = Number(perToken);
  if (!Number.isFinite(n) || n < 0) return null;
  return n * 1_000_000;
}

/**
 * @param {number} value
 * @returns {string}
 */
export function formatUsdPer1M(value) {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '$0';
  if (value < 0.01) return `$${value.toFixed(4)}`;
  if (value < 1) return `$${value.toFixed(2)}`;
  return `$${value.toFixed(2)}`;
}

/**
 * @param {LogiModelPricing | null | undefined} pricing
 * @param {{ freeLabel?: string, unknownLabel?: string }} [labels]
 * @returns {string}
 */
export function formatLogiModelPricingLabel(pricing, labels = {}) {
  if (!pricing) return labels.unknownLabel || '—';
  if (pricing.promptPer1M === 0 && pricing.completionPer1M === 0) {
    return labels.freeLabel || 'Free';
  }
  return `In ${formatUsdPer1M(pricing.promptPer1M)} · Out ${formatUsdPer1M(pricing.completionPer1M)} /1M`;
}

/**
 * @param {string} modelId
 * @param {Record<string, LogiModelPricing> | null | undefined} liveMap
 * @returns {LogiModelPricing | null}
 */
export function resolveLogiModelPricing(modelId, liveMap = null) {
  const id = String(modelId || '').trim();
  if (!id) return null;
  if (/:free$/i.test(id)) {
    return { promptPer1M: 0, completionPer1M: 0, source: 'live' };
  }
  const live = liveMap?.[id];
  if (live) return live;
  const fb = FALLBACK_LOGI_MODEL_PRICING[id];
  if (fb) {
    return {
      promptPer1M: fb.promptPer1M,
      completionPer1M: fb.completionPer1M,
      source: 'fallback'
    };
  }
  return null;
}

/**
 * @param {unknown} rawModels
 * @returns {Record<string, LogiModelPricing>}
 */
export function parseOpenRouterModelsPricing(rawModels) {
  /** @type {Record<string, LogiModelPricing>} */
  const out = {};
  const list = Array.isArray(rawModels)
    ? rawModels
    : rawModels && typeof rawModels === 'object' && Array.isArray(/** @type {any} */ (rawModels).data)
      ? /** @type {any} */ (rawModels).data
      : [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    if (!id) continue;
    const pricing = item.pricing && typeof item.pricing === 'object' ? item.pricing : null;
    if (!pricing) continue;
    const promptPer1M = openRouterPerTokenToPer1M(pricing.prompt);
    const completionPer1M = openRouterPerTokenToPer1M(pricing.completion);
    if (promptPer1M == null || completionPer1M == null) continue;
    out[id] = { promptPer1M, completionPer1M, source: 'live' };
  }
  return out;
}

/* ------------------------------------------------------------------------- */
/* Native provider ids -> list price table (cost_source: 'table' | 'unknown').  */
/* ------------------------------------------------------------------------- */

/**
 * USD per 1M tokens (list price, standard tier). This is an ESTIMATE source:
 * it ignores prompt-cache discounts, batch/flex tiers and regional uplifts.
 * A model that is not matched here yields `cost_source: 'unknown'` and NO cost:
 * numbers are never invented. Order matters (first match wins).
 * `longPrompt` applies when the prompt exceeds `above` tokens.
 * @type {Readonly<Record<string, ReadonlyArray<{ re: RegExp, promptPer1M: number, completionPer1M: number, longPrompt?: { above: number, promptPer1M: number, completionPer1M: number } }>>>}
 */
export const NATIVE_MODEL_PRICING = Object.freeze({
  anthropic: [
    { re: /^claude-opus-5-5$/, promptPer1M: 4, completionPer1M: 20 },
    { re: /^claude-opus-5$/, promptPer1M: 5, completionPer1M: 25 },
    { re: /^claude-opus-4-(?:5|6|7|8)$/, promptPer1M: 5, completionPer1M: 25 },
    { re: /^claude-(?:opus-4(?:-1)?|3-opus)$/, promptPer1M: 15, completionPer1M: 75 },
    { re: /^claude-sonnet-5(?:-5)?$/, promptPer1M: 2, completionPer1M: 10 },
    { re: /^claude-(?:sonnet-4(?:-5|-6)?|3-7-sonnet|3-5-sonnet)$/, promptPer1M: 3, completionPer1M: 15 },
    {
      re: /^claude-haiku-5-5$/, promptPer1M: 0.1, completionPer1M: 0.5,
      longPrompt: { above: 100_000, promptPer1M: 0.5, completionPer1M: 2.5 }
    },
    { re: /^claude-haiku-4-5$/, promptPer1M: 1, completionPer1M: 5 },
    { re: /^claude-3-5-haiku$/, promptPer1M: 0.8, completionPer1M: 4 },
    { re: /^claude-(?:fable|mythos)-5-2$/, promptPer1M: 8, completionPer1M: 40 },
    { re: /^claude-(?:fable|mythos)-5(?:-1)?$/, promptPer1M: 10, completionPer1M: 50 }
  ],
  openai: [
    { re: /^gpt-4o-mini$/, promptPer1M: 0.15, completionPer1M: 0.6 },
    { re: /^gpt-4o$/, promptPer1M: 2.5, completionPer1M: 10 },
    { re: /^gpt-4-turbo$/, promptPer1M: 10, completionPer1M: 30 },
    { re: /^gpt-4\.1-nano$/, promptPer1M: 0.1, completionPer1M: 0.4 },
    { re: /^gpt-4\.1-mini$/, promptPer1M: 0.4, completionPer1M: 1.6 },
    { re: /^gpt-4\.1$/, promptPer1M: 2, completionPer1M: 8 },
    { re: /^gpt-5-nano$/, promptPer1M: 0.05, completionPer1M: 0.4 },
    { re: /^gpt-5-mini$/, promptPer1M: 0.25, completionPer1M: 2 },
    { re: /^gpt-5$/, promptPer1M: 1.25, completionPer1M: 10 },
    { re: /^o1$/, promptPer1M: 15, completionPer1M: 60 },
    { re: /^o3-mini$/, promptPer1M: 1.1, completionPer1M: 4.4 },
    { re: /^o4-mini$/, promptPer1M: 1.1, completionPer1M: 4.4 },
    { re: /^o3$/, promptPer1M: 2, completionPer1M: 8 }
  ],
  gemini: [
    { re: /^gemini-2\.5-flash-lite$/, promptPer1M: 0.1, completionPer1M: 0.4 },
    { re: /^gemini-2\.5-flash$/, promptPer1M: 0.3, completionPer1M: 2.5 },
    {
      re: /^gemini-2\.5-pro$/, promptPer1M: 1.25, completionPer1M: 10,
      longPrompt: { above: 200_000, promptPer1M: 2.5, completionPer1M: 15 }
    },
    { re: /^gemini-2\.0-flash$/, promptPer1M: 0.1, completionPer1M: 0.4 }
  ]
});

/**
 * Canonical id for table lookup: lowercase, no vendor prefix (`anthropic/`,
 * `models/`), no `:free` style suffix, no dated snapshot suffix, `.` -> `-`
 * for Anthropic version numbers.
 * @param {string} provider
 * @param {string} modelId
 */
export function normalizeNativeModelId(provider, modelId) {
  let id = String(modelId || '').trim().toLowerCase();
  if (!id) return '';
  id = id.replace(/^models\//, '').replace(/^[a-z0-9-]+\//, '');
  id = id.replace(/:.*$/, '');
  id = id.replace(/-(?:20\d{6}|20\d{2}-\d{2}-\d{2})$/, '').replace(/-(?:latest|preview.*)$/, '');
  if (provider === 'anthropic') id = id.replace(/\./g, '-');
  return id;
}

/**
 * @param {string} provider
 * @param {string} modelId
 * @returns {{ promptPer1M: number, completionPer1M: number, longPrompt?: { above: number, promptPer1M: number, completionPer1M: number } } | null}
 */
export function resolveNativeModelPricing(provider, modelId) {
  const rules = NATIVE_MODEL_PRICING[provider];
  if (!rules) return null;
  const id = normalizeNativeModelId(provider, modelId);
  if (!id) return null;
  const rule = rules.find((r) => r.re.test(id));
  return rule
    ? {
        promptPer1M: rule.promptPer1M,
        completionPer1M: rule.completionPer1M,
        ...(rule.longPrompt ? { longPrompt: rule.longPrompt } : {})
      }
    : null;
}

/**
 * Cost of one request with an explicit, honest source.
 *  - 'provider': the provider reported the cost itself (OpenRouter `usage.cost`).
 *  - 'table'   : estimated from list prices above (or `:free` => 0).
 *  - 'unknown' : no cost reported and the model is not in the table -> no number.
 * @param {{ provider?: string, model?: string, usage?: { prompt_tokens?: number, completion_tokens?: number } | null, providerCost?: unknown }} input
 * @returns {{ cost?: number, costSource: 'provider' | 'table' | 'unknown' }}
 */
export function estimateLogiCost(input) {
  const reported = Number(input?.providerCost);
  if (input?.providerCost != null && Number.isFinite(reported) && reported > 0) {
    return { cost: reported, costSource: 'provider' };
  }
  const provider = String(input?.provider || '');
  const model = String(input?.model || '');
  if (/:free$/i.test(model)) return { cost: 0, costSource: 'table' };
  const usage = input?.usage || null;
  const prompt = Number(usage?.prompt_tokens);
  const completion = Number(usage?.completion_tokens);
  if (!Number.isFinite(prompt) || !Number.isFinite(completion)) return { costSource: 'unknown' };

  let pricing = resolveNativeModelPricing(provider, model);
  if (!pricing && provider === 'openrouter') {
    const fb = resolveLogiModelPricing(model, null);
    if (fb) pricing = { promptPer1M: fb.promptPer1M, completionPer1M: fb.completionPer1M };
  }
  if (!pricing) return { costSource: 'unknown' };
  const tier = pricing.longPrompt && prompt > pricing.longPrompt.above ? pricing.longPrompt : pricing;
  const cost = (prompt * tier.promptPer1M + completion * tier.completionPer1M) / 1_000_000;
  return { cost: Math.round(cost * 1e8) / 1e8, costSource: 'table' };
}
