import { beforeAll, describe, expect, it } from 'vitest';
import { WAVE2_PROMPTS, wave2ContextBlock } from '../shared/logi/prompts/wave2.js';
import {
  WAVE2_LIMITS,
  RISKY_SYSTEM_PERMISSIONS,
  classifySystemPermission,
  cleanValue,
  scrubSecrets
} from '../shared/logi/prompts/wave2Shared.js';
import {
  budgetUnifiedDiff,
  buildApexCoverageContext,
  buildComparatorContext,
  buildFieldDependencyContext,
  buildMetadataTypeCompareContext,
  buildPermissionAccessContext,
  buildPermissionDiffContext,
  buildRecordCompareContext,
  buildSetupRecordsCompareContext,
  compactOrgLabel,
  computeComparatorDiff,
  dealignAlignedTexts,
  diffPermissionXml,
  isSystemNoiseField,
  parseUnifiedDiff
} from '../shared/logi/prompts/wave2Context.js';
import { logiWave2Es, logiWave2En } from '../shared/i18n/logiWave2.js';
import { getTranslationDictionaries } from '../shared/i18n.js';
import { buildBaseSystemPrompt } from '../shared/logi/logiBasePrompt.js';
import { validateLogiPromptRegistry, setLogiPromptsForTests } from '../shared/logi/logiPromptRegistry.js';
import { LOGI_ACTION_MODES, LOGI_DATA_CLASSES } from '../shared/logi/logiContract.js';

const SURFACES = [
  'logi.comparator',
  'logi.permission-diff',
  'logi.permission-access',
  'logi.metadata-type-compare',
  'logi.custom-settings-compare',
  'logi.custom-metadata-compare',
  'logi.record-compare',
  'logi.apex-coverage',
  'logi.field-dependency'
];

const EXPECTED_ACTIONS = {
  'logi.comparator': ['explain_change', 'access_delta', 'release_notes'],
  'logi.permission-diff': ['explain_effective_access', 'flag_risky_permissions'],
  'logi.permission-access': ['explain_pending_changes', 'least_privilege'],
  'logi.metadata-type-compare': ['summarize_drift'],
  'logi.custom-settings-compare': ['summarize_drift'],
  'logi.custom-metadata-compare': ['summarize_drift'],
  'logi.record-compare': ['meaningful_differences'],
  'logi.apex-coverage': ['summarize_drift'],
  'logi.field-dependency': ['summarize_drift']
};

const SECRETS = [
  'sk-or-v1-abcdef0123456789abcdef0123456789',
  ['AIza', 'SyA-1234567890abcdefghijklmnopqrstu'].join(''),
  '00D5g000001AbCdEAK!AQEAQabcdefghijklmnopqrstuvwxyz0123456789',
  'Bearer abcdefghijklmnop.qrstuvwxyz'
];

const ORGS = [
  { id: 'org-left-id', label: 'Dev Sandbox (admin@corp.example)', instanceUrl: 'https://corp--dev.my.salesforce.com' },
  { id: 'org-right-id', label: 'Prod - main', instanceUrl: 'https://corp.my.salesforce.com' }
];

const PERMISSION_SET_LEFT = `<?xml version="1.0" encoding="UTF-8"?>
<PermissionSet xmlns="http://soap.sforce.com/2006/04/metadata">
    <classAccesses>
        <apexClass>OldHelper</apexClass>
        <enabled>true</enabled>
    </classAccesses>
    <fieldPermissions>
        <editable>false</editable>
        <field>Account.Rating</field>
        <readable>true</readable>
    </fieldPermissions>
    <objectPermissions>
        <allowCreate>true</allowCreate>
        <allowDelete>false</allowDelete>
        <allowEdit>true</allowEdit>
        <allowRead>true</allowRead>
        <modifyAllRecords>false</modifyAllRecords>
        <object>Account</object>
        <viewAllRecords>false</viewAllRecords>
    </objectPermissions>
    <userPermissions>
        <enabled>true</enabled>
        <name>ApiEnabled</name>
    </userPermissions>
</PermissionSet>
`;

const PERMISSION_SET_RIGHT = `<?xml version="1.0" encoding="UTF-8"?>
<PermissionSet xmlns="http://soap.sforce.com/2006/04/metadata">
    <fieldPermissions>
        <editable>true</editable>
        <field>Account.Rating</field>
        <readable>true</readable>
    </fieldPermissions>
    <objectPermissions>
        <allowCreate>true</allowCreate>
        <allowDelete>true</allowDelete>
        <allowEdit>true</allowEdit>
        <allowRead>true</allowRead>
        <modifyAllRecords>true</modifyAllRecords>
        <object>Account</object>
        <viewAllRecords>true</viewAllRecords>
    </objectPermissions>
    <userPermissions>
        <enabled>true</enabled>
        <name>ApiEnabled</name>
    </userPermissions>
    <userPermissions>
        <enabled>true</enabled>
        <name>ModifyAllData</name>
    </userPermissions>
    <tabSettings>
        <tab>standard-Account</tab>
        <visibility>DefaultOn</visibility>
    </tabSettings>
</PermissionSet>
`;

function expectNoContext(fn) {
  let thrown;
  try {
    fn();
  } catch (e) {
    thrown = e;
  }
  expect(thrown).toBeInstanceOf(Error);
  expect(thrown.message).toBe('LOGI_NO_CONTEXT');
}

function expectNoSecrets(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  for (const secret of SECRETS) expect(text).not.toContain(secret);
  expect(text).not.toMatch(/sk-or-v1-/);
  expect(text).not.toMatch(/AIzaSy/);
  expect(text).not.toMatch(/00D5g000001AbCdEAK!/);
}

