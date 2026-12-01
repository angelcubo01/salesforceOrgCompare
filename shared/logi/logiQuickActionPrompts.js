import { isLogiCustomQuickActionId, isLogiQuickActionId, toPromptBucket } from './apexLogAiContext.js';

export { toPromptBucket };
import { LOGI_QUICK_ACTION_IDS } from './apexLogAiAdvisorConfig.js';

/** @typedef {import('./apexLogAiAdvisorConfig.js').LogiQuickActionPreset} LogiQuickActionPreset */

export const LOGI_QUICK_ACTION_PROMPTS_KEY = 'sfoc_logi_quick_action_prompts';
export const LOGI_CUSTOM_QUICK_ACTIONS_MAX = 24;

/** @typedef {'es' | 'en'} LogiPromptLang */

/** @typedef {Record<LogiPromptLang, Record<string, string>>} LogiQuickActionPromptStore */

/**
 * @typedef {{ id: string, labels: Record<LogiPromptLang, string> }} LogiCustomQuickAction
 */

/**
 * @typedef {{ customActions: LogiCustomQuickAction[], prompts: LogiQuickActionPromptStore }} LogiQuickActionFullStore
 */

/** @type {LogiQuickActionFullStore} */
let cache = { customActions: [], prompts: { es: {}, en: {} } };

/** @type {LogiQuickActionPreset[]} */
let remotePresets = [];

/**
 * @param {unknown} labels
 * @returns {Record<LogiPromptLang, string>}
 */
function normalizeCustomLabels(labels) {
  const src = labels && typeof labels === 'object' ? /** @type {Record<string, unknown>} */ (labels) : {};
  const es = typeof src.es === 'string' ? src.es.trim().slice(0, 40) : '';
  const en = typeof src.en === 'string' ? src.en.trim().slice(0, 40) : '';
  const fallback = es || en || 'Custom';
  return { es: es || fallback, en: en || fallback };
}

/**
 * @param {unknown} raw
 * @returns {LogiQuickActionPromptStore}
 */
function normalizePromptBuckets(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const record = /** @type {Record<string, unknown>} */ (src);
  /** @type {LogiQuickActionPromptStore} */
  const out = { es: {}, en: {} };
  for (const lang of /** @type {LogiPromptLang[]} */ (['es', 'en'])) {
    const bucket = record[lang];
    if (!bucket || typeof bucket !== 'object') continue;
    for (const [actionId, text] of Object.entries(/** @type {Record<string, unknown>} */ (bucket))) {
      if (!isLogiQuickActionId(actionId)) continue;
      const s = typeof text === 'string' ? text.trim() : '';
      if (s) out[lang][actionId] = s.slice(0, 12_000);
    }
  }
  return out;
}

/**
 * @param {unknown} raw
 * @returns {LogiCustomQuickAction[]}
 */
function normalizeCustomActions(raw) {
  if (!Array.isArray(raw)) return [];
  /** @type {LogiCustomQuickAction[]} */
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = /** @type {Record<string, unknown>} */ (item);
    const id = typeof rec.id === 'string' ? rec.id.trim() : '';
    if (!isLogiCustomQuickActionId(id) || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, labels: normalizeCustomLabels(rec.labels) });
    if (out.length >= LOGI_CUSTOM_QUICK_ACTIONS_MAX) break;
  }
  return out;
}

/**
 * @param {unknown} raw
 * @returns {LogiQuickActionFullStore}
 */
export function normalizeLogiQuickActionFullStore(raw) {
  const src = raw && typeof raw === 'object' ? /** @type {Record<string, unknown>} */ (raw) : {};
  if (Array.isArray(src.customActions) || (src.prompts && typeof src.prompts === 'object')) {
    return {
      customActions: normalizeCustomActions(src.customActions),
      prompts: normalizePromptBuckets(src.prompts)
    };
  }
  return {
    customActions: [],
    prompts: normalizePromptBuckets(src)
  };
}

/**
 * @param {unknown} raw
 * @returns {LogiQuickActionPromptStore}
 */
