import { describe, it, expect } from 'vitest';
import { buildSoqlGovernorSummary } from '../shared/apexLogParser.js';

/**
 * Regresión: la pestaña Database mostraba "Counts toward limit: <consultas de todo el log> / 100"
 * (p. ej. 1055 / 100) cuando el límite se aplica por transacción. El valor que coincide con el
 * límite es el pico de LIMIT_USAGE, igual que en el resumen.
 */
describe('buildSoqlGovernorSummary', () => {
  const soql = (counted) => Array.from({ length: counted }, (_, i) => ({
    query: `SELECT Id FROM Account WHERE Id = '${i}'`,
    countsTowardSoqlLimit: true
  }));

  it('expone el pico por transacción aparte del total del log', () => {
    const summary = buildSoqlGovernorSummary(soql(1055), { SOQL: { used: 41, max: 100, line: 12 } });
    expect(summary.counted).toBe(1055);
    expect(summary.peakUsed).toBe(41);
    expect(summary.peakMax).toBe(100);
  });

  it('deja el pico en null cuando el log no trae LIMIT_USAGE', () => {
    const summary = buildSoqlGovernorSummary(soql(3), {});
    expect(summary.peakUsed).toBeNull();
    expect(summary.peakMax).toBeNull();
    expect(summary.counted).toBe(3);
  });
});
