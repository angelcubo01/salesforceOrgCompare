import { createSupportApi } from '../shared/supportApi.js';
import { getOrCreateTelemetryInstallId } from '../shared/telemetryInstallId.js';
import { scheduleSupportCheck } from './supportAlarm.js';
import {
  SUPPORT_FLAG, SUPPORT_AVAILABILITY_KEY, SUPPORT_STATE_KEY, SUPPORT_SESSION_KEY, SUPPORT_KINDS,
  SUPPORT_SUBJECT_LIMIT, SUPPORT_TEXT_LIMIT, emptySupportState, supportFlagEnabled,
  supportUnreadCount, supportError, validateSupportContact, validateSupportText, validateSupportTicketId
} from '../shared/supportContract.js';

const SNAPSHOT_KEY = 'sfocPosthogFeatureFlagsSnapshot';

/** The service worker owns sessions and writes; pages receive no access credential. */
export function createSupportController({
  storage = chrome.storage.local, api = createSupportApi(),
  installId = getOrCreateTelemetryInstallId, now = Date.now,
  newId = () => crypto.randomUUID(), version = () => chrome.runtime.getManifest().version
} = {}) {
  let writes = Promise.resolve();
  let sends = Promise.resolve();
  let feedbacks = Promise.resolve();
  let syncInFlight = null;
  let sessionInFlight = null;
  let retryAt = 0;
  const messageRequests = new Map();

  async function read() {
    const stored = await storage.get(SUPPORT_STATE_KEY);
    return { ...emptySupportState(), ...stored[SUPPORT_STATE_KEY] };
  }
  function update(change) {
    const work = writes.then(async () => {
      const state = await read();
      await change(state);
      await storage.set({ [SUPPORT_STATE_KEY]: state });
      return state;
    });
    writes = work.catch(() => {});
    return work;
  }
  async function available() {
    const stored = await storage.get([SUPPORT_AVAILABILITY_KEY, SNAPSHOT_KEY]);
    const flag = stored[SNAPSHOT_KEY]?.flags?.[SUPPORT_FLAG] ?? stored[SUPPORT_AVAILABILITY_KEY];
    return api.configured && supportFlagEnabled(flag);
  }
  async function requireAvailable() {
    if (!(await available())) throw supportError('unavailable');
    if (now() < retryAt) throw supportError('rate_limited', retryAt - now());
  }
  async function remote(run) {
    try { return await run(); } catch (error) {
      if (error.code === 'rate_limited') retryAt = now() + error.retryAfterMs;
      throw error;
    }
  }
  async function session(create = true) {
    if (!sessionInFlight) {
      sessionInFlight = (async () => {
        const stored = await storage.get(SUPPORT_SESSION_KEY);
        if (stored[SUPPORT_SESSION_KEY]) return stored[SUPPORT_SESSION_KEY];
        if (!create) return null;
        const value = newId();
        await storage.set({ [SUPPORT_SESSION_KEY]: value });
        return value;
      })().finally(() => { sessionInFlight = null; });
    }
    const value = await sessionInFlight;
    return !value && create ? session(true) : value;
  }
  async function snapshot() {
    const state = await read();
    return { ...state, available: await available(), unreadCount: supportUnreadCount(state.tickets) };
  }
  async function syncContact() {
    const state = await read();
    if (!state.contactSyncPending || !state.contact.email) return;
    try {
      await api.identifyContact(await installId(), state.contact);
      await update((current) => {
        if (current.contact.email === state.contact.email && current.contact.name === state.contact.name) {
          current.contactSyncPending = false;
        }
      });
    } catch { /* Retry only the idempotent contact update on the next synchronization. */ }
  }
  async function sync({ force = false, interactive = false } = {}) {
    await requireAvailable();
    if (syncInFlight) return syncInFlight;
    const current = await read();
    if (!force && now() - current.lastSyncAt < 60000) return snapshot();
    const sessionId = await session(interactive);
    if (!sessionId) return snapshot();
    if (syncInFlight) return syncInFlight;
    // Install the shared promise before starting network I/O.
    syncInFlight = (async () => {
      const tickets = [];
      let offset = 0;
      let expected = Infinity;
      while (offset < expected) {
        const result = await remote(() => api.listTickets(sessionId, offset));
        if (!Array.isArray(result.results) || !Number.isFinite(result.count)) throw supportError('server');
        expected = result.count;
        if (!result.results.length && offset < expected) throw supportError('server');
        tickets.push(...result.results);
        offset += result.results.length;
        if (expected > 10000) throw supportError('server');
      }
      await update((state) => {
        state.tickets = tickets.map((ticket) => ({
          id: validateSupportTicketId(ticket.id), status: String(ticket.status || 'open'),
          last_message: String(ticket.last_message || ''),
          message_count: Number(ticket.message_count) || 0,
          last_message_at: ticket.last_message_at || ticket.created_at || '',
          created_at: ticket.created_at || '',
          unread_count: Math.max(0, Number(ticket.unread_count) || 0)
        })).sort((a, b) => String(b.last_message_at).localeCompare(String(a.last_message_at)));
        state.lastSyncAt = now();
      });
      await syncContact();
      return snapshot();
    })().finally(() => { syncInFlight = null; });
    return syncInFlight;
  }
  async function getMessages(ticketId) {
    await requireAvailable();
    validateSupportTicketId(ticketId);
    if (messageRequests.has(ticketId)) return messageRequests.get(ticketId);
    const work = (async () => {
      const sessionId = await session();
      const messages = new Map();
      let after;
      let status;
      for (let page = 0; page < 200; page += 1) {
        const result = await remote(() => api.getMessages(sessionId, ticketId, after));
        if (!Array.isArray(result.messages)) throw supportError('server');
        status = result.ticket_status;
        for (const message of result.messages) {
          if (!message.is_private) messages.set(message.id, {
            id: message.id, content: String(message.content || ''),
            ...(message.rich_content && typeof message.rich_content === 'object' ? { rich_content: message.rich_content } : {}),
            author_type: message.author_type === 'customer' ? 'customer' : 'support',
            author_name: String(message.author_name || ''), created_at: message.created_at
          });
        }
        if (!result.has_more) {
          if (Number.isFinite(result.unread_count)) {
            await update((state) => {
              const ticket = state.tickets.find((item) => item.id === ticketId);
              if (ticket) ticket.unread_count = Math.max(0, result.unread_count);
            });
          }
          return { messages: [...messages.values()], status };
        }
        const next = result.messages.at(-1)?.created_at;
        if (!next || next === after) throw supportError('server');
        after = next;
      }
      throw supportError('server');
    });
    const promise = work().finally(() => messageRequests.delete(ticketId));
    messageRequests.set(ticketId, promise);
    return promise;
  }
  async function saveDraft(value) {
    return update((state) => {
      if (value.ticketId) {
        validateSupportTicketId(value.ticketId);
        state.replies[value.ticketId] = String(value.text || '').slice(0, SUPPORT_TEXT_LIMIT);
      } else {
        state.draft = {
          subject: String(value.subject || '').slice(0, SUPPORT_SUBJECT_LIMIT),
          kind: SUPPORT_KINDS.includes(value.kind) ? value.kind : 'question',
          description: String(value.description || '').slice(0, SUPPORT_TEXT_LIMIT),
          ...(value.contact ? { contact: {
            email: String(value.contact.email || '').slice(0, 254), name: String(value.contact.name || '').slice(0, 100)
          } } : {})
        };
      }
    });
  }
  function send(value) {
    const run = sends.then(async () => {
      await requireAvailable();
      const state = await read();
      const contact = validateSupportContact(value.contact || state.contact);
      const ticketId = value.ticketId ? validateSupportTicketId(value.ticketId) : null;
      const text = validateSupportText(ticketId ? value.text : value.description);
      const subject = String(value.subject || '').trim();
      const kind = SUPPORT_KINDS.includes(value.kind) ? value.kind : 'question';
      if (!ticketId && (!subject || subject.length > SUPPORT_SUBJECT_LIMIT || /[\r\n]/.test(subject))) {
        throw supportError('invalid_subject');
      }
      const tool = String(value.tool || 'Home').replace(/[^a-zA-Z0-9._ -]/g, '').slice(0, 80);
      const message = ticketId ? text
        : `${subject}\n\n${text}\n\n---\nType: ${kind}\nTool: ${tool}\nVersion: ${version()}\nLanguage: ${value.language === 'es' ? 'es' : 'en'}`;
      const sessionId = await session();
      const distinctId = await installId();
      const result = await remote(() => api.sendMessage(sessionId, distinctId, ticketId, message, contact));
      if (typeof result.message_id !== 'string' || !result.message_id) throw supportError('server');
      validateSupportTicketId(result.ticket_id);
      await update((current) => {
        current.contact = contact;
        current.contactSyncPending = true;
        current.selectedTicketId = result.ticket_id;
        if (ticketId) {
          if (current.replies[ticketId] === value.text) delete current.replies[ticketId];
        } else {
          current.subjects[result.ticket_id] = subject;
          if (current.draft.description === value.description) current.draft = emptySupportState().draft;
        }
        current.lastSyncAt = 0;
      });
      await syncContact();
      return result;
    });
    sends = run.catch(() => {});
    return run;
  }

  return {
    snapshot, sync, getMessages, send, saveDraft,
    submitFeedback(ticketId, rating) {
      const run = feedbacks.then(async () => {
        await requireAvailable();
        validateSupportTicketId(ticketId);
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw supportError('invalid_request');
        const state = await read();
        if (state.feedback?.[ticketId]) return;
        const conversation = await getMessages(ticketId);
        if (conversation.status !== 'resolved') throw supportError('invalid_request');
        const distinctId = await installId();
        await remote(() => api.submitFeedback(distinctId, ticketId, rating));
        await update((current) => { (current.feedback ||= {})[ticketId] = { rating }; });
      });
      feedbacks = run.catch(() => {});
      return run;
    },
    select: (ticketId) => update((state) => {
      state.selectedTicketId = ticketId ? validateSupportTicketId(ticketId) : null;
      if (ticketId) state.lastConversationOpenedAt = now();
    }),
    async markRead(ticketId) {
      await requireAvailable();
      const sessionId = await session();
      const result = await remote(() => api.markRead(sessionId, validateSupportTicketId(ticketId)));
      if (!result.success) throw supportError('server');
      await update((state) => {
        const ticket = state.tickets.find((item) => item.id === ticketId);
        if (ticket) ticket.unread_count = Math.max(0, Number(result.unread_count) || 0);
        state.lastSyncAt = 0;
      });
      return result;
    }
  };
}

let controller;
export function getSupportController() {
  return controller ||= createSupportController();
}
export async function handleSupportRequest(message, sender) {
  if (sender?.id !== chrome.runtime.id || !sender.url?.startsWith(`chrome-extension://${chrome.runtime.id}/`)) {
    return { ok: false, code: 'access_denied' };
  }
  controller = getSupportController();
  try {
    let value;
    switch (message.action) {
      case 'snapshot': value = await controller.snapshot(); break;
      case 'sync': value = await controller.sync({ force: message.force === true, interactive: message.interactive === true }); break;
      case 'messages': value = await controller.getMessages(message.ticketId); break;
      case 'send': value = await controller.send(message.value || {}); break;
      case 'draft': await controller.saveDraft(message.value || {}); break;
      case 'select':
        await controller.select(message.ticketId);
        if (message.ticketId) await scheduleSupportCheck();
        break;
      case 'read': value = await controller.markRead(message.ticketId); break;
      case 'feedback': value = await controller.submitFeedback(message.ticketId, message.rating); break;
      default: throw supportError('invalid_request');
    }
    return { ok: true, value };
  } catch (error) {
    return { ok: false, code: error.code || 'storage', retryAfterMs: error.retryAfterMs || 0 };
  }
}
