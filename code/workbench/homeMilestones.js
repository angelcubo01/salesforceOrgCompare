/**
 * Hitos de la checklist de la home. Módulo mínimo y sin dependencias de UI para poder
 * llamarlo desde el puente con el service worker y desde Quick Open sin ciclos de importación.
 */
import { HOME_DASHBOARD_KEY, normalizeHomeDashboardState, markChecklistStepDone } from '../../shared/homeDashboard.js';

/**
 * @param {'connectOrg' | 'firstComparison' | 'commandPalette'} stepId
 */
export async function recordHomeMilestone(stepId) {
  try {
    const stored = await chrome.storage.local.get(HOME_DASHBOARD_KEY);
    const state = normalizeHomeDashboardState(stored[HOME_DASHBOARD_KEY]);
    const next = markChecklistStepDone(state, stepId);
    if (next !== state) await chrome.storage.local.set({ [HOME_DASHBOARD_KEY]: next });
  } catch {
    /* el progreso de la home es opcional */
  }
}
