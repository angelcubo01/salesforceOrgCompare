import { describe, expect, it } from 'vitest';
import { getTranslationDictionaries } from '../shared/i18n.js';
import { logiWave3Es, logiWave3En } from '../shared/i18n/logiWave3.js';
import { WAVE3_PROMPTS, WAVE3_ACTIONS_BY_SURFACE } from '../shared/logi/prompts/wave3.js';
import * as ctx from '../shared/logi/prompts/wave3Context.js';
import { validateLogiPromptRegistry } from '../shared/logi/logiPromptRegistry.js';
import { budgetLogiContext } from '../shared/logi/logiContextBudget.js';
import { LOGI_ACTION_MODES, LOGI_DATA_CLASSES } from '../shared/logi/logiContract.js';
import { validateLogiSurfaceDefinition } from '../shared/logi/logiSurfaces.js';

const {
  LOGI_NO_CONTEXT,
  WAVE3_SURFACES,
  WAVE3_SURFACE_IDS,
  buildSetupAuditContext,
  buildDependencyContext,
  buildObjectDocContext,
  buildObjectSoqlContext,
  buildRestExplainContext,
  buildRestSuggestContext,
  buildMapColumnsContext,
  buildImportQualityContext,
  buildImportErrorsContext,
  buildBulkFailedContext,
  buildEventStreamContext,
  buildFieldHistoryContext,
  buildPackageManifestContext,
  buildCompileErrorContext,
  buildCodeContext,
  mergeEditorAndDeploy,
  parseMappingPayload,
  parseRequestSuggestion,
  sanitizeManifest,
  extractApplyPayload,
  redactRestPath,
  safeResponseHeaders,
  shapeOf,
  detectImportValueIssue,
  splitSalesforceError,
  buildCodeExcerpt,
  chunkLines
} = ctx;

const SYSTEM_CTX = { lang: 'es', persona: 'Logi', hasOrg: true };

const EXPECTED = {
  'logi.setup-audit-trail': ['summarize_window', 'flag_risky_changes'],
  'logi.dependency-explorer': ['impact_analysis'],
  'logi.object-describe': ['document_object', 'soql_from_schema'],
  'logi.rest-explorer': ['explain_response', 'suggest_request'],
  'logi.data-import': ['map_columns', 'explain_row_errors', 'data_quality'],
  'logi.bulk-monitor': ['explain_failed_records'],
  'logi.event-monitor': ['summarize_stream'],
  'logi.field-history': ['record_story'],
  'logi.package-xml': ['build_manifest'],
  'logi.code-edit': ['explain_compile_error', 'review_code', 'generate_test'],
  'logi.code-edit-lightning': ['explain_compile_error', 'review_code', 'generate_test']
};
const MODES = {
  summarize_window: 'insight',
  flag_risky_changes: 'insight',
  impact_analysis: 'insight',
  document_object: 'insight',
  soql_from_schema: 'assist',
  explain_response: 'insight',
  suggest_request: 'assist',
  map_columns: 'assist',
  explain_row_errors: 'insight',
  data_quality: 'insight',
  explain_failed_records: 'insight',
  summarize_stream: 'insight',
  record_story: 'insight',
  build_manifest: 'assist',
  explain_compile_error: 'insight',
  review_code: 'insight',
  generate_test: 'assist'
};
const RECORD_DATA = new Set(['explain_row_errors', 'data_quality', 'explain_failed_records', 'summarize_stream', 'record_story']);
const MARKDOWN = new Set(['document_object', 'review_code', 'generate_test']);

const thrown = (fn) => {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return null;
};

/* ------------------------------------------------------------------ prompts + registry */

