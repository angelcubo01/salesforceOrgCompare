import { parseApexDebugLog } from '../apexLogParser.js';
import { buildPackageXmlFromSelection } from '../packageXmlBuilder.js';

export const LOGI_WORKFLOWS = Object.freeze({
  investigate: ['logi.apex-log-viewer', 'logi.debug-log', 'logi.apex-tests', 'logi.anonymous-apex'],
  compare: ['logi.comparator', 'logi.metadata-type-compare'],
  impact: ['logi.dependency-explorer', 'logi.object-describe', 'logi.code-edit', 'logi.apex-source-viewer', 'logi.flow-analyzer', 'logi.permission-diff', 'logi.permission-access'],
  package: ['logi.package-xml', 'logi.comparator', 'logi.metadata-type-compare', 'logi.deploy-status'],
  permissions: ['logi.permission-diff', 'logi.permission-access'],
  test: ['logi.code-edit', 'logi.apex-source-viewer', 'logi.apex-tests']
});

export const LOGI_API_NAME = /^[a-z][a-z0-9_]*$/i;
export const LOGI_SF_ID = /^(?:[a-z0-9]{15}|[a-z0-9]{18})$/i;
export const LOGI_ACCESS_ACTIONS = ['Read', 'Create', 'Edit', 'Delete'];

export function detectLogiWorkflow(value) {
  const text = String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim().replace(/^[¿¡]+/, '');
  if (/^(?:investiga\b|investigate\b|diagnostica (?:el |este )?(?:error|fallo)|system\.\w+exception:)/.test(text) ||
      /(?:^|\n)\d{2}:\d{2}:\d{2}[^\n]*\|(?:exception_thrown|fatal_error)\|/.test(text)) return 'investigate';
  if (/^(?:explica|resume|explain|summari[sz]e)\b.*\b(?:comparacion|diferencias|comparison|differences|diff)\b/.test(text)) return 'compare';
  if (/^(?:compara|compare)\b.*\b(?:orgs?|sandbox|production|produccion|metadata|metadatos)\b/.test(text)) return 'compare';
  if (/^(?:que podria romper|analiza el impacto|analisis de impacto|what (?:could|would) break|analy[sz]e (?:the )?impact)\b/.test(text)) return 'impact';
  if (/^(?:(?:prepara|prepare|valida|validate)\b.*\b(?:despliegue|paquete|deployment|package)\b|(?:consulta|revisa|check)\b.*\b(?:validacion|validation)\b)/.test(text)) return 'package';
  if (/^(?:diagnostica (?:los )?permisos|diagnose (?:user )?(?:access|permissions))\b/.test(text) ||
      /^(?:por que\b.*\b(?:puede|tiene)\b.*\b(?:editar|leer|borrar|crear|acceso)|why\b.*\b(?:access|edit|read|delete|create)\b)/.test(text)) return 'permissions';
  if (/^(?:genera|crea|escribe|generate|create|write|draft)\b.*\b(?:test|tests|prueba|pruebas)\b/.test(text)) return 'test';
  return '';
}

export function buildLogiInvestigation(logText, parsed) {
  const raw = String(logText || '');
  const log = parsed || (raw.includes('|') ? parseApexDebugLog(raw) : null);
  const issues = (log?.issues || []).slice(0, 15).map(({ event, line, message, detail }) => ({
    event, line, message: String(message || detail || '').slice(0, 500)
  }));
  const scoped = log?.scopedExecution;
  const stackText = scoped ? raw.split(/\r?\n/).slice(scoped.startLine - 1, scoped.endLine).join('\n') : raw;
  const frames = [];
  for (const match of stackText.matchAll(/\b(Class|Trigger)\.([\w.]+):\s*line\s+(\d+)/gi)) {
    const [type, identifier] = match.slice(1);
    const parts = identifier.split('.');
    const name = type.toLowerCase() === 'class' ? parts.at(parts.length > 1 ? -2 : -1) : parts[0];
    const namespace = type.toLowerCase() === 'class' && parts.length > 2 ? parts[0] : '';
    frames.push({ type: type.toLowerCase() === 'class' ? 'ApexClass' : 'ApexTrigger', name, namespace, line: Number(match[3]) });
    if (frames.length === 12) break;
  }
  const flowUnits = (log?.codeUnits || []).filter((item) => /flow/i.test(item.label || ''))
    .map(({ line, label }) => ({ line, event: 'CODE_UNIT_STARTED', detail: label }));
  const automation = [...(log?.workflows || []), ...(log?.validations || []), ...flowUnits].sort((a, b) => a.line - b.line).slice(0, 20)
    .map(({ event, line, detail, name, status }) => ({ event, line, detail: String(detail || name || '').slice(0, 350), status }));
  return {
    issues, frames, automation, limitPeak: log?.limitPeak || {},
    excerpt: issues.length ? '' : stackText.slice(0, 900),
    hasLog: Boolean(log)
  };
}

