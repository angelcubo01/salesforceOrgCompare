import { isLogiQuickActionId } from './apexLogAiContext.js';
import { normalizeLogiArtifact } from './logiArtifacts.js';
import { clearLogiHistoryForTests, deleteExpiredLogiHistory, deleteLogiHistory, listLogiHistory, putLogiHistory, readLogiHistory } from './logiHistoryDb.js';
import { redactLogiSurfaceContext } from './logiSurfaces.js';

export const LOGI_SESSION_STORAGE_KEY = 'sfocLogiAdvisorSessions';
export const LOGI_ACTIVE_CHAT_STORAGE_KEY = 'sfocLogiActiveChats';
export const LOGI_HISTORY_TTL_MS = 15 * 24 * 60 * 60 * 1000;

/** @typedef {{ role: string, content?: string, quickActionId?: string, surfaceActionId?: string, inputKind?: string, displayText?: string, lineRef?: { startLine: number, endLine: number, logId: string }, quoteRef?: { content: string }, tool_calls?: object[], tool_call_id?: string, name?: string, turnId?: string }} LogiChatMessage */

/**
 * @typedef {object} LogiAdvisorSession
 * @property {LogiChatMessage[]} messages
 * @property {number} iteration
 * @property {boolean} isNewChat
 * @property {number} updatedAt
 * @property {boolean} [pending]
 * @property {string} [thinkingStatus]
 * @property {number} [thinkingStartedAt]
 * @property {number} [queuedCount]
 * @property {string} [usageLimitReason]
 */

const MAX_SESSIONS = 40;
let migrationPromise = null;
let pendingWrite = Promise.resolve();

async function withStorageLock(task) {
  if (globalThis.navigator?.locks?.request) return navigator.locks.request('sfoc-logi-session-store', task);
  const result = pendingWrite.then(task, task);
  pendingWrite = result.then(() => undefined, () => undefined);
  return result;
}

function isUnexpired(session, now = Date.now()) {
  const at = Number(session?.updatedAt);
  return Number.isFinite(at) && at > 0 && at <= now && now - at < LOGI_HISTORY_TTL_MS;
}

/** Preserve existing conversations in IndexedDB before the small live cache is pruned. */
async function migrateLegacyHistory() {
  if (typeof indexedDB === 'undefined') return false;
  if (!migrationPromise) migrationPromise = (async () => {
    const bag = await chrome.storage.local.get(LOGI_SESSION_STORAGE_KEY);
    const store = bag?.[LOGI_SESSION_STORAGE_KEY] || {};
    for (const [key, raw] of Object.entries(store)) {
      const session = normalizeSession(raw);
      if (session && isUnexpired(session) && session.messages.some((m) => m.role === 'user')) await putLogiHistory(key, session, LOGI_HISTORY_TTL_MS);
    }
    return true;
  })().catch(() => { migrationPromise = null; return false; });
  return migrationPromise;
}

export async function resolveLogiSessionKey(payload) {
  const baseKey = buildLogiSessionKey(payload);
  try {
    const bag = await chrome.storage.local.get(LOGI_ACTIVE_CHAT_STORAGE_KEY);
    const entry = bag?.[LOGI_ACTIVE_CHAT_STORAGE_KEY]?.[baseKey];
    if (entry && typeof entry.key === 'string' && (entry.key === baseKey || entry.key.startsWith(`${baseKey}::chat::`)) && isUnexpired(entry)) return entry.key;
  } catch { /* use legacy scope */ }
  return baseKey;
}

export async function setActiveLogiSession(baseKey, key) {
  if (!baseKey || !(key === baseKey || key.startsWith(`${baseKey}::chat::`))) return false;
  try {
    return await withStorageLock(async () => {
      const bag = await chrome.storage.local.get(LOGI_ACTIVE_CHAT_STORAGE_KEY);
      const active = { ...(bag?.[LOGI_ACTIVE_CHAT_STORAGE_KEY] || {}) };
      active[baseKey] = { key, updatedAt: Date.now() };
      await chrome.storage.local.set({ [LOGI_ACTIVE_CHAT_STORAGE_KEY]: active });
      return true;
    });
  } catch { return false; }
}

