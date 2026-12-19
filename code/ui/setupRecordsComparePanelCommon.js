/**
 * Panel compartido para comparar registros de Custom Settings / Custom Metadata entre dos orgs.
 */
import { state } from '../core/state.js';
import { bg } from '../core/bridge.js';
import { t } from '../../shared/i18n.js';
import { showToast, showToastWithSpinner, dismissSpinnerToast } from './toast.js';
import { showStateCard, unauthorizedOptions } from './stateCard.js';
import { getSelectedArtifactType } from './artifactTypeUi.js';
import { buildOrgPicklistLabel } from '../../shared/orgPrefs.js';
import { handleToolError, handleToolResponseFailure } from '../../shared/reportToolError.js';
import {
  mergeRecordRows,
  filterMergedRows,
  normalizeFieldValue
} from '../../shared/setupRecordsCompareCore.js';

/**
 * @typedef {{
 *   artifactType: string,
 *   listTypesType: string,
 *   fetchRecordsType: string,
 *   typeSelectId: string,
 *   typeFilterId: string,
 *   refreshBtnId: string,
 *   changeTypeBtnId: string,
 *   statusId: string,
 *   tableMountId: string,
 *   diffOnlyId: string,
 *   i18nPrefix: string
 * }} SetupRecordsCompareConfig
 */

/** @type {Map<string, ReturnType<typeof mergeRecordRows>>} */
const mergedByConfig = new Map();

/** @type {Map<string, { fieldNames: string[], alignment: string, truncatedLeft: boolean, truncatedRight: boolean }>} */
const metaByConfig = new Map();

/** @type {Map<string, Array<{ apiName: string, label: string }>>} */
const typesCacheByConfig = new Map();

/**
 * @param {SetupRecordsCompareConfig} config
 */
function i18nKey(config, suffix) {
  return `${config.i18nPrefix}.${suffix}`;
}

function getOrgLabel(orgId) {
  const org = (state.orgsList || []).find((o) => o.id === orgId);
  if (!org) return String(orgId || '');
  try {
    return buildOrgPicklistLabel(org);
  } catch {
    return org.label || org.displayName || String(org.id || '');
  }
}

