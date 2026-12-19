import { runPanelRead } from './panelRead.js';
import { state } from '../core/state.js';
import { bg } from '../core/bridge.js';
import { t } from '../../shared/i18n.js';
import { createStateCard, stateOptionsFromIcon } from './stateCard.js';
import { getSelectedArtifactType } from './artifactTypeUi.js';
import { handleToolResponseFailure } from '../../shared/reportToolError.js';
import { getSetupAuditDefaultRangeHours } from '../../shared/extensionSettings.js';
import { createDateTimeRangePicker } from './dateTimeRangePicker.js';
import { createTablePagination } from './tablePagination.js';
import { getSalesforceNow } from './salesforceServerClock.js';
import {
  formatDateTimeForDisplay,
  isValidUtcRange,
  toLocalDateTimeValue,
  toUtcIsoFromLocalDateTime
} from '../../shared/salesforceTime.js';

let lastRows = [];
let currentPage = 1;
let lastLoadSignature = '';
let dateRangePicker = null;
let appliedFilters = { user: '', section: '', action: '', text: '' };
let filterChangeTimer = null;
const pagination = createTablePagination({ initialPageSize: 25 });

function getFilterElements() {
  return {
    status: document.getElementById('setupAuditStatus'),
    clockNotice: document.getElementById('setupAuditClockNotice'),
    user: document.getElementById('setupAuditUserFilter'),
    section: document.getElementById('setupAuditSectionFilter'),
    action: document.getElementById('setupAuditActionFilter'),
    text: document.getElementById('setupAuditTextFilter'),
    since: document.getElementById('setupAuditSince'),
    until: document.getElementById('setupAuditUntil'),
    pageSize: document.getElementById('setupAuditPageSize'),
    firstPage: document.getElementById('setupAuditFirstPage'),
    prevPage: document.getElementById('setupAuditPrevPage'),
    nextPage: document.getElementById('setupAuditNextPage'),
    lastPage: document.getElementById('setupAuditLastPage'),
    pageInput: document.getElementById('setupAuditPageInput'),
    pageLabel: document.getElementById('setupAuditPageLabel'),
    tbody: document.getElementById('setupAuditTbody'),
    empty: document.getElementById('setupAuditEmpty')
  };
}

function formatDateTime(value) {
  if (!value) return '—';
  return formatDateTimeForDisplay(value) || String(value);
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeLower(value) {
  return String(value || '').trim().toLowerCase();
}

function applyClientFilters(rows) {
  const userValue = String(appliedFilters.user || '').trim();
  const sectionNeedle = normalizeLower(appliedFilters.section);
  const actionNeedle = normalizeLower(appliedFilters.action);
  const textNeedle = normalizeLower(appliedFilters.text);
  return (rows || []).filter((r) => {
    const userId = String(r?.CreatedById || '').trim();
    const userKey = userId || String(r?.CreatedBy?.Username || '').trim() || String(r?.CreatedBy?.Name || '').trim();
    const rowSection = normalizeLower(r?.Section);
    const rowAction = normalizeLower(r?.Action);
    const rowDisplay = normalizeLower(r?.Display);
    if (userValue && userKey !== userValue) return false;
    if (sectionNeedle && rowSection !== sectionNeedle) return false;
    if (actionNeedle && rowAction !== actionNeedle) return false;
    if (textNeedle && !rowAction.includes(textNeedle) && !rowDisplay.includes(textNeedle)) return false;
    return true;
  });
}

function captureDraftFilters() {
  const { user, section, action, text } = getFilterElements();
  return {
    user: String(user?.value || ''),
    section: String(section?.value || ''),
    action: String(action?.value || ''),
    text: String(text?.value || '')
  };
}

function hasValidDateRange() {
  const { since, until } = getFilterElements();
  return Boolean(toUtcIsoFromLocalDateTime(since?.value))
    && (dateRangePicker?.until?.isNowMode || isValidUtcRange(
      toUtcIsoFromLocalDateTime(since?.value),
      toUtcIsoFromLocalDateTime(until?.value)
    ));
}

function applyCurrentFilters() {
  appliedFilters = captureDraftFilters();
  currentPage = 1;
  renderRows();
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
    lastLoadSignature = '';
    void refreshSetupAuditTrailPanel();
  }, 180);
}

