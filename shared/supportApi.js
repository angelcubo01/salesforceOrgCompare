import * as config from './telemetryConfig.js';
import { supportError, validateSupportTicketId } from './supportContract.js';

/** Public widget API transport. It never loads a widget or opts into analytics. */
export function createSupportApi({
  host = config.POSTHOG_HOST,
  token = config.POSTHOG_SUPPORT_TOKEN || '',
  projectToken = config.POSTHOG_API_KEY,
  fetchImpl = (...args) => fetch(...args)
} = {}) {
  const base = String(host || '').replace(/\/$/, '');
  const configured = !!token && !!projectToken && /^https:\/\//.test(base);

  async function request(path, { method = 'GET', body, query = {}, identify = false } = {}) {
    if (!configured) throw supportError('unavailable');
    const url = new URL(identify ? '/capture/' : `/api/conversations/v1/widget/${path}`, base);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, String(value));
    let response;
    try {
      response = await fetchImpl(url.href, {
        method, credentials: 'omit', cache: 'no-store', redirect: 'error',
        headers: identify
          ? { 'Content-Type': 'application/json' }
          : { 'Content-Type': 'application/json', 'X-Conversations-Token': token },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(20000)
      });
    } catch { throw supportError('network'); }
    if (!response.ok) {
      const retryHeader = response.headers?.get?.('Retry-After');
      const seconds = Number(retryHeader);
      const delay = retryHeader && !Number.isFinite(seconds)
        ? Date.parse(retryHeader) - Date.now() : (seconds || 60) * 1000;
      const retryAfterMs = Number.isFinite(delay) ? Math.max(1000, delay) : 60000;
      throw supportError(response.status === 429 ? 'rate_limited'
        : response.status === 403 ? 'access_denied'
          : response.status === 404 ? 'invalid_ticket' : 'server', retryAfterMs);
    }
    if (identify) return;
    try {
      const result = await response.json();
      if (!result || typeof result !== 'object') throw new Error();
      return result;
    } catch { throw supportError('server'); }
  }

  return {
    configured,
    listTickets: (sessionId, offset = 0) => request('tickets', {
      query: { widget_session_id: sessionId, limit: 50, offset }
    }),
    getMessages: (sessionId, ticketId, after) => request(`messages/${validateSupportTicketId(ticketId)}`, {
      query: { widget_session_id: sessionId, limit: 50, ...(after ? { after } : {}) }
    }),
    sendMessage: (sessionId, distinctId, ticketId, text, contact) => request('message', {
      method: 'POST', body: {
        widget_session_id: sessionId, distinct_id: distinctId,
        ticket_id: ticketId ? validateSupportTicketId(ticketId) : null,
        message: text, traits: contact
      }
    }),
    markRead: (sessionId, ticketId) => request(`messages/${validateSupportTicketId(ticketId)}/read`, {
      method: 'POST', body: { widget_session_id: sessionId }
    }),
    identifyContact: (distinctId, contact) => request('', {
      method: 'POST', identify: true, body: {
        api_key: projectToken, event: '$identify', distinct_id: distinctId,
        properties: { $set: { $email: contact.email, ...(contact.name ? { $name: contact.name } : {}) } }
      }
    }),
    submitFeedback: (distinctId, ticketId, rating) => request('', {
      method: 'POST', identify: true, body: {
        api_key: projectToken, event: 'support_ticket_feedback', distinct_id: distinctId,
        properties: { ticket_id: validateSupportTicketId(ticketId), rating }
      }
    })
  };
}
