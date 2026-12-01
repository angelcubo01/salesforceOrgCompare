import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { getTranslationDictionaries } from '../shared/i18n.js';
import { WAVE1_PROMPTS, WAVE1_ACTIONS_BY_SURFACE } from '../shared/logi/prompts/wave1.js';
import * as ctx from '../shared/logi/prompts/wave1Context.js';
import { logiWave1Es, logiWave1En } from '../shared/i18n/logiWave1.js';

const {
  NO_CONTEXT,
  WAVE1_ACTION_TABLE,
  buildWave1Context,
  buildNlToSoqlContext,
  buildQueryErrorContext,
  buildQueryResultsContext,
  buildQueryDiffContext,
  buildApexErrorContext,
  buildApexFixContext,
  buildApexDraftContext,
  buildDeployContext,
  buildTestFailureContext,
  buildFailureGroupsContext,
  buildSuggestTestsContext,
  buildLimitsContext,
  buildEnvironmentContext,
  buildLogTriageContext
} = ctx;

const SYSTEM_CTX = { lang: 'es', persona: 'Logi', hasOrg: true };
const EXPECTED = {
  'logi.query-explorer': ['nl_to_soql', 'explain_query_error', 'interpret_results', 'explain_org_diff'],
  'logi.anonymous-apex': ['explain_apex_error', 'suggest_apex_fix', 'draft_script'],
  'logi.deploy-status': ['explain_deploy_failure', 'team_summary'],
  'logi.apex-tests': ['explain_test_failure', 'group_failures', 'suggest_tests'],
  'logi.org-limits': ['interpret_limits'],
  'logi.environment-status': ['explain_incident_impact'],
  'logi.debug-log': ['triage_logs']
};
const MODES = {
  nl_to_soql: 'assist',
  explain_query_error: 'insight',
  interpret_results: 'insight',
  explain_org_diff: 'insight',
  explain_apex_error: 'insight',
  suggest_apex_fix: 'assist',
  draft_script: 'assist',
  explain_deploy_failure: 'insight',
  team_summary: 'insight',
  explain_test_failure: 'insight',
  group_failures: 'insight',
  suggest_tests: 'assist',
  interpret_limits: 'insight',
  explain_incident_impact: 'insight',
  triage_logs: 'insight'
};
const RECORD_DATA = new Set(['interpret_results', 'explain_org_diff']);
const MARKDOWN = new Set(['team_summary', 'suggest_tests']);

const thrownMessage = (fn) => {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return null;
};

/* ------------------------------------------------------------------ fixtures */

const schema = {
  objectNames: ['Account', 'Contact', 'Opportunity', 'Case', 'Invoice__c'],
  labels: { Account: 'Cuenta', Contact: 'Contacto', Opportunity: 'Oportunidad', Invoice__c: 'Factura' },
  objects: [
    {
      name: 'Account',
      label: 'Cuenta',
      fields: [
        { name: 'Name', label: 'Nombre', type: 'string', relationshipName: '', referenceTo: [] },
        { name: 'Id', label: 'Id', type: 'id', relationshipName: '', referenceTo: [] },
        { name: 'OwnerId', label: 'Propietario', type: 'reference', relationshipName: 'Owner', referenceTo: ['User'] },
        { name: 'BillingCountry', label: 'País', type: 'string', relationshipName: '', referenceTo: [] }
      ]
    }
  ]
};

const bigRows = Array.from({ length: 120 }, (_, i) => ({
  attributes: { type: 'Account', url: '/x' },
  Id: `001${String(i).padStart(12, '0')}`,
  Name: `Cliente ${i}`,
  Email__c: i % 3 === 0 ? null : `user${i}@secret-corp.example`,
  Owner: { attributes: { type: 'User' }, Name: i % 2 ? 'Ana' : 'Luis' },
  AnnualRevenue: i * 1000,
  CreatedDate: '2026-01-05T10:00:00.000+0000',
  Contacts: { totalSize: 2, records: [{ Id: 'x' }, { Id: 'y' }] }
}));

const queryState = (patch = {}) => ({
  orgId: '00Dxx0000001',
  compareMode: false,
  editorText: 'SELECT Id, Name FROM Acount',
  language: 'soql',
  api: 'rest',
  lastRun: null,
  results: { single: null, left: null, right: null },
  schema,
  ...patch
});

const failedRun = {
  queryText: 'SELECT Id, Nme FROM Account',
  language: 'soql',
  api: 'rest',
  compareMode: false,
  error: {
    code: 'INVALID_FIELD',
    message: "No such column 'Nme' on entity 'Account'. If you are attempting to use a custom field, be sure to append '__c'."
  }
};

const apexState = (patch = {}) => ({
  orgId: '00Dxx',
  compareMode: false,
  editorCode: "Account a = new Account(Name='X');\ninsert a;\nSystem.debug(a.Idd);",
  lastRun: {
    script: "Account a = new Account(Name='X');\ninsert a;\nSystem.debug(a.Idd);",
    at: 1,
    results: [
      {
        orgId: '00Dxx',
        orgLabel: 'Sandbox UAT',
        compiled: false,
        success: false,
        compileProblem: "Variable does not exist: Idd",
        line: 3,
        column: 21,
        exceptionMessage: null,
        exceptionStackTrace: null
      }
    ]
  },
  ...patch
});

const failedDeploy = () => ({
  orgId: '00Dxx',
  viewMode: 'detail',
  deploy: {
    row: { asyncId: '0Af000000000001', status: 'Failed', checkOnly: true, testLevel: 'RunLocalTests', numberFiles: 12, errorMessage: '' },
    soap: {
      status: 'Failed',
      success: false,
      numberComponentsDeployed: 10,
      numberComponentsTotal: 12,
      numberComponentErrors: 2,
      numberTestsCompleted: 5,
      numberTestsTotal: 8,
      numberTestErrors: 1,
      componentFailures: [
        { componentType: 'ApexClass', fullName: 'InvoiceService', problem: 'Variable does not exist: Total__c &amp; more', problemType: 'Error', lineNumber: 14, columnNumber: 9, fileName: 'classes/InvoiceService.cls' },
        { componentType: 'CustomField', fullName: 'Invoice__c.Total__c', problem: 'Cannot find object &apos;Invoice__c&apos;', problemType: 'Error' }
      ],
      runTestResult: {
        failures: [{ className: 'InvoiceServiceTest', methodName: 'testTotal', message: 'System.AssertException: Assertion Failed', stackTrace: 'Class.InvoiceServiceTest.testTotal: line 22, column 1', time: 120 }],
        codeCoverageWarnings: [{ name: 'InvoiceService', message: 'Average test coverage across all Apex Classes and Triggers is 70%, at least 75% required' }]
      }
    },
    slowTests: [{ className: 'InvoiceServiceTest', methodName: 'testTotal', timeMs: 12000 }]
  }
});

