import { listLogiOperations } from '../../../shared/logi/logiOperations.js';

/** Local to this browser profile; execution settings are isolated by org. */
export const LOGI_ACCESS_SETTINGS_KEY = 'sfoc_logi_access_settings_v1';
const ORG_FIELDS = ['compare', 'warning', 'red', 'autoWarning', 'autoRed'];
const UI_FIELDS = ['edit', 'navigate'];
let pendingWrite = Promise.resolve();
export const LOGI_ACCESS_PRESETS = Object.freeze(['read', 'edit', 'confirm', 'sandbox']);

const PRESET_ORG = Object.freeze({
  read: { compare: false, warning: false, red: false, autoWarning: false, autoRed: false },
  edit: { compare: false, warning: false, red: false, autoWarning: false, autoRed: false },
  confirm: { compare: true, warning: true, red: true, autoWarning: false, autoRed: false },
  sandbox: { compare: true, warning: true, red: true, autoWarning: true, autoRed: true }
});

/** Preserve custom/legacy combinations; never infer a broader preset. */
export function getLogiAccessPreset(settings, orgId = '') {
  if (!settings?.ui) return 'unavailable';
  const org = settings.orgs?.[orgId] || {};
  for (const preset of LOGI_ACCESS_PRESETS) {
    if (!orgId && (preset === 'confirm' || preset === 'sandbox')) continue;
    const expectedEdit = preset !== 'read';
    if (settings.ui.edit !== expectedEdit || settings.ui.navigate !== true) continue;
    if (ORG_FIELDS.every((field) => Boolean(org[field]) === PRESET_ORG[preset][field])) return preset;
  }
  return 'custom';
}

export function normalizeLogiAccessSettings(value) {
  const source = value && typeof value === 'object' ? value : {};
  const ui = {
    edit: source.ui?.edit === undefined ? true : source.ui.edit === true,
    navigate: source.ui?.navigate === undefined ? true : source.ui.navigate === true
  };
  const orgs = Object.create(null);
  if (source.orgs && typeof source.orgs === 'object' && !Array.isArray(source.orgs)) {
    for (const [id, raw] of Object.entries(source.orgs)) {
      if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id) || !raw || typeof raw !== 'object') continue;
      orgs[id] = Object.fromEntries(ORG_FIELDS.map((field) => [field, raw[field] === true]));
      if (!orgs[id].warning) orgs[id].autoWarning = false;
      if (!orgs[id].red) orgs[id].autoRed = false;
      if (typeof raw.recordSamples === 'boolean') orgs[id].recordSamples = raw.recordSamples;
      if (typeof raw.recordRevision === 'string') orgs[id].recordRevision = raw.recordRevision.slice(0, 40);
    }
  }
  return { ui, orgs };
}

export async function loadLogiAccessSettings() {
  try {
    if (!chrome?.storage?.local) throw new Error('STORAGE_UNAVAILABLE');
    const stored = await chrome.storage.local.get(LOGI_ACCESS_SETTINGS_KEY);
    if (!stored || typeof stored !== 'object') throw new Error('STORAGE_UNAVAILABLE');
    return { ok: true, settings: normalizeLogiAccessSettings(stored?.[LOGI_ACCESS_SETTINGS_KEY]) };
  } catch {
    return { ok: false, settings: { ui: { edit: false, navigate: false }, orgs: {} } };
  }
}

async function updateLogiAccessSettings(mutate) {
  const write = async () => {
    const loaded = await loadLogiAccessSettings();
    if (!loaded.ok) return false;
    const settings = loaded.settings;
    mutate(settings);
    try {
      await chrome.storage.local.set({ [LOGI_ACCESS_SETTINGS_KEY]: normalizeLogiAccessSettings(settings) });
      return true;
    } catch { return false; }
  };
  try {
    // Extension pages share this lock, so concurrent permission changes in
    // different windows cannot overwrite a revocation with an older snapshot.
    if (globalThis.navigator?.locks?.request) return await globalThis.navigator.locks.request(LOGI_ACCESS_SETTINGS_KEY, write);
    const result = pendingWrite.then(write, write);
    pendingWrite = result.then(() => undefined, () => undefined);
    return await result;
  } catch { return false; }
}

