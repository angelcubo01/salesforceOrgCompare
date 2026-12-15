/**
 * One-shot Logi action handler (message type `logi:runAction`), see
 * shared/logi/logiContract.js for the frozen request/response shapes.
 *
 * Pipeline (every step fails closed):
 *   entitlement -> remote surface flag -> prompt lookup -> usage limits ->
 *   context budget (record-data rule) -> provider/model resolution ->
 *   ONE completion WITHOUT tools -> insight parse (markdown fallback) ->
 *   usage counting -> telemetry (no content, ever).
 *
 * Telemetry is emitted HERE (single source, additive only): `logi_usage` with
 * action `insight_run` / `assist_run` (or `error` / `limit_reached`) plus one
 * `$ai_generation`. Neither carries prompt, context or answer text.
 */
import { normalizeUsage } from '../../shared/logi/aiProviderStream.js';
import { assertLogiEntitlement } from '../../shared/logi/logiEntitlement.js';
import { assertLogiSurfaceEnabled } from '../../shared/logi/logiGate.js';
import { getLogiPrompt, composeLogiSystemPrompt } from '../../shared/logi/logiPromptRegistry.js';
import { budgetLogiContext } from '../../shared/logi/logiContextBudget.js';
import { resolveLogiActionResult } from '../../shared/logi/logiInsightSchema.js';
import { loadLogiUserSettings } from '../../shared/logi/logiUserSettings.js';
import { normalizeLogiLanguage } from '../../shared/logi/logiLanguages.js';
import {
  buildLogiActionTelemetry,
  buildLogiErrorMetrics,
  buildLogiGenerationExtraProps,
  hashLogiSessionKey
} from '../../shared/logi/logiAiMetrics.js';
import { classifyLogiErrorSource, isLogiExpectedError, toLogiFailureReason } from '../../shared/logi/logiErrors.js';
import { getOrCreateTelemetryInstallId } from '../../shared/telemetryInstallId.js';
import { resolveLogiExecution, runLogiCompletion, isFreeLogiExecution } from './logiExecution.js';
import { logiExecutionDestination, validLogiRecordShares } from '../../code/lib/logi/logiRecordAccess.js';
import { checkLogiUsageLimits, recordLogiUsage } from './logiAdvisorUsage.js';
import { beginLogiRequest, finishLogiRequest } from './logiAdvisorRequests.js';
import { captureLogiUsage } from './posthogLogiTelemetry.js';
import { captureAiGeneration } from '../posthogAiTelemetry.js';

const MAX_TOKENS = Object.freeze({ json: 1600, markdown: 2000 });
const LIMIT_REASONS = new Set(['MAX_CHATS_USER', 'MAX_CHATS_DAY', 'MAX_CHATS_MONTH']);
const SAFE_ID = /^[a-z0-9._-]{1,80}$/i;

/** Error carrying a stable, UI-mappable reason code. */
export class LogiRunActionError extends Error {
  /** @param {string} reason */
  constructor(reason) {
    super(reason);
    this.name = 'LogiRunActionError';
    this.reason = reason;
  }
}

/** @param {unknown} value */
function safeId(value) {
  const s = typeof value === 'string' ? value.trim() : '';
  return SAFE_ID.test(s) ? s : '';
}

/** @param {unknown} context */
function hasContext(context) {
  return Boolean(context && typeof context === 'object' && Object.keys(context).length > 0);
}


/** Reason code to hand back to the UI (core taxonomy: legacy transport reasons kept, real code otherwise). */
export function reasonFromError(err) {
  return toLogiFailureReason(err).slice(0, 64);
}

/** Keeps the service worker alive during a slow completion. */
async function withKeepalive(fn) {
  const ping = () => { try { void chrome.storage?.local?.get?.('sfoc_sw_keepalive'); } catch { /* ignore */ } };
  ping();
  const timer = setInterval(ping, 12_000);
  try { return await fn(); } finally { clearInterval(timer); }
}

/** Pending telemetry promises (so tests can flush them deterministically). */
const pendingTelemetry = new Set();

/** @param {() => Promise<unknown>} task */
function emit(task) {
  const promise = (async () => { try { await task(); } catch { /* telemetry is best-effort */ } })();
  pendingTelemetry.add(promise);
  void promise.finally(() => pendingTelemetry.delete(promise));
}

