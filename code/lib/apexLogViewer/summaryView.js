import { escapeHtml } from '../../../shared/htmlEscape.js';
import { formatMs, formatLogSize } from '../../../shared/apexLogParser.js';
import { APEX_LOG_PREVIEW, createPreviewController, mountShowMoreFooter } from './analysisTableUtils.js';
import { wirePanelHelpButtons } from './panelSectionHeading.js';

const LIMIT_KEYS = ['SOQL', 'SOQL_ROWS', 'DML', 'DML_ROWS', 'CPU', 'HEAP', 'CALLOUT'];

/**
 * @param {string} instanceUrl
 * @param {string} id
 * @param {string} prefix
 */
function recordUrl(instanceUrl, id, prefix) {
  if (!instanceUrl || !id) return '';
  const base = String(instanceUrl).replace(/\/$/, '');
  const paths = {
    '001': `/lightning/r/Account/${id}/view`,
    '500': `/lightning/r/Case/${id}/view`,
    '005': `/lightning/r/User/${id}/view`,
    '003': `/lightning/r/Contact/${id}/view`
  };
  const path = paths[prefix] || `/${id}`;
  return `${base}${path}`;
}

/** @param {string} label */
function isGenericExecutionLabel(label) {
  return /^\s*(EXECUTION_STARTED|Ejecución|Execution)\s*$/i.test(String(label || ''));
}

/**
 * @param {number} pct
 */
function limitTone(pct) {
  if (pct >= 80) return 'danger';
  if (pct >= 50) return 'warn';
  return 'ok';
}

/**
 * @param {object} parsed
 */
function buildSummaryContext(parsed) {
  const scopedExec = parsed.scopedExecution;
  const singleExec = (parsed.executions || []).length === 1 ? parsed.executions[0] : null;
  const entry = scopedExec
    ? scopedExec.codeUnitLabel || scopedExec.label || ''
    : singleExec
      ? singleExec.codeUnitLabel || singleExec.label || ''
      : '';
  const errors = (parsed.issues || []).filter((i) => i.type === 'error');
  const warnings = (parsed.issues || []).filter((i) => i.type === 'warning');
  const truncated = warnings.some((i) => i.summary === 'Log truncado');
  // Puntos lentos con nombre útil: se descartan los nodos genéricos de ejecución
  // (EXECUTION_STARTED) porque solo repiten la duración total sin decir qué se ejecutó.
  const logTotalMs = parsed.meta?.durationMs || 0;
  const candidates = [...(parsed.timeline || [])]
    .filter((ev) => ev.durationMs > 0 && !isGenericExecutionLabel(ev.label))
    // Lo que dura prácticamente todo el log es la propia entrada (ya está en la cabecera).
    // depth 1 = ejecución, depth 2 = su unidad de entrada (la raíz no se aplana).
    .filter((ev) => !(logTotalMs > 0 && ev.durationMs >= logTotalMs * 0.97 && ev.depth <= 2))
    .sort((a, b) => b.durationMs - a.durationMs);
  // 1) Quitar el mismo trabajo visto un nivel más abajo (insertListDML → DML Op:Insert).
  const distinct = [];
  for (const ev of candidates) {
    const nestedDuplicate = distinct.some((kept) =>
      Number(ev.startNs) >= Number(kept.startNs) && Number(ev.endNs) <= Number(kept.endNs) &&
      ev.durationMs >= kept.durationMs * 0.9);
    if (!nestedDuplicate) distinct.push(ev);
  }
  // 2) Agrupar llamadas repetidas al mismo método: "insertDML · 4 llamadas" dice más que
  //    cuatro filas iguales. La línea de salto es la de la llamada más lenta.
  const groups = new Map();
  for (const ev of distinct) {
    const g = groups.get(ev.label);
    if (g) { g.durationMs += ev.durationMs; g.calls += 1; }
    else groups.set(ev.label, { ...ev, calls: 1 });
  }
  const slowest = [...groups.values()].sort((a, b) => b.durationMs - a.durationMs).slice(0, 5);
  const totalMs = parsed.meta?.durationMs || 0;
  const limitPeak = parsed.limitPeak || {};
  const allLimits = LIMIT_KEYS.map((key) => {
    const p = limitPeak[key];
    if (!p?.max) return { key, used: 0, max: 0, pct: 0, line: 0 };
    const pct = Math.round((p.used / p.max) * 100);
    return { key, used: p.used, max: p.max, pct, line: p.line };
  });
  const limitsAtRisk = allLimits.filter((l) => l.max > 0 && l.pct >= 50).sort((a, b) => b.pct - a.pct);
  const records = parsed.records || {};
  const recordCounts = [
    { label: 'Account', ids: records.accounts, prefix: '001' },
    { label: 'Case', ids: records.cases, prefix: '500' },
    { label: 'Contact', ids: records.contacts, prefix: '003' },
    { label: 'User', ids: records.users, prefix: '005' }
  ].filter((r) => (r.ids || []).length > 0);
  return {
    entry,
    errors,
    warnings,
    truncated,
    slowest,
    totalMs,
    allLimits,
    limitsAtRisk,
    recordCounts,
    duplicateGroups: (parsed.soqlDuplicates || []).length,
    soqlExempt: parsed.soqlGovernor?.exempt ?? 0,
    debugCount: (parsed.userDebug || []).length
  };
}

