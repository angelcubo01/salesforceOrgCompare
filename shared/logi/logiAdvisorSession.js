import { isLogiQuickActionId } from './apexLogAiContext.js';
import { normalizeLogiArtifact } from './logiArtifacts.js';
import { normalizeLogiImages } from './logiImages.js';
import { clearLogiHistory, deleteLogiHistory, listLogiHistory, putLogiHistory, readLogiHistory, withoutLegacyLogiHistoryMetadata } from './logiHistoryDb.js';
import { normalizeLogiTextFiles, normalizeLogiVariants } from './logiConversation.js';
import { redactLogiSurfaceContext } from './logiSurfaces.js';
import { randomStagingId } from '../randomId.js';

export const LOGI_SESSION_STORAGE_KEY = 'sfocLogiAdvisorSessions';
export const LOGI_ACTIVE_CHAT_STORAGE_KEY = 'sfocLogiActiveChats';
export const LOGI_GLOBAL_CHAT_KEY = 'sfocLogiGlobalChat';
export const LOGI_HISTORY_GENERATION_KEY = 'sfocLogiHistoryGeneration';

/** @typedef {{ role: string, content?: string, images?: string[], quickActionId?: string, surfaceActionId?: string, inputKind?: string, displayText?: string, lineRef?: { startLine: number, endLine: number, logId: string }, quoteRef?: { content: string }, tool_calls?: object[], tool_call_id?: string, name?: string, turnId?: string, orgScope?: string, orgId?: string }} LogiChatMessage */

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
const MAX_CACHE_CHARS = 2_000_000;
let migrationPromise = null;
let pendingWrite = Promise.resolve();

async function withStorageLock(task) {
  if (globalThis.navigator?.locks?.request) return navigator.locks.request('sfoc-logi-session-store', task);
  const result = pendingWrite.then(task, task);
  pendingWrite = result.then(() => undefined, () => undefined);
  return result;
}

/** Preserve existing conversations in IndexedDB before the small live cache is pruned. */
async function migrateLegacyHistory() {
  if (typeof indexedDB === 'undefined') return false;
  if (!migrationPromise) migrationPromise = (async () => {
    const bag = await chrome.storage.local.get(LOGI_SESSION_STORAGE_KEY);
    const store = bag?.[LOGI_SESSION_STORAGE_KEY] || {};
    let updated = false;
    for (const [key, raw] of Object.entries(store)) {
      const cleaned = withoutLegacyLogiHistoryMetadata(raw);
      if (cleaned !== raw) {
        store[key] = cleaned;
        updated = true;
      }
      const session = normalizeSession(cleaned);
      if (session?.messages.some(m => m.role === 'user')) await putLogiHistory(key, session);
    }
    if (updated) await chrome.storage.local.set({ [LOGI_SESSION_STORAGE_KEY]: store });
    return true;
  })().catch(() => { migrationPromise = null; return false; });
  return migrationPromise;
}

export async function resolveLogiSessionKey(payload) {
  const baseKey = buildLogiSessionKey(payload);
  try {
    const bag = await chrome.storage.local.get(LOGI_ACTIVE_CHAT_STORAGE_KEY);
    const entry = bag?.[LOGI_ACTIVE_CHAT_STORAGE_KEY]?.[baseKey];
    if (typeof entry?.key === 'string' && (entry.key === baseKey || entry.key.startsWith(`${baseKey}::chat::`))) return entry.key;
  } catch { /* use legacy scope */ }
  return baseKey;
}

export async function readGlobalLogiChat() {
  const bag = await chrome.storage.local.get([LOGI_GLOBAL_CHAT_KEY, LOGI_HISTORY_GENERATION_KEY]);
  return {
    key: String(bag[LOGI_GLOBAL_CHAT_KEY]?.key || ''),
    generation: Number(bag[LOGI_HISTORY_GENERATION_KEY]) || 0
  };
}

export async function selectGlobalLogiChat({ key, generation, onlyIfEmpty = false }) {
  return withStorageLock(async () => {
    const current = await readGlobalLogiChat();
    if (generation !== current.generation) return null;
    if (onlyIfEmpty && current.key) return current.key;
    await chrome.storage.local.set({ [LOGI_GLOBAL_CHAT_KEY]: { key, updatedAt: Date.now() } });
    return key;
  });
}