const memberKey = (type, name) => `${type}:${name}`.toLowerCase();

export function filterLogiComparison(rows, { object = '', team, deployment } = {}) {
  const objectName = object.trim().toLowerCase();
  return rows.filter(({ type, name, objectApiName, status }) => {
    const key = memberKey(type, name);
    return status !== 'match' &&
      (!objectName || (objectApiName || name.split('.')[0]).toLowerCase() === objectName) &&
      (!team || team.has(key)) && (!deployment || deployment.has(key));
  });
}

export function logiMemberKeys(rows) {
  return new Set(rows.map(({ type, name }) => memberKey(type, name)));
}

export function parseLogiPackageMembers(text) {
  const members = new Map();
  const lines = String(text || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length || lines.length > 500) throw new Error('PACKAGE_MEMBERS');
  for (const line of lines) {
    const match = /^([a-z][a-z0-9_]*):\s*([^<>*\\:\x00-\x1f&]+)$/i.exec(line);
    const name = match?.[2].trim();
    if (!name || name.length > 255 || name.startsWith('/') || name.split('/').some((part) => !part || part === '..' || part === '.')) {
      throw new Error('PACKAGE_MEMBERS');
    }
    if (!members.has(match[1])) members.set(match[1], new Set());
    members.get(match[1]).add(name);
  }
  return members;
}

export function logiMemberLines(members) {
  return [...members].flatMap(([type, names]) => [...names].map((name) => `${type}:${name}`)).sort();
}

export function buildLogiPackageManifest(text, version) {
  const apiVersion = String(version || '');
  if (!/^\d{2,3}\.0$/.test(apiVersion)) throw new Error('PACKAGE_VERSION');
  return buildPackageXmlFromSelection(parseLogiPackageMembers(text), apiVersion);
}

/** Read the explicit members of a Salesforce retrieve manifest. */
export function readLogiManifestMembers(xml) {
  const raw = String(xml || '');
  if (!/<(?:\w+:)?Package\b/i.test(raw) || /<!DOCTYPE|<!ENTITY/i.test(raw)) throw new Error('PACKAGE_ARCHIVE_MISMATCH');
  const lines = [...raw.matchAll(/<types\b[^>]*>([\s\S]*?)<\/types>/g)].flatMap(([, block]) => {
    const type = /<name>([^<]+)<\/name>/.exec(block)?.[1]?.trim();
    return [...block.matchAll(/<members>([^<]+)<\/members>/g)].map(([, name]) => `${type || ''}:${name.trim().replace(/&quot;/g, '"').replace(/&apos;/g, "'")}`);
  });
  return parseLogiPackageMembers(lines.join('\n'));
}

export function inspectLogiTestDraft(raw, originalName = '') {
  const code = String(raw || '').trim();
  const tokens = code.replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|'(?:\\.|[^'\\])*'/g, ' ');
  const name = /^\s*@isTest\b(?:\s*\([^)]*\))?\s*(?:(?:private|public|global|with|without|inherited|sharing)\s+)*class\s+([a-z]\w*)\b/i.exec(tokens)?.[1];
  if (!name || code.length > 128_000 || /seeAllData\s*=\s*true/i.test(tokens) ||
      name.toLowerCase() === originalName.toLowerCase() || !/(?:\btestMethod|@isTest)\b/i.test(tokens.slice(tokens.indexOf('{')))) return null;
  return { name, code };
}

export function summarizeLogiPermissions({ objectRows = [], fieldRows = [], action, hasField, record,
  expectsRecord = false, sourcesComplete = false, fieldHasNoFls = false, broadGrants = [] }) {
  const permission = `Permissions${action}`;
  const objectGrants = [...objectRows.filter((row) => row[permission] === true ||
    (['Read', 'Edit', 'Delete'].includes(action) && row.PermissionsModifyAllRecords === true) ||
    (action === 'Read' && row.PermissionsViewAllRecords === true)), ...broadGrants];
  const fieldKey = action === 'Create' ? 'PermissionsEdit' : permission;
  const fieldGrants = fieldRows.filter((row) => row[fieldKey] === true);
  if (action === 'Read') fieldGrants.push(...objectRows.filter((row) => row.PermissionsViewAllFields === true));
  const resultFor = (grants) => grants.some(({ verified }) => verified === true) ? 'granted'
    : grants.length || !sourcesComplete ? 'unknown' : 'notGranted';
  return {
    object: resultFor(objectGrants),
    field: !hasField || fieldHasNoFls ? 'notApplicable' : resultFor(fieldGrants),
    record: !expectsRecord ? 'notApplicable' : record?.[`Has${action}Access`] === true ? 'granted'
      : record?.[`Has${action}Access`] === false ? 'notGranted' : 'unknown'
  };
}
