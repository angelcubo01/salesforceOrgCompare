import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import {
  ACTION_ICONS,
  CATEGORY_ICONS,
  STATE_ICONS,
  TOOL_ICONS,
  USED_ICON_NAMES,
  WORKBENCH_ICON_VERSION
} from '../code/workbench/iconRegistry.js';

describe('workbench icon sprite', () => {
  it('empaqueta exactamente los iconos registrados una sola vez', async () => {
    const source = await readFile(new URL('../code/assets/tabler-icons.svg', import.meta.url), 'utf8');
    const symbols = [...source.matchAll(/<symbol id="icon-([^"]+)"/g)].map((match) => match[1]);
    expect(symbols).toEqual(USED_ICON_NAMES);
    expect(new Set(symbols).size).toBe(symbols.length);
  });

  it('todo icono literal pedido con createIcon("...") existe en el sprite (los pasados por variable se cubren en el test siguiente)', async () => {
    const { readdir } = await import('node:fs/promises');
    const roots = ['../code/workbench', '../code/ui', '../code/flowAnalyzer', '../code/lib/logi'];
    const asked = new Map();
    for (const root of roots) {
      const dir = new URL(root + '/', import.meta.url);
      for (const entry of await readdir(dir, { recursive: true })) {
        if (!String(entry).endsWith('.js')) continue;
        const relative = String(entry).split(String.fromCharCode(92)).join('/');
        const text = await readFile(new URL(relative, dir), 'utf8').catch(() => '');
        // createIcon( 'name' ... : the opening parenthesis is escaped with a character code so the pattern survives any quoting
        const call = new RegExp('createIcon' + String.fromCharCode(92) + '(' + String.fromCharCode(92) + "s*'([a-z0-9-]+)'", 'g');
        for (const match of text.matchAll(call)) {
          if (!asked.has(match[1])) asked.set(match[1], String(entry));
        }
      }
    }
    expect(asked.size).toBeGreaterThanOrEqual(10);
    const missing = [...asked].filter(([name]) => !USED_ICON_NAMES.includes(name));
    expect(missing).toEqual([]);
  });

  it('los iconos de la paleta y del Flow Analyzer, que se piden por tabla o variable, existen en el sprite', async () => {
    // the real tables, imported: a text scan cannot see names that are not written as literals at the call site
    const { METADATA_ICONS } = await import('../code/ui/quickOpen.js');
    const { flowTypeIcon } = await import('../code/flowAnalyzer/labels.js');
    const flowKinds = ['start', 'decisions', 'loops', 'assignments', 'actionCalls', 'apexPluginCalls', 'subflows', 'screens', 'recordLookups', 'dataLookups',
      'recordCreates', 'recordUpdates', 'recordDeletes', 'recordRollbacks', 'waits', 'customErrors', 'ends', 'variables', 'constants', 'formulas', 'textTemplates', 'choices', 'dynamicChoiceSets'];
    const asked = [...new Set([...Object.values(METADATA_ICONS), ...flowKinds.map((kind) => flowTypeIcon(kind))])];
    expect(asked.length).toBeGreaterThan(15);
    expect(asked.filter((name) => !USED_ICON_NAMES.includes(name))).toEqual([]);
    // 'components' is also asked for by the home stats and the Flow Analyzer "used by" list, which pass it as a literal
    expect(USED_ICON_NAMES).toContain('components');
  }, 30000);

  it('los iconos de los consejos de la home existen en el sprite', async () => {
    const { HOME_TIPS } = await import('../shared/homeDashboard.js');
    const icons = HOME_TIPS.map((tip) => tip.icon);
    expect(icons.every(Boolean)).toBe(true);
    expect(icons.filter((name) => !USED_ICON_NAMES.includes(name))).toEqual([]);
  });

  it('LWC y Aura usan la caja abierta, distinta de la caja cerrada de Metadata', () => {
    expect(TOOL_ICONS.LightningQuickEdit).toBe('package-open');
    expect(CATEGORY_ICONS.metadata).toBe('package');
    expect(USED_ICON_NAMES).toEqual(expect.arrayContaining(['package', 'package-open']));
  });

  it('cubre herramientas, categorías, estados y acciones', () => {
    expect(Object.keys(TOOL_ICONS)).toContain('Comparator');
    expect(TOOL_ICONS.PermissionAccess).toBe('shield-cog');
    expect(Object.keys(CATEGORY_ICONS)).toHaveLength(11);
    expect(STATE_ICONS.production).toBeTruthy();
    expect(STATE_ICONS.sandbox).toBeTruthy();
    expect(STATE_ICONS.readOnly).toBeTruthy();
    for (const action of ['search', 'save', 'run', 'cancel', 'copy', 'export', 'download', 'refresh', 'delete', 'close', 'help', 'settings']) {
      expect(ACTION_ICONS[action]).toBeTruthy();
    }
    expect(WORKBENCH_ICON_VERSION).toBe('3.46.0');
  });
  it('uses an internal sprite and a controlled fallback for invalid icon names', async () => {
    const registry = await readFile(new URL('../code/workbench/iconRegistry.js', import.meta.url), 'utf8');
    expect(registry).toContain("WORKBENCH_ICON_SPRITE_ID = 'sfocWorkbenchIconSprite'");
    expect(registry).toContain("chrome.runtime.getURL('code/assets/tabler-icons.svg')");
    expect(registry).toContain("use.setAttribute('href', `#${iconSymbolId(iconName)}`)");
    expect(registry).toContain('USED_ICON_NAMES.includes(iconName)');
    expect(registry).not.toContain('opts.spritePath || WORKBENCH_ICON_SPRITE_PATH}#icon-');
  });

  it('prepares the sprite before revealing the interface', async () => {
    const code = await readFile(new URL('../code/code.js', import.meta.url), 'utf8');
    expect(code).toContain('const iconSpritePromise = ensureWorkbenchIconSprite();');
    expect(code).toContain('await iconSpritePromise;');
  });
});
