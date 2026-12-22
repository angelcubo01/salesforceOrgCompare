// Utilities for retrieving Salesforce Metadata (SOAP Metadata API)

import {
  getMetadataRetrieveMaxAttempts,
  getMetadataRetrievePackageMaxAttempts,
  getMetadataRetrievePollIntervalMs,
  getMetadataDeployMaxAttempts,
  getMetadataDeployPollIntervalMs
} from './extensionSettings.js';

// Simple rate limiter to avoid flooding the Metadata API
class MetadataRateLimiter {
  constructor(maxRequests = 5, timeWindow = 1000) {
    this.maxRequests = maxRequests;
    this.timeWindow = timeWindow;
    this.requests = [];
  }

  async waitForSlot() {
    const now = Date.now();
    this.requests = this.requests.filter((t) => now - t < this.timeWindow);
    if (this.requests.length < this.maxRequests) {
      this.requests.push(now);
      return;
    }
    const oldest = Math.min(...this.requests);
    const waitTime = this.timeWindow - (now - oldest) + 10;
    if (waitTime > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitTime));
    }
    return this.waitForSlot();
  }
}

const metadataRateLimiter = new MetadataRateLimiter(5, 1000);
const DEBUG_LOGS = false;

/**
 * Escapa texto para insertarlo de forma segura dentro de un elemento XML.
 * @param {unknown} s
 */
