import { describe, expect, it } from 'vitest';
import {
  budgetLogiContext,
  LOGI_RECORD_ROW_CAP,
  maskLogiText,
  summarizeLogiColumns,
  truncateLogiText,
  truncateUnifiedDiff
} from '../shared/logi/logiContextBudget.js';

const makeRows = (n) => Array.from({ length: n }, (_, i) => ({
  Id: `001${String(i).padStart(12, '0')}`,
  Name: `Account ${i}`,
  Email: `person${i}@example.com`,
  Phone: '+34 612 345 678',
  Revenue: i * 1000
}));

describe('maskLogiText', () => {
  it('masks emails', () => {
    expect(maskLogiText('write to john.doe+tag@sub.example.co.uk now')).toBe('write to [email] now');
  });

  it('masks IBANs with and without spaces', () => {
    expect(maskLogiText('IBAN ES91 2100 0418 4502 0005 1332 ok')).toContain('[iban]');
    expect(maskLogiText('GB82WEST12345698765432')).toBe('[iban]');
    expect(maskLogiText('DE89370400440532013000')).toBe('[iban]');
  });

  it('masks phone numbers in several formats', () => {
    for (const phone of ['+34 612 345 678', '(415) 555-2671', '415-555-2671', '+1 415 555 2671', '415.555.2671', '0034612345678']) {
      expect(maskLogiText(`call ${phone} today`)).toContain('[phone]');
      expect(maskLogiText(`call ${phone} today`)).not.toMatch(/\d{3}[ .-]?\d{3}/);
    }
  });

  it('does not mangle ids, dates, decimals, epoch timestamps or API names', () => {
    const safe = 'Id 001Hs00000ABCdeIAH on 2026-12-01 10:30:00 took 1234567.89 ms at 1764600000 / 1764600000000 in My_Object__c.Field__c v63.0';
    expect(maskLogiText(safe)).toBe(safe);
  });
});

describe('budgetLogiContext record-data gating', () => {
  const context = { query: 'SELECT Id, Name FROM Account', rows: makeRows(120), totalSize: 120 };

  it('strips record rows when the user has not confirmed, keeping schema and aggregates', () => {
    const out = budgetLogiContext(context, { dataClass: 'record-data' });
    expect(out.droppedRecordData).toBe(true);
    expect(out.truncated).toBe(true);
    expect(out.context.rows.count).toBe(120);
    expect(out.context.rows.columns).toEqual(['Id', 'Name', 'Email', 'Phone', 'Revenue']);
    expect(out.context.rows.columnSummaries.Name.nonNull).toBe(120);
    // Aggregates must not leak values.
    expect(out.context.rows.columnSummaries.Revenue.min).toBeUndefined();
    const json = JSON.stringify(out.context);
    expect(json).not.toContain('Account 5');
    expect(json).not.toContain('example.com');
    expect(json).not.toContain('612 345');
    expect(out.context.query).toBe('SELECT Id, Name FROM Account');
  });

  it('with confirmation caps rows at 50 and masks emails and phones', () => {
    const out = budgetLogiContext(context, { dataClass: 'record-data', confirmedRecordData: true });
    expect(out.droppedRecordData).toBe(false);
    expect(out.context.rows).toHaveLength(LOGI_RECORD_ROW_CAP);
    expect(LOGI_RECORD_ROW_CAP).toBe(50);
    const json = JSON.stringify(out.context);
    expect(json).not.toContain('@example.com');
    expect(json).not.toContain('612 345 678');
    expect(json).toContain('[email]');
    expect(json).toContain('[phone]');
    expect(out.truncated).toBe(true);
    expect(JSON.stringify(out.context._budget)).toContain('"total":120');
  });

  it('never sends rows for a metadata dataClass even when confirmedRecordData is passed', () => {
    const out = budgetLogiContext({ limits: [{ name: 'DailyApiRequests', max: 100, used: 90 }] }, { dataClass: 'metadata', confirmedRecordData: true });
    expect(out.droppedRecordData).toBe(false);
    expect(out.context.limits[0].name).toBe('DailyApiRequests');
  });

  it('does not mask metadata text (names with @ stay readable only in record-data)', () => {
    const out = budgetLogiContext({ note: 'owner admin@example.com' }, { dataClass: 'metadata' });
    expect(out.context.note).toBe('owner admin@example.com');
  });

  it('treats arrays of Salesforce records (attributes.type) as rows under any key', () => {
    const records = [{ attributes: { type: 'Contact' }, Name: 'A', Email: 'a@b.co' }];
    const dropped = budgetLogiContext({ payloadList: records }, { dataClass: 'record-data' });
    expect(dropped.droppedRecordData).toBe(true);
    expect(JSON.stringify(dropped.context)).not.toContain('a@b.co');
    const kept = budgetLogiContext({ payloadList: records }, { dataClass: 'record-data', confirmedRecordData: true });
    expect(JSON.stringify(kept.context)).not.toContain('a@b.co');
  });

  it('treats matrices of cells as rows and strips them without confirmation', () => {
    const out = budgetLogiContext({ columns: ['Id', 'Name'], matrix: [['001A', 'Secret Co'], ['001B', 'Other Co']] }, { dataClass: 'record-data' });
    expect(JSON.stringify(out.context)).not.toContain('Secret Co');
    expect(out.context.columns).toEqual(['Id', 'Name']);
  });

  it('strips single-record payloads (record compare) but keeps field names', () => {
    const out = budgetLogiContext({ record: { Name: 'Acme', Phone: '415-555-2671' }, objectApiName: 'Account' }, { dataClass: 'record-data' });
    expect(out.droppedRecordData).toBe(true);
    expect(out.context.record.fieldNames).toEqual(['Name', 'Phone']);
    expect(JSON.stringify(out.context)).not.toContain('Acme');
    expect(out.context.objectApiName).toBe('Account');
  });

  it('keeps plain string arrays under weak keys (e.g. results) untouched', () => {
    const out = budgetLogiContext({ results: ['ok', 'ok', 'failed'] }, { dataClass: 'record-data' });
    expect(out.droppedRecordData).toBe(false);
    expect(out.context.results).toEqual(['ok', 'ok', 'failed']);
  });
});

