/**
 * Message rendering for the Logi chat panel (ChatView seam: "what a message looks like").
 *
 * Pure HTML builders: they take plain data + injected dependencies (`t`, persona name,
 * markdown renderer) and return strings. No DOM access, no module state, so they are
 * unit-testable in Node and replaceable by another view implementation.
 */
import { escapeHtml } from '../../../shared/htmlEscape.js';
import { LOGI_AVATAR_SVG, QUICK_ACTION_META, QUICK_ACTIONS_ICON_SVG } from './logiIcons.js';
import { visibleLogiUserMessage } from '../../../shared/logi/logiVisibleMessage.js';
import { normalizeLogiImages } from '../../../shared/logi/logiImages.js';
import {
  formatLineRefBadgeLabel,
  formatQuoteBadgeLabel,
  formatSummaryBadgeLabel,
  normalizeLineRef,
  normalizeQuoteRef,
  normalizeSummaryRef
} from './logiAttachments.js';

/**
 * @typedef {object} MessageViewDeps
 * @property {(key: string, params?: Record<string, unknown>) => string} t
 * @property {string} [persona] display name of the assistant (config.personaName), default "Logi"
 * @property {() => Record<string, string>} [getQuickActionLabels]
 */

/** @param {MessageViewDeps} deps */
export function personaName(deps) {
  const name = String(deps?.persona || '').trim();
  return name || 'Logi';
}

/**
 * The assistant "thinking" bubble.
 * @param {MessageViewDeps} deps
 */
export function buildThinkingBubbleHtml(deps) {
  return `<div class="logi-advisor-msg logi-advisor-msg--assistant logi-advisor-msg--thinking" aria-live="polite">
    <span class="logi-advisor-msg-avatar">${LOGI_AVATAR_SVG}</span>
    <div class="logi-advisor-msg-wrap">
      <span class="logi-advisor-msg-name">${escapeHtml(personaName(deps))}</span>
      <div class="logi-advisor-msg-body logi-advisor-msg-body--thinking">
          <span class="logi-advisor-thinking-spinner" aria-hidden="true"></span>
          <span class="logi-advisor-thinking-text"></span>
          <span class="logi-advisor-thinking-elapsed" data-logi-thinking-elapsed aria-label="${escapeHtml(deps.t('apexLogViewer.logi.thinkingElapsed'))}">0:00</span>
      </div>
    </div>
  </div>`;
}

/**
 * Empty assistant bubble that receives streamed text.
 * @param {MessageViewDeps} deps
 */
export function buildStreamingBubbleHtml(deps) {
  return `
      <span class="logi-advisor-msg-avatar">${LOGI_AVATAR_SVG}</span>
      <div class="logi-advisor-msg-wrap">
        <span class="logi-advisor-msg-name">${escapeHtml(personaName(deps))}</span>
        <div class="logi-advisor-msg-body logi-advisor-msg-body--md" data-stream-body="1"></div>
      </div>`;
}

/**
 * Banner shown when the active model cannot use the log tools (`toolsSupported === false`).
 * @param {MessageViewDeps} deps
 */
export function buildToolsUnsupportedNoticeHtml(deps) {
  return `<div class="logi-advisor-notice logi-advisor-notice--tools" role="note" data-logi-tools-notice="1">
    <strong class="logi-advisor-notice-title">${escapeHtml(deps.t('logi.ui.toolsUnsupported.title'))}</strong>
    <span class="logi-advisor-notice-body">${escapeHtml(deps.t('logi.ui.toolsUnsupported.body'))}</span>
  </div>`;
}

/**
 * User bubble: quick-action pill, attachment badges, images, or plain text.
 * @param {{ role?: string, content?: string, quickActionId?: string, lineRef?: unknown, quoteRef?: unknown, summaryRef?: unknown, displayText?: string, images?: string[] }} message
 * @param {MessageViewDeps} deps
 */
