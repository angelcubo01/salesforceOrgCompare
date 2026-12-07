import { escapeHtml } from '../../../shared/htmlEscape.js';
import { logiMarkdownToPlainText, renderLogiMarkdown } from '../../../shared/logi/logiMarkdown.js';
import { getCurrentLang, t } from '../../../shared/i18n.js';
import { bg } from '../../core/bridge.js';
import {
  buildInitialLogContext,
  enrichLocalToolResult,
  fetchLogLines,
  fetchParsedSection,
  getHotspots,
  getStackAround,
  redactPii,
  searchLog
} from '../../../shared/logi/apexLogAiContext.js';
import { buildLogiSessionKey } from '../../../shared/logi/logiAdvisorSession.js';
import { normalizeLogiLanguage } from '../../../shared/logi/logiLanguages.js';
import {
  clearLogiSummary,
  readLogiSummary,
  writeLogiSummary
} from '../../../shared/logi/logiSummaryCache.js';
import { hashLogiSessionKey } from '../../../shared/logi/logiAiMetrics.js';
import { randomStagingId } from '../../../shared/randomId.js';
import { resolveLogiErrorKey } from './logiErrorText.js';
import { LOGI_AVATAR_SVG } from './logiIcons.js';


let resumeOpts = null;
let activeRequest = null;
const pendingMountReads = new WeakMap();

/** @type {boolean} */
let logiResumeUiVisible = false;

/** @type {number} */
let summaryLoadingStartedAt = 0;
/** @type {ReturnType<typeof setInterval> | null} */
let summaryLoadingTimer = null;

function stopSummaryLoadingTimer() {
  if (summaryLoadingTimer) clearInterval(summaryLoadingTimer);
  summaryLoadingTimer = null;
  summaryLoadingStartedAt = 0;
}

function syncSummaryLoadingElapsed() {
  if (!summaryLoadingStartedAt) return;
  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - summaryLoadingStartedAt) / 1000));
  const elapsed = `${Math.floor(elapsedSeconds / 60)}:${String(elapsedSeconds % 60).padStart(2, '0')}`;
  document.querySelectorAll('[data-logi-summary-elapsed]').forEach((node) => {
    node.textContent = t('apexLogViewer.logi.resumeElapsed', { elapsed });
  });
}

function startSummaryLoadingTimer() {
  if (!summaryLoadingStartedAt) summaryLoadingStartedAt = Date.now();
  syncSummaryLoadingElapsed();
  if (summaryLoadingTimer) return;
  summaryLoadingTimer = setInterval(syncSummaryLoadingElapsed, 1000);
}

/**
 * @param {HTMLElement | null | undefined} mount
 */
function clearResumeFromMount(mount) {
  if (!mount) return;
  mount.replaceChildren();
  mount.hidden = true;
}

/**
 * @param {string} action
 * @param {Record<string, unknown>} [props]
 */
function trackLogiUi(action, props = {}) {
  void bg({ type: 'telemetry:logiUsage', action, ...props }).catch(() => {});
}

/**
 * @param {object} opts
 */
export function mountLogiResume(opts) {
  resumeOpts = opts;
  for (const [id, kind] of [['logiResumeBtn', 'log'], ['apexLogComparisonLogiSummary', 'comparison']]) {
    const btn = document.getElementById(id);
    if (!btn || btn.dataset.logiResumeBound) continue;
    btn.dataset.logiResumeBound = '1';
    btn.addEventListener('click', () => { void startLogiResume({ kind }); });
  }
  syncResumeButtons();
}

/**
 * Keep resume button visibility in sync with Ask Logi.
 * @param {boolean} visible
 */
export function setLogiResumeButtonVisible(visible) {
  logiResumeUiVisible = visible;
  refreshLogiResumeScope();
}

/**
 * Rehydrate or clear the Summary mount slot when Summary is re-rendered.
 * @param {HTMLElement | null} mount
 */
export async function bindLogiResumeMount(mount, kind = 'log') {
  if (!mount) return;
  const read = {};
  pendingMountReads.set(mount, read);
  const key = currentSessionKey(kind);
  if (!key) {
    clearResumeFromMount(mount);
    return;
  }
  const cached = await readLogiSummary(key);
  if (pendingMountReads.get(mount) !== read || currentSessionKey(kind) !== key || !mount.isConnected) return;
  if (activeRequest?.key === key) renderResumeInto(mount, { kind, key, state: 'loading' });
  else if (cached?.status === 'ready' && cached.text) renderResumeInto(mount, { kind, key, state: 'ready', text: cached.text });
  else if (cached?.status === 'error') renderResumeInto(mount, { kind, key, state: 'error', reason: cached.errorReason });
  else clearResumeFromMount(mount);
}

