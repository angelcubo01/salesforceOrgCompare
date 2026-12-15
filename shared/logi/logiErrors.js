/**
 * Single taxonomy for Logi failures. Dependency-free on purpose: it is imported
 * by the service worker, the transports, the telemetry builders and the UI.
 *
 * - `extractLogiReasonCode` turns any reason / message / Error into a stable code.
 * - `mapLogiErrorToI18nKey` turns it into an i18n key (es/en texts live in
 *   shared/i18n/logiCore.js, namespace `logi.error.*`).
 * - `classifyLogiErrorSource` feeds `sfoc_error_source` in PostHog.
 * - `toLogiFailureReason` keeps the legacy UI reasons (`LLM_TIMEOUT`, ...) where
 *   the UI already branches on them and otherwise returns the real code.
 */

const CODE_RE =
  /\b(LOGI_[A-Z0-9_]+|TELEMETRY_REQUIRED|MAX_CHATS_(?:USER|DAY|MONTH)|MAX_ITERATIONS|LLM_[A-Z_]+|CANCELLED|BYOK_[A-Z_]+|NO_KEY)\b/;

/**
 * Reasons that signal "this installation is not in the cohort (any more)".
 * These are cached as a denial: asking again would only burn proxy sessions.
 * (`LOGI_ENTITLEMENT_UNAVAILABLE` is a transient 503 and is NOT a denial.)
 */
export const LOGI_DENIAL_REASONS = Object.freeze(['LOGI_NOT_ENTITLED', 'LOGI_FLAG_DISABLED']);

/** Reasons that must never be reported as bugs ($exception). */
export const LOGI_EXPECTED_REASONS = Object.freeze([
  ...LOGI_DENIAL_REASONS,
  'LOGI_ENTITLEMENT_UNAVAILABLE',
  'TELEMETRY_REQUIRED'
]);

/** Error carrying a stable, UI-mappable reason code (`err.reason`). */
export class LogiReasonError extends Error {
  /**
   * @param {string} reason
   * @param {string} [message]
   */
  constructor(reason, message) {
    super(message || reason);
    this.name = 'LogiReasonError';
    this.reason = reason;
  }
}

/**
 * Denial coming from the proxy (403 `LOGI_NOT_ENTITLED` / `flag_disabled`).
 * Created here (not in fetchLogiAdvisorRemoteConfig.js) so the session layer can
 * throw it without an import cycle.
 * @param {string} [detail]
 */
export function createLogiDenialError(detail = '') {
  const err = new LogiReasonError('LOGI_NOT_ENTITLED', detail ? `LOGI_NOT_ENTITLED: ${detail}` : 'LOGI_NOT_ENTITLED');
  err.name = 'LogiNotEntitledError';
  return err;
}

/** @param {unknown} input */
function partsOf(input) {
  if (input == null) return [];
  if (typeof input === 'string') return [input];
  if (typeof input === 'object') {
    const o = /** @type {Record<string, unknown>} */ (input);
    return [o.reason, o.code, o.message].filter((v) => typeof v === 'string' && v);
  }
  return [String(input)];
}

/** @param {unknown} input */
function textOf(input) {
  return partsOf(input).join(' | ');
}

/**
 * First recognised Logi code in a reason, message or Error ('' when none).
 * `reason` wins over `message` for Error-like objects.
 * @param {unknown} input
 * @returns {string}
 */
export function extractLogiReasonCode(input) {
  for (const part of partsOf(input)) {
    const m = CODE_RE.exec(part);
    if (m) return m[1].slice(0, 64);
  }
  return '';
}

/** @param {unknown} input */
export function isLogiDailyQuota(input) {
  const text = textOf(input);
  return /daily quota|quota exceeded|RATE_LIMIT\b/i.test(text) && /429|quota/i.test(text);
}

/** @param {unknown} input */
function looksLikeBilling(input) {
  return /insufficient[_ ]quota|billing|credit|payment|exceeded your current|balance/i.test(textOf(input));
}

/**
 * @param {unknown} err
 * @returns {boolean} true when the error means "not in the cohort / flag off".
 */
export function isLogiEntitlementDenial(err) {
  if (!err) return false;
  return LOGI_DENIAL_REASONS.includes(extractLogiReasonCode(err));
}

/** @param {unknown} err expected, non-bug outcomes of entitlement checks */
export function isLogiExpectedError(err) {
  if (!err) return false;
  const name = typeof err === 'object' ? /** @type {any} */ (err).name : '';
  if (name === 'LogiEntitlementError' || name === 'LogiFlagDisabledError' || name === 'LogiNotEntitledError') {
    return true;
  }
  return LOGI_EXPECTED_REASONS.includes(extractLogiReasonCode(err));
}

