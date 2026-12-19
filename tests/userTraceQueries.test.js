import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMessageHandlers } from '../background/messageHandlers.js';
import { queryDebugLevels, queryUserDebugTraceFlags, createUserDebugTraceFlag } from '../shared/salesforceApi.js';
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
describe('strict trace queries for the user modal', () => {
  it('does not convert a denied DebugLevel query into an empty result', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([{ errorCode: 'INSUFFICIENT_ACCESS', message: 'Access denied' }]), { status: 403 })));
    await expect(queryDebugLevels('https://demo.my.salesforce.com', 'test', '63.0', { strict: true })).rejects.toMatchObject({ status: 403 });
  });
  it('retains the user filter in every fallback and propagates expired sessions', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify([{ errorCode: 'INVALID_SESSION_ID', message: 'Session expired' }]), { status: 401 }));
    vi.stubGlobal('fetch', fetcher);
    await expect(queryUserDebugTraceFlags('https://demo.my.salesforce.com', 'test', '63.0', '005000000000001', { strict: true, debugLevels: [] })).rejects.toMatchObject({ status: 401 });
    expect(fetcher).toHaveBeenCalledTimes(3);
    for (const [url] of fetcher.mock.calls) expect(new URL(url).searchParams.get('q')).toContain("TracedEntityId = '005000000000001'");
  });
  it('reuses supplied levels and requests only the selected user', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ done: true, records: [{ Id: '7tf000000000001', TracedEntityId: '005000000000001', DebugLevelId: '7dl000000000001', StartDate: '2026-10-30T10:00:00Z', ExpirationDate: '2026-10-30T11:00:00Z' }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetcher);
    const result = await queryUserDebugTraceFlags('https://demo.my.salesforce.com', 'test', '63.0', '005000000000001', { strict: true, debugLevels: [{ id: '7dl000000000001', label: 'Console' }] });
    expect(fetcher).toHaveBeenCalledTimes(1); expect(result[0].debugLevelLabel).toBe('Console');
    expect(new URL(fetcher.mock.calls[0][0]).searchParams.get('q')).toContain('LIMIT 50');
  });
  it('can create a flag without deleting a concurrently created flag', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ id: '7tf000000000001', success: true }), { status: 201 }));
    vi.stubGlobal('fetch', fetcher);
    await createUserDebugTraceFlag('https://demo.my.salesforce.com', 'test', '63.0', {
      userId: '005000000000001', debugLevelId: '7dl000000000001',
      startIso: '2026-10-30T10:00:00Z', expirationIso: '2026-10-30T10:30:00Z', replaceExisting: false
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][1].method).toBe('POST');
  });
});

describe('debug trace creation in production', () => {
  const orgId = '00D000000000001';
  const instanceUrl = 'https://prod.example.my.salesforce.com';
  const userId = '005000000000001';
  const debugLevelId = '7dl000000000001';
  const traceFlagId = '7tf000000000001';
  const sender = { id: chrome.runtime.id, url: `chrome-extension://${chrome.runtime.id}/code/code.html` };
  let sendCreateTrace;
  let fetcher;

  beforeEach(async () => {
    await chrome.storage.sync.set({
      savedOrgs: { [orgId]: { id: orgId, instanceUrl, apiVersion: '63.0', isSandbox: false } }
    });
    vi.spyOn(chrome.cookies, 'getAll').mockResolvedValue([
      { domain: new URL(instanceUrl).hostname, value: `${orgId}!test-session` }
    ]);
    fetcher = vi.fn(async (url) => {
      switch (new URL(url).pathname) {
        case '/services/data/v63.0/query':
          return Response.json({ records: [{ Id: orgId, IsSandbox: false }] });
        case '/services/data/v63.0/tooling/query':
          return Response.json({ done: true, records: [] });
        case '/services/data/v63.0/tooling/sobjects/TraceFlag/':
          return Response.json({ id: traceFlagId, success: true }, { status: 201 });
        default:
          throw new Error('Unexpected Salesforce API endpoint');
      }
    });
    vi.stubGlobal('fetch', fetcher);
    const addListener = vi.spyOn(chrome.runtime.onMessage, 'addListener');
    installMessageHandlers();
    const [handleMessage] = addListener.mock.calls[0];
    sendCreateTrace = (messageSender = sender) => new Promise((resolve) => {
      handleMessage({
        type: 'debugLogs:createTrace',
        orgId,
        userId,
        debugLevelId,
        startIso: '2026-10-30T10:00:00Z',
        expirationIso: '2026-10-30T10:30:00Z'
      }, messageSender, resolve);
    });
  });

  it('posts the requested trace to the saved production org', async () => {
    await expect(sendCreateTrace()).resolves.toEqual({ ok: true, traceFlagId });
    const [url, request] = fetcher.mock.calls.find(([, init]) => init.method === 'POST');
    expect(url).toBe(`${instanceUrl}/services/data/v63.0/tooling/sobjects/TraceFlag/`);
    expect(request.headers.get('Authorization')).toBe(`Bearer ${orgId}!test-session`);
    expect(JSON.parse(request.body)).toMatchObject({
      TracedEntityId: userId, DebugLevelId: debugLevelId, LogType: 'USER_DEBUG'
    });
  });

  it('rejects trace creation when the org is read-only', async () => {
    await chrome.storage.local.set({ sfocOrgReadOnlyById: { [orgId]: true } });
    await expect(sendCreateTrace()).resolves.toMatchObject({ ok: false, reason: 'ORG_READ_ONLY' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('rejects the Workbench message from a Salesforce content script', async () => {
    const url = `${instanceUrl}/lightning/setup/ApexDebugLogs/home`;
    await expect(sendCreateTrace({ ...sender, url, tab: { id: 1, url } })).resolves.toEqual({
      ok: false, reason: 'UNTRUSTED_SENDER'
    });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
