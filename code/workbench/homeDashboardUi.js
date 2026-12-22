/**
 * Home dashboard: estado de Trust de las orgs conectadas, checklist de primeros pasos
 * y consejo "Sabías que…".
 *
 * La lógica vive en shared/homeDashboard.js, y shared/homeTrustSummary.js.
 * Este archivo solo pinta y conecta con el service worker y el storage existente.
 */

import { bg } from '../core/bridge.js';
import { t, getCurrentLang } from '../../shared/i18n.js';
import { createIcon } from './iconRegistry.js';
import { isLogiAvailable } from '../../shared/logi/logiGate.js';
import { formatShortcut } from '../../shared/platformShortcuts.js';
import { formatTrustDate } from '../ui/environmentStatusPanelHelpers.js';
import {
  HOME_DASHBOARD_KEY, HOME_TIPS, emptyHomeDashboardState, normalizeHomeDashboardState, isChecklistVisible,
  markChecklistStepDone, resolveChecklistSteps, pickHomeTip, markToolOpened, resolveChecklistEligibility
} from '../../shared/homeDashboard.js';
import { buildHomeTrustSummaries, worstHealth, buildHeroStatus } from '../../shared/homeTrustSummary.js';
import { buildTrustPageUrl } from '../../shared/trustStatusApi.js';
import { getWorkspaceRouteForTool } from './workspaceRegistry.js';

/** @type {ReturnType<typeof emptyHomeDashboardState>} */
let state = emptyHomeDashboardState();
let loaded = false;
let trustGeneration = 0;

/** Cada cuánto cambia solo el consejo de la home. */
export const TIP_ROTATION_MS = 12000;

/* ---------------- storage ---------------- */

async function loadState() {
  if (loaded) return state;
  try {
    const result = await chrome.storage.local.get(HOME_DASHBOARD_KEY);
    state = normalizeHomeDashboardState(result[HOME_DASHBOARD_KEY]);
  } catch {
    state = emptyHomeDashboardState();
  }
  loaded = true;
  return state;
}

async function saveState(next) {
  state = next;
  try {
    await chrome.storage.local.set({ [HOME_DASHBOARD_KEY]: state });
  } catch {
    /* el estado de la home es opcional: si falla, se vuelve a pedir en la siguiente visita */
  }
}

/* ---------------- señales que ya existen ---------------- */

/** Alias y grupos que el usuario puso a sus orgs: los mismos que usan los selectores de la app. */
async function readOrgNamePrefs() {
  try {
    const extras = await chrome.storage.sync.get(['orgAliases', 'orgGroups']);
    return { aliases: extras.orgAliases || {}, groups: extras.orgGroups || {} };
  } catch {
    return {};
  }
}

async function readSavedOrgCount() {
  try {
    const { savedOrgs } = await chrome.storage.sync.get('savedOrgs');
    return Object.keys(savedOrgs || {}).length;
  } catch {
    return 0;
  }
}

/* ---------------- DOM helpers ---------------- */

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function fill(template, params = {}) {
  return String(template).replace(/\{(\w+)\}/g, (_, key) => (params[key] != null ? String(params[key]) : ''));
}

function healthKey(level) {
  return level === 'minor' ? 'minor' : level === 'major' ? 'major' : level === 'maintenance' ? 'maintenance' : level === 'operational' ? 'operational' : 'unknown';
}

/* ---------------- Trust ---------------- */

/** Abre la herramienta de entornos, que tiene el detalle completo de Trust por org. */
async function openEnvironmentStatusTool() {
  const route = getWorkspaceRouteForTool('EnvironmentStatus');
  if (!route) return;
  const { navigateToWorkspaceTab } = await import('./workbenchShell.js');
  await navigateToWorkspaceTab(route.workspaceId, route.tabId, { userInitiated: true });
}

