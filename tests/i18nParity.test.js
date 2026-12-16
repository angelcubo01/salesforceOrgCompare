import { describe, expect, it } from 'vitest';
import { getTranslationDictionaries } from '../shared/i18n.js';
import * as core from '../shared/i18n/logiCore.js';
import * as framework from '../shared/i18n/logiFramework.js';
import * as wave1 from '../shared/i18n/logiWave1.js';
import * as wave2 from '../shared/i18n/logiWave2.js';
import * as wave3 from '../shared/i18n/logiWave3.js';
import * as ui from '../shared/i18n/logiUi.js';
import * as settings from '../shared/i18n/logiSettings.js';

const FRAGMENTS = { core, framework, wave1, wave2, wave3, ui, settings };

function pair(mod) {
  const values = Object.values(mod);
  const es = values.find((_, i) => Object.keys(mod)[i].endsWith('Es'));
  const en = values.find((_, i) => Object.keys(mod)[i].endsWith('En'));
  return { es, en };
}

describe('i18n parity (es/en)', () => {
  const { es, en, fr } = getTranslationDictionaries();

  it('has exactly the same keys in es and en', () => {
    const esKeys = new Set(Object.keys(es));
    const enKeys = new Set(Object.keys(en));
    expect([...esKeys].filter((k) => !enKeys.has(k))).toEqual([]);
    expect([...enKeys].filter((k) => !esKeys.has(k))).toEqual([]);
  });

  it('has a French translation for every English key and preserves placeholders', () => {
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
    const placeholders = (value) => [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
    const mismatches = Object.keys(en).filter((key) =>
      JSON.stringify(placeholders(en[key])) !== JSON.stringify(placeholders(fr[key])) ||
      Boolean(en[key].trim()) !== Boolean(fr[key].trim())
    );
    expect(mismatches).toEqual([]);
  });

  it('contains no replacement characters, control characters or common UTF-8 mojibake in French', () => {
    const broken = Object.entries(fr).filter(([, value]) =>
      /[\uFFFD\u0080-\u009F]|\u00C3[\u0080-\u00BF]|\u00E2\u20AC/.test(value)
    ).map(([key]) => key);
    expect(broken).toEqual([]);
  });

  // A few keys are intentionally empty (the UI treats '' as "no text").
  const INTENTIONALLY_EMPTY = new Set(['apexTests.orgReady', 'apexTests.hubPlaceholder', 'apexTests.runsIntervalHint', 'apexTests.runsHint']);

  it('has no empty translations', () => {
    const empty = [];
    for (const [lang, dict] of Object.entries({ es, en })) {
      for (const [key, value] of Object.entries(dict)) {
        if (INTENTIONALLY_EMPTY.has(key)) continue;
        if (typeof value !== 'string' || !value.trim()) empty.push(`${lang}:${key}`);
      }
    }
    expect(empty).toEqual([]);
  });

  it('keeps {placeholders} identical across languages', () => {
    const mismatched = [];
    const ph = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
    for (const key of Object.keys(es)) {
      if (key in en && ph(es[key]) !== ph(en[key])) mismatched.push(key);
    }
    expect(mismatched).toEqual([]);
  });

  it('has no mojibake (double-encoded UTF-8) in any translation', () => {
    const broken = [];
    for (const [lang, dict] of Object.entries({ es, en })) {
      for (const [key, value] of Object.entries(dict)) {
        if (/Ã[\u0080-\u00ff]|â€|Â[\u00a0-\u00bf]/.test(String(value))) broken.push(`${lang}:${key}`);
      }
    }
    expect(broken).toEqual([]);
  });

  for (const [name, mod] of Object.entries(FRAGMENTS)) {
    it(`Logi fragment "${name}" defines the same keys in es and en`, () => {
      const { es: fes, en: fen } = pair(mod);
      expect(fes).toBeTypeOf('object');
      expect(fen).toBeTypeOf('object');
      expect(Object.keys(fes).sort()).toEqual(Object.keys(fen).sort());
    });
  }

  it('Logi fragments do not redefine each other\'s keys', () => {
    const owner = new Map();
    const clashes = [];
    for (const [name, mod] of Object.entries(FRAGMENTS)) {
      for (const key of Object.keys(pair(mod).es)) {
        if (owner.has(key)) clashes.push(`${key} (${owner.get(key)} vs ${name})`);
        owner.set(key, name);
      }
    }
    expect(clashes).toEqual([]);
  });
});
