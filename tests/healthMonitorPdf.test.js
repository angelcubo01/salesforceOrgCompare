import { describe, expect, it } from 'vitest';
import { inflateSync } from 'node:zlib';
import { jsPDF } from 'jspdf';
import { buildHealthPdf, columnWidths, pickRows, rowTone, safe, toneOf } from '../code/lib/healthMonitorPdf.js';
import { summarize } from '../code/lib/healthMonitorScore.js';

const SECTIONS = [
  { id: 'overview', group: 'infrastructure', title: 'instance' },
  { id: 'limits', group: 'infrastructure', title: 'limits' },
  { id: 'tests', group: 'quality', title: 'tests' },
  { id: 'audit', group: 'operations', title: 'audit' }
];
const TEXT = {
  cover: 'Environment health report', coverSub: 'Diagnostic', environment: 'Environment information', name: 'Name', instance: 'Instance', api: 'API version', orgId: 'Organization ID', generated: 'Generated on',
  score: 'Health score', scoreNone: 'Not calculated', scoreNoneDetail: 'Data is missing, so the score cannot be calculated.', findings: 'Priority findings', noFindings: 'No priority findings.', areas: 'Areas', measured: 'measured',
  unavailable: 'without data', unmeasured: 'Areas without data', contents: 'Contents', chart: 'Distribution', rowsOf: '{shown} of {total} rows', page: 'Page {page} of {pages}', footer: 'Read-only report.',
  severityBad: 'Critical', severityWarn: 'Attention', severityGood: 'OK', noDataArea: 'This area returned no data.'
};
const text = (key, values = {}) => Object.entries(values).reduce((out, [k, v]) => out.split('{' + k + '}').join(String(v)), TEXT[key] ?? key);
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));

function build(results, over = {}) {
  const map = new Map(Object.entries(results));
  const summary = summarize(map, SECTIONS, false);
  return buildHealthPdf({
    JsPdf: jsPDF, org: { name: 'DEVSERVIC2', instanceUrl: 'https://x.my.salesforce.com', apiVersion: '63.0', id: '00DL' }, sections: SECTIONS, results: map, summary,
    text, label: (s) => s.title, groupLabel: (g) => g, findingLabel: (f) => `${f.count} ${f.key}`, generatedAt: '21 December 2026', ...over
  });
}

/**
 * The text of the document as a reader sees it. The PDF is compressed, so each content stream is inflated and the text operators
 * (Tj / TJ) are collected; searching the raw bytes would never find anything and make the assertions below meaningless.
 */
function allText(pdf) {
  const raw = Buffer.from(pdf.output('arraybuffer')).toString('latin1');
  const out = [];
  const objRe = /(\d+) 0 obj\s*<<([\s\S]*?)>>\s*stream\r?\n/g;
  let m;
  while ((m = objRe.exec(raw))) {
    const start = m.index + m[0].length;
    const end = raw.indexOf('endstream', start);
    let data = Buffer.from(raw.slice(start, end), 'latin1');
    if (/FlateDecode/.test(m[2])) { try { data = inflateSync(data); } catch { try { data = inflateSync(data.subarray(0, data.length - 1)); } catch { continue; } } }
    const content = data.toString('latin1');
    if (!content.includes('BT')) continue;
    out.push(...textOf(content));
  }
  return out.join(' | ');
}

/** The strings drawn on one page (1-based), in drawing order. Page content streams appear in page order in a jsPDF file. */
function pageText(pdf, page) {
  const raw = Buffer.from(pdf.output('arraybuffer')).toString('latin1');
  const streams = [];
  const objRe = /(\d+) 0 obj\s*<<([\s\S]*?)>>\s*stream\r?\n/g;
  let m;
  while ((m = objRe.exec(raw))) {
    const start = m.index + m[0].length;
    const end = raw.indexOf('endstream', start);
    let data = Buffer.from(raw.slice(start, end), 'latin1');
    if (/FlateDecode/.test(m[2])) { try { data = inflateSync(data); } catch { try { data = inflateSync(data.subarray(0, data.length - 1)); } catch { continue; } } }
    const content = data.toString('latin1');
    if (content.includes('BT')) streams.push(content);
  }
  return textOf(streams[page - 1] || '');
}

