import { isPermissionResourceApiName } from '../../../shared/permissionsDiffCore.js';
import {
  OBJECT_PERMISSION_ANALYSIS_INTEGRATION as integrationId,
  OBJECT_PERMISSION_ANALYSIS_MESSAGE,
  parseObjectPermissionSetupPage
} from '../../lib/objectPermissionAnalysis.js';
import { sfInjectT } from '../../lib/strings.js';
import { sfInjectSend } from '../bridge.js';
import { queryAllDeep } from '../domUtils.js';
import { mountDebouncedDomObserver } from './observer.js';

const ACTION_SELECTOR = 'button, input[type="button"], input[type="submit"], lightning-button, lightning-menu-item, a, [role="button"], [role="menuitem"]';
const ROW_SELECTOR = 'tr, [role="row"]';
const MENU_SELECTOR = '[role="menu"], .slds-dropdown__list, .uiMenuList';
const MENU_LIST_SELECTOR = 'ul, ol';
const EDIT_LABELS = new Set(['edit', 'editar', 'modifier']);
const DETAILS_LABELS = new Set(['details', 'detalles', 'détails']);
const FIELD_NAME_LABELS = new Set([
  'field name', 'nombre del campo', 'nombre de campo', 'nom du champ', 'nom de champ',
  'api name', 'nombre de api', 'nombre de la api', 'nom d’api', "nom d'api", 'nom api'
]);
const ERROR_KEYS = {
  NO_SID: 'noSession',
  TAB_CHANGED: 'pageChanged',
  ORG_NOT_SAVED: 'orgNotSaved',
  RESOURCE_NOT_FOUND: 'resourceNotFound'
};
const objectRefreshers = new WeakMap();

function closestInPage(element, selector) {
  for (let node = element; node; node = node.parentElement || node.getRootNode()?.host) {
    if (node.matches(selector)) return node;
  }
  return null;
}

function isEditAction(node) {
  return ['data-action-name', 'name', 'value', 'label', 'aria-label', 'title']
    .map((attr) => node.getAttribute(attr))
    .concat(node.textContent)
    .some((value) => EDIT_LABELS.has(value?.replace(/\s+/g, ' ').trim().toLowerCase()));
}

function findObjectActionAnchor(doc) {
  const edit = queryAllDeep(doc, ACTION_SELECTOR).find((node) =>
    isEditAction(node) && node.getClientRects().length &&
    !closestInPage(node, `${MENU_SELECTOR}, [role="dialog"]`));
  if (edit) {
    const nativeButton = closestInPage(edit, 'lightning-button, li') || edit;
    return { anchor: closestInPage(nativeButton, 'li') || nativeButton, edit };
  }
  const anchor = queryAllDeep(doc, 'h1, h2, h3, [role="heading"]').find((node) =>
    node.getClientRects().length && DETAILS_LABELS.has(node.textContent.trim().toLowerCase()));
  return { anchor, edit: null };
}

function getFieldColumn(table) {
  const isFieldColumn = (node) => {
    const caption = node.querySelector('.slds-truncate, [data-label], a');
    return [node.getAttribute('aria-label'), node.title, caption?.title, caption?.textContent, node.textContent]
      .some((value) => FIELD_NAME_LABELS.has(value?.replace(/\s+/g, ' ').trim().toLowerCase()));
  };
  const headers = queryAllDeep(table, 'thead th, th[scope="col"], [role="columnheader"]');
  const firstRow = table.rows?.[0] || table.querySelector(ROW_SELECTOR);
  const column = headers.find(isFieldColumn) ||
    [...(firstRow?.children || [])].find((cell) => cell.matches('th, [role="columnheader"]') && isFieldColumn(cell));
  if (!column) return -1;
  const index = Number(column.getAttribute('aria-colindex'));
  if (index > 0) return index - 1;
  return column.cellIndex ?? [...(column.parentElement?.children || [])].indexOf(column);
}

