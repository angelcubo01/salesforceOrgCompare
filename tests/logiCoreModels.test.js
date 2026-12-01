import { afterEach, describe, expect, it } from 'vitest';
import {
  getModelCapabilities,
  isToolsUnsupportedError,
  recordLearnedToolSupport,
  resetLearnedCapabilitiesForTests
} from '../shared/logi/logiModelCapabilities.js';
import { LOGI_PROVIDER_DEFINITIONS, logiProviderRequiresKey } from '../shared/logi/logiProviderRegistry.js';
import {
  dedupeLogiModels,
  normalizeSelectedModelByProvider,
  resolveLogiProviderModel
} from '../shared/logi/logiModelResolution.js';
import {
  estimateLogiCost,
  normalizeNativeModelId,
  resolveNativeModelPricing
} from '../shared/logi/logiModelPricing.js';

afterEach(() => resetLearnedCapabilitiesForTests());

describe('getModelCapabilities', () => {
  it('returns the five documented flags', () => {
    expect(Object.keys(getModelCapabilities('openai', 'gpt-4o')).sort()).toEqual(
      ['jsonMode', 'reasoning', 'streaming', 'tools', 'usage']
    );
  });

  it('Gemini declares tools:false (tool stream shape unverified)', () => {
    expect(getModelCapabilities('gemini', 'gemini-2.5-pro').tools).toBe(false);
    expect(LOGI_PROVIDER_DEFINITIONS.gemini.capabilities.tools).toBe(false);
  });

  it('OpenRouter :free models do not claim tools or JSON, paid ones do', () => {
    const free = getModelCapabilities('openrouter', 'openai/gpt-oss-20b:free');
    expect(free.tools).toBe(false);
    expect(free.jsonMode).toBe(false);
    const paid = getModelCapabilities('openrouter', 'anthropic/claude-sonnet-4');
    expect(paid.tools).toBe(true);
    expect(paid.jsonMode).toBe(true);
  });

  it('OpenAI / Anthropic declare tools and usage; reasoning families are flagged', () => {
    expect(getModelCapabilities('openai', 'gpt-4o')).toMatchObject({ tools: true, usage: true, reasoning: false });
    expect(getModelCapabilities('openai', 'o3-mini').reasoning).toBe(true);
    expect(getModelCapabilities('anthropic', 'claude-opus-5-5')).toMatchObject({ tools: true, usage: true, reasoning: true });
  });

  it('non-chat ids never claim tools', () => {
    expect(getModelCapabilities('openai', 'text-embedding-3-small')).toMatchObject({ tools: false, streaming: false });
  });

  it('listing parameters and learned/probed results override defaults', () => {
    expect(getModelCapabilities('openrouter', 'x/y:free', { supportedParameters: ['tools', 'response_format'] })).toMatchObject({ tools: true, jsonMode: true });
    expect(getModelCapabilities('openai', 'gpt-4o', { probed: { tools: false } }).tools).toBe(false);
    recordLearnedToolSupport('openai-compatible', 'llama3.1', 'http://localhost:11434/v1', false);
    expect(getModelCapabilities('openai-compatible', 'llama3.1', { baseUrl: 'http://localhost:11434/v1' }).tools).toBe(false);
    expect(getModelCapabilities('openai-compatible', 'llama3.1', { baseUrl: 'http://other:1/v1' }).tools).toBe(true);
  });

  it('unknown providers get conservative flags', () => {
    expect(getModelCapabilities('nope', 'm')).toMatchObject({ tools: false, jsonMode: false });
  });

  it('detects "tools not supported" provider errors but not unrelated 400s', () => {
    expect(isToolsUnsupportedError(new Error('LOGI_PROVIDER_HTTP_400: registry.ollama.ai/library/gemma does not support tools'))).toBe(true);
    expect(isToolsUnsupportedError(new Error('LOGI_PROVIDER_HTTP_404: No endpoints found that support tool use'))).toBe(true);
    expect(isToolsUnsupportedError(new Error('LOGI_PROVIDER_HTTP_400: max_tokens too large'))).toBe(false);
    expect(isToolsUnsupportedError(new Error('LOGI_PROVIDER_HTTP_401: does not support tools'))).toBe(false);
  });
});

describe('keyless providers (Ollama)', () => {
  it('only openai-compatible with authType none is keyless', () => {
    expect(logiProviderRequiresKey('openai-compatible', 'none')).toBe(false);
    expect(logiProviderRequiresKey('openai-compatible', 'bearer')).toBe(true);
    expect(logiProviderRequiresKey('openai', 'none')).toBe(true);
    expect(logiProviderRequiresKey('anthropic', 'none')).toBe(true);
  });
});