/**
 * @param {ReturnType<typeof buildSummaryContext>} ctx
 * @param {(key: string, params?: object) => string} t
 */
function renderHeroBanner(ctx, t) {
  let tone = 'ok';
  let title = t('apexLogViewer.summary.heroOk');
  let detail = ctx.entry ? t('apexLogViewer.summary.heroOkDetail', { entry: ctx.entry }) : '';
  let cta = '';
  if (ctx.errors.length) {
    tone = 'error';
    const first = ctx.errors[0];
    title = t('apexLogViewer.summary.heroErrors', { count: ctx.errors.length });
    // El mensaje de la excepción es lo primero que necesita quien abre el log.
    // Se quita el prefijo crudo del evento ("[12]|"), que es ruido para quien lo lee.
    detail = String(first.description || first.summary || '')
      .split('\n')[0]
      .replace(/^\s*\[\d+\]\|\s*/, '')
      .slice(0, 220);
    cta = `<button type="button" class="apex-log-summary-hero-cta" data-line="${first.line || 0}">${escapeHtml(t('apexLogViewer.summary.viewFirstError'))}</button>
      <button type="button" class="apex-log-summary-hero-cta apex-log-summary-hero-cta--secondary" data-tab="errors">${escapeHtml(t('apexLogViewer.summary.viewAllErrors'))}</button>`;
  } else if (ctx.truncated) {
    tone = 'warn';
    title = t('apexLogViewer.summary.statusTruncated');
    detail = t('apexLogViewer.summary.heroTruncatedDetail');
  } else if (ctx.warnings.length) {
    tone = 'warn';
    title = t('apexLogViewer.summary.statusWarnings', { count: ctx.warnings.length });
  }
  const statusText = tone === 'error' ? t('apexLogViewer.summary.verdictError') : tone === 'warn' ? t('apexLogViewer.summary.verdictWarn') : t('apexLogViewer.summary.verdictOk');
  return `<section class="apex-log-summary-hero apex-log-summary-hero--${tone}" aria-live="polite">
    <span class="apex-log-summary-hero-icon" aria-hidden="true">${tone === 'error' ? '✕' : tone === 'warn' ? '!' : '✓'}</span>
    <div class="apex-log-summary-hero-body">
      <span class="apex-log-summary-hero-kicker">${escapeHtml(statusText)}</span>
      <strong>${escapeHtml(title)}</strong>
      ${detail ? `<p class="apex-log-summary-hero-detail">${escapeHtml(detail)}</p>` : ''}
      ${cta ? `<div class="apex-log-summary-hero-actions">${cta}</div>` : ''}
    </div>
    <button type="button" class="apex-log-panel-help apex-log-summary-hero-help" data-tab-help="summary" title="${escapeHtml(t('apexLogViewer.help.panelButton'))}" aria-label="${escapeHtml(t('apexLogViewer.help.panelButton'))}">?</button>
  </section>`;
}

/**
 * @param {ReturnType<typeof buildSummaryContext>} ctx
 * @param {(key: string) => string} t
 */
