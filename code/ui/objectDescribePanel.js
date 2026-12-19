import { runPanelRead } from './panelRead.js';
import { state } from '../core/state.js';
import { bg } from '../core/bridge.js';
import { t } from '../../shared/i18n.js';
import { showToast, showToastWithSpinner, dismissSpinnerToast } from './toast.js';
import { getSelectedArtifactType } from './artifactTypeUi.js';
import { handleToolError } from '../../shared/reportToolError.js';
import {
  buildChildRelationshipRows,
  buildFieldRows,
  buildRecordTypeRows,
  filterSobjects,
  filterTableRows,
  resolveObjectApiNameFromId,
  summarizeDescribe
} from '../../shared/objectDescribeApi.js';
import { logToolUsage } from './toolUsageLog.js';

/** @type {Array<Record<string, unknown>>} */
let globalSobjects = [];
let selectedObject = '';
let lastDescribe = null;
let loadInFlight = false;
let tableSearchQuery = '';

const resultTableSections = {
  fields: 'objectDescribeFieldsSection',
  childRels: 'objectDescribeChildRelsSection',
  recordTypes: 'objectDescribeRecordTypesSection'
};

function escapeHtml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getOrgId() {
  return document.getElementById('leftOrg')?.value || state.leftOrgId || '';
}

function setStatus(msg, kind = '') {
  const el = document.getElementById('objectDescribeStatus');
  if (!el) return;
  el.textContent = msg || '';
  if (kind) el.dataset.kind = kind;
  else delete el.dataset.kind;
}

function populateObjectSelect(sobjects) {
  const sel = document.getElementById('objectDescribeObjectSelect');
  if (!sel) return;
  const search = document.getElementById('objectDescribeSearch')?.value || '';
  const ns = document.getElementById('objectDescribeNsFilter')?.value || '';
  const filtered = filterSobjects(sobjects, search, ns).slice(0, 500);
  const prev = sel.value;
  sel.innerHTML = `<option value="">${escapeHtml(t('objectDescribe.selectObject'))}</option>`;
  for (const s of filtered) {
    const opt = document.createElement('option');
    opt.value = String(s.name || '');
    opt.textContent = `${s.label || s.name} (${s.name})`;
    sel.appendChild(opt);
  }
  if (prev && filtered.some((s) => s.name === prev)) sel.value = prev;
}

async function loadGlobal() {
  const orgId = getOrgId();
  if (!orgId) {
    setStatus(t('objectDescribe.pickOrg'));
    return;
  }
  if (loadInFlight) return;
  loadInFlight = true;
  showToastWithSpinner(t('objectDescribe.loadingObjects'));
  setStatus(t('objectDescribe.loadingObjects'));
  try {
    const res = await bg({ type: 'objectDescribe:describeGlobal', orgId });
    if (!res?.ok) {
      if (res?.reason === 'NO_SID') throw new Error(t('objectDescribe.noSid'));
      throw new Error(res?.error || t('objectDescribe.loadFailed'));
    }
    globalSobjects = Array.isArray(res.sobjects) ? res.sobjects : [];
    populateObjectSelect(globalSobjects);
    setStatus(t('objectDescribe.objectsLoaded', { count: globalSobjects.length }));
    void logToolUsage('ObjectDescribe', 'describe_global', { ok: true, rowCount: globalSobjects.length });
  } catch (e) {
    void handleToolError(e, { artifact_type: 'ObjectDescribe', phase: 'describe_global' });
    setStatus(String(e?.message || e), 'error');
    showToast(String(e?.message || e), 'error');
  } finally {
    loadInFlight = false;
    dismissSpinnerToast();
  }
}

