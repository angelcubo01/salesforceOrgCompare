import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import './setup.js';
import { reduceProviderStream, finalizeToolCalls } from '../shared/logi/aiProviderStream.js';
import {
  buildLogiActionTelemetry,
  buildLogiAiMetrics,
  buildLogiErrorMetrics,
  buildLogiGenerationExtraProps,
  resolveLogiProviderLabel,
  sanitizeLogiTelemetryProps
} from '../shared/logi/logiAiMetrics.js';
import { sanitizeLogiTelemetryProps as sanitizeDirect } from '../shared/logi/logiTelemetrySanitize.js';

const root = join(import.meta.dirname, '..');

function sse(events) {
  return events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('') + 'data: [DONE]\n\n';
}

/**
 * One recorded-shape stream per provider (text + usage + finish). Run through the REAL reducer,
 * exactly like streamAiProviderCompletion does, to build the completion result.
 */
const FIXTURES = {
  openai: {
    transport: 'provider:openai', model: 'gpt-4o',
    stream: [
      { type: 'response.output_text.delta', delta: 'Hola' },
      { type: 'response.completed', response: { usage: { input_tokens: 120, output_tokens: 30, total_tokens: 150 } } }
    ],
    expect: { prompt: 120, completion: 30, total: 150, finish: 'stop' }
  },
  anthropic: {
    transport: 'provider:anthropic', model: 'claude-sonnet-4-20250514',
    stream: [
      { type: 'message_start', message: { usage: { input_tokens: 472, output_tokens: 2 } } },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hola' } },
      { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 89 } }
    ],
    // Anthropic never reports total_tokens: it must be DERIVED.
    expect: { prompt: 472, completion: 89, total: 561, finish: 'end_turn' }
  },
  openrouter: {
    transport: 'provider:openrouter', model: 'openai/gpt-4o-mini',
    stream: [
      { choices: [{ delta: { content: 'Hola' } }] },
      { choices: [{ delta: {}, finish_reason: 'stop' }] },
      { choices: [], usage: { prompt_tokens: 50, completion_tokens: 7, total_tokens: 57 } }
    ],
    expect: { prompt: 50, completion: 7, total: 57, finish: 'stop' }
  },
  'openai-compatible': {
    transport: 'provider:openai-compatible', model: 'llama3.1',
    stream: [
      { choices: [{ delta: { content: 'Hola' } }] },
      { choices: [{ delta: {}, finish_reason: 'stop' }] },
      { choices: [], usage: { prompt_tokens: 10, completion_tokens: 4 } }
    ],
    expect: { prompt: 10, completion: 4, total: 14, finish: 'stop' }
  },
  gemini: {
    transport: 'provider:gemini', model: 'gemini-2.5-flash',
    stream: [
      { event_type: 'step.delta', delta: { type: 'text', text: 'Hola' } },
      { usage: { prompt_tokens: 30, completion_tokens: 6 } }
    ],
    expect: { prompt: 30, completion: 6, total: 36, finish: undefined }
  }
};

/** Mirrors the shape returned by streamAiProviderCompletion. */
function resultFrom(provider, fixture) {
  const acc = reduceProviderStream(provider, sse(fixture.stream));
  const calls = finalizeToolCalls(acc);
  const hasUsage = Object.keys(acc.usage).length > 0;
  return {
    content: acc.content, model: fixture.model, provider,
    usage: hasUsage ? acc.usage : undefined, usageSource: hasUsage ? 'provider' : 'missing',
    tool_calls: calls.length ? calls : undefined, finish_reason: acc.finishReason, latencyMs: 1234
  };
}

