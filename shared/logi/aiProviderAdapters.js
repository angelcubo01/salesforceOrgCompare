import { buildProviderAuthHeaders } from './logiProviderAuth.js';
import { logiCompatibleImageContent, splitLogiImageUrl } from './logiImages.js';
import {
  applyProviderEvent,
  createStreamAccumulator,
  finalizeToolCalls
} from './aiProviderStream.js';

/** Hard ceiling per direct provider request (same budget as the legacy transport). */
export const AI_PROVIDER_TIMEOUT_MS = 120_000;

function join(base, path) {
  return `${String(base).replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

function textContent(message) {
  return typeof message?.content === 'string' ? message.content : '';
}

function userImages(message) {
  return message.role === 'user' && message.images?.length ? message.images : null;
}

function imageParts(message, textType, encodeImage) {
  const text = textContent(message);
  return [...(text ? [{ type: textType, text }] : []), ...userImages(message).map(encodeImage)];
}

function canonicalTools(tools) {
  return (Array.isArray(tools) ? tools : [])
    .map((tool) => tool?.function)
    .filter((tool) => tool?.name && tool?.parameters);
}

function compatibleMessages(messages) {
  return messages.map((message) => {
    if (message.role === 'tool') {
      return {
        role: 'tool',
        tool_call_id: message.tool_call_id,
        content: textContent(message)
      };
    }
    return {
      role: message.role,
      content: userImages(message) ? logiCompatibleImageContent(textContent(message), message.images) : textContent(message),
      ...(Array.isArray(message.tool_calls) ? { tool_calls: message.tool_calls } : {})
    };
  });
}

function anthropicMessages(messages) {
  return messages
    .filter((message) => message.role !== 'system')
    .map((message) => {
      if (message.role === 'tool') {
        return {
          role: 'user',
          content: [{ type: 'tool_result', tool_use_id: message.tool_call_id, content: textContent(message) }]
        };
      }
      if (message.role === 'assistant' && Array.isArray(message.tool_calls)) {
        return {
          role: 'assistant',
          content: [
            ...(textContent(message) ? [{ type: 'text', text: textContent(message) }] : []),
            ...message.tool_calls.map((call) => ({
              type: 'tool_use',
              id: call.id,
              name: call.function?.name,
              input: safeJson(call.function?.arguments)
            }))
          ]
        };
      }
      if (userImages(message)) {
        return { role: 'user', content: imageParts(message, 'text', (url) => {
          const { mimeType, data } = splitLogiImageUrl(url);
          return { type: 'image', source: { type: 'base64', media_type: mimeType, data } };
        }) };
      }
      return { role: message.role === 'assistant' ? 'assistant' : 'user', content: textContent(message) };
    });
}

function openAiResponseInput(messages) {
  return messages.flatMap((message) => {
    if (message.role === 'tool') {
      return [{ type: 'function_call_output', call_id: message.tool_call_id, output: textContent(message) }];
    }
    if (message.role === 'assistant' && Array.isArray(message.tool_calls)) {
      return [
        ...(textContent(message)
          ? [{ role: 'assistant', content: [{ type: 'output_text', text: textContent(message) }] }]
          : []),
        ...message.tool_calls.map((call) => ({
          type: 'function_call', call_id: call.id, name: call.function?.name,
          arguments: call.function?.arguments || '{}'
        }))
      ];
    }
    return [{
      role: message.role === 'assistant' ? 'assistant' : 'user',
      content: userImages(message)
        ? imageParts(message, 'input_text', (url) => ({ type: 'input_image', image_url: url, detail: 'auto' }))
        : [{ type: message.role === 'assistant' ? 'output_text' : 'input_text', text: textContent(message) }]
    }];
  });
}

function geminiInput(messages) {
  return messages.map((message) => ({
    type: message.role === 'assistant' ? 'model_output' : 'user_input',
    content: userImages(message)
      ? imageParts(message, 'text', (url) => {
        const { mimeType, data } = splitLogiImageUrl(url);
        return { type: 'image', mime_type: mimeType, data };
      })
      : [{ type: 'text', text: textContent(message) }]
  }));
}

function safeJson(value) {
  try { return JSON.parse(String(value || '{}')); } catch { return {}; }
}

/** Converts the Logi canonical turn into each provider's native stateless request. */
export function buildAiProviderRequest(provider, config, request) {
  const messages = Array.isArray(request.messages) ? request.messages : [];
  const tools = canonicalTools(request.tools);
  const model = String(request.model || config.model || '').trim();
  if (!model) throw new Error('LOGI_PROVIDER_MODEL_REQUIRED');
  const maxTokens = Math.max(1, Math.min(8192, Number(request.max_tokens) || 2048));
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
    ...buildProviderAuthHeaders(config)
  };

  if (provider === 'openai') {
    const system = messages.filter((message) => message.role === 'system').map(textContent).join('\n\n');
    return {
      url: join(config.baseUrl, 'responses'), headers,
      body: {
        model, store: false, stream: true, max_output_tokens: maxTokens,
        ...(system ? { instructions: system } : {}),
        input: openAiResponseInput(messages.filter((message) => message.role !== 'system')),
        ...(tools.length ? {
          tools: tools.map((tool) => ({ type: 'function', name: tool.name, description: tool.description, parameters: tool.parameters, strict: false })),
          tool_choice: 'auto'
        } : {})
      }
    };
  }
  if (provider === 'anthropic') {
    headers['anthropic-version'] = '2023-06-01';
    // Anthropic requires explicit acknowledgement for browser/extension requests.
    headers['anthropic-dangerous-direct-browser-access'] = 'true';
    const system = messages.filter((message) => message.role === 'system').map(textContent).join('\n\n');
    return {
      url: join(config.baseUrl, 'messages'), headers,
      body: {
        model, stream: true, max_tokens: maxTokens, ...(system ? { system } : {}),
        messages: anthropicMessages(messages),
        ...(tools.length ? { tools: tools.map((tool) => ({ name: tool.name, description: tool.description, input_schema: tool.parameters })) } : {})
      }
    };
  }
  if (provider === 'gemini') {
    return {
      url: join(config.baseUrl, 'interactions'), headers,
      body: {
        model, store: false, stream: true, input: geminiInput(messages),
        ...(tools.length ? { tools: tools.map((tool) => ({ type: 'function', name: tool.name, description: tool.description, parameters: tool.parameters })) } : {})
      }
    };
  }
  if (provider === 'openrouter') {
    // Attribution headers the legacy OpenRouter transport already sends.
    headers['HTTP-Referer'] = 'https://salesforceorgcompare.com';
    headers['X-Title'] = 'Salesforce Org Compare';
  }
  return {
    url: join(config.baseUrl, 'chat/completions'), headers,
    body: {
      model, stream: true, max_tokens: maxTokens, messages: compatibleMessages(messages),
      // Without this, chat-completions streams never report token usage.
      stream_options: { include_usage: true },
      ...(tools.length ? { tools: tools.map((function_) => ({ type: 'function', function: function_ })), tool_choice: 'auto' } : {})
    }
  };
}

/**
 * Extracts progressive text from one provider SSE event. Kept for callers and
 * tests that only need text; full parsing lives in `aiProviderStream.js`.
 */
export function textDeltaFromProviderEvent(provider, event) {
  return applyProviderEvent(provider, event, createStreamAccumulator());
}

/** Max provider error body kept (it never contains our prompt, only the provider's message). */
const PROVIDER_ERROR_SNIPPET = 300;

/**
 * Builds `LOGI_PROVIDER_HTTP_<status>: <provider message>` so the UI maps the
 * status to an i18n reason while support still sees what the provider said.
 * Secrets are scrubbed defensively in case a provider echoes headers.
 * @param {number} status
 * @param {string} bodyText
 */
export function providerHttpError(status, bodyText) {
  let message = '';
  try {
    const parsed = JSON.parse(bodyText);
    message = String(parsed?.error?.message || parsed?.message || parsed?.error || '');
  } catch {
    message = String(bodyText || '');
  }
  message = message
    .replace(/(?:bearer\s+|sk-|rk-|AIza)[-_a-z0-9.]{8,}/gi, '[REDACTED]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, PROVIDER_ERROR_SNIPPET);
  const err = new Error(message ? `LOGI_PROVIDER_HTTP_${status}: ${message}` : `LOGI_PROVIDER_HTTP_${status}`);
  /** @type {any} */ (err).status = status;
  return err;
}

/** Links the caller's abort signal with an internal timeout. */
function linkedAbort(signal, timeoutMs) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    dispose: () => { clearTimeout(timer); signal?.removeEventListener?.('abort', onAbort); }
  };
}

/** Executes a direct BYOK request. Credentials never leave the browser extension. */
export async function streamAiProviderCompletion(provider, config, request, opts = {}) {
  const built = buildAiProviderRequest(provider, config, request);
  const started = Date.now();
  const abort = linkedAbort(opts.signal, Number(opts.timeoutMs) || AI_PROVIDER_TIMEOUT_MS);
  const acc = createStreamAccumulator();
  try {
    let response;
    try {
      response = await fetch(built.url, {
        method: 'POST', headers: built.headers, body: JSON.stringify(built.body), signal: abort.signal,
        redirect: 'error'
      });
    } catch (e) {
      if (abort.didTimeout()) throw new Error('LOGI_TIMEOUT');
      if (opts.signal?.aborted) throw e;
      throw new Error(`LOGI_NETWORK: ${String(e?.message || e).slice(0, 120)}`);
    }
    if (!response.ok) {
      const bodyText = await response.text().catch(() => '');
      throw providerHttpError(response.status, bodyText);
    }
    if (!response.body) throw new Error('LOGI_PROVIDER_STREAM_UNSUPPORTED');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const apply = (line) => {
      const value = line.startsWith('data:') ? line.slice(5).trim() : '';
      if (!value || value === '[DONE]') return;
      try {
        const delta = applyProviderEvent(provider, JSON.parse(value), acc);
        if (delta) opts.onDelta?.(delta);
      } catch { /* malformed provider event: keep the stream alive */ }
    };
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n'); buffer = lines.pop() || '';
        for (const line of lines) apply(line.trim());
      }
    } catch (e) {
      if (abort.didTimeout()) throw new Error('LOGI_TIMEOUT');
      throw e;
    }
    if (buffer.trim()) apply(buffer.trim());
    if (acc.error && !acc.content && !acc.toolCalls.size) {
      throw new Error(`LOGI_PROVIDER_STREAM_ERROR: ${acc.error.type}${acc.error.message ? ` ${acc.error.message.slice(0, 200)}` : ''}`);
    }
    const calls = finalizeToolCalls(acc);
    const hasUsage = Object.keys(acc.usage).length > 0;
    return {
      content: acc.content,
      model: built.body.model,
      usage: hasUsage ? acc.usage : undefined,
      usageSource: hasUsage ? 'provider' : 'missing',
      tool_calls: calls.length ? calls : undefined,
      finish_reason: acc.finishReason,
      provider,
      latencyMs: Date.now() - started
    };
  } finally {
    abort.dispose();
  }
}