const EXACT_KEYS = Object.freeze({
  LOGI_NOT_ENTITLED: 'logi.error.notEntitled',
  LOGI_FLAG_DISABLED: 'logi.error.notEntitled',
  LOGI_ENTITLEMENT_UNAVAILABLE: 'logi.error.entitlementUnavailable',
  TELEMETRY_REQUIRED: 'logi.error.telemetryRequired',
  LOGI_DISABLED: 'logi.error.disabled',
  LOGI_SETTINGS_DISABLED: 'logi.error.settingsDisabled',
  LOGI_SURFACE_DISABLED: 'logi.error.surfaceDisabled',
  LOGI_BYOK_DISABLED: 'logi.error.byokDisabled',
  BYOK_DISABLED: 'logi.error.byokDisabled',
  LOGI_PROVIDER_NOT_CONFIGURED: 'logi.error.providerNotConfigured',
  LOGI_PROVIDER_NOT_FOUND: 'logi.error.providerMissing',
  LOGI_PROVIDER_MODEL_REQUIRED: 'logi.error.modelRequired',
  LOGI_IMAGES_INVALID: 'logi.error.imagesInvalid',
  LOGI_IMAGES_NOT_FORWARDED: 'logi.error.imagesNotForwarded',
  LOGI_IMAGES_EXTENSION_RELOAD: 'logi.error.imagesExtensionReload',
  LOGI_PROXY_IMAGES_UNAVAILABLE: 'logi.error.proxyImagesUnavailable',
  LOGI_IMAGES_UNSUPPORTED: 'logi.error.imagesUnsupported',
  LOGI_PROVIDER_INVALID: 'logi.error.providerInvalid',
  LOGI_PROVIDER_URL_INVALID: 'logi.error.providerUrlInvalid',
  LOGI_PROVIDER_HOST_PERMISSION_DENIED: 'logi.error.providerHostDenied',
  LOGI_PROVIDER_LIMIT: 'logi.error.providerLimit',
  LOGI_PROVIDER_KEY_REQUIRED: 'logi.error.providerKeyRequired',
  LOGI_PROVIDER_SAVE_FAILED: 'logi.error.providerInvalid',
  LOGI_PROVIDER_MODELS_FAILED: 'logi.error.providerModelsFailed',
  LOGI_PROVIDER_TEST_FAILED: 'logi.error.providerHttp',
  LOGI_PROVIDER_STREAM_ERROR: 'logi.error.streamError',
  LOGI_PROVIDER_STREAM_UNSUPPORTED: 'logi.error.streamUnsupported',
  LOGI_STREAM_UNSUPPORTED: 'logi.error.streamUnsupported',
  LOGI_NO_API_KEY: 'logi.error.noKey',
  LOGI_BYOK_NO_KEY: 'logi.error.noKey',
  BYOK_NO_KEY: 'logi.error.noKey',
  NO_KEY: 'logi.error.noKey',
  LOGI_TIMEOUT: 'logi.error.timeout',
  LLM_TIMEOUT: 'logi.error.timeout',
  LOGI_NETWORK: 'logi.error.network',
  LLM_NETWORK: 'logi.error.network',
  LOGI_PROXY_BLOCKED: 'logi.error.proxyBlocked',
  LLM_PROXY_BLOCKED: 'logi.error.proxyBlocked',
  LOGI_CANCELLED: 'logi.error.cancelled',
  CANCELLED: 'logi.error.cancelled',
  MAX_ITERATIONS: 'logi.error.maxIterations',
  MAX_CHATS_USER: 'logi.error.maxChatsUser',
  MAX_CHATS_DAY: 'logi.error.maxChatsDay',
  MAX_CHATS_MONTH: 'logi.error.maxChatsMonth',
  LOGI_ACTION_UNKNOWN: 'logi.error.actionUnknown',
  LOGI_NO_CONTEXT: 'logi.error.actionNoContext',
  LOGI_RECORD_ACCESS_CHANGED: 'logi.error.recordAccessChanged',
  LOGI_EMPTY_RESPONSE: 'logi.error.actionEmpty',
  LOGI_ACTION_FAILED: 'logi.error.actionFailed',
  LOGI_ACTION_NOT_IMPLEMENTED: 'logi.error.actionFailed',
  LOGI_NO_PROXY_URL: 'logi.error.proxy',
  LOGI_NO_PROXY_AUTH: 'logi.error.proxySession',
  LOGI_NO_PROXY_SESSION: 'logi.error.proxySession',
  LOGI_ALL_MODELS_FAILED: 'logi.error.providerServer'
});

