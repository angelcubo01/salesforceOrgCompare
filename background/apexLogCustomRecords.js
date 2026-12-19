/**
 * Registros de objetos de log personalizados (p. ej. Log__c) asociados a un ApexLog.
 * Solo lectura: emparejamos por ventana temporal (inicio del log → fin + margen), porque
 * los frameworks de logging no guardan el Id del ApexLog y muchos publican de forma asíncrona.
 */

import { sanitizeUiError } from '../shared/sanitizeUiError.js';

export const CUSTOM_LOG_WINDOW_BEFORE_MS = 1000;
/** Margen tras el fin del log para loggers que insertan vía platform events / queueables. */
export const CUSTOM_LOG_WINDOW_AFTER_MS = 60_000;
export const CUSTOM_LOG_MAX_RECORDS = 200;

/** @param {Date} d */
function soqlDateTime(d) {
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** @param {unknown} id */
function id15(id) {
  return String(id || '').slice(0, 15);
}

/**
 * Valor de un campo (admite rutas de relación como `CreatedBy.Name`).
 * @param {Record<string, unknown>} row
 * @param {string} path
 */
export function readFieldPath(row, path) {
  let cur = row;
  for (const part of String(path).split('.')) {
    if (cur == null || typeof cur !== 'object') return null;
    const key = Object.keys(cur).find((k) => k.toLowerCase() === part.toLowerCase());
    cur = key ? cur[key] : null;
  }
  if (cur == null) return null;
  if (typeof cur === 'object') return JSON.stringify(cur);
  return cur;
}

/**
 * @param {{ objectApiName: string, fields: string[] }} cfg
 * @param {Date} from
 * @param {Date} to
 */
export function buildCustomLogSoql(cfg, from, to) {
  const select = ['Id', 'CreatedDate', 'CreatedById'];
  for (const f of cfg.fields) {
    if (!select.some((s) => s.toLowerCase() === f.toLowerCase())) select.push(f);
  }
  return (
    `SELECT ${select.join(', ')} FROM ${cfg.objectApiName}` +
    ` WHERE CreatedDate >= ${soqlDateTime(from)} AND CreatedDate <= ${soqlDateTime(to)}` +
    ` ORDER BY CreatedDate ASC LIMIT ${CUSTOM_LOG_MAX_RECORDS + 1}`
  );
}

/**
 * @param {{
 *   logId: string,
 *   objects: { objectApiName: string, fields: string[] }[],
 *   query: (soql: string) => Promise<unknown[]>,
 *   toolingQuery: (soql: string) => Promise<unknown[]>
 * }} args
 */
export async function fetchApexLogCustomRecords({ logId, objects, query, toolingQuery }) {
  const logSoql =
    `SELECT Id, StartTime, DurationMilliseconds, LogUserId FROM ApexLog WHERE Id = '${String(logId).replace(/[^a-zA-Z0-9]/g, '')}' LIMIT 1`;
  let logRows = [];
  try {
    logRows = (await toolingQuery(logSoql)) || [];
  } catch {
    logRows = (await query(logSoql)) || [];
  }
  const log = logRows[0];
  const start = log?.StartTime ? new Date(log.StartTime) : null;
  if (!start || Number.isNaN(start.getTime())) {
    const err = new Error('ApexLog not found');
    err.code = 'APEX_LOG_NOT_FOUND';
    throw err;
  }
  const durationMs = Math.max(0, Number(log.DurationMilliseconds) || 0);
  const from = new Date(start.getTime() - CUSTOM_LOG_WINDOW_BEFORE_MS);
  const to = new Date(start.getTime() + durationMs + CUSTOM_LOG_WINDOW_AFTER_MS);
  const logUser = id15(log.LogUserId);

  const results = [];
  for (const cfg of objects) {
    const entry = {
      objectApiName: cfg.objectApiName,
      fields: [...cfg.fields],
      records: [],
      truncated: false,
      error: ''
    };
    try {
      const rows = (await query(buildCustomLogSoql(cfg, from, to))) || [];
      entry.truncated = rows.length > CUSTOM_LOG_MAX_RECORDS;
      entry.records = rows.slice(0, CUSTOM_LOG_MAX_RECORDS).map((row) => ({
        id: String(row?.Id || ''),
        createdDate: String(row?.CreatedDate || ''),
        sameUser: Boolean(logUser) && id15(row?.CreatedById) === logUser,
        values: Object.fromEntries(cfg.fields.map((f) => [f, readFieldPath(row, f)]))
      }));
    } catch (e) {
      entry.error = sanitizeUiError(e?.message || String(e)) || 'Query failed';
    }
    results.push(entry);
  }
  return {
    objects: results,
    window: { from: from.toISOString(), to: to.toISOString() }
  };
}
