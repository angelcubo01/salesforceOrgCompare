/**
 * Lógica pura de la home dashboard: checklist de primeros pasos, consejo "Sabías que…"
 * Sin DOM ni chrome.*, testeable en Node.
 */

import { ALL_ONBOARDING_TOOLS } from './helpToolIds.js';

export const HOME_CHECKLIST_STEP_IDS = Object.freeze(['connectOrg', 'firstComparison', 'commandPalette']);

/** Clave de storage donde se guarda el progreso de la home (independiente del onboarding de herramientas). */
export const HOME_DASHBOARD_KEY = 'sfocHomeDashboard';

/**
 * @typedef {{ checklist: { eligible: boolean | null, dismissed: boolean, completed: Record<string, boolean> }, tipsShown: string[], toolsOpened: string[] }} HomeDashboardState
 */

/** @returns {HomeDashboardState} */
export function emptyHomeDashboardState() {
  return { checklist: { eligible: null, dismissed: false, completed: {} }, tipsShown: [], toolsOpened: [] };
}

/**
 * Normaliza lo guardado. Cualquier valor raro vuelve al estado vacío.
 * @param {unknown} raw
 * @returns {HomeDashboardState}
 */
export function normalizeHomeDashboardState(raw) {
  const base = emptyHomeDashboardState();
  if (!raw || typeof raw !== 'object') return base;
  const value = /** @type {Record<string, unknown>} */ (raw);
  const checklistRaw = value.checklist && typeof value.checklist === 'object' ? /** @type {Record<string, unknown>} */ (value.checklist) : {};
  const completed = {};
  const completedRaw = checklistRaw.completed && typeof checklistRaw.completed === 'object' ? /** @type {Record<string, unknown>} */ (checklistRaw.completed) : {};
  for (const id of HOME_CHECKLIST_STEP_IDS) if (completedRaw[id] === true) completed[id] = true;
  const tipsShown = Array.isArray(value.tipsShown)
    ? [...new Set(value.tipsShown.filter((id) => typeof id === 'string' && TIP_IDS.includes(id)))]
    : [];
  const toolsOpened = Array.isArray(value.toolsOpened)
    ? [...new Set(value.toolsOpened.filter((id) => typeof id === 'string' && ALL_ONBOARDING_TOOLS.includes(id)))]
    : [];
  return {
    checklist: { eligible: typeof checklistRaw.eligible === 'boolean' ? checklistRaw.eligible : null, dismissed: checklistRaw.dismissed === true, completed },
    tipsShown,
    toolsOpened
  };
}

/**
 * Registra una herramienta abierta (para priorizar consejos de herramientas nunca usadas).
 * @param {HomeDashboardState} state
 * @param {string} toolId
 */
export function markToolOpened(state, toolId) {
  if (!ALL_ONBOARDING_TOOLS.includes(toolId) || state.toolsOpened.includes(toolId)) return state;
  return { ...state, toolsOpened: [...state.toolsOpened, toolId] };
}

/**
 * Decide una sola vez si la checklist aplica: solo a usuarios nuevos (sin orgs guardadas en la primera carga).
 * Quien ya usaba la extensión no la ve nunca; quien empieza de cero la conserva hasta completarla.
 * @param {HomeDashboardState} state
 * @param {number} savedOrgCount
 */
export function resolveChecklistEligibility(state, savedOrgCount) {
  if (state.checklist.eligible !== null) return state;
  return { ...state, checklist: { ...state.checklist, eligible: savedOrgCount === 0 } };
}

/**
 * La checklist se oculta cuando todos los pasos están completados, el usuario la descartó
 * o no es un usuario nuevo.
 * @param {HomeDashboardState} state
 */
export function isChecklistVisible(state) {
  if (state.checklist.eligible !== true) return false;
  if (state.checklist.dismissed) return false;
  return HOME_CHECKLIST_STEP_IDS.some((id) => !state.checklist.completed[id]);
}

/**
 * Marca un paso como completado sin perder los demás.
 * @param {HomeDashboardState} state
 * @param {string} stepId
 */
export function markChecklistStepDone(state, stepId) {
  if (!HOME_CHECKLIST_STEP_IDS.includes(stepId) || state.checklist.completed[stepId]) return state;
  return { ...state, checklist: { ...state.checklist, completed: { ...state.checklist.completed, [stepId]: true } } };
}

/**
 * Estado de cada paso para pintarlo. `hasSavedOrgs` y `comparisonsRun` vienen de datos ya existentes.
 * @param {{ hasSavedOrgs: boolean, comparisonsRun: boolean, commandPaletteUsed: boolean }} signals
 * @param {HomeDashboardState} state
 */
export function resolveChecklistSteps(signals, state) {
  return {
    connectOrg: !!signals.hasSavedOrgs || !!state.checklist.completed.connectOrg,
    firstComparison: !!signals.comparisonsRun || !!state.checklist.completed.firstComparison,
    commandPalette: !!signals.commandPaletteUsed || !!state.checklist.completed.commandPalette
  };
}

