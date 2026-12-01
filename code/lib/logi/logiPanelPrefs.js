/**
 * Persisted UI preferences of the Logi chat panel (shell concerns, not chat state):
 * dock/float layout + width, privacy-notice acknowledgement, quick-actions collapsed.
 * Storage access is guarded so the helpers also run in Node tests.
 */

export const QUICK_ACTIONS_COLLAPSED_KEY = 'sfocLogiQuickActionsCollapsed';
export const LOGI_PANEL_LAYOUT_KEY = 'sfocLogiPanelLayout';
export const LOGI_PRIVACY_ACK_KEY = 'sfocLogiPrivacyAck';

export const LOGI_PANEL_WIDTH_DEFAULT = 480;
export const LOGI_PANEL_WIDTH_MIN = 360;
export const LOGI_PANEL_WIDTH_MAX = 1400;

/**
 * @typedef {{ mode: 'docked' | 'float', width: number }} PanelLayout
 */

/**
 * @param {number} width
 * @returns {number}
 */
export function clampPanelWidth(width) {
  const n = Number(width);
  if (!Number.isFinite(n)) return LOGI_PANEL_WIDTH_DEFAULT;
  return Math.min(LOGI_PANEL_WIDTH_MAX, Math.max(LOGI_PANEL_WIDTH_MIN, Math.round(n)));
}

/**
 * @param {unknown} raw stored value
 * @returns {PanelLayout | null} null when the stored value is not a layout
 */
export function normalizePanelLayout(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const o = /** @type {Record<string, unknown>} */ (raw);
  return {
    mode: o.mode === 'float' ? 'float' : 'docked',
    width: clampPanelWidth(Number(o.width) || LOGI_PANEL_WIDTH_DEFAULT)
  };
}

function storage() {
  return typeof chrome !== 'undefined' && chrome.storage?.local ? chrome.storage.local : null;
}

/** @returns {Promise<PanelLayout | null>} */
export async function readPanelLayout() {
  try {
    const area = storage();
    if (!area) return null;
    const bag = await area.get(LOGI_PANEL_LAYOUT_KEY);
    return normalizePanelLayout(bag[LOGI_PANEL_LAYOUT_KEY]);
  } catch {
    return null;
  }
}

/** @param {PanelLayout} layout */
export async function writePanelLayout(layout) {
  try {
    await storage()?.set({ [LOGI_PANEL_LAYOUT_KEY]: { ...layout } });
  } catch {
    /* ignore */
  }
}

/** @returns {Promise<boolean>} */
export async function readPrivacyAck() {
  try {
    const area = storage();
    if (!area) return false;
    const bag = await area.get(LOGI_PRIVACY_ACK_KEY);
    return bag[LOGI_PRIVACY_ACK_KEY] === true;
  } catch {
    return false;
  }
}

/** @param {boolean} acked */
export async function writePrivacyAck(acked) {
  try {
    await storage()?.set({ [LOGI_PRIVACY_ACK_KEY]: Boolean(acked) });
  } catch {
    /* ignore */
  }
}

/** @returns {boolean} */
export function readQuickActionsCollapsed() {
  try {
    return localStorage.getItem(QUICK_ACTIONS_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

/** @param {boolean} collapsed */
export function writeQuickActionsCollapsed(collapsed) {
  try {
    localStorage.setItem(QUICK_ACTIONS_COLLAPSED_KEY, collapsed ? '1' : '0');
  } catch {
    /* ignore */
  }
}