function trustSection() {
  const section = el('section', 'workbench-marketing-section workbench-home-trust');
  section.id = 'workbenchHomeTrust';
  section.setAttribute('aria-labelledby', 'workbenchHomeTrustTitle');
  const header = el('div', 'workbench-marketing-section-header workbench-home-section-header');
  const title = el('h2', '', t('home.trust.title'));
  title.id = 'workbenchHomeTrustTitle';
  header.append(title);
  const actions = el('div', 'workbench-home-trust-actions');
  const openTool = el('button', 'sfoc-btn sfoc-btn--secondary workbench-home-open-tool');
  openTool.type = 'button';
  openTool.appendChild(createIcon('heartbeat', { size: 16 }));
  openTool.appendChild(el('span', '', t('home.trust.openTool')));
  openTool.addEventListener('click', () => void openEnvironmentStatusTool());
  const refresh = el('button', 'sfoc-btn sfoc-btn--secondary workbench-home-refresh', t('home.trust.refresh'));
  refresh.type = 'button';
  refresh.appendChild(createIcon('refresh', { size: 16 }));
  refresh.addEventListener('click', () => void renderTrust({ force: true }));
  actions.append(openTool, refresh);
  header.appendChild(actions);
  section.appendChild(header);
  const body = el('div', 'workbench-home-trust-body');
  body.setAttribute('aria-live', 'polite');
  section.appendChild(body);
  return section;
}

function trustCard(item) {
  const card = el('article', `workbench-home-trust-card workbench-home-trust-card--${healthKey(item.healthLevel)}`);
  const top = el('div', 'workbench-home-trust-card-top');
  const heading = el('div', 'workbench-home-trust-heading');
  heading.appendChild(el('strong', 'workbench-home-trust-name', item.name || item.orgId));
  if (item.companyName) heading.appendChild(el('span', 'workbench-home-trust-company', item.companyName));
  top.appendChild(heading);
  top.appendChild(el('span', 'workbench-home-trust-env', item.isSandbox ? t('home.trust.sandbox') : t('home.trust.production')));
  card.appendChild(top);

  const health = el('div', 'workbench-home-trust-health');
  health.appendChild(createIcon(item.healthLevel === 'operational' ? 'circle-check' : 'alert-triangle', { size: 16 }));
  health.appendChild(el('span', '', t(`home.trust.health.${healthKey(item.healthLevel)}`)));
  card.appendChild(health);

  const meta = el('dl', 'workbench-home-trust-meta');
  const add = (label, value) => {
    const row = el('div');
    row.append(el('dt', '', label), el('dd', '', value));
    meta.appendChild(row);
  };
  if (item.instanceKey) {
    const row = el('div');
    const link = el('a', 'workbench-home-trust-instance');
    link.appendChild(el('span', '', item.instanceKey));
    link.href = buildTrustPageUrl(item.instanceKey);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.title = t('home.trust.openInstance', { instance: item.instanceKey });
    link.setAttribute('aria-label', t('home.trust.openInstance', { instance: item.instanceKey }));
    const dd = el('dd');
    dd.appendChild(link);
    row.append(el('dt', '', t('home.trust.instance')), dd);
    meta.appendChild(row);
  }
  add(t('home.trust.apiLabel'), item.apiVersion || '—');
  add(t('home.trust.status'), t(`home.trust.health.${healthKey(item.healthLevel)}`));
  if (item.maintenanceInProgress) add(t('home.trust.inProgress'), '●');
  add(
    t('home.trust.nextUpdate'),
    item.nextMaintenanceStart ? formatTrustDate(item.nextMaintenanceStart, getCurrentLang()) : t('home.trust.noUpdate')
  );
  if (item.activeIncidentCount > 0) {
    add(t('home.trust.incidents', { count: item.activeIncidentCount }), String(item.activeIncidentCount));
  }
  card.appendChild(meta);
  return card;
}

