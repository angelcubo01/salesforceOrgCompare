/**
 * Resumen de Trust para la home: solo orgs con sesión de Salesforce activa.
 * Las orgs con sesión caducada no se consultan ni se muestran en la home.
 * Sin DOM ni chrome.*, testeable en Node.
 */

import { deriveTrustHealth, isMaintenanceInProgress, parseNextMaintenance } from './trustStatusApi.js';
import { buildOrgPicklistLabel } from './orgPrefs.js';

/**
 * @typedef {{
 *   orgId: string,
 *   name: string,
 *   companyName: string,
 *   isSandbox: boolean,
 *   instanceKey: string,
 *   apiVersion: string,
 *   healthLevel: 'operational' | 'minor' | 'major' | 'maintenance' | 'unknown',
 *   healthStatus: string,
 *   activeIncidentCount: number,
 *   maintenanceInProgress: boolean,
 *   nextMaintenanceStart: string | null,
 *   nextMaintenanceEnd: string | null,
 *   nextMaintenanceName: string
 * }} HomeTrustOrgSummary
 */

/** Versión de API que la org tiene en la conexión: la sonda en vivo manda y, si no, la guardada. */
function resolveApiVersion(row) {
  const live = row?.liveApiVersion;
  if (live) return String(live);
  const saved = row?.saved?.apiVersion;
  return saved ? String(saved) : '';
}

/**
 * Convierte una fila de environmentStatus:getAll en el resumen de la home.
 * `name` es el nombre con el que el usuario guardó la org (alias, grupo y etiqueta);
 * `companyName` es el de Salesforce, que puede repetirse entre orgs de la misma empresa.
 * @param {Record<string, unknown>} row
 * @param {number} [now]
 * @param {{ aliases?: Record<string, string>, groups?: Record<string, string> }} [extras]
 * @returns {HomeTrustOrgSummary | null} null si la sesión no está activa.
 */
export function summarizeTrustRow(row, now = Date.now(), extras = {}) {
  if (!row || row.auth !== 'active') return null;
  const trust = row.trust && typeof row.trust === 'object' ? row.trust : null;
  const health = deriveTrustHealth(trust?.status);
  const next = parseNextMaintenance(trust, now);
  const maintenanceInProgress = Array.isArray(trust?.Maintenances || trust?.maintenances)
    ? (trust.Maintenances || trust.maintenances).some((item) => isMaintenanceInProgress(item, now))
    : false;
  const saved = row.saved && typeof row.saved === 'object' ? row.saved : {};
  const orgId = String(row.orgId || saved.id || '');
  const companyName = String(row.sf?.name || '').trim();
  const savedName = buildOrgPicklistLabel({ ...saved, id: orgId }, extras);
  return {
    orgId,
    name: savedName,
    companyName: companyName && companyName !== savedName ? companyName : '',
    isSandbox: typeof row.sf?.isSandbox === 'boolean' ? row.sf.isSandbox : !!saved.isSandbox,
    instanceKey: String(row.instanceKey || ''),
    apiVersion: resolveApiVersion(row),
    healthLevel: health.level,
    healthStatus: health.status,
    activeIncidentCount: Number(row.activeIncidentCount || 0),
    maintenanceInProgress,
    nextMaintenanceStart: next?.plannedStartTime || null,
    nextMaintenanceEnd: next?.plannedEndTime || null,
    nextMaintenanceName: next?.name || ''
  };
}

/**
 * Resumen para la home a partir de todas las filas del panel de entornos.
 * @param {Record<string, unknown>[]} rows
 * @param {number} [now]
 * @param {{ aliases?: Record<string, string>, groups?: Record<string, string> }} [extras]
 * @returns {HomeTrustOrgSummary[]}
 */
export function buildHomeTrustSummaries(rows, now = Date.now(), extras = {}) {
  return (Array.isArray(rows) ? rows : [])
    .map((row) => summarizeTrustRow(row, now, extras))
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Estado global de las apps según las orgs conectadas: lo peor que haya en cualquiera.
 * @param {HomeTrustOrgSummary[]} summaries
 * @returns {'operational' | 'minor' | 'major' | 'maintenance' | 'unknown' | 'empty'}
 */
export function worstHealth(summaries) {
  if (!summaries.length) return 'empty';
  const rank = { major: 4, minor: 3, maintenance: 2, unknown: 1, operational: 0 };
  return summaries.reduce((worst, item) => ((rank[item.healthLevel] ?? 1) > (rank[worst] ?? 0) ? item.healthLevel : worst), 'operational');
}

/** Ventana en la que una actualización programada se considera "próxima" y merece avisarse. */
export const UPCOMING_UPDATE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Línea de estado para la tarjeta principal: "todo OK" o lo más reseñable, por orden de gravedad.
 * @param {HomeTrustOrgSummary[]} summaries
 * @param {number} [now]
 * @returns {{ kind: 'empty' | 'ok' | 'incident' | 'maintenance' | 'upcoming', level: string, count: number, orgs: string[], when: string | null }}
 */
export function buildHeroStatus(summaries, now = Date.now()) {
  const list = Array.isArray(summaries) ? summaries : [];
  if (!list.length) return { kind: 'empty', level: 'empty', count: 0, orgs: [], when: null };
  const names = (items) => items.map((item) => item.name || item.orgId);
  const incidents = list.filter((item) => item.healthLevel === 'major' || item.healthLevel === 'minor' || item.activeIncidentCount > 0);
  if (incidents.length) {
    const level = incidents.some((item) => item.healthLevel === 'major') ? 'major' : 'minor';
    return { kind: 'incident', level, count: incidents.length, orgs: names(incidents), when: null };
  }
  const inMaintenance = list.filter((item) => item.maintenanceInProgress || item.healthLevel === 'maintenance');
  if (inMaintenance.length) return { kind: 'maintenance', level: 'maintenance', count: inMaintenance.length, orgs: names(inMaintenance), when: null };
  const startOf = (item) => Date.parse(item.nextMaintenanceStart || '');
  const upcoming = list
    .filter((item) => { const at = startOf(item); return Number.isFinite(at) && at > now && at - now <= UPCOMING_UPDATE_WINDOW_MS; })
    .sort((a, b) => startOf(a) - startOf(b));
  if (upcoming.length) return { kind: 'upcoming', level: 'operational', count: upcoming.length, orgs: names(upcoming), when: upcoming[0].nextMaintenanceStart };
  return { kind: 'ok', level: 'operational', count: list.length, orgs: [], when: null };
}
