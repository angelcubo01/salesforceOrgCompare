/**
 * Surface registrations for wave 2 tools (comparisons and security). Owned by the wave-2 workstream.
 * Called once by code/ui/logiSurfaceEntrypoints.js with the framework API:
 *   registerLogiSurface(definition)  // shared/logi/logiSurfaces.js
 *
 * Every surface reads STRUCTURED state exposed by its panel (get*LogiState), never the DOM or the
 * Monaco editor. The pure shaping lives in shared/logi/prompts/wave2Context.js so it can be tested in
 * node. Prompts live in shared/logi/prompts/wave2.js.
 *
 * @param {{ registerLogiSurface: (def: object) => void }} api
 */
import { state } from '../../core/state.js';
import { getComparatorLogiState } from '../../editor/exportUnifiedDiff.js';
import { getPermissionDiffLogiState } from '../permissionDiffPanel.js';
import { getPermissionAccessLogiState } from '../permissionAccessPanel.js';
import { getMetadataTypeCompareLogiState } from '../metadataTypeComparePanel.js';
import {
  CUSTOM_METADATA_COMPARE_CONFIG,
  CUSTOM_SETTINGS_COMPARE_CONFIG,
  getSetupRecordsCompareLogiState
} from '../setupRecordsComparePanelCommon.js';
import { getRecordCompareLogiState } from '../recordComparePanel.js';
import { getApexCoverageCompareLogiState } from '../apexCoverageComparePanel.js';
import { getFieldDependencyLogiState } from '../fieldDependencyPanel.js';
import {
  LOGI_NO_CONTEXT,
  buildComparatorContext,
  buildPermissionDiffContext,
  buildPermissionAccessContext,
  buildMetadataTypeCompareContext,
  buildSetupRecordsCompareContext,
  buildRecordCompareContext,
  buildApexCoverageContext,
  buildFieldDependencyContext,
  compactOrgLabel
} from '../../../shared/logi/prompts/wave2Context.js';

/** Surface ids owned by this workstream (kept stable: used for remote flags and telemetry). */
export const WAVE2_SURFACE_IDS = Object.freeze([
  'logi.comparator',
  'logi.permission-diff',
  'logi.permission-access',
  'logi.metadata-type-compare',
  'logi.custom-settings-compare',
  'logi.custom-metadata-compare',
  'logi.record-compare',
  'logi.apex-coverage',
  'logi.field-dependency'
]);

const noContext = () => new Error(LOGI_NO_CONTEXT);

/** Org labels come from the user's saved-org list, never from ids, hosts or session data. */
const orgLabels = () => ({
  leftOrg: compactOrgLabel(state.orgsList, state.leftOrgId),
  rightOrg: compactOrgLabel(state.orgsList, state.rightOrgId)
});

const leftOrgId = () => state.leftOrgId || null;

/**
 * Finds (or creates) the small slot the framework mounts its button / card into. The slot is
 * created at runtime inside an existing header / toolbar element so no HTML file needs editing.
 * @param {string} surfaceId
 * @param {{ host: string, after?: boolean }} placement CSS selector of the host element
 * @returns {HTMLElement | null}
 */
function ensureSlot(surfaceId, placement) {
  if (typeof document === 'undefined') return null;
  const host = document.querySelector(placement.host);
  if (!host) return null;
  const scope = placement.after ? host.parentElement : host;
  if (!scope) return null;
  for (const child of scope.children) {
    if (child.classList?.contains('logi-surface-slot') && child.dataset.logiSurface === surfaceId) {
      return /** @type {HTMLElement} */ (child);
    }
  }
  const slot = document.createElement('div');
  slot.className = 'logi-surface-slot';
  slot.dataset.logiSurface = surfaceId;
  if (placement.after) host.insertAdjacentElement('afterend', slot);
  else host.appendChild(slot);
  return slot;
}

/**
 * @typedef {object} Wave2SurfaceSpec
 * @property {string} id
 * @property {string} toolId
 * @property {string} panelId
 * @property {'metadata'|'record-data'} dataClass
 * @property {string[]} actionIds
 * @property {{ host: string, after?: boolean }} mount
 * @property {(opts: { actionId: string }) => object} getContext
 */

