import { APEX_LOG_TAB_ICONS, APEX_LOG_SUBTAB_ICONS } from './tabIcons.js';
import { pairValidationResults } from './validationsView.js';

/** @typedef {'summary'|'errors'|'timeline'|'text'|'database'|'analysis'|'network'|'platform'|'comparison'} ApexLogTabId */



/** @type {readonly { id: ApexLogTabId, i18n: string, tooltipKey: string }[]} */

export const APEX_LOG_TABS = [

  { id: 'summary', i18n: 'apexLogViewer.tab.summary', tooltipKey: 'apexLogViewer.tooltip.summary' },

  { id: 'comparison', i18n: 'apexLogViewer.tab.comparison', tooltipKey: 'apexLogViewer.tab.comparison' },

  { id: 'errors', i18n: 'apexLogViewer.tab.errors', tooltipKey: 'apexLogViewer.tooltip.errors' },

  { id: 'timeline', i18n: 'apexLogViewer.tab.timeline', tooltipKey: 'apexLogViewer.tooltip.timeline' },

  { id: 'database', i18n: 'apexLogViewer.tab.database', tooltipKey: 'apexLogViewer.tooltip.database' },

  { id: 'analysis', i18n: 'apexLogViewer.tab.analysis', tooltipKey: 'apexLogViewer.tooltip.analysis' },

  { id: 'network', i18n: 'apexLogViewer.tab.network', tooltipKey: 'apexLogViewer.tooltip.network' },

  { id: 'text', i18n: 'apexLogViewer.tab.text', tooltipKey: 'apexLogViewer.tooltip.text' },

  { id: 'platform', i18n: 'apexLogViewer.tab.platform', tooltipKey: 'apexLogViewer.tooltip.platform' }

];



/** Grupos ordenados por prioridad de uso. */

export const APEX_LOG_TAB_GROUPS = [

  // 1) ¿Qué pasó? Resumen, comparación y errores.
  { labelKey: 'apexLogViewer.tabGroup.overview', tabs: ['summary', 'comparison', 'errors'] },

  // 2) ¿Cómo se ejecutó? Orden temporal, árbol de llamadas y texto original.
  { labelKey: 'apexLogViewer.tabGroup.navigation', tabs: ['timeline', 'analysis', 'text'] },

  // 3) ¿Qué datos y servicios tocó? Base de datos, red/debug y automatizaciones.
  { labelKey: 'apexLogViewer.tabGroup.data', tabs: ['database', 'network', 'platform'] }

];



const DEFAULT_TAB = 'summary';

/** Sections that live inside a tab. They are chosen from a hover menu instead of a second row of buttons. */
export const APEX_LOG_SUBTABS = {
  analysis: ['tree', 'profiling', 'aggregated'],
  database: ['soql', 'dml', 'limits'],
  network: ['callouts', 'debug', 'customLogs'],
  platform: ['validations', 'workflow']
};

const SUBTAB_LABEL_KEYS = {
  tree: 'apexLogViewer.analysis.tree',
  aggregated: 'apexLogViewer.analysis.aggregated'
};

const CARET_SVG = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const HELP_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg>';

let menuEl = null;
let menuOwner = null;
let closeTimer = 0;

function closeSubTabMenu() {
  window.clearTimeout(closeTimer);
  if (menuEl) menuEl.hidden = true;
  if (menuOwner) menuOwner.setAttribute('aria-expanded', 'false');
  menuOwner = null;
}

function scheduleCloseSubTabMenu() {
  window.clearTimeout(closeTimer);
  closeTimer = window.setTimeout(closeSubTabMenu, 140);
}

/** Sub-section currently shown in a tab (read from its hidden segment row; the first one before the tab is rendered). */
function activeSubTab(tabId, ids) {
  const active = document.querySelector(`#apexLogPanel-${tabId} .apex-log-segment-btn.is-active`);
  return active?.dataset?.mode || ids[0];
}

function ensureSubTabMenu() {
  if (menuEl) return menuEl;
  menuEl = document.createElement('div');
  menuEl.className = 'apex-log-tab-menu';
  menuEl.setAttribute('role', 'menu');
  menuEl.hidden = true;
  menuEl.addEventListener('mouseenter', () => window.clearTimeout(closeTimer));
  menuEl.addEventListener('mouseleave', scheduleCloseSubTabMenu);
  menuEl.addEventListener('keydown', (event) => {
    const items = [...menuEl.querySelectorAll('.apex-log-tab-menu-item')];
    const index = items.indexOf(document.activeElement);
    if (event.key === 'ArrowDown') { event.preventDefault(); items[(index + 1) % items.length]?.focus(); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); items[(index - 1 + items.length) % items.length]?.focus(); }
    else if (event.key === 'Escape' || event.key === 'Tab') { const owner = menuOwner; closeSubTabMenu(); if (event.key === 'Escape') owner?.focus(); }
  });
  document.body.appendChild(menuEl);
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeSubTabMenu(); });
  window.addEventListener('resize', closeSubTabMenu);
  return menuEl;
}