function populateUserOptions(rows) {
  const { user } = getFilterElements();
  if (!user) return;
  const current = String(user.value || '');
  const seen = new Set();
  const users = [];
  for (const row of rows || []) {
    const id = String(row?.CreatedById || '').trim();
    const username = String(row?.CreatedBy?.Username || '').trim();
    const name = String(row?.CreatedBy?.Name || '').trim();
    const key = id || username || name;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const label = name || username || key;
    users.push({ key, label, username });
  }
  users.sort((a, b) => a.label.localeCompare(b.label));
  user.innerHTML = '';
  const all = document.createElement('option');
  all.value = '';
  all.textContent = t('setupAudit.userAll');
  user.appendChild(all);
  for (const entry of users) {
    const opt = document.createElement('option');
    opt.value = entry.key;
    opt.textContent = entry.username && entry.label !== entry.username ? `${entry.label} — ${entry.username}` : entry.label;
    opt.title = entry.key;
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

function populateSectionOptions(rows) {
  const { section } = getFilterElements();
  if (!section) return;
  const current = String(section.value || '');
  const values = [...new Set((rows || []).map((r) => String(r?.Section || '').trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b)
  );
  section.innerHTML = '';
  const all = document.createElement('option');
  all.value = '';
  all.textContent = t('setupAudit.sectionAll');
  section.appendChild(all);
  for (const value of values) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = value;
    section.appendChild(opt);
  }
  if (current && ![...section.options].some((o) => o.value === current)) {
    const retained = document.createElement('option');
    retained.value = current;
    retained.textContent = current;
    section.appendChild(retained);
  }
  if (current) section.value = current;
}

function populateActionOptions(rows) {
  const { section, action } = getFilterElements();
  if (!action) return;
  const current = String(action.value || '');
  const selectedSection = normalizeLower(section?.value);
  action.innerHTML = '';
  if (!selectedSection) {
    const prompt = document.createElement('option');
    prompt.value = '';
    prompt.textContent = t('setupAudit.actionSelectSectionFirst');
    action.appendChild(prompt);
    action.disabled = true;
    return;
  }
  const values = [
    ...new Set(
      (rows || [])
        .filter((r) => normalizeLower(r?.Section) === selectedSection)
        .map((r) => String(r?.Action || '').trim())
        .filter(Boolean)
    )
  ].sort((a, b) => a.localeCompare(b));
  const all = document.createElement('option');
  all.value = '';
  all.textContent = t('setupAudit.actionAll');
  action.appendChild(all);
  for (const value of values) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = value;
    action.appendChild(opt);
  }
  action.disabled = false;
  if (current && ![...action.options].some((o) => o.value === current)) {
    const retained = document.createElement('option');
    retained.value = current;
    retained.textContent = current;
    action.appendChild(retained);
  }
  if (current) action.value = current;
}

function updatePaginationUi(totalFilteredRows) {
  const { firstPage, prevPage, nextPage, lastPage, pageInput, pageLabel } = getFilterElements();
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
    pageLabel.classList.toggle('hidden', totalFilteredRows === 0);
    const from = totalFilteredRows ? (currentPage - 1) * pagination.pageSize + 1 : 0;
    const to = Math.min(currentPage * pagination.pageSize, totalFilteredRows);
    pageLabel.textContent = t('pagination.showing', { from: String(from), to: String(to), total: String(totalFilteredRows) });
  }
}

/** Flags the results card so the toolbar and footer hide while only a loading / empty / error card shows. */
function setResultsState(flag, on) {
  document.querySelector('.setup-audit-results-card')?.toggleAttribute(flag, on);
}

