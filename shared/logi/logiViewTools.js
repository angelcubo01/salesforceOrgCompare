export const LOGI_VIEW_KINDS = Object.freeze(['apex_class', 'debug_log', 'apex_test_detail', 'apex_test_log', 'deployment', 'active_traces', 'panel_tab']);

export function buildLogiViewTool() {
  return {
    type: 'function',
    function: {
      name: 'open_logi_view',
      description: 'Open or focus a Salesforce Org Compare viewer or internal tab only when requested. Use the exact class name, log ID, deployment ID, test job ID, or tab name from the user. For the selected item leave target empty. For the most recent listed debug log use target "latest".',
      parameters: {
        type: 'object',
        properties: { kind: { type: 'string', enum: LOGI_VIEW_KINDS }, target: { type: 'string' } },
        required: ['kind'],
        additionalProperties: false
      }
    }
  };
}
