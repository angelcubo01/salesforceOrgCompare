/**
 * Logi prompts for wave 3 tools (Setup Audit Trail, metadata dependencies, object describe, REST
 * Explorer, Data import, Bulk API monitor, Event monitor, Field history, Generate package.xml and
 * the Apex / Lightning code editors). Owned by the wave-3 workstream.
 *
 * Each entry follows LogiPromptDefinition (shared/logi/logiContract.js). Every system prompt is
 * the framework base prompt (persona, reply language, "never invent org data", no internal tool
 * names, concise) plus the action rules. `outputFormat: 'json'` actions do NOT repeat the
 * LogiInsight contract: logiPromptRegistry.composeLogiSystemPrompt appends it once. 'markdown'
 * actions carry their own format block.
 * Context shaping lives in ./wave3Context.js (pure, unit-tested).
 *
 * @type {import('../logiContract.js').LogiPromptDefinition[]}
 */
import { buildBaseSystemPrompt } from '../logiBasePrompt.js';
import { WAVE3_SURFACE_IDS } from './wave3Context.js';

export { WAVE3_SURFACE_IDS };

const MAX_USER_MESSAGE_CHARS = 90_000;

/** Output-format block for 'markdown' actions. */
const MARKDOWN_FORMAT = [
  'Output format: Markdown, easy to scan.',
  '- Short sections with ## / ### headings, bullets for lists, `inline code` for API names.',
  '- Do not wrap the whole answer in a code fence and do not reply with JSON; use fenced blocks only for code.'
].join('\n');

/** Rules for every action that may receive record values. */
const RECORD_RULES = [
  'Record values only appear under "rows" and may already be masked (for example [email], [phone] or [iban]); never try to unmask or reconstruct them.',
  'If "rows" is missing or reports that rows were not sent, the user did not share record values: work from the counts and aggregates and say what you could not check.',
  'Do not repeat personal data (names, emails, phones, bank data) beyond what is strictly needed; prefer describing patterns.'
];

const NOT_EXECUTED =
  'Never claim that something was executed, saved, imported, retrieved or deployed: you only propose, the user decides.';

/**
 * @param {{ lang?: string, persona?: string, hasOrg?: boolean }} ctx
 * @param {string} role
 * @param {string[]} rules
 * @param {string} [format] extra output block ('markdown' actions only)
 */