describe('resolveLogiProviderModel (one model-resolution function)', () => {
  const provider = { id: 'openai-default', model: 'gpt-4o', models: ['gpt-4o', 'gpt-4o-mini', 'gpt-4o', ' '] };

  it('dedupes the catalog and starts with the resolved model', () => {
    const r = resolveLogiProviderModel(provider);
    expect(r.model).toBe('gpt-4o');
    expect(r.models).toEqual(['gpt-4o', 'gpt-4o-mini']);
  });

  it('falls back to models[0] when no model is configured (summarize bug)', () => {
    const r = resolveLogiProviderModel({ id: 'a', model: '', models: ['m1', 'm2'] });
    expect(r.model).toBe('m1');
    expect(r.source).toBe('first');
  });

  it('returns null only when there is no model at all', () => {
    expect(resolveLogiProviderModel({ id: 'a', model: '', models: [] }).model).toBeNull();
    expect(resolveLogiProviderModel(null).model).toBeNull();
  });

  it('precedence: requested > per-provider selection > configured', () => {
    const selectedByProvider = { 'openai-default': 'gpt-4o-mini' };
    expect(resolveLogiProviderModel(provider, { selectedByProvider }).model).toBe('gpt-4o-mini');
    expect(resolveLogiProviderModel(provider, { selectedByProvider, requested: 'gpt-4o' }).model).toBe('gpt-4o');
    expect(resolveLogiProviderModel(provider, { requested: '__auto__' }).model).toBe('gpt-4o');
  });

  it('a selection of ANOTHER provider never leaks in', () => {
    const selectedByProvider = { 'anthropic-default': 'claude-opus-5-5' };
    expect(resolveLogiProviderModel(provider, { selectedByProvider }).model).toBe('gpt-4o');
  });

  it('custom ids are accepted only when allowed', () => {
    expect(resolveLogiProviderModel(provider, { requested: 'my-finetune' }).model).toBe('my-finetune');
    expect(resolveLogiProviderModel(provider, { requested: 'my-finetune', allowCustom: false }).model).toBe('gpt-4o');
    expect(resolveLogiProviderModel(provider, { requested: 'bad id with spaces' }).model).toBe('gpt-4o');
  });

  it('helpers normalise lists and maps', () => {
    expect(dedupeLogiModels(['a', 'b', 'a', '', null])).toEqual(['a', 'b']);
    expect(normalizeSelectedModelByProvider({ 'openai-default': 'gpt-4o', '': 'x', bad: 'has space' })).toEqual({ 'openai-default': 'gpt-4o' });
    expect(normalizeSelectedModelByProvider('nope')).toEqual({});
  });
});

describe('native model pricing (cost_source table | unknown, never invented)', () => {
  it('normalizes vendor prefixes, snapshots and dots', () => {
    expect(normalizeNativeModelId('anthropic', 'claude-sonnet-4-20250514')).toBe('claude-sonnet-4');
    expect(normalizeNativeModelId('anthropic', 'anthropic/claude-3.5-sonnet')).toBe('claude-3-5-sonnet');
    expect(normalizeNativeModelId('gemini', 'models/gemini-2.5-pro')).toBe('gemini-2.5-pro');
    expect(normalizeNativeModelId('openai', 'gpt-4o-mini-2024-07-18')).toBe('gpt-4o-mini');
  });

  it('prices known native ids per provider', () => {
    expect(resolveNativeModelPricing('openai', 'gpt-4o-mini')).toMatchObject({ promptPer1M: 0.15, completionPer1M: 0.6 });
    expect(resolveNativeModelPricing('anthropic', 'claude-opus-5-5')).toMatchObject({ promptPer1M: 4, completionPer1M: 20 });
    expect(resolveNativeModelPricing('gemini', 'gemini-2.5-flash')).toMatchObject({ promptPer1M: 0.3 });
  });

  it('estimates from tokens with cost_source table', () => {
    const r = estimateLogiCost({ provider: 'openai', model: 'gpt-4o-mini', usage: { prompt_tokens: 1_000_000, completion_tokens: 1_000_000 } });
    expect(r).toEqual({ cost: 0.75, costSource: 'table' });
  });

  it('applies the long-prompt tier', () => {
    const r = estimateLogiCost({ provider: 'gemini', model: 'gemini-2.5-pro', usage: { prompt_tokens: 300_000, completion_tokens: 0 } });
    expect(r.cost).toBeCloseTo(0.75, 6);
  });

  it('unknown models give no cost at all, not a guess', () => {
    for (const input of [
      { provider: 'openai', model: 'gpt-unknown', usage: { prompt_tokens: 10, completion_tokens: 5 } },
      { provider: 'openai-compatible', model: 'llama3', usage: { prompt_tokens: 10, completion_tokens: 5 } },
      { provider: 'anthropic', model: 'claude-opus-5-5', usage: null }
    ]) {
      const r = estimateLogiCost(input);
      expect(r.costSource).toBe('unknown');
      expect(r).not.toHaveProperty('cost');
    }
  });

  it('a provider-reported cost wins; :free models cost 0', () => {
    expect(estimateLogiCost({ provider: 'openrouter', model: 'a/b', usage: { prompt_tokens: 1, completion_tokens: 1 }, providerCost: 0.002 }))
      .toEqual({ cost: 0.002, costSource: 'provider' });
    expect(estimateLogiCost({ provider: 'openrouter', model: 'a/b:free', usage: {} })).toEqual({ cost: 0, costSource: 'table' });
  });
});
