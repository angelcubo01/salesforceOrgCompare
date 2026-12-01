import { describe, expect, it } from 'vitest';
import { buildLogiProviderViewModel, PROVIDER_ORDER, providerIdFor } from '../popup/logi/logiSettingsModel.js';
import { getTranslationDictionaries } from '../shared/i18n.js';

const saved = (type, over = {}) => ({ id: providerIdFor(type), configured: true, authType: 'bearer', keySuffix: 'abcd', model: 'm', ...over });
const view = (type, o = {}) => buildLogiProviderViewModel({
  type, savedProviders: [], activeProviderId: null, expandedType: null, verified: new Set(), providerLabel: 'OpenAI', ...o
});

describe('Logi settings option rows', () => {
  it('uses one stable id per provider type', () => {
    expect(PROVIDER_ORDER).toEqual(['openai', 'anthropic', 'gemini', 'openrouter', 'openai-compatible']);
    expect(providerIdFor('openai')).toBe('openai-default');
  });

  describe('Free row', () => {
    it('is "in use" and expanded when no provider is active and it is selected', () => {
      expect(view(null)).toMatchObject({ badge: 'inUse', expanded: true, active: true, detailKey: 'settings.logi.freeSelected' });
    });
    it('is a plain "free" option when a provider is active', () => {
      expect(view(null, { activeProviderId: 'openai-default', expandedType: 'openai' })).toMatchObject({ badge: 'free', expanded: false, active: false, detailKey: '' });
    });
  });

  describe('provider rows', () => {
    it('expands only the selected row (its form is shown right below it)', () => {
      expect(view('openai', { expandedType: 'openai' }).expanded).toBe(true);
      expect(view('anthropic', { expandedType: 'openai' }).expanded).toBe(false);
    });
    it('starts as not configured and explains what is missing', () => {
      expect(view('openai', { expandedType: 'openai' })).toMatchObject({ badge: 'notConfigured', detailKey: 'settings.logi.statusSavePending' });
    });
    it('is "configured" once saved and asks for a connection test', () => {
      expect(view('openai', { savedProviders: [saved('openai')] })).toMatchObject({ badge: 'configured', detailKey: 'settings.logi.statusNeedsTest' });
    });
    it('is "verified" after the test passed in this session', () => {
      expect(view('openai', { savedProviders: [saved('openai')], verified: new Set(['openai-default']) }))
        .toMatchObject({ badge: 'verified', detailKey: 'settings.logi.statusTestPassed' });
    });
    it('is "in use" with the provider name when Logi uses it', () => {
      expect(view('openai', { savedProviders: [saved('openai')], activeProviderId: 'openai-default', providerLabel: 'OpenAI' }))
        .toMatchObject({ badge: 'inUse', active: true, detailKey: 'settings.logi.activeNotice', detailValues: { provider: 'OpenAI' } });
    });
    it('never shows "in use" for a provider that lost its key', () => {
      expect(view('openai', { savedProviders: [saved('openai', { configured: false })], activeProviderId: 'openai-default' }).badge).toBe('notConfigured');
    });
    it('treats a keyless local server as configured', () => {
      expect(view('openai-compatible', { savedProviders: [saved('openai-compatible', { configured: false, authType: 'none' })] }))
        .toMatchObject({ badge: 'configured', detailKey: 'settings.logi.statusConfiguredKeyless' });
    });
  });

  it('every key the rows can show exists in both languages', () => {
    const { es, en } = getTranslationDictionaries();
    const keys = new Set();
    for (const type of [null, ...PROVIDER_ORDER]) {
      for (const savedProviders of [[], [saved(type || 'openai')], [saved(type || 'openai', { configured: false, authType: 'none' })]]) {
        for (const verified of [new Set(), new Set([providerIdFor(type || 'openai')])]) {
          for (const activeProviderId of [null, providerIdFor(type || 'openai')]) {
            const v = view(type, { savedProviders, verified, activeProviderId, expandedType: type });
            if (v.detailKey) keys.add(v.detailKey);
            keys.add(`settings.logi.badge.${v.badge}`);
          }
        }
      }
    }
    for (const key of keys) {
      expect(es[key], `es ${key}`).toBeTruthy();
      expect(en[key], `en ${key}`).toBeTruthy();
    }
  });
});
