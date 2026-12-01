import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  assertLogiSurfaceEnabled,
  getLogiGateState,
  invalidateLogiGate,
  isLogiAvailable,
  isLogiConfigAvailable,
  isLogiSurfaceAvailable,
  isLogiSurfaceEnabled,
  LOGI_GATE_CACHE_STORAGE_KEY,
  LOGI_SURFACE_DISABLED,
  LogiSurfaceDisabledError,
  onLogiGateChange,
  resetLogiGateForTests,
  setLogiGateTransportForTests
} from '../shared/logi/logiGate.js';
import { LOGI_ADVISOR_STORAGE_KEY } from '../shared/logi/logiAdvisorCache.js';

const entitled = { ok: true, config: { enabled: true, operational: true, surfaces: {} } };
const denied = { ok: true, config: { enabled: false, operational: false } };

beforeEach(() => resetLogiGateForTests());

describe('isLogiSurfaceEnabled (remote flag surfaces.<id>.enabled)', () => {
  it('defaults to enabled when the flag is absent', () => {
    expect(isLogiSurfaceEnabled('logi.query-explorer', {})).toBe(true);
    expect(isLogiSurfaceEnabled('logi.query-explorer', { surfaces: {} })).toBe(true);
    expect(isLogiSurfaceEnabled('logi.query-explorer', { surfaces: { 'logi.query-explorer': {} } })).toBe(true);
    expect(isLogiSurfaceEnabled('logi.query-explorer', null)).toBe(true);
  });

  it('disables only on an explicit false', () => {
    const config = { surfaces: { 'logi.query-explorer': { enabled: false }, 'logi.org-limits': { enabled: true } } };
    expect(isLogiSurfaceEnabled('logi.query-explorer', config)).toBe(false);
    expect(isLogiSurfaceEnabled('logi.org-limits', config)).toBe(true);
    expect(isLogiSurfaceEnabled('logi.other', config)).toBe(true);
  });

  it('accepts the shorthand and string forms PostHog payloads may carry', () => {
    expect(isLogiSurfaceEnabled('logi.a', { surfaces: { 'logi.a': false } })).toBe(false);
    expect(isLogiSurfaceEnabled('logi.a', { surfaces: { 'logi.a': { enabled: 'false' } } })).toBe(false);
    expect(isLogiSurfaceEnabled('logi.a', { surfaces: { 'logi.a': { enabled: 'off' } } })).toBe(false);
    expect(isLogiSurfaceEnabled('logi.a', { surfaces: { 'logi.a': { enabled: 0 } } })).toBe(false);
    expect(isLogiSurfaceEnabled('logi.a', { surfaces: { 'logi.a': { enabled: 'true' } } })).toBe(true);
  });

  it('rejects an empty surface id', () => {
    expect(isLogiSurfaceEnabled('', {})).toBe(false);
  });

  it('assertLogiSurfaceEnabled throws a typed error with the stable reason', () => {
    expect(() => assertLogiSurfaceEnabled('logi.a', { surfaces: { 'logi.a': { enabled: false } } })).toThrow(LogiSurfaceDisabledError);
    try {
      assertLogiSurfaceEnabled('logi.a', { surfaces: { 'logi.a': { enabled: false } } });
    } catch (e) {
      expect(e.reason).toBe(LOGI_SURFACE_DISABLED);
      expect(e.surfaceId).toBe('logi.a');
    }
    expect(() => assertLogiSurfaceEnabled('logi.a', {})).not.toThrow();
  });
});

describe('isLogiConfigAvailable (fail closed)', () => {
  it('requires ok + enabled + operational', () => {
    expect(isLogiConfigAvailable(entitled)).toBe(true);
    expect(isLogiConfigAvailable(denied)).toBe(false);
    expect(isLogiConfigAvailable({ ok: true, config: { enabled: true } })).toBe(false);
    expect(isLogiConfigAvailable({ ok: false, reason: 'LOGI_NOT_ENTITLED' })).toBe(false);
    expect(isLogiConfigAvailable({ ok: true, config: { enabled: true, operational: true }, telemetryRequired: true })).toBe(false);
    expect(isLogiConfigAvailable(null)).toBe(false);
    expect(isLogiConfigAvailable(undefined)).toBe(false);
  });
});

describe('UI gate: one shared bootstrap, no request storm', () => {
  it('shares one in-flight request between concurrent callers and memoises the answer', async () => {
    const transport = vi.fn(async () => entitled);
    setLogiGateTransportForTests(transport);
    const results = await Promise.all(Array.from({ length: 12 }, () => isLogiAvailable()));
    expect(results.every(Boolean)).toBe(true);
    expect(await isLogiAvailable()).toBe(true);
    expect(await isLogiSurfaceAvailable('logi.query-explorer')).toBe(true);
    expect(transport).toHaveBeenCalledTimes(1);
    expect(transport).toHaveBeenCalledWith({ type: 'aiAdvisor:getConfig' });
  });

  it('never asks the network-triggering bootstrap with force', async () => {
    const transport = vi.fn(async () => entitled);
    setLogiGateTransportForTests(transport);
    await getLogiGateState();
    expect(transport.mock.calls.every(([message]) => message.type === 'aiAdvisor:getConfig' && !('force' in message))).toBe(true);
  });

  it('renders nothing without entitlement and re-checks a denial only after the negative TTL', async () => {
    vi.useFakeTimers();
    try {
      const transport = vi.fn(async () => denied);
      setLogiGateTransportForTests(transport);
      expect(await isLogiAvailable()).toBe(false);
      expect(await isLogiSurfaceAvailable('logi.query-explorer')).toBe(false);
      expect(transport).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(60_000);
      await isLogiAvailable();
      expect(transport).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(2 * 60_000);
      await isLogiAvailable();
      expect(transport).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('fails closed when the service worker errors or throws', async () => {
    setLogiGateTransportForTests(async () => { throw new Error('no sw'); });
    expect(await isLogiAvailable()).toBe(false);
    setLogiGateTransportForTests(async () => ({ ok: false, error: 'x' }));
    expect(await isLogiAvailable({ force: true })).toBe(false);
  });

  it('honours the remote per-surface switch on the UI side', async () => {
    setLogiGateTransportForTests(async () => ({
      ok: true,
      config: { enabled: true, operational: true, surfaces: { 'logi.query-explorer': { enabled: false } } }
    }));
    expect(await isLogiAvailable()).toBe(true);
    expect(await isLogiSurfaceAvailable('logi.query-explorer')).toBe(false);
    expect(await isLogiSurfaceAvailable('logi.org-limits')).toBe(true);
  });

  it('invalidate forces a fresh check and notifies listeners only when availability flips', async () => {
    const responses = [entitled, entitled, denied];
    const transport = vi.fn(async () => responses.shift());
    setLogiGateTransportForTests(transport);
    const changes = [];
    onLogiGateChange((state) => changes.push(state.available));
    await getLogiGateState();
    invalidateLogiGate();
    await getLogiGateState();
    invalidateLogiGate();
    await getLogiGateState();
    expect(transport).toHaveBeenCalledTimes(3);
    expect(changes).toEqual([true, false]);
  });

  it('uses the same storage key as the advisor cache', () => {
    expect(LOGI_GATE_CACHE_STORAGE_KEY).toBe(LOGI_ADVISOR_STORAGE_KEY);
  });
});
