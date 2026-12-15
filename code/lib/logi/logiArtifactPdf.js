import { marked } from '../../../vendor/marked/marked.esm.js';

const INK = '#172842';
const MUTED = '#4d617b';
const ACCENT = '#075985';
const RULE = '#d9e3ed';
const SOFT = '#f2f7fb';
const MARGIN = 46;

function inlineRuns(tokens, style = {}) {
  return tokens.flatMap((token) => {
    if (token.type === 'br') return [{ text: '\n', ...style }];
    if (token.tokens) {
      return inlineRuns(token.tokens, {
        ...style,
        bold: style.bold || token.type === 'strong',
        italic: style.italic || token.type === 'em'
      });
    }
    return [{
      ...style,
      code: token.type === 'codespan',
      text: String(token.text ?? token.raw ?? '').replace(/\r?\n/g, ' ')
    }];
  });
}

function printable(value) {
  return String(value ?? '').replace(/→/g, '->').replace(/✓/g, 'OK').replace(/≤/g, '<=').replace(/≥/g, '>=');
}

export function createLogiArtifactPdf(JsPdf, artifact, graphic) {
  const pdf = new JsPdf({ unit: 'pt', format: 'a4', compress: true });
  pdf.setProperties({ title: artifact.title });
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  const right = width - MARGIN;
  const bottom = height - 58;
  const usable = width - MARGIN * 2;
  let y;

  function startPage(first = false) {
    if (!first) pdf.addPage();
    pdf.setFillColor(ACCENT);
    pdf.rect(0, 0, width, 5, 'F');
    y = MARGIN;
  }

  function reserve(space) {
    if (y + space > bottom) startPage();
  }

  function textStyle(size, { color = INK, bold = false, italic = false, code = false } = {}) {
    pdf.setFont(code ? 'courier' : 'helvetica', bold && italic ? 'bolditalic' : bold ? 'bold' : italic ? 'italic' : 'normal');
    pdf.setFontSize(size);
    pdf.setTextColor(color);
  }

  function writeText(text, { size = 11, x = MARGIN, color = INK, bold = false, code = false, shaded = false, gap = 9 } = {}) {
    const lineHeight = size * 1.45;
    const padding = shaded ? 8 : 0;
    const textWidth = right - x - padding * 2;
    textStyle(size, { color, bold, code });
    const lines = pdf.splitTextToSize(printable(text), textWidth);
    for (const line of lines) {
      reserve(lineHeight);
      if (shaded) {
        pdf.setFillColor(SOFT);
        pdf.rect(x, y, right - x, lineHeight, 'F');
      }
      pdf.text(line || ' ', x + padding, y + size);
      y += lineHeight;
    }
    y += gap;
  }

  function paragraph(runs, x, { marker = '', color = INK } = {}) {
    const size = 11;
    const lineHeight = 16;
    const start = x + (marker ? 21 : 0);
    const available = right - start;
    let position = start;
    reserve(lineHeight);
    if (marker) {
      textStyle(size, { color: ACCENT, bold: true });
      pdf.text(marker, start - 7, y + size, { align: 'right' });
    }
    const nextLine = () => {
      y += lineHeight;
      reserve(lineHeight);
      position = start;
    };
    for (const run of runs) {
      textStyle(size, { color: run.code ? ACCENT : color, ...run });
      for (const part of printable(run.text).match(/\n|[^\S\n]+|[^\s]+/g) || []) {
        if (part === '\n') { nextLine(); continue; }
        const whitespace = !part.trim();
        if (whitespace && position === start) continue;
        const wordWidth = pdf.getTextWidth(part);
        if (position + wordWidth > right && position > start) nextLine();
        if (whitespace && position === start) continue;
        const pieces = wordWidth > available ? pdf.splitTextToSize(part, available) : [part];
        pieces.forEach((piece, index) => {
          if (index) nextLine();
          pdf.text(piece, position, y + size);
          position += pdf.getTextWidth(piece);
        });
      }
    }
    y += lineHeight + 8;
  }

  function table(columns, rows, x) {
    if (columns.length > 8) {
      for (let i = 0; i < columns.length; i += 8) {
        table(columns.slice(i, i + 8), rows.map((row) => row.slice(i, i + 8)), x);
      }
      return;
    }
    const size = columns.length > 7 ? 8 : 9;
    const lineHeight = size + 4;
    const tableWidth = right - x;
    const ratio = columns.map((col, i) => Math.sqrt(Math.min(70, Math.max(12, col.length, ...rows.map((row) => String(row[i] ?? '').length)))));
    const total = ratio.reduce((a, b) => a + b, 0);
    const widths = ratio.map((part) => part / total * tableWidth);
    const wrap = (values, bold = false) => {
      textStyle(size, { bold });
      return values.map((value, i) => pdf.splitTextToSize(printable(value), widths[i] - 12));
    };
    // Keep an unusually long Markdown header from consuming an entire page.
    const header = wrap(columns, true).map((cell) => cell.length > 8 ? [...cell.slice(0, 7), '…'] : cell);
    const headerHeight = Math.max(...header.map((cell) => cell.length)) * lineHeight + 12;

    function draw(cells, offset, lines, background, heading) {
      const rowHeight = lines * lineHeight + 12;
      pdf.setFillColor(background);
      pdf.rect(x, y, tableWidth, rowHeight, 'F');
      pdf.setDrawColor(RULE);
      pdf.setLineWidth(0.5);
      pdf.line(x, y + rowHeight, right, y + rowHeight);
      textStyle(size, { color: heading ? '#ffffff' : INK, bold: heading });
      let left = x;
      cells.forEach((cell, index) => {
        const segment = cell.slice(offset, offset + lines);
        segment.forEach((line, i) => pdf.text(line, left + 6, y + 6 + size + i * lineHeight));
        left += widths[index];
      });
      y += rowHeight;
    }

    const drawHeader = () => draw(header, 0, (headerHeight - 12) / lineHeight, ACCENT, true);
    reserve(headerHeight + lineHeight + 12);
    drawHeader();
    rows.forEach((row, rowIndex) => {
      const cells = wrap(row);
      const heightInLines = Math.max(1, ...cells.map((cell) => cell.length));
      for (let offset = 0; offset < heightInLines;) {
        let capacity = Math.floor((bottom - y - 12) / lineHeight);
        if (capacity < 1 || (offset === 0 && heightInLines > capacity && heightInLines * lineHeight + 12 <= bottom - MARGIN - headerHeight)) {
          startPage();
          drawHeader();
          capacity = Math.floor((bottom - y - 12) / lineHeight);
        }
        const lines = Math.min(capacity, heightInLines - offset);
        draw(cells, offset, lines, rowIndex % 2 ? '#ffffff' : SOFT, false);
        offset += lines;
      }
    });
    y += 14;
  }

  function blocks(tokens, indent = 0, color = INK) {
    const x = MARGIN + Math.min(indent, 90);
    for (const token of tokens) {
      switch (token.type) {
        case 'heading': {
          const title = inlineRuns(token.tokens).map((run) => run.text).join('');
          if (token.depth === 1 && title.trim() === artifact.title.trim()) break;
          reserve(48);
          y += 7;
          writeText(title, { x, size: token.depth <= 2 ? 16 : 13, color: ACCENT, bold: true, gap: 7 });
          break;
        }
        case 'paragraph':
        case 'text':
          paragraph(inlineRuns(token.tokens || [token]), x, { color });
          break;
        case 'list':
          token.items.forEach((item, index) => {
            const [lead, ...rest] = item.tokens;
            const marker = token.ordered ? `${Number(token.start || 1) + index}.` : '•';
            if (lead?.type === 'text' || lead?.type === 'paragraph') {
              paragraph(inlineRuns(lead.tokens || [lead]), x, { marker, color });
              blocks(rest, indent + 21, color);
            } else {
              paragraph([], x, { marker, color });
              blocks(item.tokens, indent + 21, color);
            }
          });
          break;
        case 'table':
          table(token.header.map((cell) => inlineRuns(cell.tokens).map((run) => run.text).join('')),
            token.rows.map((row) => row.map((cell) => inlineRuns(cell.tokens).map((run) => run.text).join(''))), x);
          break;
        case 'code':
          writeText(token.text, { x, size: 9, code: true, shaded: true, gap: 14 });
          break;
        case 'blockquote':
          blocks(token.tokens, indent + 18, MUTED);
          break;
        case 'hr':
          reserve(15);
          pdf.setDrawColor(RULE);
          pdf.line(x, y + 4, right, y + 4);
          y += 15;
          break;
        case 'space':
        case 'def':
          break;
        default:
          if (token.text) writeText(token.text, { x, color });
      }
    }
  }

  startPage(true);
  writeText(artifact.title, { size: 25, bold: true, gap: 8 });
  if (artifact.description) writeText(artifact.description, { color: MUTED, gap: 10 });
  pdf.setDrawColor(RULE);
  pdf.setLineWidth(0.8);
  pdf.line(MARGIN, y, right, y);
  y += 17;

  if (graphic) {
    if (bottom - y < 120) startPage();
    const props = pdf.getImageProperties(graphic);
    const scale = Math.min(usable / props.width, (bottom - y) / props.height);
    const imageWidth = props.width * scale;
    pdf.addImage(graphic, 'PNG', MARGIN + (usable - imageWidth) / 2, y, imageWidth, props.height * scale);
  } else {
    blocks(marked.lexer(artifact.body, { gfm: true }));
    if (artifact.columns.length) table(artifact.columns, artifact.rows, MARGIN);
  }

  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    pdf.setPage(page);
    pdf.setDrawColor(RULE);
    pdf.line(MARGIN, height - 41, right, height - 41);
    textStyle(8, { color: MUTED });
    pdf.text(`${page} / ${pages}`, right, height - 26, { align: 'right' });
  }
  return pdf.output('blob');
}
