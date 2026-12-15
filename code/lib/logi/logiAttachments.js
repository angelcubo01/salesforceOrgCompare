/**
 * Message attachments of the Logi composer: log-line ranges, quoted assistant messages and
 * the "from summary" badge. Pure functions (normalisation, badge labels, the text sent to
 * the model); no DOM and no module state, so they are unit-testable.
 */
import { t } from '../../../shared/i18n.js';

/** @typedef {{ startLine: number, endLine: number, logId: string }} LogiLineRef */
/** @typedef {{ content: string, recordShares?: object[] }} LogiQuoteRef */
/** @typedef {{ content: string }} LogiSummaryRef */

/**
 * @param {unknown} raw
 * @returns {LogiLineRef | null}
 */
export function normalizeLineRef(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const o = /** @type {Record<string, unknown>} */ (raw);
  const startLine = Math.floor(Number(o.startLine));
  const endLine = Math.floor(Number(o.endLine));
  if (!Number.isFinite(startLine) || !Number.isFinite(endLine) || startLine < 1 || endLine < 1) {
    return null;
  }
  const a = Math.min(startLine, endLine);
  const b = Math.max(startLine, endLine);
  return {
    startLine: a,
    endLine: b,
    logId: String(o.logId || 'log').trim().slice(0, 64) || 'log'
  };
}

/**
 * @param {LogiLineRef} ref
 */
export function formatLineRefBadgeLabel(ref) {
  const logId = String(ref.logId || 'log').slice(0, 28);
  if (ref.startLine === ref.endLine) {
    return t('apexLogViewer.logi.lineBadgeSingle', { logId, line: ref.startLine });
  }
  return t('apexLogViewer.logi.lineBadgeRange', {
    logId,
    start: ref.startLine,
    end: ref.endLine
  });
}

/**
 * @param {unknown} raw
 * @returns {LogiQuoteRef | null}
 */
export function normalizeQuoteRef(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const { content, recordShares } = /** @type {Record<string, unknown>} */ (raw);
  const text = String(content || '').trim();
  return text ? { content: text, ...(Array.isArray(recordShares) && recordShares.length ? { recordShares } : {}) } : null;
}

/**
 * @param {string} content
 */
export function formatQuotePreview(content) {
  const flat = String(content || '').replace(/\s+/g, ' ').trim();
  if (!flat) return '';
  const max = 56;
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

/**
 * @param {string} content
 */
export function formatQuoteBadgeLabel(content) {
  return t('apexLogViewer.logi.quoteBadge', { preview: formatQuotePreview(content) });
}

/**
 * @param {unknown} raw
 * @returns {LogiSummaryRef | null}
 */
export function normalizeSummaryRef(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const content = String(/** @type {Record<string, unknown>} */ (raw).content || '').trim();
  return content ? { content } : null;
}

/**
 * @param {string} content
 */
export function formatSummaryBadgeLabel(content) {
  return t('apexLogViewer.logi.summaryBadge', { preview: formatQuotePreview(content) });
}

/**
 * @param {LogiQuoteRef} ref
 * @param {string} [userNote]
 */
export function buildQuoteAttachmentLlmText(ref, userNote = '') {
  const note = String(userNote || '').trim();
  const quoted = String(ref.content || '').trim();
  const base = `The user quoted this previous assistant message:\n\n---\n${quoted}\n---`;
  return note ? `${base}\n\nUser follow-up: ${note}` : base;
}

/**
 * @param {LogiSummaryRef} ref
 * @param {string} [userNote]
 */
export function buildSummaryAttachmentLlmText(ref, userNote = '') {
  const note = String(userNote || '').trim();
  const summary = String(ref.content || '').trim();
  const base = `The user opened Ask Logi from a Logi summary and wants to investigate further.\n\n---\n${summary}\n---`;
  if (note) return `${base}\n\nUser follow-up: ${note}`;
  return `${base}\n\nPlease go deeper on this summary and help investigate.`;
}

/**
 * @param {string} trimmed
 * @param {LogiLineRef | null} lineRef
 * @param {LogiQuoteRef | null} quoteRef
 * @param {LogiSummaryRef | null} [summaryRef]
 */
export function buildQueuedMessageLlmText(trimmed, lineRef, quoteRef, summaryRef = null) {
  if (!lineRef && !quoteRef && !summaryRef) return trimmed;
  if (summaryRef && !lineRef && !quoteRef) {
    return buildSummaryAttachmentLlmText(summaryRef, trimmed);
  }
  /** @type {string[]} */
  const parts = [];
  if (summaryRef) {
    const summary = String(summaryRef.content || '').trim();
    if (summary) {
      parts.push(
        `The user opened Ask Logi from a Logi summary and wants to investigate further.\n\n---\n${summary}\n---`
      );
    }
  }
  if (lineRef) parts.push(buildLineAttachmentLlmText(lineRef, ''));
  if (quoteRef) parts.push(buildQuoteAttachmentLlmText(quoteRef, ''));
  if (trimmed) parts.push(`User follow-up: ${trimmed}`);
  return parts.join('\n\n');
}

/**
 * @param {LogiLineRef} ref
 * @param {string} [userNote]
 */
export function buildLineAttachmentLlmText(ref, userNote = '') {
  const note = String(userNote || '').trim();
  const range =
    ref.startLine === ref.endLine ? `L${ref.startLine}` : `L${ref.startLine}–L${ref.endLine}`;
  const base = `Analyze these Apex debug log lines: ${range} (log id: ${ref.logId}). Use fetch_log_lines for that range before answering.`;
  return note ? `${base}\n\nUser note: ${note}` : base;
}
