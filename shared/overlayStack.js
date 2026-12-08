import { activateDialogFocus, deactivateDialogFocus } from './dialogFocus.js';

const overlayEntries = [];
let backgroundSnapshot = [];
let previousBodyOverflow = '';

export function ensureSfocOverlayRoot() {
  let root = document.getElementById('sfocOverlayRoot');
  if (root) return root;
  root = document.createElement('div');
  root.id = 'sfocOverlayRoot';
  root.setAttribute('aria-live', 'off');
  document.body.appendChild(root);
  return root;
}

function setBackgroundLocked(locked) {
  const root = document.getElementById('sfocOverlayRoot');
  if (locked) {
    if (!backgroundSnapshot.length) {
      backgroundSnapshot = [...document.body.children]
        .filter((node) => node !== root && node.id !== 'toastContainer')
        .map((node) => ({ node, inert: node.inert }));
      for (const { node } of backgroundSnapshot) node.inert = true;
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    document.body.dataset.sfocModalOpen = 'true';
    return;
  }
  for (const { node, inert } of backgroundSnapshot) {
    if (node.isConnected) node.inert = inert;
  }
  backgroundSnapshot = [];
  document.body.style.overflow = previousBodyOverflow;
  previousBodyOverflow = '';
  delete document.body.dataset.sfocModalOpen;
}

function refreshOverlayStack() {
  overlayEntries.forEach((entry, index) => {
    const top = index === overlayEntries.length - 1;
    entry.node.inert = !top;
    entry.node.dataset.overlayDepth = String(index + 1);
    entry.node.setAttribute('aria-hidden', top ? 'false' : 'true');
  });
  setBackgroundLocked(overlayEntries.length > 0);
}

function handleOverlayKeyboard(event) {
  const entry = overlayEntries.at(-1);
  if (!entry) return;
  if (event.key === 'Escape' && entry.escapeSafe) {
    event.preventDefault();
    event.stopImmediatePropagation();
    entry.onEscape?.();
    return;
  }
  if (event.key === 'F5' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}

if (typeof document !== 'undefined') document.addEventListener('keydown', handleOverlayKeyboard, true);

/**
 * Monta un modal existente en el portal global. El nodo vuelve exactamente a su
 * posición original al cerrar, lo que permite reutilizarlo como vista inline.
 */
export function mountSfocOverlay(node, {
  dialog = node?.querySelector?.('[role="dialog"], [role="alertdialog"]'),
  initialFocus = null,
  restoreFocus = document.activeElement,
  onEscape = null,
  escapeSafe = true,
  restore = true
} = {}) {
  if (!node) return null;
  const existing = overlayEntries.find((entry) => entry.node === node);
  if (existing) return existing;
  document.dispatchEvent(new CustomEvent('sfoc:overlay-will-open'));
  const root = ensureSfocOverlayRoot();
  const parent = node.parentNode;
  const placeholder = restore && parent ? document.createComment(`sfoc-overlay:${node.id || 'modal'}`) : null;
  if (placeholder && parent) parent.insertBefore(placeholder, node);
  const origin = restoreFocus instanceof HTMLElement ? restoreFocus : null;
  const entry = { node, dialog, placeholder, parent, origin, onEscape, escapeSafe, restore };
  node.classList.add('sfoc-overlay-layer');
  node.classList.remove('hidden');
  node.setAttribute('aria-hidden', 'false');
  root.appendChild(node);
  overlayEntries.push(entry);
  refreshOverlayStack();
  if (dialog) {
    if (!dialog.hasAttribute('tabindex') && !dialog.querySelector('button, input, select, textarea, [href], [tabindex]')) {
      dialog.tabIndex = -1;
    }
    activateDialogFocus(dialog, { initialFocus, restoreFocus: origin });
  }
  document.dispatchEvent(new CustomEvent('sfoc:overlay-opened', { detail: { node, depth: overlayEntries.length } }));
  return entry;
}

export function unmountSfocOverlay(node, { remove = false, restoreFocus = true } = {}) {
  const index = overlayEntries.findIndex((entry) => entry.node === node);
  if (index < 0) {
    node?.classList?.add('hidden');
    node?.setAttribute?.('aria-hidden', 'true');
    return false;
  }
  if (index !== overlayEntries.length - 1) return false;
  const [entry] = overlayEntries.splice(index, 1);
  if (entry.dialog) deactivateDialogFocus(entry.dialog, { restore: false });
  entry.node.inert = false;
  entry.node.classList.remove('sfoc-overlay-layer');
  entry.node.classList.add('hidden');
  entry.node.setAttribute('aria-hidden', 'true');
  delete entry.node.dataset.overlayDepth;
  if (remove) {
    entry.node.remove();
    entry.placeholder?.remove();
  } else if (entry.restore && entry.placeholder?.parentNode) {
    entry.placeholder.parentNode.insertBefore(entry.node, entry.placeholder);
    entry.placeholder.remove();
  } else if (entry.parent?.isConnected) {
    entry.parent.appendChild(entry.node);
  }
  refreshOverlayStack();
  if (restoreFocus && entry.origin?.isConnected) {
    try { entry.origin.focus(); } catch { /* El invocador pudo quedar deshabilitado. */ }
  }
  document.dispatchEvent(new CustomEvent('sfoc:overlay-closed', { detail: { node, depth: overlayEntries.length } }));
  return true;
}

export function isSfocOverlayOpen(node = null) {
  return node ? overlayEntries.some((entry) => entry.node === node) : overlayEntries.length > 0;
}