async function loadDescribe(objectApiName) {
  const orgId = getOrgId();
  const name = String(objectApiName || '').trim();
  if (!orgId || !name) return;
  selectedObject = name;
  showToastWithSpinner(t('objectDescribe.loadingDescribe'));
  setStatus(t('objectDescribe.loadingDescribe'));
  try {
    const res = await bg({ type: 'objectDescribe:describeSobject', orgId, objectApiName: name });
    if (!res?.ok) {
      if (res?.reason === 'NO_SID') throw new Error(t('objectDescribe.noSid'));
      throw new Error(res?.error || t('objectDescribe.describeFailed'));
    }
    lastDescribe = res.describe || null;
    renderDescribe();
    setStatus('');
  } catch (e) {
    lastDescribe = null;
    renderDescribe();
    void handleToolError(e, { artifact_type: 'ObjectDescribe', phase: 'describe_sobject' });
    setStatus(String(e?.message || e), 'error');
    showToast(String(e?.message || e), 'error');
  } finally {
    dismissSpinnerToast();
  }
}

function formatCellValue(value) {
  if (typeof value === 'boolean') return value ? t('envStatus.yes') : t('envStatus.no');
  if (value == null || value === '') return '';
  return String(value);
}

function renderTable(tbodyId, rows, columns) {
  const tbody = document.getElementById(tbodyId);
  if (!tbody) return;
  tbody.innerHTML = '';
  if (!rows.length) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td colspan="${columns.length}" class="object-describe-empty">${escapeHtml(t('objectDescribe.noRows'))}</td>`;
    tbody.appendChild(tr);
    return;
  }
  for (const row of rows) {
    const tr = document.createElement('tr');
    tr.innerHTML = columns
      .map((col) => `<td>${escapeHtml(formatCellValue(row[col]))}</td>`)
      .join('');
    tbody.appendChild(tr);
  }
}

function updateResultTableTabs(counts) {
  document.querySelectorAll('[data-object-describe-table]').forEach((tab) => {
    const table = tab.dataset.objectDescribeTable;
    const label = t(tab.dataset.labelKey || '');
    tab.textContent = t('objectDescribe.tableTabCount', { label, count: counts[table] || 0 });
  });
}

function activateResultTable(table) {
  if (!resultTableSections[table]) return;
  document.querySelectorAll('[data-object-describe-table]').forEach((tab) => {
    const active = tab.dataset.objectDescribeTable === table;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  });
  Object.entries(resultTableSections).forEach(([name, sectionId]) => {
    const section = document.getElementById(sectionId);
    const active = name === table;
    section?.classList.toggle('is-active', active);
    if (!section) return;
    if (active) {
      section.hidden = false;
      section.removeAttribute('hidden');
      section.style.display = 'flex';
    } else {
      section.hidden = true;
      section.style.removeProperty('display');
    }
  });
}

function renderDescribe() {
  const summaryEl = document.getElementById('objectDescribeSummary');
  if (!lastDescribe) {
    if (summaryEl) summaryEl.innerHTML = '';
    renderTable('objectDescribeFieldsTbody', [], ['apiName', 'label', 'type', 'required', 'custom', 'referenceTo']);
    renderTable('objectDescribeChildRelsTbody', [], ['relationshipName', 'childSObject', 'field']);
    renderTable('objectDescribeRecordTypesTbody', [], ['name', 'recordTypeId', 'active']);
    updateResultTableTabs({ fields: 0, childRels: 0, recordTypes: 0 });
    return;
  }
  const summary = summarizeDescribe(lastDescribe);
  if (summaryEl) {
    summaryEl.innerHTML = `
      <div class="object-describe-summary-grid">
        <div><span class="object-describe-k">${escapeHtml(t('objectDescribe.summaryName'))}</span> ${escapeHtml(summary.label)} (${escapeHtml(summary.name)}) · ${escapeHtml(summary.keyPrefix || '—')}</div>
        <div><span class="object-describe-k">${escapeHtml(t('objectDescribe.summaryFlags'))}</span> ${escapeHtml([summary.custom ? 'custom' : 'standard', summary.queryable ? 'queryable' : '', summary.createable ? 'createable' : '', summary.updateable ? 'updateable' : ''].filter(Boolean).join(', '))}</div>
        <div><span class="object-describe-k">${escapeHtml(t('objectDescribe.summaryCounts'))}</span> ${escapeHtml(t('objectDescribe.summaryCountsValue', { fields: summary.fieldCount, children: summary.childRelationshipCount, rts: summary.recordTypeCount }))}</div>
      </div>
    `;
  }
  const fields = filterTableRows(
    buildFieldRows(lastDescribe).sort((a, b) => a.apiName.localeCompare(b.apiName)),
    tableSearchQuery
  );
  const childRels = filterTableRows(buildChildRelationshipRows(lastDescribe), tableSearchQuery);
  const recordTypes = filterTableRows(buildRecordTypeRows(lastDescribe), tableSearchQuery);
  renderTable('objectDescribeFieldsTbody', fields, ['apiName', 'label', 'type', 'required', 'custom', 'referenceTo']);
  renderTable(
    'objectDescribeChildRelsTbody',
    childRels,
    ['relationshipName', 'childSObject', 'field']
  );
  renderTable(
    'objectDescribeRecordTypesTbody',
    recordTypes,
    ['name', 'recordTypeId', 'active']
  );
  updateResultTableTabs({ fields: fields.length, childRels: childRels.length, recordTypes: recordTypes.length });
}

function resolveIdAndDescribe() {
  const idInput = document.getElementById('objectDescribeIdInput');
  const id = idInput?.value?.trim() || '';
  if (!id) return;
  const name = resolveObjectApiNameFromId(globalSobjects, id);
  if (!name) {
    showToast(t('objectDescribe.idNotResolved'), 'error');
    return;
  }
  const sel = document.getElementById('objectDescribeObjectSelect');
  if (sel) sel.value = name;
  void loadDescribe(name);
}

export function setupObjectDescribePanel() {
  document.getElementById('objectDescribeDescribeBtn')?.addEventListener('click', () => {
    const name = document.getElementById('objectDescribeObjectSelect')?.value || '';
    void loadDescribe(name);
  });
  document.getElementById('objectDescribeResolveIdBtn')?.addEventListener('click', () => resolveIdAndDescribe());
  document.getElementById('objectDescribeSearch')?.addEventListener('input', () => populateObjectSelect(globalSobjects));
  document.getElementById('objectDescribeNsFilter')?.addEventListener('input', () => populateObjectSelect(globalSobjects));
  document.getElementById('objectDescribeTableSearch')?.addEventListener('input', (e) => {
    tableSearchQuery = /** @type {HTMLInputElement} */ (e.target).value || '';
    renderDescribe();
  });
  document.querySelectorAll('[data-object-describe-table]').forEach((tab) => {
    tab.addEventListener('click', () => activateResultTable(tab.dataset.objectDescribeTable));
  });
  document.getElementById('objectDescribeObjectSelect')?.addEventListener('change', (e) => {
    const name = /** @type {HTMLSelectElement} */ (e.target).value;
    if (name) void loadDescribe(name);
  });
}

export async function refreshObjectDescribePanel() {
  if (getSelectedArtifactType() !== 'ObjectDescribe') return;
  globalSobjects = [];
  lastDescribe = null;
  selectedObject = '';
  tableSearchQuery = '';
  const tableSearchInput = document.getElementById('objectDescribeTableSearch');
  if (tableSearchInput) tableSearchInput.value = '';
  renderDescribe();
  await loadGlobal();
}

/**
 * Read-only snapshot for Logi (the describe the user is looking at).
 * @returns {{ orgId: string, objectApiName: string, describe: Record<string, any> | null }}
 */
export function getObjectDescribeLogiState() {
  return { orgId: String(getOrgId() || ''), objectApiName: selectedObject, describe: lastDescribe };
}

export function describeSelectedObjectForLogi(options) {
  return runPanelRead(options, {
    selectedOrgs: () => [getOrgId()],
    run: () => loadDescribe(selectedObject),
    read: () => getObjectDescribeLogiState(),
    revision: () => lastDescribe
  });
}
