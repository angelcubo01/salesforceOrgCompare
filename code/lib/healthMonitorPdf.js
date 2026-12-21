/**
 * Generador del informe PDF del Health Monitor.
 *
 * Es un módulo propio y sin acceso al DOM: recibe los resultados ya calculados y un constructor de jsPDF, de modo que se puede
 * probar en Node. Estructura del documento (pensada para quien lo recibe, no para quien lo genera):
 *   1. Portada: entorno, fecha, índice de salud y cuatro indicadores.
 *   2. Hallazgos prioritarios y áreas sin datos, en una sola página.
 *   3. Índice de áreas con su estado y su página.
 *   4. Cada área: indicadores con color de estado, gráfico, y las filas más relevantes de su tabla.
 *
 * La tipografía integrada de jsPDF (Helvetica) solo cubre WinAnsi: acentos y ñ sí, pero ≥ ≤ → ✓ no. Todo el texto pasa por
 * `safe()`, que los sustituye por equivalentes legibles en vez de dejar que el PDF muestre letras separadas o signos rotos.
 */

/** Colores del informe (RGB). El color transmite estado; el texto siempre lo repite con palabras. */
const COLOR = Object.freeze({
  ink: [24, 38, 58], text: [43, 62, 82], muted: [100, 117, 137], line: [214, 225, 234], soft: [243, 247, 251], white: [255, 255, 255],
  brand: [11, 92, 171], brandSoft: [228, 240, 251], head: [28, 69, 105],
  good: [30, 140, 70], goodSoft: [226, 244, 232], warn: [190, 120, 10], warnSoft: [254, 243, 218], bad: [196, 40, 60], badSoft: [253, 230, 233],
  none: [120, 132, 148], noneSoft: [238, 241, 245]
});

const TONES = Object.freeze({
  good: { fg: COLOR.good, bg: COLOR.goodSoft },
  warn: { fg: COLOR.warn, bg: COLOR.warnSoft },
  bad: { fg: COLOR.bad, bg: COLOR.badSoft },
  none: { fg: COLOR.none, bg: COLOR.noneSoft }
});

const REPLACEMENTS = [['≥', '>='], ['≤', '<='], ['→', '->'], ['←', '<-'], ['↻', ''], ['✓', 'OK'], ['✕', 'x'], ['⌃', ''], ['⌄', ''], [' ', ' '], [' ', ' '], [' ', ' ']];

/** Text that Helvetica/WinAnsi can draw: swaps unsupported symbols and drops what is still outside the set. */
export function safe(value) {
  let text = String(value ?? '');
  for (const [from, to] of REPLACEMENTS) text = text.split(from).join(to);
  let out = '';
  for (const char of text) {
    const code = char.codePointAt(0);
    // Latin-1 plus the WinAnsi extras that Helvetica draws: bullets, dashes, quotes, ellipsis, euro, trademark
    if (code === 9 || code === 10 || (code >= 32 && code <= 126) || (code >= 160 && code <= 255) || [0x2013, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2026, 0x20ac, 0x2122].includes(code)) out += char;
    else if (code > 255) out += '';
  }
  return out;
}

/** Tone of a metric as it arrives from the background (good / warn / bad), or 'none' without one. */
export function toneOf(metric) {
  return metric?.tone === 'good' || metric?.tone === 'warn' || metric?.tone === 'bad' ? metric.tone : 'none';
}

/** Tone of a table row from its text: critical / high risk words, then warnings. Neutral rows get none. */
export function rowTone(row) {
  const text = (row || []).map((cell) => String(cell ?? '')).join(' ').toLowerCase();
  if (/\b(high_risk|critical|crítico|critico|critique|failed|aborted|error|invalid|insecure|inseguro|no válid|non valid)\b/.test(text) || text.includes('non sécurisé')) return 'bad';
  const percent = (text.match(/(\d{1,3})\s?%/g) || []).map((item) => Number.parseInt(item, 10)).filter((n) => Number.isFinite(n));
  if (percent.length && Math.max(...percent) >= 90) return 'bad';
  if (/\b(medium_risk|warning|aviso|attention|blocked|waiting|open|abierto|ouvert)\b/.test(text) || (percent.length && Math.max(...percent) >= 75)) return 'warn';
  return 'none';
}

