/** Shared contract for extension-owned Support. No analytics or SDK dependency. */
export const SUPPORT_FLAG = 'sfoc_support_center';
export const SUPPORT_AVAILABILITY_KEY = 'sfocSupportCenterAvailabilityV1';
export const SUPPORT_STATE_KEY = 'sfocSupportStateV1';
export const SUPPORT_SESSION_KEY = 'sfocSupportSessionV1';
export const SUPPORT_MESSAGE_TYPE = 'support:request';
export const SUPPORT_TEXT_LIMIT = 12000;
export const SUPPORT_SUBJECT_LIMIT = 140;
export const SUPPORT_KINDS = Object.freeze(['question', 'bug', 'suggestion']);

/** Display the description from our original ticket envelope without changing the stored message. */
export function supportInitialDescription(content, subject) {
  const text = String(content || '');
  const prefix = `${subject}\n\n`;
  if (!subject || !text.startsWith(prefix)) return text;
  const body = text.slice(prefix.length);
  const footer = /\n\n---\nType: (?:question|bug|suggestion)\nTool: [^\n]*\nVersion: [^\n]*\nLanguage: (?:en|es)$/.exec(body);
  return footer ? body.slice(0, footer.index) : text;
}

export function supportFlagEnabled(entry) {
  if (entry?.enabled !== true) return false;
  let payload = entry.payload;
  if (typeof payload === 'string') {
    try { payload = JSON.parse(payload); } catch { return false; }
  }
  return !!payload && typeof payload === 'object' && !Array.isArray(payload) && payload.enabled === true;
}

export function emptySupportState() {
  return {
    contact: { email: '', name: '' },
    draft: { subject: '', kind: 'question', description: '' },
    replies: {}, subjects: {}, feedback: {}, selectedTicketId: null,
    tickets: [], lastSyncAt: 0, lastConversationOpenedAt: 0, contactSyncPending: false
  };
}

export function supportUnreadCount(tickets = []) {
  return tickets.reduce((sum, ticket) => sum + Math.max(0, Number(ticket.unread_count) || 0), 0);
}

export function supportError(code, retryAfterMs = 0) {
  return Object.assign(new Error(code), { code, retryAfterMs });
}

export function validateSupportContact(value) {
  const email = String(value?.email || '').trim();
  const name = String(value?.name || '').trim();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || name.length > 100) {
    throw supportError('invalid_contact');
  }
  return { email, name };
}

export function validateSupportText(value) {
  const text = String(value || '').trim();
  if (!text || text.length > SUPPORT_TEXT_LIMIT) throw supportError('invalid_message');
  return text;
}

export function validateSupportTicketId(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(value)) {
    throw supportError('invalid_ticket');
  }
  return value;
}