/** A message row inside the table area: icon + text, drawn as one centred card on the dotted surface. */
function renderStateRow(tbody, iconName, message) {
  const tr = document.createElement('tr');
  tr.className = 'sfoc-table-empty-row';
  const td = document.createElement('td');
  td.colSpan = 5;
  td.appendChild(createStateCard(stateOptionsFromIcon(iconName, message)));
  tr.appendChild(td);
  tbody.appendChild(tr);
}

function renderRows() {
  const { tbody, empty } = getFilterElements();
  if (!tbody || !empty) return;
  const rows = applyClientFilters(lastRows);
  updatePaginationUi(rows.length);
  const pageRows = pagination.getSlice(rows).rows;
  currentPage = pagination.page;
  tbody.innerHTML = '';
  setResultsState('data-loading', false);
  if (!pageRows.length) {
    empty.classList.add('hidden');
    renderStateRow(tbody, 'inbox', t('setupAudit.empty'));
    setResultsState('data-empty', true);
    return;
  }
  empty.classList.add('hidden');
  setResultsState('data-empty', false);
  for (const row of pageRows) {
    const tr = document.createElement('tr');
    const userName = String(row?.CreatedBy?.Name || '').trim();
    const userUsername = String(row?.CreatedBy?.Username || '').trim();
    const userId = String(row?.CreatedById || '').trim();
    const userCell = escapeHtml(userName || userUsername || userId || '—');
    const sectionText = row?.Section ? escapeHtml(String(row.Section)) : '—';
    const actionText = row?.Action ? escapeHtml(String(row.Action)) : '—';
    const displayText = row?.Display ? escapeHtml(String(row.Display)) : '—';
    tr.innerHTML = `
      <td>${formatDateTime(row?.CreatedDate)}</td>
      <td>${userCell}</td>
      <td>${sectionText}</td>
      <td>${actionText}</td>
      <td class="setup-audit-display-cell" title="${displayText}">${displayText}</td>
    `;
    tbody.appendChild(tr);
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
    const hours = getSetupAuditDefaultRangeHours();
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
  if (!sinceIso) return { ok: false };
  if (dateRangePicker?.until?.isNowMode) {
    const clock = await getSalesforceNow(state.leftOrgId, { refresh: true }).catch(() => null);
    setClockNotice(clock);
    return { ok: true, sinceIso, untilIso: clock?.serverAvailable ? new Date(clock.nowMs).toISOString() : '' };
  }
  const untilIso = toUtcIsoFromLocalDateTime(until?.value);
  return { ok: isValidUtcRange(sinceIso, untilIso), sinceIso, untilIso };
}

async function loadAuditTrail() {
  const { status } = getFilterElements();
  if (!state.leftOrgId) {
    if (status) status.textContent = t('setupAudit.selectOrg');
    return;
  }
  const range = await resolveQueryRange();
  if (!range.ok) {
    if (status) status.textContent = t('setupAudit.invalidRange');
    return;
  }
  if (status) status.textContent = '';
  setResultsState('data-empty', false);
  setResultsState('data-loading', true);
  try {
    const res = await bg({
      type: 'setupAuditTrail:list',
      orgId: state.leftOrgId,
      sinceIso: range.sinceIso,
      untilIso: range.untilIso
    });
    if (!res?.ok) {
      const msg = res?.reason === 'NO_SID' ? t('toast.noSession') : res?.error || t('setupAudit.loadError');
      void handleToolResponseFailure(res, { artifact_type: 'SetupAuditTrail', phase: 'list' });
      const { tbody } = getFilterElements();
      if (tbody) {
        tbody.innerHTML = '';
        renderStateRow(tbody, res?.reason === 'NO_SID' ? 'lock' : 'alert-triangle', msg);
      }
      setResultsState('data-loading', false);
      setResultsState('data-empty', true);
      return;
    }
    lastRows = Array.isArray(res.rows) ? res.rows : [];
    currentPage = 1;
    populateUserOptions(lastRows);
    populateSectionOptions(lastRows);
    populateActionOptions(lastRows);
    if (status) status.textContent = '';
    renderRows();
  } finally {
    setResultsState('data-loading', false);
  }
}

export async function refreshSetupAuditTrailPanel() {
  const { status, since, until } = getFilterElements();
  await ensureDefaultDateRange();
  if (!state.leftOrgId) {
    if (status) status.textContent = t('setupAudit.selectOrg');
    return;
  }
  if (status) status.textContent = '';
  if (getSelectedArtifactType() !== 'SetupAuditTrail') return;
  const sig = `${state.leftOrgId}|${since?.value || ''}|${until?.value || ''}`;
  if (sig !== lastLoadSignature) {
    lastLoadSignature = sig;
    await loadAuditTrail();
  } else {
    renderRows();
  }
}

export function setupSetupAuditTrailPanel() {
  const { user, section, action, text, since, until, pageSize, firstPage, prevPage, nextPage, lastPage, pageInput } = getFilterElements();
  if (user)
    user.addEventListener('change', () => scheduleClientFilterUpdate());
  if (section)
    section.addEventListener('change', () => {
      if (action) action.value = '';
      populateActionOptions(lastRows);
      scheduleClientFilterUpdate();
    });
  if (action)
    action.addEventListener('change', () => scheduleClientFilterUpdate());
  if (text)
    text.addEventListener('input', () => scheduleClientFilterUpdate(180));
  dateRangePicker = createDateTimeRangePicker({
    sinceInput: since,
    untilInput: until,
    sinceLabel: t('setupAudit.filterSince'),
    untilLabel: t('setupAudit.filterUntil'),
    onDraftChange: scheduleDateRangeReload
  });
  if (pageSize)
    pageSize.addEventListener('change', () => {
      pagination.setPageSize(pageSize.value, applyClientFilters(lastRows).length);
      currentPage = pagination.page;
      renderRows();
    });
  if (prevPage)
    prevPage.addEventListener('click', () => {
      currentPage = pagination.previous(applyClientFilters(lastRows).length);
      renderRows();
    });
  if (nextPage)
    nextPage.addEventListener('click', () => {
      currentPage = pagination.next(applyClientFilters(lastRows).length);
      renderRows();
    });
  firstPage?.addEventListener('click', () => {
    currentPage = pagination.first(applyClientFilters(lastRows).length);
    renderRows();
  });
  lastPage?.addEventListener('click', () => {
    currentPage = pagination.last(applyClientFilters(lastRows).length);
    renderRows();
  });
  pageInput?.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    currentPage = pagination.setPage(pageInput.value, applyClientFilters(lastRows).length);
    renderRows();
  });
  void ensureDefaultDateRange().then(() => {
    appliedFilters = captureDraftFilters();
  });
}