/** Every "(...)" string of a content stream, honouring the backslash escapes of PDF literal strings. */
function textOf(content) {
  const BACKSLASH = String.fromCharCode(92);
  const strings = [];
  let depth = 0;
  let current = '';
  for (let i = 0; i < content.length; i += 1) {
    const char = content[i];
    if (depth > 0 && char === BACKSLASH) {
      const next = content[i + 1];
      const octal = content.slice(i + 1, i + 4);
      if (octal.length === 3 && [...octal].every((c) => c >= '0' && c <= '7')) { current += String.fromCharCode(parseInt(octal, 8)); i += 3; } else { current += next; i += 1; }
      continue;
    }
    if (char === '(') { if (depth > 0) current += char; depth += 1; continue; }
    if (char === ')' && depth > 0) { depth -= 1; if (depth === 0) { strings.push(current); current = ''; } else current += char; continue; }
    if (depth > 0) current += char;
  }
  return strings;
}

const FULL = {
  overview: { columns: ['Data', 'Value'], rows: [['Org', 'Acme']], metrics: [{ label: 'Queries', value: 2, tone: 'good' }], chart: null, note: '' },
  limits: { columns: ['Limit', 'Used', '% used'], rows: many(30, (i) => [`Limit_${i}`, i, `${95 - i}%`]), metrics: [{ label: 'Critical ≥ 90%', value: 2, tone: 'bad' }, { label: 'Limits', value: 30 }], chart: { labels: many(30, (i) => `Limit_${i}`), values: many(30, (i) => 95 - i), suffix: '%' }, note: '' },
  tests: { columns: ['Class', 'Coverage'], rows: [['A', '80%']], metrics: [{ label: 'Overall coverage', value: '68%', tone: 'bad' }], chart: null, note: '' },
  audit: { columns: ['When', 'Who'], rows: [['now', 'me']], metrics: [{ label: 'Events', value: 1 }], chart: null, note: '' }
};

describe('Health Monitor PDF · texto seguro para Helvetica', () => {
  it('sustituye los símbolos que WinAnsi no dibuja y conserva acentos, ñ y puntuación', () => {
    expect(safe('Críticos ≥ 90% · Organización')).toBe('Críticos >= 90% · Organización');
    expect(safe('a → b ← c ✓ ✕')).toBe('a -> b <- c OK x');
    expect(safe('año – “ok” … €')).toBe('año – “ok” … €');
    expect(safe(null)).toBe('');
    expect(safe(undefined)).toBe('');
    expect(safe('日本語 ok')).toBe(' ok');
  });
});

describe('Health Monitor PDF · tonos y filas', () => {
  it('toneOf solo acepta los tonos conocidos', () => {
    expect(toneOf({ tone: 'bad' })).toBe('bad');
    expect(toneOf({ tone: 'purple' })).toBe('none');
    expect(toneOf(null)).toBe('none');
  });

  it('rowTone marca riesgos, fallos y porcentajes altos', () => {
    expect(rowTone(['Pwd', 'HIGH_RISK'])).toBe('bad');
    expect(rowTone(['Batch', 'Failed', 3])).toBe('bad');
    expect(rowTone(['Limit', '92%'])).toBe('bad');
    expect(rowTone(['Limit', '80%'])).toBe('warn');
    expect(rowTone(['Pwd', 'MEDIUM_RISK'])).toBe('warn');
    expect(rowTone(['Account', 'Read'])).toBe('none');
  });

  it('pickRows pone primero lo grave y respeta el límite', () => {
    const rows = [['ok'], ['Failed'], ['warning'], ['ok2'], ['HIGH_RISK']];
    const picked = pickRows(rows, 3);
    expect(picked.map((p) => p.row[0])).toEqual(['Failed', 'HIGH_RISK', 'warning']);
    expect(picked.map((p) => p.tone)).toEqual(['bad', 'bad', 'warn']);
  });

  it('columnWidths reparte el ancho total y da un mínimo a cada columna', () => {
    const widths = columnWidths(['Name', 'N'], [['a very long descriptive text value', '1']], 500);
    expect(widths).toHaveLength(2);
    expect(widths[0]).toBeGreaterThan(widths[1]);
    expect(widths.every((w) => w >= 44)).toBe(true);
  });
});

