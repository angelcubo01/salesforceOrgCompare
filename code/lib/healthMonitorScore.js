/**
 * Lógica pura del Health Monitor: qué secciones tienen datos reales, la nota global y el resumen ejecutivo.
 *
 * Regla de honestidad: una sección solo cuenta si devolvió datos. Si no hubo sesión, permisos o la consulta falló, esa área
 * queda "sin medir" y NUNCA se interpreta como "todo bien". Por eso la nota es null (no 100 %) cuando faltan las dos medidas
 * en las que se apoya (límites y cobertura), y el resumen dice cuántas áreas no se pudieron consultar.
 *
 * Las métricas llegan localizadas (es/en/fr). El módulo de fondo conserva el texto original en `sourceLabel` solo en francés;
 * en español e inglés `label` ya es el texto de origen. Se busca por ambos y por patrones de los tres idiomas.
 */

/** Patrones por métrica en los tres idiomas (etiqueta ya localizada o de origen). */
export const METRIC_PATTERNS = Object.freeze({
  critical: /Críticos|Critical|Critiques/i,
  coverage: /Cobertura global|Overall coverage|Couverture globale/i,
  asyncFailed: /Fallidos|Failed|Échecs|Echecs|Échoués/i,
  scheduledErrors: /Con error|With errors|En erreur|Avec erreur/i
});

/** Texto de una nota que indica "no se pudo consultar" (acceso, edición o disponibilidad). */
const UNAVAILABLE_NOTE = /not supported|no disponible|not available|insufficient|permission|no active|sin sesi|session|acceso|access|denied|forbidden|INVALID_|No such column|not found/i;

/** @typedef {{ label?: string, sourceLabel?: string, value?: unknown, tone?: string }} Metric */
/** @typedef {{ columns?: string[], rows?: unknown[][], metrics?: Metric[], chart?: { values?: unknown[] } | null, note?: string, failed?: boolean }} SectionResult */

/**
 * @param {SectionResult | null | undefined} result
 * @returns {boolean} true when the section returned something to show (a metric, rows, a chart)
 */
export function hasData(result) {
  if (!result || result.failed) return false;
  return Boolean(
    (result.metrics && result.metrics.length)
    || (result.rows && result.rows.length)
    || (result.chart && result.chart.values && result.chart.values.length)
  );
}

/**
 * @param {SectionResult | null | undefined} result
 * @returns {boolean} true when the section could not be queried (error, no session, no access) and returned no data
 */
export function isUnavailable(result) {
  if (!result) return false;
  if (result.failed) return true;
  return !hasData(result) && Boolean(result.note && UNAVAILABLE_NOTE.test(String(result.note)));
}

/** First integer found in a metric value ("68%" → 68), or null when the metric does not exist. */
export function metricNumber(result, pattern) {
  const metric = (result?.metrics || []).find((item) => pattern.test(String(item.sourceLabel || item.label || '')) || pattern.test(String(item.label || '')));
  if (!metric) return null;
  const found = String(metric.value ?? '').match(/-?\d+/);
  return found ? Number(found[0]) : null;
}

/**
 * Overall score 0–100, or null when it cannot be calculated honestly.
 * It averages the two signals available (coverage, and 100 minus 12 points per critical limit). With only one it uses that
 * one; with none it returns null instead of defaulting to 100.
 * @param {Map<string, SectionResult>} results
 * @returns {number | null}
 */
export function healthScore(results) {
  const coverage = metricNumber(results.get('tests'), METRIC_PATTERNS.coverage);
  const critical = metricNumber(results.get('limits'), METRIC_PATTERNS.critical);
  const parts = [];
  if (coverage !== null && hasData(results.get('tests'))) parts.push(Math.max(0, Math.min(100, coverage)));
  if (critical !== null && hasData(results.get('limits'))) parts.push(Math.max(0, 100 - critical * 12));
  if (!parts.length) return null;
  return Math.max(0, Math.min(100, Math.round(parts.reduce((sum, value) => sum + value, 0) / parts.length)));
}

/** @param {number | null} score @returns {'good' | 'warn' | 'bad' | 'none'} */
export function scoreTone(score) {
  if (score === null) return 'none';
  return score >= 80 ? 'good' : score >= 55 ? 'warn' : 'bad';
}

/**
 * Everything the executive summary and the PDF need, derived once.
 * @param {Map<string, SectionResult>} results
 * @param {{ id: string }[]} sections
 * @param {boolean} running
 */
export function summarize(results, sections, running = false) {
  const critical = metricNumber(results.get('limits'), METRIC_PATTERNS.critical) ?? 0;
  const coverage = metricNumber(results.get('tests'), METRIC_PATTERNS.coverage);
  const asyncFailures = metricNumber(results.get('async'), METRIC_PATTERNS.asyncFailed) ?? 0;
  const scheduledErrors = metricNumber(results.get('scheduled'), METRIC_PATTERNS.scheduledErrors) ?? 0;
  const lowCoverage = coverage !== null && coverage < 75 && hasData(results.get('tests'));

  const unavailable = sections.filter((section) => isUnavailable(results.get(section.id))).map((section) => section.id);
  const queried = sections.filter((section) => results.has(section.id));
  const measured = queried.filter((section) => hasData(results.get(section.id))).map((section) => section.id);

  const findings = [];
  if (critical) findings.push({ key: 'criticalLimits', count: critical, target: 'limits' });
  if (lowCoverage) findings.push({ key: 'coverage', count: coverage, percent: true, target: 'tests' });
  if (asyncFailures) findings.push({ key: 'recentFailures', count: asyncFailures, target: 'async' });
  if (scheduledErrors) findings.push({ key: 'scheduledErrors', count: scheduledErrors, target: 'scheduled' });

  const score = healthScore(results);
  const complete = !running && queried.length === sections.length;
  /** @type {'running' | 'unmeasured' | 'findings' | 'clean'} */
  const status = running ? 'running'
    : !measured.length ? 'unmeasured'
      : findings.length ? 'findings'
        : 'clean';

  return {
    critical, coverage, asyncFailures, scheduledErrors, lowCoverage,
    findings, unavailable, measured, queried: queried.map((section) => section.id),
    score, scoreTone: scoreTone(score), complete, status,
    priorityTarget: findings[0]?.target || 'overview'
  };
}
