import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildLogiSessionKey,
  cleanupLogiHistory,
  clearLogiSession,
  createLogiSessionKey,
  listLogiSessions,
  LOGI_ACTIVE_CHAT_STORAGE_KEY,
  LOGI_HISTORY_TTL_MS,
  LOGI_SESSION_STORAGE_KEY,
  readLogiSession,
  resolveLogiSessionKey,
  resetLogiSessionsForTests,
  setActiveLogiSession,
  writeLogiSession
} from '../shared/logi/logiAdvisorSession.js';

const storage = /** @type {Record<string, unknown>} */ ({});

vi.stubGlobal('chrome', {
  storage: {
    local: {
      get: vi.fn(async (key) => {
        return Object.fromEntries((Array.isArray(key) ? key : [key]).map((k) => [k, storage[k]]));
      }),
      set: vi.fn(async (obj) => {
        Object.assign(storage, obj);
      }),
      remove: vi.fn(async (key) => {
        const k = Array.isArray(key) ? key[0] : key;
        delete storage[k];
      })
    }
  }
});

afterEach(async () => {
  await resetLogiSessionsForTests();
  vi.useRealTimers();
  for (const k of Object.keys(storage)) delete storage[k];
});

describe('buildLogiSessionKey', () => {
  it('isolates contextual sessions by org, surface and artifact', () => {
    const a = buildLogiSessionKey({ orgId: '00D', surfaceId: 'logi.query-explorer', artifactId: 'query-1' });
    const b = buildLogiSessionKey({ orgId: '00D', surfaceId: 'logi.anonymous-apex', artifactId: 'query-1' });
    const c = buildLogiSessionKey({ orgId: '00X', surfaceId: 'logi.query-explorer', artifactId: 'query-1' });
    expect(new Set([a, b, c]).size).toBe(3);
  });

  it('uses orgId and logId when present', () => {
    expect(buildLogiSessionKey({ orgId: '00D', logId: '07L' })).toBe('00D::07L');
  });

  it('falls back to local hash for title/instance without logId', () => {
    const a = buildLogiSessionKey({ orgId: '00D', title: 'My Log', instanceUrl: 'https://x.salesforce.com' });
    const b = buildLogiSessionKey({ orgId: '00D', title: 'My Log', instanceUrl: 'https://x.salesforce.com' });
    expect(a).toMatch(/^00D::local::/);
    expect(a).toBe(b);
  });

  it('uses anonymous key when nothing else', () => {
    expect(buildLogiSessionKey({})).toBe('_::__anonymous__');
  });
});

