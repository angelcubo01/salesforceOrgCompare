import { afterEach, describe, expect, it } from 'vitest';
import {
  buildBaseSystemPrompt,
  composeLogiSystemPrompt,
  declaresJsonOutput,
  getLogiPrompt,
  listLogiPrompts,
  setLogiPromptsForTests,
  validateLogiPromptRegistry
} from '../shared/logi/logiPromptRegistry.js';
import { getTranslationDictionaries } from '../shared/i18n.js';
import * as framework from '../shared/i18n/logiFramework.js';

afterEach(() => setLogiPromptsForTests(null));

const valid = (over = {}) => ({
  id: 'explain_thing',
  surfaceId: 'logi.test-tool',
  mode: 'insight',
  dataClass: 'metadata',
  promptVersion: 1,
  labelKey: 'logi.framework.health.interpret.label',
  descriptionKey: 'logi.framework.health.interpret.description',
  outputFormat: 'json',
  buildSystemPrompt: (ctx) => buildBaseSystemPrompt({ ...ctx, role: 'a tester' }),
  buildUserMessage: (context) => JSON.stringify(context),
  ...over
});

describe('logiPromptRegistry (live registry)', () => {
  it('validates with zero errors, including every wave prompt that has landed', () => {
    expect(validateLogiPromptRegistry()).toEqual([]);
  });

  it('exposes the Health Monitor reference actions', () => {
    const prompts = listLogiPrompts('logi.health-monitor');
    expect(prompts.map((p) => p.id)).toEqual(['interpret_health', 'executive_summary']);
    expect(getLogiPrompt('logi.health-monitor', 'interpret_health')).toMatchObject({ mode: 'insight', dataClass: 'metadata', outputFormat: 'json' });
    expect(getLogiPrompt('logi.health-monitor', 'nope')).toBeNull();
    expect(getLogiPrompt('logi.nope', 'interpret_health')).toBeNull();
  });

  it('has unique (surface, action) pairs across all waves', () => {
    const keys = listLogiPrompts().map((p) => `${p.surfaceId}::${p.id}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('every prompt has es and en label/description and a fresh promptVersion', () => {
    const { es, en } = getTranslationDictionaries();
    for (const p of listLogiPrompts()) {
      for (const key of [p.labelKey, p.descriptionKey]) {
        expect(es[key], `${p.surfaceId}/${p.id} ${key} es`).toBeTruthy();
        expect(en[key], `${p.surfaceId}/${p.id} ${key} en`).toBeTruthy();
      }
      expect(Number.isInteger(p.promptVersion) && p.promptVersion >= 1).toBe(true);
    }
  });

  it('builds a system prompt that names the reply language, forbids inventing data and ends with the JSON contract', () => {
    const prompt = getLogiPrompt('logi.health-monitor', 'interpret_health');
    const system = composeLogiSystemPrompt(prompt, { lang: 'es', persona: 'Logi', hasOrg: true });
    expect(system).toContain('Spanish (Español) [code=es]');
    expect(system).toMatch(/Never invent org data/);
    expect(system).toContain('OUTPUT FORMAT (strict)');
    // Appended exactly once even if composed twice.
    expect(system.match(/OUTPUT FORMAT \(strict\)/g)).toHaveLength(1);
  });
});

describe('validateLogiPromptRegistry (rules)', () => {
  it('accepts a valid definition', () => {
    setLogiPromptsForTests([valid()]);
    expect(validateLogiPromptRegistry()).toEqual([]);
  });

  it.each([
    ['duplicate id', [valid(), valid()], /duplicate/],
    ['bad surfaceId', [valid({ surfaceId: 'query-explorer' })], /invalid surfaceId/],
    ['bad action id', [valid({ id: 'Explain Thing' })], /invalid action id/],
    ['bad mode', [valid({ mode: 'agent' })], /mode must be/],
    ['bad dataClass', [valid({ dataClass: 'pii' })], /dataClass must be/],
    ['string version', [valid({ promptVersion: '1' })], /promptVersion/],
    ['zero version', [valid({ promptVersion: 0 })], /promptVersion/],
    ['bad outputFormat', [valid({ outputFormat: 'xml' })], /outputFormat/],
    ['missing label key', [valid({ labelKey: 'logi.does.not.exist' })], /missing in es/],
    ['missing description key', [valid({ descriptionKey: undefined })], /descriptionKey is required/],
    ['no user builder', [valid({ buildUserMessage: null })], /buildUserMessage/],
    ['no system builder', [valid({ buildSystemPrompt: null })], /buildSystemPrompt must be a function/]
  ])('reports %s', (_name, list, pattern) => {
    setLogiPromptsForTests(list);
    expect(validateLogiPromptRegistry().join('\n')).toMatch(pattern);
  });

  it('flags a key present in only one language', () => {
    const dictionaries = {
      es: { 'x.label': 'Etiqueta', 'x.desc': 'Descripción' },
      en: { 'x.label': 'Label' }
    };
    const errors = validateLogiPromptRegistry({
      prompts: [valid({ labelKey: 'x.label', descriptionKey: 'x.desc' })],
      dictionaries
    });
    expect(errors.join('\n')).toContain('"x.desc" missing in en');
    expect(errors.join('\n')).not.toContain('"x.label"');
  });

  it('flags prompts that forget the reply language or the never-invent rule', () => {
    setLogiPromptsForTests([valid({ buildSystemPrompt: () => 'You are a bot.' })]);
    const joined = validateLogiPromptRegistry().join('\n');
    expect(joined).toContain('reply in the requested language');
    expect(joined).toContain('never to invent org data');
  });

  it('reports a throwing system builder instead of crashing', () => {
    setLogiPromptsForTests([valid({ buildSystemPrompt: () => { throw new Error('boom'); } })]);
    expect(validateLogiPromptRegistry().join('\n')).toContain('buildSystemPrompt threw');
  });
});

describe('buildBaseSystemPrompt', () => {
  it('encodes persona, language, honesty, no tool names and concision', () => {
    const text = buildBaseSystemPrompt({ lang: 'de', persona: 'Aria', hasOrg: false, role: 'a SOQL expert' });
    expect(text).toContain('You are Aria, a SOQL expert.');
    expect(text).toContain('German (Deutsch) [code=de]');
    expect(text).toMatch(/Never invent org data/);
    expect(text).toMatch(/Never name internal tools/);
    expect(text).toContain('No org is connected');
    expect(text).toMatch(/never change the org/);
  });

  it('defaults to Logi / English and describes an available org', () => {
    const text = buildBaseSystemPrompt({ hasOrg: true });
    expect(text).toContain('You are Logi,');
    expect(text).toContain('English (English) [code=en]');
    expect(text).toContain('An org is connected');
  });
});

describe('declaresJsonOutput', () => {
  it('recognises our marker and hand written output-format blocks', () => {
    expect(declaresJsonOutput('OUTPUT FORMAT (strict): reply...')).toBe(true);
    expect(declaresJsonOutput('Output format: reply with ONE JSON object and nothing else')).toBe(true);
    expect(declaresJsonOutput('Write Markdown only.')).toBe(false);
  });

  it('does not double-append the contract to a wave prompt that already has its own', () => {
    const own = valid({ buildSystemPrompt: (ctx) => `${buildBaseSystemPrompt(ctx)}\nOutput format: reply with ONE JSON object and nothing else.` });
    expect(composeLogiSystemPrompt(own, { lang: 'en', persona: 'Logi', hasOrg: false })).not.toContain('OUTPUT FORMAT (strict)');
  });
});

describe('framework i18n fragment', () => {
  it('has the same keys in es and en, all under the framework namespaces', () => {
    expect(Object.keys(framework.logiFrameworkEs).sort()).toEqual(Object.keys(framework.logiFrameworkEn).sort());
    for (const key of Object.keys(framework.logiFrameworkEs)) {
      expect(key).toMatch(/^logi\.(framework|insight|privacy)\./);
    }
  });
});