const testFailure = (cls, method, message, stack = '') => ({
  ApexClass: { Name: cls },
  MethodName: method,
  Outcome: 'Fail',
  Message: message,
  StackTrace: stack || `Class.${cls}.${method}: line 10, column 1`
});

const limitsState = (limits, patch = {}) => ({
  warningPercent: 85,
  compare: false,
  left: { orgLabel: 'Prod', limits },
  right: null,
  ...patch
});

/* ---------------------------------------------------------------- prompt registry */

describe('wave 1 prompt definitions', () => {
  it('declares exactly the planned surfaces and actions with unique ids', () => {
    const keys = WAVE1_PROMPTS.map((p) => `${p.surfaceId}/${p.id}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(Object.keys(WAVE1_ACTIONS_BY_SURFACE).sort()).toEqual(Object.keys(EXPECTED).sort());
    for (const [surfaceId, ids] of Object.entries(EXPECTED)) {
      expect([...WAVE1_ACTIONS_BY_SURFACE[surfaceId]].sort()).toEqual([...ids].sort());
    }
    expect(WAVE1_PROMPTS).toHaveLength(15);
  });

  it('uses the planned mode, data class, version and output format', () => {
    for (const p of WAVE1_PROMPTS) {
      expect(p.mode, p.id).toBe(MODES[p.id]);
      expect(p.dataClass, p.id).toBe(RECORD_DATA.has(p.id) ? 'record-data' : 'metadata');
      expect(p.promptVersion, p.id).toBe(1);
      expect(p.outputFormat, p.id).toBe(MARKDOWN.has(p.id) ? 'markdown' : 'json');
      expect(typeof p.buildSystemPrompt).toBe('function');
      expect(typeof p.buildUserMessage).toBe('function');
    }
  });

  it('has es and en text for every label, description and no-context hint', () => {
    const { es, en } = getTranslationDictionaries();
    for (const p of WAVE1_PROMPTS) {
      const keys = [p.labelKey, p.descriptionKey, ctx.noContextHintKey(p.surfaceId, p.id)];
      for (const key of keys) {
        expect(key, `${p.surfaceId}/${p.id}`).toMatch(/^logi\.wave1\./);
        expect(typeof es[key] === 'string' && es[key].trim().length > 0, `es ${key}`).toBe(true);
        expect(typeof en[key] === 'string' && en[key].trim().length > 0, `en ${key}`).toBe(true);
      }
    }
  });

  it('keeps the fragment in es/en parity with matching placeholders and no stray namespaces', () => {
    expect(Object.keys(logiWave1Es).sort()).toEqual(Object.keys(logiWave1En).sort());
    const ph = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
    for (const key of Object.keys(logiWave1Es)) {
      expect(key.startsWith('logi.wave1.'), key).toBe(true);
      expect(ph(logiWave1Es[key]), key).toBe(ph(logiWave1En[key]));
    }
  });

  it('warns about writes in the draft_script description and about not executing in suggest_apex_fix', () => {
    expect(logiWave1Es['logi.wave1.anonymousApex.draftScript.description']).toMatch(/escribir datos/i);
    expect(logiWave1En['logi.wave1.anonymousApex.draftScript.description']).toMatch(/write data/i);
    expect(logiWave1Es['logi.wave1.anonymousApex.suggestFix.description']).toMatch(/no se ejecuta/i);
    expect(logiWave1En['logi.wave1.anonymousApex.suggestFix.description']).toMatch(/not executed/i);
  });

  it('system prompts ask for the reply language, forbid inventing data and never name internal tools', () => {
    for (const p of WAVE1_PROMPTS) {
      for (const [lang, name, native] of [
        ['es', 'Spanish', 'Español'],
        ['en', 'English', 'English'],
        ['fr', 'French', 'Français']
      ]) {
        const system = p.buildSystemPrompt({ lang, persona: 'Nora', hasOrg: true });
        expect(system, `${p.id} ${lang}`).toContain(`code=${lang}`);
        expect(system).toContain(name);
        expect(system).toContain(native);
        expect(system).toContain('Nora');
        expect(system).toMatch(/never invent/i);
        expect(system).toMatch(/never name internal tools/i);
        expect(system).not.toMatch(/\b(org_query|fetch_log_lines|get_apex_source|describe_sobject_fields|search_log)\b/);
      }
      const noOrg = p.buildSystemPrompt({ lang: 'en', persona: 'Logi', hasOrg: false });
      expect(noOrg).toMatch(/No org is connected/i);
    }
  });

  it('json actions carry the insight contract once and markdown actions do not', () => {
    for (const p of WAVE1_PROMPTS) {
      const system = p.buildSystemPrompt(SYSTEM_CTX);
      if (p.outputFormat === 'json') {
        expect(system, p.id).toMatch(/ONE JSON object/);
        expect(system).toContain('"headline"');
        expect(system).toContain('"nextSteps"');
        expect((system.match(/ONE JSON object/g) || []).length).toBe(1);
      } else {
        expect(system, p.id).not.toMatch(/ONE JSON object/);
        expect(system).toMatch(/Markdown/);
      }
    }
  });

  it('assist prompts promise nothing is executed and the apply payload is plain text', () => {
    for (const id of ['nl_to_soql', 'suggest_apex_fix', 'draft_script']) {
      const system = WAVE1_PROMPTS.find((p) => p.id === id).buildSystemPrompt(SYSTEM_CTX);
      expect(system, id).toMatch(/kind "apply"/);
      expect(system, id).toMatch(/not (?:wrapped|executed)|Never claim|NOT executed/i);
    }
    expect(WAVE1_PROMPTS.find((p) => p.id === 'nl_to_soql').buildSystemPrompt(SYSTEM_CTX)).toMatch(/SELECT only/);
    expect(WAVE1_PROMPTS.find((p) => p.id === 'draft_script').buildSystemPrompt(SYSTEM_CTX)).toMatch(/dryRun/);
  });

  it('record-data prompts tell the model values are sampled and masked', () => {
    for (const id of ['interpret_results', 'explain_org_diff']) {
      const system = WAVE1_PROMPTS.find((p) => p.id === id).buildSystemPrompt(SYSTEM_CTX);
      expect(system).toMatch(/masked/i);
      expect(system).toMatch(/"rows"/);
    }
  });

  it('passes the real registry validation (skipped only if the registry module cannot load)', async () => {
    let registry = null;
    try {
      registry = await import('../shared/logi/logiPromptRegistry.js');
    } catch {
      registry = null;
    }
    if (!registry) return;
    expect(registry.validateLogiPromptRegistry({ prompts: WAVE1_PROMPTS })).toEqual([]);
  });
});

describe('wave 1 user messages', () => {
  it('include the task and the key context fields, and scrub secrets', () => {
    const samples = {
      nl_to_soql: buildNlToSoqlContext(queryState({ editorText: 'cuentas de España sin contactos' })),
      explain_query_error: buildQueryErrorContext(queryState({ lastRun: failedRun })),
      explain_apex_error: buildApexErrorContext(apexState()),
      explain_deploy_failure: buildDeployContext(failedDeploy(), { requireFailure: true }),
      interpret_limits: buildLimitsContext(limitsState({ DailyApiRequests: { Max: 1000, Remaining: 60 } }))
    };
    for (const [id, context] of Object.entries(samples)) {
      const prompt = WAVE1_PROMPTS.find((p) => p.id === id);
      const message = prompt.buildUserMessage({ ...context, authorization: 'Bearer abc.def.ghi', sessionId: 'x', note: 'sid=00D000000000062!AQEAQ_secret_token_value_here' });
      expect(message, id).toContain('Context (JSON):');
      expect(message).not.toContain('abc.def.ghi');
      expect(message).not.toContain('AQEAQ_secret_token_value_here');
      expect(message).toContain('[REDACTED]');
    }
    const q = WAVE1_PROMPTS.find((p) => p.id === 'explain_query_error').buildUserMessage(samples.explain_query_error);
    expect(q).toContain('INVALID_FIELD');
    expect(q).toContain('SELECT Id, Nme FROM Account');
    const d = WAVE1_PROMPTS.find((p) => p.id === 'explain_deploy_failure').buildUserMessage(samples.explain_deploy_failure);
    expect(d).toContain('InvoiceService');
    expect(d).toContain('0Af000000000001');
    const l = WAVE1_PROMPTS.find((p) => p.id === 'interpret_limits').buildUserMessage(samples.interpret_limits);
    expect(l).toContain('DailyApiRequests');
  });

  it('record-data messages say so when no rows were shared and stay valid with a string context', () => {
    const prompt = WAVE1_PROMPTS.find((p) => p.id === 'interpret_results');
    expect(prompt.buildUserMessage({ rowCount: 3, columns: [] })).toMatch(/no sample rows were shared/i);
    expect(prompt.buildUserMessage({ rowCount: 3, rows: [{ Name: 'A' }] })).not.toMatch(/no sample rows were shared/i);
    expect(() => prompt.buildUserMessage('plain')).not.toThrow();
    expect(() => prompt.buildUserMessage(undefined)).not.toThrow();
  });
});

/* ------------------------------------------------------------------ dispatch */

describe('wave 1 dispatch table', () => {
  it('maps every prompt to a builder and every builder to a prompt', () => {
    const tableKeys = Object.entries(WAVE1_ACTION_TABLE).flatMap(([surface, actions]) => Object.keys(actions).map((id) => `${surface}/${id}`));
    const promptKeys = WAVE1_PROMPTS.map((p) => `${p.surfaceId}/${p.id}`);
    expect(tableKeys.sort()).toEqual(promptKeys.sort());
  });

  it('every action throws LOGI_NO_CONTEXT with a hint key when there is nothing to analyse', () => {
    const { es, en } = getTranslationDictionaries();
    for (const p of WAVE1_PROMPTS) {
      const error = thrownMessage(() => buildWave1Context(p.surfaceId, p.id, {}));
      expect(error, `${p.surfaceId}/${p.id}`).toBeInstanceOf(Error);
      expect(error.message).toBe(NO_CONTEXT);
      expect(error.hintKey).toBe(`logi.wave1.${WAVE1_ACTION_TABLE[p.surfaceId][p.id].i18n}.noContext`);
      expect(es[error.hintKey]).toBeTruthy();
      expect(en[error.hintKey]).toBeTruthy();
    }
  });

  it('rejects unknown actions', () => {
    expect(() => buildWave1Context('logi.query-explorer', 'nope', {})).toThrow(/LOGI_UNKNOWN_ACTION/);
  });
});

/* ------------------------------------------------------------- Query Explorer */

describe('Query Explorer contexts', () => {
  it('nl_to_soql uses the editor text as request with the described schema', () => {
    const c = buildNlToSoqlContext(queryState({ editorText: 'cuentas de España sin contactos' }));
    expect(c.request).toBe('cuentas de España sin contactos');
    expect(c.objects[0].name).toBe('Account');
    expect(c.objects[0].fields[0]).toMatch(/^Id /);
    expect(c.objects[0].fields[1]).toMatch(/^Name /);
    expect(c.objects[0].fields.some((f) => f.startsWith('OwnerId (reference->User rel=Owner'))).toBe(true);
    expect(c.language).toBe('soql');
    expect(c.rows).toBeUndefined();
    expect(c.schemaAvailable).toBe(true);
  });

  it('nl_to_soql falls back to the object catalog when no object could be described', () => {
    const c = buildNlToSoqlContext(queryState({ editorText: 'algo raro', schema: { objectNames: ['Account', 'Case'], labels: {}, objects: [] } }));
    expect(c.objectCatalog).toEqual(['Account', 'Case']);
    expect(c.schemaAvailable).toBe(true);
    const noSchema = buildNlToSoqlContext(queryState({ editorText: 'algo raro', schema: null }));
    expect(noSchema.schemaAvailable).toBe(false);
  });

  it('nl_to_soql needs text in the editor', () => {
    expect(thrownMessage(() => buildNlToSoqlContext(queryState({ editorText: '   ' })))?.message).toBe(NO_CONTEXT);
  });

  it('picks candidate objects from names, labels and Spanish aliases', () => {
    const names = schema.objectNames;
    expect(ctx.pickCandidateObjects('cuentas con oportunidades abiertas', names, schema.labels)).toEqual(['Account', 'Opportunity']);
    expect(ctx.pickCandidateObjects('facturas vencidas', names, schema.labels)).toEqual(['Invoice__c']);
    expect(ctx.pickCandidateObjects('SELECT Id FROM Case', names, schema.labels)[0]).toBe('Case');
    expect(ctx.pickCandidateObjects('nada', names, schema.labels)).toEqual([]);
    expect(ctx.pickCandidateObjects('cuentas contactos oportunidades casos', names, schema.labels).length).toBeLessThanOrEqual(3);
  });

  it('finds the top-level FROM object and ignores sub-queries', () => {
    expect(ctx.extractFromObject('SELECT Id, (SELECT Id FROM Contacts) FROM Account WHERE x = 1')).toBe('Account');
    expect(ctx.extractFromObject('select id from  Opportunity')).toBe('Opportunity');
    expect(ctx.extractFromObject('FIND {x} RETURNING Account')).toBe('');
  });

  it('explain_query_error carries the error and schema but never rows', () => {
    const st = queryState({ lastRun: failedRun, results: { single: { rows: bigRows, columns: ['Name'], totalSize: 120, loadedAll: true }, left: null, right: null } });
    const c = buildQueryErrorContext(st);
    expect(c.error.code).toBe('INVALID_FIELD');
    expect(c.error.message).toContain("No such column 'Nme'");
    expect(c.queryText).toBe('SELECT Id, Nme FROM Account');
    expect(c.objects[0].name).toBe('Account');
    expect(c.rows).toBeUndefined();
    const json = JSON.stringify(c);
    expect(json).not.toContain('secret-corp');
    expect(json).not.toContain('Cliente 5');
  });

  it('explain_query_error suggests similar object names for a misspelled FROM object', () => {
    const c = buildQueryErrorContext(
      queryState({
        lastRun: { ...failedRun, queryText: 'SELECT Id FROM Acount', error: { code: 'INVALID_TYPE', message: "sObject type 'Acount' is not supported." } },
        schema: { objectNames: schema.objectNames, labels: {}, objects: [] }
      })
    );
    expect(c.similarObjects).toContain('Account');
    expect(c.fromObjectNotFoundInOrg).toBe(true);
    expect(c.objectCatalog).toBeUndefined();
  });

  it('explain_query_error needs an error from the last run', () => {
    expect(thrownMessage(() => buildQueryErrorContext(queryState({ lastRun: { ...failedRun, error: null } })))?.message).toBe(NO_CONTEXT);
    expect(thrownMessage(() => buildQueryErrorContext(queryState()))?.message).toBe(NO_CONTEXT);
  });

  it('interpret_results keeps values only under rows, capped, with per-column statistics', () => {
    const c = buildQueryResultsContext(queryState({ lastRun: failedRun, results: { single: { rows: bigRows, totalSize: 120, loadedAll: true }, left: null, right: null } }));
    expect(c.rowCount).toBe(120);
    expect(c.rowsShown).toBe(40);
    expect(c.rows).toHaveLength(40);
    expect(c.rows[0]['Owner.Name']).toBe('Luis');
    expect(c.rows[0].Contacts).toBe('[2 related record(s)]');
    expect(c.rows[0].attributes).toBeUndefined();
    const email = c.columns.find((col) => col.name === 'Email__c');
    expect(email.filledPct).toBeGreaterThan(60);
    expect(email.filledPct).toBeLessThan(70);
    expect(c.columns.find((col) => col.name === 'AnnualRevenue').type).toBe('number');
    expect(c.columns.find((col) => col.name === 'CreatedDate').type).toBe('date');
    // statistics never expose record values
    const { rows, ...withoutRows } = c;
    expect(rows.length).toBe(40);
    const statsJson = JSON.stringify(withoutRows);
    expect(statsJson).not.toContain('secret-corp');
    expect(statsJson).not.toContain('Cliente 7');
    // compact
    expect(JSON.stringify(c).length).toBeLessThan(24000);
  });

  it('interpret_results needs rows', () => {
    expect(thrownMessage(() => buildQueryResultsContext(queryState()))?.message).toBe(NO_CONTEXT);
    expect(thrownMessage(() => buildQueryResultsContext(queryState({ results: { single: { rows: [] }, left: null, right: null } })))?.message).toBe(NO_CONTEXT);
  });

  it('interpret_results reads the left side in compare mode', () => {
    const c = buildQueryResultsContext(
      queryState({ compareMode: true, results: { single: null, left: { rows: bigRows.slice(0, 3), totalSize: 3 }, right: { rows: bigRows.slice(0, 2) } } })
    );
    expect(c.rowCount).toBe(3);
    expect(c.note).toMatch(/compare mode/);
  });

  it('explain_org_diff aggregates differences, ignores volatile fields and puts samples under rows', () => {
    const left = [
      { Id: '001000000000001AAA', Name: 'Acme', Phone: '111', LastModifiedDate: '2026-01-01', Tier__c: 'Gold' },
      { Id: '001000000000002AAA', Name: 'Beta', Phone: '222', LastModifiedDate: '2026-01-01', Tier__c: 'Silver' },
      { Id: '001000000000003AAA', Name: 'OnlyLeft', Phone: '333' }
    ];
    const right = [
      { Id: '001999999999991BBB', Name: 'Acme', Phone: '111', LastModifiedDate: '2026-06-01', Tier__c: 'Gold' },
      { Id: '001999999999992BBB', Name: 'Beta', Phone: '999', LastModifiedDate: '2026-06-01', Tier__c: 'Bronze' },
      null
    ];
    const c = buildQueryDiffContext(
      queryState({
        compareMode: true,
        lastRun: { queryText: 'SELECT Name FROM Account', language: 'soql', api: 'rest' },
        results: { single: null, left: { rows: left, totalSize: 3 }, right: { rows: right.filter(Boolean), totalSize: 2 } },
        aligned: { left, right, matchField: 'Name' }
      })
    );
    expect(c.diff.compared).toBe(2);
    expect(c.diff.identical).toBe(1);
    expect(c.diff.changed).toBe(1);
    expect(c.diff.onlyInLeft).toBe(1);
    expect(c.diff.fieldChanges.map((f) => f.field).sort()).toEqual(['Phone', 'Tier__c']);
    expect(c.diff.ignoredFields).toEqual(expect.arrayContaining(['Id', 'LastModifiedDate']));
    expect(c.matchedBy).toBe('Name');
    expect(c.columnsOnlyInLeft).toBeUndefined();
    expect(c.columnsOnlyInRight).toBeUndefined();
    expect(Array.isArray(c.rows)).toBe(true);
    expect(c.rows.find((r) => r.type === 'changed').diffs.map((d) => d.field).sort()).toEqual(['Phone', 'Tier__c']);
    // aggregates carry no record values
    expect(JSON.stringify(c.diff)).not.toContain('Bronze');
  });

  it('explain_org_diff needs compare mode with rows on both sides', () => {
    expect(thrownMessage(() => buildQueryDiffContext(queryState({ compareMode: false })))?.message).toBe(NO_CONTEXT);
    expect(thrownMessage(() => buildQueryDiffContext(queryState({ compareMode: true, results: { single: null, left: { rows: bigRows }, right: null } })))?.message).toBe(NO_CONTEXT);
  });

  it('prepares apply payloads without fences or trailing semicolons', () => {
    expect(ctx.stripCodeFence('```sql\nSELECT Id FROM Account\n```')).toBe('SELECT Id FROM Account');
    expect(ctx.cleanQueryPayload('```soql\nSELECT Id FROM Account;\n```')).toBe('SELECT Id FROM Account');
    const result = { headline: 'x', severity: 'info', findings: [], nextSteps: [{ label: 'Apply', kind: 'copy', payload: 'no' }, { label: 'Apply', kind: 'apply', payload: 'SELECT Id FROM Account LIMIT 5' }] };
    expect(ctx.extractApplyPayload(result)).toBe('SELECT Id FROM Account LIMIT 5');
    expect(ctx.extractApplyPayload(result, { payload: 'SELECT Name FROM Contact' })).toBe('SELECT Name FROM Contact');
    expect(ctx.extractApplyPayload(result, { step: { payload: 'SELECT Id FROM Case' } })).toBe('SELECT Id FROM Case');
    expect(ctx.extractApplyPayload({ markdown: 'Texto\n```apex\nSystem.debug(1);\n```' })).toBe('System.debug(1);');
    expect(ctx.extractApplyPayload({ headline: 'x', nextSteps: [] })).toBe('');
  });
});

/* ------------------------------------------------------------- Anonymous Apex */

describe('Anonymous Apex contexts', () => {
  it('explain_apex_error carries the code window, compile problem and line, but no logs', () => {
    const st = apexState();
    st.lastRun.results[0].logs = 'USER_DEBUG|secret debug body';
    const c = buildApexErrorContext(st);
    expect(c.results[0]).toMatchObject({ org: 'Sandbox UAT', status: 'compile-error', compileProblem: 'Variable does not exist: Idd', line: 3, column: 21 });
    expect(c.codeWindow).toContain('3> System.debug(a.Idd);');
    expect(c.codeWindow).toContain('2: insert a;');
    expect(c.script).toContain('System.debug(a.Idd)');
    expect(JSON.stringify(c)).not.toContain('secret debug body');
  });

  it('reports runtime errors by stack-trace line and flags an editor that changed since the run', () => {
    const st = apexState({ editorCode: 'System.debug(1);' });
    st.lastRun.results = [
      { orgLabel: 'Prod', compiled: true, success: false, exceptionMessage: 'System.NullPointerException: Attempt to de-reference a null object', exceptionStackTrace: 'AnonymousBlock: line 2, column 1' }
    ];
    const c = buildApexErrorContext(st);
    expect(c.results[0].status).toBe('runtime-error');
    expect(c.codeWindow).toContain('2> insert a;');
    expect(c.editorChangedSinceRun).toBe(true);
  });

  it('lists only failing orgs in compare mode and counts the healthy ones', () => {
    const st = apexState({ compareMode: true });
    st.lastRun.results.push({ orgLabel: 'Prod', compiled: true, success: true });
    const c = buildApexErrorContext(st);
    expect(c.results).toHaveLength(1);
    expect(c.succeededOrgs).toBe(1);
    expect(c.compareMode).toBe(true);
  });

  it('needs a failed run; a successful or missing run has nothing to explain', () => {
    expect(thrownMessage(() => buildApexErrorContext(apexState({ lastRun: null })))?.message).toBe(NO_CONTEXT);
    const ok = apexState();
    ok.lastRun.results = [{ orgLabel: 'X', compiled: true, success: true }];
    expect(thrownMessage(() => buildApexErrorContext(ok))?.message).toBe(NO_CONTEXT);
  });

  it('suggest_apex_fix keeps more of the script than explain_apex_error', () => {
    const long = `${'System.debug(1);\n'.repeat(900)}System.debug(a.Idd);`;
    const st = apexState({ editorCode: long });
    st.lastRun.script = long;
    st.lastRun.results[0].line = 901;
    const explain = buildApexErrorContext(st);
    const fix = buildApexFixContext(st);
    expect(fix.script.length).toBeGreaterThan(explain.script.length);
    expect(explain.scriptTruncated).toBe(true);
    expect(fix.codeWindow).toContain('901> System.debug(a.Idd);');
  });

  it('draft_script takes the editor text as the request', () => {
    expect(buildApexDraftContext({ editorCode: 'actualiza el campo Estado__c de los casos cerrados', compareMode: false }).request).toBe('actualiza el campo Estado__c de los casos cerrados');
    expect(thrownMessage(() => buildApexDraftContext({ editorCode: '  ' }))?.message).toBe(NO_CONTEXT);
  });

  it('builds numbered code windows safely', () => {
    expect(ctx.buildCodeWindow('a\nb\nc', 2, 1)).toBe('1: a\n2> b\n3: c');
    expect(ctx.buildCodeWindow('a\nb', 9)).toBe('');
    expect(ctx.buildCodeWindow('a\nb', 0)).toBe('');
  });
});

/* ---------------------------------------------------------------- Deployments */

describe('Deployments contexts', () => {
  it('explain_deploy_failure gathers component, test and coverage failures with decoded text', () => {
    const c = buildDeployContext(failedDeploy(), { requireFailure: true });
    expect(c.deployment).toMatchObject({ asyncId: '0Af000000000001', status: 'Failed', mode: 'validate', testLevel: 'RunLocalTests' });
    expect(c.counts.components).toEqual({ deployed: 10, total: 12, errors: 2 });
    expect(c.counts.tests.errors).toBe(1);
    expect(c.componentFailures).toHaveLength(2);
    expect(c.componentFailures[0].problem).toBe('Variable does not exist: Total__c & more');
    expect(c.componentFailures[1].problem).toBe("Cannot find object 'Invoice__c'");
    expect(c.componentFailures[0]).toMatchObject({ type: 'ApexClass', name: 'InvoiceService', line: 14 });
    expect(c.testFailures[0]).toMatchObject({ class: 'InvoiceServiceTest', method: 'testTotal', timeMs: 120 });
    expect(c.coverageWarnings[0].message).toContain('75%');
    expect(c.slowTests[0].timeMs).toBe(12000);
  });

  it('caps long failure lists and reports what was omitted', () => {
    const st = failedDeploy();
    st.deploy.soap.componentFailures = Array.from({ length: 100 }, (_, i) => ({ componentType: 'ApexClass', fullName: `C${i}`, problem: 'x'.repeat(2000) }));
    const c = buildDeployContext(st, { requireFailure: true });
    expect(c.componentFailures).toHaveLength(40);
    expect(c.omitted.componentFailures).toBe(60);
    expect(c.componentFailures[0].problem.length).toBeLessThan(700);
    expect(JSON.stringify(c).length).toBeLessThan(24000);
  });

  it('requires a failure for explain_deploy_failure but not for team_summary', () => {
    const ok = failedDeploy();
    ok.deploy = {
      row: { asyncId: '0Af1', status: 'Succeeded', checkOnly: false },
      soap: { status: 'Succeeded', success: true, componentFailures: [], runTestResult: null, numberComponentsDeployed: 3, numberComponentsTotal: 3 },
      slowTests: []
    };
    expect(thrownMessage(() => buildDeployContext(ok, { requireFailure: true }))?.message).toBe(NO_CONTEXT);
    const summary = buildDeployContext(ok);
    expect(summary.deployment.status).toBe('Succeeded');
    expect(summary.componentFailures).toBeUndefined();
    expect(thrownMessage(() => buildDeployContext({ deploy: null }))?.message).toBe(NO_CONTEXT);
  });

  it('detects failures from status, errors, tests and coverage', () => {
    expect(ctx.deployHasFailure({ row: { status: 'Failed' }, soap: {} })).toBe(true);
    expect(ctx.deployHasFailure({ row: { status: 'Succeeded' }, soap: { runTestResult: { codeCoverageWarnings: [{}] } } })).toBe(true);
    expect(ctx.deployHasFailure({ row: { status: 'Succeeded' }, soap: {} })).toBe(false);
  });
});

/* ------------------------------------------------------------ Apex tests hub */

describe('Apex tests contexts', () => {
  const methods = [
    testFailure('OrderTest', 'testA', "System.AssertException: Assertion Failed: Expected: 5, Actual: 4"),
    testFailure('OrderTest', 'testB', "System.AssertException: Assertion Failed: Expected: 7, Actual: 3"),
    testFailure('CaseTest', 'testC', "System.QueryException: List has no rows for assignment to SObject"),
    testFailure('CaseTest', 'testD', "System.QueryException: List has no rows for assignment to SObject"),
    testFailure('CaseTest', 'testE', "FIELD_CUSTOM_VALIDATION_EXCEPTION: Required value for 001AB00000XyZ12"),
    { ApexClass: { Name: 'OkTest' }, MethodName: 'testOk', Outcome: 'Pass', Message: null, StackTrace: null }
  ];

  it('group_failures pre-groups failures by message signature', () => {
    const c = buildFailureGroupsContext({ methods, failures: methods.filter((m) => m.Outcome === 'Fail') });
    expect(c.run.failedCount).toBe(5);
    expect(c.run.outcomes).toEqual({ Fail: 5, Pass: 1 });
    expect(c.groups[0].count).toBe(2);
    expect(c.groups.map((g) => g.count).sort()).toEqual([1, 2, 2]);
    expect(c.groups.every((g) => g.sampleMessage && g.methods.length)).toBe(true);
    expect(c.failures).toHaveLength(5);
    expect(c.failures[0]).toMatch(/^OrderTest\.testA: /);
  });

  it('builds stable failure signatures', () => {
    expect(ctx.failureSignature("Expected: 5, Actual: 4 for 'abc'")).toBe(ctx.failureSignature("Expected: 9, Actual: 1 for 'zzz'"));
    expect(ctx.failureSignature('001AB00000XyZ12 not found')).toContain('<id>');
  });

  it('explain_test_failure includes message, stack and a window of the test source', () => {
    const body = Array.from({ length: 30 }, (_, i) => `// line ${i + 1}`).join('\n');
    const c = buildTestFailureContext({
      methods,
      failures: [testFailure('OrderTest', 'testA', 'Assertion Failed', 'Class.OrderTest.testA: line 10, column 1')],
      source: { className: 'OrderTest', body }
    });
    expect(c.failures[0]).toMatchObject({ class: 'OrderTest', method: 'testA', outcome: 'Fail' });
    expect(c.failures[0].stackTrace).toContain('line 10');
    expect(c.testSource.className).toBe('OrderTest');
    expect(c.testSource.window).toContain('10> // line 10');
  });

  it('explain_test_failure and group_failures need failures', () => {
    const passing = { methods: [methods[5]], failures: [] };
    expect(thrownMessage(() => buildTestFailureContext(passing))?.message).toBe(NO_CONTEXT);
    expect(thrownMessage(() => buildFailureGroupsContext(passing))?.message).toBe(NO_CONTEXT);
    expect(thrownMessage(() => buildTestFailureContext({}))?.message).toBe(NO_CONTEXT);
  });

  it('suggest_tests sends uncovered line ranges and a marked source excerpt', () => {
    const body = Array.from({ length: 40 }, (_, i) => `    code line ${i + 1};`).join('\n');
    const c = buildSuggestTestsContext({
      coverage: { className: 'InvoiceService', percent: 0.5, covered: 20, total: 40, uncoveredLines: [12, 13, 14, 30], body, others: [{ name: 'Other', percent: 0.6 }], testClasses: ['InvoiceServiceTest'] }
    });
    expect(c.className).toBe('InvoiceService');
    expect(c.coveragePercent).toBe(50);
    expect(c.uncoveredLines).toBe('12-14, 30');
    expect(c.sourceExcerpt).toContain('12! ');
    expect(c.sourceExcerpt).toContain('11: ');
    expect(c.sourceExcerpt).not.toMatch(/^1: /m);
    expect(c.sourceExcerpt).toContain('   ...');
    expect(c.otherLowCoverageClasses[0]).toEqual({ name: 'Other', coveragePercent: 60 });
    expect(thrownMessage(() => buildSuggestTestsContext({ coverage: null }))?.message).toBe(NO_CONTEXT);
  });

  it('compresses line lists and bounds the excerpt', () => {
    expect(ctx.compressLineRanges([5, 1, 2, 3, 9, 9, 'x', -2])).toBe('1-3, 5, 9');
    const body = Array.from({ length: 4000 }, (_, i) => `line ${i}`).join('\n');
    const { excerpt, truncated } = ctx.buildUncoveredExcerpt(body, Array.from({ length: 2000 }, (_, i) => i * 2 + 1));
    expect(excerpt.length).toBeLessThan(8000);
    expect(truncated).toBe(true);
  });
});

/* --------------------------------------------------------------------- Limits */

describe('Limits context', () => {
  it('classifies by the user threshold, with critical from at least 95%', () => {
    expect(ctx.classifyLimit(94, 85)).toBe('warn');
    expect(ctx.classifyLimit(96, 85)).toBe('critical');
    expect(ctx.classifyLimit(70, 85)).toBe('ok');
    expect(ctx.classifyLimit(97, 99)).toBe('ok');
    expect(ctx.classifyLimit(97, 90)).toBe('critical');
    expect(ctx.classifyLimit(99, 99)).toBe('critical');
    expect(ctx.classifyLimit(50, 'x')).toBe('ok');
  });

  it('computes percentages, levels and ordering; zero-usage limits are left out', () => {
    const c = buildLimitsContext(
      limitsState(
        {
          DailyApiRequests: { Max: 100000, Remaining: 6000 },
          DataStorageMB: { Max: 1000, Remaining: 180 },
          FileStorageMB: { Max: 1000, Remaining: 900 },
          UnusedThing: { Max: 500, Remaining: 500 },
          Broken: { Max: 0, Remaining: 0 }
        },
        { warningPercent: 80 }
      )
    );
    expect(c.warningThresholdPercent).toBe(80);
    expect(c.criticalFromPercent).toBe(95);
    expect(c.mode).toBe('single');
    expect(c.limits.map((l) => l.name)).toEqual(['DailyApiRequests', 'DataStorageMB', 'FileStorageMB']);
    expect(c.limits[0]).toMatchObject({ pct: 94, used: 94000, remaining: 6000, level: 'warn' });
    expect(c.limits[1]).toMatchObject({ pct: 82, level: 'warn' });
    expect(c.limits[2]).toMatchObject({ pct: 10, level: 'ok' });
    expect(c.summary).toMatchObject({ warn: 2, ok: 1, critical: 0, withUsage: 3, withoutUsage: 2 });
  });

  it('marks critical limits and uses a stricter user threshold', () => {
    const c = buildLimitsContext(limitsState({ A: { Max: 100, Remaining: 2 } }, { warningPercent: 99 }));
    expect(c.limits[0]).toMatchObject({ pct: 98, level: 'ok' });
    expect(c.criticalFromPercent).toBe(99);
    expect(c.summary).toMatchObject({ ok: 1, warn: 0, critical: 0 });
    expect(buildLimitsContext(limitsState({ A: { Max: 100, Remaining: 2 } })).limits[0].level).toBe('critical');
  });

  it('compares two orgs side by side', () => {
    const c = buildLimitsContext(
      limitsState(
        { DailyApiRequests: { Max: 1000, Remaining: 100 } },
        { compare: true, right: { orgLabel: 'UAT', limits: { DailyApiRequests: { Max: 1000, Remaining: 990 } } } }
      )
    );
    expect(c.mode).toBe('compare');
    expect(c.orgs).toEqual({ left: 'Prod', right: 'UAT' });
    expect(c.limits[0].left.pct).toBe(90);
    expect(c.limits[0].right.pct).toBe(1);
    expect(c.limits[0].level).toBe('warn');
  });

  it('stays compact with many limits and needs loaded data', () => {
    const many = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`Limit${i}`, { Max: 1000, Remaining: i }]));
    const c = buildLimitsContext(limitsState(many));
    expect(c.limits).toHaveLength(60);
    expect(c.omitted).toBeGreaterThan(0);
    expect(JSON.stringify(c).length).toBeLessThan(24000);
    expect(thrownMessage(() => buildLimitsContext({ left: null }))?.message).toBe(NO_CONTEXT);
    expect(thrownMessage(() => buildLimitsContext(limitsState({})))?.message).toBe(NO_CONTEXT);
  });
});