describe('wave 3 prompts', () => {
  it('registers exactly the planned actions per surface', () => {
    for (const [surfaceId, actionIds] of Object.entries(EXPECTED)) {
      expect(WAVE3_ACTIONS_BY_SURFACE[surfaceId], surfaceId).toEqual(actionIds);
    }
    expect(Object.keys(WAVE3_ACTIONS_BY_SURFACE).sort()).toEqual(Object.keys(EXPECTED).sort());
    expect(WAVE3_PROMPTS).toHaveLength(Object.values(EXPECTED).flat().length);
  });

  it('has unique (surface, action) ids and stable naming', () => {
    const keys = WAVE3_PROMPTS.map((p) => `${p.surfaceId}::${p.id}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const p of WAVE3_PROMPTS) {
      expect(p.surfaceId).toMatch(/^logi\.[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(p.id).toMatch(/^[a-z][a-z0-9_]*$/);
      expect(p.promptVersion).toBe(1);
    }
  });

  it('uses the planned mode, data class and output format', () => {
    for (const p of WAVE3_PROMPTS) {
      expect(LOGI_ACTION_MODES).toContain(p.mode);
      expect(LOGI_DATA_CLASSES).toContain(p.dataClass);
      expect(p.mode, `${p.surfaceId}/${p.id} mode`).toBe(MODES[p.id]);
      expect(p.dataClass, `${p.surfaceId}/${p.id} dataClass`).toBe(RECORD_DATA.has(p.id) ? 'record-data' : 'metadata');
      expect(p.outputFormat, `${p.surfaceId}/${p.id} format`).toBe(MARKDOWN.has(p.id) ? 'markdown' : 'json');
    }
  });

  it('passes the framework registry validator (es/en keys, language rule, never invent data)', () => {
    expect(validateLogiPromptRegistry({ prompts: WAVE3_PROMPTS })).toEqual([]);
  });

  it('system prompts name the reply language, the persona and forbid inventing data', () => {
    for (const p of WAVE3_PROMPTS) {
      const es = p.buildSystemPrompt({ lang: 'es', persona: 'Logi', hasOrg: true });
      const en = p.buildSystemPrompt({ lang: 'en', persona: 'Ada', hasOrg: false });
      expect(es, `${p.id} es`).toContain('Spanish');
      expect(es, `${p.id} es code`).toContain('code=es');
      expect(en, `${p.id} en`).toContain('English');
      expect(en, `${p.id} persona`).toContain('Ada');
      expect(es, `${p.id} no invent`).toMatch(/never invent/i);
      expect(es, `${p.id} concise`).toMatch(/concise/i);
    }
  });

  it('never names internal tools or functions in the system prompt', () => {
    for (const p of WAVE3_PROMPTS) {
      const text = p.buildSystemPrompt(SYSTEM_CTX);
      expect(text, p.id).not.toMatch(/run_soql|query_org|execute_anonymous|tool_call|function_call/i);
    }
  });

  it('json prompts leave the output contract to the registry; markdown prompts forbid JSON', () => {
    for (const p of WAVE3_PROMPTS) {
      const text = p.buildSystemPrompt(SYSTEM_CTX);
      if (p.outputFormat === 'json') expect(text, p.id).not.toContain('OUTPUT FORMAT (strict)');
      else expect(text, p.id).toMatch(/Markdown/);
    }
  });

  it('record-data prompts explain masking and the "rows" convention', () => {
    for (const p of WAVE3_PROMPTS.filter((x) => x.dataClass === 'record-data')) {
      const text = p.buildSystemPrompt(SYSTEM_CTX);
      expect(text, p.id).toContain('"rows"');
      expect(text, p.id).toMatch(/unmask|masked/i);
    }
  });

  it('assist prompts say they never run or apply anything on their own', () => {
    for (const p of WAVE3_PROMPTS.filter((x) => x.mode === 'assist')) {
      const text = p.buildSystemPrompt(SYSTEM_CTX);
      expect(text, p.id).toMatch(/never claim|not added|only loaded|never sent|nothing is retrieved|never run/i);
    }
  });

  it('buildUserMessage embeds the context and never throws on odd input', () => {
    for (const p of WAVE3_PROMPTS) {
      expect(p.buildUserMessage({ marker: 'ZZ-MARK' })).toContain('ZZ-MARK');
      expect(() => p.buildUserMessage(undefined)).not.toThrow();
      expect(() => p.buildUserMessage('plain text')).not.toThrow();
      const cyclic = {};
      cyclic.self = cyclic;
      expect(() => p.buildUserMessage(cyclic)).not.toThrow();
    }
  });

  it('apply actions tell the model exactly what the apply payload is', () => {
    const payloadHint = {
      soql_from_schema: /plain SOQL/,
      suggest_request: /"method"/,
      map_columns: /header -> field API name/,
      build_manifest: /package\.xml text/
    };
    for (const [id, re] of Object.entries(payloadHint)) {
      const prompt = WAVE3_PROMPTS.find((p) => p.id === id);
      expect(prompt.buildSystemPrompt(SYSTEM_CTX), id).toMatch(re);
      expect(prompt.buildSystemPrompt(SYSTEM_CTX), id).toContain('kind "apply"');
    }
  });
});

/* ----------------------------------------------------------------------------- i18n */

describe('wave 3 i18n', () => {
  const { es, en } = getTranslationDictionaries();

  it('defines the same keys in es and en, all under logi.wave3.', () => {
    expect(Object.keys(logiWave3Es).sort()).toEqual(Object.keys(logiWave3En).sort());
    for (const key of Object.keys(logiWave3Es)) expect(key.startsWith('logi.wave3.'), key).toBe(true);
  });

  it('is merged into the shared dictionaries in both languages without empty text', () => {
    for (const key of Object.keys(logiWave3Es)) {
      expect(typeof es[key], `es ${key}`).toBe('string');
      expect(es[key].trim(), `es ${key}`).not.toBe('');
      expect(typeof en[key], `en ${key}`).toBe('string');
      expect(en[key].trim(), `en ${key}`).not.toBe('');
    }
  });

  it('has a label and a description for every action in es and en', () => {
    for (const p of WAVE3_PROMPTS) {
      for (const field of ['labelKey', 'descriptionKey']) {
        expect(es[p[field]], `es ${p[field]}`).toBeTruthy();
        expect(en[p[field]], `en ${p[field]}`).toBeTruthy();
      }
    }
  });

  it('keeps {placeholders} identical across languages', () => {
    const ph = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
    for (const key of Object.keys(logiWave3Es)) expect(ph(logiWave3Es[key]), key).toBe(ph(logiWave3En[key]));
  });

  it('has a hint for every "no context" error the builders can raise', () => {
    const hints = new Set();
    const probes = [
      () => buildSetupAuditContext({ rows: [] }),
      () => buildDependencyContext(null),
      () => buildObjectDocContext({}),
      () => buildRestExplainContext({}),
      () => buildRestSuggestContext({}),
      () => buildMapColumnsContext({ headers: [] }),
      () => buildMapColumnsContext({ headers: ['A'], fields: [] }),
      () => buildImportQualityContext({ headers: [] }),
      () => buildImportQualityContext({ headers: ['A'], rows: [['x']], columnMap: {}, fields: [] }),
      () => buildImportErrorsContext({ rowStatuses: [] }),
      () => buildBulkFailedContext({}),
      () => buildBulkFailedContext({ job: { id: '750', state: 'JobComplete', numberRecordsFailed: 0 } }),
      () => buildEventStreamContext({ events: [] }),
      () => buildFieldHistoryContext({ rows: [] }),
      () => buildPackageManifestContext({ availableTypes: [] }),
      () => buildPackageManifestContext({ availableTypes: [{ xmlName: 'ApexClass' }], selection: {}, xml: '' }),
      () => buildCompileErrorContext({ deploy: { problems: [] } }),
      () => buildCodeContext({ files: [] })
    ];
    for (const probe of probes) {
      const error = thrown(probe);
      expect(error?.message).toBe(LOGI_NO_CONTEXT);
      expect(error.hintKey).toMatch(/^logi\.wave3\.noContext\./);
      hints.add(error.hintKey);
    }
    for (const key of hints) {
      expect(es[key], `es ${key}`).toBeTruthy();
      expect(en[key], `en ${key}`).toBeTruthy();
    }
  });

  it('has a toast text for every apply feedback key used by the surfaces', () => {
    for (const key of [
      'invalidPayload', 'unavailable', 'mapping', 'mappingNone', 'manifest', 'manifestDropped', 'request', 'soql'
    ]) {
      expect(es[`logi.wave3.apply.${key}`], key).toBeTruthy();
      expect(en[`logi.wave3.apply.${key}`], key).toBeTruthy();
    }
  });
});

/* -------------------------------------------------------------------- surface table */

describe('wave 3 surface table', () => {
  it('lists every surface once with its panel, tool and actions', () => {
    expect(WAVE3_SURFACES.map((s) => s.id).sort()).toEqual(Object.keys(EXPECTED).sort());
    expect(new Set(WAVE3_SURFACES.map((s) => s.id)).size).toBe(WAVE3_SURFACES.length);
    for (const s of WAVE3_SURFACES) {
      expect(s.actionIds, s.id).toEqual(EXPECTED[s.id]);
      expect(s.panelId).toMatch(/Panel$/);
      expect(s.mount.startsWith(`#${s.panelId} `), s.id).toBe(true);
    }
  });

  it('passes the framework surface validator once DOM functions are attached', () => {
    for (const s of WAVE3_SURFACES) {
      const definition = {
        id: s.id,
        toolId: s.toolId,
        panelId: s.panelId,
        dataClass: s.dataClass,
        actionIds: s.actionIds,
        getMount: () => null,
        getContext: () => ({})
      };
      expect(validateLogiSurfaceDefinition(definition), s.id).toEqual([]);
    }
  });

  it('declares record-data on a surface exactly when one of its actions is record-data', () => {
    for (const s of WAVE3_SURFACES) {
      const hasRecord = WAVE3_PROMPTS.some((p) => p.surfaceId === s.id && p.dataClass === 'record-data');
      expect(s.dataClass, s.id).toBe(hasRecord ? 'record-data' : 'metadata');
    }
  });

  it('keeps the exported ids in sync with the table', () => {
    expect(Object.values(WAVE3_SURFACE_IDS).sort()).toEqual(WAVE3_SURFACES.map((s) => s.id).sort());
  });
});

