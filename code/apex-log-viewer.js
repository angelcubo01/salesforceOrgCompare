import '../shared/installEarlyExceptionCapture.js';
import { setupSfocSelects } from './ui/sfocSelect.js';
import { loadMonaco, createSingleEditor } from './editor/monaco.js';
import { loadLang, t } from '../shared/i18n.js';
import { loadExtensionSettings, applyUiThemeToDocument, getApexLogCustomObjects } from '../shared/extensionSettings.js';
import { bg } from './core/bridge.js';
import { apexViewerIdbTake } from './lib/apexViewerIdb.js';
import { parseApexDebugLog, formatLogSize, formatMs, sliceParsedForExecution } from '../shared/apexLogParser.js';
import { parseApexLogExecutionContext } from '../shared/salesforceApi.js';
import { mountApexLogTabs, setActiveApexLogTab, updateApexLogTabBadges, setComparisonTabVisible, APEX_LOG_TABS } from './lib/apexLogViewer/tabs.js';
import { openTabHelpForTab } from './lib/apexLogViewer/tabHelpModal.js';
import { openComparisonSelector } from './lib/apexLogViewer/comparisonSelector.js';
import { renderComparisonView } from './lib/apexLogViewer/comparisonView.js';
import { compareApexLogs, buildComparisonLogiContext, getComparisonEntry } from '../shared/apexLogComparison.js';
import { revealTreeLogLine } from './lib/apexLogViewer/rawTreeView.js';
import { renderTimelineView, revealTimelineLogLine } from './lib/apexLogViewer/timelineView.js';
import { renderSummaryView } from './lib/apexLogViewer/summaryView.js';
import { renderErrorsView, highlightErrorsPanelRow } from './lib/apexLogViewer/errorsView.js';
import { mountTextFilterBar, getTextFilterApi } from './lib/apexLogViewer/textFilterBar.js';
import { ensurePanelSectionHeading } from './lib/apexLogViewer/panelSectionHeading.js';
import { highlightPanelRow, makeScrollRegionsFocusable } from './lib/apexLogViewer/analysisTableUtils.js';
import { escapeHtml } from '../shared/htmlEscape.js';
import { renderStandaloneViewerState } from '../shared/standaloneViewerState.js';
import { renderDatabaseView } from './lib/apexLogViewer/databaseView.js';
import { renderAnalysisView, layoutAnalysisTreeEditor } from './lib/apexLogViewer/analysisView.js';
import { renderNetworkView } from './lib/apexLogViewer/networkView.js';
import { mergeCustomLogSources } from './lib/apexLogViewer/customLogsView.js';
import { extractCustomLogObjectsFromLog } from '../shared/apexLogCustomObjectParser.js';
import { renderPlatformView } from './lib/apexLogViewer/platformView.js';
import { mountFindBar } from './lib/apexLogViewer/findBar.js';
import {
  mountExecutionSelector,
  renderExecutionToolbarBadge,
  shouldShowExecutionSelector
} from './lib/apexLogViewer/executionSelector.js';
import {
  isLogiAdvisorButtonVisible,
  mountLogiAdvisor,
  openLogiAdvisor
} from './lib/logi/logiAdvisorModal.js';
import { bindLogiResumeMount, refreshLogiResumeScope } from './lib/logi/logiResumePanel.js';
import { randomStagingId } from '../shared/randomId.js';
import { setupStandaloneCommandPalette } from '../shared/commandPaletteBridge.js';
import {
  buildApexLogSourceIndex,
  findApexLogSourceTokenRange,
  openApexLogSourceTarget,
  resolveApexLogSourceTarget
} from './lib/apexLogViewer/apexSourceNavigation.js';

