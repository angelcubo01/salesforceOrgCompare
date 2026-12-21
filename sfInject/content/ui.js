/** Utilidades UI compartidas del content script sfInject. */

const TOAST_APP_NAME = 'Salesforce Org Compare';
const SVG_NS = 'http://www.w3.org/2000/svg';
const TOAST_ICON_PATHS = {
  error: ['M12 8v5', 'M12 16.5h.01', 'M10.3 3.9 2.6 17.2A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0z'],
  success: ['M20 6 9 17l-5-5'],
  info: ['M12 11v5', 'M12 7.5h.01', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z']
};

/**
 * @param {string} status
 */
export function setInjectStatus(status) {
  try {
    document.documentElement?.setAttribute('data-sfoc-inject-status', status);
  } catch {
    /* ignore */
  }
}

function createToastIcon(doc, kind) {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'sfoc-inject-toast-icon');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of TOAST_ICON_PATHS[kind] || TOAST_ICON_PATHS.info) {
    const path = doc.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}

function createToastBrand(doc) {
  const brand = doc.createElement('div');
  brand.className = 'sfoc-inject-toast-brand';
  const logo = doc.createElement('img');
  logo.className = 'sfoc-inject-toast-logo';
  logo.alt = '';
  logo.setAttribute('aria-hidden', 'true');
  try {
    logo.src = chrome.runtime.getURL('icons/icon-32.png');
  } catch {
    /* sin contexto de extensión: se muestra solo el título */
  }
  const title = doc.createElement('span');
  title.className = 'sfoc-inject-toast-title';
  title.textContent = TOAST_APP_NAME;
  brand.append(logo, title);
  return brand;
}

function buildToast(doc, kind, message, leading) {
  const el = doc.createElement('div');
  el.className = `sfoc-inject-toast sfoc-inject-toast--${kind}`;
  el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  const body = doc.createElement('div');
  body.className = 'sfoc-inject-toast-body';
  const text = doc.createElement('span');
  text.className = 'sfoc-inject-toast-message';
  text.textContent = message;
  body.append(leading, text);
  el.append(createToastBrand(doc), body);
  return el;
}

/** Apila los avisos abajo a la derecha sin taparse entre sí. */
function toastHost(doc) {
  let host = doc.querySelector('.sfoc-inject-toast-stack');
  if (!host) {
    host = doc.createElement('div');
    host.className = 'sfoc-inject-toast-stack';
    doc.body.appendChild(host);
  }
  return host;
}

function removeToast(el) {
  const host = el.parentElement;
  el.remove();
  if (host?.classList.contains('sfoc-inject-toast-stack') && !host.childElementCount) host.remove();
}

/**
 * @param {string} message
 * @param {boolean} [isError]
 */
export function showInjectToast(message, isError = false) {
  try {
    const doc = document;
    if (!doc.body) return;
    const kind = isError ? 'error' : 'success';
    const el = buildToast(doc, kind, message, createToastIcon(doc, kind));
    toastHost(doc).appendChild(el);
    setTimeout(() => removeToast(el), isError ? 6000 : 4000);
  } catch {
    /* fail silent */
  }
}

/** Muestra un aviso de progreso y devuelve una función para retirarlo. */
export function showInjectLoadingToast(message) {
  try {
    const doc = document;
    if (!doc.body) return () => {};
    const spinner = doc.createElement('span');
    spinner.className = 'sfoc-inject-toast-spinner';
    spinner.setAttribute('aria-hidden', 'true');
    const el = buildToast(doc, 'loading', message, spinner);
    toastHost(doc).appendChild(el);
    return () => removeToast(el);
  } catch {
    return () => {};
  }
}
