/** Fail closed: automatic execution is limited to one positively identified sandbox. */
export function isSandboxAutoActionAllowed({ orgIds, org, allowed }) {
  return allowed === true && Array.isArray(orgIds) && orgIds.length === 1 &&
    Boolean(orgIds[0]) && String(org?.id || '') === String(orgIds[0]) && org?.isSandbox === true;
}
