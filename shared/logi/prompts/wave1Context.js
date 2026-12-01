/**
 * Pure helpers and context builders for the wave-1 Logi surfaces (Query Explorer,
 * Anonymous Apex, Deployments, Apex tests hub, Limits, Environment status, Logs list).
 *
 * Every builder takes PLAIN DATA (the state object exported by each panel, see the
 * `get*LogiState()` functions) and returns a compact, structured context for the model.
 * No DOM, no chrome.*, no network: the UI layer (code/ui/logiSurfaces/wave1.js) does the
 * I/O and these functions do the shaping, so they are unit-testable in node.
 *
 * Data classes (see shared/logi/logiContract.js):
 *  - metadata builders never return record values or a `rows` key.
 *  - record-data builders keep ALL record values under the single key `rows`; everything
 *    else in the context is an aggregate (counts, column statistics). The framework gates
 *    / masks `rows` (confirmedRecordData); the message builders tolerate its absence.
 */
import { decodeHtmlEntities } from '../../htmlEntities.js';
import { parseApexStackTraceFrames } from '../../apexStackTraceParse.js';
import { deriveTrustHealth } from '../../trustStatusApi.js';

export const NO_CONTEXT = 'LOGI_NO_CONTEXT';

/**
 * @param {string} [hintKey] optional i18n key explaining what the user must do first (extra
 *   property; frameworks that do not know it can ignore it).
 * @returns {Error} the error the framework understands as "nothing to analyse yet".
 */
export function noContextError(hintKey) {
  const error = new Error(NO_CONTEXT);
  if (hintKey) /** @type {any} */ (error).hintKey = hintKey;
  return error;
}

export const WAVE1_LIMITS = Object.freeze({
  maxRows: 40,
  maxColumns: 60,
  statsSampleRows: 2000,
  maxCellChars: 160,
  maxQueryChars: 4000,
  maxCodeChars: 8000,
  maxFixCodeChars: 12000,
  maxErrorChars: 1200,
  maxMessageChars: 600,
  maxStackChars: 700,
  maxSchemaObjects: 3,
  maxFieldsPerObject: 150,
  maxCatalogObjects: 250,
  maxFailures: 40,
  maxDiffSamples: 15,
  maxDiffFieldsPerRow: 8,
  maxLimits: 60,
  maxOrgs: 30,
  maxIncidentsPerOrg: 5,
  maxLogRows: 60
});

const SENSITIVE_KEY = /(?:api[_-]?key|authorization|cookie|session(?:id)?|token|secret|passw(?:or)?d|credential|\bsid\b)/i;
const SENSITIVE_VALUE =
  /(?:bearer\s+[a-z0-9._~+/=-]+|sid=[^\s"';&]+|sessionid=[^\s"';&]+|\b(?:sk|rk|pk)-[a-z0-9_-]{12,}|\bAIza[a-z0-9_-]{20,}|\b00D[a-zA-Z0-9]{12,15}![a-zA-Z0-9._-]{20,})/gi;

/** Removes credentials from any JSON-like value (defence in depth: the framework redacts too). */
export function scrubSecrets(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (depth > 10) return null;
  if (typeof value === 'string') return value.replace(SENSITIVE_VALUE, '[REDACTED]');
  if (Array.isArray(value)) return value.map((item) => scrubSecrets(item, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = SENSITIVE_KEY.test(key) ? '[REDACTED]' : scrubSecrets(item, depth + 1);
    }
    return out;
  }
  return value;
}

const array = (value) => (Array.isArray(value) ? value : []);
const text = (value) => (value === null || value === undefined ? '' : String(value));

/** Truncates long text, keeping the cut visible to the model. */
export function clip(value, max) {
  const s = text(value);
  return s.length > max ? `${s.slice(0, max)}...[+${s.length - max} chars]` : s;
}

/** Decodes the HTML entities Salesforce leaves in SOAP text, then clips. */
function clean(value, max) {
  return clip(decodeHtmlEntities(text(value)).trim(), max);
}

function isPlainEmptyObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0;
}

/** Drops empty values so the JSON stays small. */
function compactObject(obj) {
  const out = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value === null || value === undefined || value === '') continue;
    if (Array.isArray(value) && !value.length) continue;
    if (isPlainEmptyObject(value)) continue;
    out[key] = value;
  }
  return out;
}

// ---------------------------------------------------------------------------------------
// Records / rows
// ---------------------------------------------------------------------------------------

/**
 * Flattens a Salesforce REST record into dotted keys (`Owner.Name`), dropping `attributes`.
 * Sub-query results and arrays are summarised, never expanded.
 * @param {Record<string, unknown>} row
 * @returns {Record<string, unknown>}
 */
export function flattenRecord(row, prefix = '', out = {}, depth = 0) {
  if (!row || typeof row !== 'object') return out;
  for (const [key, value] of Object.entries(row)) {
    if (key === 'attributes') continue;
    const path = prefix ? `${prefix}.${key}` : key;
    if (Array.isArray(value)) {
      out[path] = `[${value.length} item(s)]`;
    } else if (value && typeof value === 'object') {
      if (Array.isArray(/** @type {any} */ (value).records)) {
        out[path] = `[${/** @type {any} */ (value).records.length} related record(s)]`;
      } else if (depth < 4) {
        const before = Object.keys(out).length;
        flattenRecord(/** @type {Record<string, unknown>} */ (value), path, out, depth + 1);
        if (Object.keys(out).length === before) out[path] = null;
      } else {
        out[path] = '[object]';
      }
    } else {
      out[path] = value;
    }
  }
  return out;
}

/** Column names in first-seen order across the first rows. */
export function inferColumns(rows, maxColumns = WAVE1_LIMITS.maxColumns) {
  const seen = new Set();
  for (const row of array(rows).slice(0, 200)) {
    for (const key of Object.keys(flattenRecord(row))) {
      seen.add(key);
      if (seen.size >= maxColumns) return [...seen];
    }
  }
  return [...seen];
}

function cell(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'string') return clip(value, WAVE1_LIMITS.maxCellChars);
  try {
    return clip(JSON.stringify(value), WAVE1_LIMITS.maxCellChars);
  } catch {
    return '[unserializable]';
  }
}

const DATE_LIKE = /^\d{4}-\d{2}-\d{2}(?:[T ]|$)/;

function valueType(value) {
  if (typeof value === 'number') return 'number';
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'string' && DATE_LIKE.test(value)) return 'date';
  return 'text';
}

/** Per-column statistics. Never exposes the values themselves. */
export function columnStats(flatRows, columns) {
  const total = flatRows.length || 1;
  return columns.map((name) => {
    let filled = 0;
    let capped = false;
    const distinct = new Set();
    const types = new Set();
    for (const row of flatRows) {
      const value = row[name];
      if (value === null || value === undefined || value === '') continue;
      filled += 1;
      types.add(valueType(value));
      if (!capped) {
        distinct.add(typeof value === 'string' ? value : JSON.stringify(value));
        if (distinct.size > 50) capped = true;
      }
    }
    return {
      name,
      type: types.size === 1 ? [...types][0] : types.size ? 'mixed' : 'empty',
      filledPct: Math.round((filled * 1000) / total) / 10,
      distinct: capped ? '50+' : distinct.size
    };
  });
}

