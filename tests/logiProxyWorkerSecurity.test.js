import { describe, expect, it, vi } from 'vitest';
import worker, { normalizeFreeChatPayload } from '../services/logi-proxy/src/worker.js';
import { signJwt } from '../services/logi-proxy/src/auth.js';
import * as posthog from '../services/logi-proxy/src/posthog.js';
import { buildLogiToolDefinitions } from '../shared/logi/apexLogAiContext.js';
import { buildLogiClarificationTool } from '../shared/logi/logiClarification.js';
import { buildLogiArtifactTools } from '../shared/logi/logiArtifacts.js';
import { buildLogiSurfaceToolDefinitions, getLogiChatProfile } from '../shared/logi/logiChatProfiles.js';
import { buildLogiViewTool } from '../shared/logi/logiViewTools.js';

const CONFIG = { freeModelAllowlist: ['openrouter/free-safe'] };

describe('logi proxy free chat payload', () => {
  it('confirms the images posted to the provider while passing through the response stream', async () => {
    const secret = 'jwt-signing-key-for-vision-test';
    const token = await signJwt('550e8400-e29b-41d4-a716-446655440000', secret, 900, { scopes: ['logi:use', 'logi:free'] });
    const image = { type: 'image_url', image_url: { url: 'data:image/png;base64,iVBORw0KGgo=' } };
    const sse = 'data: {"choices":[{"delta":{"content":"An image."}}]}\n\ndata: [DONE]\n\n';
    const config = vi.spyOn(posthog, 'fetchAdvisorConfigPayload').mockResolvedValue({ ...CONFIG, enabled: true });
    const upstream = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(sse, { headers: { 'content-type': 'text/event-stream' } }));
    try {
      const request = new Request('https://proxy.example/v1/chat', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model: 'openrouter/free-safe', stream: true, messages: [{ role: 'user', content: [image] }] })
      });
      const response = await worker.fetch(request, {
        JWT_SIGNING_SECRET: secret, OPENROUTER_API_KEY: 'test-key',
        LOGI_FREE_IMAGE_FALLBACKS: 'vision/alternate:free,vision/not-free,openrouter/free'
      });
      expect(response.status).toBe(200);
      expect(response.headers.get('x-sfoc-logi-image-count')).toBe('1');
      expect(JSON.parse(upstream.mock.calls[0][1].body)).toMatchObject({
        models: ['openrouter/free-safe', 'vision/alternate:free', 'openrouter/free'],
        messages: [{ role: 'user', content: [image] }]
      });
      expect(await response.text()).toBe(sse);
    } finally {
      upstream.mockRestore();
      config.mockRestore();
    }
  });

  it('forwards only bounded inline raster images in user messages', () => {
    const image = { type: 'image_url', image_url: { url: 'data:image/png;base64,iVBORw0KGgo=' } };
    const payload = (messages) => normalizeFreeChatPayload({ model: 'openrouter/free-safe', messages }, CONFIG);
    const images = Array(8).fill(image);
    expect(payload([{ role: 'user', content: [{ type: 'text', text: 'Compare' }, ...images] }]).messages[0].content).toHaveLength(9);
    expect(payload([{ role: 'user', content: images }])?.messages[0].content).toEqual(images);
    expect(payload([{ role: 'user', content: [...images, image] }])).toBeNull();
    expect(payload([{ role: 'assistant', content: [image] }])).toBeNull();
    expect(payload([{ role: 'user', content: [{ ...image, image_url: { url: 'https://example.com/image.png' } }] }])).toBeNull();
    expect(payload([{ role: 'user', content: [{ ...image, image_url: { url: 'data:image/svg+xml;base64,PHN2Zz4=' } }] }])).toBeNull();
  });

  it('accepts the complete viewer tool set and still rejects excessive tool definitions', () => {
    const profile = getLogiChatProfile('logi.apex-log-viewer');
    const tools = [
      ...buildLogiSurfaceToolDefinitions(profile, { canApply: true, canNavigate: true, enableOperations: true }),
      ...buildLogiToolDefinitions({ allowOrgQuery: true }),
      buildLogiViewTool(), buildLogiClarificationTool(), ...buildLogiArtifactTools()
    ];
    const payload = { model: 'openrouter/free-safe', messages: [{ role: 'user', content: 'Help' }], tools };
    expect(tools.length).toBeGreaterThan(12);
    expect(normalizeFreeChatPayload(payload, CONFIG)?.tools).toHaveLength(tools.length);
    expect(normalizeFreeChatPayload({ ...payload, tools: Array(33).fill(tools[0]) }, CONFIG)).toBeNull();
  });
  it('accepts the full Apex Log Viewer tool set including local results', () => {
    const tools = [...buildLogiToolDefinitions({ allowOrgQuery: true }), buildLogiClarificationTool(), ...buildLogiArtifactTools()];
    const result = normalizeFreeChatPayload({ model: 'openrouter/free-safe', messages: [{ role: 'user', content: 'Make a report' }], tools }, CONFIG);
    expect(result.tools).toHaveLength(12);
    expect(result.tools.some((tool) => tool.function.name === 'prepare_logi_result')).toBe(true);
  });
  it('rebuilds the allowlisted request and drops arbitrary client fields', () => {
    const result = normalizeFreeChatPayload(
      {
        models: ['openrouter/free-safe'],
        messages: [{ role: 'user', content: 'Analiza este error' }],
        max_tokens: 999999,
        stream: true,
        api_key: 'must-not-leave-the-extension',
        provider: { order: ['untrusted'] }
      },
      CONFIG
    );

    expect(result).toEqual({
      model: 'openrouter/free-safe',
      messages: [{ role: 'user', content: 'Analiza este error' }],
      max_tokens: 8192,
      stream: true
    });
  });

  it('rejects a model outside the server allowlist', () => {
    expect(
      normalizeFreeChatPayload(
        { models: ['attacker/model'], messages: [{ role: 'user', content: 'x' }] },
        CONFIG, ['attacker/model']
      )
    ).toBeNull();
  });

  it('keeps the existing model list for text conversations', () => {
    const result = normalizeFreeChatPayload(
      { model: 'openrouter/free-safe', messages: [{ role: 'user', content: 'Hello' }] },
      CONFIG, ['vision/alternate:free']
    );
    expect(result.model).toBe('openrouter/free-safe');
    expect(result.models).toBeUndefined();
  });

  it('does not allow a malformed message or arbitrary role', () => {
    expect(
      normalizeFreeChatPayload(
        { model: 'openrouter/free-safe', messages: [{ role: 'developer', content: 'x' }] },
        CONFIG
      )
    ).toBeNull();
  });

  it('preserves a bounded assistant tool call and its matching response', () => {
    const messages = [
      { role: 'user', content: 'Help me' },
      { role: 'assistant', content: '', tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'ask_user_questions', arguments: '{"questions":[]}' }, extra: 'drop' }] },
      { role: 'tool', tool_call_id: 'call_1', content: '{"ok":true}', private: 'drop' }
    ];
    const result = normalizeFreeChatPayload({ model: 'openrouter/free-safe', messages }, CONFIG);
    expect(result.messages).toEqual([
      messages[0],
      { role: 'assistant', content: '', tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'ask_user_questions', arguments: '{"questions":[]}' } }] },
      { role: 'tool', tool_call_id: 'call_1', content: '{"ok":true}' }
    ]);
  });
  it('rejects orphaned, unmatched or malformed tool messages', () => {
    const payload = (messages) => normalizeFreeChatPayload({ model: 'openrouter/free-safe', messages }, CONFIG);
    const call = { role: 'assistant', content: '', tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'ask_user_questions', arguments: '{}' } }] };
    expect(payload([{ role: 'tool', tool_call_id: 'call_1', content: 'x' }])).toBeNull();
    expect(payload([call, { role: 'tool', tool_call_id: 'other', content: 'x' }])).toBeNull();
    expect(payload([call, { role: 'user', content: 'x' }])).toBeNull();
    expect(payload([{ ...call, tool_calls: [{ ...call.tool_calls[0], function: { name: 'ask_user_questions', arguments: 'not json' } }] }])).toBeNull();
  });
});
