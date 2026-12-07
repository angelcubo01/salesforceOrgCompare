import { runPanelRead } from './panelRead.js';
import { state } from '../core/state.js';
import { bg } from '../core/bridge.js';
import { t } from '../../shared/i18n.js';
import { showToast, showToastWithSpinner, dismissSpinnerToast } from './toast.js';
import { getSelectedArtifactType } from './artifactTypeUi.js';
import { handleToolError } from '../../shared/reportToolError.js';
import { logToolUsage } from './toolUsageLog.js';

function escapeHtml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function getOrgId() {
  return document.getElementById('leftOrg')?.value || state.leftOrgId || '';
}

function setStatus(msg) {
  const el = document.getElementById('bulkJobStatus');
  if (el) el.textContent = msg || '';
}

function renderJob(job) {
  const pre = document.getElementById('bulkJobJson');
  if (pre) pre.textContent = job ? JSON.stringify(job, null, 2) : '—';
}

/** @type {{ bulkApiKind?: string, apiVersion?: string }} */
let lastBulkContext = {};
/** Loaded job and batches, kept in memory so Logi reads structured data, not the rendered JSON. */
let lastJob = null;
let lastBatches = [];

function batchLabel(batch) {
  const kind = batch?.resultKind || batch?.id || '';
  const key = `bulkJob.result.${kind}`;
  const translated = t(key);
  return translated !== key ? translated : kind;
}

function renderBatches(batches) {
  const tbody = document.getElementById('bulkJobBatchesTbody');
  if (!tbody) return;
  tbody.innerHTML = '';
  if (!batches?.length) {
    tbody.innerHTML = `<tr><td colspan="4" class="bulk-job-empty">${escapeHtml(t('bulkJob.noBatches'))}</td></tr>`;
    return;
  }
  for (const b of batches) {
    const tr = document.createElement('tr');
    const appendTextCell = (value, className = '') => {
      const cell = document.createElement('td');
      if (className) cell.className = className;
      cell.textContent = String(value ?? '');
      tr.appendChild(cell);
    };
    appendTextCell(batchLabel(b), 'bulk-job-mono');
    appendTextCell(b.state);
    appendTextCell(b.numberRecordsProcessed);
    const actionCell = document.createElement('td');
    const downloadButton = document.createElement('button');
    downloadButton.type = 'button';
    downloadButton.className = 'query-explorer-secondary-btn';
    downloadButton.dataset.batchResult = String(b.id ?? '');
    downloadButton.textContent = t('bulkJob.downloadResult');
    actionCell.appendChild(downloadButton);
    tr.appendChild(actionCell);
    tbody.appendChild(tr);
  }
}

async function loadJob() {
  const orgId = getOrgId();
  const jobId = document.getElementById('bulkJobIdInput')?.value?.trim() || '';
  if (!orgId) {
    showToast(t('bulkJob.pickOrg'), 'warn');
    return;
  }
  if (!jobId) {
    showToast(t('bulkJob.jobIdRequired'), 'warn');
    return;
  }
  showToastWithSpinner(t('bulkJob.loading'));
  setStatus(t('bulkJob.loading'));
  try {
    const res = await bg({ type: 'bulkJob:getJob', orgId, jobId });
    if (!res?.ok) {
      if (res?.reason === 'NO_SID') throw new Error(t('bulkJob.noSid'));
      throw new Error(res?.error || t('bulkJob.loadFailed'));
    }
    renderJob(res.job);
    renderBatches(res.batches || []);
    lastJob = res.job || null;
    lastBatches = Array.isArray(res.batches) ? res.batches : [];
    lastBulkContext = {
      bulkApiKind: res.bulkApiKind || 'bulk1',
      apiVersion: res.apiVersion || ''
    };
    setStatus(t('bulkJob.loaded', { state: res.job?.state || '' }));
    void logToolUsage('BulkJobMonitor', 'load', { ok: true });
  } catch (e) {
    renderJob(null);
    renderBatches([]);
    lastJob = null;
    lastBatches = [];
    void handleToolError(e, { artifact_type: 'BulkJobMonitor', phase: 'load' });
    void logToolUsage('BulkJobMonitor', 'load', { ok: false });
    showToast(String(e?.message || e), 'error');
  } finally {
    dismissSpinnerToast();
  }
}

