import { escapeHtml } from '../../../shared/htmlEscape.js';
import { logiArtifactCsv, logiArtifactFilename, normalizeLogiArtifact } from '../../../shared/logi/logiArtifacts.js';

/** Templates contain no model-generated markup or executable content. */
export function renderLogiArtifact(raw, index, t) {
  const artifact = normalizeLogiArtifact(raw);
  if (!artifact) return '';
  const title = escapeHtml(artifact.title);
  const description = artifact.description ? `<p>${escapeHtml(artifact.description)}</p>` : '';
  const button = (format, label) => `<button type="button" data-logi-artifact-download="${format}" data-msg-index="${index}">${escapeHtml(label)}</button>`;
  let preview, actions;
  if (artifact.kind === 'document') {
    const table = artifact.columns.length ? `<div class="logi-artifact-table-wrap"><table class="logi-artifact-data"><thead><tr>${artifact.columns.map((column) => `<th scope="col">${escapeHtml(column)}</th>`).join('')}</tr></thead><tbody>${artifact.rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(String(cell ?? ''))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '';
    preview = `<details class="logi-artifact-preview"><summary>${escapeHtml(t('logi.framework.artifact.preview'))}</summary><pre>${escapeHtml(artifact.body)}</pre>${table}</details>`;
    actions = [button('md', 'Markdown'), button('txt', 'TXT'), button('pdf', 'PDF')];
    if (artifact.columns.length) actions.push(button('csv', 'CSV'), button('json', 'JSON'));
  } else if (artifact.kind === 'chart') {
    const min = Math.min(0, ...artifact.points.map((point) => point.value));
    const max = Math.max(0, ...artifact.points.map((point) => point.value));
    const range = max - min || 1;
    const rows = artifact.points.map(({ label, value }) => `<tr><th scope="row">${escapeHtml(label)}</th><td><span class="logi-artifact-bar" aria-hidden="true"><i style="left:${Math.round((Math.min(0, value) - min) / range * 10000) / 100}%;width:${Math.round(Math.abs(value) / range * 10000) / 100}%"></i></span></td><td>${escapeHtml(String(value))}${artifact.unit ? ` ${escapeHtml(artifact.unit)}` : ''}</td></tr>`).join('');
    preview = `<table class="logi-artifact-chart"><caption>${title}</caption><tbody>${rows}</tbody></table>`;
    actions = [button('svg', 'SVG'), button('png', 'PNG'), button('csv', 'CSV'), button('json', 'JSON')];
  } else {
    const names = new Map(artifact.nodes.map(({ id, label }) => [id, label]));
    const rows = artifact.edges.map(({ from, to }) => `<tr><th scope="row"><span>${escapeHtml(names.get(from))}</span></th><td aria-hidden="true">→</td><td><span>${escapeHtml(names.get(to))}</span></td></tr>`).join('');
    preview = `<table class="logi-artifact-diagram"><caption>${title}</caption><tbody>${rows}</tbody></table>`;
    actions = [button('svg', 'SVG'), button('png', 'PNG'), button('csv', 'CSV'), button('json', 'JSON')];
  }
  return `<section class="logi-artifact" aria-label="${title}"><div class="logi-artifact-heading"><span aria-hidden="true">${artifact.kind === 'chart' ? '▤' : '▧'}</span><div><strong>${title}</strong>${description}</div></div><div class="logi-artifact-note">${escapeHtml(t('logi.framework.artifact.review'))} ${escapeHtml(t('logi.framework.artifact.source'))}</div>${preview}<div class="logi-artifact-actions">${actions.join('')}</div></section>`;
}

function chartSvg(artifact, sourceLabel = '') {
  const width = 720, rowHeight = 32, left = 210, chartWidth = 350;
  const height = 105 + rowHeight * artifact.points.length;
  const min = Math.min(0, ...artifact.points.map((point) => point.value));
  const max = Math.max(0, ...artifact.points.map((point) => point.value));
  const range = max - min || 1;
  const labels = artifact.points.map(({ label, value }, i) => {
    const y = 65 + i * rowHeight;
    const barX = Math.round((left + chartWidth * (Math.min(0, value) - min) / range) * 100) / 100;
    const barWidth = Math.round(chartWidth * Math.abs(value) / range * 100) / 100;
    const shortLabel = label.length > 30 ? `${label.slice(0, 29)}…` : label;
    return `<text x="12" y="${y + 14}" font-size="12" fill="#334155"><title>${escapeHtml(label)}</title>${escapeHtml(shortLabel)}</text><rect x="${barX}" y="${y}" width="${barWidth}" height="18" rx="4" fill="#0284c7"/><text x="${left + chartWidth + 12}" y="${y + 14}" font-size="12" fill="#334155">${escapeHtml(String(value))} ${escapeHtml(artifact.unit)}</text>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img"><title>${escapeHtml(artifact.title)}</title><rect width="100%" height="100%" fill="#fff"/><text x="12" y="30" font-family="sans-serif" font-size="17" font-weight="bold" fill="#0f172a">${escapeHtml(artifact.title)}</text><g font-family="sans-serif">${labels}<text x="12" y="${height - 12}" font-size="10" fill="#475569">${escapeHtml(sourceLabel)}</text></g></svg>`;
}

function diagramSvg(artifact, sourceLabel = '') {
  const width = 700, height = 92 + artifact.nodes.length * 52;
  const positions = new Map(artifact.nodes.map((node, index) => [node.id, 56 + index * 52]));
  const edges = artifact.edges.map(({ from, to }) => {
    const y1 = positions.get(from) + 15, y2 = positions.get(to) + 15;
    return `<path d="M 400 ${y1} C 610 ${y1}, 610 ${y2}, 400 ${y2}" fill="none" stroke="#0284c7" stroke-width="2" marker-end="url(#arrow)"/>`;
  }).join('');
  const nodes = artifact.nodes.map(({ label }, index) => `<rect x="30" y="${56 + index * 52}" width="370" height="30" rx="6" fill="#e0f2fe" stroke="#0284c7"/><text x="42" y="${76 + index * 52}" font-size="13" fill="#0f172a"><title>${escapeHtml(label)}</title>${escapeHtml(label.length > 50 ? `${label.slice(0, 49)}…` : label)}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img"><title>${escapeHtml(artifact.title)}</title><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#0284c7"/></marker></defs><rect width="100%" height="100%" fill="#fff"/><text x="30" y="30" font-family="sans-serif" font-size="17" font-weight="bold" fill="#0f172a">${escapeHtml(artifact.title)}</text><g font-family="sans-serif">${edges}${nodes}<text x="12" y="${height - 12}" font-size="10" fill="#475569">${escapeHtml(sourceLabel)}</text></g></svg>`;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

let pdfLoader;
async function loadPdf() {
  if (globalThis.jspdf?.jsPDF) return globalThis.jspdf.jsPDF;
  if (!pdfLoader) pdfLoader = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = chrome.runtime.getURL('vendor/jspdf/jspdf.umd.min.js');
    script.onload = () => globalThis.jspdf?.jsPDF ? resolve(globalThis.jspdf.jsPDF) : reject(new Error('PDF_UNAVAILABLE'));
    script.onerror = () => reject(new Error('PDF_UNAVAILABLE'));
    document.head.appendChild(script);
  }).catch((error) => { pdfLoader = null; throw error; });
  return pdfLoader;
}

const markdownEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '!': '&#33;', '\\': '&#92;', '|': '&#124;' };

