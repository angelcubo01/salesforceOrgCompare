import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyProviderEvent,
  createStreamAccumulator,
  finalizeToolCalls,
  normalizeUsage,
  reduceProviderStream
} from '../shared/logi/aiProviderStream.js';
import {
  buildAiProviderRequest,
  providerHttpError,
  streamAiProviderCompletion
} from '../shared/logi/aiProviderAdapters.js';

/** Builds an SSE body from event objects (optionally with `event:` lines like real providers). */
function sse(events, { named = false } = {}) {
  return events
    .map((e) => `${named ? `event: ${e.type}\n` : ''}data: ${JSON.stringify(e)}\n\n`)
    .join('') + 'data: [DONE]\n\n';
}

// Streams recorded from the shapes in the official docs (see aiProviderStream.js header).
const ANTHROPIC_TOOL_STREAM = [
  { type: 'message_start', message: { id: 'msg_1', role: 'assistant', content: [], usage: { input_tokens: 472, output_tokens: 2 } } },
  { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Voy a mirar el log.' } },
  { type: 'content_block_stop', index: 0 },
  { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'toolu_01', name: 'fetch_log_lines', input: {} } },
  { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '' } },
  { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{"start_line":' } },
  { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '1,"end_line":20}' } },
  { type: 'content_block_stop', index: 1 },
  { type: 'message_delta', delta: { stop_reason: 'tool_use', stop_sequence: null }, usage: { output_tokens: 89 } },
  { type: 'message_stop' }
];

const OPENAI_TOOL_STREAM = [
  { type: 'response.created', response: { id: 'resp_1' } },
  { type: 'response.output_item.added', output_index: 0, item: { type: 'function_call', id: 'fc_9', call_id: 'call_abc', name: 'search_log', arguments: '' } },
  { type: 'response.function_call_arguments.delta', item_id: 'fc_9', output_index: 0, delta: '{"query":"EXC' },
  { type: 'response.function_call_arguments.delta', item_id: 'fc_9', output_index: 0, delta: 'EPTION"}' },
  // Real `done` event: only item_id + arguments, NO name and NO call_id.
  { type: 'response.function_call_arguments.done', item_id: 'fc_9', output_index: 0, arguments: '{"query":"EXCEPTION"}' },
  { type: 'response.output_item.done', output_index: 0, item: { type: 'function_call', id: 'fc_9', call_id: 'call_abc', name: 'search_log', arguments: '{"query":"EXCEPTION"}' } },
  { type: 'response.completed', response: { usage: { input_tokens: 120, output_tokens: 30, total_tokens: 150, output_tokens_details: { reasoning_tokens: 10 } } } }
];

const COMPATIBLE_STREAM = [
  { choices: [{ delta: { role: 'assistant', content: 'Hola ' } }] },
  { choices: [{ delta: { content: 'mundo' } }] },
  { choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_1', function: { name: 'get_hotspots', arguments: '{"top' } }] } }] },
  { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '":3}' } }] } }] },
  { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
  { choices: [], usage: { prompt_tokens: 50, completion_tokens: 7, total_tokens: 57 } }
];

describe('normalizeUsage', () => {
  it('maps OpenAI Responses usage and derives nothing it was not given', () => {
    expect(normalizeUsage({ input_tokens: 120, output_tokens: 30, total_tokens: 150, output_tokens_details: { reasoning_tokens: 10 } }))
      .toEqual({ prompt_tokens: 120, completion_tokens: 30, total_tokens: 150, reasoning_tokens: 10 });
  });
  it('derives total_tokens when the provider omits it (Anthropic)', () => {
    expect(normalizeUsage({ input_tokens: 472, output_tokens: 89 }))
      .toEqual({ prompt_tokens: 472, completion_tokens: 89, total_tokens: 561 });
  });
  it('keeps a missing side undefined instead of inventing a count', () => {
    expect(normalizeUsage({ output_tokens: 5 })).toEqual({ completion_tokens: 5, total_tokens: 5 });
  });
  it('returns an empty object for missing or invalid usage', () => {
    expect(normalizeUsage(null)).toEqual({});
    expect(normalizeUsage('x')).toEqual({});
    expect(normalizeUsage({ input_tokens: -1, output_tokens: 'NaN' })).toEqual({});
  });
});

