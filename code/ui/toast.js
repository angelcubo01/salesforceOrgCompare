import { state } from '../core/state.js';
import { t } from '../../shared/i18n.js';
import { sanitizeUiError } from '../../shared/sanitizeUiError.js';
import { showStateCard, unauthorizedOptions } from './stateCard.js';

/**
 * Every tool can register ONE dotted "state surface" (the area where its results go). While a tool is active:
 *  - loading is drawn there as a spinner card instead of a toast in the bottom-right corner;
 *  - a missing / expired session is drawn there as the only thing on screen, instead of a toast.
 * Tools with no such surface (code editors, modals) keep the plain toasts.
 * @type {{ toolId: string, resolve: () => HTMLElement | null } | null}
 */
let activeSurface = null;

/** @param {{ toolId: string, resolve: () => HTMLElement | null } | null} surface */
export function setStateSurface(surface) {
  // leaving a tool must not leave its message card behind
  try { showStateCard(activeSurface?.resolve?.() || null, null); } catch { /* the old surface may be gone */ }
  activeSurface = surface;
}

/**
 * The surface is only usable for LOADING when it is free: empty, or holding nothing but another state card. If the
 * tool already shows results there, a refresh must not wipe them, so the plain toast is used instead.
 */
function resolveSurface({ requireFree = false } = {}) {
  try {
    const host = activeSurface?.resolve?.() || null;
    if (!host || !host.isConnected || host.getBoundingClientRect().height <= 0) return null;
    if (requireFree) {
      const busy = [...host.children].some(
        (el) => !el.classList.contains('sfoc-state-card') && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0
      );
      if (busy) return null;
    }
    return host;
  } catch {
    return null;
  }
}

/** Fallback for callers that only have a text. Callers that know the cause should pass `{ unauthorized: true }`. */
const NO_SESSION_PATTERN = /sin sesi[oó]n|no session|no active session|session (?:has )?expired|session (?:is )?(?:unavailable|invalid)|missing session|no sid|sesi[oó]n (?:caducada|expirada|no disponible)|INVALID_SESSION|re-?authenticate|Authenticate and retry|pas de session/i;

export function showToast(message, type = 'info', opts = {}) {
  // A missing session is the ONLY thing a tool shows, in its dotted surface, never a corner toast.
  if ((type === 'error' || type === 'warn') && (opts.unauthorized === true || NO_SESSION_PATTERN.test(String(message || '')))) {
    const host = resolveSurface();
    if (host) {
      showStateCard(host, unauthorizedOptions(sanitizeUiError(message)));
      return;
    }
  }
  try {
    const now = Date.now();
    const bypassCooldown =
      opts.bypassCooldown === true || type === 'error' || type === 'warn' || type === 'success';
    if (!bypassCooldown && now - state.lastToastAt < 2500) return; // evitar spam en toasts informativos
    state.lastToastAt = now;
    const container = ensureToastContainer();
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    const bodyText =
      type === 'error' || type === 'warn' ? sanitizeUiError(message) : String(message || '');
    const title = opts.title != null && String(opts.title).trim() ? String(opts.title).trim() : '';
    if (title) {
      const titleEl = document.createElement('div');
      titleEl.className = 'toast-title';
      titleEl.textContent = title;
      toast.appendChild(titleEl);
      const bodyEl = document.createElement('div');
      bodyEl.className = 'toast-body';
      bodyEl.textContent = bodyText;
      toast.appendChild(bodyEl);
    } else {
      toast.textContent = bodyText;
    }
    container.appendChild(toast);
    setTimeout(() => {
      try { toast.remove(); } catch {}
    }, 4000);
  } catch {}
}

/**
 * Toast con spinner hasta `dismissSpinnerToast()`.
 * @param {string} message
 * @param {{ onCancel?: () => void }} [opts]
 */
export function showToastWithSpinner(message, opts = {}) {
  dismissSpinnerToast();
  // a retry starts clean: any earlier message card (no session, error) goes away
  showStateCard(resolveSurface(), null);
  const host = resolveSurface({ requireFree: true });
  if (host) {
    // Loading lives in the tool's dotted surface; the optional cancel button goes inside the card.
    state.spinnerSurface = host;
    showStateCard(host, {
      kind: 'loading',
      text: String(message || t('toast.loading')),
      action: typeof opts.onCancel === 'function' ? { label: t('toast.cancel'), onClick: opts.onCancel } : undefined
    });
    return;
  }
  try {
    const container = ensureToastContainer();
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = 'toast info toast-spinner';
    toast.setAttribute('data-spinner-toast', '1');

    const icon = document.createElement('span');
    icon.className = 'toast-spinner-icon';
    icon.setAttribute('aria-hidden', 'true');

    const text = document.createElement('span');
    text.className = 'toast-spinner-text';
    text.textContent = String(message || t('toast.loading'));

    toast.appendChild(icon);
    toast.appendChild(text);

    if (typeof opts.onCancel === 'function') {
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'toast-spinner-cancel';
      cancelBtn.textContent = t('toast.cancel');
      cancelBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        opts.onCancel();
      });
      toast.appendChild(cancelBtn);
    }

    container.appendChild(toast);
    state.spinnerToast = toast;
  } catch {}
}

export function dismissSpinnerToast() {
  try {
    const surface = state.spinnerSurface;
    if (surface) {
      state.spinnerSurface = null;
      // Only remove OUR loading card; if the tool already painted results or another message there, leave them.
      if (surface.querySelector(':scope > .sfoc-state-card.is-loading')) showStateCard(surface, null);
    }
    if (state.spinnerToast && state.spinnerToast.parentNode) {
      state.spinnerToast.remove();
    }
    state.spinnerToast = null;
  } catch {}
}

function ensureToastContainer() {
  let container = document.getElementById('toastContainer');
  if (container) return container;
  container = document.createElement('div');
  container.id = 'toastContainer';
  container.className = 'toast-container';
  document.body.appendChild(container);
  return container;
}