export function normalizeLogiQuickActionPromptStore(raw) {
  return normalizeLogiQuickActionFullStore(raw).prompts;
}

/**
 * @param {LogiQuickActionPromptStore} store
 */
function clonePromptStore(store) {
  return {
    es: { ...store.es },
    en: { ...store.en }
  };
}

function cloneFullStore(store) {
  return {
    customActions: store.customActions.map((a) => ({
      id: a.id,
      labels: { es: a.labels.es, en: a.labels.en }
    })),
    prompts: clonePromptStore(store.prompts)
  };
}

/**
 * @param {LogiQuickActionPreset[]} presets
 */
function normalizeRemotePresets(presets) {
  if (!Array.isArray(presets)) return [];
  return presets
    .filter((p) => p && typeof p.id === 'string' && p.id.trim())
    .slice(0, LOGI_CUSTOM_QUICK_ACTIONS_MAX);
}

/**
 * Apply server presets into the in-memory store without overwriting user-saved prompts.
 * @param {LogiQuickActionPreset[]} presets
 */
export function mergeLogiQuickActionPresets(presets) {
  remotePresets = normalizeRemotePresets(presets);
  for (const preset of remotePresets) {
    const id = preset.id.trim();
    const isBuiltin = LOGI_QUICK_ACTION_IDS.includes(id);
    const isCustom = isLogiCustomQuickActionId(id);
    if (!isBuiltin && !isCustom) continue;

    if (!isBuiltin && isCustom) {
      const exists = cache.customActions.some((a) => a.id === id);
      if (!exists) {
        const labels = normalizeCustomLabels(preset.label || {});
        cache.customActions.push({ id, labels });
      } else {
        const idx = cache.customActions.findIndex((a) => a.id === id);
        if (idx >= 0 && preset.label) {
          const cur = cache.customActions[idx];
          cache.customActions[idx] = {
            id,
            labels: normalizeCustomLabels({
              es: preset.label?.es || cur.labels.es,
              en: preset.label?.en || cur.labels.en
            })
          };
        }
      }
    }

    for (const lang of /** @type {LogiPromptLang[]} */ (['es', 'en'])) {
      if (cache.prompts[lang][id]) continue;
      let text = '';
      if (typeof preset.prompt === 'string') {
        text = preset.prompt.trim();
      } else if (preset.prompt && typeof preset.prompt === 'object') {
        text = String(preset.prompt[lang] || preset.prompt.es || preset.prompt.en || '').trim();
      }
      if (text) cache.prompts[lang][id] = text.slice(0, 12_000);
    }
  }
}

/**
 * @param {LogiQuickActionPreset[]} presets
 */
export async function applyLogiQuickActionPresets(presets) {
  mergeLogiQuickActionPresets(presets);
  return clonePromptStore(cache.prompts);
}

async function persistStore() {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      await chrome.storage.local.set({ [LOGI_QUICK_ACTION_PROMPTS_KEY]: cache });
    }
  } catch {
    /* ignore */
  }
}

export async function loadLogiQuickActionPrompts() {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      const r = await chrome.storage.local.get(LOGI_QUICK_ACTION_PROMPTS_KEY);
      cache = normalizeLogiQuickActionFullStore(r[LOGI_QUICK_ACTION_PROMPTS_KEY]);
    } else {
      cache = normalizeLogiQuickActionFullStore({});
    }
  } catch {
    cache = normalizeLogiQuickActionFullStore({});
  }
  return clonePromptStore(cache.prompts);
}

export function getLogiQuickActionPromptsSnapshot() {
  return clonePromptStore(cache.prompts);
}

export function getLogiCustomQuickActionsSnapshot() {
  return cache.customActions.map((a) => ({
    id: a.id,
    labels: { es: a.labels.es, en: a.labels.en }
  }));
}

/**
 * @param {string} actionId
 * @param {LogiPromptLang} lang
 * @param {string | null | undefined} text null removes override
 */
