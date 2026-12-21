import { escapeHtml } from '../../../shared/htmlEscape.js';
import { formatMs } from '../../../shared/apexLogParser.js';
import {
  APEX_LOG_PREVIEW,
  avgDurationMs,
  createPreviewController,
  filterRowsByQuery,
  mountPreviewTable,
  mountShowMoreFooter,
  renderSummaryChips,
  wireSearchFilter
} from './analysisTableUtils.js';
import { panelSectionHeading, wirePanelHelpButtons, emptyCardHtml } from './panelSectionHeading.js';
import { showToast } from '../../ui/toast.js';

function truncateQuery(query, max = 72) {
  const compact = String(query || '').replace(/\s+/g, ' ').trim();
  if (compact.length <= max) return compact;
  return `${compact.slice(0, max - 1)}…`;
}

function renderDuplicateItem(d, t) {
  const avgMs = d.count > 0 ? d.totalDurationMs / d.count : 0;
  const query = truncateQuery(d.query);
  return `<button type="button" class="apex-log-soql-dupe-item" data-dupe-key="${escapeHtml(d.key)}" title="${escapeHtml(d.query)}">
    <span class="apex-log-soql-dupe-count">${escapeHtml(t('apexLogViewer.soql.duplicateRuns', { count: d.count }))}</span>
    <span class="apex-log-soql-dupe-query">${escapeHtml(query)}</span>
    <span class="apex-log-soql-dupe-meta">${escapeHtml(
      t('apexLogViewer.soql.duplicateStats', {
        total: formatMs(d.totalDurationMs),
        avg: formatMs(avgMs)
      })
    )}</span>
  </button>`;
}

/**
 * @param {HTMLElement} mount
 * @param {object} parsed
 * @param {(line: number) => void} onJump
 * @param {(key: string) => string} t
 */
