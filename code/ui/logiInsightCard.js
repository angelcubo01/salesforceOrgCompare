/**
 * Logi insight card: renders a LogiInsight (or a Markdown fallback) with severity,
 * findings and next-step buttons, plus the loading and error states.
 *
 * Pure DOM construction (textContent only, never innerHTML) so model output can
 * never inject markup. The behaviour of next steps is injected by the caller;
 * the card itself never writes to the org and never navigates on its own.
 */
import { t } from '../../shared/i18n.js';
import { createIcon, LOGI_ICON, ACTION_ICONS, STATE_ICONS } from '../workbench/iconRegistry.js';
import { errorKeyForReason, insightToPlainText, safeHttpUrl, usableNextSteps } from './logiSurfaceLogic.js';

const SEVERITY_ICON = Object.freeze({
  ok: STATE_ICONS.success,
  info: STATE_ICONS.info,
  warn: STATE_ICONS.warning,
  critical: STATE_ICONS.error
});

/** @param {string} tag @param {string} [className] @param {string} [text] */
function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** Minimal, safe Markdown rendering for the fallback: paragraphs, bullets, code. */
function renderMarkdownFallback(markdown) {
  const root = el('div', 'logi-insight-md');
  const blocks = String(markdown || '').replace(/\r\n/g, '\n').split(/\n{2,}/);
  for (const block of blocks) {
    const text = block.trim();
    if (!text) continue;
    if (/^```/.test(text)) {
      const code = el('pre', 'logi-insight-code');
      code.textContent = text.replace(/^```[^\n]*\n?/, '').replace(/```\s*$/, '');
      root.appendChild(code);
      continue;
    }
    const lines = text.split('\n');
    if (lines.every((line) => /^\s*[-*]\s+/.test(line))) {
      const list = el('ul', 'logi-insight-list');
      for (const line of lines) list.appendChild(el('li', '', line.replace(/^\s*[-*]\s+/, '')));
      root.appendChild(list);
      continue;
    }
    const heading = text.match(/^#{1,4}\s+(.*)$/);
    root.appendChild(heading && lines.length === 1 ? el('h4', 'logi-insight-h', heading[1]) : el('p', 'logi-insight-p', text.replace(/\n/g, ' ')));
  }
  return root;
}

/** @param {HTMLElement} host */
function clearHost(host) { host.replaceChildren(); }

/**
 * Loading state with a cancel button (aria-live polite).
 * @param {HTMLElement} host
 * @param {{ onCancel?: () => void }} [opts]
 */
export function renderLogiLoading(host, opts = {}) {
  clearHost(host);
  const card = el('section', 'logi-insight logi-insight--loading');
  card.setAttribute('role', 'status');
  card.setAttribute('aria-live', 'polite');
  const icon = createIcon(STATE_ICONS.loading, { size: 20 });
  icon.classList.add('sfoc-icon--spin');
  const copy = el('div', 'logi-insight-loading-copy');
  copy.append(el('strong', '', t('logi.framework.loading.title')), el('span', '', t('logi.framework.loading.hint')));
  card.append(icon, copy);
  if (opts.onCancel) {
    const cancel = el('button', 'logi-btn logi-btn--ghost', t('common.cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', opts.onCancel);
    card.appendChild(cancel);
  }
  host.appendChild(card);
  return card;
}

/**
 * Error state. The reason is mapped to a translated message; the raw code is never shown.
 * @param {HTMLElement} host
 * @param {{ reason?: string, onRetry?: () => void, message?: string }} opts
 */
export function renderLogiError(host, opts = {}) {
  clearHost(host);
  const card = el('section', 'logi-insight logi-insight--error');
  card.setAttribute('role', 'alert');
  card.appendChild(createIcon(STATE_ICONS.error, { size: 20 }));
  const copy = el('div', 'logi-insight-loading-copy');
  copy.append(el('strong', '', t('logi.framework.error.title')), el('span', '', opts.message || t(errorKeyForReason(opts.reason))));
  card.appendChild(copy);
  if (opts.onRetry) {
    const retry = el('button', 'logi-btn', t('logi.framework.error.retry'));
    retry.type = 'button';
    retry.addEventListener('click', opts.onRetry);
    card.appendChild(retry);
  }
  host.appendChild(card);
  return card;
}

/**
 * Renders a result.
 * @param {HTMLElement} host
 * @param {object} opts
 * @param {import('../../shared/logi/logiContract.js').LogiInsight | { markdown: string }} opts.result
 * @param {'json' | 'markdown' | 'fallback'} [opts.outputMode]
 * @param {string} [opts.title]                   Action label shown in the header.
 * @param {string} [opts.model]
 * @param {boolean} [opts.truncated]
 * @param {boolean} [opts.droppedRecordData]
 * @param {(payload: string) => void} [opts.onApply]  Present only when the surface can apply.
 * @param {(step: object) => void} [opts.onAsk]       Opens the chat with the current context.
 * @param {() => void} [opts.onShowSent]              Re-opens the "what was sent" disclosure.
 * @param {() => void} [opts.onDismiss]
 * @param {(text: string) => Promise<void> | void} [opts.copy]   Clipboard writer (injectable).
 * @param {(url: string) => void} [opts.openLink]
 * @param {(message: string, kind?: string) => void} [opts.notify]
 */
export function renderLogiInsight(host, opts) {
  clearHost(host);
  const result = opts.result || { markdown: '' };
  const isMarkdown = typeof /** @type {any} */ (result).markdown === 'string';
  const insight = /** @type {any} */ (result);
  const severity = isMarkdown ? 'info' : (insight.severity || 'info');

  const card = el('section', `logi-insight logi-insight--${severity}`);
  card.setAttribute('role', 'region');
  card.setAttribute('aria-label', t('logi.insight.region'));
  card.dataset.outputMode = opts.outputMode || (isMarkdown ? 'markdown' : 'json');

  // Header: icon, action label, dismiss
  const header = el('header', 'logi-insight-head');
  const brand = el('span', 'logi-insight-brand');
  brand.appendChild(createIcon(LOGI_ICON, { size: 16 }));
  brand.appendChild(el('span', '', opts.title || t('logi.framework.result.title')));
  header.appendChild(brand);
  if (!isMarkdown) {
    const badge = el('span', `logi-badge logi-badge--${severity}`);
    badge.appendChild(createIcon(SEVERITY_ICON[severity] || STATE_ICONS.info, { size: 16 }));
    badge.appendChild(el('span', '', t(`logi.insight.severity.${severity}`)));
    header.appendChild(badge);
  }
  if (opts.onDismiss) {
    const close = el('button', 'logi-icon-btn');
    close.type = 'button';
    close.title = t('logi.framework.result.dismiss');
    close.setAttribute('aria-label', t('logi.framework.result.dismiss'));
    close.appendChild(createIcon(ACTION_ICONS.close, { size: 16 }));
    close.addEventListener('click', opts.onDismiss);
    header.appendChild(close);
  }
  card.appendChild(header);

  const body = el('div', 'logi-insight-body');
  if (isMarkdown) {
    if (opts.outputMode === 'fallback') body.appendChild(el('p', 'logi-insight-note', t('logi.framework.result.fallback')));
    body.appendChild(renderMarkdownFallback(insight.markdown));
  } else {
    if (insight.headline) body.appendChild(el('h3', 'logi-insight-headline', insight.headline));
    const findings = el('div', 'logi-insight-findings');
    if (!insight.findings?.length) {
      findings.appendChild(el('p', 'logi-insight-note', t('logi.insight.noFindings')));
    }
    for (const finding of insight.findings || []) {
      const item = el('article', 'logi-finding');
      if (finding.title) item.appendChild(el('h4', 'logi-finding-title', finding.title));
      if (finding.detail) item.appendChild(el('p', 'logi-finding-detail', finding.detail));
      if (finding.evidence) {
        const evidence = el('p', 'logi-finding-evidence');
        evidence.append(el('span', 'logi-finding-evidence-label', `${t('logi.insight.evidence')}: `), el('code', '', finding.evidence));
        item.appendChild(evidence);
      }
      findings.appendChild(item);
    }
    body.appendChild(findings);
  }
  card.appendChild(body);

  // Next steps
  const notify = opts.notify || (() => {});
  const copyText = opts.copy || ((text) => navigator.clipboard.writeText(text));
  const steps = isMarkdown ? [] : usableNextSteps(insight.nextSteps, { canApply: typeof opts.onApply === 'function', canAsk: typeof opts.onAsk === 'function' });
  const actions = el('footer', 'logi-insight-actions');
  if (steps.length) {
    const group = el('div', 'logi-steps');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', t('logi.insight.nextSteps'));
    for (const step of steps) {
      const button = el('button', `logi-btn logi-btn--step logi-btn--${step.kind}`);
      button.type = 'button';
      button.title = t(`logi.insight.step.${step.kind}`);
      button.append(el('span', 'logi-btn-kind', t(`logi.insight.step.${step.kind}`)), el('span', 'logi-btn-label', step.label));
      button.addEventListener('click', async () => {
        if (step.kind === 'copy') {
          try { await copyText(step.payload); notify(t('logi.insight.copied'), 'success'); } catch { notify(t('logi.insight.copyFailed'), 'error'); }
        } else if (step.kind === 'apply') {
          opts.onApply?.(step.payload);
          notify(t('logi.insight.applied'), 'success');
        } else if (step.kind === 'open') {
          const url = safeHttpUrl(step.payload);
          if (url) (opts.openLink || ((u) => window.open(u, '_blank', 'noopener,noreferrer')))(url);
        } else if (step.kind === 'ask') {
          opts.onAsk?.(step);
        }
      });
      group.appendChild(button);
    }
    actions.appendChild(group);
  }
  const tools = el('div', 'logi-insight-tools');
  const copyAll = el('button', 'logi-btn logi-btn--ghost', t('logi.insight.copyAll'));
  copyAll.type = 'button';
  copyAll.addEventListener('click', async () => {
    try { await copyText(insightToPlainText(result)); notify(t('logi.insight.copied'), 'success'); } catch { notify(t('logi.insight.copyFailed'), 'error'); }
  });
  tools.appendChild(copyAll);
  if (opts.onAsk) {
    const ask = el('button', 'logi-btn logi-btn--ghost', t('logi.insight.step.ask'));
    ask.type = 'button';
    ask.title = t('logi.framework.chat.open');
    ask.addEventListener('click', () => opts.onAsk?.(null));
    tools.appendChild(ask);
  }
  if (opts.onShowSent) {
    const sent = el('button', 'logi-btn logi-btn--ghost', t('logi.privacy.whatWasSent'));
    sent.type = 'button';
    sent.addEventListener('click', opts.onShowSent);
    tools.appendChild(sent);
  }
  actions.appendChild(tools);
  card.appendChild(actions);

  // Footer notes
  const notes = el('p', 'logi-insight-foot');
  const parts = [t('logi.insight.disclaimer')];
  if (opts.droppedRecordData) parts.push(t('logi.privacy.recordData.dropped'));
  else if (opts.truncated) parts.push(t('logi.framework.result.truncated'));
  if (opts.model) parts.push(t('logi.framework.result.model', { model: String(opts.model).slice(0, 80) }));
  notes.textContent = parts.join(' · ');
  card.appendChild(notes);

  host.appendChild(card);
  return card;
}