function escapeXmlText(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** @param {string} label @param {string} [xml] */
function logSoapXmlDebug(label, xml) {
  if (!DEBUG_LOGS || !xml) return;
  const snippet = xml.length > 500 ? `${xml.slice(0, 500)}…` : xml;
  console.error(label, snippet);
}

/**
 * Resume el cuerpo de una respuesta HTTP no OK para logs y mensajes de error.
 * @param {string} bodyText
 * @param {number} [maxLen]
 */
export function summarizeSoapHttpErrorBody(bodyText, maxLen = 500) {
  const text = String(bodyText || '').trim();
  if (!text) return '';

  const fault =
    extractTagValue(text, 'faultstring') ||
    extractTagValue(text, 'faultString') ||
    extractTagValue(text, 'exceptionMessage');
  if (fault) return fault;

  if (/INVALID_SESSION_ID|Session expired|Invalid Session/i.test(text)) {
    return 'Session expired or invalid';
  }

  if (/^<!doctype html|^<html/i.test(text)) {
    const title = /<title[^>]*>([^<]+)</i.exec(text);
    return title?.[1]?.trim() || 'HTML error page (not SOAP XML)';
  }

  const flat = text.replace(/\s+/g, ' ');
  return flat.length > maxLen ? `${flat.slice(0, maxLen)}…` : flat;
}

/**
 * @param {number} status
 * @param {string} [detail]
 */
export function metadataSoapHttpErrorMessage(status, detail) {
  const base = `Metadata SOAP call failed: HTTP ${status}`;
  if (detail) return `${base} — ${detail}`;
  if (status === 401) return `${base} — session expired or invalid`;
  if (status === 403) return `${base} — insufficient access to Metadata API`;
  if (status === 404) return `${base} — Metadata API endpoint not found (check API version)`;
  return base;
}

export class RetrieveCancelledError extends Error {
  constructor() {
    super('Retrieve cancelled');
    this.name = 'RetrieveCancelledError';
    this.code = 'RETRIEVE_CANCELLED';
  }
}

/** @param {() => boolean} [isCancelled] */
function throwIfRetrieveCancelled(isCancelled) {
  if (typeof isCancelled === 'function' && isCancelled()) {
    throw new RetrieveCancelledError();
  }
}

/** @param {number} ms @param {() => boolean} [isCancelled] */
async function retrievePollDelay(ms, isCancelled) {
  throwIfRetrieveCancelled(isCancelled);
  await new Promise((resolve) => setTimeout(resolve, ms));
  throwIfRetrieveCancelled(isCancelled);
}

// Low-level SOAP call helper for Metadata API
async function metadataSoapCall(instanceUrl, sid, apiVersion, bodyInnerXml) {
  await metadataRateLimiter.waitForSlot();
  const url = `${instanceUrl}/services/Soap/m/${apiVersion}`;

  const envelope =
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<env:Envelope xmlns:xsd="http://www.w3.org/2001/XMLSchema" ` +
    `xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ` +
    `xmlns:env="http://schemas.xmlsoap.org/soap/envelope/">` +
    `<env:Header>` +
    `<SessionHeader xmlns="http://soap.sforce.com/2006/04/metadata">` +
    `<sessionId>${escapeXmlText(sid)}</sessionId>` +
    `</SessionHeader>` +
    `</env:Header>` +
    `<env:Body>${bodyInnerXml}</env:Body>` +
    `</env:Envelope>`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/xml',
      SOAPAction: '""',
    },
    body: envelope,
  });

  const text = await res.text();

  if (!res.ok) {
    const detail = summarizeSoapHttpErrorBody(text);
    const summary = `[MetadataSOAP] HTTP ${res.status} ${res.statusText || ''} url=${url}${
      detail ? ` detail=${detail}` : ''
    }`;
    // warn, not error: a rejected SOAP call is an org/session/permission outcome and must not
    // show up in chrome://extensions "Errors" as an extension fault.
    console.warn(summary);
    const err = new Error(metadataSoapHttpErrorMessage(res.status, detail));
    err.status = res.status;
    err.url = url;
    if (DEBUG_LOGS) err.responseBody = text;
    throw err;
  }

  return text;
}

// Minimal XML helper (no DOMParser in service worker)
function extractTagValue(xml, tagName) {
  try {
    const re = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
    const m = re.exec(xml || '');
    return m && m[1] ? m[1].trim() : '';
  } catch {
    return '';
  }
}

// Extract <fileProperties> para un tipo concreto (PermissionSet, Profile, FlexiPage, etc.)
function extractFileProps(xml, typeName, memberFullName) {
  try {
    const safeName = memberFullName.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
    const safeType = typeName.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
    const re = new RegExp(
      `<fileProperties>[\\s\\S]*?<fullName>${safeName}<\\/fullName>[\\s\\S]*?<type>${safeType}<\\/type>[\\s\\S]*?<\\/fileProperties>`,
      'i'
    );
    const m = re.exec(xml || '');
    if (!m || !m[0]) return null;
    const block = m[0];
    return {
      createdByName: extractTagValue(block, 'createdByName'),
      createdDate: extractTagValue(block, 'createdDate'),
      lastModifiedById: extractTagValue(block, 'lastModifiedById'),
      lastModifiedByName: extractTagValue(block, 'lastModifiedByName'),
      lastModifiedDate: extractTagValue(block, 'lastModifiedDate'),
      type: extractTagValue(block, 'type'),
      fullName: extractTagValue(block, 'fullName')
    };
  } catch {
    return null;
  }
}

// Implementación genérica de retrieve para un único tipo de Metadata API.
// Devuelve { zipBase64, meta } donde meta viene de <fileProperties>.
async function retrieveSingleTypeZip(instanceUrl, sid, apiVersion, typeName, memberFullName, opts = {}) {
  const isCancelled = opts.isCancelled;
  const apiVerNum = Number(apiVersion) || 60.0;
  const apiVer = apiVerNum.toFixed(1); // "60.0"

  // 1) Launch retrieve
  const retrieveBody =
    `<retrieve xmlns="http://soap.sforce.com/2006/04/metadata">` +
    `<retrieveRequest>` +
    `<apiVersion>${apiVer}</apiVersion>` +
    `<singlePackage>true</singlePackage>` +
    `<unpackaged>` +
    `<types>` +
    `<members>${memberFullName}</members>` +
    `<name>${typeName}</name>` +
    `</types>` +
    `<version>${apiVer}</version>` +
    `</unpackaged>` +
    `</retrieveRequest>` +
    `</retrieve>`;

  if (DEBUG_LOGS) console.log('[MetadataRetrieve] Launching retrieve', {
    instanceUrl,
    apiVer,
    typeName,
    memberFullName,
  });

  throwIfRetrieveCancelled(isCancelled);
  const retrieveResponseXml = await metadataSoapCall(instanceUrl, sid, apiVer, retrieveBody);

  const asyncId = extractTagValue(retrieveResponseXml, 'id');
  if (!asyncId) {
    logSoapXmlDebug('[MetadataRetrieve] No async id in retrieve response', retrieveResponseXml);
    throw new Error('Metadata retrieve did not return an async id');
  }

  if (DEBUG_LOGS) console.log('[MetadataRetrieve] Retrieve launched', { asyncId });

  // 2) Poll checkRetrieveStatus until done and succeeded, with zipFile included
  const maxAttempts = opts.maxAttempts ?? getMetadataRetrieveMaxAttempts();
  const pollIntervalMs = opts.pollIntervalMs ?? getMetadataRetrievePollIntervalMs();
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    throwIfRetrieveCancelled(isCancelled);
    const statusBody =
      `<checkRetrieveStatus xmlns="http://soap.sforce.com/2006/04/metadata">` +
      `<asyncProcessId>${asyncId}</asyncProcessId>` +
      `<includeZip>true</includeZip>` +
      `</checkRetrieveStatus>`;

    const statusResponseXml = await metadataSoapCall(instanceUrl, sid, apiVer, statusBody);

    const doneStr = extractTagValue(statusResponseXml, 'done');
    const state = extractTagValue(statusResponseXml, 'state');
    const msg = extractTagValue(statusResponseXml, 'message');
    const zipBase64 = extractTagValue(statusResponseXml, 'zipFile');
    const done = doneStr === 'true';

    if (DEBUG_LOGS) console.log('[MetadataRetrieve] checkRetrieveStatus', {
      attempt,
      done,
      state,
      hasZip: !!zipBase64,
      message: msg,
    });

    // If finished and we have the ZIP, also extract fileProperties del tipo solicitado
    if (done && zipBase64) {
      const meta = extractFileProps(statusResponseXml, typeName, memberFullName) || {};
      return { zipBase64, meta };
    }

    // If finished but no ZIP, treat as error and surface message/state if present
    if (done && !zipBase64) {
      console.warn('[MetadataRetrieve] Finished without ZIP', {
        asyncId,
        state,
        message: msg,
      });
      throw new Error(
        `Metadata retrieve finished without ZIP. state=${state || 'unknown'} message=${msg || 'n/a'}`
      );
    }

    // Still in progress – wait and retry
    await retrievePollDelay(pollIntervalMs, isCancelled);
  }

  console.warn('[MetadataRetrieve] Timed out waiting for retrieve', {
    asyncId,
    attempts: maxAttempts,
  });
  throw new Error(
    `Metadata retrieve agotó el tiempo de espera tras ${maxAttempts} intentos.`
  );
}

// Wrappers específicos por tipo (API pública)
export async function retrievePermissionSetZip(instanceUrl, sid, apiVersion, permSetName, opts = {}) {
  return retrieveSingleTypeZip(instanceUrl, sid, apiVersion, 'PermissionSet', permSetName, opts);
}

export async function retrieveProfileZip(instanceUrl, sid, apiVersion, profileName, opts = {}) {
  return retrieveSingleTypeZip(instanceUrl, sid, apiVersion, 'Profile', profileName, opts);
}

export async function retrieveFlexiPageZip(instanceUrl, sid, apiVersion, flexiPageName, opts = {}) {
  return retrieveSingleTypeZip(instanceUrl, sid, apiVersion, 'FlexiPage', flexiPageName, opts);
}

/**
 * Extrae bloques <types> y versión de un package.xml (manifest unpackaged) para Metadata API retrieve.
 */
function parsePackageXmlForRetrieve(packageXmlString) {
  const xml = String(packageXmlString || '').trim();
  if (!xml) throw new Error('package.xml vacío');
  const typesMatches = [...xml.matchAll(/<types>\s*([\s\S]*?)\s*<\/types>/gi)];
  if (!typesMatches.length) {
    throw new Error('package.xml sin bloques <types>');
  }
  let typesXml = '';
  for (const m of typesMatches) {
    typesXml += `<types>${m[1].trim()}</types>`;
  }
  const verMatch = /<version>\s*([\d.]+)\s*<\/version>/i.exec(xml);
  const version = verMatch ? verMatch[1].trim() : '60.0';
  return { typesXml, version };
}

/**
 * Retrieve unpackaged según el contenido de un package.xml (todos los <types> del manifiesto).
 */
export async function retrievePackageXmlZip(instanceUrl, sid, apiVersion, packageXmlString, opts = {}) {
  const isCancelled = opts.isCancelled;
  const { typesXml, version } = parsePackageXmlForRetrieve(packageXmlString);
  const apiVerNum = Number(version) || Number(apiVersion) || 60.0;
  const apiVer = apiVerNum.toFixed(1);

  const retrieveBody =
    `<retrieve xmlns="http://soap.sforce.com/2006/04/metadata">` +
    `<retrieveRequest>` +
    `<apiVersion>${apiVer}</apiVersion>` +
    `<singlePackage>false</singlePackage>` +
    `<unpackaged>` +
    typesXml +
    `<version>${apiVer}</version>` +
    `</unpackaged>` +
    `</retrieveRequest>` +
    `</retrieve>`;

  if (DEBUG_LOGS) {
    console.log('[MetadataRetrieve] Launching retrieve from package.xml', { apiVer });
  }

  throwIfRetrieveCancelled(isCancelled);
  const retrieveResponseXml = await metadataSoapCall(instanceUrl, sid, apiVer, retrieveBody);

  const asyncId = extractTagValue(retrieveResponseXml, 'id');
  if (!asyncId) {
    logSoapXmlDebug('[MetadataRetrieve] No async id in retrieve response (package.xml)', retrieveResponseXml);
    throw new Error('Metadata retrieve did not return an async id');
  }

  const maxAttempts = opts.maxAttempts ?? getMetadataRetrievePackageMaxAttempts();
  const pollIntervalMs = opts.pollIntervalMs ?? getMetadataRetrievePollIntervalMs();
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    throwIfRetrieveCancelled(isCancelled);
    const statusBody =
      `<checkRetrieveStatus xmlns="http://soap.sforce.com/2006/04/metadata">` +
      `<asyncProcessId>${asyncId}</asyncProcessId>` +
      `<includeZip>true</includeZip>` +
      `</checkRetrieveStatus>`;

    const statusResponseXml = await metadataSoapCall(instanceUrl, sid, apiVer, statusBody);

    const doneStr = extractTagValue(statusResponseXml, 'done');
    const stateVal = extractTagValue(statusResponseXml, 'state');
    const msg = extractTagValue(statusResponseXml, 'message');
    const zipBase64 = extractTagValue(statusResponseXml, 'zipFile');
    const done = doneStr === 'true';

    if (done && zipBase64) {
      return { zipBase64, meta: {} };
    }

    if (done && !zipBase64) {
      console.warn('[MetadataRetrieve] Finished without ZIP (package.xml)', {
        asyncId,
        state: stateVal,
        message: msg,
      });
      throw new Error(
        `Metadata retrieve finished without ZIP. state=${stateVal || 'unknown'} message=${msg || 'n/a'}`
      );
    }

    await retrievePollDelay(pollIntervalMs, isCancelled);
  }

  throw new Error(
    `Metadata retrieve agotó el tiempo de espera tras ${maxAttempts} intentos (package.xml).`
  );
}

/**
 * Lista de objetos metadata devueltos por describeMetadata (xmlName, label, …).
 */
function parseDescribeMetadataObjects(xml) {
  const objects = [];
  const re = /<metadataObjects[^>]*>([\s\S]*?)<\/metadataObjects>/gi;
  let m;
  while ((m = re.exec(xml))) {
    const block = m[1];
    const xmlName = extractTagValue(block, 'xmlName');
    if (!xmlName) continue;
    const label = extractTagValue(block, 'label') || xmlName;
    const directoryName = extractTagValue(block, 'directoryName') || '';
    const inFolderRaw = (extractTagValue(block, 'inFolder') || '').toLowerCase() === 'true';
    objects.push({ xmlName, label, directoryName, inFolder: inFolderRaw });
  }
  return objects.sort((a, b) => a.xmlName.localeCompare(b.xmlName));
}

/**
 * Metadata API describeMetadata: tipos de metadata disponibles para la versión de API indicada.
 * Usa la misma sesión que el resto de llamadas SOAP (sessionId en SessionHeader).
 *
 * @param {string} instanceUrl
 * @param {string} sid
 * @param {string|number} apiVersion ej. 65 o "65.0"
 * @returns {Promise<Array<{ xmlName: string, label: string, directoryName: string }>>}
 */
export async function describeMetadata(instanceUrl, sid, apiVersion) {
  const apiVerNum = Number(apiVersion) || 60.0;
  const apiVer = apiVerNum.toFixed(1);

  const body =
    `<describeMetadata xmlns="http://soap.sforce.com/2006/04/metadata">` +
    `<apiVersion>${escapeXmlText(apiVer)}</apiVersion>` +
    `</describeMetadata>`;

  const responseXml = await metadataSoapCall(instanceUrl, sid, apiVer, body);

  if (/<faultcode/i.test(responseXml) || /<soapenv:Fault/i.test(responseXml) || /<Fault[\s>]/i.test(responseXml)) {
    const msg = extractTagValue(responseXml, 'faultstring') || 'describeMetadata SOAP fault';
    const err = new Error(msg);
    err.responseXml = responseXml;
    throw err;
  }

  return parseDescribeMetadataObjects(responseXml);
}

/**
 * Lista de registros devueltos por listMetadata.
 * La respuesta SOAP repite un bloque &lt;result&gt; por cada elemento (con fullName, type, fileName, …),
 * no un único bloque &lt;records&gt; (eso es más típico de retrieve).
 */
function parseListMetadataRecords(xml) {
  const records = [];
  const seen = new Set();

  function addFromBlock(block) {
    const fullName = extractTagValue(block, 'fullName');
    if (!fullName) return;
    const type = extractTagValue(block, 'type') || '';
    const dedupeKey = type ? `${type}\0${fullName}` : fullName;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    const id = extractTagValue(block, 'id');
    records.push({ fullName, type, ...(id ? { id } : {}) });
  }

  // Forma habitual: <listMetadataResponse><result>...</result><result>...</result>
  const resultRe = /<result[^>]*>([\s\S]*?)<\/result>/gi;
  let m;
  while ((m = resultRe.exec(xml))) {
    addFromBlock(m[1]);
  }

  // Por si alguna respuesta usara <records> (retrieve-like)
  if (records.length === 0) {
    const recordsRe = /<records[^>]*>([\s\S]*?)<\/records>/gi;
    while ((m = recordsRe.exec(xml))) {
      addFromBlock(m[1]);
    }
  }

  return records.sort((a, b) => a.fullName.localeCompare(b.fullName));
}

/**
 * Metadata API listMetadata: miembros de un tipo de metadata.
 * @param {string} [folder] — opcional; p. ej. carpetas para informes, o "triggers" según tipo.
 */
export async function listMetadata(instanceUrl, sid, apiVersion, typeName, folder) {
  const apiVerNum = Number(apiVersion) || 60.0;
  const apiVer = apiVerNum.toFixed(1);
  const typeSafe = escapeXmlText(typeName);
  let folderXml = '';
  if (folder != null && String(folder).trim() !== '') {
    folderXml = `<folder>${escapeXmlText(String(folder).trim())}</folder>`;
  }

  const body =
    `<listMetadata xmlns="http://soap.sforce.com/2006/04/metadata">` +
    `<queries>` +
    `<type>${typeSafe}</type>` +
    folderXml +
    `</queries>` +
    `<asOfVersion>${escapeXmlText(apiVer)}</asOfVersion>` +
    `</listMetadata>`;

  const responseXml = await metadataSoapCall(instanceUrl, sid, apiVer, body);

  if (/<faultcode/i.test(responseXml) || /<soapenv:Fault/i.test(responseXml) || /<Fault[\s>]/i.test(responseXml)) {
    const msg = extractTagValue(responseXml, 'faultstring') || 'listMetadata SOAP fault';
    const err = new Error(msg);
    err.responseXml = responseXml;
    throw err;
  }

  return parseListMetadataRecords(responseXml);
}

/**
 * listMetadata con reintento: si falla o no hay registros y hay carpeta candidata (describeMetadata), reintenta con &lt;folder&gt;.
 */
export async function listMetadataWithFolderFallback(
  instanceUrl,
  sid,
  apiVersion,
  typeName,
  folderCandidate
) {
  let rows = [];
  try {
    rows = await listMetadata(instanceUrl, sid, apiVersion, typeName, undefined);
  } catch (e) {
    if (!folderCandidate || !String(folderCandidate).trim()) throw e;
  }
  if (rows.length) return rows;
  if (folderCandidate && String(folderCandidate).trim()) {
    return listMetadata(instanceUrl, sid, apiVersion, typeName, folderCandidate);
  }
  return rows;
}

/**
 * listMetadata con varios &lt;queries&gt; en una sola petición SOAP (más eficiente que N llamadas REST).
 * @param {string[]} typeNames — tipos Metadata API (ApexClass, LightningComponentBundle, …)
 */
export async function listMetadataMulti(instanceUrl, sid, apiVersion, typeNames) {
  const types = (typeNames || []).map((t) => String(t || '').trim()).filter(Boolean);
  if (!types.length) return [];

  const apiVerNum = Number(apiVersion) || 60.0;
  const apiVer = apiVerNum.toFixed(1);
  const queriesXml = types
    .map((t) => `<queries><type>${escapeXmlText(t)}</type></queries>`)
    .join('');
  const body =
    `<listMetadata xmlns="http://soap.sforce.com/2006/04/metadata">` +
    queriesXml +
    `<asOfVersion>${escapeXmlText(apiVer)}</asOfVersion>` +
    `</listMetadata>`;

  const responseXml = await metadataSoapCall(instanceUrl, sid, apiVer, body);

  if (/<faultcode/i.test(responseXml) || /<soapenv:Fault/i.test(responseXml) || /<Fault[\s>]/i.test(responseXml)) {
    const msg = extractTagValue(responseXml, 'faultstring') || 'listMetadata SOAP fault';
    const err = new Error(msg);
    err.responseXml = responseXml;
    throw err;
  }

  return parseListMetadataRecords(responseXml);
}

/** Tipos Quick Open: artifactType interno ↔ Metadata API. */
const QUICK_OPEN_INDEX_SPECS = [
  { artifactType: 'ApexClass', metadataType: 'ApexClass', isBundle: false },
  { artifactType: 'ApexTrigger', metadataType: 'ApexTrigger', isBundle: false },
  { artifactType: 'ApexPage', metadataType: 'ApexPage', isBundle: false },
  { artifactType: 'ApexComponent', metadataType: 'ApexComponent', isBundle: false },
  { artifactType: 'LWC', metadataType: 'LightningComponentBundle', isBundle: true },
  { artifactType: 'Aura', metadataType: 'AuraDefinitionBundle', isBundle: true },
  { artifactType: 'PermissionSet', metadataType: 'PermissionSet', isBundle: false },
  { artifactType: 'Profile', metadataType: 'Profile', isBundle: false },
  { artifactType: 'FlexiPage', metadataType: 'FlexiPage', isBundle: false }
];

const QUICK_OPEN_SPEC_BY_METADATA_TYPE = Object.fromEntries(
  QUICK_OPEN_INDEX_SPECS.map((s) => [s.metadataType, s])
);

/**
 * Índice de nombres para Quick Open vía Metadata API listMetadata (como Generar package.xml).
 * @returns {Promise<Record<string, unknown>[]>}
 */
/** Máximo de &lt;queries&gt; por llamada listMetadata (límite Metadata API). */
const LIST_METADATA_QUERIES_PER_CALL = 3;

export async function buildQuickOpenMetadataIndex(instanceUrl, sid, apiVersion) {
  const metadataTypes = QUICK_OPEN_INDEX_SPECS.map((s) => s.metadataType);
  /** @type {Map<string, { fullName: string, type?: string, id?: string }[]>} */
  const byMetadataType = new Map(metadataTypes.map((t) => [t, []]));

  /** @type {{ fullName: string, type?: string, id?: string }[]} */
  const records = [];
  for (let i = 0; i < metadataTypes.length; i += LIST_METADATA_QUERIES_PER_CALL) {
    const chunk = metadataTypes.slice(i, i + LIST_METADATA_QUERIES_PER_CALL);
    try {
      const part = await listMetadataMulti(instanceUrl, sid, apiVersion, chunk);
      records.push(...part);
    } catch (e) {
      if (e && (e.status === 401 || e.status === 403)) throw e;
    }
  }

  for (const r of records) {
    const mt = r.type || '';
    if (!byMetadataType.has(mt)) continue;
    byMetadataType.get(mt).push(r);
  }

  const needsFolderRetry = ['LightningComponentBundle', 'AuraDefinitionBundle'].filter(
    (mt) => !(byMetadataType.get(mt) || []).length
  );

  if (needsFolderRetry.length) {
    let describeObjects = null;
    try {
      describeObjects = await describeMetadata(instanceUrl, sid, apiVersion);
    } catch {
      describeObjects = [];
    }
    for (const mt of needsFolderRetry) {
      try {
        const metaObj = describeObjects.find((o) => o.xmlName === mt);
        const folderHint = metaObj?.directoryName?.trim() || undefined;
        const extra = await listMetadataWithFolderFallback(
          instanceUrl,
          sid,
          apiVersion,
          mt,
          folderHint
        );
        for (const r of extra) {
          byMetadataType.get(mt).push({ ...r, type: mt });
        }
      } catch (e) {
        if (e && (e.status === 401 || e.status === 403)) throw e;
      }
    }
  }

  /** @type {Record<string, unknown>[]} */
  const items = [];
  for (const [mt, rows] of byMetadataType) {
    const spec = QUICK_OPEN_SPEC_BY_METADATA_TYPE[mt];
    if (!spec) continue;
    for (const r of rows) {
      const fullName = String(r.fullName || '').trim();
      if (!fullName) continue;
      if (spec.isBundle) {
        items.push({
          artifactType: spec.artifactType,
          developerName: fullName,
          ...(r.id ? { id: r.id } : {})
        });
      } else {
        items.push({ artifactType: spec.artifactType, name: fullName });
      }
    }
  }
  return items;
}

// ─────────────────────────────────────────────────────────────────────────────
// DEPLOY METADATA (single component quick edit)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Crea un ZIP en base64 con un package.xml y el archivo de metadata.
 * Utiliza la librería fflate (disponible en la extensión).
 * @param {string} metadataType - Tipo Metadata API (ApexClass, ApexTrigger, ApexPage, ApexComponent, LightningComponentBundle, AuraDefinitionBundle)
 * @param {string} memberName - Nombre del componente
 * @param {string} content - Contenido del archivo
 * @param {string} apiVersion - Versión API (ej. "60.0")
 * @param {object} [opts] - Opciones adicionales (fileName para LWC/Aura)
 * @returns {string} ZIP codificado en base64
 */
export function createDeployZipBase64(metadataType, memberName, content, apiVersion, opts = {}) {
  const apiVer = String(apiVersion || '60.0');
  const files = {};

  const packageXml = buildPackageXml(metadataType, memberName, apiVer);
  files['package.xml'] = new TextEncoder().encode(packageXml);

  const { filePath, metaXml } = buildMetadataFilePaths(metadataType, memberName, content, apiVer, opts);
  files[filePath] = new TextEncoder().encode(content);
  if (metaXml) {
    files[metaXml.path] = new TextEncoder().encode(metaXml.content);
  }

  return zipFilesToBase64(files);
}

/**
 * Mapea artifactType interno (LWC, Aura) al tipo Metadata API para deploy.
 * @param {string} artifactType
 * @returns {string}
 */
export function artifactTypeToMetadataType(artifactType) {
  const spec = QUICK_OPEN_INDEX_SPECS.find((s) => s.artifactType === artifactType);
  return spec?.metadataType || artifactType;
}

/**
 * Crea un ZIP en base64 con package.xml y todos los archivos de un bundle LWC/Aura.
 * @param {string} metadataType - LightningComponentBundle | AuraDefinitionBundle
 * @param {string} memberName - Developer name del bundle
 * @param {{ fileName: string, content: string }[]} fileEntries
 * @param {string} apiVersion
 * @returns {string}
 */
export function createBundleDeployZipBase64(metadataType, memberName, fileEntries, apiVersion) {
  const apiVer = String(apiVersion || '60.0');
  const files = {};

  const packageXml = buildPackageXml(metadataType, memberName, apiVer);
  files['package.xml'] = new TextEncoder().encode(packageXml);

  for (const entry of fileEntries || []) {
    const fileName = String(entry.fileName || '').trim();
    if (!fileName) continue;
    const content = entry.content ?? '';
    const { filePath, metaXml } = buildMetadataFilePaths(metadataType, memberName, content, apiVer, {
      fileName
    });
    files[filePath] = new TextEncoder().encode(content);
    if (metaXml) {
      files[metaXml.path] = new TextEncoder().encode(metaXml.content);
    }
  }

  return zipFilesToBase64(files);
}

function buildPackageXml(metadataType, memberName, apiVersion) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Package xmlns="http://soap.sforce.com/2006/04/metadata">
    <types>
        <members>${escapeXmlText(memberName)}</members>
        <name>${escapeXmlText(metadataType)}</name>
    </types>
    <version>${escapeXmlText(apiVersion)}</version>
</Package>`;
}

function buildMetadataFilePaths(metadataType, memberName, content, apiVersion, opts) {
  const safeName = String(memberName || '').replace(/[^a-zA-Z0-9_]/g, '');
  let filePath = '';
  let metaXml = null;

  switch (metadataType) {
    case 'ApexClass':
      filePath = `classes/${safeName}.cls`;
      metaXml = {
        path: `classes/${safeName}.cls-meta.xml`,
        content: buildApexMetaXml(apiVersion, 'Active')
      };
      break;
    case 'ApexTrigger':
      filePath = `triggers/${safeName}.trigger`;
      metaXml = {
        path: `triggers/${safeName}.trigger-meta.xml`,
        content: buildApexTriggerMetaXml(apiVersion, 'Active')
      };
      break;
    case 'ApexPage':
      filePath = `pages/${safeName}.page`;
      metaXml = {
        path: `pages/${safeName}.page-meta.xml`,
        content: buildVfPageMetaXml(apiVersion, safeName)
      };
      break;
    case 'ApexComponent':
      filePath = `components/${safeName}.component`;
      metaXml = {
        path: `components/${safeName}.component-meta.xml`,
        content: buildVfComponentMetaXml(apiVersion, safeName)
      };
      break;
    case 'LightningComponentBundle': {
      const fileName = opts.fileName || `${safeName}.js`;
      filePath = `lwc/${safeName}/${fileName}`;
      break;
    }
    case 'AuraDefinitionBundle': {
      const fileName = opts.fileName || `${safeName}.cmp`;
      filePath = `aura/${safeName}/${fileName}`;
      break;
    }
    default:
      filePath = `${metadataType}/${safeName}`;
  }

  return { filePath, metaXml };
}

function buildApexMetaXml(apiVersion, status) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<ApexClass xmlns="http://soap.sforce.com/2006/04/metadata">
    <apiVersion>${escapeXmlText(apiVersion)}</apiVersion>
    <status>${escapeXmlText(status)}</status>
</ApexClass>`;
}

function buildApexTriggerMetaXml(apiVersion, status) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<ApexTrigger xmlns="http://soap.sforce.com/2006/04/metadata">
    <apiVersion>${escapeXmlText(apiVersion)}</apiVersion>
    <status>${escapeXmlText(status)}</status>
</ApexTrigger>`;
}

