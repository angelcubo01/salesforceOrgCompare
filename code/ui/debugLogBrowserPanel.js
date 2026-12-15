import { runPanelRead } from './panelRead.js';
import { state } from '../core/state.js';
import { bg } from '../core/bridge.js';
import { t } from '../../shared/i18n.js';
import { showToast, showToastWithSpinner, dismissSpinnerToast } from './toast.js';
import { openApexLogViewerWithPayload } from '../lib/openApexLogViewer.js';
import { ACTION_ICONS, createIcon } from '../workbench/iconRegistry.js';
import { getSelectedArtifactType } from './artifactTypeUi.js';
import { escapeHtml } from '../../shared/htmlEscape.js';
import { handleToolResponseFailure } from '../../shared/reportToolError.js';
import { getDebugLogsDefaultRangeHours } from '../../shared/extensionSettings.js';
import { confirmSfocOrgAction } from './sfocModal.js';
import { createDateTimeRangePicker } from './dateTimeRangePicker.js';
import { createTablePagination } from './tablePagination.js';
import { getSalesforceNow } from './salesforceServerClock.js';
import { createZipArchive } from '../lib/createZipArchive.js';
import {
  formatDateTimeForDisplay,
  isValidUtcRange,
  toLocalDateTimeValue,
  toUtcIsoFromLocalDateTime
} from '../../shared/salesforceTime.js';

const CONTEXT_PLACEHOLDER = '—';

let lastRows = [];
let lastRowsOrgId = '';
let currentPage = 1;
let lastLoadSignature = '';
let enrichSeq = 0;
let enrichInFlight = false;
/** Ids de logs cuyo body ya se pidió para Type/Name/Method (por página visitada). */
const bodyEnrichedIds = new Set();
/** Ids en vuelo en la petición de enriquecimiento actual. */
const enrichingIds = new Set();
let isLoading = false;
let dateRangePicker = null;
let appliedFilters = { user: '', operation: '', status: '', text: '' };
let filterChangeTimer = null;
const pagination = createTablePagination({ initialPageSize: 25 });
let sortState = { key: 'StartTime', direction: 'desc' };
let tableState = 'initial';
const selectedLogIds = new Set();
let bulkDownloadInFlight = false;

function rowExecutionFields(row) {
  if (!row?.contextFromBody) {
    return {
      Type: CONTEXT_PLACEHOLDER,
      Name: CONTEXT_PLACEHOLDER,
      Method: CONTEXT_PLACEHOLDER
    };
  }
  return {
    Type: String(row.Type || 'N/A'),
    Name: String(row.Name || 'N/A'),
    Method: String(row.Method || 'N/A')
  };
}

function normalizeLogRow(row) {
  const base = row && typeof row === 'object' ? { ...row } : {};
  return {
    ...base,
    contextFromBody: !!base.contextFromBody
  };
}

function normalizeSfId(value) {
  return String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase();
}

async function resolveUserNamesForLogs(rows) {
  const ids = [
    ...new Set(
      (rows || [])
        .map((r) => String(r?.LogUserId || '').replace(/[^a-zA-Z0-9]/g, ''))
        .filter(Boolean)
    )
  ];
  if (!ids.length || !state.leftOrgId) return rows || [];
  const res = await bg({
    type: 'debugLogs:resolveUsers',
    orgId: state.leftOrgId,
    userIds: ids
  });
  if (!res?.ok || !res?.namesById || typeof res.namesById !== 'object') return rows || [];
  const byId = new Map(Object.entries(res.namesById).map(([k, v]) => [normalizeSfId(k), String(v || '').trim()]));
  return (rows || []).map((r) => {
    const normalizedId = normalizeSfId(r?.LogUserId);
    const resolvedName = byId.get(normalizedId) || '';
    return {
      ...r,
      ...(resolvedName ? { UserName: resolvedName } : {})
    };
  });
}

function getOrgInstanceUrl(orgId) {
  const org = (state.orgsList || []).find((o) => String(o.id) === String(orgId));
  return org?.instanceUrl || '';
}