function safeMarkdown(value) {
  return String(value)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[&<>!]/g, (char) => markdownEntities[char]);
}
export function documentBody(artifact, markdown = false) {
  let body = artifact.body;
  if (markdown) {
    // Exported Markdown must not embed remote images or raw HTML that a viewer could load.
    body = safeMarkdown(body);
  }
  if (artifact.columns.length) {
    if (markdown) {
      // Entities keep literal pipes and backslashes out of the table syntax.
      const cell = (value) => safeMarkdown(value ?? '')
        .replace(/[\\|]/g, (char) => markdownEntities[char])
        .replace(/[\r\n]+/g, ' ');
      const row = (cells) => `| ${cells.map(cell).join(' | ')} |`;
      body += `\n\n${row(artifact.columns)}\n${row(artifact.columns.map(() => '---'))}\n${artifact.rows.map(row).join('\n')}`;
    } else body += `\n\n${artifact.columns.join(' | ')}\n${artifact.rows.map((row) => row.join(' | ')).join('\n')}`;
  }
  return body;
}

async function renderPdf(artifact, sourceLabel) {
  const JsPdf = await loadPdf();
  const pdf = new JsPdf({ unit: 'pt', format: 'a4', compress: true });
  const width = pdf.internal.pageSize.getWidth(), height = pdf.internal.pageSize.getHeight();
  let y = 50;
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(16);
  for (const line of pdf.splitTextToSize(artifact.title, width - 80)) { pdf.text(line, 40, y); y += 20; }
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10);
  pdf.text(new Date().toLocaleString(), 40, y); y += 24;
  for (const line of pdf.splitTextToSize(`${sourceLabel}\n\n${documentBody(artifact)}`, width - 80)) {
    if (y > height - 45) { pdf.addPage(); y = 50; }
    pdf.text(line || ' ', 40, y); y += 14;
  }
  const total = pdf.getNumberOfPages();
  for (let page = 1; page <= total; page += 1) {
    pdf.setPage(page); pdf.setFontSize(8); pdf.text(`${page} / ${total}`, width - 65, height - 20);
  }
  return pdf.output('blob');
}

