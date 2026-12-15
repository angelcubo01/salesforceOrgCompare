/**
 * User-visible text for a failed Logi turn.
 *
 * Rules:
 *  - never append raw backend / English error strings (the old `(${error})` suffix);
 *  - everything goes through core's `mapLogiErrorToI18nKey`, so es/en stay in sync with
 *    the `logi.error.*` namespace;
 *  - the raw `error` text is only handed to the mapper as a hint (e.g. to tell a billing
 *    429 from a rate-limit 429); it is never rendered.
 */
import { mapLogiErrorToI18nKey } from '../../../shared/logi/logiErrors.js';

/** Messages that should carry a link to Logi settings (the user can fix them there). */
const SETTINGS_LINK_KEYS = new Set([
  'logi.error.telemetryRequired',
  'logi.error.proxyBlocked',
  'logi.error.providerNotConfigured',
  'logi.error.providerMissing',
  'logi.error.modelRequired',
  'logi.error.imagesUnsupported',
  'logi.error.proxyImagesUnavailable',
  'logi.error.noKey',
  'logi.error.providerAuth',
  'logi.error.providerModelNotFound'
]);

/**
 * The i18n key that explains a failure.
 * @param {string | undefined} reason  `res.reason`
 * @param {string | undefined} [error] `res.error` (a hint for the mapper, never shown)
 * @param {string | undefined} [errorKey] `res.errorKey` when the service worker already mapped it
 * @returns {string}
 */
export function resolveLogiErrorKey(reason, error, errorKey) {
  if (typeof errorKey === 'string' && errorKey.startsWith('logi.error.')) return errorKey;
  return mapLogiErrorToI18nKey({ reason: reason || '', message: error || '' });
}

/**
 * @param {string} key
 * @returns {boolean}
 */
export function logiErrorWantsSettingsLink(key) {
  return SETTINGS_LINK_KEYS.has(key);
}

/**
 * Markdown message for a failed turn (rendered by renderLogiMarkdown).
 * @param {{ reason?: string, error?: string, errorKey?: string }} failure
 * @param {{ t: (key: string, params?: Record<string, unknown>) => string, settingsUrl?: string }} deps
 * @returns {string}
 */
export function buildLogiErrorMessage(failure, deps) {
  const key = resolveLogiErrorKey(failure?.reason, failure?.error, failure?.errorKey);
  const base = deps.t(key);
  if (deps.settingsUrl && logiErrorWantsSettingsLink(key)) {
    return `${base} [${deps.t('apexLogViewer.logi.error.openSettings')}](${deps.settingsUrl})`;
  }
  return base;
}
