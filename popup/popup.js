import '../shared/installEarlyExceptionCapture.js';
import { t, loadLang, getCurrentLang, setLang } from '../shared/i18n.js';
import { sameGroupKey, isOrgAlreadySaved } from '../shared/orgPrefs.js';
import { loadExtensionSettings, applyUiThemeToDocument } from '../shared/extensionSettings.js';
import {
  ONBOARDING_PREFS_KEY,
  normalizeOnboardingPrefs,
  markPopupNoticeDismissedInPrefs
} from '../shared/onboardingPrefs.js';
import { initPosthogClient, getPosthogClient, syncPosthogAppLanguage } from '../shared/posthogClient.js';
import { loadPopupControlsFromPosthog } from '../shared/posthogPopupControlsFlag.js';
import { refreshFeatureFlagsIfStale } from '../shared/posthogFeatureFlagLoader.js';
import { loadFeatureControlsFromPosthog } from '../shared/posthogFeatureControlsFlag.js';
import {
  buildNoticeFingerprint,
  isOpenAppDisabled,
  isRemoteNoticeActive,
  resolveDismissLabelText,
  resolveNoticeText,
  resolveOpenAppTooltip,
  shouldShowRemoteNotice
} from '../shared/popupControls.js';
import { setupPopupHelp, refreshPopupHelpModalContent } from './popupHelp.js';
import {
  setupPopupWelcome,
  maybeShowPopupWelcome
} from './popupWelcome.js';
import { UI_MODE_V2, loadUiMode, saveUiMode } from '../shared/uiMode.js';
import { mountSettingsIcons } from './settingsIcons.js';