/**
 * @param {{ kind?: 'log' | 'comparison', force?: boolean }} [opts]
 */
export async function startLogiResume({ kind = 'log', force = false } = {}) {
  const key = currentSessionKey(kind);
  if (!key || activeRequest?.key === key) return;
  const cached = !force && await readLogiSummary(key);
  if (currentSessionKey(kind) !== key || activeRequest?.key === key) return;
  if (cached?.status === 'ready' && cached.text) {
    resumeOpts.switchToSummary?.(kind);
    paintCurrentMount({ kind, key, state: 'ready', text: cached.text });
    return;
  }
  const scope = captureScope(kind);
  if (!scope.parsed) return;
  cancelActiveResume();
  const request = { id: randomStagingId('logi-sum-'), key, kind };
  activeRequest = request;
  const isCurrent = () => activeRequest === request && currentSessionKey(kind) === key;
  summaryLoadingStartedAt = Date.now();
  syncResumeButtons();
  resumeOpts.switchToSummary?.(kind);
  paintCurrentMount({ kind, key, state: 'loading' });

  try {
    if (force) await clearLogiSummary(key);
    const result = await runSummaryLoop(request, scope, isCurrent);
    if (!isCurrent()) return;
    await writeLogiSummary(key, { text: result.text, status: 'ready', updatedAt: Date.now() });
    if (!isCurrent()) return;
    trackLogiUi('summarize', {
      ...(result.aiMetrics || {}),
      sfoc_summary: true,
      sfoc_log_id: String(scope.payload.logId || '').slice(0, 64),
      sfoc_session_key: hashLogiSessionKey(key)
    });
  } catch (err) {
    if (!isCurrent()) return;
    const reason = String(err?.reason || err?.message || 'UNKNOWN');
    await writeLogiSummary(key, { text: '', status: 'error', errorReason: reason, updatedAt: Date.now() });
  } finally {
    if (activeRequest === request) {
      activeRequest = null;
      stopSummaryLoadingTimer();
      syncResumeButtons();
      void bindLogiResumeMount(getSummaryMount(kind), kind);
    }
  }
}

function cancelActiveResume() {
  if (!activeRequest) return;
  const { id, kind } = activeRequest;
  activeRequest = null;
  stopSummaryLoadingTimer();
  void bg({ type: 'aiAdvisor:cancel', requestId: id }).catch(() => {});
  void bindLogiResumeMount(getSummaryMount(kind), kind);
}

function captureScope(kind) {
  const comparison = kind === 'comparison' ? resumeOpts.getComparisonContext?.() : null;
  return {
    parsed: resumeOpts.getParsed?.(kind),
    raw: resumeOpts.getRawContent?.() || '',
    comparison,
    payload: resumeOpts.payload || {},
    orgIds: comparison ? resumeOpts.getScopeOrgIds?.() : [resumeOpts.payload?.orgId]
  };
}

function currentSessionKey(kind) {
  if (!logiResumeUiVisible || !resumeOpts) return '';
  const identity = resumeOpts.getScopeId?.(kind);
  return identity ? JSON.stringify(['logi-summary-v2', buildLogiSessionKey(resumeOpts.payload || {}), kind, identity]) : '';
}

function getSummaryMount(kind) {
  return resumeOpts?.getSummaryMount?.(kind);
}

function syncResumeButtons() {
  for (const [id, kind, label] of [
    ['logiResumeBtn', 'log', 'apexLogViewer.logi.resumeButton'],
    ['apexLogComparisonLogiSummary', 'comparison', 'apexLogViewer.logi.resumeComparisonButton']
  ]) {
    const btn = document.getElementById(id);
    if (!btn) continue;
    const key = currentSessionKey(kind);
    btn.hidden = !key;
    btn.disabled = Boolean(key && activeRequest?.key === key);
    btn.innerHTML = LOGI_AVATAR_SVG + `<span>${escapeHtml(t(label))}</span>`;
  }
}