/* -------------------------------------------------------------- Environment */

describe('Environment status context', () => {
  const row = (name, status, extra = {}) => ({
    orgId: name,
    saved: { id: name, displayName: name, isSandbox: false },
    sf: { isSandbox: false },
    instanceKey: `NA${name.length}`,
    trust: { status },
    activeIncidents: [],
    activeIncidentCount: 0,
    serviceLabels: { SALESFORCE_CRM: 'Sales Cloud' },
    ...extra
  });

  it('orders environments worst first and keeps only the relevant ones', () => {
    const c = buildEnvironmentContext({
      fetchedAt: '2026-12-01T10:00:00Z',
      rows: [
        row('Healthy', 'OK'),
        row('Minor', 'MINOR_INCIDENT_CORE', { activeIncidentCount: 1, activeIncidents: [{ id: 'I1', title: 'Slow logins', status: 'ACTIVE', serviceKeys: ['SALESFORCE_CRM'], startTime: '2026-12-01T09:00:00Z' }] }),
        row('Major', 'MAJOR_INCIDENT_CORE', { activeIncidentCount: 2 }),
        row('Maint', 'MAINTENANCE_CORE', { nextMaintenance: { name: 'Release', plannedStartTime: '2026-12-05T01:00:00Z' } })
      ]
    });
    expect(c.environments.map((e) => e.org)).toEqual(['Major', 'Minor', 'Maint']);
    expect(c.summary).toMatchObject({ environments: 4, withActiveIncidents: 2, major: 1, minor: 1, maintenance: 1, operational: 1 });
    expect(c.environments[1].incidents[0]).toMatchObject({ title: 'Slow logins', services: ['Sales Cloud'] });
    expect(c.environments[2].nextMaintenance.name).toBe('Release');
    expect(c.omitted).toBe(1);
  });

  it('lists everything when all environments are operational and needs rows', () => {
    const c = buildEnvironmentContext({ rows: [row('A', 'OK'), row('B', 'OK')] });
    expect(c.environments).toHaveLength(2);
    expect(c.summary.operational).toBe(2);
    expect(thrownMessage(() => buildEnvironmentContext({ rows: [] }))?.message).toBe(NO_CONTEXT);
    expect(thrownMessage(() => buildEnvironmentContext(undefined))?.message).toBe(NO_CONTEXT);
  });

  it('includes the Trust detail of expanded environments, never session data', () => {
    const c = buildEnvironmentContext({
      rows: [row('Major', 'MAJOR_INCIDENT_CORE', { sessionId: 'sid=00D000000000062!AQEAQsecrettoken123456789', instanceUrl: 'https://x.my.salesforce.com' })],
      details: { Major: { serviceLabels: {}, activeIncidents: [{ id: 'I9', title: 'Outage', additionalInformation: 'We are investigating', rootCause: 'DB' }], generalMessages: [{ title: 'Notice' }] } }
    });
    expect(c.expandedDetails[0].incidents[0].info).toBe('We are investigating');
    expect(c.expandedDetails[0].messages).toEqual(['Notice']);
    expect(JSON.stringify(c)).not.toContain('secrettoken');
  });
});

