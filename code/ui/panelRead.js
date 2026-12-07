/** Run a panel's normal read path and reject stale results left by a failed request. */
export async function runPanelRead({ canProceed }, { selectedOrgs, run, read, revision }) {
  const orgIds = selectedOrgs();
  if (!orgIds.length || orgIds.some((id) => !id)) return { ok: false, reason: 'SELECT_ORGANIZATION' };
  const before = JSON.stringify(orgIds);
  const sameOrgs = () => before === JSON.stringify(selectedOrgs());
  if (!await canProceed(orgIds) || !sameOrgs()) return { ok: false, reason: 'PERMISSION_OR_CONTEXT_CHANGED' };
  const previous = revision();
  await run();
  if (!sameOrgs()) return { ok: false, reason: 'CONTEXT_CHANGED' };
  const current = revision();
  if (!current || previous === current) return { ok: false, reason: 'NO_FRESH_RESULT' };
  return { ok: true, ...read() };
}