function sampleRows(flatRows, columns, max) {
  return flatRows.slice(0, max).map((row) => {
    const out = {};
    for (const column of columns) out[column] = cell(row[column]);
    return out;
  });
}

// ---------------------------------------------------------------------------------------
// Query Explorer
// ---------------------------------------------------------------------------------------

/**
 * @typedef {object} QueryExplorerLogiState   (returned by getQueryExplorerLogiState())
 * @property {string} orgId
 * @property {string} [orgLabel]
 * @property {boolean} compareMode
 * @property {string} editorText                 Current text of the editor (trimmed).
 * @property {'soql'|'sosl'} language
 * @property {'rest'|'tooling'} api
 * @property {{ queryText: string, language?: string, api?: string, compareMode?: boolean,
 *   error: { code: string, message: string } | null } | null} lastRun
 * @property {{ single: object|null, left: object|null, right: object|null }} results
 *   each side: { orgLabel, rows, columns, totalSize, loadedAll }
 * @property {{ left: object[], right: object[], matchField: string }} [aligned]
 * @property {{ objectNames?: string[], labels?: Record<string,string>,
 *   objects?: { name: string, label?: string, fields: object[] }[] } | null} [schema]
 */

const OBJECT_ALIASES = Object.freeze({
  cuenta: 'Account', contacto: 'Contact', oportunidad: 'Opportunity', caso: 'Case',
  candidato: 'Lead', prospecto: 'Lead', usuario: 'User', producto: 'Product2', product: 'Product2',
  pedido: 'Order', orden: 'Order', contrato: 'Contract', campana: 'Campaign', tarea: 'Task',
  evento: 'Event', cotizacion: 'Quote', presupuesto: 'Quote', activo: 'Asset', pricebook: 'Pricebook2'
});

function stripAccents(s) {
  return text(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function tokenize(request) {
  return stripAccents(request)
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((w) => w.length >= 3);
}

function wordForms(word) {
  const forms = new Set([word]);
  if (word.endsWith('ies') && word.length > 4) forms.add(`${word.slice(0, -3)}y`);
  if (word.endsWith('es') && word.length > 3) forms.add(word.slice(0, -2));
  if (word.endsWith('s') && word.length > 3) forms.add(word.slice(0, -1));
  return [...forms];
}

/** Name of the object in the top-level FROM clause (ignores sub-queries). '' if none. */
export function extractFromObject(soql) {
  const s = text(soql);
  let depth = 0;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0 && /^from\s+/i.test(s.slice(i, i + 5)) && (i === 0 || /\W/.test(s[i - 1]))) {
      const m = /^from\s+([A-Za-z][A-Za-z0-9_]*)/i.exec(s.slice(i));
      if (m) return m[1];
    }
  }
  return '';
}

/**
 * Picks the objects whose fields are worth describing for a natural-language request.
 * Matches API names, org labels and a small Spanish/English alias table; the FROM object of
 * an existing query always wins.
 * @param {string} request
 * @param {string[]} names queryable object API names
 * @param {Record<string,string>} labels API name -> label (in the org language)
 */
export function pickCandidateObjects(request, names = [], labels = {}, max = WAVE1_LIMITS.maxSchemaObjects) {
  const byLower = new Map(array(names).map((n) => [String(n).toLowerCase(), String(n)]));
  const picked = [];
  const add = (name) => {
    if (name && !picked.includes(name)) picked.push(name);
  };
  const fromObject = extractFromObject(request);
  if (fromObject && byLower.has(fromObject.toLowerCase())) add(byLower.get(fromObject.toLowerCase()));

  const labelIndex = new Map();
  for (const [apiName, label] of Object.entries(labels || {})) {
    const norm = stripAccents(label).toLowerCase().trim();
    if (norm) labelIndex.set(norm, apiName);
  }
  for (const token of tokenize(request)) {
    for (const form of wordForms(token)) {
      const alias = OBJECT_ALIASES[form];
      if (alias && byLower.has(alias.toLowerCase())) add(byLower.get(alias.toLowerCase()));
      add(byLower.get(form));
      add(byLower.get(`${form}__c`));
      const labelHit = labelIndex.get(form);
      if (labelHit && byLower.has(labelHit.toLowerCase())) add(byLower.get(labelHit.toLowerCase()));
    }
    if (picked.length >= max) break;
  }
  return picked.slice(0, max);
}

function fieldLine(field, withLabel) {
  const refs = array(field.referenceTo).slice(0, 3);
  const ref = refs.length ? `->${refs.join('|')}` : '';
  const rel = field.relationshipName ? ` rel=${field.relationshipName}` : '';
  const label = withLabel && field.label && field.label !== field.name ? `, "${clip(field.label, 40)}"` : '';
  return `${field.name} (${text(field.type)}${ref}${rel}${label})`;
}

/**
 * Compacts the cached schema: described objects with one string per field.
 * @returns {{ described: object[], objectCatalog?: string[] }}
 */
export function compactSchema(schema, { withLabels = false, includeCatalog = false } = {}) {
  const described = array(schema?.objects)
    .slice(0, WAVE1_LIMITS.maxSchemaObjects)
    .map((obj) => {
      const fields = array(obj.fields).filter((f) => f?.name);
      const ordered = [
        ...fields.filter((f) => f.name === 'Id'),
        ...fields.filter((f) => f.name === 'Name'),
        ...fields.filter((f) => f.name !== 'Id' && f.name !== 'Name')
      ];
      const shown = ordered.slice(0, WAVE1_LIMITS.maxFieldsPerObject);
      return compactObject({
        name: obj.name,
        label: obj.label && obj.label !== obj.name ? obj.label : '',
        fieldCount: fields.length,
        fieldsTruncated: fields.length > shown.length ? true : undefined,
        fields: shown.map((f) => fieldLine(f, withLabels))
      });
    });
  const out = { described };
  if (includeCatalog && array(schema?.objectNames).length) {
    out.objectCatalog = schema.objectNames.slice(0, WAVE1_LIMITS.maxCatalogObjects);
    if (schema.objectNames.length > out.objectCatalog.length) out.objectCatalogTruncated = true;
  }
  return out;
}

function queryFlavour(st, run) {
  const language = (run?.language || st?.language) === 'sosl' ? 'sosl' : 'soql';
  const api = (run?.api || st?.api) === 'tooling' ? 'tooling' : 'rest';
  return { language, api };
}

