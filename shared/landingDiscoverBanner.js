import { formatShortcut, isMacPlatform } from './platformShortcuts.js';

/**
 * Texto del banner de descubrimiento en la pantalla de inicio (Quick Open).
 */

export const LANDING_DISCOVER_SHORTCUT_WIN = 'Ctrl+K';
export const LANDING_DISCOVER_SHORTCUT_MAC = '⌘ + K';
export const LANDING_ENVIRONMENT_PRIMARY_SHORTCUT = 'Alt+1';
export const LANDING_ENVIRONMENT_SECONDARY_SHORTCUT = 'Alt+2';

/**
 * @param {(key: string, params?: Record<string, string>) => string} t
 */
export function defaultLandingDiscoverBannerText(t) {
  return t('code.landingDiscoverBanner');
}

/**
 * Atajo de búsqueda para la plataforma actual (Ctrl+K o ⌘K, nunca ambos).
 * @param {(key: string, params?: Record<string, string>) => string} _t
 * @param {boolean} [mac]
 */
export function buildStructuredDiscoverBannerShortcutsHtml(_t, mac = isMacPlatform()) {
  const shortcut = mac ? LANDING_DISCOVER_SHORTCUT_MAC : LANDING_DISCOVER_SHORTCUT_WIN;
  return `<span class="app-landing-discover-shortcut-group"><kbd>${shortcut}</kbd></span>`;
}

/** Una sola línea: texto + atajos (i18n). */
export function buildDiscoverBannerLineHtml(t, mac = isMacPlatform()) {
  const lead = defaultLandingDiscoverBannerText(t);
  const shortcuts = buildStructuredDiscoverBannerShortcutsHtml(t, mac);
  const environmentLead = t('code.landingEnvironmentShortcut');
  const primary = t('code.landingEnvironmentPrimary');
  const secondary = t('code.landingEnvironmentSecondary');
  const picklist = t('code.landingPicklistShortcut');
  return (
    `<span class="app-landing-discover-lead">${lead}</span>` +
    `<span class="app-landing-discover-shortcuts">${shortcuts}</span>` +
    `<span class="app-landing-discover-shortcut-sep" aria-hidden="true">·</span>` +
    `<span class="app-landing-discover-lead">${environmentLead}</span>` +
    `<span class="app-landing-discover-shortcut-group"><kbd>${formatShortcut(LANDING_ENVIRONMENT_PRIMARY_SHORTCUT, mac)}</kbd><span class="app-landing-discover-shortcut-label">${primary}</span></span>` +
    `<span class="app-landing-discover-shortcut-group"><kbd>${formatShortcut(LANDING_ENVIRONMENT_SECONDARY_SHORTCUT, mac)}</kbd><span class="app-landing-discover-shortcut-label">${secondary}</span></span>` +
    `<span class="app-landing-discover-shortcut-label">${picklist}</span>`
  );
}
