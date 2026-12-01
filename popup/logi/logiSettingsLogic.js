/**
 * Pure logic behind Settings > Logi (no DOM, no chrome.*): testable in Node.
 *
 * Product rules implemented here:
 *  - A provider selection is never persisted until the provider has a key (or is keyless)
 *    AND a real connection test passed in this session (`canUseProvider`).
 *  - Nothing broader than the provider's exact origin is ever requested from Chrome
 *    (`resolveOriginInfo` -> `originPatternForLogiProvider`).
 *  - Validation runs BEFORE the permission prompt, so a doomed save never asks for access.
 *  - Failures are shown as i18n text, never as raw backend codes (`errorKeyFromFailure`).
 */
import {
  LOGI_PROVIDER_DEFINITIONS,
  logiProviderRequiresKey,
  normalizeLogiProviderAuthType,
  normalizeLogiProviderBaseUrl,
  originPatternForLogiProvider
} from '../../shared/logi/logiProviderRegistry.js';
import { mapLogiErrorToI18nKey } from '../../shared/logi/logiErrors.js';

/** @param {string} type provider type id (`openai`, `anthropic`, ...) */
export function providerIdFor(type) {
  return `${type}-default`;
}

/** @param {string} pattern `https://host[:port]/*` */
export function formatOriginForDisplay(pattern) {
  return String(pattern || '').replace(/\/\*$/, '');
}

/**
 * @param {unknown} baseUrl what the user typed
 * @returns {{ pattern: string, display: string } | null}
 */
export function resolveOriginInfo(baseUrl) {
  const pattern = originPatternForLogiProvider(baseUrl);
  return pattern ? { pattern, display: formatOriginForDisplay(pattern) } : null;
}

/**
 * What to show under the base URL field.
 *  - 'hidden'     empty field, or the host is already allowed (no prompt will appear)
 *  - 'invalid'    the URL cannot be used
 *  - 'permission' Chrome will ask for exactly this origin when the user saves
 * @param {{ baseUrl: unknown, granted: boolean | undefined }} input
 * @returns {{ state: 'hidden' | 'invalid' | 'permission', display?: string, pattern?: string }}
 */
export function describeOriginNotice({ baseUrl, granted }) {
  const text = String(baseUrl ?? '').trim();
  if (!text) return { state: 'hidden' };
  const info = resolveOriginInfo(text);
  if (!info) return { state: 'invalid' };
  if (granted === true) return { state: 'hidden', display: info.display, pattern: info.pattern };
  return { state: 'permission', display: info.display, pattern: info.pattern };
}

/**
 * Key for a failed backend reply. Prefers the `errorKey` the background already mapped.
 * @param {unknown} res reply object (`{ ok:false, reason, error, errorKey }`) or an Error
 * @returns {string} an i18n key (`logi.error.*`)
 */
export function errorKeyFromFailure(res) {
  const o = res && typeof res === 'object' ? /** @type {Record<string, unknown>} */ (res) : null;
  if (o && typeof o.errorKey === 'string' && o.errorKey.startsWith('logi.error.')) return o.errorKey;
  return mapLogiErrorToI18nKey(res);
}

/** @param {unknown} a @param {unknown} b */
function sameOrigin(a, b) {
  try {
    return new URL(String(a)).origin === new URL(String(b)).origin;
  } catch {
    return false;
  }
}

/**
 * @typedef {object} ProviderForm
 * @property {string} type
 * @property {string} baseUrl
 * @property {string} apiKey
 * @property {string} authType
 * @property {string} [customHeaderName]
 * @property {string} [modelsEndpoint]
 * @property {string} [model]
 */

/**
 * Validates the form before any permission prompt or message to the service worker.
 * @param {ProviderForm} form
 * @param {{ baseUrl?: string, keySuffix?: string, provider?: string } | null | undefined} saved stored (sanitized) config
 * @returns {{ ok: true, pattern: string, display: string } | { ok: false, messageKey: string }}
 */
export function validateProviderForm(form, saved) {
  const definition = LOGI_PROVIDER_DEFINITIONS[form.type];
  if (!definition) return { ok: false, messageKey: 'logi.error.providerInvalid' };

  const baseUrl = normalizeLogiProviderBaseUrl(form.baseUrl);
  const info = baseUrl ? resolveOriginInfo(baseUrl) : null;
  if (!baseUrl || !info) return { ok: false, messageKey: 'settings.logi.originInvalid' };

  const authType = normalizeLogiProviderAuthType(form.authType || definition.authTypes[0]);
  if (!definition.authTypes.includes(authType)) return { ok: false, messageKey: 'logi.error.providerInvalid' };
  if (authType === 'custom' && !/^[a-z0-9-]{1,64}$/i.test(String(form.customHeaderName || '').trim())) {
    return { ok: false, messageKey: 'logi.error.providerInvalid' };
  }

  const endpoint = String(form.modelsEndpoint || '').trim();
  if (endpoint) {
    const normalized = normalizeLogiProviderBaseUrl(endpoint);
    if (!normalized || !sameOrigin(normalized, baseUrl)) {
      return { ok: false, messageKey: 'logi.error.providerInvalid' };
    }
  }

  if (logiProviderRequiresKey(definition.id, authType) && !String(form.apiKey || '').trim()) {
    // An empty key means "keep the stored one": only while the credentials keep going to
    // the same host (the service worker enforces the same rule).
    const reusable =
      Boolean(saved?.keySuffix) &&
      (!saved?.provider || saved.provider === form.type) &&
      sameOrigin(saved?.baseUrl, baseUrl);
    if (!reusable) {
      return { ok: false, messageKey: saved ? 'logi.error.providerKeyRequired' : 'logi.error.noKey' };
    }
  }
  return { ok: true, pattern: info.pattern, display: info.display };
}

