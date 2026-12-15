import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  assertLogiEntitlement: vi.fn(),
  createChatCompletion: vi.fn(),
  streamAiProviderCompletion: vi.fn(),
  captureLogiUsage: vi.fn(async () => true),
  captureAiGeneration: vi.fn(async () => undefined),
  getLogiProviderSettings: vi.fn(async () => []),
  loadLogiUserSettings: vi.fn(async () => ({})),
  checkLogiUsageLimits: vi.fn(async () => ({ ok: true })),
  recordLogiUsage: vi.fn(async () => ({}))
}));

vi.mock('../shared/logi/logiEntitlement.js', async (importOriginal) => ({
  ...(await importOriginal()),
  assertLogiEntitlement: mocks.assertLogiEntitlement
}));
vi.mock('../shared/aiTransport.js', async (importOriginal) => ({
  ...(await importOriginal()),
  createChatCompletion: mocks.createChatCompletion
}));
vi.mock('../shared/logi/aiProviderAdapters.js', async (importOriginal) => ({
  ...(await importOriginal()),
  streamAiProviderCompletion: mocks.streamAiProviderCompletion
}));
vi.mock('../background/logi/posthogLogiTelemetry.js', () => ({ captureLogiUsage: mocks.captureLogiUsage }));
vi.mock('../background/posthogAiTelemetry.js', () => ({ captureAiGeneration: mocks.captureAiGeneration }));
// Keep the real module (isLogiProviderConfigured, etc.); only the storage read is controlled by the test.
vi.mock('../background/logi/logiProviderSettings.js', async (importOriginal) => ({
  ...(await importOriginal()),
  getLogiProviderSettings: mocks.getLogiProviderSettings
}));
vi.mock('../shared/logi/logiUserSettings.js', async (importOriginal) => ({
  ...(await importOriginal()),
  loadLogiUserSettings: mocks.loadLogiUserSettings
}));
vi.mock('../background/logi/logiAdvisorUsage.js', () => ({
  checkLogiUsageLimits: mocks.checkLogiUsageLimits,
  recordLogiUsage: mocks.recordLogiUsage
}));
vi.mock('../shared/telemetryInstallId.js', () => ({ getOrCreateTelemetryInstallId: async () => 'install-1' }));

import { LogiEntitlementError } from '../shared/logi/logiEntitlement.js';
import { parseLogiAdvisorConfig } from '../shared/logi/apexLogAiAdvisorConfig.js';
import { buildBaseSystemPrompt, setLogiPromptsForTests } from '../shared/logi/logiPromptRegistry.js';
import { flushLogiRunActionTelemetry, handleLogiRunAction } from '../background/logi/logiRunAction.js';
import { saveLogiAccessPreset } from '../code/lib/logi/logiAccessSettings.js';
import { readLogiRecordAccess, setLogiRecordGrant } from '../code/lib/logi/logiRecordAccess.js';

const SURFACE = 'logi.test-tool';
const INSIGHT = { headline: 'All good', severity: 'ok', findings: [{ title: 'Fine', detail: 'Nothing to do' }], nextSteps: [] };

const prompt = (over = {}) => ({
  id: 'interpret',
  surfaceId: SURFACE,
  mode: 'insight',
  dataClass: 'metadata',
  promptVersion: 3,
  labelKey: 'logi.framework.health.interpret.label',
  descriptionKey: 'logi.framework.health.interpret.description',
  outputFormat: 'json',
  buildSystemPrompt: (ctx) => buildBaseSystemPrompt({ ...ctx, role: 'a tester' }),
  buildUserMessage: (context) => `CONTEXT ${JSON.stringify(context)}`,
  ...over
});

const baseConfig = (extra = {}) => parseLogiAdvisorConfig({
  enabled: true, showButton: true, transport: 'proxy', proxyUrl: 'https://proxy.example.test', personaName: 'Aria',
  modes: { free: { enabled: true, default: true }, byok: { enabled: true } }, ...extra
});

const completion = (over = {}) => ({
  content: JSON.stringify(INSIGHT),
  model: 'vendor/model-a',
  usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 },
  finish_reason: 'stop',
  latencyMs: 850,
  ...over
});