export async function deleteAllLogiConversations() {
  return withStorageLock(async () => {
    const { generation } = await readGlobalLogiChat();
    await chrome.storage.local.set({
      [LOGI_HISTORY_GENERATION_KEY]: generation + 1,
      [LOGI_GLOBAL_CHAT_KEY]: null,
      [LOGI_SESSION_STORAGE_KEY]: {},
      [LOGI_ACTIVE_CHAT_STORAGE_KEY]: {},
      sfocLogiSessionIterations: {}
    });
    if (typeof indexedDB !== 'undefined') await clearLogiHistory();
    migrationPromise = null;
  });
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
  const id = randomStagingId();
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
      const { generation } = await readGlobalLogiChat();
      return session && session.generation === generation ? session : null;
    }
  } catch {
    /* ignore */
  }
  return normalizeSession(archived);
}

/**
 * @param {string} key
 * @param {LogiAdvisorSession} session
 * @param {{ archived?: boolean }} [changes]
 */
export async function writeLogiSession(key, session, changes = {}) {
  if (!key) return false;
  const normalized = normalizeSession(session);
  if (!normalized) return false;
  return withStorageLock(async () => {
    const { generation } = await readGlobalLogiChat();
    if ((normalized.generation || 0) !== generation) return false;
    const latest = await readLogiSession(key);
    if (typeof changes.archived === 'boolean') {
      if (!latest) return false;
      Object.assign(normalized, latest, { meta: { ...latest.meta, archived: changes.archived } });
    } else if (latest) {
      normalized.meta.archived = latest.meta.archived;
      normalized.meta.detached = latest.meta.detached;
    }
    normalized.updatedAt = Date.now();
    const lastUser = normalized.messages.findLast(({ role }) => role === 'user');
    const previousUser = latest?.messages.findLast(({ role }) => role === 'user');
    if (lastUser?.id !== previousUser?.id) normalized.meta.lastTurnAt = normalized.updatedAt;
    else if (latest) normalized.meta.lastTurnAt = latest.meta.lastTurnAt || latest.updatedAt;
    let archived = false;
    if (normalized.messages.some((m) => m.role === 'user') && await migrateLegacyHistory()) {
      try { await putLogiHistory(key, normalized); archived = true; } catch { /* retain local copy */ }
    }
    try {
      const bag = await chrome.storage.local.get([LOGI_SESSION_STORAGE_KEY, LOGI_GLOBAL_CHAT_KEY]);
      const store =
        bag[LOGI_SESSION_STORAGE_KEY] && typeof bag[LOGI_SESSION_STORAGE_KEY] === 'object'
          ? { ...bag[LOGI_SESSION_STORAGE_KEY] }
          : {};

      if (Number(store[key]?.updatedAt || 0) <= normalized.updatedAt) store[key] = normalized;
      if (archived) await pruneSessions(store);
      await chrome.storage.local.set({
        [LOGI_SESSION_STORAGE_KEY]: store,
        ...(bag[LOGI_GLOBAL_CHAT_KEY]?.key === key ? { [LOGI_GLOBAL_CHAT_KEY]: { key, updatedAt: normalized.updatedAt } } : {})
      });
      return true;
    } catch { return archived; }
  }).catch(() => false);
}

/**
 * @param {string} key
 */
