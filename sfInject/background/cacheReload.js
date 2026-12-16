import { loadSavedOrgs } from '../../background/orgHelpers.js';
import { instanceUrlsReferToSameOrg } from '../../shared/orgDiscovery.js';
import { isQuickLinksSalesforcePage } from '../content/matchers/quickLinksPages.js';
import { CACHE_RELOAD_INTEGRATION, hasCacheReloadPermission } from '../lib/cacheReload.js';
import { instanceUrlFromLocationUrl } from '../lib/instanceUrl.js';
import { isSfInjectIntegrationEnabled, loadSfInjectSettings } from '../lib/settings.js';

const pendingTabs = new Set();

async function getMatchingTab(tabId, href) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  return tab?.url === href && !tab.pendingUrl && tab.incognito === chrome.extension.inIncognitoContext
    ? tab
    : null;
}

export async function clearCacheAndReload(sender, orgId, pageHref) {
  const tabId = sender?.tab?.id;
  const href = typeof pageHref === 'string' ? pageHref : sender?.url;
  if (!Number.isInteger(tabId) || sender.frameId !== 0 || !href?.startsWith('https://') ||
      !isQuickLinksSalesforcePage(href) || (sender.documentLifecycle && sender.documentLifecycle !== 'active')) {
    return { ok: false, reason: 'FORBIDDEN' };
  }
  const origin = new URL(href).origin;
  try {
    if (new URL(sender.url).origin !== origin || (sender.origin && sender.origin !== origin)) {
      return { ok: false, reason: 'FORBIDDEN' };
    }
  } catch {
    return { ok: false, reason: 'FORBIDDEN' };
  }

  if (pendingTabs.has(tabId)) return { ok: false, reason: 'IN_PROGRESS' };
  pendingTabs.add(tabId);
  try {
    const settings = await loadSfInjectSettings();
    if (!isSfInjectIntegrationEnabled(settings, CACHE_RELOAD_INTEGRATION)) {
      return { ok: false, reason: 'DISABLED' };
    }
    if (!await hasCacheReloadPermission()) return { ok: false, reason: 'PERMISSION_REQUIRED' };

    const savedOrgs = await loadSavedOrgs();
    const tab = await getMatchingTab(tabId, href);
    if (!tab) return { ok: false, reason: 'TAB_CHANGED' };
    const org = Object.values(savedOrgs).find((candidate) => candidate?.id === orgId);
    if (!org || !instanceUrlsReferToSameOrg(org.instanceUrl, instanceUrlFromLocationUrl(tab.url))) {
      return { ok: false, reason: 'ORG_NOT_SAVED' };
    }

    await chrome.browsingData.remove({ origins: [origin] }, { cache: true });
    if (!await getMatchingTab(tabId, href)) return { ok: false, reason: 'TAB_CHANGED' };
    try {
      await chrome.tabs.reload(tabId, { bypassCache: true });
    } catch {
      return { ok: false, reason: 'RELOAD_FAILED' };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'CACHE_RELOAD_FAILED' };
  } finally {
    pendingTabs.delete(tabId);
  }
}
