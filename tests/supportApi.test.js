import { describe, it, expect, vi } from 'vitest';
import { createSupportApi } from '../shared/supportApi.js';

function client(response = { ticket_id: 'ticket-a', message_id: 'message-a' }) {
  const fetchImpl = vi.fn(async () => new Response(JSON.stringify(response), { status: 200 }));
  return { api: createSupportApi({ host: 'https://support.example.test', token: 'public-support', projectToken: 'public-project', fetchImpl }), fetchImpl };
}

describe('Support public API transport', () => {
  it('creates a new ticket or replies to the exact explicit ticket without analytics context', async () => {
    const { api, fetchImpl } = client();
    const contact = { email: 'user@example.test', name: 'User' };
    await api.sendMessage('session', 'installation', null, 'New ticket', contact);
    await api.sendMessage('session', 'installation', 'ticket-b', 'Reply', contact);
    const [url, options] = fetchImpl.mock.calls[1];
    expect(url).toBe('https://support.example.test/api/conversations/v1/widget/message');
    expect(options.headers['X-Conversations-Token']).toBe('public-support');
    expect(options.credentials).toBe('omit');
    expect(JSON.parse(options.body)).toEqual({
      widget_session_id: 'session', distinct_id: 'installation', ticket_id: 'ticket-b', message: 'Reply', traits: contact
    });
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body).ticket_id).toBeNull();
    expect(options.body).not.toContain('session_context');
  });

  it('uses the same session for list, message pagination and reading, without putting the public token in URLs', async () => {
    const { api, fetchImpl } = client();
    await api.listTickets('session', 50);
    await api.getMessages('session', 'ticket-a', '2026-12-08T10:00:00Z');
    await api.markRead('session', 'ticket-b');
    const list = new URL(fetchImpl.mock.calls[0][0]);
    expect(list.searchParams.get('offset')).toBe('50');
    expect(list.searchParams.get('widget_session_id')).toBe('session');
    const messages = new URL(fetchImpl.mock.calls[1][0]);
    expect(messages.searchParams.get('after')).toBe('2026-12-08T10:00:00Z');
    expect(fetchImpl.mock.calls[2][0]).toContain('/messages/ticket-b/read');
    expect(JSON.parse(fetchImpl.mock.calls[2][1].body)).toEqual({ widget_session_id: 'session' });
    expect(fetchImpl.mock.calls.every(([url]) => !url.includes('public-support'))).toBe(true);
  });

  it('associates the supplied email to the existing Person using only a support identification', async () => {
    const { api, fetchImpl } = client();
    await api.identifyContact('installation', { email: 'user@example.test', name: 'User' });
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({
      api_key: 'public-project', event: '$identify', distinct_id: 'installation',
      properties: { $set: { $email: 'user@example.test', $name: 'User' } }
    });
    expect(fetchImpl.mock.calls[0][1].headers).not.toHaveProperty('X-Conversations-Token');
  });

  it('honors rate limiting and returns only stable error codes, not provider error bodies', async () => {
    const fetchImpl = vi.fn(async () => new Response('private provider details', { status: 429, headers: { 'Retry-After': '120' } }));
    const api = createSupportApi({ host: 'https://support.example.test', token: 'public', projectToken: 'project', fetchImpl });
    await expect(api.listTickets('session')).rejects.toMatchObject({ code: 'rate_limited', retryAfterMs: 120000 });
    fetchImpl.mockResolvedValue(new Response('secret details', { status: 403 }));
    await expect(api.listTickets('session')).rejects.toMatchObject({ code: 'access_denied', message: 'access_denied' });
  });

  it('rejects invalid ticket paths before sending any request', async () => {
    const { api, fetchImpl } = client();
    expect(() => api.markRead('session', '../other')).toThrow('invalid_ticket');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