export function createLogiSessionKey(baseKey) {
  const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${baseKey}::chat::${id}`;
}

/**
 * @param {object} payload
 * @returns {string}
 */
export function buildLogiSessionKey(payload) {
  const orgId = String(payload?.orgId || '').trim() || '_';
  const surfaceId = String(payload?.surfaceId || '').trim();
  if (surfaceId) {
    const artifact = String(
      payload?.artifactId || payload?.logId || payload?.title || payload?.instanceUrl || 'default'
    ).trim();
    return `${orgId}::surface::${surfaceId.slice(0, 96)}::${hashShort(artifact || 'default')}`;
  }
  const logId = String(payload?.logId || '').trim();
  if (logId) return `${orgId}::${logId}`;

  const title = String(payload?.title || '').trim();
  const instanceUrl = String(payload?.instanceUrl || '').trim();
  if (title || instanceUrl) {
    return `${orgId}::local::${hashShort(`${instanceUrl}::${title}`)}`;
  }
  return `${orgId}::__anonymous__`;
}

/**
 * @param {string} key
 * @returns {Promise<LogiAdvisorSession | null>}
 */
export async function readLogiSession(key) {
  if (!key) return null;
  let archived = null;
  try { archived = (await readLogiHistory(key))?.session || null; } catch { /* local cache remains available */ }
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      const bag = await chrome.storage.local.get(LOGI_SESSION_STORAGE_KEY);
      const store = bag[LOGI_SESSION_STORAGE_KEY];
      const local = store && typeof store === 'object' ? store[key] : null;
      const raw = Number(local?.updatedAt || 0) > Number(archived?.updatedAt || 0) ? local : archived;
      const session = normalizeSession(raw || local);
      return session && isUnexpired(session) ? session : null;
    }
  } catch {
    /* ignore */
  }
  const session = normalizeSession(archived);
  return session && isUnexpired(session) ? session : null;
}

/**
 * @param {string} key
 * @param {LogiAdvisorSession} session
 */
export async function writeLogiSession(key, session) {
  if (!key) return false;
  const normalized = normalizeSession(session);
  if (!normalized) return false;
  normalized.updatedAt = Date.now();
  let archived = false;
  if (normalized.messages.some((m) => m.role === 'user') && await migrateLegacyHistory()) {
    try { await putLogiHistory(key, normalized, LOGI_HISTORY_TTL_MS); archived = true; } catch { /* retain local copy */ }
  }
  let archivedEntries = null;
  if (archived) {
    try { archivedEntries = new Map((await listLogiHistory()).map((entry) => [entry.key, entry.session])); } catch { /* never evict without proof of a matching archive */ }
  }

  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      return await withStorageLock(async () => {
      const bag = await chrome.storage.local.get(LOGI_SESSION_STORAGE_KEY);
      const store =
        bag[LOGI_SESSION_STORAGE_KEY] && typeof bag[LOGI_SESSION_STORAGE_KEY] === 'object'
          ? { ...bag[LOGI_SESSION_STORAGE_KEY] }
          : {};

      if (Number(store[key]?.updatedAt || 0) <= normalized.updatedAt) store[key] = normalized;
      if (archivedEntries) pruneSessions(store, archivedEntries);
      await chrome.storage.local.set({ [LOGI_SESSION_STORAGE_KEY]: store });
      return true;
      });
    }
  } catch {
    /* ignore */
  }
  return archived;
}

/**
 * @param {string} key
 */
export async function clearLogiSession(key) {
  if (!key) return;
  try { await deleteLogiHistory(key); } catch { /* local cache */ }
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      await withStorageLock(async () => {
      const bag = await chrome.storage.local.get(LOGI_SESSION_STORAGE_KEY);
      const store = bag[LOGI_SESSION_STORAGE_KEY];
      if (!store || typeof store !== 'object' || !store[key]) return;
      const next = { ...store };
      delete next[key];
      await chrome.storage.local.set({ [LOGI_SESSION_STORAGE_KEY]: next });
      });
    }
  } catch {
    /* ignore */
  }
}

/**
 * @param {unknown} raw
 * @returns {LogiAdvisorSession | null}
 */
function normalizeSession(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const o = /** @type {Record<string, unknown>} */ (raw);
  const messages = Array.isArray(o.messages)
    ? o.messages
        .filter((m) => m && typeof m === 'object')
        .map((m) => {
          const msg = /** @type {Record<string, unknown>} */ (m);
          const role = String(msg.role || '');
          if (!role) return null;
          /** @type {LogiChatMessage} */
          const out = { role };
          if (msg.content != null) out.content = String(msg.content);
          if (msg.quickActionId != null && isLogiQuickActionId(String(msg.quickActionId))) {
            out.quickActionId = String(msg.quickActionId);
          }
          if (msg.surfaceActionId != null && String(msg.surfaceActionId).trim()) {
            out.surfaceActionId = String(msg.surfaceActionId).trim().slice(0, 96);
          }
          if (msg.inputKind != null && String(msg.inputKind).trim()) {
            out.inputKind = String(msg.inputKind).trim().slice(0, 32);
          }
          if (msg.displayText != null && String(msg.displayText).trim()) {
            out.displayText = String(msg.displayText).trim();
          }
          if (msg.lineRef && typeof msg.lineRef === 'object') {
            const lr = /** @type {Record<string, unknown>} */ (msg.lineRef);
            const startLine = Math.floor(Number(lr.startLine));
            const endLine = Math.floor(Number(lr.endLine));
            if (Number.isFinite(startLine) && Number.isFinite(endLine) && startLine >= 1 && endLine >= 1) {
              out.lineRef = {
                startLine: Math.min(startLine, endLine),
                endLine: Math.max(startLine, endLine),
                logId: String(lr.logId || 'log').trim().slice(0, 64) || 'log'
              };
            }
          }
          if (msg.quoteRef && typeof msg.quoteRef === 'object') {
            const content = String(
              /** @type {Record<string, unknown>} */ (msg.quoteRef).content || ''
            ).trim();
            if (content) out.quoteRef = { content };
          }
          if (msg.summaryRef && typeof msg.summaryRef === 'object' && typeof msg.summaryRef.content === 'string') {
            out.summaryRef = { content: msg.summaryRef.content };
          }
          if (Array.isArray(msg.tool_calls)) out.tool_calls = msg.tool_calls;
          if (msg.tool_call_id != null) out.tool_call_id = String(msg.tool_call_id);
          if (msg.name != null) out.name = String(msg.name);
          if (msg.turnId != null && String(msg.turnId).trim()) out.turnId = String(msg.turnId).trim().slice(0, 96);
          if (msg.localEditStatus === 'applied' || msg.localEditStatus === 'not_applied') out.localEditStatus = msg.localEditStatus;
          const artifact = normalizeLogiArtifact(msg.artifact);
          if (artifact) out.artifact = artifact;
          return out;
        })
        .filter(Boolean)
    : [];

  const iteration = Number.isFinite(Number(o.iteration)) ? Math.max(0, Math.floor(Number(o.iteration))) : 0;
  const hasUserTurn = messages.some((m) => m.role === 'user');
  const isNewChat = hasUserTurn ? false : o.isNewChat !== false;
  const updatedAt = Number.isFinite(Number(o.updatedAt)) ? Number(o.updatedAt) : Date.now();
  const pending = o.pending === true;
  const thinkingStatus = o.thinkingStatus != null ? String(o.thinkingStatus) : '';
  const thinkingStartedAt = Number.isFinite(Number(o.thinkingStartedAt))
    ? Math.max(0, Number(o.thinkingStartedAt))
    : undefined;
  const queuedCount = Number.isFinite(Number(o.queuedCount))
    ? Math.max(0, Math.floor(Number(o.queuedCount)))
    : 0;
  const usageLimitReason =
    typeof o.usageLimitReason === 'string' && o.usageLimitReason.trim()
      ? o.usageLimitReason.trim()
      : undefined;

  const rawMeta = o.meta && typeof o.meta === 'object' ? o.meta : {};
  const meta = Object.fromEntries(['baseKey', 'orgId', 'surfaceId', 'toolId', 'artifactId', 'logId', 'title'].map((key) => [key, String(rawMeta[key] || '').slice(0, key === 'baseKey' ? 350 : 200)]));
  const contextSnapshots = Array.isArray(o.contextSnapshots) ? o.contextSnapshots
    .filter((entry) => entry && typeof entry === 'object' && entry.context && typeof entry.context === 'object')
    .map((entry) => ({ turnId: String(entry.turnId || '').slice(0, 96), capturedAt: Number(entry.capturedAt) || 0, context: redactLogiSurfaceContext(entry.context) })) : [];
  const createdAt = Number.isFinite(Number(o.createdAt)) && Number(o.createdAt) > 0 ? Number(o.createdAt) : updatedAt;

  return {
    messages,
    iteration,
    isNewChat,
    updatedAt,
    createdAt,
    meta,
    contextSnapshots,
    pending,
    thinkingStatus,
    thinkingStartedAt,
    queuedCount,
    usageLimitReason
  };
}

/**
 * @param {Record<string, LogiAdvisorSession>} store
 */
function pruneSessions(store, archivedEntries) {
  const keys = Object.keys(store);
  if (keys.length <= MAX_SESSIONS) return;
  keys
    .sort((a, b) => (store[a]?.updatedAt || 0) - (store[b]?.updatedAt || 0))
    .filter((key) => Number(archivedEntries.get(key)?.updatedAt || 0) >= Number(store[key]?.updatedAt || 0) && archivedEntries.has(key))
    .slice(0, keys.length - MAX_SESSIONS)
    .forEach((key) => { delete store[key]; });
}

/**
 * @param {string} key
 */
export function describeLogiSessionKey(key) {
  const parts = String(key || '').split('::');
  if (parts.length >= 2) {
    const logPart = parts[1];
    if (logPart && logPart !== '__anonymous__') {
      if (logPart === 'local' && parts[2]) return `local:${parts[2]}`;
      return logPart;
    }
  }
  return String(key || '').slice(0, 48);
}

/**
 * @param {{ orgId?: string, limit?: number }} [opts]
 * @returns {Promise<Array<{ key: string, session: LogiAdvisorSession, label: string }>>}
 */
export async function listLogiSessions(opts = {}) {
  const limit = Number.isFinite(Number(opts.limit)) && Number(opts.limit) > 0 ? Math.floor(Number(opts.limit)) : Infinity;
  const hasOrgFilter = Object.prototype.hasOwnProperty.call(opts, 'orgId');
  const orgId = String(opts.orgId || '').trim() || '_';
  const surfaceId = String(opts.surfaceId || '').trim();
  const combined = new Map();
  await migrateLegacyHistory();
  try {
    for (const entry of await listLogiHistory()) if (entry?.key && entry.session) combined.set(entry.key, entry.session);
  } catch { /* local cache remains available */ }
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      const bag = await chrome.storage.local.get(LOGI_SESSION_STORAGE_KEY);
      const store = bag[LOGI_SESSION_STORAGE_KEY];
      if (store && typeof store === 'object') for (const [key, raw] of Object.entries(store)) {
        if (Number(raw?.updatedAt || 0) > Number(combined.get(key)?.updatedAt || 0)) combined.set(key, raw);
      }
    }
  } catch {
    /* ignore */
  }
  const entries = [];
  for (const [key, raw] of combined) {
    const session = normalizeSession(raw);
    if (!session || !isUnexpired(session) || !session.messages.some((m) => m.role === 'user')) continue;
    const parts = key.split('::');
    const sessionOrg = session.meta.orgId || parts[0] || '_';
    const sessionSurface = session.meta.surfaceId || (parts[1] === 'surface' ? parts[2] : '');
    if (hasOrgFilter && (sessionOrg || '_') !== orgId) continue;
    if (surfaceId && sessionSurface !== surfaceId) continue;
    entries.push({ key, session, label: describeLogiSessionKey(key) });
  }
  entries.sort((a, b) => (b.session.updatedAt || 0) - (a.session.updatedAt || 0));
  return entries.slice(0, limit);
}

/** Remove only data older than the requested 15-day retention. */
export async function cleanupLogiHistory(now = Date.now()) {
  await migrateLegacyHistory();
  try { await deleteExpiredLogiHistory(now); } catch { /* storage may be unavailable */ }
  try {
    await withStorageLock(async () => {
      const bag = await chrome.storage.local.get([LOGI_SESSION_STORAGE_KEY, LOGI_ACTIVE_CHAT_STORAGE_KEY]);
      const updates = {};
      for (const key of [LOGI_SESSION_STORAGE_KEY, LOGI_ACTIVE_CHAT_STORAGE_KEY]) {
        const source = bag?.[key];
        if (!source || typeof source !== 'object') continue;
        const filtered = Object.fromEntries(Object.entries(source).filter(([, value]) => {
          const at = Number(value?.updatedAt);
          return !Number.isFinite(at) || at <= 0 || now - at < LOGI_HISTORY_TTL_MS;
        }));
        if (Object.keys(filtered).length !== Object.keys(source).length) updates[key] = filtered;
      }
      if (Object.keys(updates).length) await chrome.storage.local.set(updates);
    });
  } catch { /* retry on next cleanup */ }
}

/**
 * @param {string} text
 */
function hashShort(text) {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) | 0;
  }
  return Math.abs(hash).toString(36);
}

/** Para tests. */
export async function resetLogiSessionsForTests() {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      await chrome.storage.local.remove(LOGI_SESSION_STORAGE_KEY);
      await chrome.storage.local.remove(LOGI_ACTIVE_CHAT_STORAGE_KEY);
    }
  } catch {
    /* ignore */
  }
  try { await clearLogiHistoryForTests(); } catch { /* no IndexedDB in unit tests */ }
  migrationPromise = null;
}
