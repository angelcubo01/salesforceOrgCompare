import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import './setup.js';
import { DEFAULT_LOGI_ADVISOR_CONFIG, parseLogiAdvisorConfig } from '../shared/logi/apexLogAiAdvisorConfig.js';
import {
  LOGI_ADVISOR_STORAGE_KEY,
  resetLogiAdvisorCacheForTests,
  writeLogiAdvisorCache,
  LOGI_ADVISOR_REMOTE_MIN_INTERVAL_MS
} from '../shared/logi/logiAdvisorCache.js';
import {
  bootstrapLogiAdvisorWithStatus,
  bootstrapLogiAdvisorViaProxy,
  resetLogiAdvisorBootstrapForTests
} from '../shared/logi/logiAdvisorBootstrap.js';
import { assertLogiEntitlement, LogiEntitlementError } from '../shared/logi/logiEntitlement.js';
import { resetLogiProxySessionForTests, SESSION_STORAGE_KEY } from '../shared/logi/logiProxySession.js';
import { setLoadedExtensionSettingsForTests } from './logiCoreHelpers.js';
import { buildLogiFailure } from '../shared/logi/logiErrors.js';

const INSTALL_ID = '550e8400-e29b-41d4-a716-446655440000';
const PROXY = 'https://proxy.example/v1/chat';

/** An operational remote config as the proxy would send it. */
function enabledPayload(overrides = {}) {
  return {
    enabled: true, showButton: true, showLogiSettings: true, requireTelemetry: false, transport: 'proxy', proxyUrl: PROXY,
    modes: { free: { enabled: true, default: true }, byok: { enabled: true } },
    ...overrides
  };
}

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/**
 * Programmable proxy: counts hits per route so tests can assert "no proxy traffic".
 * @param {{ session?: () => Response, config?: () => Response }} routes
 */
function installProxy(routes = {}) {
  const hits = { session: 0, config: 0 };
  const original = globalThis.fetch;
  globalThis.fetch = vi.fn(async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/v1/session')) {
      hits.session += 1;
      return routes.session ? routes.session() : json({ ok: true, token: 'jwt-1', expiresAt: Date.now() + 15 * 60_000 });
    }
    if (u.endsWith('/v1/advisor-config')) {
      hits.config += 1;
      return routes.config ? routes.config() : json({ ok: true, payload: enabledPayload(), quotaBonus: {} });
    }
    throw new Error(`unexpected fetch ${init.method || 'GET'} ${u}`);
  });
  return { hits, restore: () => { globalThis.fetch = original; } };
}

async function seedInstallId() {
  await chrome.storage.local.set({ sfoc_telemetry_install_id: INSTALL_ID });
}

beforeEach(async () => {
  resetLogiAdvisorCacheForTests();
  resetLogiAdvisorBootstrapForTests();
  resetLogiProxySessionForTests();
  await chrome.storage.local.clear?.();
  await seedInstallId();
  await setLoadedExtensionSettingsForTests({ telemetryEnabled: true });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); });

