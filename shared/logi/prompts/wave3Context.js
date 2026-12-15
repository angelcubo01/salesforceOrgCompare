/**
 * Pure helpers and context builders for the wave-3 Logi surfaces (Setup Audit Trail, metadata
 * dependencies, object describe, REST Explorer, Data import, Bulk API monitor, Event monitor,
 * Field history, Generate package.xml and the Apex / Lightning code editors).
 * Owned by the wave-3 workstream.
 *
 * Every builder takes PLAIN DATA (the object exported by each panel through its
 * `get*LogiState()` function) and returns a compact, structured context for the model. No DOM,
 * no chrome.*, no network: code/ui/logiSurfaces/wave3.js does the I/O and these functions do the
 * shaping, so they are unit-testable in node.
 *
 * Data classes (see shared/logi/logiContract.js):
 *  - metadata builders never return record values: no `rows` key, no cell text.
 *  - record-data builders keep ALL record values under the single key `rows`; everything else
 *    is an aggregate (counts, column statistics, grouped errors). The framework gates and masks
 *    `rows` (confirmedRecordData); the prompts tolerate its absence.
 */
import { maskLogiText } from '../logiContextBudget.js';
import { buildPackageXmlFromSelection } from '../../packageXmlBuilder.js';
import { parseCsv } from '../../dataWorkbenchCsv.js';
import { decodeHtmlEntities } from '../../htmlEntities.js';

export const LOGI_NO_CONTEXT = 'LOGI_NO_CONTEXT';

/**
 * @param {string} [hintKey] i18n key explaining what the user must do first (an extra property
 *   the framework shows instead of its generic "nothing to analyse" message).
 * @returns {Error}
 */
export function noContextError(hintKey) {
  const error = new Error(LOGI_NO_CONTEXT);
  if (hintKey) /** @type {any} */ (error).hintKey = hintKey;
  return error;
}

/** Stable surface ids used by the wave-3 tools (kept stable: remote flags and telemetry). */
export const WAVE3_SURFACE_IDS = Object.freeze({
  setupAuditTrail: 'logi.setup-audit-trail',
  dependencyExplorer: 'logi.dependency-explorer',
  objectDescribe: 'logi.object-describe',
  restExplorer: 'logi.rest-explorer',
  dataImport: 'logi.data-import',
  bulkMonitor: 'logi.bulk-monitor',
  eventMonitor: 'logi.event-monitor',
  fieldHistory: 'logi.field-history',
  packageXml: 'logi.package-xml',
  codeEdit: 'logi.code-edit',
  codeEditLightning: 'logi.code-edit-lightning'
});

/**
 * Data table of the wave-3 surfaces (ids, tool, panel, data class, actions and the header element
 * that receives the Logi slot). code/ui/logiSurfaces/wave3.js adds the DOM-bound functions.
 * `dataClass` is the highest sensitivity any action of the surface can send.
 */
export const WAVE3_SURFACES = Object.freeze([
  {
    id: WAVE3_SURFACE_IDS.setupAuditTrail,
    toolId: 'SetupAuditTrail',
    panelId: 'setupAuditTrailPanel',
    dataClass: 'metadata',
    actionIds: ['summarize_window', 'flag_risky_changes'],
    mount: '#setupAuditTrailPanel .setup-audit-head'
  },
  {
    id: WAVE3_SURFACE_IDS.dependencyExplorer,
    toolId: 'DependencyExplorer',
    panelId: 'dependencyExplorerPanel',
    dataClass: 'metadata',
    actionIds: ['impact_analysis'],
    mount: '#dependencyExplorerPanel .dep-explorer-head'
  },
  {
    id: WAVE3_SURFACE_IDS.objectDescribe,
    toolId: 'ObjectDescribe',
    panelId: 'objectDescribePanel',
    dataClass: 'metadata',
    actionIds: ['document_object', 'soql_from_schema'],
    mount: '#objectDescribePanel .org-limits-head'
  },
  {
    id: WAVE3_SURFACE_IDS.restExplorer,
    toolId: 'RestExplorer',
    panelId: 'restExplorerPanel',
    dataClass: 'metadata',
    actionIds: ['explain_response', 'suggest_request'],
    mount: '#restExplorerPanel .org-limits-head'
  },
  {
    id: WAVE3_SURFACE_IDS.dataImport,
    toolId: 'DataWorkbench',
    panelId: 'dataWorkbenchPanel',
    dataClass: 'record-data',
    actionIds: ['map_columns', 'explain_row_errors', 'data_quality'],
    mount: '#dataWorkbenchPanel .org-limits-head'
  },
  {
    id: WAVE3_SURFACE_IDS.bulkMonitor,
    toolId: 'BulkJobMonitor',
    panelId: 'bulkJobMonitorPanel',
    dataClass: 'record-data',
    actionIds: ['explain_failed_records'],
    mount: '#bulkJobMonitorPanel .org-limits-head'
  },
  {
    id: WAVE3_SURFACE_IDS.eventMonitor,
    toolId: 'EventMonitor',
    panelId: 'eventMonitorPanel',
    dataClass: 'record-data',
    actionIds: ['summarize_stream'],
    mount: '#eventMonitorPanel .org-limits-head'
  },
  {
    id: WAVE3_SURFACE_IDS.fieldHistory,
    toolId: 'FieldHistory',
    panelId: 'fieldHistoryPanel',
    dataClass: 'record-data',
    actionIds: ['record_story'],
    mount: '#fieldHistoryPanel .field-history-head'
  },
  {
    id: WAVE3_SURFACE_IDS.packageXml,
    toolId: 'GeneratePackageXml',
    panelId: 'generatePackageXmlPanel',
    dataClass: 'metadata',
    actionIds: ['build_manifest'],
    mount: '#generatePackageXmlPanel .generate-package-xml-head'
  },
  {
    id: WAVE3_SURFACE_IDS.codeEdit,
    toolId: 'QuickEdit',
    panelId: 'quickEditPanel',
    dataClass: 'metadata',
    actionIds: ['explain_compile_error', 'review_code', 'generate_test'],
    mount: '#quickEditPanel .quick-edit-panel-header'
  },
  {
    id: WAVE3_SURFACE_IDS.codeEditLightning,
    toolId: 'LightningQuickEdit',
    panelId: 'lightningQuickEditPanel',
    dataClass: 'metadata',
    actionIds: ['explain_compile_error', 'review_code', 'generate_test'],
    mount: '#lightningQuickEditPanel .quick-edit-panel-header'
  }
]);

export const WAVE3_LIMITS = Object.freeze({
  topCounts: 10,
  auditChanges: 150,
  auditRiskyFirst: 100,
  auditDisplayChars: 220,
  depItems: 60,
  depCategories: 25,
  describeFieldsDoc: 150,
  describeFieldsSoql: 120,
  describeChildRels: 60,
  describeRecordTypes: 30,
  describePicklistValues: 10,
  restDepth: 4,
  restKeys: 40,
  restTextChars: 500,
  restPathChars: 400,
  importFields: 200,
  importHeaders: 150,
  importHeaderChars: 80,
  importErrorRows: 25,
  importErrorGroups: 12,
  importScanRows: 5000,
  importExamples: 24,
  importColumns: 60,
  importValueChars: 100,
  importRowValues: 20,
  bulkRows: 25,
  bulkGroups: 12,
  bulkBatches: 20,
  bulkParseChars: 1_500_000,
  eventSample: 15,
  eventScan: 500,
  historyRows: 80,
  historyHead: 15,
  historyValueChars: 120,
  pkgTypeChunkChars: 3000,
  pkgMembersPerType: 60,
  pkgXmlChars: 6000,
  codeChars: 16_000,
  codeChunkChars: 1800,
  codeLineChars: 200,
  excerptRadius: 6,
  maxProblems: 8,
  maxOtherProblems: 10
});

const L = WAVE3_LIMITS;

/* ------------------------------------------------------------------------------- helpers */

const text = (value) => (value == null ? '' : String(value));
const array = (value) => (Array.isArray(value) ? value : []);

/** @param {unknown} value @param {number} max */
export function clip(value, max) {
  const s = text(value);
  return s.length > max ? `${s.slice(0, Math.max(0, max - 1))}…` : s;
}

/** Drops undefined / null / empty-string / empty-array entries (keeps 0 and false). */
export function compactObject(obj) {
  const out = {};
  for (const [key, value] of Object.entries(obj || {})) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value) && !value.length) continue;
    out[key] = value;
  }
  return out;
}

/** @param {Iterable<string>} values */
function tally(values) {
  const map = new Map();
  for (const key of values) {
    if (!key) continue;
    map.set(key, (map.get(key) || 0) + 1);
  }
  return map;
}