function fieldNameInRow(row, column) {
  const cells = row.cells || [...row.children].filter((cell) =>
    cell.matches('td, th, [role="cell"], [role="gridcell"], [role="rowheader"]'));
  const value = cells[column]?.textContent.trim();
  return isPermissionResourceApiName(value) ? value : '';
}

function findFieldMenus(table, column) {
  const menus = new Map();
  for (const candidate of queryAllDeep(table, MENU_SELECTOR)) {
    if (!candidate.getClientRects().length) continue;
    const row = closestInPage(candidate, ROW_SELECTOR);
    if (!row || !fieldNameInRow(row, column)) continue;
    const menu = candidate.matches(MENU_LIST_SELECTOR)
      ? candidate
      : candidate.querySelector('.slds-dropdown__list, ul, ol') || candidate;
    const previous = menus.get(row);
    if (!previous || previous.contains(menu)) menus.set(row, menu);
  }
  return menus;
}

function findMenuEdit(menu) {
  const edit = queryAllDeep(menu, ACTION_SELECTOR).find(isEditAction);
  if (!edit) return null;
  return [...menu.children].find((child) => child === edit || child.contains(edit) ||
    child === closestInPage(edit, 'lightning-menu-item')) || null;
}

function makeAction(doc, menu, label) {
  const button = doc.createElement(menu ? 'a' : 'button');
  button.textContent = label;
  if (menu) {
    button.href = '#';
    button.setAttribute('role', 'menuitem');
    button.className = 'sfoc-object-permissions-menu-action';
  } else {
    button.type = 'button';
    button.className = 'slds-button sfoc-object-permissions-button';
  }
  return button;
}

function wrapAction(doc, button, anchor, menu) {
  if (menu || anchor?.tagName === 'LI') {
    const item = doc.createElement(menu && !anchor.matches(MENU_LIST_SELECTOR) ? 'div' : 'li');
    if (menu) {
      item.className = 'slds-dropdown__item';
      item.setAttribute('role', 'presentation');
    }
    item.append(button);
    return item;
  }
  return button;
}