describe('entitlement gating: cached denial', () => {
  it('a 403 LOGI_NOT_ENTITLED from /v1/session becomes a cached denial: no proxy traffic per message', async () => {
    const proxy = installProxy({ session: () => json({ error: 'Logi access denied', code: 'LOGI_NOT_ENTITLED' }, 403) });
    try {
      await expect(assertLogiEntitlement()).rejects.toMatchObject({ name: 'LogiEntitlementError', reason: 'LOGI_NOT_ENTITLED' });
      expect(proxy.hits.session).toBe(1);
      // Ten more messages from the same non-entitled user: still ONE session call.
      for (let i = 0; i < 10; i += 1) {
        await expect(assertLogiEntitlement()).rejects.toBeInstanceOf(LogiEntitlementError);
      }
      expect(proxy.hits.session).toBe(1);
      expect(proxy.hits.config).toBe(0);
    } finally { proxy.restore(); }
  });

  it('a 403 flag_disabled from /v1/advisor-config is also a cached denial', async () => {
    const proxy = installProxy({ config: () => json({ ok: false, error: 'flag_disabled', active: false }, 403) });
    try {
      const first = await bootstrapLogiAdvisorWithStatus({ force: true });
      expect(first.status).toBe('denied');
      await bootstrapLogiAdvisorWithStatus({ force: true });
      await bootstrapLogiAdvisorWithStatus({ force: true });
      expect(proxy.hits.config).toBe(1);
    } finally { proxy.restore(); }
  });

  it('the denial expires with the lease and the proxy is asked again', async () => {
    const proxy = installProxy({ session: () => json({ error: 'x', code: 'LOGI_NOT_ENTITLED' }, 403) });
    try {
      await expect(assertLogiEntitlement()).rejects.toBeInstanceOf(LogiEntitlementError);
      const entry = (await chrome.storage.local.get(LOGI_ADVISOR_STORAGE_KEY))[LOGI_ADVISOR_STORAGE_KEY];
      await chrome.storage.local.set({ [LOGI_ADVISOR_STORAGE_KEY]: { ...entry, cachedAt: Date.now() - LOGI_ADVISOR_REMOTE_MIN_INTERVAL_MS - 1000 } });
      resetLogiAdvisorCacheForTests();
      await expect(assertLogiEntitlement()).rejects.toBeInstanceOf(LogiEntitlementError);
      expect(proxy.hits.session).toBe(2);
    } finally { proxy.restore(); }
  });

  it('a transient failure is "unavailable", NOT a cached denial, and has a cool-down', async () => {
    const proxy = installProxy({ session: () => json({ error: 'boom' }, 500) });
    try {
      await expect(assertLogiEntitlement()).rejects.toMatchObject({ reason: 'LOGI_ENTITLEMENT_UNAVAILABLE' });
      const second = await bootstrapLogiAdvisorWithStatus({ force: true });
      expect(second.status).toBe('unavailable');
      // The cool-down stops a retry storm during an outage.
      expect(proxy.hits.session).toBe(1);
    } finally { proxy.restore(); }
  });

  it('an entitled user is served from the lease without extra proxy calls', async () => {
    const proxy = installProxy();
    try {
      const config = await assertLogiEntitlement();
      expect(config.enabled).toBe(true);
      await assertLogiEntitlement();
      await assertLogiEntitlement();
      expect(proxy.hits.config).toBe(1);
      expect(proxy.hits.session).toBe(1);
    } finally { proxy.restore(); }
  });

  it('requireTelemetry with telemetry off is TELEMETRY_REQUIRED', async () => {
    const proxy = installProxy({ config: () => json({ ok: true, payload: enabledPayload({ requireTelemetry: true }) }) });
    try {
      await setLoadedExtensionSettingsForTests({ telemetryEnabled: false });
      await expect(assertLogiEntitlement()).rejects.toMatchObject({ reason: 'TELEMETRY_REQUIRED' });
    } finally { proxy.restore(); }
  });
});

describe('telemetry OFF no longer keeps a stale entitlement forever', () => {
  async function seedStaleOperationalCache(ageMs) {
    const config = parseLogiAdvisorConfig(enabledPayload());
    await writeLogiAdvisorCache(config, { fromRemote: true, cachedAt: Date.now() - ageMs });
  }

  it('inside the lease the cache is used without network', async () => {
    await setLoadedExtensionSettingsForTests({ telemetryEnabled: false });
    await seedStaleOperationalCache(60_000);
    const proxy = installProxy();
    try {
      const { status } = await bootstrapLogiAdvisorWithStatus({ force: true });
      expect(status).toBe('ok');
      expect(proxy.hits.config).toBe(0);
    } finally { proxy.restore(); }
  });

  it('past the lease it REQUIRES the network, and a revocation takes effect', async () => {
    await setLoadedExtensionSettingsForTests({ telemetryEnabled: false });
    await seedStaleOperationalCache(LOGI_ADVISOR_REMOTE_MIN_INTERVAL_MS + 60_000);
    const proxy = installProxy({ config: () => json({ ok: false, error: 'flag_disabled' }, 403) });
    try {
      const { status, config } = await bootstrapLogiAdvisorWithStatus({ force: true });
      expect(proxy.hits.config).toBe(1);
      expect(status).toBe('denied');
      expect(config.enabled).toBe(false);
    } finally { proxy.restore(); }
  });

  it('past the lease with the network down fails CLOSED (the old config is not kept alive)', async () => {
    await setLoadedExtensionSettingsForTests({ telemetryEnabled: false });
    await seedStaleOperationalCache(LOGI_ADVISOR_REMOTE_MIN_INTERVAL_MS + 60_000);
    const proxy = installProxy({ session: () => { throw new TypeError('Failed to fetch'); } });
    try {
      const { status, config } = await bootstrapLogiAdvisorViaProxy({ force: true }).then(async (c) => ({ config: c, status: 'x' }));
      expect(config.enabled).toBe(false);
      expect(status).toBe('x');
      await expect(assertLogiEntitlement()).rejects.toBeInstanceOf(LogiEntitlementError);
    } finally { proxy.restore(); }
  });
});