async function bg(message) {
  return await chrome.runtime.sendMessage(message);
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

let __authStatuses = {};
let __orgAliases = {};
let __orgGroups = {};
let __savedRefreshGeneration = 0;
let __hasRenderedSavedList = false;
/** @type {HTMLElement | null} */
let __dragRowEl = null;
const AUTH_STATUS_SNAPSHOT_KEY = 'sfocPopupAuthStatusSnapshot';
const AUTH_STATUS_SNAPSHOT_MAX_AGE_MS = 10 * 60 * 1000;
const SAVED_ORGS_SESSION_SNAPSHOT_KEY = 'sfocPopupSavedOrgsSessionSnapshot';

function normalizeSavedOrgs(orgs) {
  if (!Array.isArray(orgs)) return [];
  return orgs.filter((org) => (
    org
    && typeof org === 'object'
    && typeof org.id === 'string'
    && typeof org.instanceUrl === 'string'
  ));
}

async function loadSavedOrgsSessionSnapshot() {
  try {
    const raw = await chrome.storage.session.get(SAVED_ORGS_SESSION_SNAPSHOT_KEY);
    const snapshot = raw?.[SAVED_ORGS_SESSION_SNAPSHOT_KEY];
    if (!snapshot || !Array.isArray(snapshot.orgs)) return null;
    return normalizeSavedOrgs(snapshot.orgs);
  } catch {
    return null;
  }
}

async function saveSavedOrgsSessionSnapshot(orgs) {
  try {
    await chrome.storage.session.set({
      [SAVED_ORGS_SESSION_SNAPSHOT_KEY]: { orgs: normalizeSavedOrgs(orgs) }
    });
  } catch {
    /* El popup sigue operativo si el almacenamiento de sesión no está disponible. */
  }
}

function normalizeAuthStatuses(statuses) {
  if (!statuses || typeof statuses !== 'object') return {};
  return Object.fromEntries(
    Object.entries(statuses).filter(([, status]) => status === 'active' || status === 'expired')
  );
}

async function loadAuthStatusSnapshot() {
  try {
    const raw = await chrome.storage.local.get(AUTH_STATUS_SNAPSHOT_KEY);
    const snapshot = raw?.[AUTH_STATUS_SNAPSHOT_KEY];
    const updatedAt = Number(snapshot?.updatedAt);
    if (!Number.isFinite(updatedAt) || Date.now() - updatedAt > AUTH_STATUS_SNAPSHOT_MAX_AGE_MS) {
      return { statuses: {}, isFresh: false };
    }
    return { statuses: normalizeAuthStatuses(snapshot.statuses), isFresh: true };
  } catch {
    return { statuses: {}, isFresh: false };
  }
}

async function saveAuthStatusSnapshot(statuses, orgs) {
  try {
    const validIds = new Set((orgs || []).map((org) => String(org?.id || '')).filter(Boolean));
    const filtered = Object.fromEntries(
      Object.entries(normalizeAuthStatuses(statuses)).filter(([orgId]) => validIds.has(orgId))
    );
    await chrome.storage.local.set({
      [AUTH_STATUS_SNAPSHOT_KEY]: { updatedAt: Date.now(), statuses: filtered }
    });
  } catch {
    /* El refresco de estado sigue funcionando aunque no se pueda persistir. */
  }
}

function encodeGroupAttr(groupName) {
  return groupName ? encodeURIComponent(groupName) : '';
}

async function loadOrgExtras() {
  try {
    const res = await chrome.storage.sync.get(['orgAliases', 'orgGroups']);
    __orgAliases = res.orgAliases || {};
    __orgGroups = res.orgGroups || {};
  } catch {}
}

async function saveAlias(orgId, alias) {
  __orgAliases[orgId] = alias || '';
  if (!alias) delete __orgAliases[orgId];
  await chrome.storage.sync.set({ orgAliases: __orgAliases });
}

async function saveGroup(orgId, group) {
  __orgGroups[orgId] = group || '';
  if (!group) delete __orgGroups[orgId];
  await chrome.storage.sync.set({ orgGroups: __orgGroups });
}

function getOrgDisplayName(org) {
  if (__orgAliases[org.id]) return __orgAliases[org.id];
  return org.label || deriveLabelFromHost(new URL(org.instanceUrl).hostname);
}

function getAllGroups() {
  const set = new Set(Object.values(__orgGroups).filter(Boolean));
  return [...set].sort();
}

function applyStaticTranslations() {
  document.querySelectorAll('[data-i18n]').forEach((elem) => {
    elem.textContent = t(elem.getAttribute('data-i18n'));
  });
  document.querySelectorAll('[data-i18n-title]').forEach((elem) => {
    elem.title = t(elem.getAttribute('data-i18n-title'));
  });
  document.querySelectorAll('[data-i18n-aria-label]').forEach((elem) => {
    elem.setAttribute('aria-label', t(elem.getAttribute('data-i18n-aria-label')));
  });
}

async function applyPopupLangChange(lang) {
  setLang(lang);
  document.documentElement.lang = lang;
  syncPosthogAppLanguage();
  applyStaticTranslations();
  refreshPopupHelpModalContent();
  await refresh();
  await setupPopupControls(null);
}

async function ensurePopupUiModeV2() {
  const currentMode = await loadUiMode();
  if (currentMode === UI_MODE_V2) return currentMode;
  return await saveUiMode(UI_MODE_V2);
}

function rowGroupKey(li) {
  return li.getAttribute('data-group-key') || '';
}

/** Última fila `li[data-org-id]` del mismo grupo (mismo data-group-key), en orden DOM. */
function lastRowInSameSection(ul, groupKey) {
  const rows = [...ul.querySelectorAll('li[data-org-id]')];
  let last = null;
  for (const row of rows) {
    if (sameGroupKey(rowGroupKey(row), groupKey)) last = row;
  }
  return last;
}

function wireSavedListDragReorder(ul) {
  ul.querySelectorAll('.drag-handle').forEach((handle) => {
    const li = handle.closest('li[data-org-id]');
    if (!li) return;

    handle.addEventListener('dragstart', (e) => {
      __dragRowEl = li;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', li.dataset.orgId || '');
      li.classList.add('dragging');
    });

    handle.addEventListener('dragend', async () => {
      li.classList.remove('dragging');
      __dragRowEl = null;
      const ids = [...ul.querySelectorAll('li[data-org-id]')].map((row) => row.dataset.orgId).filter(Boolean);
      if (ids.length) {
        await bg({ type: 'reorderSavedOrgs', orgIds: ids });
      }
    });
  });

  ul.querySelectorAll('li[data-org-id]').forEach((li) => {
    li.addEventListener('dragover', (e) => {
      if (!__dragRowEl || __dragRowEl === li) return;
      if (!sameGroupKey(rowGroupKey(__dragRowEl), rowGroupKey(li))) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const rect = li.getBoundingClientRect();
      const mid = rect.top + rect.height / 2;
      if (e.clientY < mid) {
        ul.insertBefore(__dragRowEl, li);
      } else {
        ul.insertBefore(__dragRowEl, li.nextSibling);
      }
    });
    li.addEventListener('drop', (e) => e.preventDefault());
  });

  ul.addEventListener('dragover', (e) => {
    if (!__dragRowEl) return;
    const gk = rowGroupKey(__dragRowEl);
    const last = lastRowInSameSection(ul, gk);
    if (!last) return;
    const rect = last.getBoundingClientRect();
    if (e.clientY > rect.bottom) {
      if (!sameGroupKey(rowGroupKey(last), gk)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      ul.insertBefore(__dragRowEl, last.nextSibling);
    }
  });
}

function buildOrgRow(o) {
  const li = el('li', 'row row-saved');
  li.dataset.orgId = o.id;
  const gName = (__orgGroups[o.id] || '').trim();
  li.setAttribute('data-group-key', encodeGroupAttr(gName));

  const handle = el('span', 'drag-handle', '⋮⋮');
  handle.setAttribute('draggable', 'true');
  handle.title = t('popup.dragToSort');

  const main = el('div', 'row-main');
  const left = el('div');

  const nameRow = el('div', 'org-name-row');

  const displayName = getOrgDisplayName(o);
  const orgNameEl = el('span', 'org-name', displayName);
  const status = __authStatuses[o.id];
  // La comprobación de sesión se completa en segundo plano. No mostramos un
  // falso "caducado" mientras se resuelve, para poder pintar la lista al abrir.
  if (status) orgNameEl.setAttribute('data-auth-status', status);
  orgNameEl.classList.add('org-name--in-row');
  nameRow.appendChild(orgNameEl);

  if (gName) {
    nameRow.appendChild(el('span', 'org-group-tag', gName));
  }

  const editBtn = el('button', 'alias-edit-btn', '✎');
  editBtn.type = 'button';
  editBtn.title = t('popup.editAlias');
  editBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleAliasEditor(li, o);
  });
  nameRow.appendChild(editBtn);
  left.appendChild(nameRow);

  left.appendChild(el('div', 'org-meta', o.instanceUrl));
  main.appendChild(left);

  const wrap = el('div', 'org-actions-wrap');
  const trigger = el('button', 'org-actions-trigger', '⋯');
  trigger.type = 'button';
  trigger.title = t('popup.orgActionsMenu');
  trigger.setAttribute('aria-haspopup', 'true');

  const menu = el('div', 'org-actions-menu');
  menu.setAttribute('role', 'menu');

  if (status === 'expired') {
    const reauthBtn = el('button', 'org-actions-item', t('popup.reauth'));
    reauthBtn.type = 'button';
    reauthBtn.setAttribute('role', 'menuitem');
    reauthBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      await bg({ type: 'auth:reauth', orgId: o.id });
    });
    menu.appendChild(reauthBtn);
  }

  const rmBtn = el('button', 'org-actions-item org-actions-item-danger', t('popup.remove'));
  rmBtn.type = 'button';
  rmBtn.setAttribute('role', 'menuitem');
  rmBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    await bg({ type: 'removeOrg', orgId: o.id });
    await refresh();
  });
  menu.appendChild(rmBtn);

  const readOnlyBtn = el('button', 'org-actions-item', t('popup.readOnlyOrg'));
  readOnlyBtn.type = 'button';
  readOnlyBtn.setAttribute('role', 'menuitem');
  readOnlyBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    const mapRes = await bg({ type: 'orgWrite:getReadOnlyMap' });
    const map = mapRes?.ok ? mapRes.map || {} : {};
    const next = !map[o.id];
    await bg({ type: 'orgWrite:setReadOnly', orgId: o.id, readOnly: next });
    readOnlyBtn.textContent = next ? `✓ ${t('popup.readOnlyOrg')}` : t('popup.readOnlyOrg');
  });
  menu.appendChild(readOnlyBtn);

  wrap.appendChild(trigger);
  wrap.appendChild(menu);

  li.appendChild(handle);
  li.appendChild(main);
  li.appendChild(wrap);
  return li;
}