describe('budgetLogiContext redaction and caps', () => {
  it('always redacts secrets, even for metadata', () => {
    const out = budgetLogiContext({
      authorization: 'Bearer abc.def', nested: { apiKey: 'sk-123456789012345', ok: 'fine' }, text: 'sid=00D000000000000!AQEAQ secret'
    }, { dataClass: 'metadata' });
    const json = JSON.stringify(out.context);
    expect(json).not.toContain('abc.def');
    expect(json).not.toContain('sk-1234');
    expect(json).not.toContain('AQEAQ');
    expect(out.context.nested.ok).toBe('fine');
  });

  it('enforces a hard character cap', () => {
    const huge = { items: Array.from({ length: 400 }, (_, i) => ({ id: i, text: 'x'.repeat(3000) })), big: 'y'.repeat(200_000) };
    const out = budgetLogiContext(huge, { dataClass: 'metadata', maxChars: 8000 });
    expect(JSON.stringify(out.context).length).toBeLessThanOrEqual(8000);
    expect(out.truncated).toBe(true);
  });

  it('truncates long strings head and tail with an explicit marker', () => {
    const text = `HEAD${'-'.repeat(10_000)}TAIL`;
    const out = truncateLogiText(text, 1000);
    expect(out.length).toBeLessThan(1100);
    expect(out.startsWith('HEAD')).toBe(true);
    expect(out.endsWith('TAIL')).toBe(true);
    expect(out).toContain('chars omitted');
  });

  it('is deterministic and does not mutate the input', () => {
    const input = { rows: makeRows(10), note: 'a@b.co' };
    const snapshot = JSON.stringify(input);
    const a = budgetLogiContext(input, { dataClass: 'record-data', confirmedRecordData: true });
    const b = budgetLogiContext(input, { dataClass: 'record-data', confirmedRecordData: true });
    expect(JSON.stringify(input)).toBe(snapshot);
    expect(a).toEqual(b);
  });

  it('handles null, primitives and cyclic-free odd values', () => {
    expect(budgetLogiContext(null).context).toEqual({});
    expect(budgetLogiContext('plain text').context).toEqual({ value: 'plain text' });
    const odd = budgetLogiContext({ d: new Date('2026-12-01T00:00:00Z'), n: Number.NaN, f() {}, big: 10n, set: new Set([1, 2]), map: new Map([['k', 'v']]) });
    expect(odd.context.d).toBe('2026-12-01T00:00:00.000Z');
    expect(odd.context.n).toBeNull();
    expect(odd.context.f).toBeUndefined();
    expect(odd.context.big).toBe('10');
    expect(odd.context.set).toEqual([1, 2]);
    expect(odd.context.map).toEqual({ k: 'v' });
  });
});

