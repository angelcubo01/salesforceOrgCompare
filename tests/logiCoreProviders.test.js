import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import './setup.js';
import {
  deleteLogiProviderSetting,
  getLogiProviderSettings,
  listLogiProviderModels,
  manifestPatternCoversOrigin,
  resetLogiProviderModelCacheForTests,
  saveLogiProviderSetting,
  testLogiProviderSetting,
  LOGI_PROVIDER_SETTINGS_KEY,
  LOGI_PROVIDER_TEST_MAX_TOKENS
} from '../background/logi/logiProviderSettings.js';
import {
  isDirectProviderAllowed,
  resolveLogiExecution,
  runLogiCompletion
} from '../background/logi/logiExecution.js';
import { parseLogiAdvisorConfig } from '../shared/logi/apexLogAiAdvisorConfig.js';
import { normalizeLogiUserSettings, resetLogiUserSettingsForTests, saveLogiUserSettings, loadLogiUserSettings } from '../shared/logi/logiUserSettings.js';
import { resetLearnedCapabilitiesForTests } from '../shared/logi/logiModelCapabilities.js';
import { createLogiCustomQuickAction, resetLogiQuickActionPromptsForTests, saveLogiQuickActionPrompt, getLogiQuickActionPromptsSnapshot } from '../shared/logi/logiQuickActionPrompts.js';
import { enrichLocalToolResult, formatOrgQueryToolResult, getDefaultQuickActionUserMessage, quickActionUserMessage } from '../shared/logi/apexLogAiContext.js';
import { buildLogiComparisonSummarySystemPrompt, LOGI_COMPARISON_HEADINGS } from '../background/logi/apexLogAiAdvisor.js';

const MANIFEST_HOSTS = ['https://*.salesforce.com/*', 'https://openrouter.ai/*', 'https://sfoc-logi-proxy.angelpicadocuadrado.workers.dev/*'];

/** chrome.permissions mock (tests/setup.js has none). */
function installPermissions({ granted = true } = {}) {
  const removed = [];
  chrome.permissions = {
    contains: vi.fn(async () => granted),
    request: vi.fn(async () => granted),
    remove: vi.fn(async ({ origins }) => { removed.push(...origins); return true; })
  };
  chrome.runtime.getManifest = () => ({ version: '1', name: 'x', host_permissions: MANIFEST_HOSTS });
  return { removed };
}

const card = (overrides = {}) => ({
  id: 'openai-default', provider: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1',
  apiKey: 'sk-test-key-1234', model: 'gpt-4o', authType: 'bearer', ...overrides
});

