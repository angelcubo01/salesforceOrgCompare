import { describe, expect, it } from 'vitest';
import { normalizeFreeChatPayload } from '../services/logi-proxy/src/worker.js';
import { buildLogiToolDefinitions } from '../shared/logi/apexLogAiContext.js';
import { buildLogiClarificationTool } from '../shared/logi/logiClarification.js';
import { buildLogiArtifactTools } from '../shared/logi/logiArtifacts.js';
import { buildLogiSurfaceToolDefinitions, getLogiChatProfile } from '../shared/logi/logiChatProfiles.js';
import { buildLogiViewTool } from '../shared/logi/logiViewTools.js';

const CONFIG = { freeModelAllowlist: ['openrouter/free-safe'] };

describe('logi proxy free chat payload', () => {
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
        CONFIG
      )
    ).toBeNull();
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