export async function clearLogiSession(key) {
  if (!key) return false;
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      return await withStorageLock(async () => {
        const bag = await chrome.storage.local.get([LOGI_SESSION_STORAGE_KEY, LOGI_GLOBAL_CHAT_KEY, LOGI_ACTIVE_CHAT_STORAGE_KEY]);
        const next = { ...(bag[LOGI_SESSION_STORAGE_KEY] || {}) };
        const active = { ...(bag[LOGI_ACTIVE_CHAT_STORAGE_KEY] || {}) };
        delete next[key];
        for (const [scope, entry] of Object.entries(active)) if (entry?.key === key) delete active[scope];
        if (typeof indexedDB !== 'undefined') await deleteLogiHistory(key);
        await chrome.storage.local.set({
          [LOGI_SESSION_STORAGE_KEY]: next,
          [LOGI_ACTIVE_CHAT_STORAGE_KEY]: active,
          ...(bag[LOGI_GLOBAL_CHAT_KEY]?.key === key ? { [LOGI_GLOBAL_CHAT_KEY]: null } : {})
        });
        return true;
      });
    }
  } catch { return false; }
  return false;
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
        .map((m, index) => {
          const msg = /** @type {Record<string, unknown>} */ (m);
          const role = String(msg.role || '');
          if (!role) return null;
          /** @type {LogiChatMessage} */
          const out = { role };
          if (role === 'assistant' || role === 'user') out.id = String(msg.id || `legacy-${index}`).slice(0, 96);
          if (msg.content != null) out.content = String(msg.content);
          if (role === 'user' && msg.images) {
            const images = normalizeLogiImages(msg.images);
            if (images.length) out.images = images;
          }
          if (role === 'user' && msg.textFiles) {
            const files = normalizeLogiTextFiles(msg.textFiles);
            if (files.length) out.textFiles = files;
          }
          if (role === 'user' && msg.answerOnly === true) out.answerOnly = true;
          if (role === 'user' && Array.isArray(msg.recordShares)) {
            out.recordShares = msg.recordShares.slice(0, 12).filter((share) => share &&
              ['token', 'surfaceId', 'orgScope', 'destination'].every((key) => typeof share[key] === 'string'))
              .map(({ token, surfaceId, orgScope, destination }) => ({
                token: token.slice(0, 64), surfaceId: surfaceId.slice(0, 96), orgScope: orgScope.slice(0, 640), destination: destination.slice(0, 512)
              }));
          }
          if (role === 'assistant') {
            const variants = normalizeLogiVariants(msg.variants);
            if (variants.length) out.variants = variants;
            if (msg.stopped === true) out.stopped = true;
          }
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
            if (content) out.quoteRef = { content, ...(out.recordShares?.length ? { recordShares: out.recordShares } : {}) };
          }
          if (msg.summaryRef && typeof msg.summaryRef === 'object' && typeof msg.summaryRef.content === 'string') {
            out.summaryRef = { content: msg.summaryRef.content };
          }
          if (Array.isArray(msg.tool_calls)) out.tool_calls = msg.tool_calls;
          if (msg.tool_call_id != null) out.tool_call_id = String(msg.tool_call_id);
          if (msg.name != null) out.name = String(msg.name);
          if (msg.turnId != null && String(msg.turnId).trim()) out.turnId = String(msg.turnId).trim().slice(0, 96);
          if (typeof msg.orgScope === 'string') out.orgScope = msg.orgScope.slice(0, 640);
          if (msg.role === 'user' && typeof msg.orgId === 'string') out.orgId = msg.orgId.slice(0, 80);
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
  const pendingRequestId = pending ? String(o.pendingRequestId || '').slice(0, 100) : '';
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
  const meta = Object.fromEntries(['baseKey', 'orgId', 'surfaceId', 'toolId', 'artifactId', 'logId', 'title', 'chatTitle'].map((key) => [key, String(rawMeta[key] || '').slice(0, key === 'baseKey' ? 350 : 200)]));
  meta.pinned = rawMeta.pinned === true;
  meta.unstartedCopy = rawMeta.unstartedCopy === true;
  meta.archived = rawMeta.archived === true;
  meta.detached = rawMeta.detached === true;
  if (Number.isFinite(rawMeta.lastTurnAt)) meta.lastTurnAt = rawMeta.lastTurnAt;
  const contextSnapshots = Array.isArray(o.contextSnapshots) ? o.contextSnapshots
    .filter((entry) => entry && typeof entry === 'object' && entry.context && typeof entry.context === 'object')
    .map((entry) => ({
      turnId: String(entry.turnId || '').slice(0, 96),
      ...(typeof entry.orgScope === 'string' ? { orgScope: entry.orgScope.slice(0, 640) } : {}),
      capturedAt: Number(entry.capturedAt) || 0,
      context: redactLogiSurfaceContext(entry.context)
    })) : [];
  const createdAt = Number.isFinite(Number(o.createdAt)) && Number(o.createdAt) > 0 ? Number(o.createdAt) : updatedAt;

  return {
    messages,
    generation: Number(o.generation) || 0,
    owner: String(o.owner || '').slice(0, 100),
    historyMemory: o.historyMemory && typeof o.historyMemory === 'object'
      ? Object.fromEntries(Object.entries(o.historyMemory).slice(-12).filter(([scope, entry]) =>
        scope.length <= 640 && typeof entry?.anchor === 'string' && typeof entry?.summary === 'string'
      ).map(([scope, entry]) => [scope, { anchor: entry.anchor.slice(0, 96), summary: entry.summary.slice(0, 3600), ...(entry.recordSafe ? { recordSafe: true } : {}) }]))
      : {},
    iteration,
    isNewChat,
    updatedAt,
    createdAt,
    meta,
    contextSnapshots,
    pending,
    pendingRequestId,
    thinkingStatus,
    thinkingStartedAt,
    queuedCount,
    usageLimitReason
  };
}