describe('Anthropic stream', () => {
  const acc = reduceProviderStream('anthropic', sse(ANTHROPIC_TOOL_STREAM, { named: true }));
  const calls = finalizeToolCalls(acc);

  it('builds valid tool arguments (regression: used to be "{}{...}")', () => {
    expect(calls).toHaveLength(1);
    expect(calls[0].function.arguments).toBe('{"start_line":1,"end_line":20}');
    expect(JSON.parse(calls[0].function.arguments)).toEqual({ start_line: 1, end_line: 20 });
    expect(calls[0]).toMatchObject({ id: 'toolu_01', type: 'function', function: { name: 'fetch_log_lines' } });
  });
  it('accumulates visible text and ignores non-text deltas', () => {
    expect(acc.content).toBe('Voy a mirar el log.');
  });
  it('merges input tokens from message_start with cumulative output tokens', () => {
    expect(acc.usage).toMatchObject({ prompt_tokens: 472, completion_tokens: 89, total_tokens: 561 });
  });
  it('reads stop_reason from message_delta', () => {
    expect(acc.finishReason).toBe('tool_use');
  });
  it('does not show thinking deltas as answer text', () => {
    const a = createStreamAccumulator();
    applyProviderEvent('anthropic', { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'secret reasoning' } }, a);
    expect(a.content).toBe('');
  });
  it('captures an in-stream overloaded error', () => {
    const a = reduceProviderStream('anthropic', sse([{ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }]));
    expect(a.error).toEqual({ type: 'overloaded_error', message: 'Overloaded' });
  });
  it('gives a tool without arguments a parseable "{}"', () => {
    const a = createStreamAccumulator();
    applyProviderEvent('anthropic', { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 't', name: 'get_hotspots', input: {} } }, a);
    expect(finalizeToolCalls(a)[0].function.arguments).toBe('{}');
  });
});

describe('OpenAI Responses stream', () => {
  const acc = reduceProviderStream('openai', sse(OPENAI_TOOL_STREAM, { named: true }));
  const calls = finalizeToolCalls(acc);

  it('keeps name and call_id even though arguments.done has neither (regression)', () => {
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ id: 'call_abc', type: 'function', function: { name: 'search_log' } });
    expect(JSON.parse(calls[0].function.arguments)).toEqual({ query: 'EXCEPTION' });
  });
  it('does not duplicate the call from fc_ item id', () => {
    expect([...acc.toolCalls.keys()]).toEqual(['call_abc']);
  });
  it('reads usage from response.completed', () => {
    expect(acc.usage).toMatchObject({ prompt_tokens: 120, completion_tokens: 30, total_tokens: 150, reasoning_tokens: 10 });
  });
  it('reports tool_calls as the finish reason when tools were requested', () => {
    expect(acc.finishReason).toBe('tool_calls');
  });
  it('streams output text', () => {
    const a = createStreamAccumulator();
    expect(applyProviderEvent('openai', { type: 'response.output_text.delta', delta: 'Hi' }, a)).toBe('Hi');
    expect(a.content).toBe('Hi');
  });
  it('captures response.failed', () => {
    const a = reduceProviderStream('openai', sse([{ type: 'response.failed', response: { error: { code: 'rate_limit_exceeded', message: 'Slow down' } } }]));
    expect(a.error).toEqual({ type: 'rate_limit_exceeded', message: 'Slow down' });
  });
});

describe('OpenAI-compatible / OpenRouter stream', () => {
  const acc = reduceProviderStream('openrouter', sse(COMPATIBLE_STREAM));
  it('assembles text, fragmented tool arguments, usage and finish reason', () => {
    const calls = finalizeToolCalls(acc);
    expect(acc.content).toBe('Hola mundo');
    expect(calls[0]).toMatchObject({ id: 'call_1', function: { name: 'get_hotspots', arguments: '{"top":3}' } });
    expect(acc.usage).toEqual({ prompt_tokens: 50, completion_tokens: 7, total_tokens: 57 });
    expect(acc.finishReason).toBe('tool_calls');
  });
  it('captures an error object sent inside the stream', () => {
    const a = reduceProviderStream('openai-compatible', sse([{ error: { code: 429, message: 'rate limited' } }]));
    expect(a.error).toEqual({ type: '429', message: 'rate limited' });
  });
});

describe('Gemini stream', () => {
  it('streams text and does not invent tool calls', () => {
    const a = reduceProviderStream('gemini', sse([
      { event_type: 'step.delta', delta: { type: 'text', text: 'Hola' } },
      { event_type: 'step.delta', delta: { type: 'text', text: ' Gemini' } }
    ]));
    expect(a.content).toBe('Hola Gemini');
    expect(finalizeToolCalls(a)).toEqual([]);
  });
});

describe('request building', () => {
  const cfg = { baseUrl: 'https://api.example/v1', apiKey: 'k', authType: 'bearer', model: 'm' };
  const req = { messages: [{ role: 'user', content: 'hi' }] };
  it('asks chat-completions providers to include usage in the stream', () => {
    expect(buildAiProviderRequest('openai-compatible', cfg, req).body.stream_options).toEqual({ include_usage: true });
    expect(buildAiProviderRequest('openrouter', cfg, req).body.stream_options).toEqual({ include_usage: true });
  });
  it('sends OpenRouter attribution headers only to OpenRouter', () => {
    expect(buildAiProviderRequest('openrouter', cfg, req).headers['X-Title']).toBe('Salesforce Org Compare');
    expect(buildAiProviderRequest('openai-compatible', cfg, req).headers['X-Title']).toBeUndefined();
  });
});