/** Etiqueta legible de cada gobernador (la clave técnica va en el tooltip). */
const LIMIT_LABEL_KEYS = {
  SOQL: 'apexLogViewer.limit.SOQL',
  SOQL_ROWS: 'apexLogViewer.limit.SOQL_ROWS',
  DML: 'apexLogViewer.limit.DML',
  DML_ROWS: 'apexLogViewer.limit.DML_ROWS',
  CPU: 'apexLogViewer.limit.CPU',
  HEAP: 'apexLogViewer.limit.HEAP',
  CALLOUT: 'apexLogViewer.limit.CALLOUT'
};

function limitStatusLabel(pct, t) {
  if (pct >= 80) return t('apexLogViewer.limit.statusCritical');
  if (pct >= 50) return t('apexLogViewer.limit.statusWarn');
  return t('apexLogViewer.limit.statusOk');
}

/**
 * Medidores ordenados por riesgo: el que está más cerca de su límite va primero.
 * El estado nunca se transmite solo con color: cada fila lleva un texto de estado.
 */
function renderLimitsPanel(ctx, t) {
  const limits = ctx.allLimits.filter((l) => l.max > 0).sort((a, b) => b.pct - a.pct);
  if (!limits.length) {
    return `<p class="apex-log-summary-muted">${escapeHtml(t('apexLogViewer.summary.noLimitsData'))}</p>`;
  }
  return limits
    .map((l) => {
      const tone = limitTone(l.pct);
      const label = LIMIT_LABEL_KEYS[l.key] ? t(LIMIT_LABEL_KEYS[l.key]) : l.key;
      return `<div class="apex-log-summary-limit-row apex-log-summary-limit-row--${tone}"${l.line ? ` data-line="${l.line}" tabindex="0" role="button"` : ''} title="${escapeHtml(l.key)}">
        <span class="apex-log-summary-limit-key">${escapeHtml(label)}</span>
        <div class="apex-log-summary-limit-bar" role="meter" aria-valuemin="0" aria-valuemax="${l.max}" aria-valuenow="${l.used}" aria-label="${escapeHtml(label)}"><div class="apex-log-summary-limit-fill apex-log-summary-limit-fill--${tone}" style="width:${Math.max(2, Math.min(100, l.pct))}%"></div></div>
        <span class="apex-log-summary-limit-val">${l.used.toLocaleString()} / ${l.max.toLocaleString()}</span>
        <span class="apex-log-summary-limit-pct apex-log-summary-limit-pct--${tone}">${l.pct}% · ${escapeHtml(limitStatusLabel(l.pct, t))}</span>
      </div>`;
    })
    .join('');
}

/** Da prioridad a los eventos lentos y a patrones repetidos que se pueden investigar. */
/**
 * Ranking de lo más lento con barra relativa a la duración total del log.
 * Las consultas repetidas aparecen como recomendación aparte, con enlace a Base de datos.
 */
function renderHighlightsPanel(ctx, t) {
  const rows = ctx.slowest.filter((row) => row.line);
  const items = rows.map((event, index) => {
    const label = event.label || event.name || event.kind || t('apexLogViewer.summary.slowestOp');
    const pct = ctx.totalMs > 0 ? Math.min(100, Math.round((event.durationMs / ctx.totalMs) * 100)) : 0;
    return `<button type="button" class="apex-log-summary-rank" data-line="${event.line}" title="${escapeHtml(label)}">
      <span class="apex-log-summary-rank-pos" aria-hidden="true">${index + 1}</span>
      <span class="apex-log-summary-rank-body">
        <span class="apex-log-summary-rank-label">${escapeHtml(label)}${event.calls > 1 ? `<em class="apex-log-summary-rank-calls">${escapeHtml(t('apexLogViewer.summary.calls', { count: event.calls }))}</em>` : ''}</span>
        <span class="apex-log-summary-rank-bar" aria-hidden="true"><span style="width:${Math.max(2, pct)}%"></span></span>
      </span>
      <span class="apex-log-summary-rank-val">${escapeHtml(formatMs(event.durationMs || 0))}<small>${escapeHtml(t('apexLogViewer.summary.pctOfTotal', { pct }))}</small></span>
    </button>`;
  });
  const tips = [];
  if (ctx.duplicateGroups) {
    tips.push(`<button type="button" class="apex-log-summary-tip" data-tab="database">
      <span class="apex-log-summary-tip-icon" aria-hidden="true">!</span>
      <span><strong>${escapeHtml(t('apexLogViewer.summary.soqlDuplicates'))}</strong>
      ${escapeHtml(t('apexLogViewer.summary.soqlDuplicatesHint', { count: ctx.duplicateGroups }))}</span>
    </button>`);
  }
  if (!items.length && !tips.length) {
    return `<p class="apex-log-summary-muted">${escapeHtml(t('apexLogViewer.summary.noHighlights'))}</p>`;
  }
  return `${items.length ? `<div class="apex-log-summary-ranking">${items.join('')}</div>` : ''}${tips.join('')}`;
}

