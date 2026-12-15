import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import './setup.js';

/**
 * End-to-end through handleLogiAdvisorChat / handleLogiAdvisorSummarize with a mocked provider
 * transport and captured PostHog traffic. No real network, no real provider.
 */
const PROXY = 'https://proxy.example/v1/chat';
const INSTALL_ID = '550e8400-e29b-41d4-a716-446655440000';
const IMAGE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=';

/** @type {Array<{ event: string, properties: Record<string, any> }>} */
let posthog;
let providerCalls;
let providerResponses;
let originalFetch;

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

function sseResponse(events) {
  const body = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('') + 'data: [DONE]\n\n';
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

const OPENAI_OK = (content = 'Respuesta') => sseResponse([
  { type: 'response.output_text.delta', delta: content },
  { type: 'response.completed', response: { usage: { input_tokens: 100, output_tokens: 20 } } }
]);

async function setup({ byok = true, provider = 'openai', maxChatsPerDay = 100 } = {}) {
  vi.resetModules();
  posthog = [];
  providerCalls = [];
  providerResponses = [];
  await chrome.storage.local.clear();
  await chrome.storage.local.set({
    sfoc_telemetry_install_id: INSTALL_ID,
    soc_extension_config: { telemetryEnabled: true }
  });
  chrome.permissions = { contains: async () => true, request: async () => true, remove: async () => true };
  chrome.runtime.getManifest = () => ({ version: '1', host_permissions: [] });
  vi.doMock('../shared/telemetryConfig.js', () => ({
    POSTHOG_API_KEY: 'phc_test_key_for_unit_tests', POSTHOG_HOST: 'https://eu.i.posthog.com', POSTHOG_DEBUG: false, POSTHOG_CSAT_SURVEY_ID: ''
  }));
  vi.doMock('../shared/posthogConfigured.js', () => ({ isPosthogApiConfigured: () => true, isPosthogCsatConfigured: () => false }));

  originalFetch = globalThis.fetch;
  globalThis.fetch = vi.fn(async (url, init = {}) => {
    const u = String(url);
    if (new URL(u).hostname === 'eu.i.posthog.com') {
      const body = JSON.parse(String(init.body || '{}'));
      posthog.push({ event: body.event, properties: body.properties });
      return json({ status: 'Ok' });
    }
    if (u.endsWith('/v1/session')) return json({ ok: true, token: 'jwt', expiresAt: Date.now() + 900_000 });
    if (u.endsWith('/v1/advisor-config')) {
      return json({
        ok: true,
        payload: {
          enabled: true, showButton: true, showLogiSettings: true, requireTelemetry: false, transport: 'proxy', proxyUrl: PROXY,
          maxChatsPerDay, maxChatsPerMonth: 100, maxChatsPerUser: 100, maxIterationsPerChat: 50,
          modes: { free: { enabled: true, default: false }, byok: { enabled: byok } }
        },
        quotaBonus: {}
      });
    }
    providerCalls.push({ url: u, body: JSON.parse(String(init.body || '{}')), headers: init.headers });
    const next = providerResponses.shift();
    if (!next) throw new Error(`unexpected provider call ${u}`);
    // A function entry is INVOKED (it may throw, e.g. an AbortError); anything else is the response.
    return typeof next === 'function' ? next() : next;
  });

  const { saveLogiProviderSetting } = await import('../background/logi/logiProviderSettings.js');
  const { saveLogiUserSettings } = await import('../shared/logi/logiUserSettings.js');
  const defs = {
    openai: { id: 'p1', provider: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-test-key-1234', authType: 'bearer', model: 'gpt-4o' },
    gemini: { id: 'p1', provider: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', apiKey: 'AIzaSyFakeKey123456', authType: 'api-key', model: 'gemini-2.5-flash' }
  };
  await saveLogiProviderSetting(defs[provider]);
  await saveLogiUserSettings({ logiMode: 'byok', logiProviderId: 'p1' });
  return import('../background/logi/apexLogAiAdvisor.js');
}

const chatMessage = (extra = {}) => ({
  orgId: 'org1', logId: '07L1', messages: [{ role: 'user', content: 'hola' }], isNewChat: true, lang: 'es', ...extra
});

const errorEvents = () => posthog.filter((e) => e.event === 'logi_usage' && e.properties.action === 'error');

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.doUnmock('../shared/telemetryConfig.js');
  vi.doUnmock('../shared/posthogConfigured.js');
  vi.restoreAllMocks();
});

describe('common usage policy', () => {
  it('sends eight image parts to a vision model in Free mode', async () => {
    const { handleLogiAdvisorChat } = await setup({ byok: false });
    providerResponses.push(json({ choices: [{ message: { content: 'I can see the screenshots.' } }] }, 200, { 'x-sfoc-logi-image-count': '8' }));
    const messages = [{ role: 'user', content: 'Compare these screenshots.', images: Array(8).fill(IMAGE) }];
    const result = await handleLogiAdvisorChat(chatMessage({ messages }));
    expect(result).toMatchObject({ ok: true, content: 'I can see the screenshots.', imageCount: 8 });
    expect(providerCalls[0].body.models).toContain('google/gemma-4-26b-a4b-it:free');
    expect(providerCalls[0].body.messages.at(-1)).toEqual({
      role: 'user',
      content: [
        { type: 'text', text: 'Compare these screenshots.' },
        ...Array(8).fill({ type: 'image_url', image_url: { url: IMAGE } })
      ]
    });
    expect(JSON.stringify(posthog)).not.toContain(IMAGE);
  });

  it.each([
    [200, {}, 'LOGI_PROXY_IMAGES_UNAVAILABLE'],
    [400, {}, 'LOGI_PROXY_IMAGES_UNAVAILABLE'],
    [200, { 'x-sfoc-logi-image-count': '0' }, 'LOGI_IMAGES_NOT_FORWARDED']
  ])('does not present a Free reply if the proxy fails to confirm the image (%s %o)', async (status, headers, reason) => {
    const { handleLogiAdvisorChat } = await setup({ byok: false });
    providerResponses.push(json({ choices: [{ message: { content: 'I see no image.' } }] }, status, headers));
    const onDelta = vi.fn();
    const result = await handleLogiAdvisorChat(chatMessage({
      messages: [{ role: 'user', content: 'Read this', images: [IMAGE] }]
    }), { onDelta });
    expect(result).toMatchObject({ ok: false, reason });
    expect(onDelta).not.toHaveBeenCalled();
    expect(providerCalls).toHaveLength(1);
  });

  it('compacts earlier history without tools or a turn charge and passes the summary to the next request', async () => {
    const { handleLogiAdvisorChat, handleLogiAdvisorCompactHistory, handleLogiAdvisorCheckUsageLimits } = await setup();
    const before = await handleLogiAdvisorCheckUsageLimits();
    providerResponses.push(OPENAI_OK('Investigate the failed test.'));
    const compacted = await handleLogiAdvisorCompactHistory({
      generation: 0, requestId: 'compact', previousSummary: 'Apex test investigation',
      turns: [[{ role: 'user', text: 'Previous test evidence' }]]
    });
    expect(compacted).toEqual({ ok: true, summary: 'Investigate the failed test.' });
    expect(providerCalls[0].body.tools ?? []).toEqual([]);
    expect(JSON.stringify(providerCalls[0].body)).toContain('Previous test evidence');
    expect((await handleLogiAdvisorCheckUsageLimits()).usage.chatsTotal).toBe(before.usage.chatsTotal);
    providerResponses.push(OPENAI_OK('Understood'));
    expect(await handleLogiAdvisorChat(chatMessage({ generation: 0, historySummary: compacted.summary }))).toMatchObject({ ok: true });
    expect(JSON.stringify(providerCalls[1].body)).toContain('Investigate the failed test.');
    expect(JSON.stringify(providerCalls[1].body)).not.toContain('Previous test evidence');
  });

  it('blocks an effective Free fallback when the Free quota is exhausted', async () => {
    const { handleLogiAdvisorChat } = await setup({ byok: false, maxChatsPerDay: 0 });
    const res = await handleLogiAdvisorChat(chatMessage());
    expect(res).toMatchObject({ ok: false, reason: 'MAX_CHATS_DAY' });
    expect(providerCalls).toHaveLength(0);
  });
  it('continues past both Free quotas when the resolved provider uses the user key', async () => {
    const { handleLogiAdvisorChat, handleLogiAdvisorCheckUsageLimits } = await setup({ maxChatsPerDay: 0 });
    await chrome.storage.local.set({ sfocLogiSessionIterations: { 'paid-conversation': 50 } });
    providerResponses.push(OPENAI_OK());
    const res = await handleLogiAdvisorChat(chatMessage({ sessionKey: 'paid-conversation' }));
    expect(res).toMatchObject({ ok: true, limited: false, iterationsRemaining: null });
    expect(await handleLogiAdvisorCheckUsageLimits()).toMatchObject({ ok: true, limited: false, usage: { chatsToday: 0 } });
    expect(providerCalls).toHaveLength(1);
  });
});

describe('chat success through a direct provider', () => {
  it('sends an image-only turn as OpenAI vision input and rejects excessive attachments', async () => {
    const { handleLogiAdvisorChat } = await setup();
    providerResponses.push(OPENAI_OK());
    const send = (images) => handleLogiAdvisorChat(chatMessage({ messages: [{ role: 'user', content: '', images }] }));
    expect(await send([IMAGE])).toMatchObject({ ok: true });
    expect(providerCalls[0].body.input.at(-1)).toEqual({
      role: 'user', content: [{ type: 'input_image', image_url: IMAGE, detail: 'auto' }]
    });
    expect(await send(Array(9).fill(IMAGE))).toMatchObject({ ok: false, reason: 'LOGI_IMAGES_INVALID' });
    expect(providerCalls).toHaveLength(1);
  });

  it('sends the current turn access snapshot and does not rely on old chat statements', async () => {
    const { handleLogiAdvisorChat } = await setup();
    providerResponses.push(OPENAI_OK());
    expect((await handleLogiAdvisorChat(chatMessage({ surfaceId: 'logi.anonymous-apex', surfaceCanApply: true, surfaceAccess: { known: true, edit: true, navigate: true, execute: true, compare: false } }))).ok).toBe(true);
    const body = JSON.stringify(providerCalls[0].body);
    expect(body).toContain('CURRENT ACCESS FOR THIS TURN');
    expect(body).toContain('supersedes earlier assistant statements');
    expect(body).toContain('edit_current_buffer');
    expect(body).toContain('explicit request');
  });
  it.each(['logi.home', 'logi.anonymous-apex', 'logi.apex-log-viewer'])('offers local result preparation for %s', async (surfaceId) => {
    const { handleLogiAdvisorChat } = await setup();
    providerResponses.push(OPENAI_OK());
    expect((await handleLogiAdvisorChat(chatMessage({ surfaceId }))).ok).toBe(true);
    expect(providerCalls[0].body.tools.some((tool) => tool.name === 'prepare_logi_result')).toBe(true);
  });
  it('does not send result contents or tool arguments to telemetry', async () => {
    const { handleLogiAdvisorChat } = await setup();
    providerResponses.push(OPENAI_OK());
    const secret = 'private-result-913658';
    const res = await handleLogiAdvisorChat(chatMessage({ surfaceId: 'logi.home', isNewChat: false, skipIterationReserve: true, messages: [
      { role: 'user', content: 'Make a report' },
      { role: 'assistant', content: '', tool_calls: [{ id: 'result_1', type: 'function', function: { name: 'prepare_logi_result', arguments: JSON.stringify({ kind: 'document', title: 'Result', body: secret }) } }] },
      { role: 'tool', tool_call_id: 'result_1', name: 'prepare_logi_result', content: '{"ok":true}' }
    ] }));
    expect(res.ok).toBe(true);
    expect(JSON.stringify(providerCalls[0].body)).toContain(secret);
    await vi.waitFor(() => expect(posthog.some((event) => event.event === '$ai_generation')).toBe(true));
    expect(JSON.stringify(posthog)).not.toContain(secret);
  });
  it.each(['logi.home', 'logi.anonymous-apex', 'logi.apex-log-viewer'])('offers clarification in %s without exposing its contents in telemetry', async (surfaceId) => {
    const { handleLogiAdvisorChat } = await setup();
    providerResponses.push(OPENAI_OK());
    const res = await handleLogiAdvisorChat(chatMessage({ surfaceId, toolId: 'test-tool' }));
    expect(res.ok).toBe(true);
    expect(providerCalls[0].body.tools.some((tool) => tool.name === 'ask_user_questions')).toBe(true);
    await vi.waitFor(() => expect(posthog.some((event) => event.event === '$ai_generation')).toBe(true));
    expect(JSON.stringify(posthog)).not.toContain('ask_user_questions');
  });
  it('sends clarification answers to the provider but excludes them from telemetry', async () => {
    const { handleLogiAdvisorChat } = await setup();
    providerResponses.push(OPENAI_OK());
    const secretAnswer = 'private-clarification-answer-739';
    const res = await handleLogiAdvisorChat(chatMessage({
      surfaceId: 'logi.home', isNewChat: false, skipIterationReserve: true,
      messages: [
        { role: 'user', content: 'Help me choose' },
        { role: 'assistant', content: '', tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'ask_user_questions', arguments: '{"questions":[]}' } }] },
        { role: 'tool', tool_call_id: 'call_1', content: JSON.stringify({ ok: true, answers: [{ question: 'Which?', answer: secretAnswer }] }) }
      ]
    }));
    expect(res.ok).toBe(true);
    expect(JSON.stringify(providerCalls[0].body)).toContain(secretAnswer);
    await vi.waitFor(() => expect(posthog.some((event) => event.event === '$ai_generation')).toBe(true));
    expect(JSON.stringify(posthog)).not.toContain(secretAnswer);
  });
  it('returns the content, flags toolsSupported and emits $ai_generation with tokens and provider', async () => {
    const { handleLogiAdvisorChat } = await setup();
    providerResponses.push(OPENAI_OK());
    const res = await handleLogiAdvisorChat(chatMessage());
    expect(res).toMatchObject({ ok: true, content: 'Respuesta', provider: 'openai', toolsSupported: true });
    expect(providerCalls).toHaveLength(1);
    expect(providerCalls[0].url).toBe('https://api.openai.com/v1/responses');
    expect(providerCalls[0].body.tools?.length).toBeGreaterThan(0);

    await vi.waitFor(() => expect(posthog.some((e) => e.event === '$ai_generation')).toBe(true));
    const gen = posthog.find((e) => e.event === '$ai_generation').properties;
    expect(gen).toMatchObject({
      $ai_model: 'gpt-4o', $ai_input_tokens: 100, $ai_output_tokens: 20, $ai_provider: 'openai', sfoc_provider: 'openai',
      sfoc_transport: 'provider:openai', sfoc_usage_source: 'provider', sfoc_feature: 'apex_log_ai_advisor',
      sfoc_model_configured: 'gpt-4o', sfoc_model_resolved: 'gpt-4o', sfoc_model_source: 'configured'
    });
    expect(res.aiMetrics).toMatchObject({ sfoc_total_tokens: 120, sfoc_transport: 'provider:openai', sfoc_model: 'gpt-4o', sfoc_provider: 'openai' });
  });

  it('does not write the provider model into the legacy logiSelectedByokModel', async () => {
    const { handleLogiAdvisorChat } = await setup();
    providerResponses.push(OPENAI_OK());
    await handleLogiAdvisorChat(chatMessage({ selectedModel: 'gpt-4o-mini' }));
    const { loadLogiUserSettings } = await import('../shared/logi/logiUserSettings.js');
    const settings = await loadLogiUserSettings();
    expect(settings.logiSelectedByokModel).toBeNull();
    expect(settings.logiSelectedModelByProvider).toEqual({ p1: 'gpt-4o-mini' });
    expect(providerCalls[0].body.model).toBe('gpt-4o-mini');
  });

  it('resolves the selected model from the active provider when the chat supplies no override', async () => {
    const { handleLogiAdvisorChat } = await setup();
    const { saveLogiUserSettings } = await import('../shared/logi/logiUserSettings.js');
    await saveLogiUserSettings({ logiSelectedModelByProvider: { p1: 'gpt-4o-mini' } });
    providerResponses.push(OPENAI_OK());
    expect((await handleLogiAdvisorChat(chatMessage())).ok).toBe(true);
    expect(providerCalls[0].body.model).toBe('gpt-4o-mini');
  });
});

