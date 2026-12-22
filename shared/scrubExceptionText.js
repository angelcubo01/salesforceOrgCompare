/**
 * Removes customer data that can end up inside an error message or stack before it
 * is sent as `$exception`: Salesforce record/org IDs, e-mails, org hostnames and
 * long quoted values (record names, field values, SOQL literals).
 */

const SF_ID_RE = /\b(?:00[A-Za-z0-9]|0[1-9A-Za-z][A-Za-z0-9]|[1-9a-zA-Z][A-Za-z0-9]{2})[A-Za-z0-9]{12}(?:[A-Za-z0-9]{3})?\b/g;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const SF_HOST_RE = /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:my\.salesforce\.com|salesforce\.com|force\.com|salesforce-setup\.com|sfcrmapps\.com)\b/gi;
const LONG_QUOTED_RE = /(['"])((?:(?!\1).){12,200})\1/g;

/** @param {string} id */
function looksLikeSalesforceId(id) {
  // Real IDs mix letters and digits; this avoids masking plain long words and file names.
  return /[0-9]/.test(id) && /[A-Za-z]/.test(id);
}

/**
 * @param {unknown} value
 * @returns {string}
 */
export function scrubExceptionText(value) {
  let s = String(value ?? '');
  if (!s) return s;
  // Keep extension URLs and file paths readable: they are ours and carry no customer data.
  s = s.replace(SF_HOST_RE, '<sf-host>');
  s = s.replace(EMAIL_RE, '<email>');
  s = s.replace(SF_ID_RE, (m) => (looksLikeSalesforceId(m) ? '<sf-id>' : m));
  s = s.replace(LONG_QUOTED_RE, (_m, q) => `${q}<value>${q}`);
  return s;
}
