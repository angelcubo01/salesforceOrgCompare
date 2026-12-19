import { createIcon, ensureWorkbenchIconSprite } from '../code/workbench/iconRegistry.js';

/**
 * Iconos que no están en el sprite compartido del Workbench. El sprite se genera
 * desde @tabler/icons con `scripts/generate-workbench-icons.mjs` y un test exige
 * que contenga exactamente los iconos registrados, así que aquí se dibujan en
 * línea con el mismo trazo (24×24, 2 px, redondeado) en lugar de editarlo a mano.
 */
const INLINE_ICON_PATHS = Object.freeze({
  // Tabler "cloud"
  cloud: 'M6.657 18c-2.572 0 -4.657 -2.007 -4.657 -4.483c0 -2.475 2.085 -4.482 4.657 -4.482c.393 -1.762 1.794 -3.2 3.675 -3.773c1.88 -.572 3.956 -.193 5.444 1c1.488 1.19 2.162 3.007 1.77 4.769h.99c1.913 0 3.464 1.56 3.464 3.486c0 1.927 -1.551 3.487 -3.465 3.487h-11.878',
  // Tabler "puzzle"
  puzzle: 'M4 7h3a1 1 0 0 0 1 -1v-1a2 2 0 0 1 4 0v1a1 1 0 0 0 1 1h3a1 1 0 0 1 1 1v3a1 1 0 0 0 1 1h1a2 2 0 0 1 0 4h-1a1 1 0 0 0 -1 1v3a1 1 0 0 1 -1 1h-3a1 1 0 0 1 -1 -1v-1a2 2 0 0 0 -4 0v1a1 1 0 0 1 -1 1h-3a1 1 0 0 1 -1 -1v-3a1 1 0 0 1 1 -1h1a2 2 0 0 0 0 -4h-1a1 1 0 0 1 -1 -1v-3a1 1 0 0 1 1 -1'
});

function createInlineIcon(name, size, className) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('sfoc-icon', ...className.split(/\s+/).filter(Boolean));
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', INLINE_ICON_PATHS[name]);
  svg.appendChild(path);
  return svg;
}

/**
 * Pinta los iconos que la página de Ajustes declara con `data-settings-icon`.
 * El icono va antes del texto y nunca dentro de un nodo con `data-i18n`:
 * `applyStaticTranslations` sustituye su `textContent` y lo borraría.
 * Es idempotente para poder llamarlo de nuevo tras re-renderizar.
 * @param {ParentNode} [root]
 */
export function mountSettingsIcons(root = document) {
  for (const host of root.querySelectorAll('[data-settings-icon]')) {
    if (host.querySelector(':scope > .sfoc-icon.settings-icon')) continue;
    const name = host.getAttribute('data-settings-icon');
    if (!name) continue;
    const size = host.matches('.settings-logi-hero-icon') ? 24 : host.matches('.settings-tab, .settings-card-title, .settings-advanced-summary, .popup-help-icon') ? 20 : 16;
    host.prepend(name in INLINE_ICON_PATHS
      ? createInlineIcon(name, size, 'settings-icon')
      : createIcon(name, { size, className: 'settings-icon' }));
  }
  void ensureWorkbenchIconSprite();
}

/** Icono por proveedor de Logi; los nombres existen en el sprite compartido. */
export const LOGI_PROVIDER_ICONS = Object.freeze({
  free: 'logi',
  openai: 'api',
  anthropic: 'brackets-contain',
  gemini: 'chart-dots-3',
  openrouter: 'arrows-diff',
  'openai-compatible': 'terminal-2'
});
