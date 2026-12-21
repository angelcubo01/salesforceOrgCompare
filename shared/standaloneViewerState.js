/**
 * Estado de los visores independientes (log, cobertura, código fuente): la MISMA card que el resto de la app.
 * Icono dentro de un círculo, título, texto y, solo cuando hace falta, un botón; sobre una superficie de puntitos.
 *
 * Reglas fijadas por producto: la card no cambia con el hover, el borde es siempre gris (el color vive solo en el icono) y
 * hay cinco tonos (neutral, info, success, danger, warning). Un entorno sin autorizar es siempre la card amarilla del candado.
 * No depende del DOM de la aplicación principal, así que dibuja sus propios iconos.
 */

/** @typedef {'error'|'empty'|'unauthorized'|'loading'|'info'|'success'|'warning'} ViewerStateKind */

const SVG_ATTRS = 'width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

const ICONS = {
  error: `<svg ${SVG_ATTRS}><circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><path d="M12 16.5h.01"/></svg>`,
  empty: `<svg ${SVG_ATTRS}><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>`,
  unauthorized: `<svg ${SVG_ATTRS}><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`,
  info: `<svg ${SVG_ATTRS}><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.5h.01"/></svg>`,
  success: `<svg ${SVG_ATTRS}><circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/></svg>`,
  warning: `<svg ${SVG_ATTRS}><path d="M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`
};

/** Tono por defecto de cada tipo de estado. */
const TONES = { error: 'danger', empty: 'neutral', unauthorized: 'warning', loading: 'info', info: 'info', success: 'success', warning: 'warning' };

/**
 * @param {HTMLElement | null} host contenedor donde se pinta (se vacía)
 * @param {{
 *   kind?: ViewerStateKind,
 *   title?: string,
 *   description?: string,
 *   action?: { label: string, onClick: () => void }
 * }} [options]
 * @returns {HTMLElement | null}
 */
export function renderStandaloneViewerState(host, { kind = 'error', title = '', description = '', action } = {}) {
  if (!host) return null;
  host.replaceChildren();
  const known = Object.prototype.hasOwnProperty.call(TONES, kind) ? kind : 'info';

  // El contenedor es la superficie de puntitos; la card sólida va dentro y abraza su contenido.
  const surface = document.createElement('div');
  surface.className = 'sfoc-standalone-state';
  const card = document.createElement('section');
  card.className = `sfoc-standalone-state-card sfoc-standalone-state-card--${TONES[known]}`;
  card.dataset.stateKind = known;
  card.setAttribute('role', known === 'error' || known === 'unauthorized' ? 'alert' : 'status');
  if (known === 'loading') card.setAttribute('aria-busy', 'true');

  const icon = document.createElement('span');
  icon.className = 'sfoc-standalone-state-icon';
  icon.setAttribute('aria-hidden', 'true');
  if (known === 'loading') {
    const spinner = document.createElement('span');
    spinner.className = 'sfoc-standalone-state-spinner';
    icon.appendChild(spinner);
  } else {
    icon.innerHTML = ICONS[known] || ICONS.info;
  }
  card.appendChild(icon);

  if (title) {
    const heading = document.createElement('strong');
    heading.className = 'sfoc-standalone-state-title';
    heading.textContent = String(title);
    card.appendChild(heading);
  }
  if (description) {
    const copy = document.createElement('span');
    copy.className = 'sfoc-standalone-state-text';
    copy.textContent = String(description);
    card.appendChild(copy);
  }
  if (action && typeof action.onClick === 'function') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'sfoc-standalone-state-action';
    button.textContent = String(action.label || '');
    button.addEventListener('click', action.onClick);
    card.appendChild(button);
  }

  surface.appendChild(card);
  host.appendChild(surface);
  return card;
}