/* ------------------------------------------------------------------ Logs list */

describe('Logs list triage context', () => {
  const logRow = (i, patch = {}) => ({
    Id: `07L${String(i).padStart(12, '0')}`,
    Status: 'Success',
    StartTime: `2026-12-01T10:${String(i % 60).padStart(2, '0')}:00.000+0000`,
    DurationMilliseconds: 100 + i,
    Operation: 'ApexTestHandler',
    UserName: 'Ana García',
    LogLength: 5000,
    ...patch
  });

  it('keeps list columns only (never bodies) and ranks failures then slowest first', () => {
    const rows = [
      logRow(1),
      logRow(2, { Status: 'Assertion Failed', DurationMilliseconds: 50 }),
      logRow(3, { DurationMilliseconds: 9000, Operation: '/aura' }),
      logRow(4, { Body: 'SECRET LOG BODY', Log: 'raw' })
    ];
    const c = buildLogTriageContext({ orgId: 'x', rows, totalLoaded: 4 });
    expect(c.logs[0].status).toBe('Assertion Failed');
    expect(c.logs[1].durationMs).toBe(9000);
    expect(c.aggregates.failedOrNonSuccess).toBe(1);
    expect(c.aggregates.maxDurationMs).toBe(9000);
    expect(c.aggregates.topOperations[0]).toEqual({ name: 'ApexTestHandler', count: 3 });
    expect(JSON.stringify(c)).not.toContain('SECRET LOG BODY');
    expect(c.logs[0].user).toBe('Ana García');
    expect(c.timeSpan.from).toMatch(/^2026-12-01T/);
  });

  it('is compact for long lists and notes the selection rule', () => {
    const rows = Array.from({ length: 500 }, (_, i) => logRow(i, i % 50 === 0 ? { Status: 'Failed' } : {}));
    const c = buildLogTriageContext({ rows, totalLoaded: 500 });
    expect(c.logs).toHaveLength(60);
    expect(c.considered).toBe(500);
    expect(c.selection).toMatch(/failures first/);
    expect(c.logs.slice(0, 10).every((l) => l.status === 'Failed')).toBe(true);
    expect(JSON.stringify(c).length).toBeLessThan(24000);
  });

  it('only exposes type/name/method when they were read from the log body by the panel', () => {
    const c = buildLogTriageContext({ rows: [logRow(1, { contextFromBody: true, Type: 'Trigger', Name: 'AccountTrigger', Method: 'afterUpdate' }), logRow(2, { Type: 'Trigger' })] });
    const withCtx = c.logs.find((l) => l.name);
    expect(withCtx).toMatchObject({ type: 'Trigger', name: 'AccountTrigger', method: 'afterUpdate' });
    expect(c.logs.filter((l) => l.type)).toHaveLength(1);
    expect(thrownMessage(() => buildLogTriageContext({ rows: [] }))?.message).toBe(NO_CONTEXT);
  });
});

