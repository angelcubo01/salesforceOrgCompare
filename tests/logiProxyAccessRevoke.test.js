import { expect, it, vi } from 'vitest';
import worker from '../services/logi-proxy/src/worker.js';
import { signJwt } from '../services/logi-proxy/src/auth.js';

it('removes only the requesting installation after the administrator confirms the email link', async () => {
  const installId = '647c9c4a-746f-404b-825e-c96c9096d08f';
  const personId = '550e8400-e29b-41d4-a716-446655440000';
  const otherInstallId = 'b98f54c9-92e2-47a2-8e34-7455de26a04a';
  const records = new Map();
  const env = {
    JWT_SIGNING_SECRET: 'test-secret',
    POSTHOG_PERSONAL_API_KEY: 'test-posthog',
    POSTHOG_PROJECT_ID: '95',
    LOGI_BETA_COHORT_ID: '180098',
    RESEND_API_KEY: 'test-resend',
    ACCESS_REQUEST_FROM_EMAIL: 'Logi <noreply@example.com>',
    ACCESS_REQUEST_TO_EMAIL: 'admin@example.com',
    RATE_LIMIT: {
      async get(key, options) {
        const value = records.get(key);
        return options?.type === 'json' && value ? JSON.parse(value) : value ?? null;
      },
      async put(key, value) { records.set(key, value); }
    }
  };
  const token = await signJwt(installId, env.JWT_SIGNING_SECRET, 900, { scopes: ['logi:use'] });
  const mails = [];
  const removals = [];
  let canRemove = false;
  const upstream = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(input);
    if (url.pathname === '/api/projects/95/persons/' && url.searchParams.get('distinct_id') === installId) {
      return Response.json({ results: [{ uuid: personId }] });
    }
    if (url.pathname === '/api/projects/95/persons/cohorts/' && url.searchParams.get('person_id') === personId) {
      return Response.json({ results: [{ id: 180098 }] });
    }
    if (url.pathname === '/api/projects/95/cohorts/180098/remove_person_from_static_cohort/') {
      removals.push({ method: init.method, body: JSON.parse(init.body) });
      return new Response(null, { status: canRemove ? 200 : 503 });
    }
    if (url.href === 'https://api.resend.com/emails') {
      mails.push({ key: init.headers['Idempotency-Key'], body: JSON.parse(init.body) });
      return new Response(null, { status: 200 });
    }
    throw new Error('Unexpected upstream URL');
  });

  const request = (id) => worker.fetch(new Request('https://proxy.example/v1/access-revoke-request', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'x-sfoc-install-id': id }
  }), env);

  try {
    expect((await request(otherInstallId)).status).toBe(401);
    expect(mails).toHaveLength(0);
    const first = await request(installId);
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ ok: true, expiresAt: expect.any(Number) });
    expect(mails[0].body.to).toEqual(['admin@example.com']);
    const approvalUrl = mails[0].body.text.match(/https:\/\/[^\s]+/)[0];
    expect((await request(installId)).status).toBe(200);
    expect(mails[1]).toEqual(mails[0]);
    const preview = await worker.fetch(new Request(approvalUrl), env);
    expect(await preview.text()).toContain('Aprobar baja');
    expect(removals).toHaveLength(0);

    const approve = (url = approvalUrl) => worker.fetch(new Request(url, { method: 'POST' }), env);
    expect((await approve(approvalUrl.replace(installId, otherInstallId))).status).toBe(400);
    expect(removals).toHaveLength(0);
    expect((await approve()).status).toBe(400);
    canRemove = true;
    expect((await approve()).status).toBe(200);
    expect((await approve()).status).toBe(200);
    expect(removals).toEqual([
      { method: 'PATCH', body: { person_id: personId } },
      { method: 'PATCH', body: { person_id: personId } }
    ]);
  } finally {
    upstream.mockRestore();
  }
});