function sanitizeLogDownloadFilename(rawTitle) {
  const base = String(rawTitle || 'apex-log')
    .replace(/[/\\?%*:|"<>]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return base || 'apex-log';
}

function downloadTextFile(text, filename) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function getQueryKeys() {
  const q = new URLSearchParams(window.location.search || '');
  const lineRaw = q.get('line');
  const lineNum = lineRaw != null && lineRaw !== '' ? parseInt(lineRaw, 10) : NaN;
  return {
    sid: q.get('staged') || q.get('sid') || '',
    k: q.get('k') || '',
    idb: q.get('idb') || '',
    orgId: q.get('orgId') || '',
    logId: q.get('logId') || '',
    line: Number.isFinite(lineNum) && lineNum > 0 ? lineNum : 0
  };
}

function isLightTheme() {
  return document.documentElement.getAttribute('data-ui-theme') === 'light';
}

function tabLabel(tabId) {
  const found = APEX_LOG_TABS.find((x) => x.id === tabId);
  return found ? t(found.i18n) : tabId;
}

function getFirstErrorIssue(issues) {
  return (issues || [])
    .filter((issue) => issue.type === 'error' && issue.line > 0)
    .sort((a, b) => a.line - b.line)[0] || null;
}

/**
 * @param {string} fullText
 * @param {number} startLine 1-based file line
 * @param {number} endLine 1-based file line
 */
function extractLogTextSlice(fullText, startLine, endLine) {
  const lines = String(fullText || '').split(/\r?\n/);
  const start = Math.max(1, Math.floor(startLine));
  const end = Math.min(lines.length, Math.floor(endLine));
  if (start > end || !lines.length) {
    return { text: '', fileLineOffset: Math.max(0, start - 1) };
  }
  return {
    text: lines.slice(start - 1, end).join('\n'),
    fileLineOffset: start - 1
  };
}

const LOG_USER_ICON_SVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;

function renderToolbarMeta(metaEl, parsed) {
  if (!metaEl || !parsed) return null;
  const firstError = getFirstErrorIssue(parsed.issues);
  const errorCount = (parsed.issues || []).filter((issue) => issue.type === 'error').length;
  const warningCount = (parsed.issues || []).filter((issue) => issue.type !== 'error').length;
  // Estado primero (lo que más importa), luego duración y tamaño como datos secundarios.
  const status = firstError
    ? `<button type="button" class="apex-log-chip apex-log-chip--error" id="apexLogErrorChip" data-line="${firstError.line}" title="${escapeHtml(t('apexLogViewer.summary.viewFirstError'))}">✕ ${escapeHtml(t('apexLogViewer.meta.errorsCount', { count: errorCount }))}</button>`
    : `<span class="apex-log-chip apex-log-chip--ok">✓ ${escapeHtml(t('apexLogViewer.meta.noErrors'))}</span>`;
  const chips = [
    status,
    warningCount > 0
      ? `<span class="apex-log-chip apex-log-chip--warning">! ${escapeHtml(t('apexLogViewer.meta.warnings'))}: ${warningCount}</span>`
      : '',
    `<span class="apex-log-chip apex-log-chip--plain" title="${escapeHtml(t('apexLogViewer.meta.duration'))}">⏱ ${formatMs(parsed.meta.durationMs)}</span>`,
    `<span class="apex-log-chip apex-log-chip--plain" title="${escapeHtml(t('apexLogViewer.meta.size'))}">${formatLogSize(parsed.meta.sizeBytes)}</span>`
  ].filter(Boolean);
  metaEl.innerHTML = chips.join('');
  metaEl.hidden = false;
  return firstError;
}

function renderToolbarName(nameEl, content, selectedExecutionId, parsedFull) {
  if (!nameEl) return;
  let label = '';
  if (selectedExecutionId !== 'all' && parsedFull?.executions?.length) {
    const exec = parsedFull.executions.find((e) => String(e.id) === String(selectedExecutionId));
    label = exec?.label || '';
  } else if (!parsedFull?.executions?.length || parsedFull.executions.length <= 1) {
    const ctx = parseApexLogExecutionContext(content);
    const parts = [ctx.logType, ctx.logName, ctx.logMethod !== 'N/A' ? ctx.logMethod : '']
      .filter(Boolean)
      .join(' · ');
    label = parts;
  }
  if (!label) {
    nameEl.hidden = true;
    nameEl.innerHTML = '';
    return;
  }
  nameEl.innerHTML = `<span class="apex-log-chip apex-log-chip--name" title="${escapeHtml(label)}">${escapeHtml(label)}</span>`;
  nameEl.hidden = false;
}

function renderLogUserBadge(el, parsed) {
  return parsed?.user?.name || '';
}

async function renderViewerUserBadge(el, _orgId, parsed) {
  if (!el) return;
  const logUser = renderLogUserBadge(null, parsed);
  if (!logUser) {
    el.hidden = true;
    el.innerHTML = '';
    el.removeAttribute('title');
    el.removeAttribute('aria-label');
    return;
  }
  el.innerHTML = LOG_USER_ICON_SVG;
  el.title = `${t('apexLogViewer.summary.user')}: ${logUser}`;
  el.setAttribute('aria-label', logUser);
  el.hidden = false;
}

function renderMetaChips(metaEl, parsed) {
  return renderToolbarMeta(metaEl, parsed);
}

async function main() {
  await loadLang();
  await loadExtensionSettings();
  applyUiThemeToDocument(document);
  setupSfocSelects();

  const backBtn = document.getElementById('apexLogViewerBack');
  const downloadBtn = document.getElementById('apexLogViewerDownload');
  const compareBtn = document.getElementById('apexLogCompareBtn');
  const titleEl = document.getElementById('apexLogViewerTitle');
  const metaEl = document.getElementById('apexLogViewerMeta');
  const nameEl = document.getElementById('apexLogViewerName');
  const execBadgeEl = document.getElementById('apexLogExecutionBadge');
  const userEl = document.getElementById('apexLogViewerUser');
  const parsingEl = document.getElementById('apexLogViewerParsing');
  const loadingEl = document.getElementById('apexLogViewerLoading');
  const tabsNav = document.getElementById('apexLogTabs');
  const mount = document.getElementById('apexLogViewerMount');
  const findMount = document.getElementById('apexLogFindMount');
  const executionMount = document.getElementById('apexLogExecutionMount');

  const setLoading = (visible) => {
    if (!loadingEl) return;
    loadingEl.hidden = !visible;
  };

  const setParsing = (visible) => {
    if (!parsingEl) return;
    parsingEl.textContent = t('apexLogViewer.parsing');
    parsingEl.hidden = !visible;
  };

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key) el.textContent = t(key);
  });
  if (backBtn) backBtn.textContent = t('apexLogViewer.back');
  if (downloadBtn) downloadBtn.textContent = t('apexLogViewer.download');

  setLoading(true);

  const { sid, k, idb, orgId: urlOrgId, logId: urlLogId, line: lineFromUrl } = getQueryKeys();
  let payload = null;
  let payloadError = '';
  /** @type {'NO_SESSION' | 'ORG_NOT_SAVED' | 'ERROR' | ''} */
  let payloadFailure = '';

  if (sid) {
    const res = await bg({ type: 'apexViewer:take', id: sid });
    if (res?.ok) {
      payload = {
        title: res.title ?? '',
        content: res.content ?? '',
        ...(res.initialLine != null ? { initialLine: res.initialLine } : {}),
        ...(res.downloadFileName ? { downloadFileName: res.downloadFileName } : {}),
        ...(res.defaultTab ? { defaultTab: res.defaultTab } : {}),
        ...(res.orgId ? { orgId: res.orgId } : {}),
        ...(res.orgLabel ? { orgLabel: res.orgLabel } : {}),
        ...(res.instanceUrl ? { instanceUrl: res.instanceUrl } : {}),
        ...(res.logId ? { logId: res.logId } : {})
      };
    }
  } else if (idb) {
    try {
      const rec = await apexViewerIdbTake(idb);
      if (rec)
        payload = {
          title: rec.title ?? '',
          content: rec.content ?? '',
          ...(rec.initialLine != null ? { initialLine: rec.initialLine } : {}),
          ...(rec.downloadFileName ? { downloadFileName: rec.downloadFileName } : {}),
          ...(rec.defaultTab ? { defaultTab: rec.defaultTab } : {}),
          ...(rec.orgId ? { orgId: rec.orgId } : {}),
          ...(rec.orgLabel ? { orgLabel: rec.orgLabel } : {}),
          ...(rec.instanceUrl ? { instanceUrl: rec.instanceUrl } : {}),
          ...(rec.logId ? { logId: rec.logId } : {})
        };
    } catch {
      payload = null;
    }
  } else if (k && chrome?.storage?.local) {
    try {
      const bag = await chrome.storage.local.get(k);
      payload = bag[k];
      await chrome.storage.local.remove(k);
    } catch {
      payload = null;
    }
  }

  if (!payload && urlOrgId && urlLogId) {
    try {
      const remote = await bg({ type: 'debugLogs:getBody', orgId: urlOrgId, logId: urlLogId });
      if (remote?.ok) {
        payload = {
          title: `${t('docTitle.apexLog')} · ${urlLogId}`,
          content: String(remote.body || ''),
          downloadFileName: `${sanitizeLogDownloadFilename(urlLogId)}.log`,
          orgId: remote.org?.id || urlOrgId,
          orgLabel: remote.org?.label || '',
          instanceUrl: remote.org?.instanceUrl || '',
          logId: urlLogId,
          ...(lineFromUrl ? { initialLine: lineFromUrl } : {})
        };
      } else {
        payloadFailure = remote?.reason === 'NO_SID' ? 'NO_SESSION' : /org not saved/i.test(String(remote?.error || '')) ? 'ORG_NOT_SAVED' : 'ERROR';
        payloadError = t('apexLogViewer.remoteLoadFailed');
      }
    } catch {
      payloadFailure = 'ERROR';
      payloadError = t('apexLogViewer.remoteLoadFailed');
    }
  }

  if (!payload) {
    setLoading(false);
    document.documentElement.classList.add('apex-log-no-content');
    const unauthorized = payloadFailure === 'NO_SESSION';
    const stateTitle = unauthorized ? t('state.unauthorizedTitle') : payloadError || t('apexLogViewer.missingPayload');
    if (titleEl) titleEl.textContent = '';
    renderStandaloneViewerState(document.getElementById('apexLogSummaryMount'), {
      kind: unauthorized ? 'unauthorized' : payloadFailure === 'ORG_NOT_SAVED' ? 'warning' : 'error',
      title: stateTitle,
      description: unauthorized
        ? t('apexCoverageViewer.errorNoSession')
        : payloadFailure === 'ORG_NOT_SAVED'
          ? t('apexCoverageViewer.errorOrgNotSaved')
          : t('state.error.description'),
      action: payloadFailure ? { label: t('apexCoverageViewer.retry'), onClick: () => window.location.reload() } : undefined
    });
    backBtn?.addEventListener('click', () => {
      if (window.opener && !window.opener.closed) { window.close(); return; }
      if (window.history.length > 1) { window.history.back(); return; }
      window.close();
    });
    return;
  }

  const title = (payload && payload.title) || t('docTitle.apexLog');
  document.title = title;
  const content = (payload && payload.content) != null ? String(payload.content) : '';
  const initialLineFromPayload =
    payload && payload.initialLine != null && Number.isFinite(Number(payload.initialLine))
      ? Math.max(1, Math.floor(Number(payload.initialLine)))
      : 0;
  const initialLine = initialLineFromPayload || lineFromUrl || 0;
  const viewerContext = {
    instanceUrl: payload.instanceUrl || '',
    orgId: payload.orgId || '',
    orgLabel: payload.orgLabel || '',
    logId: payload.logId || ''
  };
  const shareableLog = Boolean(viewerContext.orgId && viewerContext.logId);
  if (shareableLog) {
    const canonicalUrl = new URL(location.href);
    canonicalUrl.search = '';
    canonicalUrl.searchParams.set('orgId', viewerContext.orgId);
    canonicalUrl.searchParams.set('logId', viewerContext.logId);
    if (initialLine > 0) canonicalUrl.searchParams.set('line', String(initialLine));
    history.replaceState(null, '', canonicalUrl.href);
  }
  let comparisonState = null;
  let comparisonTextNavigator = null;
  const apexSourceIndex = buildApexLogSourceIndex(content);
  let sourceModifierActive = false;
  let refreshTextSourceNavigation = () => {};

  function resolveSourceHint(hint = {}, sourceIndex = apexSourceIndex) {
    return resolveApexLogSourceTarget(sourceIndex, hint);
  }

  function openSourceHint(hint = {}, sourceIndex = apexSourceIndex, context = viewerContext) {
    const target = resolveSourceHint(hint, sourceIndex);
    if (!target) return false;
    void openApexLogSourceTarget(target, context, t);
    return true;
  }

  function sourceHintFromElement(element) {
    return {
      className: element?.getAttribute('data-apex-class') || '',
      methodName: element?.getAttribute('data-apex-method') || '',
      apexLine: element?.getAttribute('data-apex-line') || '',
      location: element?.getAttribute('data-apex-location') || '',
      line: element?.getAttribute('data-line') || ''
    };
  }

  function refreshDomSourceTargets(root = document) {
    root.querySelectorAll?.('[data-apex-class], [data-apex-location]').forEach((element) => {
      element.classList.toggle('apex-log-source-target', Boolean(resolveSourceHint(sourceHintFromElement(element))));
    });
  }

  function setSourceModifierActive(active) {
    sourceModifierActive = Boolean(active);
    document.body.classList.toggle('apex-log-source-modifier', sourceModifierActive);
    if (sourceModifierActive) refreshDomSourceTargets();
    refreshTextSourceNavigation();
  }

  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.key === 'Control' || event.key === 'Meta') {
      setSourceModifierActive(true);
    }
  });
  document.addEventListener('keyup', (event) => {
    setSourceModifierActive(event.ctrlKey || event.metaKey);
  });
  window.addEventListener('blur', () => setSourceModifierActive(false));
  document.addEventListener('pointerover', (event) => {
    if (!sourceModifierActive) return;
    const origin = event.target instanceof Element ? event.target : null;
    const element = origin?.closest('[data-apex-class], [data-apex-location]');
    if (element) refreshDomSourceTargets(element.parentElement || document);
  });

  document.addEventListener('click', (event) => {
    if ((!event.ctrlKey && !event.metaKey) || event.button !== 0) return;
    const origin = event.target instanceof Element ? event.target : null;
    if (!origin || origin.closest('a[href]')) return;
    const comparisonElement = origin.closest('[data-a], [data-b]');
    if (comparisonElement && comparisonState) {
      const side = comparisonElement.hasAttribute('data-b') ? 'b' : 'a';
      const sideState = comparisonState[side];
      const line = comparisonElement.getAttribute(`data-${side}`) || '';
      const opened = openSourceHint(
        { line },
        sideState.sourceIndex,
        {
          orgId: sideState.orgId || viewerContext.orgId,
          orgLabel: sideState.environment || '',
          instanceUrl: sideState.instanceUrl || ''
        }
      );
      if (opened) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      return;
    }
    const element = origin.closest('[data-apex-class], [data-apex-location], [data-line]');
    if (!element) return;
    const opened = openSourceHint(sourceHintFromElement(element));
    if (!opened) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  async function resolveRecords(ids) {
    if (!viewerContext.orgId || !Array.isArray(ids) || !ids.length) return {};
    try {
      const res = await bg({ type: 'apexViewer:resolveRecords', orgId: viewerContext.orgId, ids });
      if (res?.ok && res.recordsById && typeof res.recordsById === 'object') return res.recordsById;
    } catch {
      /* fallback ID */
    }
    return {};
  }

  /**
   * Logs personalizados (Ajustes → Herramientas). Ligados a la org y al log de esta página:
   * viewerContext no cambia durante la vida del visor.
   * @type {import('./lib/apexLogViewer/customLogsView.js').CustomLogsState}
   */
  let customLogsState = { status: 'idle' };
  let customLogsRequest = 0;
  // Los tests Apex revierten sus DML al terminar: sus registros de log ya no existen en la org.
  const isApexTestLog = /External entry point: public static testMethod/.test(content);
  /** Registros reconstruidos desde el propio log (APEX_CODE FINEST), por configuración vigente. */
  let customLogsFromLogCache = null;
  function getCustomLogsFromLog() {
    const objects = getApexLogCustomObjects();
    const key = JSON.stringify(objects);
    if (customLogsFromLogCache?.key !== key) {
      customLogsFromLogCache = { key, objects: extractCustomLogObjectsFromLog(content, objects) };
    }
    return customLogsFromLogCache.objects;
  }
  const customLogsOrgId = viewerContext.orgId;
  const customLogsLogId = viewerContext.logId;
  const customLogsRecordBase = /^https:\/\//i.test(viewerContext.instanceUrl)
    ? viewerContext.instanceUrl.replace(/\/+$/, '')
    : '';

  async function loadCustomLogs(force = false) {
    if (!force && customLogsState.status !== 'idle') return;
    const fromLog = getCustomLogsFromLog();
    const hasLogRecords = fromLog.some((o) => o.records.length);
    if (!customLogsOrgId || !customLogsLogId) {
      // Log local (sin org): lo único disponible es lo que vuelca el propio log.
      customLogsState = hasLogRecords ? { status: 'ready', objects: fromLog } : { status: 'unavailable' };
      return;
    }
    const requestId = ++customLogsRequest;
    customLogsState = { status: 'loading' };
    let next;
    try {
      const res = await bg({ type: 'apexViewer:customLogRecords', orgId: customLogsOrgId, logId: customLogsLogId });
      if (res?.ok) {
        next = { status: 'ready', objects: mergeCustomLogSources(Array.isArray(res.objects) ? res.objects : [], fromLog) };
      } else if (hasLogRecords) {
        next = { status: 'ready', objects: fromLog };
      } else {
        next = { status: 'error', error: res?.reason === 'NO_SID' ? t('apexLogViewer.customLogs.noSession') : String(res?.error || '') };
      }
    } catch (e) {
      next = hasLogRecords ? { status: 'ready', objects: fromLog } : { status: 'error', error: String(e?.message || '') };
    }
    // Una respuesta tardía de una petición anterior no pisa a la más reciente.
    if (requestId === customLogsRequest) customLogsState = next;
  }

  function getCustomLogsOption() {
    if (!getApexLogCustomObjects().length) return null;
    return {
      getState: () => customLogsState,
      load: loadCustomLogs,
      isTestRun: isApexTestLog,
      recordUrl: customLogsRecordBase
        ? (id) => (/^[a-zA-Z0-9]{15,18}$/.test(id) ? `${customLogsRecordBase}/${id}` : '')
        : undefined
    };
  }

  if (titleEl) titleEl.textContent = title;
  if (downloadBtn) downloadBtn.hidden = false;
  if (compareBtn) compareBtn.hidden = false;

  void mountLogiAdvisor({
    openOnMount: new URLSearchParams(location.search).get('logi') === '1',
    getParsed: () => getScopedParsed(),
    getRawContent: () => content,
    getComparisonContext: () => comparisonState ? buildComparisonLogiContext(comparisonState.comparison, comparisonState.a, comparisonState.b) : null,
    getScopeOrgIds: () => [viewerContext.orgId, comparisonState?.b?.orgId],
    focusTab: (name) => {
      const desired = String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const matches = APEX_LOG_TABS.filter(({ id }) => (id !== 'comparison' || comparisonState) &&
        [id, tabLabel(id)].some((value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() === desired));
      if (matches.length !== 1) return false;
      onTabSelect(matches[0].id);
      return true;
    },
    payload: {
      ...(payload || {}),
      surfaceId: 'logi.apex-log-viewer',
      toolId: 'ApexLogViewer',
      contextRevision: Date.now()
    },
    getSummaryScopeId: (kind) => kind === 'comparison'
      ? comparisonState?.summaryId
      : parsedFull ? JSON.stringify([shareableLog ? viewerContext.logId : sid || idb || k, selectedExecutionId]) : '',
    getSummaryParsed: (kind) => kind === 'comparison' ? parsedFull : getScopedParsed(),
    switchToSummary: (kind) => {
      if (kind === 'log') {
        onTabSelect('summary');
        return;
      }
      // El resumen de Logi de una comparación siempre vive en su subvista Resumen.
      activeTabId = 'comparison';
      setActiveApexLogTab('comparison');
      renderTab('comparison', true);
    },
    getSummaryMount: (kind) => kind === 'comparison'
      ? document.getElementById('apexLogComparisonSummaryMount')
      : document.getElementById('apexLogSummaryLogiMount')
  });

  if (!mount) return;

  let textEditor = null;
  let monaco = null;
  let parsedFull = null;
  /** @type {string | number} */
  let selectedExecutionId = 'all';
  const renderedTabs = new Set();
  let activeTabId = payload.defaultTab === 'comparison' ? 'summary' : (payload.defaultTab || 'summary');
  let highlightDecoIds = [];
  /** @type {number} file line number shown as editor line 1 minus 1 */
  let textFileLineOffset = 0;

  function getTextEditorSlice() {
    if (!content) return { text: '', fileLineOffset: 0 };
    if (selectedExecutionId === 'all' || !parsedFull?.executions?.length) {
      return { text: content, fileLineOffset: 0 };
    }
    const exec = parsedFull.executions.find((e) => String(e.id) === String(selectedExecutionId));
    if (!exec?.startLine || !exec?.endLine) {
      return { text: content, fileLineOffset: 0 };
    }
    return extractLogTextSlice(content, exec.startLine, exec.endLine);
  }

  function getTextLineEventsForEditor() {
    const parsed = getScopedParsed();
    const events = parsed?.lineEvents || parsedFull?.lineEvents || [];
    if (!textFileLineOffset) return events;
    return events.map((e) => ({ ...e, line: e.line - textFileLineOffset }));
  }

  function fileLineToEditorLine(fileLine) {
    if (!fileLine) return 0;
    const sliceLine = fileLine - textFileLineOffset;
    const textFilter = getTextFilterApi();
    if (textFilter?.isStripMode()) {
      return textFilter.getFileToEditorLine(sliceLine);
    }
    return sliceLine;
  }

  function editorLineToFileLine(editorLine) {
    if (!editorLine) return 0;
    const textFilter = getTextFilterApi();
    const sliceLine = textFilter?.isStripMode()
      ? textFilter.getEditorToFileLine(editorLine)
      : editorLine;
    return sliceLine + textFileLineOffset;
  }

  function syncTextEditorContent() {
    if (!textEditor) return;
    const { text, fileLineOffset } = getTextEditorSlice();
    textFileLineOffset = fileLineOffset;
    const model = textEditor.getModel();
    if (model && model.getValue() !== text) {
      textEditor.setValue(text || '—');
    }
    if (monaco && textEditor.getModel()) {
      mountTextFilterBar(monaco, textEditor, getTextLineEventsForEditor(), t);
    }
  }

  function refreshToolbar() {
    const scoped = getScopedParsed();
    const statsSource = scoped || parsedFull;
    let firstError = null;
    if (statsSource) {
      firstError = renderToolbarMeta(metaEl, statsSource);
    }
    renderToolbarName(nameEl, content, selectedExecutionId, parsedFull);
    void renderViewerUserBadge(userEl, viewerContext.orgId, parsedFull);
    return firstError;
  }

  function getScopedParsed() {
    if (!parsedFull) return null;
    return sliceParsedForExecution(parsedFull, selectedExecutionId);
  }

  function getActiveTabId() {
    const active = document.querySelector('.apex-log-tab.is-active');
    return active?.dataset?.tab || activeTabId;
  }

  function highlightTextLine(fileLine) {
    if (!textEditor || !fileLine || !monaco) return false;
    const model = textEditor.getModel();
    const ln = fileLineToEditorLine(fileLine);
    if (ln < 1 || ln > model.getLineCount()) return false;
    textEditor.revealLineInCenter(ln);
    textEditor.setPosition({ lineNumber: ln, column: 1 });
    textEditor.focus();
    highlightDecoIds = textEditor.deltaDecorations(highlightDecoIds, [
      {
        range: new monaco.Range(ln, 1, ln, 1),
        options: {
          isWholeLine: true,
          className: 'apex-log-line-highlight',
          overviewRuler: { color: '#f472b6', position: monaco.editor.OverviewRulerLane.Full }
        }
      }
    ]);
    setTimeout(() => {
      try {
        highlightDecoIds = textEditor.deltaDecorations(highlightDecoIds, []);
      } catch {
        /* ignore */
      }
    }, 2500);
    requestAnimationFrame(() => textEditor?.layout());
    return true;
  }

  function navigateToLineInActiveTab(line) {
    if (!line) return;
    const tabId = getActiveTabId();
    renderTab(tabId, true);
    let ok = false;
    switch (tabId) {
      case 'text':
        ok = highlightTextLine(line);
        break;
      case 'analysis':
        ok = revealTreeLogLine(line);
        break;
      case 'timeline':
        ok = revealTimelineLogLine(line);
        break;
      case 'network':
        ok =
          highlightPanelRow(document.getElementById('apexLogNetworkMount'), line) ||
          highlightPanelRow(document.querySelector('#apexLogNetworkSectionMount'), line);
        break;
      case 'database':
        ok =
          highlightPanelRow(document.getElementById('apexLogDatabaseMount'), line) ||
          highlightPanelRow(document.querySelector('#apexLogDatabaseSectionMount'), line);
        break;
      case 'summary':
        ok = highlightPanelRow(document.getElementById('apexLogSummaryMount'), line);
        break;
      case 'platform':
        ok =
          highlightPanelRow(document.getElementById('apexLogPlatformMount'), line) ||
          highlightPanelRow(document.querySelector('#apexLogPlatformSectionMount'), line);
        break;
      case 'errors':
        ok = highlightErrorsPanelRow(document.getElementById('apexLogErrorsMount'), line);
        break;
      default:
        break;
    }
    if (!ok && tabId !== 'text') jumpToLogLine(line);
  }

  function jumpToLogLine(line) {
    if (!textEditor || !line) return;
    setActiveApexLogTab('text');
    activeTabId = 'text';
    renderedTabs.add('text');
    highlightTextLine(line);
  }

  window.addEventListener('sfoc-logi-highlight-lines', (ev) => {
    const start = Number(ev?.detail?.startLine);
    if (!Number.isFinite(start) || start < 1) return;
    if (ev?.detail?.comparison === true && comparisonState) {
      activeTabId = 'comparison';
      setActiveApexLogTab('comparison');
      renderTab('comparison', true);
      comparisonTextNavigator?.showText({
        side: ev?.detail?.side === 'b' ? 'b' : 'a',
        line: start
      });
      return;
    }
    jumpToLogLine(start);
  });

  /**
   * Floating “Ask Logi” near Monaco text selection.
   * @param {import('monaco-editor').editor.IStandaloneCodeEditor} editor
   * @param {typeof import('monaco-editor')} monacoApi
   */
  function wireAskLogiSelection(editor, monacoApi) {
    let askBtn = document.getElementById('logiAskSelectionBtn');
    if (!askBtn) {
      askBtn = document.createElement('button');
      askBtn.type = 'button';
      askBtn.id = 'logiAskSelectionBtn';
      askBtn.className = 'logi-ask-selection-btn';
      askBtn.hidden = true;
      document.body.appendChild(askBtn);
    }

    const hide = () => {
      askBtn.hidden = true;
    };

    const showNearSelection = () => {
      if (!isLogiAdvisorButtonVisible()) {
        hide();
        return;
      }
      const model = editor.getModel();
      const sel = editor.getSelection();
      if (!model || !sel || sel.isEmpty()) {
        hide();
        return;
      }
      const text = model.getValueInRange(sel);
      if (!String(text || '').trim()) {
        hide();
        return;
      }

      const startEditorLine = Math.min(sel.startLineNumber, sel.endLineNumber);
      const endEditorLine = Math.max(sel.startLineNumber, sel.endLineNumber);
      const startFileLine = editorLineToFileLine(startEditorLine);
      const endFileLine = editorLineToFileLine(endEditorLine);

      askBtn.textContent = t('apexLogViewer.logi.askSelection');
      askBtn.hidden = false;
      askBtn.onclick = () => {
        hide();
        void openLogiAdvisor({
          getParsed: () => getScopedParsed(),
          getRawContent: () => content,
          payload: payload || {},
          lineAttachment: {
            startLine: startFileLine,
            endLine: endFileLine,
            logId: String(payload?.logId || payload?.title || 'log').slice(0, 64)
          }
        });
        try {
          window.dispatchEvent(
            new CustomEvent('sfoc-logi-highlight-lines', {
              detail: { startLine: startFileLine, endLine: endFileLine }
            })
          );
        } catch {
          /* ignore */
        }
      };

      const endPos = sel.getEndPosition();
      const coords = editor.getScrolledVisiblePosition(endPos);
      const dom = editor.getDomNode();
      if (!coords || !dom) {
        hide();
        return;
      }
      const rect = dom.getBoundingClientRect();
      const top = rect.top + coords.top + coords.height + 6;
      const left = rect.left + coords.left;
      askBtn.style.top = `${Math.max(8, top)}px`;
      askBtn.style.left = `${Math.max(8, left)}px`;
    };

    editor.onDidChangeCursorSelection(() => {
      requestAnimationFrame(showNearSelection);
    });
    editor.onDidScrollChange(() => {
      if (!askBtn.hidden) showNearSelection();
    });
    document.addEventListener('mousedown', (ev) => {
      if (ev.target === askBtn || askBtn.contains(/** @type {Node} */ (ev.target))) return;
      hide();
    });
    void monacoApi;
  }

  function wireTextSourceNavigation(editor) {
    let decorationIds = [];
    let lastPosition = null;
    const clearHint = () => {
      decorationIds = editor.deltaDecorations(decorationIds, []);
      editor.updateOptions({ mouseStyle: 'text' });
    };
    const renderHint = () => {
      if (!sourceModifierActive || !lastPosition) {
        clearHint();
        return;
      }
      const fileLine = editorLineToFileLine(lastPosition.lineNumber);
      const target = resolveSourceHint({ line: fileLine });
      const lineText = editor.getModel()?.getLineContent(lastPosition.lineNumber) || '';
      const range = findApexLogSourceTokenRange(lineText, target);
      if (!target || !range) {
        clearHint();
        return;
      }
      decorationIds = editor.deltaDecorations(decorationIds, [{
        range: new monaco.Range(lastPosition.lineNumber, range.startColumn, lastPosition.lineNumber, range.endColumn),
        options: {
          inlineClassName: 'apex-log-source-token-link',
          inlineClassNameAffectsLetterSpacing: true,
          hoverMessage: { value: t(target.methodName ? 'apexSourceViewer.openMethodHint' : 'apexSourceViewer.openClassHint') }
        }
      }]);
      editor.updateOptions({ mouseStyle: 'pointer' });
    };
    refreshTextSourceNavigation = renderHint;
    editor.onMouseMove((event) => {
      lastPosition = event?.target?.position || null;
      renderHint();
    });
    editor.onMouseLeave(() => {
      lastPosition = null;
      clearHint();
    });
    editor.onMouseDown((event) => {
      const browserEvent = event?.event;
      const position = event?.target?.position;
      if ((!browserEvent?.ctrlKey && !browserEvent?.metaKey) || !position) return;
      const fileLine = editorLineToFileLine(position.lineNumber);
      if (!openSourceHint({ line: fileLine })) return;
      browserEvent.preventDefault?.();
      browserEvent.stopPropagation?.();
    });
  }

  function invalidateRenderedTabs() {
    renderedTabs.clear();
  }

  function onExecutionSelect(id) {
    if (!shouldShowExecutionSelector(parsedFull)) return;
    selectedExecutionId = id;
    refreshLogiResumeScope();
    invalidateRenderedTabs();
    const scoped = getScopedParsed();
    if (scoped) {
      mountFindBar(findMount, scoped, (tab, line) => {
        onTabSelect(tab);
        requestAnimationFrame(() => navigateToLineInActiveTab(line));
      }, t);
    }
    refreshToolbar();
    updateApexLogTabBadges(scoped);
    mountExecutionSelector(executionMount, parsedFull, selectedExecutionId, onExecutionSelect, t);
    syncTextEditorContent();
    renderTab(activeTabId, true);
  }

  /** Tras pintar una pestaña, las tablas que desbordan pasan a ser enfocables con teclado. */
  function markScrollRegions(tabId) {
    const panel = document.getElementById(`apexLogPanel-${tabId}`);
    if (!panel) return;
    requestAnimationFrame(() => makeScrollRegionsFocusable(panel, t('apexLogViewer.a11y.scrollableTable')));
  }

  function renderTab(tabId, force = false) {
    const parsed = getScopedParsed();
    if (!parsed) return;
    if (!force && renderedTabs.has(tabId)) {
      if (tabId === 'text') textEditor?.layout();
      if (tabId === 'analysis') layoutAnalysisTreeEditor();
      return;
    }
    renderedTabs.add(tabId);
    const jump = jumpToLogLine;
    const tabOpts = { ...viewerContext, onTabSwitch: onTabSelect, resolveRecords };

    switch (tabId) {
      case 'summary':
        renderSummaryView(document.getElementById('apexLogSummaryMount'), parsed, jump, t, tabOpts);
        void bindLogiResumeMount(document.getElementById('apexLogSummaryLogiMount'));
        break;
      case 'comparison':
        if (comparisonState) {
          comparisonTextNavigator = renderComparisonView(
            document.getElementById('apexLogComparisonMount'),
            comparisonState,
            t,
            monaco,
            (logiMount) => { void bindLogiResumeMount(logiMount, 'comparison'); }
          );
        }
        break;
      case 'errors':
        renderErrorsView(document.getElementById('apexLogErrorsMount'), parsed, jump, t);
        break;
      case 'timeline':
        renderTimelineView(
          document.getElementById('apexLogTimelineMount'),
          parsed,
          jump,
          t,
          document.getElementById('apexLogTimelineToolbar')
        );
        break;
      case 'database':
        renderDatabaseView(document.getElementById('apexLogDatabaseMount'), parsed, jump, t);
        break;
      case 'analysis':
        renderAnalysisView(
          document.getElementById('apexLogAnalysisMount'),
          parsed,
          jump,
          t,
          monaco,
          isLightTheme(),
          null,
          openSourceHint
        );
        break;
      case 'network':
        renderNetworkView(document.getElementById('apexLogNetworkMount'), parsed, jump, t, {
          customLogs: getCustomLogsOption()
        });
        break;
      case 'platform':
        renderPlatformView(document.getElementById('apexLogPlatformMount'), parsed, jump, t);
        break;
      case 'text': {
        const textPanel = document.querySelector('.apex-log-panel[data-panel="text"]');
        ensurePanelSectionHeading(textPanel, 'text', t('apexLogViewer.tab.text'), t);
        if (textEditor && monaco) {
          syncTextEditorContent();
        }
        break;
      }
      default:
        break;
    }
    markScrollRegions(tabId);
  }

  function onTabSelect(tabId) {
    if (tabId === 'comparison' && !comparisonState) tabId = 'summary';
    activeTabId = tabId;
    setActiveApexLogTab(tabId);
    renderTab(tabId);
    requestAnimationFrame(() => {
      if (tabId === 'text') textEditor?.layout();
      if (tabId === 'analysis') layoutAnalysisTreeEditor();
    });
  }

  window.addEventListener('sfoc:extension-settings-changed', () => {
    // Objetos/campos configurados pueden haber cambiado: recargar al volver a abrir el segmento.
    customLogsRequest++;
    customLogsState = { status: 'idle' };
    renderedTabs.delete('network');
    if (getActiveTabId() === 'network') renderTab('network', true);
  });

  mountApexLogTabs(tabsNav, tabLabel, onTabSelect, t, {
    isSubTabAvailable: (tabId, subId) => subId !== 'customLogs' || Boolean(getCustomLogsOption()),
    onHelp: (tabId) => openTabHelpForTab(t, tabId)
  });
  setComparisonTabVisible(false);
  setActiveApexLogTab(activeTabId);

  try {
    monaco = await loadMonaco();
    textEditor = createSingleEditor(monaco, mount);
    textEditor.setValue(content || '—');
    monaco.editor.setModelLanguage(textEditor.getModel(), 'apex');
    if (initialLine > 0) jumpToLogLine(initialLine);
    wireAskLogiSelection(textEditor, monaco);
    wireTextSourceNavigation(textEditor);
  } catch {
    setLoading(false);
    if (titleEl) titleEl.textContent = t('apexLogViewer.monacoError');
    return;
  }

  setParsing(true);
  await new Promise((resolve) => {
    const run = () => {
      try {
        parsedFull = parseApexDebugLog(content);
        selectedExecutionId = 'all';
        refreshLogiResumeScope();
        const firstError = refreshToolbar();
        updateApexLogTabBadges(parsedFull);
        renderExecutionToolbarBadge(execBadgeEl, parsedFull, t);
        if (shouldShowExecutionSelector(parsedFull)) {
          mountExecutionSelector(executionMount, parsedFull, selectedExecutionId, onExecutionSelect, t);
        } else if (executionMount) {
          executionMount.hidden = true;
          executionMount.innerHTML = '';
          executionMount.style.display = 'none';
        }
        mountFindBar(findMount, getScopedParsed() || parsedFull, (tab, line) => {
          onTabSelect(tab);
          requestAnimationFrame(() => navigateToLineInActiveTab(line));
        }, t);
        document.getElementById('apexLogErrorChip')?.addEventListener('click', () => {
          onTabSelect('errors');
          if (firstError?.line) {
            requestAnimationFrame(() => navigateToLineInActiveTab(firstError.line));
          }
        });
        renderTab(activeTabId, true);
        syncTextEditorContent();
      } catch {
        parsedFull = null;
      }
      setParsing(false);
      setLoading(false);
      resolve();
    };
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(run, { timeout: 120 });
    } else {
      setTimeout(run, 0);
    }
  });

  downloadBtn?.addEventListener('click', () => {
    const body = content;
    const explicit =
      payload && payload.downloadFileName != null && String(payload.downloadFileName).trim();
    const name = explicit
      ? sanitizeLogDownloadFilename(String(payload.downloadFileName).trim())
      : `${sanitizeLogDownloadFilename(title)}.log`;
    downloadTextFile(body, name);
  });

  async function loadComparisonCandidates({ orgId, cursor = '', entryKey = '', excludeLogId = '' }) {
    const res = await bg({
      type: 'apexViewer:comparisonCandidates',
      orgIds: orgId ? [orgId] : [],
      cursor,
      entryKey,
      excludeLogId,
      pageSize: 25
    });
    if (!res?.ok) throw new Error(res?.error || 'No se pudieron cargar los logs');
    return {
      items: res.candidates || [],
      scanned: Number(res.scanned) || 0,
      nextCursor: res.nextCursor || '',
      hasMore: Boolean(res.hasMore)
    };
  }

  async function selectComparisonLog() {
    const [saved, auth] = await Promise.all([
      bg({ type: 'listSavedOrgs' }),
      bg({ type: 'auth:getStatuses' }).catch(() => null)
    ]);
    const comparisonEntry = getComparisonEntry(content, parsedFull);
    openComparisonSelector({
      t,
      loadCandidates: (args) => loadComparisonCandidates({
        ...args,
        entryKey: comparisonEntry?.key || '',
        excludeLogId: viewerContext.logId || payload.logId || ''
      }),
      orgs: (saved?.orgs || []).map((org) => ({ ...org, authStatus: auth?.statuses?.[org.id] || 'expired' })),
      initialOrgId: viewerContext.orgId,
      comparisonEntry,
      onPick: async (candidate) => {
        if (!parsedFull) return { accepted: false, reason: 'notReady' };
        let raw = candidate.content;
        if (raw == null && candidate.orgId && candidate.logId) {
          const res = await bg({ type: 'debugLogs:getBody', orgId: candidate.orgId, logId: candidate.logId });
          if (!res?.ok) throw new Error(res?.error || 'No se pudo cargar el log');
          raw = String(res.body || '');
        }
        const parsedB = parseApexDebugLog(String(raw || ''));
        const comparison = compareApexLogs(content, parsedFull, String(raw || ''), parsedB);
        if (!comparison.compatible.ok) {
          return {
            accepted: false,
            reason: 'differentClass',
            source: candidate.content != null ? 'local' : 'remote',
            expectedEntry: comparison.compatible.a,
            actualEntry: comparison.compatible.b
          };
        }
        comparisonState = {
          summaryId: randomStagingId(),
          comparison,
          a: {
            parsed: parsedFull, raw: content, environment: viewerContext.orgLabel || viewerContext.instanceUrl || '—',
            entry: getComparisonEntry(content, parsedFull).name, execution: getComparisonEntry(content, parsedFull),
            logId: viewerContext.logId || payload.logId || '', user: parsedFull.user?.name || '',
            orgId: viewerContext.orgId, instanceUrl: viewerContext.instanceUrl, sourceIndex: apexSourceIndex
          },
          b: {
            parsed: parsedB, raw: String(raw || ''), environment: candidate.environment || t('apexLogViewer.compare.localEnvironment'),
            entry: getComparisonEntry(String(raw || ''), parsedB).name, execution: getComparisonEntry(String(raw || ''), parsedB),
            logId: candidate.logId || candidate.title || '', user: parsedB.user?.name || candidate.meta?.user || '',
            orgId: candidate.orgId || viewerContext.orgId, sourceIndex: buildApexLogSourceIndex(String(raw || ''))
          }
        };
        setComparisonTabVisible(true);
        refreshLogiResumeScope();
        onTabSelect('comparison');
        return { accepted: true };
      }
    });
  }

  compareBtn?.addEventListener('click', () => void selectComparisonLog());
  document.getElementById('apexLogCompareReplace')?.addEventListener('click', () => void selectComparisonLog());
  document.getElementById('apexLogCompareClose')?.addEventListener('click', () => {
    comparisonState = null;
    refreshLogiResumeScope();
    setComparisonTabVisible(false);
    onTabSelect('summary');
  });

  backBtn?.addEventListener('click', () => {
    if (window.opener && !window.opener.closed) {
      window.close();
      return;
    }
    if (window.history.length > 1) {
      window.history.back();
      return;
    }
    window.close();
  });
}

setupStandaloneCommandPalette();
void main();
