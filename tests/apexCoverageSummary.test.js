import { describe, expect, it } from 'vitest';
import { summarizeCoverage } from '../code/lib/apexCoverageSummary.js';

describe('resumen de cobertura del visor Apex', () => {
  it('calcula líneas cubiertas, sin cubrir y porcentaje', () => {
    expect(summarizeCoverage([1, 2, 3], [4])).toEqual({ covered: 3, uncovered: 1, total: 4, percent: 75 });
  });

  it('redondea el porcentaje al entero más cercano', () => {
    expect(summarizeCoverage([1], [2, 3]).percent).toBe(33);
    expect(summarizeCoverage([1, 2], [3]).percent).toBe(67);
  });

  it('cuenta una línea marcada en ambas listas como cubierta, sin duplicarla', () => {
    expect(summarizeCoverage([1, 2], [2, 3])).toEqual({ covered: 2, uncovered: 1, total: 3, percent: 67 });
  });

  it('ignora duplicados, valores no numéricos y líneas inválidas', () => {
    expect(summarizeCoverage([1, 1, '2', 'x', 0, -3, null], [3, 3, undefined, NaN])).toEqual({ covered: 2, uncovered: 1, total: 3, percent: 67 });
  });

  it('sin líneas ejecutables no hay porcentaje (null, no 0 %)', () => {
    expect(summarizeCoverage([], [])).toEqual({ covered: 0, uncovered: 0, total: 0, percent: null });
    expect(summarizeCoverage(undefined, null)).toEqual({ covered: 0, uncovered: 0, total: 0, percent: null });
    expect(summarizeCoverage('1,2', {}).percent).toBeNull();
  });

  it('cobertura total y nula', () => {
    expect(summarizeCoverage([1, 2], []).percent).toBe(100);
    expect(summarizeCoverage([], [1, 2]).percent).toBe(0);
  });
});
