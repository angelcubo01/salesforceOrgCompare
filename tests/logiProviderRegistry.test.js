import { describe, expect, it } from 'vitest';
import {
  getLogiProviderDefinition,
  normalizeLogiProviderBaseUrl,
  originPatternForLogiProvider
} from '../shared/logi/logiProviderRegistry.js';

describe('Logi provider registry', () => {
  it('contains the supported named providers', () => {
    expect(getLogiProviderDefinition('openai')?.defaultBaseUrl).toContain('api.openai.com');
    expect(getLogiProviderDefinition('anthropic')?.authTypes).toContain('x-api-key');
    expect(getLogiProviderDefinition('gemini')?.authTypes).toContain('api-key');
  });

  it('only accepts HTTPS endpoints, except explicit loopback development servers', () => {
    expect(normalizeLogiProviderBaseUrl('https://llm.example/v1/')).toBe('https://llm.example/v1');
    expect(normalizeLogiProviderBaseUrl('http://localhost:11434/v1')).toBe('http://localhost:11434/v1');
    expect(normalizeLogiProviderBaseUrl('http://llm.example/v1')).toBeNull();
  });

  it('rejects credentials and URL fragments or query strings', () => {
    expect(normalizeLogiProviderBaseUrl('https://key@llm.example/v1')).toBeNull();
    expect(normalizeLogiProviderBaseUrl('https://llm.example/v1?secret=x')).toBeNull();
    expect(normalizeLogiProviderBaseUrl('https://llm.example/v1#secret')).toBeNull();
    expect(originPatternForLogiProvider('https://llm.example/v1')).toBe('https://llm.example/*');
  });
});