function toggleAliasEditor(li, org) {
  const existing = li.querySelector('.alias-editor');
  if (existing) { existing.remove(); return; }

  const editor = el('div', 'alias-editor');
  const editorId = `aliasEditor-${org.id}`;

  /** Campo con etiqueta visible e icono; el placeholder queda como ejemplo. */
  const buildField = (icon, labelKey, input) => {
    const field = el('div', 'alias-field');
    const label = el('label', 'alias-label');
    label.htmlFor = input.id;
    const iconHost = el('span', 'alias-label-icon');
    iconHost.dataset.settingsIcon = icon;
    iconHost.setAttribute('aria-hidden', 'true');
    label.append(iconHost, el('span', '', t(labelKey)));
    field.append(label, input);
    return field;
  };

  const aliasInput = document.createElement('input');
  aliasInput.type = 'text';
  aliasInput.id = `${editorId}-alias`;
  aliasInput.className = 'alias-input';
  aliasInput.placeholder = t('popup.aliasPlaceholder');
  aliasInput.value = __orgAliases[org.id] || '';
  aliasInput.maxLength = 20;

  const groupInput = document.createElement('input');
  groupInput.type = 'text';
  groupInput.id = `${editorId}-group`;
  groupInput.className = 'alias-input';
  groupInput.placeholder = t('popup.groupPlaceholder');
  groupInput.value = __orgGroups[org.id] || '';
  groupInput.maxLength = 30;
  const datalist = document.createElement('datalist');
  const dlId = `groupSuggestions-${org.id}`;
  datalist.id = dlId;
  groupInput.setAttribute('list', dlId);
  for (const g of getAllGroups()) {
    const opt = document.createElement('option');
    opt.value = g;
    datalist.appendChild(opt);
  }

  // `closed` evita que el guardado por pérdida de foco se dispare después de
  // Cancelar o de un guardado explícito (los dos quitan el editor y mueven el foco).
  let closed = false;
  const save = async () => {
    if (closed) return;
    closed = true;
    await saveAlias(org.id, aliasInput.value.trim());
    await saveGroup(org.id, groupInput.value.trim());
    renderSaved(window.__lastOrgs || []);
  };
  const cancel = () => {
    if (closed) return;
    closed = true;
    editor.remove();
    li.querySelector('.alias-edit-btn')?.focus();
  };

  for (const input of [aliasInput, groupInput]) {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); void save(); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); }
    });
    input.addEventListener('blur', () => {
      setTimeout(() => { if (!closed && !editor.contains(document.activeElement)) void save(); }, 150);
    });
  }

  const actions = el('div', 'alias-actions');
  const cancelBtn = el('button', 'alias-action alias-action--cancel', t('common.cancel'));
  cancelBtn.type = 'button';
  cancelBtn.addEventListener('click', cancel);
  const saveBtn = el('button', 'alias-action alias-action--save', t('settings.saveChanges'));
  saveBtn.type = 'button';
  saveBtn.dataset.settingsIcon = 'device-floppy';
  saveBtn.addEventListener('click', () => { void save(); });
  actions.append(cancelBtn, saveBtn);

  editor.append(
    buildField('pencil', 'popup.alias', aliasInput),
    buildField('list-tree', 'popup.group', groupInput),
    datalist,
    actions
  );

  const main = li.querySelector('.row-main');
  if (main) main.appendChild(editor);
  mountSettingsIcons(editor);
  aliasInput.focus();
}