/**
 * @param {Record<string, LogiAdvisorSession>} store
 */
async function pruneSessions(store) {
  const entries = Object.entries(store).map(([key, session]) => ({
    key, updatedAt: Number(session?.updatedAt || 0), chars: key.length + JSON.stringify(session).length
  }));
  let count = entries.length;
  let chars = entries.reduce((sum, entry) => sum + entry.chars, 0);
  if (count <= MAX_SESSIONS && chars <= MAX_CACHE_CHARS) return;
  entries.sort((a, b) => a.updatedAt - b.updatedAt);
  for (const entry of entries) {
    if (count <= MAX_SESSIONS && chars <= MAX_CACHE_CHARS) break;
    const archived = await readLogiHistory(entry.key).catch(() => null);
    if (!archived?.session || Number(archived.session.updatedAt) < entry.updatedAt) continue;
    delete store[entry.key];
    count -= 1;
    chars -= entry.chars;
  }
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
  await withStorageLock(migrateLegacyHistory);
  try {
    for (const entry of await listLogiHistory()) if (entry?.key && entry.session) combined.set(entry.key, entry.session);
  } catch { /* local cache remains available */ }
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      const bag = await chrome.storage.local.get(LOGI_SESSION_STORAGE_KEY);
      const store = bag[LOGI_SESSION_STORAGE_KEY];
      if (store && typeof store === 'object') for (const [key, raw] of Object.entries(store)) {
        if (!combined.has(key) || Number(raw?.updatedAt || 0) > Number(combined.get(key)?.updatedAt || 0)) combined.set(key, raw);
      }
    }
  } catch {
    /* ignore */
  }
  const generation = (await readGlobalLogiChat().catch(() => ({ generation: 0 }))).generation;
  const entries = [];
  for (const [key, raw] of combined) {
    const session = normalizeSession(raw);
    if (!session || session.generation !== generation || !session.messages.some((m) => m.role === 'user')) continue;
    const parts = key.split('::');
    const sessionOrg = session.meta.orgId || parts[0] || '_';
    const sessionSurface = session.meta.surfaceId || (parts[1] === 'surface' ? parts[2] : '');
    if (hasOrgFilter && (sessionOrg || '_') !== orgId) continue;
    if (surfaceId && sessionSurface !== surfaceId) continue;
    entries.push({ key, session, label: describeLogiSessionKey(key) });
  }
  const recent = ({ session }) => session.meta.lastTurnAt || session.updatedAt || 0;
  entries.sort((a, b) => Number(b.session.meta.pinned) - Number(a.session.meta.pinned) || recent(b) - recent(a) ||
    b.session.createdAt - a.session.createdAt);
  return entries.slice(0, limit);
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
      await chrome.storage.local.remove([
        LOGI_SESSION_STORAGE_KEY, LOGI_ACTIVE_CHAT_STORAGE_KEY, LOGI_GLOBAL_CHAT_KEY, LOGI_HISTORY_GENERATION_KEY
      ]);
    }
  } catch {
    /* ignore */
  }
  try { await clearLogiHistory(); } catch { /* no IndexedDB in unit tests */ }
  migrationPromise = null;
}
