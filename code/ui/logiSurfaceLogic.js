/**
 * DOM-free logic behind the Logi surface entry points and the insight card.
 * Kept separate so it can be unit tested in node; the DOM modules are thin wrappers.
 */
import { budgetLogiContext, LOGI_RECORD_ROW_CAP } from '../../shared/logi/logiContextBudget.js';
import { LOGI_NEXT_STEP_KINDS } from '../../shared/logi/logiContract.js';
import { mapLogiErrorToI18nKey } from '../../shared/logi/logiErrors.js';

export const LOGI_NO_CONTEXT_ERROR = 'LOGI_NO_CONTEXT';

/**
 * Resolves the surface for the active tool. A surface matches by `toolId`
 * (the `#typeSelect` value) and, as a fallback, by `panelId` visibility.
 * @param {import('../../shared/logi/logiContract.js').LogiSurfaceDefinition[]} surfaces
 * @param {{ toolId?: string, isPanelVisible?: (panelId: string) => boolean }} state
 */
export function pickActiveSurface(surfaces, state = {}) {
  const toolId = String(state.toolId || '');
  if (toolId) {
    const byTool = surfaces.find((surface) => surface.toolId === toolId);
    if (byTool) return byTool;
  }
  if (typeof state.isPanelVisible === 'function') {
    return surfaces.find((surface) => state.isPanelVisible(surface.panelId)) || null;
  }
  return null;
}

/**
 * Per-session record-data confirmation, isolated per org: confirming rows for one
 * org never carries over to another, and `reset()` forgets everything.
 */
export function createRecordDataConsent() {
  /** @type {Set<string>} */
  const granted = new Set();
  const key = (surfaceId, orgId, sessionId = 'page') =>
    `${String(orgId || '_')}::${String(surfaceId || '')}::${String(sessionId || 'page')}`;
  return {
    has: (surfaceId, orgId, sessionId) => granted.has(key(surfaceId, orgId, sessionId)),
    grant: (surfaceId, orgId, sessionId) => { granted.add(key(surfaceId, orgId, sessionId)); },
    revoke: (surfaceId, orgId, sessionId) => { granted.delete(key(surfaceId, orgId, sessionId)); },
    reset: () => granted.clear(),
    size: () => granted.size
  };
}

/**
 * Builds exactly what the background will send, so "What will be sent" shows the
 * real payload (same budget function, same confirmation rule as `logi:runAction`).
 * @param {unknown} rawContext
 * @param {{ dataClass: 'metadata' | 'record-data', confirmedRecordData?: boolean }} opts
 */
export function buildSendPreview(rawContext, opts) {
  const budgeted = budgetLogiContext(rawContext, {
    dataClass: opts.dataClass,
    confirmedRecordData: opts.dataClass === 'record-data' && opts.confirmedRecordData === true
  });
  return {
    json: JSON.stringify(budgeted.context, null, 2),
    truncated: budgeted.truncated,
    droppedRecordData: budgeted.droppedRecordData,
    maskedRows: opts.dataClass === 'record-data' && opts.confirmedRecordData === true,
    rowCap: LOGI_RECORD_ROW_CAP
  };
}

/**
 * Whether the action needs the one-time record-data confirmation before sending.
 * @param {{ dataClass: string }} prompt
 * @param {boolean} alreadyConfirmed
 */
export function needsRecordDataConfirmation(prompt, alreadyConfirmed) {
  return prompt?.dataClass === 'record-data' && !alreadyConfirmed;
}

/**
 * Maps a `logi:runAction` failure reason to an i18n key.
 * Framework-specific outcomes keep their own keys; everything else (provider HTTP
 * statuses, quotas, proxy, network, limits...) goes through core's taxonomy so the
 * user always sees an actionable, translated message and never a raw code.
 * @param {unknown} reason
 */
export function errorKeyForReason(reason) {
  const r = String(reason || '');
  if (r === 'LOGI_SURFACE_DISABLED') return 'logi.framework.error.surfaceDisabled';
  if (r === 'LOGI_EMPTY_RESPONSE') return 'logi.framework.error.emptyResponse';
  if (r === 'LOGI_ACTION_UNKNOWN' || r === 'LOGI_NO_CONTEXT') return 'logi.framework.error.actionUnknown';
  if (!r) return 'logi.framework.error.unknown';
  return mapLogiErrorToI18nKey(r);
}

/**
 * Normalises an http(s) link for an `open` next step. Anything else is refused so a
 * model can never smuggle a `javascript:` / `data:` URL into a button.
 * @param {unknown} payload
 * @returns {string | null}
 */
