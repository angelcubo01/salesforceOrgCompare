/**
 * Surface registrations for wave 1 tools (Query Explorer, Anonymous Apex, Deployments, Apex tests
 * hub, Limits, Environment status, Logs list). Owned by the wave-1 workstream.
 * Called once by code/ui/logiSurfaceEntrypoints.js with the framework API:
 *   registerLogiSurface(definition)  // shared/logi/logiSurfaces.js
 *
 * Every surface reads STRUCTURED state exposed by its panel (get*LogiState), never the DOM or the
 * Monaco editor. The pure shaping lives in shared/logi/prompts/wave1Context.js (unit-tested in
 * node) and the prompts in shared/logi/prompts/wave1.js.
 *
 * Assist actions never execute or save anything: `onApply` only fills an editor.
 *
 * @param {{ registerLogiSurface: (def: object) => void }} api
 */
import { state } from '../../core/state.js';
import { t } from '../../../shared/i18n.js';
import { showToast } from '../toast.js';
import {
  applyQueryExplorerLogiText,
  getQueryExplorerLogiSchema,
  getQueryExplorerLogiState
} from '../queryExplorerPanel.js';
import { applyAnonymousApexLogiCode, getAnonymousApexLogiState, prepareAnonymousApexLogiTarget, undoAnonymousApexLogiCode } from '../anonymousApexPanel.js';
import { getDeployStatusLogiState } from '../deployStatusPanel.js';
import { getApexTestsLogiState } from '../apexTestsHubRuns.js';
import { getOrgLimitsLogiState } from '../orgLimitsPanel.js';
import { getEnvironmentStatusLogiState } from '../environmentStatusPanel.js';
import { getDebugLogBrowserLogiState, openDebugLogFromLogi } from '../debugLogBrowserPanel.js';
import { focusAnonymousApexTabForLogi } from '../anonymousApexPanel.js';
import {
  buildWave1Context,
  cleanQueryPayload,
  extractApplyPayload,
  pickSchemaObjects,
  WAVE1_ACTION_TABLE
} from '../../../shared/logi/prompts/wave1Context.js';

/** Surface ids owned by this workstream (kept stable: used for remote flags and telemetry). */
export const WAVE1_SURFACE_IDS = Object.freeze([
  'logi.query-explorer',
  'logi.anonymous-apex',
  'logi.deploy-status',
  'logi.apex-tests',
  'logi.org-limits',
  'logi.environment-status',
  'logi.debug-log'
]);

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

/** @param {string} key i18n key under logi.wave1 */
function notify(key, type = 'success') {
  try {
    showToast(t(key), type);
  } catch {
    /* toasts are cosmetic */
  }
}

/** Builds the context of one action; `LOGI_NO_CONTEXT` errors carry `.hintKey` for the UI. */
function context(surfaceId, actionId, st) {
  return buildWave1Context(surfaceId, actionId, st);
}

async function queryExplorerContext({ actionId }) {
  const entry = WAVE1_ACTION_TABLE['logi.query-explorer'][actionId];
  const st = getQueryExplorerLogiState({ includeAligned: !!entry?.needs?.aligned });
  if (entry?.needs?.schema) {
    try {
      st.schema = await getQueryExplorerLogiSchema((names, labels) => pickSchemaObjects(actionId, st, names, labels));
    } catch {
      st.schema = null;
    }
  }
  return context('logi.query-explorer', actionId, st);
}

async function apexTestsContext({ actionId, scopeOrgId }) {
  const entry = WAVE1_ACTION_TABLE['logi.apex-tests'][actionId];
  const st = await getApexTestsLogiState({ withSource: !!entry?.needs?.source, withCoverage: !!entry?.needs?.coverage, ...(scopeOrgId ? { restrictOrgId: scopeOrgId } : {}) });
  return context('logi.apex-tests', actionId, st);
}

async function applyToQueryExplorer(result, ctx) {
  const query = cleanQueryPayload(extractApplyPayload(result, ctx));
  if (!query) return false;
  const ok = await applyQueryExplorerLogiText(query, { canProceed: ctx?.canProceed }).catch(() => false);
  notify(ok ? 'logi.wave1.queryExplorer.applied' : 'logi.wave1.queryExplorer.applyError', ok ? 'success' : 'warn');
  return ok;
}

async function applyToAnonymousApex(result, ctx) {
  const code = extractApplyPayload(result, ctx);
  if (!code) return false;
  const ok = await applyAnonymousApexLogiCode(code, { canProceed: ctx?.canProceed }).catch(() => false);
  notify(ok ? 'logi.wave1.anonymousApex.applied' : 'logi.wave1.anonymousApex.applyError', ok ? 'success' : 'warn');
  return ok;
}

async function applyToDebugLogs(result, ctx) {
  const logId = extractApplyPayload(result, ctx).split(/\s+/)[0] || '';
  if (!logId) return false;
  const res = await openDebugLogFromLogi(logId).catch(() => ({ ok: false }));
  if (!res.ok) notify('logi.wave1.debugLog.openError', 'warn');
  return res.ok === true;
}

/**
 * @typedef {object} Wave1SurfaceSpec
 * @property {string} id
 * @property {string} toolId
 * @property {string} panelId
 * @property {'metadata'|'record-data'} dataClass
 * @property {string[]} actionIds
 * @property {string} mount CSS selector of the header element that receives the slot
 * @property {(opts: { actionId: string }) => Promise<object> | object} getContext
 * @property {(result: object, ctx: object) => void | Promise<void>} [onApply]
 * @property {() => string | null} getOrgId
 */