describe('telemetry contract: every provider reports model, latency, FULL transport, tokens, finish_reason', () => {
  for (const [provider, fx] of Object.entries(FIXTURES)) {
    it(`${provider}`, () => {
      const result = resultFrom(provider, fx);
      const m = buildLogiAiMetrics(result, { model: 'cfg' }, {
        iteration: 1, actualTransport: fx.transport, provider, sessionKey: 's', logId: '07L', retryCount: 0, toolsSupported: true
      });
      expect(m.sfoc_model).toBe(fx.model);
      expect(m.sfoc_latency_ms).toBe(1234);
      // Full transport label: used to be truncated to 16 chars ("provider:anthrop").
      expect(m.sfoc_transport).toBe(fx.transport);
      expect(m.sfoc_prompt_tokens).toBe(fx.expect.prompt);
      expect(m.sfoc_completion_tokens).toBe(fx.expect.completion);
      expect(m.sfoc_total_tokens).toBe(fx.expect.total);
      expect(m.sfoc_usage_source).toBe('provider');
      if (fx.expect.finish) expect(m.sfoc_finish_reason).toBe(fx.expect.finish);
      expect(m.sfoc_provider).toBe(provider);
      expect(m.sfoc_cost_source).toMatch(/^(table|unknown|provider)$/);
      expect(m.sfoc_tools_supported).toBe(true);
      expect(m.sfoc_retry_count).toBe(0);
    });
  }

  it('a model that reports no usage is marked missing, with no invented numbers', () => {
    const m = buildLogiAiMetrics(
      { model: 'llama3', latencyMs: 5, content: 'x' }, {}, { actualTransport: 'provider:openai-compatible' }
    );
    expect(m.sfoc_usage_source).toBe('missing');
    expect(m).not.toHaveProperty('sfoc_prompt_tokens');
    expect(m).not.toHaveProperty('sfoc_total_tokens');
    expect(m).not.toHaveProperty('sfoc_total_cost_usd');
    expect(m.sfoc_cost_source).toBe('unknown');
  });

  it('cost: table estimate for a known native model, unknown otherwise', () => {
    const known = buildLogiAiMetrics(resultFrom('openai', FIXTURES.openai), {}, { actualTransport: 'provider:openai' });
    expect(known.sfoc_cost_source).toBe('table');
    expect(known.sfoc_total_cost_usd).toBeGreaterThan(0);
    const unknown = buildLogiAiMetrics(
      { ...resultFrom('openai-compatible', FIXTURES['openai-compatible']) }, {}, { actualTransport: 'provider:openai-compatible' }
    );
    expect(unknown.sfoc_cost_source).toBe('unknown');
    expect(unknown).not.toHaveProperty('sfoc_total_cost_usd');
  });

  it('legacy OpenRouter / Free-proxy results keep working (cost from the provider)', () => {
    const m = buildLogiAiMetrics(
      { model: 'x/y', latencyMs: 9, usage: { prompt_tokens: 3, completion_tokens: 4, total_tokens: 7 }, cost: 0.001, finish_reason: 'stop' },
      { transport: 'proxy', proxyUrl: 'https://p' }, { actualTransport: 'proxy' }
    );
    expect(m).toMatchObject({ sfoc_transport: 'proxy', sfoc_total_tokens: 7, sfoc_total_cost_usd: 0.001, sfoc_cost_source: 'provider', sfoc_provider: 'proxy' });
    expect(resolveLogiProviderLabel({ transport: 'byok' })).toBe('openrouter');
  });
});