/** Drop pending results that belong to a replaced comparison or another execution. */
export function refreshLogiResumeScope() {
  if (activeRequest && currentSessionKey(activeRequest.kind) !== activeRequest.key) cancelActiveResume();
  syncResumeButtons();
  for (const kind of ['log', 'comparison']) {
    const mount = getSummaryMount(kind);
    if (mount?.dataset.logiSummaryKey !== currentSessionKey(kind)) clearResumeFromMount(mount);
    void bindLogiResumeMount(mount, kind);
  }
}

/**
 * @param {{ state: string, text?: string, reason?: string }} view
 */
function paintCurrentMount(view) {
  if (currentSessionKey(view.kind) !== view.key) return;
  const mount = getSummaryMount(view.kind);
  if (!mount) return;
  pendingMountReads.delete(mount);
  renderResumeInto(mount, view);
}

/**
 * @param {HTMLElement} mount
 * @param {{ state: string, text?: string, reason?: string }} view
 */
function renderResumeInto(mount, view) {
  mount.hidden = false;
  mount.dataset.logiSummaryKey = view.key;
  const id = view.kind === 'log' ? 'logiSummaryResume' : 'logiComparisonSummaryResume';
  let el = mount.querySelector(`#${id}`);
  if (!el) {
    el = document.createElement('section');
    el.id = id;
    el.className = 'apex-log-summary-hero apex-log-summary-hero--logi ph-no-capture';
    mount.replaceChildren(el);
  }

  const title = t(view.kind === 'comparison' ? 'apexLogViewer.logi.resumeComparisonTitle' : 'apexLogViewer.logi.resumeTitle');
  el.setAttribute('aria-label', title);
  const titleRow = `<h3 class="apex-log-summary-logi-title-row">${escapeHtml(title)}</h3>`;

  if (view.state === 'loading') {
    el.innerHTML = `
      <span class="apex-log-summary-hero-icon apex-log-summary-hero-icon--logi" aria-hidden="true">${LOGI_AVATAR_SVG}</span>
      <div class="apex-log-summary-hero-body">
        ${titleRow}
        <div class="apex-log-summary-logi-loading" role="status" aria-live="polite">
          <span class="apex-log-summary-logi-spinner" aria-hidden="true"></span>
          <span class="apex-log-summary-logi-loading-copy">
            <span>${escapeHtml(t('apexLogViewer.logi.resumeGenerating'))}</span>
            <small data-logi-summary-elapsed>${escapeHtml(t('apexLogViewer.logi.resumeElapsed', { elapsed: '0:00' }))}</small>
          </span>
        </div>
      </div>`;
    startSummaryLoadingTimer();
    return;
  }

  if (view.state === 'error') {
    const msg = mapResumeError(view.reason);
    el.innerHTML = `
      <span class="apex-log-summary-hero-icon apex-log-summary-hero-icon--logi" aria-hidden="true">${LOGI_AVATAR_SVG}</span>
      <div class="apex-log-summary-hero-body">
        ${titleRow}
        <p class="apex-log-summary-logi-error" role="status">${escapeHtml(msg)}</p>
        <div class="apex-log-summary-logi-actions">
          <button type="button" class="apex-log-summary-hero-cta" data-logi-resume-action="retry">${escapeHtml(t('apexLogViewer.logi.resumeRetry'))}</button>
        </div>
      </div>`;
    wireResumeActions(el, view);
    return;
  }

  const bodyHtml = renderLogiMarkdown(view.text || '');
  el.innerHTML = `
    <span class="apex-log-summary-hero-icon apex-log-summary-hero-icon--logi" aria-hidden="true">${LOGI_AVATAR_SVG}</span>
    <div class="apex-log-summary-hero-body">
      ${titleRow}
      <div class="apex-log-summary-logi-md logi-advisor-msg-body--md">${bodyHtml}</div>
      <div class="apex-log-summary-logi-actions">
        <button type="button" class="apex-log-summary-hero-cta" data-logi-resume-action="ask">${escapeHtml(t('apexLogViewer.logi.resumeAskCta'))}</button>
        <button type="button" class="apex-log-summary-hero-cta apex-log-summary-hero-cta--secondary" data-logi-resume-action="copy">${escapeHtml(t('apexLogViewer.logi.resumeCopy'))}</button>
        <button type="button" class="apex-log-summary-hero-cta apex-log-summary-hero-cta--secondary" data-logi-resume-action="retry">${escapeHtml(t('apexLogViewer.logi.resumeRegenerate'))}</button>
      </div>
    </div>`;
  wireResumeActions(el, view);
  wireResumeLineRefs(el, view);
}

