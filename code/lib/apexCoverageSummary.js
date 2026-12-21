/**
 * Resumen de cobertura de una clase a partir de las líneas que Salesforce marca como cubiertas / sin cubrir.
 * Las líneas ejecutables son cubiertas + sin cubrir; una línea que aparece en ambas listas cuenta como cubierta.
 * Sin líneas ejecutables no hay porcentaje (null), no un 0 % engañoso.
 *
 * @param {unknown} coveredLines
 * @param {unknown} uncoveredLines
 * @returns {{ covered: number, uncovered: number, total: number, percent: number | null }}
 */
export function summarizeCoverage(coveredLines, uncoveredLines) {
  const toLines = (value) => (Array.isArray(value) ? value : []).map(Number).filter((n) => Number.isFinite(n) && n >= 1);
  const covered = new Set(toLines(coveredLines));
  const uncovered = new Set(toLines(uncoveredLines).filter((n) => !covered.has(n)));
  const total = covered.size + uncovered.size;
  return {
    covered: covered.size,
    uncovered: uncovered.size,
    total,
    percent: total ? Math.round((covered.size / total) * 100) : null
  };
}
