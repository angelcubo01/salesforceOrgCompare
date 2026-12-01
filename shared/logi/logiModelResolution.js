/**
 * ONE place that decides which model a direct-provider request uses.
 * Shared by chat, summarize and `logi:runAction` (via background/logi/logiExecution.js).
 *
 * Precedence:
 *   1. `requested`  - the per-chat picker value, if it is a known model of this
 *                     provider (or any sane id when custom ids are allowed);
 *   2. the model the user last selected FOR THIS PROVIDER
 *      (`logiSelectedModelByProvider[provider.id]`) - never shared across providers,
 *      so a `gpt-4o` picked on OpenAI can never leak into an OpenRouter/Anthropic call;
 *   3. the provider's configured `model`;
 *   4. the first model of its catalog.
 * The returned catalog is deduplicated and always starts with the resolved model.
 */

const MODEL_ID_RE = /^[^\s\u0000-\u001f]{1,160}$/;

/** @param {unknown} value */
export function isSaneLogiModelId(value) {
  return typeof value === 'string' && MODEL_ID_RE.test(value.trim());
}

/**
 * @param {unknown[]} list
 * @returns {string[]}
 */
export function dedupeLogiModels(list) {
  const seen = new Set();
  /** @type {string[]} */
  const out = [];
  for (const item of Array.isArray(list) ? list : []) {
    const id = String(item ?? '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * @param {{ id?: string, model?: string, models?: string[] } | null | undefined} provider
 * @param {{
 *   requested?: string | null,
 *   selectedByProvider?: Record<string, string> | null,
 *   allowCustom?: boolean
 * }} [opts]
 * @returns {{ model: string | null, models: string[], source: 'requested' | 'selected' | 'configured' | 'first' | 'none' }}
 */
export function resolveLogiProviderModel(provider, opts = {}) {
  const configured = String(provider?.model || '').trim();
  const catalog = dedupeLogiModels([configured, ...(provider?.models || [])]);
  const allowCustom = opts.allowCustom !== false;
  const isUsable = (id) => Boolean(id) && (catalog.includes(id) || (allowCustom && isSaneLogiModelId(id)));

  const requested = String(opts.requested || '').trim();
  const stored = String(opts.selectedByProvider?.[String(provider?.id || '')] || '').trim();

  /** @type {string | null} */
  let model = null;
  /** @type {'requested' | 'selected' | 'configured' | 'first' | 'none'} */
  let source = 'none';
  if (requested && requested !== '__auto__' && isUsable(requested)) {
    model = requested; source = 'requested';
  } else if (stored && isUsable(stored)) {
    model = stored; source = 'selected';
  } else if (configured) {
    model = configured; source = 'configured';
  } else if (catalog[0]) {
    model = catalog[0]; source = 'first';
  }
  return { model, models: dedupeLogiModels([model, ...catalog]), source };
}

/**
 * Per-provider selection map normalizer (settings storage).
 * @param {unknown} raw
 * @returns {Record<string, string>}
 */
export function normalizeSelectedModelByProvider(raw) {
  /** @type {Record<string, string>} */
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  let count = 0;
  for (const [key, value] of Object.entries(/** @type {Record<string, unknown>} */ (raw))) {
    const id = key.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    const model = typeof value === 'string' ? value.trim().slice(0, 160) : '';
    if (!id || !model || !isSaneLogiModelId(model)) continue;
    out[id] = model;
    count += 1;
    if (count >= 12) break;
  }
  return out;
}
