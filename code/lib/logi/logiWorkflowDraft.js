import { bg } from '../../core/bridge.js';
import { state } from '../../core/state.js';
import { inspectLogiTestDraft } from '../../../shared/logi/logiWorkflows.js';
import { isLogiSurfaceAvailable } from '../../../shared/logi/logiGate.js';
import { isLogiAccessAllowed } from './logiAccessSettings.js';

const PREFIX = 'sfocLogiTestDraft:';

async function applyDraft({ name, code, orgId, originalName }, isCurrent) {
  const canProceed = async () => isCurrent() && state.leftOrgId === orgId &&
    await isLogiSurfaceAvailable('logi.code-edit', { force: true }) && await isLogiAccessAllowed('edit') &&
    await isLogiAccessAllowed('compare', orgId) && isCurrent() && state.leftOrgId === orgId;
  const draft = inspectLogiTestDraft(code, originalName);
  if (!draft || draft.name !== name) return { ok: false, reason: 'TEST_DRAFT_INVALID' };
  if (!await canProceed()) return { ok: false, reason: 'OPERATION_PERMISSION_DISABLED' };
  const check = await bg({ type: 'logi:workflow', workflow: 'test', operation: 'checkDraftName', orgId, target: name });
  if (!check?.ok) return { ok: false, reason: check?.reason || 'WORKFLOW_QUERY_FAILED' };
  const { openQuickEditLogiTestDraft } = await import('../../ui/quickEditPanel.js');
  return openQuickEditLogiTestDraft({ ...draft, orgId }, canProceed);
}

export async function openLogiTestDraft(draft, isCurrent) {
  if (!isCurrent() || !await isLogiAccessAllowed('edit') ||
      !await isLogiAccessAllowed('compare', draft.orgId)) return { ok: false, reason: 'OPERATION_PERMISSION_DISABLED' };
  if (state.leftOrgId === draft.orgId && document.getElementById('typeSelect')?.value === 'QuickEdit') {
    return applyDraft(draft, isCurrent);
  }
  if (!await isLogiAccessAllowed('navigate')) return { ok: false, reason: 'OPERATION_PERMISSION_DISABLED' };
  const token = crypto.randomUUID();
  const key = PREFIX + token;
  await chrome.storage.session.set({ [key]: { ...draft, createdAt: Date.now() } });
  try {
    if (!isCurrent()) {
      await chrome.storage.session.remove(key);
      return { ok: false, reason: 'stale' };
    }
    const url = new URL(chrome.runtime.getURL('code/code.html'));
    url.search = new URLSearchParams({ nav: 'development', op: 'QuickEdit', left: draft.orgId, logiTestDraft: token }).toString();
    await chrome.tabs.create({ url: url.href, active: true });
    return { ok: true };
  } catch {
    await chrome.storage.session.remove(key).catch(() => {});
    return { ok: false, reason: 'WORKFLOW_QUERY_FAILED' };
  }
}

export async function consumeLogiTestDraft(token) {
  if (!/^[\da-f-]{36}$/i.test(token || '')) return null;
  const key = PREFIX + token;
  const consume = async () => {
    const entry = (await chrome.storage.session.get(key))[key];
    await chrome.storage.session.remove(key);
    if (!entry || Date.now() - entry.createdAt > 120_000 || entry.createdAt > Date.now()) return { ok: false, reason: 'stale' };
    return applyDraft(entry, () => document.getElementById('typeSelect')?.value === 'QuickEdit');
  };
  return navigator.locks?.request ? navigator.locks.request(key, consume) : consume();
}
