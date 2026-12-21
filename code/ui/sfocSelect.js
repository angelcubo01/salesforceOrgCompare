/**
 * Lista desplegable propia para TODOS los <select> de la app.
 *
 * El navegador pinta la lista abierta de un <select> con su propio estilo (fondo claro, fuente del sistema) y no sigue el
 * tema. Aquí el <select> sigue siendo el único control: no se duplica, no se oculta y no cambia de sitio ni de tamaño, así
 * que ninguna regla de layout, test o lectura de `select.value` se ve afectada. Lo único que se sustituye es la lista que
 * se abre: se intercepta el gesto de abrir (clic, Enter, Espacio, flechas) y se muestra una lista con el tema de la app.
 * Al elegir una opción se escribe en el propio <select> y se lanzan `input` y `change` como haría el navegador.
 *
 * Exclusiones: `multiple` y `size > 1` (son listas, no desplegables) y los que marcan `data-sfoc-native`.
 */

let installed = false;
let openState = null; // { select, popup, items, index }
let sequence = 0;

const CHECK = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>';

/** Whether a <select> opens the custom list instead of the browser's. */
export function shouldEnhance(select) {
  if (!(select instanceof HTMLSelectElement)) return false;
  if (select.multiple || select.size > 1) return false;
  if (select.hasAttribute('data-sfoc-native')) return false;
  if (select.disabled) return false;
  // already replaced by their own control (org and type pickers keep the native select hidden)
  if (select.classList.contains('org-cd-native-hidden') || select.classList.contains('sfoc-type-select-hidden')) return false;
  return true;
}

function optionLabel(option) {
  return (option.label || option.textContent || '').trim();
}

function buildItems(select, popup) {
  popup.replaceChildren();
  const items = [];
  const add = (option) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'sfoc-select-option';
    item.setAttribute('role', 'option');
    item.id = `sfoc-select-opt-${++sequence}`;
    item.tabIndex = -1;
    const selected = option.index === select.selectedIndex;
    item.setAttribute('aria-selected', selected ? 'true' : 'false');
    if (selected) item.classList.add('is-selected');
    if (option.disabled || option.hidden) {
      item.disabled = true;
      item.setAttribute('aria-disabled', 'true');
    }
    if (option.hidden) item.hidden = true;
    const text = document.createElement('span');
    text.className = 'sfoc-select-option-label';
    text.textContent = optionLabel(option) || ' ';
    const mark = document.createElement('span');
    mark.className = 'sfoc-select-option-check';
    mark.innerHTML = CHECK;
    item.append(text, mark);
    item.dataset.index = String(option.index);
    popup.appendChild(item);
    items.push(item);
  };
  for (const child of select.children) {
    if (child instanceof HTMLOptGroupElement) {
      const heading = document.createElement('div');
      heading.className = 'sfoc-select-group';
      heading.setAttribute('role', 'presentation');
      heading.textContent = child.label;
      popup.appendChild(heading);
      for (const option of child.children) if (option instanceof HTMLOptionElement) add(option);
    } else if (child instanceof HTMLOptionElement) add(child);
  }
  return items;
}

function position(select, popup) {
  const r = select.getBoundingClientRect();
  const gap = 4;
  const below = window.innerHeight - r.bottom - 12;
  const above = r.top - 12;
  const openUp = below < 200 && above > below;
  popup.style.minWidth = `${Math.round(r.width)}px`;
  popup.style.maxHeight = `${Math.max(140, Math.min(340, openUp ? above : below))}px`;
  const width = popup.offsetWidth;
  popup.style.left = `${Math.round(Math.max(8, Math.min(r.left, window.innerWidth - width - 8)))}px`;
  if (openUp) { popup.style.top = 'auto'; popup.style.bottom = `${Math.round(window.innerHeight - r.top + gap)}px`; }
  else { popup.style.bottom = 'auto'; popup.style.top = `${Math.round(r.bottom + gap)}px`; }
}

function openList(select) {
  closeList({ restoreFocus: false });
  if (!shouldEnhance(select)) return;
  const popup = document.createElement('div');
  popup.className = 'sfoc-select-popup';
  popup.setAttribute('role', 'listbox');
  popup.id = `sfoc-select-popup-${++sequence}`;
  const items = buildItems(select, popup);
  if (!items.length) return;
  document.body.appendChild(popup);
  select.setAttribute('aria-expanded', 'true');
  select.setAttribute('aria-controls', popup.id);
  position(select, popup);
  openState = { select, popup, items, index: -1 };
  const selected = items.findIndex((item) => item.classList.contains('is-selected') && !item.disabled);
  setActive(selected >= 0 ? selected : items.findIndex((item) => !item.disabled));
  select.focus({ preventScroll: true });
  popup.addEventListener('mousedown', (event) => event.preventDefault()); // keep focus on the select
  popup.addEventListener('click', (event) => {
    const item = event.target.closest('.sfoc-select-option');
    if (item && !item.disabled) choose(Number(item.dataset.index));
  });
  popup.addEventListener('mousemove', (event) => {
    const item = event.target.closest('.sfoc-select-option');
    if (item && !item.disabled && openState) setActive(openState.items.indexOf(item), { scroll: false });
  });
}