function buildVfPageMetaXml(apiVersion, label) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<ApexPage xmlns="http://soap.sforce.com/2006/04/metadata">
    <apiVersion>${escapeXmlText(apiVersion)}</apiVersion>
    <availableInTouch>false</availableInTouch>
    <confirmationTokenRequired>false</confirmationTokenRequired>
    <label>${escapeXmlText(label)}</label>
</ApexPage>`;
}

function buildVfComponentMetaXml(apiVersion, label) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<ApexComponent xmlns="http://soap.sforce.com/2006/04/metadata">
    <apiVersion>${escapeXmlText(apiVersion)}</apiVersion>
    <label>${escapeXmlText(label)}</label>
</ApexComponent>`;
}

/**
 * Comprime archivos en un ZIP y devuelve base64.
 * Implementación simple sin dependencias externas usando deflate básico.
 */
function zipFilesToBase64(files) {
  const parts = [];
  const centralDirectory = [];
  let offset = 0;

  for (const [name, data] of Object.entries(files)) {
    const nameBytes = new TextEncoder().encode(name);
    const crc = crc32(data);
    const uncompressedSize = data.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const view = new DataView(localHeader.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 0, true);
    view.setUint16(8, 0, true);
    view.setUint16(10, 0, true);
    view.setUint16(12, 0, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, uncompressedSize, true);
    view.setUint32(22, uncompressedSize, true);
    view.setUint16(26, nameBytes.length, true);
    view.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    parts.push(localHeader);
    parts.push(data);

    const cdEntry = new Uint8Array(46 + nameBytes.length);
    const cdView = new DataView(cdEntry.buffer);
    cdView.setUint32(0, 0x02014b50, true);
    cdView.setUint16(4, 20, true);
    cdView.setUint16(6, 20, true);
    cdView.setUint16(8, 0, true);
    cdView.setUint16(10, 0, true);
    cdView.setUint16(12, 0, true);
    cdView.setUint16(14, 0, true);
    cdView.setUint32(16, crc, true);
    cdView.setUint32(20, uncompressedSize, true);
    cdView.setUint32(24, uncompressedSize, true);
    cdView.setUint16(28, nameBytes.length, true);
    cdView.setUint16(30, 0, true);
    cdView.setUint16(32, 0, true);
    cdView.setUint16(34, 0, true);
    cdView.setUint16(36, 0, true);
    cdView.setUint32(38, 0, true);
    cdView.setUint32(42, offset, true);
    cdEntry.set(nameBytes, 46);

    centralDirectory.push(cdEntry);
    offset += localHeader.length + data.length;
  }

  const cdOffset = offset;
  let cdSize = 0;
  for (const cd of centralDirectory) {
    parts.push(cd);
    cdSize += cd.length;
  }

  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(4, 0, true);
  eocdView.setUint16(6, 0, true);
  eocdView.setUint16(8, centralDirectory.length, true);
  eocdView.setUint16(10, centralDirectory.length, true);
  eocdView.setUint32(12, cdSize, true);
  eocdView.setUint32(16, cdOffset, true);
  eocdView.setUint16(20, 0, true);
  parts.push(eocd);

  const totalLength = parts.reduce((sum, p) => sum + p.length, 0);
  const result = new Uint8Array(totalLength);
  let pos = 0;
  for (const part of parts) {
    result.set(part, pos);
    pos += part.length;
  }

  return uint8ArrayToBase64(result);
}

