import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendAccessApprovedEmail } from '../services/logi-proxy/src/accessRequest.js';

afterEach(() => vi.unstubAllGlobals());

describe('Logi approval email', () => {
  it('sends the published template and safely includes the recipient name', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetch);
    await sendAccessApprovedEmail(
      { RESEND_API_KEY: 'test-key', ACCESS_REQUEST_FROM_EMAIL: 'Logi <noreply@example.com>' },
      { name: '<Angel & Co>', email: 'user@example.com' }
    );
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(JSON.parse(options.body)).toEqual({
      from: 'Logi <noreply@example.com>',
      to: ['user@example.com'],
      template: { id: 'logi-beta-approved', variables: { NAME: '&lt;Angel &amp; Co&gt;' } }
    });
  });

  it('reports Resend errors to the approval handler', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 422, text: async () => 'template unavailable' }));
    await expect(sendAccessApprovedEmail(
      { RESEND_API_KEY: 'test-key', ACCESS_REQUEST_FROM_EMAIL: 'noreply@example.com' },
      { name: 'Angel', email: 'user@example.com' }
    )).rejects.toThrow('Resend approval email HTTP 422: template unavailable');
  });
});
