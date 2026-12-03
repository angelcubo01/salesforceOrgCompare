/**
 * Single Logi gate, shared by the UI (pages) and the service worker.
 *
 * Without entitlement NOTHING Logi renders and nothing is sent to a provider:
 *  - UI: `isLogiAvailable()` asks the service worker ONCE (`aiAdvisor:getConfig`,
 *    which reuses the 15 min bootstrap cache and a shared in-flight request) and
 *    memoises the answer, so mounting Logi on every page never causes a request storm.
 *  - Remote per-surface switch: `surfaces.<surfaceId>.enabled` in the PostHog payload
 *    (default enabled when absent). Enforced in the UI for rendering and again in
 *    the background by `logi:runAction` (the authority).
 *
 * The module has no DOM and no static dependency on the service worker.
 */

export const LOGI_SURFACE_DISABLED = 'LOGI_SURFACE_DISABLED';
/** Same key as LOGI_ADVISOR_STORAGE_KEY (asserted in tests); duplicated to keep this module light. */
export const LOGI_GATE_CACHE_STORAGE_KEY = 'sfocLogiAdvisorCache';

/** Positive answers are reused this long; denials/failures are re-checked sooner. */
export const LOGI_GATE_TTL_MS = 5 * 60 * 1000;
export const LOGI_GATE_NEGATIVE_TTL_MS = 2 * 60 * 1000;
/** Display-only lease. It never authorizes chat, tools, or Salesforce actions. */
export const LOGI_ENTRY_VISIBILITY_STORAGE_KEY = 'sfocLogiEntryVisibility';
export const LOGI_ENTRY_VISIBILITY_TTL_MS = 2 * 60 * 60 * 1000;

export class LogiSurfaceDisabledError extends Error {
  constructor(surfaceId = '') {
    super(LOGI_SURFACE_DISABLED);
    this.name = 'LogiSurfaceDisabledError';
    this.reason = LOGI_SURFACE_DISABLED;
    this.surfaceId = String(surfaceId || '');
  }
}

/**
 * Remote per-surface switch. Default is ENABLED when the payload says nothing;
 * only an explicit `false` (boolean or the strings "false"/"0"/"off") disables.
 * @param {string} surfaceId
 * @param {{ surfaces?: Record<string, { enabled?: unknown } | boolean> } | null | undefined} config
 */
export function isLogiSurfaceEnabled(surfaceId, config) {
  const id = String(surfaceId || '');
  if (!id) return false;
  const entry = config?.surfaces && typeof config.surfaces === 'object' ? config.surfaces[id] : undefined;
  if (entry === undefined || entry === null) return true;
  const raw = typeof entry === 'object' ? /** @type {any} */ (entry).enabled : entry;
  if (raw === undefined || raw === null) return true;
  if (raw === false) return false;
  if (typeof raw === 'string') return !['false', '0', 'off', 'no'].includes(raw.trim().toLowerCase());
  if (typeof raw === 'number') return raw !== 0;
  return true;
}

/**
 * @param {string} surfaceId
 * @param {Parameters<typeof isLogiSurfaceEnabled>[1]} config
 * @throws {LogiSurfaceDisabledError}
 */
export function assertLogiSurfaceEnabled(surfaceId, config) {
  if (!isLogiSurfaceEnabled(surfaceId, config)) throw new LogiSurfaceDisabledError(surfaceId);
}

/**
 * Interprets an `aiAdvisor:getConfig` response. Fail closed: anything that is not an
 * explicit "enabled and operational" answer means Logi is not available.
 * @param {any} response
 */
export function isLogiConfigAvailable(response) {
  if (!response || response.ok !== true) return false;
  if (response.telemetryRequired === true) return false;
  const config = response.config;
  return Boolean(config && config.enabled === true && config.operational === true);
}

/* ------------------------------------------------------------------ UI side */

/** @typedef {{ available: boolean, config: any | null, checkedAt: number }} LogiGateState */

/** @type {LogiGateState | null} */
let cached = null;
/** Last availability announced to listeners (survives invalidation, so only real flips notify). */
let lastAnnounced = null;
/** @type {Promise<LogiGateState> | null} */
let inFlight = null;
/** @type {(message: object) => Promise<any>} */
let transport = defaultTransport;
/** @type {Set<(state: LogiGateState) => void>} */
const listeners = new Set();
let storageListenerInstalled = false;

async function defaultTransport(message) {
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return { ok: false };
  try {
    const response = await chrome.runtime.sendMessage(message);
    return response ?? { ok: false };
  } catch {
    return { ok: false };
  }
}