/**
 * @param {object} parsed
 * @param {ReturnType<typeof buildSummaryContext>} ctx
 * @param {(key: string) => string} t
 * @param {string} recordPillsHtml
 */
function renderLeadContext(parsed, ctx, t, recordPillsHtml) {
  const rows = [];
  if (parsed.user?.name) {
    rows.push(
      `<div class="apex-log-summary-lead-row"><span class="apex-log-summary-lead-k">${escapeHtml(t('apexLogViewer.summary.user'))}</span><span class="apex-log-summary-lead-v">${escapeHtml(parsed.user.name)}</span></div>`
    );
  }
  if (ctx.entry) {
    rows.push(
      `<div class="apex-log-summary-lead-row"><span class="apex-log-summary-lead-k">${escapeHtml(t('apexLogViewer.summary.entryPoint'))}</span><span class="apex-log-summary-lead-v" data-apex-location="${escapeHtml(ctx.entry)}">${escapeHtml(ctx.entry)}</span></div>`
    );
  }
  if (!rows.length && !recordPillsHtml) return '';
  // Los chips de registros llevan su propia etiqueta: sin ella no se entiende qué representan.
  const records = recordPillsHtml
    ? `<div class="apex-log-summary-lead-row apex-log-summary-lead-row--records">
        <span class="apex-log-summary-lead-k" title="${escapeHtml(t('apexLogViewer.summary.recordsHint'))}">${escapeHtml(t('apexLogViewer.summary.recordsTouched'))}</span>
        <div class="apex-log-summary-lead-records">${recordPillsHtml}</div>
      </div>`
    : '';
  return `<div class="apex-log-summary-lead">
    <div class="apex-log-summary-lead-rows">${rows.join('')}${records}</div>
  </div>`;
}

/**
 * @param {ReturnType<typeof buildSummaryContext>} ctx
 * @param {(key: string, params?: object) => string} t
 */
function renderStatusPanel(ctx, t, errorCtrl) {
  const items = [];
  if (ctx.errors.length && errorCtrl) {
    const visible = errorCtrl.slice(ctx.errors);
    items.push(
      `<div class="apex-log-summary-status-heading">${escapeHtml(t('apexLogViewer.summary.statusErrors', { count: ctx.errors.length }))}</div>`
    );
    for (const err of visible) {
      const apexHint =
        err.apexClass && err.apexLine
          ? `<span class="apex-log-summary-status-apex" data-apex-location="${escapeHtml(`Class.${err.apexClass}: line ${err.apexLine}`)}" data-apex-line="${err.apexLine}">${escapeHtml(err.apexClass)}:${err.apexLine}</span>`
          : '';
      items.push(
        `<div class="apex-log-summary-status apex-log-summary-status--error">
          <span class="apex-log-summary-status-label">${escapeHtml(err.summary || t('apexLogViewer.errors.unknown'))}</span>
          <p class="apex-log-summary-status-detail">${escapeHtml(err.description || '—')}</p>
          ${apexHint}
          ${err.line ? `<button type="button" class="apex-log-summary-link-btn" data-line="${err.line}">${escapeHtml(t('apexLogViewer.summary.viewLine'))}</button>` : ''}
        </div>`
      );
    }
  } else {
    items.push(
      `<div class="apex-log-summary-status apex-log-summary-status--ok">
        <span class="apex-log-summary-status-label">${escapeHtml(t('apexLogViewer.summary.statusOk'))}</span>
      </div>`
    );
  }
  if (ctx.truncated) {
    items.push(
      `<div class="apex-log-summary-status apex-log-summary-status--warn">
        <span class="apex-log-summary-status-label">${escapeHtml(t('apexLogViewer.summary.statusTruncated'))}</span>
      </div>`
    );
  }
  return items.join('');
}

