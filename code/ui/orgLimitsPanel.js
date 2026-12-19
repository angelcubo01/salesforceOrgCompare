import { state } from '../core/state.js';
import { bg } from '../core/bridge.js';
import { t, getCurrentLang } from '../../shared/i18n.js';
import { createIcon } from '../workbench/iconRegistry.js';
import { showStateCard, unauthorizedOptions } from './stateCard.js';
import { applyArtifactTypeUi, getSelectedArtifactType } from './artifactTypeUi.js';
import { buildOrgPicklistLabel } from '../../shared/orgPrefs.js';
import { renderDonutChart, renderMultiSeriesPieChart } from '../lib/orgLimitsCharts.js';
import { handleToolError } from '../../shared/reportToolError.js';
import { getOrgLimitsWarningPercent } from '../../shared/extensionSettings.js';

const LEFT_COLOR = '#22d3ee';
const RIGHT_COLOR = '#22c55e';
const WARNING_COLOR = '#ef4444';
const METRIC_TITLE_OVERRIDES = {
  DailyApiRequests: 'Daily API Requests',
  DailyApexCursorLimit: 'Daily Apex Cursor Limit',
  DailyApexCursorRowsLimit: 'Daily Apex Cursor Rows Limit',
  DailyApexPCursorLimit: 'Daily Apex P-Cursor Limit',
  DailyBulkApiBatches: 'Daily Bulk API Batches',
  DailyBulkV2QueryFileStorageMB: 'Daily Bulk V2 Query File Storage (MB)',
  DailyBulkV2QueryJobs: 'Daily Bulk V2 Query Jobs',
  DataStorageMB: 'Data Storage (MB)',
  FileStorageMB: 'File Storage (MB)',
  CdpAiInferenceApiMonthlyLimit: 'CDP AI Inference API Monthly Limit',
  HourlyODataCallout: 'Hourly OData Callout',
  MaxContentDocumentsLimit: 'Max Content Documents Limit'
};

/**
 * Últimos límites cargados (JSON `/limits` por org) para Logi. Solo memoria.
 * @type {{ compare: boolean, left: { orgId: string, orgLabel: string, limits: Record<string, { Max: number, Remaining: number }> },
 *   right: { orgId: string, orgLabel: string, limits: Record<string, { Max: number, Remaining: number }> } | null, loadedAt: number } | null}
 */
let lastLogiLimits = null;