/** @param {Map<string, number>} map @param {number} n @param {string} keyName */
function topCounts(map, n, keyName) {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
    .slice(0, n)
    .map(([key, count]) => ({ [keyName]: key, count }));
}

/** First 19 chars of an ISO timestamp (second precision), or the raw text. */
function isoSecond(value) {
  const s = text(value);
  return s.length >= 19 ? s.slice(0, 19) : s;
}

function stripCodeFence(value) {
  const s = text(value);
  const match = /^\s*```[\w+-]*\r?\n([\s\S]*?)\r?\n?```\s*$/.exec(s);
  return match ? match[1] : s;
}

/**
 * Value the user can apply: an explicit payload wins, then the first `apply` next step, then the
 * first fenced block of a Markdown answer.
 * @param {any} result
 * @param {{ payload?: string, step?: { payload?: string } }} [hint]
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
    const match = /```[\w+-]*\r?\n([\s\S]*?)```/.exec(result.markdown);
    payload = match ? match[1] : '';
  }
  return stripCodeFence(payload).trim();
}

/* ------------------------------------------------------------------- Setup Audit Trail */

/**
 * @typedef {object} SetupAuditLogiState   (returned by getSetupAuditTrailLogiState())
 * @property {string} orgId
 * @property {number} totalLoaded
 * @property {Array<Record<string, any>>} rows   SetupAuditTrail rows AFTER the user filters.
 * @property {{ user?: string, userLabel?: string, section?: string, action?: string, text?: string }} [filters]
 */

const AUDIT_RISK_RE =
  /permission|profile|sharing|org-?wide|login ?ip|ip range|password|session|mfa|two-?factor|multi-?factor|connected app|oauth|remote site|named credential|trusted url|csp|cors|certificate|single sign|saml|auth\.? provider|freez|deactivat|activat|user (?:was )?created|delete|apex|trigger|flow|deploy|modify all|view all|admin|role/i;

/** @param {{ section?: string, action?: string, display?: string }} change */
export function isRiskyAuditChange(change) {
  return AUDIT_RISK_RE.test(`${text(change?.section)} ${text(change?.action)} ${text(change?.display)}`);
}

/**
 * summarize_window / flag_risky_changes (metadata): the filtered Setup changes plus aggregates.
 * @param {SetupAuditLogiState} st
 * @param {{ actionId?: string }} [opts]
 */
export function buildSetupAuditContext(st, opts = {}) {
  const rows = array(st?.rows);
  if (!rows.length) throw noContextError('logi.wave3.noContext.auditRows');
  const changes = rows
    .map((r) => ({
      at: isoSecond(r?.CreatedDate),
      user: text(r?.CreatedBy?.Name || r?.CreatedBy?.Username || r?.CreatedById),
      section: text(r?.Section),
      action: text(r?.Action),
      display: clip(r?.Display, L.auditDisplayChars)
    }))
    .sort((a, b) => b.at.localeCompare(a.at));
  const flagRisky = opts.actionId === 'flag_risky_changes';
  let selected;
  if (flagRisky) {
    const risky = changes.filter(isRiskyAuditChange).slice(0, L.auditRiskyFirst);
    const riskySet = new Set(risky);
    const fill = changes.filter((c) => !riskySet.has(c)).slice(0, Math.max(0, L.auditChanges - risky.length));
    selected = [...risky, ...fill].sort((a, b) => b.at.localeCompare(a.at));
  } else {
    selected = changes.slice(0, L.auditChanges);
  }
  const filters = compactObject({
    user: text(st?.filters?.userLabel || st?.filters?.user),
    section: text(st?.filters?.section),
    action: text(st?.filters?.action),
    text: text(st?.filters?.text)
  });
  return compactObject({
    window: { from: changes[changes.length - 1].at, to: changes[0].at },
    filters: Object.keys(filters).length ? filters : undefined,
    totalChanges: changes.length,
    shownChanges: selected.length,
    byUser: topCounts(tally(changes.map((c) => c.user)), L.topCounts, 'user'),
    bySection: topCounts(tally(changes.map((c) => c.section)), L.topCounts, 'section'),
    byAction: topCounts(tally(changes.map((c) => c.action)), L.topCounts, 'action'),
    changes: selected.map((c) => compactObject({ ...c, riskKeyword: flagRisky && isRiskyAuditChange(c) ? true : undefined }))
  });
}

/* ------------------------------------------------------------------- Metadata dependencies */

/**
 * @typedef {object} DependencyLogiState   (returned by getDependencyExplorerLogiState())
 * @property {string} orgId
 * @property {string} [rightOrgId]
 * @property {{ id: string, name: string, displayName?: string, type: string, seedTypeId?: string }} component
 * @property {{ transitive: boolean, includeReferencedBy: boolean }} options
 * @property {{ categories?: any[], edges?: Array<{ from: string, to: string }>, truncated?: boolean, totalCount?: number }} left
 * @property {object | null} [right]
 * @property {any[] | null} [compared]
 */

/** @param {DependencyLogiState} st */
export function buildDependencyContext(st) {
  const left = st?.left;
  if (!left || !st?.component) throw noContextError('logi.wave3.noContext.dependency');
  const seedId = text(st.component.id);
  const edges = array(left.edges);
  const outIds = new Set(edges.filter((e) => text(e?.from) === seedId).map((e) => text(e?.to)));
  const inIds = new Set(edges.filter((e) => text(e?.to) === seedId).map((e) => text(e?.from)));

  const dependsOn = [];
  const usedBy = [];
  const indirect = new Map();
  for (const category of array(left.categories)) {
    for (const item of array(category?.items)) {
      const id = text(item?.id);
      const entry = compactObject({
        type: text(item?.type || category?.type),
        name: text(item?.displayName || item?.name)
      });
      const isOut = outIds.has(id);
      const isIn = inIds.has(id);
      if (isIn) usedBy.push(entry);
      if (isOut || (!isIn && !edges.length)) dependsOn.push(entry);
      if (!isIn && !isOut && edges.length) indirect.set(entry.type, (indirect.get(entry.type) || 0) + 1);
    }
  }
  const categories = array(left.categories)
    .map((c) => ({ label: text(c?.label || c?.type), count: Number(c?.count) || array(c?.items).length }))
    .sort((a, b) => b.count - a.count)
    .slice(0, L.depCategories);

  let compare;
  const compared = array(st.compared);
  if (st.right && compared.length) {
    const differences = compared
      .filter((c) => c?.hasDiff)
      .slice(0, L.depCategories)
      .map((c) => ({
        label: text(c.label),
        leftCount: Number(c.leftCount) || 0,
        rightCount: Number(c.rightCount) || 0,
        onlyLeft: array(c.rows).filter((r) => r?.status === 'leftOnly').slice(0, 15).map((r) => text(r.name)),
        onlyRight: array(c.rows).filter((r) => r?.status === 'rightOnly').slice(0, 15).map((r) => text(r.name))
      }));
    compare = { differentCategories: differences.length, differences };
  }

  return compactObject({
    component: compactObject({
      name: text(st.component.displayName || st.component.name),
      type: text(st.component.type),
      seedType: text(st.component.seedTypeId)
    }),
    options: {
      transitive: !!st.options?.transitive,
      includeReferencedBy: !!st.options?.includeReferencedBy
    },
    truncated: left.truncated ? true : undefined,
    totals: {
      components: Number(left.totalCount) || 0,
      dependsOnDirect: dependsOn.length,
      usedByDirect: usedBy.length,
      indirect: [...indirect.values()].reduce((a, b) => a + b, 0)
    },
    dependsOn: dependsOn.slice(0, L.depItems),
    usedBy: usedBy.slice(0, L.depItems),
    indirectByType: indirect.size ? Object.fromEntries(indirect) : undefined,
    categories,
    compare
  });
}

/* --------------------------------------------------------------------------- Object describe */

/**
 * @typedef {object} ObjectDescribeLogiState   (returned by getObjectDescribeLogiState())
 * @property {string} orgId
 * @property {string} objectApiName
 * @property {Record<string, any> | null} describe   REST describeSObject result.
 */

function fieldPriority(f) {
  if (f?.name === 'Id' || f?.nameField) return 0;
  if (f?.custom) return 1;
  if (f?.nillable === false && f?.defaultedOnCreate !== true) return 2;
  if (f?.type === 'reference') return 3;
  return 4;
}