/**
 * @param {object} parsed
 * @param {ReturnType<typeof buildSummaryContext>} ctx
 * @param {(key: string) => string} t
 */
function buildQuickNav(parsed, ctx, t) {
  const tabs = [];
  const push = (id, labelKey) => tabs.push({ id, label: t(labelKey) });
  if (ctx.errors.length) push('errors', 'apexLogViewer.summary.navErrors');
  if ((parsed.soql || []).length || (parsed.dml || []).length) push('database', 'apexLogViewer.tab.database');
  if (ctx.allLimits.some((l) => l.max > 0)) push('database', 'apexLogViewer.tab.limits');
  if ((parsed.timeline || []).length) push('timeline', 'apexLogViewer.tab.timeline');
  if ((parsed.callouts || []).length || ctx.debugCount) push('network', 'apexLogViewer.tab.network');
  const seen = new Set();
  return tabs.filter((tab) => {
    if (seen.has(tab.id)) return false;
    seen.add(tab.id);
    return true;
  });
}

/**
 * @param {HTMLElement} mount
 * @param {object} parsed
 * @param {(line: number) => void} onJump
 * @param {(key: string, params?: object) => string} t
 * @param {{ instanceUrl?: string, onTabSwitch?: (tabId: string) => void }} [opts]
 */
