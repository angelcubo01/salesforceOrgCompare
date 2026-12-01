/**
 * Single place that knows each provider's native streaming event shapes.
 *
 * Every SSE event is reduced into one canonical accumulator so chat, summary,
 * one-shot actions and telemetry all read the same fields regardless of model:
 *   { content, toolCalls, usage, finishReason, error }
 *
 * Shapes verified against official sources (2026-12):
 *  - Anthropic Messages streaming: `message_start.message.usage.input_tokens`,
 *    cumulative `message_delta.usage.output_tokens`, `message_delta.delta.stop_reason`,
 *    `content_block_start` (tool_use with `input: {}`) followed by
 *    `content_block_delta` `input_json_delta.partial_json`, and in-stream `error`.
 *  - OpenAI Responses streaming: `response.output_item.added|done` carry the
 *    `function_call` item ({ id, call_id, name, arguments }),
 *    `response.function_call_arguments.delta|done` carry only `item_id` +
 *    `delta|arguments`, and `response.completed.response.usage` carries
 *    `input_tokens/output_tokens/total_tokens`.
 *  - OpenAI-compatible / OpenRouter chat completions: `choices[0].delta`
 *    (`content`, `tool_calls[{index,id,function:{name,arguments}}]`),
 *    `choices[0].finish_reason`, and a final `usage` chunk when
 *    `stream_options.include_usage` is requested.
 * Gemini Interactions: only the text delta (`step.delta` / `delta.type === 'text'`)
 * is parsed; its tool-call stream shape is not verified, so Gemini is declared
 * `tools: false` in the provider registry instead of guessing.
 */

/** @typedef {{ prompt_tokens?: number, completion_tokens?: number, total_tokens?: number, reasoning_tokens?: number, cached_tokens?: number }} CanonicalUsage */

/**
 * @typedef {object} StreamAccumulator
 * @property {string} content
 * @property {Map<string, { id: string, type: 'function', function: { name: string, arguments: string } }>} toolCalls
 * @property {CanonicalUsage} usage
 * @property {string | undefined} finishReason
 * @property {{ type: string, message: string } | undefined} error
 * @property {Map<string, string>} itemIndex OpenAI item_id -> call key
 */

/** @returns {StreamAccumulator} */
export function createStreamAccumulator() {
  return {
    content: '',
    toolCalls: new Map(),
    usage: {},
    finishReason: undefined,
    error: undefined,
    itemIndex: new Map()
  };
}

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

/**
 * Normalizes any provider usage object to the canonical prompt/completion/total
 * keys already consumed by `buildLogiAiMetrics` and `$ai_generation`.
 * `total_tokens` is derived when the provider omits it. Never invents counts:
 * a missing side stays undefined.
 * @param {Record<string, any> | null | undefined} raw
 * @returns {CanonicalUsage}
 */
export function normalizeUsage(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const prompt = num(raw.prompt_tokens ?? raw.input_tokens ?? raw.promptTokenCount);
  const completion = num(raw.completion_tokens ?? raw.output_tokens ?? raw.candidatesTokenCount);
  const reasoning = num(
    raw.completion_tokens_details?.reasoning_tokens ??
      raw.output_tokens_details?.reasoning_tokens ??
      raw.thoughtsTokenCount
  );
  const cached = num(
    raw.prompt_tokens_details?.cached_tokens ??
      raw.input_tokens_details?.cached_tokens ??
      raw.cache_read_input_tokens
  );
  let total = num(raw.total_tokens ?? raw.totalTokenCount);
  if (total === undefined && (prompt !== undefined || completion !== undefined)) {
    total = (prompt || 0) + (completion || 0);
  }
  /** @type {CanonicalUsage} */
  const out = {};
  if (prompt !== undefined) out.prompt_tokens = prompt;
  if (completion !== undefined) out.completion_tokens = completion;
  if (total !== undefined) out.total_tokens = total;
  if (reasoning !== undefined) out.reasoning_tokens = reasoning;
  if (cached !== undefined) out.cached_tokens = cached;
  return out;
}

/** Merges usage so a later partial report never erases an earlier side. */
function mergeUsage(acc, raw) {
  const next = normalizeUsage(raw);
  for (const [key, value] of Object.entries(next)) {
    if (value !== undefined) acc.usage[key] = value;
  }
  const { prompt_tokens: p, completion_tokens: c } = acc.usage;
  if (p !== undefined || c !== undefined) acc.usage.total_tokens = (p || 0) + (c || 0);
}

function ensureCall(acc, key) {
  let call = acc.toolCalls.get(key);
  if (!call) {
    call = { id: '', type: 'function', function: { name: '', arguments: '' } };
    acc.toolCalls.set(key, call);
  }
  return call;
}

function applyAnthropic(acc, event) {
  switch (event.type) {
    case 'message_start':
      mergeUsage(acc, event.message?.usage);
      return '';
    case 'content_block_start': {
      const block = event.content_block;
      if (block?.type === 'tool_use') {
        const call = ensureCall(acc, String(event.index));
        call.id = String(block.id || '');
        call.function.name = String(block.name || '');
        // `input` is `{}` at start; real arguments arrive as input_json_delta.
        // Seed only when the provider already sent a non-empty object.
        const seeded = block.input && typeof block.input === 'object' && Object.keys(block.input).length
          ? JSON.stringify(block.input)
          : '';
        call.function.arguments = seeded;
      }
      return '';
    }
    case 'content_block_delta': {
      const delta = event.delta || {};
      if (delta.type === 'input_json_delta') {
        const call = acc.toolCalls.get(String(event.index));
        if (call) call.function.arguments += String(delta.partial_json || '');
        return '';
      }
      // text_delta (and legacy deltas without type) carry visible text; thinking
      // deltas are intentionally not shown to the user.
      if (delta.type === 'text_delta' || (delta.type === undefined && typeof delta.text === 'string')) {
        return String(delta.text || '');
      }
      return '';
    }
    case 'message_delta':
      if (event.delta?.stop_reason) acc.finishReason = String(event.delta.stop_reason);
      mergeUsage(acc, event.usage);
      return '';
    case 'error':
      acc.error = {
        type: String(event.error?.type || 'error'),
        message: String(event.error?.message || '')
      };
      return '';
    default:
      return '';
  }
}