/** Crea un ZIP Metadata API a partir de rutas y contenido de texto. */
export function createMetadataZipBase64(files) {
  const encoded = {};
  for (const [name, content] of Object.entries(files || {})) {
    encoded[String(name)] = content instanceof Uint8Array
      ? content
      : new TextEncoder().encode(String(content ?? ''));
  }
  return zipFilesToBase64(encoded);
}

function crc32(data) {
  let crc = 0xffffffff;
  const table = getCrc32Table();
  for (let i = 0; i < data.length; i++) {
    crc = (crc >>> 8) ^ table[(crc ^ data[i]) & 0xff];
  }
  return (crc ^ 0xffffffff) >>> 0;
}

let crc32Table = null;
function getCrc32Table() {
  if (crc32Table) return crc32Table;
  crc32Table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crc32Table[i] = c;
  }
  return crc32Table;
}

function uint8ArrayToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Despliega un ZIP base64 a Salesforce usando la Metadata API.
 * @returns {Promise<{asyncId: string}>}
 */
export async function deployZipBase64(instanceUrl, sid, apiVersion, zipBase64, opts = {}) {
  const apiVerNum = Number(apiVersion) || 60.0;
  const apiVer = apiVerNum.toFixed(1);

  const deployOptions = opts.deployOptions || {};
  const checkOnly = deployOptions.checkOnly === true ? 'true' : 'false';
  const runTests = deployOptions.runTests || [];
  const testLevel = deployOptions.testLevel || 'NoTestRun';

  let testOptionsXml = '';
  if (testLevel !== 'NoTestRun') {
    testOptionsXml = `<testLevel>${escapeXmlText(testLevel)}</testLevel>`;
    if (runTests.length > 0) {
      testOptionsXml += runTests.map(t => `<runTests>${escapeXmlText(t)}</runTests>`).join('');
    }
  }

  const deployBody =
    `<deploy xmlns="http://soap.sforce.com/2006/04/metadata">` +
    `<ZipFile>${zipBase64}</ZipFile>` +
    `<DeployOptions>` +
    `<checkOnly>${checkOnly}</checkOnly>` +
    `<ignoreWarnings>true</ignoreWarnings>` +
    `<rollbackOnError>true</rollbackOnError>` +
    `<singlePackage>true</singlePackage>` +
    testOptionsXml +
    `</DeployOptions>` +
    `</deploy>`;

  if (DEBUG_LOGS) console.log('[MetadataDeploy] Launching deploy', { instanceUrl, apiVer, checkOnly });

  const deployResponseXml = await metadataSoapCall(instanceUrl, sid, apiVer, deployBody);

  if (/<faultcode/i.test(deployResponseXml) || /<soapenv:Fault/i.test(deployResponseXml) || /<Fault[\s>]/i.test(deployResponseXml)) {
    const msg = extractTagValue(deployResponseXml, 'faultstring') || 'deploy SOAP fault';
    const err = new Error(msg);
    err.responseXml = deployResponseXml;
    throw err;
  }

  const asyncId = extractTagValue(deployResponseXml, 'id');
  if (!asyncId) {
    logSoapXmlDebug('[MetadataDeploy] No async id in deploy response', deployResponseXml);
    throw new Error('Metadata deploy did not return an async id');
  }

  if (DEBUG_LOGS) console.log('[MetadataDeploy] Deploy launched', { asyncId });

  return { asyncId };
}

