import { state } from '../core/state.js';
import { hasBundleTabLocalSave, hasTabLocalSave } from './codeEditorSession.js';

/**
 * @param {string | null | undefined} orgId
 * @returns {boolean}
 */
export function isOrgAuthActive(orgId) {
  if (!orgId) return false;
  return state.authStatuses[String(orgId)] === 'active';
}

/**
 * @param {{ sourceOrgId?: string | null, pendingRemoteLoad?: boolean }} tab
 * @returns {boolean}
 */
export function isTabOrgAuthExpired(tab) {
  const orgId = tab?.sourceOrgId;
  if (!orgId) return false;
  return !isOrgAuthActive(orgId);
}

/**
 * @param {{ sourceOrgId?: string | null, localSavedAt?: string | null, files?: Array<{ localSavedAt?: string | null }> }} tab
 * @param {'apex' | 'bundle'} [kind]
 * @returns {boolean}
 */
export function tabHasSfocLocalSave(tab, kind = 'apex') {
  if (!tab) return false;
  if (kind === 'bundle') return hasBundleTabLocalSave(tab);
  return hasTabLocalSave(tab);
}

/**
 * Sin sesión en la org y sin copia guardada en SFOC → no hay contenido que mostrar.
 * @param {{ sourceOrgId?: string | null, localSavedAt?: string | null, files?: Array<{ localSavedAt?: string | null }> }} tab
 * @param {'apex' | 'bundle'} [kind]
 * @returns {boolean}
 */
export function isTabContentBlockedByAuth(tab, kind = 'apex') {
  if (!isTabOrgAuthExpired(tab)) return false;
  return !tabHasSfocLocalSave(tab, kind);
}

/** Salesforce does not return the source of code it hides (managed packages): the body arrives as this literal text. */
export const HIDDEN_SOURCE_MARKER = '(hidden)';

/**
 * Hidden source has nothing real to edit, validate or deploy, so the editor must be read-only.
 * @param {unknown} content
 * @returns {boolean}
 */
export function isHiddenSourceContent(content) {
  return typeof content === 'string' && content.trim() === HIDDEN_SOURCE_MARKER;
}

/**
 * A bundle (LWC/Aura) cannot be validated or deployed if ANY of its files is hidden: the deploy sends the whole bundle, so the text
 * "(hidden)" would go where the code should be.
 * @param {Map<string, { content?: string }> | Array<{ content?: string }> | null | undefined} files
 * @returns {boolean}
 */
export function bundleHasHiddenSource(files) {
  const list = files instanceof Map ? [...files.values()] : Array.isArray(files) ? files : [];
  return list.some((file) => isHiddenSourceContent(file?.content));
}

/**
 * Whether the editor must be read-only for this tab: no session and no local copy, or the source is hidden by Salesforce.
 * For a bundle (LWC/Aura) the decision is per FILE, because a bundle can hold hidden and visible files.
 * @param {{ sourceOrgId?: string | null, content?: string, files?: Array<{ fileName?: string, content?: string }> | Map<string, { content?: string }> }} tab
 * @param {'apex' | 'bundle'} [kind]
 * @param {string} [activeFileName]
 * @returns {boolean}
 */
export function isTabEditorReadOnly(tab, kind = 'apex', activeFileName = '') {
  if (!tab) return false;
  if (isTabContentBlockedByAuth(tab, kind)) return true;
  if (kind !== 'bundle') return isHiddenSourceContent(tab.content);
  const files = tab.files instanceof Map ? tab.files : new Map((Array.isArray(tab.files) ? tab.files : []).map((file) => [file.fileName, file]));
  return isHiddenSourceContent(files.get(activeFileName)?.content);
}

/**
 * @param {{ sourceOrgId?: string | null, pendingRemoteLoad?: boolean }} tab
 * @returns {boolean}
 */
export function tabNeedsRemoteReload(tab) {
  return !!tab?.pendingRemoteLoad;
}

/**
 * @param {{ pendingRemoteLoad?: boolean }} tab
 * @param {boolean} pending
 */
export function setTabPendingRemoteLoad(tab, pending) {
  if (tab) tab.pendingRemoteLoad = pending;
}

/**
 * Marca pestañas como pendientes de carga remota cuando su org pasa a sesión activa.
 * @param {Record<string, string>} prevAuth
 * @param {Record<string, string>} nextAuth
 * @param {Array<{ sourceOrgId?: string | null, pendingRemoteLoad?: boolean }>} tabs
 */
export function markTabsPendingForRecoveredOrgs(prevAuth, nextAuth, tabs) {
  if (!Array.isArray(tabs) || !tabs.length) return;
  for (const [orgId, status] of Object.entries(nextAuth)) {
    if (status !== 'active' || prevAuth[orgId] === 'active') continue;
    for (const tab of tabs) {
      if (String(tab.sourceOrgId) === String(orgId)) {
        setTabPendingRemoteLoad(tab, true);
      }
    }
  }
}

/**
 * Tras refrescar auth de orgs conectadas, mantiene pendingRemoteLoad en pestañas sin sesión.
 * @param {Array<{ sourceOrgId?: string | null, pendingRemoteLoad?: boolean }>} tabs
 */
export function syncTabsPendingAfterAuthRefresh(tabs) {
  if (!Array.isArray(tabs)) return;
  for (const tab of tabs) {
    if (!tab?.sourceOrgId) continue;
    if (!isOrgAuthActive(tab.sourceOrgId) && !tabHasSfocLocalSave(tab, 'apex') && !tabHasSfocLocalSave(tab, 'bundle')) {
      setTabPendingRemoteLoad(tab, true);
    }
  }
}

/**
 * Tras cambio de sesión en orgs, recarga pestañas de editores que esperaban autenticación.
 * @param {Record<string, string>} [prevAuth] snapshot de auth antes del cambio (p. ej. reautenticación)
 */
export async function retryCodeEditorAuthPendingLoads(prevAuth = null) {
  const nextAuth = state.authStatuses;
  const [quickMod, lightningMod] = await Promise.all([
    import('../ui/quickEditPanel.js'),
    import('../ui/lightningQuickEditPanel.js')
  ]);
  if (prevAuth && Object.keys(prevAuth).length) {
    quickMod.markQuickEditTabsPendingForRecoveredOrgs?.(prevAuth, nextAuth);
    lightningMod.markLightningTabsPendingForRecoveredOrgs?.(prevAuth, nextAuth);
  }
  await quickMod.retryQuickEditAuthPendingLoads?.();
  await lightningMod.retryLightningQuickEditAuthPendingLoads?.();
}
