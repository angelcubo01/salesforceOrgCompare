import { state } from '../core/state.js';
import { bg } from '../core/bridge.js';
import { t } from '../../shared/i18n.js';
import { showToast, showToastWithSpinner, dismissSpinnerToast } from './toast.js';
import { getSelectedArtifactType } from './artifactTypeUi.js';
import { handleToolError } from '../../shared/reportToolError.js';
import { flattenJsonForTree, normalizeRestExplorerPath } from '../../shared/restExplorerApi.js';
import { logToolUsage } from './toolUsageLog.js';
import { bindRunShortcut } from './runShortcut.js';
import { confirmPanelOperation } from './panelOperationConfirmation.js';

function escapeHtml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function getOrgId() {
  return document.getElementById('leftOrg')?.value || state.leftOrgId || '';
}

/** Last request/response pair, kept in memory only so Logi can explain it (never persisted). */
let lastExchange = null;

/** Some Salesforce GET routes execute code or belong to custom Apex APIs. */
export function isLogiReadOnlyRestRequest(method, uri) {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(String(method).toUpperCase())) return false;
  try {
    const path = decodeURIComponent(normalizeRestExplorerPath(uri).split('?')[0]);
    return /^\/services\/data\/(?:v\d+\.\d+\/(?:tooling\/)?(?:query(?:All)?|search|limits|sobjects|describe|recent)?(?:\/|$))?$/i.test(path) ||
      /^\/services\/data\/v\d+\.\d+\/(?:tooling\/)?sobjects\/[a-z\d_]+(?:\/(?:[a-z\d_]+|describe))?\/?$/i.test(path);
  } catch {
    return false;
  }
}

