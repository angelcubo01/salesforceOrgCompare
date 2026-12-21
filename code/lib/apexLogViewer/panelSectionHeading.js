import { escapeHtml } from '../../../shared/htmlEscape.js';
import { openTabHelpForTab } from './tabHelpModal.js';
import { APEX_LOG_TAB_ICONS, APEX_LOG_SUBTAB_ICONS } from './tabIcons.js';

/** @typedef {import('./tabs.js').ApexLogTabId} ApexLogTabId */

const HELP_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg>`;

const EMPTY_SVG = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>`;

/**
 * Standard empty state: a solid card (icon in a circle + text) that the dotted surface of .apex-log-empty frames.
 * @param {string} text already translated, escaped here
 */
export function emptyCardHtml(text) {
  return `<span class="apex-log-empty-card"><span class="apex-log-empty-icon" aria-hidden="true">${EMPTY_SVG}</span><span class="apex-log-empty-text">${escapeHtml(text)}</span></span>`;
}

/**
 * @param {ApexLogTabId} tabId
 * @param {string} title
 * @param {(key: string) => string} [t]
 */
export function panelSectionHeading(tabId, title, t) {
  const iconSvg = APEX_LOG_SUBTAB_ICONS[tabId] || APEX_LOG_TAB_ICONS[tabId] || '';
  const icon = iconSvg ? `<span class="apex-log-panel-heading-icon" aria-hidden="true">${iconSvg}</span>` : '';
  return `<header class="apex-log-panel-heading">
    ${icon}
    <span class="apex-log-panel-heading-label">${escapeHtml(title)}</span>
  </header>`;
}

/**
 * @param {HTMLElement} root
 * @param {(key: string) => string} t
 */
export function wirePanelHelpButtons(root, t) {
  if (!root) return;
  root.querySelectorAll('[data-tab-help]:not([data-help-wired])').forEach((btn) => {
    btn.dataset.helpWired = '1';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const tabId = btn.getAttribute('data-tab-help');
      if (tabId) openTabHelpForTab(t, tabId);
    });
  });
}

/**
 * @param {HTMLElement | null} panel
 * @param {ApexLogTabId} tabId
 * @param {string} title
 * @param {(key: string) => string} [t]
 */
export function ensurePanelSectionHeading(panel, tabId, title, t) {
  if (!panel || panel.querySelector('.apex-log-panel-heading')) return;
  const heading = document.createElement('div');
  heading.innerHTML = panelSectionHeading(tabId, title, t);
  const el = heading.firstElementChild;
  if (el) panel.insertBefore(el, panel.firstChild);
  if (t) wirePanelHelpButtons(panel);
}
