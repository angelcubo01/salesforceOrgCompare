import { describe, expect, it } from 'vitest';
import { pickLeftOrgSelection, pickRightOrgSelection } from '../code/ui/orgs.js';

const orgs = [{ id: 'org-a' }, { id: 'org-b' }, { id: 'org-c' }];

describe('org select defaults', () => {
  it('asigna orgs por defecto solo en el primer relleno', () => {
    expect(pickLeftOrgSelection(null, orgs, false)).toBe('org-a');
    expect(pickRightOrgSelection(null, orgs, false)).toBe('org-b');
  });

  it('prioriza dos organizaciones conectadas en el orden guardado', () => {
    const statuses = { 'org-a': 'expired', 'org-b': 'active', 'org-c': 'active' };
    const left = pickLeftOrgSelection(null, orgs, false, statuses);
    expect(left).toBe('org-b');
    expect(pickRightOrgSelection(null, orgs, false, statuses, left)).toBe('org-c');
  });

  it('usa la primera organizacion distinta si solo hay una conectada', () => {
    for (const active of ['org-a', 'org-b', 'org-c']) {
      const statuses = { [active]: 'active' };
      const left = pickLeftOrgSelection(null, orgs, false, statuses);
      expect(left).toBe(active);
      expect(pickRightOrgSelection(null, orgs, false, statuses, left))
        .toBe(orgs.find((org) => org.id !== active).id);
    }
  });

  it('respeta una seleccion previa y evita duplicarla por defecto', () => {
    const statuses = { 'org-b': 'active', 'org-c': 'active' };
    expect(pickLeftOrgSelection(null, orgs, false, statuses, 'org-b')).toBe('org-c');
    expect(pickRightOrgSelection('org-a', orgs, false, statuses, 'org-b')).toBe('org-a');
    expect(pickRightOrgSelection(null, [orgs[1]], false, statuses, 'org-b')).toBeNull();
  });

  it('conserva None si el usuario ya eligió sin segundo entorno', () => {
    expect(pickLeftOrgSelection(null, orgs, true)).toBeNull();
    expect(pickRightOrgSelection(null, orgs, true)).toBeNull();
  });

  it('conserva selección válida existente', () => {
    expect(pickRightOrgSelection('org-c', orgs, true)).toBe('org-c');
    expect(pickLeftOrgSelection('org-b', orgs, true)).toBe('org-b');
  });

  it('permite conservar la misma organización en ambos lados', () => {
    expect(pickLeftOrgSelection('org-b', orgs, true)).toBe('org-b');
    expect(pickRightOrgSelection('org-b', orgs, true)).toBe('org-b');
  });
});