async function downloadBatchResult(batchId) {
  const orgId = getOrgId();
  const jobId = document.getElementById('bulkJobIdInput')?.value?.trim() || '';
  if (!orgId || !jobId || !batchId) return;
  showToastWithSpinner(t('bulkJob.downloading'));
  try {
    const res = await bg({
      type: 'bulkJob:getBatchResult',
      orgId,
      jobId,
      batchId,
      bulkApiKind: lastBulkContext.bulkApiKind,
      apiVersion: lastBulkContext.apiVersion
    });
    if (!res?.ok) throw new Error(res?.error || t('bulkJob.downloadFailed'));
    const blob = new Blob([res.text || ''], { type: res.contentType || 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bulk_${jobId}_${batchId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(t('bulkJob.downloaded'), 'success');
  } catch (e) {
    showToast(String(e?.message || e), 'error');
  } finally {
    dismissSpinnerToast();
  }
}

export function setupBulkJobMonitorPanel() {
  document.getElementById('bulkJobLoadBtn')?.addEventListener('click', () => void loadJob());
  document.getElementById('bulkJobPanel')?.addEventListener('click', (ev) => {
    const btn = /** @type {HTMLElement} */ (ev.target).closest('[data-batch-result]');
    if (!btn) return;
    void downloadBatchResult(btn.getAttribute('data-batch-result') || '');
  });
}

export async function refreshBulkJobMonitorPanel() {
  if (getSelectedArtifactType() !== 'BulkJobMonitor') return;
  lastBulkContext = {};
  lastJob = null;
  lastBatches = [];
  renderJob(null);
  renderBatches([]);
  setStatus('');
}

/**
 * Read-only snapshot for Logi: the loaded job and its batches (structured, not the rendered JSON).
 * @returns {{ orgId: string, jobId: string, bulkApiKind: string, apiVersion: string, job: object | null, batches: object[] }}
 */
export function getBulkJobMonitorLogiState() {
  return {
    orgId: String(getOrgId() || ''),
    jobId: String(lastJob?.id || document.getElementById('bulkJobIdInput')?.value?.trim() || ''),
    bulkApiKind: String(lastBulkContext.bulkApiKind || ''),
    apiVersion: String(lastBulkContext.apiVersion || ''),
    job: lastJob,
    batches: lastBatches
  };
}

/**
 * Downloads the result files that hold failed records so Logi can explain them. Read-only GETs
 * through the same background handler as the "download result" button; nothing is written.
 * @param {{ maxBatches?: number }} [opts]
 * @returns {Promise<Array<{ batchId: string, text: string }>>}
 */
export async function fetchBulkFailedResultsForLogi(opts = {}) {
  const orgId = getOrgId();
  const jobId = String(lastJob?.id || '');
  if (!orgId || !jobId) return [];
  const kind = lastBulkContext.bulkApiKind || 'bulk1';
  const targets =
    kind === 'bulk2-ingest'
      ? lastBatches.filter((b) => String(b?.id) === 'failedResults')
      : kind === 'bulk2-query'
        ? []
        : lastBatches.filter((b) => Number(b?.numberRecordsFailed) > 0 || String(b?.state) === 'Failed');
  const out = [];
  for (const batch of targets.slice(0, Math.max(1, opts.maxBatches || 5))) {
    const res = await bg({
      type: 'bulkJob:getBatchResult',
      orgId,
      jobId,
      batchId: String(batch.id || ''),
      bulkApiKind: lastBulkContext.bulkApiKind,
      apiVersion: lastBulkContext.apiVersion
    });
    if (res?.ok && res.text) out.push({ batchId: String(batch.id || ''), text: String(res.text) });
  }
  return out;
}

export function loadBulkJobForLogi(options) {
  return runPanelRead(options, {
    selectedOrgs: () => [getOrgId()],
    run: () => loadJob(),
    read: () => getBulkJobMonitorLogiState(),
    revision: () => lastJob
  });
}