const run = (over = {}) => handleLogiRunAction({
  surfaceId: SURFACE, actionId: 'interpret', context: { limits: [{ name: 'Api', used: 90 }] }, orgId: '00Dorg1', ...over
});

const telemetryEvents = () => mocks.captureLogiUsage.mock.calls.map(([payload]) => payload);

beforeEach(() => {
  for (const fn of Object.values(mocks)) fn.mockClear();
  mocks.assertLogiEntitlement.mockResolvedValue(baseConfig());
  mocks.createChatCompletion.mockResolvedValue(completion());
  mocks.streamAiProviderCompletion.mockResolvedValue(completion({ model: 'gpt-x' }));
  mocks.getLogiProviderSettings.mockResolvedValue([]);
  mocks.loadLogiUserSettings.mockResolvedValue({ logiMode: 'free', logiLanguage: 'es', logiProviderId: '' });
  mocks.checkLogiUsageLimits.mockResolvedValue({ ok: true });
  setLogiPromptsForTests([
    prompt(),
    prompt({ id: 'draft', mode: 'assist', outputFormat: 'markdown' }),
    prompt({ id: 'rows', dataClass: 'record-data' })
  ]);
});

afterEach(() => setLogiPromptsForTests(null));

describe('logi:runAction happy path (free / proxy)', () => {
  it('returns the contract response with a parsed insight', async () => {
    const res = await run();
    expect(res).toMatchObject({
      ok: true, outputMode: 'json', provider: 'proxy', model: 'vendor/model-a',
      result: INSIGHT, usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 }
    });
    expect(mocks.createChatCompletion).toHaveBeenCalledTimes(1);
    expect(mocks.streamAiProviderCompletion).not.toHaveBeenCalled();
  });

  it('sends ONE system + user message, never tools, and replies in the Logi language', async () => {
    await run();
    const [, request] = mocks.createChatCompletion.mock.calls[0];
    expect(request.tools).toBeUndefined();
    expect(request.messages.map((m) => m.role)).toEqual(['system', 'user']);
    expect(request.messages[0].content).toContain('You are Aria');
    expect(request.messages[0].content).toContain('Spanish (Español) [code=es]');
    expect(request.messages[0].content).toContain('OUTPUT FORMAT (strict)');
    expect(request.messages[1].content).toContain('"used":90');
    expect(request.max_tokens).toBeGreaterThan(0);
  });

  it('counts usage only after a successful run', async () => {
    await run();
    expect(mocks.checkLogiUsageLimits).toHaveBeenCalledWith({ isNewChat: true });
    expect(mocks.recordLogiUsage).toHaveBeenCalledWith({ isNewChat: true, llmCalls: 1 });
    mocks.recordLogiUsage.mockClear();
    mocks.createChatCompletion.mockRejectedValueOnce(new Error('LOGI_OPENROUTER_HTTP_500: boom'));
    expect((await run()).ok).toBe(false);
    expect(mocks.recordLogiUsage).not.toHaveBeenCalled();
  });

  it('falls back to Markdown when the model does not return the JSON insight', async () => {
    mocks.createChatCompletion.mockResolvedValueOnce(completion({ content: '## Result\nLooks fine' }));
    const res = await run();
    expect(res).toMatchObject({ ok: true, outputMode: 'fallback', result: { markdown: '## Result\nLooks fine' } });
    await flushLogiRunActionTelemetry();
    expect(telemetryEvents().find((e) => e.action === 'insight_run').sfoc_output_mode).toBe('fallback');
  });

  it('keeps markdown actions as markdown', async () => {
    mocks.createChatCompletion.mockResolvedValueOnce(completion({ content: 'SELECT Id FROM Account' }));
    const res = await run({ actionId: 'draft' });
    expect(res).toMatchObject({ ok: true, outputMode: 'markdown', result: { markdown: 'SELECT Id FROM Account' } });
  });

  it('reports an empty answer as an error without charging usage', async () => {
    mocks.createChatCompletion.mockResolvedValueOnce(completion({ content: '   ' }));
    expect(await run()).toEqual({ ok: false, reason: 'LOGI_EMPTY_RESPONSE' });
    expect(mocks.recordLogiUsage).not.toHaveBeenCalled();
  });
});

