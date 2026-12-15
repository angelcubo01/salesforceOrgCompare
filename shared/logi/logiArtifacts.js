/** Bounded, inert data contracts for user-requested Logi results. */
const MAX_BODY = 12000;
const MAX_ROWS = 100;
const MAX_COLUMNS = 12;
const MAX_POINTS = 40;
export const MAX_LOGI_ARTIFACTS_PER_SESSION = 5;
const text = (value, max) => typeof value === 'string' && value.trim() && value.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value) ? value.trim() : '';

function artifactRequestText(message) {
  return String(message?.displayText || message?.content || '').toLocaleLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[`"“”]/g, '');
}

const FORMAT_ALIASES = { markdown: 'md', word: 'docx', excel: 'xlsx', powerpoint: 'pptx' };
const FORMAT_NAME = 'pdf|markdown|md|txt|csv|json|html|svg|png|docx|xlsx|pptx|word|excel|powerpoint';
const FILE_NOUN = 'informe|reporte|documento|archivo|grafico|diagrama|report|document|file|chart|diagram';

/** Requested formats come from the user's words, never the model's tool arguments. */
export function requestedLogiArtifactFormats(message) {
  const value = artifactRequestText(message);
  const leading = new RegExp(`\\b(?:en|como|as|in|to|formato|format|${FILE_NOUN}|solo|only|quiero|dame|necesito|want|need|crea\\w*|genera\\w*|haz\\w*|export\\w*|descarga\\w*|create|generate|download)\\s+(?:(?:el|la|the|un|una|an?|formato|format)\\s+)*\\.?(${FORMAT_NAME})\\b`, 'g');
  const trailing = new RegExp(`\\b(${FORMAT_NAME})\\s+(?:${FILE_NOUN})\\b`, 'g');
  const following = new RegExp(`^\\s*(?:,\\s*(?:(?:y|and|e)\\s+)?|(?:y|and|e)\\s+)(${FORMAT_NAME})\\b`);
  const selected = new Set();
  for (const match of [...value.matchAll(leading), ...value.matchAll(trailing)]) {
    if (/\b(?:desde|from|using|a partir de)\s+(?:(?:el|la|the|un|una|an?)\s+)?$/.test(value.slice(0, match.index))) continue;
    selected.add(FORMAT_ALIASES[match[1]] || match[1]);
    let tail = value.slice(match.index + match[0].length);
    for (let next; (next = following.exec(tail)); tail = tail.slice(next[0].length)) {
      selected.add(FORMAT_ALIASES[next[1]] || next[1]);
    }
  }
  return [...selected];
}

export function logiArtifactFormats(artifact, message) {
  const requested = requestedLogiArtifactFormats(message);
  if (artifact.kind === 'document') {
    const formats = ['pdf', 'md', 'txt'];
    if (artifact.columns.length) formats.push('csv', 'json');
    return requested.length ? requested.filter((format) => [...formats, 'html', 'json'].includes(format)) : formats;
  }
  const formats = ['svg', 'png', 'csv', 'json'];
  return requested.length ? requested.filter((format) => [...formats, 'pdf'].includes(format)) : formats;
}

/** A tool call alone is not permission to generate a result. */
export function isLogiArtifactRequested(message, kind) {
  if (!message || message.surfaceActionId || message.quickActionId || message.inputKind === 'contextual_action') return false;
  const value = artifactRequestText(message);
  if (/^(?:[¿¡]\s*)?(?:como\s+(?:puedo|podria|se)|how\s+(?:do|can|could)\s+i|how\s+to)\b/.test(value.trim())) return false;
  if (/\b(?:no|nunca|never|don't|do not)\b.{0,30}\b(?:gener\w*|cre\w*|prepar\w*|export\w*|descarg\w*|dibuj\w*|muestr\w*|grafiqu\w*|download|create|make|generate|draw|show|plot)\b/.test(value)) return false;
  if (!/\b(?:haz|hazme|crea\w*|gener\w*|prepar\w*|redact\w*|escrib\w*|muestr\w*|dibuj\w*|grafica|export\w*|descarg\w*|quiero|necesito|dame|create|make|generate|prepare|draft|write|show|draw|plot|export|download|need|want)\b/.test(value)) return false;
  if (kind === 'diagram') return /\b(?:diagrama|diagram|mapa|map|esquema|graph)\b/.test(value);
  if (kind === 'chart') return /\b(?:grafico|grafica|chart|graph|visualizacion|visualization)\b/.test(value);
  if (/\b(?:documento|informe|reporte|report|document|archivo|file)\b/.test(value)) return true;
  if (/\b(?:grafico|grafica|chart|diagrama|diagram|visualizacion|visualization)\b/.test(value)) return false;
  return requestedLogiArtifactFormats(message).length > 0 || /\b(?:pdf|txt|markdown|csv|json|descargable|downloadable)\b/.test(value);
}

/** Convert a complete document written by a model that answered in Markdown. */
export function readLogiDocumentReply(reply) {
  const content = String(reply || '').trim();
  const heading = /^# [ \t]*([^\r\n]+)\r?\n/.exec(content);
  if (!heading) return null;
  return normalizeLogiArtifact({
    kind: 'document',
    title: heading[1].trim(),
    body: content.slice(heading[0].length).trim()
  });
}

export function normalizeLogiArtifact(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  try { if (JSON.stringify(raw).length > 16000) return null; } catch { return null; }
  const title = text(raw.title, 120);
  if (!title) return null;
  const description = raw.description == null || raw.description === '' ? '' : text(raw.description, 300);
  if (raw.description && !description) return null;
  if (raw.kind === 'document') {
    const body = text(raw.body, MAX_BODY);
    if (!body) return null;
    if ((raw.columns != null && !Array.isArray(raw.columns)) || (raw.rows != null && !Array.isArray(raw.rows))) return null;
    const hasTable = (raw.columns?.length || 0) > 0 || (raw.rows?.length || 0) > 0;
    let columns = [], rows = [];
    if (hasTable) {
      if (!Array.isArray(raw.columns) || !raw.columns.length || raw.columns.length > MAX_COLUMNS ||
          !Array.isArray(raw.rows) || raw.rows.length > MAX_ROWS) return null;
      columns = raw.columns.map((item) => text(item, 100));
      if (columns.some((item) => !item)) return null;
      rows = raw.rows.map((row) => {
        if (!Array.isArray(row) || row.length !== columns.length) return null;
        return row.map((cell) => {
          if (typeof cell === 'number' && Number.isFinite(cell)) return cell;
          if (typeof cell === 'boolean' || cell === null) return cell;
          return typeof cell === 'string' && cell.length <= 1000 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(cell) ? cell : undefined;
        });
      });
      if (rows.some((row) => !row || row.some((cell) => cell === undefined))) return null;
    }
    return { kind: 'document', title, description, body, columns, rows };
  }
  if (raw.kind === 'chart') {
    const unit = raw.unit == null || raw.unit === '' ? '' : text(raw.unit, 30);
    if (raw.unit && !unit) return null;
    if (!Array.isArray(raw.points) || !raw.points.length || raw.points.length > MAX_POINTS) return null;
    const points = raw.points.map((point) => {
      const label = text(point?.label, 80);
      const value = point?.value;
      return label && typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1e12
        ? { label, value } : null;
    });
    if (points.some((point) => !point)) return null;
    return { kind: 'chart', title, description, unit, points };
  }
  if (raw.kind === 'diagram') {
    if (!Array.isArray(raw.nodes) || raw.nodes.length < 2 || raw.nodes.length > 12 || !Array.isArray(raw.edges) || !raw.edges.length || raw.edges.length > 20) return null;
    const nodes = raw.nodes.map((node) => {
      const id = typeof node?.id === 'string' && /^[a-zA-Z0-9_-]{1,32}$/.test(node.id) ? node.id : '';
      const label = text(node?.label, 80);
      return id && label ? { id, label } : null;
    });
    if (nodes.some((node) => !node) || new Set(nodes.map((node) => node.id)).size !== nodes.length || new Set(nodes.map((node) => node.label.toLocaleLowerCase())).size !== nodes.length) return null;
    const ids = new Set(nodes.map((node) => node.id));
    const edges = raw.edges.map((edge) => ids.has(edge?.from) && ids.has(edge?.to) && edge.from !== edge.to ? { from: edge.from, to: edge.to } : null);
    if (edges.some((edge) => !edge) || nodes.some((node) => !edges.some((edge) => edge.from === node.id || edge.to === node.id))) return null;
    return { kind: 'diagram', title, description, nodes, edges };
  }
  return null;
}

function evidenceRows(sources) {
  const pairs = [];
  const visit = (value, depth = 0) => {
    if (depth > 20 || pairs.length > 20000 || value == null) return;
    if (typeof value === 'string') {
      for (const line of value.split(/\r?\n/).slice(0, 1000)) pairs.push([line]);
      return;
    }
    if (typeof value !== 'object') return;
    const fields = Array.isArray(value) ? value : Object.values(value);
    const primitives = fields.filter((item) => ['string', 'number'].includes(typeof item));
    if (primitives.length) pairs.push(primitives);
    for (const item of fields) if (item && typeof item === 'object') visit(item, depth + 1);
  };
  for (const source of sources) visit(source);
  return pairs;
}

/** Charts require every label/value pair in the same source row or object. */
export function chartHasEvidence(artifact, sources) {
  if (artifact?.kind !== 'chart' || !Array.isArray(sources)) return false;
  const pairs = evidenceRows(sources);
  return artifact.points.every(({ label, value }) => pairs.some((row) => {
    const labelFound = row.some((cell) => typeof cell === 'string' && cell.toLocaleLowerCase().includes(label.toLocaleLowerCase()));
    const numberFound = row.some((cell) => {
      if (typeof cell === 'number') return cell === value;
      return typeof cell === 'string' && (cell.match(/-?\d+(?:\.\d+)?/g) || []).some((part) => Number(part) === value);
    });
    return labelFound && numberFound;
  }));
}

/** Require a directional source/target pair, not just two co-occurring names. */
export function diagramHasEvidence(artifact, sources) {
  if (artifact?.kind !== 'diagram' || !Array.isArray(sources)) return false;
  const pairs = [];
  const fromKeys = ['source', 'from', 'caller', 'parent', 'referencing', 'sourcename', 'sourcecomponent'];
  const toKeys = ['target', 'to', 'callee', 'child', 'referenced', 'targetname', 'targetcomponent'];
  const stringValue = (value) => typeof value === 'string' ? value : typeof value?.name === 'string' ? value.name : '';
  const visit = (value, depth = 0) => {
    if (depth > 20 || pairs.length > 20000 || value == null) return;
    if (typeof value === 'string') {
      for (const line of value.split(/\r?\n/).slice(0, 1000)) {
        const match = line.match(/^(.+?)\s*(?:->|→|=>|\bdepends on\b|\breferences\b|\bcalls\b|\buses\b|\bdepende de\b|\breferencia a\b|\bllama a\b)\s*(.+)$/i);
        if (match) pairs.push([match[1].toLocaleLowerCase(), match[2].toLocaleLowerCase()]);
      }
      return;
    }
    if (typeof value !== 'object') return;
    if (!Array.isArray(value)) {
      const entries = new Map(Object.entries(value).map(([key, item]) => [key.toLocaleLowerCase().replace(/[^a-z]/g, ''), item]));
      const from = fromKeys.map((key) => stringValue(entries.get(key))).find(Boolean);
      const to = toKeys.map((key) => stringValue(entries.get(key))).find(Boolean);
      if (from && to) pairs.push([from.toLocaleLowerCase(), to.toLocaleLowerCase()]);
    }
    for (const item of Array.isArray(value) ? value : Object.values(value)) if (item != null) visit(item, depth + 1);
  };
  for (const source of sources) visit(source);
  const patterns = new Map(artifact.nodes.map(({ id, label }) => {
    const escaped = label.toLocaleLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return [id, new RegExp(`(^|[^\\p{L}\\p{N}_])${escaped}($|[^\\p{L}\\p{N}_])`, 'u')];
  }));
  return artifact.edges.every(({ from, to }) => pairs.some(([source, target]) => patterns.get(from).test(source) && patterns.get(to).test(target)));
}

/** RFC 4180 cells, including spreadsheet formula injection protection. */
export function logiArtifactCsv(columns, rows) {
  const cell = (value) => {
    let str = value == null ? '' : String(value);
    if (typeof value !== 'number' && /^[\s\u0000-\u001f]*[=+\-@]/.test(str)) str = `'${str}`;
    return `"${str.replace(/"/g, '""')}"`;
  };
  return '\ufeff' + [columns, ...rows].map((row) => row.map(cell).join(',')).join('\r\n');
}