/* ------------------------------------------------------------------------ setup audit */

describe('setup audit trail context', () => {
  const rows = [
    { CreatedDate: '2026-11-30T10:00:00.000+0000', CreatedBy: { Name: 'Ana' }, Section: 'Manage Users', Action: 'changedUserPermission', Display: 'Changed profile System Administrator: Modify All Data' },
    { CreatedDate: '2026-11-30T09:00:00.000+0000', CreatedBy: { Name: 'Ana' }, Section: 'Customize', Action: 'changedLabel', Display: 'Changed label of Account.Rating' },
    { CreatedDate: '2026-11-29T08:00:00.000+0000', CreatedById: '005xx0000012345', Section: 'Apex Class', Action: 'createdApexClass', Display: 'Created class Foo' }
  ];

  it('throws LOGI_NO_CONTEXT with a hint when nothing is loaded', () => {
    expect(thrown(() => buildSetupAuditContext({ rows: [] }))?.message).toBe(LOGI_NO_CONTEXT);
  });

  it('builds a compact window with aggregates and sorted changes', () => {
    const out = buildSetupAuditContext({ rows, filters: { userLabel: 'Ana' } }, { actionId: 'summarize_window' });
    expect(out.totalChanges).toBe(3);
    expect(out.window.from < out.window.to).toBe(true);
    expect(out.byUser[0]).toEqual({ user: 'Ana', count: 2 });
    expect(out.changes[0].at >= out.changes[2].at).toBe(true);
    expect(out.filters).toEqual({ user: 'Ana' });
    expect(out.changes.every((c) => c.riskKeyword === undefined)).toBe(true);
  });

  it('marks and prioritises risky changes for flag_risky_changes', () => {
    const many = Array.from({ length: 400 }, (_, i) => ({
      CreatedDate: `2026-11-01T00:${String(i % 60).padStart(2, '0')}:00.000+0000`,
      CreatedBy: { Name: 'Bot' }, Section: 'Customize', Action: 'changedLabel', Display: `Label ${i}`
    }));
    many.push({ CreatedDate: '2026-10-01T00:00:00.000+0000', CreatedBy: { Name: 'Eve' }, Section: 'Manage Users', Action: 'changedUserPermission', Display: 'Granted Modify All Data' });
    const out = buildSetupAuditContext({ rows: many }, { actionId: 'flag_risky_changes' });
    expect(out.changes.length).toBeLessThanOrEqual(150);
    expect(out.changes.some((c) => c.user === 'Eve' && c.riskKeyword === true)).toBe(true);
    expect(out.totalChanges).toBe(401);
  });

  it('does not contain anything outside the Setup change data', () => {
    const out = buildSetupAuditContext({ rows });
    expect(JSON.stringify(out)).not.toMatch(/Authorization|sessionId|innerText/i);
  });
});

/* -------------------------------------------------------------------- dependencies */

describe('dependency impact context', () => {
  const left = {
    totalCount: 3,
    truncated: false,
    edges: [{ from: 'seed', to: 'a' }, { from: 'b', to: 'seed' }],
    categories: [
      { label: 'ApexClass', type: 'ApexClass', count: 1, items: [{ id: 'a', name: 'Helper', type: 'ApexClass' }] },
      { label: 'Flow', type: 'Flow', count: 1, items: [{ id: 'b', name: 'My_Flow', type: 'Flow' }] }
    ]
  };

  it('requires an analysis', () => {
    expect(thrown(() => buildDependencyContext(null))?.message).toBe(LOGI_NO_CONTEXT);
    expect(thrown(() => buildDependencyContext({ left }))?.message).toBe(LOGI_NO_CONTEXT);
  });

  it('separates what the component uses from what uses it and reports the options', () => {
    const out = buildDependencyContext({
      component: { id: 'seed', name: 'Seed', type: 'ApexClass' },
      options: { transitive: false, includeReferencedBy: true },
      left
    });
    expect(out.dependsOn).toEqual([{ type: 'ApexClass', name: 'Helper' }]);
    expect(out.usedBy).toEqual([{ type: 'Flow', name: 'My_Flow' }]);
    expect(out.options).toEqual({ transitive: false, includeReferencedBy: true });
  });

  it('includes cross-org differences when a second org was analysed', () => {
    const out = buildDependencyContext({
      component: { id: 'seed', name: 'Seed', type: 'ApexClass' },
      options: { transitive: false, includeReferencedBy: false },
      left,
      right: {},
      compared: [{ label: 'ApexClass', hasDiff: true, leftCount: 1, rightCount: 0, rows: [{ name: 'Helper', status: 'leftOnly' }] }]
    });
    expect(out.compare.differences[0].onlyLeft).toEqual(['Helper']);
  });
});

/* ------------------------------------------------------------------ object describe */

