import '../shared/installEarlyExceptionCapture.js';
import { loadMonaco, createSingleEditor } from './editor/monaco.js';
import { loadLang, t } from '../shared/i18n.js';
import { loadExtensionSettings, applyUiThemeToDocument } from '../shared/extensionSettings.js';
import { openStandaloneToolHelpModal } from '../shared/standaloneToolHelpModal.js';
import { renderStandaloneViewerState } from '../shared/standaloneViewerState.js';
import { renderConnectedUserBadge, applyConnectedUserTitle } from './lib/renderConnectedUserBadge.js';
import { setupStandaloneCommandPalette } from '../shared/commandPaletteBridge.js';
import { bg } from './core/bridge.js';
import { buildApexCoverageViewerPath } from './lib/apexCoverageViewerUrl.js';
import { summarizeCoverage } from './lib/apexCoverageSummary.js';

function getQueryState() {
  const q = new URLSearchParams(window.location.search || '');
  return {
    key: q.get('k') || '',
    mode: q.get('mode') === 'split' ? 'split' : 'single',
    orgId: q.get('orgId') || '',
    apexId: q.get('apexId') || '',
    jobId: q.get('jobId') || '',
    leftOrgId: q.get('leftOrgId') || '',
    leftApexId: q.get('leftApexId') || '',
    rightOrgId: q.get('rightOrgId') || '',
    rightApexId: q.get('rightApexId') || '',
    className: q.get('className') || ''
  };
}

/**
 * Why a remote load failed, so the viewer can say so instead of one generic error.
 * @typedef {{ code: 'NO_SESSION'|'ORG_NOT_SAVED'|'NO_DATA'|'INCOMPLETE'|'ERROR', side?: 'left'|'right' }} LoadFailure
 */

/** @param {any} response @returns {LoadFailure['code']} */
function failureCode(response) {
  if (response?.reason === 'NO_SID') return 'NO_SESSION';
  if (/org not saved/i.test(String(response?.error || ''))) return 'ORG_NOT_SAVED';
  if (response && response.ok === false) return 'NO_DATA';
  return 'ERROR';
}

/**
 * @returns {Promise<{ payload: object | null, failure: LoadFailure | null }>}
 */
async function loadRemoteCoverage(query) {
  if (query.mode === 'split') {
    if (!query.leftOrgId || !query.leftApexId || !query.rightOrgId || !query.rightApexId) return { payload: null, failure: { code: 'INCOMPLETE' } };
    const [left, right] = await Promise.all([
      bg({ type: 'apexCoverageCompare:getLineView', orgId: query.leftOrgId, apexClassOrTriggerId: query.leftApexId, className: query.className }),
      bg({ type: 'apexCoverageCompare:getLineView', orgId: query.rightOrgId, apexClassOrTriggerId: query.rightApexId, className: query.className })
    ]);
    if (!left?.ok) return { payload: null, failure: { code: failureCode(left), side: 'left' } };
    if (!right?.ok) return { payload: null, failure: { code: failureCode(right), side: 'right' } };
    const className = query.className || left.name || right.name || '';
    return {
      failure: null,
      payload: {
        mode: 'split', className, title: `${className} · ${t('coverageCompare.viewSplit')}`,
        left: { orgId: left.org?.id || query.leftOrgId, orgLabel: left.org?.label || query.leftOrgId, apexId: query.leftApexId, body: String(left.body || ''), coveredLines: left.coveredLines || [], uncoveredLines: left.uncoveredLines || [] },
        right: { orgId: right.org?.id || query.rightOrgId, orgLabel: right.org?.label || query.rightOrgId, apexId: query.rightApexId, body: String(right.body || ''), coveredLines: right.coveredLines || [], uncoveredLines: right.uncoveredLines || [] }
      }
    };
  }
  if (!query.orgId || !query.apexId) return { payload: null, failure: { code: 'INCOMPLETE' } };
  const request = query.jobId
    ? { type: 'apexTests:getCoverageLineView', orgId: query.orgId, jobId: query.jobId, classOrTriggerId: query.apexId, className: query.className }
    : { type: 'apexCoverageCompare:getLineView', orgId: query.orgId, apexClassOrTriggerId: query.apexId, className: query.className };
  const response = await bg(request);
  if (!response?.ok) return { payload: null, failure: { code: failureCode(response) } };
  const className = query.className || response.name || query.apexId;
  return { failure: null, payload: { title: `${className} · ${t('docTitle.apexCoverage')}`, className, body: String(response.body || ''), coveredLines: response.coveredLines || [], uncoveredLines: response.uncoveredLines || [], orgId: query.orgId, apexId: query.apexId, jobId: query.jobId } };
}

