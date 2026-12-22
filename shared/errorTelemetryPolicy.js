/**
 * Clasificación central de errores para telemetría PostHog.
 *
 *   benign       → descartar (ruido de Monaco/Dockview/ciclo de vida)
 *   operational  → descartar (culpa del usuario, de la org, de Salesforce o de la red)
 *   bug          → `$exception` (fallo de código de la extensión o petición propia mal formada)
 *
 * `operational` ya no se envía a ningún sitio: se mantiene como categoría para que
 * los llamadores y los tests distingan "descartado por ruido" de "descartado por no
 * ser culpa nuestra".
 *
 * Orden: force_bug → Logi esperado → benigno → petición propia mal formada →
 * usuario/org/red/Salesforce → regla por origen:
 *   - error manejado (`error_handled=1`): solo es bug si se identifica como fallo de
 *     código propio (TypeError, ReferenceError...). Cualquier otro se descarta.
 *   - error no capturado: bug salvo lo descartado antes (equivale a lo que Chrome
 *     mostraría en la página de errores de la extensión).
 */

import { extractLogiReasonCode, isLogiExpectedError } from './logi/logiErrors.js';
import {
  OWN_REQUEST_FAULT_CODES,
  getSalesforceErrorInfo,
  isUserInputValidationText
} from './salesforceErrorInfo.js';

/** @typedef {'benign' | 'operational' | 'bug'} ErrorTelemetryCategory */

/** @param {unknown} error */
export function isMonacoCanceledError(error) {
  if (!error) return false;
  if (error instanceof Error) {
    return error.name === 'Canceled' || error.message === 'Canceled';
  }
  const text = String(error);
  return text === 'Canceled' || text.includes('Canceled: Canceled');
}

/** @param {unknown} error */
export function isMonacoDisposedError(error) {
  if (!error) return false;
  const text = error instanceof Error ? `${error.name}\n${error.message}` : String(error);
  return (
    text.includes('InstantiationService has been disposed') ||
    text.includes('TextModel got disposed') ||
    text.includes('DisposableStore has been disposed')
  );
}

/** @type {ReadonlySet<string>} */
export const OPERATIONAL_REASON_CODES = new Set([
  'NO_SID',
  'UNTRUSTED_SENDER',
  'NOT_FOUND',
  'cancelled',
  'INVALID_PAYLOAD',
  'UNKNOWN_MESSAGE',
  'FEATURE_CONTROL_BLOCKED',
  'MISSING_LOG_ID',
  'ORG_NOT_SAVED'
]);

const MONACO_PATH_MARKERS = [
  'workerMain.js',
  'vs/base/worker',
  'vs/editor/editor.main',
  'monaco-editor/min/vs/'
];

const DOCKVIEW_PATH_MARKERS = ['dockview-core', 'vendor/dockview-core'];

const BENIGN_MESSAGE_MARKERS = [
  'ResizeObserver loop',
  'no diff result available',
  'Illegal value for lineNumber',
  'InstantiationService has been disposed',
  'DisposableStore has been disposed',
  'TextModel got disposed before DiffEditorWidget',
  'Receiving end does not exist',
  'Extension context invalidated',
  'The message port closed before a response was received',
  "Failed to execute 'appendChild' on 'Node'",
  'parentElement'
];

const OPERATIONAL_MESSAGE_MARKERS = [
  'Test already enqueued',
  'Session expired',
  'Session expired or invalid',
  'No session',
  'Authenticate and retry',
  'Request failed. Please retry',
  'package.xml vacío',
  'ApexTestQueueServlet'
];

/**
 * Fallos de red, Salesforce o validación de entrada que no son bugs de aplicación.
 * @param {string} text
 */
export function isSalesforceOrNetworkOperationalText(text) {
  const hay = String(text || '');
  if (!hay) return false;

  if (
    hay.includes('Failed to fetch') ||
    hay.includes('NetworkError') ||
    hay.includes('ERR_CONNECTION') ||
    hay.includes('ERR_NETWORK') ||
    hay.includes('ERR_INTERNET_DISCONNECTED')
  ) {
    return true;
  }

  if (
    hay.includes('Metadata retrieve finished without ZIP') ||
    hay.includes('Metadata SOAP call failed') ||
    hay.includes('Metadata retrieve agotó el tiempo de espera') ||
    hay.includes('Deploy agotó el tiempo de espera') ||
    hay.includes('package.xml sin bloques')
  ) {
    return true;
  }

  if (
    hay.includes('is not supported') ||
    /unknown exception occurred/i.test(hay) ||
    hay.includes('INVALID_SESSION_ID')
  ) {
    return true;
  }

  if (
    hay.includes('Bulk job failed') ||
    hay.includes('unknown version') ||
    hay.includes('InvalidUrl')
  ) {
    return true;
  }

  if (hay.includes('Message type not handled') || hay.includes('reload the extension')) {
    return true;
  }

  if (
    hay.includes('Trace is not active') ||
    hay.includes('ExpirationDate must be in the future') ||
    /maximum.*MB of debug logs/i.test(hay) ||
    hay.includes('Before you can edit trace flags') ||
    hay.includes('ApexLog Body: HTTP')
  ) {
    return true;
  }

  if (
    hay.includes('Could not load limits') ||
    hay.includes('Access from current IP address is not allowed') ||
    hay.includes('IP address is not allowed')
  ) {
    return true;
  }

  return false;
}