async function chartPng(svg) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image();
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = url; });
    const canvas = document.createElement('canvas');
    canvas.width = image.width; canvas.height = image.height;
    canvas.getContext('2d').drawImage(image, 0, 0);
    return await new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('PNG_UNAVAILABLE')), 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}

/** Called only in response to an explicit download click. */
export async function downloadLogiArtifact(raw, format, isCurrent = () => true, sourceLabel = '') {
  const artifact = normalizeLogiArtifact(raw);
  if (!artifact) throw new Error('INVALID_ARTIFACT');
  let blob;
  if (artifact.kind === 'document' && ['md', 'txt'].includes(format)) {
    const body = documentBody(artifact, format === 'md');
    blob = new Blob([format === 'md' ? `# ${safeMarkdown(artifact.title)}\n\n${sourceLabel}\n\n${body}\n` : `${artifact.title}\n\n${sourceLabel}\n\n${body}\n`], { type: 'text/plain;charset=utf-8' });
  } else if (artifact.kind === 'document' && format === 'pdf') blob = await renderPdf(artifact, sourceLabel);
  else if (format === 'csv' && (artifact.kind !== 'document' || artifact.columns.length)) {
    const names = artifact.kind === 'diagram' ? new Map(artifact.nodes.map(({ id, label }) => [id, label])) : null;
    const columns = artifact.kind === 'chart' ? ['Label', 'Value', 'Unit'] : artifact.kind === 'diagram' ? ['From', 'To'] : artifact.columns;
    const rows = artifact.kind === 'chart' ? artifact.points.map((p) => [p.label, p.value, artifact.unit]) : artifact.kind === 'diagram' ? artifact.edges.map((edge) => [names.get(edge.from), names.get(edge.to)]) : artifact.rows;
    blob = new Blob([logiArtifactCsv(columns, rows)], { type: 'text/csv;charset=utf-8' });
  } else if (format === 'json' && (artifact.kind !== 'document' || artifact.columns.length)) blob = new Blob([JSON.stringify(artifact, null, 2)], { type: 'application/json;charset=utf-8' });
  else if (artifact.kind !== 'document' && format === 'svg') blob = new Blob([artifact.kind === 'chart' ? chartSvg(artifact, sourceLabel) : diagramSvg(artifact, sourceLabel)], { type: 'image/svg+xml;charset=utf-8' });
  else if (artifact.kind !== 'document' && format === 'png') blob = await chartPng(artifact.kind === 'chart' ? chartSvg(artifact, sourceLabel) : diagramSvg(artifact, sourceLabel));
  else throw new Error('UNSUPPORTED_FORMAT');
  if (!isCurrent()) throw new Error('CONTEXT_CHANGED');
  downloadBlob(blob, logiArtifactFilename(artifact.title, format));
}
