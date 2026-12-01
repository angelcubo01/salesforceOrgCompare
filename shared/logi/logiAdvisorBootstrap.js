import {
  isLogiAdvisorOperational,
  LOGI_PROXY_BOOTSTRAP_URL,
  parseLogiAdvisorConfig
} from './apexLogAiAdvisorConfig.js';
import {
  canSkipLogiAdvisorRemoteFetch,
  clearLogiAdvisorCache,
  isLogiAdvisorCacheFresh,
  readLogiAdvisorCacheEntry,
  writeLogiAdvisorCache
} from './logiAdvisorCache.js';
import { fetchLogiAdvisorRemoteConfig, LogiFlagDisabledError } from './fetchLogiAdvisorRemoteConfig.js';
import { applyQuotaBonuses } from './logiQuotaBonus.js';
import { isUsableFeatureFlagPayload } from '../posthogFlagPayload.js';
import { getOrCreateTelemetryInstallId } from '../telemetryInstallId.js';
import { isLogiEntitlementDenial } from './logiErrors.js';

/**
 * Outcome of an entitlement check.
 *  - `ok`          : Logi is available (fresh remote answer or a cache inside the 15 min lease).
 *  - `denied`      : the proxy answered and this installation is NOT entitled (cached for the lease,
 *                    so a non-entitled user never makes the proxy do work on every message).
 *  - `unavailable` : the check itself failed (network, 5xx, no installId). Fail closed, but this is
 *                    NOT a denial: it is retried (after a short cool-down) and reported as such.
 * @typedef {'ok' | 'denied' | 'unavailable'} LogiBootstrapStatus
 */

/** Cool-down after a failed check, so an outage cannot turn into a request storm. */
export const LOGI_BOOTSTRAP_FAILURE_COOLDOWN_MS = 30_000;

/** @type {Promise<{ config: import('./apexLogAiAdvisorConfig.js').LogiAdvisorConfig, status: LogiBootstrapStatus }> | null} */
let bootstrapInFlight = null;
let lastFailureAt = 0;

/** @param {import('./apexLogAiAdvisorConfig.js').LogiAdvisorConfig} config */
function statusOf(config) {
  return isLogiAdvisorOperational(config) && config.enabled === true ? 'ok' : 'denied';
}

/**
 * @param {unknown} remotePayload
 * @param {unknown} quotaBonus
 */
function parseConfigWithQuotaBonus(remotePayload, quotaBonus) {
  const config = parseLogiAdvisorConfig(remotePayload);
  return applyQuotaBonuses(config, quotaBonus);
}

/**
 * Records "this installation is not entitled" for the whole lease. Used when the
 * proxy answers 403 LOGI_NOT_ENTITLED on /v1/session or /v1/chat.
 */
export async function markLogiEntitlementDenied() {
  lastFailureAt = 0;
  return clearLogiAdvisorCache({ fromRemote: true });
}

/**
 * Loads the Logi config from logi-proxy and reports HOW it was decided.
 *
 * - Lease: a remote answer (positive or negative) is reused for 15 minutes
 *   (`LOGI_ADVISOR_REMOTE_MIN_INTERVAL_MS`). After that a forced check needs the network.
 * - Telemetry off does NOT keep an old config alive: the same lease applies, so a revoked
 *   cohort cannot outlive it just because telemetry was switched off.
 * - Without `force` the network is never opened; the cached entry is returned as is.
 * - One in-flight check is shared (anti-herd), also across `force` callers.
 * - A 403 (`flag_disabled` from /v1/advisor-config or `LOGI_NOT_ENTITLED` from /v1/session)
 *   is a DENIAL: the disabled config is cached for the lease.
 * - Any other failure is `unavailable`: Logi stays closed, nothing is cached as a denial.
 *
 * @param {{ force?: boolean }} [opts]
 * @returns {Promise<{ config: import('./apexLogAiAdvisorConfig.js').LogiAdvisorConfig, status: LogiBootstrapStatus }>}
 */