describe('Health Monitor PDF · documento completo', () => {
  it('genera un documento con portada, hallazgos, índice y una sección por área, sin marcas sin sustituir', () => {
    const { pdf, pages, pageOfSection } = build(FULL);
    const raw = allText(pdf);
    expect(pages).toBeGreaterThanOrEqual(3);
    expect(Object.keys(pageOfSection).sort()).toEqual(['audit', 'limits', 'overview', 'tests']);
    expect(raw).toContain('Environment health report');
    expect(raw).toContain('Page 1 of ' + pages);
    expect(raw).not.toContain('{page}');
    expect(raw).not.toContain('{pages}');
    expect(raw).not.toContain('{shown}');
    expect(raw).not.toContain('{total}');
  });

  it('las áreas cortas comparten página (no hay una página por área)', () => {
    const { pages } = build(FULL);
    // cover + contents + areas: with four short areas this must stay far below one page per area
    expect(pages).toBeLessThanOrEqual(2 + SECTIONS.length);
    const second = build({ ...FULL, limits: { ...FULL.limits, rows: [['a', 1, '10%']], chart: null } });
    expect(second.pages).toBeLessThan(2 + SECTIONS.length);
  });

  it('cada número de página del índice apunta a una página existente y en orden creciente', () => {
    const { pages, pageOfSection } = build(FULL);
    const numbers = SECTIONS.map((s) => pageOfSection[s.id]);
    expect(numbers.every((n) => Number.isInteger(n) && n >= 1 && n <= pages)).toBe(true);
    expect([...numbers].sort((a, b) => a - b)).toEqual(numbers);
  });

  it('el índice y el título de cada área dicen el mismo estado, con palabras y no solo con color', () => {
    const { pdf } = build({ ...FULL, tests: { columns: [], rows: [], metrics: [], chart: null, failed: true, reason: 'ERROR', note: 'INSUFFICIENT_ACCESS' } });
    const raw = allText(pdf);
    // limits has a "bad" metric → Critical; overview only has a good one → OK; tests failed → "without data"
    const count = (word) => raw.split(word).length - 1;
    expect(count('Critical')).toBeGreaterThanOrEqual(2); // the title chip and the contents line of the same area
    expect(count('without data')).toBeGreaterThanOrEqual(2);
    expect(count('OK')).toBeGreaterThanOrEqual(1);
  });

  it('el título de un área nunca queda solo al final de una página, separado de su contenido', () => {
    // Many areas of different sizes, so that some of them start close to the foot of a page. Each area is given a distinctive title.
    const sections = many(14, (i) => ({ id: `s${i}`, group: 'quality', title: `Area${i}` }));
    const titles = new Set(sections.map((s) => s.title));
    let checkedPages = 0;
    for (let shift = 0; shift < 12; shift += 1) {
      const results = Object.fromEntries(sections.map((s, i) => {
        const rows = ((i * 7 + shift * 3) % 13) + 1;
        return [s.id, { columns: ['Name', 'Value'], rows: many(rows, (r) => [`n${r}`, r]), metrics: [{ label: 'Total', value: rows }], chart: null, note: '' }];
      }));
      const map = new Map(Object.entries(results));
      const { pdf, pages } = buildHealthPdf({
        JsPdf: jsPDF, org: { name: 'DEVSERVIC2', instanceUrl: 'https://x.my.salesforce.com', apiVersion: '63.0', id: '00DL' }, sections, results: map, summary: summarize(map, sections, false),
        text, label: (s) => s.title, groupLabel: (g) => g, findingLabel: (f) => `${f.count} ${f.key}`, generatedAt: '21 December 2026'
      });
      for (let page = 1; page <= pages; page += 1) {
        // the last two strings are the footer; before them comes the last thing drawn on the page
        const content = pageText(pdf, page).slice(0, -2).filter((w) => w !== '');
        // An area header carries its group in capitals (the contents page writes it in lower case). Every area here has a table, so
        // whatever follows the LAST header on a page must include that table's column header; if it does not, the title and its
        // metric cards were left at the foot of the page and the data went to the next one.
        const header = content.lastIndexOf('QUALITY');
        if (header >= 0) {
          expect(content.slice(header).includes('Name'), `shift=${shift} page=${page}: the area "${content[header - 1]}" ends the page without its table`).toBe(true);
        }
        checkedPages += 1;
      }
    }
    expect(checkedPages).toBeGreaterThan(40);
  });

  it('indica cuando se recortan filas en vez de callarlo', () => {
    const { truncated } = build(FULL);
    expect(truncated).toBe(true);
    const small = build({ ...FULL, limits: { ...FULL.limits, rows: [['a', 1, '10%']], chart: { labels: ['a'], values: [10], suffix: '%' } } });
    expect(small.truncated).toBe(false);
  });

  it('sin ninguna área medida no inventa una nota: portada "Not calculated"', () => {
    const failed = Object.fromEntries(SECTIONS.map((s) => [s.id, { columns: [], rows: [], metrics: [], chart: null, failed: true, reason: 'NO_SID', note: 'There is no active session' }]));
    const { pdf, pages } = build(failed);
    const raw = allText(pdf);
    expect(raw).toContain('Not calculated');
    expect(pages).toBeGreaterThanOrEqual(2);
  });

  it('una sección sin datos o sin acceso sale como "sin datos" y el resto del informe se genera igual', () => {
    const { pages, pageOfSection } = build({ ...FULL, tests: { columns: [], rows: [], metrics: [], chart: null, failed: true, reason: 'ERROR', note: 'INSUFFICIENT_ACCESS' } });
    expect(pages).toBeGreaterThanOrEqual(3);
    expect(pageOfSection.tests).toBeGreaterThan(0);
    expect(pageOfSection.limits).toBeGreaterThan(0);
  });

  it('los símbolos que Helvetica no dibuja nunca llegan al documento (salen como >=, ->, OK)', () => {
    const { pdf } = build({
      ...FULL,
      limits: { ...FULL.limits, metrics: [{ label: 'Críticos ≥ 90% → revisar ✓', value: 2, tone: 'bad' }], rows: [['Límite ≤ 5', 1, '95%']], chart: null }
    });
    const raw = allText(pdf);
    // A single unsupported symbol makes jsPDF re-encode the WHOLE string as UTF-16, which shows up as a NUL byte between every
    // letter ("C r i t i c o s"). So the real check is that no drawn string contains a NUL, not that the symbol is missing.
    expect(raw.includes(String.fromCharCode(0))).toBe(false);
    expect(raw).toContain('Críticos >= 90% -> revisar OK');
    expect(raw).toContain('Límite <= 5');
  });

  it('no falla con datos extremos: textos largos, caracteres fuera de Latin-1 y tablas sin filas', () => {
    expect(() => build({
      ...FULL,
      overview: { columns: ['Data', 'Value'], rows: [['x'.repeat(2000), '日本語 → ≥ ✓']], metrics: [{ label: 'y'.repeat(300), value: 'z'.repeat(80) }], chart: { labels: [], values: [], suffix: '' }, note: 'n'.repeat(1500) },
      audit: { columns: ['A'], rows: [], metrics: [], chart: null, note: '' }
    })).not.toThrow();
  });
});