/** Resolves when every telemetry emission started so far has settled. Tests only. */
export async function flushLogiRunActionTelemetry() {
  await Promise.allSettled([...pendingTelemetry]);
}

/**
 * @param {object} message `{ surfaceId, actionId, context, recordShare?, orgId?, requestId?, logiLanguage? }`
 * @returns {Promise<object>} contract response (never throws)
 */
export async function handleLogiRunAction(message = {}) {
  const surfaceId = safeId(message?.surfaceId);
  const actionId = safeId(message?.actionId);
  const orgId = typeof message?.orgId === 'string' ? message.orgId.trim().slice(0, 64) : '';
  const requestId = typeof message?.requestId === 'string' ? message.requestId.trim() : '';
  const sessionKey = `${surfaceId}::${orgId || '_'}`;
  /** @type {any} */ let config = null;
  /** @type {any} */ let prompt = null;
  /** @type {any} */ let exec = null;
  let budgeted = null;
  const signal = beginLogiRequest(requestId);

  /** Failure telemetry + response. */
  const fail = (err) => {
    const reason = reasonFromError(err);
    // No telemetry for cancellations or for users outside the cohort (same as the chat path).
    if (reason !== 'CANCELLED' && !isLogiExpectedError(err) && classifyLogiErrorSource(reason) !== 'entitlement') {
      emit(async () => {
        const base = buildLogiErrorMetrics(err instanceof Error ? err : new Error(reason), {
          transport: exec?.transport, modelConfigured: exec?.model
        });
        const source = classifyLogiErrorSource(err instanceof Error ? err : reason);
        await captureLogiUsage({
          action: LIMIT_REASONS.has(reason) ? 'limit_reached' : 'error',
          ...base,
          ...(source ? { sfoc_error_source: source } : {}),
          ...(LIMIT_REASONS.has(reason) ? { sfoc_limit_reason: reason } : {}),
          sfoc_surface: surfaceId,
          sfoc_action_id: actionId,
          ...(prompt ? { sfoc_prompt_version: prompt.promptVersion, sfoc_data_class: prompt.dataClass } : {}),
          ...(exec?.providerLabel ? { sfoc_provider: exec.providerLabel } : {}),
          sfoc_session_key: hashLogiSessionKey(sessionKey)
        });
      });
    }
    return { ok: false, reason };
  };

  try {
    if (!surfaceId || !actionId) throw new LogiRunActionError('LOGI_ACTION_UNKNOWN');

    // 1. Entitlement (single fail-closed guard) and 2. remote per-surface switch.
    config = await assertLogiEntitlement();
    assertLogiSurfaceEnabled(surfaceId, config);

    // 3. Prompt lookup.
    prompt = getLogiPrompt(surfaceId, actionId);
    if (!prompt) throw new LogiRunActionError('LOGI_ACTION_UNKNOWN');
    if (!hasContext(message.context)) throw new LogiRunActionError('LOGI_NO_CONTEXT');

    // 4. Usage limits (a one-shot action counts like a new conversation; charged only on success).

    // Resolve the destination before preparing record data for the provider.
    const userSettings = await loadLogiUserSettings();
    // One-shot actions have no per-chat model picker: the legacy chain / provider default applies.
    exec = await resolveLogiExecution(config, userSettings, { ignoreLegacySelection: true });
    const recordShare = message.recordShare;
    const confirmedRecordData = prompt.dataClass === 'record-data' && recordShare?.surfaceId === surfaceId &&
      await validLogiRecordShares(message.requestId, [recordShare], logiExecutionDestination(exec));
    if (recordShare && !confirmedRecordData) throw new LogiRunActionError('LOGI_RECORD_ACCESS_CHANGED');
    budgeted = budgetLogiContext(message.context, { dataClass: prompt.dataClass, confirmedRecordData });
    const free = isFreeLogiExecution(exec);
    if (free) {
      const limit = await checkLogiUsageLimits({ isNewChat: true });
      if (!limit.ok) throw new LogiRunActionError(limit.reason);
    }
    const lang = normalizeLogiLanguage(message.logiLanguage || userSettings.logiLanguage);
    const systemPrompt = composeLogiSystemPrompt(prompt, {
      lang, persona: config.personaName || 'Logi', hasOrg: Boolean(orgId)
    });
    const request = {
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: String(prompt.buildUserMessage(budgeted.context) || '') }
      ],
      // One-shot actions never get tools: no org queries, no local log tools.
      max_tokens: MAX_TOKENS[prompt.outputFormat] || MAX_TOKENS.markdown
    };

    // 7. The single completion.
    const installId = await getOrCreateTelemetryInstallId();
    // runLogiCompletion owns the BYOK gate, capability handling and bounded retries.
    const raw = await withKeepalive(() => runLogiCompletion(exec, request, { config, signal, installId,
      beforeProviderRequest: recordShare ? () => validLogiRecordShares(message.requestId, [recordShare], logiExecutionDestination(exec)) : undefined }));
    const usage = normalizeUsage(raw?.usage);
    const result = { ...raw, usage: Object.keys(usage).length ? usage : undefined };

    // 8. Parse (JSON insight, tolerant) or keep Markdown.
    const content = String(result.content || '').trim();
    if (!content) throw new LogiRunActionError('LOGI_EMPTY_RESPONSE');
    const parsed = resolveLogiActionResult(content, prompt.outputFormat);

    // 9. Usage counting (success only).
    await recordLogiUsage({ isNewChat: free, llmCalls: 1 });

    // 10. Telemetry (additive, content-free).
    const modelUsed = String(result.model || exec.model || '');
    // Telemetry helpers only ever see a content-free copy of the completion.
    const metricsResult = { ...result, content: undefined, tool_calls: undefined };
    const usageSource = Object.keys(usage).length ? 'provider' : 'missing';
    emit(async () => {
      await captureLogiUsage({
        action: prompt.mode === 'assist' ? 'assist_run' : 'insight_run',
        ...buildLogiActionTelemetry({
          surfaceId, actionId, promptVersion: prompt.promptVersion, outputMode: parsed.outputMode,
          provider: exec.providerLabel, model: modelUsed, result: metricsResult, config,
          transport: exec.transport, dataClass: prompt.dataClass, truncated: budgeted.truncated, sessionKey,
          logiMode: exec.runtime?.mode, requestedMode: exec.runtime?.requestedMode,
          modeFallback: Boolean(result.modeFallback || exec.runtime?.modeFallback),
          retryCount: result.retryCount, toolsSupported: exec.toolsSupported,
          modelConfigured: exec.kind === 'provider' ? exec.provider?.model : config.model,
          modelSelected: exec.model,
          modelSource: exec.modelSource
        }),
        sfoc_usage_source: usageSource
      });
    });
    emit(async () => {
      await captureAiGeneration({
        model: modelUsed, latencyMs: result.latencyMs, usage: result.usage, cost: result.cost,
        logId: `surface:${surfaceId}`, iteration: 0, result: metricsResult, config,
        context: {
          sessionKey, mode: 'action', actualTransport: exec.transport,
          modelConfigured: exec.kind === 'provider' ? exec.provider?.model : config.model,
          modelResolved: exec.model || modelUsed,
          modelSelected: exec.model || '',
          modelSource: exec.modelSource
        },
        transport: exec.transport,
        provider: exec.providerLabel,
        extraProps: buildLogiGenerationExtraProps({
          surfaceId, actionId, promptVersion: prompt.promptVersion, outputMode: parsed.outputMode,
          provider: exec.providerLabel, usageSource, toolsSupported: exec.toolsSupported, retryCount: result.retryCount
        })
      });
    });

    return {
      ok: true,
      result: parsed.result,
      outputMode: parsed.outputMode,
      usage: result.usage,
      provider: exec.providerLabel,
      model: modelUsed,
      // Additive (not in the frozen contract): lets the UI tell the user what was left out.
      meta: { truncated: budgeted.truncated, droppedRecordData: budgeted.droppedRecordData, latencyMs: Math.round(Number(result.latencyMs) || 0) }
    };
  } catch (err) {
    return fail(err);
  } finally {
    finishLogiRequest(requestId);
  }
}
