/**
 * Logi prompts for wave 1 tools (Query Explorer, Anonymous Apex, Deployments, Apex tests hub,
 * Limits, Environment status, Logs list). Owned by the wave-1 workstream.
 *
 * Each entry follows LogiPromptDefinition (shared/logi/logiContract.js). Every system prompt is
 * the framework base prompt (reply language, persona, "never invent org data", no internal tool
 * names) plus the action rules and its own output block; 'json' actions carry their own JSON
 * contract, which the registry detects so it is not appended twice.
 * Context shaping lives in ./wave1Context.js (pure, unit-tested).
 *
 * @type {import('../logiContract.js').LogiPromptDefinition[]}
 */
import { buildBaseSystemPrompt } from '../logiBasePrompt.js';
import { scrubSecrets } from './wave1Context.js';

const INSIGHT_SHAPE =
  '{"headline": string, "severity": "ok"|"info"|"warn"|"critical", ' +
  '"findings": [{"title": string, "detail": string, "evidence"?: string}], ' +
  '"nextSteps": [{"label": string, "kind": "copy"|"apply"|"open"|"ask", "payload"?: string}]}';

/** Output-format block for 'json' actions. */
function jsonFormat(extra = []) {
  return [
    'Output format: reply with ONE JSON object and nothing else (no Markdown fence, no text before or after), exactly this shape:',
    INSIGHT_SHAPE,
    '- "headline": one sentence with the conclusion (max 140 characters).',
    '- "severity": "ok" nothing to worry about, "info" informational, "warn" needs attention, "critical" blocking or urgent.',
    '- "findings": at most 6 items, most important first; "detail" is plain prose; "evidence" is a short reference taken from the context (a name, a line number, a value).',
    '- "nextSteps": at most 4 items, in the order the user should do them; "label" is short and actionable; "payload" only for "copy" and "apply" steps and holds the exact text, never wrapped in a code fence.',
    ...extra
  ].join('\n');
}

/** Output-format block for 'markdown' actions. */
function markdownFormat(extra = []) {
  return [
    'Output format: Markdown, easy to scan.',
    '- Short sections with ## / ### headings, bullets for lists, `inline code` for API names.',
    '- Do not wrap the whole answer in a code fence; use fenced blocks only for multi-line code.',
    ...extra
  ].join('\n');
}

/**
 * Shared base (persona, reply language, never invent data, no internal tool names, concise)
 * plus the action rules and output format.
 * @param {{ lang: string, persona: string, hasOrg: boolean }} ctx
 * @param {string} role
 * @param {string[]} rules
 * @param {string} format
 */
function systemPrompt(ctx, role, rules, format) {
  return [
    buildBaseSystemPrompt({ lang: ctx?.lang, persona: ctx?.persona, hasOrg: ctx?.hasOrg, role }),
    ...rules.map((rule) => '- ' + rule),
    format
  ].join('\n');
}

/** Serialises the (already redacted and budgeted) context once more through the secret scrubber. */
function userMessage(task, context, note = '') {
  const body = typeof context === 'string' ? context : JSON.stringify(scrubSecrets(context ?? {}));
  return [task, note, 'Context (JSON):', body].filter(Boolean).join('\n');
}

const hasRows = (context) => Array.isArray(context?.rows) && context.rows.length > 0;
const RECORD_RULES = [
  'Record values only appear under "rows" and may already be masked (for example [email] or ****); never try to unmask or reconstruct them.',
  'Do not repeat personal data (names, emails, phones, bank data) beyond what is strictly needed; prefer describing patterns.'
];
const NOT_EXECUTED = 'Never claim that something was executed, saved or deployed: you only propose, the user decides.';