function showOrgsLoading() {
  const ul = document.getElementById('savedList');
  if (!ul) return;
  ul.innerHTML = '';
  const li = el('li', 'row orgs-loading-row');
  li.setAttribute('aria-busy', 'true');
  const inner = el('div', 'orgs-loading-inner');
  inner.appendChild(el('span', 'orgs-loading-spinner'));
  inner.appendChild(el('span', 'orgs-loading-text', t('popup.loadingOrgs')));
  li.appendChild(inner);
  ul.appendChild(li);
}

function renderSaved(orgs) {
  __hasRenderedSavedList = true;
  window.__lastOrgs = orgs;
  const ul = document.getElementById('savedList');
  ul.innerHTML = '';
  if (!orgs.length) {
    const li = el('li', 'row muted', t('popup.noSavedOrgs'));
    ul.appendChild(li);
    return;
  }

  const groups = new Map();
  const ungrouped = [];
  for (const o of orgs) {
    const g = __orgGroups[o.id];
    if (g) {
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(o);
    } else {
      ungrouped.push(o);
    }
  }

  const hasAnyGroups = groups.size > 0;

  for (const [groupName, groupOrgs] of groups) {
    const header = el('li', 'group-header', groupName);
    ul.appendChild(header);
    for (const o of groupOrgs) ul.appendChild(buildOrgRow(o));
  }

  if (ungrouped.length) {
    if (hasAnyGroups) {
      const header = el('li', 'group-header', t('popup.ungrouped'));
      ul.appendChild(header);
    }
    for (const o of ungrouped) ul.appendChild(buildOrgRow(o));
  }

  wireSavedListDragReorder(ul);
}

