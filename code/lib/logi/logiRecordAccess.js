import { logiOrgScope } from '../../../shared/logi/logiTranscript.js';
import { LOGI_USER_SETTINGS_KEY, normalizeLogiUserSettings } from '../../../shared/logi/logiUserSettings.js';
import { normalizeLogiProviderBaseUrl } from '../../../shared/logi/logiProviderRegistry.js';
import { allowsLogiRecordSamples, loadLogiAccessSettings } from './logiAccessSettings.js';

export const LOGI_RECORD_GRANT_PREFIX = 'sfocLogiRecordGrant:';
export const LOGI_RECORD_PROVIDER_KEY = 'sfoc_logi_provider_settings';

async function currentDestination() {
  const stored = await chrome.storage.local.get([LOGI_USER_SETTINGS_KEY, LOGI_RECORD_PROVIDER_KEY]);
  const settings = normalizeLogiUserSettings(stored[LOGI_USER_SETTINGS_KEY]);
  if (settings.logiMode !== 'byok') return 'free';
  if (!settings.logiProviderId) return settings.logiByokOpenRouterKey ? 'openrouter' : '';
  const provider = stored[LOGI_RECORD_PROVIDER_KEY]?.find((item) => item?.id === settings.logiProviderId);
  if (!provider?.baseUrl) return '';
  return JSON.stringify([provider.id, provider.provider, normalizeLogiProviderBaseUrl(provider.baseUrl)]);
}

export function logiExecutionDestination(exec) {
  if (exec?.kind === 'provider') return JSON.stringify([exec.provider.id, exec.provider.provider, exec.provider.baseUrl]);
  return exec?.runtime?.byokActive ? 'openrouter' : 'free';
}

export async function readLogiRecordAccess({ sessionKey = '', surfaceId = '', orgIds = [] } = {}) {
  const off = { allowed: false, grant: null };
  const orgScope = logiOrgScope(orgIds);
  const ids = JSON.parse(orgScope);
  if (!sessionKey || !surfaceId || !ids.length) return off;
  try {
    const [{ ok, settings }, destination] = await Promise.all([loadLogiAccessSettings(), currentDestination()]);
    if (!ok || !destination || ids.some((id) => !allowsLogiRecordSamples(settings, id))) return off;
    const revisions = ids.map((id) => settings.orgs[id]?.recordRevision || '');
    const identity = JSON.stringify([sessionKey, surfaceId, orgScope, destination, revisions]);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity));
    const key = LOGI_RECORD_GRANT_PREFIX + Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    const stored = await chrome.storage.session.get(key);
    const token = stored[key];
    return { allowed: true, key, destination, grant: typeof token === 'string'
      ? { token, surfaceId, orgScope, destination } : null };
  } catch { return off; }
}

export async function setLogiRecordGrant(scope, expectedKey, allow) {
  const access = await readLogiRecordAccess(scope);
  if (!access.allowed || access.key !== expectedKey) return null;
  try {
    if (!allow) { await chrome.storage.session.remove(access.key); return null; }
    await chrome.storage.session.set({ [access.key]: access.grant?.token || crypto.randomUUID() });
    return (await readLogiRecordAccess(scope)).grant;
  } catch { return null; }
}

export async function validLogiRecordShares(sessionKey, shares, destination) {
  if (!Array.isArray(shares) || !shares.length) return false;
  return (await Promise.all(shares.map(async (share) => {
    try {
      const { token, surfaceId, orgScope } = share;
      const { grant } = await readLogiRecordAccess({ sessionKey, surfaceId, orgIds: JSON.parse(orgScope) });
      return grant?.token === token && grant.destination === share.destination && (!destination || grant.destination === destination);
    } catch { return false; }
  }))).every(Boolean);
}