describe('error metrics carry the right source and the real transport', () => {
  it('provider errors are labelled "provider" with the real transport (not "network")', () => {
    const m = buildLogiErrorMetrics(new Error('LOGI_PROVIDER_HTTP_401: invalid x-api-key'), {
      transport: 'provider:anthropic', modelConfigured: 'claude-x', retryCount: 2, toolsSupported: true
    });
    expect(m.sfoc_error_source).toBe('provider');
    expect(m.sfoc_error_code).toBe('LOGI_PROVIDER_HTTP_401');
    expect(m.sfoc_http_status).toBe(401);
    expect(m.sfoc_transport).toBe('provider:anthropic');
    expect(m.sfoc_provider).toBe('anthropic');
    expect(m.sfoc_retry_count).toBe(2);
  });

  it('keeps the legacy sources for proxy / network / limit / config / bootstrap', () => {
    expect(buildLogiErrorMetrics(new Error('LOGI_PROXY_HTTP_503: x'), { transport: 'proxy' }).sfoc_error_source).toBe('proxy');
    expect(buildLogiErrorMetrics(new Error('LOGI_TIMEOUT')).sfoc_error_source).toBe('network');
    expect(buildLogiErrorMetrics(new Error('LOGI_NETWORK: x')).sfoc_error_source).toBe('network');
    expect(buildLogiErrorMetrics(null, { reason: 'MAX_CHATS_DAY' }).sfoc_error_source).toBe('limit');
    expect(buildLogiErrorMetrics(null, { reason: 'TELEMETRY_REQUIRED' }).sfoc_error_source).toBe('config');
    expect(buildLogiErrorMetrics(null, { reason: 'BOOTSTRAP_FAILED' }).sfoc_error_source).toBe('bootstrap');
    expect(buildLogiErrorMetrics(new Error('LOGI_NOT_ENTITLED')).sfoc_error_source).toBe('entitlement');
    expect(buildLogiErrorMetrics(new Error('LOGI_PROVIDER_NOT_CONFIGURED')).sfoc_error_source).toBe('config');
    // unclassified failures still bucket as 'network' like before (no dashboard shift)
    expect(buildLogiErrorMetrics(new Error('???')).sfoc_error_source).toBe('network');
  });

  it('transport is not truncated to 16 characters on errors either', () => {
    const m = buildLogiErrorMetrics(new Error('LOGI_PROVIDER_HTTP_500'), { transport: 'provider:openai-compatible' });
    expect(m.sfoc_transport).toBe('provider:openai-compatible');
  });
});

describe('dashboard compatibility: properties used by the 8 existing insights still exist', () => {
  const script = readFileSync(join(root, 'scripts', 'createPosthogLogiDashboard.mjs'), 'utf8');
  const result = resultFrom('anthropic', FIXTURES.anthropic);
  const chat = buildLogiAiMetrics(result, {}, { actualTransport: 'provider:anthropic' });
  const err = buildLogiErrorMetrics(new Error('LOGI_PROVIDER_HTTP_500: x'), { transport: 'provider:anthropic' });

  it('the script still queries what this test guards (drift detector)', () => {
    for (const needle of ['logi_usage', '$ai_generation', 'chat_turn', 'summarize', "'error'", 'sfoc_model', 'sfoc_total_tokens', 'sfoc_error_source', 'sfoc_error_code', '$ai_model']) {
      expect(script, needle).toContain(needle);
    }
  });

  it('chat_turn / summarize carry sfoc_model and sfoc_total_tokens (numeric) for EVERY provider', () => {
    for (const [provider, fx] of Object.entries(FIXTURES)) {
      const m = buildLogiAiMetrics(resultFrom(provider, fx), {}, { actualTransport: fx.transport });
      expect(typeof m.sfoc_model).toBe('string');
      expect(m.sfoc_model).toBeTruthy();
      expect(typeof m.sfoc_total_tokens).toBe('number');
    }
    expect(chat).toHaveProperty('sfoc_model');
    expect(chat).toHaveProperty('sfoc_total_tokens');
  });

  it('action=error carries sfoc_error_source and sfoc_error_code', () => {
    expect(err.sfoc_error_source).toBeTruthy();
    expect(err.sfoc_error_code).toBeTruthy();
  });
});

