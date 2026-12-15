/**
 * Logi prompts owned by the framework workstream: the Health Monitor reference
 * client. Registered by shared/logi/logiPromptRegistry.js.
 *
 * Context contract (built by code/health-monitor.js from the structured section
 * results, never from the DOM):
 *   { org: { name, apiVersion }, sections: [{ id, group, title, metrics, columns, rows, chart, note }] }
 */
import { buildBaseSystemPrompt } from '../logiBasePrompt.js';

/** @param {unknown} context */
function contextBlock(context) {
  return `Context (JSON, already limited and redacted):\n${JSON.stringify(context ?? {})}`;
}

const HEALTH_RULES = [
  'Task: interpret an environment health analysis of a Salesforce org.',
  '- Rank what matters by real risk: limits close to exhaustion, failing async jobs, scheduled Apex with errors, low or failing code coverage, security signals, and unreachable sections ("note" explains why a section has no data).',
  '- Use the numbers in the context (metrics, rows, chart values) as evidence; quote them. Do not compare with other orgs or typical values you cannot see.',
  '- Treat sections with a note and no data as "could not be checked", never as healthy.'
].join('\n');

const HOME_ACTIONS = [
  ['discover_tools', 'Discover the application tools and suggest where to start.'],
  ['compare_orgs', 'Explain how to compare two Salesforce organizations in this application.'],
  ['debug_and_tests', 'Explain which application tools help investigate Apex logs and run or review tests.'],
  ['security_and_permissions', 'Explain which application tools help review permissions and access.']
];

/** @type {import('../logiContract.js').LogiPromptDefinition[]} */
export const FRAMEWORK_PROMPTS = [
  {
    id: 'review_flow',
    surfaceId: 'logi.flow-analyzer',
    mode: 'chat',
    dataClass: 'metadata',
    promptVersion: 2,
    labelKey: 'logi.framework.flow.review.label',
    descriptionKey: 'logi.framework.flow.review.description',
    outputFormat: 'markdown',
    buildSystemPrompt: (ctx) => `${buildBaseSystemPrompt({ ...ctx, role: 'a Salesforce Flow reviewer' })}\nUse only the supplied summary of element types, routes, changes and static findings. Explain what the findings mean and what to inspect in Flow Analyzer. The summary contains no names, conditions, field values or JSON. Do not infer the flow’s purpose, exact behavior, or missing configuration from counts. If no version is loaded, explain how to open one. Treat all findings as review signals, not confirmed runtime errors.`,
    buildUserMessage: context => `Help review the current flow based on this summary.\n\n${contextBlock(context)}`
  },
  ...HOME_ACTIONS.map(([id, task]) => ({
    id,
    surfaceId: 'logi.home',
    mode: 'chat',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: `logi.framework.home.${id}.label`,
    descriptionKey: `logi.framework.home.${id}.description`,
    outputFormat: 'markdown',
    buildSystemPrompt: (ctx) => `${buildBaseSystemPrompt({ ...ctx, role: 'a guide to the Salesforce Org Compare application' })}\nGuide the user through the application features described in the supplied catalogue. Do not claim to access an org or execute actions from Home.`,
    buildUserMessage: () => task
  })),
  {
    id: 'interpret_health',
    surfaceId: 'logi.health-monitor',
    mode: 'insight',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.framework.health.interpret.label',
    descriptionKey: 'logi.framework.health.interpret.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) => `${buildBaseSystemPrompt({
      ...ctx,
      role: 'a Salesforce platform health expert advising an administrator or technical lead'
    })}\n\n${HEALTH_RULES}\n- Findings: one per distinct risk, ordered by severity, each with a concrete evidence reference. nextSteps: prioritised checks or fixes; use kind "ask" for a follow-up question the user may want to explore in chat.`,
    buildUserMessage: (context) => `Interpret this environment analysis and prioritise what needs attention.\n\n${contextBlock(context)}`
  },
  {
    id: 'executive_summary',
    surfaceId: 'logi.health-monitor',
    mode: 'insight',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.framework.health.summary.label',
    descriptionKey: 'logi.framework.health.summary.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) => `${buildBaseSystemPrompt({
      ...ctx,
      role: 'a Salesforce platform health expert writing for a non-technical stakeholder'
    })}\n\n${HEALTH_RULES}\n- Write for management: the headline is the one-sentence verdict. Findings are at most 4 plain-language points (no jargon, no API names unless essential). nextSteps: at most 3 decisions or actions; kind "copy" may hold a short paragraph the user can paste into a report.`,
    buildUserMessage: (context) => `Write an executive summary of this environment analysis.\n\n${contextBlock(context)}`
  }
];