/** @type {Wave2SurfaceSpec[]} */
const SPECS = [
  {
    id: 'logi.comparator',
    toolId: 'Comparator',
    panelId: 'standardComparePanel',
    dataClass: 'metadata',
    actionIds: ['explain_change', 'access_delta', 'release_notes'],
    // `.diff-toolbar` is hidden in the V2 workbench (its controls move to the header), but the
    // viewer chrome that contains it stays visible in both UI modes.
    mount: { host: '#standardComparePanel .compare-viewer-chrome' },
    getContext: ({ actionId }) => buildComparatorContext(getComparatorLogiState(state), { actionId, ...orgLabels() })
  },
  {
    id: 'logi.permission-diff',
    toolId: 'PermissionDiff',
    panelId: 'permissionDiffPanel',
    dataClass: 'metadata',
    actionIds: ['explain_effective_access', 'flag_risky_permissions'],
    mount: { host: '#permissionDiffPanel .permission-diff-head-controls' },
    getContext: ({ actionId }) => buildPermissionDiffContext(getPermissionDiffLogiState(), { actionId, ...orgLabels() })
  },
  {
    id: 'logi.permission-access',
    toolId: 'PermissionAccess',
    panelId: 'permissionAccessPanel',
    dataClass: 'metadata',
    actionIds: ['explain_pending_changes', 'least_privilege'],
    mount: { host: '#permissionAccessPanel .permission-access-head-actions' },
    getContext: ({ actionId }) => buildPermissionAccessContext(getPermissionAccessLogiState(), { actionId, org: orgLabels().leftOrg })
  },
  {
    id: 'logi.metadata-type-compare',
    toolId: 'MetadataTypeCompare',
    panelId: 'metadataTypeComparePanel',
    dataClass: 'metadata',
    actionIds: ['summarize_drift'],
    mount: { host: '#metadataTypeComparePanel .setup-records-compare-head-controls' },
    getContext: () => buildMetadataTypeCompareContext(getMetadataTypeCompareLogiState(), orgLabels())
  },
  {
    id: 'logi.custom-settings-compare',
    toolId: 'CustomSettingsCompare',
    panelId: 'customSettingsComparePanel',
    dataClass: 'metadata',
    actionIds: ['summarize_drift'],
    mount: { host: '#customSettingsComparePanel .setup-records-compare-head-controls' },
    getContext: () =>
      buildSetupRecordsCompareContext(getSetupRecordsCompareLogiState(CUSTOM_SETTINGS_COMPARE_CONFIG), {
        surfaceId: 'logi.custom-settings-compare',
        ...orgLabels()
      })
  },
  {
    id: 'logi.custom-metadata-compare',
    toolId: 'CustomMetadataCompare',
    panelId: 'customMetadataComparePanel',
    dataClass: 'metadata',
    actionIds: ['summarize_drift'],
    mount: { host: '#customMetadataComparePanel .setup-records-compare-head-controls' },
    getContext: () =>
      buildSetupRecordsCompareContext(getSetupRecordsCompareLogiState(CUSTOM_METADATA_COMPARE_CONFIG), {
        surfaceId: 'logi.custom-metadata-compare',
        ...orgLabels()
      })
  },
  {
    id: 'logi.record-compare',
    toolId: 'RecordCompare',
    panelId: 'recordComparePanel',
    // Field values of two records: the framework asks for per-session confirmation, caps and masks them.
    dataClass: 'record-data',
    actionIds: ['meaningful_differences'],
    mount: { host: '#recordComparePanel .record-compare-head' },
    getContext: () => buildRecordCompareContext(getRecordCompareLogiState(), orgLabels())
  },
  {
    id: 'logi.apex-coverage',
    toolId: 'ApexCoverageCompare',
    panelId: 'apexCoverageComparePanel',
    dataClass: 'metadata',
    actionIds: ['summarize_drift'],
    mount: { host: '#apexCoverageComparePanel .org-limits-head-controls' },
    getContext: () => buildApexCoverageContext(getApexCoverageCompareLogiState(), orgLabels())
  },
  {
    id: 'logi.field-dependency',
    toolId: 'FieldDependency',
    panelId: 'fieldDependencyPanel',
    dataClass: 'metadata',
    actionIds: ['summarize_drift'],
    // The panel has no head controls: sit right after the org hint line under the title.
    mount: { host: '#fieldDepOrgHint', after: true },
    getContext: () => buildFieldDependencyContext(getFieldDependencyLogiState(), orgLabels())
  }
];

/**
 * Builds the LogiSurfaceDefinition list (exported for tests; the DOM is only touched by getMount).
 * @returns {import('../../../shared/logi/logiContract.js').LogiSurfaceDefinition[]}
 */
export function createWave2SurfaceDefinitions() {
  return SPECS.map((spec) => ({
    id: spec.id,
    toolId: spec.toolId,
    panelId: spec.panelId,
    dataClass: spec.dataClass,
    actionIds: [...spec.actionIds],
    getMount: () => ensureSlot(spec.id, spec.mount),
    getContext: (opts) => {
      // LOGI_NO_CONTEXT propagates as is; any other error is a real bug in a state reader and the
      // framework reports it as "the tool data could not be read".
      const context = spec.getContext({ actionId: String(opts?.actionId || '') });
      if (!context || typeof context !== 'object') throw noContext();
      return context;
    },
    getOrgId: leftOrgId,
    ...(spec.id !== 'logi.permission-access' ? { getScopeOrgIds: () => [state.leftOrgId, state.rightOrgId] } : {})
  }));
}

/**
 * @param {{ registerLogiSurface: (def: object) => void }} api
 */
export function registerWave2Surfaces(api) {
  for (const definition of createWave2SurfaceDefinitions()) api.registerLogiSurface(definition);
}