function setInitialAuthLoading(visible) {
  const ul = document.getElementById('savedList');
  if (!ul) return;

  ul.querySelector('#savedListAuthLoading')?.remove();
  if (!visible) return;

  const li = el('li', 'row orgs-auth-loading-row');
  li.id = 'savedListAuthLoading';
  li.setAttribute('role', 'status');
  li.setAttribute('aria-live', 'polite');
  li.setAttribute('aria-busy', 'true');

  const inner = el('div', 'orgs-auth-loading-inner');
  inner.appendChild(el('span', 'orgs-auth-loading-text', t('popup.loadingOrgs')));
  inner.appendChild(el('span', 'orgs-auth-loading-spinner'));
  li.appendChild(inner);
  ul.appendChild(li);
}

async function refreshSaved() {
  const generation = ++__savedRefreshGeneration;
  // Iniciar la validaciÃ³n ya: puede tardar una llamada a Salesforce por
  // entorno, pero no depende de que terminemos de leer la lista local.
  const authStatusesPromise = bg({ type: 'auth:getStatuses' });
  const [res, , authSnapshot] = await Promise.all([
    bg({ type: 'listSavedOrgs' }),
    loadOrgExtras(),
    loadAuthStatusSnapshot()
  ]);
  const hasSavedList = Boolean(res?.ok);
  const orgs = hasSavedList ? (res.orgs || []) : (window.__lastOrgs || []);
  if (hasSavedList) void saveSavedOrgsSessionSnapshot(orgs);
  // Pintar el último resultado conocido evita el estado gris entre la carga
  // de la lista local y la comprobación actual contra Salesforce.
  const isInitialRender = !__hasRenderedSavedList;
  const waitForInitialAuth = isInitialRender && orgs.length > 0 && !authSnapshot.isFresh;
  if (isInitialRender && !waitForInitialAuth) {
    if (authSnapshot.isFresh) __authStatuses = authSnapshot.statuses;
    renderSaved(orgs);
  }
  window.__savedOrgIds = new Set(orgs.map((o) => o.id));
  window.__savedOrgs = orgs;

  // Verificar cada sesión puede implicar una petición a Salesforce por org.
  // La lista ya está disponible en storage, así que no bloqueamos el popup:
  // actualizamos únicamente los indicadores cuando lleguen los resultados.
  void authStatusesPromise.then((auth) => {
    if (generation !== __savedRefreshGeneration) return;
    if (!auth?.ok) {
      if (waitForInitialAuth) renderSaved(orgs);
      return;
    }
    __authStatuses = normalizeAuthStatuses(auth.statuses);
    renderSaved(orgs);
    void saveAuthStatusSnapshot(__authStatuses, orgs);
  }).catch(() => {
    if (generation === __savedRefreshGeneration && waitForInitialAuth) renderSaved(orgs);
    // La lista sigue siendo utilizable aunque la verificación de sesión falle.
  });
  return orgs;
}

function addDetectedOrg(org) {
  return bg({ type: 'addOrg', org });
}

/** Estado vacío con icono; el texto sigue siendo el contenido accesible de la fila. */
function setDetectedEmptyState(row, text, icon) {
  row.replaceChildren();
  row.classList.add('popup-empty-row');
  const iconHost = el('span', 'popup-empty-icon');
  iconHost.dataset.settingsIcon = icon;
  iconHost.setAttribute('aria-hidden', 'true');
  row.append(iconHost, el('span', 'popup-empty-text', text));
  mountSettingsIcons(row);
}