/**
 * Read-only snapshot for Logi (structured API rows the user is looking at, never DOM text).
 * @returns {{ orgId: string, totalLoaded: number, rows: Array<Record<string, any>>, filters: { user: string, userLabel: string, section: string, action: string, text: string }, range: { since: string, until: string, sinceIso: string, untilIsNow: boolean } }}
 */
export function getSetupAuditTrailLogiState() {
  const { since, until, user } = getFilterElements();
  return {
    orgId: String(state.leftOrgId || ''),
    totalLoaded: lastRows.length,
    rows: applyClientFilters(lastRows),
    filters: {
      user: String(appliedFilters.user || ''),
      userLabel: appliedFilters.user ? String(user?.selectedOptions?.[0]?.textContent || '') : '',
      section: String(appliedFilters.section || ''),
      action: String(appliedFilters.action || ''),
      text: String(appliedFilters.text || '')
    },
    range: {
      since: String(since?.value || ''),
      until: String(until?.value || ''),
      sinceIso: toUtcIsoFromLocalDateTime(since?.value) || '',
      untilIsNow: !!dateRangePicker?.until?.isNowMode
    }
  };
}

export function loadAuditTrailForLogi(options) {
  return runPanelRead(options, {
    selectedOrgs: () => [state.leftOrgId],
    run: () => loadAuditTrail(),
    read: () => getSetupAuditTrailLogiState(),
    revision: () => lastRows
  });
}