/**
 * @param {unknown} error
 * @returns {Error}
 */
export function toError(error) {
  if (error instanceof Error) return error;
  return new Error(String(error ?? 'unknown'));
}

/**
 * Nombre + mensaje (sin stack). Es lo que se usa para reconocer marcadores de texto:
 * mirar el stack completo hacía que una línea cualquiera (p. ej. un frame de Monaco
 * o la palabra `parentElement`) descartara un bug real de nuestro código.
 * @param {unknown} error
 * @param {Record<string, unknown>} [context]
 */
function errorText(error, context = {}) {
  const err = toError(error);
  return [err.name, err.message, String(context.message || '')].join('\n');
}

/** Primer frame del stack (`at fn (file:line:col)`), donde nació el error. */
function topStackFrame(err) {
  const stack = typeof err.stack === 'string' ? err.stack : '';
  for (const line of stack.split('\n')) {
    if (/^\s*at\s/.test(line)) return line.trim();
  }
  return '';
}

/**
 * Texto sobre el que se decide si un error es ruido benigno: nombre, mensaje y
 * solo el frame superior del stack.
 * @param {unknown} error
 * @param {Record<string, unknown>} [context]
 */
export function benignProbeText(error, context = {}) {
  const err = toError(error);
  return `${errorText(err, context)}\n${topStackFrame(err)}`;
}

/**
 * @param {string} text
 * @param {Record<string, unknown>} [context]
 */
export function isBenignErrorText(text, context = {}) {
  const hay = String(text || '');
  for (const m of BENIGN_MESSAGE_MARKERS) {
    if (hay.includes(m)) return true;
  }

  if (hay.includes('Canceled') || /\bCancellationError\b/.test(hay)) return true;
  if (/\bAbortError\b/.test(hay) || hay.includes('The user aborted a request')) return true;

  const filename = String(context.filename || '');
  if (filename) {
    for (const m of MONACO_PATH_MARKERS) {
      if (filename.includes(m)) return true;
    }
    if (filename.includes('monaco') && filename.includes('worker')) return true;
    for (const m of DOCKVIEW_PATH_MARKERS) {
      if (filename.includes(m)) return true;
    }
  }

  for (const m of MONACO_PATH_MARKERS) {
    if (hay.includes(m)) return true;
  }
  for (const m of DOCKVIEW_PATH_MARKERS) {
    if (hay.includes(m)) return true;
  }

  return false;
}

/** Errores de JavaScript que indican un fallo de nuestro código. */
const CODE_DEFECT_ERROR_NAMES = new Set(['TypeError', 'ReferenceError', 'RangeError', 'SyntaxError', 'EvalError', 'URIError']);

/**
 * `JSON.parse` / `res.json()` sobre una respuesta que no es JSON: casi siempre una
 * página HTML de login, de mantenimiento o de un proxy corporativo, no un bug.
 * @param {string} text
 */
function isNonJsonResponseParseText(text) {
  return (
    /\bis not valid JSON\b/.test(text) ||
    /Unexpected token '?<'?/.test(text) ||
    /Unexpected end of JSON input/.test(text) ||
    /JSON\.parse: unexpected character/.test(text)
  );
}

/**
 * Es un fallo de una petición que construimos nosotros, con plantilla fija, y que
 * Salesforce rechaza por mal formada. Solo cuenta si el llamador declara que la
 * operación es propia (`sfoc_own_request`), ver `OWN_REQUEST_HANDLERS`.
 * @param {unknown} error
 * @param {Record<string, unknown>} [context]
 */
export function isOwnMalformedRequest(error, context = {}) {
  if (context.sfoc_own_request !== true && context.sfoc_own_request !== 1) return false;
  const info = getSalesforceErrorInfo(error);
  const code = String(context.salesforceErrorCode || info.errorCode || '');
  return OWN_REQUEST_FAULT_CODES.has(code);
}

