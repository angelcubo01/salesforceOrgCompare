import { setStateSurface } from './toast.js';

/**
 * Which element is each tool's dotted "state surface" (where loading and a missing session are shown as a card).
 *
 * This is a CLOSED list on purpose: a tool that is not here keeps plain toasts. In particular the Comparator
 * (code comparison) is NOT listed and must not be — it keeps its own behaviour untouched.
 */
const SURFACES = Object.freeze({
  PermissionDiff: '#permissionDiffResultsScroll, .permission-diff-state',
  FieldDependency: '#fieldDepTableScreen',
  ObjectDescribe: '.object-describe-results',
  CustomSettingsCompare: '#customSettingsCompareTableMount',
  CustomMetadataCompare: '#customMetadataCompareTableMount',
  MetadataTypeCompare: '#metadataTypeCompareTableMount',
  DebugLogBrowser: '#debugLogBrowserTableWrap',
  SetupAuditTrail: '.setup-audit-results-card .setup-audit-table-wrap',
  FieldHistory: '.field-history-results .field-history-table-wrap',
  EnvironmentStatus: '.env-status-results-card .env-status-table-wrap',
  OrgLimits: '#orgLimitsCards',
  DeployStatus: '#deployStatusSummaryView',
  GeneratePackageXml: '#generatePkgMembersList',
  // Data Workbench: whichever tab is open exposes its own result area; the first visible one is used.
  DataWorkbench: '#dataWorkbenchImportTableMount, .query-explorer-table-scroll'
});

/** Tools that must never get a surface, even if someone adds a selector above by mistake. */
const NEVER = new Set(['Comparator', 'Compare', 'StandardCompare', 'CodeCompare']);

/**
 * Called whenever the active tool changes. Registers that tool's surface, or clears it.
 * @param {string} toolId
 */
export function syncStateSurface(toolId) {
  const selector = !NEVER.has(toolId) ? SURFACES[toolId] : '';
  if (!selector) {
    setStateSurface(null);
    return;
  }
  setStateSurface({
    toolId,
    resolve: () => {
      for (const part of selector.split(',')) {
        const el = document.querySelector(part.trim());
        if (el && el.getBoundingClientRect().height > 0) return /** @type {HTMLElement} */ (el);
      }
      return null;
    }
  });
}