export function logiArtifactFilename(title, extension) {
  const name = String(title || 'logi').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64) || 'logi';
  return `logi-${name}.${extension}`;
}

export function buildLogiArtifactTools() {
  return [{ type: 'function', function: {
    name: 'prepare_logi_result',
    description: 'Prepare a local preview for a document, bar chart or relationship diagram only when explicitly requested. Never download automatically. Use only supplied or inspected evidence; never invent facts, values or relationships. Chart pairs must occur in the same source item; diagram edges need an explicit directional source and target. Explain uncertainty and missing data.',
    parameters: { type: 'object', properties: {
      kind: { type: 'string', enum: ['document', 'chart', 'diagram'] },
      title: { type: 'string' }, description: { type: 'string' },
      body: { type: 'string', description: 'Complete document in the user language. Use Markdown headings, lists and tables as appropriate. Do not repeat the title in the body.' },
      columns: { type: 'array', items: { type: 'string' } },
      rows: { type: 'array', items: { type: 'array', items: { type: 'string' } } },
      unit: { type: 'string' },
      points: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, value: { type: 'number' } }, required: ['label', 'value'], additionalProperties: false } },
      nodes: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, label: { type: 'string' } }, required: ['id', 'label'], additionalProperties: false } },
      edges: { type: 'array', items: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' } }, required: ['from', 'to'], additionalProperties: false } }
    }, required: ['kind', 'title'], additionalProperties: false }
  } }];
}