describe('logi:runAction gating (fail closed, nothing leaves)', () => {
  it('stops without entitlement: no provider call, no telemetry', async () => {
    mocks.assertLogiEntitlement.mockRejectedValueOnce(new LogiEntitlementError());
    expect(await run()).toEqual({ ok: false, reason: 'LOGI_NOT_ENTITLED' });
    await flushLogiRunActionTelemetry();
    expect(mocks.createChatCompletion).not.toHaveBeenCalled();
    expect(mocks.streamAiProviderCompletion).not.toHaveBeenCalled();
    expect(mocks.captureLogiUsage).not.toHaveBeenCalled();
    expect(mocks.captureAiGeneration).not.toHaveBeenCalled();
  });

  it('honours the remote per-surface flag (surfaces.<id>.enabled = false)', async () => {
    mocks.assertLogiEntitlement.mockResolvedValueOnce({ ...baseConfig(), surfaces: { [SURFACE]: { enabled: false } } });
    expect(await run()).toEqual({ ok: false, reason: 'LOGI_SURFACE_DISABLED' });
    expect(mocks.createChatCompletion).not.toHaveBeenCalled();
    await flushLogiRunActionTelemetry();
    expect(telemetryEvents()[0]).toMatchObject({ action: 'error', sfoc_surface: SURFACE, sfoc_error_source: 'config' });
  });

  it('keeps other surfaces working when one is disabled', async () => {
    mocks.assertLogiEntitlement.mockResolvedValueOnce({ ...baseConfig(), surfaces: { 'logi.other': { enabled: false } } });
    expect((await run()).ok).toBe(true);
  });

  it.each([
    ['unknown action', { actionId: 'does_not_exist' }, 'LOGI_ACTION_UNKNOWN'],
    ['unknown surface', { surfaceId: 'logi.nope' }, 'LOGI_ACTION_UNKNOWN'],
    ['missing ids', { surfaceId: '', actionId: '' }, 'LOGI_ACTION_UNKNOWN'],
    ['unsafe ids', { surfaceId: 'logi.x"; DROP', actionId: 'a b' }, 'LOGI_ACTION_UNKNOWN'],
    ['empty context', { context: {} }, 'LOGI_NO_CONTEXT'],
    ['null context', { context: null }, 'LOGI_NO_CONTEXT']
  ])('rejects %s', async (_name, over, reason) => {
    expect(await run(over)).toEqual({ ok: false, reason });
    expect(mocks.createChatCompletion).not.toHaveBeenCalled();
  });

  it('stops at the usage limit and emits limit_reached', async () => {
    mocks.checkLogiUsageLimits.mockResolvedValueOnce({ ok: false, reason: 'MAX_CHATS_DAY' });
    expect(await run()).toEqual({ ok: false, reason: 'MAX_CHATS_DAY' });
    await flushLogiRunActionTelemetry();
    expect(mocks.createChatCompletion).not.toHaveBeenCalled();
    expect(telemetryEvents()[0]).toMatchObject({
      action: 'limit_reached', sfoc_limit_reason: 'MAX_CHATS_DAY', sfoc_error_source: 'limit', sfoc_surface: SURFACE
    });
  });

  it('never throws: unexpected failures become { ok:false, reason }', async () => {
    mocks.loadLogiUserSettings.mockRejectedValueOnce(new Error('storage exploded'));
    const res = await run();
    expect(res.ok).toBe(false);
    expect(typeof res.reason).toBe('string');
  });
});