function formatMetricTitle(metricKey) {
  if (METRIC_TITLE_OVERRIDES[metricKey]) return METRIC_TITLE_OVERRIDES[metricKey];
  const tokenized = String(metricKey || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .replace(/\bApi\b/g, 'API')
    .replace(/\bMb\b/g, 'MB')
    .replace(/\bCdp\b/g, 'CDP')
    .replace(/\bAi\b/g, 'AI')
    .replace(/\bId\b/g, 'ID')
    .trim();
  return tokenized || metricKey;
}

function getOrgLabel(orgId) {
  const org = (state.orgsList || []).find((o) => o.id === orgId);
  if (!org) return String(orgId || '');
  try {
    return buildOrgPicklistLabel(org);
  } catch {
    return org.label || org.displayName || String(org.id || '');
  }
}

function getCompactOrgLabel(orgId) {
  const base = String(getOrgLabel(orgId) || '').trim();
  if (!base) return '';
  const noUser = base.split(' (')[0].trim();
  const noDomain = noUser.split(' - ')[0].trim();
  return noDomain || base;
}

function pct(entry) {
  const max = Number(entry?.Max || 0);
  const remaining = Number(entry?.Remaining || 0);
  if (!Number.isFinite(max) || max <= 0) return 0;
  const used = Math.max(0, max - remaining);
  return Math.max(0, Math.min(1, used / max));
}

function used(entry) {
  const max = Number(entry?.Max || 0);
  const remaining = Number(entry?.Remaining || 0);
  if (!Number.isFinite(max) || max <= 0) return 0;
  return Math.max(0, max - remaining);
}

function getMetricsToRender(leftLimits, rightLimits, warningThreshold) {
  const threshold = clampThreshold(warningThreshold);
  const all = new Set([
    ...Object.keys(leftLimits || {}),
    ...Object.keys(rightLimits || {})
  ]);
  return [...all]
    .filter((k) => {
      const l = leftLimits?.[k];
      const r = rightLimits?.[k];
      const lUsed = used(l);
      const rUsed = used(r);
      return lUsed > 0 || rUsed > 0;
    })
    .sort((a, b) => {
      const aPeak = metricPeakPct(a, leftLimits, rightLimits);
      const bPeak = metricPeakPct(b, leftLimits, rightLimits);
      const aWarn = aPeak >= threshold;
      const bWarn = bPeak >= threshold;
      if (aWarn !== bWarn) return aWarn ? -1 : 1;
      if (aWarn) return bPeak - aPeak;
      return formatMetricTitle(a).localeCompare(formatMetricTitle(b));
    });
}

/** One icon per kind of limit, so a card reads at a glance. */
function metricIconName(metric) {
  const m = String(metric || '').toLowerCase();
  if (/storage|document/.test(m)) return 'database';
  if (/api|request/.test(m)) return 'bolt';
  if (/apex|async|flow|batch/.test(m)) return 'code';
  if (/event|stream|platform/.test(m)) return 'activity';
  if (/permission|license|user|seat/.test(m)) return 'shield-check';
  if (/email|mail|sms/.test(m)) return 'inbox';
  return 'chart-donut';
}

function clampThreshold(raw) {
  const x = Number(raw);
  if (!Number.isFinite(x)) return 0.85;
  return Math.max(0, Math.min(1, x / 100));
}

function metricPeakPct(metric, leftLimits, rightLimits) {
  const l = pct(leftLimits?.[metric]);
  const r = pct(rightLimits?.[metric]);
  return Math.max(l, r);
}

function ringColor(percent, defaultColor, warningThreshold) {
  return percent >= warningThreshold ? WARNING_COLOR : defaultColor;
}

function left(entry) {
  const remaining = Number(entry?.Remaining || 0);
  if (!Number.isFinite(remaining)) return 0;
  return Math.max(0, remaining);
}

function formatCount(value) {
  const lang = getCurrentLang && getCurrentLang() ? getCurrentLang() : 'es';
  return Number(value || 0).toLocaleString(lang);
}

function usageLine(label, entry) {
  const max = Number(entry?.Max || 0);
  const u = used(entry);
  const p = max > 0 ? ((u / max) * 100).toFixed(1) : '0.0';
  return t('orgLimits.consumedLine', {
    label,
    used: formatCount(u),
    max: formatCount(max),
    percent: p
  });
}

function leftLine(entry) {
  return t('orgLimits.leftLine', { left: formatCount(left(entry)) });
}

function renderCards(leftOrgId, leftLimits, rightOrgId, rightLimits) {
  const wrap = document.getElementById('orgLimitsCards');
  if (!wrap) return;
  wrap.innerHTML = '';
  const compare = !!rightOrgId && !!rightLimits;
  const warningThreshold = clampThreshold(getOrgLimitsWarningPercent());
  const metrics = getMetricsToRender(leftLimits, rightLimits, warningThreshold);
  for (const metric of metrics) {
    const left = leftLimits?.[metric] || null;
    const right = compare ? rightLimits?.[metric] || null : null;
    const leftUsed = used(left);
    const rightUsed = used(right);
    if (leftUsed === 0 && (!compare || rightUsed === 0)) continue;
    const leftPct = pct(left);
    const rightPct = pct(right);
    const isWarning = metricPeakPct(metric, leftLimits, rightLimits) >= warningThreshold;
    const card = document.createElement('article');
    card.className = `org-limits-card${isWarning ? ' org-limits-card--warning' : ''}`;
    card.innerHTML = `
      <header class="org-limits-card-head"><span class="org-limits-card-icon" data-slot="icon"></span><h3>${formatMetricTitle(metric)}</h3></header>
      <div class="org-limits-chart-wrap ${compare ? 'is-compare' : 'is-single'}">
        <div class="org-limits-chart-slot" data-slot="chart"></div>
        <span class="org-limits-chart-centre">${compare ? '' : `${Math.round(leftPct * 100)}%`}</span>
      </div>
      <div class="org-limits-readout">
        <div class="org-limits-value-line org-limits-value-line-main">${usageLine(getCompactOrgLabel(leftOrgId), left)}</div>
        <div class="org-limits-value-line org-limits-value-line-left">${leftLine(left)}</div>
      </div>
      ${
        compare
          ? `<div class="org-limits-readout org-limits-readout--right">
               <div class="org-limits-value-line org-limits-value-line-main">${usageLine(getCompactOrgLabel(rightOrgId), right)}</div>
               <div class="org-limits-value-line org-limits-value-line-left">${leftLine(right)}</div>
             </div>`
          : ''
      }
    `;
    card.querySelector('[data-slot="icon"]')?.appendChild(createIcon(metricIconName(metric), { size: 16 }));
    const chartSlot = card.querySelector('[data-slot="chart"]');
    if (compare) {
      renderMultiSeriesPieChart(
        chartSlot,
        leftPct,
        rightPct,
        ringColor(leftPct, LEFT_COLOR, warningThreshold),
        ringColor(rightPct, RIGHT_COLOR, warningThreshold),
        {
          outerLabel: getCompactOrgLabel(leftOrgId),
          innerLabel: getCompactOrgLabel(rightOrgId)
        }
      );
    } else {
      renderDonutChart(chartSlot, leftPct, ringColor(leftPct, LEFT_COLOR, warningThreshold));
    }
    wrap.appendChild(card);
  }
  if (!wrap.childElementCount) {
    const empty = document.createElement('div');
    empty.className = 'org-limits-empty';
    const message = document.createElement('span');
    message.textContent = t('orgLimits.empty');
    empty.append(createIcon('inbox', { size: 24 }), message);
    wrap.appendChild(empty);
  }
}

export async function loadOrgLimitsForLogi({ canProceed }) {
  return await runLoad({ canProceed }) || { ok: false, reason: 'LIMITS_NOT_READY' };
}

/** Cada carga recibe un número; solo la última puede pintar (cambio de entorno con una carga en vuelo). */
let loadGeneration = 0;

/**
 * Paints a message card (pick an org, session expired, fetch error...) in the middle of the dotted surface
 * instead of a loose sentence above it. kind: 'info' | 'session' | 'error' picks the icon and the tint.
 */
function showLimitsMessage(kind, message) {
  const wrap = document.getElementById('orgLimitsCards');
  if (!wrap) return;
  wrap.replaceChildren();
  wrap.removeAttribute('data-state-surface');
  if (!message) return;
  // same card as every other tool: a missing session is always the padlock in yellow, an error is red, a hint is blue
  const options = kind === 'session' ? unauthorizedOptions(message) : kind === 'error' ? { kind: 'error', text: message } : { kind: 'info', icon: 'building-factory-2', text: message };
  showStateCard(wrap, options);
}

/** A rejected session (expired login) is told apart from a generic failure so the card can say what to do. */
function isSessionProblem(message) {
  return /session|sesi[oó]n|unauthor|401|INVALID_SESSION|expired|caduc|authenticat|autentic/i.test(String(message || ''));
}

/** The cards area shows the dotted loading state while the limits are fetched (no toast). */
function setLimitsLoading(on) {
  document.getElementById('orgLimitsCards')?.toggleAttribute('data-loading', on);
}

async function runLoad({ canProceed } = {}) {
  const status = document.getElementById('orgLimitsStatus');
  if (!state.leftOrgId) {
    showLimitsMessage('info', t('orgLimits.selectOrg'));
    return;
  }
  const targetOrgIds = state.orgLimitsCompareMode
    ? [state.leftOrgId, state.rightOrgId].filter(Boolean)
    : [state.leftOrgId].filter(Boolean);
  if (state.orgLimitsCompareMode && !state.rightOrgId) {
    showLimitsMessage('info', t('orgLimits.selectRightOrg'));
    return;
  }
  if (canProceed && !await canProceed(targetOrgIds)) return { ok: false, reason: 'CONTEXT_CHANGED' };
  const generation = ++loadGeneration;
  /** La carga sigue vigente si nadie lanzó otra y los entornos elegidos no han cambiado. */
  const isCurrent = () =>
    generation === loadGeneration
    && state.leftOrgId === targetOrgIds[0]
    && (!state.orgLimitsCompareMode || state.rightOrgId === targetOrgIds[1]);
  setLimitsLoading(true);
  if (status) status.textContent = '';
  try {
    const rows = await Promise.all(
      targetOrgIds.map(async (orgId) => ({ orgId, res: await bg({ type: 'orgLimits:get', orgId }) }))
    );
    if (canProceed && !await canProceed(targetOrgIds)) return { ok: false, reason: 'CONTEXT_CHANGED' };
    // Una respuesta tardía de otro entorno nunca debe pintar ni sobrescribir el estado que lee Logi.
    if (!isCurrent()) return { ok: false, reason: 'CONTEXT_CHANGED' };
    const leftRes = rows.find((x) => x.orgId === state.leftOrgId)?.res;
    const rightRes = rows.find((x) => x.orgId === state.rightOrgId)?.res;
    const fail = (res) => Object.assign(new Error(res?.error || t('orgLimits.fetchError')), { noSession: res?.reason === 'NO_SID' });
    if (!leftRes?.ok) throw fail(leftRes);
    if (state.orgLimitsCompareMode && !rightRes?.ok) throw fail(rightRes);
    lastLogiLimits = {
      compare: !!state.orgLimitsCompareMode,
      left: { orgId: state.leftOrgId, orgLabel: getCompactOrgLabel(state.leftOrgId), limits: leftRes.limits || {} },
      right:
        state.orgLimitsCompareMode && rightRes?.limits
          ? { orgId: state.rightOrgId, orgLabel: getCompactOrgLabel(state.rightOrgId), limits: rightRes.limits }
          : null,
      loadedAt: Date.now()
    };
    renderCards(state.leftOrgId, leftRes.limits || {}, state.rightOrgId, rightRes?.limits || null);
    if (status) status.textContent = '';
    lastLoadedKey = loadKey();
    return { ok: true, ...lastLogiLimits };
  } catch (e) {
    void handleToolError(e, { artifact_type: 'OrgLimits', phase: 'fetch' });
    // Only the latest load may paint its failure; an obsolete one must not replace the new state.
    if (generation === loadGeneration) {
      const reason = String(e?.message || e);
      const noSession = e?.noSession === true || isSessionProblem(reason);
      // not authorised → the shared card (padlock, yellow); anything else → a clean error, never the same text twice
      const detail = reason === t('orgLimits.fetchError') ? '' : reason;
      showLimitsMessage(noSession ? 'session' : 'error', noSession ? t('toast.noSession') : [t('orgLimits.fetchError'), detail].filter(Boolean).join(' '));
    }
  } finally {
    // Solo la carga vigente cierra el spinner: una obsoleta no debe apagar el de la nueva.
    if (generation === loadGeneration) setLimitsLoading(false);
  }
}

/** Qué entornos cubrió la última carga pintada; evita repetir la misma petición sin necesidad. */
function loadKey() {
  return [state.leftOrgId || '', state.orgLimitsCompareMode ? state.rightOrgId || '' : ''].join('|');
}
let lastLoadedKey = '';

function clearCards(message) {
  showLimitsMessage('info', message);
  const status = document.getElementById('orgLimitsStatus');
  if (status) status.textContent = '';
}

/**
 * Se llama al cambiar de entorno, al activar la herramienta y al arrancar.
 * Carga solo si Límites es la herramienta activa (esta función también se invoca
 * al cambiar de entorno desde cualquier otra herramienta) y si los entornos
 * elegidos cambiaron desde la última carga.
 * @param {{ force?: boolean }} [options] `force` recarga aunque los entornos no hayan cambiado.
 */
export async function refreshOrgLimitsPanel({ force = false } = {}) {
  const status = document.getElementById('orgLimitsStatus');
  const toggle = document.getElementById('orgLimitsCompareToggle');
  if (toggle) toggle.checked = !!state.orgLimitsCompareMode;
  if (!status) return;
  if (!state.leftOrgId) {
    lastLoadedKey = '';
    clearCards(t('orgLimits.selectOrg'));
    return;
  }
  if (state.orgLimitsCompareMode && !state.rightOrgId) {
    lastLoadedKey = '';
    clearCards(t('orgLimits.selectRightOrg'));
    return;
  }
  if (getSelectedArtifactType() !== 'OrgLimits') return;
  const key = loadKey();
  if (!force && key === lastLoadedKey) return;
  // Los límites de otro entorno no deben quedar a la vista mientras llegan los nuevos.
  if (key !== lastLoadedKey) clearCards('');
  lastLoadedKey = key;
  const result = await runLoad();
  // Si falló o quedó obsoleta, la próxima activación debe reintentar en lugar de dar la carga por buena.
  if (!result?.ok && lastLoadedKey === key) lastLoadedKey = '';
}

export function setupOrgLimitsPanel() {
  const toggle = document.getElementById('orgLimitsCompareToggle');
  if (toggle) {
    toggle.checked = !!state.orgLimitsCompareMode;
    toggle.addEventListener('change', () => {
      state.orgLimitsCompareMode = !!toggle.checked;
      applyArtifactTypeUi();
      void refreshOrgLimitsPanel();
    });
  }
}

/**
 * Estado estructurado para Logi: JSON `/limits` ya cargado ({Name:{Max,Remaining}}) por org y el
 * umbral de aviso del usuario (Ajustes). Nunca el DOM; `null` en `left` si todavía no se cargó.
 */
export function getOrgLimitsLogiState() {
  return {
    orgId: String(lastLogiLimits?.left?.orgId || state.leftOrgId || ''),
    warningPercent: getOrgLimitsWarningPercent(),
    compare: !!lastLogiLimits?.compare,
    left: lastLogiLimits ? lastLogiLimits.left : null,
    right: lastLogiLimits ? lastLogiLimits.right : null,
    loadedAt: lastLogiLimits?.loadedAt || 0
  };
}
