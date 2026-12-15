import { escapeHtml } from '../../../shared/htmlEscape.js';
import { logiArtifactCsv, logiArtifactFilename, logiArtifactFormats, normalizeLogiArtifact, requestedLogiArtifactFormats } from '../../../shared/logi/logiArtifacts.js';
import { logiMarkdownToPlainText, renderLogiMarkdown } from '../../../shared/logi/logiMarkdown.js';
import { marked } from '../../../vendor/marked/marked.esm.js';
import { createLogiArtifactPdf } from './logiArtifactPdf.js';

const icon = (path, size = 17) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`;
const fileIcon = `<svg width="20" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
  <path fill="currentColor" d="M7 2h7l5 5v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z"/>
  <path d="M14 2v4a1 1 0 0 0 1 1h4" fill="var(--sfoc-color-surface, #1e293b)" opacity=".55"/>
  <path d="M8.5 12.5h7m-7 4h5" stroke="var(--sfoc-color-surface, #1e293b)" stroke-width="1.5" stroke-linecap="round"/>
</svg>`;
const openIcon = icon('M2 12s3.7-6 10-6 10 6 10 6-3.7 6-10 6-10-6-10-6zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0z');
const downloadIcon = icon('M12 4v11m-4-4 4 4 4-4M5 17v2a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-2');

/** A text-only model can still produce a table for an explicit CSV request. */
export function prepareLogiArtifact(artifact, request) {
  if (artifact?.kind !== 'document' || artifact.columns.length || !requestedLogiArtifactFormats(request).includes('csv')) return artifact;
  const [table, extraTable] = marked.lexer(artifact.body, { gfm: true }).filter((token) => token.type === 'table');
  if (!table || extraTable) return artifact;
  const plain = (cell) => logiMarkdownToPlainText(cell.text);
  return normalizeLogiArtifact({
    ...artifact, columns: table.header.map(plain), rows: table.rows.map((row) => row.map(plain))
  }) || artifact;
}

/** Templates contain no model-generated markup or executable content. */
export function renderLogiArtifact(raw, index, t, request) {
  const artifact = normalizeLogiArtifact(raw);
  if (!artifact) return '';
  const formats = logiArtifactFormats(artifact, request);
  if (!formats.length) return '';
  const [format] = formats;
  const filename = escapeHtml(logiArtifactFilename(artifact.title, format));
  const open = escapeHtml(t('logi.framework.artifact.open'));
  const download = escapeHtml(t('logi.framework.artifact.download'));
  const picker = formats.length > 1
    ? `<select data-logi-artifact-format aria-label="${escapeHtml(t('logi.framework.artifact.format'))}">${formats.map((item) =>
        `<option value="${item}" data-filename="${escapeHtml(logiArtifactFilename(artifact.title, item))}">${item.toUpperCase()}</option>`).join('')}</select>`
    : '';
  return `<section class="logi-artifact" data-msg-index="${index}" data-format="${format}" aria-label="${filename}">
    <span class="logi-artifact-icon">${fileIcon}</span>
    <strong class="logi-artifact-filename" data-logi-artifact-filename title="${filename}">${filename}</strong>
    <div class="logi-artifact-actions">
      ${picker}
      <button type="button" data-logi-artifact-open="${format}" aria-label="${open}" title="${open}">${openIcon}</button>
      <button type="button" data-logi-artifact-download="${format}" aria-label="${download}" title="${download}">${downloadIcon}</button>
    </div>
  </section>`;
}

export function updateLogiArtifactFormat(select) {
  const card = select.closest('.logi-artifact');
  const option = select.selectedOptions[0];
  if (!card || !option?.dataset.filename) return;
  const filename = card.querySelector('[data-logi-artifact-filename]');
  card.setAttribute('aria-label', option.dataset.filename);
  card.dataset.format = option.value;
  filename.textContent = filename.title = option.dataset.filename;
  card.querySelector('[data-logi-artifact-open]').dataset.logiArtifactOpen = option.value;
  card.querySelector('[data-logi-artifact-download]').dataset.logiArtifactDownload = option.value;
}

function chartSvg(artifact) {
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
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img"><title>${escapeHtml(artifact.title)}</title><rect width="100%" height="100%" fill="#fff"/><text x="12" y="30" font-family="sans-serif" font-size="17" font-weight="bold" fill="#0f172a">${escapeHtml(artifact.title)}</text><g font-family="sans-serif">${labels}</g></svg>`;
}

