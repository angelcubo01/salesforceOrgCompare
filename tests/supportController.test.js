import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createSupportController, handleSupportRequest } from '../background/supportController.js';
import {
  SUPPORT_AVAILABILITY_KEY, SUPPORT_SESSION_KEY, SUPPORT_STATE_KEY, supportFlagEnabled, supportInitialDescription
} from '../shared/supportContract.js';
import { cacheManagedFeatureFlagsSnapshot, invalidateFeatureFlagsCache } from '../shared/posthogFeatureFlagLoader.js';

let api;
let now;
function controller() {
  return createSupportController({ api, now: () => now, newId: () => 'persisted-session', installId: async () => 'installation', version: () => '4.4.1' });
}
const contact = { email: 'user@example.test', name: 'User' };
const ticketInput = { subject: 'A problem', kind: 'bug', description: 'What happened', contact, tool: 'QueryExplorer', language: 'es' };

beforeEach(async () => {
  now = 100000;
  api = {
    configured: true,
    listTickets: vi.fn(async () => ({ count: 0, results: [] })),
    getMessages: vi.fn(async () => ({ messages: [], has_more: false, ticket_status: 'open' })),
    sendMessage: vi.fn(async () => ({ ticket_id: 'ticket-a', message_id: 'message-a' })),
    markRead: vi.fn(async () => ({ success: true, unread_count: 0 })),
    identifyContact: vi.fn(async () => {})
  };
  await chrome.storage.local.set({ [SUPPORT_AVAILABILITY_KEY]: { enabled: true, payload: { enabled: true } } });
});