describe('Gemini (tools:false): chat works WITHOUT tools and tells the UI', () => {
  it('calls the provider with no tools and returns toolsSupported:false', async () => {
    const { handleLogiAdvisorChat } = await setup({ provider: 'gemini' });
    providerResponses.push(sseResponse([{ event_type: 'step.delta', delta: { type: 'text', text: 'Hola' } }]));
    const res = await handleLogiAdvisorChat(chatMessage());
    expect(res).toMatchObject({ ok: true, content: 'Hola', toolsSupported: false, provider: 'gemini' });
    expect(providerCalls[0].body.tools).toBeUndefined();
    expect(res.aiMetrics.sfoc_tools_supported).toBe(false);
    expect(res.aiMetrics.sfoc_usage_source).toBe('missing');
  });
});

describe('failures: real reason, right source, real transport', () => {
  it('401 from the provider: reason + errorKey + logi_usage error with source "provider" and the full transport', async () => {
    const { handleLogiAdvisorChat } = await setup();
    providerResponses.push(json({ error: { message: 'Incorrect API key provided' } }, 401));
    const res = await handleLogiAdvisorChat(chatMessage());
    expect(res).toMatchObject({ ok: false, reason: 'LOGI_PROVIDER_HTTP_401', errorKey: 'logi.error.providerAuth' });
    expect(res.error).toContain('Incorrect API key');
    expect(providerCalls).toHaveLength(1); // a 401 is never retried

    await vi.waitFor(() => expect(errorEvents()).toHaveLength(1));
    expect(errorEvents()[0].properties).toMatchObject({
      sfoc_error_source: 'provider', sfoc_error_code: 'LOGI_PROVIDER_HTTP_401', sfoc_http_status: 401,
      sfoc_transport: 'provider:openai', sfoc_provider: 'openai', sfoc_retry_count: 0
    });
  });

  it('a transient 503 is retried (bounded) and the retry count is reported', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      const { handleLogiAdvisorChat } = await setup();
      providerResponses.push(json({ error: { message: 'Overloaded' } }, 503), OPENAI_OK());
      const pending = handleLogiAdvisorChat(chatMessage());
      await vi.advanceTimersByTimeAsync(5000);
      const res = await pending;
      expect(res.ok).toBe(true);
      expect(providerCalls).toHaveLength(2);
      expect(res.aiMetrics.sfoc_retry_count).toBe(1);
    } finally { vi.useRealTimers(); }
  });

  it('a provider billing 429 is NOT retried', async () => {
    const { handleLogiAdvisorChat } = await setup();
    providerResponses.push(json({ error: { message: 'You exceeded your current quota, please check your plan and billing details' } }, 429));
    const res = await handleLogiAdvisorChat(chatMessage());
    expect(providerCalls).toHaveLength(1);
    expect(res).toMatchObject({ ok: false, reason: 'LOGI_PROVIDER_HTTP_429', errorKey: 'logi.error.providerQuota' });
  });

  it('a missing provider fails with LOGI_PROVIDER_NOT_CONFIGURED (config source)', async () => {
    const { handleLogiAdvisorChat } = await setup();
    const { deleteLogiProviderSetting } = await import('../background/logi/logiProviderSettings.js');
    // delete directly in storage so the user setting still points at it
    await chrome.storage.local.set({ sfoc_logi_provider_settings: [] });
    void deleteLogiProviderSetting;
    const res = await handleLogiAdvisorChat(chatMessage());
    expect(res).toMatchObject({ ok: false, reason: 'LOGI_PROVIDER_NOT_CONFIGURED', errorKey: 'logi.error.providerNotConfigured' });
    await vi.waitFor(() => expect(errorEvents()).toHaveLength(1));
    expect(errorEvents()[0].properties.sfoc_error_source).toBe('config');
    expect(providerCalls).toHaveLength(0);
  });

  it('a REAL user cancel (handleLogiAdvisorCancel) is not retried and sends no error telemetry', async () => {
    const { handleLogiAdvisorChat, handleLogiAdvisorCancel } = await setup();
    // The provider "hangs" until the request signal aborts, exactly like a slow stream.
    providerResponses.push(() => new Promise(() => {}));
    const realFetch = globalThis.fetch;
    globalThis.fetch = vi.fn((url, init = {}) => {
      if (new URL(String(url)).origin === 'https://api.openai.com') {
        providerCalls.push({ url: String(url), body: {}, headers: init.headers });
        return new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        });
      }
      return realFetch(url, init);
    });
    const pending = handleLogiAdvisorChat(chatMessage({ requestId: 'cancel-me' }));
    await vi.waitFor(() => expect(providerCalls.length).toBe(1));
    expect(handleLogiAdvisorCancel({ requestId: 'cancel-me' })).toEqual({ ok: true });
    const res = await pending;
    expect(res).toMatchObject({ ok: false, reason: 'CANCELLED' });
    expect(providerCalls).toHaveLength(1); // a cancellation is never retried
    await new Promise((r) => setTimeout(r, 30));
    expect(errorEvents()).toHaveLength(0);
  });
});

