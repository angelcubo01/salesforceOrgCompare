import { describe, expect, it } from 'vitest';
import { normalizeFreeChatPayload } from '../services/logi-proxy/src/worker.js';

const CONFIG = { freeModelAllowlist: ['openrouter/free-safe'] };

describe('logi proxy free chat payload', () => {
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
});