/** Header text: the class name only; the tool name already lives in the tab title. */
function headerTitle(text) {
  let out = String(text || '');
  for (const suffix of [' · Salesforce Org Compare', ' · ' + String(t('docTitle.apexCoverage')).split(' · ')[0]]) {
    if (out.endsWith(suffix)) out = out.slice(0, out.length - suffix.length);
  }
  return out;
}

/** Card for a failed load: a missing session is the standard yellow "org not authorized" card; the rest are red errors. */
function failureState(failure, query) {
  const side = failure.side === 'left' ? t('coverageCompare.viewLeft') : failure.side === 'right' ? t('coverageCompare.viewRight') : '';
  const reasonKey = {
    NO_SESSION: 'apexCoverageViewer.errorNoSession',
    ORG_NOT_SAVED: 'apexCoverageViewer.errorOrgNotSaved',
    NO_DATA: 'apexCoverageViewer.errorNoData',
    INCOMPLETE: 'apexCoverageViewer.errorIncompleteLink',
    ERROR: 'state.error.description'
  }[failure.code] || 'state.error.description';
  const reason = t(reasonKey);
  const description = side && failure.code !== 'INCOMPLETE' ? t('apexCoverageViewer.errorSide', { side, reason }) : reason;
  const title = failure.code === 'NO_SESSION' ? t('state.unauthorizedTitle') : (query.orgId || query.leftOrgId ? t('coverageCompare.lineViewError') : t('apexLogViewer.missingPayload'));
  const recoverable = failure.code === 'NO_SESSION' || failure.code === 'ERROR' || failure.code === 'NO_DATA';
  return {
    kind: failure.code === 'NO_SESSION' ? 'unauthorized' : failure.code === 'NO_DATA' || failure.code === 'ORG_NOT_SAVED' ? 'warning' : 'error',
    title,
    description,
    action: recoverable ? { label: t('apexCoverageViewer.retry'), onClick: () => window.location.reload() } : undefined
  };
}

/** @param {HTMLElement | null} el @param {ReturnType<typeof summarizeCoverage>} sum */
function renderCoverageSummary(el, sum) {
  if (!el) return;
  if (!sum.total) {
    el.textContent = t('apexCoverageViewer.summaryNoLines');
    el.title = t('apexCoverageViewer.noExecutableLines');
    el.hidden = false;
    return;
  }
  const part = (n, label, cls) => `<span class="apex-cov-summary-item ${cls}"><strong>${n}</strong> ${label}</span>`;
  el.innerHTML =
    `<span class="apex-cov-summary-item apex-cov-summary-item--percent"><strong>${sum.percent}%</strong> ${t('apexCoverageViewer.summaryPercent')}</span>` +
    part(sum.covered, t('apexCoverageViewer.summaryCovered'), 'apex-cov-summary-item--covered') +
    part(sum.uncovered, t('apexCoverageViewer.summaryUncovered'), 'apex-cov-summary-item--uncovered');
  el.title = `${sum.covered} / ${sum.total}`;
  el.hidden = false;
}

/**
 * @param {import('monaco-editor')} monaco
 * @param {import('monaco-editor').editor.IStandaloneCodeEditor} editor
 * @param {unknown} coveredLines
 * @param {unknown} uncoveredLines
 * @param {string} coveredClass
 * @param {string} uncoveredClass
 */