describe('wave2 prompt definitions', () => {
  it('registers exactly the planned actions for the nine surfaces', () => {
    for (const surfaceId of SURFACES) {
      const ids = WAVE2_PROMPTS.filter((p) => p.surfaceId === surfaceId).map((p) => p.id);
      expect(ids.sort()).toEqual([...EXPECTED_ACTIONS[surfaceId]].sort());
    }
    expect(WAVE2_PROMPTS).toHaveLength(Object.values(EXPECTED_ACTIONS).flat().length);
    expect(new Set(WAVE2_PROMPTS.map((p) => p.surfaceId))).toEqual(new Set(SURFACES));
  });

  it('has unique (surface, action) ids and a versioned, well-formed definition', () => {
    const seen = new Set();
    for (const p of WAVE2_PROMPTS) {
      const key = `${p.surfaceId}::${p.id}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
      expect(p.id).toMatch(/^[a-z][a-z0-9_]*$/);
      expect(p.surfaceId).toMatch(/^logi\.[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(LOGI_ACTION_MODES).toContain(p.mode);
      expect(LOGI_DATA_CLASSES).toContain(p.dataClass);
      expect(p.promptVersion).toBe(1);
      expect(['json', 'markdown']).toContain(p.outputFormat);
      expect(typeof p.buildSystemPrompt).toBe('function');
      expect(typeof p.buildUserMessage).toBe('function');
    }
  });

  it('uses the requested mode, data class and output format per action', () => {
    const get = (s, a) => WAVE2_PROMPTS.find((p) => p.surfaceId === s && p.id === a);
    expect(get('logi.comparator', 'explain_change')).toMatchObject({ mode: 'insight', outputFormat: 'json', dataClass: 'metadata' });
    expect(get('logi.comparator', 'access_delta')).toMatchObject({ mode: 'insight', outputFormat: 'json' });
    expect(get('logi.comparator', 'release_notes')).toMatchObject({ mode: 'insight', outputFormat: 'markdown' });
    expect(get('logi.permission-diff', 'flag_risky_permissions')).toMatchObject({ mode: 'insight', outputFormat: 'json' });
    expect(get('logi.permission-access', 'least_privilege')).toMatchObject({ mode: 'assist', outputFormat: 'markdown' });
    expect(get('logi.record-compare', 'meaningful_differences')).toMatchObject({ mode: 'insight', dataClass: 'record-data' });
    // Only record compare may carry record data.
    expect(WAVE2_PROMPTS.filter((p) => p.dataClass === 'record-data').map((p) => p.surfaceId)).toEqual(['logi.record-compare']);
  });

  it('tells the model to reply in the requested language and never invent org data', () => {
    for (const p of WAVE2_PROMPTS) {
      for (const [lang, marker] of [['es', 'Spanish'], ['fr', 'French'], ['ja', 'Japanese']]) {
        const system = p.buildSystemPrompt({ lang, persona: 'Logi', hasOrg: true });
        expect(system, `${p.surfaceId}/${p.id} ${lang}`).toContain(marker);
        expect(system).toContain(`code=${lang}`);
        expect(system).toMatch(/never invent|do not invent/i);
      }
    }
  });

  it('uses the persona and never names internal tools', () => {
    for (const p of WAVE2_PROMPTS) {
      const system = p.buildSystemPrompt({ lang: 'en', persona: 'Nova', hasOrg: false });
      expect(system).toContain('You are Nova');
      expect(system).not.toMatch(/get_[a-z_]+\(|function call|tool call/i);
    }
  });

  it('is accepted by the framework prompt registry validator', () => {
    const errors = validateLogiPromptRegistry({ prompts: WAVE2_PROMPTS, dictionaries: getTranslationDictionaries() });
    expect(errors).toEqual([]);
    setLogiPromptsForTests(null);
  });

  it('builds user messages from the context without leaking credentials', () => {
    const context = {
      leftOrg: 'Dev',
      note: `token=${SECRETS[0]} and ${SECRETS[1]}`,
      authorization: SECRETS[3],
      unifiedDiff: `diff --git a/x b/x\n@@ -1 +1 @@\n-a\n+key ${SECRETS[2]}\n`
    };
    for (const p of WAVE2_PROMPTS) {
      const message = p.buildUserMessage(context);
      expect(typeof message).toBe('string');
      expect(message.length).toBeGreaterThan(40);
      expectNoSecrets(message);
    }
  });

  it('renders the unified diff as a diff block and keeps the rest as JSON', () => {
    const block = wave2ContextBlock({ counts: { hunks: 1 }, unifiedDiff: '@@ -1 +1 @@\n-a\n+b' });
    expect(block).toContain('"counts":{"hunks":1}');
    expect(block).toContain('```diff');
    expect(block).toContain('-a\n+b');
    expect(wave2ContextBlock(null)).toContain('Context (JSON');
  });

  it('flags the risky system permissions in the permission prompts', () => {
    const risky = WAVE2_PROMPTS.find((p) => p.id === 'flag_risky_permissions').buildSystemPrompt({ lang: 'en', persona: 'Logi', hasOrg: true });
    for (const name of ['ModifyAllData', 'ViewAllData', 'ManageUsers', 'AuthorApex', 'CustomizeApplication']) {
      expect(risky).toContain(name);
    }
    expect(risky).toMatch(/critical/);
    expect(risky).toMatch(/never say it is absent/i);
  });

  it('keeps least_privilege read-only (never applies changes)', () => {
    const lp = WAVE2_PROMPTS.find((p) => p.id === 'least_privilege').buildSystemPrompt({ lang: 'en', persona: 'Logi', hasOrg: true });
    expect(lp).toMatch(/never apply changes yourself/i);
  });

  it('asks the record-compare action to separate system-field noise', () => {
    const rc = WAVE2_PROMPTS.find((p) => p.id === 'meaningful_differences').buildSystemPrompt({ lang: 'en', persona: 'Logi', hasOrg: true });
    for (const field of ['LastModifiedDate', 'SystemModstamp', 'Id']) expect(rc).toContain(field);
  });
});

describe('wave2 i18n', () => {
  const { es, en } = getTranslationDictionaries();
  const keysFor = (dict) => Object.keys(dict);

  it('defines the same keys in es and en, all in the logi.wave2 namespace', () => {
    expect(keysFor(logiWave2Es).sort()).toEqual(keysFor(logiWave2En).sort());
    expect(keysFor(logiWave2Es).every((k) => k.startsWith('logi.wave2.'))).toBe(true);
    expect(keysFor(logiWave2Es)).toHaveLength(WAVE2_PROMPTS.length * 2);
  });

  it('has a non-empty es and en translation merged into the global dictionaries for every key', () => {
    for (const key of keysFor(logiWave2Es)) {
      expect(typeof es[key], `es ${key}`).toBe('string');
      expect(es[key].trim(), `es ${key}`).not.toBe('');
      expect(typeof en[key], `en ${key}`).toBe('string');
      expect(en[key].trim(), `en ${key}`).not.toBe('');
      expect(es[key]).toBe(logiWave2Es[key]);
      expect(en[key]).toBe(logiWave2En[key]);
    }
  });

  it('resolves every prompt labelKey and descriptionKey in es and en', () => {
    for (const p of WAVE2_PROMPTS) {
      for (const field of ['labelKey', 'descriptionKey']) {
        expect(es[p[field]], `${p.surfaceId}/${p.id} es ${field}`).toBeTruthy();
        expect(en[p[field]], `${p.surfaceId}/${p.id} en ${field}`).toBeTruthy();
      }
    }
  });

  it('keeps labels short and has no mojibake', () => {
    for (const dict of [logiWave2Es, logiWave2En]) {
      for (const [key, value] of Object.entries(dict)) {
        if (key.endsWith('.label')) expect(value.length).toBeLessThanOrEqual(40);
        expect(value).not.toMatch(/Ã[\u0080-¿]|â€|Â[ -¿]/);
        expect(value).not.toMatch(/\{[a-z]/i); // no unresolved placeholders in static copy
      }
    }
  });
});

describe('comparator context', () => {
  const left = ['<a>', '  <b>1</b>', '  <c>same</c>', '  <d>old</d>', '</a>', ''].join('\n');
  const right = ['<a>', '  <b>2</b>', '  <c>same</c>', '  <d>old</d>', '  <e>new</e>', '</a>', ''].join('\n');

  it('computes a unified diff with real hunk / line counts from the loaded texts', () => {
    const diff = computeComparatorDiff({ leftText: left, rightText: right, name: 'My Class.cls' });
    expect(diff.unifiedDiff).toContain('diff --git a/left/My_Class.cls b/right/My_Class.cls');
    expect(diff.hunks).toBe(1);
    expect(diff.added).toBe(2);
    expect(diff.removed).toBe(1);
    expect(diff.tooLarge).toBe(false);
  });

  it('builds a per-hunk diff context with counts and org labels', () => {
    const diff = computeComparatorDiff({ leftText: left, rightText: right, name: 'Doc.xml' });
    const ctx = buildComparatorContext(
      { artifactType: 'ApexClass', name: 'Doc.xml', ...diff },
      { actionId: 'explain_change', leftOrg: 'Dev', rightOrg: 'Prod' }
    );
    expect(ctx.surfaceId).toBe('logi.comparator');
    expect(ctx.counts).toEqual({ hunks: 1, addedLines: 2, removedLines: 1 });
    expect(ctx.leftOrg).toBe('Dev');
    expect(ctx.rightOrg).toBe('Prod');
    expect(ctx.identical).toBe(false);
    expect(ctx.unifiedDiff).toContain('@@');
    expect(ctx.unifiedDiff).toContain('+  <e>new</e>');
    expect(ctx.accessDelta).toBeUndefined();
    // No raw file bodies leak next to the diff.
    expect(ctx.leftText).toBeUndefined();
    expect(ctx.rightText).toBeUndefined();
  });

  it('marks identical files and omits the diff', () => {
    const diff = computeComparatorDiff({ leftText: left, rightText: left, name: 'x.cls' });
    const ctx = buildComparatorContext({ artifactType: 'ApexClass', name: 'x.cls', ...diff }, { actionId: 'explain_change' });
    expect(ctx.identical).toBe(true);
    expect(ctx.counts.hunks).toBe(0);
    expect(ctx.unifiedDiff).toBeUndefined();
  });

  it('truncates huge diffs per hunk and keeps the real counts', () => {
    const lines = Array.from({ length: 4000 }, (_, i) => `line ${i} ${'x'.repeat(30)}`);
    const modified = lines.map((l, i) => (i % 10 === 0 ? `${l} CHANGED` : l));
    const diff = computeComparatorDiff({ leftText: lines.join('\n'), rightText: modified.join('\n'), name: 'big.txt' });
    expect(diff.hunks).toBeGreaterThan(100);
    const ctx = buildComparatorContext({ artifactType: 'Other', name: 'big.txt', ...diff }, { actionId: 'explain_change' });
    expect(ctx.counts.hunks).toBe(diff.hunks);
    expect(ctx.diffTruncated).toBe(true);
    expect(ctx.hunksIncluded).toBeLessThanOrEqual(WAVE2_LIMITS.maxHunks);
    expect(ctx.unifiedDiff.length).toBeLessThanOrEqual(WAVE2_LIMITS.maxDiffChars + 400);
    expect(ctx.unifiedDiff.split('\n').filter((l) => l.startsWith('@@')).length).toBe(ctx.hunksIncluded);
  });

  it('caps very long lines and lines per hunk', () => {
    const patch = ['diff --git a/x b/x', '--- a/x', '+++ b/x', '@@ -1,60 +1,60 @@', ...Array.from({ length: 60 }, (_, i) => `+${'y'.repeat(600)}${i}`)].join('\n');
    const budget = budgetUnifiedDiff(patch);
    expect(budget.hunksTotal).toBe(1);
    expect(budget.added).toBe(60);
    expect(budget.text).toContain('more lines in this hunk omitted');
    expect(Math.max(...budget.text.split('\n').map((l) => l.length))).toBeLessThanOrEqual(WAVE2_LIMITS.maxLineChars + 1);
  });

  it('reports only counts when the file is too large to diff', () => {
    const ctx = buildComparatorContext(
      { artifactType: 'ApexClass', name: 'Huge.cls', tooLarge: true, hunks: 7, added: 90, removed: 40, unifiedDiff: '' },
      { actionId: 'explain_change' }
    );
    expect(ctx.counts).toEqual({ hunks: 7, addedLines: 90, removedLines: 40 });
    expect(ctx.diffOmitted).toMatch(/too large/);
    expect(ctx.unifiedDiff).toBeUndefined();
  });

  it('does not diff raw slices of a file the viewer could not diff (parallel chunks)', () => {
    const diff = computeComparatorDiff({ leftText: 'a\nb', rightText: 'a\nc', skipDiff: true, name: 'big.cls' });
    expect(diff).toMatchObject({ tooLarge: true, countsUnknown: true, unifiedDiff: '', hunks: 0 });
    const ctx = buildComparatorContext(
      { artifactType: 'ApexClass', name: 'big.cls', partial: true, ...diff },
      { actionId: 'explain_change' }
    );
    expect(ctx.counts).toBeNull();
    expect(ctx.identical).toBe(false);
    expect(ctx.diffOmitted).toMatch(/no diff or line counts/);
    expect(ctx.partialView).toMatch(/currently loaded/);
    expect(ctx.unifiedDiff).toBeUndefined();
  });

  it('flags a partially loaded (chunked) comparison', () => {
    const diff = computeComparatorDiff({ leftText: left, rightText: right, aligned: true, name: 'x.cls' });
    const ctx = buildComparatorContext({ artifactType: 'ApexClass', name: 'x.cls', partial: true, ...diff }, { actionId: 'explain_change' });
    expect(ctx.partialView).toBeTruthy();
    expect(ctx.approximate).toBe(true);
  });

  it('de-aligns padded (aligned) diff texts before diffing', () => {
    const { leftText, rightText } = dealignAlignedTexts('a\nb\n\nd', 'a\n\nnew\nd');
    expect(leftText).toBe('a\nb\nd');
    expect(rightText).toBe('a\nnew\nd');
  });

  it('throws LOGI_NO_CONTEXT when no comparison is loaded', () => {
    expectNoContext(() => buildComparatorContext(null));
    expectNoContext(() => buildComparatorContext(undefined, { actionId: 'access_delta' }));
  });

  it('parses unified diff counts', () => {
    const patch = 'diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@\n-a\n+b\n c\n@@ -9 +9 @@\n-q\n+r\n';
    expect(parseUnifiedDiff(patch)).toMatchObject({ hunks: 2, added: 2, removed: 2 });
  });
});

describe('comparator access_delta', () => {
  it('extracts gained and lost access from a PermissionSet XML diff', () => {
    const delta = diffPermissionXml(PERMISSION_SET_LEFT, PERMISSION_SET_RIGHT, 'PermissionSet');
    expect(delta.applicable).toBe(true);
    const byKey = (category, name) => delta.changes.find((c) => c.category === category && c.name === name);

    const modifyAll = byKey('userPermissions', 'ModifyAllData');
    expect(modifyAll.gained).toEqual(['enabled']);
    expect(modifyAll.risk).toBe('critical');

    const account = byKey('objectPermissions', 'Account');
    expect(account.gained.sort()).toEqual(['allowDelete', 'modifyAllRecords', 'viewAllRecords']);
    expect(account.lost).toEqual([]);
    expect(account.risk).toBe('critical');

    expect(byKey('fieldPermissions', 'Account.Rating').gained).toEqual(['editable']);
    expect(byKey('tabSettings', 'standard-Account').gained[0]).toMatch(/visibility/);

    const lostClass = byKey('classAccesses', 'OldHelper');
    expect(lostClass.lost).toEqual(['enabled']);
    expect(lostClass.gained).toEqual([]);

    // ApiEnabled is unchanged so it must not appear.
    expect(byKey('userPermissions', 'ApiEnabled')).toBeUndefined();
    expect(delta.totals.criticalGained).toBe(2);
    expect(delta.totals.lostCount).toBe(1);
    expect(delta.totals.gainedCount).toBe(4);
    // Critical items sort first.
    expect(delta.changes[0].risk).toBe('critical');
    expect(delta.byCategory.userPermissions).toEqual({ gained: 1, lost: 0 });
  });

  it('goes through the comparator context only for the access_delta action', () => {
    const raw = {
      artifactType: 'PermissionSet',
      name: 'MyPS.permissionset-meta.xml',
      leftText: PERMISSION_SET_LEFT,
      rightText: PERMISSION_SET_RIGHT,
      ...computeComparatorDiff({ leftText: PERMISSION_SET_LEFT, rightText: PERMISSION_SET_RIGHT, name: 'MyPS.xml' })
    };
    const ctx = buildComparatorContext(raw, { actionId: 'access_delta', leftOrg: 'Dev', rightOrg: 'Prod' });
    expect(ctx.accessDelta.applicable).toBe(true);
    expect(ctx.accessDelta.totals.criticalGained).toBe(2);
    expect(ctx.unifiedDiff).toBeUndefined();
    expect(buildComparatorContext(raw, { actionId: 'explain_change' }).accessDelta).toBeUndefined();
  });

  it('says the action does not apply to non permission XML', () => {
    const delta = diffPermissionXml('<CustomObject><label>A</label></CustomObject>', '<CustomObject><label>B</label></CustomObject>', 'CustomObject');
    expect(delta.applicable).toBe(false);
  });

  it('treats a missing side as everything gained or lost', () => {
    const delta = diffPermissionXml('', PERMISSION_SET_RIGHT, 'PermissionSet');
    expect(delta.totals.lostCount).toBe(0);
    expect(delta.totals.criticalGained).toBe(2);
  });

  it('classifies system permissions', () => {
    for (const name of ['ModifyAllData', 'ViewAllData', 'ManageUsers', 'AuthorApex', 'CustomizeApplication']) {
      expect(RISKY_SYSTEM_PERMISSIONS).toContain(name);
      expect(classifySystemPermission(name)).toBe('critical');
    }
    expect(classifySystemPermission('modifyalldata')).toBe('critical');
    expect(classifySystemPermission('ViewSetup')).toBe('elevated');
    expect(classifySystemPermission('EditTask')).toBeNull();
  });
});

describe('permission analyzer context', () => {
  const objectRow = (key, flags, sources = []) => ({
    key,
    SobjectType: key,
    PermissionsRead: true,
    PermissionsCreate: false,
    PermissionsEdit: false,
    PermissionsDelete: false,
    PermissionsViewAllRecords: false,
    PermissionsModifyAllRecords: false,
    ...flags,
    sources
  });

  it('summarises a single container, riskiest first, and flags critical hits', () => {
    const raw = {
      mode: 'container',
      compare: false,
      container: { containerType: 'PermissionSet', name: 'Support_Admin' },
      data: {
        objectPermissions: [
          objectRow('Case', { PermissionsEdit: true }),
          objectRow('Account', { PermissionsModifyAllRecords: true, PermissionsViewAllRecords: true }, [{ type: 'Profile', name: 'Admin' }]),
          objectRow('Lead', { PermissionsViewAllRecords: true })
        ],
        fieldPermissions: [{ key: 'Account.Rating', SobjectType: 'Account', Field: 'Account.Rating', PermissionsRead: true, PermissionsEdit: true, sources: [] }],
        setupEntityAccess: [
          { key: 'ApexClass:01p', SetupEntityType: 'ApexClass', SetupEntityId: '01p', SetupEntityName: 'Helper', sources: [] },
          { key: 'CustomPermission:0CP', SetupEntityType: 'CustomPermission', SetupEntityId: '0CP', SetupEntityName: 'ManageUsers', sources: [] }
        ]
      }
    };
    const ctx = buildPermissionDiffContext(raw, { actionId: 'flag_risky_permissions', leftOrg: 'Dev' });
    expect(ctx.surfaceId).toBe('logi.permission-diff');
    expect(ctx.subject).toEqual({ kind: 'PermissionSet', name: 'Support_Admin' });
    expect(ctx.objects.items[0].name).toBe('Account');
    expect(ctx.objects.items[0].via).toEqual(['Profile:Admin']);
    expect(ctx.riskyHits.find((h) => h.name === 'Account' && h.permission === 'ModifyAllRecords').level).toBe('critical');
    expect(ctx.riskyHits.find((h) => h.name === 'Lead' && h.permission === 'ViewAllRecords').level).toBe('high');
    expect(ctx.riskyHits.find((h) => h.kind === 'setup' && h.name === 'ManageUsers').level).toBe('critical');
    expect(ctx.riskyHits[0].level).toBe('critical');
    // Honest about what the data does not cover.
    expect(ctx.coverage).toMatch(/NOT part of this data/);
  });

  it('summarises a comparison with only the differing rows and the side of a risky grant', () => {
    const rows = [
      { key: 'Account', status: 'same', left: objectRow('Account', {}), right: objectRow('Account', {}) },
      { key: 'Contact', status: 'diff', left: objectRow('Contact', {}), right: objectRow('Contact', { PermissionsModifyAllRecords: true }) },
      { key: 'Order', status: 'leftOnly', left: objectRow('Order', { PermissionsEdit: true }), right: null }
    ];
    const raw = {
      mode: 'container',
      compare: true,
      container: { containerType: 'Profile', name: 'Sales' },
      data: {
        objectPermissions: { rows, summary: { same: 1, diff: 1, leftOnly: 1, rightOnly: 0, total: 3 } },
        fieldPermissions: { rows: [], summary: { same: 0, diff: 0, leftOnly: 0, rightOnly: 0, total: 0 } },
        setupEntityAccess: { rows: [], summary: { same: 0, diff: 0, leftOnly: 0, rightOnly: 0, total: 0 } }
      }
    };
    const ctx = buildPermissionDiffContext(raw, { actionId: 'explain_effective_access', leftOrg: 'Dev', rightOrg: 'Prod' });
    expect(ctx.compare).toBe(true);
    expect(ctx.objects.items.map((i) => i.name)).toEqual(['Contact', 'Order']);
    expect(ctx.objects.summary.total).toBe(3);
    expect(ctx.rightOrg).toBe('Prod');
    expect(ctx.riskyHits).toEqual([{ kind: 'object', name: 'Contact', permission: 'ModifyAllRecords', level: 'critical', side: 'right' }]);
  });

  it('summarises who holds an object (resource mode) with the most powerful holders first', () => {
    const raw = {
      mode: 'resource',
      compare: false,
      resource: { resourceType: 'object', name: 'Account' },
      data: {
        grants: [
          { containerName: 'Reader', containerType: 'PermissionSet', PermissionsRead: true },
          { containerName: 'Admin', containerType: 'Profile', PermissionsRead: true, PermissionsModifyAllRecords: true, viaPermissionSet: 'AdminSet' }
        ]
      }
    };
    const ctx = buildPermissionDiffContext(raw, { actionId: 'flag_risky_permissions' });
    expect(ctx.subject).toEqual({ kind: 'object', name: 'Account' });
    expect(ctx.holders.total).toBe(2);
    expect(ctx.holders.items[0]).toMatchObject({ name: 'Admin', via: 'AdminSet' });
    expect(ctx.riskyHits[0]).toMatchObject({ name: 'Admin', level: 'critical' });
  });

  it('summarises a user without usernames or ids', () => {
    const raw = {
      mode: 'user',
      compare: false,
      data: {
        user: { id: '005000000000001AAA', name: 'Ada', username: 'ada@corp.example', profileName: 'System Administrator' },
        assignments: [{ type: 'PermissionSet', name: 'Support_Admin' }],
        bundle: { objectPermissions: [objectRow('Account', { PermissionsModifyAllRecords: true })], fieldPermissions: [], setupEntityAccess: [] }
      }
    };
    const ctx = buildPermissionDiffContext(raw, { actionId: 'explain_effective_access' });
    expect(ctx.subject).toEqual({ kind: 'user', profile: 'System Administrator' });
    expect(ctx.assignments.items).toEqual([{ type: 'PermissionSet', name: 'Support_Admin' }]);
    const text = JSON.stringify(ctx);
    expect(text).not.toContain('ada@corp.example');
    expect(text).not.toContain('005000000000001AAA');
  });

  it('throws LOGI_NO_CONTEXT without results', () => {
    expectNoContext(() => buildPermissionDiffContext(null));
    expectNoContext(() => buildPermissionDiffContext({ mode: 'container', compare: false, data: null }));
    expectNoContext(() => buildPermissionDiffContext({ mode: 'weird', data: {} }));
  });
});

describe('object & field access context', () => {
  const target = { type: 'PermissionSet', id: '0PS1', name: 'Sales', label: 'Sales Team' };
  const state = {
    resource: { type: 'object', objectApiName: 'Account' },
    operations: [
      {
        operationId: 'op1',
        target,
        resource: { type: 'object', objectApiName: 'Account' },
        current: { read: true, create: false, edit: false, delete: false, viewAllRecords: false, modifyAllRecords: false, viewAllFields: false },
        final: { read: true, create: true, edit: true, delete: true, viewAllRecords: true, modifyAllRecords: true, viewAllFields: false },
        status: 'pending'
      }
    ],
    matrix: {
      total: 3,
      withAccess: 2,
      holders: [
        { type: 'Profile', name: 'Readonly', label: 'Readonly', granted: ['read'] },
        { type: 'PermissionSet', name: 'Sales', label: 'Sales Team', granted: ['read', 'modifyAllRecords'] }
      ]
    }
  };

  it('explains pending changes as grants / revokes and flags elevated ones', () => {
    const ctx = buildPermissionAccessContext(state, { actionId: 'explain_pending_changes', org: 'Dev' });
    expect(ctx.surfaceId).toBe('logi.permission-access');
    expect(ctx.counts).toEqual({ operations: 1, grants: 5, revokes: 0, elevated: 1 });
    const change = ctx.pendingChanges[0];
    expect(change.grants.sort()).toEqual(['create', 'delete', 'edit', 'modifyAllRecords', 'viewAllRecords']);
    expect(change.before).toEqual(['read']);
    expect(change.elevated).toBe(true);
    expect(change.target).toEqual({ type: 'PermissionSet', name: 'Sales Team' });
    expect(change.resource).toBe('Account');
    expect(ctx.matrix).toBeUndefined();
  });

  it('reports revokes', () => {
    const revoking = {
      ...state,
      operations: [{ ...state.operations[0], current: { read: true, edit: true }, final: { read: false, edit: false } }]
    };
    const ctx = buildPermissionAccessContext(revoking, { actionId: 'explain_pending_changes' });
    expect(ctx.pendingChanges[0].revokes.sort()).toEqual(['edit', 'read']);
    expect(ctx.counts.revokes).toBe(2);
    expect(ctx.pendingChanges[0].elevated).toBe(false);
  });

  it('builds the least_privilege context from the holder matrix, most powerful first', () => {
    const ctx = buildPermissionAccessContext(state, { actionId: 'least_privilege', org: 'Dev' });
    expect(ctx.resource).toBe('Account');
    expect(ctx.holders.totalTargets).toBe(3);
    expect(ctx.holders.items[0]).toMatchObject({ name: 'Sales Team', granted: ['read', 'modifyAllRecords'] });
    expect(ctx.queuedChanges).toHaveLength(1);
  });

  it('allows least_privilege with a loaded matrix and nothing queued, but not explain without a queue', () => {
    const noQueue = { ...state, operations: [] };
    expect(buildPermissionAccessContext(noQueue, { actionId: 'least_privilege' }).queuedChanges).toEqual([]);
    expectNoContext(() => buildPermissionAccessContext(noQueue, { actionId: 'explain_pending_changes' }));
    expectNoContext(() => buildPermissionAccessContext(null));
    expectNoContext(() => buildPermissionAccessContext({ resource: null, operations: [], matrix: null }, { actionId: 'least_privilege' }));
  });
});

describe('drift contexts', () => {
  it('summarises metadata type drift without the matching members', () => {
    const rows = [
      { key: 'A', label: 'A', status: 'match' },
      { key: 'B', label: 'B', status: 'diff', detail: 'content differs' },
      { key: 'C', label: 'C', status: 'leftOnly' },
      { key: 'D', label: 'D', status: 'rightOnly' },
      { key: 'E', label: 'E', status: 'error', detail: 'could not read' }
    ];
    const ctx = buildMetadataTypeCompareContext({ metadataType: 'ApexClass', rows }, { leftOrg: 'Dev', rightOrg: 'Prod' });
    expect(ctx.surfaceId).toBe('logi.metadata-type-compare');
    expect(ctx.counts).toMatchObject({ total: 5, match: 1, diff: 1, leftOnly: 1, rightOnly: 1, error: 1 });
    expect(ctx.leftOnly).toEqual(['C']);
    expect(ctx.rightOnly).toEqual(['D']);
    expect(ctx.differing).toEqual([{ name: 'B', detail: 'content differs' }]);
    expect(ctx.errors).toEqual([{ name: 'E', detail: 'could not read' }]);
    expect(JSON.stringify(ctx)).not.toContain('"A"');
    expectNoContext(() => buildMetadataTypeCompareContext({ metadataType: 'ApexClass', rows: [] }));
    expectNoContext(() => buildMetadataTypeCompareContext(null));
  });

  it('summarises custom settings drift, ranks drifting fields and hides sensitive values', () => {
    const rows = [
      {
        key: 'Default',
        label: 'Default',
        status: 'diff',
        diffs: [
          { field: 'Endpoint__c', left: 'https://dev.example.com', right: 'https://prod.example.com' },
          { field: 'Api_Key__c', left: SECRETS[0], right: 'plain-looking-value-123' },
          { field: 'Contact__c', left: 'dev@corp.example', right: 'ops@corp.example' }
        ]
      },
      { key: 'Eu', label: 'Eu', status: 'diff', diffs: [{ field: 'Endpoint__c', left: 'a', right: 'b' }] },
      { key: 'Only', label: 'Only', status: 'leftOnly', diffs: [] }
    ];
    const ctx = buildSetupRecordsCompareContext(
      { typeApiName: 'MySetting__c', alignment: 'name', truncatedLeft: false, truncatedRight: true, rows },
      { surfaceId: 'logi.custom-settings-compare', leftOrg: 'Dev', rightOrg: 'Prod' }
    );
    expect(ctx.surfaceId).toBe('logi.custom-settings-compare');
    expect(ctx.counts).toMatchObject({ total: 3, diff: 2, leftOnly: 1 });
    expect(ctx.fieldsDriftingMost[0]).toEqual({ field: 'Endpoint__c', records: 2 });
    expect(ctx.fetchTruncated).toEqual({ left: false, right: true });
    const first = ctx.differingRecords[0];
    expect(first.diffs.find((d) => d.field === 'Api_Key__c')).toEqual({ field: 'Api_Key__c', left: '[REDACTED]', right: '[REDACTED]' });
    expect(first.diffs.find((d) => d.field === 'Contact__c').left).toBe('[email]');
    expectNoSecrets(ctx);
    expect(ctx.leftOnly).toEqual(['Only']);
    expectNoContext(() => buildSetupRecordsCompareContext(null));
    expectNoContext(() => buildSetupRecordsCompareContext({ rows: [] }));
  });

  it('keeps the custom metadata surface id', () => {
    const ctx = buildSetupRecordsCompareContext(
      { typeApiName: 'Cfg__mdt', rows: [{ key: 'X', label: 'X', status: 'rightOnly', diffs: [] }] },
      { surfaceId: 'logi.custom-metadata-compare' }
    );
    expect(ctx.surfaceId).toBe('logi.custom-metadata-compare');
    expect(ctx.rightOnly).toEqual(['X']);
  });

  it('summarises Apex coverage: drops, one-sided classes and classes below 75%', () => {
    const rows = [
      { name: 'Good', leftPct: 95, rightPct: 96, delta: 1, inLeft: true, inRight: true },
      { name: 'Dropped', leftPct: 90, rightPct: 40, delta: -50, inLeft: true, inRight: true },
      { name: 'OnlyLeft', leftPct: 80, rightPct: null, delta: null, inLeft: true, inRight: false },
      { name: 'OnlyRight', leftPct: null, rightPct: 60, delta: null, inLeft: false, inRight: true },
      { name: 'Empty', leftPct: null, rightPct: null, delta: null, inLeft: true, inRight: true }
    ];
    const ctx = buildApexCoverageContext({ rows }, { leftOrg: 'Dev', rightOrg: 'Prod' });
    expect(ctx.counts).toMatchObject({ total: 5, inBoth: 3, onlyInLeft: 1, onlyInRight: 1, regressions: 1, improvements: 1, below75Right: 2 });
    expect(ctx.biggestDrops[0]).toEqual({ name: 'Dropped', left: 90, right: 40, delta: -50 });
    expect(ctx.onlyInLeft).toEqual([{ name: 'OnlyLeft', coverage: 80 }]);
    expect(ctx.below75.map((r) => r.name)).toContain('Dropped');
    expect(ctx.note).toMatch(/simple means/);
    expectNoContext(() => buildApexCoverageContext({ rows: [] }));
    expectNoContext(() => buildApexCoverageContext(null));
  });

  it('summarises picklist dependency drift', () => {
    const pair = (c, v) => ({ controllingFieldValue: c, valueName: v });
    const state = {
      objectApiName: 'Account',
      leftOrg: 'Dev',
      rightOrg: 'Prod',
      rightMissing: false,
      left: {
        Stage__c: { controllingField: 'Type', pairs: [pair('A', '1'), pair('A', '2')] },
        Same__c: { controllingField: 'Type', pairs: [pair('A', '1')] },
        OnlyLeft__c: { controllingField: 'Type', pairs: [pair('B', '9')] }
      },
      right: {
        Stage__c: { controllingField: 'Type', pairs: [pair('A', '1'), pair('A', '3')] },
        Same__c: { controllingField: 'Type', pairs: [pair('A', '1')] }
      }
    };
    const ctx = buildFieldDependencyContext(state, { leftOrg: 'Dev', rightOrg: 'Prod' });
    expect(ctx.counts).toEqual({ dependentFields: 3, same: 1, diff: 1, leftOnly: 1, rightOnly: 0 });
    const stage = ctx.drifting.find((d) => d.field === 'Stage__c');
    expect(stage.onlyInLeft).toEqual([{ controllingValue: 'A', dependentValue: '2' }]);
    expect(stage.onlyInRight).toEqual([{ controllingValue: 'A', dependentValue: '3' }]);
    expect(ctx.drifting.find((d) => d.field === 'OnlyLeft__c').status).toBe('leftOnly');
    expect(ctx.drifting.find((d) => d.field === 'Same__c')).toBeUndefined();
    expectNoContext(() => buildFieldDependencyContext(null));
    expectNoContext(() => buildFieldDependencyContext({ objectApiName: 'Account', left: {}, right: {} }));
  });
});

describe('record compare context', () => {
  const row = (fieldApiName, leftDisplay, rightDisplay, extra = {}) => ({
    fieldApiName,
    fieldLabel: fieldApiName,
    leftDisplay,
    rightDisplay,
    isDiff: leftDisplay !== rightDisplay,
    isReference: false,
    expandable: false,
    leftLookupId: null,
    rightLookupId: null,
    referenceTo: [],
    ...extra
  });

  const rows = [
    row('Name', 'Acme', 'Acme Inc'),
    row('Phone', '+34 600 123 456', '+34 600 999 888'),
    row('Email__c', 'ana@corp.example', 'ana@other.example'),
    row('Status__c', 'Open', 'Open'),
    row('LastModifiedDate', '2026-01-01T10:00:00Z', '2026-03-05T11:00:00Z'),
    row('SystemModstamp', '2026-01-01T10:00:00Z', '2026-03-05T11:00:00Z'),
    row('Id', '001000000000001AAA', '001000000000002AAA'),
    row('CreatedById', '005000000000001AAA', '005000000000002AAA'),
    row('OwnerId', '005000000000001AAA', '005000000000002AAA', { isReference: true }),
    row('ParentId', '001000000000009AAA', '001000000000008AAA', { isReference: true }),
    row('Api_Token__c', 'abc123', 'def456')
  ];

  it('marks system fields as noise and keeps only meaningful differences under `rows`', () => {
    const ctx = buildRecordCompareContext(
      { objectApiName: 'Account', objectLabel: 'Account', dual: true, rows },
      { leftOrg: 'Dev', rightOrg: 'Prod' }
    );
    expect(ctx.surfaceId).toBe('logi.record-compare');
    expect(ctx.mode).toBe('two-orgs');
    expect(ctx.systemNoiseFields.sort()).toEqual(['CreatedById', 'Id', 'LastModifiedDate', 'OwnerId', 'SystemModstamp']);
    expect(ctx.crossOrgIdFields).toEqual(['ParentId']);
    const fields = ctx.rows.map((r) => r.field);
    expect(fields).toEqual(['Name', 'Phone', 'Email__c', 'Api_Token__c']);
    expect(fields).not.toContain('LastModifiedDate');
    expect(fields).not.toContain('Id');
    expect(ctx.counts).toEqual({ fieldsCompared: 11, differing: 10, meaningful: 4, systemNoise: 5, crossOrgIds: 1 });
    expect(ctx.meaningfulFieldNames).toEqual(fields);
  });

  it('masks PII and redacts sensitive-looking fields before they can be sent', () => {
    const ctx = buildRecordCompareContext({ objectApiName: 'Account', dual: false, rows }, {});
    const byField = Object.fromEntries(ctx.rows.map((r) => [r.field, r]));
    expect(byField.Phone.left).toBe('[phone]');
    expect(byField.Email__c.left).toBe('[email]');
    expect(byField.Email__c.right).toBe('[email]');
    expect(byField.Api_Token__c).toMatchObject({ left: '[REDACTED]', right: '[REDACTED]' });
    expect(byField.Name).toMatchObject({ left: 'Acme', right: 'Acme Inc' });
    const text = JSON.stringify(ctx);
    expect(text).not.toContain('ana@corp.example');
    expect(text).not.toContain('600 123 456');
    expect(text).not.toContain('abc123');
    // Single-org mode: owner is a meaningful difference, not noise.
    expect(ctx.mode).toBe('same-org-two-records');
    expect(ctx.systemNoiseFields).not.toContain('OwnerId');
  });

  it('recognises system noise field names', () => {
    for (const name of ['Id', 'CreatedDate', 'LastModifiedDate', 'LastModifiedById', 'SystemModstamp', 'IsDeleted', 'LastViewedDate']) {
      expect(isSystemNoiseField(name)).toBe(true);
    }
    for (const name of ['Name', 'Status__c', 'OwnerId_Custom__c', 'Description']) expect(isSystemNoiseField(name)).toBe(false);
  });

  it('keeps record values only under `rows` so the framework can gate them', () => {
    const ctx = buildRecordCompareContext({ objectApiName: 'Account', dual: true, rows }, {});
    const outsideRows = { ...ctx };
    delete outsideRows.rows;
    const text = JSON.stringify(outsideRows);
    expect(text).not.toContain('Acme');
    expect(text).not.toContain('Open');
    expect(Array.isArray(ctx.rows)).toBe(true);
  });

  it('throws LOGI_NO_CONTEXT without a loaded comparison', () => {
    expectNoContext(() => buildRecordCompareContext(null));
    expectNoContext(() => buildRecordCompareContext({ objectApiName: 'Account', rows: [] }));
  });
});

describe('redaction and message safety', () => {
  it('scrubs credentials from free text', () => {
    for (const secret of SECRETS) expect(scrubSecrets(`before ${secret} after`)).not.toContain(secret);
    expect(scrubSecrets('<clientSecret>hunter2hunter2</clientSecret>')).toBe('<clientSecret>[REDACTED]</clientSecret>');
    expect(scrubSecrets('password = hunter2')).not.toContain('hunter2');
    expect(scrubSecrets('plain text with no secrets')).toBe('plain text with no secrets');
  });

  it('masks phones, e-mails and IBANs but leaves dates, decimals and versions alone', () => {
    for (const phone of ['+34 600 123 456', '555-123-4567', '(415) 555 2671', '415.555.2671']) {
      expect(cleanValue(phone, 'Phone'), phone).toBe('[phone]');
    }
    expect(cleanValue('ES9121000418450200051332', 'Bank')).toBe('[iban]');
    expect(cleanValue('ana@corp.example', 'Email')).toBe('[email]');
    for (const keep of ['2026-03-05', '2026-03-05T11:00:00Z', '1234567.89', 'Version 4.3.6', '600123456', '001000000000001AAA']) {
      expect(cleanValue(keep, 'Value'), keep).toBe(keep);
    }
  });

  it('redacts sensitive field names whatever the value', () => {
    expect(cleanValue('whatever', 'Client_Secret__c')).toBe('[REDACTED]');
    expect(cleanValue('whatever', 'Password__c')).toBe('[REDACTED]');
    expect(cleanValue('hello', 'Description')).toBe('hello');
    expect(cleanValue(null, 'Anything')).toBeNull();
    expect(cleanValue('x'.repeat(1000), 'Notes').length).toBeLessThanOrEqual(WAVE2_LIMITS.maxValueChars);
  });

  it('never puts credentials, org ids or instance urls into any built message', () => {
    const diffRaw = computeComparatorDiff({
      leftText: `key=${SECRETS[0]}\nurl=https://corp.my.salesforce.com\n`,
      rightText: `key=${SECRETS[1]}\nsid=${SECRETS[2]}\n`,
      name: 'Secrets.txt'
    });
    const comparator = buildComparatorContext(
      { artifactType: 'StaticResource', name: 'Secrets.txt', ...diffRaw },
      { actionId: 'explain_change', leftOrg: compactOrgLabel(ORGS, 'org-left-id'), rightOrg: compactOrgLabel(ORGS, 'org-right-id') }
    );
    const contexts = {
      'logi.comparator': comparator,
      'logi.custom-settings-compare': buildSetupRecordsCompareContext(
        {
          typeApiName: 'S__c',
          rows: [{ key: 'k', label: 'k', status: 'diff', diffs: [{ field: 'Notes__c', left: `Bearer ${SECRETS[3].slice(7)}`, right: SECRETS[0] }] }]
        },
        { surfaceId: 'logi.custom-settings-compare' }
      ),
      'logi.metadata-type-compare': buildMetadataTypeCompareContext(
        { metadataType: 'NamedCredential', rows: [{ key: 'N', label: 'N', status: 'diff', detail: `token=${SECRETS[0]}` }] },
        {}
      )
    };
    for (const prompt of WAVE2_PROMPTS) {
      const context = contexts[prompt.surfaceId];
      if (!context) continue;
      const message = prompt.buildUserMessage(context);
      expectNoSecrets(message);
      expect(message).not.toContain('org-left-id');
      expect(message).not.toContain('corp--dev.my.salesforce.com');
    }
    expectNoSecrets(comparator);
  });

  it('derives org labels from the saved list without ids, hosts or usernames', () => {
    expect(compactOrgLabel(ORGS, 'org-left-id')).toBe('Dev Sandbox');
    expect(compactOrgLabel(ORGS, 'org-right-id')).toBe('Prod');
    expect(compactOrgLabel(ORGS, 'missing')).toBe('');
    expect(compactOrgLabel(ORGS, null)).toBe('');
    expect(compactOrgLabel(undefined, 'org-left-id')).toBe('');
  });

  it('builds on top of the framework base prompt', () => {
    const baseRules = buildBaseSystemPrompt({ lang: 'es', persona: 'Logi', hasOrg: true, role: 'x' })
      .split(String.fromCharCode(10))
      .slice(1);
    for (const p of WAVE2_PROMPTS) {
      const system = p.buildSystemPrompt({ lang: 'es', persona: 'Logi', hasOrg: true });
      expect(system.startsWith('You are Logi, ')).toBe(true);
      for (const rule of baseRules) expect(system).toContain(rule);
      expect(system).toContain('Spanish');
    }
  });
});

describe('wave2 surface registration', () => {
  /** @type {typeof import('../code/ui/logiSurfaces/wave2.js')} */
  let wave2;
  /** @type {typeof import('../shared/logi/logiSurfaces.js')} */
  let surfaces;

  // The first import pulls the whole panel module graph (several large UI modules): give it room.
  beforeAll(async () => {
    wave2 = await import('../code/ui/logiSurfaces/wave2.js');
    surfaces = await import('../shared/logi/logiSurfaces.js');
  }, 60_000);

  it('declares the nine surfaces with stable ids, actions that exist as prompts, and record-data only for record compare', () => {
    const { createWave2SurfaceDefinitions, registerWave2Surfaces, WAVE2_SURFACE_IDS } = wave2;
    const defs = createWave2SurfaceDefinitions();
    expect(defs.map((d) => d.id)).toEqual([...WAVE2_SURFACE_IDS]);
    expect(new Set(defs.map((d) => d.id)).size).toBe(defs.length);
    expect([...defs.map((d) => d.id)].sort()).toEqual([...SURFACES].sort());
    for (const def of defs) {
      expect(def.toolId).toBeTruthy();
      expect(def.panelId).toBeTruthy();
      expect(typeof def.getMount).toBe('function');
      expect(typeof def.getContext).toBe('function');
      expect(typeof def.getOrgId).toBe('function');
      expect(def.actionIds).toEqual(EXPECTED_ACTIONS[def.id]);
      for (const actionId of def.actionIds) {
        expect(WAVE2_PROMPTS.some((p) => p.surfaceId === def.id && p.id === actionId)).toBe(true);
      }
      expect(def.dataClass).toBe(def.id === 'logi.record-compare' ? 'record-data' : 'metadata');
    }
    const registered = [];
    registerWave2Surfaces({ registerLogiSurface: (def) => registered.push(def) });
    expect(registered).toHaveLength(9);
  });

  it('passes the framework surface validator', () => {
    for (const def of wave2.createWave2SurfaceDefinitions()) {
      expect(surfaces.validateLogiSurfaceDefinition(def)).toEqual([]);
    }
  });

  it('creates one small slot per surface inside the existing panel header and reuses it', () => {
    /** Minimal DOM: just enough for ensureSlot (querySelector / children / appendChild / insertAdjacentElement). */
    const makeEl = (tag = 'div') => {
      const el = {
        tag,
        className: '',
        dataset: {},
        children: [],
        parentElement: null,
        classList: { contains: (name) => el.className.split(/\s+/).includes(name) },
        appendChild(child) {
          child.parentElement = el;
          el.children.push(child);
          return child;
        },
        insertAdjacentElement(position, child) {
          expect(position).toBe('afterend');
          const siblings = el.parentElement.children;
          child.parentElement = el.parentElement;
          siblings.splice(siblings.indexOf(el) + 1, 0, child);
          return child;
        }
      };
      return el;
    };
    const hosts = new Map();
    const parent = makeEl();
    const orgHint = makeEl('p');
    parent.appendChild(orgHint);
    for (const selector of [
      '#standardComparePanel .compare-viewer-chrome',
      '#permissionDiffPanel .permission-diff-head-controls',
      '#permissionAccessPanel .permission-access-head-actions',
      '#metadataTypeComparePanel .setup-records-compare-head-controls',
      '#customSettingsComparePanel .setup-records-compare-head-controls',
      '#customMetadataComparePanel .setup-records-compare-head-controls',
      '#recordComparePanel .record-compare-head',
      '#apexCoverageComparePanel .org-limits-head-controls'
    ]) {
      hosts.set(selector, makeEl());
    }
    hosts.set('#fieldDepOrgHint', orgHint);
    const previous = globalThis.document;
    globalThis.document = {
      querySelector: (selector) => hosts.get(selector) || null,
      createElement: (tag) => makeEl(tag)
    };
    try {
      const defs = wave2.createWave2SurfaceDefinitions();
      for (const def of defs) {
        const slot = def.getMount();
        expect(slot, def.id).toBeTruthy();
        expect(slot.className).toBe('logi-surface-slot');
        expect(slot.dataset.logiSurface).toBe(def.id);
        // Calling again must reuse the same node, never duplicate it.
        expect(def.getMount()).toBe(slot);
      }
      // Header hosts get exactly one slot; the picklist panel gets it right after the org hint.
      for (const [selector, host] of hosts) {
        if (selector === '#fieldDepOrgHint') continue;
        expect(host.children).toHaveLength(1);
      }
      expect(parent.children).toHaveLength(2);
      expect(parent.children[0]).toBe(orgHint);
      expect(parent.children[1].dataset.logiSurface).toBe('logi.field-dependency');
      // A missing host yields null instead of throwing.
      hosts.clear();
      for (const def of defs) expect(def.getMount()).toBeNull();
    } finally {
      if (previous === undefined) delete globalThis.document;
      else globalThis.document = previous;
    }
  });

  it('throws LOGI_NO_CONTEXT from every getContext when no comparison is loaded, and has no mount without a DOM', async () => {
    for (const def of wave2.createWave2SurfaceDefinitions()) {
      for (const actionId of def.actionIds) {
        let thrown;
        try {
          await def.getContext({ actionId });
        } catch (e) {
          thrown = e;
        }
        expect(thrown?.message, `${def.id}/${actionId}`).toBe('LOGI_NO_CONTEXT');
      }
      expect(def.getMount()).toBeNull();
      expect(def.getOrgId()).toBeNull();
    }
  });
});
