import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleSfInjectMessage } from '../sfInject/background/handlers.js';
import { SF_INJECT_CONFIG_KEY, normalizeSfInjectConfig } from '../sfInject/lib/settings.js';

const orgId = '00D000000000001';
const origin = 'https://acme.lightning.force.com';
const href = `${origin}/lightning/setup/DeployStatus/home`;
const sender = { url: href, frameId: 0, documentLifecycle: 'active', tab: { id: 7, url: href } };
const message = { type: 'sfInject:clearCacheAndReload', orgId };
let api;
let config;

beforeEach(() => {
  config = { enabled: true, integrations: { clearCacheAndReload: true } };
  api = {
    extension: { inIncognitoContext: false },
    permissions: { contains: vi.fn().mockResolvedValue(true) },
    storage: {
      local: { get: vi.fn(async () => ({ [SF_INJECT_CONFIG_KEY]: config })) },
      sync: { get: vi.fn(async () => ({ savedOrgs: { [orgId]: { id: orgId, instanceUrl: 'https://acme.my.salesforce.com' } } })) }
    },
    browsingData: { remove: vi.fn().mockResolvedValue(undefined) },
    tabs: {
      get: vi.fn().mockResolvedValue({ id: 7, url: href, incognito: false }),
      reload: vi.fn().mockResolvedValue(undefined)
    }
  };
  vi.stubGlobal('chrome', api);
});

afterEach(() => vi.unstubAllGlobals());

describe('Salesforce UI cache reload', () => {
  it('is off for saved settings that predate the integration', () => {
    expect(normalizeSfInjectConfig({ enabled: true, integrations: { quickLinks: true } }).integrations)
      .toMatchObject({ quickLinks: true, clearCacheAndReload: false });
  });

  it('waits for the origin-scoped cache removal before reloading only the sender tab', async () => {
    const removal = Promise.withResolvers();
    api.browsingData.remove.mockReturnValue(removal.promise);

    const action = handleSfInjectMessage({ ...message, url: 'https://other.invalid/', tabId: 99 }, sender);
    await vi.waitFor(() => expect(api.browsingData.remove).toHaveBeenCalledWith({ origins: [origin] }, { cache: true }));
    expect(api.tabs.reload).not.toHaveBeenCalled();
    await expect(handleSfInjectMessage(message, sender)).resolves.toMatchObject({ reason: 'IN_PROGRESS' });
    removal.resolve();

    await expect(action).resolves.toEqual({ ok: true });
    expect(api.browsingData.remove).toHaveBeenCalledTimes(1);
    expect(api.tabs.reload).toHaveBeenCalledExactlyOnceWith(7, { bypassCache: true });
  });

  it.each([
    ['iframe', { ...sender, frameId: 1 }, 'FORBIDDEN'],
    ['inactive document', { ...sender, documentLifecycle: 'cached' }, 'FORBIDDEN'],
    ['non-Salesforce page', { ...sender, url: 'https://example.test/' }, 'FORBIDDEN'],
    ['old page', { ...sender, url: `${origin}/lightning/page/home` }, 'TAB_CHANGED']
  ])('does not perform either action from an %s', async (_label, source, reason) => {
    await expect(handleSfInjectMessage(message, source)).resolves.toEqual({ ok: false, reason });
    expect(api.browsingData.remove).not.toHaveBeenCalled();
    expect(api.tabs.reload).not.toHaveBeenCalled();
  });

  it('requires an enabled integration, Chrome permission and the saved org for the sender tab', async () => {
    config.enabled = false;
    await expect(handleSfInjectMessage(message, sender)).resolves.toMatchObject({ reason: 'DISABLED' });
    config.enabled = true;
    api.permissions.contains.mockResolvedValueOnce(false);
    await expect(handleSfInjectMessage(message, sender)).resolves.toMatchObject({ reason: 'PERMISSION_REQUIRED' });
    await expect(handleSfInjectMessage({ ...message, orgId: '00D000000000002' }, sender))
      .resolves.toMatchObject({ reason: 'ORG_NOT_SAVED' });
    expect(api.browsingData.remove).not.toHaveBeenCalled();
    expect(api.tabs.reload).not.toHaveBeenCalled();
  });

  it('requires the worker to belong to the same browser context as the sender tab', async () => {
    api.tabs.get.mockResolvedValue({ id: 7, url: href, incognito: true });
    await expect(handleSfInjectMessage(message, sender)).resolves.toMatchObject({ reason: 'TAB_CHANGED' });
    expect(api.browsingData.remove).not.toHaveBeenCalled();
    api.extension.inIncognitoContext = true;
    await expect(handleSfInjectMessage(message, sender)).resolves.toEqual({ ok: true });
  });

  it('uses the live Salesforce URL after Lightning changes the original sender route', async () => {
    const pageHref = `${origin}/lightning/setup/ObjectManager/Account/Details/view`;
    api.tabs.get.mockResolvedValue({ id: 7, url: pageHref, incognito: false });
    await expect(handleSfInjectMessage({ ...message, pageHref }, sender)).resolves.toEqual({ ok: true });
    expect(api.browsingData.remove).toHaveBeenCalledExactlyOnceWith({ origins: [origin] }, { cache: true });
  });

  it('denies a page assertion for a different origin', async () => {
    await expect(handleSfInjectMessage({ ...message, pageHref: 'https://other.lightning.force.com/lightning/page/home' }, sender))
      .resolves.toEqual({ ok: false, reason: 'FORBIDDEN' });
    expect(api.browsingData.remove).not.toHaveBeenCalled();
  });

  it('distinguishes Chrome failing to reload after the cache was cleared', async () => {
    api.tabs.reload.mockRejectedValueOnce(new Error('Reload rejected'));
    await expect(handleSfInjectMessage(message, sender)).resolves.toEqual({ ok: false, reason: 'RELOAD_FAILED' });
    expect(api.browsingData.remove).toHaveBeenCalledTimes(1);
  });

  it('skips reload if the tab starts navigating during removal', async () => {
    api.tabs.get.mockResolvedValueOnce({ id: 7, url: href, incognito: false });
    api.tabs.get.mockResolvedValueOnce({ id: 7, url: href, pendingUrl: 'https://example.test/', incognito: false });
    await expect(handleSfInjectMessage(message, sender)).resolves.toMatchObject({ reason: 'TAB_CHANGED' });
    expect(api.browsingData.remove).toHaveBeenCalledTimes(1);
    expect(api.tabs.reload).not.toHaveBeenCalled();
  });

  it('reports a failed removal and allows another attempt', async () => {
    api.browsingData.remove.mockRejectedValueOnce(new Error('Could not clear the cache'));
    await expect(handleSfInjectMessage(message, sender)).resolves.toMatchObject({ reason: 'CACHE_RELOAD_FAILED' });
    expect(api.tabs.reload).not.toHaveBeenCalled();
    await expect(handleSfInjectMessage(message, sender)).resolves.toEqual({ ok: true });
  });
});