function describeField(f, mode) {
  const caps = `${f?.filterable ? 'f' : ''}${f?.groupable ? 'g' : ''}${f?.sortable ? 's' : ''}`;
  const activeValues = array(f?.picklistValues).filter((v) => v?.active !== false).map((v) => text(v?.value));
  return compactObject({
    name: text(f?.name),
    label: text(f?.label) !== text(f?.name) ? text(f?.label) : undefined,
    type: text(f?.type),
    length: Number(f?.length) > 0 && /string|textarea|url|email|phone/i.test(text(f?.type)) ? Number(f.length) : undefined,
    custom: f?.custom ? true : undefined,
    required: f?.createable !== false && f?.nillable === false && f?.defaultedOnCreate !== true && f?.name !== 'Id' ? true : undefined,
    referenceTo: array(f?.referenceTo).slice(0, 3).map(text),
    relationshipName: text(f?.relationshipName),
    externalId: f?.externalId ? true : undefined,
    unique: f?.unique ? true : undefined,
    calculated: f?.calculated ? true : undefined,
    formula: mode === 'doc' && f?.calculatedFormula ? clip(f.calculatedFormula, 200) : undefined,
    help: mode === 'doc' && f?.inlineHelpText ? clip(f.inlineHelpText, 160) : undefined,
    picklistValues: mode === 'doc' ? activeValues.slice(0, L.describePicklistValues) : undefined,
    picklistValueCount: mode === 'doc' && activeValues.length > L.describePicklistValues ? activeValues.length : undefined,
    caps: mode === 'soql' ? caps : undefined
  });
}

function buildDescribeContext(st, mode) {
  const describe = st?.describe;
  if (!describe || !describe.name) throw noContextError('logi.wave3.noContext.objectDescribe');
  const cap = mode === 'soql' ? L.describeFieldsSoql : L.describeFieldsDoc;
  const allFields = array(describe.fields);
  const ordered = allFields
    .map((f, index) => ({ f, index }))
    .sort((a, b) => fieldPriority(a.f) - fieldPriority(b.f) || a.index - b.index)
    .slice(0, cap)
    .sort((a, b) => a.index - b.index)
    .map((x) => x.f);
  const childRels = array(describe.childRelationships).filter((r) => r?.relationshipName);
  const recordTypes = array(describe.recordTypeInfos);
  return compactObject({
    object: compactObject({
      name: text(describe.name),
      label: text(describe.label),
      keyPrefix: text(describe.keyPrefix),
      custom: !!describe.custom,
      queryable: !!describe.queryable,
      createable: !!describe.createable,
      updateable: !!describe.updateable,
      deletable: !!describe.deletable,
      fieldCount: allFields.length,
      childRelationshipCount: childRels.length,
      recordTypeCount: recordTypes.length
    }),
    shownFields: ordered.length,
    fields: ordered.map((f) => describeField(f, mode)),
    childRelationships: childRels.slice(0, L.describeChildRels).map((r) =>
      compactObject({ relationshipName: text(r.relationshipName), childSObject: text(r.childSObject), field: text(r.field) })
    ),
    recordTypes:
      mode === 'doc'
        ? recordTypes.slice(0, L.describeRecordTypes).map((r) =>
            compactObject({ name: text(r?.name), active: !!r?.active, master: r?.master ? true : undefined, default: r?.defaultRecordTypeMapping ? true : undefined })
          )
        : undefined,
    capsLegend: mode === 'soql' ? 'f=filterable g=groupable s=sortable' : undefined
  });
}

/** document_object (metadata). @param {ObjectDescribeLogiState} st */
export function buildObjectDocContext(st) {
  return buildDescribeContext(st, 'doc');
}

/** soql_from_schema (metadata). @param {ObjectDescribeLogiState} st */
export function buildObjectSoqlContext(st) {
  return buildDescribeContext(st, 'soql');
}

/** SOQL ready for the editor: no fence, no trailing semicolon. */
export function cleanSoqlPayload(payload) {
  return stripCodeFence(payload).trim().replace(/;\s*$/, '').trim();
}

/* ------------------------------------------------------------------------------ REST Explorer */

/**
 * @typedef {object} RestExplorerLogiState   (returned by getRestExplorerLogiState())
 * @property {string} orgId
 * @property {string} [apiVersion]
 * @property {{ method: string, uri: string, headers: string, body: string }} form  What the form holds now.
 * @property {{ request: { method: string, uri: string, headers?: Record<string, string>, body?: string },
 *   ok: boolean, status?: number, statusText?: string, text?: string, json?: unknown,
 *   headers?: Record<string, string>, error?: string } | null} lastExchange
 */

const SENSITIVE_NAME_RE = /authorization|cookie|token|secret|session|password|api[-_]?key|^sid$|^x-csrf/i;
const SAFE_RESPONSE_HEADERS = new Set(['content-type', 'sforce-limit-info', 'retry-after', 'content-length']);
const SAFE_VALUE_KEYS = new Set([
  'errorCode', 'message', 'statusCode', 'error', 'error_description', 'type', 'version', 'nextRecordsUrl', 'status'
]);
const DESCRIBE_PARENT_KEYS = new Set(['fields', 'childRelationships', 'recordTypeInfos', 'sobjects']);
const RESPONSE_SUMMARY_KEYS = new Set(['totalSize', 'done', 'success']);

/** @param {string} soql */
export function redactSoqlLiterals(soql) {
  return text(soql).replace(/'(?:[^'\\]|\\.)*'/g, "'?'");
}

/** Path and query of a REST URI with credentials and SOQL literals removed. */
export function redactRestPath(uri) {
  let raw = text(uri).trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) {
    try {
      const u = new URL(raw);
      raw = `${u.pathname}${u.search}`;
    } catch {
      /* keep raw */
    }
  }
  const qIndex = raw.indexOf('?');
  if (qIndex < 0) return clip(raw, L.restPathChars);
  const base = raw.slice(0, qIndex);
  const params = raw
    .slice(qIndex + 1)
    .split('&')
    .filter(Boolean)
    .map((pair) => {
      const eq = pair.indexOf('=');
      const key = eq < 0 ? pair : pair.slice(0, eq);
      const value = eq < 0 ? '' : pair.slice(eq + 1);
      if (SENSITIVE_NAME_RE.test(key)) return `${key}=[REDACTED]`;
      if (/^(q|query)$/i.test(key)) {
        let decoded = value;
        try {
          decoded = decodeURIComponent(value.replace(/\+/g, ' '));
        } catch {
          /* keep encoded */
        }
        return `${key}=${redactSoqlLiterals(decoded)}`;
      }
      return `${key}=${clip(value, 80)}`;
    });
  return clip(`${base}?${params.join('&')}`, L.restPathChars);
}

