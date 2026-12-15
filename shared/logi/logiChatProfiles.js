import { getTranslationDictionaries } from '../i18n.js';
import { listLogiPrompts } from './logiPromptRegistry.js';
import { listLogiOperations } from './logiOperations.js';

const SURFACE_ROLES = Object.freeze({
  'logi.home': 'guide to the Salesforce Org Compare application, its navigation and available features',
  'logi.query-explorer': 'Salesforce SOQL, schema and query-result assistant',
  'logi.anonymous-apex': 'Salesforce Anonymous Apex coding and error-analysis assistant',
  'logi.deploy-status': 'Salesforce deployment diagnostics assistant',
  'logi.apex-tests': 'Salesforce Apex testing and coverage assistant',
  'logi.org-limits': 'Salesforce org capacity and governor-limits assistant',
  'logi.environment-status': 'Salesforce Trust and environment-status assistant',
  'logi.debug-log': 'Salesforce debug-log triage assistant',
  'logi.comparator': 'Salesforce metadata comparison and release-analysis assistant',
  'logi.permission-diff': 'Salesforce effective-access and permission-risk assistant',
  'logi.permission-access': 'Salesforce least-privilege configuration assistant',
  'logi.metadata-type-compare': 'Salesforce metadata inventory drift assistant',
  'logi.custom-settings-compare': 'Salesforce custom-settings comparison assistant',
  'logi.custom-metadata-compare': 'Salesforce custom-metadata comparison assistant',
  'logi.record-compare': 'Salesforce record comparison assistant',
  'logi.apex-coverage': 'Salesforce Apex coverage comparison assistant',
  'logi.field-dependency': 'Salesforce picklist dependency assistant',
  'logi.flow-analyzer': 'Salesforce Flow review assistant using counts and categories of elements, changes and static findings',
  'logi.setup-audit-trail': 'Salesforce Setup Audit Trail and change-risk assistant',
  'logi.dependency-explorer': 'Salesforce metadata dependency and impact assistant',
  'logi.object-describe': 'Salesforce object schema and documentation assistant',
  'logi.rest-explorer': 'Salesforce REST API request and response assistant',
  'logi.data-import': 'Salesforce data import, mapping and row-quality assistant',
  'logi.bulk-monitor': 'Salesforce Bulk API failure-analysis assistant',
  'logi.event-monitor': 'Salesforce platform-event stream assistant',
  'logi.field-history': 'Salesforce field-history narrative assistant',
  'logi.package-xml': 'Salesforce package.xml manifest assistant',
  'logi.code-edit': 'Salesforce Apex and Visualforce code assistant',
  'logi.code-edit-lightning': 'Salesforce LWC and Aura code assistant',
  'logi.health-monitor': 'Salesforce environment health and risk assistant',
  'logi.apex-log-viewer': 'Salesforce Apex debug-log investigation assistant',
  'logi.apex-source-viewer': 'Salesforce Apex source code reader'
});

const APEX_LOG_CAPABILITIES = Object.freeze([
  { id: 'debug_errors', label: 'Debug errors and exceptions', description: 'Find the root exception and its evidence.' },
  { id: 'explain_flow', label: 'Explain execution flow', description: 'Explain the transaction path and important branches.' },
  { id: 'soql_dml', label: 'Analyse SOQL and DML', description: 'Review database activity, duplicates and hotspots.' },
  { id: 'test_failure', label: 'Explain test failure', description: 'Trace an Apex test failure to its likely cause.' },
  { id: 'limits', label: 'Review limits', description: 'Review governor-limit pressure and risk.' },
  { id: 'suggest_fix', label: 'Suggest a fix', description: 'Suggest a practical correction grounded in the log.' }
]);

// Only single-org, read-only diagnostic snapshots are eligible. Comparison
// surfaces may contain a second organization and must not be read implicitly.
export const LOGI_RELATED_DIAGNOSTIC_SURFACES = Object.freeze([
  'logi.apex-tests', 'logi.org-limits'
]);
export const LOGI_LOCAL_EDITOR_SURFACES = Object.freeze(['logi.anonymous-apex', 'logi.code-edit', 'logi.code-edit-lightning']);
export const LOGI_NAVIGABLE_SURFACES = Object.freeze(Object.keys(SURFACE_ROLES).filter((id) =>
  !['logi.home', 'logi.health-monitor', 'logi.apex-log-viewer', 'logi.apex-source-viewer'].includes(id)));

/**
 * One registry-backed chat profile for the active product surface. UI labels come
 * from the same prompt definitions as the former one-shot buttons.
 * @param {string} surfaceId
 * @param {'es'|'en'|string} [lang]
 */