/** @param {number} status @param {unknown} input */
function providerHttpKey(status, input) {
  if (status === 429) return looksLikeBilling(input) ? 'logi.error.providerQuota' : 'logi.error.providerRateLimit';
  if (status === 402) return 'logi.error.providerQuota';
  if (status === 401 || status === 403) return 'logi.error.providerAuth';
  if (status === 404) return 'logi.error.providerModelNotFound';
  if (status === 408) return 'logi.error.timeout';
  if (status >= 500 && status <= 599) return 'logi.error.providerServer';
  if (status === 400 || status === 413 || status === 422) return 'logi.error.providerBadRequest';
  return 'logi.error.providerHttp';
}

/** @param {number} status @param {unknown} input */
function proxyHttpKey(status, input) {
  if (status === 429) return isLogiDailyQuota(input) ? 'logi.error.proxyDailyQuota' : 'logi.error.proxyRateLimit';
  if (status === 401) return 'logi.error.proxySession';
  if (status === 403) return 'logi.error.notEntitled';
  if (status >= 500 && status <= 599) return 'logi.error.proxyUnavailable';
  return 'logi.error.proxy';
}

/**
 * i18n key (es/en in shared/i18n/logiCore.js) for any Logi reason, message or Error.
 * Never throws; unknown input maps to `logi.error.generic`.
 * @param {unknown} reasonOrMessage
 * @returns {string}
 */
export function mapLogiErrorToI18nKey(reasonOrMessage) {
  const code = extractLogiReasonCode(reasonOrMessage);
  if (!code) return 'logi.error.generic';
  if (Object.prototype.hasOwnProperty.call(EXACT_KEYS, code)) {
    return EXACT_KEYS[/** @type {keyof typeof EXACT_KEYS} */ (code)];
  }
  let m = /^LOGI_(?:PROVIDER|OPENROUTER)_HTTP_(\d{3})$/.exec(code);
  if (m) return providerHttpKey(Number(m[1]), reasonOrMessage);
  m = /^LOGI_PROVIDER_MODELS_HTTP_(\d{3})$/.exec(code);
  if (m) return Number(m[1]) === 401 || Number(m[1]) === 403 ? 'logi.error.providerAuth' : 'logi.error.providerModelsFailed';
  m = /^LOGI_PROXY_SESSION_HTTP_(\d{3})$/.exec(code);
  if (m) {
    const status = Number(m[1]);
    if (status === 429) return 'logi.error.proxySessionLimit';
    if (status === 403) return 'logi.error.notEntitled';
    return 'logi.error.proxyUnavailable';
  }
  m = /^LOGI_PROXY_HTTP_(\d{3})$/.exec(code);
  if (m) return proxyHttpKey(Number(m[1]), reasonOrMessage);
  if (/^LOGI_(?:CONFIG_FETCH|PROXY_SESSION)/.test(code)) return 'logi.error.entitlementUnavailable';
  if (/^LOGI_BYOK_TEST_HTTP_(401|403)$/.test(code)) return 'logi.error.providerAuth';
  if (/^LOGI_BYOK_TEST/.test(code)) return 'logi.error.providerHttp';
  if (/^LOGI_ACTION_/.test(code)) return 'logi.error.actionFailed';
  if (/^LOGI_PROVIDER_/.test(code)) return 'logi.error.providerHttp';
  if (/^LOGI_(?:PROXY|NO_PROXY)/.test(code)) return 'logi.error.proxy';
  return 'logi.error.generic';
}

/**
 * Coarse origin of a failure for `sfoc_error_source`. '' when unknown so callers
 * can keep their own fallback. 'openrouter' is kept for the legacy OpenRouter
 * transport (additive: existing dashboards already know that value).
 * @param {unknown} input
 * @returns {string}
 */
export function classifyLogiErrorSource(input) {
  const code = extractLogiReasonCode(input);
  if (!code) return '';
  if (LOGI_DENIAL_REASONS.includes(code)) return 'entitlement';
  if (/^MAX_/.test(code)) return 'limit';
  if (
    code === 'TELEMETRY_REQUIRED' ||
    code === 'LOGI_DISABLED' ||
    code === 'LOGI_SETTINGS_DISABLED' ||
    code === 'LOGI_SURFACE_DISABLED' ||
    code === 'LOGI_BYOK_DISABLED' ||
    code === 'BYOK_DISABLED' ||
    code === 'LOGI_ACTION_UNKNOWN' ||
    code === 'LOGI_NO_CONTEXT' ||
    code === 'LOGI_NO_API_KEY' ||
    code === 'LOGI_BYOK_NO_KEY' ||
    /^LOGI_PROVIDER_(?:NOT_CONFIGURED|NOT_FOUND|MODEL_REQUIRED|INVALID|URL_INVALID|HOST_PERMISSION_DENIED|LIMIT|KEY_REQUIRED|SAVE_FAILED)$/.test(code)
  ) {
    return 'config';
  }
  if (code === 'LOGI_EMPTY_RESPONSE') return 'model';
  if (code === 'LOGI_TIMEOUT' || code === 'LOGI_NETWORK' || code === 'LLM_TIMEOUT' || code === 'LLM_NETWORK') return 'network';
  if (code === 'LOGI_PROXY_BLOCKED' || code === 'LLM_PROXY_BLOCKED') return 'proxy';
  if (/^LOGI_(?:PROXY|NO_PROXY|CONFIG_FETCH)/.test(code)) return 'proxy';
  if (/^LOGI_OPENROUTER/.test(code)) return 'openrouter';
  if (/^LOGI_PROVIDER_/.test(code)) return 'provider';
  return '';
}

