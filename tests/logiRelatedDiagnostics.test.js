import { describe, expect, it, vi } from 'vitest';
import { readRelatedLogiDiagnostic } from '../code/lib/logi/logiRelatedDiagnostics.js';

function fixture() {
  let org = 'org-a';
  const source = { id: 'logi.comparator', getOrgId: () => org };
  const target = { id: 'logi.apex-tests', getOrgId: () => org, actionIds: ['explain_test_failure'] };
  const readContext = vi.fn(async () => ({ context: { failures: 2 }, meta: { dataClass: 'metadata' } }));
  return {
    options: { source, target, actionId: 'explain_test_failure', orgId: 'org-a', sessionKey: 's1', isCurrent: () => true, isAvailable: async () => true, readContext },
    changeOrg: () => { org = 'org-b'; }, readContext
  };
}

describe('cross-tool diagnostics', () => {
  it('uses the existing budgeted reader without requesting record data', async () => {
    const f = fixture();
    expect(await readRelatedLogiDiagnostic(f.options)).toMatchObject({ ok: true, snapshotOnly: true, context: { failures: 2 } });
    expect(f.readContext).toHaveBeenCalledWith(f.options.target, 'explain_test_failure', { sessionKey: 's1', requestRecordData: false, scopeOrgId: 'org-a' });
  });
  it('fails closed for mismatched orgs, disabled tools and unregistered actions', async () => {
    const f = fixture();
    expect((await readRelatedLogiDiagnostic({ ...f.options, orgId: 'other' })).ok).toBe(false);
    expect((await readRelatedLogiDiagnostic({ ...f.options, isAvailable: async () => false })).ok).toBe(false);
    expect((await readRelatedLogiDiagnostic({ ...f.options, actionId: 'made_up' })).ok).toBe(false);
    expect(f.readContext).not.toHaveBeenCalled();
  });
  it('drops results when the organization or session changes during extraction', async () => {
    const f = fixture();
    f.options.readContext = async () => { f.changeOrg(); return { context: { secret: 'must not escape' } }; };
    expect(await readRelatedLogiDiagnostic(f.options)).toEqual({ ok: false, error: 'context_changed' });
  });
  it('never accesses a multi-org comparison as a related snapshot', async () => {
    const f = fixture();
    const target = { ...f.options.target, id: 'logi.record-compare', actionIds: ['meaningful_differences'] };
    expect((await readRelatedLogiDiagnostic({ ...f.options, target, actionId: 'meaningful_differences' })).ok).toBe(false);
    expect(f.readContext).not.toHaveBeenCalled();
  });
});
