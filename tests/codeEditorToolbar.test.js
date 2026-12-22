import { beforeEach, describe, expect, it } from 'vitest';
import { state } from '../code/core/state.js';
import {
  pickNewestSourceMetadata,
  findCodeEditorTabByArtifact,
  formatCodeEditorTabLabel,
  formatCodeEditorDocTabLabel,
  formatCodeEditorToolbarMeta
} from '../code/ui/codeEditorToolbar.js';

describe('codeEditorToolbar', () => {
  it('pickNewestSourceMetadata elige el archivo más reciente', () => {
    const meta = pickNewestSourceMetadata([
      { lastModifiedDate: '2024-01-01T10:00:00.000Z', lastModifiedByName: 'Old' },
      { lastModifiedDate: '2024-06-15T12:30:00.000Z', lastModifiedByName: 'New' }
    ]);
    expect(meta.lastModifiedByName).toBe('New');
    expect(meta.lastModifiedDate).toBe('2024-06-15T12:30:00.000Z');
  });

  it('findCodeEditorTabByArtifact distingue por org', () => {
    const tabs = [
      { id: '1', artType: 'ApexClass', name: 'Foo', sourceOrgId: 'org-a' },
      { id: '2', artType: 'ApexClass', name: 'Foo', sourceOrgId: 'org-b' }
    ];
    expect(
      findCodeEditorTabByArtifact(tabs, { artType: 'ApexClass', artifactName: 'Foo', orgId: 'org-b' })?.id
    ).toBe('2');
    expect(
      findCodeEditorTabByArtifact(tabs, { artType: 'ApexClass', artifactName: 'Foo', orgId: 'org-c' })
    ).toBeNull();
  });

  it('findCodeEditorTabByArtifact no empareja pestañas huérfanas sin sourceOrgId', () => {
    const tabs = [{ id: '1', artType: 'ApexClass', name: 'Foo', sourceOrgId: null }];
    expect(
      findCodeEditorTabByArtifact(tabs, { artType: 'ApexClass', artifactName: 'Foo', orgId: 'org-a' })
    ).toBeNull();
  });

  it('formatCodeEditorTabLabel añade org cuando hay sourceOrgId', () => {
    expect(formatCodeEditorTabLabel('Foo', 'org-a')).toContain('Foo');
    expect(formatCodeEditorTabLabel('Bar', null)).toBe('Bar');
  });

  it('formatCodeEditorToolbarMeta añade guardado local junto al last modified del org', () => {
    const meta = {
      lastModifiedByName: 'Ada Lovelace',
      lastModifiedDate: '2024-06-15T12:30:00.000Z'
    };
    const text = formatCodeEditorToolbarMeta(meta, '2024-06-16T08:15:00.000Z');
    expect(text).toContain('Ada Lovelace');
    expect(text).toContain('|');
    expect(text).toMatch(/Salesforce Org Compare/i);
    expect(text).toMatch(/16\/06\/2024/);
  });
});

describe('etiqueta de pestaña: no repite la org que ya muestra la barra', () => {
  beforeEach(() => {
    state.orgsList = [{ id: 'org-a', label: 'PROD' }, { id: 'org-b', label: 'UAT' }];
  });
  const labels = (tabs, nameOf) => tabs.map((tab) => formatCodeEditorDocTabLabel(nameOf ? nameOf(tab) : tab.name, tab.sourceOrgId, tabs, nameOf));

  it('con nombres distintos la pestaña lleva solo el nombre', () => {
    expect(labels([{ name: 'Foo', sourceOrgId: 'org-a' }, { name: 'Bar', sourceOrgId: 'org-a' }])).toEqual(['Foo', 'Bar']);
    expect(labels([{ name: 'Solo', sourceOrgId: 'org-a' }])).toEqual(['Solo']);
  });

  it('el mismo archivo abierto desde dos orgs se distingue por la org y nunca queda idéntico', () => {
    const result = labels([{ name: 'Foo', sourceOrgId: 'org-a' }, { name: 'Foo', sourceOrgId: 'org-b' }, { name: 'Bar', sourceOrgId: 'org-a' }]);
    expect(result).toEqual(['Foo · PROD', 'Foo · UAT', 'Bar']);
    expect(new Set(result).size).toBe(result.length);
  });

  it('cerrar la pestaña duplicada devuelve la otra a su nombre limpio', () => {
    expect(labels([{ name: 'Foo', sourceOrgId: 'org-a' }])).toEqual(['Foo']);
  });

  it('los bundles LWC/Aura usan bundleName como nombre', () => {
    const tabs = [{ bundleName: 'cmp', sourceOrgId: 'org-a' }, { bundleName: 'cmp', sourceOrgId: 'org-b' }, { bundleName: 'other', sourceOrgId: 'org-a' }];
    expect(labels(tabs, (tab) => String(tab.bundleName ?? ''))).toEqual(['cmp · PROD', 'cmp · UAT', 'other']);
  });

  it('un nombre vacío o una lista ausente no rompe nada', () => {
    expect(formatCodeEditorDocTabLabel('', 'org-a', [])).toBe('');
    expect(formatCodeEditorDocTabLabel('Foo', 'org-a', undefined)).toBe('Foo');
    expect(formatCodeEditorDocTabLabel('Foo', 'org-a', null)).toBe('Foo');
  });

  it('formatCodeEditorTabLabel sigue añadiendo la org siempre: otras pantallas dependen de ello', () => {
    expect(formatCodeEditorTabLabel('Foo', 'org-a')).toBe('Foo · PROD');
  });
});