describe('providerHttpError', () => {
  it('keeps the status first and appends the provider message', () => {
    const e = providerHttpError(429, JSON.stringify({ error: { message: 'You exceeded your quota' } }));
    expect(e.message).toBe('LOGI_PROVIDER_HTTP_429: You exceeded your quota');
    expect(e.status).toBe(429);
  });
  it('falls back to the bare status when the body is empty', () => {
    expect(providerHttpError(500, '').message).toBe('LOGI_PROVIDER_HTTP_500');
  });
  it('redacts anything key-shaped a provider might echo', () => {
    const e = providerHttpError(401, JSON.stringify({ error: { message: 'Incorrect API key provided: sk-abcdefghijklmnop1234' } }));
    expect(e.message).not.toContain('sk-abcdefghijklmnop1234');
    expect(e.message).toContain('[REDACTED]');
  });
  it('truncates very long bodies', () => {
    expect(providerHttpError(400, 'x'.repeat(5000)).message.length).toBeLessThan(400);
  });
});

describe('streamAiProviderCompletion', () => {
  afterEach(() => vi.unstubAllGlobals());
  const cfg = { baseUrl: 'https://api.anthropic.com/v1', apiKey: 'k', authType: 'x-api-key', model: 'claude-x' };
  const request = { messages: [{ role: 'user', content: 'hi' }], tools: [{ type: 'function', function: { name: 'fetch_log_lines', description: 'd', parameters: { type: 'object', properties: {} } } }] };

  function streamResponse(body, status = 200) {
    const bytes = new TextEncoder().encode(body);
    const half = Math.floor(bytes.length / 2);
    return new Response(new ReadableStream({
      start(c) { c.enqueue(bytes.slice(0, half)); c.enqueue(bytes.slice(half)); c.close(); }
    }), { status, headers: { 'content-type': 'text/event-stream' } });
  }

  it('returns canonical content, tool calls, usage and source (chunk boundaries mid-line)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamResponse(sse(ANTHROPIC_TOOL_STREAM, { named: true }))));
    const deltas = [];
    const result = await streamAiProviderCompletion('anthropic', cfg, request, { onDelta: (d) => deltas.push(d) });
    expect(result.content).toBe('Voy a mirar el log.');
    expect(deltas.join('')).toBe('Voy a mirar el log.');
    expect(result.tool_calls[0].function.arguments).toBe('{"start_line":1,"end_line":20}');
    expect(result.usage).toMatchObject({ prompt_tokens: 472, completion_tokens: 89, total_tokens: 561 });
    expect(result.usageSource).toBe('provider');
    expect(result.finish_reason).toBe('tool_use');
    expect(result.provider).toBe('anthropic');
  });

  it('marks usage as missing instead of fabricating it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamResponse(sse([{ choices: [{ delta: { content: 'ok' } }] }]))));
    const result = await streamAiProviderCompletion('openai-compatible', { ...cfg, baseUrl: 'http://localhost:11434/v1', authType: 'none' }, { messages: [{ role: 'user', content: 'hi' }] });
    expect(result.usage).toBeUndefined();
    expect(result.usageSource).toBe('missing');
  });

  it('surfaces the provider message on HTTP errors', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { message: 'invalid x-api-key' } }), { status: 401 })));
    await expect(streamAiProviderCompletion('anthropic', cfg, request)).rejects.toThrow('LOGI_PROVIDER_HTTP_401: invalid x-api-key');
  });

  it('fails when the stream only carries an error event', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamResponse(sse([{ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }]))));
    await expect(streamAiProviderCompletion('anthropic', cfg, request)).rejects.toThrow('LOGI_PROVIDER_STREAM_ERROR: overloaded_error');
  });

  it('times out with a classifiable error instead of hanging', async () => {
    vi.stubGlobal('fetch', vi.fn((_url, init) => new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    })));
    await expect(streamAiProviderCompletion('anthropic', cfg, request, { timeoutMs: 20 })).rejects.toThrow('LOGI_TIMEOUT');
  });

  it('keeps a user cancellation distinguishable from a timeout', async () => {
    const controller = new AbortController();
    vi.stubGlobal('fetch', vi.fn((_url, init) => new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    })));
    const pending = streamAiProviderCompletion('anthropic', cfg, request, { signal: controller.signal, timeoutMs: 5000 });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('maps a network failure to LOGI_NETWORK', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(streamAiProviderCompletion('anthropic', cfg, request)).rejects.toThrow(/^LOGI_NETWORK/);
  });
});
