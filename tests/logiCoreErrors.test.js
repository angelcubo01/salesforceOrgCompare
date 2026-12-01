import { describe, expect, it } from 'vitest';
import {
  buildLogiFailure,
  classifyLogiErrorSource,
  createLogiDenialError,
  extractLogiReasonCode,
  isLogiDeterministicClientError,
  isLogiEntitlementDenial,
  isLogiExpectedError,
  isLogiRetryableProviderError,
  mapLogiErrorToI18nKey,
  toLogiFailureReason
} from '../shared/logi/logiErrors.js';
import { getTranslationDictionaries } from '../shared/i18n.js';
import { LogiEntitlementError } from '../shared/logi/logiEntitlement.js';
import { classifyError } from '../shared/errorTelemetryPolicy.js';

const { es, en } = getTranslationDictionaries();

describe('mapLogiErrorToI18nKey', () => {
  const cases = [
    ['LOGI_NOT_ENTITLED', 'logi.error.notEntitled'],
    ['TELEMETRY_REQUIRED', 'logi.error.telemetryRequired'],
    ['LOGI_PROVIDER_NOT_CONFIGURED', 'logi.error.providerNotConfigured'],
    ['LOGI_PROVIDER_MODEL_REQUIRED', 'logi.error.modelRequired'],
    ['LOGI_PROVIDER_HTTP_401: invalid x-api-key', 'logi.error.providerAuth'],
    ['LOGI_PROVIDER_HTTP_403: forbidden', 'logi.error.providerAuth'],
    ['LOGI_PROVIDER_HTTP_404: model not found', 'logi.error.providerModelNotFound'],
    ['LOGI_PROVIDER_HTTP_429: Rate limit reached', 'logi.error.providerRateLimit'],
    ['LOGI_PROVIDER_HTTP_429: You exceeded your current quota, check billing', 'logi.error.providerQuota'],
    ['LOGI_PROVIDER_HTTP_500: boom', 'logi.error.providerServer'],
    ['LOGI_PROVIDER_HTTP_503: overloaded', 'logi.error.providerServer'],
    ['LOGI_PROVIDER_HTTP_529: overloaded', 'logi.error.providerServer'],
    ['LOGI_PROVIDER_HTTP_400: bad param', 'logi.error.providerBadRequest'],
    ['LOGI_OPENROUTER_HTTP_429: slow down', 'logi.error.providerRateLimit'],
    ['LOGI_TIMEOUT', 'logi.error.timeout'],
    ['LOGI_NETWORK: Failed to fetch', 'logi.error.network'],
    ['LOGI_PROVIDER_STREAM_ERROR: overloaded_error Overloaded', 'logi.error.streamError'],
    ['LOGI_PROXY_HTTP_429: Daily quota exceeded', 'logi.error.proxyDailyQuota'],
    ['LOGI_PROXY_HTTP_429: Too many requests', 'logi.error.proxyRateLimit'],
    ['LOGI_PROXY_HTTP_503: upstream', 'logi.error.proxyUnavailable'],
    ['LOGI_PROXY_SESSION_HTTP_429: Session rate limit exceeded', 'logi.error.proxySessionLimit'],
    ['LOGI_PROXY_BLOCKED', 'logi.error.proxyBlocked'],
    ['MAX_CHATS_USER', 'logi.error.maxChatsUser'],
    ['MAX_CHATS_DAY', 'logi.error.maxChatsDay'],
    ['MAX_CHATS_MONTH', 'logi.error.maxChatsMonth'],
    ['MAX_ITERATIONS', 'logi.error.maxIterations'],
    ['LOGI_ACTION_UNKNOWN', 'logi.error.actionUnknown'],
    ['LOGI_NO_CONTEXT', 'logi.error.actionNoContext'],
    ['LOGI_ACTION_FAILED', 'logi.error.actionFailed'],
    ['LOGI_ACTION_SOMETHING_NEW', 'logi.error.actionFailed'],
    ['LOGI_SURFACE_DISABLED', 'logi.error.surfaceDisabled'],
    ['CANCELLED', 'logi.error.cancelled']
  ];
  for (const [input, key] of cases) {
    it(`${input} -> ${key}`, () => expect(mapLogiErrorToI18nKey(input)).toBe(key));
  }

  it('reads Error objects (reason wins over message)', () => {
    const err = Object.assign(new Error('wrapped'), { reason: 'LOGI_PROVIDER_HTTP_401' });
    expect(mapLogiErrorToI18nKey(err)).toBe('logi.error.providerAuth');
  });

  it('falls back to a generic key and never throws', () => {
    for (const input of [undefined, null, '', 'something odd', {}, 42, new Error('nope')]) {
      expect(mapLogiErrorToI18nKey(input)).toBe('logi.error.generic');
    }
  });

  it('every produced key has a non-empty text in es and en', () => {
    const inputs = cases.map(([input]) => input).concat(['x']);
    for (const input of inputs) {
      const key = mapLogiErrorToI18nKey(input);
      expect(es[key], `es ${key}`).toBeTruthy();
      expect(en[key], `en ${key}`).toBeTruthy();
    }
  });
});

