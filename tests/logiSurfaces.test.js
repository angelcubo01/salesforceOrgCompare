import { afterEach, describe, expect, it } from 'vitest';
import {
  getLogiSurface,
  listLogiSurfaces,
  onLogiSurfaceRegistryChange,
  redactLogiSurfaceContext,
  registerLogiSurface,
  resetLogiSurfacesForTests,
  unregisterLogiSurface,
  validateLogiSurfaceDefinition,
  validateLogiSurfaceRegistry
} from '../shared/logi/logiSurfaces.js';

const def = (over = {}) => ({
  id: 'logi.query-explorer',
  toolId: 'QueryExplorer',
  panelId: 'queryExplorerPanel',
  dataClass: 'record-data',
  actionIds: ['explain_query_error', 'nl_to_soql'],
  getMount: () => null,
  getContext: async () => ({ query: 'SELECT Id FROM Account' }),
  ...over
});

afterEach(() => resetLogiSurfacesForTests());

describe('Logi surface registry', () => {
  it('registers, fetches and lists surfaces in registration order', () => {
    registerLogiSurface(def());
    registerLogiSurface(def({ id: 'logi.org-limits', toolId: 'OrgLimits', panelId: 'orgLimitsPanel', dataClass: 'metadata', actionIds: ['interpret_limits'] }));
    expect(getLogiSurface('logi.query-explorer')?.toolId).toBe('QueryExplorer');
    expect(listLogiSurfaces().map((s) => s.id)).toEqual(['logi.query-explorer', 'logi.org-limits']);
    expect(getLogiSurface('logi.unknown')).toBeNull();
  });

  it('replaces a surface registered twice with the same id', () => {
    registerLogiSurface(def());
    registerLogiSurface(def({ actionIds: ['nl_to_soql'] }));
    expect(listLogiSurfaces()).toHaveLength(1);
    expect(getLogiSurface('logi.query-explorer')?.actionIds).toEqual(['nl_to_soql']);
  });

  it('freezes the stored definition so tools cannot mutate the registry afterwards', () => {
    const input = def();
    registerLogiSurface(input);
    input.actionIds.push('evil');
    expect(getLogiSurface('logi.query-explorer')?.actionIds).toEqual(['explain_query_error', 'nl_to_soql']);
    expect(Object.isFrozen(getLogiSurface('logi.query-explorer'))).toBe(true);
  });

  it.each([
    ['bad id', { id: 'query-explorer' }],
    ['missing toolId', { toolId: '' }],
    ['missing panelId', { panelId: undefined }],
    ['bad dataClass', { dataClass: 'everything' }],
    ['empty actions', { actionIds: [] }],
    ['duplicate action', { actionIds: ['a_b', 'a_b'] }],
    ['bad action id', { actionIds: ['Bad Id'] }],
    ['no getMount', { getMount: undefined }],
    ['no getContext', { getContext: 'nope' }],
    ['bad onApply', { onApply: 3 }]
  ])('rejects an invalid definition (%s)', (_name, over) => {
    expect(validateLogiSurfaceDefinition(def(over)).length).toBeGreaterThan(0);
    expect(() => registerLogiSurface(def(over))).toThrow(/Invalid Logi surface/);
    expect(listLogiSurfaces()).toHaveLength(0);
  });

  it('notifies listeners on register and unregister', () => {
    const events = [];
    const off = onLogiSurfaceRegistryChange((event) => events.push(`${event.type}:${event.surfaceId}`));
    registerLogiSurface(def());
    expect(unregisterLogiSurface('logi.query-explorer')).toBe(true);
    expect(unregisterLogiSurface('logi.query-explorer')).toBe(false);
    off();
    registerLogiSurface(def());
    expect(events).toEqual(['register:logi.query-explorer', 'unregister:logi.query-explorer']);
  });

  it('validateLogiSurfaceRegistry cross-checks actions against prompts and data classes', () => {
    registerLogiSurface(def({ dataClass: 'metadata', actionIds: ['known_action', 'missing_action', 'record_action'] }));
    const prompts = {
      known_action: { dataClass: 'metadata' },
      record_action: { dataClass: 'record-data' }
    };
    const errors = validateLogiSurfaceRegistry({ getPrompt: (_s, a) => prompts[a] || null });
    expect(errors).toHaveLength(2);
    expect(errors.join('\n')).toContain('missing_action');
    expect(errors.join('\n')).toContain('record_action');
  });
});

describe('redactLogiSurfaceContext', () => {
  it('keeps context scoped and redacts credentials before a provider receives it', () => {
    const context = redactLogiSurfaceContext({
      authorization: 'Bearer secret-value',
      nested: { apiKey: 'sk-secret-value', text: 'safe' },
      visible: 'sid=00Dxx0000000000!secret'
    });
    expect(JSON.stringify(context)).not.toContain('secret-value');
    expect(JSON.stringify(context)).not.toContain('00Dxx0000000000');
    expect(context.nested.text).toBe('safe');
  });

  it('bounds depth, array length and string length', () => {
    const deep = { a: { b: { c: { d: { e: { f: { g: { h: { i: { j: 'deep' } } } } } } } } } };
    expect(JSON.stringify(redactLogiSurfaceContext(deep))).not.toContain('deep');
    expect(redactLogiSurfaceContext(Array.from({ length: 500 }, (_, i) => i))).toHaveLength(200);
    expect(redactLogiSurfaceContext('x'.repeat(50_000))).toHaveLength(12_000);
  });
});