/** Rows worth printing: the ones with a tone first (worst first), then the rest in their original order, capped to `limit`. */
export function pickRows(rows, limit) {
  const list = (rows || []).map((row, index) => ({ row, index, tone: rowTone(row) }));
  const rank = { bad: 0, warn: 1, none: 2 };
  const ordered = [...list].sort((a, b) => rank[a.tone] - rank[b.tone] || a.index - b.index);
  return ordered.slice(0, limit).map((item) => ({ row: item.row, tone: item.tone }));
}

/** Cell width weights: first column wider for text-heavy tables; numeric columns narrower. */
export function columnWidths(columns, rows, total) {
  const count = columns.length;
  if (!count) return [];
  const weights = columns.map((column, index) => {
    const sample = [String(column), ...(rows || []).slice(0, 30).map((row) => String(row[index] ?? ''))];
    const longest = Math.max(...sample.map((cell) => cell.length));
    const numeric = sample.slice(1).length > 0 && sample.slice(1).every((cell) => /^[\d.,%\s]*$/.test(cell));
    return Math.max(6, Math.min(numeric ? 10 : 40, longest));
  });
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((weight) => Math.max(44, (weight / sum) * total));
}

/**
 * @param {{
 *   JsPdf: new (options: object) => any,
 *   org: { name?: string, instanceUrl?: string, apiVersion?: string, id?: string } | null,
 *   sections: { id: string, group: string, title: string }[],
 *   results: Map<string, any>,
 *   summary: { score: number | null, scoreTone: string, findings: { key: string, count: number, percent?: boolean, target: string }[], unavailable: string[], measured: string[], status: string, critical: number, coverage: number | null },
 *   text: (key: string, values?: object) => string,
 *   label: (section: { id: string, group: string, title: string }) => string,
 *   groupLabel: (group: string) => string,
 *   findingLabel: (finding: object) => string,
 *   logo?: string | null,
 *   generatedAt: string,
 *   limits?: { rowsPerTable?: number, chartBars?: number }
 * }} input
 * @returns {{ pdf: any, pages: number, pageOfSection: Record<string, number>, truncated: boolean }}
 */