function systemPrompt(ctx, role, rules, format = '') {
  return [
    buildBaseSystemPrompt({ lang: ctx?.lang, persona: ctx?.persona, hasOrg: ctx?.hasOrg, role }),
    ...rules.map((rule) => `- ${rule}`),
    format
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * @param {string} task
 * @param {unknown} context already budgeted and redacted by the framework
 */
function userMessage(task, context) {
  let body;
  if (typeof context === 'string') {
    body = context;
  } else {
    try {
      body = JSON.stringify(context ?? {});
    } catch {
      body = '{}';
    }
  }
  if (body.length > MAX_USER_MESSAGE_CHARS) body = `${body.slice(0, MAX_USER_MESSAGE_CHARS)}...[truncated]`;
  return `${task}\n\nContext (JSON):\n${body}`;
}

const AUDIT_ROLE = 'a Salesforce administrator and auditor who reads the Setup Audit Trail';
const AUDIT_RULES = [
  'The context lists the Setup changes after the user filters ("changes", newest first; "totalChanges" can be larger than "shownChanges") and aggregates over all of them ("byUser", "bySection", "byAction"). "display" is the text Salesforce records for the change; "window" is the covered period.'
];

const IMPORT_ROLE = 'a Salesforce data specialist helping with a data import (insert, update, upsert or delete)';

/**
 * Prompts shared by the Apex editor and the Lightning editor.
 * @param {string} surfaceId
 * @param {'apex' | 'lightning'} flavor
 */
function codeEditPrompts(surfaceId, flavor) {
  const subject =
    flavor === 'apex'
      ? 'The code is Salesforce Apex (a class or trigger).'
      : 'The code is a Lightning Web Component (JavaScript, HTML, CSS and meta XML) or an Aura bundle; "files" lists its files.';
  const lineNote =
    'Line and column numbers are 1-based. Code is given as numbered lines ("12| code"); a ">>" prefix marks the line a problem points to.';
  return [
    {
      id: 'explain_compile_error',
      surfaceId,
      mode: 'insight',
      dataClass: 'metadata',
      promptVersion: 1,
      labelKey: 'logi.wave3.codeEdit.explainCompileError.label',
      descriptionKey: 'logi.wave3.codeEdit.explainCompileError.description',
      outputFormat: 'json',
      buildSystemPrompt: (ctx) =>
        systemPrompt(ctx, 'a Salesforce developer who explains deploy and compile errors', [
          subject,
          lineNote,
          'The context holds the problems reported by the last deploy or validation ("problems": file, type, line, column, message), a numbered code excerpt around each ("excerpts") and "otherProblems" for other components (no code). "deploy.codeFrom" says which version of the code the line numbers refer to; if "deploy.editorChangedSinceDeploy" is true the editor has changed since, so tell the user the lines may have moved.',
          'Explain each problem: what the message means, the cause visible in the excerpt, and the exact fix. Quote the reported line and column. Never claim a line contains something that is not in the excerpt; if there is no excerpt for a problem, say so and explain from the message alone.',
          'Put corrected code in a nextStep with kind "copy" (payload = the corrected snippet only). severity "critical" when the deploy cannot succeed as it is.',
          NOT_EXECUTED
        ]),
      buildUserMessage: (context) =>
        userMessage('Explain these compile or deploy problems and how to fix them.', context)
    },
    {
      id: 'review_code',
      surfaceId,
      mode: 'insight',
      dataClass: 'metadata',
      promptVersion: 1,
      labelKey: 'logi.wave3.codeEdit.reviewCode.label',
      descriptionKey: 'logi.wave3.codeEdit.reviewCode.description',
      outputFormat: 'markdown',
      buildSystemPrompt: (ctx) =>
        systemPrompt(
          ctx,
          'a senior Salesforce developer doing a code review',
          [
            subject,
            lineNote,
            'Review only the code shown; it may be truncated (see "truncated" and each file "shownLines" against "lineCount"). Do not comment on code you cannot see.',
            'Sections (skip any with nothing to report): Summary; Bugs and risks (cite line numbers); ' +
              (flavor === 'apex'
                ? 'Governor limits and bulkification (SOQL or DML inside loops, unbounded queries, recursion); Security (CRUD and FLS, sharing, SOQL injection, hard-coded ids or secrets); '
                : 'Performance and reactivity (unnecessary re-renders, wire misuse, event handling); Security (Locker, XSS, hard-coded ids or secrets); Accessibility; ') +
              'Maintainability; Suggested changes (short snippets).',
            NOT_EXECUTED
          ],
          MARKDOWN_FORMAT
        ),
      buildUserMessage: (context) => userMessage('Review this code.', context)
    },
    {
      id: 'generate_test',
      surfaceId,
      mode: 'assist',
      dataClass: 'metadata',
      promptVersion: 1,
      labelKey: flavor === 'apex' ? 'logi.wave3.codeEdit.generateTest.label' : 'logi.wave3.codeEdit.generateJest.label',
      descriptionKey: flavor === 'apex' ? 'logi.wave3.codeEdit.generateTest.description' : 'logi.wave3.codeEdit.generateJest.description',
      outputFormat: 'markdown',
      buildSystemPrompt: (ctx) =>
        systemPrompt(
          ctx,
          flavor === 'apex' ? 'a Salesforce developer who writes Apex tests' : 'a Salesforce developer who writes Lightning component tests',
          [
            subject,
            lineNote,
            flavor === 'apex'
              ? 'Write one Apex test class for the code shown: @IsTest, no SeeAllData, test data created inside the test (a @TestSetup method when useful), bulk scenarios of 200 records where the code handles collections, positive and negative cases, Test.startTest()/Test.stopTest() around the call and meaningful Assert statements. Only call methods and use fields that exist in the code shown; never invent org-specific fields or record types: use placeholders and say so.'
              : 'Write a Jest test (@salesforce/sfdx-lwc-jest) for the Lightning Web Component shown: create the element, append it to the document, cover rendering, public properties and events, and clean up after each test. For an Aura bundle recommend testing its Apex controller instead and say so. Only use members that exist in the code shown.',
            'Reply with one fenced code block containing the whole test, then at most five short bullets on what it covers and what still needs manual setup.',
            'The test is only shown to the user to copy; it is not added to the editor or the org.'
          ],
          MARKDOWN_FORMAT
        ),
      buildUserMessage: (context) => userMessage('Generate a test for this code.', context)
    }
  ];
}

/** @type {import('../logiContract.js').LogiPromptDefinition[]} */
export const WAVE3_PROMPTS = [
  // ------------------------------------------------------------------------ Setup Audit Trail
  {
    id: 'summarize_window',
    surfaceId: WAVE3_SURFACE_IDS.setupAuditTrail,
    mode: 'insight',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave3.setupAudit.summarizeWindow.label',
    descriptionKey: 'logi.wave3.setupAudit.summarizeWindow.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(ctx, AUDIT_ROLE, [
        ...AUDIT_RULES,
        'Summarize the period: group the changes by theme (security and access, data model, automation and code, integrations, UI and other) and point out who made most changes and any burst of activity.',
        'The headline states the period ("window") and the number of changes. Use severity "info" unless the changes themselves justify "warn".',
        'One finding per theme: title = the theme, detail = what changed and who, evidence = one representative "Section - Action" with its time. Do not speculate about intent.',
        'Add one nextStep with kind "copy" whose payload is a short plain-text change-log paragraph the user can paste.'
      ]),
    buildUserMessage: (context) =>
      userMessage('Summarize these Setup Audit Trail changes for the selected period.', context)
  },
  {
    id: 'flag_risky_changes',
    surfaceId: WAVE3_SURFACE_IDS.setupAuditTrail,
    mode: 'insight',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave3.setupAudit.flagRisky.label',
    descriptionKey: 'logi.wave3.setupAudit.flagRisky.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(ctx, AUDIT_ROLE, [
        ...AUDIT_RULES,
        'Flag changes with security or stability risk, for example: profile or permission set changes (especially Modify All Data, View All Data, Author Apex), sharing settings and org-wide defaults, login IP ranges, session or password policies, MFA, connected apps and OAuth, remote site settings, trusted URLs and named credentials, user activation, freezing or role changes, deleting or renaming fields and objects, and Apex, trigger or flow deployments. Changes marked "riskKeyword" matched a keyword only; confirm from the text.',
        'Judge only from "section", "action" and "display". If a change might be risky but the text is not conclusive, say so instead of asserting it.',
        'severity "critical" only when a flagged change plausibly widens access or weakens security; "warn" for other risky changes; "ok" when nothing risky is visible.',
        'Each finding: title = the risky change, detail = why it matters, evidence = "Section - Action - user - time" taken from the data. Order from most to least severe.',
        'Add one nextStep with kind "copy" and a short review checklist as payload.'
      ]),
    buildUserMessage: (context) =>
      userMessage('Flag the risky changes in these Setup Audit Trail entries.', context)
  },

  // ------------------------------------------------------------------ Metadata dependencies
  {
    id: 'impact_analysis',
    surfaceId: WAVE3_SURFACE_IDS.dependencyExplorer,
    mode: 'insight',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave3.dependency.impactAnalysis.label',
    descriptionKey: 'logi.wave3.dependency.impactAnalysis.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(ctx, 'a Salesforce architect who does impact analysis on metadata dependencies', [
        'The context describes one component ("component") and what the analysis found: "dependsOn" (components it uses), "usedBy" (components that reference it, only when "options.includeReferencedBy" is true), "indirectByType" (counts of indirect dependencies when "options.transitive" is true), "categories" and "totals". "compare" lists categories that differ between two orgs.',
        'If "options.includeReferencedBy" is false you cannot know what would break when the component is changed or deleted: say so clearly and recommend running the analysis again with "referenced by" enabled. If "truncated" is true the result was cut: say it may be incomplete.',
        'Explain what the component depends on and, when available, what depends on it. Explain concretely what would break if it is changed or deleted (Apex, triggers, flows, validation rules, layouts, reports) only for components that appear in the data.',
        'severity: "critical" when active code or automation references it, "warn" when other components reference it, "info" or "ok" when nothing references it AND referenced-by was analysed.',
        'Suggest a safe order of changes in a nextStep with kind "copy" (payload = the ordered checklist).'
      ]),
    buildUserMessage: (context) =>
      userMessage('Analyse the impact of changing or deleting this component.', context)
  },

  // ------------------------------------------------------------------------ Object describe
  {
    id: 'document_object',
    surfaceId: WAVE3_SURFACE_IDS.objectDescribe,
    mode: 'insight',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave3.objectDescribe.documentObject.label',
    descriptionKey: 'logi.wave3.objectDescribe.documentObject.description',
    outputFormat: 'markdown',
    buildSystemPrompt: (ctx) =>
      systemPrompt(
        ctx,
        'a Salesforce technical writer documenting an object from its describe metadata',
        [
          'The context is the schema of one object: "object" summary, "fields" (the most relevant ones when "shownFields" is smaller than "object.fieldCount"), "childRelationships" and "recordTypes".',
          'Write the documentation with these sections: Overview; Key fields (table: API name, label, type, required, notes); Relationships (parents through lookup or master-detail fields, and children); Record types; Formula and calculated fields; Integration notes (external ids, unique fields); Open questions.',
          'Describe the business purpose only from names, labels and help text, and mark anything inferred as "inferred". Do not describe field values or data you do not have; say when the field list was cut.'
        ],
        MARKDOWN_FORMAT
      ),
    buildUserMessage: (context) => userMessage('Document this Salesforce object.', context)
  },
  {
    id: 'soql_from_schema',
    surfaceId: WAVE3_SURFACE_IDS.objectDescribe,
    mode: 'assist',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave3.objectDescribe.soqlFromSchema.label',
    descriptionKey: 'logi.wave3.objectDescribe.soqlFromSchema.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(ctx, 'a Salesforce SOQL expert who writes queries from an object schema', [
        'The context is the schema of one object: field API names with type, relationship names ("relationshipName", "referenceTo") and child relationships. "caps" tells what each field supports: f = filterable, g = groupable, s = sortable.',
        'Use ONLY field API names, relationship names and child relationship names that appear in the context; never invent names.',
        'Propose 3 or 4 useful queries: (1) a base query with Id, the name-like field and the most relevant fields; (2) one reading parent fields through a relationshipName (for example Owner.Name) when such a relationship exists; (3) one with a child subquery using a child relationshipName when one exists; (4) an aggregate query (COUNT or GROUP BY) on a groupable field when one exists. Skip a query the schema does not support. Always add LIMIT to non-aggregate queries.',
        'Each finding describes one query: title = what it returns, detail = the SOQL on its own line plus a note. Each query is a single read-only SELECT without a trailing semicolon.',
        'Add exactly ONE nextStep with kind "apply" whose payload is the best base query as plain SOQL text only (it is loaded into the query editor and not run). Other queries may be nextSteps with kind "copy".',
        NOT_EXECUTED
      ]),
    buildUserMessage: (context) =>
      userMessage('Write useful SOQL queries for this object using only the schema below.', context)
  },

  // -------------------------------------------------------------------------- REST Explorer
  {
    id: 'explain_response',
    surfaceId: WAVE3_SURFACE_IDS.restExplorer,
    mode: 'insight',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave3.restExplorer.explainResponse.label',
    descriptionKey: 'logi.wave3.restExplorer.explainResponse.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(ctx, 'a Salesforce integration expert who explains REST API responses', [
        'The context holds the request ("method", "path", "headerNames", "bodyShape") and the response ("status", "contentType", a few safe "headers", extracted "errors" and "bodyShape").',
        'In a "bodyShape": "_array" is an array length and "_item" the shape of its first item; "_record" is a Salesforce sObject type with its field names; strings and most values are replaced by their type. The real record values are NOT available: never claim to see them.',
        'For status 400 and above: state the root cause from the Salesforce error codes in "errors" (for example INVALID_FIELD, MALFORMED_QUERY, REQUIRED_FIELD_MISSING, INSUFFICIENT_ACCESS, NOT_FOUND, INVALID_SESSION_ID, REQUEST_LIMIT_EXCEEDED) and give concrete fixes for the method, path or body shown. Put a corrected path or body in a nextStep with kind "copy" only when it follows from the data.',
        'For a 2xx status: say what the response contains, its pagination ("done", "nextRecordsUrl", "totalSize") and the API usage in "sforce-limit-info" if present.',
        'severity: "critical" for 5xx or authentication failures, "warn" for other 4xx, "ok" or "info" for success.'
      ]),
    buildUserMessage: (context) => userMessage('Explain this Salesforce REST response.', context)
  },
  {
    id: 'suggest_request',
    surfaceId: WAVE3_SURFACE_IDS.restExplorer,
    mode: 'assist',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave3.restExplorer.suggestRequest.label',
    descriptionKey: 'logi.wave3.restExplorer.suggestRequest.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(ctx, 'a Salesforce integration expert who builds correct REST API requests', [
        'The context holds the current request ("current": method, path, "headerNames", "bodyShape" where values are replaced by types), the last response status and errors ("lastResponse") and the org "apiVersion" when known.',
        'Propose the request the user most likely wants: fix the path, method or body structure when the last response shows an error, otherwise improve the current request (right API version, standard resource path). Paths must start with /services/ and use the given API version. Use clear placeholders such as <RecordId> or <Value> for values you cannot know.',
        'Prefer read-only requests. Never propose DELETE unless the current method is already DELETE, and never include credentials, tokens or session ids.',
        'Add exactly ONE nextStep with kind "apply" whose payload is a JSON object serialised as a string: {"method":"GET|POST|PATCH|PUT|DELETE","uri":"/services/...","body":"<string, empty for GET>"}. It is only loaded into the form; it is never sent.',
        'Each finding explains one change you made and why.',
        NOT_EXECUTED
      ]),
    buildUserMessage: (context) =>
      userMessage('Suggest a corrected or improved Salesforce REST request.', context)
  },

  // ---------------------------------------------------------------------------- Data import
  {
    id: 'map_columns',
    surfaceId: WAVE3_SURFACE_IDS.dataImport,
    mode: 'assist',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave3.dataImport.mapColumns.label',
    descriptionKey: 'logi.wave3.dataImport.mapColumns.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(ctx, IMPORT_ROLE, [
        'The context holds the file column headers ("csvHeaders"), the fields of the target object the operation can write ("targetFields") and the current mapping. You do NOT receive any row values, only headers: never assume or invent values.',
        'Map each header to the most likely field using only API names listed in "targetFields". Match on API name, label and common synonyms; use type and reference information to break ties. Map a header only when you are reasonably confident and leave it out when unsure. Use "_" for a header that clearly must not be imported (read-only, audit or identifier columns that do not apply to the operation).',
        'Never map two headers to the same field. Mention required fields ("requiredWithoutColumn") that have no matching header.',
        'Add exactly ONE nextStep with kind "apply" whose payload is a JSON object serialised as a string, header -> field API name or "_", for example {"E-mail":"Email","Created":"_"}. Use only headers from "csvHeaders".',
        'Findings: one for uncertain matches, one for required fields without a column, one for columns skipped. severity "warn" when a required field has no column, otherwise "info".',
        NOT_EXECUTED
      ]),
    buildUserMessage: (context) =>
      userMessage('Suggest how to map these file columns to the target object fields.', context)
  },
  {
    id: 'explain_row_errors',
    surfaceId: WAVE3_SURFACE_IDS.dataImport,
    mode: 'insight',
    dataClass: 'record-data',
    promptVersion: 1,
    labelKey: 'logi.wave3.dataImport.explainRowErrors.label',
    descriptionKey: 'logi.wave3.dataImport.explainRowErrors.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(ctx, IMPORT_ROLE, [
        'The context holds the import result: counts ("succeeded", "failed"), errors grouped by message ("errorGroups", with the affected "rowNumbers") and a sample of failed rows under "rows" (mapped field values and the error text). Row numbers are 1-based data rows of the file.',
        'Explain each error group: what the Salesforce error means (for example REQUIRED_FIELD_MISSING, INVALID_CROSS_REFERENCE_KEY, DUPLICATE_VALUE, STRING_TOO_LONG, INVALID_OR_NULL_FOR_RESTRICTED_PICKLIST, FIELD_CUSTOM_VALIDATION_EXCEPTION, UNABLE_TO_LOCK_ROW), the probable cause given the sample rows and how to fix the file, the mapping or the org configuration. Cite row numbers as evidence.',
        ...RECORD_RULES,
        'severity "critical" when most rows failed, "warn" when some failed. Order findings by the number of rows affected.',
        'Add a nextStep with kind "copy" holding a concise fix list for the file.'
      ]),
    buildUserMessage: (context) => userMessage('Explain the row errors of this data import.', context)
  },
  {
    id: 'data_quality',
    surfaceId: WAVE3_SURFACE_IDS.dataImport,
    mode: 'insight',
    dataClass: 'record-data',
    promptVersion: 1,
    labelKey: 'logi.wave3.dataImport.dataQuality.label',
    descriptionKey: 'logi.wave3.dataImport.dataQuality.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(ctx, IMPORT_ROLE, [
        'The context holds a per-column profile computed locally over "scannedRows" of "totalRows" file rows ("columns": mapped field, type, empty and distinct counts and "issues" with counts), mapping gaps ("unmappedRequiredFields", "unmappedHeaders") and a few example values under "rows". If "scannedRows" is less than "totalRows" say the rest was not checked.',
        'Issue kinds: required_empty, not_number, bad_date, bad_datetime, bad_boolean, bad_email, not_id, too_long, not_in_picklist, duplicate_key, stray_whitespace.',
        'Report the problems most likely to make rows fail or load bad data, explain each in plain terms and how to fix it before importing.',
        ...RECORD_RULES,
        'severity "critical" when many rows would fail, "warn" for issues in some rows, "ok" when the profile is clean. Recommend a small test batch before the full import in a nextStep (kind "copy" or "ask").'
      ]),
    buildUserMessage: (context) =>
      userMessage('Review the data quality of this file before importing it.', context)
  },

  // ----------------------------------------------------------------------- Bulk API monitor
  {
    id: 'explain_failed_records',
    surfaceId: WAVE3_SURFACE_IDS.bulkMonitor,
    mode: 'insight',
    dataClass: 'record-data',
    promptVersion: 1,
    labelKey: 'logi.wave3.bulkMonitor.explainFailedRecords.label',
    descriptionKey: 'logi.wave3.bulkMonitor.explainFailedRecords.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(ctx, 'a Salesforce data specialist who explains failed records of a Bulk API job', [
        'The context holds the job summary ("job": state, operation, object, processed and failed counts), the batches, the failed records grouped by error message ("errorGroups" with counts) and a sample of failed records under "rows" (a subset of their values and the error). "failedRecordsParsed" can be smaller than "job.recordsFailed" when only part of the results was read.',
        'Explain each error group: what the Salesforce error code means, the probable cause given the sample values and how to fix the data or the org configuration before retrying. Say how many records each group affects. If the job itself failed (state Failed or Aborted) say so.',
        ...RECORD_RULES,
        'severity "critical" when most records failed or the job failed, "warn" when some failed. Add a nextStep with kind "copy" describing how to retry only the failed records.'
      ]),
    buildUserMessage: (context) =>
      userMessage('Explain why these Bulk API records failed.', context)
  },

  // ---------------------------------------------------------------------------- Event monitor
  {
    id: 'summarize_stream',
    surfaceId: WAVE3_SURFACE_IDS.eventMonitor,
    mode: 'insight',
    dataClass: 'record-data',
    promptVersion: 1,
    labelKey: 'logi.wave3.eventMonitor.summarizeStream.label',
    descriptionKey: 'logi.wave3.eventMonitor.summarizeStream.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(ctx, 'a Salesforce integration expert who interprets platform events and change data capture streams', [
        'The context holds the "channel", statistics over the received events ("eventCount", "window", "eventsPerMinute", "replayGaps", "changeTypes", "entities", "changedFields", "payloadKeys") and a sample of the latest events under "rows" (payloads shortened). The events come from a short capture window, not the full history.',
        'Summarize what the stream shows: what kind of events, how fast they arrive, which entities or event types dominate, which fields change most (from "changedFields") and anything unusual (bursts, repeated identical payloads, gaps in replay ids). Explain payload fields only from names visible in the data.',
        ...RECORD_RULES,
        'severity "info" by default, "warn" when you see anomalies. Add a nextStep with kind "ask" holding a useful follow-up question.'
      ]),
    buildUserMessage: (context) => userMessage('Summarize this Salesforce event stream.', context)
  },

  // ---------------------------------------------------------------------------- Field history
  {
    id: 'record_story',
    surfaceId: WAVE3_SURFACE_IDS.fieldHistory,
    mode: 'insight',
    dataClass: 'record-data',
    promptVersion: 1,
    labelKey: 'logi.wave3.fieldHistory.recordStory.label',
    descriptionKey: 'logi.wave3.fieldHistory.recordStory.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(ctx, 'a Salesforce analyst who narrates the history of one record from its field history', [
        'The context holds the object, the number of changes ("totalChanges"), the "window", aggregates by user and field, and the changes in chronological order under "rows" (time, user, field, old and new value). "omittedMiddleChanges" counts changes left out between the first and the latest ones. Only tracked fields appear: the history is partial by nature.',
        'Tell the story of the record: how it started, the main phases (for example status or stage progressions, owner changes, amount changes), who drove each change, and notable events such as reversals, rapid repeated edits or large value jumps. Do not invent business reasons for the changes.',
        ...RECORD_RULES,
        'The headline is a one-sentence summary of the record life so far. One finding per phase (title = period and actor, detail = what changed, evidence = field and old -> new value). severity "info" unless there are suspicious patterns ("warn").',
        'Add a nextStep with kind "copy" holding a short plain-text timeline.'
      ]),
    buildUserMessage: (context) =>
      userMessage('Tell the story of this record from its field history.', context)
  },

  // ------------------------------------------------------------------------ Generate package.xml
  {
    id: 'build_manifest',
    surfaceId: WAVE3_SURFACE_IDS.packageXml,
    mode: 'assist',
    dataClass: 'metadata',
    promptVersion: 1,
    labelKey: 'logi.wave3.packageXml.buildManifest.label',
    descriptionKey: 'logi.wave3.packageXml.buildManifest.description',
    outputFormat: 'json',
    buildSystemPrompt: (ctx) =>
      systemPrompt(ctx, 'a Salesforce release engineer who builds package.xml manifests for the Metadata API', [
        'The context holds the metadata types available in the org ("availableTypes", comma-separated chunks; "folderTypes" lists the folder-based ones), the current selection ("currentSelection": type -> members, where "*" means every member), the members of the type being browsed ("openTypeMembers"), the current package.xml text ("currentXml") and the "apiVersion".',
        'Review the current selection and propose a complete manifest: keep what the user selected, add the related types that are normally needed together (for example for a custom object: CustomField, Layout, ValidationRule, RecordType, ListView, and the profile or permission set types), sort types alphabetically and keep the same API version.',
        'Use ONLY type names that appear in "availableTypes". Members must come from "currentSelection", "openTypeMembers" or "currentXml". For related types you add where you do not know the member names use the wildcard "*", except for folder types (no wildcard there), and say in a finding that the user must review those members. Never invent member names.',
        'Add exactly ONE nextStep with kind "apply" whose payload is the full package.xml text (plain XML, no code fence). It is only loaded into the editor; nothing is retrieved or deployed.',
        'Findings: what you kept, what you added and why, and what the user should review.',
        NOT_EXECUTED
      ]),
    buildUserMessage: (context) =>
      userMessage('Propose a complete package.xml based on the current selection.', context)
  },

  // ------------------------------------------------------------------------------- Edit code
  ...codeEditPrompts(WAVE3_SURFACE_IDS.codeEdit, 'apex'),
  ...codeEditPrompts(WAVE3_SURFACE_IDS.codeEditLightning, 'lightning')
];

/** Action ids by surface (handy for tests and the surface table). */
export const WAVE3_ACTIONS_BY_SURFACE = Object.freeze(
  WAVE3_PROMPTS.reduce((acc, prompt) => {
    (acc[prompt.surfaceId] ||= []).push(prompt.id);
    return acc;
  }, /** @type {Record<string, string[]>} */ ({}))
);