function sanitizeApexViewerDownloadFileName(name) {
  const s = String(name || '')
    .replace(/[/\\?%*:|"<>]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
  return s || 'file';
}

async function downloadDebugLog(logId) {
  if (!state.leftOrgId || !logId) return;
  const fileName = `${sanitizeApexViewerDownloadFileName(logId)}.log`;
  showToastWithSpinner(t('debugLogs.downloadingLog'));
  try {
    const bodyRes = await bg({
      type: 'debugLogs:getBody',
      orgId: state.leftOrgId,
      logId
    });
    if (!bodyRes?.ok) {
      const message = bodyRes?.reason === 'NO_SID'
        ? t('toast.noSession')
        : bodyRes?.error || t('debugLogs.loadLogError');
      void handleToolResponseFailure(bodyRes, { artifact_type: 'DebugLogs', phase: 'download_body' });
      showToast(message, 'error');
      return;
    }
    const url = URL.createObjectURL(new Blob([String(bodyRes.body || '')], { type: 'text/plain;charset=utf-8' }));
    const download = document.createElement('a');
    download.href = url;
    download.download = fileName;
    document.body.appendChild(download);
    download.click();
    download.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    showToast(t('toast.downloaded', { name: fileName }), 'success');
  } finally {
    dismissSpinnerToast();
  }
}

function getFilteredLogIds() {
  return applyClientFilters(lastRows)
    .map((row) => String(row?.Id || ''))
    .filter(Boolean);
}

function pruneSelectedLogIds() {
  const available = new Set(lastRows.map((row) => String(row?.Id || '')).filter(Boolean));
  for (const logId of selectedLogIds) {
    if (!available.has(logId)) selectedLogIds.delete(logId);
  }
}

function updateBulkSelectionUi() {
  const { selectAllFiltered, downloadSelectedBtn, downloadSelectedLabel, selectedCount } = getFilterElements();
  const filteredIds = getFilteredLogIds();
  const filteredSelected = filteredIds.filter((logId) => selectedLogIds.has(logId)).length;
  const selectedTotal = selectedLogIds.size;

  if (selectAllFiltered) {
    selectAllFiltered.checked = filteredIds.length > 0 && filteredSelected === filteredIds.length;
    selectAllFiltered.indeterminate = filteredSelected > 0 && filteredSelected < filteredIds.length;
    selectAllFiltered.disabled = isLoading || bulkDownloadInFlight || filteredIds.length === 0;
  }
  if (downloadSelectedBtn) downloadSelectedBtn.disabled = isLoading || bulkDownloadInFlight || selectedTotal === 0;
  if (downloadSelectedLabel) {
    downloadSelectedLabel.textContent = `${t('debugLogs.downloadSelected')} (${selectedTotal})`;
  }
  if (selectedCount) {
    const selectedCountKey = selectedTotal === 1 ? 'debugLogs.selectedCountOne' : 'debugLogs.selectedCount';
    selectedCount.textContent = t(selectedCountKey, { count: String(selectedTotal) });
  }
  document.querySelectorAll('.debug-log-browser-row-select').forEach((checkbox) => {
    checkbox.disabled = isLoading || bulkDownloadInFlight || !checkbox.dataset.logId;
  });
}

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const download = document.createElement('a');
  download.href = url;
  download.download = fileName;
  document.body.appendChild(download);
  download.click();
  download.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

async function fetchSelectedLogBodies(logIds) {
  const results = new Array(logIds.length);
  let cursor = 0;
  const workerCount = Math.min(4, logIds.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < logIds.length) {
      const index = cursor;
      cursor += 1;
      const logId = logIds[index];
      try {
        const response = await bg({
          type: 'debugLogs:getBody',
          orgId: state.leftOrgId,
          logId
        });
        results[index] = response?.ok
          ? { ok: true, logId, body: String(response.body || '') }
          : { ok: false, logId, response };
      } catch (error) {
        results[index] = { ok: false, logId, error };
      }
    }
  });
  await Promise.all(workers);
  return results;
}

async function downloadSelectedDebugLogs() {
  if (!state.leftOrgId) {
    showToast(t('debugLogs.selectOrg'), 'error');
    return;
  }
  const selectedRows = lastRows.filter((row) => selectedLogIds.has(String(row?.Id || '')));
  const logIds = selectedRows.map((row) => String(row.Id));
  if (!logIds.length || bulkDownloadInFlight) return;

  bulkDownloadInFlight = true;
  updateBulkSelectionUi();
  showToastWithSpinner(t('debugLogs.downloadingSelected', { count: String(logIds.length) }));
  try {
    const results = await fetchSelectedLogBodies(logIds);
    const successful = results.filter((result) => result?.ok);
    const failed = results.filter((result) => !result?.ok);
    const firstResponseFailure = failed.find((result) => result?.response)?.response;
    if (firstResponseFailure) {
      void handleToolResponseFailure(firstResponseFailure, {
        artifact_type: 'DebugLogs',
        phase: 'bulk_download_body',
        failed_count: failed.length
      });
    }
    if (!successful.length) {
      const noSession = failed.some((result) => result?.response?.reason === 'NO_SID');
      showToast(noSession ? t('toast.noSession') : t('debugLogs.bulkDownloadError'), 'error');
      return;
    }

    const zipBytes = createZipArchive(successful.map((result) => ({
      name: `${sanitizeApexViewerDownloadFileName(result.logId)}.log`,
      data: result.body
    })));
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `apex-logs-${timestamp}.zip`;
    downloadBlob(new Blob([zipBytes], { type: 'application/zip' }), fileName);
    if (failed.length) {
      showToast(t('debugLogs.bulkDownloadPartial', {
        downloaded: String(successful.length),
        failed: String(failed.length)
      }), 'warn');
    } else {
      showToast(t('debugLogs.bulkDownloadDone', { count: String(successful.length) }), 'success');
    }
  } catch {
    showToast(t('debugLogs.bulkDownloadError'), 'error');
  } finally {
    bulkDownloadInFlight = false;
    dismissSpinnerToast();
    updateBulkSelectionUi();
  }
}