/**
 * Opens the menu under a tab button. Choosing an entry opens the tab and then its section.
 * @param {HTMLElement} btn
 * @param {string} tabId
 * @param {{ t: (key: string) => string, onSelect: (id: ApexLogTabId) => void, isAvailable: (tabId: string, subId: string) => boolean, focusFirst?: boolean }} ctx
 */
function openSubTabMenu(btn, tabId, ctx) {
  const ids = (APEX_LOG_SUBTABS[tabId] || []).filter((id) => ctx.isAvailable(tabId, id));
  if (!ids.length) return;
  window.clearTimeout(closeTimer);
  if (menuOwner && menuOwner !== btn) menuOwner.setAttribute('aria-expanded', 'false');
  const menu = ensureSubTabMenu();
  const current = tabId === document.querySelector('.apex-log-tab.is-active')?.dataset.tab ? activeSubTab(tabId, ids) : '';
  menu.replaceChildren(
    ...ids.map((id) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'apex-log-tab-menu-item' + (id === current ? ' is-active' : '');
      item.setAttribute('role', 'menuitem');
      item.dataset.sub = id;
      const icon = document.createElement('span');
      icon.className = 'apex-log-tab-menu-icon';
      icon.innerHTML = APEX_LOG_SUBTAB_ICONS[id] || '';
      const label = document.createElement('span');
      label.textContent = ctx.t(SUBTAB_LABEL_KEYS[id] || `apexLogViewer.tab.${id}`);
      item.append(icon, label);
      item.addEventListener('click', () => {
        closeSubTabMenu();
        ctx.onSelect(tabId);
        document.querySelector(`#apexLogPanel-${tabId} .apex-log-segment-btn[data-mode="${id}"]`)?.click();
      });
      return item;
    })
  );
  menu.hidden = false;
  const rect = btn.getBoundingClientRect();
  menu.style.top = `${Math.round(rect.bottom + 2)}px`;
  menu.style.left = `${Math.round(Math.min(rect.left, window.innerWidth - menu.offsetWidth - 8))}px`;
  menu.style.minWidth = `${Math.round(Math.max(rect.width, 180))}px`;
  menuOwner = btn;
  btn.setAttribute('aria-expanded', 'true');
  if (ctx.focusFirst) menu.querySelector('.apex-log-tab-menu-item')?.focus();
}



/**

 * @param {HTMLElement} navEl

 * @param {(id: ApexLogTabId) => string} labelFn

 * @param {(id: ApexLogTabId) => void} onSelect

 * @param {(key: string) => string} t

 */

