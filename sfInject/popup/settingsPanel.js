/**
 * Panel de ajustes Salesforce UI Integration (generado desde el registro).
 */
import { SF_INJECT_SHIPPED } from '../lib/registry.js';
import { CACHE_RELOAD_INTEGRATION, CACHE_RELOAD_PERMISSION, hasCacheReloadPermission } from '../lib/cacheReload.js';
import { loadSfInjectSettings, saveSfInjectSettings } from '../lib/settings.js';
import { openQuickLinksSettingsModal } from './quickLinksSettings.js';
import { openSetupCommandPaletteSettingsModal } from './setupCommandPaletteSettings.js';
import { openRecordViewerSettingsModal } from './recordViewerSettings.js';
import { mountSettingsIcons } from '../../popup/settingsIcons.js';

/** Icono por integración; todos existen en el sprite compartido del Workbench. */
const INTEGRATION_ICONS = Object.freeze({
  debugLogOpenViewer: 'file-search',
  debugLogsTableOrder: 'list-tree',
  userTraceFlagsEnhance: 'timeline-event',
  deployStatusInlineDetails: 'rocket',
  deployStatusDetailSourceLinks: 'file-code',
  quickLinks: 'link',
  clearCacheAndReload: 'refresh',
  objectPermissionAnalysis: 'shield-check',
  setupCommandPalette: 'command',
  recordViewer: 'database-search'
});

/**
 * @param {(key: string) => string} translate
 */
export function renderSfInjectSettingsPanel(translate) {
  const container = document.getElementById('settingsSfInjectIntegrations');
  if (!container) return;

  container.replaceChildren();

  for (const item of SF_INJECT_SHIPPED) {
    const row = document.createElement('div');
    row.className = 'settings-sf-inject-integration-row';
    const label = document.createElement('label');
    label.className = 'settings-checkbox-row settings-checkbox-row--nested';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = `settingsSfInject_${item.id}`;
    input.setAttribute('data-sf-inject-integration', item.id);

    const title = document.createElement('span');
    title.className = 'settings-sf-inject-title';
    title.dataset.settingsIcon = INTEGRATION_ICONS[item.id] || 'components';
    const titleText = document.createElement('span');
    titleText.textContent = translate(item.settingsLabelKey);
    title.append(titleText);

    label.append(input, title);
    row.appendChild(label);

    if (item.settingsConfigureLabelKey) {
      const configureBtn = document.createElement('button');
      const configureLabel = translate(item.settingsConfigureLabelKey);
      configureBtn.type = 'button';
      configureBtn.id = `settingsSfInjectConfigure_${item.id}`;
      configureBtn.className = 'settings-sf-inject-configure';
      configureBtn.dataset.settingsIcon = 'settings';
      const configureText = document.createElement('span');
      configureText.textContent = configureLabel;
      configureBtn.append(configureText);
      configureBtn.setAttribute('aria-label', configureLabel);
      configureBtn.title = configureLabel;
      configureBtn.addEventListener('click', () => {
        if (item.id === 'quickLinks') void openQuickLinksSettingsModal(translate);
        if (item.id === 'setupCommandPalette') void openSetupCommandPaletteSettingsModal(translate);
        if (item.id === 'recordViewer') void openRecordViewerSettingsModal(translate);
      });
      row.appendChild(configureBtn);
    }

    container.appendChild(row);

    const hint = document.createElement('p');
    hint.className = 'settings-hint settings-hint--nested';
    hint.textContent = translate(item.settingsHintKey);
    row.appendChild(hint);
  }
  mountSettingsIcons(container);
}

/**
 * @param {(key: string) => string} translate
 */
export function wireSfInjectSettings(translate) {
  renderSfInjectSettingsPanel(translate);

  const enabledCb = document.getElementById('settingsSfInjectEnabled');
  const statusEl = document.getElementById('settingsSfInjectStatus');
  /** @type {HTMLInputElement[]} */
  const integrationCbs = [
    ...document.querySelectorAll('input[data-sf-inject-integration]')
  ];
  const cacheReloadCb = integrationCbs.find((cb) => cb.dataset.sfInjectIntegration === CACHE_RELOAD_INTEGRATION);

  const setStatus = (msg) => {
    if (statusEl) statusEl.textContent = msg || '';
  };

  const collectIntegrations = () => {
    /** @type {Record<string, boolean>} */
    const integrations = {};
    for (const cb of integrationCbs) {
      const id = cb.getAttribute('data-sf-inject-integration');
      if (id) integrations[id] = !!cb.checked;
    }
    return integrations;
  };

  const syncMasterFromChildren = () => {
    if (!enabledCb || !integrationCbs.length) return;
    const onCount = integrationCbs.filter((cb) => cb.checked).length;
    const allOn = onCount === integrationCbs.length;
    const allOff = onCount === 0;
    enabledCb.indeterminate = !allOn && !allOff;
    enabledCb.checked = allOn || (!allOff && onCount > 0);
  };

  const persist = async () => {
    const integrations = collectIntegrations();
    const anyOn = Object.values(integrations).some(Boolean);
    const cfg = await saveSfInjectSettings({
      enabled: anyOn,
      integrations
    });
    setStatus(translate('settings.sfInjectSaved'));
    return cfg;
  };

  const applyConfig = async (cfg) => {
    const cacheReloadAvailable = cfg.enabled && cfg.integrations?.[CACHE_RELOAD_INTEGRATION]
      ? await hasCacheReloadPermission()
      : false;
    for (const cb of integrationCbs) {
      const id = cb.getAttribute('data-sf-inject-integration');
      if (!id) continue;
      const integrationOn = cfg.integrations?.[id] === true;
      cb.checked = cfg.enabled === true && integrationOn && (cb !== cacheReloadCb || cacheReloadAvailable);
    }
    syncMasterFromChildren();
  };

  const persistCacheReloadChoice = async () => {
    if (!cacheReloadCb) return;
    let permissionDenied = false;
    if (cacheReloadCb.checked) {
      const inputs = [enabledCb, ...integrationCbs].filter(Boolean);
      inputs.forEach((input) => { input.disabled = true; });
      try {
        permissionDenied = !await chrome.permissions.request(CACHE_RELOAD_PERMISSION);
      } catch {
        permissionDenied = true;
      } finally {
        inputs.forEach((input) => { input.disabled = false; });
      }
      cacheReloadCb.checked = !permissionDenied;
    }
    syncMasterFromChildren();
    await persist();
    if (permissionDenied) setStatus(translate('settings.sfInjectClearCacheAndReloadPermissionDenied'));
  };

  void loadSfInjectSettings().then(applyConfig);

  enabledCb?.addEventListener('change', () => {
    const on = !!enabledCb.checked;
    enabledCb.indeterminate = false;
    for (const cb of integrationCbs) cb.checked = on;
    if (cacheReloadCb) void persistCacheReloadChoice();
    else void persist();
  });

  for (const cb of integrationCbs) {
    cb.addEventListener('change', () => {
      if (cb === cacheReloadCb) {
        void persistCacheReloadChoice();
        return;
      }
      syncMasterFromChildren();
      void persist();
    });
  }
}