function applyOpenAiResponses(acc, event) {
  switch (event.type) {
    case 'response.output_text.delta':
      return String(event.delta || '');
    case 'response.output_item.added':
    case 'response.output_item.done': {
      const item = event.item;
      if (item?.type !== 'function_call') return '';
      // Key by call_id (what the follow-up function_call_output must echo);
      // remember item_id so argument events can find the same call.
      const key = String(item.call_id || item.id || `idx:${event.output_index}`);
      if (item.id) acc.itemIndex.set(String(item.id), key);
      const call = ensureCall(acc, key);
      call.id = String(item.call_id || call.id || item.id || '');
      if (item.name) call.function.name = String(item.name);
      // `done` carries the final, complete arguments string.
      if (event.type === 'response.output_item.done' && typeof item.arguments === 'string') {
        call.function.arguments = item.arguments;
      }
      return '';
    }
    case 'response.function_call_arguments.delta': {
      const key = acc.itemIndex.get(String(event.item_id));
      if (key) ensureCall(acc, key).function.arguments += String(event.delta || '');
      return '';
    }
    case 'response.function_call_arguments.done': {
      const key = acc.itemIndex.get(String(event.item_id));
      if (key && typeof event.arguments === 'string') {
        ensureCall(acc, key).function.arguments = event.arguments;
      }
      return '';
    }
    case 'response.completed':
    case 'response.incomplete':
    case 'response.failed': {
      const response = event.response || {};
      mergeUsage(acc, response.usage);
      if (event.type === 'response.completed') {
        acc.finishReason = acc.toolCalls.size ? 'tool_calls' : 'stop';
      } else if (event.type === 'response.incomplete') {
        acc.finishReason = String(response.incomplete_details?.reason || 'incomplete');
      } else {
        acc.error = {
          type: String(response.error?.code || 'response_failed'),
          message: String(response.error?.message || '')
        };
      }
      return '';
    }
    case 'error':
      acc.error = { type: String(event.code || 'error'), message: String(event.message || '') };
      return '';
    default:
      return '';
  }
}

function applyGemini(acc, event) {
  if (event.event_type === 'step.delta' && event.delta?.type === 'text') {
    return String(event.delta.text || '');
  }
  if (event.usage || event.usage_metadata || event.usageMetadata) {
    mergeUsage(acc, event.usage || event.usage_metadata || event.usageMetadata);
  }
  if (event.error) {
    acc.error = { type: String(event.error.status || event.error.code || 'error'), message: String(event.error.message || '') };
  }
  return '';
}

function applyChatCompletions(acc, event) {
  if (event.error) {
    acc.error = {
      type: String(event.error.code ?? event.error.type ?? 'error'),
      message: String(event.error.message || '')
    };
    return '';
  }
  if (event.usage) mergeUsage(acc, event.usage);
  const choice = event.choices?.[0];
  if (!choice) return '';
  if (choice.finish_reason) acc.finishReason = String(choice.finish_reason);
  for (const toolCall of choice.delta?.tool_calls || []) {
    const key = String(toolCall.index ?? toolCall.id ?? acc.toolCalls.size);
    const call = ensureCall(acc, key);
    if (toolCall.id) call.id = String(toolCall.id);
    if (toolCall.function?.name) call.function.name += String(toolCall.function.name);
    if (toolCall.function?.arguments) call.function.arguments += String(toolCall.function.arguments);
  }
  return String(choice.delta?.content || '');
}

/**
 * Applies one parsed SSE JSON event. Returns the visible text delta ('' if none).
 * @param {string} provider
 * @param {Record<string, any>} event
 * @param {StreamAccumulator} acc
 */
export function applyProviderEvent(provider, event, acc) {
  if (!event || typeof event !== 'object') return '';
  let delta = '';
  if (provider === 'anthropic') delta = applyAnthropic(acc, event);
  else if (provider === 'openai') delta = applyOpenAiResponses(acc, event);
  else if (provider === 'gemini') delta = applyGemini(acc, event);
  else delta = applyChatCompletions(acc, event);
  if (delta) acc.content += delta;
  return delta;
}

/**
 * Finalized tool calls: drops empty shells and guarantees parseable JSON
 * arguments (empty -> "{}"), so downstream `JSON.parse` never silently
 * falls back to `{}` on a corrupted concatenation.
 * @param {StreamAccumulator} acc
 */
export function finalizeToolCalls(acc) {
  const calls = [];
  for (const call of acc.toolCalls.values()) {
    if (!call.id && !call.function.name) continue;
    const args = call.function.arguments.trim();
    calls.push({ ...call, function: { ...call.function, arguments: args || '{}' } });
  }
  return calls;
}

/**
 * Parses a full SSE body (used by tests/fixtures and non-incremental callers).
 * @param {string} provider
 * @param {string} body
 */
export function reduceProviderStream(provider, body) {
  const acc = createStreamAccumulator();
  for (const rawLine of String(body || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) continue;
    const value = line.slice(5).trim();
    if (!value || value === '[DONE]') continue;
    try { applyProviderEvent(provider, JSON.parse(value), acc); } catch { /* keep stream alive */ }
  }
  return acc;
}