function installStorageListener() {
  if (storageListenerInstalled) return;
  storageListenerInstalled = true;
  try {
    chrome?.storage?.onChanged?.addListener?.((changes, area) => {
      if (area !== 'local') return;
      if (changes?.[LOGI_GATE_CACHE_STORAGE_KEY]) invalidateLogiGate({ notify: true });
      // A denial observed in another page removes the entry here as well. A positive
      // lease is never promoted into the authoritative in-memory gate.
      const entry = changes?.[LOGI_ENTRY_VISIBILITY_STORAGE_KEY]?.newValue;
      const checkedAt = Number(entry?.checkedAt);
      if (entry?.available === false && Number.isFinite(checkedAt) && checkedAt > 0 && checkedAt <= Date.now() &&
          (!cached || checkedAt >= cached.checkedAt)) {
        cached = { available: false, config: null, checkedAt };
        const changed = lastAnnounced !== false;
        lastAnnounced = false;
        if (changed) for (const listener of listeners) { try { listener(cached); } catch { /* ignore */ } }
      }
    });
  } catch { /* storage unavailable (tests) */ }
}

function isFresh(state) {
  if (!state) return false;
  const ttl = state.available ? LOGI_GATE_TTL_MS : LOGI_GATE_NEGATIVE_TTL_MS;
  return Date.now() - state.checkedAt < ttl;
}

/**
 * Resolved gate state. Concurrent callers share one request; the result is memoised.
 * @param {{ force?: boolean }} [opts]
 * @returns {Promise<LogiGateState>}
 */
export async function getLogiGateState(opts = {}) {
  installStorageListener();
  if (!opts.force && isFresh(cached)) return /** @type {LogiGateState} */ (cached);
  if (inFlight) return inFlight;
  inFlight = (async () => {
    let response;
    try { response = await transport({ type: 'aiAdvisor:getConfig' }); }
    catch { response = { ok: false }; }
    const available = isLogiConfigAvailable(response);
    /** @type {LogiGateState} */
    const next = { available, config: available ? response.config : null, checkedAt: Date.now() };
    const changed = lastAnnounced === null || lastAnnounced !== next.available;
    cached = next;
    lastAnnounced = next.available;
    if (changed) for (const listener of listeners) { try { listener(next); } catch { /* ignore */ } }
    // Store no configuration, credentials or Salesforce data. This lease is only a
    // hint for drawing the entry while the service worker rechecks authorization.
    try {
      await chrome?.storage?.local?.set?.({
        [LOGI_ENTRY_VISIBILITY_STORAGE_KEY]: { available, checkedAt: next.checkedAt }
      });
    } catch { /* visibility cache is optional */ }
    return next;
  })().finally(() => { inFlight = null; });
  return inFlight;
}

/**
 * Fast, display-only hint for the global entry. A recent positive result may be
 * drawn immediately while the authoritative gate is revalidated in the background.
 * All click/shortcut/action paths must still use isLogiAvailable/getLogiGateState.
 */
export async function isLogiEntryVisible() {
  installStorageListener();
  if (isFresh(cached)) return cached.available;
  let entry = null;
  try {
    const stored = await chrome?.storage?.local?.get?.(LOGI_ENTRY_VISIBILITY_STORAGE_KEY);
    entry = stored?.[LOGI_ENTRY_VISIBILITY_STORAGE_KEY];
  } catch { /* use authoritative check */ }
  // A concurrent check may have finished while storage was being read.
  if (isFresh(cached)) return cached.available;
  const age = Date.now() - Number(entry?.checkedAt);
  if (entry?.available === true && Number.isFinite(age) && age >= 0 && age < LOGI_ENTRY_VISIBILITY_TTL_MS) {
    void getLogiGateState().catch(() => {});
    return true;
  }
  return isLogiAvailable();
}

/** True only when the user is entitled and Logi is operational. Never throws. */
export async function isLogiAvailable(opts = {}) {
  try { return (await getLogiGateState(opts)).available; } catch { return false; }
}

/**
 * Available AND the surface has not been switched off remotely.
 * @param {string} surfaceId
 */
export async function isLogiSurfaceAvailable(surfaceId, opts = {}) {
  try {
    const state = await getLogiGateState(opts);
    return state.available && isLogiSurfaceEnabled(surfaceId, state.config);
  } catch { return false; }
}

/** Drops the memoised answer so the next call re-asks the service worker. */
export function invalidateLogiGate({ notify = false } = {}) {
  cached = null;
  if (notify) {
    void getLogiGateState({ force: true }).catch(() => {});
  }
}

/**
 * Called whenever the availability flips (including the first resolution).
 * @param {(state: LogiGateState) => void} listener
 * @returns {() => void} unsubscribe
 */
export function onLogiGateChange(listener) {
  installStorageListener();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Tests only. */
export function setLogiGateTransportForTests(fn) {
  transport = typeof fn === 'function' ? fn : defaultTransport;
}

/** Tests only. */
export function resetLogiGateForTests() {
  cached = null;
  lastAnnounced = null;
  inFlight = null;
  transport = defaultTransport;
  listeners.clear();
}
