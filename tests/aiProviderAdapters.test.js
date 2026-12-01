import { describe, expect, it } from 'vitest';
import { buildAiProviderRequest, textDeltaFromProviderEvent } from '../shared/logi/aiProviderAdapters.js';

const config = { baseUrl: 'https://api.example/v1', apiKey: 'key', authType: 'bearer', model: 'model-a' };
const request = { messages: [{ role: 'system', content: 'rules' }, { role: 'user', content: 'hello' }] };

describe('AI provider adapters', () => {
  it('forces stateless OpenAI Responses requests', () => {
    const built = buildAiProviderRequest('openai', config, request);
    expect(built.url).toBe('https://api.example/v1/responses');
    expect(built.body.store).toBe(false);
    expect(built.body.stream).toBe(true);
    expect(built.body.instructions).toBe('rules');
  });
  it('uses stateless Gemini Interactions and provider-specific SSE deltas', () => {
    const built = buildAiProviderRequest('gemini', { ...config, authType: 'api-key' }, request);
    expect(built.body.store).toBe(false);
    expect(textDeltaFromProviderEvent('gemini', { event_type: 'step.delta', delta: { type: 'text', text: 'Hi' } })).toBe('Hi');
  });
  it('normalizes Anthropic and compatible streaming text', () => {
    expect(textDeltaFromProviderEvent('anthropic', { type: 'content_block_delta', delta: { text: 'Hi' } })).toBe('Hi');
    expect(textDeltaFromProviderEvent('openai-compatible', { choices: [{ delta: { content: 'Hi' } }] })).toBe('Hi');
  });

  it('maps canonical tools to each native request without changing the provider', () => {
    const tools = [{ type: 'function', function: {
      name: 'fetch_log_lines', description: 'Read evidence', parameters: { type: 'object', properties: {} }
    } }];
    const openai = buildAiProviderRequest('openai', config, { ...request, tools });
    const anthropic = buildAiProviderRequest('anthropic', { ...config, authType: 'x-api-key' }, { ...request, tools });
    const compatible = buildAiProviderRequest('openai-compatible', config, { ...request, tools });
    expect(openai.body.tools[0]).toMatchObject({ type: 'function', name: 'fetch_log_lines' });
    expect(anthropic.body.tools[0]).toMatchObject({ name: 'fetch_log_lines', input_schema: { type: 'object' } });
    expect(anthropic.headers['anthropic-dangerous-direct-browser-access']).toBe('true');
    expect(compatible.body.tools[0].function.name).toBe('fetch_log_lines');
  });
});