/**
 * Reason handed to the UI. Keeps the legacy transport reasons the UI already
 * branches on (`LLM_TIMEOUT`, `LLM_NETWORK`, `LLM_PROXY_BLOCKED`, `CANCELLED`)
 * and otherwise exposes the REAL code instead of a blanket `LLM_ERROR`.
 * @param {unknown} err
 * @returns {string}
 */
export function toLogiFailureReason(err) {
  const code = extractLogiReasonCode(err);
  const name = err && typeof err === 'object' ? /** @type {any} */ (err).name : '';
  const text = textOf(err);
  if (code === 'LOGI_CANCELLED' || code === 'CANCELLED') return 'CANCELLED';
  if (name === 'AbortError' && code !== 'LOGI_TIMEOUT') return 'CANCELLED';
  if (code === 'LOGI_PROXY_BLOCKED' || code === 'LLM_PROXY_BLOCKED' || code === 'LOGI_OPENROUTER_HTTP_403') {
    return 'LLM_PROXY_BLOCKED';
  }
  if (code === 'LOGI_TIMEOUT' || code === 'LLM_TIMEOUT') return 'LLM_TIMEOUT';
  if (code === 'LOGI_NETWORK' || code === 'LLM_NETWORK' || /Failed to fetch|ERR_CONNECTION/.test(text)) {
    return 'LLM_NETWORK';
  }
  return code || 'LLM_ERROR';
}

/** Secret-looking tokens never leave the service worker in an error string. */
function scrub(text) {
  return String(text || '')
    .replace(/(?:bearer\s+|sk-|rk-|AIza)[-_a-z0-9.]{8,}/gi, '[REDACTED]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

/**
 * Uniform failure response for every `aiAdvisor:*` / `logi:*` handler.
 * @param {unknown} err
 * @param {Record<string, unknown>} [extra]
 * @returns {{ ok: false, reason: string, error: string, errorKey: string }}
 */
export function buildLogiFailure(err, extra = {}) {
  const reason = toLogiFailureReason(err);
  const message = err && typeof err === 'object' ? /** @type {any} */ (err).message : err;
  return {
    ok: false,
    reason,
    error: scrub(message || reason),
    errorKey: mapLogiErrorToI18nKey(err && typeof err === 'object' ? err : reason),
    ...extra
  };
}

/** HTTP statuses that are worth one more attempt on a direct provider. */
const RETRYABLE_PROVIDER_STATUS = new Set([429, 500, 502, 503, 504, 529]);

/**
 * True for transient provider failures (rate limit without billing problem, 5xx,
 * connection errors). Timeouts are not retried: each one already cost minutes.
 * @param {unknown} err
 */
export function isLogiRetryableProviderError(err) {
  const code = extractLogiReasonCode(err);
  if (code === 'LOGI_NETWORK') return true;
  const m = /^LOGI_PROVIDER_HTTP_(\d{3})$/.exec(code);
  if (!m) return false;
  const status = Number(m[1]);
  if (!RETRYABLE_PROVIDER_STATUS.has(status)) return false;
  if (status === 429 && looksLikeBilling(err)) return false;
  return true;
}

/**
 * A deterministic client error: sending the same request again (stream or not)
 * fails identically, so no fallback or retry must be attempted.
 * @param {unknown} err
 */
export function isLogiDeterministicClientError(err) {
  const code = extractLogiReasonCode(err);
  const m = /^LOGI_(?:PROVIDER|OPENROUTER|PROXY)_HTTP_(\d{3})$/.exec(code);
  if (!m) return ['LOGI_NOT_ENTITLED', 'LOGI_PROXY_IMAGES_UNAVAILABLE', 'LOGI_IMAGES_NOT_FORWARDED'].includes(code);
  const status = Number(m[1]);
  return status >= 400 && status < 500 && status !== 408 && status !== 409;
}