export function buildUserMessageHtml(message, deps) {
  if (message.inputKind === 'workflow_start') {
    return `<div class="logi-advisor-msg logi-advisor-msg--user logi-advisor-msg--quick-action logi-advisor-msg--workflow-start">
      <div class="logi-advisor-msg-body logi-advisor-msg-body--quick-action logi-advisor-contextual-turn">
        <span class="logi-advisor-contextual-icon" aria-hidden="true">${QUICK_ACTIONS_ICON_SVG}</span>
        <span class="logi-advisor-contextual-copy"><span class="logi-advisor-contextual-prefix">Workflow</span><strong>${escapeHtml(message.content || '')}</strong></span>
      </div>
    </div>`;
  }
  if (message.surfaceActionId || (message.inputKind === 'contextual_action' && message.displayText)) {
    const label = visibleLogiUserMessage(message, deps.t('apexLogViewer.logi.quickActionRan'));
    return `<div class="logi-advisor-msg logi-advisor-msg--user logi-advisor-msg--quick-action">
      <div class="logi-advisor-msg-body logi-advisor-msg-body--quick-action logi-advisor-contextual-turn">
        <span class="logi-advisor-contextual-icon" aria-hidden="true">${QUICK_ACTIONS_ICON_SVG}</span>
        <span class="logi-advisor-contextual-copy"><span class="logi-advisor-contextual-prefix">${escapeHtml(deps.t('logi.framework.chat.actionSent'))}</span><strong>${escapeHtml(label)}</strong></span>
      </div>
    </div>`;
  }
  const actionId = message.quickActionId;
  if (actionId && QUICK_ACTION_META[/** @type {keyof typeof QUICK_ACTION_META} */ (actionId)]) {
    const meta = QUICK_ACTION_META[/** @type {keyof typeof QUICK_ACTION_META} */ (actionId)];
    const label = deps.getQuickActionLabels?.()[actionId] || actionId;
    return `<div class="logi-advisor-msg logi-advisor-msg--user logi-advisor-msg--quick-action">
      <div class="logi-advisor-msg-body logi-advisor-msg-body--quick-action logi-advisor-chip--${meta.tone}">
        <em class="logi-advisor-quick-run">
          <span class="logi-advisor-quick-run-prefix">${escapeHtml(deps.t('apexLogViewer.logi.quickActionRan'))}</span>
          <span class="logi-advisor-quick-run-icon" aria-hidden="true">${meta.icon}</span>
          <span class="logi-advisor-quick-run-label">${escapeHtml(label)}</span>
        </em>
      </div>
    </div>`;
  }
  if (actionId) {
    const label = message.displayText || deps.getQuickActionLabels?.()[actionId] || deps.t('apexLogViewer.logi.quickActionRan');
    return `<div class="logi-advisor-msg logi-advisor-msg--user"><div class="logi-advisor-msg-body">${escapeHtml(label)}</div></div>`;
  }

  const lineRef = normalizeLineRef(message.lineRef);
  const quoteRef = normalizeQuoteRef(message.quoteRef);
  const summaryRef = normalizeSummaryRef(message.summaryRef);
  const images = buildImagePreviewsHtml(message.images, deps);
  if (lineRef || quoteRef || summaryRef) {
    const note = String(message.displayText || '').trim();
    const badges = [];
    if (summaryRef) {
      badges.push(
        `<span class="logi-advisor-line-badge logi-advisor-line-badge--msg logi-advisor-summary-badge">${escapeHtml(formatSummaryBadgeLabel(summaryRef.content))}</span>`
      );
    }
    if (lineRef) {
      badges.push(
        `<span class="logi-advisor-line-badge logi-advisor-line-badge--msg">${escapeHtml(formatLineRefBadgeLabel(lineRef))}</span>`
      );
    }
    if (quoteRef) {
      badges.push(
        `<span class="logi-advisor-line-badge logi-advisor-line-badge--msg logi-advisor-quote-badge">${escapeHtml(formatQuoteBadgeLabel(quoteRef.content))}</span>`
      );
    }
    return `<div class="logi-advisor-msg logi-advisor-msg--user logi-advisor-msg--line-ref${images ? ' logi-advisor-msg--images' : ''}">
      ${images}
      <div class="logi-advisor-msg-body logi-advisor-msg-body--line-ref">
        ${badges.join('')}
        ${note ? `<span class="logi-advisor-line-note">${escapeHtml(note)}</span>` : ''}
      </div>
    </div>`;
  }

  const text = visibleLogiUserMessage(message, deps.t('apexLogViewer.logi.quickActionRan'));
  return `<div class="logi-advisor-msg logi-advisor-msg--user${images ? ' logi-advisor-msg--images' : ''}">
    ${images}
    ${text || !images ? `<div class="logi-advisor-msg-body">${escapeHtml(text)}</div>` : ''}
  </div>`;
}

export function buildImagePreviewsHtml(images, deps, removable = false) {
  const urls = normalizeLogiImages(images);
  if (!urls.length) return '';
  return `<div class="logi-advisor-image-strip ph-no-capture">
    ${urls.map((url, index) => {
      const alt = escapeHtml(deps.t('logi.ui.images.item', { number: index + 1 }));
      const remove = escapeHtml(deps.t('logi.ui.images.remove', { number: index + 1 }));
      return `<div class="logi-advisor-image-tile">
        <img src="${url}" alt="${alt}" decoding="async">
        ${removable ? `<button type="button" class="logi-advisor-image-remove" data-logi-remove-image="${index}" aria-label="${remove}" title="${remove}">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false">
            <path d="M7 7l10 10M17 7L7 17"/>
          </svg>
        </button>` : ''}
      </div>`;
    }).join('')}
  </div>`;
}

/**
 * @param {number} index
 * @param {MessageViewDeps} deps
 */
export function buildAssistantActionsHtml(index, deps) {
  const copy = escapeHtml(deps.t('apexLogViewer.logi.copy'));
  const regenerate = escapeHtml(deps.t('apexLogViewer.logi.regenerate'));
  const quote = escapeHtml(deps.t('apexLogViewer.logi.quote'));
  return `<div class="logi-advisor-msg-actions">
          <button type="button" class="logi-advisor-msg-action" data-logi-msg-action="copy" data-msg-index="${index}">${copy}</button>
          <button type="button" class="logi-advisor-msg-action" data-logi-msg-action="regenerate" data-msg-index="${index}">${regenerate}</button>
          <button type="button" class="logi-advisor-msg-action" data-logi-msg-action="quote" data-msg-index="${index}">${quote}</button>
        </div>`;
}

