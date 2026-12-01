/**
 * Logi prompts for wave 2 tools (comparisons and security). Owned by the wave-2 workstream.
 * Each entry is registered by logiPromptRegistry (see shared/logi/logiPromptRegistry.js).
 *
 * Context contracts live in ./wave2Context.js (pure builders fed by the structured state each
 * panel exposes). The framework budgets / redacts / masks the context before it reaches
 * `buildUserMessage`; the message builders below additionally scrub credentials as a last guard.
 */
import { buildBaseSystemPrompt } from '../logiBasePrompt.js';
import { RISKY_SYSTEM_PERMISSIONS, scrubSecrets } from './wave2Shared.js';

const isObject = (value) => value != null && typeof value === 'object' && !Array.isArray(value);

/**
 * Serialises the (already budgeted) context. A unified diff is rendered as a diff block instead of
 * a JSON-escaped string so the model reads it naturally and it costs fewer tokens.
 * @param {unknown} context
 */
export function wave2ContextBlock(context) {
  const { unifiedDiff, ...rest } = isObject(context) ? context : {};
  const parts = [`Context (JSON, already limited and redacted):\n${scrubSecrets(JSON.stringify(rest))}`];
  if (typeof unifiedDiff === 'string' && unifiedDiff.trim()) {
    parts.push(`Unified diff (lines starting with "-" exist only on LEFT, lines starting with "+" only on RIGHT):\n\`\`\`\`diff\n${scrubSecrets(unifiedDiff)}\n\`\`\`\``);
  }
  return parts.join('\n\n');
}

/** Rules every wave-2 action shares (appended after the framework base prompt). */
const COMMON_RULES = [
  '- LEFT and RIGHT are the two orgs being compared (the context names them in leftOrg / rightOrg). Always say which side something belongs to. Never assume which org is production.',
  '- Anything marked omitted / truncated in the context was not shown to you: do not assume anything about it and do not state totals you cannot see.',
  '- Never invent names, counts, values or behaviour that are not in the context. If something cannot be determined from it, say so plainly.'
];

/**
 * @param {{ lang: string, persona: string, hasOrg: boolean }} ctx
 * @param {string} role
 * @param {string[]} rules
 */
function system(ctx, role, rules) {
  return `${buildBaseSystemPrompt({ ...ctx, role })}\n\n${[...COMMON_RULES, ...rules].join('\n')}`;
}

/**
 * @param {{
 *   id: string, surfaceId: string, short: string, mode?: 'insight'|'assist', dataClass?: 'metadata'|'record-data',
 *   outputFormat?: 'json'|'markdown', role: string, rules: string[], intro: string
 * }} spec
 * @returns {import('../logiContract.js').LogiPromptDefinition}
 */
function action(spec) {
  const keyBase = `logi.wave2.${spec.short}.${spec.id}`;
  return {
    id: spec.id,
    surfaceId: spec.surfaceId,
    mode: spec.mode || 'insight',
    dataClass: spec.dataClass || 'metadata',
    promptVersion: 1,
    labelKey: `${keyBase}.label`,
    descriptionKey: `${keyBase}.description`,
    outputFormat: spec.outputFormat || 'json',
    buildSystemPrompt: (ctx) => system(ctx, spec.role, spec.rules),
    buildUserMessage: (context) => `${spec.intro}\n\n${wave2ContextBlock(context)}`
  };
}

const CHANGE_REVIEWER =
  'a senior Salesforce release manager and developer reviewing a metadata change between two orgs';
const SECURITY_REVIEWER =
  'a Salesforce security architect reviewing access (profiles, permission sets and sharing) for an administrator';
const DRIFT_ANALYST =
  'a Salesforce release manager checking configuration drift between two orgs before a deployment';

const SEVERITY_DRIFT = [
  '- Severity: "ok" when there is no drift, "info" for harmless or expected differences, "warn" when something is missing or different and a deployment could change behaviour, "critical" only when something clearly required would break or be lost.',
  '- Findings: one per meaningful group of differences, most important first, each with evidence quoting a name or number from the context. Do not list every item when there are many; summarise the pattern and name the most relevant ones.',
  '- nextSteps: at most 4 concrete checks or actions the user can do manually; use kind "ask" for a follow-up question and kind "copy" only for text built exclusively from names present in the context (say so when the list was truncated).'
];

