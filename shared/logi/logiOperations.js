// IDs and descriptions are shared by the model tool schema and the UI executor.
// Neither the model nor provider output can choose the operation's permission.
const definitions = [
  ['run_query', 'logi.query-explorer', 'compare', 'Run the current SOQL or SOSL query', 'execute'],
  ['send_rest_read', 'logi.rest-explorer', 'compare', 'Send the current read-only REST request', 'rest'],
  ['send_rest_write', 'logi.rest-explorer', 'red', 'Send the prepared write REST request', 'rest'],
  ['run_apex', 'logi.anonymous-apex', 'red', 'Run the current Anonymous Apex editor buffer', 'execute'],
  ['run_tests', 'logi.apex-tests', 'warning', 'Run the exact Apex test classes or methods named by the user, the current panel selection, or all local tests only when explicitly requested', 'execute'],
  ['compare_metadata_types', 'logi.metadata-type-compare', 'compare', 'Compare the selected metadata type and organizations', 'compare'],
  ['compare_metadata', 'logi.comparator', 'compare', 'Compare the selected metadata and organizations', 'compare'],
  ['compare_custom_settings', 'logi.custom-settings-compare', 'compare', 'Compare selected custom settings', 'compare'],
  ['compare_custom_metadata', 'logi.custom-metadata-compare', 'compare', 'Compare selected custom metadata', 'compare'],
  ['compare_records', 'logi.record-compare', 'compare', 'Compare the selected records', 'compare'],
  ['compare_coverage', 'logi.apex-coverage', 'compare', 'Compare Apex coverage for the selected organizations', 'compare'],
  ['compare_permissions', 'logi.permission-diff', 'compare', 'Load the comparison for the selected permissions or users', 'read_or_compare'],
  ['compare_field_dependencies', 'logi.field-dependency', 'compare', 'Compare the selected field dependencies', 'compare'],
  ['refresh_org_limits', 'logi.org-limits', 'compare', 'Load Org Limits for the selected organization', 'read'],
  ['refresh_environment', 'logi.environment-status', 'compare', 'Refresh environment status', 'read'],
  ['load_debug_logs', 'logi.debug-log', 'compare', 'Refresh the debug log list for the current dates and organization', 'read'],
  ['create_trace', 'logi.debug-log', 'red', 'Create a debug trace for the explicitly requested user or the user already selected in the form. Pass the exact user name in target if named.', 'trace'],
  ['load_deploy_status', 'logi.deploy-status', 'compare', 'Refresh the deployment status or current deployment detail', 'read'],
  ['load_audit_trail', 'logi.setup-audit-trail', 'compare', 'Load Setup Audit Trail for the selected dates', 'read'],
  ['analyze_dependencies', 'logi.dependency-explorer', 'compare', 'Analyze the selected metadata dependency filters', 'read'],
  ['load_object_schema', 'logi.object-describe', 'compare', 'Describe the selected Salesforce object', 'read'],
  ['load_field_history', 'logi.field-history', 'compare', 'Load history for the selected object, record and dates', 'read'],
  ['load_bulk_job', 'logi.bulk-monitor', 'compare', 'Load the selected Bulk API job', 'read'],
  ['load_event_channels', 'logi.event-monitor', 'compare', 'Load available event channels', 'read'],
  ['run_health_analysis', 'logi.health-monitor', 'compare', 'Run the health analysis for the selected organization', 'read'],
  ['load_permission_access', 'logi.permission-access', 'compare', 'Load access for the selected resource', 'read'],
  ['deploy_code', 'logi.code-edit', 'red', 'Deploy the active Apex or Visualforce component', 'deploy'],
  ['deploy_lightning', 'logi.code-edit-lightning', 'red', 'Deploy the active Lightning bundle', 'deploy'],
  ['validate_code', 'logi.code-edit', 'warning', 'Validate the active Apex or Visualforce component', 'validate'],
  ['validate_lightning', 'logi.code-edit-lightning', 'warning', 'Validate the active Lightning bundle', 'validate'],
  ['apply_permissions', 'logi.permission-access', 'red', 'Apply the previewed permission changes', 'apply'],
  ['import_records', 'logi.data-import', 'red', 'Run the configured data import', 'import'],
  ['save_record', 'logi.data-import', 'red', 'Save the prepared record form', 'save'],
  ['delete_record', 'logi.data-import', 'red', 'Delete the record currently loaded into the form', 'delete'],
  ['restore_record', 'logi.data-import', 'red', 'Restore the record currently selected in the form', 'restore'],
  ['purge_record', 'logi.data-import', 'red', 'Permanently purge the selected record', 'purge'],
  ['cancel_deployment', 'logi.deploy-status', 'red', 'Cancel the deployment currently selected in the panel', 'cancel']
];

export const LOGI_OPERATIONS = Object.freeze(Object.fromEntries(definitions.map(
  ([id, surfaceId, permission, description, intent]) => [id, Object.freeze({ id, surfaceId, permission, description, intent })]
)));

export function listLogiOperations(surfaceId) {
  return Object.values(LOGI_OPERATIONS).filter((operation) => !surfaceId || operation.surfaceId === surfaceId);
}