/** Consejos rotativos. `tool` es la herramienta que se sugiere si el usuario nunca la abrió. */
export const HOME_TIPS = Object.freeze([
  Object.freeze({ id: 'tip.commandPalette', icon: 'search', titleKey: 'home.tip.commandPalette.title', bodyKey: 'home.tip.commandPalette.body', tool: null, shortcut: 'Ctrl+K' }),
  Object.freeze({ id: 'tip.environmentShortcuts', icon: 'building-factory-2', titleKey: 'home.tip.environmentShortcuts.title', bodyKey: 'home.tip.environmentShortcuts.body', tool: null, shortcut: 'Alt+1' }),
  Object.freeze({ id: 'tip.setupPalette', icon: 'command', titleKey: 'home.tip.setupPalette.title', bodyKey: 'home.tip.setupPalette.body', tool: null, shortcut: null }),
  Object.freeze({ id: 'tip.logi', icon: 'logi', titleKey: 'home.tip.logi.title', bodyKey: 'home.tip.logi.body', tool: null, shortcut: 'Ctrl+Shift+L', requiresLogi: true }),
  Object.freeze({ id: 'tip.runShortcut', icon: 'player-play', titleKey: 'home.tip.runShortcut.title', bodyKey: 'home.tip.runShortcut.body', tool: null, shortcut: 'Ctrl+Enter' }),
  Object.freeze({ id: 'tip.saveApex', icon: 'device-floppy', titleKey: 'home.tip.saveApex.title', bodyKey: 'home.tip.saveApex.body', tool: null, shortcut: 'Ctrl+S' }),
  Object.freeze({ id: 'tip.exportDiff', icon: 'file-export', titleKey: 'home.tip.exportDiff.title', bodyKey: 'home.tip.exportDiff.body', tool: null, shortcut: null }),
  Object.freeze({ id: 'tip.favorites', icon: 'star', titleKey: 'home.tip.favorites.title', bodyKey: 'home.tip.favorites.body', tool: null, shortcut: null }),
  Object.freeze({ id: 'tip.theme', icon: 'sun', titleKey: 'home.tip.theme.title', bodyKey: 'home.tip.theme.body', tool: null, shortcut: null }),
  Object.freeze({ id: 'tip.dependencyExplorer', icon: 'hierarchy-3', titleKey: 'home.tip.dependencyExplorer.title', bodyKey: 'home.tip.dependencyExplorer.body', tool: 'DependencyExplorer', shortcut: null }),
  Object.freeze({ id: 'tip.fieldHistory', icon: 'timeline-event', titleKey: 'home.tip.fieldHistory.title', bodyKey: 'home.tip.fieldHistory.body', tool: 'FieldHistory', shortcut: null }),
  Object.freeze({ id: 'tip.orgLimits', icon: 'gauge', titleKey: 'home.tip.orgLimits.title', bodyKey: 'home.tip.orgLimits.body', tool: 'OrgLimits', shortcut: null }),
  Object.freeze({ id: 'tip.deployStatus', icon: 'rocket', titleKey: 'home.tip.deployStatus.title', bodyKey: 'home.tip.deployStatus.body', tool: 'DeployStatus', shortcut: null }),
  Object.freeze({ id: 'tip.eventMonitor', icon: 'activity', titleKey: 'home.tip.eventMonitor.title', bodyKey: 'home.tip.eventMonitor.body', tool: 'EventMonitor', shortcut: null }),
  Object.freeze({ id: 'tip.packageXml', icon: 'file-code-2', titleKey: 'home.tip.packageXml.title', bodyKey: 'home.tip.packageXml.body', tool: 'GeneratePackageXml', shortcut: null }),
  Object.freeze({ id: 'tip.flowAnalyzer', icon: 'hierarchy-3', titleKey: 'home.tip.flowAnalyzer.title', bodyKey: 'home.tip.flowAnalyzer.body', tool: 'FlowAnalyzer', shortcut: null }),
  Object.freeze({ id: 'tip.recordCompare', icon: 'table-options', titleKey: 'home.tip.recordCompare.title', bodyKey: 'home.tip.recordCompare.body', tool: 'RecordCompare', shortcut: null }),
]);

const TIP_IDS = HOME_TIPS.map((tip) => tip.id);

/**
 * Elige un consejo por visita. Prioriza los que sugieren herramientas que el usuario nunca abrió.
 * Nunca repite un consejo mientras queden otros sin ver; cuando se agotan, empieza de nuevo.
 *
 * @param {{ tipsShown: string[], toolsOpened: string[], logiAvailable: boolean }} input
 * @returns {{ tip: typeof HOME_TIPS[number] | null, tipsShown: string[] }}
 */
export function pickHomeTip({ tipsShown, toolsOpened, logiAvailable }) {
  const opened = new Set(Array.isArray(toolsOpened) ? toolsOpened : []);
  const eligible = HOME_TIPS.filter((tip) => !tip.requiresLogi || logiAvailable);
  const unseen = eligible.filter((tip) => !tipsShown.includes(tip.id));
  const pool = unseen.length ? unseen : eligible;
  if (!pool.length) return { tip: null, tipsShown: tipsShown || [] };

  // Consejos que sugieren una herramienta no abierta van primero; el resto después.
  const neverOpened = pool.filter((tip) => !tip.tool || !opened.has(tip.tool));
  const candidates = neverOpened.length ? neverOpened : pool;
  const tip = candidates[0];
  const nextShown = unseen.length ? [...tipsShown, tip.id] : [tip.id];
  return { tip, tipsShown: nextShown };
}