async function refreshDetected(savedOrgs) {
  const row = document.getElementById('detectedRow');
  const res = await bg({ type: 'discoverActiveOrg' }).catch(() => null);
  row.replaceChildren();
  if (!res?.ok || !res.org) {
    row.classList.add('muted');
    setDetectedEmptyState(row, t('popup.noDetectedTab'), 'search');
    return;
  }
  const list = savedOrgs ?? window.__savedOrgs ?? [];
  if (isOrgAlreadySaved(res.org, list)) {
    row.classList.add('muted');
    setDetectedEmptyState(row, t('popup.alreadyAdded'), 'circle-check');
  } else {
    row.classList.remove('muted', 'popup-empty-row');
    const left = el('div');
    const nameRow = el('div', 'org-name-row');
    const label = res.org.label || deriveLabelFromHost(new URL(res.org.instanceUrl).hostname);
    const orgNameEl = el('span', 'org-name', label);
    orgNameEl.setAttribute('data-auth-status', 'active');
    nameRow.appendChild(orgNameEl);
    left.appendChild(nameRow);
    left.appendChild(el('div', 'org-meta', res.org.instanceUrl));
    const add = el('button', 'small', t('popup.add'));
    add.addEventListener('click', async () => {
      await addDetectedOrg(res.org);
      await refresh();
    });
    row.appendChild(left);
    row.appendChild(add);
  }
}

async function refresh() {
  if (!__hasRenderedSavedList) showOrgsLoading();
  const savedOrgs = await refreshSaved();
  await refreshDetected(savedOrgs);
  return savedOrgs;
}

async function restoreSavedListFromSession() {
  const cachedOrgs = await loadSavedOrgsSessionSnapshot();
  if (cachedOrgs === null) return false;
  await loadOrgExtras();
  renderSaved(cachedOrgs);
  window.__savedOrgIds = new Set(cachedOrgs.map((org) => org.id));
  window.__savedOrgs = cachedOrgs;
  return true;
}

async function loadOnboardingPrefs() {
  try {
    const r = await chrome.storage.local.get(ONBOARDING_PREFS_KEY);
    return normalizeOnboardingPrefs(r[ONBOARDING_PREFS_KEY]);
  } catch {
    return normalizeOnboardingPrefs(null);
  }
}

async function saveOnboardingPrefs(prefs) {
  try {
    await chrome.storage.local.set({ [ONBOARDING_PREFS_KEY]: prefs });
  } catch {
    /* ignore */
  }
}

function applyNoticeSeverity(banner, severity) {
  banner.classList.remove(
    'popup-telemetry-notice--info',
    'popup-telemetry-notice--warn',
    'popup-telemetry-notice--error'
  );
  const sev = severity === 'error' || severity === 'warn' ? severity : 'info';
  banner.classList.add(`popup-telemetry-notice--${sev}`);
}

/**
 * @param {HTMLElement} textEl
 * @param {string} text
 * @param {string} [url]
 */
function renderNoticeText(textEl, text, url) {
  textEl.textContent = text;
  const existingLink = textEl.parentElement?.querySelector('.popup-telemetry-notice-link');
  existingLink?.remove();
  if (!url || !textEl.parentElement) return;
  const link = document.createElement('a');
  link.className = 'popup-telemetry-notice-link';
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = url;
  textEl.parentElement.appendChild(link);
}