function diagramSvg(artifact) {
  const width = 700, height = 92 + artifact.nodes.length * 52;
  const positions = new Map(artifact.nodes.map((node, index) => [node.id, 56 + index * 52]));
  const edges = artifact.edges.map(({ from, to }) => {
    const y1 = positions.get(from) + 15, y2 = positions.get(to) + 15;
    return `<path d="M 400 ${y1} C 610 ${y1}, 610 ${y2}, 400 ${y2}" fill="none" stroke="#0284c7" stroke-width="2" marker-end="url(#arrow)"/>`;
  }).join('');
  const nodes = artifact.nodes.map(({ label }, index) => `<rect x="30" y="${56 + index * 52}" width="370" height="30" rx="6" fill="#e0f2fe" stroke="#0284c7"/><text x="42" y="${76 + index * 52}" font-size="13" fill="#0f172a"><title>${escapeHtml(label)}</title>${escapeHtml(label.length > 50 ? `${label.slice(0, 49)}…` : label)}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img"><title>${escapeHtml(artifact.title)}</title><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#0284c7"/></marker></defs><rect width="100%" height="100%" fill="#fff"/><text x="30" y="30" font-family="sans-serif" font-size="17" font-weight="bold" fill="#0f172a">${escapeHtml(artifact.title)}</text><g font-family="sans-serif">${edges}${nodes}</g></svg>`;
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
  // Exported Markdown must not embed remote images or raw HTML that a viewer could load.
  let body = markdown ? safeMarkdown(artifact.body) : logiMarkdownToPlainText(artifact.body);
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

function artifactTable(artifact) {
  if (artifact.kind === 'chart') return {
    columns: ['Label', 'Value', 'Unit'],
    rows: artifact.points.map(({ label, value }) => [label, value, artifact.unit])
  };
  if (artifact.kind === 'diagram') {
    const names = new Map(artifact.nodes.map(({ id, label }) => [id, label]));
    return { columns: ['From', 'To'], rows: artifact.edges.map(({ from, to }) => [names.get(from), names.get(to)]) };
  }
  return { columns: artifact.columns, rows: artifact.rows };
}

function artifactHtml(artifact, format) {
  const title = escapeHtml(artifact.title);
  let body;
  if (format === 'csv') {
    const { columns, rows } = artifactTable(artifact);
    const cells = (row, tag) => row.map((cell) => `<${tag}>${escapeHtml(cell)}</${tag}>`).join('');
    body = `<table><thead><tr>${cells(columns, 'th')}</tr></thead><tbody>${rows.map((row) => `<tr>${cells(row, 'td')}</tr>`).join('')}</tbody></table>`;
  } else if (format === 'txt' || format === 'json') {
    body = `<pre>${escapeHtml(format === 'txt' ? documentBody(artifact) : JSON.stringify(artifact, null, 2))}</pre>`;
  } else {
    body = renderLogiMarkdown(documentBody(artifact, true));
  }
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
    <title>${title}</title><style>
    *{box-sizing:border-box}body{margin:0;border-top:5px solid #075985;background:#f2f7fb;color:#172842;font:16px/1.65 system-ui,sans-serif}
    main{max-width:920px;margin:32px auto;padding:clamp(20px,5vw,56px);background:#fff;border:1px solid #d9e3ed;border-radius:12px;overflow-wrap:anywhere}
    header{border-bottom:1px solid #d9e3ed;padding-bottom:16px;margin-bottom:20px} header h1{margin:0;line-height:1.2}
    h2,h3,h4,a{color:#075985}table{width:100%;border-collapse:collapse;font-size:.92em}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #d9e3ed}
    thead th{color:#fff;background:#075985}tbody tr:nth-child(odd){background:#f2f7fb}
    pre,blockquote{background:#f2f7fb;padding:12px 16px;border-radius:6px;margin:14px 0}pre{white-space:pre-wrap}
    code{font-family:ui-monospace,monospace}hr{border:0;border-top:1px solid #d9e3ed}
    .logi-md-pre-open{display:none}.logi-md-table-wrap{overflow:auto}
    </style></head><body><main><header><h1>${title}</h1></header>${body}</main></body></html>`;
}

async function createArtifactBlob(artifact, format, preview) {
  if (format === 'html' || (preview && ['md', 'txt', 'csv', 'json'].includes(format))) {
    return new Blob([artifactHtml(artifact, format)], { type: 'text/html;charset=utf-8' });
  }
  if (format === 'md' || format === 'txt') {
    const title = format === 'md' ? `# ${safeMarkdown(artifact.title)}` : artifact.title;
    return new Blob([`${title}\n\n${documentBody(artifact, format === 'md')}\n`], { type: 'text/plain;charset=utf-8' });
  }
  if (format === 'csv') {
    const { columns, rows } = artifactTable(artifact);
    return new Blob([logiArtifactCsv(columns, rows)], { type: 'text/csv;charset=utf-8' });
  }
  if (format === 'json') return new Blob([JSON.stringify(artifact, null, 2)], { type: 'application/json;charset=utf-8' });
  const svg = artifact.kind === 'chart' ? chartSvg(artifact) : artifact.kind === 'diagram' ? diagramSvg(artifact) : null;
  if (format === 'svg') return new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  if (format === 'png') return chartPng(svg);
  if (format === 'pdf') {
    const JsPdf = await loadPdf();
    const graphic = svg ? new Uint8Array(await (await chartPng(svg)).arrayBuffer()) : undefined;
    return createLogiArtifactPdf(JsPdf, artifact, graphic);
  }
  throw new Error('UNSUPPORTED_FORMAT');
}

/** Called in response to an explicit open or download click. */
export async function exportLogiArtifact(raw, format, { open = false, request, isCurrent = () => true } = {}) {
  const artifact = normalizeLogiArtifact(raw);
  if (!artifact || !logiArtifactFormats(artifact, request).includes(format)) throw new Error('UNSUPPORTED_FORMAT');
  const blob = await createArtifactBlob(artifact, format, open);
  if (!isCurrent()) throw new Error('CONTEXT_CHANGED');
  if (!open) {
    downloadBlob(blob, logiArtifactFilename(artifact.title, format));
    return;
  }

  const url = URL.createObjectURL(blob);
  try {
    const tab = await chrome.tabs.create({ url });
    const release = (tabId) => {
      if (tabId !== tab.id) return;
      chrome.tabs.onRemoved.removeListener(release);
      URL.revokeObjectURL(url);
    };
    chrome.tabs.onRemoved.addListener(release);
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}
