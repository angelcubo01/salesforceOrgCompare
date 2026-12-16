import { loadSavedOrgs, resolveSidForOrgInTab } from '../../background/orgHelpers.js';
import { instanceUrlsReferToSameOrg } from '../../shared/orgDiscovery.js';
import { isPermissionResourceApiName } from '../../shared/permissionsDiffCore.js';
import { restDescribeSobject, restQuery, toolingQuery } from '../../shared/salesforceApi.js';
import { buildSfocQuickLinkUrl } from '../lib/quickLinkNavigation.js';
import { isSfInjectIntegrationEnabled, loadSfInjectSettings } from '../lib/settings.js';
import {
  OBJECT_PERMISSION_ANALYSIS_INTEGRATION,
  SETUP_OBJECT_ID_RE,
  parseObjectPermissionSetupPage
} from '../lib/objectPermissionAnalysis.js';

async function getSourceTab(tabId, href) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  return tab?.url === href && !tab.pendingUrl && tab.incognito === chrome.extension.inIncognitoContext ? tab : null;
}

function isSessionError(error) {
  return error?.status === 401 || error?.salesforceErrorCode === 'INVALID_SESSION_ID';
}

async function resolveObjectName(instance, sid, version, objectKey) {
  const id = SETUP_OBJECT_ID_RE.test(objectKey) ? objectKey.slice(0, 15) : '';
  const condition = id ? `DurableId = '${id}'` : `QualifiedApiName = '${objectKey}'`;
  try {
    const rows = await restQuery(instance, sid, version,
      `SELECT DurableId, QualifiedApiName FROM EntityDefinition WHERE ${condition} LIMIT 2`);
    const object = rows.find((row) => id
      ? row.DurableId?.slice(0, 15) === id
      : row.QualifiedApiName?.toLowerCase() === objectKey.toLowerCase());
    if (isPermissionResourceApiName(object?.QualifiedApiName)) return object.QualifiedApiName;
  } catch (error) {
    if (isSessionError(error)) throw error;
  }

  if (id) {
    const objects = await toolingQuery(instance, sid, version,
      `SELECT Id, FullName FROM CustomObject WHERE Id = '${id}' LIMIT 1`);
    const object = objects.find((row) => row.Id?.slice(0, 15) === id);
    return isPermissionResourceApiName(object?.FullName) ? object.FullName : '';
  }

  const describe = await restDescribeSobject(instance, sid, version, objectKey);
  return describe?.name?.toLowerCase() === objectKey.toLowerCase() ? describe.name : '';
}

async function resolveFieldName(instance, sid, version, objectName, fieldApiName) {
  const exact = fieldApiName.toLowerCase();
  try {
    const fields = await restQuery(instance, sid, version,
      `SELECT QualifiedApiName FROM FieldDefinition WHERE EntityDefinition.QualifiedApiName = '${objectName}' AND QualifiedApiName = '${fieldApiName}' LIMIT 2`);
    const field = fields.find((row) => row.QualifiedApiName?.toLowerCase() === exact);
    if (field) return field.QualifiedApiName;
  } catch (error) {
    if (isSessionError(error)) throw error;
  }
  const describe = await restDescribeSobject(instance, sid, version, objectName);
  return describe?.fields?.find((field) => field.name?.toLowerCase() === exact)?.name || '';
}

export async function openObjectPermissionAnalysis(message, sender) {
  const tabId = sender?.tab?.id;
  if (!Number.isInteger(tabId) || sender.id !== chrome.runtime.id || sender.frameId !== 0 ||
      (sender.documentLifecycle && sender.documentLifecycle !== 'active')) {
    return { ok: false, reason: 'FORBIDDEN' };
  }
  const href = typeof message.pageHref === 'string' ? message.pageHref : sender.url;
  const source = parseObjectPermissionSetupPage(href);
  // Chrome can report the URL of the original document after Lightning changes its route.
  try {
    if (!source || new URL(sender.url).origin !== source.origin ||
        (sender.origin && sender.origin !== source.origin)) return { ok: false, reason: 'FORBIDDEN' };
  } catch {
    return { ok: false, reason: 'FORBIDDEN' };
  }
  const { orgId, objectKey, fieldApiName } = message;
  if (typeof orgId !== 'string' || objectKey !== source.objectKey ||
      (source.view === 'field' ? !isPermissionResourceApiName(fieldApiName) : fieldApiName !== undefined)) {
    return { ok: false, reason: 'INVALID_REQUEST' };
  }

  try {
    if (!isSfInjectIntegrationEnabled(await loadSfInjectSettings(), OBJECT_PERMISSION_ANALYSIS_INTEGRATION)) {
      return { ok: false, reason: 'DISABLED' };
    }
    if (!await getSourceTab(tabId, href)) return { ok: false, reason: 'TAB_CHANGED' };
    const savedOrgs = await loadSavedOrgs();
    const org = Object.hasOwn(savedOrgs, orgId) ? savedOrgs[orgId] : null;
    if (!org || org.id !== orgId || !instanceUrlsReferToSameOrg(org.instanceUrl, source.origin)) {
      return { ok: false, reason: 'ORG_NOT_SAVED' };
    }
    const instance = new URL(org.instanceUrl);
    if (instance.protocol !== 'https:' || instance.username || instance.password || instance.port) {
      return { ok: false, reason: 'ORG_NOT_SAVED' };
    }
    const sid = await resolveSidForOrgInTab(org, tabId, { strictStore: true, allowCurrentContextFallback: true });
    if (!sid) return { ok: false, reason: 'NO_SID' };
    const version = org.apiVersion || '63.0';
    const objectName = await resolveObjectName(instance.origin, sid, version, source.objectKey);
    if (!objectName) return { ok: false, reason: 'RESOURCE_NOT_FOUND' };
    const fieldName = fieldApiName ? await resolveFieldName(instance.origin, sid, version, objectName, fieldApiName) : '';
    if (fieldApiName && !fieldName) return { ok: false, reason: 'RESOURCE_NOT_FOUND' };

    const tab = await getSourceTab(tabId, href);
    if (!tab) return { ok: false, reason: 'TAB_CHANGED' };
    const url = new URL(buildSfocQuickLinkUrl('PermissionDiff', orgId));
    url.searchParams.set('permissionDiffResource', fieldName ? `${objectName}.${fieldName}` : objectName);
    await chrome.tabs.create({ url: url.href, active: true, openerTabId: tab.id, windowId: tab.windowId, index: tab.index + 1 });
    return { ok: true, opened: true };
  } catch (error) {
    if (isSessionError(error)) return { ok: false, reason: 'NO_SID' };
    if (error?.status === 404 || error?.salesforceErrorCode === 'NOT_FOUND') {
      return { ok: false, reason: 'RESOURCE_NOT_FOUND' };
    }
    return { ok: false, reason: 'OPEN_FAILED' };
  }
}