describe('object describe contexts', () => {
  const describe_ = {
    name: 'Invoice__c', label: 'Invoice', custom: true, queryable: true, createable: true,
    fields: [
      { name: 'Id', label: 'Record ID', type: 'id', nillable: false, filterable: true, sortable: true, groupable: true },
      { name: 'Name', label: 'Invoice Number', type: 'string', length: 80, nillable: false, nameField: true, filterable: true, sortable: true },
      { name: 'Account__c', label: 'Account', type: 'reference', referenceTo: ['Account'], relationshipName: 'Account__r', nillable: true, custom: true, filterable: true },
      { name: 'Status__c', label: 'Status', type: 'picklist', custom: true, filterable: true, groupable: true, picklistValues: [{ value: 'Open', active: true }, { value: 'Old', active: false }] },
      { name: 'Total__c', label: 'Total', type: 'currency', calculated: true, calculatedFormula: 'A + B', custom: true }
    ],
    childRelationships: [{ relationshipName: 'Lines__r', childSObject: 'Line__c', field: 'Invoice__c' }, { relationshipName: null }],
    recordTypeInfos: [{ name: 'Master', master: true, active: true }]
  };

  it('requires a loaded describe', () => {
    expect(thrown(() => buildObjectDocContext({ describe: null }))?.message).toBe(LOGI_NO_CONTEXT);
    expect(thrown(() => buildObjectSoqlContext({}))?.message).toBe(LOGI_NO_CONTEXT);
  });

  it('documents fields, relationships, record types and formulas without any record data', () => {
    const out = buildObjectDocContext({ describe: describe_ });
    expect(out.object).toMatchObject({ name: 'Invoice__c', fieldCount: 5, childRelationshipCount: 1 });
    expect(out.fields.find((f) => f.name === 'Total__c').formula).toBe('A + B');
    expect(out.fields.find((f) => f.name === 'Status__c').picklistValues).toEqual(['Open']);
    expect(out.childRelationships).toEqual([{ relationshipName: 'Lines__r', childSObject: 'Line__c', field: 'Invoice__c' }]);
    expect(out.recordTypes).toHaveLength(1);
    expect(out).not.toHaveProperty('rows');
  });

  it('gives the SOQL context relationship names and capabilities, not picklist values or formulas', () => {
    const out = buildObjectSoqlContext({ describe: describe_ });
    const account = out.fields.find((f) => f.name === 'Account__c');
    expect(account.relationshipName).toBe('Account__r');
    expect(out.fields.find((f) => f.name === 'Status__c').caps).toContain('g');
    expect(out.fields.find((f) => f.name === 'Status__c').picklistValues).toBeUndefined();
    expect(out.fields.find((f) => f.name === 'Total__c').formula).toBeUndefined();
    expect(out.childRelationships[0].relationshipName).toBe('Lines__r');
  });

  it('caps very wide objects and keeps the most relevant fields', () => {
    const wide = { name: 'Big__c', fields: Array.from({ length: 400 }, (_, i) => ({ name: `F${i}__c`, label: `F${i}`, type: 'string', custom: i % 2 === 0 })) };
    wide.fields.push({ name: 'Id', type: 'id' });
    const out = buildObjectSoqlContext({ describe: wide });
    expect(out.fields.length).toBeLessThanOrEqual(120);
    expect(out.fields.some((f) => f.name === 'Id')).toBe(true);
    expect(out.object.fieldCount).toBe(401);
  });
});

/* ------------------------------------------------------------------------- REST */

describe('REST Explorer contexts', () => {
  const exchange = {
    request: {
      method: 'POST',
      uri: '/services/data/v60.0/query?q=SELECT+Id+FROM+Account+WHERE+Name%3D%27Acme+Corp%27&access_token=abc123',
      headers: { Authorization: 'Bearer 00Dxx!SECRET', 'Content-Type': 'application/json', Cookie: 'sid=SECRET' },
      body: '{"Name":"Acme Corp","Phone":"555-1234","Nested":{"Email":"a@b.com"}}'
    },
    ok: false,
    status: 400,
    statusText: 'Bad Request',
    text: '[{"message":"No such column","errorCode":"INVALID_FIELD"}]',
    json: [{ message: 'No such column', errorCode: 'INVALID_FIELD' }],
    headers: {
      'content-type': 'application/json',
      'set-cookie': 'sid=SECRET; Path=/',
      authorization: 'Bearer SECRET',
      'sforce-limit-info': 'api-usage=10/15000',
      'x-salesforce-session': 'abc'
    }
  };

  it('requires a request/response pair', () => {
    expect(thrown(() => buildRestExplainContext({ lastExchange: null }))?.message).toBe(LOGI_NO_CONTEXT);
  });

  it('strips Authorization, cookies and tokens from headers, path and body', () => {
    const out = buildRestExplainContext({ apiVersion: '60.0', lastExchange: exchange });
    const json = JSON.stringify(out);
    for (const secret of ['SECRET', 'abc123', 'Bearer', 'set-cookie', 'Acme Corp', '555-1234', 'a@b.com']) {
      expect(json, secret).not.toContain(secret);
    }
    expect(out.request.headerNames).toEqual(['Content-Type']);
    expect(out.response.headers).toEqual({ 'content-type': 'application/json', 'sforce-limit-info': 'api-usage=10/15000' });
    expect(out.request.path).toContain('/services/data/v60.0/query');
    expect(out.request.path).toContain("'?'");
    expect(out.request.path).toContain('access_token=[REDACTED]');
  });

  it('keeps the HTTP status, the Salesforce errors and the body structure', () => {
    const out = buildRestExplainContext({ lastExchange: exchange });
    expect(out.response.status).toBe(400);
    expect(out.response.ok).toBe(false);
    expect(out.response.errors[0]).toMatchObject({ errorCode: 'INVALID_FIELD', message: 'No such column' });
    expect(out.request.bodyShape).toEqual({ Name: 'string', Phone: 'string', Nested: { Email: 'string' } });
  });

  it('summarises a successful response by structure and replaces record values', () => {
    const out = buildRestExplainContext({
      lastExchange: {
        request: { method: 'GET', uri: '/services/data/v60.0/query?q=SELECT+Id+FROM+Account' },
        ok: true, status: 200, statusText: 'OK', text: '{}',
        json: { totalSize: 2, done: true, records: [{ attributes: { type: 'Account', url: '/x' }, Id: '001', Name: 'Secret Corp' }] },
        headers: { 'content-type': 'application/json' }
      }
    });
    const shape = out.response.bodyShape;
    expect(shape.totalSize).toBe(2);
    expect(shape.done).toBe(true);
    expect(shape.records._item._record).toBe('Account');
    expect(JSON.stringify(out)).not.toContain('Secret Corp');
  });

  it('suggest_request context carries the form structure, never body values or credentials', () => {
    const out = buildRestSuggestContext({
      apiVersion: '60.0',
      form: { method: 'post', uri: '/services/data/v60.0/sobjects/Account', headers: '{"Authorization":"Bearer X","X-Test":"1"}', body: '{"Name":"Real Name"}' },
      lastExchange: exchange
    });
    const json = JSON.stringify(out);
    expect(json).not.toContain('Real Name');
    expect(json).not.toContain('Bearer');
    expect(out.current.headerNames).toEqual(['X-Test']);
    expect(out.current.method).toBe('POST');
    expect(out.lastResponse.errors[0].errorCode).toBe('INVALID_FIELD');
  });

  it('redactRestPath hides SOQL literals and credentials, and safeResponseHeaders is an allow-list', () => {
    expect(redactRestPath("/services/data/v60.0/query?q=SELECT Id FROM Account WHERE Name='Bob'")).toContain("'?'");
    expect(redactRestPath("/services/data/v60.0/query?q=SELECT Id FROM Account WHERE Name='Bob'")).not.toContain('Bob');
    expect(redactRestPath('https://org.my.salesforce.com/services/data/v60.0/limits?sid=ZZZ')).toBe('/services/data/v60.0/limits?sid=[REDACTED]');
    expect(safeResponseHeaders({ 'Set-Cookie': 'x', 'Content-Type': 'text/plain', Authorization: 'b', Foo: 'bar' })).toEqual({ 'content-type': 'text/plain' });
  });

  it('shapeOf never keeps request body values', () => {
    expect(shapeOf({ a: 'x', b: 5, c: true, d: [1, 2], e: null })).toEqual({ a: 'string', b: 'number', c: 'boolean', d: { _array: 2, _item: 'number' }, e: 'null' });
  });

  it('parseRequestSuggestion only accepts a plain relative request', () => {
    expect(parseRequestSuggestion('{"method":"get","uri":"/services/data/v60.0/limits","body":""}')).toEqual({ method: 'GET', uri: '/services/data/v60.0/limits', body: '' });
    expect(parseRequestSuggestion('{"method":"POST","uri":"https://x.my.salesforce.com/services/data/v60.0/sobjects/Account","body":{"Name":"A"}}')).toMatchObject({ uri: '/services/data/v60.0/sobjects/Account' });
    expect(parseRequestSuggestion('{"method":"TRACE","uri":"/services/x"}')).toBeNull();
    expect(parseRequestSuggestion('{"method":"GET","uri":"javascript:alert(1)"}')).toBeNull();
    expect(parseRequestSuggestion('{"method":"GET","uri":"/ok\\nHost: evil"}')).toBeNull();
    expect(parseRequestSuggestion('not json')).toBeNull();
    expect(parseRequestSuggestion('```json\n{"method":"GET","uri":"/services/data"}\n```')).toMatchObject({ method: 'GET' });
  });
});

