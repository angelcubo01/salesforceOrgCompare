import { LOGI_ADVISOR_FLAG } from './apexLogAiAdvisorConfig.js';

/**
 * DOM event name some pages listen to (`document.addEventListener(LOGI_ADVISOR_READY_EVENT, ...)`).
 * Nothing dispatches it any more: the Logi entitlement is decided by the service worker
 * (`assertLogiEntitlement`, 15 min lease against the proxy) and pages re-read it through
 * `aiAdvisor:getConfig` / the `sfocLogiAdvisorCache` storage change. The constant stays so
 * those listeners keep importing a valid name until the UI owners delete them.
 */
export const LOGI_ADVISOR_READY_EVENT = 'sfoc:logi-advisor-ready';

/**
 * Only the evaluation of the PostHog SDK flag counts as "enabled": an encrypted payload
 * can exist while the flag is off (remote config). Kept as a small, tested helper.
 * (The former SDK-driven loader `bootstrapLogiAdvisor` / `hookLogiAdvisorOnFeatureFlags`
 * was unreachable and bypassed the proxy lease, so it was removed.)
 * @param {{ isFeatureEnabled?: (key: string) => unknown, getFeatureFlag?: (key: string) => unknown } | null | undefined} ph
 */
export function isLogiAdvisorFlagEnabled(ph) {
  if (!ph) return false;
  if (typeof ph.isFeatureEnabled === 'function' && ph.isFeatureEnabled(LOGI_ADVISOR_FLAG) === true) {
    return true;
  }
  if (typeof ph.getFeatureFlag === 'function' && ph.getFeatureFlag(LOGI_ADVISOR_FLAG) === true) {
    return true;
  }
  return false;
}