/** @type {Wave1SurfaceSpec[]} */
const SPECS = [
  {
    id: 'logi.query-explorer',
    toolId: 'QueryExplorer',
    panelId: 'queryExplorerPanel',
    // explain_query_error / nl_to_soql are metadata; interpret_results / explain_org_diff carry rows.
    dataClass: 'record-data',
    actionIds: ['nl_to_soql', 'explain_query_error', 'interpret_results', 'explain_org_diff'],
    mount: '#queryExplorerPanel .org-limits-head-controls',
    getContext: queryExplorerContext,
    getScopeOrgIds: () => [state.leftOrgId, state.queryExplorerCompareMode ? state.rightOrgId : null],
    onApply: applyToQueryExplorer,
    getOrgId: leftOrgId
  },
  {
    id: 'logi.anonymous-apex',
    toolId: 'AnonymousApex',
    panelId: 'anonymousApexPanel',
    dataClass: 'metadata',
    actionIds: ['explain_apex_error', 'suggest_apex_fix', 'draft_script'],
    mount: '#anonymousApexPanel .anonymous-apex-head-trailing',
    getContext: ({ actionId }) => context('logi.anonymous-apex', actionId, getAnonymousApexLogiState()),
    onApply: applyToAnonymousApex,
    prepareApplyTarget: prepareAnonymousApexLogiTarget,
    onUndo: undoAnonymousApexLogiCode,
    getScopeOrgIds: () => [state.leftOrgId, state.anonymousApexCompareMode ? state.rightOrgId : null],
    focusTab: focusAnonymousApexTabForLogi,
    getApplyTarget: () => {
      const { orgId, tabId, editorCode, rightOrgId } = getAnonymousApexLogiState();
      return { orgId, tabId, editorCode, rightOrgId };
    },
    getOrgId: leftOrgId
  },
  {
    id: 'logi.deploy-status',
    toolId: 'DeployStatus',
    panelId: 'deployStatusPanel',
    dataClass: 'metadata',
    actionIds: ['explain_deploy_failure', 'team_summary'],
    mount: '#deployStatusPanel .deploy-status-head-controls',
    getContext: ({ actionId }) => context('logi.deploy-status', actionId, getDeployStatusLogiState()),
    getOrgId: leftOrgId
  },
  {
    id: 'logi.apex-tests',
    toolId: 'ApexTests',
    panelId: 'apexTestsPanel',
    dataClass: 'metadata',
    actionIds: ['explain_test_failure', 'group_failures', 'suggest_tests'],
    mount: '#apexTestsPanel .apex-tests-hub-header-actions',
    getContext: apexTestsContext,
    getScopeOrgIds: () => [state.leftOrgId, state.rightOrgId],
    getOrgId: leftOrgId
  },
  {
    id: 'logi.org-limits',
    toolId: 'OrgLimits',
    panelId: 'orgLimitsPanel',
    dataClass: 'metadata',
    actionIds: ['interpret_limits'],
    mount: '#orgLimitsPanel .org-limits-head-controls',
    getContext: ({ actionId, scopeOrgId }) => {
      const st = getOrgLimitsLogiState();
      if (scopeOrgId) {
        if (st.left?.orgId !== scopeOrgId) st.left = null;
        st.compare = false;
        st.right = null;
      }
      return context('logi.org-limits', actionId, st);
    },
    getScopeOrgIds: () => [state.leftOrgId, state.orgLimitsCompareMode ? state.rightOrgId : null],
    getOrgId: leftOrgId
  },
  {
    id: 'logi.environment-status',
    toolId: 'EnvironmentStatus',
    panelId: 'environmentStatusPanel',
    dataClass: 'metadata',
    actionIds: ['explain_incident_impact'],
    mount: '#environmentStatusPanel .env-status-head-controls',
    getContext: ({ actionId }) => context('logi.environment-status', actionId, getEnvironmentStatusLogiState()),
    getScopeOrgIds: () => state.orgsList.map(({ id }) => id),
    // Trust data spans every saved org, so the chat session is not tied to one org.
    getOrgId: () => null
  },
  {
    id: 'logi.debug-log',
    toolId: 'DebugLogBrowser',
    panelId: 'debugLogBrowserPanel',
    dataClass: 'metadata',
    actionIds: ['triage_logs'],
    mount: '#debugLogBrowserPanel .debug-log-browser-head-actions',
    getContext: ({ actionId }) => context('logi.debug-log', actionId, getDebugLogBrowserLogiState()),
    onApply: applyToDebugLogs,
    getOrgId: leftOrgId
  }
];

/** Surface definitions (exported for tests; `getMount` is evaluated lazily). */
export function buildWave1SurfaceDefinitions() {
  return SPECS.map((spec) =>
    Object.freeze({
      id: spec.id,
      toolId: spec.toolId,
      panelId: spec.panelId,
      dataClass: spec.dataClass,
      actionIds: [...spec.actionIds],
      getMount: () => ensureSlot(spec.id, spec.mount),
      getContext: spec.getContext,
      ...(spec.onApply ? { onApply: spec.onApply } : {}),
      ...(spec.prepareApplyTarget ? { prepareApplyTarget: spec.prepareApplyTarget } : {}),
      ...(spec.onUndo ? { onUndo: spec.onUndo } : {}),
      ...(spec.focusTab ? { focusTab: spec.focusTab } : {}),
      ...(spec.getScopeOrgIds ? { getScopeOrgIds: spec.getScopeOrgIds } : {}),
      ...(spec.getApplyTarget ? { getApplyTarget: spec.getApplyTarget } : {}),
      getOrgId: spec.getOrgId
    })
  );
}

/** @param {{ registerLogiSurface: (def: object) => void }} api */
export function registerWave1Surfaces(api) {
  for (const definition of buildWave1SurfaceDefinitions()) api.registerLogiSurface(definition);
}
