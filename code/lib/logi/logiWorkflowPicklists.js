import { nextKeyboardOptionIndex } from '../../ui/keyboardPicklists.js';
import { createOrgDropdownOption, createOrgDropdownView } from '../../ui/orgDropdownView.js';
import { workflowText as w } from './logiWorkflowText.js';

let id = 0;
const pickerId = () => 'logi-workflow-picklist-' + ++id;

function bindListbox(scope, control, list, activeClass, onOpen, isButton = false) {
  let index = -1;
  let expanded = false;
  control.dataset.sfocLocalPicklist = '';
  list.dataset.sfocLocalPicklist = '';
  control.setAttribute('aria-controls', list.id);
  control.setAttribute('aria-expanded', 'false');
  const rows = () => Array.from(list.children);
  function highlight(next) {
    index = next;
    rows().forEach((row, i) => row.classList.toggle(activeClass, i === index));
    const active = rows()[index];
    if (active) {
      if (!isButton) control.setAttribute('aria-activedescendant', active.id);
      if (!list.hidden) active.scrollIntoView({ block: 'nearest' });
    } else control.removeAttribute('aria-activedescendant');
  }
  function refresh() {
    list.hidden = !expanded || !list.childElementCount;
    control.setAttribute('aria-expanded', String(!list.hidden));
    highlight(-1);
  }
  function open() {
    expanded = true;
    refresh();
  }
  function close() {
    expanded = false;
    refresh();
  }
  scope.addEventListener('focusout', (event) => {
    if (!scope.contains(event.relatedTarget)) close();
  });
  list.addEventListener('mousedown', (event) => {
    if (event.target.closest('[role="option"]')) event.preventDefault();
  });
  control.addEventListener('keydown', (event) => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    const { key } = event;
    const arrow = key === 'ArrowDown' || key === 'ArrowUp';
    const choose = key === 'Enter' || (isButton && key === ' ');
    if (list.hidden && arrow) onOpen();
    if (list.hidden) return;
    if (key === 'Tab' && isButton) {
      close();
      return;
    }
    if (key === 'Escape') close();
    else if (choose && (index >= 0 || isButton)) rows()[Math.max(index, 0)]?.click();
    else if (arrow || (isButton && (key === 'Home' || key === 'End'))) {
      highlight(nextKeyboardOptionIndex(index, key, rows().length));
    } else return;
    event.preventDefault();
    event.stopPropagation();
  });
  return { open, close, refresh, highlight };
}

export function createWorkflowOrgPicker(form, heading, choices, statuses, onSelect, onOpen) {
  const { container, trigger, label, popup } = createOrgDropdownView();
  const root = document.createElement('div');
  root.className = 'logi-workflow-org';
  const caption = document.createElement('span');
  caption.textContent = heading;
  popup.id = pickerId();
  popup.setAttribute('aria-label', heading);
  root.append(caption, container);
  trigger.disabled = !choices.length;
  trigger.classList.toggle('is-disabled', trigger.disabled);
  let selected = '';
  const open = () => {
    onOpen();
    menu.open();
  };
  const menu = bindListbox(form, trigger, popup, 'is-keyboard-active', open, true);
  trigger.addEventListener('click', () => {
    if (popup.hidden) {
      open();
      menu.highlight(choices.findIndex(({ id }) => id === selected));
    } else menu.close();
  });
  function update(value) {
    selected = value;
    label.textContent = choices.find(({ id }) => id === value)?.label || w(choices.length ? 'selectOrg' : 'noSavedOrgs');
    trigger.setAttribute('aria-label', heading + ', ' + label.textContent);
    trigger.classList.toggle('auth-active', statuses[value] === 'active');
    trigger.classList.toggle('auth-expired', statuses[value] === 'expired');
    popup.replaceChildren(...choices.map((choice, index) => {
      const row = createOrgDropdownOption({ ...choice, status: statuses[choice.id], selected: choice.id === value });
      row.id = popup.id + '-' + index;
      row.tabIndex = -1;
      row.addEventListener('click', () => {
        menu.close();
        if (choice.id !== selected) onSelect(choice.id);
      });
      return row;
    }));
    menu.close();
  }
  return { root, trigger, update, close: menu.close };
}

export function createWorkflowSearch(form, input, onSelect, onOpen, label) {
  const list = document.createElement('div');
  list.id = pickerId();
  list.className = 'sfoc-autocomplete-panel logi-workflow-matches';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', label);
  list.hidden = true;
  const status = document.createElement('small');
  status.className = 'logi-workflow-search-status';
  status.setAttribute('aria-live', 'polite');
  input.type = 'search';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.classList.add('sfoc-query-input');
  input.placeholder = w('search');
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-describedby', list.id + '-status');
  status.id = list.id + '-status';
  input.after(status, list);
  const menu = bindListbox(form, input, list, 'sfoc-keyboard-active', () => {
    menu.open();
    if (!list.childElementCount) onOpen();
  });
  input.addEventListener('focus', menu.open);
  function render(choices = [], message = '') {
    status.textContent = message;
    list.replaceChildren(...choices.map((choice, index) => {
      const row = document.createElement('div');
      row.className = 'item';
      row.id = list.id + '-' + index;
      row.textContent = choice.label;
      row.setAttribute('role', 'option');
      row.addEventListener('click', () => onSelect(choice));
      return row;
    }));
    menu.refresh();
  }
  return { input, open: menu.open, close: menu.close, render };
}