export function safeHttpUrl(payload) {
  const text = typeof payload === 'string' ? payload.trim() : '';
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Splits next steps into the buttons the card can render. A step whose action
 * cannot be performed (apply without a handler, open with a bad URL, empty copy)
 * is dropped instead of rendering a dead button.
 * @param {Array<{ label: string, kind: string, payload?: string }>} nextSteps
 * @param {{ canApply: boolean, canAsk: boolean }} caps
 */
export function usableNextSteps(nextSteps, caps) {
  return (Array.isArray(nextSteps) ? nextSteps : []).filter((step) => {
    if (!step || !step.label || !LOGI_NEXT_STEP_KINDS.includes(step.kind)) return false;
    if (step.kind === 'apply') return caps.canApply && Boolean(step.payload);
    if (step.kind === 'open') return safeHttpUrl(step.payload) !== null;
    if (step.kind === 'copy') return Boolean(step.payload);
    if (step.kind === 'ask') return caps.canAsk;
    return false;
  });
}

/** Plain-text rendering of a result (for "copy analysis"). */
export function insightToPlainText(result) {
  if (!result) return '';
  if (typeof result.markdown === 'string') return result.markdown;
  const lines = [];
  if (result.headline) lines.push(result.headline, '');
  for (const finding of result.findings || []) {
    lines.push(`- ${finding.title}${finding.detail ? `: ${finding.detail}` : ''}${finding.evidence ? ` [${finding.evidence}]` : ''}`);
  }
  if (result.nextSteps?.length) {
    lines.push('', ...result.nextSteps.map((step, index) => `${index + 1}. ${step.label}`));
  }
  return lines.join('\n').trim();
}

/**
 * Chat session context for "Ask more". Always carries the orgId so the conversation is
 * isolated per org (the legacy builder falls back to `_` otherwise).
 * @param {{ surface: { id: string }, actionId: string, orgId?: string | null, title: string, context: object, summaryText?: string, prefill?: string }} input
 */
export function buildChatSessionPayload(input) {
  const orgId = String(input.orgId || '').trim();
  const context = input.context && typeof input.context === 'object' ? input.context : {};
  const artifactId = String(
    context.artifactId || context.logId || context.recordId || context.activeFileName ||
    context.bundleName || context.objectName || context.name || 'default'
  ).trim();
  return {
    orgId: orgId || undefined,
    logId: `surface:${input.surface.id}`,
    title: input.title,
    surfaceId: input.surface.id,
    toolId: input.surface.toolId,
    artifactId: artifactId.slice(0, 160),
    entryActionId: input.actionId || undefined,
    contextRevision: Date.now()
  };
}

/** Throws the sentinel the contract defines for "nothing to analyse yet". */
export function isNoContextError(err) {
  return String(err?.message || err || '') === LOGI_NO_CONTEXT_ERROR;
}

/**
 * Health Monitor context from the STRUCTURED section results (never innerText):
 * `{ org, sections: [{ id, group, title, metrics, columns, rows, chart, note }] }`.
 * Only sections that have been run are included; a section with a note and no data is
 * kept so the model can say it "could not be checked". Throws LOGI_NO_CONTEXT when
 * nothing has been analysed yet.
 * @param {{ org?: { name?: string, apiVersion?: string } | null, results: Map<string, any>, sections: Array<{ id: string, group: string, title: string }> }} input
 */
export function buildHealthMonitorContext(input) {
  const sections = [];
  for (const def of input.sections || []) {
    const result = input.results?.get?.(def.id);
    if (!result) continue;
    const chart = result.chart && Array.isArray(result.chart.values)
      ? { labels: (result.chart.labels || []).slice(0, 30), values: result.chart.values.slice(0, 30), suffix: result.chart.suffix || '' }
      : null;
    sections.push({
      id: def.id,
      group: def.group,
      title: result.title || def.title,
      metrics: (result.metrics || []).slice(0, 12).map((metric) => ({ label: metric.label, value: metric.value })),
      columns: result.columns || [],
      rows: (result.rows || []).slice(0, 25),
      rowCount: (result.rows || []).length,
      chart,
      note: result.note || ''
    });
  }
  if (!sections.length) throw new Error(LOGI_NO_CONTEXT_ERROR);
  return {
    org: { name: String(input.org?.name || '').slice(0, 80), apiVersion: String(input.org?.apiVersion || '') },
    sections
  };
}
