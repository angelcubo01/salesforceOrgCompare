/**
 * Context budgeting, masking and record-data gating for Logi actions.
 *
 * Every surface hands STRUCTURED data (never innerText) to Logi. Before it
 * reaches a provider it passes through `budgetLogiContext`, which:
 *  - strips record rows unless the user confirmed sending record data for the
 *    session (`dataClass: 'record-data'` only) and keeps schema + aggregates;
 *  - caps rows (default 50) and arrays, and adds column summaries;
 *  - truncates unified diffs at hunk level and long strings head/tail;
 *  - masks emails, phone numbers, IBANs and card-like numbers in record-data;
 *  - always runs `redactLogiSurfaceContext` (secrets / sessions / tokens);
 *  - enforces a hard character cap on the serialised result.
 *
 * Convention for surface authors: put record rows under one of
 * `LOGI_RECORD_DATA_KEYS` (e.g. `rows`, `records`, `payloads`). Arrays that look
 * like Salesforce records (objects with `attributes.type`) or matrices of cells
 * are also treated as rows even under other keys. DOM-free and side-effect free.
 */
import { redactLogiSurfaceContext } from './logiSurfaces.js';

export const LOGI_CONTEXT_MAX_CHARS = 24_000;
export const LOGI_RECORD_ROW_CAP = 50;

/**
 * Keys whose array values are record rows (case-insensitive). Convention for surface
 * authors: put record rows under one of these keys.
 */
export const LOGI_RECORD_DATA_KEYS = Object.freeze([
  'rows', 'records', 'recordrows', 'samplerows', 'samplerecords', 'payloads',
  'failedrows', 'failedrecords', 'rowerrors', 'csvrows'
]);
/** Generic keys: only treated as rows when the items are objects or arrays (not scalars). */
const WEAK_RECORD_KEYS = new Set(['events', 'history', 'results', 'data', 'items']);
/** Keys holding ONE record (plain object of field values). */
export const LOGI_SINGLE_RECORD_KEYS = Object.freeze([
  'record', 'leftrecord', 'rightrecord', 'recorddata', 'recordvalues', 'row', 'payload'
]);

const RECORD_KEY_SET = new Set(LOGI_RECORD_DATA_KEYS);
const SINGLE_RECORD_KEY_SET = new Set(LOGI_SINGLE_RECORD_KEYS);
const NON_ROW_MATRIX_KEYS = new Set(['columns', 'headers', 'labels', 'fields']);
const DIFF_KEY_RE = /diff|patch/i;

/**
 * Progressive tiers: when the serialised context is still over the cap the next
 * (smaller) tier is tried.
 */
const TIERS = Object.freeze([
  { rows: LOGI_RECORD_ROW_CAP, arr: 200, str: 4000, diff: 16_000 },
  { rows: 25, arr: 100, str: 2000, diff: 8000 },
  { rows: 10, arr: 40, str: 800, diff: 3000 },
  { rows: 5, arr: 20, str: 300, diff: 1200 },
  { rows: 0, arr: 8, str: 160, diff: 500 }
]);