export async function saveLogiQuickActionPrompt(actionId, lang, text) {
  if (!isLogiQuickActionId(actionId)) return clonePromptStore(cache.prompts);
  const bucket = cache.prompts[toPromptBucket(lang)];
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed) bucket[actionId] = trimmed.slice(0, 12_000);
  else delete bucket[actionId];
  await persistStore();
  return clonePromptStore(cache.prompts);
}

/**
 * @param {{ labels: Record<LogiPromptLang, string>, prompt: string, lang: LogiPromptLang }} input
 */
export async function createLogiCustomQuickAction(input) {
  if (cache.customActions.length >= LOGI_CUSTOM_QUICK_ACTIONS_MAX) {
    return { ok: false, error: 'limit' };
  }
  // `input.lang` may be any Logi language (fr, de, ja...): map it to a storage bucket.
  const bucket = toPromptBucket(input.lang);
  const label = String(input.labels?.[bucket] || input.labels?.[input.lang] || input.labels?.es || input.labels?.en || '').trim();
  const prompt = String(input.prompt || '').trim();
  if (!label || !prompt) return { ok: false, error: 'empty' };

  const id = `custom_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
  const labels = normalizeCustomLabels({
    es: bucket === 'es' ? label : input.labels?.es || label,
    en: bucket === 'en' ? label : input.labels?.en || label
  });
  cache.customActions.push({ id, labels });
  cache.prompts[bucket][id] = prompt.slice(0, 12_000);
  const otherLang = bucket === 'en' ? 'es' : 'en';
  if (!cache.prompts[otherLang][id]) {
    cache.prompts[otherLang][id] = prompt.slice(0, 12_000);
  }
  await persistStore();
  return { ok: true, id };
}

/**
 * @param {string} actionId
 * @param {Record<LogiPromptLang, string>} labels
 */
export async function saveLogiCustomQuickActionLabels(actionId, labels) {
  if (!isLogiCustomQuickActionId(actionId)) return getLogiCustomQuickActionsSnapshot();
  const idx = cache.customActions.findIndex((a) => a.id === actionId);
  if (idx < 0) return getLogiCustomQuickActionsSnapshot();
  cache.customActions[idx] = {
    id: actionId,
    labels: normalizeCustomLabels(labels)
  };
  await persistStore();
  return getLogiCustomQuickActionsSnapshot();
}

/**
 * @param {string} actionId
 */
export async function deleteLogiCustomQuickAction(actionId) {
  if (!isLogiCustomQuickActionId(actionId)) return clonePromptStore(cache.prompts);
  cache.customActions = cache.customActions.filter((a) => a.id !== actionId);
  delete cache.prompts.es[actionId];
  delete cache.prompts.en[actionId];
  await persistStore();
  return clonePromptStore(cache.prompts);
}

/**
 * @param {unknown} data
 * @param {{ replace?: boolean }} [opts]
 */
export async function importLogiQuickActionPromptStore(data, opts = {}) {
  const root = data && typeof data === 'object' ? /** @type {Record<string, unknown>} */ (data) : {};
  const incoming = normalizeLogiQuickActionFullStore(
    root.prompts != null || root.customActions != null ? data : root
  );
  if (opts.replace) {
    cache = incoming;
  } else {
    const mergedIds = new Set(cache.customActions.map((a) => a.id));
    for (const action of incoming.customActions) {
      if (mergedIds.has(action.id)) continue;
      cache.customActions.push(action);
      mergedIds.add(action.id);
    }
    for (const lang of /** @type {LogiPromptLang[]} */ (['es', 'en'])) {
      cache.prompts[lang] = { ...cache.prompts[lang], ...incoming.prompts[lang] };
    }
  }
  await persistStore();
  return clonePromptStore(cache.prompts);
}

export function buildLogiQuickActionPromptsExport() {
  return {
    formatVersion: 2,
    exportedAt: new Date().toISOString(),
    actionIds: [...LOGI_QUICK_ACTION_IDS],
    customActions: getLogiCustomQuickActionsSnapshot(),
    prompts: clonePromptStore(cache.prompts)
  };
}

/** Para tests. */
export function resetLogiQuickActionPromptsForTests() {
  cache = { customActions: [], prompts: { es: {}, en: {} } };
  remotePresets = [];
}
