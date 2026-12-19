import {
  DEFAULT_LOGI_LANGUAGE,
  formatLogiLanguageLabel,
  LOGI_LANGUAGES,
  normalizeLogiLanguage
} from '../../shared/logi/logiLanguages.js';
import {
  LOGI_PROVIDER_DEFINITIONS,
  originPatternForLogiProvider
} from '../../shared/logi/logiProviderRegistry.js';
import { mapLogiErrorToI18nKey } from '../../shared/logi/logiErrors.js';
import { confirmSfocAction } from '../../code/ui/sfocModal.js';
import { buildLogiProviderViewModel, providerIdFor, PROVIDER_ORDER } from './logiSettingsModel.js';
import { LOGI_PROVIDER_ICONS, mountSettingsIcons } from '../settingsIcons.js';

/**
 * Settings > Logi.
 *
 * Layout: one row per way of powering Logi (Free + each provider). The row of the
 * selected option expands its configuration RIGHT BELOW it; the others stay
 * collapsed. Nothing here renders unless the extension reports the user as entitled
 * (the tab itself stays hidden otherwise, see settings.js).
 */

function send(type, payload = {}) {
  return chrome.runtime.sendMessage({ type, ...payload });
}

function t(key, values) {
  const raw = typeof window.__settingsT === 'function' ? window.__settingsT(key) : key;
  if (!values) return raw;
  return String(raw).replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
}

/** User-facing text for a failed response/exception; never shows a raw code. */
function failureText(response, fallbackKey) {
  const code = response?.errorKey || (response?.reason || response?.error ? mapLogiErrorToI18nKey(response.reason || response.error) : '');
  return code && code !== 'logi.error.generic' ? t(code) : t(fallbackKey);
}

/** @type {Array<{id: string, provider: string, name: string, baseUrl?: string, model?: string, models?: string[], authType?: string, customHeaderName?: string, modelsEndpoint?: string, configured: boolean, keySuffix?: string}>} */
let savedProviders = [];
/** Provider the user is configuring (expanded row). `null` = Free. */
let expandedType = null;
/** Provider id currently used by Logi (from the background). */
let activeProviderId = null;
/** Providers whose connection test passed in this session. */
const verifiedProviders = new Set();
/** Draft form values kept while the list re-renders. */
const drafts = new Map();
let lastConfig = {};

function providerLabelFor(type) {
  return t(`settings.logi.providerName.${type}`) || LOGI_PROVIDER_DEFINITIONS[type]?.label || type;
}

