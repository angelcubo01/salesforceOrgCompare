import { describe, expect, it } from 'vitest';
import { hasData, healthScore, isUnavailable, metricNumber, METRIC_PATTERNS, scoreTone, summarize } from '../code/lib/healthMonitorScore.js';

const SECTIONS = ['overview', 'limits', 'securityHealth', 'async', 'scheduled', 'tests'].map((id) => ({ id }));
const result = (metrics = [], extra = {}) => ({ columns: ['a'], rows: [], metrics, chart: null, note: '', ...extra });

describe('Health Monitor · qué cuenta como dato', () => {
  it('una sección con métricas, filas o gráfico tiene datos; una vacía o fallida no', () => {
    expect(hasData(result([{ label: 'x', value: 1 }]))).toBe(true);
    expect(hasData(result([], { rows: [['a']] }))).toBe(true);
    expect(hasData(result([], { chart: { values: [1] } }))).toBe(true);
    expect(hasData(result())).toBe(false);
    expect(hasData(null)).toBe(false);
    expect(hasData(result([{ label: 'x', value: 1 }], { failed: true }))).toBe(false);
  });

  it('reconoce como no disponible un fallo o una nota de acceso, pero no una sección con datos y nota', () => {
    expect(isUnavailable(result([], { failed: true, note: 'boom' }))).toBe(true);
    expect(isUnavailable(result([], { note: 'INSUFFICIENT_ACCESS: no permission' }))).toBe(true);
    expect(isUnavailable(result([], { note: 'There is no active Salesforce session' }))).toBe(true);
    expect(isUnavailable(result([{ label: 'x', value: 1 }], { note: 'permission warning' }))).toBe(false);
    expect(isUnavailable(result())).toBe(false);
    expect(isUnavailable(undefined)).toBe(false);
  });
});

describe('Health Monitor · nota global', () => {
  const limits = (critical) => result([{ label: 'Críticos ≥ 90%', value: critical }, { label: 'Límites medidos', value: 10 }]);
  const tests = (coverage) => result([{ label: 'Cobertura global', value: `${coverage}%` }]);

  it('promedia cobertura y límites críticos', () => {
    expect(healthScore(new Map([['limits', limits(2)], ['tests', tests(68)]]))).toBe(Math.round((68 + (100 - 24)) / 2));
  });

  it('con una sola medida usa solo esa', () => {
    expect(healthScore(new Map([['tests', tests(80)]]))).toBe(80);
    expect(healthScore(new Map([['limits', limits(1)]]))).toBe(88);
  });

  it('SIN medidas la nota no se puede calcular: null, nunca 100 %', () => {
    expect(healthScore(new Map())).toBeNull();
    expect(healthScore(new Map([['limits', result([], { failed: true, note: 'x' })], ['tests', result()]]))).toBeNull();
    expect(scoreTone(null)).toBe('none');
  });

  it('acota entre 0 y 100 y asigna el tono', () => {
    expect(healthScore(new Map([['limits', limits(20)]]))).toBe(0);
    expect(scoreTone(80)).toBe('good');
    expect(scoreTone(79)).toBe('warn');
    expect(scoreTone(54)).toBe('bad');
  });

  it('lee las métricas en inglés, español y francés (también por sourceLabel)', () => {
    const fr = result([{ label: 'Critiques ≥ 90 %', sourceLabel: 'Críticos ≥ 90%', value: 3 }]);
    expect(metricNumber(fr, METRIC_PATTERNS.critical)).toBe(3);
    expect(metricNumber(result([{ label: 'Critical ≥ 90%', value: 4 }]), METRIC_PATTERNS.critical)).toBe(4);
    expect(metricNumber(result([{ label: 'Couverture globale', value: '71 %' }]), METRIC_PATTERNS.coverage)).toBe(71);
    expect(metricNumber(result(), METRIC_PATTERNS.coverage)).toBeNull();
  });
});

describe('Health Monitor · resumen ejecutivo', () => {
  it('sin ninguna sección medida el estado es "unmeasured", no "clean"', () => {
    const results = new Map(SECTIONS.map((s) => [s.id, result([], { failed: true, note: 'There is no active Salesforce session' })]));
    const summary = summarize(results, SECTIONS);
    expect(summary.status).toBe('unmeasured');
    expect(summary.score).toBeNull();
    expect(summary.unavailable).toHaveLength(SECTIONS.length);
    expect(summary.measured).toHaveLength(0);
    expect(summary.findings).toHaveLength(0);
  });

  it('con datos limpios es "clean" y con hallazgos es "findings", apuntando a la prioridad', () => {
    const clean = new Map([['limits', result([{ label: 'Críticos ≥ 90%', value: 0 }])], ['tests', result([{ label: 'Cobertura global', value: '90%' }])]]);
    expect(summarize(clean, SECTIONS).status).toBe('clean');

    const bad = new Map([['limits', result([{ label: 'Críticos ≥ 90%', value: 2 }])], ['tests', result([{ label: 'Cobertura global', value: '60%' }])], ['async', result([{ label: 'Fallidos / abortados (7 días)', value: 4 }])]]);
    const summary = summarize(bad, SECTIONS);
    expect(summary.status).toBe('findings');
    expect(summary.findings.map((f) => f.key)).toEqual(['criticalLimits', 'coverage', 'recentFailures']);
    expect(summary.priorityTarget).toBe('limits');
  });

  it('una cobertura baja solo cuenta si esa sección tiene datos', () => {
    const results = new Map([['tests', result([], { failed: true, note: 'x' })]]);
    expect(summarize(results, SECTIONS).lowCoverage).toBe(false);
  });

  it('mientras corre no se declara limpio ni sin medir', () => {
    expect(summarize(new Map(), SECTIONS, true).status).toBe('running');
    expect(summarize(new Map(), SECTIONS, true).complete).toBe(false);
  });

  it('mezcla: las áreas sin acceso se cuentan aparte y no tapan los hallazgos', () => {
    const results = new Map([
      ['limits', result([{ label: 'Críticos ≥ 90%', value: 1 }])],
      ['tests', result([], { failed: true, note: 'INSUFFICIENT_ACCESS' })],
      ['audit', result([], { note: 'not available' })]
    ]);
    const summary = summarize(results, [...SECTIONS, { id: 'audit' }]);
    expect(summary.status).toBe('findings');
    expect(summary.unavailable.sort()).toEqual(['audit', 'tests']);
    expect(summary.score).toBe(88);
  });
});