/**
 * Comprueba el estado de un deploy.
 * @returns {Promise<{done: boolean, success: boolean, status: string, errorMessage?: string, componentFailures?: Array}>}
 */
export async function checkDeployStatus(instanceUrl, sid, apiVersion, asyncId) {
  const apiVerNum = Number(apiVersion) || 60.0;
  const apiVer = apiVerNum.toFixed(1);

  const statusBody =
    `<checkDeployStatus xmlns="http://soap.sforce.com/2006/04/metadata">` +
    `<asyncProcessId>${escapeXmlText(asyncId)}</asyncProcessId>` +
    `<includeDetails>true</includeDetails>` +
    `</checkDeployStatus>`;

  const statusResponseXml = await metadataSoapCall(instanceUrl, sid, apiVer, statusBody);

  if (/<faultcode/i.test(statusResponseXml) || /<soapenv:Fault/i.test(statusResponseXml) || /<Fault[\s>]/i.test(statusResponseXml)) {
    const msg = extractTagValue(statusResponseXml, 'faultstring') || 'checkDeployStatus SOAP fault';
    const err = new Error(msg);
    err.responseXml = statusResponseXml;
    throw err;
  }

  const doneStr = extractTagValue(statusResponseXml, 'done');
  const done = doneStr === 'true';
  const successStr = extractTagValue(statusResponseXml, 'success');
  const success = successStr === 'true';
  const status = extractTagValue(statusResponseXml, 'status') || 'Unknown';
  const errorMessage = extractTagValue(statusResponseXml, 'errorMessage') || '';
  const errorStatusCode = extractTagValue(statusResponseXml, 'errorStatusCode') || '';
  const createdDate = extractTagValue(statusResponseXml, 'createdDate') || '';
  const startDate = extractTagValue(statusResponseXml, 'startDate') || '';
  const stateDetail = extractTagValue(statusResponseXml, 'stateDetail') || '';

  const componentFailures = parseComponentFailures(statusResponseXml);
  const componentSuccesses = parseComponentSuccesses(statusResponseXml);
  const runTestResult = parseRunTestResult(statusResponseXml);

  const num = (tag) => {
    const v = extractTagValue(statusResponseXml, tag);
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };

  return {
    done,
    success,
    status,
    errorMessage: errorMessage || errorStatusCode,
    createdDate: createdDate || null,
    startDate: startDate || null,
    stateDetail: stateDetail || '',
    numberComponentsDeployed: num('numberComponentsDeployed'),
    numberComponentsTotal: num('numberComponentsTotal'),
    numberComponentErrors: num('numberComponentErrors'),
    numberTestsCompleted: num('numberTestsCompleted'),
    numberTestsTotal: num('numberTestsTotal'),
    numberTestErrors: num('numberTestErrors'),
    componentFailures,
    componentSuccesses,
    runTestResult,
    rawXml: DEBUG_LOGS ? statusResponseXml : undefined
  };
}