describe('$ai_generation and logi_usage senders (no network)', () => {
  /** @type {Array<{ event: string, properties: Record<string, any> }>} */
  let sent;
  let originalFetch;

  beforeEach(async () => {
    vi.resetModules();
    sent = [];
    originalFetch = globalThis.fetch;
    await chrome.storage.local.set({ soc_extension_config: { telemetryEnabled: true } });
    vi.doMock('../shared/telemetryConfig.js', () => ({
      POSTHOG_API_KEY: 'phc_test_key_for_unit_tests', POSTHOG_HOST: 'https://eu.i.posthog.com', POSTHOG_DEBUG: false, POSTHOG_CSAT_SURVEY_ID: ''
    }));
    vi.doMock('../shared/posthogConfigured.js', () => ({ isPosthogApiConfigured: () => true, isPosthogCsatConfigured: () => false }));
    globalThis.fetch = async (url, opts) => {
      const body = JSON.parse(String(opts?.body || '{}'));
      sent.push({ event: body.event, properties: body.properties });
      return new Response(JSON.stringify({ status: 'Ok' }), { status: 200 });
    };
  });
  afterEach(() => { globalThis.fetch = originalFetch; vi.doUnmock('../shared/telemetryConfig.js'); vi.doUnmock('../shared/posthogConfigured.js'); });

  for (const [provider, fx] of Object.entries(FIXTURES)) {
    it(`captureAiGeneration emits tokens, provider and the full transport for ${provider}`, async () => {
      const { captureAiGeneration } = await import('../background/posthogAiTelemetry.js');
      const result = resultFrom(provider, fx);
      await captureAiGeneration({
        model: result.model, latencyMs: result.latencyMs, usage: result.usage, logId: '07L', iteration: 1,
        result, config: { model: 'cfg' }, transport: fx.transport, provider,
        context: { toolsSupported: true, retryCount: 1 }
      });
      const ev = sent.find((e) => e.event === '$ai_generation');
      expect(ev, 'a $ai_generation event').toBeTruthy();
      const p = ev.properties;
      expect(p.$ai_model).toBe(fx.model);
      expect(p.$ai_input_tokens).toBe(fx.expect.prompt);
      expect(p.$ai_output_tokens).toBe(fx.expect.completion);
      expect(p.$ai_latency).toBeCloseTo(1.234, 3);
      expect(p.sfoc_transport).toBe(fx.transport);
      expect(p.$ai_provider).toBe(provider);
      expect(p.sfoc_provider).toBe(provider);
      expect(p.sfoc_feature).toBe('apex_log_ai_advisor');
      expect(p.sfoc_usage_source).toBe('provider');
      expect(p.sfoc_cost_source).toMatch(/^(table|unknown|provider)$/);
      expect(p.sfoc_tools_supported).toBe(true);
      expect(p.sfoc_retry_count).toBe(1);
    });
  }

  it('forwards extraProps additively, drops content-bearing keys and never overrides base keys', async () => {
    const { captureAiGeneration } = await import('../background/posthogAiTelemetry.js');
    await captureAiGeneration({
      model: 'gpt-4o', latencyMs: 100, logId: 'surface:logi.x', iteration: 0,
      result: { model: 'gpt-4o', latencyMs: 100, usage: { prompt_tokens: 1, completion_tokens: 2 } }, config: {},
      transport: 'provider:openai', provider: 'openai',
      extraProps: {
        sfoc_surface: 'logi.query-explorer', sfoc_action_id: 'explain_error', sfoc_prompt_version: 3, sfoc_output_mode: 'json',
        $ai_model: 'HACKED', sfoc_feature: 'HACKED',
        content: 'SELECT secret FROM Account', sfoc_soql: 'SELECT Id FROM Contact', $ai_input: 'prompt',
        sfoc_note: 'multi\nline user text'
      }
    });
    const p = sent.find((e) => e.event === '$ai_generation').properties;
    expect(p).toMatchObject({ sfoc_surface: 'logi.query-explorer', sfoc_action_id: 'explain_error', sfoc_prompt_version: 3, sfoc_output_mode: 'json' });
    expect(p.$ai_model).toBe('gpt-4o');
    expect(p.sfoc_feature).toBe('apex_log_ai_advisor');
    for (const forbidden of ['content', 'sfoc_soql', '$ai_input', 'sfoc_note']) expect(p).not.toHaveProperty(forbidden);
  });

  it('logi_usage insight_run / assist_run keep working and update person props', async () => {
    const { captureLogiUsage } = await import('../background/logi/posthogLogiTelemetry.js');
    await captureLogiUsage({ action: 'insight_run', sfoc_model: 'gpt-4o', sfoc_surface: 'logi.health-monitor', sfoc_provider: 'openai' });
    const ev = sent.find((e) => e.event === 'logi_usage');
    expect(ev.properties.action).toBe('insight_run');
    expect(ev.properties.$set.sfoc_ai_last_model).toBe('gpt-4o');
  });

  it('logi_usage drops content even if a caller passes it', async () => {
    const { captureLogiUsage } = await import('../background/logi/posthogLogiTelemetry.js');
    await captureLogiUsage({
      action: 'chat_turn', sfoc_model: 'm', content: 'secret answer', messages: [{ role: 'user', content: 'q' }],
      sfoc_context: 'rows', sfoc_prompt: 'p', queryText: 'SELECT 1'
    });
    const props = sent.find((e) => e.event === 'logi_usage').properties;
    for (const k of ['content', 'messages', 'sfoc_context', 'sfoc_prompt', 'queryText']) expect(props).not.toHaveProperty(k);
    expect(props.sfoc_model).toBe('m');
  });
});