/**
 * Follow-up suggestion chips.
 * @param {Array<{ id: string, label: string }>} chips
 * @param {string} title
 */
export function buildFollowUpChipsHtml(chips, title) {
  if (!chips.length) return '';
  return `<div class="logi-advisor-followup-chips">
              <span class="logi-advisor-suggest-label">${escapeHtml(title)}</span>
              ${chips
                .map(
                  ({ id, label }) =>
                    `<button type="button" class="logi-advisor-suggest-chip" data-logi-suggest-action="${escapeHtml(id)}">${escapeHtml(label)}</button>`
                )
                .join('')}
            </div>`;
}

/**
 * Suggestion chips of an empty chat.
 * @param {Array<{ id: string, label: string }>} chips
 * @param {string} title
 */
export function buildEmptySuggestHtml(chips, title) {
  if (!chips.length) return '';
  return `<div class="logi-advisor-suggest-chips" id="logiAdvisorEmptySuggest">
          <span class="logi-advisor-suggest-label">${escapeHtml(title)}</span>
          ${chips
            .map(
              ({ id, label }) =>
                `<button type="button" class="logi-advisor-suggest-chip" data-logi-suggest-action="${escapeHtml(id)}">${escapeHtml(label)}</button>`
            )
            .join('')}
        </div>`;
}

/**
 * Assistant bubble.
 * @param {{ bodyHtml: string, filesHtml?: string, toolTrace?: string, actionsHtml?: string, followUpsHtml?: string }} parts
 * @param {MessageViewDeps} deps
 */
export function buildAssistantMessageHtml({ bodyHtml, filesHtml = '', toolTrace = '', actionsHtml = '', followUpsHtml = '' }, deps) {
  return `${toolTrace}<div class="logi-advisor-msg logi-advisor-msg--assistant">
          <span class="logi-advisor-msg-avatar">${LOGI_AVATAR_SVG}</span>
          <div class="logi-advisor-msg-wrap">
            <span class="logi-advisor-msg-name">${escapeHtml(personaName(deps))}</span>
            <div class="logi-advisor-msg-body logi-advisor-msg-body--md">${bodyHtml}${filesHtml ? `<div class="logi-advisor-attached-files">${filesHtml}</div>` : ''}</div>
            ${actionsHtml}
            ${followUpsHtml}
          </div>
        </div>`;
}

/**
 * @param {unknown} raw
 * @returns {Record<string, unknown>}
 */
export function parseToolArguments(raw) {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const value = JSON.parse(raw);
    return value && typeof value === 'object' && !Array.isArray(value)
      ? /** @type {Record<string, unknown>} */ (value)
      : {};
  } catch {
    return {};
  }
}

/**
 * @param {string} text
 */
export function stripInvisibleChars(text) {
  return String(text || '').replace(/[​-‍﻿]/g, '');
}

/**
 * Composer: badges for the pending attachments (summary, log lines, quoted reply).
 * Each badge has a remove button with a stable id that the shell wires.
 * @param {{ summary?: { content: string } | null, line?: { startLine: number, endLine: number, logId: string } | null, quote?: { content: string } | null }} pending
 * @param {MessageViewDeps} deps
 * @returns {string} '' when there is nothing attached
 */
export function buildComposerAttachmentsHtml(pending, deps) {
  /** @type {string[]} */
  const badges = [];
  const badge = (/** @type {string} */ extraClass, /** @type {string} */ label, /** @type {string} */ clearId, /** @type {string} */ removeKey) => {
    const removeLabel = deps.t(removeKey);
    return `
      <span class="logi-advisor-line-badge${extraClass}" title="${escapeHtml(label)}">
        <span class="logi-advisor-line-badge-label">${escapeHtml(label)}</span>
        <button type="button" class="logi-advisor-line-badge-remove" id="${clearId}" aria-label="${escapeHtml(removeLabel)}" title="${escapeHtml(removeLabel)}">×</button>
      </span>`;
  };
  if (pending?.summary) {
    badges.push(
      badge(' logi-advisor-summary-badge', formatSummaryBadgeLabel(pending.summary.content), 'logiAdvisorSummaryAttachClear', 'apexLogViewer.logi.summaryBadgeRemove')
    );
  }
  if (pending?.line) {
    badges.push(badge('', formatLineRefBadgeLabel(pending.line), 'logiAdvisorLineAttachClear', 'apexLogViewer.logi.lineBadgeRemove'));
  }
  if (pending?.quote) {
    badges.push(
      badge(' logi-advisor-quote-badge', formatQuoteBadgeLabel(pending.quote.content), 'logiAdvisorQuoteAttachClear', 'apexLogViewer.logi.quoteBadgeRemove')
    );
  }
  return badges.join('');
}