/**
 * @param {HTMLElement} el
 */
function wireResumeActions(el, view) {
  el.querySelectorAll('[data-logi-resume-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (currentSessionKey(view.kind) !== view.key) return;
      const action = btn.getAttribute('data-logi-resume-action');
      if (action === 'retry') {
        void startLogiResume({ kind: view.kind, force: true });
      } else if (action === 'ask') {
        const scope = captureScope(view.kind);
        const summaryText = logiMarkdownToPlainText(view.text) || view.text;
        resumeOpts?.openAskLogi?.({ parsed: scope.parsed, comparison: scope.comparison, orgIds: scope.orgIds, summaryText });
      } else if (action === 'copy') {
        const plain = logiMarkdownToPlainText(view.text || '');
        if (plain && navigator.clipboard?.writeText) {
          void navigator.clipboard.writeText(plain);
        }
      }
    });
  });
}

/**
 * @param {HTMLElement} el
 */
function wireResumeLineRefs(el, view) {
  el.querySelectorAll('.logi-md-line-ref').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (currentSessionKey(view.kind) !== view.key) return;
      const start =
        Number(btn.getAttribute('data-start-line') || btn.getAttribute('data-line')) || 0;
      const end = Number(btn.getAttribute('data-end-line') || start) || start;
      if (!Number.isFinite(start) || start < 1) return;
      const comparison = view.kind === 'comparison';
      const side = btn.getAttribute('data-log-side') === 'b' ? 'b' : 'a';
      try {
        window.dispatchEvent(
          new CustomEvent('sfoc-logi-highlight-lines', {
            detail: {
              startLine: start,
              endLine: end > 0 ? end : start,
              ...(comparison ? { comparison: true, side } : {})
            }
          })
        );
      } catch {
        /* ignore */
      }
    });
  });
}

/**
 * @param {string} [reason]
 */
function mapResumeError(reason) {
  const r = String(reason || '');
  // Local (non-backend) reasons of this panel.
  const local = {
    CANCELLED: 'apexLogViewer.logi.resumeCancelled',
    TIMEOUT: 'logi.error.timeout',
    NETWORK: 'logi.error.network'
  };
  if (local[r]) return t(local[r]);
  // Backend reasons go through the shared mapper (es/en texts in logi.error.*); the raw
  // code is never shown. Anything it cannot place keeps the panel's own generic message.
  const key = resolveLogiErrorKey(r, '', '');
  if (key && key !== 'logi.error.generic') return t(key);
  return t('apexLogViewer.logi.resumeError');
}

/**
 * Summarize always follows Logi Settings language (not prior chat inference).
 * @returns {Promise<string | null>} null → background loads language from storage
 */