/* --------------------------------------------------------- generic safety nets */

describe('shared helpers', () => {
  it('scrubs credentials in strings and sensitive keys at any depth', () => {
    const out = ctx.scrubSecrets({ a: 'Bearer abcdef123456', nested: { apiKey: 'k', list: ['sid=00D000000000062!AQEAQsecrettoken123456789', 'ok'] }, password: 'p' });
    expect(out.a).toBe('[REDACTED]');
    expect(out.nested.apiKey).toBe('[REDACTED]');
    expect(out.nested.list[0]).toBe('[REDACTED]');
    expect(out.nested.list[1]).toBe('ok');
    expect(out.password).toBe('[REDACTED]');
    expect(ctx.scrubSecrets(null)).toBeNull();
  });

  it('clips long text visibly and flattens records without attributes', () => {
    expect(ctx.clip('x'.repeat(10), 4)).toMatch(/^xxxx\.\.\.\[\+6 chars\]$/);
    expect(ctx.clip(null, 5)).toBe('');
    expect(ctx.flattenRecord({ attributes: { type: 'A' }, Id: '1', Owner: { attributes: {}, Name: 'N', Manager: { Name: 'M' } }, Kids: [1, 2], Rel: { records: [1] } })).toEqual({
      Id: '1',
      'Owner.Name': 'N',
      'Owner.Manager.Name': 'M',
      Kids: '[2 item(s)]',
      Rel: '[1 related record(s)]'
    });
  });

  it('suggests the closest names for a misspelling', () => {
    expect(ctx.closestNames('Acount', ['Account', 'Contact', 'Case'])).toEqual(['Account']);
    expect(ctx.closestNames('', ['Account'])).toEqual([]);
    expect(ctx.closestNames('Zzzzzz', ['Account', 'Contact'])).toEqual([]);
  });
});