function parseComponentSuccesses(xml) {
  const successes = [];
  const re = /<componentSuccesses[^>]*>([\s\S]*?)<\/componentSuccesses>/gi;
  let m;
  while ((m = re.exec(xml))) {
    const block = m[1];
    successes.push({
      componentType: extractTagValue(block, 'componentType'),
      fullName: extractTagValue(block, 'fullName'),
      created: extractTagValue(block, 'created') === 'true',
      changed: extractTagValue(block, 'changed') === 'true',
      deleted: extractTagValue(block, 'deleted') === 'true',
      fileName: extractTagValue(block, 'fileName')
    });
  }
  return successes;
}

function parseRunTestResult(xml) {
  const blockMatch = /<runTestResult[^>]*>([\s\S]*?)<\/runTestResult>/i.exec(xml);
  if (!blockMatch) return null;
  const block = blockMatch[1];
  const failures = [];
  const failRe = /<failures[^>]*>([\s\S]*?)<\/failures>/gi;
  let m;
  while ((m = failRe.exec(block))) {
    const f = m[1];
    failures.push({
      className: extractTagValue(f, 'name') || extractTagValue(f, 'namespace') || '',
      methodName: extractTagValue(f, 'methodName'),
      message: extractTagValue(f, 'message'),
      stackTrace: extractTagValue(f, 'stackTrace'),
      time: extractTagValue(f, 'time'),
      id: extractTagValue(f, 'id')
    });
  }

  const successes = [];
  const successRe = /<successes[^>]*>([\s\S]*?)<\/successes>/gi;
  while ((m = successRe.exec(block))) {
    const s = m[1];
    successes.push({
      className: extractTagValue(s, 'name') || extractTagValue(s, 'namespace') || '',
      methodName: extractTagValue(s, 'methodName'),
      time: extractTagValue(s, 'time'),
      id: extractTagValue(s, 'id')
    });
  }

  const codeCoverageWarnings = [];
  const warnRe = /<codeCoverageWarnings[^>]*>([\s\S]*?)<\/codeCoverageWarnings>/gi;
  while ((m = warnRe.exec(block))) {
    const w = m[1];
    codeCoverageWarnings.push({
      id: extractTagValue(w, 'id'),
      name: extractTagValue(w, 'name'),
      namespace: extractTagValue(w, 'namespace'),
      message: extractTagValue(w, 'message')
    });
  }

  const codeCoverage = parseCodeCoverageBlocks(block);

  const numFailures = Number(extractTagValue(block, 'numFailures'));
  const numTestsRun = Number(extractTagValue(block, 'numTestsRun'));
  const totalTime = extractTagValue(block, 'totalTime');
  return {
    numFailures: Number.isFinite(numFailures) ? numFailures : failures.length,
    numTestsRun: Number.isFinite(numTestsRun) ? numTestsRun : 0,
    totalTime: totalTime || '',
    failures,
    successes,
    codeCoverageWarnings,
    codeCoverage
  };
}

