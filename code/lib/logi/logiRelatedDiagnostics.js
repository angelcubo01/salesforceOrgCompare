import { LOGI_RELATED_DIAGNOSTIC_SURFACES } from '../../../shared/logi/logiChatProfiles.js';
import { getLogiPrompt } from '../../../shared/logi/logiPromptRegistry.js';

/** Read only explicitly registered metadata snapshots in the same organization. */
export async function readRelatedLogiDiagnostic({ source, target, actionId, orgId, sessionKey, isCurrent, isAvailable, readContext }) {
  const valid = () => {
    try { return Boolean(isCurrent() && orgId && source?.getOrgId?.() === orgId && target?.getOrgId?.() === orgId); }
    catch { return false; }
  };
  if (!LOGI_RELATED_DIAGNOSTIC_SURFACES.includes(target?.id) || target.id === source?.id ||
      !target.actionIds?.includes(actionId) || getLogiPrompt(target.id, actionId)?.dataClass !== 'metadata' || !valid()) {
    return { ok: false, error: 'related_context_unavailable' };
  }
  try {
    if (!(await isAvailable(target.id)) || !valid()) return { ok: false, error: 'related_context_unavailable' };
    const prepared = await readContext(target, actionId, { sessionKey, requestRecordData: false, scopeOrgId: orgId });
    if (!valid()) return { ok: false, error: 'context_changed' };
    return { ok: true, surface: target.id, snapshotOnly: true, ...prepared };
  } catch (error) {
    return { ok: false, error: 'related_context_unavailable', hintKey: String(error?.hintKey || '') };
  }
}
