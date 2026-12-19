import { escapeHtml } from '../../../shared/htmlEscape.js';
import { formatLocalDateTimeParts } from '../../../shared/dateDisplay.js';
import { getDateDisplayFormat } from '../../../shared/extensionSettings.js';
import {
  APEX_LOG_PREVIEW,
  bindLogTableRowNavigation,
  createPreviewController,
  filterRowsByQuery,
  mountShowMoreFooter,
  renderSummaryChips,
  wireSearchFilter
} from './analysisTableUtils.js';
import { panelSectionHeading } from './panelSectionHeading.js';

/**
 * @typedef {{
 *   id: string, createdDate: string, sameUser: boolean, values: Record<string, unknown>,
 *   source?: 'org'|'log', line?: number, time?: string, truncatedFields?: string[]
 * }} CustomLogRecord
 * @typedef {{
 *   objectApiName: string, fields: string[], records: CustomLogRecord[], truncated: boolean,
 *   error: string, source?: 'org'|'log'
 * }} CustomLogObjectResult
 * @typedef {{ status: 'idle'|'loading'|'ready'|'error'|'unavailable', objects?: CustomLogObjectResult[], error?: string }} CustomLogsState
 */

/** @param {string} iso */
function formatCreated(iso) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return iso || '—';
  return formatLocalDateTimeParts(
    {
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      day: d.getDate(),
      hour: d.getHours(),
      minute: d.getMinutes(),
      second: d.getSeconds()
    },
    getDateDisplayFormat(),
    { includeSeconds: true }
  );
}

function displayValue(v) {
  if (v == null || v === '') return '—';
  return String(v);
}

/**
 * Combina lo consultado en la org con lo que el propio log vuelca (APEX_CODE FINEST).
 * Si la org devuelve registros se usan esos (valores completos); si no —test revertido, log
 * local, error de consulta— se usan los del log para no dejar la vista vacía.
 * @param {CustomLogObjectResult[]} orgObjects
 * @param {CustomLogObjectResult[]} logObjects
 * @returns {CustomLogObjectResult[]}
 */
export function mergeCustomLogSources(orgObjects, logObjects) {
  const byName = new Map((logObjects || []).map((o) => [o.objectApiName.toLowerCase(), o]));
  const out = [];
  const seen = new Set();
  for (const org of orgObjects || []) {
    const key = org.objectApiName.toLowerCase();
    seen.add(key);
    const fromLog = byName.get(key);
    if (org.records?.length || !fromLog?.records?.length) {
      out.push({ ...org, source: 'org', records: (org.records || []).map((r) => ({ ...r, source: 'org' })) });
    } else {
      out.push({ ...fromLog, source: 'log' });
    }
  }
  for (const log of logObjects || []) {
    if (!seen.has(log.objectApiName.toLowerCase())) out.push({ ...log, source: 'log' });
  }
  return out;
}

/**
 * @param {HTMLElement} mount
 * @param {CustomLogsState} state
 * @param {(key: string, params?: object) => string} t
 * @param {{ onRetry?: () => void, recordUrl?: (id: string) => string, isTestRun?: boolean, onJump?: (line: number) => void }} [opts]
 */