/** Fail-closed if storage fails. Only boolean values and known fields are accepted. */
export async function saveLogiAccessSetting({ orgId = '', field, value }) {
  if (typeof value !== 'boolean' || (!UI_FIELDS.includes(field) && !ORG_FIELDS.includes(field))) return false;
  if (ORG_FIELDS.includes(field) && !/^[a-zA-Z0-9_-]{1,80}$/.test(orgId)) return false;
  return updateLogiAccessSettings((settings) => {
    if (UI_FIELDS.includes(field)) settings.ui[field] = value;
    else settings.orgs[orgId] = { ...settings.orgs[orgId], [field]: value };
  });
}

/** One atomic update, scoped to the current org; other org grants are unchanged. */
export async function saveLogiAccessPreset({ orgId = '', preset }) {
  if (!LOGI_ACCESS_PRESETS.includes(preset)) return false;
  if (orgId && !/^[a-zA-Z0-9_-]{1,80}$/.test(orgId)) return false;
  if (!orgId && (preset === 'confirm' || preset === 'sandbox')) return false;
  return updateLogiAccessSettings((settings) => {
    settings.ui = { edit: preset !== 'read', navigate: true };
    if (orgId) settings.orgs[orgId] = {
      ...PRESET_ORG[preset], recordSamples: preset === 'confirm' || preset === 'sandbox', recordRevision: crypto.randomUUID()
    };
  });
}

export function allowsLogiRecordSamples(settings, orgId) {
  const override = settings.orgs[orgId]?.recordSamples;
  if (typeof override === 'boolean') return override;
  const preset = getLogiAccessPreset(settings, orgId);
  return preset === 'confirm' || preset === 'sandbox';
}

export async function saveLogiRecordSamplePolicy(orgId, value) {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(orgId) || typeof value !== 'boolean') return false;
  return updateLogiAccessSettings((settings) => {
    settings.orgs[orgId] = { ...settings.orgs[orgId], recordSamples: value, recordRevision: crypto.randomUUID() };
  });
}

export async function isLogiAccessAllowed(field, orgId = '') {
  const { ok, settings } = await loadLogiAccessSettings();
  if (!ok) return false;
  if (UI_FIELDS.includes(field)) return settings.ui[field] === true;
  return ORG_FIELDS.includes(field) && settings.orgs[orgId]?.[field] === true;
}

/** Advisory snapshot for one model request. The execution paths re-check authorization. */
export async function getLogiTurnAccess({ surfaceId = '', orgId = '', canApply = false } = {}) {
  const { ok, settings } = await loadLogiAccessSettings();
  if (!ok) return { known: false, edit: false, navigate: false, execute: false, compare: false };
  const org = settings.orgs[orgId] || {};
  const risk = surfaceId === 'logi.anonymous-apex' ? 'red' : surfaceId === 'logi.apex-tests' ? 'warning' : '';
  const operations = surfaceId ? listLogiOperations(surfaceId) : [];
  let writable = false;
  if (orgId && (risk || operations.some(({ permission }) => permission !== 'compare'))) {
    try {
      const stored = await chrome.storage.local.get('sfocOrgReadOnlyById');
      writable = !!stored && stored.sfocOrgReadOnlyById?.[orgId] !== true;
    } catch { writable = false; }
  }
  return {
    known: true,
    edit: Boolean(canApply && settings.ui.edit),
    navigate: settings.ui.navigate === true,
    execute: Boolean(risk && orgId && org[risk] === true && writable),
    compare: Boolean(surfaceId && orgId && org.compare === true),
    operations: operations.filter(({ permission }) => org[permission] === true && (permission === 'compare' || writable))
      .map(({ id }) => id)
  };
}
