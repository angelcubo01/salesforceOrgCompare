import { LOGI_QUICK_ACTION_IDS } from '../apexLogAiAdvisorConfig.js';
import { getDefaultQuickActionUserMessage } from '../apexLogAiContext.js';
import { buildBaseSystemPrompt } from '../logiBasePrompt.js';

const LABELS = {
  debug_errors: 'debugErrors', explain_flow: 'explainFlow', soql_dml: 'soqlDml',
  test_failure: 'testFailure', limits: 'limits', suggest_fix: 'suggestFix',
  callouts: 'callouts', validations: 'validations', hotspots: 'hotspots'
};

export const APEX_LOG_ACTION_IDS = ['summarize_log', ...LOGI_QUICK_ACTION_IDS];

/** @type {import('../logiContract.js').LogiPromptDefinition[]} */
export const APEX_LOG_PROMPTS = APEX_LOG_ACTION_IDS.map((id) => ({
  id,
  surfaceId: 'logi.apex-log-viewer',
  mode: 'chat',
  dataClass: 'metadata',
  promptVersion: 1,
  labelKey: id === 'summarize_log' ? 'apexLogViewer.logi.resumeButton' : `apexLogViewer.logi.action.${LABELS[id]}`,
  descriptionKey: id === 'summarize_log' ? 'logi.framework.apexLog.summary.description' : `logi.framework.apexLog.action.${id}`,
  outputFormat: 'markdown',
  buildSystemPrompt: (ctx) => buildBaseSystemPrompt({ ...ctx, role: 'a Salesforce Apex debug-log investigation assistant' }),
  buildUserMessage: () => id === 'summarize_log'
    ? 'Summarise this log: main problem, relevant evidence, and next steps.'
    : getDefaultQuickActionUserMessage(id, 'en')
}));