describe('buildLogiActionTelemetry (insight_run / assist_run)', () => {
  const result = resultFrom('anthropic', FIXTURES.anthropic);

  it('builds the additive props for an action', () => {
    const props = buildLogiActionTelemetry({
      surfaceId: 'logi.query-explorer', actionId: 'explain_soql_error', promptVersion: 2, outputMode: 'fallback',
      provider: 'anthropic', model: 'claude-sonnet-4-20250514', result
    });
    expect(props).toMatchObject({
      sfoc_surface: 'logi.query-explorer', sfoc_action_id: 'explain_soql_error', sfoc_prompt_version: 2,
      sfoc_output_mode: 'fallback', sfoc_provider: 'anthropic', sfoc_transport: 'provider:anthropic',
      sfoc_model: 'claude-sonnet-4-20250514', sfoc_total_tokens: 561, sfoc_tools_supported: false, sfoc_usage_source: 'provider'
    });
    expect(props.sfoc_latency_ms).toBe(1234);
  });

  it('works for the Free proxy and legacy OpenRouter labels', () => {
    const proxy = buildLogiActionTelemetry({ surfaceId: 's', actionId: 'a', provider: 'proxy', model: 'm', result: { latencyMs: 1 } });
    expect(proxy).toMatchObject({ sfoc_transport: 'proxy', sfoc_provider: 'proxy' });
    const legacy = buildLogiActionTelemetry({ surfaceId: 's', actionId: 'a', provider: 'openrouter', model: 'm', result: { latencyMs: 1 } });
    expect(legacy).toMatchObject({ sfoc_transport: 'byok', sfoc_provider: 'openrouter' });
    // the longest direct label still fits (no 16-char truncation)
    const compat = buildLogiActionTelemetry({ surfaceId: 's', actionId: 'a', provider: 'openai-compatible', model: 'm', result: { latencyMs: 1 } });
    expect(compat.sfoc_transport).toBe('provider:openai-compatible');
  });

  it('never emits content, even when the result carries it', () => {
    const props = buildLogiActionTelemetry({
      surfaceId: 's', actionId: 'a', provider: 'openai', model: 'gpt-4o',
      result: { ...result, content: 'THE ANSWER', tool_calls: [{ function: { arguments: '{"q":"x"}' } }] }
    });
    expect(JSON.stringify(props)).not.toContain('THE ANSWER');
    expect(JSON.stringify(props)).not.toContain('"q"');
    for (const k of Object.keys(props)) expect(k).toMatch(/^(sfoc_|\$ai_)/);
  });

  it('buildLogiGenerationExtraProps adds $ai_provider and sfoc_provider', () => {
    expect(buildLogiGenerationExtraProps({ provider: 'gemini', surfaceId: 'logi.x', costSource: 'unknown' }))
      .toMatchObject({ $ai_provider: 'gemini', sfoc_provider: 'gemini', sfoc_surface: 'logi.x', sfoc_cost_source: 'unknown' });
  });
});

