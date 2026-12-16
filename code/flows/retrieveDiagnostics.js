/** Classify errors without sending Salesforce's potentially sensitive text to analytics. */
export function classifyRetrieveFailure(raw) {
  const text = String(raw || '');
  if (/agotó el tiempo de espera|timed?\s*out|timeout/i.test(text)) return 'timeout';
  if (/NO_SID|INVALID_SESSION_ID|session expired|invalid session/i.test(text)) return 'session';
  if (/HTTP 403|insufficient access|insufficient_access|insufficient privileges/i.test(text)) return 'access';
  if (/failed to fetch|networkerror|network error|ERR_NETWORK/i.test(text)) return 'network';
  if (/FEATURE_CONTROL_BLOCKED/i.test(text)) return 'blocked';
  return 'salesforce_error';
}

/** Summarize both results without losing a failure when both orgs fail. */
export function summarizeRetrieveFailures(left, right) {
  const failures = [left, right].filter((result) => result && !result.ok && result.reason !== 'cancelled');
  if (!failures.length) return null;
  const allMissing = failures.every((result) => result.reason === 'metadata_not_returned');
  return {
    reason: allMissing ? 'metadata_not_returned' : 'retrieve_failed',
    retrieveFailureSide: failures.length === 2 ? 'both' : failures[0].side,
    leftRetrieveCode: left?.ok ? 'ok' : left?.reason || 'unknown',
    ...(right && { rightRetrieveCode: right.ok ? 'ok' : right.reason || 'unknown' }),
    leftRetrieveDurationMs: left?.durationMs,
    rightRetrieveDurationMs: right?.durationMs
  };
}