/* ------------------------------------------------------------------------ data import */

describe('data import contexts', () => {
  const fields = [
    { name: 'Name', label: 'Account Name', type: 'string', length: 10, nillable: false, createable: true },
    { name: 'Email__c', label: 'Email', type: 'email', nillable: true, createable: true },
    { name: 'Employees', label: 'Employees', type: 'int', nillable: true, createable: true },
    { name: 'Industry', label: 'Industry', type: 'picklist', nillable: true, createable: true, picklistValues: [{ value: 'Energy', label: 'Energy', active: true }] },
    { name: 'AnnualRevenue', label: 'Revenue', type: 'currency', nillable: true, createable: true }
  ];
  const headers = ['Company', 'E-mail', 'Staff', 'Sector'];
  const rows = [
    ['Acme Corp Ltd Long', 'jane.doe@example.com', 'many', 'Energy'],
    ['Beta', 'not-an-email', '12', 'Finance'],
    ['Beta', '  ok@example.com ', '7', 'Energy']
  ];
  const base = { orgId: 'org1', objectApiName: 'Account', operation: 'insert', headers, rows, rowCount: rows.length, fields, columnMap: {}, rowStatuses: [] };

  it('map_columns carries headers and target fields but no row value at all', () => {
    const out = buildMapColumnsContext(base);
    const json = JSON.stringify(out);
    expect(out.csvHeaders).toEqual(headers);
    expect(out.targetFields.map((f) => f.name)).toEqual(['Name', 'Email__c', 'Employees', 'Industry', 'AnnualRevenue']);
    for (const value of ['jane.doe', 'Acme Corp', 'not-an-email', 'Finance', 'many']) expect(json, value).not.toContain(value);
    expect(out).not.toHaveProperty('rows');
    expect(out.requiredWithoutColumn).toEqual(['Name']);
  });

  it('map_columns is metadata: the budgeter finds nothing to strip', () => {
    const out = buildMapColumnsContext(base);
    const budgeted = budgetLogiContext(out, { dataClass: 'metadata' });
    expect(budgeted.droppedRecordData).toBe(false);
    expect(JSON.stringify(budgeted.context)).toContain('csvHeaders');
  });

  it('map_columns masks a header that looks like personal data (header row missing)', () => {
    const out = buildMapColumnsContext({ ...base, headers: ['jane.doe@example.com', 'Name'] });
    expect(JSON.stringify(out)).not.toContain('jane.doe@example.com');
  });

  it('map_columns needs a file and a target object', () => {
    expect(thrown(() => buildMapColumnsContext({ ...base, headers: [] }))?.message).toBe(LOGI_NO_CONTEXT);
    expect(thrown(() => buildMapColumnsContext({ ...base, fields: [] }))?.message).toBe(LOGI_NO_CONTEXT);
  });

  it('parseMappingPayload validates against real headers and writable fields', () => {
    const parsed = parseMappingPayload(
      '{"Company":"name","E-mail":"Email__c","Staff":"Employees","Ghost":"Name","Sector":"Unknown__c","Extra":"_"}',
      headers,
      fields.map((f) => f.name)
    );
    expect(parsed.mapping).toEqual({ Company: 'Name', 'E-mail': 'Email__c', Staff: 'Employees' });
    expect(parsed.ignored.sort()).toEqual(['Extra', 'Ghost', 'Sector']);
    expect(parseMappingPayload('{"Company":"Name","Staff":"Name"}', headers, ['Name']).mapping).toEqual({ Company: 'Name' });
    expect(parseMappingPayload('{"Sector":"_"}', headers, []).mapping).toEqual({ Sector: '_' });
    expect(parseMappingPayload('[1,2]', headers, [])).toBeNull();
    expect(parseMappingPayload('nope', headers, [])).toBeNull();
  });

  it('data_quality profiles columns and keeps example values only under "rows"', () => {
    const out = buildImportQualityContext({
      ...base,
      columnMap: { Company: 'Name', 'E-mail': 'Email__c', Staff: 'Employees', Sector: 'Industry' }
    });
    const byField = Object.fromEntries(out.columns.map((c) => [c.field, c]));
    expect(byField.Name.issues.too_long).toBe(1);
    expect(byField.Name.issues.duplicate_key).toBeUndefined();
    expect(byField.Email__c.issues.bad_email).toBe(1);
    expect(byField.Email__c.issues.stray_whitespace).toBe(1);
    expect(byField.Employees.issues.not_number).toBe(1);
    expect(byField.Industry.issues.not_in_picklist).toBe(1);
    expect(out.totalRows).toBe(3);
    expect(out.rows.length).toBeGreaterThan(0);
    // values live ONLY under rows (the framework gates and masks them)
    const withoutRows = JSON.stringify({ ...out, rows: undefined });
    for (const value of ['jane.doe', 'not-an-email', 'Finance', 'many']) expect(withoutRows, value).not.toContain(value);
  });

  it('data_quality values are removed by the budgeter until the user confirms', () => {
    const out = buildImportQualityContext({ ...base, columnMap: { 'E-mail': 'Email__c' } });
    const blocked = budgetLogiContext(out, { dataClass: 'record-data', confirmedRecordData: false });
    expect(blocked.droppedRecordData).toBe(true);
    expect(JSON.stringify(blocked.context)).not.toContain('not-an-email');
    const allowed = budgetLogiContext(out, { dataClass: 'record-data', confirmedRecordData: true });
    expect(JSON.stringify(allowed.context)).toContain('not-an-email');
  });

  it('data_quality requires at least one mapped column', () => {
    expect(thrown(() => buildImportQualityContext({ ...base, columnMap: {} }))?.message).toBe(LOGI_NO_CONTEXT);
  });

  it('explain_row_errors groups equal errors and samples failed rows', () => {
    const statuses = [
      { status: 'Failed', detail: 'REQUIRED_FIELD_MISSING:Required fields are missing: [Name]:Name --' },
      { status: 'Failed', detail: 'REQUIRED_FIELD_MISSING:Required fields are missing: [Name]:Name --' },
      { status: 'Succeeded', detail: '001xx000003DGb2AAG' }
    ];
    const out = buildImportErrorsContext({ ...base, columnMap: { Company: 'Name', 'E-mail': 'Email__c' }, rowStatuses: statuses });
    expect(out.failed).toBe(2);
    expect(out.succeeded).toBe(1);
    expect(out.errorGroups).toHaveLength(1);
    expect(out.errorGroups[0]).toMatchObject({ code: 'REQUIRED_FIELD_MISSING', count: 2, rowNumbers: [1, 2] });
    expect(out.rows[0]).toMatchObject({ row: 1 });
    expect(out.rows[0].values.Name).toBe('Acme Corp Ltd Long');
    const blocked = budgetLogiContext(out, { dataClass: 'record-data', confirmedRecordData: false });
    expect(JSON.stringify(blocked.context)).not.toContain('Acme Corp');
  });

  it('explain_row_errors requires failed rows', () => {
    expect(thrown(() => buildImportErrorsContext({ ...base, rowStatuses: [{ status: 'Succeeded' }] }))?.message).toBe(LOGI_NO_CONTEXT);
  });

  it('helpers: value issues and Salesforce error splitting', () => {
    expect(detectImportValueIssue('2026-13-45x', { type: 'date' })).toBe('bad_date');
    expect(detectImportValueIssue('2026-12-01', { type: 'date' })).toBeNull();
    expect(detectImportValueIssue('maybe', { type: 'boolean' })).toBe('bad_boolean');
    expect(detectImportValueIssue('abc', { type: 'reference', referenceTo: ['Account'] })).toBe('not_id');
    expect(detectImportValueIssue('', { type: 'int' })).toBeNull();
    expect(splitSalesforceError('DUPLICATE_VALUE:duplicate value found: Email__c duplicates value on record with id: 001xx000003DGb2AAG:--')).toMatchObject({ code: 'DUPLICATE_VALUE' });
    expect(splitSalesforceError('plain message')).toEqual({ code: '', message: 'plain message' });
  });
});