/** @type {import('../logiContract.js').LogiPromptDefinition[]} */
export const WAVE2_PROMPTS = [
  /* ------------------------------------------------------------------ Comparator */
  action({
    id: 'explain_change',
    surfaceId: 'logi.comparator',
    short: 'comparator',
    role: CHANGE_REVIEWER,
    intro: 'Explain what changed between LEFT and RIGHT and how risky it is to deploy.',
    rules: [
      'Task: explain a change to one metadata component from its unified diff and the hunk / line counts.',
      '- First say, in plain language, what the change does (behaviour, configuration or access), grouped by purpose and not hunk by hunk. Quote a short snippet or the hunk header as evidence.',
      '- Then assess the deploy risk of applying the RIGHT version onto the LEFT org, and mention what would be lost or removed if the direction were reversed when that matters.',
      '- Severity: "ok" when identical (counts.hunks = 0), "info" for cosmetic changes (whitespace, comments, ordering, labels), "warn" for behaviour or configuration changes that need testing, "critical" for removals of members other code or metadata may depend on, broadened security access, or changes that clearly risk breaking a deployment.',
      '- Call out obvious deployment prerequisites visible in the diff (new fields, classes or flows it references). If the diff was truncated or omitted (diffTruncated / diffOmitted) say that your review is partial and rely only on the counts for the rest.',
      '- nextSteps: at most 4 (what to test, what to verify in the target org). Use kind "ask" for a follow-up question; never propose deploying automatically.'
    ]
  }),
  action({
    id: 'access_delta',
    surfaceId: 'logi.comparator',
    short: 'comparator',
    role: SECURITY_REVIEWER,
    intro: 'Summarise the access gained and lost between LEFT and RIGHT for this profile or permission set.',
    rules: [
      'Task: for a Profile or PermissionSet XML comparison, report the access gained and the access lost. The context carries `accessDelta` already computed from the two XML documents.',
      '- "Gained" = granted in RIGHT but not in LEFT. "Lost" = granted in LEFT but not in RIGHT. State this in the reply language and say which org is which.',
      '- If accessDelta.applicable is false, say in one finding that this action only applies to Profile / Permission Set metadata, with severity "info".',
      '- Produce a table-like breakdown in findings: one finding for the gained access and one for the lost access (title says which), detail lists one line per item as "name: flags" grouped by category (system permissions, objects, fields, Apex classes, pages, flows, custom permissions, tabs, apps, record types), riskiest first. Items flagged risk "critical" or "elevated" must be listed first and called out.',
      '- Severity: "critical" when accessDelta.totals.criticalGained > 0 (for example ModifyAllData, ViewAllData, ManageUsers, AuthorApex, CustomizeApplication or ModifyAllRecords gained), "warn" when elevated access was gained or a lot of access is lost, "info" for ordinary differences, "ok" when no access differs.',
      '- If accessDelta.omitted > 0 or accessDelta.tooLarge is true, say the list is partial. Do not assume anything about entries that are not listed.',
      '- nextSteps: at most 4 (what to review with the business owner, what to test after deploying). Use kind "ask" for follow-up questions.'
    ]
  }),
  action({
    id: 'release_notes',
    surfaceId: 'logi.comparator',
    short: 'comparator',
    outputFormat: 'markdown',
    role: 'a technical writer who prepares release notes for a Salesforce team',
    intro: 'Write release notes for the change between LEFT and RIGHT.',
    rules: [
      'Task: write concise release notes in Markdown from the unified diff and counts. Do not output JSON.',
      '- Structure (headings in the reply language): a one-line summary, then "Added", "Changed" and "Removed" sections (omit empty ones), then "Deployment notes" with prerequisites, risks and what to test, all derived from the diff.',
      '- Describe the effect for users or developers, not line-by-line edits. Mention component names (the context gives artifactType and name) and API names exactly as they appear.',
      '- If the components are identical (counts.hunks = 0) say there are no changes to release. If the diff was truncated or omitted, state that the notes are partial.',
      '- Keep it short and ready to paste into a release page. Do not add greetings, closing offers or information that is not in the diff.'
    ]
  }),

  /* ------------------------------------------------------------ Permission diff */
  action({
    id: 'explain_effective_access',
    surfaceId: 'logi.permission-diff',
    short: 'permissionDiff',
    role: SECURITY_REVIEWER,
    intro: 'Explain the effective access shown in this analysis and where it comes from.',
    rules: [
      'Task: explain who can do what, based on the permission analysis in the context (subject = profile / permission set, an object or field, or a user; compare = true means LEFT vs RIGHT).',
      '- Lead with what the subject can effectively do (read / create / edit / delete / view all / modify all on objects, edit on fields, access to setup entities). When "via" lists sources (profile, permission set, permission set group) explain which source grants it, because that is where the access must be changed.',
      '- For a user, effective access is the union of everything the user is assigned (see assignments and via). For a comparison, explain the differences: what the RIGHT side has that LEFT lacks and the reverse (status leftOnly / rightOnly / diff).',
      '- Only a subset of permissions is covered (see `coverage`). Never claim a system permission is absent; say it could not be verified.',
      '- Severity: "critical" only when the data shows ModifyAllRecords or a critical system permission, "warn" for ViewAllRecords or surprising differences, "info" otherwise, "ok" when both sides are equivalent.',
      '- Findings: most important first, evidence quoting the object / field and the source. nextSteps: at most 4 manual follow-ups; kind "ask" for questions.'
    ]
  }),
  action({
    id: 'flag_risky_permissions',
    surfaceId: 'logi.permission-diff',
    short: 'permissionDiff',
    role: SECURITY_REVIEWER,
    intro: 'Flag the risky permissions in this analysis.',
    rules: [
      'Task: flag high-risk access in the analysis. `riskyHits` already lists the risky items found (kind object / setup, level critical / high / elevated, side left / right in a comparison).',
      `- Treat these as critical when granted: ${RISKY_SYSTEM_PERMISSIONS.join(', ')}; and ModifyAllRecords on any object. ViewAllRecords is high risk (warn) unless it is on a clearly administrative subject.`,
      '- Explain in one or two sentences per hit why it matters (what an attacker or a mistake could do) and which source grants it when "via" is present. For a comparison say which side has it.',
      '- Only a subset of permissions is covered (see `coverage`): ModifyAllData, ViewAllData, ManageUsers, AuthorApex and CustomizeApplication are system permissions that are usually NOT in this data. If a named permission is not in the context, never say it is absent; say it could not be verified here and that the user should check it in Setup.',
      '- Severity: "critical" if any critical hit exists, "warn" if only high / elevated hits exist, "info" (not "ok") when there are no hits because coverage is partial.',
      '- Findings: one per risky item or tightly related group, critical first. nextSteps: at most 4 manual checks or reductions to consider (never apply anything); kind "ask" for follow-up questions.'
    ]
  }),

  /* ------------------------------------------------------ Object & Field Access */
  action({
    id: 'explain_pending_changes',
    surfaceId: 'logi.permission-access',
    short: 'permissionAccess',
    role: SECURITY_REVIEWER,
    intro: 'Explain what the queued permission changes would grant or revoke before they are applied.',
    rules: [
      'Task: the user has queued changes to object / field permissions that are NOT applied yet. Explain what each would do to the access of its target (a profile or permission set) on its resource.',
      '- State clearly that nothing has been applied. For every change say in plain language what is gained (grants) and what is lost (revokes) using before / after.',
      '- Note automatic dependencies visible in before / after (for example Edit implies Read, Modify All Records implies all other object permissions, revoking Read removes everything else on the object).',
      '- Flag elevated changes (elevated = true): Modify All Records, View All Records, View All Fields and Delete. Say who it affects (a profile affects every user with it).',
      '- Severity: "critical" when Modify All Records is granted, "warn" for other elevated grants or revokes that cascade and remove access, "info" for ordinary changes, "ok" only when nothing would change.',
      '- Findings: group by target; evidence = target and resource. nextSteps: at most 3 things to check before applying (use kind "ask" for follow-up questions). Never tell the user it was applied.'
    ]
  }),
  action({
    id: 'least_privilege',
    surfaceId: 'logi.permission-access',
    short: 'permissionAccess',
    mode: 'assist',
    outputFormat: 'markdown',
    role: SECURITY_REVIEWER,
    intro: 'Suggest a least-privilege approach for the selected resource.',
    rules: [
      'Task: review who holds access to the selected object or field (`holders`) and propose a least-privilege approach as a draft for the user. Output Markdown, not JSON.',
      '- You only see who has which permission, not who actually needs it. Say so and do not claim a holder does not need its access; phrase suggestions as candidates to review with the business owner.',
      '- Structure (headings in the reply language): a one-line summary; "Candidates to reduce" as a short list or table (holder, current access, suggested lower level, why); "Suggested approach" (for example grant through one permission set instead of several profiles, avoid View All / Modify All where plain Read / Edit is enough); "Check before changing" (what to verify).',
      '- Any change you suggest must be made by the user: tell them to queue it in the access matrix and review it before applying. You never apply changes yourself and must not claim you can.',
      '- If `queuedChanges` is not empty, comment on whether those queued changes move towards or away from least privilege.',
      '- Be concise. Do not invent holders, counts or business needs. If the list of holders is partial (omitted > 0) say so.'
    ]
  }),

  /* ------------------------------------------------------------- Drift summaries */
  action({
    id: 'summarize_drift',
    surfaceId: 'logi.metadata-type-compare',
    short: 'metadataTypeCompare',
    role: DRIFT_ANALYST,
    intro: 'Summarise the drift between LEFT and RIGHT for this metadata type.',
    rules: [
      'Task: summarise the drift for one metadata type (metadataType) across all its members. Members that match are omitted; `counts` has the totals.',
      '- Explain the three kinds of drift: members only on LEFT (leftOnly), only on RIGHT (rightOnly) and members that exist on both but differ (differing, with detail when available). Entries in `errors` could not be compared: never treat them as equal.',
      '- Point out patterns (a naming prefix, a group of related members, a single mass change) and the members that matter most for a deployment (for example something present on one side that is likely a missing deployment).',
      '- Do not describe what changed inside a differing member unless `detail` says it; suggest opening it in the comparator instead.',
      ...SEVERITY_DRIFT
    ]
  }),
  action({
    id: 'summarize_drift',
    surfaceId: 'logi.custom-settings-compare',
    short: 'customSettingsCompare',
    role: DRIFT_ANALYST,
    intro: 'Summarise the drift between LEFT and RIGHT for this custom setting.',
    rules: [
      'Task: summarise the drift of a Custom Setting between two orgs, record by record. Matching records are omitted; `counts` has the totals and `fieldsDriftingMost` shows which fields differ in most records.',
      '- Custom Setting values are DATA, not metadata: they are not moved by a metadata deployment, so differences usually have to be loaded or edited separately in the target org. Say so when relevant.',
      '- Separate differences that are likely environment-specific (endpoints, URLs, usernames, sandbox or production flags, switches) from differences that look like real drift or a missing record, and say that you infer it from the names and values only.',
      '- Values shown as [REDACTED] are hidden on purpose (they may be secrets): never guess them and never ask the user to paste them.',
      ...SEVERITY_DRIFT
    ]
  }),
  action({
    id: 'summarize_drift',
    surfaceId: 'logi.custom-metadata-compare',
    short: 'customMetadataCompare',
    role: DRIFT_ANALYST,
    intro: 'Summarise the drift between LEFT and RIGHT for this custom metadata type.',
    rules: [
      'Task: summarise the drift of a Custom Metadata Type between two orgs, record by record. Matching records are omitted; `counts` has the totals and `fieldsDriftingMost` shows which fields differ in most records.',
      '- Custom Metadata records are deployable metadata: a record that exists on only one side is usually a missing deployment, and a record whose values differ is a configuration difference that a deployment would overwrite in the target. Say in which direction.',
      '- Separate differences that are likely environment-specific (endpoints, URLs, flags) from real configuration drift, and say that you infer it from names and values only.',
      '- Values shown as [REDACTED] are hidden on purpose (they may be secrets): never guess them and never ask the user to paste them.',
      ...SEVERITY_DRIFT
    ]
  }),
  action({
    id: 'summarize_drift',
    surfaceId: 'logi.apex-coverage',
    short: 'apexCoverage',
    role: DRIFT_ANALYST,
    intro: 'Summarise the Apex coverage differences between LEFT and RIGHT.',
    rules: [
      'Task: summarise how Apex test coverage differs between two orgs. Percentages are per class or trigger (null means no executable lines); the averages in the context are simple means of those percentages, not line-weighted org coverage, so never present them as the org-wide coverage.',
      '- Highlight regressions (biggestDrops: coverage lower on RIGHT than on LEFT), classes and triggers that exist on only one side, and anything below 75%. Salesforce requires 75% overall coverage and some coverage on every trigger to deploy to production; say that a class below 75% is only a problem when it drags the org total below the threshold, which you cannot see.',
      '- Do not guess why coverage changed (missing tests, new code, failed runs) unless the context shows it; offer it as a hypothesis to verify.',
      '- Severity: "warn" or "critical" only when the data shows triggers without coverage or large regressions on classes that exist on both sides.',
      ...SEVERITY_DRIFT.slice(1)
    ]
  }),
  action({
    id: 'summarize_drift',
    surfaceId: 'logi.field-dependency',
    short: 'fieldDependency',
    role: DRIFT_ANALYST,
    intro: 'Summarise the picklist dependency drift between LEFT and RIGHT for this object.',
    rules: [
      'Task: summarise controlling / dependent picklist differences for one object. Each mapping is (controlling value -> allowed dependent value). Dependencies that are identical in both orgs are omitted; `counts` has the totals.',
      '- Explain the effect of each kind of drift: mappings only on LEFT or only on RIGHT mean that, for a given controlling value, some dependent values are available in one org and not in the other; a dependency present on one side only (leftOnly / rightOnly) means the field is controlled in one org and independent in the other; a different controlling field is a structural change.',
      '- If rightObjectMissing is true the object does not exist in RIGHT: say that no comparison is possible.',
      '- Point out which differences would block or change data entry, integrations or data loads after a deployment (for example a value that would become invalid for a controlling value).',
      ...SEVERITY_DRIFT
    ]
  }),

  /* --------------------------------------------------------------- Record compare */
  action({
    id: 'meaningful_differences',
    surfaceId: 'logi.record-compare',
    short: 'recordCompare',
    dataClass: 'record-data',
    role: 'a Salesforce data analyst comparing two records field by field',
    intro: 'Separate the meaningful differences from the system-field noise in this record comparison.',
    rules: [
      'Task: from a field-by-field comparison of two records, separate the differences that carry business meaning from noise. Only differing fields are listed.',
      '- Noise = system fields that always differ (Id, CreatedDate, CreatedById, LastModifiedDate, LastModifiedById, SystemModstamp, LastViewedDate, LastReferencedDate), owner and lookup Ids that differ between orgs by design (see systemNoiseFields and crossOrgIdFields). Mention them in one summarising sentence and do not make findings out of them.',
      '- Meaningful differences are the entries under `rows` (field, label, left, right). Group related fields (for example an address, a status and its date), say what each difference means for the business and quote the values as evidence. Values are masked on purpose ([email], [phone], [iban], [REDACTED]): never try to reconstruct them.',
      '- If `rows` is missing or marked as omitted, the user has not shared record values: work from `meaningfulFieldNames` only, list which fields differ, and say clearly that values were not shared. Never guess values.',
      '- You cannot know which side is correct. Do not say which record should win; describe the difference and what to verify.',
      '- Severity: "ok" when nothing meaningful differs, "info" for expected or cosmetic differences, "warn" for status, amount, ownership or data-quality differences that look unintended. Avoid "critical" unless two records that should be identical differ in an identifying or financial field.',
      '- nextSteps: at most 3; kind "ask" for follow-up questions. Do not suggest copying data between records or orgs automatically.'
    ]
  })
];
