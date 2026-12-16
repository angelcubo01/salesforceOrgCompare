import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../shared/salesforceApi.js', () => ({
  restQuery: vi.fn(),
  restDescribeSobject: vi.fn(),
  toolingQuery: vi.fn(),
  probeApiVersion: vi.fn(),
  getOrganizationInfo: vi.fn()
}));

import { restDescribeSobject, restQuery, toolingQuery } from '../shared/salesforceApi.js';
import { openObjectPermissionAnalysis } from '../sfInject/background/objectPermissionAnalysis.js';
import { parseObjectPermissionSetupPage } from '../sfInject/lib/objectPermissionAnalysis.js';
import { normalizeSfInjectConfig, SF_INJECT_CONFIG_KEY } from '../sfInject/lib/settings.js';

const extensionId = 'test-extension';
const orgId = '00D000000000001';
const objectId = '01I000000000001';
const objectName = 'demo__Request__c';
const fieldName = 'demo__Status__c';
const instanceUrl = 'https://acme--test.sandbox.my.salesforce.com';
const setupOrigin = 'https://acme--test.sandbox.my.salesforce-setup.com';
const setupPath = `${setupOrigin}/lightning/setup/ObjectManager`;
const href = `${setupPath}/${objectId}/FieldsAndRelationships/view`;
const cookie = `${orgId}!synthetic-test-session`;
const tab = { id: 7, index: 2, windowId: 3, url: href, incognito: true };
const sender = { id: extensionId, frameId: 0, url: href, tab };
const message = { orgId, pageHref: href, objectKey: objectId, fieldApiName: fieldName };
let config;
let api;

beforeEach(() => {
  vi.resetAllMocks();
  config = { enabled: true, integrations: { objectPermissionAnalysis: true } };
  api = {
    runtime: { id: extensionId, getURL: (path) => `chrome-extension://${extensionId}/${path}` },
    extension: { inIncognitoContext: true },
    storage: {
      local: { get: vi.fn(async () => ({ [SF_INJECT_CONFIG_KEY]: config })) },
      sync: {
        get: vi.fn(async () => ({ savedOrgs: {
          [orgId]: { id: orgId, instanceUrl, apiVersion: '63.0' },
          'other-org': { id: 'other-org', instanceUrl: 'https://other.my.salesforce.com' }
        } }))
      }
    },
    cookies: {
      getAllCookieStores: vi.fn(async () => [{ id: '0', tabIds: [9] }, { id: '1', tabIds: [tab.id] }]),
      getAll: vi.fn(async () => [{ domain: '.salesforce.com', value: cookie }]),
      get: vi.fn(async () => null)
    },
    tabs: { get: vi.fn(async () => tab), create: vi.fn() }
  };
  vi.stubGlobal('chrome', api);
  restQuery.mockResolvedValueOnce([{ DurableId: objectId, QualifiedApiName: objectName }]);
  restQuery.mockResolvedValueOnce([{ QualifiedApiName: fieldName }]);
});

afterEach(() => vi.unstubAllGlobals());

