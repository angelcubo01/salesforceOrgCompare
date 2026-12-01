import { getTelemetryEnabled } from '../extensionSettings.js';
import { isLogiAdvisorOperational, parseLogiAdvisorConfig } from './apexLogAiAdvisorConfig.js';
import { bootstrapLogiAdvisorWithStatus } from './logiAdvisorBootstrap.js';

/**
 * Error code deliberately safe to show in the extension UI.
 * It is an EXPECTED outcome (user outside the cohort, telemetry off, check
 * unavailable), never a bug: `classifyError` treats it as operational and
 * `replyHandlerError` therefore does not send an `$exception`.
 */
export class LogiEntitlementError extends Error {
  /** @param {string} [reason] */
  constructor(reason = 'LOGI_NOT_ENTITLED') {
    super(reason);
    this.name = 'LogiEntitlementError';
    this.reason = reason;
    this.code = reason;
  }
}

/**
 * Single fail-closed guard for every Logi operation. The proxy is the
 * authority for the PostHog cohort; its short cache is bounded by the 15 min
 * JWT lease, so a revocation is never silently accepted for longer.
 *
 * - not entitled        -> `LOGI_NOT_ENTITLED` (cached denial: no proxy traffic per message)
 * - check unavailable   -> `LOGI_ENTITLEMENT_UNAVAILABLE` (transient, retried after a cool-down)
 * - telemetry required  -> `TELEMETRY_REQUIRED`
 *
 * @returns {Promise<import('./apexLogAiAdvisorConfig.js').LogiAdvisorConfig>}
 */
export async function assertLogiEntitlement() {
  const { config: raw, status } = await bootstrapLogiAdvisorWithStatus({ force: true });
  const config = parseLogiAdvisorConfig(raw);
  if (status === 'unavailable') {
    throw new LogiEntitlementError('LOGI_ENTITLEMENT_UNAVAILABLE');
  }
  if (!isLogiAdvisorOperational(config) || config.enabled !== true) {
    throw new LogiEntitlementError('LOGI_NOT_ENTITLED');
  }
  if (config.requireTelemetry && !(await getTelemetryEnabled())) {
    throw new LogiEntitlementError('TELEMETRY_REQUIRED');
  }
  return config;
}
