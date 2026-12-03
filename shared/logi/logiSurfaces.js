/**
 * Logi surface registry (framework).
 *
 * Each tool registers a LogiSurfaceDefinition (see logiContract.js) from its own
 * panel code (code/ui/logiSurfaces/waveN.js) through `registerLogiSurface`.
 * There is no central list of fake anchors: the registry only knows what the
 * tools actually register at runtime.
 *
 * This module is DOM-free so it can be unit tested in node and imported from
 * the service worker (only `redactLogiSurfaceContext` is needed there).
 */
import { LOGI_DATA_CLASSES } from './logiContract.js';

const MAX_CONTEXT_TEXT = 12_000;
const SENSITIVE_KEY = /(?:api[_-]?key|authorization|cookie|session(?:id)?|token|secret|password)/i;
const SENSITIVE_VALUE = /(?:bearer\s+|sid=|sessionid=|(?:sk|rk|AIza)[-_a-z0-9]{12,})[^\s"']*/gi;

/** Redacts data that must never cross the Logi provider boundary. */
export function redactLogiSurfaceContext(value, depth = 0) {
  if (depth > 8 || value == null) return null;
  if (typeof value === 'string') return value.slice(0, MAX_CONTEXT_TEXT).replace(SENSITIVE_VALUE, '[REDACTED]');
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.slice(0, 200).map((item) => redactLogiSurfaceContext(item, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = SENSITIVE_KEY.test(key) ? '[REDACTED]' : redactLogiSurfaceContext(item, depth + 1);
    }
    return out;
  }
  return String(value).slice(0, 200);
}

const SURFACE_ID_RE = /^logi\.[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ACTION_ID_RE = /^[a-z][a-z0-9_]*$/;

/** @type {Map<string, object>} */
const registry = new Map();
/** @type {Set<(event: { type: 'register' | 'unregister', surfaceId: string }) => void>} */
const listeners = new Set();

/**
 * Validates one surface definition. Returns a list of human readable problems.
 * @param {unknown} def
 * @returns {string[]}
 */
export function validateLogiSurfaceDefinition(def) {
  const errors = [];
  if (!def || typeof def !== 'object') return ['surface definition must be an object'];
  const d = /** @type {Record<string, any>} */ (def);
  const label = typeof d.id === 'string' && d.id ? d.id : '(no id)';
  if (typeof d.id !== 'string' || !SURFACE_ID_RE.test(d.id)) errors.push(`${label}: id must look like "logi.some-tool"`);
  if (typeof d.toolId !== 'string' || !d.toolId) errors.push(`${label}: toolId is required`);
  if (typeof d.panelId !== 'string' || !d.panelId) errors.push(`${label}: panelId is required`);
  if (!LOGI_DATA_CLASSES.includes(d.dataClass)) errors.push(`${label}: dataClass must be one of ${LOGI_DATA_CLASSES.join('|')}`);
  if (!Array.isArray(d.actionIds) || !d.actionIds.length) {
    errors.push(`${label}: actionIds must be a non-empty array`);
  } else {
    const seen = new Set();
    for (const actionId of d.actionIds) {
      if (typeof actionId !== 'string' || !ACTION_ID_RE.test(actionId)) errors.push(`${label}: invalid action id "${actionId}"`);
      else if (seen.has(actionId)) errors.push(`${label}: duplicate action id "${actionId}"`);
      seen.add(actionId);
    }
  }
  if (typeof d.getMount !== 'function') errors.push(`${label}: getMount must be a function`);
  if (typeof d.getContext !== 'function') errors.push(`${label}: getContext must be a function`);
  if (d.onApply != null && typeof d.onApply !== 'function') errors.push(`${label}: onApply must be a function`);
  if (d.onUndo != null && typeof d.onUndo !== 'function') errors.push(`${label}: onUndo must be a function`);
  if (d.getOrgId != null && typeof d.getOrgId !== 'function') errors.push(`${label}: getOrgId must be a function`);
  return errors;
}

/**
 * Registers (or replaces) a surface. Throws on an invalid definition so a
 * programming error is caught in tests instead of silently hiding Logi.
 * @param {import('./logiContract.js').LogiSurfaceDefinition} def
 */
export function registerLogiSurface(def) {
  const errors = validateLogiSurfaceDefinition(def);
  if (errors.length) throw new Error(`Invalid Logi surface: ${errors.join('; ')}`);
  const frozen = Object.freeze({ ...def, actionIds: Object.freeze([...def.actionIds]) });
  registry.set(frozen.id, frozen);
  for (const listener of listeners) {
    try { listener({ type: 'register', surfaceId: frozen.id }); } catch { /* listener errors must not break registration */ }
  }
}

/** @param {string} surfaceId */
export function unregisterLogiSurface(surfaceId) {
  const removed = registry.delete(String(surfaceId || ''));
  if (removed) {
    for (const listener of listeners) {
      try { listener({ type: 'unregister', surfaceId }); } catch { /* ignore */ }
    }
  }
  return removed;
}

/** @param {string} surfaceId @returns {import('./logiContract.js').LogiSurfaceDefinition | null} */
export function getLogiSurface(surfaceId) {
  return /** @type {any} */ (registry.get(String(surfaceId || '')) || null);
}

/** @returns {import('./logiContract.js').LogiSurfaceDefinition[]} Registration order. */
export function listLogiSurfaces() {
  return /** @type {any} */ ([...registry.values()]);
}

/** Subscribe to (un)registrations. Returns an unsubscribe function. */
export function onLogiSurfaceRegistryChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** For tests only. */
export function resetLogiSurfacesForTests() {
  registry.clear();
  listeners.clear();
}

/**
 * Cross-checks the registered surfaces against the prompt registry: every
 * `actionIds` entry must resolve to a prompt for that surface, and a surface
 * whose dataClass is 'metadata' must not own record-data prompts.
 * @param {{ getPrompt: (surfaceId: string, actionId: string) => any }} deps
 * @returns {string[]}
 */
export function validateLogiSurfaceRegistry(deps) {
  const errors = [];
  for (const surface of registry.values()) {
    for (const problem of validateLogiSurfaceDefinition(surface)) errors.push(problem);
    for (const actionId of surface.actionIds) {
      const prompt = deps?.getPrompt?.(surface.id, actionId);
      if (!prompt) {
        errors.push(`${surface.id}: action "${actionId}" has no registered prompt`);
        continue;
      }
      if (prompt.dataClass === 'record-data' && surface.dataClass !== 'record-data') {
        errors.push(`${surface.id}: action "${actionId}" is record-data but the surface declares ${surface.dataClass}`);
      }
    }
  }
  return errors;
}