/* ------------------------------------------------------------------------------ bulk */

describe('bulk failed records context', () => {
  const job = { id: '750xx0000000001', state: 'JobComplete', operation: 'insert', object: 'Account', numberRecordsProcessed: 10, numberRecordsFailed: 2 };
  const failedCsv = [
    '"sf__Id","sf__Error","Name","Email"',
    '"","DUPLICATES_DETECTED:Use one of these records?:--","Acme","jane@example.com"',
    '"","REQUIRED_FIELD_MISSING:Required fields are missing: [Name]:Name --","","bob@example.com"'
  ].join('\n');

  it('requires a loaded job and some failure', () => {
    expect(thrown(() => buildBulkFailedContext({ job: null }))?.message).toBe(LOGI_NO_CONTEXT);
    expect(thrown(() => buildBulkFailedContext({ job: { ...job, numberRecordsFailed: 0 } }))?.message).toBe(LOGI_NO_CONTEXT);
  });

  it('groups errors and keeps the failed values only under "rows"', () => {
    const out = buildBulkFailedContext({ job, bulkApiKind: 'bulk2-ingest', batches: [], failedResults: [{ batchId: 'failedResults', text: failedCsv }] });
    expect(out.failedRecordsParsed).toBe(2);
    expect(out.errorGroups.map((g) => g.code).sort()).toEqual(['DUPLICATES_DETECTED', 'REQUIRED_FIELD_MISSING']);
    expect(out.job).toMatchObject({ id: '750xx0000000001', recordsFailed: 2, api: 'bulk2-ingest' });
    expect(out.rows[0].values).toEqual({ Name: 'Acme', Email: 'jane@example.com' });
    const withoutRows = JSON.stringify({ ...out, rows: undefined });
    expect(withoutRows).not.toContain('jane@example.com');
    expect(withoutRows).not.toContain('Acme');
  });

  it('still explains a broken job when no failed result was downloaded', () => {
    const out = buildBulkFailedContext({ job: { ...job, state: 'Failed', numberRecordsFailed: 0 }, failedResults: [] });
    expect(out.job.state).toBe('Failed');
  });

  it('pickFailedResultBatches chooses the right result files', () => {
    expect(ctx.pickFailedResultBatches('bulk2-ingest', [{ id: 'successfulResults' }, { id: 'failedResults' }])).toEqual([{ id: 'failedResults' }]);
    expect(ctx.pickFailedResultBatches('bulk2-query', [{ id: 'results' }])).toEqual([]);
    expect(ctx.pickFailedResultBatches('bulk1', [{ id: 'a', numberRecordsFailed: 0 }, { id: 'b', numberRecordsFailed: 3 }])).toEqual([{ id: 'b', numberRecordsFailed: 3 }]);
  });
});

/* ------------------------------------------------------------------------------ events */

describe('event stream context', () => {
  const events = Array.from({ length: 30 }, (_, i) => ({
    receivedAt: Date.UTC(2026, 11, 1, 10, 0, i * 10),
    channel: '/data/AccountChangeEvent',
    replayId: i < 20 ? 100 + i : 130 + i,
    data: {
      payload: {
        Name: `Person ${i} person${i}@example.com`,
        ChangeEventHeader: { changeType: i % 3 ? 'UPDATE' : 'CREATE', entityName: 'Account', changedFields: ['Name', 'Phone'] }
      }
    }
  }));

  it('requires captured events', () => {
    expect(thrown(() => buildEventStreamContext({ events: [] }))?.message).toBe(LOGI_NO_CONTEXT);
  });

  it('summarises the stream with aggregates and a bounded sample under "rows"', () => {
    const out = buildEventStreamContext({ channel: '/data/AccountChangeEvent', channelType: 'changeEvent', listening: true, events });
    expect(out.eventCount).toBe(30);
    expect(out.rows.length).toBeLessThanOrEqual(15);
    expect(out.replayGaps).toBe(1);
    expect(out.entities).toEqual([{ entity: 'Account', count: 30 }]);
    expect(out.changedFields.map((f) => f.field).sort()).toEqual(['Name', 'Phone']);
    expect(out.eventsPerMinute).toBeGreaterThan(0);
  });

  it('keeps payload values only under "rows"', () => {
    const out = buildEventStreamContext({ events });
    expect(JSON.stringify({ ...out, rows: undefined })).not.toContain('example.com');
    const masked = budgetLogiContext(out, { dataClass: 'record-data', confirmedRecordData: true });
    expect(JSON.stringify(masked.context)).not.toContain('person1@example.com');
    expect(JSON.stringify(masked.context)).toContain('[email]');
  });
});

