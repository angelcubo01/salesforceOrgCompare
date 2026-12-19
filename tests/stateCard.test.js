import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const read = (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');

describe('shared state card', () => {
  it('defines the five tones and the kinds every tool uses', async () => {
    const source = await read('code/ui/stateCard.js');
    for (const tone of ['neutral', 'info', 'success', 'danger', 'warning']) {
      expect(source).toContain(`'${tone}'`);
    }
    for (const kind of ['loading', 'empty', 'unauthorized', 'error']) {
      expect(source).toMatch(new RegExp(`${kind}:\\s*\\{`));
    }
    // an unauthorised org is always the padlock in warning (yellow), with one shared title
    expect(source).toMatch(/unauthorized:\s*\{\s*icon:\s*'lock',\s*tone:\s*'warning'/);
    expect(source).toContain("t('state.unauthorizedTitle')");
  });

  it('never changes on hover and keeps the icon inside a circle', async () => {
    const css = await read('code/workbench/workbench-refresh.css');
    expect(css).toMatch(/\.sfoc-state-card:hover\s*\{[^}]*background:\s*var\(--sfoc-bg-elevated\)/);
    expect(css).toMatch(/\.sfoc-state-card-icon\s*\{[^}]*border-radius:\s*50%/);
  });

  it('does not wipe what a tool already rendered', async () => {
    const source = await read('code/ui/stateCard.js');
    // removing only our own card, never replaceChildren on the host
    const showFn = source.slice(source.indexOf('export function showStateCard'));
    expect(showFn).not.toContain('replaceChildren');
    expect(showFn).toContain(':scope > .sfoc-state-card');
  });
});

describe('state surface routing', () => {
  it('routes loading and a missing session to the tool surface, with a toast as the fallback', async () => {
    const source = await read('code/ui/toast.js');
    expect(source).toContain('export function setStateSurface');
    // loading: only when the surface is free, so results are never wiped
    expect(source).toContain('resolveSurface({ requireFree: true })');
    // no surface → the plain toast path still exists
    expect(source).toContain("toast.className = 'toast info toast-spinner'");
    // a missing session is shown in the card, not as a corner toast, when a surface exists
    expect(source).toContain('unauthorizedOptions(');
  });

  it('keeps the Comparator out of the surfaces', async () => {
    const source = await read('code/ui/stateSurfaces.js');
    expect(source).toContain("'Comparator'");
    expect(source).toMatch(/NEVER\s*=\s*new Set\(\[[^\]]*'Comparator'/);
    // no surface selector is registered for it
    expect(source).not.toMatch(/^\s*Comparator:\s*'/m);
  });

  it('only registers surfaces for tools that have a dotted area', async () => {
    const source = await read('code/ui/stateSurfaces.js');
    const registered = [...source.matchAll(/^\s{2}([A-Za-z]+):\s*'/gm)].map((m) => m[1]);
    expect(registered.length).toBeGreaterThanOrEqual(10);
    // a closed list: code editors and modals keep their toasts
    for (const tool of ['QuickEdit', 'LightningQuickEdit', 'AnonymousApex', 'ApexTests']) {
      expect(registered).not.toContain(tool);
    }
  });

  it('gives every unauthorised message the same shape in es, en and fr', async () => {
    const [es, fr] = await Promise.all([read('shared/i18n.js'), read('shared/i18n/fr.js')]);
    expect((es.match(/'state\.unauthorizedTitle'/g) || []).length).toBe(2);
    expect(fr).toContain('"state.unauthorizedTitle"');
  });
});