export function getLogiChatProfile(surfaceId, lang = 'en') {
  const id = String(surfaceId || '');
  const bucket = String(lang).toLowerCase().startsWith('es') ? 'es' : 'en';
  const dictionaries = getTranslationDictionaries();
  const prompts = listLogiPrompts(id);
  const capabilities = prompts.map((prompt) => ({
    id: prompt.id,
    label: dictionaries[bucket]?.[prompt.labelKey] || prompt.id,
    description: dictionaries[bucket]?.[prompt.descriptionKey] || '',
    dataClass: prompt.dataClass,
    mode: prompt.mode,
    promptVersion: prompt.promptVersion,
    canApply: prompt.mode === 'assist'
  }));
  if (!capabilities.length && id === 'logi.apex-log-viewer') capabilities.push(...APEX_LOG_CAPABILITIES);
  return {
    surfaceId: id,
    role: SURFACE_ROLES[id] || 'Salesforce product assistant',
    capabilities,
    canInspect: capabilities.length > 0
  };
}

/** @param {ReturnType<typeof getLogiChatProfile>} profile */
export function buildLogiChatProfileInstructions(profile) {
  if (!profile?.surfaceId) return '';
  if (profile.surfaceId === 'logi.home') {
    return '\n\nHOME: You are the guide to Salesforce Org Compare. If the user directly requests an operation in a named tool and the operation capability is supplied, use it. Describe what actually happened based on the result.';
  }
  const capabilities = profile.capabilities
    .map((item) => `- ${item.id}: ${item.description || item.label}`)
    .join('\n');
  return `\n\nACTIVE PRODUCT CONTEXT\nYou are acting as a ${profile.role}.\nThe active surface is ${profile.surfaceId}. Do not answer as a debug-log advisor unless this surface is the Apex Log Viewer.\nAvailable contextual capabilities:\n${capabilities || '- No extra contextual capability is available.'}\n- For a free-form question, use inspect_active_tool when current structured context is insufficient. Choose only an action_id listed above.\n- For a multi-tool diagnosis, inspect related diagnostic snapshots only when relevant. They may be missing or stale; distinguish evidence from assumptions, and explain how to load missing results in the extension. Never claim a comparison, test or diagnostic ran unless the tool result confirms it.\n- Never expose action ids, function names, prompt names or other internal implementation details.\n- Use apply_active_tool_change only after the user explicitly asks to create, edit, fix, insert or apply content. It edits a local buffer only.\n- Request execution only when the user explicitly asks for it. A named Apex test class or Class.method is the target of a test run even if absent from the current panel or selection. The application checks risk permissions, sandbox autonomy, read-only mode and confirmations.`;
}

/**
 * OpenAI-compatible local tools for the active surface. Their execution stays in
 * the UI process because only it owns the current structured panel state.
 * @param {ReturnType<typeof getLogiChatProfile>} profile
 * @param {{ canApply?: boolean, canNavigate?: boolean, enableOperations?: boolean }} [opts]
 */