function getCompactOrgLabel(orgId) {
  const base = String(getOrgLabel(orgId) || '').trim();
  if (!base) return '';
  const noUser = base.split(' (')[0].trim();
  const noDomain = noUser.split(' - ')[0].trim();
  return noDomain || base;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatCellValue(record, field) {
  if (!record) return '—';
  const v = record[field];
  const n = normalizeFieldValue(v);
  return n === '' ? '—' : n;
}

/**
 * @param {SetupRecordsCompareConfig} config
 */
function getDiffOnly(config) {
  const el = document.getElementById(config.diffOnlyId);
  return el ? !!el.checked : true;
}

/**
 * @param {SetupRecordsCompareConfig} config
 * @param {Array<{ apiName: string, label: string }>} types
 */
function applyTypeFilterToSelect(config) {
  const sel = document.getElementById(config.typeSelectId);
  const filter = document.getElementById(config.typeFilterId)?.value?.trim().toLowerCase() || '';
  if (!sel) return;
  for (const opt of [...sel.options]) {
    if (!opt.value) continue;
    const hay = `${opt.textContent} ${opt.value}`.toLowerCase();
    opt.hidden = !!(filter && !hay.includes(filter));
  }
}

function populateTypeSelect(config, types) {
  const sel = document.getElementById(config.typeSelectId);
  if (!sel) return;
  const prev = sel.value;
  sel.innerHTML = '';
  const ph = document.createElement('option');
  ph.value = '';
  ph.textContent = t(i18nKey(config, 'selectType'));
  sel.appendChild(ph);
  for (const item of types || []) {
    const opt = document.createElement('option');
    opt.value = item.apiName;
    opt.textContent = item.label ? `${item.label} (${item.apiName})` : item.apiName;
    sel.appendChild(opt);
  }
  if (prev && [...sel.options].some((o) => o.value === prev)) {
    sel.value = prev;
  }
  applyTypeFilterToSelect(config);
}

/**
 * Writes the compare status line and marks failures so the UI can tell help from errors.
 * The element used to carry both with no marker, so a failed load looked like a hint.
 */
function setCompareStatus(status, text, kind = '') {
  if (!status) return;
  status.textContent = text;
  if (kind) status.dataset.kind = kind;
  else delete status.dataset.kind;
}

/**
 * @param {SetupRecordsCompareConfig} config
 */
async function loadTypesForLeftOrg(config) {
  const status = document.getElementById(config.statusId);
  if (!state.leftOrgId) {
    populateTypeSelect(config, []);
    setCompareStatus(status, t(i18nKey(config, 'selectLeft')));
    return;
  }

  try {
    const res = await bg({ type: config.listTypesType, orgId: state.leftOrgId });
    if (!res?.ok) {
      populateTypeSelect(config, []);
      const noSession = res?.reason === 'NO_SID';
      const msg = noSession ? t('toast.noSession') : res?.error || t(i18nKey(config, 'typesError'));
      void handleToolResponseFailure(res, { artifact_type: config.artifactType, phase: 'load_types' });
      const host = document.getElementById(config.tableMountId);
      if (host) showStateCard(host, noSession ? unauthorizedOptions(msg) : { kind: 'error', text: msg });
      else setCompareStatus(status, msg, 'error');
      return;
    }
    const types = res.types || [];
    typesCacheByConfig.set(config.artifactType, types);
    populateTypeSelect(config, types);
    setCompareStatus(status, t(i18nKey(config, 'pickTypeAndLoad')));
  } catch (e) {
    void handleToolError(e, { artifact_type: config.artifactType, phase: 'load_types' });
    populateTypeSelect(config, []);
    setCompareStatus(status, String(e?.message || e), 'error');
  }
}

/**
 * @param {SetupRecordsCompareConfig} config
 * @param {boolean} hasResults
 */
function setResultsChromeVisible(config, hasResults) {
  document.getElementById(config.changeTypeBtnId)?.classList.toggle('hidden', !hasResults);
}

/**
 * @param {SetupRecordsCompareConfig} config
 */
function clearComparisonResults(config) {
  mergedByConfig.delete(config.artifactType);
  metaByConfig.delete(config.artifactType);
  const mount = document.getElementById(config.tableMountId);
  if (mount) mount.innerHTML = '';
  setResultsChromeVisible(config, false);
  const status = document.getElementById(config.statusId);
  setCompareStatus(status, t(i18nKey(config, 'pickTypeAndLoad')));
  const sel = document.getElementById(config.typeSelectId);
  sel?.focus();
  document
    .getElementById(config.tableMountId)
    ?.closest('.setup-records-compare-panel-inner')
    ?.querySelector('.setup-records-compare-sticky-head')
    ?.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

/**
 * @param {SetupRecordsCompareConfig} config
 */
function renderTable(config, leftLabel, rightLabel) {
  const mount = document.getElementById(config.tableMountId);
  if (!mount) return;
  const merged = mergedByConfig.get(config.artifactType) || [];
  const meta = metaByConfig.get(config.artifactType);
  const fieldNames = meta?.fieldNames || [];
  const diffOnly = getDiffOnly(config);
  const filtered = filterMergedRows(merged, diffOnly);

  mount.innerHTML = '';

  const toolbar = document.createElement('div');
  toolbar.className = 'setup-records-compare-toolbar';

  const filterInput = document.createElement('input');
  filterInput.type = 'search';
  filterInput.className = 'setup-records-compare-filter';
  filterInput.placeholder = t(i18nKey(config, 'filterRows'));
  filterInput.setAttribute('aria-label', t(i18nKey(config, 'filterRows')));
  toolbar.appendChild(filterInput);
  const scrollHint = document.createElement('p');
  scrollHint.className = 'setup-records-compare-scroll-hint';
  scrollHint.textContent = t(i18nKey(config, 'scrollHint'));
  mount.appendChild(scrollHint);

  if (meta?.truncatedLeft || meta?.truncatedRight) {
    const warn = document.createElement('p');
    warn.className = 'setup-records-compare-truncated';
    warn.textContent = t(i18nKey(config, 'truncatedWarning'));
    mount.appendChild(warn);
  }

  const scroll = document.createElement('div');
  scroll.className = 'setup-records-compare-table-scroll';
  const table = document.createElement('table');
  table.className = 'setup-records-compare-table';
  const thead = document.createElement('thead');
  thead.innerHTML = `<tr>
    <th scope="col">${t(i18nKey(config, 'colKey'))}</th>
    <th scope="col">${t(i18nKey(config, 'colField'))}</th>
    <th scope="col">${t(i18nKey(config, 'colLeft'), { org: escapeHtml(leftLabel) })}</th>
    <th scope="col">${t(i18nKey(config, 'colRight'), { org: escapeHtml(rightLabel) })}</th>
    <th scope="col">${t(i18nKey(config, 'colStatus'))}</th>
  </tr>`;
  table.appendChild(thead);
  const tbody = document.createElement('tbody');
  table.appendChild(tbody);
  scroll.appendChild(table);
  mount.appendChild(scroll);
  mount.appendChild(toolbar);

  function statusLabel(status) {
    if (status === 'match') return t(i18nKey(config, 'statusMatch'));
    if (status === 'diff') return t(i18nKey(config, 'statusDiff'));
    if (status === 'leftOnly') return t(i18nKey(config, 'statusLeftOnly'));
    if (status === 'rightOnly') return t(i18nKey(config, 'statusRightOnly'));
    return status;
  }

  function renderBody(needle) {
    tbody.innerHTML = '';
    const n = String(needle || '')
      .trim()
      .toLowerCase();
    const rows = n
      ? filtered.filter((r) => r.label.toLowerCase().includes(n) || r.key.toLowerCase().includes(n))
      : filtered;

    for (const row of rows) {
      if (row.status === 'match' && !diffOnly) {
        const tr = document.createElement('tr');
        tr.className = 'setup-records-compare-row-match';
        tr.innerHTML = `<td>${escapeHtml(row.label)}</td><td>—</td><td>—</td><td>—</td><td>${escapeHtml(statusLabel('match'))}</td>`;
        tbody.appendChild(tr);
        continue;
      }

      const fieldsToShow =
        row.status === 'leftOnly' || row.status === 'rightOnly'
          ? fieldNames
          : row.diffFields.length
            ? row.diffFields
            : fieldNames;

      let first = true;
      for (const field of fieldsToShow) {
        const tr = document.createElement('tr');
        if (row.status === 'leftOnly') tr.classList.add('setup-records-compare-missing-right');
        if (row.status === 'rightOnly') tr.classList.add('setup-records-compare-missing-left');
        if (row.status === 'diff') tr.classList.add('setup-records-compare-row-diff');

        const tdKey = document.createElement('td');
        tdKey.textContent = first ? row.label : '';
        const tdField = document.createElement('td');
        tdField.textContent = field;
        const tdL = document.createElement('td');
        tdL.textContent = formatCellValue(row.left, field);
        const tdR = document.createElement('td');
        tdR.textContent = formatCellValue(row.right, field);
        const tdS = document.createElement('td');
        tdS.textContent = first ? statusLabel(row.status) : '';
        tr.appendChild(tdKey);
        tr.appendChild(tdField);
        tr.appendChild(tdL);
        tr.appendChild(tdR);
        tr.appendChild(tdS);
        tbody.appendChild(tr);
        first = false;
      }
    }

    if (!rows.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 5;
      td.className = 'setup-records-compare-empty-cell';
      td.textContent = diffOnly ? t(i18nKey(config, 'noDiffs')) : t(i18nKey(config, 'noRows'));
      tr.appendChild(td);
      tbody.appendChild(tr);
    }
  }

  filterInput.addEventListener('input', () => renderBody(filterInput.value));
  renderBody('');
  setResultsChromeVisible(config, true);
}

/**
 * @param {SetupRecordsCompareConfig} config
 */
async function logComparison(config, typeApiName, rowCount, diffCount) {
  try {
    await bg({
      type: 'usage:log',
      entry: {
        kind: 'codeComparison',
        action: 'setupRecordsCompare',
        artifactType: config.artifactType,
        descriptor: {
          typeApiName: typeApiName || '',
          rows_total: rowCount ?? 0,
          rows_diff: diffCount ?? 0
        },
        leftOrgId: state.leftOrgId,
        rightOrgId: state.rightOrgId,
        comparisonUrl: typeof window !== 'undefined' ? window.location.href : '',
        leftFilesCount: 0,
        rightFilesCount: 0
      }
    });
  } catch {
    /* ignore */
  }
}

/**
 * @param {SetupRecordsCompareConfig} config
 */
export async function runSetupRecordsComparisonForLogi(config, { canProceed }) {
  const orgIds = [state.leftOrgId, state.rightOrgId];
  const type = document.getElementById(config.typeSelectId)?.value;
  if (!type || orgIds.some((id) => !id)) return { ok: false, reason: 'SELECT_ORGS_AND_METADATA_TYPE' };
  if (!await canProceed(orgIds) || orgIds[0] !== state.leftOrgId || orgIds[1] !== state.rightOrgId ||
      type !== document.getElementById(config.typeSelectId)?.value) return { ok: false, reason: 'CONTEXT_CHANGED' };
  return await runLoad(config) || { ok: false, reason: 'COMPARISON_FAILED' };
}

async function runLoad(config) {
  const status = document.getElementById(config.statusId);
  const typeSel = document.getElementById(config.typeSelectId);
  const typeApiName = typeSel?.value?.trim() || '';

  if (!state.leftOrgId) {
    setCompareStatus(status, t(i18nKey(config, 'selectLeft')));
    return;
  }
  if (!state.rightOrgId) {
    setCompareStatus(status, t(i18nKey(config, 'selectRight')));
    return;
  }
  if (!typeApiName) {
    setCompareStatus(status, t(i18nKey(config, 'selectType')));
    showToast(t(i18nKey(config, 'selectType')), 'warn');
    return;
  }

  showToastWithSpinner(t(i18nKey(config, 'loading')));
  setCompareStatus(status, t(i18nKey(config, 'loading')));

  try {
    const [leftRes, rightRes] = await Promise.all([
      bg({ type: config.fetchRecordsType, orgId: state.leftOrgId, typeApiName }),
      bg({ type: config.fetchRecordsType, orgId: state.rightOrgId, typeApiName })
    ]);

    if (!leftRes?.ok) {
      const msg =
        leftRes?.reason === 'NO_SID' ? t('toast.noSession') : leftRes?.error || t(i18nKey(config, 'loadError'));
      void handleToolResponseFailure(leftRes, { artifact_type: config.artifactType, phase: 'fetch_records' });
      setCompareStatus(status, msg, 'error');
      showToast(msg, 'error');
      return { ok: false, reason: leftRes?.reason || 'COMPARISON_FAILED' };
    }
    if (!rightRes?.ok) {
      const msg =
        rightRes?.reason === 'NO_SID' ? t('toast.noSession') : rightRes?.error || t(i18nKey(config, 'loadError'));
      void handleToolResponseFailure(rightRes, { artifact_type: config.artifactType, phase: 'fetch_records' });
      setCompareStatus(status, msg, 'error');
      showToast(msg, 'error');
      return { ok: false, reason: rightRes?.reason || 'COMPARISON_FAILED' };
    }

    const fieldNames = leftRes.fieldNames?.length ? leftRes.fieldNames : rightRes.fieldNames || [];
    const alignment = leftRes.alignment || rightRes.alignment || 'name';
    const merged = mergeRecordRows(
      leftRes.records || [],
      rightRes.records || [],
      alignment,
      fieldNames
    );
    mergedByConfig.set(config.artifactType, merged);
    metaByConfig.set(config.artifactType, {
      fieldNames,
      alignment,
      truncatedLeft: !!leftRes.truncated,
      truncatedRight: !!rightRes.truncated
    });

    const diffCount = merged.filter((r) => r.status !== 'match').length;
    await logComparison(config, typeApiName, merged.length, diffCount);

    if (!merged.length) {
      const mount = document.getElementById(config.tableMountId);
      if (mount) mount.innerHTML = '';
      setResultsChromeVisible(config, false);
      setCompareStatus(status, t(i18nKey(config, 'noRecords')));
      return { ok: true, rows: [], total: 0, differences: 0 };
    }

    const leftL = getCompactOrgLabel(state.leftOrgId);
    const rightL = getCompactOrgLabel(state.rightOrgId);
    renderTable(config, leftL, rightL);
    setCompareStatus(
      status,
      t(i18nKey(config, 'loadedSummary'), {
        total: String(merged.length),
        diff: String(diffCount)
      })
    );
    return { ok: true, ...getSetupRecordsCompareLogiState(config), total: merged.length, differences: diffCount };
  } catch (e) {
    void handleToolError(e, { artifact_type: config.artifactType, phase: 'fetch_records' });
    setCompareStatus(status, String(e?.message || e), 'error');
    showToast(String(e?.message || e), 'error');
  } finally {
    dismissSpinnerToast();
  }
}

/**
 * @param {SetupRecordsCompareConfig} config
 */
export function invalidateSetupRecordsComparePanel(config) {
  clearComparisonResults(config);
}

/**
 * @param {SetupRecordsCompareConfig} config
 */
export async function refreshSetupRecordsComparePanel(config) {
  if (getSelectedArtifactType() !== config.artifactType) return;
  const mount = document.getElementById(config.tableMountId);
  const status = document.getElementById(config.statusId);
  // A previous "org not authorised" card must not outlive a change of org or a new authorisation.
  if (mount?.querySelector(':scope > .sfoc-state-card')) { showStateCard(mount, null); mount.replaceChildren(); }

  if (!state.leftOrgId) {
    clearComparisonResults(config);
    populateTypeSelect(config, []);
    setCompareStatus(status, t(i18nKey(config, 'selectLeft')));
    return;
  }
  if (!state.rightOrgId) {
    clearComparisonResults(config);
    setCompareStatus(status, t(i18nKey(config, 'selectRight')));
    return;
  }

  await loadTypesForLeftOrg(config);
}

/**
 * @param {SetupRecordsCompareConfig} config
 */
export function setupSetupRecordsComparePanel(config) {
  document.getElementById(config.refreshBtnId)?.addEventListener('click', () => void runLoad(config));
  document.getElementById(config.changeTypeBtnId)?.addEventListener('click', () => {
    clearComparisonResults(config);
  });
  document.getElementById(config.diffOnlyId)?.addEventListener('change', () => {
    const merged = mergedByConfig.get(config.artifactType);
    if (merged?.length) {
      renderTable(config, getCompactOrgLabel(state.leftOrgId), getCompactOrgLabel(state.rightOrgId));
    }
  });
  document.getElementById(config.typeFilterId)?.addEventListener('input', () => {
    applyTypeFilterToSelect(config);
  });
  document.getElementById(config.typeSelectId)?.addEventListener('change', () => {
    if (mergedByConfig.has(config.artifactType)) {
      clearComparisonResults(config);
    }
  });
}

export const CUSTOM_METADATA_COMPARE_CONFIG = {
  artifactType: 'CustomMetadataCompare',
  listTypesType: 'customMetadataCompare:listTypes',
  fetchRecordsType: 'customMetadataCompare:fetchRecords',
  typeSelectId: 'customMetadataCompareTypeSelect',
  typeFilterId: 'customMetadataCompareTypeFilter',
  refreshBtnId: 'customMetadataCompareRefreshBtn',
  changeTypeBtnId: 'customMetadataCompareChangeTypeBtn',
  statusId: 'customMetadataCompareStatus',
  tableMountId: 'customMetadataCompareTableMount',
  diffOnlyId: 'customMetadataCompareDiffOnly',
  i18nPrefix: 'customMetadataCompare'
};

export const CUSTOM_SETTINGS_COMPARE_CONFIG = {
  artifactType: 'CustomSettingsCompare',
  listTypesType: 'customSettingsCompare:listTypes',
  fetchRecordsType: 'customSettingsCompare:fetchRecords',
  typeSelectId: 'customSettingsCompareTypeSelect',
  typeFilterId: 'customSettingsCompareTypeFilter',
  refreshBtnId: 'customSettingsCompareRefreshBtn',
  changeTypeBtnId: 'customSettingsCompareChangeTypeBtn',
  statusId: 'customSettingsCompareStatus',
  tableMountId: 'customSettingsCompareTableMount',
  diffOnlyId: 'customSettingsCompareDiffOnly',
  i18nPrefix: 'customSettingsCompare'
};

/**
 * Structured state for Logi (no DOM): the record comparison currently loaded for a config.
 * @param {SetupRecordsCompareConfig} config
 * @returns {{
 *   typeApiName: string, alignment: string, truncatedLeft: boolean, truncatedRight: boolean,
 *   rows: Array<{ key: string, label: string, status: string, diffs: Array<{ field: string, left: unknown, right: unknown }> }>
 * } | null}
 */
export function getSetupRecordsCompareLogiState(config) {
  const merged = mergedByConfig.get(config.artifactType);
  if (!merged?.length) return null;
  const meta = metaByConfig.get(config.artifactType);
  const typeApiName = document.getElementById(config.typeSelectId)?.value?.trim() || '';
  const rows = merged
    // Matching records carry no drift: send the differing and one-sided ones only.
    .filter((row) => row.status !== 'match')
    .map((row) => ({
      key: row.key,
      label: row.label,
      status: row.status,
      diffs: (row.diffFields || []).map((field) => ({
        field,
        left: row.left ? row.left[field] : null,
        right: row.right ? row.right[field] : null
      }))
    }));
  return {
    typeApiName,
    alignment: meta?.alignment || '',
    truncatedLeft: !!meta?.truncatedLeft,
    truncatedRight: !!meta?.truncatedRight,
    totalRecords: merged.length,
    rows
  };
}
