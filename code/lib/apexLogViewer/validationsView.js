import { escapeHtml } from '../../../shared/htmlEscape.js';
import {
  APEX_LOG_PREVIEW,
  filterRowsByQuery,
  mountPreviewTable,
  renderSummaryChips,
  wireSearchFilter
} from './analysisTableUtils.js';
import { panelSectionHeading, wirePanelHelpButtons, emptyCardHtml } from './panelSectionHeading.js';

/**
 * @param {HTMLElement} mount
 * @param {object} parsed
 * @param {(line: number) => void} onJump
 * @param {(key: string) => string} t
 */
/**
 * El log emite la regla (VALIDATION_RULE) y su resultado (VALIDATION_PASS/FAIL) en líneas
 * distintas. Se unen en una fila por regla evaluada para que cada fila diga "regla → resultado".
 * Los fallos van primero porque son lo que hay que revisar.
 * @param {object[]} raw
 */
export function pairValidationResults(raw) {
  const rows = [];
  let pending = null;
  for (const v of raw || []) {
    if (v.kind === 'rule') {
      if (pending) rows.push(pending);
      pending = { line: v.line, ruleId: v.ruleId, name: v.name || v.ruleId || '', result: '', resultLine: 0 };
    } else if (v.kind === 'pass' || v.kind === 'fail') {
      if (pending && !pending.result) {
        pending.result = v.kind;
        pending.resultLine = v.line;
        rows.push(pending);
        pending = null;
      } else {
        rows.push({ line: v.line, ruleId: '', name: '', result: v.kind, resultLine: v.line });
      }
    }
  }
  if (pending) rows.push(pending);
  return rows.sort((a, b) => (a.result === 'fail' ? 0 : 1) - (b.result === 'fail' ? 0 : 1) || a.line - b.line);
}

export function renderValidationsView(mount, parsed, onJump, t) {
  if (!mount) return;
  const validations = pairValidationResults(parsed?.validations || []);

  mount.innerHTML = `
    ${panelSectionHeading('validations', t('apexLogViewer.tab.validations'), t)}
    <div class="apex-log-panel-toolbar apex-log-panel-toolbar--stack">
      <input type="search" class="apex-log-filter" id="apexLogValidationsFilter"
        placeholder="${escapeHtml(t('apexLogViewer.filter.validationsPlaceholder'))}" />
      <div class="apex-log-summary-chips" id="apexLogValidationsSummary"></div>
    </div>
    <div class="apex-log-table-wrap apex-log-panel-content" id="apexLogValidationsWrap">
      <table class="apex-log-data-table">
        <thead><tr>
          <th>${escapeHtml(t('apexLogViewer.col.result'))}</th>
          <th>${escapeHtml(t('apexLogViewer.col.name'))}</th>
          <th>${escapeHtml(t('apexLogViewer.col.line'))}</th>
        </tr></thead>
        <tbody id="apexLogValidationsBody"></tbody>
      </table>
    </div>`;

  const valBody = mount.querySelector('#apexLogValidationsBody');
  const tableWrap = mount.querySelector('#apexLogValidationsWrap');
  const filter = mount.querySelector('#apexLogValidationsFilter');
  const summary = mount.querySelector('#apexLogValidationsSummary');

  /** @type {ReturnType<typeof mountPreviewTable> | null} */
  let preview = null;

  const resultCell = (v) => {
    if (v.result === 'fail') return `<span class="apex-log-status-pill apex-log-status-pill--fail">✕ ${escapeHtml(t('apexLogViewer.validation.fail'))}</span>`;
    if (v.result === 'pass') return `<span class="apex-log-status-pill apex-log-status-pill--pass">✓ ${escapeHtml(t('apexLogViewer.validation.pass'))}</span>`;
    return `<span class="apex-log-status-pill">${escapeHtml(t('apexLogViewer.validation.noResult'))}</span>`;
  };

  function paint(list) {
    if (!valBody) return;
    const fails = list.filter((v) => v.result === 'fail').length;
    const passes = list.filter((v) => v.result === 'pass').length;
    renderSummaryChips(summary, [
      { label: t('apexLogViewer.summary.validationCount'), value: String(list.length) },
      { label: t('apexLogViewer.validation.passCount'), value: String(passes) },
      { label: t('apexLogViewer.summary.validationFails'), value: String(fails) }
    ]);
    if (!list.length) {
      valBody.innerHTML = `<tr><td colspan="3" class="apex-log-empty">${emptyCardHtml(t('apexLogViewer.empty.validations'))}</td></tr>`;
      tableWrap?.querySelector('.apex-log-show-more-wrap')?.remove();
      return;
    }
    if (!preview) {
      preview = mountPreviewTable(valBody, tableWrap, list, APEX_LOG_PREVIEW.tableRows, {
        rowHtmlFn: (v) => `<tr data-line="${v.resultLine || v.line}" tabindex="0" role="button" class="${v.result === 'fail' ? 'apex-log-row--fail' : ''}">
            <td>${resultCell(v)}</td>
            <td>${escapeHtml(v.name || v.ruleId || '—')}</td>
            <td>${v.line}</td>
          </tr>`,
        emptyHtml: `<tr><td colspan="3" class="apex-log-empty">${emptyCardHtml(t('apexLogViewer.empty.validations'))}</td></tr>`,
        t,
        onJump
      });
    } else {
      preview.setRows(list);
    }
  }

  function applyFilter() {
    paint(
      filterRowsByQuery(validations, filter?.value, (v) => `${v.name} ${v.ruleId} ${v.result}`)
    );
  }

  wireSearchFilter(filter, applyFilter);
  applyFilter();
  wirePanelHelpButtons(mount, t);
}