/**
 * Payload for `logi:saveProvider`.
 * @param {ProviderForm} form
 * @param {string} name
 */
export function buildProviderConfigPayload(form, name) {
  const definition = LOGI_PROVIDER_DEFINITIONS[form.type];
  const authType = normalizeLogiProviderAuthType(form.authType || definition?.authTypes?.[0]);
  /** @type {Record<string, unknown>} */
  const payload = {
    id: providerIdFor(form.type),
    provider: form.type,
    name,
    baseUrl: String(form.baseUrl || '').trim(),
    apiKey: authType === 'none' ? '' : String(form.apiKey || '').trim(),
    model: String(form.model || '').trim(),
    authType
  };
  payload.customHeaderName = authType === 'custom' ? String(form.customHeaderName || '').trim() : '';
  if (form.type === 'openai-compatible') payload.modelsEndpoint = String(form.modelsEndpoint || '').trim();
  return payload;
}

/**
 * @typedef {object} ProviderCardInput
 * @property {{ configured?: boolean, keySuffix?: string, authType?: string, model?: string, models?: string[] } | null | undefined} saved
 * @property {boolean} active   this provider is the persisted selection
 * @property {boolean} tested   a real test passed in this session
 * @property {boolean} dirty    the form has unsaved edits
 */

/**
 * Which i18n parts make the status line, and which buttons are enabled.
 * "Use in Logi" is enabled once the provider is saved, configured and has a model; the click
 * itself runs the real connection test and only persists the selection when it passes.
 * @param {ProviderCardInput} input
 */
export function computeProviderCardState({ saved, active, tested, dirty }) {
  const configured = Boolean(saved?.configured);
  const hasModel = Boolean(String(saved?.model || '').trim());
  /** @type {Array<{ key: string, params?: Record<string, string> }>} */
  const status = [];
  if (dirty) {
    status.push({ key: 'settings.logi.statusDirty' });
  } else if (!saved) {
    status.push({ key: 'settings.logi.statusSavePending' });
  } else if (!configured) {
    status.push({ key: 'settings.logi.providerUnconfigured' });
  } else {
    status.push(
      saved.keySuffix
        ? { key: 'settings.logi.providerConfigured', params: { suffix: saved.keySuffix } }
        : { key: 'settings.logi.statusConfiguredKeyless' }
    );
    if (active) status.push({ key: 'settings.logi.statusActive' });
    else if (!hasModel) status.push({ key: 'settings.logi.statusNeedsModel' });
    else status.push({ key: tested ? 'settings.logi.statusTestPassed' : 'settings.logi.statusNeedsTest' });
  }
  const saveable = !dirty && configured;
  return {
    status,
    inUse: active,
    canTest: saveable && hasModel,
    canLoadModels: saveable,
    canDelete: Boolean(saved),
    canUse: saveable && hasModel && !active
  };
}

/**
 * What the bottom "Save" button may persist about the provider selection.
 * Free is always safe. A provider selection is persisted only when it already is the stored
 * one, or when it is usable (saved + configured + model + the connection test passed).
 * @param {{ draftProviderId: string | null, persistedProviderId: string | null, usable: boolean }} input
 * @returns {{ logiMode: 'free' | 'byok', logiProviderId: string | null } | null} null = leave the selection untouched
 */
export function resolveModePatch({ draftProviderId, persistedProviderId, usable }) {
  if (!draftProviderId) return { logiMode: 'free', logiProviderId: null };
  if (draftProviderId === persistedProviderId) return { logiMode: 'byok', logiProviderId: draftProviderId };
  if (usable) return { logiMode: 'byok', logiProviderId: draftProviderId };
  return null;
}

/**
 * @param {{ code: string, nameEn: string, nativeName: string }} lang
 * @param {string} uiLang current UI language code
 * @param {(code: string, uiLang: string) => string | undefined} [displayName] localized language name
 */
export function formatLogiLanguageOptionLabel(lang, uiLang, displayName = defaultDisplayName) {
  const native = String(lang?.nativeName || lang?.nameEn || lang?.code || '');
  let localized = '';
  try {
    localized = String(displayName(lang.code, uiLang) || '').trim();
  } catch {
    localized = '';
  }
  if (!localized) localized = String(lang?.nameEn || '');
  if (!localized || localized.toLocaleLowerCase() === native.toLocaleLowerCase()) return native;
  return `${native} — ${localized}`;
}

/** @param {string} code @param {string} uiLang */
function defaultDisplayName(code, uiLang) {
  if (typeof Intl === 'undefined' || typeof Intl.DisplayNames !== 'function') return '';
  return new Intl.DisplayNames([uiLang || 'en'], { type: 'language' }).of(code) || '';
}
