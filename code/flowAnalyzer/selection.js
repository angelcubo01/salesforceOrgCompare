/** Identity is independent of labels and version IDs, which vary by org. */
import { normalizeSalesforceIdKey } from '../../shared/salesforceIds.js';

export function flowIdentity(definition) {
  return JSON.stringify([definition.NamespacePrefix || '', definition.DeveloperName || '']);
}

export function matchFlow(definition, candidates) {
  const key = flowIdentity(definition);
  return candidates.find(candidate => flowIdentity(candidate) === key) || null;
}

/** FlowDefinition references are IDs, not version numbers. */
export function defaultVersions(definition, versions, sameOrgComparison = false) {
  const sorted = [...versions].sort((a, b) => Number(b.VersionNumber) - Number(a.VersionNumber));
  if (sameOrgComparison) return { left: sorted[1] || null, right: sorted[0] || null, fallback: false };
  const activeId = normalizeSalesforceIdKey(definition.ActiveVersionId);
  const active = activeId && sorted.find(version => normalizeSalesforceIdKey(version.Id) === activeId);
  return { left: active || sorted[0] || null, right: null, fallback: !active && sorted.length > 0 };
}