function setActive(index, { scroll = true } = {}) {
  if (!openState || index < 0 || index >= openState.items.length) return;
  const { items, select } = openState;
  openState.index = index;
  items.forEach((item, i) => item.classList.toggle('is-active', i === index));
  select.setAttribute('aria-activedescendant', items[index].id);
  if (scroll) items[index].scrollIntoView({ block: 'nearest' });
}

function move(delta) {
  if (!openState) return;
  const { items } = openState;
  let i = openState.index;
  for (let step = 0; step < items.length; step++) {
    i = (i + delta + items.length) % items.length;
    if (!items[i].disabled) { setActive(i); return; }
  }
}

function choose(optionIndex) {
  if (!openState) return;
  const { select } = openState;
  const changed = select.selectedIndex !== optionIndex;
  closeList();
  if (!changed) return;
  select.selectedIndex = optionIndex;
  select.dispatchEvent(new Event('input', { bubbles: true }));
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

export function closeList({ restoreFocus = true } = {}) {
  if (!openState) return;
  const { popup, select } = openState;
  popup.remove();
  select.removeAttribute('aria-expanded');
  select.removeAttribute('aria-controls');
  select.removeAttribute('aria-activedescendant');
  openState = null;
  if (restoreFocus && select.isConnected) select.focus({ preventScroll: true });
}

function onKeydown(event) {
  const target = event.target;
  if (!(target instanceof HTMLSelectElement)) return;
  const select = target;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const open = openState?.select === select;

  if (!open) {
    if (!shouldEnhance(select)) return;
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      openList(select);
    }
    return;
  }

  event.stopPropagation(); // the shared keyboard layer must not also act on this select
  switch (event.key) {
    case 'ArrowDown': event.preventDefault(); move(1); break;
    case 'ArrowUp': event.preventDefault(); move(-1); break;
    case 'Home': event.preventDefault(); setActive(openState.items.findIndex((i) => !i.disabled)); break;
    case 'End': {
      event.preventDefault();
      const last = [...openState.items].reverse().findIndex((i) => !i.disabled);
      setActive(last < 0 ? -1 : openState.items.length - 1 - last);
      break;
    }
    case 'Enter': case ' ':
      event.preventDefault();
      if (openState.items[openState.index]) choose(Number(openState.items[openState.index].dataset.index));
      break;
    case 'Escape': event.preventDefault(); closeList(); break;
    case 'Tab': closeList({ restoreFocus: false }); break;
    default:
      // type-ahead: jump to the next option that starts with the typed letter
      if (event.key.length === 1) {
        const needle = event.key.toLocaleLowerCase();
        const { items, index } = openState;
        for (let step = 1; step <= items.length; step++) {
          const i = (index + step) % items.length;
          if (!items[i].disabled && items[i].textContent.trim().toLocaleLowerCase().startsWith(needle)) { setActive(i); break; }
        }
      }
  }
}

function onMouseDown(event) {
  const target = event.target;
  if (openState && !openState.popup.contains(target)) {
    const same = target === openState.select;
    closeList({ restoreFocus: false });
    if (same) { event.preventDefault(); return; } // a second click on the select closes the list
  }
  if (!(target instanceof HTMLSelectElement) || event.button !== 0) return;
  if (!shouldEnhance(target)) return;
  event.preventDefault(); // stops the browser from opening its own list
  target.focus({ preventScroll: true });
  openList(target);
}

export function setupSfocSelects() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  // Code that opens a select itself (select.showPicker(), used by the record editor and the shared keyboard layer) would show the
  // browser's list. Routing it to the themed one keeps every way of opening a select consistent without touching each caller.
  const nativeShowPicker = HTMLSelectElement.prototype.showPicker;
  HTMLSelectElement.prototype.showPicker = function showPicker() {
    if (shouldEnhance(this)) { this.focus({ preventScroll: true }); openList(this); return; }
    return nativeShowPicker?.call(this);
  };
  // capture phase: before the browser opens its own list and before the shared keyboard layer reads the key
  document.addEventListener('mousedown', onMouseDown, true);
  document.addEventListener('keydown', onKeydown, true);
  window.addEventListener('resize', () => closeList({ restoreFocus: false }));
  document.addEventListener('scroll', (event) => {
    if (openState && !openState.popup.contains(event.target)) closeList({ restoreFocus: false });
  }, true);
  // the select can be disabled, hidden or removed while its list is open
  new MutationObserver(() => {
    if (openState && (!openState.select.isConnected || openState.select.disabled || openState.select.getClientRects().length === 0)) closeList({ restoreFocus: false });
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'class', 'style'] });
}