export const objectPermissionAnalysisIntegration = {
  id: integrationId,
  requiresMatchingSavedOrg: true,
  isParentPageActive: () => !!parseObjectPermissionSetupPage(location.href),
  isFrameRelevant: () => window.top === window,
  retryInject(doc) {
    objectRefreshers.get(doc)?.();
  },
  mount(doc, ctx) {
    const href = doc.location.href;
    const page = parseObjectPermissionSetupPage(href);
    if (!page) return () => {};
    const label = sfInjectT(ctx.lang, 'sfInject.objectPermissionAnalysis.button');
    const actions = new Map();
    let objectAction;
    let active = true;
    let opening = false;
    let interactionTimer;

    function makeOpenAction(host, field) {
      const menu = !!field;
      const button = makeAction(doc, menu, label);
      const item = wrapAction(doc, button, host, menu);
      item.dataset.sfocInject = integrationId;
      const open = async (event) => {
        event.preventDefault();
        if (!event.isTrusted || !active || opening || doc.location.href !== href) return;
        const fieldApiName = field?.();
        if (menu && !fieldApiName) return;

        opening = true;
        button.setAttribute('aria-busy', 'true');
        const dismissLoading = ctx.onLoading?.(label);
        const result = await sfInjectSend({
          type: OBJECT_PERMISSION_ANALYSIS_MESSAGE,
          pageHref: href,
          orgId: ctx.orgId,
          objectKey: page.objectKey,
          ...(fieldApiName && { fieldApiName })
        });
        dismissLoading?.();
        opening = false;
        button.removeAttribute('aria-busy');
        if (active && doc.location.href === href && !result?.ok) {
          const key = ERROR_KEYS[result?.reason] || 'openError';
          ctx.onError?.(sfInjectT(ctx.lang, `sfInject.objectPermissionAnalysis.${key}`));
        }
      };
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        void open(event);
      });
      if (menu) button.addEventListener('keydown', (event) => {
        if (event.key === ' ') void open(event);
      });

      return { item, button };
    }

    function inject() {
      if (doc.location.href !== href) return;

      if (page.view === 'object') {
        const { anchor, edit } = findObjectActionAnchor(doc);
        if (objectAction && anchor === objectAction.anchor && objectAction.item.isConnected) return;
        objectAction?.item.remove();
        if (!anchor) return;
        const { item, button } = makeOpenAction(anchor);
        if (edit) {
          const height = edit.getBoundingClientRect().height;
          if (height) button.style.minHeight = `${height}px`;
          const fontSize = doc.defaultView.getComputedStyle(edit).fontSize;
          if (fontSize) button.style.fontSize = fontSize;
          const floated = doc.defaultView.getComputedStyle(anchor).float === 'right';
          if (floated) {
            button.classList.add('sfoc-object-permissions-float');
            anchor.after(item);
          } else {
            anchor.before(item);
          }
        } else {
          button.classList.add('sfoc-object-permissions-fallback');
          anchor.before(item);
        }
        objectAction = { anchor, edit, item };
        return;
      }

      const currentMenus = new Map();
      for (const table of queryAllDeep(doc, 'table, [role="grid"], [role="table"]')) {
        const column = getFieldColumn(table);
        if (column < 0) continue;
        for (const [row, menu] of findFieldMenus(table, column)) currentMenus.set(row, { table, menu });
      }
      for (const [row, { item, menu, popup }] of actions) {
        if (item.isConnected && currentMenus.get(row)?.menu === menu) continue;
        item.remove();
        popup.classList.remove('sfoc-object-permissions-menu');
        actions.delete(row);
      }
      for (const [row, { table, menu }] of currentMenus) {
        if (actions.has(row)) continue;
        const { item } = makeOpenAction(menu, () => fieldNameInRow(row, getFieldColumn(table)));
        const edit = findMenuEdit(menu);
        if (edit) edit.after(item);
        else menu.append(item);
        const popup = closestInPage(menu, '.slds-dropdown, .uiMenuList') || menu;
        popup.classList.add('sfoc-object-permissions-menu');
        actions.set(row, { item, menu, popup });
      }
    }

    function afterInteraction(event) {
      if (!event.composedPath().some((node) => node.matches?.(ROW_SELECTOR))) return;
      clearTimeout(interactionTimer);
      interactionTimer = setTimeout(inject, 50);
    }

    function onKeydown(event) {
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') afterInteraction(event);
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      const target = event.composedPath().find((node) => node.matches?.(ACTION_SELECTOR));
      const row = target && closestInPage(target, ROW_SELECTOR);
      const action = actions.get(row);
      if (!action) return;
      const { item, menu } = action;
      const options = queryAllDeep(menu, 'a, button, [role="menuitem"]')
        .filter((node) => node.getClientRects().length && !node.disabled && node.getAttribute('aria-disabled') !== 'true');
      const index = options.indexOf(target);
      const next = options[index + (event.key === 'ArrowUp' ? -1 : 1)];
      if (index < 0 || !next || (!item.contains(target) && !item.contains(next))) return;
      event.preventDefault();
      event.stopPropagation();
      next.focus();
    }

    const stop = mountDebouncedDomObserver(doc, inject, { debounceMs: 120 });
    if (page.view === 'field') {
      doc.addEventListener('click', afterInteraction, true);
      doc.addEventListener('keydown', onKeydown, true);
    } else {
      objectRefreshers.set(doc, () => {
        if (!objectAction?.edit?.isConnected || !objectAction.item.isConnected) inject();
      });
    }
    return () => {
      active = false;
      stop();
      objectRefreshers.delete(doc);
      clearTimeout(interactionTimer);
      doc.removeEventListener('click', afterInteraction, true);
      doc.removeEventListener('keydown', onKeydown, true);
      objectAction?.item.remove();
      for (const { item, popup } of actions.values()) {
        item.remove();
        popup.classList.remove('sfoc-object-permissions-menu');
      }
      actions.clear();
    };
  }
};