function getFilterElements() {
  return {
    panelInner: document.querySelector('.debug-log-browser-panel-inner'),
    status: document.getElementById('debugLogBrowserStatus'),
    clockNotice: document.getElementById('debugLogBrowserClockNotice'),
    loading: document.getElementById('debugLogBrowserLoading'),
    refreshBtn: document.getElementById('debugLogBrowserRefreshBtn'),
    deleteAllBtn: document.getElementById('debugLogBrowserDeleteAllBtn'),
    user: document.getElementById('debugLogBrowserUserFilter'),
    operation: document.getElementById('debugLogBrowserOperationFilter'),
    rowStatus: document.getElementById('debugLogBrowserStatusFilter'),
    text: document.getElementById('debugLogBrowserTextFilter'),
    since: document.getElementById('debugLogBrowserSince'),
    until: document.getElementById('debugLogBrowserUntil'),
    pageSize: document.getElementById('debugLogBrowserPageSize'),
    firstPage: document.getElementById('debugLogBrowserFirstPage'),
    prevPage: document.getElementById('debugLogBrowserPrevPage'),
    nextPage: document.getElementById('debugLogBrowserNextPage'),
    lastPage: document.getElementById('debugLogBrowserLastPage'),
    pageInput: document.getElementById('debugLogBrowserPageInput'),
    pageLabel: document.getElementById('debugLogBrowserPageLabel'),
    selectAllFiltered: document.getElementById('debugLogBrowserSelectAllFiltered'),
    downloadSelectedBtn: document.getElementById('debugLogBrowserDownloadSelectedBtn'),
    downloadSelectedLabel: document.getElementById('debugLogBrowserDownloadSelectedLabel'),
    selectedCount: document.getElementById('debugLogBrowserSelectedCount'),
    tbody: document.getElementById('debugLogBrowserTbody'),
    empty: document.getElementById('debugLogBrowserEmpty'),
    contextLoading: document.getElementById('debugLogBrowserContextLoading')
  };
}

function renderLoadingSkeleton() {
  const { tbody } = getFilterElements();
  if (!tbody) return;
  tbody.innerHTML = Array.from({ length: 7 }, () => {
    const cells = Array.from(
      { length: 11 },
      () => '<td><span class="debug-log-browser-skeleton-bar"></span></td>'
    ).join('');
    return `<tr class="debug-log-browser-skeleton-row" aria-hidden="true">${cells}</tr>`;
  }).join('');
}

function setLoadingState(loading) {
  isLoading = loading;
  const { panelInner, loading: loadingEl, empty, status, refreshBtn, deleteAllBtn, user, operation, since, until, pageSize, prevPage, nextPage } =
    getFilterElements();
  panelInner?.classList.toggle('is-loading', loading);
  loadingEl?.classList.toggle('hidden', !loading);
  if (loading) {
    empty?.classList.add('hidden');
    if (status) status.textContent = '';
    renderLoadingSkeleton();
  }
  updateContextLoadingUi();
  for (const el of [refreshBtn, deleteAllBtn, user, operation, since, until, pageSize, prevPage, nextPage]) {
    if (el) el.disabled = !!loading;
  }
  updateBulkSelectionUi();
}

function shouldShowContextLoading() {
  if (isLoading) return false;
  const { pageRows } = getVisiblePageRows();
  if (!pageRows.length) return false;
  if (enrichInFlight) return true;
  return pageRows.some((row) => {
    const id = normalizeSfId(row?.Id);
    return id && !row?.contextFromBody && !bodyEnrichedIds.has(id);
  });
}

function updateContextLoadingUi() {
  const { contextLoading } = getFilterElements();
  if (!contextLoading) return;
  const show = shouldShowContextLoading();
  contextLoading.classList.toggle('hidden', !show);
  const textEl = contextLoading.querySelector('.debug-log-browser-context-loading-text');
  if (textEl) textEl.textContent = t('debugLogs.loadingContext');
}

function formatDateTime(value) {
  if (!value) return '—';
  return formatDateTimeForDisplay(value) || String(value);
}

function applyClientFilters(rows) {
  const selectedUserId = normalizeSfId(appliedFilters.user);
  const opNeedle = String(appliedFilters.operation || '').trim().toLowerCase();
  const statusNeedle = String(appliedFilters.status || '').trim().toLowerCase();
  const textNeedle = String(appliedFilters.text || '').trim().toLowerCase();
  return (rows || []).filter((r) => {
    const userId = normalizeSfId(r?.LogUserId);
    const op = String(r?.Operation || '').toLowerCase();
    if (selectedUserId && userId !== selectedUserId) return false;
    if (opNeedle && !op.includes(opNeedle)) return false;
    if (statusNeedle && String(r?.Status || '').toLowerCase() !== statusNeedle) return false;
    if (textNeedle) {
      const haystack = [r?.Type, r?.Name, r?.Method].map((value) => String(value || '').toLowerCase()).join(' ');
      if (!haystack.includes(textNeedle)) return false;
    }
    return true;
  }).sort((left, right) => {
    const a = left?.[sortState.key] ?? '';
    const b = right?.[sortState.key] ?? '';
    const av = Number.isFinite(Date.parse(a)) ? Date.parse(a) : (Number.isFinite(Number(a)) ? Number(a) : String(a).toLowerCase());
    const bv = Number.isFinite(Date.parse(b)) ? Date.parse(b) : (Number.isFinite(Number(b)) ? Number(b) : String(b).toLowerCase());
    const result = av < bv ? -1 : av > bv ? 1 : 0;
    return sortState.direction === 'asc' ? result : -result;
  });
}

function captureDraftFilters() {
  const { user, operation, rowStatus, text } = getFilterElements();
  return {
    user: String(user?.value || ''),
    operation: String(operation?.value || ''),
    status: String(rowStatus?.value || ''),
    text: String(text?.value || '')
  };
}

function hasValidDateRange() {
  const { since, until } = getFilterElements();
  const sinceIso = toUtcIsoFromLocalDateTime(since?.value);
  const untilIso = toUtcIsoFromLocalDateTime(until?.value);
  return Boolean(sinceIso)
    && (dateRangePicker?.until?.isNowMode || isValidUtcRange(sinceIso, untilIso));
}

function applyCurrentFilters() {
  appliedFilters = captureDraftFilters();
  currentPage = 1;
  cancelPageEnrichment();
  renderRowsAndEnrich();
}