async function renderTrust({ force = false } = {}) {
  const section = document.getElementById('workbenchHomeTrust');
  const body = section?.querySelector('.workbench-home-trust-body');
  if (!body) return;
  const generation = ++trustGeneration;
  renderHeroStatus(null);
  body.replaceChildren(el('p', 'workbench-home-muted', t('home.trust.loading')));
  let rows = [];
  try {
    const res = await bg({ type: 'environmentStatus:getAll', locale: getCurrentLang(), force, activeOnly: true });
    if (!res?.ok) throw new Error(res?.error || 'Trust');
    rows = res.rows || [];
  } catch {
    if (generation !== trustGeneration) return;
    body.replaceChildren(el('p', 'workbench-home-muted', t('home.trust.error')));
    renderHeroStatus(null);
    return;
  }
  // Respuestas tardías de una consulta anterior no deben pintar encima de la actual.
  if (generation !== trustGeneration) return;
  const summaries = buildHomeTrustSummaries(rows, Date.now(), await readOrgNamePrefs());
  renderHeroStatus(summaries);
  if (!summaries.length) {
    body.replaceChildren(el('p', 'workbench-home-muted', t('home.trust.empty')));
    return;
  }
  const overall = worstHealth(summaries);
  const summaryLine = el('p', `workbench-home-trust-overall workbench-home-trust-overall--${healthKey(overall)}`);
  summaryLine.appendChild(createIcon(overall === 'operational' ? 'circle-check' : 'alert-triangle', { size: 16 }));
  summaryLine.appendChild(el('span', '', t(`home.trust.health.${healthKey(overall)}`)));
  const grid = el('div', 'workbench-home-trust-grid');
  summaries.forEach((item) => grid.appendChild(trustCard(item)));
  body.replaceChildren(summaryLine, grid);
}

/**
 * Línea de estado de la tarjeta principal: "todas tus orgs OK" o lo más reseñable.
 * Reutiliza el resultado del panel de Trust: no hace ninguna consulta propia.
 * @param {ReturnType<typeof buildHomeTrustSummaries> | null} summaries  null si Trust falló.
 */
function renderHeroStatus(summaries) {
  const node = document.getElementById('workbenchHeroStatus');
  if (!node) return;
  node.replaceChildren();
  const status = summaries === null ? null : buildHeroStatus(summaries);
  if (!status || status.kind === 'empty') { node.hidden = true; return; }
  node.hidden = false;
  const tone = status.kind === 'incident' ? (status.level === 'major' ? 'danger' : 'warning')
    : status.kind === 'maintenance' || status.kind === 'upcoming' ? 'warning' : 'ok';
  node.className = `workbench-hero-status workbench-hero-status--${tone}`;

  const icon = el('span', 'workbench-hero-status-icon');
  icon.appendChild(createIcon(tone === 'ok' ? 'circle-check' : 'alert-triangle', { size: 20 }));
  const extra = status.orgs.length > 2 ? ` +${status.orgs.length - 2}` : '';
  const who = status.orgs.slice(0, 2).join(', ') + extra;
  let title;
  let detail = '';
  if (status.kind === 'ok') {
    title = t('home.hero.allOk');
  } else if (status.kind === 'incident') {
    title = t(status.level === 'major' ? 'home.hero.majorIncident' : 'home.hero.minorIncident');
    detail = who;
  } else if (status.kind === 'maintenance') {
    title = t('home.hero.maintenance');
    detail = who;
  } else {
    title = t('home.hero.upcoming');
    detail = t('home.hero.upcomingDetail', { orgs: who, when: formatTrustDate(status.when, getCurrentLang()) });
  }
  const copy = el('div', 'workbench-hero-status-copy');
  copy.appendChild(el('strong', '', title));
  if (detail) copy.appendChild(el('span', '', detail));

  const link = el('button', 'workbench-hero-status-link');
  link.type = 'button';
  link.appendChild(el('span', '', t('home.hero.details')));
  link.appendChild(createIcon('chevron-right', { size: 16 }));
  link.addEventListener('click', () => focusTrustPanel());
  node.append(icon, copy, link);
}