/* ------------------------------------------------------------------ masking */

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
// Country code + 2 check digits + 11..30 alphanumerics, optionally in groups of 4.
const IBAN_RE = /\b[A-Z]{2}\d{2}(?:[ -]?[A-Z0-9]{2,4}){3,8}\b/g;
// Phone / card like runs. '.' is not part of the generic separator class so decimals such
// as 1234567.89 are never touched; dotted phones (415.555.2671) have their own pattern.
const NUMBER_RUN_RE = /(?<![\w.@])\+?\(?\d[\d\s()-]{6,}\d(?![\w@])/g;
const DOTTED_PHONE_RE = /(?<![\w.])\d{3}\.\d{3}\.\d{3,4}(?![\w.])/g;

function maskIbanMatch(match) {
  const compact = match.replace(/[ -]/g, '');
  const digits = (compact.match(/\d/g) || []).length;
  if (compact.length < 15 || compact.length > 34 || digits < 8) return match;
  return '[iban]';
}

function maskNumberMatch(match) {
  // Dates / timestamps (2026-12-01, 2026-12-01 10) are not personal numbers.
  if (/^\d{4}-\d{2}-\d{2}(?:\D|$)/.test(match)) return match;
  const trimmed = match.trim();
  const digits = (trimmed.match(/\d/g) || []).length;
  if (digits < 9) return match;
  // Bare epoch seconds / milliseconds (10 or 13 digits starting with 1) are not phones.
  if (/^1\d{9}$/.test(trimmed) || /^1\d{12}$/.test(trimmed)) return match;
  return digits > 15 ? '[number]' : '[phone]';
}

/**
 * Masks emails, IBANs and phone/card-like numbers inside free text.
 * @param {string} text
 */
export function maskLogiText(text) {
  return String(text)
    .replace(EMAIL_RE, '[email]')
    .replace(IBAN_RE, maskIbanMatch)
    .replace(DOTTED_PHONE_RE, '[phone]')
    .replace(NUMBER_RUN_RE, maskNumberMatch);
}

/* ------------------------------------------------------------ text truncation */

/** Head/tail truncation with an explicit marker. */
export function truncateLogiText(text, max) {
  const s = String(text);
  if (s.length <= max) return s;
  const keepHead = Math.max(1, Math.floor(max * 0.7));
  const keepTail = Math.max(0, max - keepHead);
  const omitted = s.length - keepHead - keepTail;
  return `${s.slice(0, keepHead)}\n... [${omitted} chars omitted] ...\n${keepTail ? s.slice(s.length - keepTail) : ''}`;
}

/**
 * Truncates a unified diff at hunk granularity: whole hunks are kept in order
 * until the budget is used; the first hunk that does not fit is cut at a line
 * boundary and the remaining ones are summarised as a count.
 * @param {string} text
 * @param {number} maxChars
 * @returns {{ text: string, truncated: boolean, droppedHunks: number }}
 */
export function truncateUnifiedDiff(text, maxChars) {
  const source = String(text);
  if (source.length <= maxChars) return { text: source, truncated: false, droppedHunks: 0 };
  const lines = source.split('\n');
  /** @type {string[][]} */
  const chunks = [[]];
  for (const line of lines) {
    if (/^(diff --git |@@ )/.test(line) && chunks[chunks.length - 1].length) chunks.push([]);
    chunks[chunks.length - 1].push(line);
  }
  if (chunks.length < 2) return { text: truncateLogiText(source, maxChars), truncated: true, droppedHunks: 0 };
  const kept = [];
  let used = 0;
  let consumed = 0;
  for (const chunk of chunks) {
    const piece = chunk.join('\n');
    if (used + piece.length + 1 <= maxChars) {
      kept.push(piece);
      used += piece.length + 1;
      consumed += 1;
      continue;
    }
    if (!kept.length || used < maxChars * 0.5) {
      const room = Math.max(0, maxChars - used - 1);
      const partial = [];
      let size = 0;
      for (const line of chunk) {
        if (size + line.length + 1 > room) break;
        partial.push(line);
        size += line.length + 1;
      }
      if (partial.length) { kept.push(partial.join('\n')); consumed += 1; }
    }
    break;
  }
  const dropped = Math.max(0, chunks.length - consumed);
  kept.push(`... [${dropped} more diff hunk(s)/file section(s) omitted] ...`);
  return { text: kept.join('\n'), truncated: true, droppedHunks: dropped };
}

/* ------------------------------------------------------------- row handling */

/** @param {unknown} value */
function isPlainObject(value) {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}

/** @param {unknown[]} arr */
function looksLikeSalesforceRecords(arr) {
  return arr.slice(0, 5).some((item) => isPlainObject(item) && isPlainObject(/** @type {any} */ (item).attributes)
    && typeof /** @type {any} */ (item).attributes.type === 'string');
}

/** @param {string} key @param {unknown[]} arr */
function isRecordRowsArray(key, arr) {
  if (!arr.length) return false;
  const lower = String(key || '').toLowerCase();
  const structured = arr.slice(0, 5).some((item) => isPlainObject(item) || Array.isArray(item));
  if (RECORD_KEY_SET.has(lower)) return structured || arr.some((item) => typeof item === 'string');
  if (looksLikeSalesforceRecords(arr)) return true;
  if (WEAK_RECORD_KEYS.has(lower)) return structured;
  return !NON_ROW_MATRIX_KEYS.has(lower) && arr.slice(0, 5).every((item) => Array.isArray(item)) && structured;
}

/** @param {unknown} column */
function columnName(column) {
  if (typeof column === 'string') return column;
  if (isPlainObject(column)) {
    const c = /** @type {any} */ (column);
    return String(c.name ?? c.label ?? c.title ?? c.field ?? c.apiName ?? '');
  }
  return '';
}

/**
 * Per-column summary computed over ALL rows. Never contains cell text values;
 * numeric min/max only when `includeNumericRange` (record data confirmed).
 * @param {unknown[]} rows
 * @param {string[]} columns
 * @param {boolean} includeNumericRange
 */
export function summarizeLogiColumns(rows, columns, includeNumericRange) {
  const names = columns.length
    ? columns
    : [...new Set(rows.slice(0, 200).flatMap((row) => (isPlainObject(row) ? Object.keys(row) : [])))].slice(0, 60);
  /** @type {Record<string, object>} */
  const out = {};
  names.slice(0, 60).forEach((name, index) => {
    let nonNull = 0;
    /** @type {Set<string>} */
    const distinct = new Set();
    /** @type {Set<string>} */
    const types = new Set();
    let min = Infinity;
    let max = -Infinity;
    for (const row of rows.slice(0, 5000)) {
      const cell = Array.isArray(row) ? row[index] : isPlainObject(row) ? /** @type {any} */ (row)[name] : undefined;
      if (cell == null || cell === '') continue;
      nonNull += 1;
      types.add(typeof cell === 'object' ? 'object' : typeof cell);
      if (distinct.size < 1000) distinct.add(String(typeof cell === 'object' ? JSON.stringify(cell) : cell));
      if (typeof cell === 'number' && Number.isFinite(cell)) { min = Math.min(min, cell); max = Math.max(max, cell); }
    }
    const type = types.size === 1 ? [...types][0] : types.size ? 'mixed' : 'empty';
    out[name || `col${index}`] = {
      type, nonNull, nulls: Math.max(0, Math.min(rows.length, 5000) - nonNull), distinct: distinct.size,
      ...(includeNumericRange && type === 'number' && Number.isFinite(min) ? { min, max } : {})
    };
  });
  return out;
}

/* ---------------------------------------------------------------- the walk */

/**
 * @typedef {object} WalkState
 * @property {boolean} truncated
 * @property {boolean} droppedRecordData
 * @property {object[]} notes
 */

function createWalker({ dataClass, confirmed, tier }) {
  const isRecordClass = dataClass === 'record-data';
  /** @type {WalkState} */
  const st = { truncated: false, droppedRecordData: false, notes: [] };

  function walkString(value, key) {
    let s = value;
    if (isRecordClass) s = maskLogiText(s);
    if (DIFF_KEY_RE.test(key) && /(^|\n)@@ /.test(s)) {
      const diff = truncateUnifiedDiff(s, tier.diff);
      if (diff.truncated) st.truncated = true;
      return diff.text;
    }
    if (s.length > tier.str) { st.truncated = true; return truncateLogiText(s, tier.str); }
    return s;
  }

  function walkRows(rows, key, path, siblingColumns) {
    const columns = siblingColumns.length ? siblingColumns : [];
    if (!confirmed) {
      st.droppedRecordData = true;
      st.truncated = true;
      return {
        _omitted: 'record rows not sent: the user has not confirmed sending record data',
        count: rows.length,
        columns: Object.keys(summarizeLogiColumns(rows, columns, false)),
        columnSummaries: summarizeLogiColumns(rows, columns, false)
      };
    }
    const cap = tier.rows;
    const shown = rows.slice(0, cap);
    if (rows.length > cap) {
      st.truncated = true;
      st.notes.push({
        path, shown: shown.length, total: rows.length,
        columnSummaries: summarizeLogiColumns(rows, columns, true)
      });
    }
    return shown.map((row, i) => walk(row, `${key}[${i}]`, `${path}[${i}]`, 1));
  }

  function walkArray(arr, key, path, depth, siblingColumns) {
    if (isRecordClass && isRecordRowsArray(key, arr)) return walkRows(arr, key, path, siblingColumns);
    if (arr.length > tier.arr) {
      st.truncated = true;
      st.notes.push({ path, shown: tier.arr, total: arr.length });
    }
    return arr.slice(0, tier.arr).map((item, i) => walk(item, key, `${path}[${i}]`, depth + 1));
  }

  /** @returns {unknown} */
  function walk(value, key, path, depth, siblingColumns = []) {
    if (value == null) return null;
    if (depth > 8) { st.truncated = true; return null; }
    if (typeof value === 'string') return walkString(value, key);
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value === 'boolean') return value;
    if (typeof value === 'bigint') return String(value);
    if (typeof value === 'function' || typeof value === 'symbol') return undefined;
    if (value instanceof Date) return value.toISOString();
    if (value instanceof Map) return walk(Object.fromEntries(value), key, path, depth);
    if (value instanceof Set) return walk([...value], key, path, depth);
    if (Array.isArray(value)) return walkArray(value, key, path, depth, siblingColumns);
    if (typeof value === 'object') {
      if (isRecordClass && isPlainObject(value) && SINGLE_RECORD_KEY_SET.has(String(key || '').toLowerCase())) {
        if (!confirmed) {
          st.droppedRecordData = true;
          st.truncated = true;
          return {
            _omitted: 'record values not sent: the user has not confirmed sending record data',
            fieldNames: Object.keys(value).slice(0, 80)
          };
        }
      }
      const hint = Array.isArray(/** @type {any} */ (value).columns)
        ? /** @type {any} */ (value).columns.map(columnName).filter(Boolean)
        : [];
      /** @type {Record<string, unknown>} */
      const out = {};
      for (const [k, v] of Object.entries(value)) {
        const next = walk(v, k, path ? `${path}.${k}` : k, depth + 1, hint);
        if (next !== undefined) out[k] = next;
      }
      return out;
    }
    return String(value).slice(0, 200);
  }

  return { walk, st };
}