function setRowStatus(row, text, tone = '') {
  const el = row?.querySelector('.settings-logi-row-status');
  if (!el) return;
  el.textContent = text || '';
  el.dataset.tone = tone;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function field(labelText, control, hint) {
  const wrap = el('div', 'settings-logi-field');
  const label = el('label', 'settings-label', labelText);
  if (control.id) label.htmlFor = control.id;
  wrap.append(label, control);
  if (hint) wrap.append(el('p', 'settings-hint settings-hint--nomargin', hint));
  return wrap;
}

function badge(kind) {
  return el('span', `settings-logi-badge settings-logi-badge--${kind}`, t(`settings.logi.badge.${kind}`));
}

const MODEL_OTHER = '__other__';

/**
 * Model dropdown. `control.value` is always the chosen model id (also when typed under
 * "Other…"), and `control` dispatches 'input' on every change.
 * @param {{ id: string, models: string[], value: string, placeholder: string, otherLabel: string, typeLabel: string }} opts
 */
function createModelPicker(opts) {
  const wrap = el('div', 'settings-logi-model-picker');
  const select = el('select', 'settings-logi-select');
  select.id = opts.id;
  const typed = el('input', 'settings-text settings-logi-input');
  typed.type = 'text';
  typed.spellcheck = false;
  typed.autocomplete = 'off';
  typed.setAttribute('aria-label', opts.typeLabel);
  typed.placeholder = opts.typeLabel;
  wrap.append(select, typed);

  let models = [...new Set((opts.models || []).map((m) => String(m)).filter(Boolean))];
  let current = String(opts.value || '');
  // Public control: behaves like the text field the panel was written against.
  const control = {
    get value() { return current; },
    set value(next) { current = String(next ?? ''); render(); },
    addEventListener: (...args) => wrap.addEventListener(...args)
  };
  const emit = () => wrap.dispatchEvent(new Event('input', { bubbles: true }));

  function render() {
    const known = models.includes(current);
    // A saved model missing from the list stays selectable instead of silently disappearing.
    const options = current && !known && !models.length ? [current] : models;
    select.replaceChildren();
    const placeholder = el('option', '', opts.placeholder);
    placeholder.value = '';
    select.append(placeholder);
    for (const id of options) {
      const option = el('option', '', id);
      option.value = id;
      select.append(option);
    }
    const other = el('option', '', opts.otherLabel);
    other.value = MODEL_OTHER;
    select.append(other);
    const useOther = Boolean(current) && !options.includes(current);
    select.value = useOther ? MODEL_OTHER : (current || '');
    typed.hidden = select.value !== MODEL_OTHER;
    typed.value = useOther ? current : '';
  }

  select.addEventListener('change', () => {
    if (select.value === MODEL_OTHER) {
      typed.hidden = false;
      typed.focus();
      current = typed.value.trim();
    } else {
      typed.hidden = true;
      current = select.value;
    }
    emit();
  });
  typed.addEventListener('input', () => { current = typed.value.trim(); emit(); });

  // Paint once now: the saved list and the saved model must be visible without any user action.
  render();

  return {
    element: wrap,
    control,
    setModels(next) {
      models = [...new Set((next || []).map((m) => String(m)).filter(Boolean))];
      // After loading the list, keep the saved model if it is there; else leave the choice empty.
      render();
    }
  };
}

/** Builds the expandable configuration form for one provider. */
function buildProviderForm(type) {
  const definition = LOGI_PROVIDER_DEFINITIONS[type];
  const id = providerIdFor(type);
  const current = savedProviders.find((item) => item.id === id);
  const draft = drafts.get(type) || {};
  const label = providerLabelFor(type);
  const isCompatible = type === 'openai-compatible';

  const form = el('div', 'settings-logi-form');
  form.id = `settingsLogiForm-${type}`;
  form.append(el('p', 'settings-hint settings-hint--nomargin', t(`settings.logi.help.${type}`)));

  const baseUrl = el('input', 'settings-text settings-logi-input');
  baseUrl.type = 'url';
  baseUrl.id = `settingsLogiBase-${type}`;
  baseUrl.spellcheck = false;
  baseUrl.value = draft.baseUrl ?? current?.baseUrl ?? definition.defaultBaseUrl ?? '';
  baseUrl.placeholder = definition.defaultBaseUrl || 'https://';
  form.append(field(t('settings.logi.baseUrlLabel', { provider: label }), baseUrl));

  const originNotice = el('p', 'settings-hint settings-hint--nomargin settings-logi-origin');
  originNotice.setAttribute('aria-live', 'polite');
  form.append(originNotice);
  const refreshOrigin = async () => {
    const origin = originPatternForLogiProvider(baseUrl.value);
    if (!baseUrl.value.trim()) { originNotice.textContent = ''; return; }
    if (!origin) { originNotice.textContent = t('settings.logi.originInvalid'); originNotice.dataset.tone = 'error'; return; }
    let granted = false;
    try { granted = await chrome.permissions.contains({ origins: [origin] }); } catch { /* ignore */ }
    const host = origin.replace(/\/\*$/, '');
    originNotice.dataset.tone = '';
    originNotice.textContent = granted ? t('settings.logi.originGranted', { origin: host }) : t('settings.logi.originNotice', { origin: host });
  };

  let authSelect = null;
  let headerInput = null;
  let endpointInput = null;
  if (isCompatible) {
    authSelect = el('select', 'settings-logi-select');
    authSelect.id = `settingsLogiAuth-${type}`;
    for (const value of definition.authTypes) {
      const option = el('option', '', t(`settings.logi.authType.${value}`));
      option.value = value;
      authSelect.append(option);
    }
    authSelect.value = draft.authType ?? current?.authType ?? 'bearer';
    form.append(field(t('settings.logi.authType'), authSelect));

    headerInput = el('input', 'settings-text settings-logi-input');
    headerInput.id = `settingsLogiHeader-${type}`;
    headerInput.placeholder = t('settings.logi.customHeaderPlaceholder');
    headerInput.value = draft.customHeaderName ?? current?.customHeaderName ?? '';
    const headerField = field(t('settings.logi.customHeaderName'), headerInput);
    form.append(headerField);

    endpointInput = el('input', 'settings-text settings-logi-input');
    endpointInput.id = `settingsLogiEndpoint-${type}`;
    endpointInput.type = 'url';
    endpointInput.spellcheck = false;
    endpointInput.value = draft.modelsEndpoint ?? current?.modelsEndpoint ?? '';
    form.append(field(t('settings.logi.modelsEndpoint'), endpointInput, t('settings.logi.modelsEndpointHint')));

    const syncAuth = () => {
      headerField.hidden = authSelect.value !== 'custom';
    };
    authSelect.addEventListener('change', syncAuth);
    syncAuth();
  }

  const keyInput = el('input', 'settings-text settings-logi-input');
  keyInput.type = 'password';
  keyInput.id = `settingsLogiKey-${type}`;
  keyInput.autocomplete = 'off';
  keyInput.spellcheck = false;
  keyInput.placeholder = current?.configured
    ? t('settings.logi.keyLeaveBlank')
    : (t(`settings.logi.apiKeyPlaceholder.${type}`) || t('settings.logi.providerApiKey'));
  const keyHint = current?.configured && current.keySuffix
    ? t('settings.logi.keySaved', { suffix: current.keySuffix })
    : '';
  const keyField = field(t('settings.logi.apiKeyLabel', { provider: label }), keyInput, keyHint);
  form.append(keyField);
  if (authSelect) {
    const syncKey = () => { keyField.hidden = authSelect.value === 'none'; };
    authSelect.addEventListener('change', syncKey);
    syncKey();
  }

  // A real dropdown with the loaded models (a <datalist> only filters by what is typed, so it hid
  // them), plus "Other…" for servers that do not list models. Same `.value` / 'input' interface
  // as a text field, so the rest of the panel is unchanged.
  const modelPicker = createModelPicker({
    id: `settingsLogiModel-${type}`,
    models: current?.models || [],
    value: draft.model ?? current?.model ?? '',
    placeholder: t('settings.logi.providerModelRequired'),
    otherLabel: t('settings.logi.modelOther'),
    typeLabel: t('settings.logi.modelManual')
  });
  const modelInput = modelPicker.control;
  const fillModels = (models) => modelPicker.setModels(models);
  form.append(field(t('settings.logi.providerModel'), modelPicker.element, t('settings.logi.modelManualHint')));

  const actions = el('div', 'settings-logi-actions');
  const saveBtn = el('button', 'settings-secondary settings-primary-action', t('settings.logi.providerSave'));
  const testBtn = el('button', 'settings-secondary', t('settings.logi.providerTest'));
  const modelsBtn = el('button', 'settings-secondary', t('settings.logi.providerLoadModels'));
  const useBtn = el('button', 'settings-secondary', t('settings.logi.useNow'));
  const deleteBtn = el('button', 'settings-secondary settings-logi-danger', t('settings.logi.deleteKey'));
  for (const b of [saveBtn, testBtn, modelsBtn, useBtn, deleteBtn]) b.type = 'button';
  const link = el('a', 'settings-logi-link', t('settings.logi.providerGetKey'));
  link.target = '_blank';
  link.rel = 'noreferrer noopener';
  link.href = definition.keyUrl || '#';
  link.hidden = !definition.keyUrl;
  actions.append(saveBtn, testBtn, modelsBtn, useBtn, deleteBtn, link);
  form.append(actions);

  const confirmBar = el('div', 'settings-logi-confirm');
  confirmBar.hidden = true;
  const confirmText = el('p', 'settings-hint settings-hint--nomargin', t('settings.logi.deleteKeyConfirm', { provider: label }));
  const confirmYes = el('button', 'settings-secondary settings-logi-danger', t('settings.logi.confirmDelete'));
  const confirmNo = el('button', 'settings-secondary', t('settings.logi.cancel'));
  confirmYes.type = 'button';
  confirmNo.type = 'button';
  confirmBar.append(confirmText, confirmYes, confirmNo);
  form.append(confirmBar);

  const state = () => {
    const configured = Boolean(current?.configured || current?.authType === 'none');
    const isActive = activeProviderId === id;
    const hasPersistedModel = Boolean(String(current?.model || '').trim());
    testBtn.disabled = !configured || !hasPersistedModel;
    modelsBtn.disabled = !configured;
    deleteBtn.hidden = !current;
    useBtn.hidden = isActive;
    // A draft model is deliberately not enough: save it before activating the provider.
    useBtn.disabled = !configured || !hasPersistedModel;
    useBtn.title = '';
  };
  state();

  const rowOf = () => form.closest('.settings-logi-mode');
  const status = (text, tone) => setRowStatus(rowOf(), text, tone);
  const rememberDraft = () => drafts.set(type, {
    baseUrl: baseUrl.value, model: modelInput.value,
    authType: authSelect?.value, customHeaderName: headerInput?.value, modelsEndpoint: endpointInput?.value
  });
  for (const input of [baseUrl, modelInput, authSelect, headerInput, endpointInput]) input?.addEventListener('input', rememberDraft);
  modelInput.addEventListener('input', state);
  baseUrl.addEventListener('input', () => {
    // A catalogue/model belongs to one endpoint. Do not silently carry it to another host.
    try {
      if (current?.baseUrl && new URL(current.baseUrl).href.replace(/\/+$/, '') !== new URL(baseUrl.value).href.replace(/\/+$/, '')) {
        modelInput.value = '';
        fillModels([]);
        verifiedProviders.delete(id);
        rememberDraft();
        state();
      }
    } catch { /* the normal URL validation below owns invalid drafts */ }
    void refreshOrigin();
  });
  void refreshOrigin();

  const reload = async () => { await loadSavedProviders(); renderModes(); };

  saveBtn.addEventListener('click', async () => {
    const origin = originPatternForLogiProvider(baseUrl.value);
    if (!origin) { status(t('settings.logi.originInvalid'), 'error'); return; }
    const authType = authSelect?.value || definition.authTypes[0];
    if (authType === 'custom' && !headerInput?.value.trim()) { status(t('settings.logi.customHeaderRequired'), 'error'); return; }
    if (!current?.configured && authType !== 'none' && !keyInput.value.trim()) { status(t('settings.logi.keyRequired'), 'error'); return; }
    // Chrome only shows the permission prompt for a direct user gesture, so it must be
    // requested here (not from the service worker) and only for this exact origin.
    let granted = false;
    try { granted = await chrome.permissions.request({ origins: [origin] }); } catch { granted = false; }
    if (!granted) { status(t('settings.logi.originDenied'), 'error'); return; }
    status(t('settings.logi.saving'));
    const response = await send('logi:saveProvider', {
      providerConfig: {
        id, provider: type, name: label, baseUrl: baseUrl.value.trim(), apiKey: keyInput.value,
        model: modelInput.value.trim(), authType,
        ...(headerInput ? { customHeaderName: headerInput.value.trim() } : {}),
        ...(endpointInput ? { modelsEndpoint: endpointInput.value.trim() } : {})
      }
    }).catch(() => null);
    if (response?.ok) {
      keyInput.value = '';
      if (response.providerCleared) activeProviderId = null;
      verifiedProviders.delete(id);
      drafts.delete(type);
      await reload();
      setRowStatus(
        document.querySelector(`.settings-logi-mode[data-type="${type}"]`),
        response.provider?.model
          ? t('settings.logi.saved.provider', { provider: label })
          : t('settings.logi.statusNeedsModel'),
        'ok'
      );
    } else {
      status(t('settings.logi.saveProviderFailed', { detail: failureText(response, 'logi.error.generic') }), 'error');
    }
  });

  testBtn.addEventListener('click', async () => {
    if (!current?.model) { status(t('settings.logi.testNeedsModel'), 'error'); return; }
    status(t('settings.logi.testing'));
    const response = await send('logi:testProvider', { providerId: id }).catch(() => null);
    if (response?.ok) {
      verifiedProviders.add(id);
      state();
      const text = response.usageReported === false
        ? t('settings.logi.testOkNoUsage', { model: response.model || modelInput.value })
        : t('settings.logi.testOk', { model: response.model || modelInput.value, latency: response.latencyMs ?? '—' });
      status(text, 'ok');
      renderModes();
    } else {
      verifiedProviders.delete(id);
      state();
      status(t('settings.logi.testFailed', { detail: failureText(response, 'logi.error.generic') }), 'error');
    }
  });

  modelsBtn.addEventListener('click', async () => {
    status(t('settings.logi.providerLoadingModels'));
    const response = await send('logi:listModels', { providerId: id, force: true }).catch(() => null);
    if (response?.ok && Array.isArray(response.models)) {
      fillModels(response.models);
      status(t('settings.logi.modelsCount', { count: response.models.length }), 'ok');
    } else {
      status(failureText(response, 'settings.logi.providerModelsFailed'), 'error');
    }
  });

  useBtn.addEventListener('click', async () => {
    status(t('settings.logi.activating'));
    const response = await send('aiAdvisor:saveSettings', { logiMode: 'byok', logiProviderId: id }).catch(() => null);
    if (response?.ok) {
      applyLogiConfig(response.config || lastConfig);
      setRowStatus(document.querySelector(`.settings-logi-mode[data-type="${type}"]`), t('settings.logi.usingNow', { provider: label }), 'ok');
    } else {
      status(t('settings.logi.activateFailed', { detail: failureText(response, 'logi.error.generic') }), 'error');
    }
  });

  deleteBtn.addEventListener('click', () => { confirmBar.hidden = false; confirmYes.focus(); });
  confirmNo.addEventListener('click', () => { confirmBar.hidden = true; deleteBtn.focus(); });
  confirmYes.addEventListener('click', async () => {
    const response = await send('logi:deleteProvider', { providerId: id }).catch(() => null);
    if (response?.ok) {
      verifiedProviders.delete(id);
      drafts.delete(type);
      if (activeProviderId === id) activeProviderId = null;
      await reload();
      setRowStatus(document.querySelector(`.settings-logi-mode[data-type="${type}"]`), t('settings.logi.deleted'), 'ok');
    } else {
      confirmBar.hidden = true;
      status(failureText(response, 'logi.error.generic'), 'error');
    }
  });

  return form;
}

/** Re-renders every option row; the expanded one shows its form directly below it. */
function renderModes() {
  const wrap = document.getElementById('settingsLogiModes');
  if (!wrap) return;
  const focusedId = document.activeElement?.id || '';
  wrap.replaceChildren();

  const rows = [{ type: null }, ...PROVIDER_ORDER.map((type) => ({ type }))];
  for (const { type } of rows) {
    const view = buildLogiProviderViewModel({
      type, savedProviders, activeProviderId, expandedType, verified: verifiedProviders,
      providerLabel: type ? providerLabelFor(type) : ''
    });
    const row = el('div', 'settings-logi-mode');
    row.dataset.type = type || 'free';
    row.dataset.expanded = String(view.expanded);
    row.dataset.active = String(view.active);

    const header = el('label', 'settings-logi-mode-card');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'settingsLogiMode';
    radio.value = type || 'free';
    radio.checked = view.expanded;
    radio.setAttribute('aria-expanded', String(view.expanded));
    if (type) radio.setAttribute('aria-controls', `settingsLogiForm-${type}`);
    const title = el('span', 'settings-logi-mode-title', type ? providerLabelFor(type) : t('settings.logi.modeFree'));
    title.dataset.settingsIcon = LOGI_PROVIDER_ICONS[type || 'free'] || 'api';
    const desc = el('span', 'settings-logi-mode-desc', type ? t('settings.logi.providerOwnKey') : t('settings.logi.modeFreeDesc'));
    const state = el('span', 'settings-logi-mode-state');
    state.append(badge(view.badge));
    header.append(radio, title, state, desc);
    row.append(header);

    const statusLine = el('p', 'settings-logi-row-status');
    statusLine.setAttribute('role', 'status');
    statusLine.textContent = view.detailKey ? t(view.detailKey, view.detailValues) : '';
    statusLine.hidden = !view.expanded;
    row.append(statusLine);

    if (view.expanded) {
      if (type) row.append(buildProviderForm(type));
      else row.append(el('p', 'settings-hint settings-hint--nomargin settings-logi-free', t('settings.logi.freeDetail')));
    }

    radio.addEventListener('change', () => {
      expandedType = type;
      renderModes();
      if (!type) void switchToFree();
      // Provider rows only expand here. Activation is an explicit "Use in Logi" action.
    });
    wrap.append(row);
  }
  mountSettingsIcons(wrap);
  if (focusedId) document.getElementById(focusedId)?.focus?.();
}

/** Turns on an already-configured provider. */
async function activateProvider(type) {
  const id = providerIdFor(type);
  const row = () => document.querySelector(`.settings-logi-mode[data-type="${type}"]`);
  setRowStatus(row(), t('settings.logi.activating'));
  const response = await send('aiAdvisor:saveSettings', { logiMode: 'byok', logiProviderId: id }).catch(() => null);
  if (response?.ok) {
    activeProviderId = id;
    lastConfig = response.config || lastConfig;
    renderModes();
    setRowStatus(row(), t('settings.logi.usingNow', { provider: providerLabelFor(type) }), 'ok');
  } else {
    setRowStatus(row(), t('settings.logi.activateFailed', { detail: failureText(response, 'logi.error.generic') }), 'error');
  }
}

/** Free needs no setup, so choosing it takes effect immediately. */
async function switchToFree() {
  const response = await send('aiAdvisor:saveSettings', { logiMode: 'free', logiProviderId: null }).catch(() => null);
  if (response?.ok) {
    activeProviderId = null;
    renderModes();
    setRowStatus(document.querySelector('.settings-logi-mode[data-type="free"]'), t('settings.logi.backToFree'), 'ok');
  } else {
    setRowStatus(document.querySelector('.settings-logi-mode[data-type="free"]'), t('settings.logi.saveSelectionFailed'), 'error');
  }
}

async function loadSavedProviders() {
  try {
    const response = await send('logi:getSettings');
    if (response?.ok && Array.isArray(response.providers)) savedProviders = response.providers;
  } catch { /* keep the previous list */ }
}

function renderLanguageSelect(config) {
  const sel = document.getElementById('settingsLogiLanguage');
  if (!sel) return;
  const current = normalizeLogiLanguage(config.userSettings?.logiLanguage || config.logiLanguage || DEFAULT_LOGI_LANGUAGE);
  sel.replaceChildren(...LOGI_LANGUAGES.map((lang) => {
    const option = document.createElement('option');
    option.value = lang.code;
    option.textContent = formatLogiLanguageLabel(lang);
    option.selected = lang.code === current;
    return option;
  }));
}

function usagePercent(used, max) {
  const m = Math.max(0, Number(max) || 0);
  if (m <= 0) return 0;
  return Math.min(100, Math.round((Math.max(0, Number(used) || 0) / m) * 100));
}

function renderUsageBars(usageRes) {
  const section = document.getElementById('settingsLogiUsage');
  const list = document.getElementById('settingsLogiUsageList');
  if (!section || !list) return;
  const max = usageRes?.max || {};
  const usage = usageRes?.usage || {};
  const rows = [
    { key: 'today', label: t('settings.logi.usageDay'), used: Number(usage.chatsToday) || 0, max: Number(max.today) || 0 },
    { key: 'month', label: t('settings.logi.usageMonth'), used: Number(usage.chatsMonth) || 0, max: Number(max.month) || 0 },
    { key: 'user', label: t('settings.logi.usageUser'), used: Number(usage.chatsTotal) || 0, max: Number(max.user) || 0 }
  ].filter((row) => row.max > 0);
  if (!rows.length) { section.hidden = true; list.replaceChildren(); return; }
  section.hidden = false;
  list.replaceChildren(...rows.map((row) => {
    const pct = usagePercent(row.used, row.max);
    const wrapRow = el('div', 'settings-logi-usage-row');
    wrapRow.dataset.usage = row.key;
    const meta = el('div', 'settings-logi-usage-meta');
    meta.append(el('span', '', `${row.label}: ${row.used} / ${row.max}`), el('span', 'settings-logi-usage-pct', `${pct}%`));
    const track = el('div', 'settings-logi-usage-track');
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '100');
    track.setAttribute('aria-valuenow', String(pct));
    track.setAttribute('aria-label', row.label);
    const fill = el('div', `settings-logi-usage-fill${pct >= 100 ? ' settings-logi-usage-fill--full' : pct >= 80 ? ' settings-logi-usage-fill--warn' : ''}`);
    fill.style.width = `${pct}%`;
    track.append(fill);
    wrapRow.append(meta, track);
    return wrapRow;
  }));
}

