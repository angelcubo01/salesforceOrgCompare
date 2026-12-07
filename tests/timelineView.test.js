import { describe, it, expect } from 'vitest';
import { tickCountForWidth, timelineLabel } from '../code/lib/apexLogViewer/timelineView.js';

describe('tickCountForWidth', () => {
  it('uses all 12 divisions on a wide ruler', () => {
    expect(tickCountForWidth(1400)).toBe(12);
    expect(tickCountForWidth(800)).toBe(12);
  });

  it('reduces divisions so labels (~64 px each) never overlap on narrow rulers', () => {
    expect(tickCountForWidth(320)).toBe(5);
    expect(tickCountForWidth(200)).toBe(3);
    for (const w of [120, 200, 320, 480, 640]) {
      expect(w / tickCountForWidth(w)).toBeGreaterThanOrEqual(60);
    }
  });

  it('never goes below 2 divisions and falls back to 12 without a measurable width', () => {
    expect(tickCountForWidth(20)).toBe(2);
    expect(tickCountForWidth(0)).toBe(12);
    expect(tickCountForWidth(undefined)).toBe(12);
    expect(tickCountForWidth(NaN)).toBe(12);
  });
});

describe('timelineLabel', () => {
  const entry = { kind: 'codeUnit', label: 'MyClass.myTest()' };

  it('replaces the raw EXECUTION_STARTED label with the entry unit name', () => {
    expect(timelineLabel({ kind: 'execution', label: 'EXECUTION_STARTED', children: [entry] })).toBe('MyClass.myTest()');
    expect(timelineLabel({ kind: 'method', label: 'EXECUTION_STARTED', children: [entry] })).toBe('MyClass.myTest()');
  });

  it('keeps the original label when the execution has no entry unit', () => {
    expect(timelineLabel({ kind: 'execution', label: 'EXECUTION_STARTED', children: [] })).toBe('EXECUTION_STARTED');
    expect(timelineLabel({ kind: 'execution', label: 'EXECUTION_STARTED' })).toBe('EXECUTION_STARTED');
  });

  it('never rewrites ordinary nodes', () => {
    expect(timelineLabel({ kind: 'method', label: 'Foo.bar()', children: [entry] })).toBe('Foo.bar()');
    expect(timelineLabel({ kind: 'soql', label: 'SELECT Id FROM Account', children: [] })).toBe('SELECT Id FROM Account');
    expect(timelineLabel(null)).toBe('');
  });
});