export function renderSoqlView(mount, parsed, onJump, t) {
  if (!mount) return;
  const rows = parsed?.soql || [];
  const countedRows = rows.filter((r) => r.countsTowardSoqlLimit);
  const exemptRows = rows.filter((r) => !r.countsTowardSoqlLimit);
  const duplicates = parsed?.soqlDuplicates || [];
  const governor = parsed?.soqlGovernor || {};
  const peakMax = governor.peakMax ?? parsed?.limitPeak?.SOQL?.max;
  // Límite por transacción: el pico de LIMIT_USAGE es el valor que Salesforce aplica.
  const peakUsed = governor.peakUsed ?? parsed?.limitPeak?.SOQL?.used;
  const dupeCtrl = createPreviewController(APEX_LOG_PREVIEW.soqlDuplicates);

  mount.innerHTML = `
    ${panelSectionHeading('soql', t('apexLogViewer.tab.soql'), t)}
    <div class="apex-log-panel-toolbar apex-log-panel-toolbar--stack">
      <input type="search" class="apex-log-filter" id="apexLogSoqlFilter"
        placeholder="${escapeHtml(t('apexLogViewer.filter.soqlPlaceholder'))}" />
      <div class="apex-log-summary-chips" id="apexLogSoqlSummary"></div>
    </div>
    ${
      duplicates.length
        ? `<div class="apex-log-soql-dupes" id="apexLogSoqlDupes">
        <h3>${escapeHtml(t('apexLogViewer.soql.duplicates'))}</h3>
        <p class="apex-log-soql-dupes-hint">${escapeHtml(t('apexLogViewer.soql.duplicatesHint'))}</p>
        <div class="apex-log-soql-dupes-list" id="apexLogSoqlDupesList"></div>
      </div>`
        : ''
    }
    <div class="apex-log-summary-section">
      <h3>${escapeHtml(t('apexLogViewer.soql.countedSection'))}</h3>
      <p class="apex-log-soql-section-hint">${escapeHtml(t('apexLogViewer.soql.countedHint'))}</p>
      <div class="apex-log-table-wrap" id="apexLogSoqlCountedWrap">
        <table class="apex-log-data-table">
          <thead>
            <tr>
              <th>${escapeHtml(t('apexLogViewer.col.line'))}</th>
              <th>${escapeHtml(t('apexLogViewer.col.duration'))}</th>
              <th>${escapeHtml(t('apexLogViewer.col.rows'))}</th>
              <th>${escapeHtml(t('apexLogViewer.col.context'))}</th>
              <th>${escapeHtml(t('apexLogViewer.col.aggregations'))}</th>
              <th>${escapeHtml(t('apexLogViewer.col.query'))}</th>
              <th></th>
            </tr>
          </thead>
          <tbody id="apexLogSoqlBody"></tbody>
        </table>
      </div>
    </div>
    <div class="apex-log-summary-section apex-log-soql-exempt-section">
      <h3>${escapeHtml(t('apexLogViewer.soql.exemptSection'))}</h3>
      <p class="apex-log-soql-section-hint">${escapeHtml(t('apexLogViewer.soql.exemptHint'))}</p>
      <div class="apex-log-table-wrap" id="apexLogSoqlExemptWrap">
        <table class="apex-log-data-table">
          <thead>
            <tr>
              <th>${escapeHtml(t('apexLogViewer.col.line'))}</th>
              <th>${escapeHtml(t('apexLogViewer.col.duration'))}</th>
              <th>${escapeHtml(t('apexLogViewer.col.rows'))}</th>
              <th>${escapeHtml(t('apexLogViewer.col.context'))}</th>
              <th>${escapeHtml(t('apexLogViewer.col.reason'))}</th>
              <th>${escapeHtml(t('apexLogViewer.col.query'))}</th>
              <th></th>
            </tr>
          </thead>
          <tbody id="apexLogSoqlExemptBody"></tbody>
        </table>
      </div>
    </div>`;
  const tbody = mount.querySelector('#apexLogSoqlBody');
  const exemptTbody = mount.querySelector('#apexLogSoqlExemptBody');
  const countedWrap = mount.querySelector('#apexLogSoqlCountedWrap');
  const exemptWrap = mount.querySelector('#apexLogSoqlExemptWrap');
  const filter = mount.querySelector('#apexLogSoqlFilter');
  const summary = mount.querySelector('#apexLogSoqlSummary');
  const dupeSection = mount.querySelector('#apexLogSoqlDupes');
  const dupeList = mount.querySelector('#apexLogSoqlDupesList');

  /** @type {ReturnType<typeof mountPreviewTable> | null} */
  let countedPreview = null;
  /** @type {ReturnType<typeof mountPreviewTable> | null} */
  let exemptPreview = null;

  function paintDuplicates() {
    if (!dupeList || !dupeSection) return;
    const visible = dupeCtrl.slice(duplicates);
    dupeList.innerHTML = visible.map((d) => renderDuplicateItem(d, t)).join('');
    dupeList.querySelectorAll('.apex-log-soql-dupe-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-dupe-key');
        const dupe = duplicates.find((d) => d.key === key);
        if (!dupe || !filter) return;
        filter.value = truncateQuery(dupe.query, 120);
        applyFilter();
        filter.focus();
      });
    });
    mountShowMoreFooter(
      dupeSection,
      dupeCtrl,
      duplicates.length,
      APEX_LOG_PREVIEW.soqlDuplicates,
      t,
      paintDuplicates
    );
  }

  function updateSummary(countedList, exemptList) {
    const totalRows = countedList.reduce((s, r) => s + (r.rows || 0), 0);
    const totalMs = countedList.reduce((s, r) => s + (r.durationMs || 0), 0);
    const withAggs = countedList.filter((r) => (r.aggregations || 0) > 0).length;
    // Pico por transacción frente al límite (100/200). Si no hay LIMIT_USAGE, no se inventa un pico.
    const countedLabel = peakMax && peakUsed != null
      ? `${peakUsed} / ${peakMax}`
      : String(countedList.length);
    const peakPct = peakMax && peakUsed != null ? Math.round((peakUsed / peakMax) * 100) : 0;
    const total = countedList.length + exemptList.length;
    renderSummaryChips(summary, [
      // 1) El número que importa: lo que Salesforce limita, en una transacción.
      { label: t('apexLogViewer.soql.chipPeak'), value: countedLabel, hint: t('apexLogViewer.soql.chipPeakHint'), tone: peakPct >= 80 ? 'danger' : peakPct >= 50 ? 'warn' : '' },
      // 2) Cuántas consultas hay en todo el log. Solo si aporta: si coincide con el pico es lo mismo.
      countedList.length !== peakUsed
        ? { label: t('apexLogViewer.soql.chipCounted'), value: String(countedList.length), hint: t('apexLogViewer.soql.chipCountedHint') }
        : null,
      { label: t('apexLogViewer.soql.chipExempt'), value: String(exemptList.length), hint: t('apexLogViewer.soql.chipExemptHint') },
      { label: t('apexLogViewer.soql.chipTotal'), value: String(total), hint: t('apexLogViewer.soql.chipTotalHint') },
      { label: t('apexLogViewer.summary.rows'), value: String(totalRows) },
      { label: t('apexLogViewer.summary.totalDuration'), value: formatMs(totalMs) },
      { label: t('apexLogViewer.summary.avgDuration'), value: formatMs(avgDurationMs(totalMs, countedList.length)) },
      withAggs ? { label: t('apexLogViewer.summary.aggregations'), value: String(withAggs) } : null,
      duplicates.length ? { label: t('apexLogViewer.summary.duplicateGroups'), value: String(duplicates.length), tone: 'warn', hint: t('apexLogViewer.soql.chipDuplicatesHint') } : null
    ]);
  }

  function paintCountedTable(list) {
    if (!tbody) return;
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="apex-log-empty">${emptyCardHtml(t('apexLogViewer.empty.soql'))}</td></tr>`;
      countedWrap?.querySelector('.apex-log-show-more-wrap')?.remove();
      return;
    }
    if (!countedPreview) {
      countedPreview = mountPreviewTable(tbody, countedWrap, list, APEX_LOG_PREVIEW.tableRows, {
        // Sin role="button": la fila contiene el botón "Copiar" y un control interactivo no puede
        // anidarse en otro (WCAG 4.1.2). Sigue siendo navegable: tabindex + clic/Enter en la fila.
        rowHtmlFn: (r) => `<tr data-line="${r.line}" tabindex="0">
          <td>${r.line}</td>
          <td>${escapeHtml(formatMs(r.durationMs || 0))}</td>
          <td>${r.rows ?? 0}</td>
          <td class="apex-log-cell-context">${escapeHtml(r.context || '—')}</td>
          <td>${r.aggregations ?? 0}</td>
          <td class="apex-log-cell-query">${escapeHtml(r.query)}</td>
          <td><button type="button" class="apex-log-copy-btn" data-query="${escapeHtml(r.query)}">${escapeHtml(t('apexLogViewer.soql.copy'))}</button></td>
        </tr>`,
        emptyHtml: `<tr><td colspan="7" class="apex-log-empty">${emptyCardHtml(t('apexLogViewer.empty.soql'))}</td></tr>`,
        t,
        onJump
      });
    } else {
      countedPreview.setRows(list);
    }
    wireCopyButtons(countedWrap);
  }

  function paintExemptTable(list) {
    if (!exemptTbody) return;
    if (!list.length) {
      exemptTbody.innerHTML = `<tr><td colspan="7" class="apex-log-empty">${emptyCardHtml(t('apexLogViewer.empty.soqlExempt'))}</td></tr>`;
      exemptWrap?.querySelector('.apex-log-show-more-wrap')?.remove();
      return;
    }
    if (!exemptPreview) {
      exemptPreview = mountPreviewTable(exemptTbody, exemptWrap, list, APEX_LOG_PREVIEW.tableRows, {
        rowHtmlFn: (r) => {
          const reasonKey = `apexLogViewer.soql.exemptReason.${r.exemptReason || 'exemptOther'}`;
          return `<tr data-line="${r.line}" tabindex="0">
          <td>${r.line}</td>
          <td>${escapeHtml(formatMs(r.durationMs || 0))}</td>
          <td>${r.rows ?? 0}</td>
          <td class="apex-log-cell-context">${escapeHtml(r.context || '—')}</td>
          <td>${escapeHtml(t(reasonKey))}</td>
          <td class="apex-log-cell-query">${escapeHtml(r.query)}</td>
          <td><button type="button" class="apex-log-copy-btn" data-query="${escapeHtml(r.query)}">${escapeHtml(t('apexLogViewer.soql.copy'))}</button></td>
        </tr>`;
        },
        emptyHtml: `<tr><td colspan="7" class="apex-log-empty">${emptyCardHtml(t('apexLogViewer.empty.soqlExempt'))}</td></tr>`,
        t,
        onJump
      });
    } else {
      exemptPreview.setRows(list);
    }
    wireCopyButtons(exemptWrap);
  }

  function wireCopyButtons(root) {
    root?.querySelectorAll('.apex-log-copy-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const text = btn.getAttribute('data-query') || '';
        navigator.clipboard?.writeText(text).then(() => {
          showToast(t('queryExplorer.linkCopied'), 'info');
        }).catch(() => {});
      });
    });
  }

  function applyFilter() {
    const needle = filter?.value;
    const filteredCounted = filterRowsByQuery(
      countedRows,
      needle,
      (r) => `${r.line} ${r.query} ${r.rows} ${r.durationMs} ${r.context}`
    );
    const filteredExempt = filterRowsByQuery(
      exemptRows,
      needle,
      (r) => `${r.line} ${r.query} ${r.rows} ${r.durationMs} ${r.context} ${r.exemptReason}`
    );
    updateSummary(filteredCounted, filteredExempt);
    paintCountedTable(filteredCounted);
    paintExemptTable(filteredExempt);
  }

  if (duplicates.length) paintDuplicates();
  wireSearchFilter(filter, applyFilter);
  applyFilter();
  wirePanelHelpButtons(mount, t);
}
