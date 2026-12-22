import { describe, it, expect } from 'vitest';
import { formatShortcut, localizeShortcutText } from '../shared/platformShortcuts.js';
import { getTranslationDictionaries } from '../shared/i18n.js';

describe('platformShortcuts', () => {
  it('formatea atajos canónicos para cada plataforma', () => {
    expect(formatShortcut('Ctrl+Shift+E', false)).toBe('Ctrl+Shift+E');
    // Mac keeps its own modifier order and symbols, but is written with the same " + " as Windows
    expect(formatShortcut('Ctrl+Shift+E', true)).toBe('⇧ + ⌘ + E');
    expect(formatShortcut('Ctrl+Alt+R', true)).toBe('⌥ + ⌘ + R');
    expect(formatShortcut('Ctrl+K', true)).toBe('⌘ + K');
    expect(formatShortcut('Alt+1', true)).toBe('⌥ + 1');
    expect(formatShortcut('Ctrl+Enter', true)).toBe('⌘ + ↵');
    expect(formatShortcut('Ctrl+Alt+Shift+K', true)).toBe('⌥ + ⇧ + ⌘ + K');
  });

  it('deja una sola variante en los textos traducidos', () => {
    const cases = [
      ['Ctrl/Cmd + clic para abrir la clase', 'Ctrl + clic para abrir la clase', '⌘ + clic para abrir la clase'],
      ['enlaces Ctrl+clic/Cmd+clic para abrir', 'enlaces Ctrl+clic para abrir', 'enlaces ⌘ + clic para abrir'],
      ['Usa Ctrl+K (⌘K en Mac) para saltar.', 'Usa Ctrl+K para saltar.', 'Usa ⌘ + K para saltar.'],
      ['Ctrl+Enter (⌘↵) ejecutar; Ctrl+S (⌘S) guardar', 'Ctrl+Enter ejecutar; Ctrl+S guardar', '⌘ + ↵ ejecutar; ⌘ + S guardar'],
      ['ábrelo con Ctrl+Mayús+L (Cmd+Mayús+L en macOS).', 'ábrelo con Ctrl+Mayús+L.', 'ábrelo con ⇧ + ⌘ + L.'],
      ['open it with Ctrl+Shift+L (Cmd+Shift+L on macOS).', 'open it with Ctrl+Shift+L.', 'open it with ⇧ + ⌘ + L.'],
      ['Ctrl/Cmd+click or Shift+click for multiple rows.', 'Ctrl+click or Shift+click for multiple rows.', '⌘ + click or ⇧ + click for multiple rows.'],
      ['Puedes deshacerlo con Ctrl/Cmd+Z.', 'Puedes deshacerlo con Ctrl+Z.', 'Puedes deshacerlo con ⌘ + Z.'],
      ['Mayús+Intro para añadir una línea.', 'Mayús+Intro para añadir una línea.', '⇧ + ↵ para añadir una línea.']
    ];
    for (const [input, win, mac] of cases) {
      expect(localizeShortcutText(input, false)).toBe(win);
      expect(localizeShortcutText(input, true)).toBe(mac);
    }
  });

  it('no toca palabras que solo contienen Ctrl', () => {
    expect(localizeShortcutText('previewCtrl ControllingField', true)).toBe('previewCtrl ControllingField');
    expect(localizeShortcutText('flechas + Enter', true)).toBe('flechas + Enter');
  });

  it('ninguna traducción conserva las dos combinaciones a la vez', () => {
    for (const [lang, dict] of Object.entries(getTranslationDictionaries())) {
      for (const [key, value] of Object.entries(dict)) {
        if (typeof value !== 'string') continue;
        for (const mac of [false, true]) {
          const out = localizeShortcutText(value, mac);
          const both = /Ctrl/.test(out) && /⌘|Cmd/.test(out);
          expect(both, `${lang}:${key} (${mac ? 'mac' : 'win'}) → ${out}`).toBe(false);
          if (!mac) expect(out, `${lang}:${key}`).not.toMatch(/⌘|\bCmd\b|\b(?:en|on|sur) (?:Mac|macOS)\b/);
          if (mac) expect(out, `${lang}:${key}`).not.toMatch(/\b(?:Ctrl|Alt)\s*\+/);
        }
      }
    }
  });
});