describe('unified diff truncation', () => {
  const hunk = (n) => `@@ -${n},3 +${n},3 @@\n-old line ${n}\n+new line ${n}\n context ${n}`;
  const diff = ['diff --git a/x b/x', '--- a/x', '+++ b/x', ...Array.from({ length: 60 }, (_, i) => hunk(i * 10))].join('\n');

  it('keeps whole hunks and reports what was omitted', () => {
    const out = truncateUnifiedDiff(diff, 600);
    expect(out.truncated).toBe(true);
    expect(out.droppedHunks).toBeGreaterThan(0);
    expect(out.text.length).toBeLessThan(800);
    expect(out.text).toContain('@@ -0,3 +0,3 @@');
    expect(out.text).toContain('omitted');
    // No hunk is cut in the middle: every kept header is followed by its full body.
    const headers = out.text.match(/^@@ .* @@$/gm) || [];
    for (const header of headers) {
      const start = out.text.indexOf(header);
      expect(out.text.slice(start)).toMatch(/-old line \d+\n\+new line \d+\n context \d+/);
    }
  });

  it('is applied automatically to diff-like keys in the context budget', () => {
    const bigHunk = (n) => `@@ -${n},40 +${n},40 @@\n${Array.from({ length: 40 }, (_, k) => `-old ${n}.${k} ${'x'.repeat(40)}\n+new ${n}.${k} ${'y'.repeat(40)}`).join('\n')}`;
    const bigDiff = ['diff --git a/x b/x', '--- a/x', '+++ b/x', ...Array.from({ length: 30 }, (_, i) => bigHunk(i * 100))].join('\n');
    expect(bigDiff.length).toBeGreaterThan(100_000);
    const out = budgetLogiContext({ unifiedDiff: bigDiff }, { dataClass: 'metadata', maxChars: 6000 });
    expect(JSON.stringify(out.context).length).toBeLessThanOrEqual(6000);
    expect(out.context.unifiedDiff).toContain('@@ -0,40 +0,40 @@');
    expect(out.context.unifiedDiff).toMatch(/diff hunk\(s\)\/file section\(s\) omitted|chars omitted/);
    expect(out.truncated).toBe(true);
  });

  it('does not flag small diffs as truncated', () => {
    const out = budgetLogiContext({ unifiedDiff: diff }, { dataClass: 'metadata', maxChars: 8000 });
    expect(out.truncated).toBe(false);
    expect(out.context.unifiedDiff).toBe(diff);
  });

  it('returns small diffs untouched', () => {
    const small = hunk(1);
    expect(truncateUnifiedDiff(small, 1000)).toEqual({ text: small, truncated: false, droppedHunks: 0 });
  });
});

describe('summarizeLogiColumns', () => {
  it('summarises without exposing values unless numeric ranges are allowed', () => {
    const rows = makeRows(20);
    const closed = summarizeLogiColumns(rows, [], false);
    expect(closed.Revenue.min).toBeUndefined();
    expect(closed.Name).toMatchObject({ type: 'string', nonNull: 20, distinct: 20 });
    const open = summarizeLogiColumns(rows, [], true);
    expect(open.Revenue).toMatchObject({ min: 0, max: 19_000 });
    expect(JSON.stringify(closed)).not.toContain('Account 1');
  });
});