describe('permission analysis from Object Manager', () => {
  it('is disabled by default alongside existing integrations', () => {
    expect(normalizeSfInjectConfig({ enabled: true, integrations: { quickLinks: true } }).integrations)
      .toMatchObject({ objectPermissionAnalysis: false, quickLinks: true });
  });

  it.each([
    `${setupPath}/Account/FieldsAndRelationships/Name/view`,
    `${setupPath}/Account/ValidationRules/view`,
    `${setupPath}/Account%2FContact/Details/view`,
    `${setupPath}/Account/Details/edit`,
    'https://salesforce-setup.com.invalid/lightning/setup/ObjectManager/Account/Details/view'
  ])('does not recognize %s as a supported page', (url) => {
    expect(parseObjectPermissionSetupPage(url)).toBeNull();
  });

  it('opens the exact namespaced field in the source org and cookie store', async () => {
    await expect(openObjectPermissionAnalysis(message, sender)).resolves.toEqual({ ok: true, opened: true });
    expect(api.cookies.getAll).toHaveBeenCalledExactlyOnceWith({ name: 'sid', secure: true, storeId: '1' });
    expect(restQuery).toHaveBeenNthCalledWith(1, instanceUrl, cookie, '63.0', expect.stringContaining(`DurableId = '${objectId}'`));
    expect(restQuery).toHaveBeenNthCalledWith(2, instanceUrl, cookie, '63.0', expect.stringContaining(
      `EntityDefinition.QualifiedApiName = '${objectName}' AND QualifiedApiName = '${fieldName}'`
    ));
    expect(api.tabs.create).toHaveBeenCalledOnce();
    const [opened] = api.tabs.create.mock.calls[0];
    expect(opened).toMatchObject({ active: true, openerTabId: 7, windowId: 3, index: 3 });
    expect(Object.fromEntries(new URL(opened.url).searchParams)).toEqual({
      nav: 'analysis', op: 'PermissionDiff', left: orgId, permissionDiffResource: `${objectName}.${fieldName}`
    });
  });

  it('opens standard object Details by API name without resolving a field', async () => {
    const detailUrl = `${setupPath}/Account/Details/view`;
    api.tabs.get.mockResolvedValue({ ...tab, url: detailUrl });
    restQuery.mockReset().mockResolvedValue([{ DurableId: 'Account', QualifiedApiName: 'Account' }]);
    await expect(openObjectPermissionAnalysis({ orgId, objectKey: 'Account' }, { ...sender, url: detailUrl }))
      .resolves.toMatchObject({ ok: true });
    expect(restQuery).toHaveBeenCalledExactlyOnceWith(instanceUrl, cookie, '63.0', expect.stringContaining("QualifiedApiName = 'Account'"));
    expect(new URL(api.tabs.create.mock.calls[0][0].url).searchParams.get('permissionDiffResource')).toBe('Account');
  });

  it('resolves a standard field name in the field list', async () => {
    restQuery.mockReset()
      .mockResolvedValueOnce([{ DurableId: objectId, QualifiedApiName: objectName }])
      .mockResolvedValueOnce([{ QualifiedApiName: 'Name' }]);
    await expect(openObjectPermissionAnalysis({ ...message, fieldApiName: 'Name' }, sender)).resolves.toMatchObject({ ok: true });
    expect(new URL(api.tabs.create.mock.calls[0][0].url).searchParams.get('permissionDiffResource')).toBe(`${objectName}.Name`);
  });

  it('uses the live tab route after Lightning changes the original document URL', async () => {
    const original = `${setupPath}/home`;
    await expect(openObjectPermissionAnalysis(message, { ...sender, url: original }))
      .resolves.toMatchObject({ ok: true });
    expect(restQuery).toHaveBeenCalledTimes(2);
  });

  it('resolves a custom object by its Metadata API name if EntityDefinition rejects the ID filter', async () => {
    restQuery.mockReset().mockRejectedValueOnce(new Error('Unsupported filter type'))
      .mockResolvedValueOnce([{ QualifiedApiName: fieldName }]);
    toolingQuery.mockResolvedValue([{ Id: objectId, FullName: objectName }]);
    await expect(openObjectPermissionAnalysis(message, sender)).resolves.toMatchObject({ ok: true });
    expect(toolingQuery).toHaveBeenCalledExactlyOnceWith(instanceUrl, cookie, '63.0', expect.stringContaining(
      `FROM CustomObject WHERE Id = '${objectId}' LIMIT 1`
    ));
    expect(new URL(api.tabs.create.mock.calls[0][0].url).searchParams.get('permissionDiffResource')).toBe(`${objectName}.${fieldName}`);
  });

  it('falls back to describe for a field when FieldDefinition is unavailable', async () => {
    restQuery.mockReset().mockResolvedValueOnce([{ DurableId: objectId, QualifiedApiName: objectName }])
      .mockRejectedValueOnce(new Error('Unsupported filter type'));
    restDescribeSobject.mockResolvedValue({ name: objectName, fields: [{ name: fieldName }] });
    await expect(openObjectPermissionAnalysis(message, sender)).resolves.toMatchObject({ ok: true });
  });

  it.each([
    [{ ...message, orgId: 'other-org' }, sender, 'ORG_NOT_SAVED'],
    [{ ...message, objectKey: 'Account' }, sender, 'INVALID_REQUEST'],
    [{ ...message, fieldApiName: "Name' OR Name != ''" }, sender, 'INVALID_REQUEST'],
    [message, { ...sender, frameId: 1 }, 'FORBIDDEN'],
    [message, { ...sender, url: 'https://other.my.salesforce-setup.com/lightning/setup/ObjectManager/home' }, 'FORBIDDEN'],
    [message, { ...sender, documentLifecycle: 'cached' }, 'FORBIDDEN']
  ])('denies mismatched orgs, resource requests and documents (%s)', async (request, source, reason) => {
    await expect(openObjectPermissionAnalysis(request, source)).resolves.toEqual({ ok: false, reason });
    expect(api.cookies.getAll).not.toHaveBeenCalled();
    expect(restQuery).not.toHaveBeenCalled();
    expect(api.tabs.create).not.toHaveBeenCalled();
  });

  it('honors both opt-in settings and the split browser context', async () => {
    config.enabled = false;
    await expect(openObjectPermissionAnalysis(message, sender)).resolves.toMatchObject({ reason: 'DISABLED' });
    config.enabled = true;
    config.integrations.objectPermissionAnalysis = false;
    await expect(openObjectPermissionAnalysis(message, sender)).resolves.toMatchObject({ reason: 'DISABLED' });
    config.integrations.objectPermissionAnalysis = true;
    api.extension.inIncognitoContext = false;
    await expect(openObjectPermissionAnalysis(message, sender)).resolves.toMatchObject({ reason: 'TAB_CHANGED' });
    expect(restQuery).not.toHaveBeenCalled();
  });

  it('rejects a missing session in the originating store', async () => {
    api.cookies.getAll.mockResolvedValue([]);
    await expect(openObjectPermissionAnalysis(message, sender)).resolves.toMatchObject({ reason: 'NO_SID' });
    expect(api.cookies.get.mock.calls.every(([options]) => options.storeId === '1')).toBe(true);
    expect(restQuery).not.toHaveBeenCalled();
    expect(api.tabs.create).not.toHaveBeenCalled();
  });

  it('rejects a field missing from the object', async () => {
    restQuery.mockReset()
      .mockResolvedValueOnce([{ DurableId: objectId, QualifiedApiName: objectName }])
      .mockResolvedValueOnce([{ QualifiedApiName: 'DifferentField__c' }]);
    await expect(openObjectPermissionAnalysis(message, sender)).resolves.toMatchObject({ reason: 'RESOURCE_NOT_FOUND' });
    expect(api.tabs.create).not.toHaveBeenCalled();
  });

  it('does not open a tab if the source navigates during metadata resolution', async () => {
    api.tabs.get.mockResolvedValueOnce(tab)
      .mockResolvedValueOnce({ ...tab, url: `${setupPath}/Account/FieldsAndRelationships/view` });
    await expect(openObjectPermissionAnalysis(message, sender)).resolves.toMatchObject({ reason: 'TAB_CHANGED' });
    expect(api.tabs.create).not.toHaveBeenCalled();
  });
});