describe('BYOK switched off remotely: no direct-provider traffic', () => {
  it('chat goes down the legacy (Free proxy) path instead of the saved provider', async () => {
    const { handleLogiAdvisorChat } = await setup({ byok: false });
    providerResponses.push(json({ error: 'nope' }, 500));
    await handleLogiAdvisorChat(chatMessage());
    // the saved provider's host was never contacted
    expect(providerCalls.some((c) => new URL(c.url).origin === 'https://api.openai.com')).toBe(false);
  });
});

describe('summarize uses the same resolution (models[0] fallback)', () => {
  it('a provider with no configured model still summarizes with its first catalog model', async () => {
    const { handleLogiAdvisorSummarize } = await setup();
    const { saveLogiProviderSetting } = await import('../background/logi/logiProviderSettings.js');
    await saveLogiProviderSetting({
      id: 'p1', provider: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-test-key-1234', authType: 'bearer',
      model: '', models: ['gpt-4o-mini', 'gpt-4o']
    });
    providerResponses.push(OPENAI_OK());
    const res = await handleLogiAdvisorSummarize({ orgId: 'o', logId: 'l', initialContext: { a: 1 }, lang: 'es' });
    expect(res).toMatchObject({ ok: true, provider: 'openai' });
    expect(providerCalls[0].body.model).toBe('gpt-4o-mini');
    expect(providerCalls[0].body.instructions).toContain('two to four short sentences');
    expect(providerCalls[0].body.tools.some((tool) => tool.name === 'highlight_log_lines')).toBe(false);
  });
});

