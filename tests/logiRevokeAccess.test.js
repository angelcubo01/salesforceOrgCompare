import { afterEach, expect, it, vi } from 'vitest';
import { requestLogiAccessRevocation } from '../background/logi/logiRevokeAccess.js';
import { getProxyJwt } from '../shared/logi/logiProxySession.js';
import { TELEMETRY_INSTALL_ID_KEY } from '../shared/telemetryInstallId.js';

vi.mock('../shared/logi/logiProxySession.js', () => ({ getProxyJwt: vi.fn() }));

const settingsUrl = 'chrome-extension://test-extension-id/popup/settings.html';

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it('denies a request from a Salesforce content script', async () => {
  vi.stubGlobal('chrome', { ...chrome, runtime: { ...chrome.runtime, getURL: () => settingsUrl } });
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  expect(await requestLogiAccessRevocation({ url: 'https://test.my.salesforce.com/' })).toEqual({ ok: false });
  expect(getProxyJwt).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it('sends the stored installation to the fixed proxy and renews an unauthorized session once', async () => {
  const installId = '647c9c4a-746f-404b-825e-c96c9096d08f';
  const expiresAt = Date.now() + 60_000;
  await chrome.storage.local.set({ [TELEMETRY_INSTALL_ID_KEY]: installId });
  vi.stubGlobal('chrome', { ...chrome, runtime: { ...chrome.runtime, getURL: () => settingsUrl } });
  getProxyJwt.mockResolvedValueOnce('expired-jwt').mockResolvedValueOnce('fresh-jwt');
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ ok: true, expiresAt }));
  vi.stubGlobal('fetch', fetch);

  expect(await requestLogiAccessRevocation({ url: `${settingsUrl}?tab=logi` })).toEqual({ ok: true, installId, expiresAt });
  expect(getProxyJwt).toHaveBeenLastCalledWith(expect.any(String), installId, { signal: expect.any(AbortSignal), forceRenew: true });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch).toHaveBeenLastCalledWith('https://sfoc-logi-proxy.angelpicadocuadrado.workers.dev/v1/access-revoke-request', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: 'Bearer fresh-jwt',
      'X-SFOC-Install-Id': installId
    },
    credentials: 'omit',
    redirect: 'error',
    signal: expect.any(AbortSignal)
  });
});
