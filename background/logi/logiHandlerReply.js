/**
 * Uniform replies for every `aiAdvisor:*` / `logi:*` message so the UI always gets
 * `{ ok:false, reason, error, errorKey }` instead of an opaque `{ ok:false, error }`
 * (which is what the generic `replyHandlerError` produces and which discards `e.reason`).
 *
 * Reporting policy:
 *  - expected outcomes (not entitled, telemetry required, check unavailable) are NEVER
 *    sent as `$exception`; a transient unavailable check is analytics-only;
 *  - provider/transport failures are already tracked as `logi_usage action=error` by the
 *    execution layer, so they are not duplicated here either;
 *  - anything else is a real defect: delegate to the generic reporter.
 */
import { buildLogiFailure, extractLogiReasonCode, isLogiExpectedError } from '../../shared/logi/logiErrors.js';

/**
 * @param {(response: object) => void} reply
 * @param {unknown} e
 * @param {{ fallbackReason?: string, report?: (e: unknown) => void }} [opts]
 *   `report` receives only errors that look like real bugs (no LOGI_* / known code).
 */
export function replyLogiFailure(reply, e, opts = {}) {
  const code = extractLogiReasonCode(e);
  const failure = buildLogiFailure(
    code ? e : opts.fallbackReason ? Object.assign(new Error(String(/** @type {any} */ (e)?.message || e || opts.fallbackReason)), { reason: opts.fallbackReason }) : e
  );
  if (!code && !isLogiExpectedError(e) && typeof opts.report === 'function') {
    try { opts.report(e); } catch { /* reporting must never break the reply */ }
  }
  reply(failure);
  return failure;
}
