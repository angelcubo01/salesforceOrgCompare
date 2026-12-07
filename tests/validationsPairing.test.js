import { describe, it, expect } from 'vitest';
import { pairValidationResults } from '../code/lib/apexLogViewer/validationsView.js';

describe('pairValidationResults', () => {
  it('joins each rule with the result that follows it', () => {
    const rows = pairValidationResults([
      { line: 10, kind: 'rule', ruleId: '03d1', name: 'AV_RuleA' },
      { line: 11, kind: 'pass' },
      { line: 20, kind: 'rule', ruleId: '03d2', name: 'AV_RuleB' },
      { line: 21, kind: 'pass' }
    ]);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => [r.name, r.result, r.line, r.resultLine])).toEqual([
      ['AV_RuleA', 'pass', 10, 11],
      ['AV_RuleB', 'pass', 20, 21]
    ]);
  });

  it('lists failed rules first', () => {
    const rows = pairValidationResults([
      { line: 10, kind: 'rule', name: 'Ok' },
      { line: 11, kind: 'pass' },
      { line: 30, kind: 'rule', name: 'Broken' },
      { line: 31, kind: 'fail' }
    ]);
    expect(rows[0]).toMatchObject({ name: 'Broken', result: 'fail' });
  });

  it('keeps a rule without a result and a result without a rule', () => {
    const rows = pairValidationResults([
      { line: 5, kind: 'fail' },
      { line: 10, kind: 'rule', name: 'Pending' }
    ]);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.name === 'Pending')?.result).toBe('');
    expect(rows.find((r) => r.line === 5)?.result).toBe('fail');
  });

  it('returns nothing for an empty or missing list', () => {
    expect(pairValidationResults([])).toEqual([]);
    expect(pairValidationResults(undefined)).toEqual([]);
  });
});