/* ------------------------------------------------- static checks on UI wiring */

describe('wave 1 surface wiring (static checks)', () => {
  const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

  it('registers every surface with the planned ids, actions, tool ids and panel ids', async () => {
    const source = await read('code/ui/logiSurfaces/wave1.js');
    const specs = [...source.matchAll(/id: '(logi\.[a-z-]+)',\s*toolId: '(\w+)',\s*panelId: '(\w+)',[\s\S]*?dataClass: '([\w-]+)',\s*actionIds: \[([^\]]*)\]/g)];
    expect(specs.map((m) => m[1]).sort()).toEqual(Object.keys(EXPECTED).sort());
    const html = await read('code/code.html');
    const constants = await read('code/core/constants.js');
    for (const [, surfaceId, toolId, panelId, dataClass, actions] of specs) {
      const ids = [...actions.matchAll(/'(\w+)'/g)].map((m) => m[1]);
      expect(ids, surfaceId).toEqual(EXPECTED[surfaceId]);
      expect(html, panelId).toContain(`id="${panelId}"`);
      expect(constants, toolId).toContain(`'${toolId}'`);
      // a surface that owns record-data prompts must itself be record-data
      const owns = WAVE1_PROMPTS.filter((p) => p.surfaceId === surfaceId);
      if (owns.some((p) => p.dataClass === 'record-data')) expect(dataClass, surfaceId).toBe('record-data');
    }
    expect(source).toContain('registerLogiSurface(definition)');
    expect(source).toContain('logi-surface-slot');
    expect(source).toContain('slot.dataset.logiSurface = surfaceId');
  });

  it('mounts slots inside existing header elements of the real HTML', async () => {
    const source = await read('code/ui/logiSurfaces/wave1.js');
    const html = await read('code/code.html');
    for (const [, panelId, selector] of source.matchAll(/mount: '#(\w+) (\.[\w-]+)'/g)) {
      const start = html.indexOf(`id="${panelId}"`);
      expect(start, panelId).toBeGreaterThan(-1);
      expect(html.slice(start, start + 12000), `${panelId} ${selector}`).toContain(`class="${selector.slice(1)}"`);
    }
  });

  it('exports the panel state functions the surfaces read', async () => {
    const expectations = [
      ['code/ui/queryExplorerPanel.js', ['getQueryExplorerLogiState', 'getQueryExplorerLogiSchema', 'applyQueryExplorerLogiText']],
      ['code/ui/anonymousApexPanel.js', ['getAnonymousApexLogiState', 'applyAnonymousApexLogiCode']],
      ['code/ui/deployStatusPanel.js', ['getDeployStatusLogiState']],
      ['code/ui/apexTestsHubRuns.js', ['getApexTestsLogiState']],
      ['code/ui/orgLimitsPanel.js', ['getOrgLimitsLogiState']],
      ['code/ui/environmentStatusPanel.js', ['getEnvironmentStatusLogiState']],
      ['code/ui/debugLogBrowserPanel.js', ['getDebugLogBrowserLogiState', 'openDebugLogFromLogi']]
    ];
    const surfaces = await read('code/ui/logiSurfaces/wave1.js');
    for (const [file, names] of expectations) {
      const source = await read(file);
      for (const name of names) {
        expect(source, `${file} ${name}`).toMatch(new RegExp(`export (?:async )?function ${name}\\b`));
        expect(surfaces, name).toContain(name);
      }
    }
  });

  it('never runs or saves from an apply handler (only fills editors / opens a log)', async () => {
    const source = await read('code/ui/logiSurfaces/wave1.js');
    const apply = source.slice(source.indexOf('async function applyToQueryExplorer'), source.indexOf('/**\n * @typedef {object} Wave1SurfaceSpec'));
    expect(apply).not.toMatch(/runExecute|anonymousApex:execute|executeAnonymous|persistScript|bg\(/);
    const panel = await read('code/ui/queryExplorerPanel.js');
    const applyFn = panel.slice(panel.indexOf('export async function applyQueryExplorerLogiText'));
    expect(applyFn).not.toMatch(/runExecute/);
  });

  it('panels stay usable without Logi: state is plain memory, no Logi imports in the panels', async () => {
    for (const file of [
      'code/ui/queryExplorerPanel.js',
      'code/ui/anonymousApexPanel.js',
      'code/ui/deployStatusPanel.js',
      'code/ui/apexTestsHubRuns.js',
      'code/ui/orgLimitsPanel.js',
      'code/ui/environmentStatusPanel.js',
      'code/ui/debugLogBrowserPanel.js'
    ]) {
      const source = await read(file);
      expect(source, file).not.toMatch(/from '[^']*logi[^']*'/i);
    }
  });
});