/** Replaces the largest top-level values until the JSON fits (last resort). */
function shrinkToFit(obj, maxChars, st) {
  const out = { ...obj };
  const sizes = () => Object.entries(out)
    .map(([k, v]) => [k, JSON.stringify(v)?.length || 0])
    .sort((a, b) => b[1] - a[1]);
  let guard = 0;
  while (JSON.stringify(out).length > maxChars && guard < 200) {
    const [largest] = sizes();
    if (!largest || largest[1] < 80) break;
    out[largest[0]] = { _omitted: 'too large for the context budget', approxChars: largest[1] };
    st.truncated = true;
    guard += 1;
  }
  return out;
}

/**
 * Compacts, gates, masks and redacts a surface context.
 *
 * @param {unknown} context Structured data returned by `def.getContext`.
 * @param {{ dataClass?: import('./logiContract.js').LogiDataClass, confirmedRecordData?: boolean, maxChars?: number }} [opts]
 * @returns {{ context: object, truncated: boolean, droppedRecordData: boolean }}
 */
export function budgetLogiContext(context, opts = {}) {
  const dataClass = opts.dataClass === 'record-data' ? 'record-data' : 'metadata';
  const confirmed = opts.confirmedRecordData === true;
  const maxChars = Math.min(200_000, Math.max(1500, Math.floor(Number(opts.maxChars)) || LOGI_CONTEXT_MAX_CHARS));
  const root = isPlainObject(context) ? context : context == null ? {} : { value: context };

  let finalState = { truncated: false, droppedRecordData: false, notes: [] };
  let result = {};
  for (let i = 0; i < TIERS.length; i += 1) {
    const { walk, st } = createWalker({ dataClass, confirmed, tier: TIERS[i] });
    const walked = /** @type {Record<string, unknown>} */ (walk(root, '', '', 0) || {});
    if (st.notes.length) walked._budget = { notes: st.notes.slice(0, 20) };
    result = /** @type {object} */ (redactLogiSurfaceContext(walked));
    finalState = st;
    if (i > 0) finalState.truncated = true;
    if (JSON.stringify(result).length <= maxChars) break;
    if (i === TIERS.length - 1) {
      result = shrinkToFit(/** @type {Record<string, unknown>} */ (result), maxChars, finalState);
    }
  }
  return {
    context: result,
    truncated: finalState.truncated,
    droppedRecordData: finalState.droppedRecordData
  };
}