/** nl_to_soql (metadata): the editor text is the natural-language request. */
export function buildNlToSoqlContext(st) {
  const request = text(st?.editorText).trim();
  if (!request) throw noContextError();
  const schema = compactSchema(st?.schema, { withLabels: true, includeCatalog: true });
  return compactObject({
    request: clip(request, 1500),
    ...queryFlavour(st, null),
    objects: schema.described,
    objectCatalog: schema.described.length ? undefined : schema.objectCatalog,
    objectCatalogTruncated: schema.described.length ? undefined : schema.objectCatalogTruncated,
    schemaAvailable: schema.described.length > 0 || !!schema.objectCatalog
  });
}

function editDistance(a, b) {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  if (x === y) return 0;
  let prev = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= y.length; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[y.length];
}

/** Names closest to a (probably misspelled) target; used to suggest the right object. */
export function closestNames(target, names, max = 8) {
  const t = text(target).trim();
  if (!t) return [];
  const lower = t.toLowerCase();
  return array(names)
    .map((name) => {
      const n = String(name);
      const nl = n.toLowerCase();
      let score = editDistance(t, n);
      if (nl.startsWith(lower) || lower.startsWith(nl)) score = Math.min(score, 1);
      else if (nl.includes(lower) || lower.includes(nl)) score = Math.min(score, 2);
      return { name: n, score };
    })
    .filter((x) => x.score <= Math.max(2, Math.floor(t.length / 3)))
    .sort((a, b) => a.score - b.score || a.name.localeCompare(b.name))
    .slice(0, max)
    .map((x) => x.name);
}

/** explain_query_error (metadata): error + query + schema of the FROM object. Never rows. */
export function buildQueryErrorContext(st) {
  const run = st?.lastRun;
  const message = text(run?.error?.message).trim();
  if (!message) throw noContextError();
  const schema = compactSchema(st?.schema, { withLabels: false, includeCatalog: true });
  const fromObject = extractFromObject(run.queryText);
  const knownNames = array(st?.schema?.objectNames);
  const fromDescribed = schema.described.some((o) => String(o.name).toLowerCase() === fromObject.toLowerCase());
  const similarObjects = fromObject && !fromDescribed && knownNames.length ? closestNames(fromObject, knownNames) : [];
  return compactObject({
    queryText: clip(run.queryText, WAVE1_LIMITS.maxQueryChars),
    ...queryFlavour(st, run),
    compareMode: run.compareMode ? true : undefined,
    error: compactObject({ code: text(run.error.code), message: clip(message, WAVE1_LIMITS.maxErrorChars) }),
    objects: schema.described,
    fromObjectNotFoundInOrg:
      fromObject && knownNames.length && !knownNames.some((n) => String(n).toLowerCase() === fromObject.toLowerCase())
        ? true
        : undefined,
    similarObjects,
    objectCatalog: schema.described.length || similarObjects.length ? undefined : schema.objectCatalog
  });
}

function primarySide(st) {
  if (!st?.results) return null;
  return st.compareMode ? st.results.left : st.results.single || st.results.left;
}

/** interpret_results (record-data): statistics outside `rows`; values only inside `rows`. */
export function buildQueryResultsContext(st) {
  const side = primarySide(st);
  const rows = array(side?.rows);
  if (!rows.length) throw noContextError();
  const flat = rows.slice(0, WAVE1_LIMITS.statsSampleRows).map((row) => flattenRecord(row));
  const columns = (array(side.columns).length ? side.columns : inferColumns(rows)).slice(0, WAVE1_LIMITS.maxColumns);
  const shown = Math.min(rows.length, WAVE1_LIMITS.maxRows);
  const run = st.lastRun || {};
  return compactObject({
    queryText: clip(run.queryText || st.editorText, WAVE1_LIMITS.maxQueryChars),
    ...queryFlavour(st, run),
    note: st.compareMode ? 'compare mode: only the left org result is analysed here' : undefined,
    totalSize: typeof side.totalSize === 'number' ? side.totalSize : undefined,
    rowCount: rows.length,
    allRowsLoaded: side.loadedAll === false ? false : undefined,
    statsComputedOnRows: flat.length < rows.length ? flat.length : undefined,
    columns: columnStats(flat, columns),
    rowsShown: shown,
    rows: sampleRows(flat, columns, shown)
  });
}

const VOLATILE_FIELD =
  /^(?:Id|CreatedDate|LastModifiedDate|SystemModstamp|LastViewedDate|LastReferencedDate|CreatedById|LastModifiedById|OwnerId)$|^(?:CreatedBy|LastModifiedBy)\./;

function looksLikeSfId(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?$/.test(value) && /\d/.test(value) && /[a-zA-Z]/.test(value);
}

function diffSignature(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  return String(value);
}

/**
 * Field-level summary of two row lists already aligned index by index (null = missing side).
 * Counts are aggregates; the samples carry record values and therefore go under `rows`.
 */
export function summarizeAlignedRows(leftAligned, rightAligned, { matchField = '' } = {}) {
  const size = Math.max(array(leftAligned).length, array(rightAligned).length);
  const summary = { compared: 0, identical: 0, changed: 0, onlyInLeft: 0, onlyInRight: 0 };
  const fieldChanges = new Map();
  const ignored = new Set();
  const samples = [];
  for (let i = 0; i < size; i += 1) {
    const left = leftAligned?.[i] ? flattenRecord(leftAligned[i]) : null;
    const right = rightAligned?.[i] ? flattenRecord(rightAligned[i]) : null;
    if (!left && !right) continue;
    const key = text((left || right)[matchField] ?? `#${i + 1}`);
    if (left && !right) {
      summary.onlyInLeft += 1;
      if (samples.length < WAVE1_LIMITS.maxDiffSamples) samples.push({ type: 'onlyInLeft', key: clip(key, 80) });
      continue;
    }
    if (!left && right) {
      summary.onlyInRight += 1;
      if (samples.length < WAVE1_LIMITS.maxDiffSamples) samples.push({ type: 'onlyInRight', key: clip(key, 80) });
      continue;
    }
    summary.compared += 1;
    const diffs = [];
    for (const field of new Set([...Object.keys(left), ...Object.keys(right)])) {
      if (VOLATILE_FIELD.test(field)) {
        ignored.add(field);
        continue;
      }
      if (looksLikeSfId(left[field]) && looksLikeSfId(right[field])) {
        ignored.add(field);
        continue;
      }
      if (diffSignature(left[field]) === diffSignature(right[field])) continue;
      fieldChanges.set(field, (fieldChanges.get(field) || 0) + 1);
      diffs.push({ field, left: cell(left[field]), right: cell(right[field]) });
    }
    if (!diffs.length) {
      summary.identical += 1;
    } else {
      summary.changed += 1;
      if (samples.length < WAVE1_LIMITS.maxDiffSamples) {
        samples.push({ type: 'changed', key: clip(key, 80), diffs: diffs.slice(0, WAVE1_LIMITS.maxDiffFieldsPerRow) });
      }
    }
  }
  return {
    ...summary,
    ignoredFields: [...ignored].slice(0, 20),
    fieldChanges: [...fieldChanges.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 25)
      .map(([field, count]) => ({ field, count })),
    samples
  };
}

