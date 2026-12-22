/** Jobs propios / seguidos visibles tras refrescar (24 h). */
export const APEX_TEST_JOBS_TTL_MS = 86_400_000;

/**
 * @param {unknown[]} list
 * @param {number} [nowMs]
 */
export function pruneExpiredStoredJobs(list, nowMs = Date.now()) {
  const cutoff = nowMs - APEX_TEST_JOBS_TTL_MS;
  return (list || []).filter((j) => {
    const t = j?.startedAt != null ? Number(j.startedAt) : 0;
    return Number.isFinite(t) && t >= cutoff;
  });
}

/**
 * Orgs whose stored runs can be dropped because the org is no longer authenticated.
 *
 * The ONLY signal accepted is the background answering NO_SID: there is no session cookie for that org, which is deterministic and
 * does not depend on the network. Anything else (a network error, a 5xx, a timeout, "Org not saved", no answer at all) says nothing
 * about the session and must never delete history: the stored runs are the only record of those tests and the same org may be fine
 * a second later.
 * @param {Record<string, { ok?: boolean, reason?: string } | null | undefined> | null | undefined} pollsByOrgId
 * @returns {Set<string>}
 */
export function orgIdsWithoutSession(pollsByOrgId) {
  const out = new Set();
  for (const [orgId, poll] of Object.entries(pollsByOrgId || {})) {
    if (poll && poll.ok === false && poll.reason === 'NO_SID') out.add(String(orgId));
  }
  return out;
}

/**
 * @param {unknown[]} list
 * @param {Iterable<string>} orgIds
 */
export function removeJobsOfOrgs(list, orgIds) {
  const drop = new Set([...(orgIds || [])].map(String));
  if (!drop.size) return Array.isArray(list) ? list : [];
  return (Array.isArray(list) ? list : []).filter((job) => !drop.has(String(job?.orgId)));
}