function parseCodeCoverageBlocks(xml) {
  const blocks = [];
  const re = /<codeCoverage[^>]*>([\s\S]*?)<\/codeCoverage>/gi;
  let m;
  while ((m = re.exec(xml))) {
    const block = m[1];
    const uncoveredLines = [];
    const locRe = /<locationsNotCovered[^>]*>([\s\S]*?)<\/locationsNotCovered>/gi;
    let lm;
    while ((lm = locRe.exec(block))) {
      const ln = Number(extractTagValue(lm[1], 'line'));
      if (Number.isFinite(ln) && ln >= 1) uncoveredLines.push(ln);
    }
    const numLocations = Number(extractTagValue(block, 'numLocations'));
    const numLocationsNotCovered = Number(extractTagValue(block, 'numLocationsNotCovered'));
    blocks.push({
      id: extractTagValue(block, 'id'),
      name: extractTagValue(block, 'name'),
      namespace: extractTagValue(block, 'namespace'),
      type: extractTagValue(block, 'type'),
      numLocations: Number.isFinite(numLocations) ? numLocations : 0,
      numLocationsNotCovered: Number.isFinite(numLocationsNotCovered)
        ? numLocationsNotCovered
        : uncoveredLines.length,
      uncoveredLines: [...new Set(uncoveredLines)].sort((a, b) => a - b)
    });
  }
  return blocks;
}