describe('Support session and shared state', () => {
  it('only removes a recognized initial ticket envelope, preserving ordinary messages and multiline descriptions', () => {
    const description = 'First line\n\n---\nMy own separator\nLast line';
    const envelope = `Subject\n\n${description}\n\n---\nType: bug\nTool: Popup\nVersion: 4.4.1\nLanguage: es`;
    expect(supportInitialDescription(envelope, 'Subject')).toBe(description);
    expect(supportInitialDescription(envelope, 'Other')).toBe(envelope);
    expect(supportInitialDescription('Subject\n\nA normal reply', 'Subject')).toBe('Subject\n\nA normal reply');
  });
  it('fails closed unless both the rollout and payload are enabled', async () => {
    expect(supportFlagEnabled({ enabled: true, payload: { enabled: false } })).toBe(false);
    expect(supportFlagEnabled({ enabled: true, payload: 'not json' })).toBe(false);
    expect(supportFlagEnabled({ enabled: false, payload: { enabled: true } })).toBe(false);
    expect(supportFlagEnabled({ enabled: true, payload: '{"enabled":true}' })).toBe(true);
    await chrome.storage.local.remove(SUPPORT_AVAILABILITY_KEY);
    await expect(controller().send(ticketInput)).rejects.toMatchObject({ code: 'unavailable' });
    expect(api.sendMessage).not.toHaveBeenCalled();
  });

  it('ignores the removed flag and its cached enabled state', async () => {
    await chrome.storage.local.remove(SUPPORT_AVAILABILITY_KEY);
    await chrome.storage.local.set({
      sfocSupportAvailabilityV1: { enabled: true, payload: { enabled: true } },
      sfocPosthogFeatureFlagsSnapshot: { flags: { sfoc_support: { enabled: true, payload: { enabled: true } } } }
    });
    expect((await controller().snapshot()).available).toBe(false);
    await chrome.storage.local.set({
      sfocPosthogFeatureFlagsSnapshot: { flags: { sfoc_support_center: { enabled: true, payload: { enabled: true } } } }
    });
    expect((await controller().snapshot()).available).toBe(true);
  });

  it('does not create sessions or poll before support has been used', async () => {
    const support = controller();
    await support.sync();
    expect(api.listTickets).not.toHaveBeenCalled();
    expect((await chrome.storage.local.get(SUPPORT_SESSION_KEY))[SUPPORT_SESSION_KEY]).toBeUndefined();
  });

  it('deduplicates concurrent sync, includes unread replies beyond page one and preserves the session after worker restart', async () => {
    api.listTickets.mockImplementation(async (session, offset) => offset === 0
      ? { count: 2, results: [{ id: 'ticket-a', unread_count: 0 }] }
      : { count: 2, results: [{ id: 'ticket-b', unread_count: 3 }] });
    const support = controller();
    const results = await Promise.all([support.sync({ interactive: true }), support.sync({ interactive: true })]);
    expect(api.listTickets).toHaveBeenCalledTimes(2);
    expect(results[0].unreadCount).toBe(3);
    const restarted = controller();
    await restarted.sync({ force: true });
    expect(api.listTickets.mock.calls.every(([session]) => session === 'persisted-session')).toBe(true);
    expect(await restarted.snapshot()).not.toHaveProperty('widget_session_id');
  });

  it('creates tickets independently of telemetry and associates contact with the installation Person', async () => {
    await chrome.storage.local.set({ soc_extension_config: { telemetryEnabled: false } });
    const support = controller();
    await support.saveDraft(ticketInput);
    await support.send(ticketInput);
    expect(api.sendMessage).toHaveBeenCalledWith('persisted-session', 'installation', null, expect.stringContaining('A problem\n\nWhat happened'), contact);
    expect(api.sendMessage.mock.calls[0][3]).toContain('Tool: QueryExplorer');
    expect(api.identifyContact).toHaveBeenCalledWith('installation', contact);
    const state = await support.snapshot();
    expect(state.subjects['ticket-a']).toBe('A problem');
    expect(state.draft.description).toBe('');
    expect(state.contactSyncPending).toBe(false);
    expect((await chrome.storage.local.get('soc_extension_config')).soc_extension_config.telemetryEnabled).toBe(false);
  });

  it('replies to the explicit ticket and leaves drafts of other tickets intact', async () => {
    const support = controller();
    await support.send(ticketInput);
    await support.saveDraft({ ticketId: 'ticket-a', text: 'Reply A' });
    await support.saveDraft({ ticketId: 'ticket-b', text: 'Reply B' });
    await support.send({ ticketId: 'ticket-b', text: 'Reply B' });
    expect(api.sendMessage.mock.calls.at(-1)[2]).toBe('ticket-b');
    expect((await support.snapshot()).replies).toEqual({ 'ticket-a': 'Reply A' });
  });

  it('keeps unsent contact edits separate from the contact of existing tickets', async () => {
    const support = controller();
    await support.send(ticketInput);
    await support.saveDraft({ ...ticketInput, contact: { email: 'unfinished@', name: '' } });
    await support.send({ ticketId: 'ticket-a', text: 'Reply' });
    expect(api.sendMessage.mock.calls.at(-1)[4]).toEqual(contact);
    expect((await controller().snapshot()).draft.contact.email).toBe('unfinished@');
  });

  it('keeps drafts and known unread state on network failure and never retries a send', async () => {
    const support = controller();
    await support.saveDraft(ticketInput);
    api.sendMessage.mockRejectedValue(Object.assign(new Error('network'), { code: 'network' }));
    await expect(support.send(ticketInput)).rejects.toMatchObject({ code: 'network' });
    expect(api.sendMessage).toHaveBeenCalledTimes(1);
    expect((await controller().snapshot()).draft.description).toBe('What happened');
  });

  it('retries only contact identification if it failed after successful delivery', async () => {
    const support = controller();
    api.identifyContact.mockRejectedValueOnce(new Error('offline'));
    await support.send(ticketInput);
    expect((await support.snapshot()).contactSyncPending).toBe(true);
    await support.sync({ force: true });
    expect(api.identifyContact).toHaveBeenCalledTimes(2);
    expect(api.sendMessage).toHaveBeenCalledTimes(1);
    expect((await support.snapshot()).contactSyncPending).toBe(false);
  });

  it('loads all message pages, hides private notes and never marks messages read during a fetch', async () => {
    api.getMessages.mockResolvedValueOnce({ messages: [
      { id: 'message-a', content: 'Public', author_type: 'human', created_at: '2026-12-08T10:00:00Z' },
      { id: 'private', content: 'Internal', is_private: true, created_at: '2026-12-08T10:01:00Z' }
    ], has_more: true }).mockResolvedValueOnce({ messages: [
      { id: 'message-b', content: 'Reply', author_type: 'customer', created_at: '2026-12-08T10:02:00Z' }
    ], has_more: false });
    const support = controller();
    const result = await support.getMessages('ticket-a');
    expect(result.messages.map((message) => message.id)).toEqual(['message-a', 'message-b']);
    expect(api.getMessages.mock.calls[1][2]).toBe('2026-12-08T10:01:00Z');
    expect(api.markRead).not.toHaveBeenCalled();
  });

  it('marks just the selected ticket read and retains unread replies on another ticket', async () => {
    await chrome.storage.local.set({ [SUPPORT_STATE_KEY]: {
      tickets: [{ id: 'ticket-a', unread_count: 2 }, { id: 'ticket-b', unread_count: 1 }]
    } });
    const support = controller();
    await support.markRead('ticket-a');
    expect(api.markRead).toHaveBeenCalledWith('persisted-session', 'ticket-a');
    expect((await support.snapshot()).unreadCount).toBe(1);
  });

  it('backs off after 429 and does not erase the existing ticket summary', async () => {
    const support = controller();
    api.listTickets.mockRejectedValue(Object.assign(new Error('limit'), { code: 'rate_limited', retryAfterMs: 120000 }));
    await expect(support.sync({ interactive: true })).rejects.toMatchObject({ code: 'rate_limited' });
    await expect(support.sync({ interactive: true })).rejects.toMatchObject({ code: 'rate_limited' });
    expect(api.listTickets).toHaveBeenCalledTimes(1);
    now += 120001;
    api.listTickets.mockResolvedValue({ count: 0, results: [] });
    await support.sync({ interactive: true });
    expect(api.listTickets).toHaveBeenCalledTimes(2);
  });

  it('retains the support availability snapshot after telemetry consent invalidation', async () => {
    await cacheManagedFeatureFlagsSnapshot({ isFeatureEnabled: () => true, getFeatureFlagPayload: () => ({ enabled: true }) });
    await invalidateFeatureFlagsCache();
    expect((await controller().snapshot()).available).toBe(true);
  });

  it('does not accept support requests from Salesforce content scripts', async () => {
    expect(await handleSupportRequest({ action: 'send', value: ticketInput }, {
      id: chrome.runtime.id, url: 'https://example.my.salesforce.com/'
    })).toEqual({ ok: false, code: 'access_denied' });
  });
});