describe('error source taxonomy (sfoc_error_source)', () => {
  it('labels provider, proxy, network, config, limit and entitlement', () => {
    expect(classifyLogiErrorSource('LOGI_PROVIDER_HTTP_503: x')).toBe('provider');
    expect(classifyLogiErrorSource('LOGI_PROVIDER_STREAM_ERROR: x')).toBe('provider');
    expect(classifyLogiErrorSource('LOGI_PROXY_HTTP_500')).toBe('proxy');
    expect(classifyLogiErrorSource('LOGI_TIMEOUT')).toBe('network');
    expect(classifyLogiErrorSource('LOGI_NETWORK: x')).toBe('network');
    expect(classifyLogiErrorSource('LOGI_PROVIDER_NOT_CONFIGURED')).toBe('config');
    expect(classifyLogiErrorSource('LOGI_PROVIDER_MODEL_REQUIRED')).toBe('config');
    expect(classifyLogiErrorSource('MAX_CHATS_DAY')).toBe('limit');
    expect(classifyLogiErrorSource('LOGI_NOT_ENTITLED')).toBe('entitlement');
    expect(classifyLogiErrorSource('LOGI_OPENROUTER_HTTP_500')).toBe('openrouter');
    expect(classifyLogiErrorSource('something else')).toBe('');
  });
});

describe('failure reasons for the UI', () => {
  it('keeps legacy transport reasons and otherwise exposes the REAL code', () => {
    expect(toLogiFailureReason(new Error('LOGI_TIMEOUT'))).toBe('LLM_TIMEOUT');
    expect(toLogiFailureReason(new Error('LOGI_NETWORK: x'))).toBe('LLM_NETWORK');
    expect(toLogiFailureReason(new Error('LOGI_PROXY_BLOCKED'))).toBe('LLM_PROXY_BLOCKED');
    expect(toLogiFailureReason(new Error('LOGI_PROVIDER_HTTP_401: bad key'))).toBe('LOGI_PROVIDER_HTTP_401');
    expect(toLogiFailureReason(new Error('LOGI_PROXY_HTTP_429: Daily quota exceeded'))).toBe('LOGI_PROXY_HTTP_429');
    expect(toLogiFailureReason(new Error('who knows'))).toBe('LLM_ERROR');
    const abort = Object.assign(new Error('The operation was aborted'), { name: 'AbortError' });
    expect(toLogiFailureReason(abort)).toBe('CANCELLED');
  });

  it('buildLogiFailure returns reason + scrubbed error + errorKey', () => {
    const f = buildLogiFailure(new Error('LOGI_PROVIDER_HTTP_401: invalid key sk-abcdefghijklmnop1234'));
    expect(f.ok).toBe(false);
    expect(f.reason).toBe('LOGI_PROVIDER_HTTP_401');
    expect(f.errorKey).toBe('logi.error.providerAuth');
    expect(f.error).not.toContain('sk-abcdefghijklmnop1234');
    expect(f.error).toContain('[REDACTED]');
  });
});

describe('retry policy', () => {
  it('retries transient provider failures but never billing 429, 4xx or timeouts', () => {
    expect(isLogiRetryableProviderError(new Error('LOGI_PROVIDER_HTTP_429: Rate limit reached'))).toBe(true);
    expect(isLogiRetryableProviderError(new Error('LOGI_PROVIDER_HTTP_503: overloaded'))).toBe(true);
    expect(isLogiRetryableProviderError(new Error('LOGI_NETWORK: Failed to fetch'))).toBe(true);
    expect(isLogiRetryableProviderError(new Error('LOGI_PROVIDER_HTTP_429: insufficient_quota, check billing'))).toBe(false);
    expect(isLogiRetryableProviderError(new Error('LOGI_PROVIDER_HTTP_401: bad key'))).toBe(false);
    expect(isLogiRetryableProviderError(new Error('LOGI_TIMEOUT'))).toBe(false);
  });

  it('flags deterministic client errors (no non-stream fallback)', () => {
    expect(isLogiDeterministicClientError(new Error('LOGI_PROXY_HTTP_429: Daily quota exceeded'))).toBe(true);
    expect(isLogiDeterministicClientError(new Error('LOGI_PROVIDER_HTTP_401: x'))).toBe(true);
    expect(isLogiDeterministicClientError(new Error('LOGI_PROVIDER_HTTP_503: x'))).toBe(false);
    expect(isLogiDeterministicClientError(new Error('LOGI_TIMEOUT'))).toBe(false);
  });
});

describe('entitlement errors are not bugs', () => {
  it('detects denials and expected outcomes', () => {
    expect(isLogiEntitlementDenial(createLogiDenialError('Logi access denied'))).toBe(true);
    expect(isLogiEntitlementDenial(new Error('LOGI_PROVIDER_HTTP_401'))).toBe(false);
    expect(isLogiEntitlementDenial(new LogiEntitlementError('LOGI_ENTITLEMENT_UNAVAILABLE'))).toBe(false);
    expect(isLogiExpectedError(new LogiEntitlementError('LOGI_ENTITLEMENT_UNAVAILABLE'))).toBe(true);
    expect(extractLogiReasonCode(new LogiEntitlementError())).toBe('LOGI_NOT_ENTITLED');
  });

  it('classifyError never reports LogiEntitlementError as a bug', () => {
    expect(classifyError(new LogiEntitlementError())).toBe('benign');
    expect(classifyError(new LogiEntitlementError('TELEMETRY_REQUIRED'))).toBe('benign');
    expect(classifyError(new LogiEntitlementError('LOGI_ENTITLEMENT_UNAVAILABLE'))).toBe('operational');
    expect(classifyError(new Error('x'), { reason: 'LOGI_NOT_ENTITLED' })).toBe('benign');
    // still a bug for genuinely unexpected errors
    expect(classifyError(new Error('boom'))).toBe('bug');
  });
});