/** Names of request headers, without anything that carries credentials. */
export function safeHeaderNames(headers) {
  let obj = headers;
  if (typeof headers === 'string') {
    try {
      obj = JSON.parse(headers);
    } catch {
      obj = {};
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return [];
  return Object.keys(obj).filter((name) => !SENSITIVE_NAME_RE.test(name)).slice(0, 20);
}

/** Response headers kept for the model: an allow-list, never credentials. */
export function safeResponseHeaders(headers) {
  const out = {};
  for (const [name, value] of Object.entries(headers && typeof headers === 'object' ? headers : {})) {
    const key = name.toLowerCase();
    if (!SAFE_RESPONSE_HEADERS.has(key) || SENSITIVE_NAME_RE.test(key)) continue;
    out[key] = clip(value, 200);
  }
  return out;
}

/**
 * Structure of a JSON value. With `values: false` (request bodies) no value is ever kept; with
 * `values: true` (responses) keeps known response summaries and metadata labels. Salesforce
 * records (objects with `attributes.type`) are reduced to their field names.
 * @param {unknown} value
 * @param {{ values?: boolean }} [opts]
 */
export function shapeOf(value, opts = {}, depth = 0, parentKey = '') {
  const keepValues = opts.values === true;
  if (value === null || value === undefined) return 'null';
  if (Array.isArray(value)) {
    return compactObject({
      _array: value.length,
      _item: value.length ? (depth >= L.restDepth ? '…' : shapeOf(value[0], opts, depth + 1, parentKey)) : undefined
    });
  }
  const kind = typeof value;
  if (kind === 'string') return 'string';
  if (kind === 'number' || kind === 'boolean') return keepValues && depth === 1 && RESPONSE_SUMMARY_KEYS.has(parentKey) ? value : kind;
  if (kind !== 'object') return kind;
  const obj = /** @type {Record<string, unknown>} */ (value);
  const attributes = /** @type {any} */ (obj).attributes;
  if (attributes && typeof attributes === 'object' && typeof attributes.type === 'string') {
    return { _record: attributes.type, _fields: Object.keys(obj).filter((k) => k !== 'attributes').slice(0, 30) };
  }
  if (depth >= L.restDepth) return '{…}';
  const out = {};
  for (const [key, child] of Object.entries(obj).slice(0, L.restKeys)) {
    if (SENSITIVE_NAME_RE.test(key)) {
      out[key] = '[REDACTED]';
    } else if (
      keepValues &&
      typeof child === 'string' &&
      (SAFE_VALUE_KEYS.has(key) || (DESCRIBE_PARENT_KEYS.has(parentKey) && (key === 'name' || key === 'label')))
    ) {
      out[key] = clip(child, 160);
    } else {
      out[key] = shapeOf(child, opts, depth + 1, key);
    }
  }
  return out;
}

/** Salesforce error entries of a REST response (array of {errorCode,message} or OAuth style). */
export function extractRestErrors(json, bodyText, status) {
  const errors = [];
  const push = (e) => {
    if (!e || typeof e !== 'object') return;
    const entry = compactObject({
      errorCode: clip(e.errorCode || e.error, 80),
      message: clip(e.message || e.error_description, 400),
      fields: array(e.fields).slice(0, 10).map(text)
    });
    if (Object.keys(entry).length) errors.push(entry);
  };
  if (Array.isArray(json)) json.slice(0, 5).forEach(push);
  else if (json && typeof json === 'object') push(json);
  if (!errors.length && Number(status) >= 400 && text(bodyText).trim()) {
    const plain = text(bodyText).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    if (plain) errors.push({ message: clip(plain, L.restTextChars) });
  }
  return errors;
}

/** @param {RestExplorerLogiState} st */
export function buildRestExplainContext(st) {
  const ex = st?.lastExchange;
  if (!ex || (ex.status == null && !ex.error)) throw noContextError('logi.wave3.noContext.restResponse');
  const request = ex.request || {};
  const status = Number(ex.status) || 0;
  const contentType = text(ex.headers?.['content-type'] || ex.headers?.['Content-Type']);
  let bodyJson = ex.json;
  if (bodyJson === undefined && text(ex.text).trim().startsWith('{')) {
    try {
      bodyJson = JSON.parse(ex.text);
    } catch {
      bodyJson = undefined;
    }
  }
  const errors = extractRestErrors(bodyJson, ex.text, status);
  let bodyBase = {};
  if (request.body) {
    let parsed = null;
    try {
      parsed = JSON.parse(text(request.body));
    } catch {
      parsed = null;
    }
    bodyBase = parsed !== null ? { bodyShape: shapeOf(parsed, { values: false }) } : { bodyChars: text(request.body).length };
  }
  return compactObject({
    apiVersion: text(st?.apiVersion),
    request: compactObject({
      method: text(request.method).toUpperCase(),
      path: redactRestPath(request.uri),
      headerNames: safeHeaderNames(request.headers),
      ...bodyBase
    }),
    response: compactObject({
      status: status || undefined,
      statusText: text(ex.statusText),
      ok: status ? status < 400 : false,
      contentType,
      headers: safeResponseHeaders(ex.headers),
      requestError: clip(ex.error, 300),
      errors,
      bodyShape: bodyJson !== undefined && bodyJson !== null ? shapeOf(bodyJson, { values: true }) : undefined,
      bodyChars: text(ex.text).length || undefined
    })
  });
}

/** @param {RestExplorerLogiState} st */
export function buildRestSuggestContext(st) {
  const form = st?.form || {};
  const ex = st?.lastExchange;
  const uri = text(form.uri).trim();
  if (!uri && !ex) throw noContextError('logi.wave3.noContext.restRequest');
  let bodyBase = {};
  if (text(form.body).trim()) {
    let parsed = null;
    try {
      parsed = JSON.parse(text(form.body));
    } catch {
      parsed = null;
    }
    bodyBase = parsed !== null ? { bodyShape: shapeOf(parsed, { values: false }) } : { bodyChars: text(form.body).length };
  }
  const last = ex
    ? compactObject({
        status: Number(ex.status) || undefined,
        sameRequest: text(ex.request?.uri).trim() === uri && text(ex.request?.method).toUpperCase() === text(form.method).toUpperCase() ? true : undefined,
        errors: extractRestErrors(ex.json, ex.text, ex.status).slice(0, 3),
        requestError: clip(ex.error, 300)
      })
    : undefined;
  return compactObject({
    apiVersion: text(st?.apiVersion),
    current: compactObject({
      method: text(form.method || 'GET').toUpperCase(),
      path: redactRestPath(uri),
      headerNames: safeHeaderNames(form.headers),
      ...bodyBase
    }),
    lastResponse: last && Object.keys(last).length ? last : undefined
  });
}

/**
 * Normalises a `suggest_request` apply payload. Only a form fill: nothing is ever sent.
 * @param {string} payload JSON string {"method","uri","body"}
 * @returns {{ method: string, uri: string, body: string } | null}
 */
export function parseRequestSuggestion(payload) {
  let parsed;
  try {
    parsed = JSON.parse(stripCodeFence(payload).trim());
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const method = text(parsed.method || 'GET').trim().toUpperCase();
  if (!['GET', 'POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) return null;
  let uri = text(parsed.uri || parsed.path || parsed.url).trim();
  if (/^https?:\/\//i.test(uri)) {
    try {
      const u = new URL(uri);
      uri = `${u.pathname}${u.search}`;
    } catch {
      return null;
    }
  }
  if (!uri.startsWith('/') || /[\r\n]/.test(uri)) return null;
  let body = '';
  if (parsed.body !== undefined && parsed.body !== null) {
    body = typeof parsed.body === 'string' ? parsed.body : JSON.stringify(parsed.body, null, 2);
  }
  return { method, uri: clip(uri, 2000), body: body.slice(0, 20_000) };
}

/* ------------------------------------------------------------------------------ Data import */

/**
 * @typedef {object} DataImportLogiState   (returned by getDataImportLogiState())
 * @property {string} orgId
 * @property {string} objectApiName
 * @property {string} operation
 * @property {string[]} headers
 * @property {string[][]} rows                 All parsed file rows (record data).
 * @property {number} rowCount
 * @property {Record<string, string>} columnMap  header -> field API name or '_' (current mapping).
 * @property {Array<Record<string, any>>} fields Describe fields the operation can write.
 * @property {Array<{ status: string, detail?: string } | null>} rowStatuses  Aligned with `rows`.
 */

const isRequiredImportField = (f) =>
  f?.createable !== false && f?.nillable === false && f?.defaultedOnCreate !== true && f?.name !== 'Id';

function compactImportField(f) {
  return compactObject({
    name: text(f?.name),
    label: text(f?.label) !== text(f?.name) ? text(f?.label) : undefined,
    type: text(f?.type),
    length: Number(f?.length) > 0 && /string|textarea|url|email|phone/i.test(text(f?.type)) ? Number(f.length) : undefined,
    required: isRequiredImportField(f) ? true : undefined,
    referenceTo: array(f?.referenceTo).slice(0, 3).map(text),
    externalId: f?.externalId ? true : undefined,
    unique: f?.unique ? true : undefined,
    picklist: array(f?.picklistValues).length ? true : undefined
  });
}

/** Header names safe to send: clipped and masked in case the first data row was read as headers. */
function safeHeader(header) {
  return clip(maskLogiText(text(header).trim()), L.importHeaderChars);
}

/**
 * map_columns (metadata): ONLY the file headers and the target fields. No row values.
 * @param {DataImportLogiState} st
 */
export function buildMapColumnsContext(st) {
  const headers = array(st?.headers).map(safeHeader).filter(Boolean);
  if (!headers.length) throw noContextError('logi.wave3.noContext.importFile');
  const fields = array(st?.fields);
  if (!fields.length) throw noContextError('logi.wave3.noContext.importObject');
  const currentMapping = {};
  for (const [header, field] of Object.entries(st?.columnMap && typeof st.columnMap === 'object' ? st.columnMap : {})) {
    const value = text(field).trim();
    if (value) currentMapping[safeHeader(header)] = clip(value, 80);
  }
  const mappedFields = new Set(Object.values(currentMapping));
  const shown = fields.slice(0, L.importFields);
  return compactObject({
    objectApiName: text(st?.objectApiName),
    operation: text(st?.operation),
    csvHeaders: headers.slice(0, L.importHeaders),
    totalHeaders: headers.length > L.importHeaders ? headers.length : undefined,
    currentMapping: Object.keys(currentMapping).length ? currentMapping : undefined,
    targetFields: shown.map(compactImportField),
    totalTargetFields: fields.length > shown.length ? fields.length : undefined,
    requiredWithoutColumn: fields.filter((f) => isRequiredImportField(f) && !mappedFields.has(text(f?.name))).map((f) => text(f.name)).slice(0, 30)
  });
}

/**
 * Parses and validates the `map_columns` apply payload.
 * @param {string} payload JSON object header -> field API name or "_"
 * @param {string[]} headers File headers (only these may be mapped)
 * @param {string[]} fieldNames Field API names the operation can write
 * @returns {{ mapping: Record<string, string>, ignored: string[] } | null}
 */
export function parseMappingPayload(payload, headers, fieldNames) {
  let parsed;
  try {
    parsed = JSON.parse(stripCodeFence(payload).trim());
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const headerSet = new Set(array(headers).map(text));
  const byLower = new Map(array(fieldNames).map((n) => [text(n).toLowerCase(), text(n)]));
  const used = new Set();
  const mapping = {};
  const ignored = [];
  for (const [header, value] of Object.entries(parsed)) {
    const field = text(value).trim();
    if (!headerSet.has(header)) {
      ignored.push(header);
      continue;
    }
    if (field === '_') {
      mapping[header] = '_';
      continue;
    }
    const canonical = byLower.get(field.toLowerCase());
    if (!canonical || used.has(canonical)) {
      ignored.push(header);
      continue;
    }
    used.add(canonical);
    mapping[header] = canonical;
  }
  return { mapping, ignored };
}

const ID_RE = /^[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?$/;
const NUMBER_RE = /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)(?:[eE][+-]?\d+)?$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/;
const BOOLEAN_RE = /^(?:true|false|1|0|yes|no|y|n|t|f)$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * First problem of one cell for its field, or null. Pure; the value itself never leaves this module
 * except as an example row (record-data, gated by the framework).
 */
export function detectImportValueIssue(raw, field) {
  const value = text(raw);
  const trimmed = value.trim();
  if (!trimmed) return null;
  const type = text(field?.type).toLowerCase();
  if (value !== trimmed && /\s/.test(value[0] + value[value.length - 1])) {
    // reported separately below; keep going to find a harder error first
  }
  if (['int', 'double', 'currency', 'percent', 'long'].includes(type) && !NUMBER_RE.test(trimmed)) return 'not_number';
  if (type === 'date' && !DATE_RE.test(trimmed)) return 'bad_date';
  if (type === 'datetime' && !DATETIME_RE.test(trimmed)) return 'bad_datetime';
  if (type === 'boolean' && !BOOLEAN_RE.test(trimmed)) return 'bad_boolean';
  if (type === 'email' && !EMAIL_RE.test(trimmed)) return 'bad_email';
  if (type === 'id' || (type === 'reference' && !field?.externalId)) {
    if (!ID_RE.test(trimmed)) return 'not_id';
  }
  const length = Number(field?.length);
  if (length > 0 && /string|textarea|url|email|phone/.test(type) && trimmed.length > length) return 'too_long';
  const picklist = array(field?.picklistValues).filter((v) => v?.active !== false);
  if ((type === 'picklist' || type === 'multipicklist') && picklist.length) {
    const allowed = new Set(picklist.flatMap((v) => [text(v.value).toLowerCase(), text(v.label).toLowerCase()]));
    const parts = type === 'multipicklist' ? trimmed.split(';') : [trimmed];
    if (parts.some((p) => !allowed.has(p.trim().toLowerCase()))) return 'not_in_picklist';
  }
  if (value !== trimmed) return 'stray_whitespace';
  return null;
}

/**
 * data_quality (record-data): column profile computed locally over the file. Counts and issue
 * kinds are aggregates; the few example values live under `rows` (confirmed record data only).
 * @param {DataImportLogiState} st
 */
export function buildImportQualityContext(st) {
  const headers = array(st?.headers).map(text);
  const rows = array(st?.rows);
  if (!headers.length || !rows.length) throw noContextError('logi.wave3.noContext.importFile');
  const columnMap = st?.columnMap && typeof st.columnMap === 'object' ? st.columnMap : {};
  const fields = array(st?.fields);
  const fieldByName = new Map(fields.map((f) => [text(f?.name), f]));
  const operation = text(st?.operation).toLowerCase();
  const scanRows = rows.slice(0, L.importScanRows);
  const mapped = headers
    .map((header, index) => ({ header, index, fieldName: text(columnMap[header]).trim() }))
    .filter((c) => c.fieldName && c.fieldName !== '_' && fieldByName.has(c.fieldName));
  if (!mapped.length) throw noContextError('logi.wave3.noContext.importMapping');

  const examples = [];
  const columns = mapped.map(({ header, index, fieldName }) => {
    const field = fieldByName.get(fieldName);
    const issues = {};
    const distinct = new Set();
    let nonEmpty = 0;
    let maxLength = 0;
    const duplicateKey = field?.unique || field?.externalId || fieldName === 'Id';
    let duplicates = 0;
    const required = isRequiredImportField(field) && ['insert', 'upsert'].includes(operation || 'insert');
    const addIssue = (kind, rowIdx, value) => {
      issues[kind] = (issues[kind] || 0) + 1;
      if (examples.length < L.importExamples && issues[kind] <= 2) {
        examples.push({ row: rowIdx + 1, header: safeHeader(header), field: fieldName, issue: kind, value: clip(value, L.importValueChars) });
      }
    };
    scanRows.forEach((row, rowIdx) => {
      const raw = text(array(row)[index]);
      const trimmed = raw.trim();
      if (!trimmed) {
        if (required) addIssue('required_empty', rowIdx, '');
        return;
      }
      nonEmpty += 1;
      maxLength = Math.max(maxLength, trimmed.length);
      if (duplicateKey) {
        if (distinct.has(trimmed)) duplicates += 1;
        else distinct.add(trimmed);
      } else if (distinct.size < 5000) {
        distinct.add(trimmed);
      }
      const issue = detectImportValueIssue(raw, field);
      if (issue) addIssue(issue, rowIdx, raw);
    });
    if (duplicates) issues.duplicate_key = duplicates;
    return compactObject({
      header: safeHeader(header),
      field: fieldName,
      type: text(field?.type),
      required: required ? true : undefined,
      nonEmpty,
      empty: scanRows.length - nonEmpty,
      distinct: distinct.size,
      maxLength,
      issues: Object.keys(issues).length ? issues : undefined
    });
  });
  const ordered = [...columns]
    .sort((a, b) => (b.issues ? Object.keys(b.issues).length : 0) - (a.issues ? Object.keys(a.issues).length : 0))
    .slice(0, L.importColumns);
  const mappedFieldNames = new Set(mapped.map((c) => c.fieldName));
  return compactObject({
    objectApiName: text(st?.objectApiName),
    operation,
    totalRows: rows.length,
    scannedRows: scanRows.length,
    columns: ordered,
    unmappedHeaders: headers
      .filter((h) => !mapped.some((c) => c.header === h))
      .slice(0, 30)
      .map(safeHeader),
    unmappedRequiredFields: fields
      .filter((f) => isRequiredImportField(f) && !mappedFieldNames.has(text(f?.name)))
      .map((f) => text(f.name))
      .slice(0, 30),
    rows: examples
  });
}

/** Replaces Salesforce ids and long digit runs so equal errors fall into the same group. */
export function normalizeErrorMessage(message) {
  return text(message)
    .replace(/\b[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?\b/g, (m) => (/\d/.test(m) && /[a-zA-Z]/.test(m) ? '<id>' : m))
    .replace(/\d{6,}/g, '<n>')
    .replace(/\s+/g, ' ')
    .trim();
}

/** `REQUIRED_FIELD_MISSING:Required fields are missing: [Name]:Name --` -> code + message. */
export function splitSalesforceError(message) {
  const raw = text(message).trim();
  const match = /^([A-Z][A-Z0-9_]{3,}):(.*)$/s.exec(raw);
  if (match) return { code: match[1], message: match[2].replace(/:--\s*$/, '').trim() };
  const inline = /\b([A-Z][A-Z0-9_]{5,})\b/.exec(raw);
  return { code: inline ? inline[1] : '', message: raw };
}

/** @param {Map<string, { code: string, message: string, count: number, rowNumbers: number[] }>} groups */
function groupList(groups, max) {
  return [...groups.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, max)
    .map((g) => compactObject({ code: g.code, message: clip(g.message, 300), count: g.count, rowNumbers: g.rowNumbers }));
}

/**
 * explain_row_errors (record-data): errors grouped by message plus a sample of failed rows.
 * @param {DataImportLogiState} st
 */
export function buildImportErrorsContext(st) {
  const statuses = array(st?.rowStatuses);
  const rows = array(st?.rows);
  const headers = array(st?.headers).map(text);
  const failed = [];
  let succeeded = 0;
  statuses.forEach((status, idx) => {
    if (!status) return;
    if (/^failed$/i.test(text(status.status))) failed.push({ idx, detail: text(status.detail) });
    else if (/^succeeded$/i.test(text(status.status))) succeeded += 1;
  });
  if (!failed.length) throw noContextError('logi.wave3.noContext.importErrors');
  const columnMap = st?.columnMap && typeof st.columnMap === 'object' ? st.columnMap : {};
  const groups = new Map();
  for (const f of failed) {
    const { code, message } = splitSalesforceError(f.detail);
    const key = `${code}|${normalizeErrorMessage(message)}`;
    const group = groups.get(key) || { code, message, count: 0, rowNumbers: [] };
    group.count += 1;
    if (group.rowNumbers.length < 8) group.rowNumbers.push(f.idx + 1);
    groups.set(key, group);
  }
  const sample = failed.slice(0, L.importErrorRows).map((f) => {
    const values = {};
    headers.forEach((header, i) => {
      const field = text(columnMap[header]).trim();
      if (field === '_' || Object.keys(values).length >= L.importRowValues) return;
      const value = text(array(rows[f.idx])[i]);
      if (value) values[field || safeHeader(header)] = clip(value, L.importValueChars);
    });
    return { row: f.idx + 1, error: clip(f.detail, 300), values };
  });
  return compactObject({
    objectApiName: text(st?.objectApiName),
    operation: text(st?.operation),
    totalRows: rows.length || undefined,
    succeeded,
    failed: failed.length,
    errorGroups: groupList(groups, L.importErrorGroups),
    rows: sample
  });
}

/* ------------------------------------------------------------------------------ Bulk monitor */

/**
 * @typedef {object} BulkMonitorLogiState   (returned by getBulkJobMonitorLogiState())
 * @property {string} orgId
 * @property {string} jobId
 * @property {string} bulkApiKind
 * @property {string} apiVersion
 * @property {Record<string, any> | null} job
 * @property {Array<Record<string, any>>} batches
 */

/** Pure helper: which batches carry failed rows and must be downloaded. */
export function pickFailedResultBatches(bulkApiKind, batches, max = 5) {
  const list = array(batches);
  if (bulkApiKind === 'bulk2-ingest') return list.filter((b) => text(b?.id) === 'failedResults').slice(0, 1);
  if (bulkApiKind === 'bulk2-query') return [];
  return list.filter((b) => Number(b?.numberRecordsFailed) > 0 || text(b?.state) === 'Failed').slice(0, max);
}

/**
 * explain_failed_records (record-data).
 * @param {BulkMonitorLogiState & { failedResults?: Array<{ batchId?: string, text: string }> }} st
 */
export function buildBulkFailedContext(st) {
  const job = st?.job;
  if (!job) throw noContextError('logi.wave3.noContext.bulkJob');
  const results = array(st?.failedResults);
  const failedRows = [];
  for (const result of results) {
    const raw = text(result?.text);
    if (!raw.trim()) continue;
    const source = raw.length > L.bulkParseChars ? raw.slice(0, raw.lastIndexOf('\n', L.bulkParseChars) || L.bulkParseChars) : raw;
    const csv = parseCsv(source);
    const errorIdx = csv.headers.findIndex((h) => /^(sf__error|error)$/i.test(h));
    const successIdx = csv.headers.findIndex((h) => /^success$/i.test(h));
    csv.rows.forEach((row, i) => {
      if (successIdx >= 0 && /^true$/i.test(text(row[successIdx]).trim())) return;
      const error = errorIdx >= 0 ? text(row[errorIdx]) : '';
      if (errorIdx < 0 && successIdx < 0 && !row.some((c) => text(c).trim())) return;
      const values = {};
      csv.headers.forEach((h, c) => {
        if (/^sf__/i.test(h) || /^(error|success|created)$/i.test(h) || c === errorIdx) return;
        const value = text(row[c]);
        if (value && Object.keys(values).length < L.importRowValues) values[clip(h, 60)] = clip(value, L.importValueChars);
      });
      failedRows.push({ batch: text(result?.batchId), row: i + 1, error, values });
    });
  }
  const reportedFailed = Number(job.numberRecordsFailed) || 0;
  const jobBroken = /^(failed|aborted)$/i.test(text(job.state));
  if (!failedRows.length && !reportedFailed && !jobBroken) throw noContextError('logi.wave3.noContext.bulkNoFailures');
  const groups = new Map();
  for (const f of failedRows) {
    const { code, message } = splitSalesforceError(f.error || 'Unknown error');
    const key = `${code}|${normalizeErrorMessage(message)}`;
    const group = groups.get(key) || { code, message, count: 0, rowNumbers: [] };
    group.count += 1;
    if (group.rowNumbers.length < 8) group.rowNumbers.push(f.row);
    groups.set(key, group);
  }
  return compactObject({
    job: compactObject({
      id: text(job.id),
      state: text(job.state),
      operation: text(job.operation),
      object: text(job.object),
      jobType: text(job.jobType),
      api: text(st?.bulkApiKind),
      recordsProcessed: Number(job.numberRecordsProcessed) || 0,
      recordsFailed: reportedFailed,
      totalProcessingTimeMs: Number(job.totalProcessingTime) || undefined
    }),
    batches: array(st?.batches).slice(0, L.bulkBatches).map((b) =>
      compactObject({
        id: text(b?.resultKind || b?.id),
        state: text(b?.state),
        processed: Number(b?.numberRecordsProcessed) || 0,
        failed: Number(b?.numberRecordsFailed) || 0
      })
    ),
    failedRecordsParsed: failedRows.length,
    errorGroups: groupList(groups, L.bulkGroups),
    rows: failedRows.slice(0, L.bulkRows).map((f) => compactObject({ batch: f.batch, row: f.row, error: clip(f.error, 300), values: f.values }))
  });
}

/* ----------------------------------------------------------------------------- Event monitor */

/**
 * @typedef {object} EventMonitorLogiState   (returned by getEventMonitorLogiState())
 * @property {string} orgId
 * @property {string} channelType
 * @property {string} channel
 * @property {boolean} listening
 * @property {Array<{ receivedAt: number, channel?: string, data?: any, replayId?: number | string | null }>} events
 */

/** Small, bounded copy of a payload for the sample (no deep trees, no huge strings). */
export function compactPayload(value, depth = 0) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return clip(value, 160);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return depth >= 3 ? `[${value.length}]` : value.slice(0, 5).map((v) => compactPayload(v, depth + 1));
  if (typeof value === 'object') {
    if (depth >= 3) return '{…}';
    const out = {};
    for (const [k, v] of Object.entries(value).slice(0, 30)) out[k] = compactPayload(v, depth + 1);
    return out;
  }
  return text(value).slice(0, 80);
}

/** @param {EventMonitorLogiState} st */
export function buildEventStreamContext(st) {
  const events = array(st?.events).slice(-L.eventScan);
  if (!events.length) throw noContextError('logi.wave3.noContext.events');
  const normalized = events.map((ev) => {
    const payload = ev?.data?.payload ?? ev?.data ?? null;
    const replay = ev?.replayId ?? ev?.data?.event?.replayId;
    return {
      at: Number(ev?.receivedAt) || 0,
      replayId: Number.isFinite(Number(replay)) && replay !== null && replay !== '' ? Number(replay) : null,
      payload,
      header: payload && typeof payload === 'object' ? payload.ChangeEventHeader : null
    };
  });
  const times = normalized.map((e) => e.at).filter(Boolean);
  const first = times.length ? Math.min(...times) : 0;
  const last = times.length ? Math.max(...times) : 0;
  const spanSeconds = first && last ? Math.round((last - first) / 1000) : 0;
  const replayIds = normalized.map((e) => e.replayId).filter((r) => r !== null).sort((a, b) => a - b);
  let replayGaps = 0;
  for (let i = 1; i < replayIds.length; i += 1) if (replayIds[i] - replayIds[i - 1] > 1) replayGaps += 1;
  const payloadKeys = tally(
    normalized.flatMap((e) =>
      e.payload && typeof e.payload === 'object' && !Array.isArray(e.payload)
        ? Object.keys(e.payload).filter((k) => k !== 'ChangeEventHeader')
        : []
    )
  );
  const changedFields = tally(normalized.flatMap((e) => array(e.header?.changedFields).map(text)));
  const sample = normalized.slice(-L.eventSample).map((e) =>
    compactObject({
      replayId: e.replayId ?? undefined,
      at: e.at ? new Date(e.at).toISOString().slice(0, 19) : undefined,
      payload: compactPayload(e.payload)
    })
  );
  return compactObject({
    channel: text(st?.channel),
    channelType: text(st?.channelType),
    listening: !!st?.listening,
    eventCount: normalized.length,
    window: first ? { from: new Date(first).toISOString().slice(0, 19), to: new Date(last).toISOString().slice(0, 19), seconds: spanSeconds } : undefined,
    eventsPerMinute: spanSeconds >= 5 ? Math.round((normalized.length * 600) / spanSeconds) / 10 : undefined,
    replayGaps: replayGaps || undefined,
    changeTypes: topCounts(tally(normalized.map((e) => text(e.header?.changeType))), 6, 'changeType'),
    entities: topCounts(tally(normalized.map((e) => text(e.header?.entityName))), 6, 'entity'),
    changedFields: topCounts(changedFields, L.topCounts, 'field'),
    payloadKeys: topCounts(payloadKeys, 15, 'key'),
    rows: sample
  });
}

/* ---------------------------------------------------------------------------- Field history */

/**
 * @typedef {object} FieldHistoryLogiState   (returned by getFieldHistoryLogiState())
 * @property {string} orgId
 * @property {string} objectApiName
 * @property {string} recordId
 * @property {Array<{ apiName: string, label: string }>} trackedFields
 * @property {Array<Record<string, any>>} rows   History rows AFTER the user filters.
 */

function historyValue(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'object') return clip(JSON.stringify(value), L.historyValueChars);
  return clip(text(value).trim(), L.historyValueChars);
}

/** @param {FieldHistoryLogiState} st */
export function buildFieldHistoryContext(st) {
  const rows = array(st?.rows);
  if (!rows.length) throw noContextError('logi.wave3.noContext.fieldHistory');
  const tracked = array(st?.trackedFields);
  const labelFor = (apiName) => {
    const found = tracked.find((f) => f?.apiName === apiName || f?.label === apiName);
    return found?.label && found.label !== apiName ? `${found.label} (${apiName})` : text(apiName);
  };
  const changes = rows
    .map((r) => ({
      at: isoSecond(r?.CreatedDate),
      user: text(r?.CreatedBy?.Name || r?.CreatedBy?.Username || r?.CreatedById),
      field: labelFor(text(r?.Field)),
      from: historyValue(r?.OldValue),
      to: historyValue(r?.NewValue)
    }))
    .sort((a, b) => a.at.localeCompare(b.at));
  let selected = changes;
  let omittedMiddle = 0;
  if (changes.length > L.historyRows) {
    const head = changes.slice(0, L.historyHead);
    const tail = changes.slice(changes.length - (L.historyRows - L.historyHead));
    omittedMiddle = changes.length - head.length - tail.length;
    selected = [...head, ...tail];
  }
  return compactObject({
    object: text(st?.objectApiName),
    recordId: text(st?.recordId),
    totalChanges: changes.length,
    window: { from: changes[0].at, to: changes[changes.length - 1].at },
    trackedFields: tracked.slice(0, 40).map((f) => compactObject({ apiName: text(f?.apiName), label: text(f?.label) !== text(f?.apiName) ? text(f?.label) : undefined })),
    byUser: topCounts(tally(changes.map((c) => c.user)), 8, 'user'),
    byField: topCounts(tally(changes.map((c) => c.field)), 8, 'field'),
    omittedMiddleChanges: omittedMiddle || undefined,
    rows: selected
  });
}

/* ------------------------------------------------------------------------- Generate package.xml */

/**
 * @typedef {object} PackageXmlLogiState   (returned by getGeneratePackageXmlLogiState())
 * @property {string} orgId
 * @property {string} apiVersion
 * @property {Array<{ xmlName: string, inFolder?: boolean }>} availableTypes
 * @property {string} currentType
 * @property {string[]} currentTypeMembers
 * @property {Record<string, string[]>} selection   type -> members ('*' = every member)
 * @property {string} xml   Current text of the package.xml editor.
 */

/** Splits type names into comma-joined chunks so each stays under the context string cap. */
export function chunkNames(names, maxChars = L.pkgTypeChunkChars) {
  const chunks = [];
  let current = '';
  for (const name of names) {
    const piece = text(name);
    if (!piece) continue;
    if (current && current.length + piece.length + 1 > maxChars) {
      chunks.push(current);
      current = '';
    }
    current += current ? `,${piece}` : piece;
  }
  if (current) chunks.push(current);
  return chunks;
}

/** @param {PackageXmlLogiState} st */
export function buildPackageManifestContext(st) {
  const available = array(st?.availableTypes).map((t) => ({ name: text(t?.xmlName), inFolder: !!t?.inFolder })).filter((t) => t.name);
  if (!available.length) throw noContextError('logi.wave3.noContext.packageTypes');
  const selection = {};
  for (const [type, members] of Object.entries(st?.selection && typeof st.selection === 'object' ? st.selection : {})) {
    const list = array(members).map(text).filter(Boolean);
    if (!list.length) continue;
    selection[type] = {
      members: list.slice(0, L.pkgMembersPerType),
      totalMembers: list.length > L.pkgMembersPerType ? list.length : undefined
    };
  }
  const xml = text(st?.xml).trim();
  if (!Object.keys(selection).length && !/<types[\s>]/i.test(xml)) throw noContextError('logi.wave3.noContext.packageSelection');
  return compactObject({
    apiVersion: text(st?.apiVersion),
    availableTypes: chunkNames(available.map((t) => t.name)),
    folderTypes: available.filter((t) => t.inFolder).map((t) => t.name),
    currentSelection: Object.keys(selection).length ? Object.fromEntries(Object.entries(selection).map(([k, v]) => [k, compactObject(v)])) : undefined,
    openType: text(st?.currentType),
    openTypeMembers: array(st?.currentTypeMembers).slice(0, 100).map(text),
    currentXml: xml ? clip(xml, L.pkgXmlChars) : undefined
  });
}

/**
 * Validates a suggested manifest and rebuilds it canonically (valid XML, escaped, sorted, the
 * org API version). Unknown types and wildcards on folder types are dropped and reported.
 * @param {string} rawXml
 * @param {{ availableTypes?: Array<{ xmlName: string, inFolder?: boolean }>, apiVersion?: string }} [opts]
 * @returns {{ ok: boolean, xml?: string, types?: number, droppedTypes: string[], droppedWildcards: string[], reason?: string }}
 */
export function sanitizeManifest(rawXml, opts = {}) {
  const source = stripCodeFence(rawXml).trim();
  const droppedTypes = [];
  const droppedWildcards = [];
  if (!/<Package[\s>]/i.test(source)) return { ok: false, droppedTypes, droppedWildcards, reason: 'not-a-package' };
  const known = new Map(array(opts.availableTypes).map((t) => [text(t?.xmlName), !!t?.inFolder]));
  const selection = new Map();
  const typeRe = /<types>([\s\S]*?)<\/types>/gi;
  let match;
  while ((match = typeRe.exec(source))) {
    const block = match[1];
    const name = decodeHtmlEntities(/<name>([\s\S]*?)<\/name>/i.exec(block)?.[1] || '').trim();
    if (!name || /[<>\s]/.test(name)) continue;
    if (known.size && !known.has(name)) {
      droppedTypes.push(name);
      continue;
    }
    const members = new Set(selection.get(name) || []);
    const memberRe = /<members>([\s\S]*?)<\/members>/gi;
    let m;
    while ((m = memberRe.exec(block))) {
      const member = decodeHtmlEntities(m[1]).trim();
      if (!member || /[<>]/.test(member)) continue;
      if (member === '*' && known.get(name)) {
        droppedWildcards.push(name);
        continue;
      }
      members.add(member);
    }
    if (members.size) selection.set(name, members);
  }
  if (!selection.size) return { ok: false, droppedTypes, droppedWildcards, reason: 'empty' };
  const parsedVersion = /<version>\s*([\d.]+)\s*<\/version>/i.exec(source)?.[1];
  const version = /^\d+(?:\.\d+)?$/.test(text(opts.apiVersion)) ? text(opts.apiVersion) : parsedVersion || '60.0';
  return {
    ok: true,
    xml: buildPackageXmlFromSelection(selection, version),
    types: selection.size,
    droppedTypes: [...new Set(droppedTypes)],
    droppedWildcards: [...new Set(droppedWildcards)]
  };
}

/* ------------------------------------------------------------------------------ Edit code */

/**
 * @typedef {object} CodeEditLogiState   (returned by getQuickEditLogiState() / getLightningQuickEditLogiState(),
 *   enriched by the surface with the problems of the last deploy)
 * @property {'apex' | 'lwc' | 'aura'} kind
 * @property {string} orgId
 * @property {string} name                  Class / bundle name.
 * @property {string} [activeFileName]
 * @property {Array<{ fileName: string, content: string }>} files
 * @property {{ source: 'lastDeploy' | 'editor', editorChangedSinceDeploy?: boolean, asyncId?: string, mode?: string,
 *   status?: string, errorMessage?: string, problems: Array<Record<string, any>> } | null} [deploy]
 */

/** Numbered lines (`12| code`), the marked line prefixed with `>>`. */
export function numberCodeLines(code, { start = 1, markLine = 0 } = {}) {
  return text(code)
    .split(/\r?\n/)
    .map((line, index) => {
      const n = start + index;
      return `${n === markLine ? '>>' : ''}${n}| ${clip(line, L.codeLineChars)}`;
    });
}

/** Lines around a problem with the problem line marked; `null` when the line is out of range. */
export function buildCodeExcerpt(code, line, radius = L.excerptRadius) {
  const lines = text(code).split(/\r?\n/);
  const target = Number(line);
  if (!Number.isInteger(target) || target < 1 || target > lines.length) return null;
  const from = Math.max(1, target - radius);
  const to = Math.min(lines.length, target + radius);
  return { from, to, code: numberCodeLines(lines.slice(from - 1, to).join('\n'), { start: from, markLine: target }).join('\n') };
}

/** Splits a numbered code listing into blocks that stay under the per-string context cap. */
export function chunkLines(lines, maxChars = L.codeChunkChars) {
  const chunks = [];
  let current = [];
  let size = 0;
  for (const line of lines) {
    if (current.length && size + line.length + 1 > maxChars) {
      chunks.push(current.join('\n'));
      current = [];
      size = 0;
    }
    current.push(line);
    size += line.length + 1;
  }
  if (current.length) chunks.push(current.join('\n'));
  return chunks;
}

const baseName = (fileName) => text(fileName).split('/').pop().toLowerCase();

function findFile(files, fileName) {
  const wanted = baseName(fileName);
  if (!wanted) return files.length === 1 ? files[0] : null;
  return files.find((f) => baseName(f.fileName) === wanted) || (files.length === 1 ? files[0] : null);
}

function fileOrder(fileName) {
  if (/\.js$/.test(fileName) && !/meta/.test(fileName)) return 0;
  if (/\.(cls|trigger|cmp|app)$/.test(fileName)) return 0;
  if (/\.html$/.test(fileName)) return 1;
  if (/\.css$/.test(fileName)) return 2;
  return 3;
}

/**
 * explain_compile_error (metadata): problems of the last deploy / validation, with line and column
 * and a numbered code excerpt around each one.
 * @param {CodeEditLogiState} st
 */
export function buildCompileErrorContext(st) {
  const deploy = st?.deploy;
  const problems = array(deploy?.problems);
  const errorMessage = text(deploy?.errorMessage).trim();
  if (!problems.length && !errorMessage) throw noContextError('logi.wave3.noContext.compileProblems');
  const files = array(st?.files).map((f) => ({ fileName: text(f?.fileName), content: text(f?.content) }));
  const name = text(st?.name).toLowerCase();
  const related = [];
  const other = [];
  for (const p of problems) {
    const full = text(p?.fullName).toLowerCase();
    const file = text(p?.fileName);
    const belongs = !name || !full || full === name || full.startsWith(`${name}.`) || full.startsWith(`${name}/`) || baseName(file).startsWith(`${name}.`) || file.toLowerCase().includes(`/${name}/`);
    (belongs ? related : other).push(p);
  }
  const problemsOut = related.slice(0, L.maxProblems).map((p) =>
    compactObject({
      file: baseName(p?.fileName) ? text(p.fileName).split('/').pop() : undefined,
      type: text(p?.problemType),
      line: Number(p?.lineNumber) > 0 ? Number(p.lineNumber) : undefined,
      column: Number(p?.columnNumber) > 0 ? Number(p.columnNumber) : undefined,
      message: clip(decodeHtmlEntities(p?.problem), 500)
    })
  );
  const excerpts = [];
  for (const p of related.slice(0, L.maxProblems)) {
    const line = Number(p?.lineNumber);
    if (!(line > 0)) continue;
    const file = findFile(files, p?.fileName);
    const excerpt = file ? buildCodeExcerpt(file.content, line) : null;
    if (excerpt && excerpts.length < 6 && !excerpts.some((e) => e.file === file.fileName && e.line === line)) {
      excerpts.push({ file: file.fileName, line, column: Number(p?.columnNumber) > 0 ? Number(p.columnNumber) : undefined, from: excerpt.from, to: excerpt.to, code: excerpt.code });
    }
  }
  return compactObject({
    kind: text(st?.kind),
    component: text(st?.name),
    deploy: compactObject({
      mode: text(deploy?.mode),
      status: text(deploy?.status),
      errorMessage: clip(decodeHtmlEntities(errorMessage), 500),
      codeFrom: deploy?.source === 'lastDeploy' ? 'the code as it was when deployed' : 'the current editor content',
      editorChangedSinceDeploy: deploy?.editorChangedSinceDeploy ? true : undefined
    }),
    problems: problemsOut,
    otherProblems: other.slice(0, L.maxOtherProblems).map((p) =>
      compactObject({ component: text(p?.fullName), line: Number(p?.lineNumber) > 0 ? Number(p.lineNumber) : undefined, message: clip(decodeHtmlEntities(p?.problem), 160) })
    ),
    excerpts: excerpts.map((e) => compactObject(e))
  });
}

/**
 * review_code / generate_test (metadata): the code open in the editor, numbered, in blocks.
 * @param {CodeEditLogiState} st
 */
export function buildCodeContext(st) {
  const files = array(st?.files)
    .map((f) => ({ fileName: text(f?.fileName), content: text(f?.content) }))
    .filter((f) => f.content.trim())
    .sort((a, b) => fileOrder(a.fileName) - fileOrder(b.fileName));
  if (!files.length) throw noContextError('logi.wave3.noContext.codeFile');
  let remaining = L.codeChars;
  const out = [];
  let truncatedAny = false;
  for (const file of files) {
    if (remaining <= 400) {
      truncatedAny = true;
      break;
    }
    const numbered = numberCodeLines(file.content);
    const lines = [];
    let used = 0;
    let cut = false;
    for (const line of numbered) {
      if (used + line.length + 1 > remaining) {
        cut = true;
        break;
      }
      lines.push(line);
      used += line.length + 1;
    }
    remaining -= used;
    truncatedAny = truncatedAny || cut;
    out.push(
      compactObject({
        fileName: file.fileName,
        lineCount: numbered.length,
        shownLines: lines.length,
        truncated: cut ? true : undefined,
        code: chunkLines(lines)
      })
    );
  }
  return compactObject({
    kind: text(st?.kind),
    component: text(st?.name),
    activeFile: text(st?.activeFileName),
    truncated: truncatedAny ? true : undefined,
    files: out
  });
}

/**
 * Builds the compile-error state of an editor: the last deploy problems plus the code as it was
 * deployed (line numbers refer to it). Pure so it can be tested without the editor.
 * @param {{ kind: string, orgId?: string, name: string, activeFileName?: string, files: Array<{ fileName: string, content: string }> }} editor
 * @param {{ asyncId?: string, checkOnly?: boolean, status?: string, errorMessage?: string, componentFailures?: any[],
 *   draftFiles?: Array<{ fileName: string, content: string }> } | null} deployInfo
 */
export function mergeEditorAndDeploy(editor, deployInfo) {
  if (!deployInfo) return { ...editor, deploy: null };
  const draftFiles = array(deployInfo.draftFiles).filter((f) => text(f?.content));
  const useDraft = draftFiles.length > 0;
  const files = useDraft ? draftFiles : editor.files;
  const editorChangedSinceDeploy =
    useDraft &&
    editor.files.some((f) => {
      const draft = findFile(draftFiles, f.fileName);
      return draft ? draft.content !== f.content : false;
    });
  return {
    ...editor,
    files,
    deploy: {
      source: useDraft ? 'lastDeploy' : 'editor',
      editorChangedSinceDeploy,
      asyncId: text(deployInfo.asyncId),
      mode: deployInfo.checkOnly ? 'validate' : 'deploy',
      status: text(deployInfo.status),
      errorMessage: text(deployInfo.errorMessage),
      problems: array(deployInfo.componentFailures)
    }
  };
}