/** Lleva al panel de estado de abajo. Solo desplaza la vista y mueve el foco; no resalta nada. */
function focusTrustPanel() {
  const panel = document.getElementById('workbenchHomeTrust');
  if (!panel) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  panel.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  const heading = document.getElementById('workbenchHomeTrustTitle');
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}

/* ---------------- checklist ---------------- */

function checklistSection(steps, onDismiss) {
  const section = el('section', 'workbench-marketing-section workbench-home-checklist');
  section.id = 'workbenchHomeChecklist';
  section.setAttribute('aria-labelledby', 'workbenchHomeChecklistTitle');
  const header = el('div', 'workbench-marketing-section-header workbench-home-section-header');
  const title = el('h2', '', t('home.checklist.title'));
  title.id = 'workbenchHomeChecklistTitle';
  header.append(title, el('p', '', t('home.checklist.lead')));
  const dismiss = el('button', 'sfoc-btn sfoc-btn--secondary workbench-home-refresh', t('home.checklist.dismiss'));
  dismiss.type = 'button';
  dismiss.addEventListener('click', onDismiss);
  header.appendChild(dismiss);
  section.appendChild(header);

  const list = el('ol', 'workbench-home-checklist-list');
  const items = [
    ['connectOrg', 'home.checklist.connectOrg', 'home.checklist.connectOrgHint', 'building-factory-2', null],
    ['firstComparison', 'home.checklist.firstComparison', 'home.checklist.firstComparisonHint', 'arrows-diff', 'workbenchMarketingPrimaryCta'],
    ['commandPalette', 'home.checklist.commandPalette', 'home.checklist.commandPaletteHint', 'search', null]
  ];
  for (const [id, titleKey, hintKey, icon, actionId] of items) {
    const done = !!steps[id];
    const item = el('li', `workbench-home-checklist-item${done ? ' is-done' : ''}`);
    const mark = el('span', 'workbench-home-checklist-mark');
    mark.appendChild(createIcon(done ? 'circle-check' : icon, { size: 18 }));
    mark.setAttribute('aria-label', done ? t('home.checklist.done') : '');
    const copy = el('div', 'workbench-home-checklist-copy');
    copy.append(el('strong', '', t(titleKey)), el('span', '', t(hintKey)));
    item.append(mark, copy);
    if (actionId && !done) {
      const go = el('button', 'sfoc-btn sfoc-btn--secondary workbench-home-checklist-go', t('home.checklist.start'));
      go.type = 'button';
      go.addEventListener('click', () => document.getElementById(actionId)?.click());
      item.appendChild(go);
    }
    list.appendChild(item);
  }
  section.appendChild(list);
  return section;
}

/* ---------------- consejos ---------------- */

function tipSection(tip, onNext) {
  const section = el('section', 'workbench-marketing-section workbench-home-tip');
  section.id = 'workbenchHomeTip';
  section.setAttribute('aria-labelledby', 'workbenchHomeTipLabel');
  const icon = el('span', 'workbench-home-tip-icon');
  icon.appendChild(tip.icon ? createIcon(tip.icon, { size: 22 }) : createIcon('info-circle', { size: 22 }));
  const copy = el('div', 'workbench-home-tip-copy');
  const head = el('div', 'workbench-home-tip-head');
  const label = el('span', 'workbench-home-tip-label', t('home.tip.label'));
  label.id = 'workbenchHomeTipLabel';
  head.appendChild(label);
  copy.append(head, el('strong', '', t(tip.titleKey)), el('p', '', t(tip.bodyKey)));
  const next = el('button', 'sfoc-btn sfoc-btn--secondary workbench-home-tip-next', t('home.tip.next'));
  next.type = 'button';
  next.addEventListener('click', onNext);
  section.append(icon, copy, next);
  return section;
}

