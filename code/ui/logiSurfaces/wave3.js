/**
 * Surface registrations for wave 3 tools: Setup Audit Trail, metadata dependencies, object
 * describe, REST Explorer, Data import, Bulk API monitor, Event monitor, Field history, Generate
 * package.xml and the Apex / Lightning code editors. Owned by the wave-3 workstream.
 * Called once by code/ui/logiSurfaceEntrypoints.js with the framework API:
 *   registerLogiSurface(definition)  // shared/logi/logiSurfaces.js
 *
 * Every surface reads STRUCTURED state exposed by its panel (get*LogiState), never the DOM text or
 * the Monaco editor. The pure shaping lives in shared/logi/prompts/wave3Context.js (unit-tested in
 * node) and the prompts in shared/logi/prompts/wave3.js. The surface table (ids, tool, panel, data
 * class, actions, mount selector) is data in wave3Context.js; this file only adds the DOM-bound
 * functions.
 *
 * Assist actions never run, send, import, retrieve or deploy anything: `onApply` only fills a form
 * field or an editor, and the user decides what happens next.
 *
 * @param {{ registerLogiSurface: (def: object) => void }} api
 */
import { state } from '../../core/state.js';
import { bg } from '../../core/bridge.js';
import { t } from '../../../shared/i18n.js';
import { showToast } from '../toast.js';
import { getSetupAuditTrailLogiState } from '../setupAuditTrailPanel.js';
import { getDependencyExplorerLogiState } from '../dependencyExplorerPanel.js';
import { getObjectDescribeLogiState } from '../objectDescribePanel.js';
import { applyRestExplorerLogiRequest, getRestExplorerLogiState } from '../restExplorerPanel.js';
import { applyDataImportLogiMapping, getDataImportLogiState } from '../dataWorkbenchPanel.js';
import { fetchBulkFailedResultsForLogi, getBulkJobMonitorLogiState } from '../bulkJobMonitorPanel.js';
import { getEventMonitorLogiState } from '../eventMonitorPanel.js';
import { getFieldHistoryLogiState } from '../fieldHistoryPanel.js';
import { applyGeneratePackageXmlLogiText, getGeneratePackageXmlLogiState } from '../generatePackageXmlPanel.js';
import { applyQuickEditLogiCode, getQuickEditLogiState, undoQuickEditLogiCode } from '../quickEditPanel.js';
import { applyLightningQuickEditLogiCode, getLightningQuickEditLogiState, undoLightningQuickEditLogiCode } from '../lightningQuickEditPanel.js';
import {
  WAVE3_SURFACES,
  WAVE3_SURFACE_IDS,
  buildBulkFailedContext,
  buildCodeContext,
  buildCompileErrorContext,
  buildDependencyContext,
  buildEventStreamContext,
  buildFieldHistoryContext,
  buildImportErrorsContext,
  buildImportQualityContext,
  buildMapColumnsContext,
  buildObjectDocContext,
  buildObjectSoqlContext,
  buildPackageManifestContext,
  buildRestExplainContext,
  buildRestSuggestContext,
  buildSetupAuditContext,
  cleanSoqlPayload,
  extractApplyPayload,
  mergeEditorAndDeploy,
  noContextError,
  parseMappingPayload,
  parseRequestSuggestion,
  sanitizeManifest
} from '../../../shared/logi/prompts/wave3Context.js';

export { WAVE3_SURFACE_IDS };

/**
 * Finds (or creates) the small slot the framework mounts its button / card into. The slot is
 * created at runtime inside an existing header / toolbar element so no HTML file needs editing.
 * @param {string} surfaceId
 * @param {string} hostSelector CSS selector of the host element (the slot is appended to it)
 * @returns {HTMLElement | null}
 */
function ensureSlot(surfaceId, hostSelector) {
  if (typeof document === 'undefined') return null;
  const host = document.querySelector(hostSelector);
  if (!host) return null;
  for (const child of host.children) {
    if (child.classList?.contains('logi-surface-slot') && child.dataset.logiSurface === surfaceId) {
      return /** @type {HTMLElement} */ (child);
    }
  }
  const slot = document.createElement('div');
  slot.className = 'logi-surface-slot';
  slot.dataset.logiSurface = surfaceId;
  host.appendChild(slot);
  return slot;
}

const leftOrgId = () => state.leftOrgId || null;

