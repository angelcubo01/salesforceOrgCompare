import { describe, expect, it } from 'vitest';
import {
  APEX_TEST_JOBS_TTL_MS,
  orgIdsWithoutSession,
  pruneExpiredStoredJobs,
  removeJobsOfOrgs
} from '../shared/apexTestRunJobPrune.js';

describe('pruneExpiredStoredJobs', () => {
  const now = 1_700_000_000_000;

  it('removes jobs older than 24h', () => {
    const list = [
      { orgId: 'o1', jobId: 'j1', startedAt: now - APEX_TEST_JOBS_TTL_MS - 1000 },
      { orgId: 'o1', jobId: 'j2', startedAt: now - 1000 }
    ];
    const pruned = pruneExpiredStoredJobs(list, now);
    expect(pruned).toHaveLength(1);
    expect(pruned[0].jobId).toBe('j2');
  });

  it('keeps jobs within retention window', () => {
    const list = [{ orgId: 'o1', jobId: 'j1', startedAt: now - 60_000 }];
    expect(pruneExpiredStoredJobs(list, now)).toHaveLength(1);
  });
});

describe('runs of orgs that are no longer authenticated', () => {
  it('only an explicit NO_SID answer marks an org as without session', () => {
    const polls = {
      gone: { ok: false, reason: 'NO_SID' },
      fine: { ok: true, runs: [] }
    };
    expect([...orgIdsWithoutSession(polls)]).toEqual(['gone']);
  });

  it('a network error, a server error, a timeout or a missing answer never counts as lost session', () => {
    expect([...orgIdsWithoutSession({
      a: { ok: false, error: 'Failed to fetch' },
      b: { ok: false, reason: 'TIMEOUT' },
      c: { ok: false, error: 'Org not saved' },
      d: { ok: false },
      e: null,
      f: undefined,
      g: {},
      h: { ok: true, reason: 'NO_SID' }
    })]).toEqual([]);
  });

  it('copes with no polls at all', () => {
    expect([...orgIdsWithoutSession(null)]).toEqual([]);
    expect([...orgIdsWithoutSession(undefined)]).toEqual([]);
    expect([...orgIdsWithoutSession({})]).toEqual([]);
  });

  it('removes the runs of the listed orgs and leaves every other run untouched', () => {
    const list = [
      { orgId: 'gone', jobId: 'j1' },
      { orgId: 'fine', jobId: 'j2', source: 'watched' },
      { orgId: 'gone', jobId: 'j3', source: 'watched' },
      { orgId: 'other', jobId: 'j4' }
    ];
    expect(removeJobsOfOrgs(list, ['gone']).map((job) => job.jobId)).toEqual(['j2', 'j4']);
    expect(removeJobsOfOrgs(list, new Set(['gone', 'other'])).map((job) => job.jobId)).toEqual(['j2']);
  });

  it('removes nothing when there is nothing to remove, and does not mutate the input', () => {
    const list = [{ orgId: 'a', jobId: 'j1' }];
    expect(removeJobsOfOrgs(list, [])).toEqual(list);
    expect(removeJobsOfOrgs(list, ['zzz'])).toEqual(list);
    removeJobsOfOrgs(list, ['a']);
    expect(list).toHaveLength(1);
  });

  it('compares org ids as text, so a numeric or padded id still matches', () => {
    expect(removeJobsOfOrgs([{ orgId: 123, jobId: 'j1' }, { orgId: 'x', jobId: 'j2' }], ['123']).map((job) => job.jobId)).toEqual(['j2']);
  });

  it('tolerates a broken list', () => {
    expect(removeJobsOfOrgs(undefined, ['a'])).toEqual([]);
    expect(removeJobsOfOrgs(null, [])).toEqual([]);
    expect(removeJobsOfOrgs([null, undefined, { jobId: 'x' }], ['a']).length).toBe(3);
  });
});