beforeEach(async () => {
  await chrome.storage.local.clear();
  resetLogiProviderModelCacheForTests();
  resetLogiUserSettingsForTests();
  resetLearnedCapabilitiesForTests();
  resetLogiQuickActionPromptsForTests();
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('saving a provider: key safety and re-save', () => {
  it('stores credentials without a model so models can be loaded before activation', async () => {
    installPermissions();
    const saved = await saveLogiProviderSetting(card({ model: '', models: [] }));
    expect(saved).toMatchObject({ configured: true, model: '', models: [] });
    expect((await getLogiProviderSettings())[0].apiKey).toBe('sk-test-key-1234');
  });

  it('invalidates the model and catalog when credentials change', async () => {
    installPermissions();
    await saveLogiProviderSetting(card({ models: ['gpt-4o'] }));
    const saved = await saveLogiProviderSetting(card({ apiKey: 'sk-replaced-key-9999', model: 'gpt-4o' }));
    expect(saved).toMatchObject({ model: '', models: [] });
  });

  it('SECURITY: an empty key is NOT kept when the base URL origin changes', async () => {
    installPermissions();
    await saveLogiProviderSetting(card({ provider: 'openai-compatible', id: 'custom', baseUrl: 'https://llm.good.example/v1' }));
    await expect(
      saveLogiProviderSetting({ id: 'custom', provider: 'openai-compatible', baseUrl: 'https://attacker.example/v1', apiKey: '', model: 'm' })
    ).rejects.toThrow('LOGI_PROVIDER_KEY_REQUIRED');
    // the stored config still points at the original host
    const [stored] = await getLogiProviderSettings();
    expect(stored.baseUrl).toBe('https://llm.good.example/v1');
  });

  it('SECURITY: omitting apiKey entirely behaves the same', async () => {
    installPermissions();
    await saveLogiProviderSetting(card({ provider: 'openai-compatible', id: 'custom', baseUrl: 'https://llm.good.example/v1' }));
    const { apiKey: _omit, ...withoutKey } = card({ provider: 'openai-compatible', id: 'custom', baseUrl: 'https://other.example/v1' });
    await expect(saveLogiProviderSetting(withoutKey)).rejects.toThrow('LOGI_PROVIDER_KEY_REQUIRED');
  });

  it('keeps the stored key when the origin is unchanged (path change is fine)', async () => {
    installPermissions();
    await saveLogiProviderSetting(card());
    await saveLogiProviderSetting(card({ apiKey: '', model: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1/' }));
    const [stored] = await getLogiProviderSettings();
    expect(stored.apiKey).toBe('sk-test-key-1234');
    expect(stored.model).toBe('gpt-4o-mini');
  });

  it('a different provider type never inherits the stored key', async () => {
    installPermissions();
    await saveLogiProviderSetting(card());
    await expect(saveLogiProviderSetting({ id: 'openai-default', provider: 'anthropic', baseUrl: 'https://api.openai.com/v1', apiKey: '', model: 'x', authType: 'x-api-key' })).rejects.toThrow('LOGI_PROVIDER_KEY_REQUIRED');
  });

  it('re-saving keeps modelsEndpoint and customHeaderName', async () => {
    installPermissions();
    await saveLogiProviderSetting({
      id: 'custom', provider: 'openai-compatible', baseUrl: 'https://llm.example/v1', apiKey: 'k', model: 'm',
      authType: 'custom', customHeaderName: 'X-Api-Token', modelsEndpoint: 'https://llm.example/v1/catalog', models: ['a', 'b']
    });
    await saveLogiProviderSetting({ id: 'custom', provider: 'openai-compatible', baseUrl: 'https://llm.example/v1', apiKey: '', model: 'm2' });
    const [stored] = await getLogiProviderSettings();
    expect(stored).toMatchObject({ authType: 'custom', customHeaderName: 'x-api-token', modelsEndpoint: 'https://llm.example/v1/catalog', model: 'm2' });
    expect(stored.models).toEqual(['a', 'b']);
  });

  it('a models endpoint on another origin is rejected (it would receive the credentials)', async () => {
    installPermissions();
    await expect(saveLogiProviderSetting({
      id: 'custom', provider: 'openai-compatible', baseUrl: 'https://llm.example/v1', apiKey: 'k', model: 'm', modelsEndpoint: 'https://evil.example/models'
    })).rejects.toThrow('LOGI_PROVIDER_INVALID');
  });

  it('dedupes the stored model catalog', async () => {
    installPermissions();
    await saveLogiProviderSetting(card({ models: ['gpt-4o', 'gpt-4o', 'gpt-4o-mini', ' '] }));
    expect((await getLogiProviderSettings())[0].models).toEqual(['gpt-4o', 'gpt-4o-mini']);
  });

  it('a keyless OpenAI-compatible config (Ollama, authType none) validates and is usable', async () => {
    installPermissions();
    const saved = await saveLogiProviderSetting({
      id: 'ollama', provider: 'openai-compatible', baseUrl: 'http://localhost:11434/v1', authType: 'none', model: 'llama3.1'
    });
    expect(saved.configured).toBe(true);
    expect(saved.keySuffix).toBe('');
    // every other provider still needs a key
    await expect(saveLogiProviderSetting({ id: 'o', provider: 'openai', baseUrl: 'https://api.openai.com/v1', authType: 'bearer', model: 'x' })).rejects.toThrow('LOGI_PROVIDER_KEY_REQUIRED');
    await expect(saveLogiProviderSetting({ id: 'a', provider: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', authType: 'none', model: 'x' })).rejects.toThrow('LOGI_PROVIDER_KEY_REQUIRED');
  });

  it('requires the host permission', async () => {
    installPermissions({ granted: false });
    await expect(saveLogiProviderSetting(card())).rejects.toThrow('LOGI_PROVIDER_HOST_PERMISSION_DENIED');
  });
});

describe('model cache', () => {
  function modelsFetch(models) {
    return vi.fn(async () => new Response(JSON.stringify({ data: models.map((id) => ({ id })) }), { status: 200 }));
  }

  it('is invalidated on save and on delete', async () => {
    installPermissions();
    await saveLogiProviderSetting(card());
    const fetchMock = modelsFetch(['gpt-4o', 'gpt-4o-mini']);
    vi.stubGlobal('fetch', fetchMock);
    await listLogiProviderModels('openai-default');
    await listLogiProviderModels('openai-default');
    expect(fetchMock).toHaveBeenCalledTimes(1); // cached
    await saveLogiProviderSetting(card({ apiKey: 'sk-new-key-5678' }));
    await listLogiProviderModels('openai-default');
    expect(fetchMock).toHaveBeenCalledTimes(2); // save invalidated it
    await deleteLogiProviderSetting('openai-default');
    await saveLogiProviderSetting(card());
    await listLogiProviderModels('openai-default');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await listLogiProviderModels('openai-default', { force: true });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('filters non-chat OpenAI models, strips Gemini "models/" and dedupes', async () => {
    installPermissions();
    await saveLogiProviderSetting(card());
    vi.stubGlobal('fetch', modelsFetch(['gpt-4o', 'text-embedding-3-small', 'whisper-1', 'gpt-4o', 'o3-mini', 'dall-e-3']));
    expect(await listLogiProviderModels('openai-default')).toEqual(['gpt-4o', 'o3-mini']);
    await saveLogiProviderSetting({ id: 'g', provider: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', apiKey: 'AIzaSyFakeKey123456', authType: 'api-key', model: 'gemini-2.5-flash' });
    vi.stubGlobal('fetch', modelsFetch(['models/gemini-2.5-pro', 'models/gemini-2.5-flash']));
    expect(await listLogiProviderModels('g')).toEqual(['gemini-2.5-pro', 'gemini-2.5-flash']);
  });
});

describe('"Test" performs a REAL minimal completion', () => {
  it('sends a tiny request (small max_tokens, no tools) and reports latency', async () => {
    installPermissions();
    await saveLogiProviderSetting(card());
    const complete = vi.fn(async () => ({ model: 'gpt-4o', latencyMs: 321, usageSource: 'provider', content: 'ok' }));
    const res = await testLogiProviderSetting('openai-default', { complete });
    expect(complete).toHaveBeenCalledTimes(1);
    const [provider, config, request] = complete.mock.calls[0];
    expect(provider).toBe('openai');
    expect(config.apiKey).toBe('sk-test-key-1234');
    expect(request.max_tokens).toBe(LOGI_PROVIDER_TEST_MAX_TOKENS);
    expect(request.tools).toBeUndefined();
    expect(request.model).toBe('gpt-4o');
    expect(res).toMatchObject({ ok: true, model: 'gpt-4o', latencyMs: 321, usageReported: true });
  });

  it('a cached model listing can NOT fake success: a rejected key fails the test', async () => {
    installPermissions();
    await saveLogiProviderSetting(card());
    vi.stubGlobal('fetch', vi.fn(async (url) => String(url).endsWith('/models')
      ? new Response(JSON.stringify({ data: [{ id: 'gpt-4o' }] }), { status: 200 })
      : new Response(JSON.stringify({ error: { message: 'Incorrect API key provided' } }), { status: 401 })));
    await listLogiProviderModels('openai-default'); // listing works (and is cached)
    await expect(testLogiProviderSetting('openai-default')).rejects.toThrow('LOGI_PROVIDER_HTTP_401');
  });

  it('requires a persisted model even when the catalog contains one', async () => {
    installPermissions();
    await saveLogiProviderSetting(card({ model: '', models: ['gpt-4o-mini'] }));
    const complete = vi.fn(async () => ({ model: 'gpt-4o-mini', latencyMs: 5 }));
    await expect(testLogiProviderSetting('openai-default', { complete })).rejects.toThrow('LOGI_PROVIDER_MODEL_REQUIRED');
    expect(complete).not.toHaveBeenCalled();
  });

  it('fails with LOGI_PROVIDER_MODEL_REQUIRED when there is no model at all', async () => {
    installPermissions();
    await saveLogiProviderSetting(card({ model: '' }));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 })));
    await expect(testLogiProviderSetting('openai-default', { complete: vi.fn() })).rejects.toThrow('LOGI_PROVIDER_MODEL_REQUIRED');
  });
});

describe('runtime host permission cleanup (best effort)', () => {
  it('manifest pattern matching', () => {
    expect(manifestPatternCoversOrigin('https://openrouter.ai/*', 'https://openrouter.ai/*')).toBe(true);
    expect(manifestPatternCoversOrigin('https://*.salesforce.com/*', 'https://acme.my.salesforce.com/*')).toBe(true);
    expect(manifestPatternCoversOrigin('https://openrouter.ai/*', 'https://openrouter.ai.evil.com/*')).toBe(false);
    expect(manifestPatternCoversOrigin('https://openrouter.ai/*', 'http://openrouter.ai/*')).toBe(false);
    expect(manifestPatternCoversOrigin('https://*.force.com/*', 'https://notforce.com/*')).toBe(false);
  });

  it('removes the grant when a provider is deleted', async () => {
    const { removed } = installPermissions();
    await saveLogiProviderSetting(card({ provider: 'openai-compatible', id: 'custom', baseUrl: 'https://llm.example/v1' }));
    expect(await deleteLogiProviderSetting('custom')).toBe(true);
    expect(removed).toEqual(['https://llm.example/*']);
  });

  it('keeps the grant while ANOTHER provider uses the same origin', async () => {
    const { removed } = installPermissions();
    await saveLogiProviderSetting(card({ provider: 'openai-compatible', id: 'a', baseUrl: 'https://llm.example/v1' }));
    await saveLogiProviderSetting(card({ provider: 'openai-compatible', id: 'b', baseUrl: 'https://llm.example/other' }));
    await deleteLogiProviderSetting('a');
    expect(removed).toEqual([]);
    await deleteLogiProviderSetting('b');
    expect(removed).toEqual(['https://llm.example/*']);
  });

  it('NEVER removes a manifest-required host (openrouter.ai)', async () => {
    const { removed } = installPermissions();
    await saveLogiProviderSetting({ id: 'openrouter-default', provider: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', apiKey: 'sk-or-1234', authType: 'bearer', model: 'x/y' });
    await deleteLogiProviderSetting('openrouter-default');
    expect(removed).toEqual([]);
    expect(chrome.permissions.remove).not.toHaveBeenCalled();
  });

  it('removes the optional fixed hosts too (they are re-requested on save)', async () => {
    const { removed } = installPermissions();
    await saveLogiProviderSetting(card());
    await deleteLogiProviderSetting('openai-default');
    expect(removed).toEqual(['https://api.openai.com/*']);
  });

  it('releases the OLD origin when a provider is re-pointed', async () => {
    const { removed } = installPermissions();
    await saveLogiProviderSetting(card({ provider: 'openai-compatible', id: 'custom', baseUrl: 'https://old.example/v1' }));
    await saveLogiProviderSetting(card({ provider: 'openai-compatible', id: 'custom', baseUrl: 'https://new.example/v1', apiKey: 'fresh-key-123' }));
    expect(removed).toEqual(['https://old.example/*']);
    // the same origin on re-save does not remove anything
    removed.length = 0;
    await saveLogiProviderSetting(card({ provider: 'openai-compatible', id: 'custom', baseUrl: 'https://new.example/v2', apiKey: 'fresh-key-123' }));
    expect(removed).toEqual([]);
  });

  it('a failing permissions.remove never blocks the delete', async () => {
    installPermissions();
    await saveLogiProviderSetting(card());
    chrome.permissions.remove = vi.fn(async () => { throw new Error('boom'); });
    await expect(deleteLogiProviderSetting('openai-default')).resolves.toBe(true);
    expect(await getLogiProviderSettings()).toEqual([]);
  });

  it('works when permissions.remove does not exist', async () => {
    installPermissions();
    await saveLogiProviderSetting(card());
    delete chrome.permissions.remove;
    await expect(deleteLogiProviderSetting('openai-default')).resolves.toBe(true);
  });
});

/* ------------------------------------------------------------------ execution */

const entitledConfig = (byok = true) => parseLogiAdvisorConfig({
  enabled: true, showButton: true, showLogiSettings: true, transport: 'proxy', proxyUrl: 'https://proxy.example/v1/chat',
  modes: { free: { enabled: true, default: false }, byok: { enabled: byok, allowCustomModelId: true } }
});

async function withProvider(overrides = {}, settings = {}) {
  installPermissions();
  await saveLogiProviderSetting(card(overrides));
  return normalizeLogiUserSettings({ logiMode: 'byok', logiProviderId: overrides.id || 'openai-default', ...settings });
}

describe('BYOK gate: a saved provider respects remote modes.byok.enabled', () => {
  it('direct provider is allowed only while byok is enabled AND the mode is byok', async () => {
    const user = normalizeLogiUserSettings({ logiMode: 'byok', logiProviderId: 'openai-default' });
    expect(isDirectProviderAllowed(entitledConfig(true), user)).toBe(true);
    expect(isDirectProviderAllowed(entitledConfig(false), user)).toBe(false);
    expect(isDirectProviderAllowed(entitledConfig(true), { ...user, logiMode: 'free' })).toBe(false);
    expect(isDirectProviderAllowed(entitledConfig(true), { ...user, logiProviderId: null })).toBe(false);
  });

  it('no configuration lets a direct provider run while byok is off remotely', async () => {
    // `isDirectProviderAllowed` checks `modes.byok.enabled` explicitly AND goes through
    // `coerceLogiUserMode`. The explicit check is defence in depth: today coerceLogiUserMode alone
    // already refuses 'byok' when it is disabled, so the guarantee (not each guard) is what we pin.
    const user = normalizeLogiUserSettings({ logiMode: 'byok', logiProviderId: 'openai-default' });
    for (const free of [true, false]) {
      const cfg = entitledConfig(true);
      cfg.modes.byok.enabled = false;
      cfg.modes.free.enabled = free;
      expect(isDirectProviderAllowed(cfg, user), `free.enabled=${free}`).toBe(false);
    }
  });

  it('switching BYOK off remotely sends the request down the legacy path, not to the provider', async () => {
    const user = await withProvider();
    const exec = await resolveLogiExecution(entitledConfig(false), user);
    expect(exec.kind).toBe('legacy');
    expect(exec.providerLabel).toBe('proxy');
    const enabled = await resolveLogiExecution(entitledConfig(true), user);
    expect(enabled.kind).toBe('provider');
    expect(enabled.transport).toBe('provider:openai');
  });

  it('a missing provider fails with LOGI_PROVIDER_NOT_CONFIGURED when strict, falls back when not', async () => {
    installPermissions();
    const user = normalizeLogiUserSettings({ logiMode: 'byok', logiProviderId: 'ghost' });
    await expect(resolveLogiExecution(entitledConfig(true), user, { strict: true })).rejects.toMatchObject({ reason: 'LOGI_PROVIDER_NOT_CONFIGURED' });
    expect((await resolveLogiExecution(entitledConfig(true), user, { strict: false })).kind).toBe('legacy');
  });
});

describe('one model-resolution function for chat and summarize', () => {
  it('summarize falls back to models[0] when the provider has no configured model', async () => {
    const user = await withProvider({ model: '', models: ['m-first', 'm-second'] });
    const exec = await resolveLogiExecution(entitledConfig(), user, { strict: true, ignoreLegacySelection: true });
    expect(exec.model).toBe('m-first');
  });

  it('the model list has no duplicate of the selected model', async () => {
    const user = await withProvider({ model: 'gpt-4o', models: ['gpt-4o', 'gpt-4o-mini'] });
    const exec = await resolveLogiExecution(entitledConfig(), user);
    expect(exec.runtime.models).toEqual(['gpt-4o', 'gpt-4o-mini']);
  });

  it('selection is stored PER PROVIDER and never leaks into the legacy selection', async () => {
    installPermissions();
    await saveLogiProviderSetting(card({ models: ['gpt-4o', 'gpt-4o-mini'] }));
    await saveLogiProviderSetting({ id: 'anthropic-default', provider: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', apiKey: 'sk-ant-1234567', authType: 'x-api-key', model: 'claude-opus-5-5' });
    await saveLogiUserSettings({ logiMode: 'byok', logiProviderId: 'openai-default', logiSelectedModelByProvider: { 'openai-default': 'gpt-4o-mini' } });
    let user = await loadLogiUserSettings();
    expect((await resolveLogiExecution(entitledConfig(), user)).model).toBe('gpt-4o-mini');
    await saveLogiUserSettings({ logiProviderId: 'anthropic-default' });
    user = await loadLogiUserSettings();
    // OpenAI's choice does not apply to Anthropic
    expect((await resolveLogiExecution(entitledConfig(), user)).model).toBe('claude-opus-5-5');
    expect(user.logiSelectedByokModel).toBeNull();
    // merging one provider does not drop another
    await saveLogiUserSettings({ logiSelectedModelByProvider: { 'anthropic-default': 'claude-sonnet-5-5' } });
    expect((await loadLogiUserSettings()).logiSelectedModelByProvider).toEqual({ 'openai-default': 'gpt-4o-mini', 'anthropic-default': 'claude-sonnet-5-5' });
    await saveLogiUserSettings({ logiSelectedModelByProvider: { 'openai-default': '' } });
    expect((await loadLogiUserSettings()).logiSelectedModelByProvider).toEqual({ 'anthropic-default': 'claude-sonnet-5-5' });
  });

  it('the per-chat picker value wins for that request only when it belongs to the provider', async () => {
    const user = await withProvider({ models: ['gpt-4o', 'gpt-4o-mini'] });
    expect((await resolveLogiExecution(entitledConfig(), user, { requestedModel: 'gpt-4o-mini' })).model).toBe('gpt-4o-mini');
    expect((await resolveLogiExecution(entitledConfig(), user, { requestedModel: '__auto__' })).model).toBe('gpt-4o');
  });
});

describe('capabilities drive tool usage', () => {
  const tools = [{ type: 'function', function: { name: 'fetch_log_lines', description: 'd', parameters: { type: 'object', properties: {} } } }];
  const request = { messages: [{ role: 'user', content: 'hi' }], tools, max_tokens: 50 };

  it('Gemini (tools:false): the provider is called WITHOUT tools and the result says toolsSupported:false', async () => {
    const user = await withProvider({ id: 'g', provider: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', apiKey: 'AIzaSyFakeKey123456', authType: 'api-key', model: 'gemini-2.5-flash' });
    const exec = await resolveLogiExecution(entitledConfig(), user);
    expect(exec.toolsSupported).toBe(false);
    const completeProvider = vi.fn(async () => ({ content: 'hola', model: 'gemini-2.5-flash', latencyMs: 4 }));
    const result = await runLogiCompletion(exec, request, { config: entitledConfig(), completeProvider });
    expect(completeProvider.mock.calls[0][2].tools).toBeUndefined();
    expect(result.toolsSupported).toBe(false);
  });

  it('OpenAI (tools:true): tools are sent', async () => {
    const user = await withProvider();
    const exec = await resolveLogiExecution(entitledConfig(), user);
    const completeProvider = vi.fn(async () => ({ content: 'x', model: 'gpt-4o', latencyMs: 4 }));
    const result = await runLogiCompletion(exec, request, { config: entitledConfig(), completeProvider });
    expect(completeProvider.mock.calls[0][2].tools).toEqual(tools);
    expect(result.toolsSupported).toBe(true);
  });

  it('an unknown server that rejects tools is downgraded ONCE and remembered', async () => {
    const user = await withProvider({ id: 'ollama', provider: 'openai-compatible', baseUrl: 'http://localhost:11434/v1', authType: 'none', apiKey: '', model: 'gemma3' });
    let exec = await resolveLogiExecution(entitledConfig(), user);
    expect(exec.toolsSupported).toBe(true);
    const completeProvider = vi.fn()
      .mockRejectedValueOnce(new Error('LOGI_PROVIDER_HTTP_400: registry.ollama.ai/library/gemma3 does not support tools'))
      .mockResolvedValueOnce({ content: 'ok', model: 'gemma3', latencyMs: 4 });
    const result = await runLogiCompletion(exec, request, { config: entitledConfig(), completeProvider });
    expect(completeProvider).toHaveBeenCalledTimes(2);
    expect(completeProvider.mock.calls[0][2].tools).toEqual(tools);
    expect(completeProvider.mock.calls[1][2].tools).toBeUndefined();
    expect(result).toMatchObject({ toolsSupported: false, toolsDowngraded: true });
    // next resolution already knows
    exec = await resolveLogiExecution(entitledConfig(), user);
    expect(exec.toolsSupported).toBe(false);
  });
});

describe('retries: bounded, and never for quota / client errors', () => {
  const request = { messages: [{ role: 'user', content: 'hi' }], max_tokens: 5 };
  const noWait = () => Promise.resolve();

  async function run(errors, extra = {}) {
    const user = await withProvider();
    const exec = await resolveLogiExecution(entitledConfig(), user);
    const completeProvider = vi.fn();
    for (const e of errors) completeProvider.mockRejectedValueOnce(e);
    completeProvider.mockResolvedValue({ content: 'ok', model: 'gpt-4o', latencyMs: 1 });
    const outcome = await runLogiCompletion(exec, request, { config: entitledConfig(), completeProvider, sleepFn: noWait, ...extra }).then((r) => r, (e) => e);
    return { outcome, calls: completeProvider.mock.calls.length };
  }

  it('retries a transient 503 and reports retryCount', async () => {
    const { outcome, calls } = await run([new Error('LOGI_PROVIDER_HTTP_503: overloaded')]);
    expect(calls).toBe(2);
    expect(outcome).toMatchObject({ content: 'ok', retryCount: 1 });
  });

  it('rechecks record sharing before retrying a completion', async () => {
    const beforeProviderRequest = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const { outcome, calls } = await run([new Error('LOGI_PROVIDER_HTTP_503: overloaded')], { beforeProviderRequest });
    expect(beforeProviderRequest).toHaveBeenCalledTimes(2);
    expect(calls).toBe(1);
    expect(outcome).toMatchObject({ reason: 'LOGI_RECORD_ACCESS_CHANGED' });
  });

  it('gives up after the bounded number of retries and tags the error', async () => {
    const { outcome, calls } = await run([1, 2, 3, 4].map(() => new Error('LOGI_PROVIDER_HTTP_503: overloaded')));
    expect(calls).toBe(3); // 1 + 2 retries
    expect(outcome).toBeInstanceOf(Error);
    expect(outcome.retryCount).toBe(2);
  });

  it('does NOT retry a billing 429, a 401, or a timeout', async () => {
    for (const e of [
      new Error('LOGI_PROVIDER_HTTP_429: You exceeded your current quota, please check your billing'),
      new Error('LOGI_PROVIDER_HTTP_401: invalid x-api-key'),
      new Error('LOGI_TIMEOUT')
    ]) {
      const { calls, outcome } = await run([e]);
      expect(calls).toBe(1);
      expect(outcome).toBe(e);
    }
  });

  it('never retries a user cancellation', async () => {
    const abort = Object.assign(new Error('LOGI_CANCELLED'), { name: 'AbortError' });
    const { calls } = await run([abort]);
    expect(calls).toBe(1);
  });
});

/* ------------------------------------------------------------- handler rules */

describe('aiAdvisor:saveSettings rules', () => {
  /** Entitled bootstrap + proxy so assertLogiEntitlement passes. */
  async function entitled() {
    const { writeLogiAdvisorCache, resetLogiAdvisorCacheForTests } = await import('../shared/logi/logiAdvisorCache.js');
    resetLogiAdvisorCacheForTests();
    await writeLogiAdvisorCache(entitledConfig(), { fromRemote: true });
  }

  it('logiMode "free" deactivates the provider', async () => {
    installPermissions();
    await entitled();
    await saveLogiProviderSetting(card());
    const { handleLogiAdvisorSaveSettings } = await import('../background/logi/apexLogAiAdvisor.js');
    const on = await handleLogiAdvisorSaveSettings({ logiMode: 'byok', logiProviderId: 'openai-default' });
    expect(on.ok).toBe(true);
    expect(on.userSettings.logiProviderId).toBe('openai-default');
    const off = await handleLogiAdvisorSaveSettings({ logiMode: 'free' });
    expect(off.ok).toBe(true);
    expect(off.userSettings.logiProviderId).toBeNull();
    expect((await loadLogiUserSettings()).logiProviderId).toBeNull();
  });

  it('does not persist logiProviderId for a provider without a key/model', async () => {
    installPermissions();
    await entitled();
    const { handleLogiAdvisorSaveSettings } = await import('../background/logi/apexLogAiAdvisor.js');
    expect(await handleLogiAdvisorSaveSettings({ logiProviderId: 'ghost' })).toMatchObject({ ok: false, reason: 'LOGI_PROVIDER_NOT_FOUND' });
    await saveLogiProviderSetting(card({ model: '' }));
    expect(await handleLogiAdvisorSaveSettings({ logiProviderId: 'openai-default' })).toMatchObject({ ok: false, reason: 'LOGI_PROVIDER_MODEL_REQUIRED' });
    expect((await loadLogiUserSettings()).logiProviderId).toBeNull();
  });

  it('the per-chat model pick goes to the active provider, never to the legacy field', async () => {
    installPermissions();
    await entitled();
    await saveLogiProviderSetting(card({ models: ['gpt-4o', 'gpt-4o-mini'] }));
    const { handleLogiAdvisorSaveSettings } = await import('../background/logi/apexLogAiAdvisor.js');
    await handleLogiAdvisorSaveSettings({ logiMode: 'byok', logiProviderId: 'openai-default' });
    const res = await handleLogiAdvisorSaveSettings({ logiSelectedByokModel: 'gpt-4o-mini' });
    expect(res.ok).toBe(true);
    const stored = await loadLogiUserSettings();
    expect(stored.logiSelectedByokModel).toBeNull();
    expect(stored.logiSelectedModelByProvider).toEqual({ 'openai-default': 'gpt-4o-mini' });
    // the UI sees it as the picker's current model
    expect(res.userSettings.logiSelectedByokModel).toBe('gpt-4o-mini');
    expect(res.config.toolsSupported).toBe(true);
  });

  it('switches between configured providers and Free without leaking model selections', async () => {
    installPermissions();
    await entitled();
    await saveLogiProviderSetting(card({ models: ['gpt-4o', 'gpt-4o-mini'] }));
    await saveLogiProviderSetting({ id: 'g', provider: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', apiKey: 'AIzaSyFakeKey123456', authType: 'api-key', model: 'gemini-2.5-flash', models: ['gemini-2.5-flash'] });
    const { handleLogiAdvisorSaveSettings } = await import('../background/logi/apexLogAiAdvisor.js');
    expect((await handleLogiAdvisorSaveSettings({ logiMode: 'byok', logiProviderId: 'openai-default', logiSelectedByokModel: 'gpt-4o-mini' })).ok).toBe(true);
    const gemini = await handleLogiAdvisorSaveSettings({ logiMode: 'byok', logiProviderId: 'g', logiSelectedByokModel: 'gemini-2.5-flash' });
    expect(gemini).toMatchObject({ ok: true, config: { logiMode: 'byok', activeProvider: 'gemini' } });
    let stored = await loadLogiUserSettings();
    expect(stored.logiSelectedModelByProvider).toEqual({ 'openai-default': 'gpt-4o-mini', g: 'gemini-2.5-flash' });
    const free = await handleLogiAdvisorSaveSettings({ logiMode: 'free', logiProviderId: null });
    expect(free).toMatchObject({ ok: true, config: { logiMode: 'free' } });
    stored = await loadLogiUserSettings();
    expect(stored.logiProviderId).toBeNull();
    expect(stored.logiSelectedModelByProvider['openai-default']).toBe('gpt-4o-mini');
  });

  it('BYOK cannot be activated when it is disabled remotely', async () => {
    installPermissions();
    const { writeLogiAdvisorCache, resetLogiAdvisorCacheForTests } = await import('../shared/logi/logiAdvisorCache.js');
    resetLogiAdvisorCacheForTests();
    await writeLogiAdvisorCache(entitledConfig(false), { fromRemote: true });
    await saveLogiProviderSetting(card());
    const { handleLogiAdvisorSaveSettings } = await import('../background/logi/apexLogAiAdvisor.js');
    expect(await handleLogiAdvisorSaveSettings({ logiMode: 'byok' })).toMatchObject({ ok: false, reason: 'LOGI_BYOK_DISABLED' });
    expect(await handleLogiAdvisorSaveSettings({ logiProviderId: 'openai-default' })).toMatchObject({ ok: false, reason: 'LOGI_BYOK_DISABLED' });
  });

  it('getConfig reports toolsSupported:false for a Gemini model so the UI can show the notice', async () => {
    installPermissions();
    await entitled();
    await saveLogiProviderSetting({ id: 'g', provider: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', apiKey: 'AIzaSyFakeKey123456', authType: 'api-key', model: 'gemini-2.5-flash' });
    const { handleLogiAdvisorSaveSettings, handleLogiAdvisorGetConfig } = await import('../background/logi/apexLogAiAdvisor.js');
    await handleLogiAdvisorSaveSettings({ logiMode: 'byok', logiProviderId: 'g' });
    const res = await handleLogiAdvisorGetConfig();
    expect(res.config.toolsSupported).toBe(false);
    expect(res.config.activeProvider).toBe('gemini');
  });
});

/* ------------------------------------------------------------------ languages */

describe('quick action prompts with non es/en languages', () => {
  it('createLogiCustomQuickAction / saveLogiQuickActionPrompt no longer throw for "fr"', async () => {
    const created = await createLogiCustomQuickAction({ labels: { es: 'Acción', en: 'Action' }, prompt: 'Analyse ceci', lang: 'fr' });
    expect(created.ok).toBe(true);
    const saved = await saveLogiQuickActionPrompt('limits', 'de', 'Prüfe die Limits');
    expect(Object.keys(saved)).toEqual(['es', 'en']);
    expect(saved.en.limits).toBe('Prüfe die Limits'); // non-Spanish languages use the English bucket
    expect(saved.es.limits).toBeUndefined();
    expect(getLogiQuickActionPromptsSnapshot().en[created.id]).toBe('Analyse ceci');
  });

  it('a Spanish save still goes to the es bucket', async () => {
    const saved = await saveLogiQuickActionPrompt('limits', 'es-ES', 'Revisa límites');
    expect(saved.es.limits).toBe('Revisa límites');
  });

  it('default quick actions and tool hints: Spanish only for es, English for everything else', () => {
    expect(getDefaultQuickActionUserMessage('debug_errors', 'es')).toMatch(/errores/i);
    expect(getDefaultQuickActionUserMessage('debug_errors', 'en')).toMatch(/Analyze errors/);
    expect(getDefaultQuickActionUserMessage('debug_errors', 'fr')).toBe(getDefaultQuickActionUserMessage('debug_errors', 'en'));
    expect(quickActionUserMessage('debug_errors', 'de', { en: { debug_errors: 'custom en' }, es: {} })).toBe('custom en');
    const hint = (lang) => enrichLocalToolResult('fetch_log_lines', { lines: [] }, lang).retry_hint;
    expect(hint('es')).toMatch(/No se devolvieron/);
    expect(hint('en')).toMatch(/No lines returned/);
    expect(hint('fr')).toMatch(/No lines returned/);
    expect(formatOrgQueryToolResult({ ok: false }, 'ja').retry_hint).toMatch(/Query failed/);
    expect(formatOrgQueryToolResult({ ok: false }, 'es').retry_hint).toMatch(/Consulta fallida/);
  });
});

describe('comparison summary prompt', () => {
  const cfg = { personaName: 'Logi' };

  it('has no mojibake', () => {
    for (const lang of ['en', 'es', 'fr', 'ja']) {
      const prompt = buildLogiComparisonSummarySystemPrompt(lang, cfg);
      expect(prompt, lang).not.toMatch(/â€|Ã[³¡©±]|Â/);
      expect(prompt, lang).toContain('CRITICAL — reply language');
    }
  });

  it('headings follow the reply language: es and en are exact', () => {
    const es = buildLogiComparisonSummarySystemPrompt('es', cfg);
    for (const h of LOGI_COMPARISON_HEADINGS.es) expect(es).toContain(`**${h}**`);
    expect(es).toContain('Próximas comprobaciones');
    const en = buildLogiComparisonSummarySystemPrompt('en', cfg);
    for (const h of LOGI_COMPARISON_HEADINGS.en) expect(en).toContain(`**${h}**`);
    expect(en).not.toContain('Resultado principal');
  });

  it('other languages get English titles to translate, never the hardcoded Spanish ones', () => {
    const fr = buildLogiComparisonSummarySystemPrompt('fr', cfg);
    expect(fr).toContain('French (Français)');
    expect(fr).toMatch(/translate these English titles into French/);
    expect(fr).not.toContain('Resultado principal');
    expect(fr).not.toContain('Próximas comprobaciones');
    expect(fr).toContain('**Main result**');
  });
});