/** Toasts are cosmetic: a failure to show one must never break an apply. */
function notify(key, params, type = 'success') {
  try {
    showToast(t(key, params), type);
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------------- contexts */

/** @param {string} surfaceId */
function surfaceOrgId(surfaceId) {
  void surfaceId;
  return leftOrgId();
}

async function dataImportContext({ actionId }) {
  const st = getDataImportLogiState();
  if (actionId === 'map_columns') return buildMapColumnsContext(st);
  if (actionId === 'data_quality') return buildImportQualityContext(st);
  if (actionId === 'explain_row_errors') return buildImportErrorsContext(st);
  throw noContextError();
}

async function bulkContext() {
  const st = getBulkJobMonitorLogiState();
  if (!st.job) throw noContextError('logi.wave3.noContext.bulkJob');
  // Failed records are downloaded on demand through the same read-only handler as the
  // "download result" button; the framework gates and masks them before anything is sent.
  let failedResults = [];
  try {
    failedResults = await fetchBulkFailedResultsForLogi();
  } catch {
    failedResults = [];
  }
  return buildBulkFailedContext({ ...st, failedResults });
}

/**
 * Editor state plus, when the user came back from a deploy / validation, the problems that
 * deploy reported (read through the existing read-only `deployStatus:detail` handler).
 * @param {() => object | null} readEditor
 * @param {'explain_compile_error' | 'review_code' | 'generate_test'} actionId
 */
async function codeEditContext(readEditor, actionId) {
  const editor = readEditor();
  if (!editor) throw noContextError('logi.wave3.noContext.codeFile');
  if (actionId !== 'explain_compile_error') return buildCodeContext(editor);

  const ref = editor.deployRef;
  if (!ref?.asyncId) throw noContextError('logi.wave3.noContext.compileProblems');
  const res = await bg({ type: 'deployStatus:detail', orgId: ref.orgId, asyncId: ref.asyncId });
  if (!res?.ok || !res.detail) throw noContextError('logi.wave3.noContext.compileProblems');
  const soap = res.detail.soap || {};
  const row = res.detail.row || {};
  const { deployRef, ...base } = editor;
  void deployRef;
  return buildCompileErrorContext(
    mergeEditorAndDeploy(base, {
      asyncId: ref.asyncId,
      checkOnly: ref.checkOnly || !!row.checkOnly,
      status: soap.status || row.status,
      errorMessage: soap.errorMessage || row.errorMessage,
      componentFailures: soap.componentFailures,
      draftFiles: ref.draftFiles
    })
  );
}

/* ---------------------------------------------------------------------------- apply */

function applyToRestExplorer(result, ctx) {
  const suggestion = parseRequestSuggestion(extractApplyPayload(result, ctx));
  if (!suggestion) {
    notify('logi.wave3.apply.invalidPayload', undefined, 'warn');
    return false;
  }
  const ok = applyRestExplorerLogiRequest(suggestion);
  notify(ok ? 'logi.wave3.apply.request' : 'logi.wave3.apply.unavailable', undefined, ok ? 'success' : 'warn');
  return ok === true;
}

function applyToDataImport(result, ctx) {
  const st = getDataImportLogiState();
  const parsed = parseMappingPayload(
    extractApplyPayload(result, ctx),
    st.headers,
    st.fields.map((field) => String(field?.name || ''))
  );
  if (!parsed) {
    notify('logi.wave3.apply.invalidPayload', undefined, 'warn');
    return false;
  }
  const count = applyDataImportLogiMapping(parsed.mapping);
  if (count > 0) notify('logi.wave3.apply.mapping', { count });
  else notify('logi.wave3.apply.mappingNone', undefined, 'warn');
  return count > 0;
}

function applyToPackageXml(result, ctx) {
  const st = getGeneratePackageXmlLogiState();
  const sanitized = sanitizeManifest(extractApplyPayload(result, ctx), {
    availableTypes: st.availableTypes,
    apiVersion: st.apiVersion
  });
  if (!sanitized.ok || !sanitized.xml) {
    notify('logi.wave3.apply.invalidPayload', undefined, 'warn');
    return false;
  }
  const ok = applyGeneratePackageXmlLogiText(sanitized.xml);
  if (!ok) {
    notify('logi.wave3.apply.unavailable', undefined, 'warn');
    return false;
  }
  notify('logi.wave3.apply.manifest');
  const dropped = [...sanitized.droppedTypes, ...sanitized.droppedWildcards];
  if (dropped.length) {
    notify('logi.wave3.apply.manifestDropped', { count: dropped.length, types: dropped.slice(0, 5).join(', ') }, 'warn');
  }
  return true;
}

/** Opens Query Explorer and loads the SOQL into its editor. Never runs the query. */
async function applyToQueryExplorer(result, ctx) {
  const query = cleanSoqlPayload(extractApplyPayload(result, ctx));
  if (!query) {
    notify('logi.wave3.apply.invalidPayload', undefined, 'warn');
    return false;
  }
  let ok = false;
  try {
    const { navigateToModeAndTool } = await import('../appModeNav.js');
    await navigateToModeAndTool('development', 'QueryExplorer', { userInitiated: true });
    const { applyQueryExplorerLogiText } = await import('../queryExplorerPanel.js');
    ok = !!(await applyQueryExplorerLogiText(query));
  } catch {
    ok = false;
  }
  notify(ok ? 'logi.wave3.apply.soql' : 'logi.wave3.apply.unavailable', undefined, ok ? 'success' : 'warn');
  return ok;
}

/* -------------------------------------------------------------------- surface table */

/**
 * DOM-bound behaviour per surface id (the static data lives in WAVE3_SURFACES).
 * @type {Record<string, { getContext: (opts: { actionId: string }) => Promise<object> | object, onApply?: (result: object, ctx: object) => void | Promise<void>, getOrgId?: () => string | null }>}
 */
const BEHAVIOUR = {
  [WAVE3_SURFACE_IDS.setupAuditTrail]: {
    getContext: ({ actionId }) => buildSetupAuditContext(getSetupAuditTrailLogiState(), { actionId })
  },
  [WAVE3_SURFACE_IDS.dependencyExplorer]: {
    getContext: () => {
      const st = getDependencyExplorerLogiState();
      if (!st) throw noContextError('logi.wave3.noContext.dependency');
      return buildDependencyContext(st);
    }
  },
  [WAVE3_SURFACE_IDS.objectDescribe]: {
    getContext: ({ actionId }) => {
      const st = getObjectDescribeLogiState();
      return actionId === 'soql_from_schema' ? buildObjectSoqlContext(st) : buildObjectDocContext(st);
    },
    onApply: applyToQueryExplorer
  },
  [WAVE3_SURFACE_IDS.restExplorer]: {
    getContext: ({ actionId }) => {
      const st = getRestExplorerLogiState();
      return actionId === 'suggest_request' ? buildRestSuggestContext(st) : buildRestExplainContext(st);
    },
    onApply: applyToRestExplorer
  },
  [WAVE3_SURFACE_IDS.dataImport]: { getContext: dataImportContext, onApply: applyToDataImport },
  [WAVE3_SURFACE_IDS.bulkMonitor]: { getContext: bulkContext },
  [WAVE3_SURFACE_IDS.eventMonitor]: { getContext: () => buildEventStreamContext(getEventMonitorLogiState()) },
  [WAVE3_SURFACE_IDS.fieldHistory]: { getContext: () => buildFieldHistoryContext(getFieldHistoryLogiState()) },
  [WAVE3_SURFACE_IDS.packageXml]: {
    getContext: () => buildPackageManifestContext(getGeneratePackageXmlLogiState()),
    onApply: applyToPackageXml
  },
  [WAVE3_SURFACE_IDS.codeEdit]: {
    getContext: ({ actionId }) => codeEditContext(getQuickEditLogiState, actionId),
    getApplyTarget: () => { const st = getQuickEditLogiState(); return st ? { orgId: st.orgId, tabId: st.tabId, name: st.name, file: st.activeFileName, content: st.files?.find((file) => file.fileName === st.activeFileName)?.content || '' } : null; },
    onApply: async (result, ctx) => {
      const ok = await applyQuickEditLogiCode(extractApplyPayload(result, ctx), { canProceed: ctx?.canProceed });
      notify(ok ? 'logi.wave3.apply.code' : 'logi.wave3.apply.unavailable', undefined, ok ? 'success' : 'warn');
      return ok;
    },
    onUndo: undoQuickEditLogiCode
  },
  [WAVE3_SURFACE_IDS.codeEditLightning]: {
    getContext: ({ actionId }) => codeEditContext(getLightningQuickEditLogiState, actionId),
    getApplyTarget: () => { const st = getLightningQuickEditLogiState(); return st ? { orgId: st.orgId, tabId: st.tabId, name: st.name, file: st.activeFileName, content: st.files?.find((file) => file.fileName === st.activeFileName)?.content || '' } : null; },
    onApply: async (result, ctx) => {
      const ok = await applyLightningQuickEditLogiCode(extractApplyPayload(result, ctx), { canProceed: ctx?.canProceed });
      notify(ok ? 'logi.wave3.apply.code' : 'logi.wave3.apply.unavailable', undefined, ok ? 'success' : 'warn');
      return ok;
    },
    onUndo: undoLightningQuickEditLogiCode
  }
};

/** Surface definitions (exported for tests; `getMount` is evaluated lazily). */
export function buildWave3SurfaceDefinitions() {
  return WAVE3_SURFACES.map((spec) => {
    const behaviour = BEHAVIOUR[spec.id];
    return Object.freeze({
      id: spec.id,
      toolId: spec.toolId,
      panelId: spec.panelId,
      dataClass: spec.dataClass,
      actionIds: [...spec.actionIds],
      getMount: () => ensureSlot(spec.id, spec.mount),
      getContext: behaviour.getContext,
      ...(behaviour.onApply ? { onApply: behaviour.onApply } : {}),
      ...(behaviour.getApplyTarget ? { getApplyTarget: behaviour.getApplyTarget } : {}),
      ...(behaviour.onUndo ? { onUndo: behaviour.onUndo } : {}),
      getOrgId: behaviour.getOrgId || (() => surfaceOrgId(spec.id))
    });
  });
}

/** @param {{ registerLogiSurface: (def: object) => void }} api */
export function registerWave3Surfaces(api) {
  for (const definition of buildWave3SurfaceDefinitions()) api.registerLogiSurface(definition);
}