/* -------------------------------------------------------------------------- field history */

describe('field history context', () => {
  const rows = Array.from({ length: 120 }, (_, i) => ({
    CreatedDate: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
    CreatedBy: { Name: i % 2 ? 'Ana' : 'Luis' },
    Field: i % 2 ? 'Status' : 'OwnerId',
    OldValue: `old ${i}`,
    NewValue: `new ${i}`
  }));

  it('requires loaded history', () => {
    expect(thrown(() => buildFieldHistoryContext({ rows: [] }))?.message).toBe(LOGI_NO_CONTEXT);
  });

  it('is chronological, keeps head and tail, and puts values only under "rows"', () => {
    const out = buildFieldHistoryContext({
      objectApiName: 'Opportunity', recordId: '006xx000001abcd',
      trackedFields: [{ apiName: 'Status', label: 'Stage' }], rows: [...rows].reverse()
    });
    expect(out.totalChanges).toBe(120);
    expect(out.rows.length).toBe(80);
    expect(out.rows[0].at < out.rows[79].at).toBe(true);
    expect(out.omittedMiddleChanges).toBe(40);
    expect(out.rows[1].field).toBe('Stage (Status)');
    expect(JSON.stringify({ ...out, rows: undefined })).not.toContain('old 5');
  });
});

/* ----------------------------------------------------------------------- package.xml */

describe('package.xml contexts', () => {
  const availableTypes = [{ xmlName: 'ApexClass' }, { xmlName: 'CustomObject' }, { xmlName: 'Report', inFolder: true }];

  it('requires the org types and some selection', () => {
    expect(thrown(() => buildPackageManifestContext({ availableTypes: [] }))?.message).toBe(LOGI_NO_CONTEXT);
    expect(thrown(() => buildPackageManifestContext({ availableTypes, selection: {}, xml: '' }))?.message).toBe(LOGI_NO_CONTEXT);
  });

  it('describes the available types, the selection and the folder types', () => {
    const out = buildPackageManifestContext({
      apiVersion: '60.0', availableTypes, selection: { ApexClass: ['A', 'B'], CustomObject: ['*'] }, xml: '<Package/>',
      currentType: 'ApexClass', currentTypeMembers: ['A', 'B', 'C']
    });
    expect(out.availableTypes.join(',')).toContain('ApexClass');
    expect(out.folderTypes).toEqual(['Report']);
    expect(out.currentSelection.ApexClass.members).toEqual(['A', 'B']);
    expect(out.openTypeMembers).toEqual(['A', 'B', 'C']);
  });

  it('splits a very long type list into chunks that fit the per-string budget', () => {
    const many = Array.from({ length: 900 }, (_, i) => ({ xmlName: `Type${i}Metadata` }));
    const out = buildPackageManifestContext({ availableTypes: many, selection: { Type1Metadata: ['x'] }, xml: '' });
    expect(out.availableTypes.length).toBeGreaterThan(1);
    expect(out.availableTypes.every((chunk) => chunk.length <= 3000)).toBe(true);
    const budgeted = budgetLogiContext(out, { dataClass: 'metadata' });
    expect(JSON.stringify(budgeted.context)).toContain('Type899Metadata');
  });

  it('sanitizeManifest rebuilds valid XML and drops unknown types and folder wildcards', () => {
    const suggested = `\`\`\`xml
<Package xmlns="http://soap.sforce.com/2006/04/metadata">
  <types><members>Zed</members><members>Alpha</members><name>ApexClass</name></types>
  <types><members>*</members><name>Report</name></types>
  <types><members>*</members><name>MadeUpType</name></types>
  <types><members>&lt;script&gt;</members><name>CustomObject</name></types>
  <version>99.0</version>
</Package>
\`\`\``;
    const out = sanitizeManifest(suggested, { availableTypes, apiVersion: '60.0' });
    expect(out.ok).toBe(true);
    expect(out.droppedTypes).toEqual(['MadeUpType']);
    expect(out.droppedWildcards).toEqual(['Report']);
    expect(out.xml).toContain('<version>60.0</version>');
    expect(out.xml.indexOf('<members>Alpha</members>')).toBeLessThan(out.xml.indexOf('<members>Zed</members>'));
    expect(out.xml).not.toContain('<script>');
    expect(out.xml).not.toContain('MadeUpType');
    expect(out.types).toBe(1);
  });

  it('sanitizeManifest rejects text that is not a package manifest', () => {
    expect(sanitizeManifest('hello', { availableTypes }).ok).toBe(false);
    expect(sanitizeManifest('<Package></Package>', { availableTypes }).ok).toBe(false);
    expect(sanitizeManifest('<Package><types><members>X</members><name>Unknown</name></types></Package>', { availableTypes }).reason).toBe('empty');
  });
});

/* ------------------------------------------------------------------------- code editor */