function applyCoverageDecorations(monaco, editor, coveredLines, uncoveredLines, coveredClass, uncoveredClass) {
  const model = editor.getModel();
  if (!model) return;
  const covered = new Set((coveredLines || []).map((n) => Number(n)).filter((x) => Number.isFinite(x) && x >= 1));
  const uncovered = new Set(
    (uncoveredLines || []).map((n) => Number(n)).filter((x) => Number.isFinite(x) && x >= 1)
  );
  for (const ln of covered) uncovered.delete(ln);
  const maxL = model.getLineCount();
  const decos = [];
  for (let ln = 1; ln <= maxL; ln++) {
    const lastCol = Math.max(1, model.getLineMaxColumn(ln));
    if (covered.has(ln)) {
      decos.push({
        range: new monaco.Range(ln, 1, ln, lastCol),
        options: { isWholeLine: true, className: coveredClass }
      });
    } else if (uncovered.has(ln)) {
      decos.push({
        range: new monaco.Range(ln, 1, ln, lastCol),
        options: { isWholeLine: true, className: uncoveredClass }
      });
    }
  }
  editor.deltaDecorations([], decos);
}

/**
 * @param {import('monaco-editor').editor.IStandaloneCodeEditor} editorA
 * @param {import('monaco-editor').editor.IStandaloneCodeEditor} editorB
 */
/**
 * @param {import('monaco-editor')} monaco
 * @param {import('monaco-editor').editor.IStandaloneCodeEditor} editor
 * @param {Record<string, unknown>} side
 */
function applySplitPane(monaco, editor, side) {
  const body = side.body != null ? String(side.body) : '';
  editor.setValue(body || '—');
  monaco.editor.setModelLanguage(editor.getModel(), 'apex');
  applyCoverageDecorations(
    monaco,
    editor,
    side.coveredLines,
    side.uncoveredLines,
    'sfoc-cov-line-covered',
    'sfoc-cov-line-uncovered'
  );
}

/**
 * @param {Record<string, unknown>} side
 * @param {string} fallback
 */
function orgBadgeLabel(side, fallback) {
  return side.orgLabel != null ? String(side.orgLabel) : fallback;
}

function bindSyncedScroll(editorA, editorB) {
  let mute = false;
  const apply = (/** @type {import('monaco-editor').editor.IScrollEvent} */ e, target) => {
    if (mute) return;
    mute = true;
    try {
      target.setScrollTop(e.scrollTop);
      target.setScrollLeft(e.scrollLeft);
    } finally {
      mute = false;
    }
  };
  editorA.onDidScrollChange((e) => apply(e, editorB));
  editorB.onDidScrollChange((e) => apply(e, editorA));
}

/**
 * @param {unknown} payload
 * @returns {payload is { mode: 'split', title?: string, left: Record<string, unknown>, right: Record<string, unknown> }}
 */
function isSplitPayload(payload) {
  return Boolean(
    payload &&
      typeof payload === 'object' &&
      payload.mode === 'split' &&
      payload.left &&
      typeof payload.left === 'object' &&
      payload.right &&
      typeof payload.right === 'object'
  );
}