export function renderCustomLogsView(mount, state, t, opts = {}) {
  if (!mount) return;
  const heading = panelSectionHeading('customLogs', t('apexLogViewer.tab.customLogs'));
  const emptyCard = (body, role = '') =>
    `${heading}<div class="apex-log-empty apex-log-custom-logs-empty"${role ? ` role="${role}"` : ''}>${body}</div>`;

  if (state.status === 'loading' || state.status === 'idle') {
    mount.innerHTML = emptyCard(`<p>${escapeHtml(t('apexLogViewer.customLogs.loading'))}</p>`, 'status');
    return;
  }
  if (state.status === 'unavailable') {
    mount.innerHTML = emptyCard(`<p>${escapeHtml(t('apexLogViewer.customLogs.unavailable'))}</p>`);
    return;
  }
  if (state.status === 'error') {
    mount.innerHTML = emptyCard(
      `<p>${escapeHtml(t('apexLogViewer.customLogs.loadError'))}${state.error ? `: ${escapeHtml(state.error)}` : ''}</p>
       ${opts.onRetry ? `<button type="button" class="apex-log-gantt-action" id="apexLogCustomLogsRetry">${escapeHtml(t('apexLogViewer.customLogs.retry'))}</button>` : ''}`,
      'alert'
    );
    mount.querySelector('#apexLogCustomLogsRetry')?.addEventListener('click', () => opts.onRetry?.());
    return;
  }

  const objects = state.objects || [];
  if (!objects.length) {
    mount.innerHTML = emptyCard(`<p>${escapeHtml(t('apexLogViewer.customLogs.notConfigured'))}</p>`);
    return;
  }

  let activeIdx = Math.max(0, objects.findIndex((o) => o.records.length));
  mount.innerHTML = `
    ${heading}
    <div class="apex-log-panel-toolbar apex-log-panel-toolbar--stack apex-log-custom-logs-toolbar">
      <div class="apex-log-custom-logs-toolbar-row">
        ${objects.length > 1
          ? `<select class="apex-log-filter-select" id="apexLogCustomLogsObject" aria-label="${escapeHtml(t('apexLogViewer.customLogs.object'))}">
              ${objects.map((o, i) => `<option value="${i}"${i === activeIdx ? ' selected' : ''}>${escapeHtml(o.objectApiName)} (${o.records.length}${o.truncated ? '+' : ''})</option>`).join('')}
            </select>`
          : ''}
        <input type="search" class="apex-log-filter" id="apexLogCustomLogsFilter"
          placeholder="${escapeHtml(t('apexLogViewer.customLogs.filterPlaceholder'))}" />
      </div>
      <div class="apex-log-custom-logs-toolbar-row">
        <label class="apex-log-custom-logs-user-toggle" id="apexLogCustomLogsSameUserWrap">
          <input type="checkbox" id="apexLogCustomLogsSameUser" checked />
          <span>${escapeHtml(t('apexLogViewer.customLogs.onlyLogUser'))}</span>
        </label>
        <div class="apex-log-summary-chips" id="apexLogCustomLogsSummary"></div>
      </div>
    </div>
    <p class="apex-log-custom-logs-hint" id="apexLogCustomLogsSourceHint"></p>
    <div class="apex-log-table-wrap" id="apexLogCustomLogsWrap"></div>`;

  const objectSelect = mount.querySelector('#apexLogCustomLogsObject');
  const filter = mount.querySelector('#apexLogCustomLogsFilter');
  const sameUser = mount.querySelector('#apexLogCustomLogsSameUser');
  const sameUserWrap = mount.querySelector('#apexLogCustomLogsSameUserWrap');
  const summary = mount.querySelector('#apexLogCustomLogsSummary');
  const sourceHint = mount.querySelector('#apexLogCustomLogsSourceHint');
  const wrap = mount.querySelector('#apexLogCustomLogsWrap');
  const previewCtrl = createPreviewController(APEX_LOG_PREVIEW.tableRows);

  function paint() {
    if (!wrap) return;
    const obj = objects[activeIdx];
    if (!obj) return;
    const fromLog = obj.source === 'log';
    // El filtro de usuario solo tiene sentido con registros de la org (el log es de un único usuario).
    if (sameUserWrap) sameUserWrap.hidden = fromLog;
    if (sourceHint) {
      sourceHint.textContent = fromLog
        ? t(opts.isTestRun ? 'apexLogViewer.customLogs.fromLogTestHint' : 'apexLogViewer.customLogs.fromLogHint')
        : t('apexLogViewer.customLogs.windowHint');
    }

    if (obj.error && !obj.records.length) {
      renderSummaryChips(summary, []);
      wrap.innerHTML = `<div class="apex-log-empty apex-log-custom-logs-empty" role="alert"><p>${escapeHtml(t('apexLogViewer.customLogs.queryError', { object: obj.objectApiName }))}: ${escapeHtml(obj.error)}</p></div>`;
      return;
    }
    let rows = obj.records;
    if (!fromLog && sameUser?.checked) rows = rows.filter((r) => r.sameUser);
    rows = filterRowsByQuery(rows, filter?.value, (r) =>
      obj.fields.map((f) => displayValue(r.values?.[f])).join(' ')
    );
    renderSummaryChips(summary, [
      { label: t('apexLogViewer.customLogs.count'), value: `${rows.length}${obj.truncated ? '+' : ''}` },
      {
        label: t('apexLogViewer.customLogs.source'),
        value: t(fromLog ? 'apexLogViewer.customLogs.sourceLog' : 'apexLogViewer.customLogs.sourceOrg'),
        tone: fromLog ? 'warning' : ''
      }
    ]);
    if (!rows.length) {
      const hint = opts.isTestRun && !obj.records.length
        ? `<p class="apex-log-custom-logs-empty-hint">${escapeHtml(t('apexLogViewer.customLogs.testRunHint', { object: obj.objectApiName }))}</p>`
        : '';
      wrap.innerHTML = `<div class="apex-log-empty apex-log-custom-logs-empty"><p>${escapeHtml(t('apexLogViewer.customLogs.empty', { object: obj.objectApiName }))}</p>${hint}</div>`;
      return;
    }
    const visible = previewCtrl.slice(rows);
    const firstCol = fromLog ? t('apexLogViewer.col.line') : t('apexLogViewer.customLogs.createdDate');
    const head = [
      `<th scope="col" class="apex-log-custom-logs-col-first">${escapeHtml(firstCol)}</th>`,
      ...obj.fields.map((f) => `<th scope="col">${escapeHtml(f)}</th>`)
    ].join('');
    const truncatedLabel = t('apexLogViewer.customLogs.truncated');
    const body = visible
      .map((r) => {
        let firstCell;
        if (fromLog) {
          firstCell = `<span class="apex-log-custom-logs-line">L${Number(r.line) || '—'}</span>${r.time ? `<span class="apex-log-custom-logs-time">${escapeHtml(r.time)}</span>` : ''}`;
        } else {
          const url = r.id && opts.recordUrl ? opts.recordUrl(r.id) : '';
          const date = escapeHtml(formatCreated(r.createdDate));
          firstCell = url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${date}</a>` : date;
        }
        const truncated = new Set(r.truncatedFields || []);
        const cells = obj.fields
          .map((f) => {
            const value = displayValue(r.values?.[f]);
            const empty = value === '—';
            const badge = truncated.has(f)
              ? ` <span class="apex-log-custom-logs-trunc" title="${escapeHtml(truncatedLabel)}">${escapeHtml(truncatedLabel)}</span>`
              : '';
            return `<td class="apex-log-cell-query apex-log-custom-logs-cell${empty ? ' is-empty' : ''}">${escapeHtml(value)}${badge}</td>`;
          })
          .join('');
        const nav = fromLog && r.line ? ` data-line="${Number(r.line)}" tabindex="0" role="button"` : '';
        return `<tr${nav}><td class="apex-log-custom-logs-col-first">${firstCell}</td>${cells}</tr>`;
      })
      .join('');
    wrap.innerHTML = `<table class="apex-log-data-table apex-log-custom-logs-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
    if (fromLog && opts.onJump) bindLogTableRowNavigation(wrap.querySelectorAll('tr[data-line]'), opts.onJump);
    mountShowMoreFooter(wrap, previewCtrl, rows.length, APEX_LOG_PREVIEW.tableRows, t, paint);
  }

  const reset = () => {
    previewCtrl.reset();
    paint();
  };
  objectSelect?.addEventListener('change', () => {
    activeIdx = Number(objectSelect.value) || 0;
    reset();
  });
  wireSearchFilter(filter, reset);
  sameUser?.addEventListener('change', reset);
  paint();
}