describe('logi:runAction record-data rule', () => {
  const rows = Array.from({ length: 120 }, (_, i) => ({ Id: `001${i}`, Name: `Acme ${i}`, Email: `p${i}@corp.com`, Phone: '+34 612 345 678' }));
  const sentUserMessage = () => mocks.createChatCompletion.mock.calls[0][1].messages[1].content;

  it('does not send rows without confirmedRecordData', async () => {
    const res = await run({ actionId: 'rows', context: { query: 'SELECT Id FROM Account', rows } });
    expect(res.ok).toBe(true);
    expect(res.meta).toMatchObject({ droppedRecordData: true });
    const sent = sentUserMessage();
    expect(sent).not.toContain('Acme 5');
    expect(sent).not.toContain('corp.com');
    expect(sent).toContain('"count":120');
    expect(sent).toContain('SELECT Id FROM Account');
  });

  it('only a literal true confirms; truthy strings do not', async () => {
    await run({ actionId: 'rows', context: { rows }, confirmedRecordData: 'true' });
    expect(sentUserMessage()).not.toContain('Acme 5');
  });

  it('with confirmation sends at most 50 masked rows', async () => {
    await saveLogiAccessPreset({ orgId: '00Dorg1', preset: 'confirm' });
    const scope = { sessionKey: 'action-preview', surfaceId: SURFACE, orgIds: ['00Dorg1'] };
    const { key } = await readLogiRecordAccess(scope);
    const recordShare = await setLogiRecordGrant(scope, key, true);
    expect(recordShare).toBeTruthy();
    const res = await run({ actionId: 'rows', context: { rows }, requestId: scope.sessionKey, recordShare });
    expect(res.meta.droppedRecordData).toBe(false);
    const sent = sentUserMessage();
    expect(sent).toContain('Acme 49');
    expect(sent).not.toContain('Acme 50"');
    expect(sent).not.toContain('corp.com');
    expect(sent).not.toContain('612 345 678');
    expect(sent).toContain('[email]');
  });

  it('ignores confirmedRecordData for metadata actions (rows are never exempt from the budget)', async () => {
    const res = await run({ context: { limits: [{ name: 'x' }] }, confirmedRecordData: true });
    expect(res.ok).toBe(true);
    expect(res.meta.droppedRecordData).toBe(false);
  });

  it('redacts secrets from the context before they reach the model', async () => {
    await run({ context: { note: 'sid=00D000000000000!AQEAQsecret', authorization: 'Bearer top-secret' } });
    const request = mocks.createChatCompletion.mock.calls[0][1];
    const wire = JSON.stringify(request);
    expect(wire).not.toContain('AQEAQsecret');
    expect(wire).not.toContain('top-secret');
  });
});

describe('logi:runAction provider selection', () => {
  const provider = { id: 'p1', provider: 'anthropic', name: 'Claude', baseUrl: 'https://api.anthropic.com/v1', apiKey: 'sk-ant-xxxxxxxxxxxxxxxx', model: 'claude-x', models: ['claude-x'], authType: 'x-api-key' };

  it('uses the saved direct provider when BYOK is enabled remotely and selected', async () => {
    mocks.loadLogiUserSettings.mockResolvedValue({ logiMode: 'byok', logiLanguage: 'en', logiProviderId: 'p1' });
    mocks.getLogiProviderSettings.mockResolvedValue([provider]);
    const res = await run();
    expect(res).toMatchObject({ ok: true, provider: 'anthropic', model: 'gpt-x' });
    expect(mocks.streamAiProviderCompletion).toHaveBeenCalledTimes(1);
    const [name, cfg, request] = mocks.streamAiProviderCompletion.mock.calls[0];
    expect(name).toBe('anthropic');
    expect(cfg.id).toBe('p1');
    expect(request.model).toBe('claude-x');
    expect(request.tools).toBeUndefined();
    expect(mocks.createChatCompletion).not.toHaveBeenCalled();
  });

  it('does NOT use a saved provider when the remote flag turned BYOK off (no bypass)', async () => {
    mocks.assertLogiEntitlement.mockResolvedValue(baseConfig({ modes: { free: { enabled: true, default: true }, byok: { enabled: false } } }));
    mocks.loadLogiUserSettings.mockResolvedValue({ logiMode: 'byok', logiProviderId: 'p1' });
    mocks.getLogiProviderSettings.mockResolvedValue([provider]);
    await run();
    expect(mocks.streamAiProviderCompletion).not.toHaveBeenCalled();
    expect(mocks.createChatCompletion).toHaveBeenCalledTimes(1);
  });

  it('fails clearly when the selected provider no longer exists or has no model', async () => {
    mocks.loadLogiUserSettings.mockResolvedValue({ logiMode: 'byok', logiProviderId: 'gone' });
    mocks.getLogiProviderSettings.mockResolvedValue([provider]);
    expect(await run()).toEqual({ ok: false, reason: 'LOGI_PROVIDER_NOT_CONFIGURED' });
    mocks.loadLogiUserSettings.mockResolvedValue({ logiMode: 'byok', logiProviderId: 'p1' });
    mocks.getLogiProviderSettings.mockResolvedValue([{ ...provider, model: '', models: [] }]);
    expect(await run()).toEqual({ ok: false, reason: 'LOGI_PROVIDER_MODEL_REQUIRED' });
    expect(mocks.streamAiProviderCompletion).not.toHaveBeenCalled();
  });

  it('normalises provider usage shapes (input/output tokens) into the canonical keys', async () => {
    mocks.loadLogiUserSettings.mockResolvedValue({ logiMode: 'byok', logiProviderId: 'p1' });
    mocks.getLogiProviderSettings.mockResolvedValue([provider]);
    mocks.streamAiProviderCompletion.mockResolvedValueOnce(completion({ usage: { input_tokens: 40, output_tokens: 10 } }));
    const res = await run();
    expect(res.usage).toMatchObject({ prompt_tokens: 40, completion_tokens: 10, total_tokens: 50 });
  });
});