function parseComponentFailures(xml) {
  const failures = [];
  const re = /<componentFailures[^>]*>([\s\S]*?)<\/componentFailures>/gi;
  let m;
  while ((m = re.exec(xml))) {
    const block = m[1];
    failures.push({
      componentType: extractTagValue(block, 'componentType'),
      fullName: extractTagValue(block, 'fullName'),
      problem: extractTagValue(block, 'problem'),
      problemType: extractTagValue(block, 'problemType'),
      lineNumber: extractTagValue(block, 'lineNumber'),
      columnNumber: extractTagValue(block, 'columnNumber'),
      fileName: extractTagValue(block, 'fileName')
    });
  }
  return failures;
}

/**
 * Cancela un deploy o validación en curso (Metadata API cancelDeploy).
 * @returns {Promise<{ success: boolean }>}
 */
export async function cancelDeploy(instanceUrl, sid, apiVersion, asyncId) {
  const apiVerNum = Number(apiVersion) || 60.0;
  const apiVer = apiVerNum.toFixed(1);
  const id = String(asyncId || '').trim();
  if (!id) throw new Error('Missing async deploy id');

  const body =
    `<cancelDeploy xmlns="http://soap.sforce.com/2006/04/metadata">` +
    `<asyncProcessId>${escapeXmlText(id)}</asyncProcessId>` +
    `</cancelDeploy>`;

  const responseXml = await metadataSoapCall(instanceUrl, sid, apiVer, body);

  if (/<faultcode/i.test(responseXml) || /<soapenv:Fault/i.test(responseXml) || /<Fault[\s>]/i.test(responseXml)) {
    const msg = extractTagValue(responseXml, 'faultstring') || 'cancelDeploy SOAP fault';
    const err = new Error(msg);
    err.responseXml = responseXml;
    throw err;
  }

  const successStr =
    extractTagValue(responseXml, 'success') ||
    extractTagValue(responseXml, 'result') ||
    extractTagValue(responseXml, 'done');
  if (successStr === 'false') return { success: false };
  return { success: true };
}

/**
 * Despliega y espera hasta que termine (polling).
 * @returns {Promise<{success: boolean, status: string, errorMessage?: string, componentFailures?: Array}>}
 */
export async function deployAndWait(instanceUrl, sid, apiVersion, zipBase64, opts = {}) {
  const { asyncId } = await deployZipBase64(instanceUrl, sid, apiVersion, zipBase64, opts);

  const maxAttempts = opts.maxAttempts ?? getMetadataDeployMaxAttempts();
  const pollIntervalMs = opts.pollIntervalMs ?? getMetadataDeployPollIntervalMs();

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const result = await checkDeployStatus(instanceUrl, sid, apiVersion, asyncId);

    if (DEBUG_LOGS) console.log('[MetadataDeploy] checkDeployStatus', {
      attempt,
      done: result.done,
      success: result.success,
      status: result.status
    });

    if (result.done) {
      return {
        asyncId,
        success: result.success,
        status: result.status,
        errorMessage: result.errorMessage,
        componentFailures: result.componentFailures
      };
    }

    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }

  throw new Error(`Deploy agotó el tiempo de espera tras ${maxAttempts} intentos.`);
}