describe('remote config keeps per-surface switches', () => {
  it('parseLogiAdvisorConfig keeps and sanitizes `surfaces`', () => {
    const cfg = parseLogiAdvisorConfig({
      enabled: true,
      surfaces: {
        'logi.health-monitor': { enabled: false },
        'logi.query-explorer': { enabled: true },
        'logi.bare': false,
        'logi.noflag': {},
        'not-a-surface': { enabled: false },
        'logi.Bad_Id': { enabled: false },
        'logi.str': { enabled: 'no' }
      }
    });
    expect(cfg.surfaces).toEqual({
      'logi.health-monitor': { enabled: false },
      'logi.query-explorer': { enabled: true },
      'logi.bare': { enabled: false },
      'logi.noflag': {},
      'logi.str': {}
    });
    expect(DEFAULT_LOGI_ADVISOR_CONFIG.surfaces).toEqual({});
    expect(parseLogiAdvisorConfig({ enabled: true, surfaces: [1, 2] }).surfaces).toEqual({});
    expect(parseLogiAdvisorConfig({ enabled: true, surfaces: 'x' }).surfaces).toEqual({});
  });

  it('survives the cache round trip and reaches the UI through sanitizeConfigForUi', async () => {
    const { sanitizeConfigForUi } = await import('../background/logi/apexLogAiAdvisor.js');
    const cfg = parseLogiAdvisorConfig(enabledPayload({ surfaces: { 'logi.health-monitor': { enabled: false } } }));
    await writeLogiAdvisorCache(cfg, { fromRemote: true });
    resetLogiAdvisorCacheForTests();
    const { readLogiAdvisorCache } = await import('../shared/logi/logiAdvisorCache.js');
    const cached = await readLogiAdvisorCache();
    expect(cached.surfaces).toEqual({ 'logi.health-monitor': { enabled: false } });
    expect(sanitizeConfigForUi(cached).surfaces).toEqual({ 'logi.health-monitor': { enabled: false } });
    // The gate in logiGate.js reads exactly this shape (absent = enabled).
    const { isLogiSurfaceEnabled } = await import('../shared/logi/logiGate.js');
    expect(isLogiSurfaceEnabled('logi.health-monitor', sanitizeConfigForUi(cached))).toBe(false);
    expect(isLogiSurfaceEnabled('logi.query-explorer', sanitizeConfigForUi(cached))).toBe(true);
  });
});

describe('handler replies carry the real reason ({ ok:false, reason })', () => {
  it('buildLogiFailure for an entitlement error', () => {
    expect(buildLogiFailure(new LogiEntitlementError())).toMatchObject({
      ok: false, reason: 'LOGI_NOT_ENTITLED', errorKey: 'logi.error.notEntitled'
    });
  });

  it('aiAdvisor:* style replies expose reason/errorKey and report only real bugs', async () => {
    const { replyLogiFailure } = await import('../background/logi/logiHandlerReply.js');
    const replies = [];
    const reported = [];
    const reply = (r) => replies.push(r);
    const report = (e) => reported.push(e);

    replyLogiFailure(reply, new LogiEntitlementError(), { report });
    replyLogiFailure(reply, new LogiEntitlementError('TELEMETRY_REQUIRED'), { report });
    replyLogiFailure(reply, new Error('LOGI_PROVIDER_HTTP_401: bad key'), { report });
    expect(replies.map((r) => r.reason)).toEqual(['LOGI_NOT_ENTITLED', 'TELEMETRY_REQUIRED', 'LOGI_PROVIDER_HTTP_401']);
    expect(replies.every((r) => r.ok === false && typeof r.errorKey === 'string')).toBe(true);
    // Expected outcomes and provider errors are never reported as bugs.
    expect(reported).toHaveLength(0);

    // A genuine defect (no Logi reason) IS reported and still gets a usable reply.
    replyLogiFailure(reply, new TypeError('x is not a function'), { report, fallbackReason: 'LOGI_PROVIDER_SAVE_FAILED' });
    expect(reported).toHaveLength(1);
    expect(replies.at(-1)).toMatchObject({ ok: false, reason: 'LOGI_PROVIDER_SAVE_FAILED' });
  });
});

describe('a revoked installation does not keep a usable JWT', () => {
  it('drops the cached JWT when the proxy answers 403 LOGI_NOT_ENTITLED', async () => {
    // A still-valid token whose lease is older than 15 min: the entitlement check must go to the proxy.
    await chrome.storage.local.set({
      [SESSION_STORAGE_KEY]: {
        'https://proxy.example': { token: 'old-jwt', expiresAt: Date.now() + 10 * 60_000, lastSessionAt: Date.now() - 20 * 60_000 }
      }
    });
    const before = (await chrome.storage.local.get(SESSION_STORAGE_KEY))[SESSION_STORAGE_KEY];
    expect(before['https://proxy.example'].token).toBe('old-jwt');

    const { acquireProxyJwt } = await import('../shared/logi/logiProxySession.js');
    const proxy = installProxy({ session: () => json({ error: 'x', code: 'LOGI_NOT_ENTITLED' }, 403) });
    try {
      await expect(acquireProxyJwt(PROXY, INSTALL_ID)).rejects.toMatchObject({ reason: 'LOGI_NOT_ENTITLED' });
      const after = (await chrome.storage.local.get(SESSION_STORAGE_KEY))[SESSION_STORAGE_KEY] || {};
      expect(after['https://proxy.example']?.token).toBeUndefined();
    } finally { proxy.restore(); }
  });
});
