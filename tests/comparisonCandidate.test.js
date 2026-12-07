import { describe, it, expect } from 'vitest';
import { candidateOutcome, relativeAge } from '../code/lib/apexLogViewer/comparisonSelector.js';

describe('candidateOutcome', () => {
  it('treats Success as ok, in either language', () => {
    expect(candidateOutcome('Success').ok).toBe(true);
    expect(candidateOutcome('Correcto').ok).toBe(true);
  });

  it('reduces an exception message to "failed" and keeps the full text as detail', () => {
    const msg = 'Insert failed. First exception on row 0; first error: MIXED_DML_OPERATION, DML operation on setup object';
    const outcome = candidateOutcome(msg);
    expect(outcome.ok).toBe(false);
    expect(outcome.detail).toBe(msg);
  });

  it('returns an unknown outcome (null) for an empty status instead of claiming failure', () => {
    expect(candidateOutcome('').ok).toBeNull();
    expect(candidateOutcome(undefined).ok).toBeNull();
  });
});

describe('relativeAge', () => {
  const now = Date.parse('2026-12-04T12:00:00Z');

  it('formats minutes, hours and days in the requested language', () => {
    expect(relativeAge('2026-12-04T11:55:00Z', now, 'en')).toBe('5 minutes ago');
    expect(relativeAge('2026-12-04T09:00:00Z', now, 'en')).toBe('3 hours ago');
    expect(relativeAge('2026-12-02T12:00:00Z', now, 'en')).toBe('2 days ago');
    expect(relativeAge('2026-12-04T11:55:00Z', now, 'es')).toMatch(/hace 5 min/);
  });

  it('returns an empty string for an invalid date', () => {
    expect(relativeAge('not a date', now, 'en')).toBe('');
    expect(relativeAge('', now, 'en')).toBe('');
  });
});