async function main() {
  await loadLang();
  await loadExtensionSettings();
  applyUiThemeToDocument(document);
  document.title = t('docTitle.apexCoverage');

  const backBtn = document.getElementById('apexCovViewerBack');
  const helpBtn = document.getElementById('apexCovViewerHelp');
  const titleEl = document.getElementById('apexCovViewerTitle');
  const sourceNoticeEl = document.getElementById('apexCovViewerSourceNotice');
  const singleWrap = document.getElementById('apexCovSingleWrap');
  const singleMount = document.getElementById('apexCovViewerMount');
  const splitRoot = document.getElementById('apexCovSplitRoot');
  const splitLeftMount = document.getElementById('apexCovSplitLeftMount');
  const splitRightMount = document.getElementById('apexCovSplitRightMount');
  const splitLeftBadge = document.getElementById('apexCovSplitLeftBadge');
  const splitRightBadge = document.getElementById('apexCovSplitRightBadge');

  if (backBtn) backBtn.textContent = t('apexLogViewer.back');
  if (helpBtn) {
    helpBtn.title = t('help.openTitle');
    helpBtn.setAttribute('aria-label', t('help.open'));
  }
  helpBtn?.addEventListener('click', () => {
    openStandaloneToolHelpModal(t, 'ApexCoverageViewer');
  });

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key && key !== 'apexLogViewer.back') el.textContent = t(key);
  });
  document.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
    const key = el.getAttribute('data-i18n-aria-label');
    if (key) el.setAttribute('aria-label', t(key));
  });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => {
    const key = el.getAttribute('data-i18n-title');
    if (key) el.title = t(key);
  });

  const goBack = () => {
    if (window.opener && !window.opener.closed) {
      window.close();
      return;
    }
    if (window.history.length > 1) {
      window.history.back();
      return;
    }
    window.close();
  };

  const query = getQueryState();
  let payload = null;
  /** @type {LoadFailure | null} */
  let loadFailure = null;
  if (query.key && chrome?.storage?.local) {
    try {
      const bag = await chrome.storage.local.get(query.key);
      payload = bag[query.key];
      await chrome.storage.local.remove(query.key);
    } catch {
      payload = null;
    }
  }
  if (!payload) {
    try {
      const loaded = await loadRemoteCoverage(query);
      payload = loaded.payload;
      loadFailure = loaded.failure;
    } catch {
      payload = null;
      loadFailure = { code: 'ERROR' };
    }
  }

  if (!payload) {
    const state = failureState(loadFailure || { code: 'INCOMPLETE' }, query);
    if (titleEl) titleEl.textContent = query.className || '';
    // the legend only makes sense next to code; and in split mode the error replaces the whole body
    document.body.classList.add('apex-cov-no-code');
    if (query.mode === 'split' && splitRoot) {
      if (singleWrap) singleWrap.hidden = true;
      splitRoot.hidden = false;
      renderStandaloneViewerState(splitRoot, state);
    } else {
      renderStandaloneViewerState(singleMount, state);
    }
    backBtn?.addEventListener('click', goBack);
    return;
  }

  if (isSplitPayload(payload)) {
    document.body.classList.add('apex-cov-split-active');
    const title =
      (payload.title && String(payload.title)) ||
      `${t('coverageCompare.viewSplit')} · ${t('docTitle.apexCoverage')}`;
    if (titleEl) titleEl.textContent = title;
    if (singleWrap) singleWrap.hidden = true;
    if (splitRoot) splitRoot.hidden = false;

    /** @type {{ left: Record<string, unknown>, right: Record<string, unknown> }} */
    const splitSides = { left: payload.left, right: payload.right };
    const syncSplitShareUrl = () => {
      if (!splitSides.left?.orgId || !splitSides.left?.apexId || !splitSides.right?.orgId || !splitSides.right?.apexId) return;
      history.replaceState(null, '', chrome.runtime.getURL(buildApexCoverageViewerPath('', {
        mode: 'split', leftOrgId: splitSides.left.orgId, leftApexId: splitSides.left.apexId,
        rightOrgId: splitSides.right.orgId, rightApexId: splitSides.right.apexId,
        className: payload.className || query.className || ''
      })));
    };
    syncSplitShareUrl();

    const refreshSplitSummaries = () => {
      renderCoverageSummary(document.getElementById('apexCovSplitLeftSummary'), summarizeCoverage(splitSides.left?.coveredLines, splitSides.left?.uncoveredLines));
      renderCoverageSummary(document.getElementById('apexCovSplitRightSummary'), summarizeCoverage(splitSides.right?.coveredLines, splitSides.right?.uncoveredLines));
    };
    refreshSplitSummaries();

    const refreshSplitBadges = () => {
      if (splitLeftBadge) {
        splitLeftBadge.textContent = orgBadgeLabel(splitSides.left, t('coverageCompare.viewLeft'));
        void applyConnectedUserTitle(splitLeftBadge, splitSides.left?.orgId);
      }
      if (splitRightBadge) {
        splitRightBadge.textContent = orgBadgeLabel(splitSides.right, t('coverageCompare.viewRight'));
        void applyConnectedUserTitle(splitRightBadge, splitSides.right?.orgId);
      }
    };
    refreshSplitBadges();

    if (!splitLeftMount || !splitRightMount) return;
    try {
      const monaco = await loadMonaco();
      const editorL = createSingleEditor(monaco, splitLeftMount);
      const editorR = createSingleEditor(monaco, splitRightMount);
      applySplitPane(monaco, editorL, splitSides.left);
      applySplitPane(monaco, editorR, splitSides.right);
      bindSyncedScroll(editorL, editorR);

      const swapBtn = document.getElementById('apexCovSplitSwapBtn');
      swapBtn?.addEventListener('click', () => {
        const tmp = splitSides.left;
        splitSides.left = splitSides.right;
        splitSides.right = tmp;
        syncSplitShareUrl();
        refreshSplitBadges();
        refreshSplitSummaries();
        applySplitPane(monaco, editorL, splitSides.left);
        applySplitPane(monaco, editorR, splitSides.right);
      });
    } catch {
      if (titleEl) titleEl.textContent = t('apexLogViewer.monacoError');
      renderStandaloneViewerState(splitRoot, {
        kind: 'error',
        title: t('apexLogViewer.monacoError'),
        description: t('state.error.description')
      });
    }

    backBtn?.addEventListener('click', goBack);
    return;
  }

  const baseTitle = (payload && payload.title) || t('docTitle.apexCoverage');
  if (payload.orgId && payload.apexId) {
    history.replaceState(null, '', chrome.runtime.getURL(buildApexCoverageViewerPath('', {
      orgId: payload.orgId, apexId: payload.apexId, jobId: payload.jobId || '',
      className: payload.className || query.className || ''
    })));
  }
  const sourceLabel = payload?.sourceLabel ? String(payload.sourceLabel) : '';
  const title = sourceLabel ? `${baseTitle} · ${sourceLabel}` : baseTitle;
  const content = (payload && payload.body) != null ? String(payload.body) : '';
  const coveredLines = payload?.coveredLines;
  const uncoveredLines = payload?.uncoveredLines;
  if (titleEl) titleEl.textContent = headerTitle(title);
  if (sourceNoticeEl && payload?.sourceNotice) {
    sourceNoticeEl.textContent = String(payload.sourceNotice);
    sourceNoticeEl.hidden = false;
  }
  void renderConnectedUserBadge(
    document.getElementById('apexCovViewerUser'),
    payload?.orgId
  );
  if (content.trim()) renderCoverageSummary(document.getElementById('apexCovViewerSummary'), summarizeCoverage(coveredLines, uncoveredLines));

  if (!singleMount) return;
  backBtn?.addEventListener('click', goBack);

  // a class that comes back without a body is a state of its own, not an editor that shows a lone dash
  if (!content.trim()) {
    document.body.classList.add('apex-cov-no-code');
    renderStandaloneViewerState(singleMount, { kind: 'empty', title: t('apexCoverageViewer.emptyBodyTitle'), description: t('apexCoverageViewer.emptyBodyText') });
    return;
  }

  try {
    const monaco = await loadMonaco();
    const editor = createSingleEditor(monaco, singleMount);
    editor.setValue(content || '—');
    monaco.editor.setModelLanguage(editor.getModel(), 'apex');
    applyCoverageDecorations(
      monaco,
      editor,
      coveredLines,
      uncoveredLines,
      'sfoc-cov-line-covered',
      'sfoc-cov-line-uncovered'
    );
  } catch {
    if (titleEl) titleEl.textContent = t('apexLogViewer.monacoError');
    renderStandaloneViewerState(singleMount, {
      kind: 'error',
      title: t('apexLogViewer.monacoError'),
      description: t('state.error.description'),
      action: { label: t('apexCoverageViewer.retry'), onClick: () => window.location.reload() }
    });
  }
}

setupStandaloneCommandPalette();
void main();
