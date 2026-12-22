/**
 * Structural view of a failed Salesforce API call.
 *
 * Errors thrown by the Salesforce helpers carry their data in different ways:
 * `throwWithSalesforceRestError` sets `status` + `salesforceErrorCode`, several
 * helpers only set `status`, and the rest only embed it in the message text
 * (`DML update failed: 400 [...]`). This module reads every shape so the error
 * telemetry policy can tell "Salesforce/org/user rejected the request" apart from
 * "our code is broken" without depending on one message format.
 */

/** Salesforce error codes that mean the request we built was malformed. */
export const OWN_REQUEST_FAULT_CODES = Object.freeze(new Set(['MALFORMED_QUERY', 'JSON_PARSER_ERROR']));

/**
 * Handlers whose Salesforce requests are 100 % built by the extension from fixed
 * templates (no SOQL, path, body or filter typed by the user). Only for these can
 * a "malformed request" answer be our fault. Anything that runs user-supplied or
 * user-selected text (Query/REST explorer, Anonymous Apex, DML, describe, deploy,
 * retrieve, permissions, trace flags, test class filters) must stay out.
 */
export const OWN_REQUEST_HANDLERS = Object.freeze(
  new Set([
    'quickOpen:buildIndex',
    'orgLimits:get',
    'salesforce:serverTime',
    'apexTests:pollRuns',
    'apexTests:getOtherQueueJobs',
    'apexTests:getRunFailures'
  ])
);

/** @param {unknown} handlerType */
export function isOwnRequestHandler(handlerType) {
  return typeof handlerType === 'string' && OWN_REQUEST_HANDLERS.has(handlerType);
}

const KNOWN_SF_CODES = [
  'MALFORMED_QUERY',
  'JSON_PARSER_ERROR',
  'INVALID_FIELD',
  'INVALID_TYPE',
  'INVALID_SESSION_ID',
  'INSUFFICIENT_ACCESS_OR_READONLY',
  'INSUFFICIENT_ACCESS_ON_CROSS_REFERENCE_ENTITY',
  'INSUFFICIENT_ACCESS',
  'NOT_FOUND',
  'ENTITY_IS_DELETED',
  'REQUIRED_FIELD_MISSING',
  'FIELD_CUSTOM_VALIDATION_EXCEPTION',
  'FIELD_INTEGRITY_EXCEPTION',
  'DUPLICATE_VALUE',
  'STRING_TOO_LONG',
  'REQUEST_LIMIT_EXCEEDED',
  'API_DISABLED_FOR_ORG',
  'API_CURRENTLY_DISABLED',
  'FUNCTIONALITY_NOT_ENABLED',
  'UNABLE_TO_LOCK_ROW',
  'QUERY_TIMEOUT',
  'EXCEEDED_ID_LIMIT',
  'INVALID_QUERY_LOCATOR',
  'INVALID_OPERATION',
  'INVALID_CROSS_REFERENCE_KEY'
];
const KNOWN_SF_CODE_RE = new RegExp(`\\b(${KNOWN_SF_CODES.join('|')})\\b`);
const JSON_ERROR_CODE_RE = /"errorCode"\s*:\s*"([A-Z][A-Z0-9_]{2,63})"/;

/** Message shapes of the ad-hoc `throw new Error(...)` built from an HTTP failure. */
const SF_HTTP_MESSAGE_PATTERNS = [
  /\bDML \w+ failed: \d{3}/,
  /\b(?:Tooling )?(?:PATCH|DELETE|POST|GET|PUT)\b[^:\n]{0,120}: \d{3}\b/,
  /\bDescribe [^\n]{0,80} failed: \d{3}/,
  /\bLayout fetch failed: \d{3}/,
  /\bMetadata SOAP call failed/i,
  /\bSOAP [^\n]{0,40} failed: HTTP \d{3}/,
  /\bexecuteAnonymous SOAP failed/i,
  /\bBulk \w+ failed: \d{3}/,
  /\buserinfo: HTTP \d{3}/,
  /\b(?:Org|Limits) query failed: \d{3}/,
  /\bAPI \/services\/data: \d{3}/,
  /\bTraceFlag DELETE: HTTP/,
  /\bTooling query failed \(\d{3}\)/,
  /\bApexLog Body: HTTP/,
  /\b[A-Za-z ]{1,40} failed: \d{3}\b/
];

/** @param {unknown} v */
function httpStatusOf(v) {
  const n = Number(v);
  return Number.isInteger(n) && n >= 100 && n <= 599 ? n : 0;
}

/**
 * @param {unknown} error
 * @returns {{ isSalesforceApi: boolean, status: number, errorCode: string, soapFault: boolean }}
 */
export function getSalesforceErrorInfo(error) {
  const e = error && typeof error === 'object' ? /** @type {Record<string, any>} */ (error) : {};
  const message = String(e.message ?? (typeof error === 'string' ? error : ''));

  const status = httpStatusOf(e.status);
  const soapFault = e.soapFault === true;

  let errorCode = '';
  if (typeof e.salesforceErrorCode === 'string') errorCode = e.salesforceErrorCode;
  if (!errorCode && Array.isArray(e.body) && typeof e.body[0]?.errorCode === 'string') {
    errorCode = e.body[0].errorCode;
  }
  if (!errorCode) errorCode = JSON_ERROR_CODE_RE.exec(message)?.[1] || '';
  if (!errorCode) errorCode = KNOWN_SF_CODE_RE.exec(message)?.[1] || '';

  const messageMatchesHttp = SF_HTTP_MESSAGE_PATTERNS.some((re) => re.test(message));

  return {
    isSalesforceApi: !!(status || soapFault || errorCode || messageMatchesHttp),
    status,
    errorCode: errorCode.slice(0, 64),
    soapFault
  };
}

/**
 * Failures that come from what the user typed or chose, not from our code:
 * bad input, missing selection, unsaved org, out-of-range dates...
 * @param {string} text
 */
export function isUserInputValidationText(text) {
  const hay = String(text || '');
  if (!hay) return false;
  return (
    /^(?:Org not saved|Missing [\w .-]{1,60}|Invalid [\w .-]{1,60}|Organization not found|Trace flag not found|Not a USER_DEBUG trace|Could not create trace flag|No API versions)\b/i.test(
      hay.trim()
    ) ||
    /\b(?:End date must be after start date|Trace window cannot exceed \d+ hours)\b/.test(hay)
  );
}