function scheduleClientFilterUpdate(delay = 0) {
  clearTimeout(filterChangeTimer);
  filterChangeTimer = setTimeout(applyCurrentFilters, delay);
}

function scheduleDateRangeReload() {
  if (!hasValidDateRange()) return;
  clearTimeout(filterChangeTimer);
  filterChangeTimer = setTimeout(() => {
    appliedFilters = captureDraftFilters();
    currentPage = 1;
    cancelPageEnrichment();
    lastLoadSignature = '';
    void refreshDebugLogBrowserPanel();
  }, 180);
}

function formatBytes(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n < 1024) return `${n} B`;
  const kb = n / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb >= 100 ? 0 : 2)} MB`;
}

function populateOperationOptions(rows) {
  const { operation } = getFilterElements();
  if (!operation) return;
  const current = String(operation.value || '');
  const ops = [...new Set((rows || []).map((r) => String(r?.Operation || '').trim()).filter(Boolean))].sort(
    (a, b) => a.localeCompare(b)
  );
  operation.innerHTML = '';
  const allOpt = document.createElement('option');
  allOpt.value = '';
  allOpt.textContent = t('debugLogs.operationAll');
  operation.appendChild(allOpt);
  for (const op of ops) {
    const opt = document.createElement('option');
    opt.value = op;
    opt.textContent = op;
    operation.appendChild(opt);
  }
  if (current && ![...operation.options].some((o) => o.value === current)) {
    const retained = document.createElement('option');
    retained.value = current;
    retained.textContent = current;
    operation.appendChild(retained);
  }
  if (current) operation.value = current;
}

function populateUserOptions(rows) {
  const { user } = getFilterElements();
  if (!user) return;
  const current = String(user.value || '');
  const users = [
    ...new Map(
      (rows || [])
        .map((r) => {
          const id = String(r?.LogUserId || '').trim();
          if (!id) return null;
          const name = String(r?.UserName || r?.LogUser?.Name || '').trim();
          const username = String(r?.LogUser?.Username || '').trim();
          return [id, { id, name: name || username || id, username }];
        })
        .filter(Boolean)
    ).values()
  ].sort((a, b) => a.name.localeCompare(b.name));
  user.innerHTML = '';
  const allOpt = document.createElement('option');
  allOpt.value = '';
  allOpt.textContent = t('debugLogs.userAll');
  user.appendChild(allOpt);
  for (const u of users) {
    const opt = document.createElement('option');
    opt.value = u.id;
    opt.textContent = u.username && u.name !== u.username ? `${u.name} — ${u.username}` : u.name;
    opt.title = u.id;
    user.appendChild(opt);
  }
  if (current && ![...user.options].some((o) => o.value === current)) {
    const retained = document.createElement('option');
    retained.value = current;
    retained.textContent = current;
    retained.title = current;
    user.appendChild(retained);
  }
  if (current) user.value = current;
}

function updatePaginationUi(totalFilteredRows) {
  const { pageSize, firstPage, prevPage, nextPage, lastPage, pageInput, pageLabel } = getFilterElements();
  pagination.setPage(currentPage, totalFilteredRows);
  currentPage = pagination.page;
  const totalPages = pagination.totalPages;
  if (prevPage) prevPage.disabled = currentPage <= 1;
  if (nextPage) nextPage.disabled = currentPage >= totalPages;
  if (firstPage) firstPage.disabled = currentPage <= 1;
  if (lastPage) lastPage.disabled = currentPage >= totalPages;
  if (pageInput) {
    pageInput.disabled = totalFilteredRows === 0;
    pageInput.max = String(totalPages);
    pageInput.value = String(currentPage);
  }
  if (pageLabel) {
    const from = totalFilteredRows ? (currentPage - 1) * pagination.pageSize + 1 : 0;
    const to = Math.min(currentPage * pagination.pageSize, totalFilteredRows);
    pageLabel.textContent = t('pagination.showing', { from: String(from), to: String(to), total: String(totalFilteredRows) });
  }
}

function getRowsPerPage() {
  return pagination.pageSize;
}

function getVisiblePageRows() {
  const rows = applyClientFilters(lastRows);
  const slice = pagination.getSlice(rows);
  currentPage = pagination.page;
  return {
    rows,
    pageRows: slice.rows,
    perPage: pagination.pageSize
  };
}

function mergeEnrichedRows(enrichedRows) {
  const byId = new Map(
    (enrichedRows || [])
      .map((r) => {
        const id = normalizeSfId(r?.Id);
        return id ? [id, r] : null;
      })
      .filter(Boolean)
  );
  if (!byId.size) return;
  lastRows = lastRows.map((row) => {
    const hit = byId.get(normalizeSfId(row?.Id));
    if (!hit) return row;
    return {
      ...row,
      ...hit,
      contextFromBody: true
    };
  });
}

function cancelPageEnrichment() {
  enrichSeq += 1;
  enrichInFlight = false;
  enrichingIds.clear();
}

function getPageEnrichmentCandidates() {
  const { pageRows } = getVisiblePageRows();
  return pageRows.filter((row) => {
    const id = normalizeSfId(row?.Id);
    return id && !bodyEnrichedIds.has(id);
  });
}

function schedulePageBodyEnrichment() {
  if (isLoading || !state.leftOrgId || enrichInFlight) return;
  void enrichVisiblePageRows();
}

async function enrichVisiblePageRows() {
  if (!state.leftOrgId || enrichInFlight) return;
  const pending = getPageEnrichmentCandidates();
  if (!pending.length) return;
  const seq = ++enrichSeq;
  enrichInFlight = true;
  enrichingIds.clear();
  for (const row of pending) {
    const id = normalizeSfId(row?.Id);
    if (id) {
      bodyEnrichedIds.add(id);
      enrichingIds.add(id);
    }
  }
  renderRows();
  try {
    const res = await bg({
      type: 'debugLogs:enrichRows',
      orgId: state.leftOrgId,
      maxBodyFetches: pending.length,
      rows: pending.map((r) => ({
        Id: r.Id,
        Location: r.Location,
        Operation: r.Operation
      }))
    });
    if (seq !== enrichSeq) return;
    if (!res?.ok) {
      void handleToolResponseFailure(res, { artifact_type: 'DebugLogs', phase: 'enrich_rows' });
      return;
    }
    mergeEnrichedRows(res.rows);
  } catch {
    /* bodyEnrichedIds se conserva: no reintentar en bucle ni dejar el spinner colgado */
  } finally {
    if (seq === enrichSeq) {
      enrichInFlight = false;
      enrichingIds.clear();
      renderRows();
    }
  }
}

function renderRows() {
  const { tbody, empty } = getFilterElements();
  if (!tbody || !empty) return;
  if (isLoading) return;
  const { rows, pageRows } = getVisiblePageRows();
  updatePaginationUi(rows.length);
  updateBulkSelectionUi();
  tbody.innerHTML = '';
  if (!pageRows.length) {
    empty.classList.add('hidden');
    const tr = document.createElement('tr');
    tr.className = 'sfoc-table-empty-row';
    const td = document.createElement('td');
    td.colSpan = 11;
    td.textContent = tableState === 'no-session' ? t('toast.noSession') : t('debugLogs.empty');
    if (tableState === 'no-session') {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'debug-log-browser-open-btn sfoc-table-empty-retry';
      retry.textContent = t('filters.retry');
      retry.addEventListener('click', () => {
        lastLoadSignature = '';
        void refreshDebugLogBrowserPanel();
      });
      td.appendChild(retry);
    }
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }
  empty.classList.add('hidden');
  for (const row of pageRows) {
    const tr = document.createElement('tr');
    const logId = row?.Id ? String(row.Id) : '';
    const userName = String(row?.UserName || row?.LogUser?.Name || '').trim();
    const userId = row?.LogUserId ? String(row.LogUserId) : '';
    const userCell = userName || userId || '—';
    const ctx = rowExecutionFields(row);
    const logIdNorm = normalizeSfId(logId);
    const pendingContext = !!logIdNorm && !row?.contextFromBody;
    const statusText = row?.Status ? String(row.Status) : '—';
    tr.innerHTML = `
      <td class="debug-log-browser-select-cell"></td>
      <td class="debug-log-browser-status-cell">${escapeHtml(statusText)}</td>
      <td>${escapeHtml(formatDateTime(row?.StartTime))}</td>
      <td>${escapeHtml(userCell)}</td>
      <td>${escapeHtml(row?.Operation ? String(row.Operation) : '—')}</td>
      <td>${escapeHtml(Number.isFinite(Number(row?.DurationMilliseconds)) ? String(row.DurationMilliseconds) : '—')}</td>
      <td>${escapeHtml(formatBytes(row?.LogLength))}</td>
      <td class="debug-log-browser-context-cell${pendingContext ? ' is-pending' : ''}">${escapeHtml(ctx.Type)}</td>
      <td class="debug-log-browser-context-cell${pendingContext ? ' is-pending' : ''}">${escapeHtml(ctx.Name)}</td>
      <td class="debug-log-browser-context-cell${pendingContext ? ' is-pending' : ''}">${escapeHtml(ctx.Method)}</td>
      <td class="debug-log-browser-action-cell"></td>
    `;
    const selectCell = tr.querySelector('.debug-log-browser-select-cell');
    const selectCheckbox = document.createElement('input');
    selectCheckbox.type = 'checkbox';
    selectCheckbox.className = 'debug-log-browser-row-select';
    selectCheckbox.dataset.logId = logId;
    selectCheckbox.checked = selectedLogIds.has(logId);
    selectCheckbox.disabled = !logId || bulkDownloadInFlight;
    selectCheckbox.setAttribute('aria-label', t('debugLogs.selectLog', { id: logId }));
    tr.classList.toggle('is-selected', selectCheckbox.checked);
    selectCheckbox.addEventListener('change', () => {
      if (selectCheckbox.checked) selectedLogIds.add(logId);
      else selectedLogIds.delete(logId);
      tr.classList.toggle('is-selected', selectCheckbox.checked);
      updateBulkSelectionUi();
    });
    selectCell?.appendChild(selectCheckbox);
    const actionCell = tr.querySelector('.debug-log-browser-action-cell');
    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'debug-log-browser-open-btn';
    openBtn.textContent = t('debugLogs.openLog');
    openBtn.disabled = !logId;
    openBtn.addEventListener('click', async () => {
      if (!state.leftOrgId || !logId) return;
      showToastWithSpinner(t('debugLogs.openingLog'));
      try {
        const bodyRes = await bg({
          type: 'debugLogs:getBody',
          orgId: state.leftOrgId,
          logId
        });
        if (!bodyRes?.ok) {
          const msg =
            bodyRes?.reason === 'NO_SID'
              ? t('toast.noSession')
              : bodyRes?.error || t('debugLogs.loadLogError');
          void handleToolResponseFailure(bodyRes, { artifact_type: 'DebugLogs', phase: 'get_body' });
          showToast(msg, 'error');
          return;
        }
        const ok = await openApexLogViewerWithPayload(
          `${t('docTitle.apexLog')} · ${logId}`,
          String(bodyRes.body || ''),
          {
            downloadFileName: `${sanitizeApexViewerDownloadFileName(logId)}.log`,
            defaultTab: 'summary',
            orgId: state.leftOrgId || '',
            instanceUrl: getOrgInstanceUrl(state.leftOrgId),
            logId
          }
        );
        if (!ok) showToast(t('debugLogs.openLogError'), 'error');
      } finally {
        dismissSpinnerToast();
      }
    });
    const downloadBtn = document.createElement('button');
    downloadBtn.type = 'button';
    downloadBtn.className = 'debug-log-browser-download-btn';
    downloadBtn.disabled = !logId;
    downloadBtn.setAttribute('aria-label', t('debugLogs.downloadLog'));
    downloadBtn.title = t('debugLogs.downloadLog');
    downloadBtn.appendChild(createIcon(ACTION_ICONS.download, { size: 16 }));
    downloadBtn.addEventListener('click', () => void downloadDebugLog(logId));
    const actions = document.createElement('div');
    actions.className = 'debug-log-browser-actions';
    actions.append(openBtn, downloadBtn);
    actionCell?.appendChild(actions);
    tbody.appendChild(tr);
  }
  updateContextLoadingUi();
}

function renderRowsAndEnrich() {
  renderRows();
  schedulePageBodyEnrichment();
}

async function loadLogs() {
  const { status } = getFilterElements();
  const orgId = state.leftOrgId;
  if (!orgId) {
    if (status) status.textContent = t('debugLogs.selectOrg');
    return;
  }
  const range = await resolveQueryRange();
  if (!range.ok || state.leftOrgId !== orgId) {
    if (status) status.textContent = t('debugLogs.invalidRange');
    return;
  }
  setLoadingState(true);
  showToastWithSpinner(t('debugLogs.loading'));
  try {
    const res = await bg({
      type: 'debugLogs:list',
      orgId,
      sinceIso: range.sinceIso,
      untilIso: range.untilIso
    });
    if (orgId !== state.leftOrgId) return;
    if (!res?.ok) {
      const msg = res?.reason === 'NO_SID' ? t('toast.noSession') : res?.error || t('debugLogs.loadError');
      void handleToolResponseFailure(res, { artifact_type: 'DebugLogs', phase: 'list' });
      tableState = res?.reason === 'NO_SID' ? 'no-session' : 'error';
      if (status) status.textContent = res?.reason === 'NO_SID' ? '' : msg;
      if (res?.reason !== 'NO_SID') showToast(msg, 'error');
      lastRows = [];
      currentPage = 1;
      return;
    }
    const rawRows = Array.isArray(res.logs) ? res.logs : [];
    tableState = rawRows.length ? 'loaded' : 'empty';
    const resolved = await resolveUserNamesForLogs(rawRows);
    if (orgId !== state.leftOrgId) return;
    lastRows = resolved.map(normalizeLogRow);
    lastRowsOrgId = orgId;
    currentPage = 1;
    cancelPageEnrichment();
    bodyEnrichedIds.clear();
    populateUserOptions(lastRows);
    populateOperationOptions(lastRows);
    pruneSelectedLogIds();
    if (status) status.textContent = '';
  } catch {
    tableState = 'error';
    lastRows = [];
    currentPage = 1;
    if (status) status.textContent = t('debugLogs.loadError');
    showToast(t('debugLogs.loadError'), 'error');
  } finally {
    pruneSelectedLogIds();
    setLoadingState(false);
    dismissSpinnerToast();
    renderRowsAndEnrich();
  }
}

function setClockNotice(clock) {
  const { clockNotice } = getFilterElements();
  if (clockNotice) clockNotice.classList.add('hidden');
}

async function ensureDefaultDateRange(opts = {}) {
  const { since, until } = getFilterElements();
  if (!since || !until) return;
  if (!since.value || !until.value) {
    const clock = state.leftOrgId
      ? await getSalesforceNow(state.leftOrgId, { refresh: opts.refresh === true }).catch(() => null)
      : null;
    setClockNotice(clock);
    const now = new Date(clock?.nowMs || Date.now());
    const hours = getDebugLogsDefaultRangeHours();
    const prev = new Date(now.getTime() - hours * 60 * 60 * 1000);
    if (!since.value) {
      const value = toLocalDateTimeValue(prev);
      if (dateRangePicker?.since) dateRangePicker.since.setValue(value);
      else since.value = value;
    }
    if (!until.value) {
      if (dateRangePicker?.until) dateRangePicker.until.setNowMode(true);
      else until.value = toLocalDateTimeValue(now);
    }
  }
}

async function resolveQueryRange() {
  const { since, until } = getFilterElements();
  const sinceIso = toUtcIsoFromLocalDateTime(since?.value);
  const nowMode = dateRangePicker?.until?.isNowMode || until?.dataset.salesforceNow === 'true';
  if (!sinceIso) return { ok: false };
  if (nowMode) {
    const clock = await getSalesforceNow(state.leftOrgId, { refresh: true }).catch(() => null);
    setClockNotice(clock);
    return {
      ok: true,
      sinceIso,
      untilIso: clock?.serverAvailable ? new Date(clock.nowMs).toISOString() : ''
    };
  }
  const untilIso = toUtcIsoFromLocalDateTime(until?.value);
  return { ok: isValidUtcRange(sinceIso, untilIso), sinceIso, untilIso };
}

async function refreshLogsNow() {
  if (!state.leftOrgId) {
    showToast(t('debugLogs.selectOrg'), 'error');
    return;
  }
  await ensureDefaultDateRange({ refresh: true });
  lastLoadSignature = '';
  await refreshDebugLogBrowserPanel();
}

export async function refreshDebugLogBrowserPanel() {
  const { status, since, until } = getFilterElements();
  await ensureDefaultDateRange();
  if (!state.leftOrgId) {
    selectedLogIds.clear();
    setLoadingState(false);
    if (status) status.textContent = t('debugLogs.selectOrg');
    return;
  }
  if (getSelectedArtifactType() !== 'DebugLogBrowser') return;
  const sig = `${state.leftOrgId}|${since?.value || ''}|${dateRangePicker?.until?.isNowMode ? 'salesforce-now' : until?.value || ''}`;
  if (sig !== lastLoadSignature) {
    lastLoadSignature = sig;
    await loadLogs();
  } else if (!isLoading) {
    renderRowsAndEnrich();
  }
}

export function setupDebugLogBrowserPanel() {
  const {
    user, operation, since, until, pageSize, firstPage, prevPage, nextPage, lastPage, pageInput, rowStatus, text,
    selectAllFiltered, downloadSelectedBtn
  } =
    getFilterElements();
  const refreshBtn = document.getElementById('debugLogBrowserRefreshBtn');
  if (refreshBtn) refreshBtn.addEventListener('click', () => void refreshLogsNow());
  dateRangePicker = createDateTimeRangePicker({
    sinceInput: since,
    untilInput: until,
    sinceLabel: t('debugLogs.filterSince'),
    untilLabel: t('debugLogs.filterUntil'),
    onDraftChange: scheduleDateRangeReload
  });
  user?.addEventListener('change', () => scheduleClientFilterUpdate());
  operation?.addEventListener('change', () => scheduleClientFilterUpdate());
  rowStatus?.addEventListener('change', () => scheduleClientFilterUpdate());
  text?.addEventListener('input', () => scheduleClientFilterUpdate(180));
  selectAllFiltered?.addEventListener('change', () => {
    const filteredIds = getFilteredLogIds();
    for (const logId of filteredIds) {
      if (selectAllFiltered.checked) selectedLogIds.add(logId);
      else selectedLogIds.delete(logId);
    }
    renderRows();
  });
  downloadSelectedBtn?.addEventListener('click', () => void downloadSelectedDebugLogs());
  if (pageSize)
    pageSize.addEventListener('change', () => {
      pagination.setPageSize(pageSize.value, applyClientFilters(lastRows).length);
      currentPage = pagination.page;
      cancelPageEnrichment();
      renderRowsAndEnrich();
    });
  if (prevPage)
    prevPage.addEventListener('click', () => {
      currentPage = pagination.previous(applyClientFilters(lastRows).length);
      cancelPageEnrichment();
      renderRowsAndEnrich();
    });
  if (nextPage)
    nextPage.addEventListener('click', () => {
      currentPage = pagination.next(applyClientFilters(lastRows).length);
      cancelPageEnrichment();
      renderRowsAndEnrich();
    });
  firstPage?.addEventListener('click', () => {
    currentPage = pagination.first(applyClientFilters(lastRows).length);
    cancelPageEnrichment();
    renderRowsAndEnrich();
  });
  lastPage?.addEventListener('click', () => {
    currentPage = pagination.last(applyClientFilters(lastRows).length);
    cancelPageEnrichment();
    renderRowsAndEnrich();
  });
  pageInput?.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    currentPage = pagination.setPage(pageInput.value, applyClientFilters(lastRows).length);
    cancelPageEnrichment();
    renderRowsAndEnrich();
  });
  const deleteAllBtn = document.getElementById('debugLogBrowserDeleteAllBtn');
  if (deleteAllBtn) {
    deleteAllBtn.addEventListener('click', async () => {
      if (!state.leftOrgId) {
        showToast(t('debugLogs.selectOrg'), 'error');
        return;
      }
      if (!await confirmSfocOrgAction({
        orgId: state.leftOrgId,
        description: t('debugLogs.deleteAllConfirm'),
        confirmLabel: t('modal.action.deleteLogs'),
        risk: 'destructive'
      })) return;
      deleteAllBtn.disabled = true;
      showToastWithSpinner(t('debugLogs.deletingAll'));
      try {
        const res = await bg({
          type: 'debugLogs:deleteAll',
          orgId: state.leftOrgId
        });
        if (!res?.ok) {
          const msg =
            res?.reason === 'NO_SID' ? t('toast.noSession') : res?.error || t('debugLogs.deleteAllError');
          void handleToolResponseFailure(res, { artifact_type: 'DebugLogs', phase: 'delete_all' });
          showToast(msg, 'error');
          return;
        }
        const total = Number(res.total ?? 0);
        const deleted = Number(res.deleted ?? 0);
        const failed = Number(res.failed ?? 0);
        if (!total) {
          showToast(t('debugLogs.deleteAllNone'), 'info');
        } else {
          const toastType = failed > 0 ? 'warn' : 'info';
          showToast(
            t('debugLogs.deleteAllDone', {
              deleted: String(deleted),
              failed: String(failed),
              total: String(total)
            }),
            toastType
          );
        }
        lastLoadSignature = '';
        await refreshDebugLogBrowserPanel();
      } finally {
        dismissSpinnerToast();
        deleteAllBtn.disabled = false;
      }
    });
  }
  void ensureDefaultDateRange().then(() => {
    appliedFilters = captureDraftFilters();
    updateBulkSelectionUi();
  });
  document.querySelectorAll('#debugLogBrowserTableWrap th[data-sort]').forEach((header) => {
    header.addEventListener('click', () => {
      const key = header.dataset.sort;
      sortState = { key, direction: sortState.key === key && sortState.direction === 'asc' ? 'desc' : 'asc' };
      document.querySelectorAll('#debugLogBrowserTableWrap th[data-sort]').forEach((cell) => cell.removeAttribute('aria-sort'));
      header.setAttribute('aria-sort', sortState.direction === 'asc' ? 'ascending' : 'descending');
      currentPage = 1;
      renderRowsAndEnrich();
    });
  });
}

// ── Logi (estado estructurado) ───────────────────────────────────────────────────────────

/**
 * Estado estructurado para Logi: filas `ApexLog` de la lista (filtros del usuario aplicados).
 * Solo columnas de la lista (estado, duración, operación, usuario...); nunca cuerpos de log.
 */
export function getDebugLogBrowserLogiState() {
  const rows = applyClientFilters(lastRows).map((row) => ({
    Id: row?.Id,
    Status: row?.Status,
    StartTime: row?.StartTime,
    DurationMilliseconds: row?.DurationMilliseconds,
    Operation: row?.Operation,
    UserName: row?.UserName || row?.LogUser?.Name || '',
    LogLength: row?.LogLength,
    Application: row?.Application,
    Request: row?.Request,
    contextFromBody: !!row?.contextFromBody,
    Type: row?.contextFromBody ? row?.Type : undefined,
    Name: row?.contextFromBody ? row?.Name : undefined,
    Method: row?.contextFromBody ? row?.Method : undefined
  }));
  return {
    orgId: String(state.leftOrgId || ''),
    rows,
    totalLoaded: lastRows.length,
    filters: { ...appliedFilters }
  };
}

export function getLogiDebugLogSelection() {
  if (!state.leftOrgId || lastRowsOrgId !== state.leftOrgId) return null;
  const rows = applyClientFilters(lastRows);
  const selected = rows.filter(({ Id }) => selectedLogIds.has(String(Id)));
  const row = selected.length === 1 ? selected[0] : rows.length === 1 ? rows[0] : null;
  return row?.Id ? { orgId: state.leftOrgId, logId: String(row.Id) } : null;
}

/**
 * Abre en el visor un log de la lista cargada (solo lectura). Lo usa Logi al aplicar un paso de
 * triaje; solo acepta ids que están en la lista actual.
 * @param {string} logId
 * @returns {Promise<{ ok: boolean, reason?: string }>}
 */
export async function openDebugLogFromLogi(logId, { canProceed = async () => true, openInTab = false, initialLine } = {}) {
  const wanted = logId === 'latest' ? '' : normalizeSfId(logId);
  const orgId = state.leftOrgId;
  if (lastRowsOrgId !== orgId) return { ok: false, reason: 'LOAD_DEBUG_LOGS_FIRST' };
  const visibleRows = applyClientFilters(lastRows);
  let row;
  if (wanted) {
    row = visibleRows.find((item) => normalizeSfId(item.Id) === wanted);
  } else if (logId === 'latest') {
    const [latest, previous] = visibleRows.filter((item) => Number.isFinite(Date.parse(item.StartTime)))
      .sort((a, b) => Date.parse(b.StartTime) - Date.parse(a.StartTime));
    if (latest && (!previous || Date.parse(latest.StartTime) !== Date.parse(previous.StartTime))) row = latest;
  } else {
    const selected = visibleRows.filter((item) => selectedLogIds.has(String(item.Id)));
    if (selected.length === 1) row = selected[0];
    else if (visibleRows.length === 1) row = visibleRows[0];
  }
  if (!row?.Id || !orgId) return { ok: false, reason: 'NOT_IN_LIST_OR_AMBIGUOUS' };
  if (!await canProceed() || state.leftOrgId !== orgId) return { ok: false, reason: 'CONTEXT_CHANGED' };
  const realId = String(row.Id);
  showToastWithSpinner(t('debugLogs.openingLog'));
  try {
    const bodyRes = await bg({ type: 'debugLogs:getBody', orgId, logId: realId });
    if (!bodyRes?.ok) return { ok: false, reason: bodyRes?.reason === 'NO_SID' ? 'NO_SID' : 'LOAD_FAILED' };
    if (!await canProceed() || state.leftOrgId !== orgId) return { ok: false, reason: 'CONTEXT_CHANGED' };
    const ok = await openApexLogViewerWithPayload(
      `${t('docTitle.apexLog')} · ${realId}`,
      String(bodyRes.body || ''),
      {
        downloadFileName: `${sanitizeApexViewerDownloadFileName(realId)}.log`,
        defaultTab: 'summary',
        orgId,
        instanceUrl: getOrgInstanceUrl(orgId),
        logId: realId,
        initialLine,
        openInTab,
        canOpen: canProceed
      }
    );
    return ok ? { ok: true, logId: realId, opened: true } : { ok: false, reason: 'OPEN_FAILED' };
  } finally {
    dismissSpinnerToast();
  }
}

export function refreshDebugLogsForLogi(options) {
  return runPanelRead(options, {
    selectedOrgs: () => [state.leftOrgId],
    run: () => refreshLogsNow(),
    read: () => getDebugLogBrowserLogiState(),
    revision: () => lastRows
  });
}
