/**
 * Light, dependency-free helpers shared by the wave-2 Logi prompts (service worker safe) and the
 * wave-2 context builders (UI): limits, risky-permission lists and secret / PII redaction.
 * Owned by the wave-2 workstream. No DOM, no chrome.*, no network.
 */

export const LOGI_NO_CONTEXT = 'LOGI_NO_CONTEXT';

export function noContext() {
  return new Error(LOGI_NO_CONTEXT);
}

export const WAVE2_LIMITS = Object.freeze({
  maxHunks: 40,
  maxLinesPerHunk: 40,
  maxDiffChars: 18_000,
  maxLineChars: 240,
  maxValueChars: 160,
  listItems: 80,
  fieldItems: 40,
  setupItems: 80,
  rows: 120,
  recordRows: 80,
  assignments: 80,
  hits: 40,
  accessChanges: 150,
  diffAlgorithmChars: 400_000,
  permissionXmlChars: 4_000_000
});

/** System permissions that are always critical when granted. */
export const RISKY_SYSTEM_PERMISSIONS = Object.freeze([
  'ModifyAllData',
  'ViewAllData',
  'ManageUsers',
  'AuthorApex',
  'CustomizeApplication',
  'ManageProfilesPermissionsets',
  'AssignPermissionSets',
  'ManageInternalUsers',
  'ManageRoles',
  'ModifyMetadata',
  'ResetPasswords',
  'ManageEncryptionKeys',
  'ViewEncryptedData',
  'BulkApiHardDelete',
  'DataExport',
  'ManageAuthProviders',
  'ManageCertificates',
  'ManageSandboxes'
]);

/** Powerful but not automatically critical. */
export const ELEVATED_SYSTEM_PERMISSIONS = Object.freeze([
  'ViewAllProfiles',
  'ViewAllUsers',
  'ManageSharing',
  'ManageDataIntegrations',
  'ManageCustomPermissions',
  'ApiEnabled',
  'ViewSetup'
]);

const CRITICAL_SET = new Set(RISKY_SYSTEM_PERMISSIONS.map((n) => n.toLowerCase()));
const ELEVATED_SET = new Set(ELEVATED_SYSTEM_PERMISSIONS.map((n) => n.toLowerCase()));

/** @param {unknown} name @returns {'critical'|'elevated'|null} */
export function classifySystemPermission(name) {
  const key = String(name ?? '').trim().toLowerCase();
  if (CRITICAL_SET.has(key)) return 'critical';
  if (ELEVATED_SET.has(key)) return 'elevated';
  return null;
}

/* ---------------------------------------------------------------------------------------- */
/* Redaction helpers                                                                        */
/* ---------------------------------------------------------------------------------------- */

const SECRET_PATTERNS = [
  /\bBearer\s+[A-Za-z0-9._~+/=-]{6,}/gi,
  /\b(?:sid|sessionid|session_id|jsessionid|access_token|refresh_token|id_token|client_secret|api[_-]?key|apikey|auth[_-]?token|token|secret|password|passwd|pwd)\b["']?\s*[=:]\s*["']?[^\s"'&,;<>]{3,}/gi,
  /\b(?:sk|rk|pk)[-_][A-Za-z0-9_-]{12,}/g,
  /\bAIza[0-9A-Za-z_-]{20,}/g,
  /\b00D[A-Za-z0-9]{12}(?:[A-Za-z0-9]{3})?![A-Za-z0-9._]{16,}/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{6,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g
];

/** XML elements whose name says they hold a secret: <clientSecret>value</clientSecret>. */
const SECRET_XML_RE =
  /(<[A-Za-z]*(?:[Pp]assword|[Ss]ecret|[Tt]oken|[Aa]pi[_-]?[Kk]ey|[Pp]rivate[Kk]ey|[Cc]redential)[A-Za-z]*>)[^<]+(<\/)/g;

/** Removes credentials and tokens from free text. */
export function scrubSecrets(text) {
  let out = String(text ?? '');
  for (const re of SECRET_PATTERNS) out = out.replace(re, '[REDACTED]');
  out = out.replace(SECRET_XML_RE, '$1[REDACTED]$2');
  return out;
}

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const IBAN_RE = /\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/g;
// '.' is deliberately NOT a separator here, so decimals (1234567.89) and versions are never masked.
const PHONE_RE = /(?<![\w.@])\+?\(?\d[\d\s()-]{6,}\d(?![\w@])/g;
const DOTTED_PHONE_RE = /(?<![\w.])\d{3}\.\d{3}\.\d{3,4}(?![\w.])/g;

/** Masks e-mails, IBANs and phone numbers (record-data and config values). */
export function maskPii(text) {
  return String(text ?? '')
    .replace(EMAIL_RE, '[email]')
    .replace(IBAN_RE, '[iban]')
    .replace(DOTTED_PHONE_RE, '[phone]')
    .replace(PHONE_RE, (match) => {
      if (/^\d{4}-\d{2}-\d{2}/.test(match)) return match; // ISO dates are meaningful
      const digits = match.replace(/\D/g, '');
      if (digits.length < 9) return match;
      if (!/[\s()+-]/.test(match)) return match; // bare long numbers are not phones
      return '[phone]';
    });
}

const SENSITIVE_FIELD_RE =
  /(?:api[_-]?key|secret|token|password|passwd|pwd|credential|private[_-]?key|authorization|cookie|sessionid|client[_-]?secret|\bssn\b|iban|card[_-]?number)/i;

/** @param {unknown} name */
export function isSensitiveFieldName(name) {
  return SENSITIVE_FIELD_RE.test(String(name ?? ''));
}

/** @param {unknown} value @param {number} max */
export function truncate(value, max) {
  const s = String(value ?? '');
  return s.length > max ? `${s.slice(0, Math.max(0, max - 1))}…` : s;
}

export function safeJson(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/**
 * Cleans a field value before it can cross the provider boundary: sensitive field names are
 * fully redacted, everything else is PII-masked, secret-scrubbed and truncated.
 * @param {unknown} value
 * @param {string} [fieldName]
 * @param {number} [max]
 * @returns {string | null}
 */
export function cleanValue(value, fieldName = '', max = WAVE2_LIMITS.maxValueChars) {
  if (value === null || value === undefined) return null;
  if (fieldName && isSensitiveFieldName(fieldName)) return '[REDACTED]';
  const raw = typeof value === 'string' ? value : typeof value === 'object' ? safeJson(value) : String(value);
  return truncate(scrubSecrets(maskPii(raw)), max);
}

/** @template T @param {T[]} list @param {number} n */
export function cap(list, n) {
  const arr = Array.isArray(list) ? list : [];
  return { items: arr.slice(0, n), omitted: Math.max(0, arr.length - n) };
}

export function base(surfaceId, extra) {
  return { schemaVersion: 1, surfaceId, ...extra };
}

export function pct(value) {
  return Number.isFinite(value) ? Math.round(value * 10) / 10 : null;
}