describe('code editor contexts', () => {
  const code = ['public class Foo {', '  public void run() {', '    Integer x = ;', '  }', '}'].join('\n');
  const editor = { kind: 'apex', orgId: 'org1', name: 'Foo', activeFileName: 'Foo.cls', files: [{ fileName: 'Foo.cls', content: code }] };
  const failure = { componentType: 'ApexClass', fullName: 'Foo', fileName: 'classes/Foo.cls', problem: 'unexpected token: ;', problemType: 'Error', lineNumber: '3', columnNumber: '17' };

  it('requires problems for explain_compile_error and a file for review/test', () => {
    expect(thrown(() => buildCompileErrorContext({ ...editor, deploy: { problems: [] } }))?.message).toBe(LOGI_NO_CONTEXT);
    expect(thrown(() => buildCodeContext({ files: [] }))?.message).toBe(LOGI_NO_CONTEXT);
  });

  it('compile error context includes line, column, message and a numbered excerpt with the problem line marked', () => {
    const out = buildCompileErrorContext(mergeEditor({ componentFailures: [failure] }));
    expect(out.problems).toEqual([{ file: 'Foo.cls', type: 'Error', line: 3, column: 17, message: 'unexpected token: ;' }]);
    expect(out.excerpts).toHaveLength(1);
    expect(out.excerpts[0]).toMatchObject({ file: 'Foo.cls', line: 3, column: 17 });
    expect(out.excerpts[0].code).toContain('>>3|     Integer x = ;');
    expect(out.excerpts[0].code).toContain('1| public class Foo {');
  });

  function mergeEditor(deploy) {
    return mergeEditorAndDeploy(editor, { asyncId: '0Af1', checkOnly: true, status: 'Failed', ...deploy });
  }

  it('uses the code as it was deployed and says when the editor changed since', () => {
    const changed = { ...editor, files: [{ fileName: 'Foo.cls', content: `// new line\n${code}` }] };
    const merged = mergeEditorAndDeploy(changed, {
      asyncId: '0Af1', status: 'Failed', componentFailures: [failure], draftFiles: [{ fileName: 'Foo.cls', content: code }]
    });
    const out = buildCompileErrorContext(merged);
    expect(out.deploy).toMatchObject({ codeFrom: 'the code as it was when deployed', editorChangedSinceDeploy: true });
    expect(out.excerpts[0].code).toContain('>>3|     Integer x = ;');
  });

  it('separates problems of other components and decodes HTML entities', () => {
    const out = buildCompileErrorContext(mergeEditor({
      componentFailures: [
        { ...failure, problem: 'Variable &apos;x&apos; does not exist' },
        { componentType: 'ApexClass', fullName: 'Other', fileName: 'classes/Other.cls', problem: 'bad', lineNumber: '2' }
      ]
    }));
    expect(out.problems).toHaveLength(1);
    expect(out.problems[0].message).toBe("Variable 'x' does not exist");
    expect(out.otherProblems).toEqual([{ component: 'Other', line: 2, message: 'bad' }]);
  });

  it('keeps going without an excerpt when the line is out of range', () => {
    const out = buildCompileErrorContext(mergeEditor({ componentFailures: [{ ...failure, lineNumber: '99' }] }));
    expect(out.excerpts).toBeUndefined();
    expect(out.problems[0].line).toBe(99);
  });

  it('accepts a whole-deploy error message with no component problems', () => {
    const out = buildCompileErrorContext(mergeEditor({ errorMessage: 'UNKNOWN_EXCEPTION', componentFailures: [] }));
    expect(out.deploy.errorMessage).toBe('UNKNOWN_EXCEPTION');
  });

  it('buildCodeExcerpt marks the problem line and clamps at the file edges', () => {
    const ex = buildCodeExcerpt(code, 1, 2);
    expect(ex.from).toBe(1);
    expect(ex.code.split('\n')[0]).toBe('>>1| public class Foo {');
    expect(buildCodeExcerpt(code, 0)).toBeNull();
    expect(buildCodeExcerpt(code, 50)).toBeNull();
  });

  it('review/test context numbers the lines, splits long code in blocks and caps the total', () => {
    const big = Array.from({ length: 3000 }, (_, i) => `    System.debug('line ${i}');`).join('\n');
    const out = buildCodeContext({ ...editor, files: [{ fileName: 'Big.cls', content: big }] });
    expect(out.truncated).toBe(true);
    expect(out.files[0].lineCount).toBe(3000);
    expect(out.files[0].shownLines).toBeLessThan(3000);
    expect(out.files[0].code.length).toBeGreaterThan(1);
    expect(out.files[0].code.every((block) => block.length <= 1900)).toBe(true);
    expect(out.files[0].code[0]).toContain('1|');
    const budgeted = budgetLogiContext(out, { dataClass: 'metadata' });
    expect(JSON.stringify(budgeted.context)).toContain('line 0');
  });

  it('orders Lightning files with the controller first', () => {
    const out = buildCodeContext({
      kind: 'lwc', name: 'cmp', files: [
        { fileName: 'cmp.css', content: '.a{}' }, { fileName: 'cmp.html', content: '<div></div>' }, { fileName: 'cmp.js', content: 'export default class A {}' }
      ]
    });
    expect(out.files.map((f) => f.fileName)).toEqual(['cmp.js', 'cmp.html', 'cmp.css']);
  });

  it('chunkLines never exceeds the block size', () => {
    const chunks = chunkLines(Array.from({ length: 50 }, (_, i) => `${i}| ${'x'.repeat(100)}`), 500);
    expect(chunks.every((c) => c.length <= 520)).toBe(true);
    expect(chunks.join('\n').split('\n')).toHaveLength(50);
  });
});

/* ----------------------------------------------------------------- apply payload helper */

describe('extractApplyPayload', () => {
  it('prefers an explicit payload, then the first apply step, then a fenced block', () => {
    expect(extractApplyPayload({}, { payload: 'SELECT 1' })).toBe('SELECT 1');
    expect(extractApplyPayload({ nextSteps: [{ kind: 'copy', payload: 'x' }, { kind: 'apply', payload: 'SELECT Id FROM Account' }] })).toBe('SELECT Id FROM Account');
    expect(extractApplyPayload({ markdown: 'text\n```sql\nSELECT 2\n```' })).toBe('SELECT 2');
    expect(extractApplyPayload({ nextSteps: [{ kind: 'apply', payload: '```xml\n<a/>\n```' }] })).toBe('<a/>');
    expect(extractApplyPayload({})).toBe('');
  });
});

/* ------------------------------------------------------------------ cross-cutting privacy */

describe('privacy contract for wave 3 contexts', () => {
  it('metadata builders never expose a "rows" key', () => {
    const metadata = [
      buildSetupAuditContext({ rows: [{ CreatedDate: '2026-01-01T00:00:00Z', Section: 'S', Action: 'A', Display: 'D' }] }),
      buildObjectDocContext({ describe: { name: 'A', fields: [{ name: 'Id', type: 'id' }] } }),
      buildObjectSoqlContext({ describe: { name: 'A', fields: [{ name: 'Id', type: 'id' }] } }),
      buildRestSuggestContext({ form: { method: 'GET', uri: '/services/data' } }),
      buildPackageManifestContext({ availableTypes: [{ xmlName: 'ApexClass' }], selection: { ApexClass: ['A'] } }),
      buildCodeContext({ files: [{ fileName: 'A.cls', content: 'class A {}' }] })
    ];
    for (const out of metadata) expect(out).not.toHaveProperty('rows');
  });

  it('declares record-data only where record values can be sent', () => {
    const recordIds = WAVE3_PROMPTS.filter((p) => p.dataClass === 'record-data').map((p) => p.id).sort();
    expect(recordIds).toEqual([...RECORD_DATA].sort());
  });
});