/**
 * Fallo causado por el usuario, la org, Salesforce o la red: nunca es culpa nuestra.
 * @param {unknown} error
 * @param {Record<string, unknown>} [context]
 */
export function isOperationalError(error, context = {}) {
  const reason = String(context.reason || context.sfoc_reason_code || '').trim();
  if (reason && OPERATIONAL_REASON_CODES.has(reason)) return true;

  if (context.ok === false || context.ok === 0) {
    if (reason) return true;
    if (context.operational === true || context.operational === 1) return true;
  }

  // Cualquier respuesta de error de Salesforce (HTTP, código o SOAP fault): la petición
  // llegó y Salesforce la rechazó por permisos, datos, límites, sesión o sintaxis.
  if (getSalesforceErrorInfo(error).isSalesforceApi) return true;
  if (Number(context.status) >= 400 || context.salesforceErrorCode) return true;

  const hay = errorText(error, context);
  for (const m of OPERATIONAL_MESSAGE_MARKERS) {
    if (hay.includes(m)) return true;
  }

  if (isSalesforceOrNetworkOperationalText(hay)) return true;
  // Solo para `Error` genéricos: un `SyntaxError: Invalid regular expression` es nuestro.
  if (!isCodeDefect(error) && isUserInputValidationText(toError(error).message)) return true;
  if (isNonJsonResponseParseText(hay)) return true;

  return false;
}

/**
 * Error manejado que identificamos como fallo de código propio. Los errores
 * genéricos (`new Error('...')`) lanzados al manejar una respuesta no cuentan:
 * son mensajes de estado para el usuario, no defectos.
 * @param {unknown} error
 */
function isCodeDefect(error) {
  const err = toError(error);
  return CODE_DEFECT_ERROR_NAMES.has(String(err.name || '')) || err.sfocBug === true;
}

/**
 * @param {unknown} error
 * @param {Record<string, unknown>} [context]
 * @returns {ErrorTelemetryCategory}
 */
export function classifyError(error, context = {}) {
  if (context.force_bug) return 'bug';
  // Logi entitlement outcomes are EXPECTED, never bugs: a user outside the PostHog
  // cohort (LogiEntitlementError / LOGI_NOT_ENTITLED) or with telemetry off is not an
  // incident, and must not become an $exception.
  if (isLogiExpectedError(error) || isLogiExpectedError(String(context.reason || ''))) {
    const code = extractLogiReasonCode(error) || extractLogiReasonCode(String(context.reason || ''));
    return code === 'LOGI_ENTITLEMENT_UNAVAILABLE' ? 'operational' : 'benign';
  }
  if (isBenignErrorText(benignProbeText(error, context), context)) return 'benign';
  if (isOwnMalformedRequest(error, context)) return 'bug';
  if (isOperationalError(error, context)) return 'operational';

  const handled = context.error_handled === 1 || context.error_handled === true;
  if (handled) return isCodeDefect(error) ? 'bug' : 'operational';

  return 'bug';
}

/**
 * @param {unknown} error
 * @param {Record<string, unknown>} [context]
 */
export function shouldReportAsBug(error, context = {}) {
  return classifyError(error, context) === 'bug';
}

/**
 * @param {unknown} error
 * @param {Record<string, unknown>} [context]
 */
export function shouldDropError(error, context = {}) {
  return classifyError(error, context) === 'benign';
}

/**
 * @param {ErrorEvent} event
 */
export function isBenignPageErrorEvent(event) {
  const message = String(event.message || '');
  const filename = String(event.filename || '');
  return isBenignErrorText(`${message}\n${filename}`, { filename });
}

/**
 * @param {PromiseRejectionEvent} event
 */
export function isBenignPageRejectionEvent(event) {
  const reason = event.reason;
  if (reason instanceof Error) {
    if (reason.name === 'Canceled' || reason.name === 'AbortError') return true;
    return isBenignErrorText(errorText(reason), {});
  }
  const text = reason?.toString?.() || String(reason || '');
  return isBenignErrorText(text, {});
}

/**
 * Propiedades extra para $exception de bugs reales.
 * @param {Record<string, unknown>} context
 */
export function bugExceptionContext(context = {}) {
  /** @type {Record<string, string | number | boolean>} */
  const out = { error_category: 'bug' };
  const reason = String(context.reason || context.sfoc_reason_code || '').trim();
  if (reason) out.sfoc_reason_code = reason.slice(0, 64);
  return out;
}