/**
 * Tarjeta del consejo. "Otro consejo" sustituye solo esta tarjeta: no vuelve a pintar la home
 * ni a consultar Trust.
 */
function createTipSlot(logiAvailable) {
  const slot = el('div', 'workbench-home-tip-slot');
  let timer = null;

  const stop = () => {
    if (timer !== null) window.clearInterval(timer);
    timer = null;
  };
  const start = () => {
    stop();
    timer = window.setInterval(tick, TIP_ROTATION_MS);
  };

  const show = async () => {
    const { tip, tipsShown } = pickHomeTip({
      tipsShown: state.tipsShown,
      toolsOpened: state.toolsOpened,
      logiAvailable
    });
    if (!tip) { slot.replaceChildren(); return; }
    // Si el foco estaba en "Otro consejo", se conserva en el botón nuevo para no perderlo al cambiar de tarjeta.
    const hadFocus = slot.contains(document.activeElement);
    slot.replaceChildren(tipSection(tip, () => { void show(); start(); }));
    if (hadFocus) slot.querySelector('.workbench-home-tip-next')?.focus();
    await saveState({ ...state, tipsShown });
  };

  function tick() {
    // La tarjeta ya no está en la home (se repintó): se detiene el temporizador.
    if (!slot.isConnected) { stop(); return; }
    // No cambia nada que el usuario esté leyendo o usando, ni con la pestaña oculta ni con la home fuera de pantalla.
    if (document.hidden || slot.getClientRects().length === 0) return;
    if (slot.matches(':hover') || slot.contains(document.activeElement)) return;
    void show();
  }

  void show();
  start();
  return slot;
}

/* ---------------- render ---------------- */

/**
 * Pinta el dashboard dentro de `container`. Idempotente: vuelve a pintar sin duplicar secciones.
 * @param {HTMLElement} container
 * @param {{ onOpenTool?: (toolId: string) => void }} [hooks]
 */
export async function renderHomeDashboard(container, hooks = {}) {
  if (!container) return;
  const current = await loadState();
  const savedOrgCount = await readSavedOrgCount();

  const initialized = resolveChecklistEligibility(current, savedOrgCount);
  if (initialized !== current) await saveState(initialized);

  const dashboard = el('div', 'workbench-home-dashboard');
  dashboard.id = 'workbenchHomeDashboard';

  dashboard.appendChild(trustSection());

  const steps = resolveChecklistSteps(
    { hasSavedOrgs: savedOrgCount > 0, comparisonsRun: false, commandPaletteUsed: false },
    state
  );
  // Señal de primeros pasos: solo para usuarios nuevos; si ya tienen orgs, el paso se marca solo.
  if (isChecklistVisible(state)) {
    dashboard.appendChild(checklistSection(steps, async () => {
      const next = { ...state, checklist: { ...state.checklist, dismissed: true } };
      await saveState(next);
      void renderHomeDashboard(container, hooks);
    }));
  }

  container.replaceChildren(dashboard);
  void renderTrust();
}

/**
 * Consejo "Sabías que…": va justo bajo la tarjeta principal. Es independiente del panel de Trust,
 * de modo que cambiar de consejo nunca vuelve a consultar Trust.
 */
export async function renderHomeTip(container) {
  if (!container) return;
  await loadState();
  const logiOn = await isLogiAvailable().catch(() => false);
  container.replaceChildren(createTipSlot(logiOn));
}

/** Marca un paso de la checklist como hecho (llamar desde la acción real del usuario). */
export async function completeChecklistStep(stepId) {
  await loadState();
  const next = markChecklistStepDone(state, stepId);
  if (next !== state) await saveState(next);
}

/** Registra una herramienta abierta para priorizar consejos. */
export async function recordHomeToolOpened(toolId) {
  await loadState();
  const next = markToolOpened(state, toolId);
  if (next !== state) await saveState(next);
}