describe('logi:runAction telemetry (additive, content free)', () => {
  it('emits logi_usage insight_run with surface, action, prompt version, output mode, provider, model, tokens and latency', async () => {
    await run();
    await flushLogiRunActionTelemetry();
    const events = telemetryEvents();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      action: 'insight_run',
      sfoc_surface: SURFACE,
      sfoc_action_id: 'interpret',
      sfoc_prompt_version: 3,
      sfoc_output_mode: 'json',
      sfoc_provider: 'proxy',
      sfoc_model: 'vendor/model-a',
      sfoc_latency_ms: 850,
      sfoc_prompt_tokens: 100,
      sfoc_completion_tokens: 20,
      sfoc_total_tokens: 120,
      sfoc_transport: 'proxy',
      sfoc_data_class: 'metadata',
      // Reports the model capability (core registry); the one-shot call itself never sends tools.
      sfoc_tools_supported: true
    });
    expect(typeof events[0].sfoc_session_key).toBe('string');
    expect(events[0].sfoc_session_key).not.toContain(SURFACE);
  });

  it('reports a model without tool support (gemini) as sfoc_tools_supported=false and still never sends tools', async () => {
    mocks.loadLogiUserSettings.mockResolvedValue({ logiMode: 'byok', logiProviderId: 'g1' });
    mocks.getLogiProviderSettings.mockResolvedValue([{ id: 'g1', provider: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', apiKey: 'k', model: 'gemini-2.5-flash', models: ['gemini-2.5-flash'], authType: 'api-key' }]);
    mocks.streamAiProviderCompletion.mockResolvedValueOnce(completion({ model: 'gemini-2.5-flash' }));
    await run();
    await flushLogiRunActionTelemetry();
    expect(telemetryEvents()[0]).toMatchObject({ action: 'insight_run', sfoc_provider: 'gemini', sfoc_tools_supported: false });
    expect(mocks.streamAiProviderCompletion.mock.calls[0][2].tools).toBeUndefined();
  });

  it('uses assist_run for assist actions and never reuses chat_turn or summarize', async () => {
    await run({ actionId: 'draft' });
    await run();
    await flushLogiRunActionTelemetry();
    const actions = telemetryEvents().map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(['assist_run', 'insight_run']));
    expect(actions).not.toContain('chat_turn');
    expect(actions).not.toContain('summarize');
  });

  it('emits $ai_generation with the surface context and the full provider transport', async () => {
    mocks.loadLogiUserSettings.mockResolvedValue({ logiMode: 'byok', logiProviderId: 'p1' });
    mocks.getLogiProviderSettings.mockResolvedValue([{ id: 'p1', provider: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', apiKey: 'k', model: 'm1', models: ['m1'], authType: 'bearer' }]);
    await run();
    await flushLogiRunActionTelemetry();
    expect(mocks.captureAiGeneration).toHaveBeenCalledTimes(1);
    const args = mocks.captureAiGeneration.mock.calls[0][0];
    expect(args).toMatchObject({
      latencyMs: 850, usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 },
      logId: `surface:${SURFACE}`, transport: 'provider:openrouter'
    });
    expect(args.extraProps).toMatchObject({ sfoc_surface: SURFACE, sfoc_action_id: 'interpret', sfoc_prompt_version: 3, sfoc_output_mode: 'json', sfoc_provider: 'openrouter' });
  });

  it('flags missing provider usage instead of inventing numbers', async () => {
    mocks.createChatCompletion.mockResolvedValueOnce(completion({ usage: undefined }));
    await run();
    await flushLogiRunActionTelemetry();
    const event = telemetryEvents()[0];
    expect(event.sfoc_usage_source).toBe('missing');
    expect(event.sfoc_total_tokens).toBeUndefined();
  });

  it('emits logi_usage error with sfoc_surface and a classified source on provider failure', async () => {
    mocks.loadLogiUserSettings.mockResolvedValue({ logiMode: 'byok', logiProviderId: 'p1' });
    mocks.getLogiProviderSettings.mockResolvedValue([{ id: 'p1', provider: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: 'k', model: 'm1', models: ['m1'], authType: 'bearer' }]);
    mocks.streamAiProviderCompletion.mockRejectedValueOnce(Object.assign(new Error('LOGI_PROVIDER_HTTP_429: rate limit'), { status: 429 }));
    const res = await run();
    expect(res).toEqual({ ok: false, reason: 'LOGI_PROVIDER_HTTP_429' });
    await flushLogiRunActionTelemetry();
    const events = telemetryEvents();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      action: 'error', sfoc_surface: SURFACE, sfoc_action_id: 'interpret', sfoc_prompt_version: 3,
      sfoc_error_source: 'provider', sfoc_http_status: 429, sfoc_provider: 'openai', sfoc_transport: 'provider:openai'
    });
    expect(mocks.captureAiGeneration).not.toHaveBeenCalled();
  });

  it('does not emit error telemetry for user cancellations', async () => {
    const abort = Object.assign(new Error('The operation was aborted'), { name: 'AbortError' });
    mocks.createChatCompletion.mockRejectedValueOnce(abort);
    const res = await run();
    expect(res).toEqual({ ok: false, reason: 'CANCELLED' });
    await flushLogiRunActionTelemetry();
    expect(mocks.captureLogiUsage).not.toHaveBeenCalled();
  });

  it('NEVER puts prompt, context or answer text in any telemetry payload', async () => {
    const secretContext = 'ZZ-CONTEXT-CANARY-7731 SELECT Id FROM Account WHERE Name = \'Canary\'';
    mocks.createChatCompletion.mockResolvedValue(completion({
      content: JSON.stringify({ ...INSIGHT, headline: 'ZZ-ANSWER-CANARY-9954' })
    }));
    await run({ context: { query: secretContext, rows: [{ Name: 'ZZ-ROW-CANARY-1122', Email: 'a@b.co' }] }, actionId: 'rows', confirmedRecordData: true });
    mocks.createChatCompletion.mockRejectedValueOnce(new Error(`LOGI_PROVIDER_HTTP_400: ${'x'.repeat(10)}`));
    await run({ context: { query: secretContext } });
    await flushLogiRunActionTelemetry();
    const everything = JSON.stringify([
      mocks.captureLogiUsage.mock.calls,
      mocks.captureAiGeneration.mock.calls.map(([args]) => ({ ...args, result: { ...args.result } }))
    ]);
    expect(everything).not.toContain('CANARY');
    expect(everything).not.toContain('SELECT Id');
    expect(everything).not.toContain('a@b.co');
    // The completion handed to the telemetry helpers carries no answer text either.
    const result = mocks.captureAiGeneration.mock.calls[0][0].result;
    expect(result.content).toBeUndefined();
  });

  it('survives a failing telemetry backend without failing the action', async () => {
    mocks.captureLogiUsage.mockRejectedValueOnce(new Error('posthog down'));
    mocks.captureAiGeneration.mockRejectedValueOnce(new Error('posthog down'));
    const res = await run();
    await flushLogiRunActionTelemetry();
    expect(res.ok).toBe(true);
  });
});