/** explain_org_diff (record-data, compare mode). */
export function buildQueryDiffContext(st) {
  const left = st?.results?.left;
  const right = st?.results?.right;
  if (!st?.compareMode || !array(left?.rows).length || !array(right?.rows).length) throw noContextError();
  const aligned = st.aligned || { left: left.rows, right: right.rows, matchField: '' };
  const diff = summarizeAlignedRows(aligned.left, aligned.right, { matchField: aligned.matchField });
  const leftCols = new Set(array(left.columns).length ? left.columns : inferColumns(left.rows));
  const rightCols = new Set(array(right.columns).length ? right.columns : inferColumns(right.rows));
  const run = st.lastRun || {};
  const { samples, ...aggregates } = diff;
  return compactObject({
    queryText: clip(run.queryText || st.editorText, WAVE1_LIMITS.maxQueryChars),
    ...queryFlavour(st, run),
    matchedBy: aligned.matchField || 'row order',
    leftOrg: { rowCount: left.rows.length, totalSize: typeof left.totalSize === 'number' ? left.totalSize : undefined },
    rightOrg: { rowCount: right.rows.length, totalSize: typeof right.totalSize === 'number' ? right.totalSize : undefined },
    diff: aggregates,
    columnsOnlyInLeft: [...leftCols].filter((c) => !rightCols.has(c)).slice(0, 20),
    columnsOnlyInRight: [...rightCols].filter((c) => !leftCols.has(c)).slice(0, 20),
    rows: samples
  });
}

// ---------------------------------------------------------------------------------------
// Apply payloads (assist actions)
// ---------------------------------------------------------------------------------------

/** Removes a surrounding Markdown code fence. */
export function stripCodeFence(value) {
  const s = text(value);
  const m = /^\s*```[\w+-]*\r?\n([\s\S]*?)\r?\n?```\s*$/.exec(s);
  return m ? m[1] : s;
}

/**
 * Text to put into an editor from a Logi result. Prefers the payload the framework hands
 * over (`hint.payload` / `hint.step.payload`), then the first `apply` next step, then the
 * first fenced block of a Markdown answer.
 */
export function extractApplyPayload(result, hint = {}) {
  let payload = '';
  if (typeof hint?.payload === 'string' && hint.payload.trim()) payload = hint.payload;
  else if (typeof hint?.step?.payload === 'string' && hint.step.payload.trim()) payload = hint.step.payload;
  if (!payload) {
    const step = array(result?.nextSteps).find((s) => s?.kind === 'apply' && typeof s.payload === 'string' && s.payload.trim());
    payload = step?.payload || '';
  }
  if (!payload && typeof result?.markdown === 'string') {
    const m = /```[\w+-]*\r?\n([\s\S]*?)```/.exec(result.markdown);
    payload = m ? m[1] : '';
  }
  return stripCodeFence(payload).trim();
}

/** SOQL text ready for the editor: no fence, no trailing semicolon. */
export function cleanQueryPayload(payload) {
  return stripCodeFence(payload).trim().replace(/;\s*$/, '').trim();
}

// ---------------------------------------------------------------------------------------
// Anonymous Apex
// ---------------------------------------------------------------------------------------

/**
 * @typedef {object} AnonymousApexLogiState   (returned by getAnonymousApexLogiState())
 * @property {string} orgId
 * @property {boolean} compareMode
 * @property {string} editorCode
 * @property {{ script: string, at: number, results: {
 *   orgLabel: string, requestError?: string, compiled?: boolean, success?: boolean,
 *   compileProblem?: string|null, line?: number|null, column?: number|null,
 *   exceptionMessage?: string|null, exceptionStackTrace?: string|null }[] } | null} lastRun
 */

/** Numbered lines around `line` (`>` marks the reported line). */
export function buildCodeWindow(code, line, radius = 6) {
  const lines = text(code).split(/\r?\n/);
  const n = Number(line);
  if (!Number.isFinite(n) || n < 1 || n > lines.length) return '';
  const from = Math.max(1, n - radius);
  const to = Math.min(lines.length, n + radius);
  const out = [];
  for (let i = from; i <= to; i += 1) out.push(`${i}${i === n ? '>' : ':'} ${clip(lines[i - 1], 200)}`);
  return out.join('\n');
}

function apexResultStatus(r) {
  if (r.requestError) return 'request-error';
  if (r.compiled === false || r.compileProblem) return 'compile-error';
  if (r.success === false || r.exceptionMessage) return 'runtime-error';
  return 'ok';
}

function reportedLine(results) {
  for (const r of results) {
    if (Number(r.line) > 0) return Number(r.line);
  }
  for (const r of results) {
    const m = /line\s+(\d+)/i.exec(text(r.exceptionStackTrace));
    if (m) return Number(m[1]);
  }
  return 0;
}

function buildApexErrorBase(st, codeLimit) {
  const run = st?.lastRun;
  const results = array(run?.results);
  const failing = results.filter((r) => apexResultStatus(r) !== 'ok');
  if (!run || !failing.length) throw noContextError();
  const script = text(run.script);
  const line = reportedLine(failing);
  return compactObject({
    script: clip(script, codeLimit),
    scriptTruncated: script.length > codeLimit ? true : undefined,
    codeWindow: line ? buildCodeWindow(script, line) : undefined,
    editorChangedSinceRun: text(st.editorCode) && text(st.editorCode) !== script ? true : undefined,
    compareMode: st.compareMode ? true : undefined,
    results: failing.map((r) =>
      compactObject({
        org: r.orgLabel,
        status: apexResultStatus(r),
        requestError: clip(r.requestError, 400),
        compileProblem: clip(r.compileProblem, 600),
        line: r.line > 0 ? r.line : undefined,
        column: r.column > 0 ? r.column : undefined,
        exceptionMessage: clip(r.exceptionMessage, 600),
        exceptionStackTrace: clip(r.exceptionStackTrace, WAVE1_LIMITS.maxStackChars)
      })
    ),
    succeededOrgs: results.length - failing.length || undefined
  });
}

/** explain_apex_error (metadata): script, reported line window and error text. No debug log. */
export function buildApexErrorContext(st) {
  return buildApexErrorBase(st, WAVE1_LIMITS.maxCodeChars);
}

/** suggest_apex_fix (assist, metadata): same data with room for the whole script. */
export function buildApexFixContext(st) {
  return buildApexErrorBase(st, WAVE1_LIMITS.maxFixCodeChars);
}

/** draft_script (assist, metadata): the editor text is the request (description or partial code). */
export function buildApexDraftContext(st) {
  const request = text(st?.editorCode).trim();
  if (!request) throw noContextError();
  return compactObject({
    request: clip(request, 4000),
    compareMode: st.compareMode ? true : undefined
  });
}

// ---------------------------------------------------------------------------------------
// Deployments
// ---------------------------------------------------------------------------------------