export function buildHealthPdf(input) {
  const { JsPdf, org, sections, results, summary, text, label, groupLabel, findingLabel, logo = null, generatedAt } = input;
  const rowsPerTable = input.limits?.rowsPerTable ?? 14;
  const chartBars = input.limits?.chartBars ?? 10;
  const pdf = new JsPdf({ unit: 'pt', format: 'a4', compress: true });
  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const M = 42;
  const R = W - M;
  const U = R - M;
  const TOP = 58;
  const BOTTOM = H - 46;
  let y = TOP;
  let truncated = false;
  const pageOfSection = {};

  const t = (key, values) => safe(text(key, values));
  const fill = (rgb) => pdf.setFillColor(...rgb);
  const ink = (rgb) => pdf.setTextColor(...rgb);
  const stroke = (rgb) => pdf.setDrawColor(...rgb);
  const font = (style = 'normal', size = 9) => { pdf.setFont('helvetica', style); pdf.setFontSize(size); };

  const runningHeader = () => {
    font('bold', 8.5); ink(COLOR.brand);
    pdf.text('Salesforce Org Compare', M, 30);
    font('normal', 8.5); ink(COLOR.muted);
    pdf.text(safe(`${org?.name || ''}`), R, 30, { align: 'right' });
    stroke(COLOR.line); pdf.setLineWidth(0.6); pdf.line(M, 38, R, 38);
  };
  const newPage = () => { pdf.addPage(); runningHeader(); y = TOP; };
  const need = (height) => { if (y + height > BOTTOM) newPage(); };

  const toneBox = (x, top, width, height, tone) => { fill(TONES[tone].bg); pdf.roundedRect(x, top, width, height, 4, 4, 'F'); fill(TONES[tone].fg); pdf.rect(x, top + 2, 3, height - 4, 'F'); };
  const wrap = (value, width, size) => { font('normal', size); return pdf.splitTextToSize(safe(value), width); };

  /** A section title with a coloured chip showing its state. */
  const sectionTitle = (title, group, tone, stateText) => {
    need(46);
    fill(COLOR.brandSoft); pdf.roundedRect(M, y, U, 30, 5, 5, 'F');
    fill(COLOR.brand); pdf.roundedRect(M, y, 4, 30, 2, 2, 'F');
    font('bold', 12.5); ink(COLOR.ink); pdf.text(safe(title), M + 14, y + 15);
    font('normal', 8); ink(COLOR.muted); pdf.text(safe(group).toUpperCase(), M + 14, y + 25);
    if (stateText) {
      font('bold', 8); const w = pdf.getTextWidth(safe(stateText)) + 14;
      fill(TONES[tone].bg); pdf.roundedRect(R - w - 8, y + 7, w, 16, 8, 8, 'F');
      ink(TONES[tone].fg); pdf.text(safe(stateText), R - w - 1, y + 18);
    }
    y += 40;
  };

  const metricCards = (metrics) => {
    const list = (metrics || []).slice(0, 12);
    if (!list.length) return;
    const perRow = 4; const gap = 8; const cardW = (U - gap * (perRow - 1)) / perRow; const cardH = 40;
    for (let i = 0; i < list.length; i += perRow) {
      need(cardH + 8);
      list.slice(i, i + perRow).forEach((metric, col) => {
        const x = M + col * (cardW + gap); const tone = toneOf(metric);
        fill(COLOR.soft); pdf.roundedRect(x, y, cardW, cardH, 4, 4, 'F');
        fill(TONES[tone].fg); pdf.rect(x, y + 3, 3, cardH - 6, 'F');
        font('bold', 15); ink(tone === 'none' ? COLOR.ink : TONES[tone].fg);
        pdf.text(safe(String(metric.value ?? '—')).slice(0, 14), x + 11, y + 20);
        font('normal', 7.5); ink(COLOR.muted);
        const lines = pdf.splitTextToSize(safe(metric.label), cardW - 16).slice(0, 2);
        pdf.text(lines, x + 11, y + 31);
      });
      y += cardH + 8;
    }
  };

  const bars = (chart) => {
    if (!chart?.values?.length) return;
    const values = chart.values.slice(0, chartBars).map((value) => Number(value) || 0);
    const percentScale = String(chart.suffix || '').includes('%');
    const max = percentScale ? 100 : Math.max(...values, 1);
    need(18 + values.length * 17);
    font('bold', 8.5); ink(COLOR.muted); pdf.text(t('chart').toUpperCase(), M, y + 8); y += 16;
    values.forEach((value, index) => {
      need(17);
      const tone = percentScale ? (value >= 90 ? 'bad' : value >= 75 ? 'warn' : 'good') : 'none';
      font('normal', 8); ink(COLOR.text);
      pdf.text(safe(String(chart.labels?.[index] ?? '—')).slice(0, 38), M, y + 8);
      const barX = M + 190; const barW = U - 190 - 70;
      fill(COLOR.line); pdf.roundedRect(barX, y, barW, 8, 4, 4, 'F');
      fill(tone === 'none' ? COLOR.brand : TONES[tone].fg); pdf.roundedRect(barX, y, Math.max(3, Math.min(barW, (barW * value) / max)), 8, 4, 4, 'F');
      font('bold', 8); ink(COLOR.text); pdf.text(safe(`${chart.values[index]}${chart.suffix || ''}`), R, y + 8, { align: 'right' });
      y += 17;
    });
    if ((chart.values || []).length > values.length) { font('normal', 7.5); ink(COLOR.muted); pdf.text(t('rowsOf', { shown: values.length, total: chart.values.length }), R, y + 4, { align: 'right' }); y += 12; truncated = true; }
    y += 6;
  };

  const table = (columns, sourceRows) => {
    if (!columns?.length) return;
    const total = (sourceRows || []).length;
    const picked = pickRows(sourceRows, rowsPerTable);
    if (total > picked.length) truncated = true;
    const widths = columnWidths(columns, sourceRows, U);
    const head = () => {
      const lines = columns.map((column, i) => pdf.splitTextToSize(safe(column), widths[i] - 12).slice(0, 2));
      const height = Math.max(20, ...lines.map((l) => l.length * 9 + 9));
      need(height + 44);
      fill(COLOR.head); pdf.rect(M, y, U, height, 'F');
      font('bold', 8); ink(COLOR.white);
      let x = M; lines.forEach((l, i) => { pdf.text(l, x + 6, y + 13); x += widths[i]; });
      y += height;
    };
    head();
    picked.forEach(({ row, tone }, index) => {
      const cells = columns.map((_, i) => { font('normal', 8); return pdf.splitTextToSize(safe(String(row[i] ?? '—')), widths[i] - 12).slice(0, 4); });
      const height = Math.max(18, ...cells.map((l) => l.length * 9.5 + 8));
      if (y + height > BOTTOM) { newPage(); head(); }
      fill(index % 2 ? COLOR.soft : COLOR.white); pdf.rect(M, y, U, height, 'F');
      if (tone !== 'none') { fill(TONES[tone].fg); pdf.rect(M, y, 3, height, 'F'); }
      stroke(COLOR.line); pdf.setLineWidth(0.4); pdf.line(M, y + height, R, y + height);
      font('normal', 8); ink(tone === 'bad' ? COLOR.bad : COLOR.text);
      let x = M; cells.forEach((l, i) => { pdf.text(l, x + 6, y + 12); x += widths[i]; });
      y += height;
    });
    y += 6;
    if (total > picked.length) { font('normal', 7.5); ink(COLOR.muted); pdf.text(t('rowsOf', { shown: picked.length, total }), R, y + 4, { align: 'right' }); y += 14; }
    y += 8;
  };

  // --- 1. Portada --------------------------------------------------------------------------------------------------------
  if (logo) { try { pdf.addImage(logo, 'PNG', M, 44, 96, 62); } catch { /* the report is valid without the logo */ } }
  font('bold', 22); ink(COLOR.ink); pdf.text(t('cover'), M + (logo ? 112 : 0), 76);
  font('normal', 10); ink(COLOR.muted);
  const sub = pdf.splitTextToSize(t('coverSub'), U - (logo ? 112 : 0));
  pdf.text(sub, M + (logo ? 112 : 0), 94);
  stroke(COLOR.brand); pdf.setLineWidth(1.4); pdf.line(M, 124, R, 124);

  // environment block (left) + score (right)
  const envTop = 146;
  font('bold', 8.5); ink(COLOR.muted); pdf.text(t('environment').toUpperCase(), M, envTop);
  const envRows = [[t('name'), org?.name || '—'], [t('instance'), org?.instanceUrl || '—'], [t('api'), org?.apiVersion || '—'], ...(org?.id ? [[t('orgId'), org.id]] : []), [t('generated'), generatedAt]];
  let ey = envTop + 18;
  envRows.forEach(([k, v]) => { font('bold', 9); ink(COLOR.text); pdf.text(`${safe(k)}`, M, ey); font('normal', 9); ink(COLOR.muted); pdf.text(pdf.splitTextToSize(safe(v), 250).slice(0, 2), M + 92, ey); ey += 16; });

  const scoreX = R - 170; const scoreTone = summary.score === null ? 'none' : summary.scoreTone === 'bad' ? 'bad' : summary.scoreTone === 'warn' ? 'warn' : 'good';
  fill(TONES[scoreTone].bg); pdf.roundedRect(scoreX, envTop - 12, 170, 112, 8, 8, 'F');
  fill(TONES[scoreTone].fg); pdf.roundedRect(scoreX, envTop - 12, 5, 112, 2, 2, 'F');
  font('bold', 8.5); ink(COLOR.muted); pdf.text(t('score').toUpperCase(), scoreX + 18, envTop + 8);
  font('bold', summary.score === null ? 24 : 38); ink(TONES[scoreTone].fg);
  pdf.text(summary.score === null ? t('scoreNone') : `${summary.score}%`, scoreX + 18, envTop + 54);
  font('normal', 8); ink(COLOR.muted);
  const scoreNote = summary.score === null ? t('scoreNoneDetail') : t(scoreTone === 'good' ? 'severityGood' : scoreTone === 'warn' ? 'severityWarn' : 'severityBad');
  pdf.text(pdf.splitTextToSize(scoreNote, 146).slice(0, 3), scoreX + 18, envTop + 72);

  // four indicators
  y = Math.max(ey, envTop + 112) + 30;
  const kpis = [
    [String(summary.findings.length || 0), t('findings'), summary.findings.length ? 'bad' : (summary.status === 'unmeasured' ? 'none' : 'good')],
    [String(summary.measured.length), `${t('areas')} ${t('measured')}`, 'good'],
    [String(summary.unavailable.length), `${t('areas')} ${t('unavailable')}`, summary.unavailable.length ? 'warn' : 'good'],
    [summary.coverage !== null && summary.measured.includes('tests') ? `${summary.coverage}%` : '—', 'Apex', summary.coverage !== null && summary.coverage < 75 ? 'bad' : summary.coverage === null ? 'none' : 'good']
  ];
  const kw = (U - 3 * 8) / 4;
  kpis.forEach(([value, caption, tone], i) => {
    const x = M + i * (kw + 8);
    fill(COLOR.soft); pdf.roundedRect(x, y, kw, 52, 5, 5, 'F'); fill(TONES[tone].fg); pdf.rect(x, y + 4, 3, 44, 'F');
    font('bold', 20); ink(TONES[tone].fg); pdf.text(safe(value), x + 14, y + 29);
    font('normal', 8); ink(COLOR.muted); pdf.text(pdf.splitTextToSize(safe(caption), kw - 22).slice(0, 2), x + 14, y + 42);
  });
  y += 92;

  // --- 2. Hallazgos prioritarios y áreas sin datos -------------------------------------------------------------------------
  font('bold', 12); ink(COLOR.ink); pdf.text(t('findings'), M, y); y += 14;
  stroke(COLOR.line); pdf.setLineWidth(0.6); pdf.line(M, y, R, y); y += 14;
  if (!summary.findings.length) {
    const none = summary.status === 'unmeasured' ? t('scoreNoneDetail') : t('noFindings');
    toneBox(M, y - 4, U, 30, summary.status === 'unmeasured' ? 'none' : 'good'); font('normal', 9.5); ink(COLOR.text); pdf.text(pdf.splitTextToSize(none, U - 24).slice(0, 2), M + 12, y + 12); y += 40;
  } else {
    summary.findings.forEach((finding) => {
      need(34);
      toneBox(M, y - 4, U, 28, 'bad');
      font('bold', 10); ink(COLOR.bad); pdf.text(safe(findingLabel(finding)), M + 12, y + 14);
      const target = sections.find((section) => section.id === finding.target);
      if (target) { font('normal', 8.5); ink(COLOR.muted); pdf.text(safe(label(target)), R - 10, y + 14, { align: 'right' }); }
      y += 36;
    });
  }
  if (summary.unavailable.length) {
    y += 6; need(30);
    font('bold', 10); ink(COLOR.ink); pdf.text(t('unmeasured'), M, y); y += 14;
    summary.unavailable.forEach((id) => {
      const section = sections.find((item) => item.id === id); if (!section) return;
      const result = results.get(id); need(28);
      toneBox(M, y - 4, U, 24, 'warn');
      font('bold', 9); ink(COLOR.warn); pdf.text(safe(label(section)), M + 12, y + 11);
      font('normal', 8); ink(COLOR.muted); pdf.text(pdf.splitTextToSize(safe(result?.note || t('noDataArea')), U - 230).slice(0, 1), R - 10, y + 11, { align: 'right' });
      y += 30;
    });
  }

  // --- 3. Índice (la numeración se rellena al terminar) ---------------------------------------------------------------------
  newPage();
  const contentsPage = pdf.getNumberOfPages();
  font('bold', 14); ink(COLOR.ink); pdf.text(t('contents'), M, y + 4); y += 24;
  const tocRowsY = {};
  sections.forEach((section) => { tocRowsY[section.id] = y; y += 22; });

  /** Height an area needs to begin on the current page without leaving its title orphaned. */
  const minimumHeight = (section, result) => {
    const title = 52;
    if (summary.unavailable.includes(section.id)) return title + 60;
    const cards = (result.metrics || []).length ? 56 : 0;
    const rows = (result.rows || []).length;
    const chart = (result.chart?.values || []).length ? 34 + Math.min(chartBars, result.chart.values.length) * 17 : 0;
    // a short block must fit whole; a long one only needs its header and a few rows
    const first = chart || (rows ? 44 + Math.min(rows, 4) * 20 : 30);
    return title + cards + first;
  };

  /** State of an area: unavailable > bad > warn > good (it has data) > none (nothing to show). */
  const areaTone = (section, result) => {
    if (summary.unavailable.includes(section.id)) return 'warn';
    const tones = (result?.metrics || []).map(toneOf);
    if (tones.includes('bad')) return 'bad';
    if (tones.includes('warn')) return 'warn';
    return (result?.metrics || []).length || (result?.rows || []).length ? 'good' : 'none';
  };
  const toneWord = (tone, unavailable) => (unavailable ? t('unavailable') : tone === 'bad' ? t('severityBad') : tone === 'warn' ? t('severityWarn') : tone === 'good' ? t('severityGood') : '');

  // --- 4. Áreas -------------------------------------------------------------------------------------------------------------
  sections.forEach((section) => {
    const result = results.get(section.id);
    if (!result) return;
    // an area starts on the current page when its title and a first block fit; otherwise on a fresh one
    if (y + minimumHeight(section, result) > BOTTOM) newPage(); else y += 10;
    pageOfSection[section.id] = pdf.getNumberOfPages();
    const unavailable = summary.unavailable.includes(section.id);
    const tone = areaTone(section, result);
    const stateText = toneWord(tone, unavailable);
    sectionTitle(label(section), groupLabel(section.group), tone, stateText);
    if (unavailable) {
      toneBox(M, y - 4, U, 36, 'warn');
      font('bold', 9.5); ink(COLOR.warn); pdf.text(t('noDataArea'), M + 12, y + 11);
      font('normal', 8.5); ink(COLOR.muted); pdf.text(pdf.splitTextToSize(safe(result.note || ''), U - 24).slice(0, 2), M + 12, y + 24);
      y += 48;
      return;
    }
    metricCards(result.metrics);
    bars(result.chart);
    if (result.columns?.length && (result.rows || []).length) table(result.columns, result.rows);
    if (result.note) { need(30); toneBox(M, y - 4, U, 26, 'warn'); font('normal', 8.5); ink(COLOR.text); pdf.text(pdf.splitTextToSize(safe(result.note), U - 24).slice(0, 2), M + 12, y + 11); y += 34; }
    if (!(result.metrics || []).length && !(result.rows || []).length && !(result.chart?.values || []).length && !result.note) { font('normal', 9); ink(COLOR.muted); pdf.text(t('noDataArea'), M, y + 8); y += 22; }
  });

  // fill in the table of contents now that every page number is known
  const pages = pdf.getNumberOfPages();
  pdf.setPage(contentsPage);
  sections.forEach((section) => {
    const rowY = tocRowsY[section.id]; const page = pageOfSection[section.id];
    const unavailable = summary.unavailable.includes(section.id);
    const tone = page ? areaTone(section, results.get(section.id)) : 'none';
    fill(TONES[tone].fg); pdf.circle(M + 6, rowY - 3, 3, 'F');
    font('normal', 10); ink(page ? COLOR.ink : COLOR.muted); pdf.text(safe(label(section)), M + 20, rowY);
    font('normal', 8.5); ink(COLOR.muted); pdf.text(safe(groupLabel(section.group)), M + 250, rowY);
    if (page && tone !== 'none' && tone !== 'good') { font('bold', 8); ink(TONES[tone].fg); pdf.text(toneWord(tone, unavailable), R - 40, rowY, { align: 'right' }); }
    if (page) { font('bold', 10); ink(COLOR.brand); pdf.text(String(page), R, rowY, { align: 'right' }); try { pdf.link(M, rowY - 11, U, 18, { pageNumber: page }); } catch { /* link is optional */ } }
    stroke(COLOR.line); pdf.setLineWidth(0.4); pdf.line(M + 20, rowY + 6, R, rowY + 6);
  });

  // footer on every page
  for (let page = 1; page <= pages; page += 1) {
    pdf.setPage(page);
    stroke(COLOR.line); pdf.setLineWidth(0.6); pdf.line(M, H - 34, R, H - 34);
    font('normal', 7.5); ink(COLOR.muted);
    pdf.text(t('footer'), M, H - 22);
    pdf.text(t('page', { page, pages }), R, H - 22, { align: 'right' });
  }
  return { pdf, pages, pageOfSection, truncated };
}