describe('users outside the cohort', () => {
  it('chat and log summaries reject with LOGI_NOT_ENTITLED without a provider call or error event', async () => {
    const mod = await setup();
    // flip the proxy to denial
    const original = globalThis.fetch;
    globalThis.fetch = vi.fn(async (url, init) => {
      if (String(url).endsWith('/v1/advisor-config')) return json({ ok: false, error: 'flag_disabled' }, 403);
      return original(url, init);
    });
    const { resetLogiAdvisorCacheForTests } = await import('../shared/logi/logiAdvisorCache.js');
    const { resetLogiAdvisorBootstrapForTests } = await import('../shared/logi/logiAdvisorBootstrap.js');
    resetLogiAdvisorCacheForTests();
    resetLogiAdvisorBootstrapForTests();
    await chrome.storage.local.remove('sfocLogiAdvisorCache');
    await expect(mod.handleLogiAdvisorChat(chatMessage())).rejects.toMatchObject({ reason: 'LOGI_NOT_ENTITLED' });
    await expect(mod.handleLogiAdvisorSummarize({ logId: 'l' })).rejects.toMatchObject({ reason: 'LOGI_NOT_ENTITLED' });
    expect(providerCalls).toHaveLength(0);
    expect(errorEvents()).toHaveLength(0);
  });
});