async function refreshLogiUsageBars() {
  try {
    const res = await send('aiAdvisor:checkUsageLimits');
    renderUsageBars(res?.usage && res?.max ? res : null);
  } catch { renderUsageBars(null); }
}

/** @param {Record<string, any>} config */
function applyLogiConfig(config) {
  const section = document.getElementById('settingsLogi');
  if (!section) return;
  lastConfig = config || {};
  const visible = config?.showLogiSettings === true && config?.enabled === true;
  document.dispatchEvent(new CustomEvent('sfoc:settings-logi-availability', {
    detail: { visible, canRevokeAccess: config?.enabled === true && config?.operational === true }
  }));
  if (!visible) {
    const usageSection = document.getElementById('settingsLogiUsage');
    if (usageSection) usageSection.hidden = true;
    return;
  }
  activeProviderId = config.userSettings?.logiProviderId || null;
  const staleCheck = activeProviderId;
  // Open the row in use the first time; afterwards keep what the user is looking at.
  if (expandedType === undefined || (expandedType === null && activeProviderId && !section.dataset.touched)) {
    expandedType = PROVIDER_ORDER.find((type) => providerIdFor(type) === activeProviderId) || null;
  }
  renderLanguageSelect(config);
  void loadSavedProviders().then(async () => {
    const stale = staleCheck && !savedProviders.some((item) =>
      item.id === staleCheck && (item.configured || item.authType === 'none') && String(item.model || '').trim()
    );
    if (stale) {
      // Leftover from an earlier version that saved the selection before a key existed.
      activeProviderId = null;
      expandedType = null;
      await send('aiAdvisor:saveSettings', { logiMode: 'free', logiProviderId: null }).catch(() => null);
    }
    renderModes();
  });
  void refreshLogiUsageBars();
}