function renderTree(json) {
  const tbody = document.getElementById('restExplorerResponseTbody');
  if (!tbody) return;
  tbody.innerHTML = '';
  if (json == null) return;
  const rows = flattenJsonForTree(json).slice(0, 500);
  for (const row of rows) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td class="rest-explorer-mono">${escapeHtml(row.path)}</td><td>${escapeHtml(row.type)}</td><td>${escapeHtml(row.value)}</td>`;
    tbody.appendChild(tr);
  }
}

async function sendRequest(options = {}) {
  const orgId = getOrgId();
  if (!orgId) {
    showToast(t('restExplorer.pickOrg'), 'warn');
    return;
  }
  const method = document.getElementById('restExplorerMethod')?.value || 'GET';
  const uri = document.getElementById('restExplorerUri')?.value || '';
  const headersRaw = document.getElementById('restExplorerHeaders')?.value || '';
  const body = document.getElementById('restExplorerBody')?.value || '';
  const targetUnchanged = () => {
    const snapshot = getRestExplorerLogiState();
    return snapshot.orgId === orgId && JSON.stringify(snapshot.form) === JSON.stringify({ method, uri, headers: headersRaw, body });
  };
  let headers = {};
  if (headersRaw.trim()) {
    try {
      headers = JSON.parse(headersRaw);
    } catch {
      showToast(t('restExplorer.badHeaders'), 'error');
      return;
    }
  }
  const normalizedMethod = String(method).toUpperCase();
  const write = options.canProceed ? !isLogiReadOnlyRestRequest(normalizedMethod, uri) : !['GET', 'HEAD', 'OPTIONS'].includes(normalizedMethod);
  if (options.canProceed && (!uri.trim() || write !== options.write || !(await options.canProceed([orgId])) || !targetUnchanged())) {
    return { ok: false, reason: 'REQUEST_OR_PERMISSION_CHANGED' };
  }
  if (write) {
    const reason = await confirmPanelOperation(options, {
      orgId,
      description: t('modal.confirmRestWrite', { method: normalizedMethod, uri }),
      confirmLabel: normalizedMethod === 'DELETE'
        ? t('modal.action.sendRestDelete')
        : t('modal.action.sendRestWrite'),
      risk: normalizedMethod === 'DELETE' ? 'destructive' : 'write',
      variant: normalizedMethod === 'DELETE' ? 'destructive' : 'standard'
    }, targetUnchanged);
    if (reason) return { ok: false, reason };
  }
  if (options.canProceed && (!(await options.canProceed([orgId])) || !targetUnchanged())) return { ok: false, reason: 'PERMISSION_OR_CONTEXT_CHANGED' };
  showToastWithSpinner(t('restExplorer.sending'));
  try {
    const res = await bg({
      type: 'restExplorer:request',
      orgId,
      method,
      uri,
      headers,
      body,
      ...(options.canProceed && write ? { logiWrite: true } : {})
    });
    if (!res?.ok) {
      if (options.canProceed) return {
        ok: false, reason: res?.reason || 'REST_FAILED', httpStatus: res?.status,
        ...(res?.status ? { status: 'failed', rows: [{ body: res.json ?? res.text }] } : {})
      };
      if (res?.reason === 'NO_SID') throw new Error(t('restExplorer.noSid'));
      throw new Error(res?.error || t('restExplorer.failed'));
    }
    lastExchange = {
      request: { method, uri, headers, body },
      ok: !!res.ok,
      status: res.status,
      statusText: res.statusText || '',
      text: res.text,
      json: res.json,
      headers: res.headers
    };
    const statusEl = document.getElementById('restExplorerResponseStatus');
    if (statusEl) statusEl.textContent = `${res.status} ${res.statusText || ''}`;
    renderTree(res.json ?? (res.text ? { body: res.text } : null));
    void logToolUsage('RestExplorer', 'request', { ok: true });
    return {
      ok: res.status >= 200 && res.status < 300,
      httpStatus: res.status,
      contentType: res.headers?.['content-type'] || '',
      rows: [{ body: res.json ?? res.text }]
    };
  } catch (e) {
    lastExchange = { request: { method, uri, headers, body }, ok: false, error: String(e?.message || e) };
    void handleToolError(e, { artifact_type: 'RestExplorer', phase: 'request' });
    void logToolUsage('RestExplorer', 'request', { ok: false, error: String(e?.message || e) });
    showToast(String(e?.message || e), 'error');
    return { ok: false, reason: 'REST_FAILED' };
  } finally {
    dismissSpinnerToast();
  }
}

export function sendRestRequestForLogi(options) {
  return sendRequest(options);
}

export function setupRestExplorerPanel() {
  document.getElementById('restExplorerSendBtn')?.addEventListener('click', () => void sendRequest());
  bindRunShortcut('RestExplorer', () => void sendRequest(), { allowInMonaco: true });
}

export async function refreshRestExplorerPanel() {
  if (getSelectedArtifactType() !== 'RestExplorer') return;
  const statusEl = document.getElementById('restExplorerResponseStatus');
  if (statusEl) statusEl.textContent = '';
  lastExchange = null;
  renderTree(null);
}

/**
 * Read-only snapshot for Logi: the form as it is now and the last exchange (never the DOM text).
 * @returns {{ orgId: string, form: { method: string, uri: string, headers: string, body: string }, lastExchange: object | null }}
 */
export function getRestExplorerLogiState() {
  return {
    orgId: String(getOrgId() || ''),
    form: {
      method: document.getElementById('restExplorerMethod')?.value || 'GET',
      uri: document.getElementById('restExplorerUri')?.value || '',
      headers: document.getElementById('restExplorerHeaders')?.value || '',
      body: document.getElementById('restExplorerBody')?.value || ''
    },
    lastExchange
  };
}

/**
 * Fills the request form with a Logi suggestion. It NEVER sends the request.
 * @param {{ method?: string, uri?: string, body?: string }} request
 * @returns {boolean}
 */
export function applyRestExplorerLogiRequest(request) {
  const methodEl = /** @type {HTMLSelectElement | null} */ (document.getElementById('restExplorerMethod'));
  const uriEl = /** @type {HTMLInputElement | null} */ (document.getElementById('restExplorerUri'));
  const bodyEl = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('restExplorerBody'));
  if (!methodEl || !uriEl || !request?.uri) return false;
  const method = String(request.method || 'GET').toUpperCase();
  if ([...methodEl.options].some((option) => option.value === method)) methodEl.value = method;
  uriEl.value = String(request.uri);
  if (bodyEl) bodyEl.value = String(request.body ?? '');
  return true;
}