describe('writeLogiSession / readLogiSession', () => {
  it('keeps bounded results only in their original org and surface session', async () => {
    const key = buildLogiSessionKey({ orgId: 'org-a', surfaceId: 'logi.apex-tests', artifactId: 'run' });
    const other = buildLogiSessionKey({ orgId: 'org-b', surfaceId: 'logi.apex-tests', artifactId: 'run' });
    const artifact = { kind: 'document', title: 'Report', body: 'Local content' };
    await writeLogiSession(key, { messages: [{ role: 'assistant', content: 'Done', artifact }], iteration: 1, isNewChat: false, updatedAt: Date.now() });
    expect((await readLogiSession(key)).messages[0].artifact).toMatchObject(artifact);
    expect(await readLogiSession(other)).toBeNull();
  });
  it('persists and normalizes messages with lineRef and quoteRef', async () => {
    const key = 'org::log1';
    await writeLogiSession(key, {
      messages: [
        {
          role: 'user',
          content: 'hi',
          lineRef: { startLine: 5, endLine: 3, logId: 'log' },
          quoteRef: { content: 'quote text' }
        }
      ],
      iteration: 2,
      isNewChat: false,
      updatedAt: Date.now(),
      pending: true,
      thinkingStatus: 'thinking',
      thinkingStartedAt: 123456789,
      queuedCount: 1
    });

    const session = await readLogiSession(key);
    expect(session?.messages[0].lineRef).toEqual({ startLine: 3, endLine: 5, logId: 'log' });
    expect(session?.messages[0].quoteRef).toEqual({ content: 'quote text' });
    expect(session?.iteration).toBe(2);
    expect(session?.pending).toBe(true);
    expect(session?.thinkingStatus).toBe('thinking');
    expect(session?.thinkingStartedAt).toBe(123456789);
    expect(session?.queuedCount).toBe(1);
  });

  it('retains sessions when they have not been archived', async () => {
    for (let i = 0; i < 45; i += 1) {
      await writeLogiSession(`k${i}`, {
        messages: [],
        iteration: 0,
        isNewChat: true,
        updatedAt: i * 1000
      });
    }
    const bag = storage[LOGI_SESSION_STORAGE_KEY];
    expect(Object.keys(bag).length).toBe(45);
    expect(bag.k0).toBeDefined();
    expect(bag.k44).toBeDefined();
  });

  it('clearLogiSession removes one entry', async () => {
    await writeLogiSession('a', { messages: [], iteration: 0, isNewChat: true, updatedAt: 1 });
    await writeLogiSession('b', { messages: [], iteration: 0, isNewChat: true, updatedAt: 2 });
    await clearLogiSession('a');
    expect(await readLogiSession('a')).toBeNull();
    expect(await readLogiSession('b')).toBeTruthy();
  });

  it('keeps separate conversations and saved context for each tool and organization', async () => {
    const a = { orgId: 'org-a', surfaceId: 'logi.anonymous-apex', artifactId: 'tab-1' };
    const b = { ...a, orgId: 'org-b' };
    const c = { ...a, surfaceId: 'logi.query-explorer' };
    const base = buildLogiSessionKey(a);
    const first = createLogiSessionKey(base);
    const second = createLogiSessionKey(base);
    const save = async (key, payload, text) => writeLogiSession(key, {
      messages: [{ role: 'user', content: text }], meta: { ...payload, baseKey: buildLogiSessionKey(payload) },
      contextSnapshots: [{ turnId: 'turn', capturedAt: Date.now(), context: { editor: 'System.debug(1);' } }]
    });
    await save(first, a, 'First');
    await save(second, a, 'Second');
    await save(createLogiSessionKey(buildLogiSessionKey(b)), b, 'Other org');
    await save(createLogiSessionKey(buildLogiSessionKey(c)), c, 'Other tool');
    expect((await listLogiSessions({ orgId: 'org-a', surfaceId: a.surfaceId })).map((entry) => entry.key)).toEqual(expect.arrayContaining([first, second]));
    expect(await listLogiSessions({ orgId: 'org-a', surfaceId: a.surfaceId })).toHaveLength(2);
    expect((await readLogiSession(first)).contextSnapshots[0].context.editor).toBe('System.debug(1);');
    expect(await setActiveLogiSession(base, second)).toBe(true);
    expect(await resolveLogiSessionKey(a)).toBe(second);
    expect(await resolveLogiSessionKey(b)).toBe(buildLogiSessionKey(b));
    expect(await setActiveLogiSession(base, buildLogiSessionKey(b))).toBe(false);
  });

  it('expires conversations and active selections 15 days after their last activity', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    const payload = { orgId: 'org-a', surfaceId: 'logi.anonymous-apex' };
    const base = buildLogiSessionKey(payload);
    const expired = createLogiSessionKey(base);
    await writeLogiSession(expired, { messages: [{ role: 'user', content: 'Old' }], meta: { ...payload, baseKey: base } });
    await setActiveLogiSession(base, expired);
    vi.advanceTimersByTime(LOGI_HISTORY_TTL_MS - 1);
    expect(await readLogiSession(expired)).toBeTruthy();
    const fresh = createLogiSessionKey(base);
    await writeLogiSession(fresh, { messages: [{ role: 'user', content: 'Fresh' }], meta: { ...payload, baseKey: base } });
    vi.advanceTimersByTime(1);
    expect(await readLogiSession(expired)).toBeNull();
    expect(await resolveLogiSessionKey(payload)).toBe(base);
    expect((await listLogiSessions(payload)).map((entry) => entry.key)).toEqual([fresh]);
    await cleanupLogiHistory();
    expect(storage[LOGI_SESSION_STORAGE_KEY][expired]).toBeUndefined();
    expect(storage[LOGI_SESSION_STORAGE_KEY][fresh]).toBeDefined();
    expect(storage[LOGI_ACTIVE_CHAT_STORAGE_KEY][base]).toBeUndefined();
  });
});
