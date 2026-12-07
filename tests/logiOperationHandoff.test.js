import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLogiOperationHandoff, takeLogiOperationHandoff } from '../code/lib/logi/logiOperationHandoff.js';

describe('standalone operation handoff', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('opens the destination and consumes the request only once', async () => {
    const data = {};
    const create = vi.fn(async () => ({}));
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('chrome', { runtime: { getURL: (path) => `chrome-extension://test/${path}` }, tabs: { create }, storage: { session: {
      set: async (values) => Object.assign(data, values),
      get: async (key) => ({ [key]: data[key] }),
      remove: async (key) => { delete data[key]; }
    } } });
    const request = { surfaceId: 'logi.apex-tests', toolId: 'ApexTests', mode: 'development', orgId: 'org', sessionKey: 'chat', text: 'Run tests for ExampleTest' };
    expect(await createLogiOperationHandoff(request)).toBe(true);
    const url = new URL(create.mock.calls[0][0].url);
    expect(url.searchParams.get('left')).toBe('org');
    expect(url.searchParams.get('nav')).toBe(request.mode);
    const token = url.searchParams.get('logiHandoff');
    expect(await takeLogiOperationHandoff(token)).toMatchObject({ surfaceId: request.surfaceId, orgId: request.orgId, sessionKey: request.sessionKey, text: request.text });
    expect(await takeLogiOperationHandoff(token)).toBeNull();
  });
});