export function renderSummaryView(mount, parsed, onJump, t, opts = {}) {
  if (!mount || !parsed) return;
  const instanceUrl = opts.instanceUrl || '';
  const onTabSwitch = opts.onTabSwitch;
  const ctx = buildSummaryContext(parsed);

  const limitPeak = parsed.limitPeak || {};
  const soqlPeak = limitPeak.SOQL;
  const calloutPeak = limitPeak.CALLOUT;
  const soqlGovernor = parsed.soqlGovernor || {};
  const soqlCounted =
    soqlGovernor.counted ??
    (parsed.soql || []).filter((s) => s.countsTowardSoqlLimit !== false).length;
  const soqlLimitDisplay = soqlPeak?.used ?? soqlCounted;

  const recordPills = [];
  for (const { label, ids, prefix } of ctx.recordCounts) {
    const count = ids.length;
    const countBadge = count > 1 ? `<span class="apex-log-summary-record-count">${count}</span>` : '';
    const items = ids
      .map((id) => {
        const url = recordUrl(instanceUrl, id, prefix);
        const idText = escapeHtml(id);
        const inner = `<span class="apex-log-summary-record-item-name" data-role="name">${idText}</span><span class="apex-log-summary-record-item-id">${idText}</span>`;
        return url
          ? `<a class="apex-log-summary-record-item" role="menuitem" href="${escapeHtml(url)}" target="_blank" rel="noopener" data-record-id="${idText}">${inner}</a>`
          : `<span class="apex-log-summary-record-item" role="menuitem" data-record-id="${idText}">${inner}</span>`;
      })
      .join('');
    recordPills.push(
      `<div class="apex-log-summary-record-dd" data-prefix="${escapeHtml(prefix)}">
        <button type="button" class="apex-log-summary-record-pill" aria-haspopup="true" aria-expanded="false">${escapeHtml(label)}${countBadge}<span class="apex-log-summary-record-caret" aria-hidden="true">▾</span></button>
        <div class="apex-log-summary-record-menu" role="menu" hidden>${items}</div>
      </div>`
    );
  }

  const quickNav = buildQuickNav(parsed, ctx, t);
  const errorCtrl = createPreviewController(APEX_LOG_PREVIEW.summaryErrors);
  const recordPillsHtml = recordPills.join('');
  const leadContext = renderLeadContext(parsed, ctx, t, recordPillsHtml);

  const soqlRows = soqlGovernor.counted ?? (parsed.soql || []).length;
  const dmlCount = (parsed.dml || []).length;
  const calloutCount = (parsed.callouts || []).length;
  const kpi = (id, labelKey, value, hint, tone = '', tab = '') => `
      <${tab ? `button type="button" data-tab="${tab}"` : 'div'} class="apex-log-summary-card${tone ? ` apex-log-summary-card--${tone}` : ''}" data-kpi="${id}">
        <span class="apex-log-summary-card-label">${escapeHtml(t(labelKey))}</span>
        <strong>${value}</strong>
        ${hint ? `<span class="apex-log-summary-card-hint">${escapeHtml(hint)}</span>` : ''}
      </${tab ? 'button' : 'div'}>`;

  mount.innerHTML = `
    <div class="apex-log-summary-layout">
    ${renderHeroBanner(ctx, t)}
    <div class="apex-log-summary-grid">
      ${kpi('duration', 'apexLogViewer.meta.duration', escapeHtml(formatMs(parsed.meta?.durationMs || 0)), formatLogSize(parsed.meta?.sizeBytes || 0), '', 'timeline')}
      ${kpi('errors', 'apexLogViewer.summary.errors', String(ctx.errors.length), ctx.errors.length ? t('apexLogViewer.summary.kpiErrorsHint') : t('apexLogViewer.summary.kpiNoErrors'), ctx.errors.length ? 'error' : 'ok', ctx.errors.length ? 'errors' : '')}
      ${kpi('soql', 'apexLogViewer.summary.soqlCount',
        // Valor principal = pico por transacción frente al límite (lo que Salesforce aplica).
        soqlPeak ? `${soqlLimitDisplay}<small> / ${soqlPeak.max}</small>` : String(soqlRows),
        soqlPeak && soqlRows !== soqlLimitDisplay ? t('apexLogViewer.summary.kpiSoqlLogTotal', { count: soqlRows }) : '',
        soqlPeak ? limitTone(Math.round((soqlLimitDisplay / soqlPeak.max) * 100)) : '',
        'database')}
      ${kpi('dml', 'apexLogViewer.summary.dmlCount', String(dmlCount), '', '', dmlCount ? 'database' : '')}
      ${kpi('callouts', 'apexLogViewer.summary.calloutCount', String(calloutCount), calloutPeak ? t('apexLogViewer.summary.kpiLimitHint', { max: calloutPeak.max }) : '', '', calloutCount ? 'network' : '')}
      ${ctx.debugCount ? kpi('debug', 'apexLogViewer.summary.debugCount', String(ctx.debugCount), t('apexLogViewer.summary.kpiDebugHint'), '', 'network') : ''}
    </div>
    <div id="apexLogSummaryLogiMount" hidden></div>
    <div class="apex-log-summary-panels">
      <section class="apex-log-summary-panel" id="apexLogSummaryLimitsPanel">
        <header class="apex-log-summary-panel-head">
          <h3>${escapeHtml(t('apexLogViewer.summary.panelLimits'))}</h3>
          <span class="apex-log-summary-panel-sub">${escapeHtml(t('apexLogViewer.summary.panelLimitsSub'))}</span>
        </header>
        <div id="apexLogSummaryLimitsBody">${renderLimitsPanel(ctx, t)}</div>
      </section>
      <section class="apex-log-summary-panel" id="apexLogSummaryHighlightsPanel">
        <header class="apex-log-summary-panel-head">
          <h3>${escapeHtml(t('apexLogViewer.summary.panelHighlights'))}</h3>
          <span class="apex-log-summary-panel-sub">${escapeHtml(t('apexLogViewer.summary.panelHighlightsSub'))}</span>
        </header>
        ${renderHighlightsPanel(ctx, t)}
      </section>
    </div>
    <div class="apex-log-summary-panels apex-log-summary-panels--secondary">
      <section class="apex-log-summary-panel" id="apexLogSummaryStatusPanel">
        <h3>${escapeHtml(t('apexLogViewer.summary.panelStatus'))}</h3>
      </section>
      ${leadContext ? `<section class="apex-log-summary-panel apex-log-summary-panel--context">
        <h3>${escapeHtml(t('apexLogViewer.summary.panelContext'))}</h3>
        ${leadContext}
      </section>` : ''}
    </div>
    ${
      quickNav.length
        ? `<nav class="apex-log-summary-quicknav" aria-label="${escapeHtml(t('apexLogViewer.summary.quickNav'))}">
        <span class="apex-log-summary-quicknav-label">${escapeHtml(t('apexLogViewer.summary.quickNav'))}</span>
        <div class="apex-log-summary-quicknav-btns">
          ${quickNav.map((tab) => `<button type="button" class="apex-log-summary-quicknav-btn" data-tab="${escapeHtml(tab.id)}">${escapeHtml(tab.label)} →</button>`).join('')}
        </div>
      </nav>`
        : ''
    }
    </div>`;

  const statusPanel = mount.querySelector('#apexLogSummaryStatusPanel');

  const wireStatusPanel = () => {
    if (!statusPanel) return;
    const heading = statusPanel.querySelector('h3');
    statusPanel.innerHTML = '';
    if (heading) statusPanel.appendChild(heading);
    const body = document.createElement('div');
    body.innerHTML = renderStatusPanel(ctx, t, errorCtrl);
    statusPanel.appendChild(body);
    statusPanel.querySelectorAll('[data-line]').forEach((el) => {
      el.addEventListener('click', () => onJump(Number(el.getAttribute('data-line'))));
    });
    mountShowMoreFooter(
      statusPanel,
      errorCtrl,
      ctx.errors.length,
      APEX_LOG_PREVIEW.summaryErrors,
      t,
      wireStatusPanel
    );
  };

  wireStatusPanel();

  mount.querySelectorAll('[data-line]').forEach((el) => {
    el.addEventListener('click', () => onJump(Number(el.getAttribute('data-line'))));
    if (el.getAttribute('role') === 'button') {
      el.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onJump(Number(el.getAttribute('data-line')));
      });
    }
  });
  mount.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tabId = btn.getAttribute('data-tab');
      if (tabId && onTabSwitch) onTabSwitch(tabId);
    });
  });
  setupRecordDropdowns(mount, opts.resolveRecords, t);
  wirePanelHelpButtons(mount, t);
}