export function mountApexLogTabs(navEl, labelFn, onSelect, t, opts = {}) {
  const menuCtx = { t, onSelect, isAvailable: opts.isSubTabAvailable || (() => true) };

  if (!navEl) return;

  navEl.replaceChildren();

  navEl.className = 'apex-log-tabs';



  const inner = document.createElement('div');

  inner.className = 'apex-log-tabs-scroll';
  inner.setAttribute('role', 'tablist');
  const listLabel = navEl.getAttribute('aria-label');
  if (listLabel) inner.setAttribute('aria-label', listLabel);



  for (let gi = 0; gi < APEX_LOG_TAB_GROUPS.length; gi++) {

    const group = APEX_LOG_TAB_GROUPS[gi];

    if (gi > 0) {

      const sep = document.createElement('span');

      sep.className = 'apex-log-tab-sep';

      sep.setAttribute('aria-hidden', 'true');

      inner.appendChild(sep);

    }



    const groupEl = document.createElement('div');

    groupEl.className = 'apex-log-tab-group';

    groupEl.setAttribute('role', 'presentation');



    for (const tabId of group.tabs) {

      const tab = APEX_LOG_TABS.find((x) => x.id === tabId);

      if (!tab) continue;



      const btn = document.createElement('button');

      btn.type = 'button';

      btn.className = 'apex-log-tab';

      btn.dataset.tab = tab.id;

      btn.id = `apexLogTab-${tab.id}`;

      btn.setAttribute('role', 'tab');

      btn.setAttribute('aria-selected', tab.id === DEFAULT_TAB ? 'true' : 'false');

      btn.setAttribute('aria-controls', `apexLogPanel-${tab.id}`);

      btn.tabIndex = tab.id === DEFAULT_TAB ? 0 : -1;

      btn.title = t(tab.tooltipKey);
      if (tab.id === 'comparison') btn.hidden = true;



      const icon = document.createElement('span');

      icon.className = 'apex-log-tab-icon';

      icon.innerHTML = APEX_LOG_TAB_ICONS[tab.id] || '';



      const label = document.createElement('span');

      label.className = 'apex-log-tab-label';

      label.textContent = labelFn(tab.id);



      btn.append(icon, label);
      if (APEX_LOG_SUBTABS[tab.id]) {
        const caret = document.createElement('span');
        caret.className = 'apex-log-tab-caret';
        caret.setAttribute('aria-hidden', 'true');
        caret.innerHTML = CARET_SVG;
        btn.append(caret);
        btn.setAttribute('aria-haspopup', 'menu');
        btn.setAttribute('aria-expanded', 'false');
        btn.addEventListener('mouseenter', () => openSubTabMenu(btn, tab.id, menuCtx));
        btn.addEventListener('mouseleave', scheduleCloseSubTabMenu);
      } else {
        btn.addEventListener('mouseenter', closeSubTabMenu);
      }

      btn.addEventListener('click', () => onSelect(tab.id));

      btn.addEventListener('keydown', (event) => {
        const tabs = [...navEl.querySelectorAll('.apex-log-tab')];
        const index = tabs.indexOf(btn);
        if (index < 0) return;
        if (event.key === 'ArrowDown' && APEX_LOG_SUBTABS[tab.id]) {
          event.preventDefault();
          openSubTabMenu(btn, tab.id, { ...menuCtx, focusFirst: true });
          return;
        }
        let nextIndex = -1;
        if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
        else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
        else if (event.key === 'Home') nextIndex = 0;
        else if (event.key === 'End') nextIndex = tabs.length - 1;
        if (nextIndex < 0) return;
        event.preventDefault();
        tabs[nextIndex].focus();
        onSelect(tabs[nextIndex].dataset.tab);
      });

      groupEl.appendChild(btn);

    }

    inner.appendChild(groupEl);

  }



  navEl.appendChild(inner);

  // Help for the open tab: it lives at the end of the tab bar, not repeated in every section header.
  if (typeof opts.onHelp === 'function') {
    const help = document.createElement('button');
    help.type = 'button';
    help.className = 'apex-log-tabs-help';
    const helpLabel = t('apexLogViewer.help.panelButton');
    help.title = helpLabel;
    help.setAttribute('aria-label', helpLabel);
    help.innerHTML = HELP_SVG;
    help.addEventListener('click', () => {
      const active = document.querySelector('.apex-log-tab.is-active')?.dataset.tab || DEFAULT_TAB;
      opts.onHelp(active);
    });
    navEl.appendChild(help);
  }

}



/**

 * @param {ApexLogTabId} activeId

 */

export function setActiveApexLogTab(activeId) {

  document.querySelectorAll('.apex-log-tab').forEach((el) => {

    const on = el.dataset.tab === activeId;

    el.classList.toggle('is-active', on);

    el.setAttribute('aria-selected', on ? 'true' : 'false');

    el.tabIndex = on ? 0 : -1;

  });

  document.querySelectorAll('.apex-log-panel').forEach((el) => {

    const on = el.dataset.panel === activeId;

    el.classList.toggle('is-active', on);

    el.toggleAttribute('hidden', !on);

    if (on) el.setAttribute('aria-labelledby', `apexLogTab-${activeId}`);

  });

}

export function setComparisonTabVisible(visible) {
  const tab = document.getElementById('apexLogTab-comparison');
  if (tab) tab.hidden = !visible;
}

/** Indicadores discretos para dirigir el diagnóstico sin sobrecargar las pestañas. */
export function updateApexLogTabBadges(parsed) {
  const counts = {
    errors: (parsed?.issues || []).filter((item) => item.type === 'error').length,
    database: (parsed?.soql || []).length + (parsed?.dml || []).length,
    network: (parsed?.callouts || []).length + (parsed?.userDebug || []).length,
    // Reglas evaluadas (regla + resultado = 1), no líneas del log: igual que muestra la tabla.
    platform: pairValidationResults(parsed?.validations || []).length + (parsed?.workflows || []).length
  };
  for (const [tabId, count] of Object.entries(counts)) {
    const tab = document.getElementById(`apexLogTab-${tabId}`);
    if (!tab) continue;
    tab.querySelector('.apex-log-tab-badge')?.remove();
    const label = tab.querySelector('.apex-log-tab-label')?.textContent || tabId;
    tab.setAttribute('aria-label', count ? `${label}: ${count}` : label);
    if (!count) continue;
    const badge = document.createElement('span');
    badge.className = `apex-log-tab-badge${tabId === 'errors' ? ' apex-log-tab-badge--danger' : ''}`;
    // Formato compacto (1,2k) para no tapar la etiqueta; el número exacto queda en aria-label.
    badge.textContent = count >= 10000 ? `${Math.floor(count / 1000)}k` : count >= 1000 ? `${(count / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(count);
    badge.setAttribute('aria-hidden', 'true');
    tab.appendChild(badge);
  }
}


