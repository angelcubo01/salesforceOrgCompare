import { createIcon } from '../workbench/iconRegistry.js';
import { t } from '../../shared/i18n.js';

/**
 * One shared "state card" for every tool: icon in a circle, title, text and an optional button, drawn on a dotted
 * surface. It replaces the per-tool empty / loading / error / unauthorised cards so they all look and behave the same.
 *
 * Rules (set by the product owner):
 *  - the card never changes on hover;
 *  - the icon sits in a circle and takes one of five tones: neutral (grey), info (blue), success (green),
 *    danger (red) or warning (yellow);
 *  - loading shows a spinner in the circle; an unauthorised org shows ONLY this card on the dotted surface;
 *  - a button is optional and only for the special cases that need one.
 */

/** @typedef {'neutral'|'info'|'success'|'danger'|'warning'} StateTone */
/** @typedef {'loading'|'empty'|'unauthorized'|'error'|'info'|'success'|'warning'} StateKind */

/** Default icon and tone per kind, so callers only say what happened. */
const KIND_DEFAULTS = Object.freeze({
  loading: { icon: 'loader-2', tone: 'info' },
  empty: { icon: 'inbox', tone: 'neutral' },
  unauthorized: { icon: 'lock', tone: 'warning' },
  error: { icon: 'alert-circle', tone: 'danger' },
  info: { icon: 'info-circle', tone: 'info' },
  success: { icon: 'circle-check', tone: 'success' },
  warning: { icon: 'alert-triangle', tone: 'warning' }
});

const TONES = new Set(['neutral', 'info', 'success', 'danger', 'warning']);

/**
 * @param {{
 *   kind?: StateKind,
 *   tone?: StateTone,
 *   icon?: string,
 *   title?: string,
 *   text?: string,
 *   action?: { label: string, onClick: () => void, primary?: boolean },
 *   role?: 'status'|'alert'
 * }} options
 * @returns {HTMLElement}
 */
export function createStateCard(options = {}) {
  const kind = options.kind && KIND_DEFAULTS[options.kind] ? options.kind : 'info';
  const defaults = KIND_DEFAULTS[kind];
  const tone = TONES.has(options.tone) ? options.tone : defaults.tone;
  const card = document.createElement('div');
  card.className = `sfoc-state-card sfoc-state-card--${tone}${kind === 'loading' ? ' is-loading' : ''}`;
  card.dataset.stateKind = kind;
  card.setAttribute('role', options.role || (kind === 'error' || kind === 'unauthorized' ? 'alert' : 'status'));
  if (kind === 'loading') card.setAttribute('aria-busy', 'true');

  const circle = document.createElement('span');
  circle.className = 'sfoc-state-card-icon';
  circle.setAttribute('aria-hidden', 'true');
  if (kind === 'loading') {
    const spinner = document.createElement('span');
    spinner.className = 'sfoc-state-card-spinner';
    circle.appendChild(spinner);
  } else {
    circle.appendChild(createIcon(options.icon || defaults.icon, { size: 20 }));
  }
  card.appendChild(circle);

  if (options.title) {
    const title = document.createElement('strong');
    title.className = 'sfoc-state-card-title';
    title.textContent = options.title;
    card.appendChild(title);
  }
  if (options.text) {
    const text = document.createElement('span');
    text.className = 'sfoc-state-card-text';
    text.textContent = options.text;
    card.appendChild(text);
  }
  if (options.action && typeof options.action.onClick === 'function') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `sfoc-state-card-action${options.action.primary ? ' is-primary' : ''}`;
    button.textContent = options.action.label;
    button.addEventListener('click', () => options.action.onClick());
    card.appendChild(button);
  }
  return card;
}

/** One shape for every "this org is not authorised" message: same icon, tone and title in every tool. */
export function unauthorizedOptions(text) {
  return { kind: 'unauthorized', title: t('state.unauthorizedTitle'), text: String(text || '') };
}

/**
 * Maps the icon a tool used to pick for its own message onto a shared kind, so old call sites keep working and every
 * tool ends up with the same colour and icon for the same situation.
 */
export function stateOptionsFromIcon(iconName, text) {
  if (iconName === 'lock') return unauthorizedOptions(text);
  if (iconName === 'alert-triangle') return { kind: 'error', text: String(text || '') };
  if (iconName === 'alert-circle') return { kind: 'warning', text: String(text || '') };
  if (iconName === 'inbox') return { kind: 'empty', text: String(text || '') };
  return { kind: 'info', icon: iconName || 'info-circle', text: String(text || '') };
}

/**
 * Puts a state card in `host` WITHOUT touching what the tool already rendered there: the other children are only
 * hidden (CSS, while data-state-surface is set) and come back as soon as the card is removed. Pass `null` to remove it.
 * @param {HTMLElement | null} host
 * @param {Parameters<typeof createStateCard>[0] | null} options
 */
export function showStateCard(host, options) {
  if (!host) return null;
  host.querySelectorAll(':scope > .sfoc-state-card').forEach((card) => card.remove());
  if (!options) {
    host.removeAttribute('data-state-surface');
    return null;
  }
  const card = createStateCard(options);
  host.appendChild(card);
  host.setAttribute('data-state-surface', options.kind || 'info');
  return card;
}
