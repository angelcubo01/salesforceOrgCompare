import { bg } from '../core/bridge.js';

export async function pollLogiDeployment(receipt, isCurrent) {
  if (!receipt?.jobId) return receipt;
  receipt = { ...receipt, jobKind: 'deployment' };
  for (let attempt = 0; attempt < 4 && isCurrent(); attempt += 1) {
    const response = await bg({ type: 'deployStatus:detail', orgId: receipt.orgId, asyncId: receipt.jobId });
    if (!response?.ok) return { ...receipt, reason: response?.reason || 'STATUS_UNAVAILABLE' };
    const detail = response.detail || response;
    const status = detail.soap?.status || detail.row?.status || detail.status;
    if (['Succeeded', 'SucceededPartial', 'Failed', 'Canceled', 'Cancelled'].includes(status)) {
      return { ...receipt, ok: status === 'Succeeded', status: status === 'Succeeded' ? 'completed' : 'failed', salesforceStatus: status,
        errors: detail.soap?.componentFailures || detail.soap?.details?.componentFailures || detail.componentFailures,
        tests: detail.soap?.runTestResult || detail.runTestResult };
    }
    if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  return receipt;
}

const runners = {
  run_query: async (opts) => (await import('./queryExplorerPanel.js')).runQueryExplorerForLogi(opts),
  send_rest_read: async (opts) => (await import('./restExplorerPanel.js')).sendRestRequestForLogi({ ...opts, write: false }),
  send_rest_write: async (opts) => (await import('./restExplorerPanel.js')).sendRestRequestForLogi({ ...opts, write: true }),
  compare_metadata_types: async (opts) => {
    const panel = await import('./metadataTypeComparePanel.js');
    const result = await panel.runMetadataTypeComparisonForLogi(opts);
    return result?.ok ? { ...result, ...panel.getMetadataTypeCompareLogiState() } : result;
  },
  compare_metadata: async (opts) => (await import('../flows/retrieveFlow.js')).compareCurrentMetadataForLogi(opts),
  compare_custom_settings: async (opts) => {
    const panel = await import('./setupRecordsComparePanelCommon.js');
    return panel.runSetupRecordsComparisonForLogi(panel.CUSTOM_SETTINGS_COMPARE_CONFIG, opts);
  },
  compare_custom_metadata: async (opts) => {
    const panel = await import('./setupRecordsComparePanelCommon.js');
    return panel.runSetupRecordsComparisonForLogi(panel.CUSTOM_METADATA_COMPARE_CONFIG, opts);
  },
  compare_records: async (opts) => (await import('./recordComparePanel.js')).compareRecordsForLogi(opts),
  compare_coverage: async (opts) => (await import('./apexCoverageComparePanel.js')).compareCoverageForLogi(opts),
  compare_permissions: async (opts) => (await import('./permissionDiffPanel.js')).loadPermissionsForLogi(opts),
  compare_field_dependencies: async (opts) => (await import('./fieldDependencyPanel.js')).compareFieldDependenciesForLogi(opts),
  refresh_org_limits: async (opts) => (await import('./orgLimitsPanel.js')).loadOrgLimitsForLogi(opts),
  refresh_environment: async (opts) => (await import('./environmentStatusPanel.js')).refreshEnvironmentForLogi(opts),
  load_debug_logs: async (opts) => (await import('./debugLogBrowserPanel.js')).refreshDebugLogsForLogi(opts),
  create_trace: async (opts) => (await import('./debugLogTraceModal.js')).createTraceForLogi(opts),
  load_deploy_status: async (opts) => (await import('./deployStatusPanel.js')).refreshDeployStatusForLogi(opts),
  load_audit_trail: async (opts) => (await import('./setupAuditTrailPanel.js')).loadAuditTrailForLogi(opts),
  analyze_dependencies: async (opts) => (await import('./dependencyExplorerPanel.js')).analyzeDependenciesForLogi(opts),
  load_object_schema: async (opts) => (await import('./objectDescribePanel.js')).describeSelectedObjectForLogi(opts),
  load_field_history: async (opts) => (await import('./fieldHistoryPanel.js')).loadFieldHistoryForLogi(opts),
  load_bulk_job: async (opts) => (await import('./bulkJobMonitorPanel.js')).loadBulkJobForLogi(opts),
  load_event_channels: async (opts) => (await import('./eventMonitorPanel.js')).loadChannelsForLogi(opts),
  load_permission_access: async (opts) => (await import('./permissionAccessPanel.js')).loadPermissionAccessForLogi(opts),
  deploy_code: async (opts) => pollLogiDeployment(await (await import('./quickEditPanel.js')).deployQuickEditForLogi(false, opts), opts.isCurrent),
  deploy_lightning: async (opts) => pollLogiDeployment(await (await import('./lightningQuickEditPanel.js')).deployLightningForLogi(false, opts), opts.isCurrent),
  validate_code: async (opts) => pollLogiDeployment(await (await import('./quickEditPanel.js')).deployQuickEditForLogi(true, opts), opts.isCurrent),
  validate_lightning: async (opts) => pollLogiDeployment(await (await import('./lightningQuickEditPanel.js')).deployLightningForLogi(true, opts), opts.isCurrent),
  apply_permissions: async (opts) => (await import('./permissionAccessPanel.js')).applyPermissionQueueForLogi(opts),
  import_records: async (opts) => (await import('./dataWorkbenchPanel.js')).runDataWorkbenchOperationForLogi('import_records', opts),
  save_record: async (opts) => (await import('./dataWorkbenchPanel.js')).runDataWorkbenchOperationForLogi('save_record', opts),
  delete_record: async (opts) => (await import('./dataWorkbenchPanel.js')).runDataWorkbenchOperationForLogi('delete_record', opts),
  restore_record: async (opts) => (await import('./dataWorkbenchPanel.js')).runDataWorkbenchOperationForLogi('restore_record', opts),
  purge_record: async (opts) => (await import('./dataWorkbenchPanel.js')).runDataWorkbenchOperationForLogi('purge_record', opts),
  cancel_deployment: async (opts) => pollLogiDeployment(await (await import('./deployStatusPanel.js')).cancelSelectedDeploymentForLogi(opts), opts.isCurrent)
};

export async function runLogiPanelOperation(id, options) {
  if (id === 'run_health_analysis' && options.surface?.id === 'logi.health-monitor') {
    return options.surface.runHealthAnalysis(options);
  }
  const runner = Object.hasOwn(runners, id) ? runners[id] : null;
  if (!runner) return { ok: false, reason: 'UNSUPPORTED_OPERATION' };
  return (await runner(options)) || { ok: false, reason: 'OPERATION_NOT_READY' };
}

/** Snapshot exactly the prepared payload for operations that submit it to Salesforce. */
export async function captureLogiPanelTarget(surfaceId) {
  switch (surfaceId) {
    case 'logi.query-explorer':
      return (await import('./queryExplorerPanel.js')).getQueryExplorerLogiTarget();
    case 'logi.rest-explorer': {
      const { orgId, form } = (await import('./restExplorerPanel.js')).getRestExplorerLogiState();
      return { orgId, form };
    }
    case 'logi.code-edit':
      return (await import('./quickEditPanel.js')).getQuickEditLogiDeployTarget();
    case 'logi.code-edit-lightning':
      return (await import('./lightningQuickEditPanel.js')).getLightningLogiDeployTarget();
    case 'logi.data-import':
      return (await import('./dataWorkbenchPanel.js')).getDataWorkbenchLogiTarget();
    case 'logi.permission-access':
      return (await import('./permissionAccessPanel.js')).getPermissionAccessLogiTarget();
    case 'logi.deploy-status':
      return (await import('./deployStatusPanel.js')).getDeploymentLogiTarget();
    case 'logi.debug-log':
      return (await import('./debugLogTraceModal.js')).getTraceLogiTarget();
    case 'logi.apex-tests':
      return (await import('./apexTestsPanel.js')).getApexTestLogiTarget();
    default:
      return null;
  }
}