export async function refreshLogiSettingsPanel() {
  try {
    // The shared 15-minute entitlement cache keeps this cheap; chat/usage only read it.
    await send('aiAdvisor:bootstrap', { force: true });
    const res = await send('aiAdvisor:getConfig');
    if (res?.ok && res.config) {
      applyLogiConfig(res.config);
    } else {
      document.dispatchEvent(new CustomEvent('sfoc:settings-logi-availability', {
        detail: {
          visible: false,
          canRequestAccess: res?.reason === 'LOGI_NOT_ENTITLED',
          canRevokeAccess: res?.reason === 'TELEMETRY_REQUIRED'
        }
      }));
    }
  } catch { /* the tab simply stays hidden */ }
}

export function mountLogiSettingsPanel(translateFn) {
  window.__settingsT = translateFn;
  const section = document.getElementById('settingsLogi');
  section?.addEventListener('change', () => { section.dataset.touched = '1'; }, { once: true });
  void refreshLogiSettingsPanel();
  const clearHistory = document.getElementById('settingsLogiClearHistory');
  const historyStatus = document.getElementById('settingsLogiHistoryStatus');
  let clearHistoryPending = false;
  clearHistory?.addEventListener('click', async () => {
    if (clearHistoryPending) return;
    clearHistoryPending = true;
    try {
      const label = t('settings.logi.clearHistory');
      if (!await confirmSfocAction({
        title: label,
        description: t('settings.logi.clearHistoryPrompt'),
        confirmLabel: label,
        variant: 'destructive'
      })) return;
      clearHistory.disabled = true;
      const result = await send('logi:clearConversations').catch(() => null);
      if (historyStatus) historyStatus.textContent = t(result?.ok ? 'settings.logi.historyCleared' : 'settings.logi.clearHistoryFailed');
    } finally {
      clearHistoryPending = false;
      clearHistory.disabled = false;
    }
  });

  document.getElementById('settingsLogiSave')?.addEventListener('click', async () => {
    const status = document.getElementById('settingsLogiStatus');
    const langSel = document.getElementById('settingsLogiLanguage');
    try {
      const res = await send('aiAdvisor:saveSettings', { logiLanguage: normalizeLogiLanguage(langSel?.value || DEFAULT_LOGI_LANGUAGE) });
      if (status) status.textContent = res?.ok ? t('settings.logi.languageSaved') : t('settings.logi.saveFailed');
      if (res?.ok && res.config) lastConfig = res.config;
    } catch {
      if (status) status.textContent = t('settings.logi.saveFailed');
    }
  });
}