export function buildLogiSurfaceToolDefinitions(profile, opts = {}) {
  const ids = (profile?.capabilities || []).map((item) => item.id).filter(Boolean);
  if ((!ids.length && profile.surfaceId !== 'logi.apex-source-viewer') || (profile.surfaceId === 'logi.home' && !opts.canNavigate)) return [];
  const tools = profile.surfaceId === 'logi.home' ? [] : [{
    type: 'function',
    function: {
      name: 'inspect_active_tool',
      description: 'Read the current structured state of the active product tool for one supported intent. Use this instead of guessing.',
      parameters: {
        type: 'object',
        properties: {
          action_id: { type: 'string', enum: ids },
          reason: { type: 'string', description: 'Short reason why this context is needed.' }
        },
        required: ['action_id', 'reason']
      }
    }
  }];
  const related = LOGI_RELATED_DIAGNOSTIC_SURFACES.filter((id) => id !== profile.surfaceId);
  if (related.length && profile.surfaceId !== 'logi.home') tools.push({
    type: 'function',
    function: {
      name: 'inspect_related_diagnostic',
      description: 'Read an existing diagnostic snapshot from another tool in the same organization. It does not navigate, run tests or refresh data. Available capabilities: ' + related.map((id) => `${id}: ${getLogiChatProfile(id).capabilities.map((item) => item.id).join(', ')}`).join('; '),
      parameters: {
        type: 'object',
        properties: {
          surface_id: { type: 'string', enum: related },
          action_id: { type: 'string', description: 'A capability listed for the chosen surface.' }
        },
        required: ['surface_id', 'action_id'],
        additionalProperties: false
      }
    }
  });
  if (opts.canNavigate) tools.push({
    type: 'function',
    function: {
      name: 'open_product_tool',
      description: 'Navigate to a product tool only when the user explicitly asks to open that specific tool. Navigation is queued until the answer finishes and does not run the tool. Do not claim navigation completed until it actually happens.',
      parameters: {
        type: 'object',
        properties: { surface_id: { type: 'string', enum: LOGI_NAVIGABLE_SURFACES } },
        required: ['surface_id'],
        additionalProperties: false
      }
    }
  });
  if (opts.canApply) {
    const editableBuffer = LOGI_LOCAL_EDITOR_SURFACES.includes(profile.surfaceId);
    const applyIds = profile.capabilities.filter((item) => item.canApply && !(editableBuffer && item.id === 'generate_test')).map((item) => item.id);
    if (editableBuffer) applyIds.push('edit_current_buffer');
    if (applyIds.length) tools.push({
      type: 'function',
      function: {
        name: 'apply_active_tool_change',
        description: 'Apply user-requested content to the active local editor or form. For edit_current_buffer provide the complete replacement for the current file, not a partial snippet or a different file such as a new test unless the user specifically asks to replace the current buffer. Never executes, deploys or writes it to Salesforce.',
        parameters: {
          type: 'object',
          properties: {
            action_id: { type: 'string', enum: applyIds },
            payload: { type: 'string', description: 'Complete validated replacement or insertion payload.' }
          },
          required: ['action_id', 'payload']
        }
      }
    });
  }
  if ((!opts.access || opts.access.execute === true) && (profile.surfaceId === 'logi.anonymous-apex' || profile.surfaceId === 'logi.apex-tests')) {
    tools.push({
      type: 'function',
      function: {
        name: 'request_current_execution',
        description: profile.surfaceId === 'logi.anonymous-apex'
          ? 'Request execution of the current Anonymous Apex editor buffer, only after an explicit user request. The application enforces risk permissions and confirmations.'
          : 'Run the exact Apex test scope requested by the user: named classes or Class.method, the current selection, or explicitly all local tests. The application resolves the scope and checks permissions. Use the actual result to explain what happened.',
        parameters: { type: 'object', properties: {}, additionalProperties: false }
      }
    });
  }
  if (profile.surfaceId === 'logi.metadata-type-compare' && (!opts.access || opts.access.compare)) tools.push({
    type: 'function',
    function: {
      name: 'run_selected_comparison',
      description: 'Run the current metadata type comparison using the two organizations and metadata type already selected in the UI, only when the user explicitly requests a comparison. This reads Salesforce and does not deploy or write.',
      parameters: { type: 'object', properties: {}, additionalProperties: false }
    }
  });
  const operations = opts.enableOperations ? listLogiOperations().filter(({ id, surfaceId }) => surfaceId === profile.surfaceId
    ? (!opts.access || opts.access.operations?.includes(id))
    : opts.canNavigate) : [];
  if (operations.length) tools.push({
    type: 'function',
    function: {
      name: 'run_product_operation',
      description: 'Carry out a directly requested operation and read its actual result. For named Apex tests, use run_tests from any panel. The application looks up the exact class or Class.method in Salesforce. Other operations use the current selection in the named panel and require the user to name the panel if it is inactive. For a request to edit and run, apply or navigate first. Report queued work as queued and never retry writes automatically. Operations: ' +
        operations.map(({ id, description }) => `${id}: ${description}`).join('; '),
      parameters: {
        type: 'object',
        properties: {
          operation_id: { type: 'string', enum: operations.map(({ id }) => id) },
          target: { type: 'string', description: 'For trace creation, the exact user name mentioned by the human, or absent for the prepared form.' }
        },
        required: ['operation_id'],
        additionalProperties: false
      }
    }
  });
  return tools;
}

export function validateLogiChatProfiles(surfaceIds = Object.keys(SURFACE_ROLES)) {
  const errors = [];
  const dictionaries = getTranslationDictionaries();
  for (const id of surfaceIds) {
    const profile = getLogiChatProfile(id, 'en');
    if (!profile.role) errors.push(`${id}: missing role`);
    if (!profile.capabilities.length) errors.push(`${id}: missing capabilities`);
    for (const prompt of listLogiPrompts(id)) {
      for (const lang of ['es', 'en']) {
        if (!dictionaries[lang]?.[prompt.labelKey]) errors.push(`${id}/${prompt.id}: missing ${lang} label`);
        if (!dictionaries[lang]?.[prompt.descriptionKey]) errors.push(`${id}/${prompt.id}: missing ${lang} description`);
      }
    }
  }
  return errors;
}