export async function bootstrapLogiAdvisorWithStatus(opts = {}) {
  const force = opts.force === true;
  const cached = await readLogiAdvisorCacheEntry();
  if (canSkipLogiAdvisorRemoteFetch(cached, { force })) {
    return { config: cached.config, status: statusOf(cached.config) };
  }

  // Solo Ajustes y el detalle de un log solicitan force:true. Las operaciones
  // posteriores (chat, límites, guardar preferencias) no pueden abrir una
  // comprobación de acceso propia.
  if (!force) {
    return { config: cached.config, status: statusOf(cached.config) };
  }

  if (bootstrapInFlight) {
    return bootstrapInFlight;
  }

  if (lastFailureAt && Date.now() - lastFailureAt < LOGI_BOOTSTRAP_FAILURE_COOLDOWN_MS) {
    return { config: await clearLogiAdvisorCache({ fromRemote: false }), status: 'unavailable' };
  }

  bootstrapInFlight = (async () => {
    try {
      const installId = await getOrCreateTelemetryInstallId();
      const proxyUrl = cached.config?.proxyUrl || LOGI_PROXY_BOOTSTRAP_URL;
      if (!proxyUrl || !installId) {
        console.warn('[logi] bootstrap omitido: sin proxyUrl o installId', {
          proxyUrl: Boolean(proxyUrl),
          installId: Boolean(installId)
        });
        lastFailureAt = Date.now();
        return { config: await clearLogiAdvisorCache({ fromRemote: false }), status: 'unavailable' };
      }

      const remote = await fetchLogiAdvisorRemoteConfig({
        proxyUrl,
        installId
      });

      if (!isUsableFeatureFlagPayload(remote.payload)) {
        console.warn('[logi] proxy devolvió payload no usable', { proxyUrl });
        lastFailureAt = Date.now();
        return { config: await clearLogiAdvisorCache({ fromRemote: false }), status: 'unavailable' };
      }

      const config = parseConfigWithQuotaBonus(remote.payload, remote.quotaBonus);
      lastFailureAt = 0;
      if (!isLogiAdvisorOperational(config)) {
        console.warn('[logi] payload del proxy no es operacional', {
          enabled: config.enabled,
          showButton: config.showButton,
          transport: config.transport
        });
      }
      // Una respuesta válida (también la que deshabilita Logi) se cachea: evita
      // repetir la consulta de cohorte en cada apertura de log.
      await writeLogiAdvisorCache(config, { fromRemote: true });
      return { config, status: statusOf(config) };
    } catch (err) {
      if (err instanceof LogiFlagDisabledError || isLogiEntitlementDenial(err)) {
        console.warn('[logi] sin acceso a Logi (fuera de cohort o flag off)');
        return { config: await markLogiEntitlementDenied(), status: 'denied' };
      }
      console.warn('[logi] bootstrap proxy falló', err);
      lastFailureAt = Date.now();
      return { config: await clearLogiAdvisorCache({ fromRemote: false }), status: 'unavailable' };
    } finally {
      bootstrapInFlight = null;
    }
  })();

  return bootstrapInFlight;
}

/**
 * Config-only convenience wrapper (kept for existing callers).
 * @param {{ force?: boolean }} [opts]
 * @returns {Promise<import('./apexLogAiAdvisorConfig.js').LogiAdvisorConfig | null>}
 */
export async function bootstrapLogiAdvisorViaProxy(opts = {}) {
  return (await bootstrapLogiAdvisorWithStatus(opts)).config;
}

/** True while the cached answer is still inside the lease (used by tests and diagnostics). */
export async function isLogiBootstrapLeaseFresh() {
  const entry = await readLogiAdvisorCacheEntry();
  return entry.fromRemote === true && isLogiAdvisorCacheFresh(entry.cachedAt);
}

/** Para tests. */
export function resetLogiAdvisorBootstrapForTests() {
  bootstrapInFlight = null;
  lastFailureAt = 0;
}