function setupRecordDropdowns(mount, resolveRecords, t) {
  const dropdowns = mount.querySelectorAll('.apex-log-summary-record-dd');
  dropdowns.forEach((dd) => {
    const pill = dd.querySelector('.apex-log-summary-record-pill');
    const menu = dd.querySelector('.apex-log-summary-record-menu');
    if (!pill || !menu) return;
    let closeTimer = 0;
    let namesLoaded = false;

    const loadNames = async () => {
      if (namesLoaded || typeof resolveRecords !== 'function') return;
      namesLoaded = true;
      const items = [...menu.querySelectorAll('.apex-log-summary-record-item')];
      const ids = items.map((el) => el.getAttribute('data-record-id')).filter(Boolean);
      if (!ids.length) return;
      for (const el of items) {
        const nameEl = el.querySelector('[data-role="name"]');
        if (nameEl) nameEl.textContent = t('apexLogViewer.summary.recordLoading');
      }
      let recordsById = {};
      try {
        recordsById = (await resolveRecords(ids)) || {};
      } catch {
        recordsById = {};
      }
      for (const el of items) {
        const id = el.getAttribute('data-record-id') || '';
        const nameEl = el.querySelector('[data-role="name"]');
        if (!nameEl) continue;
        const info = recordsById[id];
        nameEl.textContent = info && info.name ? info.name : id;
      }
    };

    const open = () => {
      window.clearTimeout(closeTimer);
      for (const other of dropdowns) {
        if (other !== dd) closeDropdown(other);
      }
      menu.hidden = false;
      pill.setAttribute('aria-expanded', 'true');
      void loadNames();
    };
    const close = () => {
      menu.hidden = true;
      pill.setAttribute('aria-expanded', 'false');
    };

    dd.addEventListener('mouseenter', open);
    dd.addEventListener('mouseleave', () => {
      closeTimer = window.setTimeout(close, 150);
    });
    pill.addEventListener('click', (e) => {
      e.preventDefault();
      if (menu.hidden) open();
      else close();
    });
    pill.addEventListener('focus', open);
    dd.addEventListener('focusout', (e) => {
      if (!dd.contains(e.relatedTarget)) close();
    });
    dd.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        close();
        pill.focus();
      }
    });
  });
}

function closeDropdown(dd) {
  const pill = dd.querySelector('.apex-log-summary-record-pill');
  const menu = dd.querySelector('.apex-log-summary-record-menu');
  if (menu) menu.hidden = true;
  if (pill) pill.setAttribute('aria-expanded', 'false');
}
