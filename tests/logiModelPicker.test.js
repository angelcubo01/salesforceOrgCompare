import { describe, expect, it } from 'vitest';
import { buildLogiModelGroups, logiModelSelectionPayload } from '../code/lib/logi/logiModelPicker.js';

const config = {
  allowedModes: ['free', 'byok'], logiMode: 'byok', modeFallback: false,
  modes: { byok: { allowModelPickerInChat: true, allowCustomModelId: true, allowedModels: ['legacy/model'] } },
  userSettings: { logiProviderId: 'openai-card', logiSelectedModelByProvider: { 'openai-card': 'gpt-4o-mini' }, hasByokKey: false }
};
const providers = [
  { id: 'openai-card', name: 'OpenAI account', provider: 'openai', configured: true, model: 'gpt-4o', models: ['gpt-4o', 'gpt-4o-mini'] },
  { id: 'gemini-card', name: 'Gemini account', provider: 'gemini', configured: true, model: 'gemini-2.5-flash', models: [] },
  { id: 'unsaved', name: 'No model', provider: 'openai', configured: true, model: '', models: ['not-persisted'] },
  { id: 'no-key', name: 'No credentials', provider: 'openai', configured: false, model: 'gpt-4o' }
];

describe('Logi model picker', () => {
  it('groups free and configured providers, keeping model selection per provider', () => {
    const groups = buildLogiModelGroups(config, providers);
    expect(groups.map((group) => group.id)).toEqual(['free', 'openai-card', 'gemini-card']);
    expect(groups[0].models[0].selected).toBe(false);
    expect(groups[1].models).toEqual([{ id: 'gpt-4o-mini', selected: true }, { id: 'gpt-4o', selected: false }]);
    expect(groups[2].models).toEqual([{ id: 'gemini-2.5-flash', selected: false }]);
  });
  it('marks Free when it is the effective mode or a fallback', () => {
    for (const variant of [{ ...config, logiMode: 'free' }, { ...config, modeFallback: true }]) {
      const groups = buildLogiModelGroups(variant, providers);
      expect(groups[0].models[0].selected).toBe(true);
      expect(groups.slice(1).flatMap((group) => group.models).some((model) => model.selected)).toBe(false);
    }
  });
  it('honors feature flags and excludes invalid or unconfigured providers', () => {
    expect(buildLogiModelGroups({ ...config, allowedModes: ['free'] }, providers).map((group) => group.id)).toEqual(['free']);
    const locked = buildLogiModelGroups({ ...config, modes: { byok: { allowModelPickerInChat: false } } }, providers);
    expect(locked.find((group) => group.id === 'openai-card').models).toHaveLength(1);
    expect(locked.find((group) => group.id === 'openai-card').allowCustom).toBe(false);
  });
  it('supports legacy OpenRouter without exposing credentials', () => {
    const groups = buildLogiModelGroups({ ...config, userSettings: { hasByokKey: true, logiByokModels: ['legacy/model'], logiSelectedByokModel: 'legacy/model' } }, providers);
    expect(groups.find((group) => group.kind === 'legacy').models[0].selected).toBe(true);
    expect(JSON.stringify(groups)).not.toContain('apiKey');
  });
  it('creates explicit validated settings patches', () => {
    const groups = buildLogiModelGroups(config, providers);
    expect(logiModelSelectionPayload(groups[0])).toEqual({ logiMode: 'free', logiProviderId: null });
    expect(logiModelSelectionPayload(groups[1], 'gpt-4o')).toEqual({ logiMode: 'byok', logiProviderId: 'openai-card', logiSelectedByokModel: 'gpt-4o' });
    expect(logiModelSelectionPayload(groups[1], 'invalid model')).toBeNull();
  });
});