/** @type {import('../logiContract.js').LogiPromptDefinition[]} */
export const WAVE1_PROMPTS = [
  // ---------------------------------------------------------------------------------- Query Explorer
  {
    id: 'nl_to_soql',
    surfaceId: 'logi.query-explorer',
    mode: 'assist',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave1.queryExplorer.nlToSoql.label',
    descriptionKey: 'logi.wave1.queryExplorer.nlToSoql.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(
        ctx,
        'a Salesforce SOQL/SOSL expert who turns a natural-language request into ONE valid, read-only query',
        [
          'The request is in "request". Write SOQL when "language" is "soql" and SOSL when it is "sosl".',
          'Use only object and field API names that appear under "objects" (each field line is: ApiName (type, optional ->referenceTo, optional rel=relationshipName)). Use "rel=" names to traverse relationships.',
          'If "request" is already a query, treat it as a draft: fix or complete it according to what it appears to ask and explain what changed.',
          'If the right object is not described, use a standard object you are certain about or one from "objectCatalog"; then say in a finding that its fields could not be verified and set severity "warn".',
          'SELECT only: never produce DML or any statement other than a query. No trailing semicolon. Add LIMIT 200 unless the request clearly needs every row.',
          'Resolve ambiguity with the most common interpretation and list each assumption as a finding (for example which field represents "active").',
          'Put the complete query in exactly one nextStep with kind "apply" (payload = the query text only). If the request cannot be translated, return severity "warn", explain what is missing and give no "apply" step.',
          NOT_EXECUTED
        ],
        jsonFormat()
      ),
    buildUserMessage: (context) =>
      userMessage('Write the SOQL/SOSL query that answers the natural-language request below.', context)
  },
  {
    id: 'explain_query_error',
    surfaceId: 'logi.query-explorer',
    mode: 'insight',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave1.queryExplorer.explainError.label',
    descriptionKey: 'logi.wave1.queryExplorer.explainError.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(
        ctx,
        'a Salesforce SOQL/SOSL expert who explains why a query failed and how to fix it',
        [
          'Start from the Salesforce error code and message under "error" and the failing "queryText".',
          'Check every object and field name against "objects"; when one does not exist suggest the closest valid API name. Typical causes: missing comma or quote, reserved word, wrong relationship name, field not queryable or not filterable, aggregate/GROUP BY misuse, SOSL syntax, Tooling API versus Standard API.',
          'If the likely cause is permissions (field-level security or object access), say that it must be checked in Salesforce rather than asserting it.',
          'When you are confident about the fix, include exactly one nextStep with kind "apply" whose payload is the complete corrected query (query text only, no semicolon).',
          'Use severity "warn" when the error is fixable and "critical" when the query cannot work as written.',
          NOT_EXECUTED
        ],
        jsonFormat()
      ),
    buildUserMessage: (context) => userMessage('Explain this query error and fix the query.', context)
  },
  {
    id: 'interpret_results',
    surfaceId: 'logi.query-explorer',
    mode: 'insight',
    dataClass: 'record-data',
    promptVersion: 1,
    labelKey: 'logi.wave1.queryExplorer.interpretResults.label',
    descriptionKey: 'logi.wave1.queryExplorer.interpretResults.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(
        ctx,
        'a Salesforce data analyst who interprets the result of a query for the person who ran it',
        [
          '"columns" holds statistics for the whole loaded set (type, filled percentage, distinct values); "rows" is only a SAMPLE of the first rows. Never present the sample as if it were the complete result.',
          'Report what the data shows: volume, notable patterns, outliers, empty or duplicated values and data-quality concerns. Answer the question the query implies.',
          ...RECORD_RULES,
          'Use "ask" steps for useful follow-up questions or "copy" steps for a refined query; do not use "apply".'
        ],
        jsonFormat()
      ),
    buildUserMessage: (context) =>
      userMessage(
        'Interpret the result of this query.',
        context,
        hasRows(context) ? '' : 'Note: no sample rows were shared; rely only on the column statistics and say so.'
      )
  },
  {
    id: 'explain_org_diff',
    surfaceId: 'logi.query-explorer',
    mode: 'insight',
    dataClass: 'record-data',
    promptVersion: 1,
    labelKey: 'logi.wave1.queryExplorer.explainDiff.label',
    descriptionKey: 'logi.wave1.queryExplorer.explainDiff.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(
        ctx,
        'a Salesforce data analyst who explains the differences between the results of the same query in two orgs (left and right)',
        [
          '"diff" holds the aggregate counts (identical, changed, only in one org) and "fieldChanges" the fields that differ most; "rows" holds a few sample differences.',
          'Separate meaningful differences (configuration or business data) from noise (system fields, ids, timestamps; those were already excluded and are listed in "ignoredFields").',
          'Offer likely causes as hypotheses, never as certainties (missing deployment, different test data, field-level security, record ownership).',
          'Severity: "ok" when the results are equivalent, "info" for small differences, "warn" for significant ones.',
          ...RECORD_RULES
        ],
        jsonFormat()
      ),
    buildUserMessage: (context) =>
      userMessage(
        'Explain the differences between the left and right org results of this query.',
        context,
        hasRows(context) ? '' : 'Note: no sample rows were shared; rely only on the aggregate differences and say so.'
      )
  },

  // ---------------------------------------------------------------------------------- Anonymous Apex
  {
    id: 'explain_apex_error',
    surfaceId: 'logi.anonymous-apex',
    mode: 'insight',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave1.anonymousApex.explainError.label',
    descriptionKey: 'logi.wave1.anonymousApex.explainError.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(
        ctx,
        'an Apex expert who explains compile and runtime errors of an anonymous script',
        [
          '"results" lists the failing orgs with compileProblem, line, column, exceptionMessage and exceptionStackTrace; "codeWindow" shows numbered lines around the reported line (">" marks it) and "script" is the code that ran.',
          'Explain the root cause in plain terms, point to the exact line, and say how to fix it. Mention governor limits, null handling, sharing or field-level security only when the error indicates them.',
          'In anonymous Apex, line numbers refer to the script itself. Cite them as "line N".',
          'Put a short corrected snippet in a "copy" step when it helps; otherwise use "ask" steps for follow-ups.',
          'If "editorChangedSinceRun" is true, mention that the editor no longer matches the code that failed.',
          NOT_EXECUTED
        ],
        jsonFormat()
      ),
    buildUserMessage: (context) => userMessage('Explain the error of this Apex anonymous run.', context)
  },
  {
    id: 'suggest_apex_fix',
    surfaceId: 'logi.anonymous-apex',
    mode: 'assist',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave1.anonymousApex.suggestFix.label',
    descriptionKey: 'logi.wave1.anonymousApex.suggestFix.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(
        ctx,
        'an Apex expert who fixes an anonymous script that failed',
        [
          'Return the COMPLETE corrected script in exactly one nextStep with kind "apply" (payload = the whole script as plain text, not a diff, not wrapped in a code fence).',
          'Change as little as possible: keep the author\'s logic, names and style. Fix only what the error requires.',
          'Do not add DML, callouts or any new side effect that the original script did not already have; if the original already writes data, keep it exactly as risky as it was.',
          'List each change as a finding (what changed and why). If the error cannot be fixed from the information given, say so, use severity "warn" and give no "apply" step.',
          'The script is NOT executed and NOT saved: say clearly in the headline or a finding that the user must review it and run it themselves.'
        ],
        jsonFormat()
      ),
    buildUserMessage: (context) => userMessage('Fix this Apex anonymous script.', context)
  },
  {
    id: 'draft_script',
    surfaceId: 'logi.anonymous-apex',
    mode: 'assist',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave1.anonymousApex.draftScript.label',
    descriptionKey: 'logi.wave1.anonymousApex.draftScript.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(
        ctx,
        'an Apex expert who drafts anonymous scripts from a short request',
        [
          '"request" is what the user typed in the editor: a description of the goal or partial code. Draft a complete script that does it.',
          'Prefer read-only scripts (SOQL plus System.debug). Use bulk-safe patterns: no SOQL or DML inside loops, collect ids first.',
          'If the request needs DML or callouts, declare "Boolean dryRun = true;" at the top, perform the writes only when dryRun is false, and add a "// WARNING: writes data when dryRun is false" comment. State in the headline that the script can write data.',
          'Put the complete script in exactly one nextStep with kind "apply" (payload = plain text, not wrapped in a code fence). Use severity "warn" when the script can write data, otherwise "info".',
          'List the assumptions you made as findings (object and field names you could not verify, test data needed).',
          NOT_EXECUTED
        ],
        jsonFormat()
      ),
    buildUserMessage: (context) => userMessage('Draft an Apex anonymous script for this request.', context)
  },

  // ---------------------------------------------------------------------------------- Deployments
  {
    id: 'explain_deploy_failure',
    surfaceId: 'logi.deploy-status',
    mode: 'insight',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave1.deployStatus.explainFailure.label',
    descriptionKey: 'logi.wave1.deployStatus.explainFailure.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(
        ctx,
        'a Salesforce release engineer who explains why a deployment or validation failed and in which order to fix it',
        [
          'Use "componentFailures", "testFailures", "coverageWarnings", "errorMessage" and "counts"; "omitted" says how many failures were not included (mention it when above zero). "deployment.mode" tells validate from deploy.',
          'Group failures that share a cause (one missing field often breaks many components) and cite the component, class or method as evidence.',
          'Order the fix plan: blocking component or compile errors first (dependencies before dependants), then failing tests, then coverage warnings. Each nextStep is one ordered action; use "copy" only for exact text to reuse.',
          'Distinguish "the component is wrong" from "the target org is missing a dependency" only when the message supports it.',
          'Severity "critical" when the deployment is blocked, "warn" when only tests or coverage fail.'
        ],
        jsonFormat()
      ),
    buildUserMessage: (context) => userMessage('Explain why this deployment failed and give an ordered fix plan.', context)
  },
  {
    id: 'team_summary',
    surfaceId: 'logi.deploy-status',
    mode: 'insight',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave1.deployStatus.teamSummary.label',
    descriptionKey: 'logi.wave1.deployStatus.teamSummary.description',
    outputFormat: 'markdown',
    buildSystemPrompt: (ctx) =>
      systemPrompt(
        ctx,
        'a Salesforce release engineer who writes a short deployment summary the user can paste into a team channel or ticket',
        [
          'Include: outcome (deploy or validation, succeeded or failed), the key figures (components and tests with errors), the failures grouped by cause, and the next actions with an owner-neutral wording.',
          'Maximum 180 words. No raw stack traces, no secrets, no ids other than the deployment id.',
          'Do not speculate about causes that the context does not support.'
        ],
        markdownFormat(['- Start with a one-line status, then at most three short sections.'])
      ),
    buildUserMessage: (context) => userMessage('Write the team summary of this deployment.', context)
  },

  // ---------------------------------------------------------------------------------- Apex tests hub
  {
    id: 'explain_test_failure',
    surfaceId: 'logi.apex-tests',
    mode: 'insight',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave1.apexTests.explainFailure.label',
    descriptionKey: 'logi.wave1.apexTests.explainFailure.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(
        ctx,
        'an Apex testing expert who explains why tests fail and how to fix them',
        [
          '"failures" holds ApexTestResult data (class, method, outcome, message, stackTrace); "testSource.window" is numbered test-class code around the first failing line when available.',
          'For each distinct failure give the probable cause (assertion mismatch, missing test data, unhandled exception, governor limit, mixed DML, order dependency, API-version behaviour) and the concrete fix. Cite Apex source lines as "line N in ClassName", never as L123.',
          'Say when the trace is not enough to be sure, and what to look at next. If "omittedFailures" is above zero, mention that more tests failed than shown.',
          NOT_EXECUTED
        ],
        jsonFormat()
      ),
    buildUserMessage: (context) => userMessage('Explain these Apex test failures.', context)
  },
  {
    id: 'group_failures',
    surfaceId: 'logi.apex-tests',
    mode: 'insight',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave1.apexTests.groupFailures.label',
    descriptionKey: 'logi.wave1.apexTests.groupFailures.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(
        ctx,
        'an Apex testing expert who groups failing tests by shared root cause',
        [
          '"groups" already clusters failures by the shape of their message (signature, count, classes, example methods, top frame); "failures" lists each failure as Class.method: message.',
          'Merge groups that clearly have the same cause and split ones that do not. Name each group by its probable cause. Never assign a failure to a group that the context does not support.',
          'One finding per group: title = cause, detail = what is common, evidence = number of tests and main classes. Order by impact (number of failing tests).',
          'nextSteps: the order in which to attack the groups (fix the group that unblocks the most tests first).'
        ],
        jsonFormat()
      ),
    buildUserMessage: (context) => userMessage('Group these failing Apex tests by root cause.', context)
  },
  {
    id: 'suggest_tests',
    surfaceId: 'logi.apex-tests',
    mode: 'assist',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave1.apexTests.suggestTests.label',
    descriptionKey: 'logi.wave1.apexTests.suggestTests.description',
    outputFormat: 'markdown',
    buildSystemPrompt: (ctx) =>
      systemPrompt(
        ctx,
        'an Apex testing expert who suggests test methods that cover lines of a class that are not covered yet',
        [
          '"uncoveredLines" lists the uncovered line ranges and "sourceExcerpt" the numbered source around them ("!" marks an uncovered line, ":" a context line).',
          'Write test methods (or a complete test class) in ONE fenced ```apex block: @isTest, create all data inside the test (no @SeeAllData), Test.startTest()/Test.stopTest() where useful, and System.Assert checks that prove behaviour.',
          'Before the code, add a short list that maps each test method to the uncovered lines it exercises. State assumptions about fields and required data you could not verify.',
          'These are suggestions only: nothing is created or deployed. Say that the user must review them and add them to the org themselves.'
        ],
        markdownFormat()
      ),
    buildUserMessage: (context) => userMessage('Suggest Apex tests for the uncovered lines of this class.', context)
  },

  // ---------------------------------------------------------------------------------- Limits
  {
    id: 'interpret_limits',
    surfaceId: 'logi.org-limits',
    mode: 'insight',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave1.orgLimits.interpret.label',
    descriptionKey: 'logi.wave1.orgLimits.interpret.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(
        ctx,
        'a Salesforce platform administrator who interprets org limits and prioritises them by severity',
        [
          'Each entry of "limits" has max, remaining, used, pct (percent used) and level ("ok", "warn", "critical"), already computed against the user\'s warning threshold ("warningThresholdPercent"). Do not recompute levels; use them as given.',
          'The headline severity is the worst level present ("critical" > "warn" > "ok"). One finding per critical or warn limit, highest percentage first, with the percentage, what remains and why it matters; group the healthy ones in a single "ok" finding.',
          'In compare mode ("mode": "compare") say which org is closer to the limit and by how much.',
          'Do not guess what consumes a limit; suggest where to look (usage reports, Event Monitoring, setup pages) and make follow-ups "ask" steps.',
          'Limits with zero usage were left out on purpose.'
        ],
        jsonFormat()
      ),
    buildUserMessage: (context) => userMessage('Interpret these Salesforce org limits.', context)
  },

  // ---------------------------------------------------------------------------------- Environment status
  {
    id: 'explain_incident_impact',
    surfaceId: 'logi.environment-status',
    mode: 'insight',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave1.environmentStatus.explainImpact.label',
    descriptionKey: 'logi.wave1.environmentStatus.explainImpact.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(
        ctx,
        'a Salesforce platform administrator who explains how Trust incidents and maintenances affect the user\'s environments',
        [
          '"environments" is ordered worst first; each has trustHealth (major, minor, maintenance, operational, unknown), active incidents with affected services, and the next maintenance window. "summary" has the totals.',
          'Say which environments are affected, which services, and what that means in practice (for example avoid deploying or running long jobs during maintenance). Keep the times exactly as given (UTC ISO) and never invent an estimated resolution time.',
          'Severity: "critical" for a major incident, "warn" for minor incidents or maintenance close in time, "ok" when everything is operational.',
          'Use "ask" steps for follow-ups; do not tell the user to open links.'
        ],
        jsonFormat()
      ),
    buildUserMessage: (context) => userMessage('Explain the impact of these Salesforce Trust incidents on my environments.', context)
  },

  // ---------------------------------------------------------------------------------- Logs list
  {
    id: 'triage_logs',
    surfaceId: 'logi.debug-log',
    mode: 'insight',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave1.debugLog.triage.label',
    descriptionKey: 'logi.wave1.debugLog.triage.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(
        ctx,
        'a Salesforce developer who triages a list of Apex debug logs and recommends which ones to open first',
        [
          'You only see the list columns (status, start time, duration, operation, user, size and, when known, type/name/method). You do NOT see log contents: never claim what happens inside a log.',
          '"aggregates" summarises the whole loaded list; "logs" is the selection (failures first, then slowest). Rank by: non-success status, long duration, repeated operations and users, large size.',
          'One finding per log or cluster worth opening, with the log Id as evidence and the reason. Add a finding for patterns (for example the same operation failing repeatedly).',
          'In nextSteps use kind "apply" for a specific log (payload = that log Id exactly as in the context and nothing else, label = why open it); applying only opens the log for reading. Keep it to at most 4 steps. Never use kind "open" here.',
          'If nothing looks abnormal, say so with severity "ok".'
        ],
        jsonFormat()
      ),
    buildUserMessage: (context) => userMessage('Triage these debug logs and tell me which to open first.', context)
  }
];

/** Prompt definitions grouped by surface id (handy for tests and the surface registration). */
export const WAVE1_ACTIONS_BY_SURFACE = Object.freeze(
  WAVE1_PROMPTS.reduce((acc, prompt) => {
    (acc[prompt.surfaceId] ||= []).push(prompt.id);
    return acc;
  }, /** @type {Record<string, string[]>} */ ({}))
);