async function setupPopupControls(ph = getPosthogClient()) {
  const banner = document.getElementById('popupTelemetryNotice');
  const dismissBtn = document.getElementById('popupTelemetryNoticeDismissBtn');
  const textEl = document.getElementById('popupTelemetryNoticeText');
  const openCodeBtn = document.getElementById('openCodeBtn');
  if (!banner || !dismissBtn || !textEl) return;

  const lang = getCurrentLang();
  const prefs = await loadOnboardingPrefs();
  const config = await loadPopupControlsFromPosthog(ph);

  if (openCodeBtn) {
    const disabled = isOpenAppDisabled(config);
    openCodeBtn.disabled = disabled;
    if (disabled) {
      const tip = resolveOpenAppTooltip(config.openApp, lang);
      openCodeBtn.title = tip || t('popup.openAppDisabled');
    } else {
      openCodeBtn.title = t('popup.openCode');
    }
  }

  const prefsState = {
    dismissedFingerprint: prefs.popupNoticeDismissedFingerprint
  };

  /** @type {{ text: string, dismissLabel: string, severity: string, dismissible: boolean, url?: string, onDismiss: () => Promise<void> } | null} */
  let noticeSpec = null;

  if (isRemoteNoticeActive(config) && shouldShowRemoteNotice(config, prefsState)) {
    const notice = config.notice;
    if (notice) {
      const fingerprint = buildNoticeFingerprint(notice);
      noticeSpec = {
        text: resolveNoticeText(notice, lang),
        dismissLabel: resolveDismissLabelText(notice, lang) || t('popup.telemetryNotice.dismiss'),
        severity: notice.severity,
        dismissible: notice.dismissible,
        ...(notice.url ? { url: notice.url } : {}),
        onDismiss: async () => {
          if (notice.frequency === 'once') {
            const updated = markPopupNoticeDismissedInPrefs(await loadOnboardingPrefs(), fingerprint);
            await saveOnboardingPrefs(updated);
          }
        }
      };
    }
  }

  if (!noticeSpec?.text) return;

  renderNoticeText(textEl, noticeSpec.text, noticeSpec.url);
  applyNoticeSeverity(banner, noticeSpec.severity);
  banner.classList.remove('hidden');

  if (noticeSpec.dismissible) {
    dismissBtn.textContent = noticeSpec.dismissLabel;
    dismissBtn.setAttribute('aria-label', noticeSpec.dismissLabel);
    dismissBtn.classList.remove('hidden');
    dismissBtn.onclick = async () => {
      banner.classList.add('hidden');
      await noticeSpec.onDismiss();
    };
  } else {
    dismissBtn.classList.add('hidden');
    dismissBtn.onclick = null;
  }
}

function showOpenAppOverlay() {
  const overlay = document.getElementById('popupOpenOverlay');
  const text = document.getElementById('popupOpenOverlayText');
  if (!overlay) return;
  if (text) text.textContent = t('popup.openingApp');
  overlay.classList.remove('hidden');
  document.body.classList.add('popup-opening-app');
}

async function openCodeApp() {
  showOpenAppOverlay();
  const lang = getCurrentLang();
  const url = chrome.runtime.getURL(`code/code.html?lang=${encodeURIComponent(lang)}`);
  await chrome.tabs.create({ url });
}

document.getElementById('openCodeBtn').addEventListener('click', async (e) => {
  const btn = /** @type {HTMLButtonElement | null} */ (e.currentTarget);
  if (btn?.disabled) {
    e.preventDefault();
    return;
  }
  await openCodeApp();
});

document.getElementById('openSettingsBtn')?.addEventListener('click', async () => {
  const url = chrome.runtime.getURL('popup/settings.html');
  await chrome.tabs.create({ url });
});

// Initialize
(async () => {
  await loadExtensionSettings();
  applyUiThemeToDocument(document);
  await loadLang();
  document.documentElement.lang = getCurrentLang();
  const versionEl = document.getElementById('popupVersion');
  if (versionEl) versionEl.textContent = `v${chrome.runtime.getManifest().version}`;
  applyStaticTranslations();
  mountSettingsIcons();
  setupPopupHelp();
  setupPopupWelcome({ selectLanguage: applyPopupLangChange });
  await ensurePopupUiModeV2();
  // El popup se destruye al cerrarse. Restauramos el último listado durante
  // la sesión del navegador y refrescamos el origen de datos sin bloquear la UI.
  await restoreSavedListFromSession();
  // Mostrar los entornos no depende de telemetría ni de feature flags. Ambas
  // operaciones pueden requerir red, por lo que se ejecutan sin retrasar la UI.
  const savedOrgs = await refresh();
  await maybeShowPopupWelcome(savedOrgs.length);

  void (async () => {
    await initPosthogClient();
    const ph = getPosthogClient();
    const refreshed = await refreshFeatureFlagsIfStale(ph);
    await loadFeatureControlsFromPosthog(refreshed ? ph : null);
    await setupPopupControls(refreshed ? ph : null);
  })().catch(() => {
    // Los controles remotos son opcionales; el popup debe seguir disponible.
  });
})();

function deriveLabelFromHost(host) {
  try {
    const sub = String(host || '').split('.')[0] || '';
    if (sub.includes('--')) {
      const sandbox = sub.split('--')[1] || '';
      const clean = sandbox.split('-')[0];
      return (clean || sandbox).toUpperCase();
    }
    return 'PROD';
  } catch {
    return 'ORG';
  }
}