/**
 * @typedef {object} DeployStatusLogiState   (returned by getDeployStatusLogiState())
 * @property {string} orgId
 * @property {{ row: object, soap: object, slowTests?: { className: string, methodName: string, timeMs: number }[] } | null} deploy
 */

function failureCap(list, max) {
  return { shown: list.slice(0, max), omitted: Math.max(0, list.length - max) };
}

export function deployHasFailure(deploy) {
  const row = deploy?.row || {};
  const soap = deploy?.soap || {};
  const status = text(soap.status || row.status);
  return (
    /fail|cancel/i.test(status) ||
    array(soap.componentFailures).length > 0 ||
    array(soap.runTestResult?.failures).length > 0 ||
    array(soap.runTestResult?.codeCoverageWarnings).length > 0 ||
    !!clean(soap.errorMessage || row.errorMessage, 10)
  );
}

/** Context for explain_deploy_failure (`requireFailure: true`) and team_summary. */
export function buildDeployContext(st, { requireFailure = false } = {}) {
  const deploy = st?.deploy;
  if (!deploy || (!deploy.row && !deploy.soap)) throw noContextError();
  if (requireFailure && !deployHasFailure(deploy)) throw noContextError();
  const row = deploy.row || {};
  const soap = deploy.soap || {};
  const run = soap.runTestResult || {};
  const components = failureCap(array(soap.componentFailures), WAVE1_LIMITS.maxFailures);
  const tests = failureCap(array(run.failures), WAVE1_LIMITS.maxFailures);
  const warnings = failureCap(array(run.codeCoverageWarnings), WAVE1_LIMITS.maxFailures);
  // Per-item text shrinks as failures pile up so the whole context stays inside the budget.
  const shownCount = components.shown.length + tests.shown.length + warnings.shown.length;
  const itemChars = Math.max(160, Math.min(WAVE1_LIMITS.maxMessageChars, Math.floor(12000 / Math.max(1, shownCount))));
  const stackChars = Math.max(0, Math.min(WAVE1_LIMITS.maxStackChars, Math.floor(itemChars * 0.8)));
  return compactObject({
    deployment: compactObject({
      asyncId: row.asyncId,
      status: text(soap.status || row.status),
      mode: row.checkOnly ? 'validate' : 'deploy',
      testLevel: row.testLevel,
      rollbackOnError: row.rollbackOnError,
      files: row.numberFiles,
      startDate: row.startDate,
      completedDate: row.completedDate
    }),
    counts: {
      components: {
        deployed: soap.numberComponentsDeployed ?? row.componentsDeployed ?? 0,
        total: soap.numberComponentsTotal ?? row.componentsTotal ?? 0,
        errors: soap.numberComponentErrors ?? row.componentErrors ?? 0
      },
      tests: {
        completed: soap.numberTestsCompleted ?? row.testsCompleted ?? 0,
        total: soap.numberTestsTotal ?? row.testsTotal ?? 0,
        errors: soap.numberTestErrors ?? row.testErrors ?? 0
      }
    },
    errorMessage: clean(soap.errorMessage || row.errorMessage, WAVE1_LIMITS.maxErrorChars),
    errorStatusCode: row.errorStatusCode,
    componentFailures: components.shown.map((f) =>
      compactObject({
        type: f.componentType,
        name: clean(f.fullName, 120),
        problem: clean(f.problem, itemChars),
        problemType: f.problemType,
        file: clean(f.fileName, 120),
        line: f.lineNumber,
        column: f.columnNumber
      })
    ),
    testFailures: tests.shown.map((f) =>
      compactObject({
        class: clean(f.className || f.name, 120),
        method: clean(f.methodName, 120),
        message: clean(f.message, itemChars),
        stackTrace: clean(f.stackTrace, stackChars),
        timeMs: f.time
      })
    ),
    coverageWarnings: warnings.shown.map((w) =>
      compactObject({
        name: clean([w.namespace, w.name].filter(Boolean).join('.') || w.id, 120),
        message: clean(w.message, Math.min(400, itemChars))
      })
    ),
    slowTests: array(deploy.slowTests).slice(0, 10),
    omitted: compactObject({
      componentFailures: components.omitted || undefined,
      testFailures: tests.omitted || undefined,
      coverageWarnings: warnings.omitted || undefined
    })
  });
}

// ---------------------------------------------------------------------------------------
// Apex tests hub
// ---------------------------------------------------------------------------------------

/**
 * @typedef {object} ApexTestsLogiState   (returned by getApexTestsLogiState())
 * @property {string} orgId
 * @property {string} jobId
 * @property {object[]} methods   ApexTestResult rows (ApexClass.Name, MethodName, Outcome, Message, StackTrace)
 * @property {object[]} failures  Failed ApexTestResult rows
 * @property {{ className: string, body: string } | null} [source]   source of the first failing test class
 * @property {{ className: string, percent: number, covered: number, total: number,
 *   uncoveredLines: number[], body: string, others?: { name: string, percent: number }[],
 *   testClasses?: string[] } | null} [coverage]
 */

const FAIL_OUTCOMES = new Set(['fail', 'compilefail']);

/** Normalises ApexTestResult rows (also accepts already-normalised ones). */
export function normalizeTestRows(rows) {
  return array(rows).map((r) => ({
    className: text(r?.ApexClass?.Name || r?.className || ''),
    methodName: text(r?.MethodName || r?.methodName || ''),
    outcome: text(r?.Outcome || r?.outcome || ''),
    message: text(r?.Message ?? r?.message ?? ''),
    stackTrace: text(r?.StackTrace ?? r?.stackTrace ?? '')
  }));
}

function failedTests(st) {
  const fromFailures = normalizeTestRows(st?.failures).filter((r) => FAIL_OUTCOMES.has(r.outcome.toLowerCase()) || !r.outcome);
  if (fromFailures.length) return fromFailures;
  return normalizeTestRows(st?.methods).filter((r) => FAIL_OUTCOMES.has(r.outcome.toLowerCase()));
}

/** Stable "shape" of a failure message so equal causes group together. */
export function failureSignature(message) {
  return clip(
    text(message)
      .toLowerCase()
      .replace(/\b[a-z0-9]{15}(?:[a-z0-9]{3})?\b/g, (m) => (/\d/.test(m) && /[a-z]/.test(m) ? '<id>' : m))
      .replace(/'[^']*'|"[^"]*"/g, '<str>')
      .replace(/\d+/g, '<n>')
      .replace(/\s+/g, ' ')
      .trim(),
    140
  );
}

function topFrame(stack) {
  const frame = parseApexStackTraceFrames(stack)[0];
  return frame ? `${frame.className}: line ${frame.line}` : '';
}