describe('privacy: sanitizeLogiTelemetryProps drops content from real surface contexts', () => {
  const surfaces = {
    'query rows': { sfoc_rows: [{ Name: 'Acme', Email: 'a@b.com' }], records: [{ Id: '001' }], soql: 'SELECT Id, Email FROM Contact' },
    'diff xml': { xml: '<Package><types><members>Foo</members></types></Package>', diff: '@@ -1 +1 @@\n-a\n+b', body: 'public class A {}' },
    'chat': { content: 'answer', messages: [{ role: 'user' }], initialContext: { a: 1 }, tool_calls: [], arguments: '{}' },
    'result': { headline: 'Bad', findings: [{ title: 't' }], nextSteps: [{ label: 'l' }], markdown: '# x', result: { a: 1 } },
    'secrets': { apiKey: 'sk-123', authorization: 'Bearer x', token: 't' }
  };
  for (const [name, props] of Object.entries(surfaces)) {
    it(`drops ${name}`, () => {
      const out = sanitizeLogiTelemetryProps({ action: 'insight_run', sfoc_model: 'm', ...props });
      expect(out).toEqual({ action: 'insight_run', sfoc_model: 'm' });
    });
  }

  it('drops free-text values under allowed prefixes (multi-line / overlong) and non-primitives', () => {
    const out = sanitizeDirect({
      sfoc_ok: 'fine', sfoc_multiline: 'SELECT Id\nFROM Account', sfoc_obj: { a: 1 }, sfoc_arr: [1], sfoc_long: 'x'.repeat(500)
    });
    expect(out.sfoc_ok).toBe('fine');
    expect(out).not.toHaveProperty('sfoc_multiline');
    expect(out).not.toHaveProperty('sfoc_obj');
    expect(out).not.toHaveProperty('sfoc_arr');
    expect(out.sfoc_long.length).toBe(256);
  });

  it('keeps every legacy dashboard / person-property key (additive guarantee)', () => {
    const legacy = {
      action: 'chat_turn', sfoc_feature: 'apex_log_ai_advisor', sfoc_model: 'm', sfoc_model_configured: 'c', sfoc_model_selected: 's',
      sfoc_latency_ms: 1, sfoc_transport: 'proxy', sfoc_prompt_tokens: 1, sfoc_completion_tokens: 1, sfoc_total_tokens: 2,
      sfoc_total_cost_usd: 0.1, sfoc_finish_reason: 'stop', sfoc_tool_calls_count: 0, sfoc_tool_fetch_log: 0,
      sfoc_tool_fetch_section: 0, sfoc_tool_org_query: 0, sfoc_iteration: 1, sfoc_session_key: 'abc', sfoc_logi_mode: 'free',
      sfoc_logi_mode_requested: 'free', sfoc_mode_fallback: true, sfoc_error_reason: 'r', sfoc_error_code: 'c',
      sfoc_error_source: 'proxy', sfoc_http_status: 500, sfoc_limit_reason: 'MAX_CHATS_DAY', sfoc_log_id: '07L', sfoc_is_new_chat: true,
      sfoc_summary: true, sfoc_timeout_ms: 5, sfoc_ai_user_id: 'u', $ai_model: 'm', $ai_latency: 1, $ai_input_tokens: 1, $ai_output_tokens: 1, $ai_total_cost_usd: 0
    };
    expect(sanitizeLogiTelemetryProps(legacy)).toEqual(legacy);
  });
});
