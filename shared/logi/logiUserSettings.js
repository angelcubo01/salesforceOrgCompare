/**
 * Preferencias de usuario para modos Logi (chrome.storage.local).
 */

/** @typedef {'free' | 'byok'} LogiUserMode */

import {
  DEFAULT_LOGI_LANGUAGE,
  normalizeLogiLanguage
} from './logiLanguages.js';
import { normalizeSelectedModelByProvider } from './logiModelResolution.js';

export const LOGI_USER_SETTINGS_KEY = 'sfoc_logi_user_settings';

export const LOGI_USER_MODES = Object.freeze(['free', 'byok']);

const DEFAULTS = Object.freeze({
  logiMode: /** @type {LogiUserMode} */ ('free'),
  logiLanguage: DEFAULT_LOGI_LANGUAGE,
  logiByokOpenRouterKey: null,
  logiProviderId: null,
  logiByokModels: /** @type {string[]} */ ([]),
  /** Legacy OpenRouter-key (non-provider-card) selection. Never written from a direct provider. */
  logiSelectedByokModel: null,
  /** Selected model PER direct provider card id: `{ 'openai-default': 'gpt-4o' }`. */
  logiSelectedModelByProvider: /** @type {Record<string, string>} */ ({})
});

/** @type {typeof DEFAULTS} */
let cache = { ...DEFAULTS, logiByokModels: [], logiSelectedModelByProvider: {} };

/**
 * @param {unknown} raw
 * @returns {LogiUserMode}
 */
export function normalizeLogiUserMode(raw) {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (s === 'payg') return 'free';
  return LOGI_USER_MODES.includes(/** @type {LogiUserMode} */ (s))
    ? /** @type {LogiUserMode} */ (s)
    : 'free';
}

/**
 * @param {unknown} raw
 * @returns {string | null}
 */
function normalizeOptionalKey(raw) {
  if (raw == null || raw === '') return null;
  const s = typeof raw === 'string' ? raw.trim() : String(raw).trim();
  return s || null;
}

/**
 * @param {unknown} raw
 * @returns {string[]}
 */
function normalizeModelList(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    const id = String(item || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id.slice(0, 120));
    if (out.length >= 10) break;
  }
  return out;
}

/**
 * @param {unknown} partial
 */
export function normalizeLogiUserSettings(partial) {
  const src = partial && typeof partial === 'object' ? partial : {};
  const record = /** @type {Record<string, unknown>} */ (src);
  return {
    logiMode: normalizeLogiUserMode(record.logiMode),
    logiLanguage: normalizeLogiLanguage(record.logiLanguage),
    logiByokOpenRouterKey: normalizeOptionalKey(record.logiByokOpenRouterKey),
    logiProviderId: normalizeOptionalKey(record.logiProviderId),
    logiByokModels: normalizeModelList(record.logiByokModels),
    logiSelectedByokModel: normalizeOptionalKey(
      record.logiSelectedByokModel ?? record.logiSelectedPremiumModel
    ),
    logiSelectedModelByProvider: normalizeSelectedModelByProvider(record.logiSelectedModelByProvider)
  };
}

/** @param {ReturnType<typeof normalizeLogiUserSettings>} value */
function cloneSettings(value) {
  return {
    ...value,
    logiByokModels: [...value.logiByokModels],
    logiSelectedModelByProvider: { ...value.logiSelectedModelByProvider }
  };
}

export async function loadLogiUserSettings() {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      const r = await chrome.storage.local.get(LOGI_USER_SETTINGS_KEY);
      cache = normalizeLogiUserSettings(r[LOGI_USER_SETTINGS_KEY]);
    } else {
      cache = normalizeLogiUserSettings({});
    }
  } catch {
    cache = normalizeLogiUserSettings({});
  }
  return cloneSettings(cache);
}

/**
 * @param {Partial<typeof DEFAULTS>} partial
 */
export async function saveLogiUserSettings(partial) {
  const next = { ...cache, ...partial };
  // A per-provider model patch is MERGED (one provider at a time), never replaced.
  if (partial && partial.logiSelectedModelByProvider !== undefined) {
    next.logiSelectedModelByProvider = {
      ...cache.logiSelectedModelByProvider,
      ...normalizeSelectedModelByProvider(partial.logiSelectedModelByProvider),
      // `null`/'' entries in the patch clear that provider's selection.
      ...Object.fromEntries(
        Object.entries(/** @type {Record<string, unknown>} */ (partial.logiSelectedModelByProvider || {}))
          .filter(([, v]) => v == null || v === '')
          .map(([k]) => [k, undefined])
      )
    };
    for (const key of Object.keys(next.logiSelectedModelByProvider)) {
      if (next.logiSelectedModelByProvider[key] === undefined) delete next.logiSelectedModelByProvider[key];
    }
  }
  cache = normalizeLogiUserSettings(next);
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      await chrome.storage.local.set({ [LOGI_USER_SETTINGS_KEY]: cache });
    }
  } catch {
    /* ignore */
  }
  return cloneSettings(cache);
}

export function getLogiUserSettingsSnapshot() {
  return cloneSettings(cache);
}

/** Para tests. */
export function resetLogiUserSettingsForTests() {
  cache = normalizeLogiUserSettings({});
}

/**
 * Sanitiza settings para UI/telemetría (nunca expone API keys).
 * @param {ReturnType<typeof normalizeLogiUserSettings>} settings
 */
export function sanitizeLogiUserSettingsForUi(settings) {
  return {
    logiMode: settings.logiMode,
    logiLanguage: normalizeLogiLanguage(settings.logiLanguage),
    hasByokKey: Boolean(settings.logiByokOpenRouterKey),
    logiProviderId: settings.logiProviderId,
    logiByokModels: [...(settings.logiByokModels || [])],
    logiSelectedByokModel: settings.logiSelectedByokModel,
    logiSelectedModelByProvider: { ...(settings.logiSelectedModelByProvider || {}) }
  };
}