/** Groups failures by message signature. Pure aggregation, no org data beyond the failures. */
export function groupFailuresBySignature(failures) {
  const groups = new Map();
  for (const f of failures) {
    const signature = failureSignature(f.message) || '(no message)';
    let g = groups.get(signature);
    if (!g) {
      g = { signature, count: 0, classes: new Set(), methods: [], sampleMessage: clip(f.message, 300), topFrame: topFrame(f.stackTrace) };
      groups.set(signature, g);
    }
    g.count += 1;
    if (f.className) g.classes.add(f.className);
    if (g.methods.length < 3) g.methods.push(`${f.className}.${f.methodName}`);
  }
  return [...groups.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 15)
    .map((g) => compactObject({ ...g, classes: [...g.classes].slice(0, 5) }));
}

function outcomeCounts(st) {
  const counts = {};
  for (const r of normalizeTestRows(st?.methods)) {
    const key = r.outcome || 'Unknown';
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

/** explain_test_failure (metadata): the first failures with message + stack (+ test source window). */
export function buildTestFailureContext(st) {
  const failures = failedTests(st);
  if (!failures.length) throw noContextError();
  const shown = failures.slice(0, 8);
  let testSource;
  if (st.source?.body) {
    const frames = parseApexStackTraceFrames(shown[0].stackTrace);
    const frame = frames.find((f) => f.className === st.source.className) || frames.find((f) => shown[0].className && f.className.endsWith(shown[0].className)) || frames[0];
    const window = frame ? buildCodeWindow(st.source.body, frame.line, 12) : '';
    testSource = window ? { className: st.source.className, window } : undefined;
  }
  return compactObject({
    run: compactObject({ outcomes: outcomeCounts(st), failedCount: failures.length }),
    failures: shown.map((f) =>
      compactObject({
        class: f.className,
        method: f.methodName,
        outcome: f.outcome,
        message: clip(f.message, WAVE1_LIMITS.maxMessageChars),
        stackTrace: clip(f.stackTrace, WAVE1_LIMITS.maxStackChars)
      })
    ),
    omittedFailures: failures.length > shown.length ? failures.length - shown.length : undefined,
    testSource
  });
}

/** group_failures (metadata): pre-computed groups plus a short list of the failures. */
export function buildFailureGroupsContext(st) {
  const failures = failedTests(st);
  if (!failures.length) throw noContextError();
  return compactObject({
    run: compactObject({ outcomes: outcomeCounts(st), failedCount: failures.length }),
    groups: groupFailuresBySignature(failures),
    failures: failures
      .slice(0, WAVE1_LIMITS.maxFailures)
      .map((f) => `${f.className}.${f.methodName}: ${clip(f.message, 160)}`),
    omittedFailures: failures.length > WAVE1_LIMITS.maxFailures ? failures.length - WAVE1_LIMITS.maxFailures : undefined
  });
}

/** "12-15, 20, 33-40" from a list of line numbers. */
export function compressLineRanges(lines) {
  const sorted = [...new Set(array(lines).map(Number).filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b);
  const parts = [];
  let start = null;
  let prev = null;
  const flush = () => {
    if (start !== null) parts.push(start === prev ? `${start}` : `${start}-${prev}`);
  };
  for (const n of sorted) {
    if (start === null) start = prev = n;
    else if (n === prev + 1) prev = n;
    else {
      flush();
      start = prev = n;
    }
  }
  flush();
  return parts.join(', ');
}

/** Numbered source lines around the uncovered lines (`!` marks an uncovered line). */
export function buildUncoveredExcerpt(body, uncoveredLines, { context = 2, maxLines = 120, maxChars = 7000 } = {}) {
  const src = text(body).split(/\r?\n/);
  const uncovered = [...new Set(array(uncoveredLines).map(Number).filter((n) => n >= 1 && n <= src.length))].sort((a, b) => a - b);
  const wanted = new Set();
  for (const n of uncovered) {
    for (let i = n - context; i <= n + context; i += 1) if (i >= 1 && i <= src.length) wanted.add(i);
  }
  const marks = new Set(uncovered);
  const out = [];
  let chars = 0;
  let prev = 0;
  let truncated = false;
  for (const n of [...wanted].sort((a, b) => a - b)) {
    const line = `${n}${marks.has(n) ? '!' : ':'} ${clip(src[n - 1], 200)}`;
    if (out.length >= maxLines || chars + line.length > maxChars) {
      truncated = true;
      break;
    }
    if (prev && n !== prev + 1) out.push('   ...');
    out.push(line);
    chars += line.length + 1;
    prev = n;
  }
  return { excerpt: out.join('\n'), truncated };
}

/** suggest_tests (assist, metadata): the least-covered class, its uncovered lines and excerpt. */
export function buildSuggestTestsContext(st) {
  const cov = st?.coverage;
  if (!cov?.className || !array(cov.uncoveredLines).length || !text(cov.body)) throw noContextError();
  const { excerpt, truncated } = buildUncoveredExcerpt(cov.body, cov.uncoveredLines);
  return compactObject({
    className: cov.className,
    coveragePercent: Math.round(Number(cov.percent) * 1000) / 10,
    coveredLines: cov.covered,
    totalLines: cov.total,
    uncoveredLines: compressLineRanges(cov.uncoveredLines),
    sourceExcerpt: excerpt,
    excerptTruncated: truncated ? true : undefined,
    otherLowCoverageClasses: array(cov.others)
      .slice(0, 8)
      .map((o) => ({ name: o.name, coveragePercent: Math.round(Number(o.percent) * 1000) / 10 })),
    testClassesInRun: array(cov.testClasses).slice(0, 15)
  });
}

// ---------------------------------------------------------------------------------------
// Org limits
// ---------------------------------------------------------------------------------------

/**
 * @typedef {object} OrgLimitsLogiState   (returned by getOrgLimitsLogiState())
 * @property {number} warningPercent       User threshold from settings (0-100).
 * @property {boolean} compare
 * @property {{ orgLabel: string, limits: Record<string, { Max: number, Remaining: number }> } | null} left
 * @property {{ orgLabel: string, limits: Record<string, { Max: number, Remaining: number }> } | null} right
 * @property {number} [loadedAt]
 */

/** critical from max(95, threshold); warn from the user's threshold. */
export function classifyLimit(percent, warningPercent = 85) {
  const warn = Number.isFinite(Number(warningPercent)) ? Number(warningPercent) : 85;
  if (percent >= Math.max(95, warn)) return 'critical';
  if (percent >= warn) return 'warn';
  return 'ok';
}

function limitEntry(entry, warningPercent) {
  const max = Number(entry?.Max || 0);
  if (!Number.isFinite(max) || max <= 0) return null;
  const remaining = Number(entry?.Remaining || 0);
  const used = Math.max(0, max - (Number.isFinite(remaining) ? remaining : 0));
  const pct = Math.round(Math.min(100, (used / max) * 100) * 10) / 10;
  return { max, remaining: Number.isFinite(remaining) ? remaining : 0, used, pct, level: classifyLimit(pct, warningPercent) };
}

const LEVEL_RANK = { ok: 0, warn: 1, critical: 2 };

/** interpret_limits (metadata): limits with percent used and a level vs the user's threshold. */
export function buildLimitsContext(st) {
  const leftLimits = st?.left?.limits;
  if (!leftLimits || !Object.keys(leftLimits).length) throw noContextError();
  const warningPercent = Number.isFinite(Number(st.warningPercent)) ? Number(st.warningPercent) : 85;
  const compare = !!(st.compare && st.right?.limits);
  const names = new Set([...Object.keys(leftLimits), ...(compare ? Object.keys(st.right.limits) : [])]);
  const entries = [];
  let unused = 0;
  for (const name of names) {
    const left = limitEntry(leftLimits[name], warningPercent);
    const right = compare ? limitEntry(st.right.limits[name], warningPercent) : null;
    const peak = Math.max(left?.used ? left.pct : 0, right?.used ? right.pct : 0);
    if ((!left?.used) && (!right?.used)) {
      unused += 1;
      continue;
    }
    const level = [left?.level, right?.level].filter(Boolean).sort((a, b) => LEVEL_RANK[b] - LEVEL_RANK[a])[0] || 'ok';
    entries.push({ name, peak, level, left, right });
  }
  entries.sort((a, b) => b.peak - a.peak);
  const shown = entries.slice(0, WAVE1_LIMITS.maxLimits);
  const counts = { critical: 0, warn: 0, ok: 0 };
  for (const e of entries) counts[e.level] += 1;
  return compactObject({
    warningThresholdPercent: warningPercent,
    criticalFromPercent: Math.max(95, warningPercent),
    mode: compare ? 'compare' : 'single',
    orgs: compare ? { left: st.left.orgLabel, right: st.right.orgLabel } : undefined,
    summary: { ...counts, withUsage: entries.length, withoutUsage: unused },
    limits: shown.map((e) =>
      compare
        ? compactObject({ name: e.name, level: e.level, left: e.left || undefined, right: e.right || undefined })
        : { name: e.name, ...e.left }
    ),
    omitted: entries.length > shown.length ? entries.length - shown.length : undefined
  });
}

// ---------------------------------------------------------------------------------------
// Environment status (Salesforce Trust)
// ---------------------------------------------------------------------------------------

/**
 * @typedef {object} EnvironmentStatusLogiState   (returned by getEnvironmentStatusLogiState())
 * @property {object[]} rows         Rows from environmentStatus:getAll (saved, sf, instanceKey, trust, activeIncidents...)
 * @property {string} [fetchedAt]
 * @property {Record<string, object>} [details]   Trust detail of the expanded orgs, by org id.
 */

const HEALTH_RANK = { major: 0, minor: 1, maintenance: 2, unknown: 3, operational: 4 };

function serviceNames(keys, labels) {
  return array(keys).map((k) => text(labels?.[k] || k)).slice(0, 8);
}

function incidentBrief(incident, labels) {
  return compactObject({
    id: incident.id,
    title: clip(incident.title || incident.type, 160),
    status: incident.status,
    severity: incident.severity,
    services: serviceNames(incident.serviceKeys, labels),
    startTime: incident.startTime
  });
}

function envOrgLabel(row) {
  const saved = row?.saved || {};
  return text(saved.displayName || saved.label || row?.sf?.name || row?.instanceKey || 'org');
}

/** explain_incident_impact (metadata): Trust health, incidents and maintenances per environment. */
export function buildEnvironmentContext(st) {
  const rows = array(st?.rows).filter(Boolean);
  if (!rows.length) throw noContextError();
  const entries = rows.map((row) => {
    const health = deriveTrustHealth(row.trust?.status);
    const incidents = array(row.activeIncidents);
    return {
      health: health.level,
      entry: compactObject({
        org: envOrgLabel(row),
        instance: row.instanceKey,
        type: (typeof row.sf?.isSandbox === 'boolean' ? row.sf.isSandbox : row.saved?.isSandbox) ? 'sandbox' : 'production',
        trustHealth: health.level,
        release: row.instance?.releaseVersion || row.trust?.releaseVersion,
        activeIncidentCount: Number(row.activeIncidentCount || incidents.length || 0),
        incidents: incidents.slice(0, WAVE1_LIMITS.maxIncidentsPerOrg).map((i) => incidentBrief(i, row.serviceLabels)),
        nextMaintenance: row.nextMaintenance
          ? compactObject({
              name: clip(row.nextMaintenance.name, 120),
              status: row.nextMaintenance.status,
              start: row.nextMaintenance.plannedStartTime,
              end: row.nextMaintenance.plannedEndTime
            })
          : undefined,
        partialErrors: array(row.errors).length ? array(row.errors).slice(0, 3).map((e) => clip(e, 160)) : undefined
      })
    };
  });
  entries.sort((a, b) => (HEALTH_RANK[a.health] ?? 3) - (HEALTH_RANK[b.health] ?? 3) || (b.entry.activeIncidentCount || 0) - (a.entry.activeIncidentCount || 0));
  const relevant = entries.filter((e) => e.health !== 'operational' || e.entry.activeIncidentCount > 0 || e.entry.nextMaintenance);
  const shown = (relevant.length ? relevant : entries).slice(0, WAVE1_LIMITS.maxOrgs);
  const details = Object.values(st?.details || {})
    .slice(0, 3)
    .map((d) => ({
      incidents: array(d?.activeIncidents)
        .slice(0, 3)
        .map((i) => compactObject({ ...incidentBrief(i, d.serviceLabels), info: clip(i.additionalInformation || i.lastMessage, 400), rootCause: clip(i.rootCause, 300) })),
      messages: array(d?.generalMessages).slice(0, 3).map((m) => clip(m.title || m.subject || m.message, 200))
    }));
  return compactObject({
    fetchedAt: st.fetchedAt,
    summary: {
      environments: rows.length,
      withActiveIncidents: entries.filter((e) => e.entry.activeIncidentCount > 0).length,
      major: entries.filter((e) => e.health === 'major').length,
      minor: entries.filter((e) => e.health === 'minor').length,
      maintenance: entries.filter((e) => e.health === 'maintenance').length,
      operational: entries.filter((e) => e.health === 'operational').length
    },
    environments: shown.map((e) => e.entry),
    omitted: entries.length > shown.length && relevant.length ? entries.length - shown.length : undefined,
    expandedDetails: details.length ? details : undefined
  });
}

// ---------------------------------------------------------------------------------------
// Debug logs list
// ---------------------------------------------------------------------------------------

/**
 * @typedef {object} DebugLogsLogiState   (returned by getDebugLogBrowserLogiState())
 * @property {string} orgId
 * @property {object[]} rows         ApexLog rows as listed (Status, DurationMilliseconds, Operation, UserName...)
 * @property {number} totalLoaded
 * @property {object} [filters]
 */

function isFailedLog(row) {
  const status = text(row?.Status).trim();
  return !!status && !/^success$/i.test(status);
}

function topCounts(values, max) {
  const map = new Map();
  for (const v of values) {
    if (!v) continue;
    map.set(v, (map.get(v) || 0) + 1);
  }
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([name, count]) => ({ name: clip(name, 80), count }));
}

/** triage_logs (metadata): list columns only, never a log body. */
export function buildLogTriageContext(st) {
  const rows = array(st?.rows).filter((r) => r && typeof r === 'object');
  if (!rows.length) throw noContextError();
  const userOf = (r) => text(r.UserName || r.LogUser?.Name || '');
  const duration = (r) => (Number.isFinite(Number(r.DurationMilliseconds)) ? Number(r.DurationMilliseconds) : 0);
  const durations = rows.map(duration);
  const failed = rows.filter(isFailedLog);
  const starts = rows.map((r) => Date.parse(r.StartTime)).filter(Number.isFinite);
  const ranked = [...rows].sort((a, b) => Number(isFailedLog(b)) - Number(isFailedLog(a)) || duration(b) - duration(a));
  const shown = ranked.slice(0, WAVE1_LIMITS.maxLogRows);
  return compactObject({
    filtersApplied: st.filters && Object.values(st.filters).some(Boolean) ? st.filters : undefined,
    totalLoaded: st.totalLoaded ?? rows.length,
    considered: rows.length,
    timeSpan: starts.length ? { from: new Date(Math.min(...starts)).toISOString(), to: new Date(Math.max(...starts)).toISOString() } : undefined,
    aggregates: {
      failedOrNonSuccess: failed.length,
      byStatus: topCounts(rows.map((r) => text(r.Status)), 8),
      topOperations: topCounts(rows.map((r) => text(r.Operation)), 8),
      topUsers: topCounts(rows.map(userOf), 8),
      maxDurationMs: Math.max(...durations),
      avgDurationMs: Math.round(durations.reduce((a, b) => a + b, 0) / durations.length),
      maxLogLength: Math.max(0, ...rows.map((r) => Number(r.LogLength) || 0))
    },
    selection: shown.length < rows.length ? 'failures first, then slowest' : undefined,
    logs: shown.map((r) =>
      compactObject({
        id: r.Id,
        status: r.Status,
        startTime: r.StartTime,
        durationMs: duration(r),
        operation: clip(r.Operation, 100),
        user: clip(userOf(r), 60),
        length: Number(r.LogLength) || undefined,
        application: clip(r.Application, 40),
        request: clip(r.Request, 40),
        type: r.contextFromBody ? clip(r.Type, 40) : undefined,
        name: r.contextFromBody ? clip(r.Name, 80) : undefined,
        method: r.contextFromBody ? clip(r.Method, 80) : undefined
      })
    )
  });
}

// ---------------------------------------------------------------------------------------
// Dispatch (pure): surface + action -> state needs and context
// ---------------------------------------------------------------------------------------

/**
 * Objects whose fields the UI layer should describe before building the context.
 * @param {string} actionId
 * @param {QueryExplorerLogiState} st
 * @param {string[]} names queryable object API names
 * @param {Record<string,string>} labels
 */
export function pickSchemaObjects(actionId, st, names, labels) {
  if (actionId === 'nl_to_soql') return pickCandidateObjects(text(st?.editorText), names, labels);
  if (actionId === 'explain_query_error') {
    const from = extractFromObject(st?.lastRun?.queryText);
    const hit = array(names).find((n) => String(n).toLowerCase() === from.toLowerCase());
    return hit ? [String(hit)] : [];
  }
  return [];
}

/**
 * One row per (surface, action): i18n area, what the loader must fetch ('needs') and the pure
 * builder. 'needs' flags: schema (describe objects), aligned (align compare rows),
 * source (failing test class source), coverage (worst-covered class + uncovered lines).
 */
export const WAVE1_ACTION_TABLE = Object.freeze({
  'logi.query-explorer': Object.freeze({
    nl_to_soql: { i18n: 'queryExplorer.nlToSoql', needs: { schema: true }, build: buildNlToSoqlContext },
    explain_query_error: { i18n: 'queryExplorer.explainError', needs: { schema: true }, build: buildQueryErrorContext },
    interpret_results: { i18n: 'queryExplorer.interpretResults', needs: {}, build: buildQueryResultsContext },
    explain_org_diff: { i18n: 'queryExplorer.explainDiff', needs: { aligned: true }, build: buildQueryDiffContext }
  }),
  'logi.anonymous-apex': Object.freeze({
    explain_apex_error: { i18n: 'anonymousApex.explainError', needs: {}, build: buildApexErrorContext },
    suggest_apex_fix: { i18n: 'anonymousApex.suggestFix', needs: {}, build: buildApexFixContext },
    draft_script: { i18n: 'anonymousApex.draftScript', needs: {}, build: buildApexDraftContext }
  }),
  'logi.deploy-status': Object.freeze({
    explain_deploy_failure: {
      i18n: 'deployStatus.explainFailure',
      needs: {},
      build: (st) => buildDeployContext(st, { requireFailure: true })
    },
    team_summary: { i18n: 'deployStatus.teamSummary', needs: {}, build: (st) => buildDeployContext(st) }
  }),
  'logi.apex-tests': Object.freeze({
    explain_test_failure: { i18n: 'apexTests.explainFailure', needs: { source: true }, build: buildTestFailureContext },
    group_failures: { i18n: 'apexTests.groupFailures', needs: {}, build: buildFailureGroupsContext },
    suggest_tests: { i18n: 'apexTests.suggestTests', needs: { coverage: true }, build: buildSuggestTestsContext }
  }),
  'logi.org-limits': Object.freeze({
    interpret_limits: { i18n: 'orgLimits.interpret', needs: {}, build: buildLimitsContext }
  }),
  'logi.environment-status': Object.freeze({
    explain_incident_impact: { i18n: 'environmentStatus.explainImpact', needs: {}, build: buildEnvironmentContext }
  }),
  'logi.debug-log': Object.freeze({
    triage_logs: { i18n: 'debugLog.triage', needs: {}, build: buildLogTriageContext }
  })
});

/** i18n key of the hint shown when an action has nothing to analyse yet. */
export function noContextHintKey(surfaceId, actionId) {
  const entry = WAVE1_ACTION_TABLE[surfaceId]?.[actionId];
  return entry ? 'logi.wave1.' + entry.i18n + '.noContext' : '';
}

/**
 * Builds the compact, structured context of one action from the state a panel exposes.
 * Throws Error('LOGI_NO_CONTEXT') (with .hintKey) when there is nothing to analyse yet.
 * @param {string} surfaceId
 * @param {string} actionId
 * @param {object} st panel state (see the *LogiState typedefs)
 */
export function buildWave1Context(surfaceId, actionId, st) {
  const entry = WAVE1_ACTION_TABLE[surfaceId]?.[actionId];
  if (!entry) throw new Error('LOGI_UNKNOWN_ACTION:' + surfaceId + '/' + actionId);
  try {
    return entry.build(st);
  } catch (error) {
    if (error?.message === NO_CONTEXT && !error.hintKey) error.hintKey = noContextHintKey(surfaceId, actionId);
    throw error;
  }
}