async function resolveSummaryLang() {
  try {
    const configRes = await bg({ type: 'aiAdvisor:getConfig' });
    const raw = configRes?.config?.userSettings?.logiLanguage;
    if (raw != null && String(raw).trim() !== '') {
      return normalizeLogiLanguage(raw);
    }
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * @returns {Promise<{ text: string, aiMetrics: Record<string, string | number | boolean> | null }>}
 */
async function runSummaryLoop(request, scope, isCurrent) {
  const { raw, payload, comparison } = scope;
  const execution = scope.parsed.scopedExecution;
  const lineRange = execution ? { start: execution.startLine, end: execution.endLine } : null;
  const parsed = execution ? {
    ...scope.parsed,
    executions: [execution],
    profiling: { soql: [], dml: [], methods: [] },
    meta: { ...scope.parsed.meta, executionCount: 1, failedExecutionCount: execution.hasError ? 1 : 0 }
  } : scope.parsed;
  const searchableRaw = lineRange ? raw.split(/\r?\n/).slice(lineRange.start - 1, lineRange.end).join('\n') : raw;
  const lang = await resolveSummaryLang();
  const baseContext = buildInitialLogContext(parsed, {
    orgId: payload.orgId,
    logId: payload.logId,
    instanceUrl: payload.instanceUrl
  });
  const initialContext = {
    ...baseContext,
    entryPoints: [...new Set((parsed.executions || [])
      .map((item) => redactPii(item.codeUnitLabel || item.label).slice(0, 120)).filter(Boolean))].slice(0, 6),
    ...(lineRange ? { selectedExecution: { startLine: lineRange.start, endLine: lineRange.end } } : {}),
    ...comparison
  };

  /** @type {object[]} */
  let messages = [];
  let skipIterationReserve = false;
  /** @type {Record<string, string | number | boolean> | null} */
  let lastAiMetrics = null;
  const maxRounds = 6;

  for (let round = 0; round < maxRounds; round += 1) {
    if (!isCurrent()) {
      const err = new Error('CANCELLED');
      err.reason = 'CANCELLED';
      throw err;
    }

    const res = await bg({
      type: 'aiAdvisor:summarize',
      requestId: request.id,
      sessionKey: request.key,
      orgId: payload.orgId,
      logId: payload.logId,
      title: payload.title,
      instanceUrl: payload.instanceUrl,
      ...(lang ? { logiLanguage: lang } : {}),
      comparisonSummary: Boolean(comparison?.comparison),
      initialContext,
      messages,
      skipIterationReserve
    });
    if (!isCurrent()) throw new Error('CANCELLED');

    if (!res?.ok) {
      const err = new Error(res?.error || res?.reason || 'UNKNOWN');
      err.reason = res?.reason || 'UNKNOWN';
      throw err;
    }

    if (res.aiMetrics && typeof res.aiMetrics === 'object') {
      lastAiMetrics = /** @type {Record<string, string | number | boolean>} */ (res.aiMetrics);
    }

    const localCalls = res.localToolCalls || [];
    if (!localCalls.length) {
      const content = String(res.content || '').trim();
      if (!content) {
        const err = new Error('EMPTY');
        err.reason = 'EMPTY';
        throw err;
      }
      return { text: content, aiMetrics: lastAiMetrics };
    }

    const assistantMsg = {
      role: 'assistant',
      content: res.content || '',
      tool_calls: localCalls
    };
    messages = [...messages, assistantMsg];

    for (const tc of localCalls) {
      const name = tc?.function?.name;
      let args = {};
      try {
        args = JSON.parse(tc.function?.arguments || '{}');
      } catch {
        args = {};
      }
      let toolResult;
      if (name === 'fetch_log_lines') {
        const start = lineRange ? Math.max(lineRange.start, Number(args.start_line)) : args.start_line;
        const end = lineRange ? Math.min(lineRange.end, Number(args.end_line)) : args.end_line;
        const fetched = lineRange && !(start <= end)
          ? { error: 'outside_selected_execution', lines: [] }
          : fetchLogLines(raw, start, end);
        toolResult = JSON.stringify(enrichLocalToolResult(name, fetched, lang));
      } else if (name === 'fetch_parsed_section') {
        toolResult = JSON.stringify(
          enrichLocalToolResult(name, fetchParsedSection(parsed, args.section), lang)
        );
      } else if (name === 'search_log') {
        const result = searchLog(searchableRaw, args.query, {
          maxResults: args.max_results,
          caseSensitive: args.case_sensitive
        });
        if (lineRange) {
          result.matches = result.matches.map((match) => ({ ...match, line: match.line + lineRange.start - 1 }));
        }
        toolResult = JSON.stringify(enrichLocalToolResult(name, result, lang));
      } else if (name === 'get_stack_around') {
        const line = Number(args.line);
        const result = lineRange && !(line >= lineRange.start && line <= lineRange.end)
          ? { error: 'outside_selected_execution', lines: [] }
          : getStackAround(raw, parsed, line, { radius: args.radius, reason: args.reason, lineRange });
        toolResult = JSON.stringify(enrichLocalToolResult(name, result, lang));
      } else if (name === 'get_hotspots') {
        toolResult = JSON.stringify(
          enrichLocalToolResult(name, getHotspots(parsed, { reason: args.reason }), lang)
        );
      } else {
        toolResult = JSON.stringify({ error: true, message: `Unknown tool: ${name}` });
      }
      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        name,
        content: toolResult
      });
    }
    skipIterationReserve = true;
  }

  const err = new Error('MAX_ROUNDS');
  err.reason = 'MAX_ROUNDS';
  throw err;
}
