import { handleSupportRequest } from './supportController.js';
import {
  searchIndex as apiSearchIndex,
  fetchSource as apiFetchSource,
  fetchSourceListOnly as apiFetchSourceListOnly,
  fetchSourceVersionSignature as apiFetchSourceVersionSignature,
  sourceSignatureFromFiles,
  restQuery,
  restQueryAll,
  restPatchSobject,
  restSoqlQueryPage,
  toolingSoqlQueryPage,
  restSoslSearchPage,
  restSoslSearchAll,
  toolingPatchSobject,
  getOrganizationInfo,
  toolingQuery,
  toolingQueryAll,
  parseApexTestMethodNames,
  parseApexTestMethodNamesFromBody,
  executeAnonymous,
  runTestsAsynchronous,
  fetchApexTestQueueServletStatus,
  fetchApexLogBody,
  resolveApexLogExecutionContext,
  mergeApexLogExecutionContext,
  filterApexTestRunCandidateLogs,
  filterApexTestRunLogsByExecutionType,
  queryApexLogsInWindow,
  deleteAllApexLogs,
  enableUserDebugTraceForSessionUser,
  searchUsersByNameOrUsername,
  queryDebugLevels,
  createUserDebugTraceFlag,
  deleteTraceFlagById,
  queryUserDebugTraceFlags,
  extendUserDebugTraceFlag,
  updateUserDebugTraceFlag,
  fetchSessionUserId,
  fetchOrgLimits,
  queryApexCodeCoverageAggregate,
  restDescribeGlobal,
  restDescribeSobject,
  restRequestWithSid,
  getSalesforceServerTime,
  listRestApiVersions
} from '../shared/salesforceApi.js';
import { normalizeSalesforceIdKey } from '../shared/salesforceIds.js';
import { isRestWriteMethod } from '../shared/restExplorerApi.js';
import { executeDml, retrieveRecord, retrieveLayout } from '../shared/dataWorkbenchApi.js';
import {
  fetchBulkJob,
  fetchBulkJobBatches,
  fetchBulkBatchResult
} from '../shared/bulkJobApi.js';
import { executeSoapImportBatch } from '../shared/dataImportSoap.js';
import { listEventChannels } from '../shared/eventMonitorApi.js';
import {
  clearEventMonitorEvents,
  getEventMonitorSession,
  subscribeEventMonitor,
  unsubscribeEventMonitor
} from './eventMonitorSession.js';
import {
  getSoapHeadersForOrg,
  normalizeSoapHeadersMap,
  SOAP_HEADERS_STORAGE_KEY
} from '../shared/soapHeadersPrefs.js';
import {
  loadOrgReadOnlyMap,
  ORG_READ_ONLY_STORAGE_KEY,
  assertOrgWriteAllowed,
  recordLocalAudit,
  syncOrgSandboxFlagIfNeeded
} from './orgWriteGuard.js';
import { extractApexTestRunJobId } from '../shared/extractApexTestRunJobId.js';
import {
  fetchApexTestCoverageLines,
  fetchApexTestRunCoverageSummary
} from '../shared/apexTestCoverage.js';
import {
  sanitizeRunTestsBodyForApi,
  validateRunTestsBodyForApi
} from '../shared/apexTestRunBodyApi.js';
import { scheduleTerminalJobsTraceCleanup, scheduleNoJobTraceCleanup } from './apexTestTraceAlarms.js';
import {
  fetchAllEnvironmentStatusRows,
  fetchSessionDetailForOrg,
  fetchTrustDetailForOrg,
  fetchTrustIncidentDetailForOrg,
  fetchTrustMaintenanceDetailForOrg,
  invalidateDescribeCacheForOrg
} from './environmentStatus.js';
import { fetchHealthMonitorContext, runHealthMonitorSection } from './healthMonitor.js';
import { pollDeployStatus, fetchDeployDetail, cancelDeployRequest } from '../shared/deployStatusApi.js';
import { fetchApexClassSource } from '../shared/apexClassSource.js';
import { resolveDeployCoverageLineSets } from '../shared/apexCoverageLines.js';
import {
  decodeZipBase64,
  extractZipFileContent,
  getZipEntries,
  normalizeRetrieveZipPath
} from '../code/lib/zipBinary.js';
import {
  findApexSymbolAt,
  inferApexCallOwner,
  isApexIdentifier,
  resolveDefinitionInApexClass
} from '../shared/apexSourceDefinitions.js';

const DEPLOY_PACKAGE_ARCHIVES_STORAGE_KEY = 'deployPackageArchives';
const DEPLOY_PACKAGE_ARCHIVE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_DEPLOY_PACKAGE_ARCHIVES = 3;
const queryExplorerAbortControllers = new Map();
const cancelledQueryExplorerRuns = new Set();

function queryExplorerRunKey(runId, orgId) {
  return `${String(runId || '')}:${String(orgId || '')}`;
}

function abortQueryExplorerRun(runId) {
  if (runId) {
    cancelledQueryExplorerRuns.add(String(runId));
    setTimeout(() => cancelledQueryExplorerRuns.delete(String(runId)), 60000);
  }
  const prefix = `${String(runId || '')}:`;
  let aborted = 0;
  for (const [key, controller] of queryExplorerAbortControllers) {
    if (!runId || !key.startsWith(prefix)) continue;
    controller.abort();
    queryExplorerAbortControllers.delete(key);
    aborted += 1;
  }
  return aborted;
}

function deployPackageArchiveKey(orgId, asyncId) {
  return `${String(orgId || '')}:${String(asyncId || '')}`;
}

function pruneDeployPackageArchives(raw) {
  const now = Date.now();
  const entries = Object.entries(raw && typeof raw === 'object' ? raw : {})
    .filter(([, item]) => item && typeof item === 'object' && typeof item.zipBase64 === 'string')
    .filter(([, item]) => now - Number(item.savedAt || 0) <= DEPLOY_PACKAGE_ARCHIVE_TTL_MS)
    .sort(([, a], [, b]) => Number(b.savedAt || 0) - Number(a.savedAt || 0))
    .slice(0, MAX_DEPLOY_PACKAGE_ARCHIVES);
  return Object.fromEntries(entries);
}

async function rememberDeployPackageArchive(orgId, asyncId, zipBase64) {
  if (!orgId || !asyncId || !zipBase64) return;
  try {
    const stored = await chrome.storage.local.get(DEPLOY_PACKAGE_ARCHIVES_STORAGE_KEY);
    const archives = pruneDeployPackageArchives(stored[DEPLOY_PACKAGE_ARCHIVES_STORAGE_KEY]);
    archives[deployPackageArchiveKey(orgId, asyncId)] = { savedAt: Date.now(), zipBase64 };
    await chrome.storage.local.set({
      [DEPLOY_PACKAGE_ARCHIVES_STORAGE_KEY]: pruneDeployPackageArchives(archives)
    });
  } catch {
    /* El deploy continúa; únicamente no se conserva su paquete local. */
  }
}

async function readDeployPackageSource(orgId, asyncId, className) {
  try {
    const stored = await chrome.storage.local.get(DEPLOY_PACKAGE_ARCHIVES_STORAGE_KEY);
    const archives = pruneDeployPackageArchives(stored[DEPLOY_PACKAGE_ARCHIVES_STORAGE_KEY]);
    const packageEntry = archives[deployPackageArchiveKey(orgId, asyncId)];
    if (!packageEntry?.zipBase64) return { reason: 'DEPLOY_PACKAGE_UNAVAILABLE' };
    const bytes = decodeZipBase64(packageEntry.zipBase64);
    const entries = getZipEntries(bytes) || [];
    const name = String(className || '').trim().toLowerCase();
    const candidates = [`classes/${name}.cls`, `triggers/${name}.trigger`];
    const entry = entries.find((item) => {
      const path = normalizeRetrieveZipPath(item.fileName).toLowerCase();
      return candidates.some((candidate) => path === candidate || path.endsWith(`/${candidate}`));
    });
    if (!entry) return { reason: 'DEPLOY_SOURCE_NOT_IN_PACKAGE' };
    const body = await extractZipFileContent(bytes, entry);
    return body == null ? { reason: 'DEPLOY_SOURCE_NOT_IN_PACKAGE' } : { body };
  } catch {
    return { reason: 'DEPLOY_PACKAGE_UNAVAILABLE' };
  }
}

/** Obtiene el código actual de una clase o trigger desde el entorno elegido como origen. */
async function fetchDeployCoverageSource(org, sid, className) {
  const name = String(className || '').trim();
  if (!name) return null;

  const apexClass = await fetchApexClassSource(org, sid, { className: name });
  if (apexClass?.body) return { ...apexClass, type: 'ApexClass' };

  const soql =
    `SELECT Id, Name, Body, LastModifiedDate FROM ApexTrigger` +
    ` WHERE Name = '${escapeSoqlLiteral(name)}' LIMIT 1`;
  let rows = [];
  try {
    rows = (await restQuery(org.instanceUrl, sid, org.apiVersion, soql)) || [];
  } catch {
    rows = [];
  }
  if (!rows.length) {
    try {
      rows = (await toolingQuery(org.instanceUrl, sid, org.apiVersion, soql)) || [];
    } catch {
      rows = [];
    }
  }
  const trigger = rows[0];
  if (!trigger?.Body) return null;
  return {
    id: String(trigger.Id || ''),
    name: String(trigger.Name || name),
    body: String(trigger.Body),
    lastModifiedDate: trigger.LastModifiedDate ? String(trigger.LastModifiedDate) : '',
    type: 'ApexTrigger'
  };
}

async function fetchApexSourceForViewer(org, sid, { sourceId, sourceName, sourceType, uniqueMatch }) {
  if (sourceType !== 'ApexTrigger') {
    const source = await fetchApexClassSource(org, sid, {
      ...(sourceId ? { classId: sourceId } : {}),
      ...(sourceName ? { className: sourceName } : {}),
      uniqueMatch
    });
    return source ? { ...source, type: 'ApexClass' } : null;
  }
  const field = sourceId ? 'Id' : 'Name';
  const value = escapeSoqlLiteral(sourceId || sourceName);
  const soql = `SELECT Id, Name, Body, LastModifiedDate FROM ApexTrigger WHERE ${field} = '${value}' LIMIT ${!sourceId && uniqueMatch ? 2 : 1}`;
  let rows = [];
  try {
    rows = (await restQuery(org.instanceUrl, sid, org.apiVersion, soql)) || [];
  } catch {
    rows = [];
  }
  if (!rows.length) {
    try {
      rows = (await toolingQuery(org.instanceUrl, sid, org.apiVersion, soql)) || [];
    } catch {
      rows = [];
    }
  }
  if (!sourceId && uniqueMatch && rows.length > 1) return { ambiguous: true };
  const row = rows[0];
  if (!String(row?.Body || '').trim()) return null;
  return {
    id: String(row.Id || sourceId),
    name: String(row.Name || sourceName),
    body: String(row.Body),
    lastModifiedDate: row.LastModifiedDate ? String(row.LastModifiedDate) : '',
    type: 'ApexTrigger'
  };
}

/** Error devuelto al comparador cuando falla la API Salesforce (título del toast = errorCode). */
function queryExplorerCatchErrorPayload(e, { preserveFullError = false } = {}) {
  const error = sanitizeUiError(e?.message || e, preserveFullError ? { maxLength: Infinity } : undefined);
  /** @type {{ ok: false, error: string, errorCode?: string }} */
  const out = { ok: false, error };
  if (preserveFullError) out.preserveFullError = true;
  if (e && typeof e === 'object' && e.salesforceErrorCode) {
    const c = String(e.salesforceErrorCode).trim();
    if (c) out.errorCode = c;
  }
  return out;
}
import {
  retrievePermissionSetZip,
  retrieveProfileZip,
  retrieveFlexiPageZip,
  retrievePackageXmlZip,
  describeMetadata,
  listMetadataWithFolderFallback,
  buildQuickOpenMetadataIndex,
  createDeployZipBase64,
  createBundleDeployZipBase64,
  artifactTypeToMetadataType,
  deployZipBase64,
  deployAndWait,
  checkDeployStatus
} from '../shared/metadataRetrieve.js';
import { formatMetadataApiVersion } from '../shared/metadataApiVersion.js';
import {
  fetchPermissionContainerData,
  searchPermissionContainers,
  searchPermissionUsers,
  fetchPermissionUserData,
  fetchAccessByResource,
  searchPermissionResources,
  searchCustomPermissions,
  fetchAssignmentsForCustomPermission
} from '../shared/permissionsDiffApi.js';
import {
  applyPermissionAccessBatch,
  describePermissionAccessObject,
  previewPermissionAccess,
  searchPermissionAccessObjects,
  searchPermissionAccessTargets
} from '../shared/permissionAccessApi.js';
import {
  resolveHistoryContext,
  queryFieldHistoryRows,
  isValidSalesforceRecordId
} from '../shared/fieldHistoryApi.js';
import {
  listCustomSettingTypes,
  listCustomMetadataTypes,
  fetchSetupRecordsForType
} from '../shared/setupRecordsCompareApi.js';
import {
  compareRestMemberBatch,
  listMembersForMetadataType
} from '../shared/metadataTypeCompareApi.js';
import {
  beginMetadataTypeCompareSession,
  cancelMetadataTypeCompareSessions,
  isMetadataTypeCompareGenerationCurrent,
  metadataTypeCompareCancelOpts
} from './metadataTypeCompareSession.js';
import {
  resolveObjectFromRecordId,
  fetchRecordForCompare
} from '../shared/recordCompareApi.js';
import {
  createRecordViewerRecord,
  deleteRecordViewerRecord,
  fetchRecordViewerPayload,
  fetchViewAllPermissions,
  fetchRecordViewerPermissionSources,
  patchRecordViewerRecords,
  resolveRecordViewerTarget
} from '../shared/recordViewerApi.js';
import { RECORD_ID_RE, buildRecordViewerCloneFields, canEditRecordField, reconcileRecordViewerPatch } from '../shared/recordViewerCore.js';
import {
  analyzeDependencies,
  buildCustomObjectNameSoql,
  buildFieldObjectSoql,
  buildSearchSoql,
  collectCustomFieldIds,
  collectCustomObjectIdsFromFieldMap,
  enrichCategoriesWithReferencedBy,
  fetchReferencedByMap,
  filterListMetadataForSearch,
  getListMetadataType,
  groupNodesIntoCategories,
  mapFieldObjectRows,
  mapListMetadataRows,
  mapObjectNameRows,
  mapSearchRows,
  resolveSearchItemIds,
  getSeedTypeById,
  usesToolingSearch
} from '../shared/dependencyExplorer.js';
import {
  authStatusCache,
  depExplorerListCache,
  describeGlobalCache,
  describeSobjectCache,
  indexCache,
  sourceCache,
  versionCache
} from './caches.js';
import { DEBUG_LOGS } from './config.js';
import { appendTelemetryOptInLog, appendTelemetryOptOutLog, appendUsageLog, escapeSoqlLiteral } from './usageLog.js';
import { captureLogiUsage } from './logi/posthogLogiTelemetry.js';
import { sendPosthogException, maybeSendFirstOrgConnectedTelemetry } from './posthogTelemetry.js';
import { classifyError, toError } from '../shared/errorTelemetryPolicy.js';
import { getSalesforceErrorInfo, isOwnRequestHandler } from '../shared/salesforceErrorInfo.js';
import { resolveTelemetryUserLabel } from './telemetryUserResolver.js';
import { resolveOrgConnectedUser, resolveOrgConnectedUsers } from './orgConnectedUser.js';
import {
  resolveApexLogBodyFetchLimit,
  sanitizeOrgForConfigExport,
  sanitizeOrgForConfigImport
} from './helpers/messageHandlerHelpers.js';

const apexLogContextCache = new Map();

async function enrichApexLogRowsWithExecutionContext(instanceUrl, sid, apiVersion, rows, opts = {}) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return [];
  const bodyFetchLimit = resolveApexLogBodyFetchLimit(list.length, opts);
  const concurrency = Math.max(1, Math.min(6, Number(opts.concurrency) || 4));
  const queue = list.map((row, index) => ({ row, index }));
  const out = new Array(list.length);

  const runOne = async () => {
    while (queue.length) {
      const item = queue.shift();
      if (!item) continue;
      const row = item.row && typeof item.row === 'object' ? item.row : {};
      const logId = row.Id != null ? String(row.Id).replace(/[^a-zA-Z0-9]/g, '') : '';
      let meta = resolveApexLogExecutionContext('', row);
      const shouldFetchBody = item.index < bodyFetchLimit && !!logId;
      if (shouldFetchBody) {
        // Una lectura parcial (bodyMaxBytes) no debe sustituir a la completa en la caché compartida.
        const partial = Number(opts.bodyMaxBytes) > 0;
        const cacheKey = `${String(instanceUrl)}|${logId}${partial ? `|${Number(opts.bodyMaxBytes)}` : ''}`;
        // Una lectura completa previa también vale para la parcial (es igual o más precisa).
        const cached = apexLogContextCache.get(cacheKey) ||
          (partial ? apexLogContextCache.get(`${String(instanceUrl)}|${logId}`) : undefined);
        if (cached) {
          meta = mergeApexLogExecutionContext(cached, meta);
        } else {
          try {
            const body = await fetchApexLogBody(instanceUrl, sid, apiVersion, logId, {
              maxBytes: Number(opts.bodyMaxBytes) > 0 ? Number(opts.bodyMaxBytes) : 196_608
            });
            const parsed = resolveApexLogExecutionContext(body, row);
            apexLogContextCache.set(cacheKey, parsed);
            meta = parsed;
          } catch {
            /* metadata fallback ya en meta */
          }
        }
      }
      out[item.index] = {
        ...row,
        Type: meta.logType || 'N/A',
        Name: meta.logName || 'N/A',
        Method: meta.logMethod || 'N/A'
      };
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, () => runOne()));
  return out.map(
    (r, i) => r || { ...(list[i] || {}), Type: 'N/A', Name: 'N/A', Method: 'N/A' }
  );
}
import {
  loadExtensionSettings,
  getApexTestsClassNameLikePatterns,
  getApexTestsTraceDebugLevel,
  getApexTestsCoverageMinPercent,
  getMetadataDeployMaxAttempts,
  getMetadataDeployPollIntervalMs,
  getDebugLogsListMaxRows,
  getSetupAuditQueryDefaultLimit,
  getApexLogCustomObjects
} from '../shared/extensionSettings.js';
import { fetchApexLogCustomRecords } from './apexLogCustomRecords.js';
import { stageApexViewerPayload, takeApexViewerPayload } from './apexViewerStaging.js';
import { isTestSetupApexTestResult } from '../shared/apexTestMakeDataMethod.js';
import { pickPrimaryApexTestServletRow } from '../shared/apexTestServletPick.js';
import { isOrgAlreadySaved } from '../shared/orgPrefs.js';
import { RetrieveCancelledError } from '../shared/metadataRetrieve.js';
import { sanitizeUiError } from '../shared/sanitizeUiError.js';
import { isTrustedExtensionSender } from '../shared/trustedSender.js';
import { handleSfInjectMessage, isSfInjectMessageType } from '../sfInject/background/handlers.js';
import { pickUsageLogEntry } from '../shared/usageLogEntry.js';
import {
  beginRetrieveSession,
  cancelRetrieveSessions,
  isRetrieveGenerationCurrent,
  retrieveCancelOpts
} from './retrieveSession.js';
import { featureControlBlockedResponse } from './featureControlsGuard.js';
import {
  handleLogiAdvisorBootstrap,
  handleLogiAdvisorChat,
  handleLogiAdvisorChatTitle,
  handleLogiAdvisorCompactHistory,
  handleLogiAdvisorSummarize,
  handleLogiAdvisorCancel,
  handleLogiAdvisorCheckUsageLimits,
  handleLogiAdvisorGetConfig,
  handleLogiAdvisorGetSessionIteration,
  handleLogiAdvisorSaveSettings,
  handleLogiAdvisorTestByok,
  handleLogiAdvisorGetModelPricing,
  isReadOnlySalesforceQuery
} from './logi/apexLogAiAdvisor.js';
import { cancelAllLogiRequests } from './logi/logiAdvisorRequests.js';
import { requestLogiAccessRevocation } from './logi/logiRevokeAccess.js';
import { deleteAllLogiConversations } from '../shared/logi/logiAdvisorSession.js';
import { slimQueryRecords } from '../shared/logi/apexLogAiContext.js';
import { assertLogiEntitlement } from '../shared/logi/logiEntitlement.js';
import { replyLogiFailure } from './logi/logiHandlerReply.js';
import { loadLogiUserSettings, saveLogiUserSettings } from '../shared/logi/logiUserSettings.js';
import { handleLogiRunAction } from './logi/logiRunAction.js';
import { handleLogiWorkflow } from './logi/logiWorkflows.js';
import { isLogiAccessAllowed } from '../code/lib/logi/logiAccessSettings.js';
import {
  deleteLogiProviderSetting,
  getLogiProviderSettings,
  listLogiProviderModels,
  saveLogiProviderSetting,
  sanitizeLogiProviderConfig,
  testLogiProviderSetting
} from './logi/logiProviderSettings.js';

/**
 * @param {(response: object) => void} reply
 * @param {unknown} e
 * @param {{ handler?: string, artifact_type?: string, phase?: string }} [ctx]
 */
function replyHandlerError(reply, e, ctx = {}) {
  const err = toError(e);
  const sf = getSalesforceErrorInfo(err);
  const handlerType = String(reply?.handlerType || ctx.handler || '').slice(0, 64);
  const telemetryCtx = {
    error_handled: 1,
    error_source: 'service_worker.handler',
    handler: handlerType,
    artifact_type: String(ctx.artifact_type || 'ServiceWorker').slice(0, 64),
    phase: String(ctx.phase || handlerType || 'handler').slice(0, 64),
    reason: String(ctx.reason || err.code || '').slice(0, 64),
    // Only handlers whose Salesforce requests are fully built by the extension can
    // blame a "malformed request" answer on us (see OWN_REQUEST_HANDLERS).
    ...(isOwnRequestHandler(handlerType) ? { sfoc_own_request: true } : {}),
    ...(sf.status ? { status: sf.status } : {}),
    ...(sf.errorCode ? { salesforceErrorCode: sf.errorCode } : {})
  };
  // Failures caused by the user, the org, Salesforce or the network are not reported.
  if (classifyError(err, telemetryCtx) === 'bug') {
    void sendPosthogException(err, telemetryCtx);
  }
  reply({
    ok: false,
    error: sanitizeUiError(e),
    ...(sf.errorCode ? { errorCode: sf.errorCode } : {}),
    ...(sf.status ? { status: sf.status } : {})
  });
}

/**
 * Failure reply for `aiAdvisor:*` / `logi:*`: `{ ok:false, reason, error, errorKey }`.
 * Only errors with no recognisable Logi reason are reported as bugs.
 * @param {(response: object) => void} reply
 * @param {unknown} e
 * @param {string} [fallbackReason]
 */
function replyLogiHandlerError(reply, e, fallbackReason) {
  replyLogiFailure(reply, e, {
    fallbackReason,
    report: (err) => {
      const error = toError(err);
      const ctx = { error_handled: 1, error_source: 'service_worker.handler', handler: 'logi', phase: 'logi' };
      if (classifyError(error, ctx) === 'bug') void sendPosthogException(error, ctx);
    }
  });
}

function retrieveCancelledResponse() {
  return { ok: false, cancelled: true };
}

/** @param {unknown} e @param {(response: object) => void} deliver */
function sendRetrieveErrorResponse(e, deliver) {
  if (e instanceof RetrieveCancelledError || (e && typeof e === 'object' && e.code === 'RETRIEVE_CANCELLED')) {
    deliver(retrieveCancelledResponse());
  } else {
    replyHandlerError(deliver, e, { artifact_type: 'Retrieve', phase: 'retrieve' });
  }
}

function buildApexClassNameLikeWhere(patterns) {
  const list = patterns && patterns.length ? patterns : ['%test%'];
  const parts = list.map((p) => `Name LIKE '${escapeSoqlLiteral(p)}'`);
  return `( ${parts.join(' OR ')} )`;
}

/**
 * Resta del total Pass los resultados de métodos `@TestSetup` (`IsTestSetup = true`).
 * Si la org no expone `IsTestSetup`, la consulta falla y se devuelve `outcomeCounts` sin cambiar.
 * @param {string} instanceUrl
 * @param {string} sid
 * @param {string} apiVersion
 * @param {string} jobIdForResults
 * @param {Record<string, number>} outcomeCounts
 */
async function adjustOutcomeCountsExcludingTestSetup(
  instanceUrl,
  sid,
  apiVersion,
  jobIdForResults,
  outcomeCounts
) {
  if (!outcomeCounts || outcomeCounts.Pass == null || Number(outcomeCounts.Pass) < 1) {
    return outcomeCounts;
  }
  let setupPassCount = 0;
  try {
    const soql = `SELECT COUNT(Id) FROM ApexTestResult WHERE AsyncApexJobId = '${escapeSoqlLiteral(
      jobIdForResults
    )}' AND Outcome = 'Pass' AND IsTestSetup = true`;
    const rows = await toolingQuery(instanceUrl, sid, apiVersion, soql);
    const row = rows && rows[0];
    if (row) {
      for (const [key, val] of Object.entries(row)) {
        if (key === 'attributes') continue;
        if (typeof val === 'number') {
          setupPassCount = val;
          break;
        }
      }
    }
  } catch {
    return outcomeCounts;
  }
  if (!setupPassCount) return outcomeCounts;
  const next = { ...outcomeCounts };
  next.Pass = Math.max(0, Number(next.Pass || 0) - setupPassCount);
  return next;
}

/**
 * @param {Record<string, unknown>} row
 */
function aggregateCountFromRow(row) {
  for (const [key, val] of Object.entries(row)) {
    if (key === 'attributes' || key === 'Outcome' || key === 'AsyncApexJobId') continue;
    if (typeof val === 'number') return val;
  }
  return 0;
}

/**
 * Conteos Outcome por job en una sola query (jobs terminales).
 * @returns {Promise<Map<string, Record<string, number>> | null>} null = usar fallback por job
 */
async function batchOutcomeCountsForTerminalJobs(instanceUrl, sid, apiVersion, jobIdsForResults) {
  const map = new Map();
  if (!jobIdsForResults.length) return map;
  const inList = jobIdsForResults
    .map((id) => `'${escapeSoqlLiteral(String(id))}'`)
    .join(',');
  try {
    const aggSoql = `SELECT AsyncApexJobId, Outcome, IsTestSetup, COUNT(Id) FROM ApexTestResult WHERE AsyncApexJobId IN (${inList}) GROUP BY AsyncApexJobId, Outcome, IsTestSetup`;
    let agg;
    let supportsIsTestSetup = true;
    try {
      agg = await toolingQuery(instanceUrl, sid, apiVersion, aggSoql);
    } catch {
      supportsIsTestSetup = false;
      const legacyAggSoql = `SELECT AsyncApexJobId, Outcome, COUNT(Id) FROM ApexTestResult WHERE AsyncApexJobId IN (${inList}) GROUP BY AsyncApexJobId, Outcome`;
      agg = await toolingQuery(instanceUrl, sid, apiVersion, legacyAggSoql);
    }
    for (const row of agg || []) {
      const jid = row.AsyncApexJobId != null ? String(row.AsyncApexJobId) : '';
      if (!jid) continue;
      const k = row.Outcome != null ? String(row.Outcome) : '?';
      if (k === 'Pass' && isTestSetupApexTestResult(row)) continue;
      const n = aggregateCountFromRow(row);
      if (!map.has(jid)) map.set(jid, {});
      const oc = map.get(jid);
      oc[k] = (oc[k] || 0) + n;
      if (jid.length >= 15) map.set(jid.slice(0, 15), oc);
    }
    if (!supportsIsTestSetup) {
      await Promise.all(
        jobIdsForResults.map(async (jobId) => {
          const id = String(jobId);
          const current = map.get(id) || map.get(id.slice(0, 15));
          if (!current) return;
          const adjusted = await adjustOutcomeCountsExcludingTestSetup(
            instanceUrl,
            sid,
            apiVersion,
            id,
            current
          );
          map.set(id, adjusted);
          if (id.length >= 15) map.set(id.slice(0, 15), adjusted);
        })
      );
    }
    return map;
  } catch {
    return null;
  }
}

const APEX_TEST_TERMINAL_JOB_STATUSES = new Set(['Completed', 'Failed', 'Aborted', 'Error']);

function isApexTestTerminalJobStatus(st) {
  return APEX_TEST_TERMINAL_JOB_STATUSES.has(String(st || '').trim());
}


function mergeApexCoverageJsonField(raw, coveredSet, uncoveredSet) {
  let c = raw;
  if (c == null) return;
  if (typeof c === 'string') {
    try {
      c = JSON.parse(c);
    } catch {
      return;
    }
  }
  if (typeof c !== 'object' || c === null) return;
  const cov = c.coveredLines ?? c.CoveredLines;
  const unc = c.uncoveredLines ?? c.UncoveredLines;
  if (Array.isArray(cov)) {
    for (const n of cov) {
      const x = Number(n);
      if (Number.isFinite(x) && x >= 1) coveredSet.add(x);
    }
  }
  if (Array.isArray(unc)) {
    for (const n of unc) {
      const x = Number(n);
      if (Number.isFinite(x) && x >= 1) uncoveredSet.add(x);
    }
  }
}
import {
  buildOrgFromActiveTab,
  checkOrgAuthStatus,
  getOrderedSavedOrgs,
  getSidForOrgId,
  resolveSidForOrgInTab,
  resolveSidForOrg,
  ALLOWED_SF_SUFFIXES,
  loadSavedOrgOrder,
  loadSavedOrgs,
  makeIndexKey,
  makeSourceKey,
  saveSavedOrgOrder,
  saveSavedOrgs,
  syncOrgOrderAfterAdd,
  syncOrgOrderAfterRemove
} from './orgHelpers.js';

const RECORD_VIEWER_REQUEST_PREFIX = 'sfoc_record_viewer_request:';
const RECORD_VIEWER_REQUEST_TTL_MS = 10 * 60 * 1000;

async function recordViewerContext(requestId, direct = {}, sender) {
  const id = String(requestId || '').trim();
  if (/^[a-f0-9-]{36}$/i.test(id)) {
    const key = `${RECORD_VIEWER_REQUEST_PREFIX}${id}`;
    const stored = await chrome.storage.session.get(key);
    const context = stored[key];
    if (context && Date.now() - Number(context.createdAt || 0) <= RECORD_VIEWER_REQUEST_TTL_MS && RECORD_ID_RE.test(String(context.recordId || ''))) return context;
    await chrome.storage.session.remove(key);
  }
  const recordId = String(direct.recordId || '').trim();
  const orgId = String(direct.orgId || '').trim();
  if (!RECORD_ID_RE.test(recordId) || !/^00D[A-Za-z0-9]{12}(?:[A-Za-z0-9]{3})?$/.test(orgId)) return null;
  let instance;
  try { instance = new URL(String(direct.instance || '')); } catch { return null; }
  const host = instance.hostname.toLowerCase();
  if (instance.protocol !== 'https:' || !ALLOWED_SF_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))) return null;
  const saved = await loadSavedOrgs();
  const savedOrg = saved[orgId];
  if (savedOrg && new URL(savedOrg.instanceUrl).origin === instance.origin) return { orgId, recordId, org: savedOrg };
  const sid = await resolveSidForOrgInTab(
    { id: orgId, instanceUrl: instance.origin },
    sender?.tab?.id,
    { strictStore: true, allowCurrentContextFallback: true }
  );
  if (!sid) return null;
  try {
    const orgInfo = await getOrganizationInfo(instance.origin, sid, '63.0');
    if (normalizeSalesforceIdKey(orgInfo.id) !== normalizeSalesforceIdKey(orgId)) return null;
    return { orgId, recordId, sid, org: { id: orgInfo.id, displayName: orgInfo.name, label: instance.hostname, instanceUrl: instance.origin, apiVersion: '63.0', isSandbox: orgInfo.isSandbox } };
  } catch { return null; }
}

export function installMessageHandlers() {
  chrome.runtime.onMessage.addListener((message, sender, rawRespond) => {
    if (!isTrustedExtensionSender(sender)) {
      rawRespond({ ok: false, reason: 'UNTRUSTED_SENDER' });
      return false;
    }
    /** @param {object} payload */
    const reply = (payload) => {
      if (
        payload &&
        typeof payload === 'object' &&
        Object.prototype.hasOwnProperty.call(payload, 'error') &&
        payload.error != null &&
        payload.error !== ''
      ) {
        const preserveFullError = payload.preserveFullError === true;
        const response = { ...payload };
        delete response.preserveFullError;
        rawRespond({
          ...response,
          error: sanitizeUiError(payload.error, preserveFullError ? { maxLength: Infinity } : undefined)
        });
      } else {
        rawRespond(payload);
      }
    };
    // Lets `replyHandlerError` know which handler failed without touching every call site.
    reply.handlerType = typeof message?.type === 'string' ? message.type : '';
    (async () => {
      try {
        if (isSfInjectMessageType(message?.type)) {
          const sfRes = await handleSfInjectMessage(message, sender);
          if (sfRes != null) {
            reply(sfRes);
            return;
          }
        }
        switch (message?.type) {
          case 'logi:workflow':
            reply(await handleLogiWorkflow(message));
            break;
          case 'support:request':
            reply(await handleSupportRequest(message, sender));
            break;
          case 'sfoc:ping': {
            reply({
              ok: true,
              extensionId: chrome.runtime.id,
              version: chrome.runtime.getManifest().version
            });
            break;
          }
          case 'discoverActiveOrg': {
            const res = await buildOrgFromActiveTab();
            reply(res);
            break;
          }
          case 'retrieve:begin': {
            {
              const blocked = featureControlBlockedResponse('retrieve');
              if (blocked) {
                reply(blocked);
                break;
              }
            }
            reply({ ok: true, generation: beginRetrieveSession() });
            break;
          }
          case 'retrieve:cancel': {
            reply({ ok: true, generation: cancelRetrieveSessions() });
            break;
          }
          case 'metadataTypeCompare:begin': {
            reply({ ok: true, generation: beginMetadataTypeCompareSession() });
            break;
          }
          case 'metadataTypeCompare:cancel': {
            reply({ ok: true, generation: cancelMetadataTypeCompareSessions() });
            break;
          }
          case 'metadataTypeCompare:listMembers': {
            const { orgId, metadataType, folder, compareGeneration: gen } = message;
            if (!isMetadataTypeCompareGenerationCurrent(gen)) {
              return reply({ ok: false, reason: 'CANCELLED' });
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) throw new Error('Org not saved');
            const sid = await resolveSidForOrg(org);
            if (!sid) return reply({ ok: false, reason: 'NO_SID' });
            try {
              const members = await listMembersForMetadataType(
                org.instanceUrl,
                sid,
                org.apiVersion,
                String(metadataType || ''),
                folder != null && folder !== '' ? String(folder) : undefined
              );
              if (!isMetadataTypeCompareGenerationCurrent(gen)) {
                return reply({ ok: false, reason: 'CANCELLED' });
              }
              reply({ ok: true, members });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'metadataTypeCompare:compareRestBatch': {
            const {
              leftOrgId,
              rightOrgId,
              metadataType,
              memberNames,
              compareGeneration: gen
            } = message;
            if (!isMetadataTypeCompareGenerationCurrent(gen)) {
              return reply({ ok: false, reason: 'CANCELLED' });
            }
            const saved = await loadSavedOrgs();
            const leftOrg = saved[leftOrgId];
            const rightOrg = saved[rightOrgId];
            if (!leftOrg || !rightOrg) throw new Error('Org not saved');
            const leftSid = await resolveSidForOrg(leftOrg);
            const rightSid = await resolveSidForOrg(rightOrg);
            if (!leftSid || !rightSid) return reply({ ok: false, reason: 'NO_SID' });
            try {
              const resultsMap = await compareRestMemberBatch({
                leftInstanceUrl: leftOrg.instanceUrl,
                leftSid,
                rightInstanceUrl: rightOrg.instanceUrl,
                rightSid,
                apiVersion: leftOrg.apiVersion,
                metadataType: String(metadataType || ''),
                memberNames: Array.isArray(memberNames) ? memberNames : [],
                isCancelled: metadataTypeCompareCancelOpts(gen).isCancelled
              });
              if (!isMetadataTypeCompareGenerationCurrent(gen)) {
                return reply({ ok: false, reason: 'CANCELLED' });
              }
              const rows = [...resultsMap.entries()].map(([key, value]) => ({
                key,
                status: value.status,
                ...(value.detail ? { detail: value.detail } : {})
              }));
              reply({ ok: true, rows });
            } catch (e) {
              if (e?.code === 'METADATA_TYPE_COMPARE_CANCELLED') {
                return reply({ ok: false, reason: 'CANCELLED' });
              }
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'syncOrgsFromActiveTab': {
            const discovered = await buildOrgFromActiveTab();
            let addedOrg = null;
            if (discovered.ok && discovered.org) {
              const saved = await loadSavedOrgs();
              const list = Object.values(saved);
              if (!isOrgAlreadySaved(discovered.org, list)) {
                saved[discovered.org.id] = discovered.org;
                await saveSavedOrgs(saved);
                await syncOrgOrderAfterAdd(discovered.org.id);
                addedOrg = discovered.org;
                authStatusCache.del(`auth:${discovered.org.id}`);
              }
            }
            const orgs = await getOrderedSavedOrgs();
            const entries = await Promise.all(
              orgs.map(async (org) => [org.id, await checkOrgAuthStatus(org, true)])
            );
            reply({
              ok: true,
              orgs,
              addedOrg,
              statuses: Object.fromEntries(entries)
            });
            break;
          }
          case 'addOrg': {
            const saved = await loadSavedOrgs();
            const org = message.org;
            if (!org || !org.id) throw new Error('Invalid org');
            saved[org.id] = org;
            await saveSavedOrgs(saved);
            await syncOrgOrderAfterAdd(org.id);
            try {
              const sid = await resolveSidForOrg(org);
              if (sid) await syncOrgSandboxFlagIfNeeded(org, sid);
            } catch {
              /* ignore */
            }
            void maybeSendFirstOrgConnectedTelemetry(org);
            reply({ ok: true });
            break;
          }
          case 'reorderSavedOrgs': {
            const saved = await loadSavedOrgs();
            const incoming = (message.orgIds || []).filter((id) => typeof id === 'string' && saved[id]);
            const seen = new Set(incoming);
            for (const id of Object.keys(saved)) {
              if (!seen.has(id)) incoming.push(id);
            }
            await saveSavedOrgOrder(incoming);
            reply({ ok: true });
            break;
          }
          case 'listSavedOrgs': {
            const orgs = await getOrderedSavedOrgs();
            reply({ ok: true, orgs });
            break;
          }
          case 'auth:getStatuses': {
            const saved = await loadSavedOrgs();
            const orgs = Object.values(saved);
            const force = !!message.force;
            const entries = await Promise.all(orgs.map(async (org) => [org.id, await checkOrgAuthStatus(org, force)]));
            const statuses = Object.fromEntries(entries);
            reply({ ok: true, statuses });
            break;
          }
          case 'getOrgConnectedUser': {
            const user = await resolveOrgConnectedUser(message.orgId, {
              force: !!message.force
            });
            reply({ ok: true, user: user || null });
            break;
          }
          case 'getOrgConnectedUsers': {
            const users = await resolveOrgConnectedUsers(message.orgIds, {
              force: !!message.force
            });
            reply({ ok: true, users });
            break;
          }
          case 'auth:reauth': {
            const saved = await loadSavedOrgs();
            const orgId = message.orgId;
            const org = saved[orgId];
            if (!org) return reply({ ok: false, error: 'Org not found' });
            const url = `${String(org.instanceUrl).replace(/\/$/, '')}/?login=true`;
            try {
              await chrome.tabs.create({ url });
              authStatusCache.del(`auth:${org.id}`);
              reply({ ok: true });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'removeOrg': {
            const saved = await loadSavedOrgs();
            delete saved[message.orgId];
            await saveSavedOrgs(saved);
            await syncOrgOrderAfterRemove(message.orgId);
            reply({ ok: true });
            break;
          }
          case 'orgs:exportConfig': {
            const saved = await loadSavedOrgs();
            const order = (await loadSavedOrgOrder()) || Object.keys(saved);
            const extras = await chrome.storage.sync.get(['orgAliases', 'orgGroups']);
            const orgs = {};
            for (const [id, row] of Object.entries(saved)) {
              const clean = sanitizeOrgForConfigExport(row);
              if (clean) orgs[id] = clean;
            }
            reply({
              ok: true,
              payload: {
                formatVersion: 1,
                exportedAt: new Date().toISOString(),
                orgs,
                order: Array.isArray(order) ? order.filter((x) => orgs[x]) : Object.keys(orgs),
                orgAliases: extras.orgAliases && typeof extras.orgAliases === 'object' ? extras.orgAliases : {},
                orgGroups: extras.orgGroups && typeof extras.orgGroups === 'object' ? extras.orgGroups : {}
              }
            });
            break;
          }
          case 'orgs:importConfig': {
            const data = message.data;
            const replace = !!message.replace;
            if (!data || typeof data !== 'object' || !data.orgs || typeof data.orgs !== 'object') {
              reply({ ok: false, error: 'INVALID_PAYLOAD' });
              break;
            }
            const next = replace ? {} : await loadSavedOrgs();
            for (const [idKey, row] of Object.entries(data.orgs)) {
              const clean = sanitizeOrgForConfigImport(row, idKey);
              if (clean) next[clean.id] = clean;
            }
            await saveSavedOrgs(next);
            let order = Array.isArray(data.order) ? data.order.filter((x) => typeof x === 'string' && next[x]) : [];
            if (replace) {
              if (!order.length) order = Object.keys(next);
            } else if (order.length) {
              const seen = new Set(order);
              for (const id of Object.keys(next)) {
                if (!seen.has(id)) order.push(id);
              }
            } else {
              order = Object.keys(next);
            }
            await saveSavedOrgOrder(order);
            const cur = await chrome.storage.sync.get(['orgAliases', 'orgGroups']);
            const mergeAliases = data.orgAliases && typeof data.orgAliases === 'object' ? data.orgAliases : {};
            const mergeGroups = data.orgGroups && typeof data.orgGroups === 'object' ? data.orgGroups : {};
            await chrome.storage.sync.set({
              orgAliases: replace ? mergeAliases : { ...(cur.orgAliases || {}), ...mergeAliases },
              orgGroups: replace ? mergeGroups : { ...(cur.orgGroups || {}), ...mergeGroups }
            });
            authStatusCache.clear();
            reply({ ok: true, count: Object.keys(next).length });
            break;
          }
          case 'flowAnalyzer:read': {
            const saved = await loadSavedOrgs();
            const org = saved[message.orgId];
            if (!org) { reply({ ok: false, reason: 'ORG_MISSING' }); break; }
            const sid = await resolveSidForOrg(org);
            if (!sid) { reply({ ok: false, reason: 'NO_SID' }); break; }
            const id = String(message.id || '');
            const validId = /^[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?$/.test(id);
            let query;
            if (message.kind === 'catalog') {
              query = 'SELECT Id, DeveloperName, NamespacePrefix, MasterLabel, ActiveVersionId, LatestVersionId FROM FlowDefinition ORDER BY MasterLabel';
            } else if (message.kind === 'versions' && validId) {
              query = `SELECT Id, VersionNumber, Status FROM Flow WHERE DefinitionId = '${id}' ORDER BY VersionNumber DESC`;
            } else if (message.kind === 'metadata' && validId) {
              query = `SELECT Id, Metadata FROM Flow WHERE Id = '${id}'`;
            } else { reply({ ok: false, reason: 'INVALID_REQUEST' }); break; }
            try {
              const rows = await toolingQueryAll(org.instanceUrl, sid, org.apiVersion, query);
              if (message.kind === 'metadata') {
                if (!rows.length) reply({ ok: false, reason: 'NOT_FOUND' });
                else if (!rows[0].Metadata) reply({ ok: false, reason: 'PROTECTED' });
                else reply({ ok: true, metadata: rows[0].Metadata });
              } else reply({ ok: true, records: rows });
            } catch (error) {
              reply({ ok: false, reason: error?.status === 401 ? 'NO_SID' : error?.status === 403 ? 'FORBIDDEN' : 'REQUEST_FAILED' });
            }
            break;
          }
          case 'searchIndex': {
            const { orgId, artifactType, prefix } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) throw new Error('Org not saved');
            const sid = await resolveSidForOrg(org);
            if (!sid) return reply({ ok: false, reason: 'NO_SID' });

            const key = makeIndexKey(orgId, artifactType, prefix);
            const cached = indexCache.get(key);
            if (cached) return reply({ ok: true, items: cached, cached: true });

            try {
              const items = await apiSearchIndex(org.instanceUrl, sid, org.apiVersion, artifactType, prefix || '');
              indexCache.set(key, items);
              reply({ ok: true, items });
            } catch (e) {
              if (e && (e.status === 401 || e.status === 403)) {
                indexCache.clear();
                sourceCache.clear();
              }
              reply({ ok: false, error: 'Request failed. Please retry or re-authenticate.' });
            }
            break;
          }
          case 'quickOpen:buildIndex': {
            const { orgId } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) throw new Error('Org not saved');
            const sid = await resolveSidForOrg(org);
            if (!sid) return reply({ ok: false, reason: 'NO_SID' });

            try {
              const items = await buildQuickOpenMetadataIndex(
                org.instanceUrl,
                sid,
                org.apiVersion
              );
              reply({ ok: true, items });
            } catch (e) {
              if (e && (e.status === 401 || e.status === 403)) {
                indexCache.clear();
                sourceCache.clear();
              }
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'fetchSource': {
            const { orgId, artifactType, descriptor, listOnly } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) throw new Error('Org not saved');
            const sid = await resolveSidForOrg(org);
            if (!sid) return reply({ ok: false, reason: 'NO_SID' });

            if (listOnly) {
              try {
                const files = await apiFetchSourceListOnly(
                  org.instanceUrl,
                  sid,
                  org.apiVersion,
                  artifactType,
                  descriptor
                );
                reply({ ok: true, files });
              } catch (e) {
                if (e && (e.status === 401 || e.status === 403)) {
                  indexCache.clear();
                  sourceCache.clear();
                }
                reply({ ok: false, error: 'Request failed. Please retry or re-authenticate.' });
              }
              break;
            }

            const key = makeSourceKey(orgId, artifactType, descriptor);
            const rawCached = sourceCache.get(key);
            const normalizedCached =
              rawCached && Array.isArray(rawCached)
                ? { files: rawCached, versionSignature: sourceSignatureFromFiles(rawCached) }
                : rawCached && Array.isArray(rawCached.files)
                  ? {
                      files: rawCached.files,
                      versionSignature:
                        rawCached.versionSignature || sourceSignatureFromFiles(rawCached.files)
                    }
                  : null;

            if (normalizedCached) {
              try {
                const liveSig = await apiFetchSourceVersionSignature(
                  org.instanceUrl,
                  sid,
                  org.apiVersion,
                  artifactType,
                  descriptor
                );
                if (liveSig === normalizedCached.versionSignature) {
                  reply({ ok: true, files: normalizedCached.files, cached: true });
                  break;
                }
              } catch {
                // si falla la comprobación de versión, seguimos con fetch completo
              }
            }

            try {
              const files = await apiFetchSource(org.instanceUrl, sid, org.apiVersion, artifactType, descriptor);
              sourceCache.set(key, {
                files,
                versionSignature: sourceSignatureFromFiles(files)
              });
              reply({ ok: true, files });
            } catch (e) {
              if (e && (e.status === 401 || e.status === 403)) {
                indexCache.clear();
                sourceCache.clear();
              }
              reply({ ok: false, error: 'Request failed. Please retry or re-authenticate.' });
            }
            break;
          }
          case 'usage:log': {
            const picked = pickUsageLogEntry(message.entry || {});
            try {
              if (DEBUG_LOGS)
                console.log('[usage:log] received', {
                  kind: picked.kind,
                  artifactType: picked.artifactType,
                  leftOrgId: picked.leftOrgId,
                  rightOrgId: picked.rightOrgId,
                  viaRetrieveZip: !!picked.viaRetrieveZip,
                  phase: picked.phase
                });
            } catch {}
            await appendUsageLog(picked);
            reply({ ok: true });
            break;
          }
          case 'telemetry:opt-out': {
            try {
              await appendTelemetryOptOutLog();
            } catch {}
            reply({ ok: true });
            break;
          }
          case 'telemetry:opt-in': {
            try {
              await appendTelemetryOptInLog();
            } catch {}
            reply({ ok: true });
            break;
          }
          case 'telemetry:logiUsage': {
            try {
              const { type: _type, action, ...rest } = message;
              await captureLogiUsage({ action, ...rest });
            } catch {}
            reply({ ok: true });
            break;
          }
          case 'telemetry:resolveUserLabel': {
            try {
              const ctx = await resolveTelemetryUserLabel({
                rightOrgId: message.rightOrgId,
                leftOrgId: message.leftOrgId
              });
              if (!ctx?.sfUserLabel) {
                reply({ ok: false });
                break;
              }
              reply({
                ok: true,
                sfUserLabel: ctx.sfUserLabel
              });
            } catch {
              reply({ ok: false });
            }
            break;
          }
          case 'telemetry:exception': {
            try {
              const err = new Error(String(message.message || 'unknown').slice(0, 2000));
              if (message.name) err.name = String(message.name).slice(0, 128);
              if (message.stack) err.stack = String(message.stack).slice(0, 8000);
              if (Number.isInteger(message.status)) err.status = message.status;
              if (typeof message.salesforceErrorCode === 'string') {
                err.salesforceErrorCode = message.salesforceErrorCode.slice(0, 64);
              }
              if (message.soapFault === true) err.soapFault = true;
              const ctx =
                message.context && typeof message.context === 'object' ? message.context : {};
              const sent = await sendPosthogException(err, ctx);
              reply({ ok: sent });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'apexViewer:stage': {
            try {
              const il = message.initialLine;
              const id = stageApexViewerPayload(message.title, message.content, {
                initialLine: il != null ? Number(il) : undefined,
                downloadFileName: message.downloadFileName,
                defaultTab: message.defaultTab,
                orgId: message.orgId,
                orgLabel: message.orgLabel,
                instanceUrl: message.instanceUrl,
                logId: message.logId,
                resourceId: message.resourceId,
                resourceName: message.resourceName,
                resourceType: message.resourceType
              });
              reply({ ok: true, id });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'apexViewer:take': {
            const v = takeApexViewerPayload(message.id);
            if (!v) {
              reply({ ok: false, error: 'NOT_FOUND' });
              break;
            }
            reply({
              ok: true,
              title: v.title,
              content: v.content,
              ...(v.initialLine != null ? { initialLine: v.initialLine } : {}),
              ...(v.downloadFileName ? { downloadFileName: v.downloadFileName } : {}),
              ...(v.defaultTab ? { defaultTab: v.defaultTab } : {}),
              ...(v.orgId ? { orgId: v.orgId } : {}),
              ...(v.orgLabel ? { orgLabel: v.orgLabel } : {}),
              ...(v.instanceUrl ? { instanceUrl: v.instanceUrl } : {}),
              ...(v.logId ? { logId: v.logId } : {}),
              ...(v.resourceId ? { resourceId: v.resourceId } : {}),
              ...(v.resourceName ? { resourceName: v.resourceName } : {}),
              ...(v.resourceType ? { resourceType: v.resourceType } : {})
            });
            break;
          }
          case 'metadata:retrievePermissionSet': {
            {
              const blocked = featureControlBlockedResponse('retrieve');
              if (blocked) {
                reply(blocked);
                break;
              }
            }
            const { orgId, permSetName, retrieveGeneration: gen } = message;
            if (!isRetrieveGenerationCurrent(gen)) {
              return reply(retrieveCancelledResponse());
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) throw new Error('Org not saved');
            const sid = await resolveSidForOrg(org);
            if (!sid) return reply({ ok: false, reason: 'NO_SID' });

            try {
              let memberFullName = String(permSetName || '').trim();
              if (memberFullName && !memberFullName.includes('__')) {
                try {
                  const rows = await restQuery(
                    org.instanceUrl,
                    sid,
                    org.apiVersion,
                    `SELECT Name, NamespacePrefix FROM PermissionSet WHERE Name = '${escapeSoqlLiteral(memberFullName)}' LIMIT 1`
                  );
                  const row = rows && rows[0] ? rows[0] : null;
                  const ns = row && row.NamespacePrefix ? String(row.NamespacePrefix).trim() : '';
                  const name = row && row.Name ? String(row.Name).trim() : memberFullName;
                  if (ns) memberFullName = `${ns}__${name}`;
                } catch {}
              }

              await loadExtensionSettings();
              const { zipBase64, meta } = await retrievePermissionSetZip(
                org.instanceUrl,
                sid,
                org.apiVersion,
                memberFullName,
                retrieveCancelOpts(gen)
              );
              if (!isRetrieveGenerationCurrent(gen)) {
                return reply(retrieveCancelledResponse());
              }
              reply({
                ok: true,
                zipBase64,
                fileName: `${memberFullName}_permissionset.zip`,
                lastModifiedByName: meta?.lastModifiedByName || '',
                lastModifiedByUsername: meta?.lastModifiedByUsername || '',
                lastModifiedDate: meta?.lastModifiedDate || ''
              });
            } catch (e) {
              sendRetrieveErrorResponse(e, reply);
            }
            break;
          }
          case 'metadata:retrieveProfile': {
            {
              const blocked = featureControlBlockedResponse('retrieve');
              if (blocked) {
                reply(blocked);
                break;
              }
            }
            const { orgId, profileName, retrieveGeneration: gen } = message;
            if (!isRetrieveGenerationCurrent(gen)) {
              return reply(retrieveCancelledResponse());
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) throw new Error('Org not saved');
            const sid = await resolveSidForOrg(org);
            if (!sid) return reply({ ok: false, reason: 'NO_SID' });

            try {
              await loadExtensionSettings();
              const { zipBase64, meta } = await retrieveProfileZip(
                org.instanceUrl,
                sid,
                org.apiVersion,
                profileName,
                retrieveCancelOpts(gen)
              );
              if (!isRetrieveGenerationCurrent(gen)) {
                return reply(retrieveCancelledResponse());
              }
              reply({
                ok: true,
                zipBase64,
                fileName: `${profileName}_profile.zip`,
                lastModifiedByName: meta?.lastModifiedByName || '',
                lastModifiedByUsername: meta?.lastModifiedByUsername || '',
                lastModifiedDate: meta?.lastModifiedDate || ''
              });
            } catch (e) {
              sendRetrieveErrorResponse(e, reply);
            }
            break;
          }
          case 'metadata:retrieveFlexiPage': {
            {
              const blocked = featureControlBlockedResponse('retrieve');
              if (blocked) {
                reply(blocked);
                break;
              }
            }
            const { orgId, flexiPageName, retrieveGeneration: gen } = message;
            if (!isRetrieveGenerationCurrent(gen)) {
              return reply(retrieveCancelledResponse());
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) throw new Error('Org not saved');
            const sid = await resolveSidForOrg(org);
            if (!sid) return reply({ ok: false, reason: 'NO_SID' });

            try {
              await loadExtensionSettings();
              const { zipBase64, meta } = await retrieveFlexiPageZip(
                org.instanceUrl,
                sid,
                org.apiVersion,
                flexiPageName,
                retrieveCancelOpts(gen)
              );
              if (!isRetrieveGenerationCurrent(gen)) {
                return reply(retrieveCancelledResponse());
              }
              reply({
                ok: true,
                zipBase64,
                fileName: `${flexiPageName}_flexipage.zip`,
                lastModifiedByName: meta?.lastModifiedByName || '',
                lastModifiedByUsername: meta?.lastModifiedByUsername || '',
                lastModifiedDate: meta?.lastModifiedDate || ''
              });
            } catch (e) {
              sendRetrieveErrorResponse(e, reply);
            }
            break;
          }
          case 'metadata:retrievePackageXml': {
            {
              const blocked = featureControlBlockedResponse('retrieve');
              if (blocked) {
                reply(blocked);
                break;
              }
            }
            const { orgId, packageXml, retrieveGeneration: gen } = message;
            if (!isRetrieveGenerationCurrent(gen)) {
              return reply(retrieveCancelledResponse());
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) throw new Error('Org not saved');
            const sid = await resolveSidForOrg(org);
            if (!sid) return reply({ ok: false, reason: 'NO_SID' });

            const raw = String(packageXml || '').trim();
            if (!raw) {
              return reply({ ok: false, error: 'package.xml vacío' });
            }

            try {
              await loadExtensionSettings();
              const { zipBase64, meta } = await retrievePackageXmlZip(
                org.instanceUrl,
                sid,
                org.apiVersion,
                raw,
                retrieveCancelOpts(gen)
              );
              if (!isRetrieveGenerationCurrent(gen)) {
                return reply(retrieveCancelledResponse());
              }
              reply({
                ok: true,
                zipBase64,
                fileName: 'package_retrieve.zip',
                lastModifiedByName: meta?.lastModifiedByName || '',
                lastModifiedByUsername: meta?.lastModifiedByUsername || '',
                lastModifiedDate: meta?.lastModifiedDate || ''
              });
            } catch (e) {
              sendRetrieveErrorResponse(e, reply);
            }
            break;
          }
          case 'metadata:describeMetadata': {
            const { orgId } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) throw new Error('Org not saved');
            const sid = await resolveSidForOrg(org);
            if (!sid) return reply({ ok: false, reason: 'NO_SID' });
            const ver = org.apiVersion;
            try {
              const metadataObjects = await describeMetadata(org.instanceUrl, sid, ver);
              reply({ ok: true, metadataObjects, apiVersionUsed: String(ver) });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'metadata:listMetadata': {
            const { orgId, metadataType, folder } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) throw new Error('Org not saved');
            const sid = await resolveSidForOrg(org);
            if (!sid) return reply({ ok: false, reason: 'NO_SID' });
            const ver = org.apiVersion;
            try {
              const records = await listMetadataWithFolderFallback(
                org.instanceUrl,
                sid,
                ver,
                String(metadataType || ''),
                folder != null && folder !== '' ? String(folder) : undefined
              );
              reply({ ok: true, records, apiVersionUsed: String(ver) });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'metadata:deploy': {
            const actionId = message.checkOnly ? 'quick_edit_save' : 'deploy';
            {
              const blocked = featureControlBlockedResponse(actionId);
              if (blocked) {
                reply(blocked);
                break;
              }
            }
            const { orgId, metadataType, memberName, content, fileName, checkOnly, async: deployAsync, deployApiVersion } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) throw new Error('Org not saved');
            const sid = await resolveSidForOrg(org);
            if (!sid) return reply({ ok: false, reason: 'NO_SID' });
            const writeGuard = await assertOrgWriteAllowed(org, sid, {
              checkOnly: !!checkOnly,
              action: actionId
            });
            if (!writeGuard.ok) {
              reply({ ok: false, reason: writeGuard.reason, error: writeGuard.error });
              break;
            }
            const ver = formatMetadataApiVersion(deployApiVersion || org.apiVersion);
            try {
              await loadExtensionSettings();
              const zipBase64 = createDeployZipBase64(
                metadataType,
                memberName,
                content,
                ver,
                { fileName }
              );
              const deployOpts = {
                deployOptions: {
                  checkOnly: !!checkOnly,
                  testLevel: 'NoTestRun'
                },
                maxAttempts: getMetadataDeployMaxAttempts(),
                pollIntervalMs: getMetadataDeployPollIntervalMs()
              };
              if (deployAsync === true) {
                const { asyncId } = await deployZipBase64(
                  org.instanceUrl,
                  sid,
                  ver,
                  zipBase64,
                  deployOpts
                );
                await rememberDeployPackageArchive(orgId, asyncId, zipBase64);
                await recordLocalAudit({
                  action: checkOnly ? 'deploy_validate' : 'deploy',
                  orgId: String(orgId),
                  detail: `${metadataType}/${memberName}`
                });
                reply({ ok: true, asyncId });
                break;
              }
              const result = await deployAndWait(
                org.instanceUrl,
                sid,
                ver,
                zipBase64,
                deployOpts
              );
              await rememberDeployPackageArchive(orgId, result.asyncId, zipBase64);
              await recordLocalAudit({
                action: checkOnly ? 'deploy_validate' : 'deploy',
                orgId: String(orgId),
                detail: `${metadataType}/${memberName}:${result.status || ''}`
              });
              reply({
                ok: result.success,
                asyncId: result.asyncId,
                status: result.status,
                errorMessage: result.errorMessage,
                componentFailures: result.componentFailures
              });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'metadata:deployBundle': {
            const actionId = message.checkOnly ? 'quick_edit_save' : 'deploy';
            {
              const blocked = featureControlBlockedResponse(actionId);
              if (blocked) {
                reply(blocked);
                break;
              }
            }
            const { orgId, metadataType, memberName, files, checkOnly, async: deployAsync } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) throw new Error('Org not saved');
            const sid = await resolveSidForOrg(org);
            if (!sid) return reply({ ok: false, reason: 'NO_SID' });
            const writeGuard = await assertOrgWriteAllowed(org, sid, {
              checkOnly: !!checkOnly,
              action: actionId
            });
            if (!writeGuard.ok) {
              reply({ ok: false, reason: writeGuard.reason, error: writeGuard.error });
              break;
            }
            if (!Array.isArray(files) || files.length === 0) {
              return reply({ ok: false, errorMessage: 'No files to deploy' });
            }
            const ver = org.apiVersion;
            try {
              await loadExtensionSettings();
              const zipBase64 = createBundleDeployZipBase64(metadataType, memberName, files, ver);
              const deployOpts = {
                deployOptions: {
                  checkOnly: !!checkOnly,
                  testLevel: 'NoTestRun'
                },
                maxAttempts: getMetadataDeployMaxAttempts(),
                pollIntervalMs: getMetadataDeployPollIntervalMs()
              };
              if (deployAsync === true) {
                const { asyncId } = await deployZipBase64(
                  org.instanceUrl,
                  sid,
                  ver,
                  zipBase64,
                  deployOpts
                );
                await rememberDeployPackageArchive(orgId, asyncId, zipBase64);
                await recordLocalAudit({
                  action: checkOnly ? 'deploy_validate' : 'deploy',
                  orgId: String(orgId),
                  detail: `${metadataType}/${memberName}:bundle`
                });
                reply({ ok: true, asyncId });
                break;
              }
              const result = await deployAndWait(
                org.instanceUrl,
                sid,
                ver,
                zipBase64,
                deployOpts
              );
              await rememberDeployPackageArchive(orgId, result.asyncId, zipBase64);
              await recordLocalAudit({
                action: checkOnly ? 'deploy_validate' : 'deploy',
                orgId: String(orgId),
                detail: `${metadataType}/${memberName}:bundle:${result.status || ''}`
              });
              reply({
                ok: result.success,
                asyncId: result.asyncId,
                status: result.status,
                errorMessage: result.errorMessage,
                componentFailures: result.componentFailures
              });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'apexTests:listClasses': {
            const { orgId } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) throw new Error('Org not saved');
            const sid = await resolveSidForOrg(org);
            if (!sid) return reply({ ok: false, reason: 'NO_SID' });
            try {
              /** LIKE en servidor: evita paginar miles de ApexClass (Tooling API). */
              await loadExtensionSettings();
              const exactNames = Array.isArray(message.exactNames) ? [...new Set(message.exactNames)] : null;
              if (exactNames && (!exactNames.length || exactNames.length > 50 ||
                  exactNames.some((name) => typeof name !== 'string' || !/^[a-zA-Z_]\w{0,79}$/.test(name)))) {
                reply({ ok: false, reason: 'INVALID_TEST_CLASS_NAMES' });
                break;
              }
              const nameWhere = exactNames
                ? `Name IN (${exactNames.map((name) => `'${escapeSoqlLiteral(name)}'`).join(',')})`
                : buildApexClassNameLikeWhere(getApexTestsClassNameLikePatterns());
              let rows;
              try {
                rows = await toolingQueryAll(
                  org.instanceUrl,
                  sid,
                  org.apiVersion,
                  `SELECT Id, Name FROM ApexClass WHERE Status = 'Active' AND ${nameWhere} ORDER BY Name`
                );
              } catch {
                rows = await toolingQueryAll(
                  org.instanceUrl,
                  sid,
                  org.apiVersion,
                  `SELECT Id, Name FROM ApexClass WHERE ${nameWhere} ORDER BY Name`
                );
              }
              const isApexClassId = (id) => typeof id === 'string' && id.length >= 3 && id.slice(0, 3) === '01p';
              const classes = (rows || [])
                .filter((r) => isApexClassId(r.Id))
                .map((r) => ({
                  id: r.Id || null,
                  name: r.Name
                }));
              classes.sort((a, b) => String(a.name).localeCompare(String(b.name)));
              reply({ ok: true, classes });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'apexTests:listTestMethods': {
            const { orgId, classIds } = message;
            const raw = Array.isArray(classIds)
              ? classIds.filter((x) => typeof x === 'string' && x.length > 0)
              : [];
            const CLASS_NAME_VAL_PREFIX = 'n:';
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) throw new Error('Org not saved');
            const sid = await resolveSidForOrg(org);
            if (!sid) return reply({ ok: false, reason: 'NO_SID' });
            if (!raw.length) {
              reply({ ok: true, byClass: [] });
              break;
            }
            try {
              const ids = [];
              const namesToResolve = [];
              for (const x of raw) {
                if (x.startsWith(CLASS_NAME_VAL_PREFIX)) {
                  const n = x.slice(CLASS_NAME_VAL_PREFIX.length);
                  if (n) namesToResolve.push(n);
                } else {
                  ids.push(x);
                }
              }
              const nameChunkSize = 80;
              for (let i = 0; i < namesToResolve.length; i += nameChunkSize) {
                const chunk = namesToResolve.slice(i, i + nameChunkSize);
                const inList = chunk.map((n) => `'${escapeSoqlLiteral(n)}'`).join(',');
                const soql = `SELECT Id, Name FROM ApexClass WHERE Name IN (${inList})`;
                try {
                  const qrows = await toolingQuery(org.instanceUrl, sid, org.apiVersion, soql);
                  const byName = new Map((qrows || []).map((row) => [row.Name, row.Id]));
                  for (const n of chunk) {
                    const id = byName.get(n);
                    if (id) ids.push(id);
                  }
                } catch {
                  /* sin Id no añadimos esa clase a byClass */
                }
              }
              const uniqueIds = [...new Set(ids)];
              if (!uniqueIds.length) {
                reply({ ok: true, byClass: [] });
                break;
              }
              const byClass = [];
              const chunkSize = 50;
              const mergeMethodNames = (...groups) => [...new Set(groups.flat().filter(Boolean))]
                .sort((a, b) => a.localeCompare(b));
              const idKey = (x) => {
                const s = String(x || '');
                return s.length >= 18 ? s.slice(0, 15) : s;
              };
              for (let i = 0; i < uniqueIds.length; i += chunkSize) {
                const chunk = uniqueIds.slice(i, i + chunkSize);
                const inList = chunk.map((id) => `'${escapeSoqlLiteral(id)}'`).join(',');
                let rows;
                let bodyIncluded = true;
                try {
                  rows = await toolingQuery(
                    org.instanceUrl,
                    sid,
                    org.apiVersion,
                    `SELECT Id, Name, SymbolTable, Body FROM ApexClass WHERE Id IN (${inList})`
                  );
                } catch {
                  bodyIncluded = false;
                  rows = await toolingQuery(
                    org.instanceUrl,
                    sid,
                    org.apiVersion,
                    `SELECT Id, Name, SymbolTable FROM ApexClass WHERE Id IN (${inList})`
                  );
                }
                for (const r of rows || []) {
                  let symbolMethods = parseApexTestMethodNames(r.SymbolTable);
                  let bodyMethods = bodyIncluded ? parseApexTestMethodNamesFromBody(r.Body) : [];
                  if (!bodyIncluded || (!symbolMethods.length && !bodyMethods.length)) {
                    try {
                      const bodyRows = await toolingQuery(
                        org.instanceUrl,
                        sid,
                        org.apiVersion,
                        `SELECT Body FROM ApexClass WHERE Id = '${escapeSoqlLiteral(r.Id)}' LIMIT 1`
                      );
                      bodyMethods = parseApexTestMethodNamesFromBody(bodyRows?.[0]?.Body);
                    } catch {
                      /* SymbolTable sigue siendo utilizable si Body no está disponible. */
                    }
                  }
                  const methods = mergeMethodNames(symbolMethods, bodyMethods);
                  byClass.push({
                    id: r.Id,
                    name: r.Name,
                    methods,
                    methodSource: bodyMethods.length ? (symbolMethods.length ? 'combined' : 'body') : 'symbolTable'
                  });
                }
              }
              const gotKeys = new Set(byClass.map((b) => idKey(b.id)));
              for (const id of uniqueIds) {
                if (gotKeys.has(idKey(id))) continue;
                try {
                  let rows;
                  try {
                    rows = await toolingQuery(
                      org.instanceUrl,
                      sid,
                      org.apiVersion,
                      `SELECT Id, Name, SymbolTable, Body FROM ApexClass WHERE Id = '${escapeSoqlLiteral(id)}' LIMIT 1`
                    );
                  } catch {
                    rows = await toolingQuery(
                      org.instanceUrl,
                      sid,
                      org.apiVersion,
                      `SELECT Id, Name, SymbolTable FROM ApexClass WHERE Id = '${escapeSoqlLiteral(id)}' LIMIT 1`
                    );
                  }
                  const r = rows && rows[0];
                  if (r) {
                    const symbolMethods = parseApexTestMethodNames(r.SymbolTable);
                    let bodyMethods = parseApexTestMethodNamesFromBody(r.Body);
                    if (!bodyMethods.length) {
                      try {
                        const bodyRows = await toolingQuery(
                          org.instanceUrl,
                          sid,
                          org.apiVersion,
                          `SELECT Body FROM ApexClass WHERE Id = '${escapeSoqlLiteral(id)}' LIMIT 1`
                        );
                        bodyMethods = parseApexTestMethodNamesFromBody(bodyRows?.[0]?.Body);
                      } catch {
                        /* La clase aún puede ejecutarse completa. */
                      }
                    }
                    const methods = mergeMethodNames(symbolMethods, bodyMethods);
                    byClass.push({
                      id: r.Id,
                      name: r.Name,
                      methods,
                      methodSource: bodyMethods.length ? (symbolMethods.length ? 'combined' : 'body') : 'symbolTable'
                    });
                    gotKeys.add(idKey(r.Id));
                  }
                } catch {
                  /* clase omitida por Tooling */
                }
              }
              reply({ ok: true, byClass });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'apexTests:run': {
            {
              const blocked = featureControlBlockedResponse('apex_test_run');
              if (blocked) {
                reply(blocked);
                break;
              }
            }
            const { orgId, runBody } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) throw new Error('Org not saved');
            const sid = await resolveSidForOrg(org);
            if (!sid) return reply({ ok: false, reason: 'NO_SID' });
            if ((await loadOrgReadOnlyMap())[orgId]) return reply({ ok: false, reason: 'ORG_READ_ONLY' });
            const body = sanitizeRunTestsBodyForApi(
              runBody && typeof runBody === 'object' ? runBody : {}
            );
            const bodyError = validateRunTestsBodyForApi(body);
            if (bodyError) {
              reply({ ok: false, error: bodyError });
              break;
            }
            await loadExtensionSettings();
            const traceDebugLevel = getApexTestsTraceDebugLevel();
            let traceFlagId = null;
            try {
              traceFlagId = await enableUserDebugTraceForSessionUser(
                org.instanceUrl,
                sid,
                org.apiVersion,
                traceDebugLevel
              );
            } catch {
              /* Sin trazas: el run sigue */
            }
            try {
              const result = await runTestsAsynchronous(org.instanceUrl, sid, org.apiVersion, body);
              const jobId = extractApexTestRunJobId(result);
              if (traceFlagId && !jobId) {
                await scheduleNoJobTraceCleanup(orgId, traceFlagId);
              }
              reply({
                ok: true,
                result,
                traceFlagId: traceFlagId || undefined
              });
            } catch (e) {
              if (traceFlagId) {
                try {
                  await deleteTraceFlagById(org.instanceUrl, sid, org.apiVersion, traceFlagId);
                } catch {
                  /* ignore */
                }
              }
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'anonymousApex:execute': {
            {
              const blocked = featureControlBlockedResponse('anonymous_apex_execute');
              if (blocked) {
                reply(blocked);
                break;
              }
            }
            const { orgId, anonymousBody } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            const writeGuard = await assertOrgWriteAllowed(org, sid, { action: 'anonymous_apex_execute' });
            if (!writeGuard.ok) {
              reply({ ok: false, reason: writeGuard.reason, error: writeGuard.error });
              break;
            }
            const startedAtIso = new Date().toISOString();
            try {
              const result = await executeAnonymous(
                org.instanceUrl,
                sid,
                org.apiVersion,
                String(anonymousBody || ''),
                org.id,
                { captureDebugLog: true }
              );
              let logId = '';
              // Errores de compilación (compiled=false) no generan ejecución ni log útil.
              if (result?.compiled === true) {
                try {
                  const userId = await fetchSessionUserId(org.instanceUrl, sid);
                  const startedMs = new Date(startedAtIso).getTime();
                  const logs =
                    (await queryApexLogsInWindow(
                      org.instanceUrl,
                      sid,
                      org.apiVersion,
                      new Date(startedMs - 5_000).toISOString(),
                      new Date(Date.now() + 10_000).toISOString(),
                      { logUserId: userId, operationEquals: 'Execute Anonymous', limit: 20 }
                    )) || [];
                  const closest = [...logs]
                    .filter((row) => row?.Id && Number.isFinite(new Date(row?.StartTime || 0).getTime()))
                    .sort(
                      (a, b) =>
                        Math.abs(new Date(a.StartTime).getTime() - startedMs) -
                        Math.abs(new Date(b.StartTime).getTime() - startedMs)
                    )[0];
                  if (closest?.Id) logId = String(closest.Id);
                } catch {
                  logId = '';
                }
              }
              reply({
                ok: true,
                result,
                startedAtIso,
                finishedAtIso: new Date().toISOString(),
                ...(logId ? { logId } : {})
              });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'anonymousApex:getLogBody': {
            const { orgId, logId } = message;
            if (!logId) {
              reply({ ok: false, error: 'Missing logId' });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const body = await fetchApexLogBody(org.instanceUrl, sid, org.apiVersion, logId);
              reply({ ok: true, body });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'orgLimits:get': {
            const { orgId } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const limits = await fetchOrgLimits(org.instanceUrl, sid, org.apiVersion);
              reply({ ok: true, limits });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'environmentStatus:getAll': {
            try {
              const result = await fetchAllEnvironmentStatusRows({ locale: message.locale, force: !!message.force, activeOnly: message.activeOnly === true });
              reply(result);
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'environmentStatus:getTrustDetail': {
            try {
              reply(await fetchTrustDetailForOrg(String(message.orgId || ''), message.options || {}));
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'environmentStatus:getIncidentDetail': {
            try {
              reply(await fetchTrustIncidentDetailForOrg(String(message.orgId || ''), String(message.incidentId || ''), message.locale));
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'environmentStatus:getMaintenanceDetail': {
            try {
              reply(await fetchTrustMaintenanceDetailForOrg(String(message.orgId || ''), String(message.maintenanceId || ''), message.locale));
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'environmentStatus:getSessionDetail': {
            const { orgId } = message;
            try {
              const result = await fetchSessionDetailForOrg(String(orgId || ''));
              reply(result);
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'environmentStatus:clearDescribeCache': {
            const { orgId } = message;
            try {
              reply(invalidateDescribeCacheForOrg(String(orgId || '')));
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'healthMonitor:context': {
            const orgId = String(message.orgId || '');
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) { reply({ ok: false, error: 'Org not saved' }); break; }
            try {
              reply(await fetchHealthMonitorContext(org));
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'healthMonitor:runSection': {
            const orgId = String(message.orgId || '');
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) { reply({ ok: false, error: 'Org not saved' }); break; }
            const sid = await resolveSidForOrg(org);
            if (!sid) { reply({ ok: false, reason: 'NO_SID' }); break; }
            try {
              reply(await runHealthMonitorSection(org, sid, String(message.sectionId || ''), String(message.locale || 'es')));
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'api:listVersions': {
            const { orgId } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const versions = await listRestApiVersions(org.instanceUrl, sid);
              reply({ ok: true, versions });
            } catch (e) {
              reply(queryExplorerCatchErrorPayload(e));
            }
            break;
          }
          case 'apexClass:getApiVersion': {
            const { orgId, className } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            const name = String(className || '').trim();
            if (!name) {
              reply({ ok: false, error: 'Class name required' });
              break;
            }
            try {
              const safe = escapeSoqlLiteral(name);
              const rows =
                (await toolingQuery(
                  org.instanceUrl,
                  sid,
                  org.apiVersion,
                  `SELECT ApiVersion FROM ApexClass WHERE Name = '${safe}' LIMIT 1`
                )) || [];
              const apiVersion = rows[0]?.ApiVersion;
              reply({
                ok: true,
                apiVersion: apiVersion != null ? formatMetadataApiVersion(apiVersion) : null
              });
            } catch (e) {
              reply(queryExplorerCatchErrorPayload(e));
            }
            break;
          }
          case 'objectDescribe:describeGlobal': {
            const { orgId } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const cacheKey = `${orgId}:global`;
              let sobjects = describeGlobalCache.get(cacheKey);
              if (!sobjects) {
                sobjects = await restDescribeGlobal(org.instanceUrl, sid, org.apiVersion);
                describeGlobalCache.set(cacheKey, sobjects);
              }
              reply({ ok: true, sobjects });
            } catch (e) {
              reply(queryExplorerCatchErrorPayload(e));
            }
            break;
          }
          case 'objectDescribe:describeSobject': {
            const { orgId, objectApiName } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const name = String(objectApiName || '').trim();
              const cacheKey = `${orgId}:${name}`;
              let describe = describeSobjectCache.get(cacheKey);
              if (!describe) {
                describe = await restDescribeSobject(org.instanceUrl, sid, org.apiVersion, name);
                describeSobjectCache.set(cacheKey, describe);
              }
              reply({ ok: true, describe });
            } catch (e) {
              reply(queryExplorerCatchErrorPayload(e));
            }
            break;
          }
          case 'restExplorer:request': {
            const { orgId, method, uri, headers, body } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            const httpMethod = String(method || 'GET').toUpperCase();
            const writeOperation = isRestWriteMethod(httpMethod) || message.logiWrite === true;
            if (writeOperation) {
              const blocked = featureControlBlockedResponse('rest_write');
              if (blocked) {
                reply(blocked);
                break;
              }
              const writeGuard = await assertOrgWriteAllowed(org, sid, { action: 'rest_write' });
              if (!writeGuard.ok) {
                reply({ ok: false, reason: writeGuard.reason, error: writeGuard.error });
                break;
              }
            }
            try {
              const result = await restRequestWithSid(org.instanceUrl, sid, httpMethod, String(uri || ''), {
                headers: headers && typeof headers === 'object' ? headers : {},
                body: body != null && body !== '' ? String(body) : undefined
              });
              if (writeOperation) {
                await recordLocalAudit({
                  action: 'rest_request',
                  orgId: String(orgId),
                  detail: `${httpMethod} ${String(uri || '').slice(0, 120)}`
                });
              }
              reply({
                ok: result.ok,
                status: result.status,
                statusText: result.statusText,
                text: result.text,
                json: result.json,
                headers: result.headers
              });
            } catch (e) {
              reply(queryExplorerCatchErrorPayload(e));
            }
            break;
          }
          case 'dataWorkbench:describeSobject': {
            const { orgId, objectApiName } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const name = String(objectApiName || '').trim();
              const cacheKey = `${orgId}:${name}`;
              let describe = describeSobjectCache.get(cacheKey);
              if (!describe) {
                describe = await restDescribeSobject(org.instanceUrl, sid, org.apiVersion, name);
                describeSobjectCache.set(cacheKey, describe);
              }
              reply({ ok: true, describe });
            } catch (e) {
              reply(queryExplorerCatchErrorPayload(e));
            }
            break;
          }
          case 'dataWorkbench:retrieveRecord': {
            const { orgId, objectApiName, recordId } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const record = await retrieveRecord(
                org.instanceUrl,
                sid,
                org.apiVersion,
                String(objectApiName || ''),
                String(recordId || '')
              );
              reply({ ok: true, record });
            } catch (e) {
              reply(queryExplorerCatchErrorPayload(e));
            }
            break;
          }
          case 'dataWorkbench:describeLayout': {
            const { orgId, objectApiName, recordTypeId } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const layout = await retrieveLayout(
                org.instanceUrl,
                sid,
                org.apiVersion,
                String(objectApiName || ''),
                recordTypeId ? String(recordTypeId) : undefined
              );
              reply({ ok: true, layout });
            } catch (e) {
              reply(queryExplorerCatchErrorPayload(e));
            }
            break;
          }
          case 'dataWorkbench:importBatch': {
            const blocked =
              featureControlBlockedResponse('bulk_import') || featureControlBlockedResponse('dml_execute');
            if (blocked) {
              reply(blocked);
              break;
            }
            const { orgId, operation, objectApiName, records, externalIdField, batchSize, threads } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            const writeGuard = await assertOrgWriteAllowed(org, sid, { action: 'bulk_import' });
            if (!writeGuard.ok) {
              reply({ ok: false, reason: writeGuard.reason, error: writeGuard.error });
              break;
            }
            try {
              const data = await chrome.storage.local.get(SOAP_HEADERS_STORAGE_KEY);
              const map = normalizeSoapHeadersMap(data[SOAP_HEADERS_STORAGE_KEY]);
              const soapHeaders = getSoapHeadersForOrg(map, String(orgId || ''));
              const list = Array.isArray(records) ? records : [];
              const size = Math.max(1, Math.min(200, Number(batchSize) || 200));
              const chunks = [];
              for (let i = 0; i < list.length; i += size) {
                chunks.push(list.slice(i, i + size));
              }
              const workerCount = Math.min(
                chunks.length,
                Math.max(1, Math.min(6, Number(threads) || 6))
              );
              /** @type {Array<{ success: boolean, id?: string, errors?: string[] }>} */
              const chunkResults = new Array(chunks.length);
              let nextChunk = 0;
              const processChunks = async () => {
                while (nextChunk < chunks.length) {
                  const chunkIndex = nextChunk++;
                  try {
                    chunkResults[chunkIndex] = await executeSoapImportBatch({
                      instanceUrl: org.instanceUrl,
                      sid,
                      apiVersion: org.apiVersion,
                      operation: String(operation || 'insert'),
                      objectApiName: String(objectApiName || ''),
                      records: chunks[chunkIndex],
                      externalIdField: externalIdField ? String(externalIdField) : 'Id',
                      soapHeaders
                    });
                  } catch (error) {
                    const detail = String(error?.message || error || 'SOAP batch failed');
                    chunkResults[chunkIndex] = chunks[chunkIndex]
                      .map(() => ({ success: false, errors: [detail] }));
                  }
                }
              };
              if (workerCount) {
                await Promise.all(Array.from({ length: workerCount }, processChunks));
              }
              const allResults = chunkResults.flat();
              await recordLocalAudit({
                action: 'dml_execute',
                orgId: String(orgId),
                detail: `import:${operation}:${list.length}`
              });
              reply({ ok: true, results: allResults });
            } catch (e) {
              reply(queryExplorerCatchErrorPayload(e));
            }
            break;
          }
          case 'dataWorkbench:dml': {
            const { orgId, operation, objectApiName, records } = message;
            {
              const blocked = featureControlBlockedResponse('dml_execute');
              if (blocked) {
                reply(blocked);
                break;
              }
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            const writeGuard = await assertOrgWriteAllowed(org, sid, { action: 'dml_execute' });
            if (!writeGuard.ok) {
              reply({ ok: false, reason: writeGuard.reason, error: writeGuard.error });
              break;
            }
            try {
              const result = await executeDml(
                org.instanceUrl,
                sid,
                org.apiVersion,
                String(operation || ''),
                String(objectApiName || ''),
                Array.isArray(records) ? records : []
              );
              await recordLocalAudit({
                action: 'dml_execute',
                orgId: String(orgId),
                detail: `${operation} ${objectApiName} (${Array.isArray(records) ? records.length : 0})`
              });
              reply({ ok: true, results: result.results });
            } catch (e) {
              reply(queryExplorerCatchErrorPayload(e));
            }
            break;
          }
          case 'bulkJob:getJob': {
            const { orgId, jobId } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const loaded = await fetchBulkJob(org.instanceUrl, sid, org.apiVersion, String(jobId || ''));
              const batches = await fetchBulkJobBatches(
                org.instanceUrl,
                sid,
                loaded.apiVersion,
                String(jobId || ''),
                loaded.bulkApiKind
              );
              reply({ ok: true, job: loaded.job, batches, bulkApiKind: loaded.bulkApiKind, apiVersion: loaded.apiVersion });
            } catch (e) {
              reply(queryExplorerCatchErrorPayload(e));
            }
            break;
          }
          case 'bulkJob:getBatchResult': {
            const { orgId, jobId, batchId, bulkApiKind, apiVersion } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const result = await fetchBulkBatchResult(
                org.instanceUrl,
                sid,
                String(apiVersion || org.apiVersion),
                String(jobId || ''),
                String(batchId || ''),
                bulkApiKind || 'bulk1'
              );
              reply({ ok: true, text: result.text, contentType: result.contentType });
            } catch (e) {
              reply(queryExplorerCatchErrorPayload(e));
            }
            break;
          }
          case 'eventMonitor:listChannels': {
            const { orgId, channelType } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const channels = await listEventChannels(
                org.instanceUrl,
                sid,
                org.apiVersion,
                channelType
              );
              reply({ ok: true, channels });
            } catch (e) {
              reply(queryExplorerCatchErrorPayload(e));
            }
            break;
          }
          case 'eventMonitor:subscribe': {
            const blocked =
              featureControlBlockedResponse('event_monitor_subscribe') ||
              featureControlBlockedResponse('streaming_subscribe');
            if (blocked) {
              reply({ ...blocked, reason: 'FEATURE_BLOCKED' });
              break;
            }
            const { orgId, channelPath, replayId } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const sub = await subscribeEventMonitor({
                orgId: String(orgId),
                instanceUrl: org.instanceUrl,
                sid,
                apiVersion: org.apiVersion,
                channelPath: String(channelPath || ''),
                replayId: replayId != null ? Number(replayId) : -1
              });
              await recordLocalAudit({
                action: 'event_monitor_subscribe',
                orgId: String(orgId),
                detail: String(channelPath || '')
              });
              reply({ ok: true, ...sub });
            } catch (e) {
              reply(queryExplorerCatchErrorPayload(e));
            }
            break;
          }
          case 'eventMonitor:unsubscribe': {
            const { orgId } = message;
            try {
              await unsubscribeEventMonitor(String(orgId || ''));
              reply({ ok: true });
            } catch (e) {
              reply(queryExplorerCatchErrorPayload(e));
            }
            break;
          }
          case 'eventMonitor:getSession': {
            const { orgId } = message;
            const session = getEventMonitorSession(String(orgId || ''));
            reply({ ok: true, session });
            break;
          }
          case 'eventMonitor:clearEvents': {
            const { orgId } = message;
            clearEventMonitorEvents(String(orgId || ''));
            reply({ ok: true });
            break;
          }
          case 'orgWrite:getReadOnlyMap': {
            const map = await loadOrgReadOnlyMap();
            reply({ ok: true, map });
            break;
          }
          case 'orgWrite:setReadOnly': {
            const { orgId, readOnly } = message;
            const id = String(orgId || '');
            if (!id) {
              reply({ ok: false, error: 'Missing orgId' });
              break;
            }
            const data = await chrome.storage.local.get(ORG_READ_ONLY_STORAGE_KEY);
            const prev = data[ORG_READ_ONLY_STORAGE_KEY];
            const map = prev && typeof prev === 'object' && !Array.isArray(prev) ? { ...prev } : {};
            if (readOnly) map[id] = true;
            else delete map[id];
            await chrome.storage.local.set({ [ORG_READ_ONLY_STORAGE_KEY]: map });
            reply({ ok: true, map });
            break;
          }
          case 'soapHeaders:get': {
            const { orgId } = message;
            const data = await chrome.storage.local.get(SOAP_HEADERS_STORAGE_KEY);
            const map = normalizeSoapHeadersMap(data[SOAP_HEADERS_STORAGE_KEY]);
            reply({ ok: true, headers: getSoapHeadersForOrg(map, String(orgId || '')) });
            break;
          }
          case 'soapHeaders:set': {
            const { orgId, headers } = message;
            const id = String(orgId || '');
            if (!id) {
              reply({ ok: false, error: 'Missing orgId' });
              break;
            }
            const data = await chrome.storage.local.get(SOAP_HEADERS_STORAGE_KEY);
            const map = normalizeSoapHeadersMap(data[SOAP_HEADERS_STORAGE_KEY]);
            map[id] = headers && typeof headers === 'object' ? headers : {};
            await chrome.storage.local.set({ [SOAP_HEADERS_STORAGE_KEY]: map });
            reply({ ok: true });
            break;
          }
          case 'deployStatus:poll': {
            const {
              orgId,
              selectedAsyncId,
              failedPage,
              succeededPage,
              pageSize,
              fetchDetail,
              knownCoverageHintIds
            } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const data = await pollDeployStatus(org.instanceUrl, sid, org.apiVersion, {
                selectedAsyncId,
                failedPage,
                succeededPage,
                pageSize,
                fetchDetail: !!fetchDetail,
                knownCoverageHintIds
              });
              reply({ ok: true, ...data });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'deployStatus:cancel': {
            const { orgId, asyncId } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const result = await cancelDeployRequest(org.instanceUrl, sid, org.apiVersion, asyncId);
              reply({ ok: true, ...result });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'deployStatus:getCoverageLineView': {
            const {
              orgId,
              sourceOrgId,
              asyncId,
              classOrTriggerId,
              className,
              uncoveredLines: uncoveredLinesHint,
              deploymentDate
            } = message;
            if (!classOrTriggerId) {
              reply({ ok: false, error: 'Missing classOrTriggerId' });
              break;
            }
            const saved = await loadSavedOrgs();
            const coverageOrg = saved[orgId];
            if (!coverageOrg) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const coverageSid = await resolveSidForOrg(coverageOrg);
            if (!coverageSid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const sourceOrg = saved[sourceOrgId || orgId];
              if (!sourceOrg) {
                reply({ ok: false, error: 'Source org not saved' });
                break;
              }
              const sourceSid = await resolveSidForOrg(sourceOrg);
              if (!sourceSid) {
                reply({ ok: false, reason: 'SOURCE_NO_SID' });
                break;
              }
              const source = await fetchDeployCoverageSource(sourceOrg, sourceSid, className);
              if (!source?.body) {
                reply({ ok: false, reason: 'SOURCE_NOT_FOUND' });
                break;
              }
              let soap = null;
              if (asyncId) {
                soap = await checkDeployStatus(
                  coverageOrg.instanceUrl,
                  coverageSid,
                  coverageOrg.apiVersion,
                  asyncId
                );
              }
              let coveredLines = [];
              let uncoveredLines = (Array.isArray(uncoveredLinesHint) ? uncoveredLinesHint : [])
                .map((n) => Number(n))
                .filter((n) => Number.isFinite(n) && n >= 1);

              const body = source.body;
              const name = source.name || (className ? String(className) : '');

              const lineSets = await resolveDeployCoverageLineSets({
                instanceUrl: coverageOrg.instanceUrl,
                sid: coverageSid,
                apiVersion: coverageOrg.apiVersion,
                classOrTriggerId,
                runTestResult: soap?.runTestResult,
                uncoveredLinesHint: uncoveredLines,
                body,
                useDeployResultOnly: true
              });
              coveredLines = lineSets.coveredLines;
              uncoveredLines = lineSets.uncoveredLines;

              reply({
                ok: true,
                name,
                body,
                coveredLines,
                uncoveredLines,
                sourceLastModifiedDate: source.lastModifiedDate || '',
                sourceChangedAfterDeployment:
                  Number.isFinite(Date.parse(String(source.lastModifiedDate || ''))) &&
                  Number.isFinite(Date.parse(String(deploymentDate || ''))) &&
                  Date.parse(String(source.lastModifiedDate)) > Date.parse(String(deploymentDate))
              });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'deployStatus:detail': {
            const { orgId, asyncId } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const detail = await fetchDeployDetail(org.instanceUrl, sid, org.apiVersion, asyncId);
              if (!detail) {
                reply({ ok: false, error: 'Deploy not found' });
                break;
              }
              reply({ ok: true, detail });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'deployStatus:getApexSource': {
            const { orgId, className } = message;
            if (!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(String(className || ''))) {
              reply({ ok: false, error: 'Invalid Apex class name' });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const source = await fetchApexClassSource(org, sid, { className: String(className) });
              if (!source) {
                reply({ ok: false, reason: 'NOT_FOUND' });
                break;
              }
              reply({ ok: true, id: source.id, name: source.name, body: source.body });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'customSettingsCompare:listTypes': {
            const { orgId } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const types = await listCustomSettingTypes(org.instanceUrl, sid, org.apiVersion);
              reply({ ok: true, types });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'customSettingsCompare:fetchRecords': {
            const { orgId, typeApiName } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const payload = await fetchSetupRecordsForType(
                org.instanceUrl,
                sid,
                org.apiVersion,
                typeApiName
              );
              reply({ ok: true, ...payload });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'customMetadataCompare:listTypes': {
            const { orgId } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const types = await listCustomMetadataTypes(org.instanceUrl, sid, org.apiVersion);
              reply({ ok: true, types });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'customMetadataCompare:fetchRecords': {
            const { orgId, typeApiName } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const payload = await fetchSetupRecordsForType(
                org.instanceUrl,
                sid,
                org.apiVersion,
                typeApiName
              );
              reply({ ok: true, ...payload });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'recordCompare:fetchPair': {
            const { leftOrgId, rightOrgId, leftRecordId, rightRecordId } = message;
            if (!leftOrgId || !rightOrgId) {
              reply({ ok: false, reason: 'MISSING_ORGS' });
              break;
            }
            const saved = await loadSavedOrgs();
            const orgL = saved[leftOrgId];
            const orgR = saved[rightOrgId];
            if (!orgL || !orgR) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sidL = await resolveSidForOrg(orgL);
            const sidR = await resolveSidForOrg(orgR);
            if (!sidL || !sidR) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const [leftObject, rightObject] = await Promise.all([
                resolveObjectFromRecordId(orgL.instanceUrl, sidL, orgL.apiVersion, leftRecordId),
                resolveObjectFromRecordId(orgR.instanceUrl, sidR, orgR.apiVersion, rightRecordId)
              ]);
              if (leftObject !== rightObject) {
                reply({
                  ok: false,
                  reason: 'OBJECT_MISMATCH',
                  leftObject,
                  rightObject
                });
                break;
              }
              const [leftPayload, rightPayload] = await Promise.all([
                fetchRecordForCompare(
                  orgL.instanceUrl,
                  sidL,
                  orgL.apiVersion,
                  leftObject,
                  leftRecordId
                ),
                fetchRecordForCompare(
                  orgR.instanceUrl,
                  sidR,
                  orgR.apiVersion,
                  rightObject,
                  rightRecordId
                )
              ]);
              reply({
                ok: true,
                objectApiName: leftObject,
                left: leftPayload,
                right: rightPayload
              });
            } catch (e) {
              const code = e && typeof e === 'object' && e.code ? String(e.code) : '';
              const errorCode =
                e && typeof e === 'object' && e.salesforceErrorCode
                  ? String(e.salesforceErrorCode)
                  : '';
              if (code === 'INVALID_ID') {
                reply({ ok: false, reason: 'INVALID_ID', error: String(e?.message || e) });
              } else if (code === 'NOT_FOUND') {
                reply({ ok: false, reason: 'NOT_FOUND', error: String(e?.message || e) });
              } else {
                reply({
                  ok: false,
                  reason: 'QUERY_ERROR',
                  error: String(e?.message || e),
                  errorCode: errorCode || undefined
                });
              }
            }
            break;
          }
          case 'recordViewer:load': {
            const context = await recordViewerContext(message.requestId, message, sender);
            if (!context) { reply({ ok: false, reason: 'INVALID_REQUEST' }); break; }
            const saved = await loadSavedOrgs();
            const org = context.org || saved[context.orgId];
            if (!org) { reply({ ok: false, reason: 'ORG_NOT_SAVED' }); break; }
            const sid = context.sid || await resolveSidForOrgInTab(org, sender?.tab?.id, {
              strictStore: true,
              allowCurrentContextFallback: true
            });
            if (!sid) { reply({ ok: false, reason: 'NO_SID' }); break; }
            try {
              const payload = await fetchRecordViewerPayload(org.instanceUrl, sid, org.apiVersion, context.recordId);
              const readOnlyMap = await loadOrgReadOnlyMap();
              reply({ ok: true, requestId: message.requestId || '', direct: { orgId: context.orgId, recordId: context.recordId, instance: new URL(org.instanceUrl).origin }, org: { id: org.id, label: org.label || org.displayName || org.instanceUrl, instanceUrl: org.instanceUrl, isSandbox: org.isSandbox }, ...payload, objectPermissions: { ...payload.objectPermissions, viewAll: null, modifyAll: null }, orgReadOnly: !!readOnlyMap[org.id] });
            } catch (e) { replyHandlerError(reply, e, { handler: 'recordViewer:load', artifact_type: 'RecordViewer' }); }
            break;
          }
          case 'recordViewer:loadPermissions': {
            const context = await recordViewerContext(message.requestId, message, sender);
            if (!context) { reply({ ok: false, reason: 'INVALID_REQUEST' }); break; }
            const saved = await loadSavedOrgs();
            const org = context.org || saved[context.orgId];
            if (!org) { reply({ ok: false, reason: 'ORG_NOT_SAVED' }); break; }
            const sid = context.sid || await resolveSidForOrgInTab(org, sender?.tab?.id, {
              strictStore: true,
              allowCurrentContextFallback: true
            });
            if (!sid) { reply({ ok: false, reason: 'NO_SID' }); break; }
            try {
              const objectApiName = await resolveObjectFromRecordId(org.instanceUrl, sid, org.apiVersion, context.recordId);
              const objectPermissions = await fetchViewAllPermissions(org.instanceUrl, sid, org.apiVersion, objectApiName);
              reply({ ok: true, objectApiName, objectPermissions });
            } catch (e) { replyHandlerError(reply, e, { handler: 'recordViewer:loadPermissions', artifact_type: 'RecordViewer' }); }
            break;
          }
          case 'recordViewer:permissionSources': {
            const context = await recordViewerContext(message.requestId, message, sender);
            if (!context) { reply({ ok: false, reason: 'INVALID_REQUEST' }); break; }
            const saved = await loadSavedOrgs();
            const org = context.org || saved[context.orgId];
            if (!org) { reply({ ok: false, reason: 'ORG_NOT_SAVED' }); break; }
            const sid = context.sid || await resolveSidForOrgInTab(org, sender?.tab?.id, {
              strictStore: true,
              allowCurrentContextFallback: true
            });
            if (!sid) { reply({ ok: false, reason: 'NO_SID' }); break; }
            try {
              const objectApiName = await resolveObjectFromRecordId(org.instanceUrl, sid, org.apiVersion, context.recordId);
              const resourceType = message.resourceType === 'field' ? 'field' : 'object';
              const fieldName = resourceType === 'field' ? String(message.fieldName || '') : '';
              const sources = await fetchRecordViewerPermissionSources(
                org.instanceUrl, sid, org.apiVersion, objectApiName, resourceType, fieldName, String(message.permission || '')
              );
              reply({ ok: true, sources });
            } catch (e) { replyHandlerError(reply, e, { handler: 'recordViewer:permissionSources', artifact_type: 'RecordViewer' }); }
            break;
          }
          case 'recordViewer:resolveTarget': {
            const context = await recordViewerContext(message.requestId, message, sender);
            if (!context) { reply({ ok: false, reason: 'INVALID_REQUEST' }); break; }
            const saved = await loadSavedOrgs();
            const org = context.org || saved[context.orgId];
            if (!org) { reply({ ok: false, reason: 'ORG_NOT_SAVED' }); break; }
            const sid = context.sid || await resolveSidForOrgInTab(org, sender?.tab?.id, {
              strictStore: true,
              allowCurrentContextFallback: true
            });
            if (!sid) { reply({ ok: false, reason: 'NO_SID' }); break; }
            try {
              const path = Array.isArray(message.path) ? message.path.slice(0, 6) : [];
              const target = await resolveRecordViewerTarget(org.instanceUrl, sid, org.apiVersion, context.recordId, path);
              const readOnlyMap = await loadOrgReadOnlyMap();
              reply({ ok: true, path, target: { ...target, orgReadOnly: !!readOnlyMap[org.id] } });
            } catch (e) {
              reply({ ok: false, reason: String(e?.code || 'RELATION_RESOLVE_FAILED'), error: String(e?.message || e) });
            }
            break;
          }
          case 'recordViewer:save': {
            const context = await recordViewerContext(message.requestId, message, sender);
            const patch = message.fields && typeof message.fields === 'object' && !Array.isArray(message.fields) ? message.fields : null;
            const requestedUpdates = Array.isArray(message.updates)
              ? message.updates.slice(0, 25)
              : patch && Object.keys(patch).length
                ? [{ path: [], fields: patch, lastModifiedDate: message.lastModifiedDate }]
                : [];
            if (!context || !requestedUpdates.length) { reply({ ok: false, reason: 'INVALID_REQUEST' }); break; }
            const saved = await loadSavedOrgs(); const org = context.org || saved[context.orgId];
            if (!org) { reply({ ok: false, reason: 'ORG_NOT_SAVED' }); break; }
            const sid = context.sid || await resolveSidForOrgInTab(org, sender?.tab?.id, {
              strictStore: true,
              allowCurrentContextFallback: true
            });
            if (!sid) { reply({ ok: false, reason: 'NO_SID' }); break; }
            const writeGuard = await assertOrgWriteAllowed(org, sid, { action: 'dml_execute' });
            if (!writeGuard.ok) { reply({ ok: false, reason: writeGuard.reason, error: writeGuard.error }); break; }
            try {
              const validatedUpdates = [];
              const seenTargets = new Set();
              for (const requested of requestedUpdates) {
                const path = Array.isArray(requested?.path) ? requested.path.map(String) : [];
                const fields = requested?.fields && typeof requested.fields === 'object' && !Array.isArray(requested.fields)
                  ? requested.fields
                  : null;
                if (!fields || !Object.keys(fields).length || path.length > 5) {
                  reply({ ok: false, reason: 'INVALID_REQUEST' });
                  return;
                }
                const current = await resolveRecordViewerTarget(org.instanceUrl, sid, org.apiVersion, context.recordId, path);
                const expectedRecordId = String(requested?.recordId || '').trim();
                if (expectedRecordId && expectedRecordId !== String(current.record?.Id || '')) {
                  reply({ ok: false, reason: 'CONCURRENT_UPDATE', path });
                  return;
                }
                const fieldNames = Object.keys(fields);
                const baseValues = requested?.baseValues && typeof requested.baseValues === 'object' && !Array.isArray(requested.baseValues)
                  ? requested.baseValues
                  : null;
                const hasFieldSnapshot = !!baseValues && fieldNames.every((name) => Object.prototype.hasOwnProperty.call(baseValues, name));
                if (!hasFieldSnapshot && requested.lastModifiedDate && current.record?.LastModifiedDate && String(requested.lastModifiedDate) !== String(current.record.LastModifiedDate)) {
                  reply({ ok: false, reason: 'CONCURRENT_UPDATE', path });
                  return;
                }
                if (seenTargets.has(current.record?.Id)) {
                  reply({ ok: false, reason: 'DUPLICATE_TARGET' });
                  return;
                }
                seenTargets.add(current.record?.Id);
                const allowed = new Set();
                for (const field of current.describe.fields || []) {
                  const decision = canEditRecordField({ objectPermissions: current.objectPermissions, recordAccess: current.recordAccess, field, orgReadOnly: false, writePolicyAllowed: true });
                  if (decision.editable) allowed.add(field.name);
                }
                const safePatch = Object.fromEntries(Object.entries(fields).filter(([name]) => allowed.has(name)));
                if (Object.keys(safePatch).length !== Object.keys(fields).length) {
                  reply({ ok: false, reason: 'FIELD_NOT_EDITABLE', path });
                  return;
                }
                const reconciled = reconcileRecordViewerPatch(current.record, safePatch, hasFieldSnapshot ? baseValues : null);
                if (reconciled.conflicts.length) {
                  reply({ ok: false, reason: 'CONCURRENT_UPDATE', path, fields: reconciled.conflicts });
                  return;
                }
                if (!Object.keys(reconciled.fields).length) continue;
                validatedUpdates.push({
                  path,
                  objectApiName: current.objectApiName,
                  recordId: current.record.Id,
                  fields: reconciled.fields,
                  lastModifiedDate: current.record?.LastModifiedDate || requested.lastModifiedDate
                });
              }
              if (!validatedUpdates.length) { reply({ ok: true, unchanged: true }); break; }
              const result = await patchRecordViewerRecords(org.instanceUrl, sid, org.apiVersion, validatedUpdates);
              if (!result.ok) { reply({ ok: false, reason: result.status === 412 ? 'CONCURRENT_UPDATE' : 'SAVE_FAILED', status: result.status, errors: result.errors || [] }); break; }
              await recordLocalAudit({ action: 'dml_execute', orgId: String(org.id), detail: `recordViewer:update:${validatedUpdates.map((item) => item.objectApiName).join(',')}:${validatedUpdates.length}` });
              reply({ ok: true });
            } catch (e) { replyHandlerError(reply, e, { handler: 'recordViewer:save', artifact_type: 'RecordViewer' }); }
            break;
          }
          case 'recordViewer:clone': {
            const context = await recordViewerContext(message.requestId, message, sender);
            if (!context) { reply({ ok: false, reason: 'INVALID_REQUEST' }); break; }
            const saved = await loadSavedOrgs(); const org = context.org || saved[context.orgId];
            if (!org) { reply({ ok: false, reason: 'ORG_NOT_SAVED' }); break; }
            const sid = context.sid || await resolveSidForOrgInTab(org, sender?.tab?.id, {
              strictStore: true,
              allowCurrentContextFallback: true
            });
            if (!sid) { reply({ ok: false, reason: 'NO_SID' }); break; }
            const writeGuard = await assertOrgWriteAllowed(org, sid, { action: 'dml_execute' });
            if (!writeGuard.ok) { reply({ ok: false, reason: writeGuard.reason, error: writeGuard.error }); break; }
            try {
              const current = await fetchRecordViewerPayload(org.instanceUrl, sid, org.apiVersion, context.recordId);
              if (!current.objectPermissions.createable) { reply({ ok: false, reason: 'OBJECT_NOT_CREATEABLE' }); break; }
              const fields = buildRecordViewerCloneFields(current.record, current.describe?.fields);
              const result = await createRecordViewerRecord(org.instanceUrl, sid, org.apiVersion, current.objectApiName, fields);
              const recordId = String(result?.json?.id || '');
              if (!result.ok || !RECORD_ID_RE.test(recordId)) {
                reply({ ok: false, reason: 'CLONE_FAILED', status: result?.status, errors: result?.json || [] });
                break;
              }
              await recordLocalAudit({ action: 'dml_execute', orgId: String(org.id), detail: `recordViewer:clone:${current.objectApiName}` });
              reply({ ok: true, recordId });
            } catch (e) { replyHandlerError(reply, e, { handler: 'recordViewer:clone', artifact_type: 'RecordViewer' }); }
            break;
          }
          case 'recordViewer:delete': {
            const context = await recordViewerContext(message.requestId, message, sender);
            if (!context) { reply({ ok: false, reason: 'INVALID_REQUEST' }); break; }
            const saved = await loadSavedOrgs(); const org = context.org || saved[context.orgId];
            if (!org) { reply({ ok: false, reason: 'ORG_NOT_SAVED' }); break; }
            const sid = context.sid || await resolveSidForOrgInTab(org, sender?.tab?.id, {
              strictStore: true,
              allowCurrentContextFallback: true
            });
            if (!sid) { reply({ ok: false, reason: 'NO_SID' }); break; }
            const writeGuard = await assertOrgWriteAllowed(org, sid, { action: 'dml_execute' });
            if (!writeGuard.ok) { reply({ ok: false, reason: writeGuard.reason, error: writeGuard.error }); break; }
            try {
              const current = await fetchRecordViewerPayload(org.instanceUrl, sid, org.apiVersion, context.recordId);
              if (!current.objectPermissions.deletable || current.recordAccess?.HasDeleteAccess !== true) {
                reply({ ok: false, reason: 'RECORD_NOT_DELETABLE' });
                break;
              }
              const result = await deleteRecordViewerRecord(org.instanceUrl, sid, org.apiVersion, current.objectApiName, current.record.Id);
              if (!result.ok) {
                reply({ ok: false, reason: 'DELETE_FAILED', status: result.status, errors: result.json || [] });
                break;
              }
              await recordLocalAudit({ action: 'dml_execute', orgId: String(org.id), detail: `recordViewer:delete:${current.objectApiName}` });
              reply({ ok: true });
            } catch (e) { replyHandlerError(reply, e, { handler: 'recordViewer:delete', artifact_type: 'RecordViewer' }); }
            break;
          }
          case 'permissionAccess:searchTargets': {
            const { orgId, targetType, queryText } = message;
            if (message.rightOrgId || message.comparisonMode === true || (Array.isArray(message.orgIds) && message.orgIds.length > 1)) {
              reply({ ok: false, reason: 'COMPARISON_MODE_NOT_SUPPORTED' });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) { reply({ ok: false, error: 'Org not saved' }); break; }
            const sid = await resolveSidForOrg(org);
            if (!sid) { reply({ ok: false, reason: 'NO_SID' }); break; }
            try {
              const items = await searchPermissionAccessTargets(org.instanceUrl, sid, org.apiVersion || '63.0', targetType, queryText);
              reply({ ok: true, items });
            } catch (e) { replyHandlerError(reply, e); }
            break;
          }
          case 'permissionAccess:searchObjects': {
            const { orgId, queryText } = message;
            if (message.rightOrgId || message.comparisonMode === true || (Array.isArray(message.orgIds) && message.orgIds.length > 1)) {
              reply({ ok: false, reason: 'COMPARISON_MODE_NOT_SUPPORTED' });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) { reply({ ok: false, error: 'Org not saved' }); break; }
            const sid = await resolveSidForOrg(org);
            if (!sid) { reply({ ok: false, reason: 'NO_SID' }); break; }
            try {
              const items = await searchPermissionAccessObjects(org.instanceUrl, sid, org.apiVersion || '63.0', queryText);
              reply({ ok: true, items });
            } catch (e) { replyHandlerError(reply, e); }
            break;
          }
          case 'permissionAccess:describeObject': {
            const { orgId, objectApiName } = message;
            if (message.rightOrgId || message.comparisonMode === true || (Array.isArray(message.orgIds) && message.orgIds.length > 1)) {
              reply({ ok: false, reason: 'COMPARISON_MODE_NOT_SUPPORTED' });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) { reply({ ok: false, error: 'Org not saved' }); break; }
            const sid = await resolveSidForOrg(org);
            if (!sid) { reply({ ok: false, reason: 'NO_SID' }); break; }
            try {
              const object = await describePermissionAccessObject(org.instanceUrl, sid, org.apiVersion || '63.0', objectApiName);
              reply({ ok: true, object });
            } catch (e) { replyHandlerError(reply, e); }
            break;
          }
          case 'permissionAccess:preview': {
            const { orgId, operations } = message;
            if (message.rightOrgId || message.comparisonMode === true || (Array.isArray(message.orgIds) && message.orgIds.length > 1)) {
              reply({ ok: false, reason: 'COMPARISON_MODE_NOT_SUPPORTED' });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) { reply({ ok: false, error: 'Org not saved' }); break; }
            const sid = await resolveSidForOrg(org);
            if (!sid) { reply({ ok: false, reason: 'NO_SID' }); break; }
            try {
              const result = await previewPermissionAccess(org.instanceUrl, sid, org.apiVersion || '63.0', operations);
              reply({ ok: true, ...result });
            } catch (e) { replyHandlerError(reply, e, { handler: 'permissionAccess:preview', artifact_type: 'PermissionAccess' }); }
            break;
          }
          case 'permissionAccess:applyBatch': {
            const blocked = featureControlBlockedResponse('deploy');
            if (blocked) { reply(blocked); break; }
            const { orgId, operations } = message;
            if (message.rightOrgId || message.comparisonMode === true || (Array.isArray(message.orgIds) && message.orgIds.length > 1)) {
              reply({ ok: false, reason: 'COMPARISON_MODE_NOT_SUPPORTED' });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) { reply({ ok: false, error: 'Org not saved' }); break; }
            const sid = await resolveSidForOrg(org);
            if (!sid) { reply({ ok: false, reason: 'NO_SID' }); break; }
            const writeGuard = await assertOrgWriteAllowed(org, sid, { action: 'deploy' });
            if (!writeGuard.ok) { reply({ ok: false, reason: writeGuard.reason, error: writeGuard.error }); break; }
            try {
              const result = await applyPermissionAccessBatch(org.instanceUrl, sid, org.apiVersion || '63.0', operations);
              for (const archive of result.archives || []) {
                await rememberDeployPackageArchive(orgId, archive.asyncId, archive.zipBase64);
              }
              await recordLocalAudit({
                action: 'deploy',
                orgId: String(org.id || orgId),
                detail: `permissionAccess:${result.summary?.applied || 0}:${result.summary?.failed || 0}:${result.summary?.unchanged || 0}`
              });
              reply({ ok: true, summary: result.summary, results: result.results });
            } catch (e) { replyHandlerError(reply, e, { handler: 'permissionAccess:applyBatch', artifact_type: 'PermissionAccess' }); }
            break;
          }
          case 'permissionsDiff:search': {
            const { orgId, containerType, queryText } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              if (containerType !== 'Profile' && containerType !== 'PermissionSet') {
                reply({ ok: false, error: 'Select a profile or permission set from the list' });
                break;
              }
              const ct = containerType;
              const items = await searchPermissionContainers(
                org.instanceUrl,
                sid,
                org.apiVersion,
                ct,
                queryText
              );
              reply({ ok: true, items });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'permissionsDiff:searchResource': {
            const { orgId, resourceType, queryText, objectApiName } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const rt = resourceType === 'field' ? 'field' : 'object';
              const items = await searchPermissionResources(
                org.instanceUrl,
                sid,
                org.apiVersion,
                rt,
                queryText,
                objectApiName
              );
              reply({ ok: true, items });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'permissionsDiff:searchUser': {
            const { orgId, queryText } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const items = await searchPermissionUsers(
                org.instanceUrl,
                sid,
                org.apiVersion,
                queryText
              );
              reply({ ok: true, items });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'permissionsDiff:fetchByUser': {
            const { orgId, userId } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const data = await fetchPermissionUserData(
                org.instanceUrl,
                sid,
                org.apiVersion,
                userId
              );
              reply({ ok: true, ...data });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'permissionsDiff:fetchByResource': {
            const { orgId, resourceType, resourceInput, containerFilter } = message;
            const exactResource = message.exactResource === true;
            if (exactResource && sender.url?.split(/[?#]/, 1)[0] !== chrome.runtime.getURL('code/code.html')) {
              reply({ ok: false, reason: 'FORBIDDEN' });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = Object.hasOwn(saved, orgId) ? saved[orgId] : null;
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = exactResource
              ? await resolveSidForOrgInTab(org, sender.tab?.id, { strictStore: true, allowCurrentContextFallback: true })
              : await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const rt = resourceType === 'field' ? 'field' : 'object';
              const filter =
                containerFilter === 'Profile' || containerFilter === 'PermissionSet'
                  ? containerFilter
                  : 'all';
              const data = await fetchAccessByResource(
                org.instanceUrl,
                sid,
                org.apiVersion || '63.0',
                rt,
                resourceInput,
                { containerFilter: filter, exactResource }
              );
              reply({ ok: true, ...data });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'permissionsDiff:searchCustomPermission': {
            const { orgId, queryText } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const items = await searchCustomPermissions(
                org.instanceUrl,
                sid,
                org.apiVersion,
                queryText
              );
              reply({ ok: true, items });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'permissionsDiff:fetchByCustomPermission': {
            const { orgId, customPermissionInput, containerFilter } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const filter =
                containerFilter === 'Profile' || containerFilter === 'PermissionSet'
                  ? containerFilter
                  : 'all';
              const data = await fetchAssignmentsForCustomPermission(
                org.instanceUrl,
                sid,
                org.apiVersion,
                customPermissionInput,
                { containerFilter: filter }
              );
              reply({ ok: true, ...data });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'permissionsDiff:fetch': {
            const { orgId, containerType, containerName } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              if (containerType !== 'Profile' && containerType !== 'PermissionSet') {
                reply({ ok: false, error: 'Select a profile or permission set from the list' });
                break;
              }
              const ct = containerType;
              const data = await fetchPermissionContainerData(
                org.instanceUrl,
                sid,
                org.apiVersion,
                ct,
                containerName
              );
              reply({
                ok: true,
                container: data.container,
                objectPermissions: data.objectPermissions,
                fieldPermissions: data.fieldPermissions,
                setupEntityAccess: data.setupEntityAccess
              });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'queryExplorer:cancel': {
            const runId = String(message.runId || '');
            reply({ ok: true, aborted: runId ? abortQueryExplorerRun(runId) : 0 });
            break;
          }
          case 'queryExplorer:run': {
            const { orgId, variant, queryText, pagePath, runId } = message;
            const runKey = runId ? queryExplorerRunKey(runId, orgId) : '';
            let abortController = null;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            const q = queryText != null ? String(queryText).trim() : '';
            const cont = pagePath != null && String(pagePath).trim() ? String(pagePath).trim() : '';
            if (!q && !cont) {
              reply({ ok: false, error: 'Empty query' });
              break;
            }
            if (runId && cancelledQueryExplorerRuns.has(String(runId))) {
              reply({ ok: false, cancelled: true });
              break;
            }
            abortController = runKey ? queryExplorerAbortControllers.get(runKey) : null;
            if (runKey && !abortController) {
              abortController = new AbortController();
              queryExplorerAbortControllers.set(runKey, abortController);
            }
            try {
              const pathOrQ = cont || q;
              if (variant === 'rest-soql') {
                const r = await restSoqlQueryPage(
                  org.instanceUrl, sid, org.apiVersion, pathOrQ,
                  abortController ? { signal: abortController.signal } : {}
                );
                reply({
                  ok: true,
                  records: r.records,
                  totalSize: r.totalSize,
                  done: r.done,
                  nextPath: r.nextPath
                });
                if (runKey && r.done) queryExplorerAbortControllers.delete(runKey);
              } else if (variant === 'tooling-soql') {
                const r = await toolingSoqlQueryPage(
                  org.instanceUrl, sid, org.apiVersion, pathOrQ,
                  abortController ? { signal: abortController.signal } : {}
                );
                reply({
                  ok: true,
                  records: r.records,
                  totalSize: r.totalSize,
                  done: r.done,
                  nextPath: r.nextPath
                });
                if (runKey && r.done) queryExplorerAbortControllers.delete(runKey);
              } else if (variant === 'rest-sosl') {
                const r = await restSoslSearchPage(
                  org.instanceUrl, sid, org.apiVersion, pathOrQ,
                  abortController ? { signal: abortController.signal } : {}
                );
                reply({
                  ok: true,
                  records: r.records,
                  totalSize: r.totalSize,
                  done: r.done,
                  nextPath: r.nextPath
                });
                if (runKey && r.done) queryExplorerAbortControllers.delete(runKey);
              } else {
                if (runKey) queryExplorerAbortControllers.delete(runKey);
                reply({ ok: false, error: 'Invalid variant' });
              }
            } catch (e) {
              if (runKey) queryExplorerAbortControllers.delete(runKey);
              if (e?.name === 'AbortError') reply({ ok: false, cancelled: true });
              else reply(queryExplorerCatchErrorPayload(e, { preserveFullError: true }));
            }
            break;
          }
          case 'queryExplorer:describeGlobal': {
            const { orgId } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const sobjects = await restDescribeGlobal(org.instanceUrl, sid, org.apiVersion);
              reply({ ok: true, sobjects });
            } catch (e) {
              reply(queryExplorerCatchErrorPayload(e));
            }
            break;
          }
          case 'queryExplorer:describeSobject': {
            const { orgId, objectApiName } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const describe = await restDescribeSobject(org.instanceUrl, sid, org.apiVersion, objectApiName);
              reply({ ok: true, describe });
            } catch (e) {
              reply(queryExplorerCatchErrorPayload(e));
            }
            break;
          }
          case 'aiAdvisor:bootstrap': {
            try {
              reply(await handleLogiAdvisorBootstrap(message));
            } catch (e) {
              replyLogiHandlerError(reply, e);
            }
            break;
          }
          case 'aiAdvisor:getConfig': {
            try {
              reply(await handleLogiAdvisorGetConfig());
            } catch (e) {
              replyLogiHandlerError(reply, e);
            }
            break;
          }
          case 'aiAdvisor:getSessionIteration': {
            try {
              reply(await handleLogiAdvisorGetSessionIteration(message));
            } catch (e) {
              replyLogiHandlerError(reply, e);
            }
            break;
          }
          case 'aiAdvisor:checkUsageLimits': {
            try {
              reply(await handleLogiAdvisorCheckUsageLimits());
            } catch (e) {
              replyLogiHandlerError(reply, e);
            }
            break;
          }
          case 'aiAdvisor:chatTitle': {
            try { reply(await handleLogiAdvisorChatTitle(message)); }
            catch (e) { replyLogiHandlerError(reply, e); }
            break;
          }
          case 'aiAdvisor:compactHistory': {
            try { reply(await handleLogiAdvisorCompactHistory(message)); }
            catch (e) { replyLogiHandlerError(reply, e); }
            break;
          }
          case 'logi:requestRevokeAccess': {
            reply(await requestLogiAccessRevocation(sender));
            break;
          }
          case 'logi:clearConversations': {
            try {
              await deleteAllLogiConversations();
              cancelAllLogiRequests();
              reply({ ok: true });
            } catch {
              reply({ ok: false, reason: 'HISTORY_DELETE_FAILED' });
            }
            break;
          }
          case 'aiAdvisor:chat': {
            try {
              reply(await handleLogiAdvisorChat(message));
            } catch (e) {
              replyLogiHandlerError(reply, e);
            }
            break;
          }
          case 'aiAdvisor:summarize': {
            try {
              reply(await handleLogiAdvisorSummarize(message));
            } catch (e) {
              replyLogiHandlerError(reply, e);
            }
            break;
          }
          case 'aiAdvisor:cancel': {
            try {
              reply(handleLogiAdvisorCancel(message));
            } catch (e) {
              replyLogiHandlerError(reply, e);
            }
            break;
          }
          case 'aiAdvisor:saveSettings': {
            try {
              reply(await handleLogiAdvisorSaveSettings(message));
            } catch (e) {
              replyLogiHandlerError(reply, e);
            }
            break;
          }
          case 'aiAdvisor:testByok': {
            try {
              reply(await handleLogiAdvisorTestByok(message));
            } catch (e) {
              replyLogiHandlerError(reply, e);
            }
            break;
          }
          case 'aiAdvisor:getModelPricing': {
            try {
              reply(await handleLogiAdvisorGetModelPricing(message));
            } catch (e) {
              replyLogiHandlerError(reply, e);
            }
            break;
          }
          case 'logi:getSettings': {
            try {
              await assertLogiEntitlement();
              reply({ ok: true, providers: (await getLogiProviderSettings()).map(sanitizeLogiProviderConfig) });
            } catch (e) { replyLogiHandlerError(reply, e, 'LOGI_NOT_ENTITLED'); }
            break;
          }
          case 'logi:openSurface': {
            try {
              await assertLogiEntitlement();
              reply({ ok: true, surfaceId: String(message.surfaceId || '').slice(0, 80) });
            } catch (e) { replyLogiHandlerError(reply, e, 'LOGI_NOT_ENTITLED'); }
            break;
          }
          case 'logi:cancel': {
            try { await assertLogiEntitlement(); reply(handleLogiAdvisorCancel(message)); }
            catch (e) { replyLogiHandlerError(reply, e, 'LOGI_NOT_ENTITLED'); }
            break;
          }
          case 'logi:saveProvider': {
            try {
              await assertLogiEntitlement();
              const provider = await saveLogiProviderSetting(message.providerConfig);
              const settings = await loadLogiUserSettings();
              const invalidatedActive = settings.logiProviderId === provider.id && !provider.model;
              if (invalidatedActive) {
                await saveLogiUserSettings({ logiProviderId: null, logiMode: 'free' });
              }
              reply({ ok: true, provider, providerCleared: invalidatedActive });
            } catch (e) { replyLogiHandlerError(reply, e, 'LOGI_PROVIDER_SAVE_FAILED'); }
            break;
          }
          case 'logi:deleteProvider': {
            try {
              await assertLogiEntitlement();
              const providerId = String(message.providerId || '').trim();
              const deleted = await deleteLogiProviderSetting(providerId);
              // A deleted provider must not stay "active": chat would fail with PROVIDER_NOT_CONFIGURED.
              const settings = await loadLogiUserSettings();
              if (deleted && settings.logiProviderId === providerId) {
                await saveLogiUserSettings({ logiProviderId: null, logiMode: 'free' });
              }
              reply({ ok: true, deleted, providerCleared: Boolean(deleted && settings.logiProviderId === providerId) });
            } catch (e) { replyLogiHandlerError(reply, e, 'LOGI_PROVIDER_DELETE_FAILED'); }
            break;
          }
          case 'logi:listModels': {
            try {
              await assertLogiEntitlement();
              reply({ ok: true, models: await listLogiProviderModels(message.providerId, { force: message.force === true }) });
            } catch (e) { replyLogiHandlerError(reply, e, 'LOGI_PROVIDER_MODELS_FAILED'); }
            break;
          }
          case 'logi:testProvider': {
            try {
              await assertLogiEntitlement();
              reply(await testLogiProviderSetting(message.providerId));
            } catch (e) { replyLogiHandlerError(reply, e, 'LOGI_PROVIDER_TEST_FAILED'); }
            break;
          }
          case 'logi:runAction': {
            try { reply(await handleLogiRunAction(message)); }
            catch (e) { reply({ ok: false, reason: String(e?.reason || e?.message || 'LOGI_ACTION_FAILED') }); }
            break;
          }
          case 'aiAdvisor:runQuery': {
            try {
              await assertLogiEntitlement();
            } catch {
              reply({ ok: false, reason: 'LOGI_NOT_ENTITLED' });
              break;
            }
            const blocked = featureControlBlockedResponse('ai_org_query');
            if (blocked) {
              reply(blocked);
              break;
            }
            const { orgId, variant, queryText } = message;
            if (!await isLogiAccessAllowed('compare', orgId)) {
              reply({ ok: false, reason: 'OPERATION_PERMISSION_DISABLED' });
              break;
            }
            const q = queryText != null ? String(queryText).trim() : '';
            if (!q || !isReadOnlySalesforceQuery(q)) {
              reply({ ok: false, error: 'Query not allowed (read-only SELECT/FIND only)' });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              let records = [];
              let totalSize = 0;
              let done = true;
              if (variant === 'rest-soql') {
                const r = await restSoqlQueryPage(org.instanceUrl, sid, org.apiVersion, q);
                records = r.records;
                totalSize = r.totalSize;
                done = r.done;
              } else if (variant === 'tooling-soql') {
                const r = await toolingSoqlQueryPage(org.instanceUrl, sid, org.apiVersion, q);
                records = r.records;
                totalSize = r.totalSize;
                done = r.done;
              } else if (variant === 'rest-sosl') {
                const r = await restSoslSearchPage(org.instanceUrl, sid, org.apiVersion, q);
                records = r.records;
                totalSize = r.totalSize;
                done = r.done;
              } else {
                reply({ ok: false, error: 'Invalid variant' });
                break;
              }
              await recordLocalAudit({
                action: 'ai_org_query',
                orgId,
                detail: q.slice(0, 120)
              });
              reply({
                ok: true,
                records: slimQueryRecords(records, 50),
                totalSize,
                done
              });
            } catch (e) {
              reply(queryExplorerCatchErrorPayload(e));
            }
            break;
          }
          case 'apexCoverageCompare:fetch': {
            const { leftOrgId, rightOrgId } = message;
            const saved = await loadSavedOrgs();
            const orgL = saved[leftOrgId];
            const orgR = saved[rightOrgId];
            if (!orgL || !orgR) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sidL = await resolveSidForOrg(orgL);
            const sidR = await resolveSidForOrg(orgR);
            if (!sidL || !sidR) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const [leftRows, rightRows] = await Promise.all([
                queryApexCodeCoverageAggregate(orgL.instanceUrl, sidL, orgL.apiVersion),
                queryApexCodeCoverageAggregate(orgR.instanceUrl, sidR, orgR.apiVersion)
              ]);
              reply({
                ok: true,
                leftRows: Array.isArray(leftRows) ? leftRows : [],
                rightRows: Array.isArray(rightRows) ? rightRows : []
              });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'apexCoverageCompare:getLineView': {
            const { orgId, apexClassOrTriggerId, className } = message;
            const rawId = String(apexClassOrTriggerId || '').replace(/[^a-zA-Z0-9]/g, '');
            if (!rawId) {
              reply({ ok: false, error: 'Missing apexClassOrTriggerId' });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const tid = escapeSoqlLiteral(rawId);
              const covSoql = `SELECT Coverage FROM ApexCodeCoverage WHERE ApexClassOrTriggerId = '${tid}'`;
              const covRows = await toolingQueryAll(org.instanceUrl, sid, org.apiVersion, covSoql);
              const covered = new Set();
              const uncovered = new Set();
              for (const row of covRows || []) {
                mergeApexCoverageJsonField(row.Coverage, covered, uncovered);
              }
              for (const ln of covered) uncovered.delete(ln);
              let body = '';
              try {
                const clsRows = await restQuery(
                  org.instanceUrl,
                  sid,
                  org.apiVersion,
                  `SELECT Body FROM ApexClass WHERE Id = '${tid}' LIMIT 1`
                );
                body = (clsRows && clsRows[0] && clsRows[0].Body) || '';
              } catch {
                body = '';
              }
              if (!body) {
                try {
                  const trRows = await restQuery(
                    org.instanceUrl,
                    sid,
                    org.apiVersion,
                    `SELECT Body FROM ApexTrigger WHERE Id = '${tid}' LIMIT 1`
                  );
                  body = (trRows && trRows[0] && trRows[0].Body) || '';
                } catch {
                  body = '';
                }
              }
              reply({
                ok: true,
                body,
                name: className != null ? String(className) : '',
                coveredLines: [...covered].sort((a, b) => a - b),
                uncoveredLines: [...uncovered].sort((a, b) => a - b),
                org: {
                  id: org.id || orgId,
                  label: org.label || org.displayName || org.instanceUrl,
                  instanceUrl: org.instanceUrl
                }
              });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'salesforce:serverTime': {
            const { orgId } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              reply({ ok: true, ...(await getSalesforceServerTime(org.instanceUrl, sid, org.apiVersion)) });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'debugLogs:list': {
            const { orgId, sinceIso, untilIso } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const since = String(sinceIso || '');
              const until = String(untilIso || '');
              if (!since) {
                reply({ ok: false, error: 'Missing start date' });
                break;
              }
              await loadExtensionSettings();
              const logs = await queryApexLogsInWindow(org.instanceUrl, sid, org.apiVersion, since, until, {
                limit: getDebugLogsListMaxRows()
              });
              const safeLogs = Array.isArray(logs) ? [...logs].reverse() : [];
              reply({ ok: true, logs: safeLogs });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'debugLogs:enrichRows': {
            const { orgId, rows, maxBodyFetches } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const cap = Math.max(1, Math.min(100, Math.floor(Number(maxBodyFetches) || 25)));
              const inputRows = (Array.isArray(rows) ? rows : []).slice(0, cap);
              const enriched = await enrichApexLogRowsWithExecutionContext(
                org.instanceUrl,
                sid,
                org.apiVersion,
                inputRows,
                { pageBodiesOnly: true, maxBodyFetches: inputRows.length, concurrency: 3 }
              );
              reply({
                ok: true,
                rows: enriched.map((row) => ({ ...row, contextFromBody: true }))
              });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'debugLogs:deleteAll': {
            const { orgId } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const result = await deleteAllApexLogs(org.instanceUrl, sid, org.apiVersion);
              reply({ ok: true, ...result });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'debugLogs:searchUsers': {
            const { orgId, queryText } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const items = await searchUsersByNameOrUsername(
                org.instanceUrl,
                sid,
                org.apiVersion,
                queryText
              );
              reply({ ok: true, items });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'debugLogs:listDebugLevels': {
            const { orgId } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const levels = await queryDebugLevels(org.instanceUrl, sid, org.apiVersion);
              reply({ ok: true, levels });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'debugLogs:createTrace': {
            if (typeof sender.url !== 'string' || !sender.url.startsWith(`chrome-extension://${chrome.runtime.id}/`)) {
              reply({ ok: false, reason: 'UNTRUSTED_SENDER' });
              break;
            }
            const { orgId, userId, debugLevelId, startIso, expirationIso } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            const writeGuard = await assertOrgWriteAllowed(org, sid, { action: 'debug_trace_create' });
            if (!writeGuard.ok) {
              reply({ ok: false, reason: writeGuard.reason, error: writeGuard.error });
              break;
            }
            const duration = Date.parse(expirationIso) - Date.parse(startIso);
            if (![userId, debugLevelId].every((id) => /^[a-zA-Z0-9]{15,18}$/.test(String(id || ''))) ||
                !Number.isFinite(duration) || duration <= 0 || duration > 24 * 60 * 60 * 1000) {
              reply({ ok: false, reason: 'TRACE_RANGE_INVALID' });
              break;
            }
            try {
              const result = await createUserDebugTraceFlag(org.instanceUrl, sid, org.apiVersion, {
                userId,
                debugLevelId,
                startIso,
                expirationIso
              });
              reply({ ok: true, ...result });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'debugLogs:resolveUsers': {
            const { orgId, userIds } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const ids = [...new Set((Array.isArray(userIds) ? userIds : []).map((x) => String(x || '').replace(/[^a-zA-Z0-9]/g, '')).filter(Boolean))];
              const namesById = {};
              if (!ids.length) {
                reply({ ok: true, namesById });
                break;
              }
              for (let i = 0; i < ids.length; i += 100) {
                const chunk = ids.slice(i, i + 100);
                const inList = chunk.map((id) => `'${escapeSoqlLiteral(id)}'`).join(',');
                const soql = `SELECT Id, Name FROM User WHERE Id IN (${inList})`;
                let rows = [];
                try {
                  rows = (await restQuery(org.instanceUrl, sid, org.apiVersion, soql)) || [];
                } catch {
                  try {
                    rows = (await toolingQuery(org.instanceUrl, sid, org.apiVersion, soql)) || [];
                  } catch {
                    rows = [];
                  }
                }
                for (const row of rows) {
                  const id = String(row?.Id || '').trim();
                  const name = String(row?.Name || '').trim();
                  if (!id || !name) continue;
                  namesById[id] = name;
                }
              }
              reply({ ok: true, namesById });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'apexViewer:resolveRecords': {
            const { orgId, ids } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const cleanIds = [
                ...new Set(
                  (Array.isArray(ids) ? ids : [])
                    .map((x) => String(x || '').replace(/[^a-zA-Z0-9]/g, ''))
                    .filter((x) => /^[a-zA-Z0-9]{15,18}$/.test(x))
                )
              ];
              /** Config por prefijo de Id: objeto SObject y campos de visualización. */
              const OBJECT_BY_PREFIX = {
                '001': { object: 'Account', fields: ['Name'] },
                '003': { object: 'Contact', fields: ['Name'] },
                '005': { object: 'User', fields: ['Name'] },
                '500': { object: 'Case', fields: ['CaseNumber', 'Subject'] }
              };
              const buildName = (prefix, row) => {
                if (prefix === '500') {
                  const num = String(row?.CaseNumber || '').trim();
                  const subj = String(row?.Subject || '').trim();
                  return [num, subj].filter(Boolean).join(' · ');
                }
                return String(row?.Name || '').trim();
              };
              const recordsById = {};
              const byPrefix = new Map();
              for (const id of cleanIds) {
                const prefix = id.slice(0, 3).toLowerCase();
                if (!OBJECT_BY_PREFIX[prefix]) continue;
                if (!byPrefix.has(prefix)) byPrefix.set(prefix, []);
                byPrefix.get(prefix).push(id);
              }
              for (const [prefix, prefixIds] of byPrefix.entries()) {
                const cfg = OBJECT_BY_PREFIX[prefix];
                const selectFields = ['Id', ...cfg.fields].join(', ');
                for (let i = 0; i < prefixIds.length; i += 100) {
                  const chunk = prefixIds.slice(i, i + 100);
                  const inList = chunk.map((id) => `'${escapeSoqlLiteral(id)}'`).join(',');
                  const soql = `SELECT ${selectFields} FROM ${cfg.object} WHERE Id IN (${inList})`;
                  let rows = [];
                  try {
                    rows = (await restQuery(org.instanceUrl, sid, org.apiVersion, soql)) || [];
                  } catch {
                    try {
                      rows = (await toolingQuery(org.instanceUrl, sid, org.apiVersion, soql)) || [];
                    } catch {
                      rows = [];
                    }
                  }
                  for (const row of rows) {
                    const id = String(row?.Id || '').trim();
                    if (!id) continue;
                    const name = buildName(prefix, row);
                    recordsById[id] = { name, type: cfg.object };
                  }
                }
              }
              reply({ ok: true, recordsById });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'apexViewer:customLogRecords': {
            // Solo lectura. Objetos y campos salen de Ajustes (storage), nunca del mensaje.
            const { orgId, logId } = message;
            const cleanLogId = String(logId || '').trim();
            if (!/^[a-zA-Z0-9]{15,18}$/.test(cleanLogId)) {
              reply({ ok: false, error: 'Missing logId' });
              break;
            }
            await loadExtensionSettings();
            const objects = getApexLogCustomObjects();
            if (!objects.length) {
              reply({ ok: true, objects: [] });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const result = await fetchApexLogCustomRecords({
                logId: cleanLogId,
                objects,
                query: (soql) => restQuery(org.instanceUrl, sid, org.apiVersion, soql),
                toolingQuery: (soql) => toolingQuery(org.instanceUrl, sid, org.apiVersion, soql)
              });
              reply({ ok: true, ...result });
            } catch (e) {
              replyHandlerError(reply, e, { handler: 'apexViewer:customLogRecords' });
            }
            break;
          }
          case 'debugLogs:listTraces': {
            const { orgId } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const traces = await queryUserDebugTraceFlags(org.instanceUrl, sid, org.apiVersion);
              const userIds = [
                ...new Set(traces.map((t) => String(t.tracedEntityId || '').replace(/[^a-zA-Z0-9]/g, '')).filter(Boolean))
              ];
              const usersById = {};
              for (let i = 0; i < userIds.length; i += 100) {
                const chunk = userIds.slice(i, i + 100);
                const inList = chunk.map((id) => `'${escapeSoqlLiteral(id)}'`).join(',');
                const soql = `SELECT Id, Name, Username FROM User WHERE Id IN (${inList})`;
                let rows = [];
                try {
                  rows = (await restQuery(org.instanceUrl, sid, org.apiVersion, soql)) || [];
                } catch {
                  try {
                    rows = (await toolingQuery(org.instanceUrl, sid, org.apiVersion, soql)) || [];
                  } catch {
                    rows = [];
                  }
                }
                for (const row of rows) {
                  const id = String(row?.Id || '').replace(/[^a-zA-Z0-9]/g, '');
                  const name = String(row?.Name || '').trim();
                  const username = String(row?.Username || '').trim();
                  const key = normalizeSalesforceIdKey(id);
                  if (!key) continue;
                  usersById[key] = { userName: name, username };
                }
              }
              const enriched = traces.map((tr) => {
                const resolvedUser = usersById[normalizeSalesforceIdKey(tr.tracedEntityId)];
                const userName = resolvedUser?.userName || tr.tracedEntityName || '';
                return {
                  ...tr,
                  userName,
                  username: resolvedUser?.username || '',
                  userResolved: Boolean(userName),
                  userLabel: userName
                };
              });
              reply({ ok: true, traces: enriched });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'debugLogs:extendTrace': {
            const { orgId, traceFlagId, allowReactivate } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const result = await extendUserDebugTraceFlag(org.instanceUrl, sid, org.apiVersion, {
                traceFlagId,
                allowReactivate: !!allowReactivate
              });
              reply({ ok: true, ...result });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'debugLogs:deleteTrace': {
            const { orgId, traceFlagId } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              await deleteTraceFlagById(org.instanceUrl, sid, org.apiVersion, traceFlagId);
              reply({ ok: true });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'debugLogs:updateTrace': {
            const { orgId, traceFlagId, debugLevelId, startIso, expirationIso } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const result = await updateUserDebugTraceFlag(org.instanceUrl, sid, org.apiVersion, {
                traceFlagId,
                debugLevelId,
                startIso,
                expirationIso
              });
              const levels = await queryDebugLevels(org.instanceUrl, sid, org.apiVersion);
              const lvl = levels.find((l) => l.id === result.debugLevelId);
              reply({
                ok: true,
                ...result,
                debugLevelLabel: lvl?.label || '',
                debugLevelDeveloperName: lvl?.developerName || ''
              });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'debugLogs:getBody': {
            const { orgId, logId } = message;
            if (!logId) {
              reply({ ok: false, error: 'Missing logId' });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const body = await fetchApexLogBody(org.instanceUrl, sid, org.apiVersion, logId);
              reply({
                ok: true,
                body,
                org: {
                  id: org.id || orgId,
                  label: org.label || org.displayName || org.instanceUrl,
                  instanceUrl: org.instanceUrl
                }
              });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'apexViewer:comparisonCandidates': {
            const saved = await loadSavedOrgs();
            const requested = Array.isArray(message.orgIds) && message.orgIds.length
              ? message.orgIds.map(String)
              : Object.keys(saved);
            const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
            // Tamaño de página fijo: cada página se recorre entera (cuerpos incluidos) para poder
            // filtrar por clase/entry point sin dejar logs sin clasificar.
            const pageSize = Math.max(10, Math.min(50, Math.floor(Number(message.pageSize) || 25)));
            const entryKey = String(message.entryKey || '').trim().toLowerCase();
            const excludeLogId = String(message.excludeLogId || '').replace(/[^a-zA-Z0-9]/g, '');
            const cursorIso = typeof message.cursor === 'string' && message.cursor ? message.cursor : '';
            const candidates = [];
            let scanned = 0;
            let nextCursor = '';
            // El cursor es un instante de una sola org: la paginación procesa solo la primera org solicitada.
            // El visor siempre envía una única org (la del log abierto).
            for (const orgId of requested.slice(0, 1)) {
              const org = saved[orgId];
              if (!org) continue;
              const sid = await resolveSidForOrg(org);
              if (!sid) continue;
              try {
                // Prefiltro en SOQL: un log de la misma clase/entry point comparte Operation con el abierto
                // (p. ej. "/aura", "ApexTestHandler"). Sin él, en orgs con mucho tráfico los logs compatibles
                // quedan enterrados bajo cientos de logs de otras clases.
                let operationEquals = String(message.operation || '').trim();
                if (!operationEquals && excludeLogId) {
                  try {
                    const own = await toolingQueryAll(org.instanceUrl, sid, org.apiVersion,
                      `SELECT Operation FROM ApexLog WHERE Id = '${excludeLogId}' LIMIT 1`);
                    operationEquals = String(own?.[0]?.Operation || '').trim();
                  } catch { /* sin prefiltro: se recorre por fecha */ }
                }
                const rows = await queryApexLogsInWindow(org.instanceUrl, sid, org.apiVersion, since, cursorIso, {
                  limit: pageSize,
                  newestFirst: true,
                  untilExclusive: Boolean(cursorIso),
                  operationEquals
                });
                scanned += rows.length;
                // Página completa ⇒ puede haber logs más antiguos dentro de la ventana de 14 días.
                if (rows.length >= pageSize) nextCursor = String(rows[rows.length - 1]?.StartTime || '');
                const pageRows = rows.filter((row) => String(row?.Id || '') !== excludeLogId);
                // La clase/entry point está en la cabecera del log (CODE_UNIT_STARTED): 32 KB bastan
                // y abaratan mucho recorrer varias páginas.
                const enriched = await enrichApexLogRowsWithExecutionContext(org.instanceUrl, sid, org.apiVersion, pageRows, {
                  maxBodyFetches: pageRows.length,
                  concurrency: 4,
                  bodyMaxBytes: 32_768
                });
                for (const row of enriched) {
                  const name = String(row.Name && row.Name !== 'N/A' ? row.Name : '').trim();
                  const owner = name.replace(/\([^)]*\)$/, '').split('.')[0].trim().toLowerCase();
                  // Mismo criterio que getComparisonEntry(): la compatibilidad es por clase/trigger/flow.
                  if (entryKey && owner !== entryKey) continue;
                  candidates.push({
                    id: `${orgId}:${row.Id}`, orgId, logId: row.Id, environment: org.label || org.displayName || org.instanceUrl,
                    meta: { user: row.LogUser?.Name || row.LogUserId || '', type: row.Type || row.Operation || '', name: name || row.Location || '', method: row.Method || '', result: row.Status || '', sizeBytes: row.LogLength || 0, durationMs: row.DurationMilliseconds || 0, date: row.StartTime || '' }
                  });
                }
              } catch { /* una org sin acceso no impide elegir las demás */ }
            }
            reply({ ok: true, candidates, scanned, nextCursor, hasMore: Boolean(nextCursor) });
            break;
          }
          case 'setupAuditTrail:list': {
            const { orgId, sinceIso, untilIso, limit } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const since = String(sinceIso || '');
              const until = String(untilIso || '');
              if (!since) {
                reply({ ok: false, error: 'Missing start date' });
                break;
              }
              const soqlDateTime = (v) => {
                const d = new Date(v);
                if (Number.isNaN(d.getTime())) {
                  throw new Error('Invalid date range');
                }
                return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
              };
              await loadExtensionSettings();
              const parsedLimit = Math.max(
                1,
                Math.min(50000, Number(limit) || getSetupAuditQueryDefaultLimit())
              );
              const sinceDt = soqlDateTime(since);
              const untilDt = until ? soqlDateTime(until) : '';
              const soql = `SELECT Id, CreatedDate, CreatedById, CreatedBy.Name, CreatedBy.Username, Section, Action, Display FROM SetupAuditTrail WHERE CreatedDate >= ${sinceDt}${untilDt ? ' AND CreatedDate <= ' + untilDt : ''} ORDER BY CreatedDate DESC LIMIT ${parsedLimit}`;
              const rows = await restQueryAll(org.instanceUrl, sid, org.apiVersion, soql);
              reply({ ok: true, rows: Array.isArray(rows) ? rows : [] });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'fieldHistory:context': {
            const { orgId, objectApiName } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const input = String(objectApiName || '').trim();
              if (!input) {
                reply({ ok: false, error: 'Missing object name' });
                break;
              }
              const ctx = await resolveHistoryContext(
                org.instanceUrl,
                sid,
                org.apiVersion,
                input
              );
              reply({
                ok: true,
                objectApiName: ctx.objectApiName,
                historyObject: ctx.historyObject,
                parentField: ctx.parentField,
                trackedFields: ctx.trackedFields,
                historyQueryable: ctx.historyQueryable,
                historyEnabled: ctx.historyEnabled
              });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'fieldHistory:list': {
            const { orgId, objectApiName, historyObject, parentField, recordId, sinceIso, untilIso, fieldNames, limit } =
              message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const rid = String(recordId || '').trim();
              if (!isValidSalesforceRecordId(rid)) {
                reply({ ok: false, error: 'Invalid record Id' });
                break;
              }
              const since = String(sinceIso || '');
              const until = String(untilIso || '');
              if (!since) {
                reply({ ok: false, error: 'Missing start date' });
                break;
              }
              if (until && new Date(since).getTime() > new Date(until).getTime()) {
                reply({ ok: false, error: 'Invalid date range' });
                break;
              }
              const histObj = String(historyObject || '').trim();
              const parentFld = String(parentField || '').trim();
              const objName = String(objectApiName || '').trim();
              if (!histObj || !parentFld) {
                reply({ ok: false, error: 'Missing history context' });
                break;
              }
              const rows = await queryFieldHistoryRows(org.instanceUrl, sid, org.apiVersion, {
                objectApiName: objName,
                historyObject: histObj,
                parentField: parentFld,
                recordId: rid,
                sinceIso: since,
                untilIso: until,
                fieldNames: Array.isArray(fieldNames) ? fieldNames : undefined,
                limit
              });
              reply({ ok: true, rows });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'apexTests:pollRuns': {
            const { orgId, jobIds } = message;
            const ids = Array.isArray(jobIds) ? jobIds.filter(Boolean).map(String).slice(0, 30) : [];
            if (!ids.length) {
              reply({ ok: true, runs: [] });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const sfId15 = (id) => {
                const s = String(id || '');
                return s.length >= 15 ? s.slice(0, 15) : s;
              };
              const isTerminalJobStatus = (st) => {
                const s = String(st || '');
                return ['Completed', 'Failed', 'Aborted', 'Error'].includes(s);
              };

              /** Developer Console: mismo servlet que `ApexTestQueueServlet?action=STATUS`. */
              let servletJobs = [];
              try {
                const st = await fetchApexTestQueueServletStatus(org.instanceUrl, sid);
                if (st && st.success && Array.isArray(st.apexTestJobs)) servletJobs = st.apexTestJobs;
              } catch {
                servletJobs = [];
              }
              const servletByParent15 = new Map();
              for (const row of servletJobs) {
                const p = row?.parentid;
                if (!p) continue;
                const k = sfId15(p);
                if (!servletByParent15.has(k)) servletByParent15.set(k, []);
                servletByParent15.get(k).push(row);
              }

              const inList = ids.map((id) => `'${escapeSoqlLiteral(id)}'`).join(',');
              const jobSoql = `SELECT Id, Status, JobItemsProcessed, TotalJobItems, NumberOfErrors, ExtendedStatus, JobType, CompletedDate, CreatedDate, CreatedById FROM AsyncApexJob WHERE Id IN (${inList})`;
              let jobRows = [];
              try {
                jobRows = (await toolingQuery(org.instanceUrl, sid, org.apiVersion, jobSoql)) || [];
              } catch {
                jobRows = [];
              }
              if (!jobRows.length) {
                try {
                  jobRows = (await restQuery(org.instanceUrl, sid, org.apiVersion, jobSoql)) || [];
                } catch {
                  jobRows = [];
                }
              }
              const byJobId = new Map();
              for (const r of jobRows || []) {
                if (!r?.Id) continue;
                const full = String(r.Id);
                byJobId.set(full, r);
                if (full.length >= 15) byJobId.set(full.slice(0, 15), r);
              }
              const lookupJob = (requested) => {
                const req = String(requested || '');
                if (byJobId.has(req)) return byJobId.get(req);
                if (req.length >= 15) return byJobId.get(req.slice(0, 15));
                return undefined;
              };

              const runs = [];
              /** @type {Map<string, Record<string, number>> | null} */
              let batchOutcomes = null;
              const terminalJobIdsForBatch = [];
              for (const jobId of ids) {
                const queueRowsPre = servletByParent15.get(sfId15(jobId)) || [];
                let jobPre = lookupJob(jobId);
                if (!jobPre && queueRowsPre.length) {
                  const primary = pickPrimaryApexTestServletRow(queueRowsPre);
                  if (primary) jobPre = { Id: primary.parentid, Status: primary.status };
                }
                if (jobPre && isTerminalJobStatus(jobPre.Status)) {
                  terminalJobIdsForBatch.push(String(jobPre.Id));
                }
              }
              if (terminalJobIdsForBatch.length) {
                batchOutcomes = await batchOutcomeCountsForTerminalJobs(
                  org.instanceUrl,
                  sid,
                  org.apiVersion,
                  [...new Set(terminalJobIdsForBatch)]
                );
              }

              for (const jobId of ids) {
                const queueRows = servletByParent15.get(sfId15(jobId)) || [];
                let job = null;

                if (queueRows.length) {
                  const primary = pickPrimaryApexTestServletRow(queueRows);
                  job = {
                    Id: primary.parentid,
                    Status: primary.status,
                    JobType: 'TestRequest',
                    ExtendedStatus: primary.extstatus || null,
                    CreatedDate: primary.date,
                    JobItemsProcessed: undefined,
                    TotalJobItems: undefined,
                    NumberOfErrors: undefined
                  };
                  const m = primary.extstatus && String(primary.extstatus).match(/\((\d+)\s*\/\s*(\d+)\)/);
                  if (m) {
                    job.JobItemsProcessed = Number(m[1]);
                    job.TotalJobItems = Number(m[2]);
                  }
                  const apiMerge = lookupJob(jobId);
                  if (apiMerge) {
                    if (apiMerge.CompletedDate != null) job.CompletedDate = apiMerge.CompletedDate;
                    if (apiMerge.CreatedDate != null) job.CreatedDate = apiMerge.CreatedDate;
                    if (apiMerge.CreatedById != null) job.CreatedById = apiMerge.CreatedById;
                    if (job.JobItemsProcessed == null && apiMerge.JobItemsProcessed != null) {
                      job.JobItemsProcessed = apiMerge.JobItemsProcessed;
                    }
                    if (job.TotalJobItems == null && apiMerge.TotalJobItems != null) {
                      job.TotalJobItems = apiMerge.TotalJobItems;
                    }
                    if (job.NumberOfErrors == null && apiMerge.NumberOfErrors != null) {
                      job.NumberOfErrors = apiMerge.NumberOfErrors;
                    }
                  }
                }
                if (!job) {
                  job = lookupJob(jobId);
                }

                if (!job) {
                  runs.push({ jobId, missing: true, queueRows: [] });
                  continue;
                }

                const jobIdForResults = String(job.Id);
                let outcomeCounts = null;
                const terminal = isTerminalJobStatus(job.Status);
                if (terminal) {
                  if (batchOutcomes) {
                    const k15 =
                      jobIdForResults.length >= 15 ? jobIdForResults.slice(0, 15) : jobIdForResults;
                    outcomeCounts =
                      batchOutcomes.get(jobIdForResults) ||
                      batchOutcomes.get(k15) ||
                      null;
                  }
                  if (outcomeCounts == null && terminal) {
                  try {
                    const aggSoql = `SELECT Outcome, COUNT(Id) FROM ApexTestResult WHERE AsyncApexJobId = '${escapeSoqlLiteral(
                      jobIdForResults
                    )}' GROUP BY Outcome`;
                    const agg = await toolingQuery(org.instanceUrl, sid, org.apiVersion, aggSoql);
                    outcomeCounts = {};
                    for (const row of agg || []) {
                      const k = row.Outcome != null ? String(row.Outcome) : '?';
                      outcomeCounts[k] = aggregateCountFromRow(row);
                    }
                    outcomeCounts = await adjustOutcomeCountsExcludingTestSetup(
                      org.instanceUrl,
                      sid,
                      org.apiVersion,
                      jobIdForResults,
                      outcomeCounts
                    );
                  } catch {
                    try {
                      const light = `SELECT Outcome, IsTestSetup FROM ApexTestResult WHERE AsyncApexJobId = '${escapeSoqlLiteral(
                        jobIdForResults
                      )}'`;
                      const rows = await toolingQueryAll(org.instanceUrl, sid, org.apiVersion, light);
                      outcomeCounts = {};
                      for (const r of rows) {
                        const k = r.Outcome != null ? String(r.Outcome) : '?';
                        if (k === 'Pass' && isTestSetupApexTestResult(r)) continue;
                        outcomeCounts[k] = (outcomeCounts[k] || 0) + 1;
                      }
                    } catch {
                      try {
                        const legacy = `SELECT Outcome FROM ApexTestResult WHERE AsyncApexJobId = '${escapeSoqlLiteral(
                          jobIdForResults
                        )}'`;
                        const rows = await toolingQueryAll(org.instanceUrl, sid, org.apiVersion, legacy);
                        outcomeCounts = {};
                        for (const r of rows) {
                          const k = r.Outcome != null ? String(r.Outcome) : '?';
                          outcomeCounts[k] = (outcomeCounts[k] || 0) + 1;
                        }
                      } catch {
                        outcomeCounts = null;
                      }
                    }
                  }
                  }
                }
                runs.push({
                  jobId,
                  canonicalJobId: job.Id,
                  job,
                  outcomeCounts,
                  queueRows
                });
              }
              await scheduleTerminalJobsTraceCleanup(orgId, runs);
              reply({ ok: true, runs });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'apexTests:getOtherQueueJobs': {
            const { orgId, trackedJobIds } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            const sfId15 = (id) => {
              const s = String(id || '').replace(/[^a-zA-Z0-9]/g, '');
              return s.length >= 15 ? s.slice(0, 15) : s;
            };
            const trackedSet = new Set(
              (Array.isArray(trackedJobIds) ? trackedJobIds : []).map((id) => sfId15(id))
            );
            try {
              const st = await fetchApexTestQueueServletStatus(org.instanceUrl, sid);
              const raw =
                st && st.success && Array.isArray(st.apexTestJobs) ? st.apexTestJobs : [];
              const byParentLists = new Map();
              for (const row of raw) {
                const p = row?.parentid;
                if (!p) continue;
                const k15 = sfId15(p);
                if (trackedSet.has(k15)) continue;
                if (!byParentLists.has(k15)) byParentLists.set(k15, []);
                byParentLists.get(k15).push(row);
              }
              const jobs = [];
              const launcherFromParentInfo = (rawParentInfo) => {
                const s = rawParentInfo != null ? String(rawParentInfo).trim() : '';
                if (!s) return '';
                const parts = s
                  .split(',')
                  .map((x) => x.trim())
                  .filter(Boolean);
                if (!parts.length) return '';
                // Formato típico: "YYYY-MM-DD HH:mm:ss, username@domain, ..."
                const looksLikeDate = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}$/.test(parts[0]);
                if (looksLikeDate && parts[1]) return parts[1];
                return parts[0] || '';
              };
              const launcherFromServletRow = (row) => {
                if (!row || typeof row !== 'object') return '';
                // Campo esperado: parentinfo (pero puede variar en mayúsculas/minúsculas).
                const direct = Object.entries(row).find(
                  ([k]) => String(k).trim().toLowerCase() === 'parentinfo'
                );
                if (direct) return launcherFromParentInfo(direct[1]);
                // Fallback defensivo: primer valor string con pinta de "fecha,usuario,..."
                for (const val of Object.values(row)) {
                  const s = val != null ? String(val).trim() : '';
                  if (!s || !s.includes(',') || !s.includes('@')) continue;
                  const parsed = launcherFromParentInfo(s);
                  if (parsed) return parsed;
                }
                return '';
              };
              const launcherByParent15 = new Map();
              /** @type {Map<string, { Id: string, Status?: string, NumberOfErrors?: number, ExtendedStatus?: string, CreatedBy?: object }>} */
              const asyncJobByParent15 = new Map();
              try {
                const parentIds = [...byParentLists.values()]
                  .map((list) => list?.[0]?.parentid)
                  .filter(Boolean)
                  .map((id) => String(id));
                if (parentIds.length) {
                  const inList = parentIds
                    .map((id) => `'${escapeSoqlLiteral(id)}'`)
                    .join(',');
                  const soql = `SELECT Id, Status, NumberOfErrors, ExtendedStatus, CreatedBy.Username, CreatedBy.Name FROM AsyncApexJob WHERE Id IN (${inList})`;
                  let rows = [];
                  try {
                    rows = (await toolingQuery(org.instanceUrl, sid, org.apiVersion, soql)) || [];
                  } catch {
                    rows = (await restQuery(org.instanceUrl, sid, org.apiVersion, soql)) || [];
                  }
                  for (const row of rows) {
                    const id = row?.Id != null ? String(row.Id) : '';
                    if (!id) continue;
                    const k15 = sfId15(id);
                    asyncJobByParent15.set(k15, row);
                    const name =
                      row?.CreatedBy &&
                      typeof row.CreatedBy === 'object' &&
                      row.CreatedBy.Username != null
                        ? String(row.CreatedBy.Username).trim()
                        : row?.CreatedBy && typeof row.CreatedBy === 'object' && row.CreatedBy.Name != null
                          ? String(row.CreatedBy.Name).trim()
                        : '';
                    launcherByParent15.set(k15, name || '');
                  }
                }
              } catch {
                /* sin nombre de lanzador: mantener cola con datos del servlet */
              }
              const terminalJobIdsForBatch = [];
              for (const list of byParentLists.values()) {
                const primary = pickPrimaryApexTestServletRow(list);
                if (!primary?.parentid) continue;
                const apiJob = asyncJobByParent15.get(sfId15(primary.parentid));
                const st = apiJob?.Status != null ? String(apiJob.Status) : String(primary.status || '');
                if (isApexTestTerminalJobStatus(st)) {
                  terminalJobIdsForBatch.push(String(primary.parentid));
                }
              }
              let batchOutcomes = null;
              if (terminalJobIdsForBatch.length) {
                batchOutcomes = await batchOutcomeCountsForTerminalJobs(
                  org.instanceUrl,
                  sid,
                  org.apiVersion,
                  [...new Set(terminalJobIdsForBatch)]
                );
              }
              for (const list of byParentLists.values()) {
                const primary = pickPrimaryApexTestServletRow(list);
                if (!primary) continue;
                const parent = String(primary.parentid);
                const k15 = sfId15(parent);
                const apiJob = asyncJobByParent15.get(k15);
                let fromParentInfo = launcherFromServletRow(primary);
                if (!fromParentInfo && Array.isArray(list)) {
                  for (const row of list) {
                    fromParentInfo = launcherFromServletRow(row);
                    if (fromParentInfo) break;
                  }
                }
                const status =
                  apiJob?.Status != null ? String(apiJob.Status) : primary.status != null ? String(primary.status) : '';
                const extstatus =
                  primary.extstatus != null
                    ? String(primary.extstatus)
                    : apiJob?.ExtendedStatus != null
                      ? String(apiJob.ExtendedStatus)
                      : '';
                let outcomeCounts = null;
                if (isApexTestTerminalJobStatus(status) && batchOutcomes) {
                  outcomeCounts =
                    batchOutcomes.get(parent) || batchOutcomes.get(k15) || null;
                }
                const numberOfErrors =
                  apiJob?.NumberOfErrors != null ? Number(apiJob.NumberOfErrors) : undefined;
                const queueRows = list.map((row) => ({
                  classname: row.classname != null ? String(row.classname) : '',
                  extstatus: row.extstatus != null ? String(row.extstatus) : '',
                  status: row.status != null ? String(row.status) : ''
                }));
                jobs.push({
                  parentid: parent,
                  launchedBy: launcherByParent15.get(k15) || fromParentInfo || '',
                  status,
                  extstatus,
                  date: primary.date != null ? String(primary.date) : '',
                  classname: primary.classname != null ? String(primary.classname) : '',
                  outcomeCounts,
                  numberOfErrors,
                  queueRows
                });
              }
              reply({ ok: true, jobs });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'apexTests:getRunFailures': {
            const { orgId, jobId } = message;
            if (!jobId) {
              reply({ ok: false, error: 'Missing jobId' });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const esc = escapeSoqlLiteral(jobId);
              let rows;
              try {
                const soql = `SELECT MethodName, Message, StackTrace, Outcome, ApexClass.Id, ApexClass.Name, IsTestSetup FROM ApexTestResult WHERE AsyncApexJobId = '${esc}' AND (Outcome = 'Fail' OR Outcome = 'CompileFail') ORDER BY ApexClass.Name, MethodName LIMIT 200`;
                rows = await toolingQuery(org.instanceUrl, sid, org.apiVersion, soql);
              } catch {
                try {
                  const soql2 = `SELECT MethodName, Message, StackTrace, Outcome, ApexClass.Id, ApexClass.Name FROM ApexTestResult WHERE AsyncApexJobId = '${esc}' AND (Outcome = 'Fail' OR Outcome = 'CompileFail') ORDER BY ApexClass.Name, MethodName LIMIT 200`;
                  rows = await toolingQuery(org.instanceUrl, sid, org.apiVersion, soql2);
                } catch {
                  const soql3 = `SELECT MethodName, Message, StackTrace, Outcome, ApexClass.Id, ApexClass.Name FROM ApexTestResult WHERE AsyncApexJobId = '${esc}' AND (Outcome = 'Fail' OR Outcome = 'CompileFail') LIMIT 200`;
                  rows = await toolingQuery(org.instanceUrl, sid, org.apiVersion, soql3);
                }
              }
              const raw = rows || [];
              const failures = raw.filter((r) => !isTestSetupApexTestResult(r));
              reply({ ok: true, failures });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'apexTests:getRunMethods': {
            const { orgId, jobId } = message;
            if (!jobId) {
              reply({ ok: false, error: 'Missing jobId' });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const esc = escapeSoqlLiteral(jobId);
              let rows;
              try {
                const soql = `SELECT ApexClass.Name, MethodName, Outcome, Message, StackTrace, IsTestSetup FROM ApexTestResult WHERE AsyncApexJobId = '${esc}' ORDER BY ApexClass.Name, MethodName LIMIT 2000`;
                rows = await toolingQuery(org.instanceUrl, sid, org.apiVersion, soql);
              } catch {
                try {
                  const soql2 = `SELECT ApexClass.Name, MethodName, Outcome, Message, StackTrace FROM ApexTestResult WHERE AsyncApexJobId = '${esc}' ORDER BY ApexClass.Name, MethodName LIMIT 2000`;
                  rows = await toolingQuery(org.instanceUrl, sid, org.apiVersion, soql2);
                } catch {
                  const soql3 = `SELECT ApexClass.Name, MethodName, Outcome, Message FROM ApexTestResult WHERE AsyncApexJobId = '${esc}' ORDER BY ApexClass.Name, MethodName LIMIT 2000`;
                  rows = await toolingQuery(org.instanceUrl, sid, org.apiVersion, soql3);
                }
              }
              const raw = Array.isArray(rows) ? rows : [];
              const methods = raw.filter((r) => !isTestSetupApexTestResult(r));
              reply({ ok: true, methods });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'apexTests:getRunTimings': {
            const { orgId, jobId } = message;
            if (!jobId) {
              reply({ ok: false, error: 'Missing jobId' });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const esc = escapeSoqlLiteral(jobId);
              let rows;
              try {
                /* IsTestSetup solo existe desde API 60: sin él se reintenta para entornos antiguos. */
                const soql = `SELECT ApexClass.Name, MethodName, Outcome, RunTime, IsTestSetup FROM ApexTestResult WHERE AsyncApexJobId = '${esc}' ORDER BY ApexClass.Name, MethodName LIMIT 2000`;
                rows = await toolingQuery(org.instanceUrl, sid, org.apiVersion, soql);
              } catch {
                const soql2 = `SELECT ApexClass.Name, MethodName, Outcome, RunTime FROM ApexTestResult WHERE AsyncApexJobId = '${esc}' ORDER BY ApexClass.Name, MethodName LIMIT 2000`;
                rows = await toolingQuery(org.instanceUrl, sid, org.apiVersion, soql2);
              }
              reply({ ok: true, methods: Array.isArray(rows) ? rows : [] });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'apexTests:getRunCoverage': {
            const { orgId, jobId, minCoveragePercent: minCoveragePercentMsg } = message;
            if (!jobId) {
              reply({ ok: false, error: 'Missing jobId' });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              await loadExtensionSettings();
              let minPct = getApexTestsCoverageMinPercent();
              if (minCoveragePercentMsg != null && minCoveragePercentMsg !== '') {
                const n = Number(minCoveragePercentMsg);
                if (Number.isFinite(n)) minPct = Math.min(100, Math.max(0, n));
              }
              const coverage = await fetchApexTestRunCoverageSummary({
                instanceUrl: org.instanceUrl,
                sid,
                apiVersion: org.apiVersion,
                jobId,
                minCoveragePercent: minPct
              });
              reply({ ok: true, ...coverage });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'apexTests:getTestRunLog': {
            let { orgId, jobId, createdDate, completedDate, createdById, logId: logIdParam, intent } =
              message;
            const wantLogBody = intent === 'body';
            if (!jobId) {
              reply({ ok: false, error: 'Missing jobId' });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const parseMs = (d) => {
                if (d == null) return null;
                const t = new Date(d).getTime();
                return Number.isNaN(t) ? null : t;
              };

              const rawLogId = logIdParam != null ? String(logIdParam).replace(/[^a-zA-Z0-9]/g, '') : '';
              if (wantLogBody && rawLogId) {
                const body = await fetchApexLogBody(org.instanceUrl, sid, org.apiVersion, rawLogId);
                reply({
                  ok: true,
                  logId: rawLogId,
                  body
                });
                break;
              }

              const escJob = escapeSoqlLiteral(jobId);
              const jq = `SELECT Id, CreatedDate, CompletedDate, CreatedById FROM AsyncApexJob WHERE Id = '${escJob}'`;
              try {
                let jr = await toolingQuery(org.instanceUrl, sid, org.apiVersion, jq);
                if (!jr || !jr.length) jr = await restQuery(org.instanceUrl, sid, org.apiVersion, jq);
                const row = jr && jr[0];
                if (row) {
                  if (createdDate == null) createdDate = row.CreatedDate;
                  if (completedDate == null) completedDate = row.CompletedDate;
                  if (createdById == null) createdById = row.CreatedById;
                }
              } catch {
                /* fechas del mensaje */
              }

              if (!createdById) {
                reply({ ok: false, error: 'NO_LOG_USER' });
                break;
              }

              const jobCreatedMs = parseMs(createdDate);
              if (jobCreatedMs == null) {
                reply({ ok: false, error: 'NO_JOB_START' });
                break;
              }

              const completedParsed = parseMs(completedDate);
              const jobCompletedMs =
                completedParsed ?? jobCreatedMs + 6 * 60 * 60 * 1000;

              // Acotar ventana superior con la siguiente ejecución del mismo usuario.
              let nextJobMs = null;
              try {
                const neighSoql = `SELECT Id, CreatedDate, CompletedDate FROM AsyncApexJob WHERE CreatedById = '${escapeSoqlLiteral(
                  String(createdById)
                )}' AND JobType = 'TestRequest' ORDER BY CreatedDate DESC LIMIT 200`;
                let neighRows = [];
                try {
                  neighRows =
                    (await toolingQuery(org.instanceUrl, sid, org.apiVersion, neighSoql)) || [];
                } catch {
                  neighRows = (await restQuery(org.instanceUrl, sid, org.apiVersion, neighSoql)) || [];
                }
                const current15 = String(jobId).slice(0, 15);
                const withMs = (neighRows || [])
                  .map((r) => {
                    const cMs = parseMs(r?.CreatedDate);
                    const eMs = parseMs(r?.CompletedDate);
                    return {
                      id15: String(r?.Id || '').slice(0, 15),
                      createdMs: cMs,
                      completedMs: eMs
                    };
                  })
                  .filter((r) => Number.isFinite(r.createdMs))
                  .sort((a, b) => a.createdMs - b.createdMs);
                let idx = withMs.findIndex((r) => r.id15 === current15);
                if (idx < 0) {
                  // Fallback: si no aparece el Id (normalización 15/18), localizar por fecha más cercana.
                  let best = -1;
                  let bestDelta = Number.POSITIVE_INFINITY;
                  for (let i = 0; i < withMs.length; i++) {
                    const d = Math.abs(withMs[i].createdMs - jobCreatedMs);
                    if (d < bestDelta) {
                      bestDelta = d;
                      best = i;
                    }
                  }
                  idx = best;
                }
                if (idx >= 0 && idx < withMs.length - 1) {
                  const next = withMs[idx + 1];
                  nextJobMs = next.createdMs;
                }
              } catch {
                /* sin vecinas: mantener ventana base */
              }

              /** Ventana amplia: los ApexLog pueden cerrarse después del CompletedDate del job. */
              let untilMs = Math.max(
                jobCompletedMs + 45 * 60 * 1000,
                jobCreatedMs + 6 * 60 * 60 * 1000
              );
              const sinceMs = jobCreatedMs;
              if (Number.isFinite(nextJobMs)) untilMs = Math.min(untilMs, nextJobMs - 1000);
              if (untilMs <= sinceMs) untilMs = sinceMs + 60_000;
              const sinceIso = new Date(sinceMs).toISOString();
              const untilIso = new Date(untilMs).toISOString();

              const logs = await queryApexLogsInWindow(
                org.instanceUrl,
                sid,
                org.apiVersion,
                sinceIso,
                untilIso,
                {
                  logUserId: String(createdById),
                  operationEquals: 'ApexTestHandler',
                  limit: 200
                }
              );

              const timeFiltered = filterApexTestRunCandidateLogs(logs, jobCreatedMs);
              if (!timeFiltered.length) {
                reply({ ok: false, error: 'NO_APEX_LOGS_TRACES' });
                break;
              }

              const slimLogs = timeFiltered.map((l) => ({
                Id: l.Id,
                StartTime: l.StartTime,
                Location: l.Location,
                Operation: l.Operation
              }));
              const enrichedLogs = await enrichApexLogRowsWithExecutionContext(
                org.instanceUrl,
                sid,
                org.apiVersion,
                slimLogs,
                { pageBodiesOnly: true, maxBodyFetches: slimLogs.length, concurrency: 3 }
              );
              const apexLogs = filterApexTestRunLogsByExecutionType(enrichedLogs, 'Apex');
              if (!apexLogs.length) {
                reply({ ok: false, error: 'NO_APEX_LOGS_TRACES' });
                break;
              }
              reply({ ok: true, pick: true, logs: apexLogs });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'apexTests:getCoverageLineView': {
            const { orgId, jobId, classOrTriggerId, className } = message;
            if (!jobId || !classOrTriggerId) {
              reply({ ok: false, error: 'Missing jobId or classOrTriggerId' });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const tid = escapeSoqlLiteral(String(classOrTriggerId));
              const coverageLines = await fetchApexTestCoverageLines({
                instanceUrl: org.instanceUrl,
                sid,
                apiVersion: org.apiVersion,
                jobId,
                classOrTriggerId
              });
              if (coverageLines.note === 'NO_TEST_RESULTS') {
                reply({ ok: false, error: 'NO_TEST_RESULTS' });
                break;
              }
              let body = '';
              try {
                const clsRows = await restQuery(
                  org.instanceUrl,
                  sid,
                  org.apiVersion,
                  `SELECT Body FROM ApexClass WHERE Id = '${tid}' LIMIT 1`
                );
                body = (clsRows && clsRows[0] && clsRows[0].Body) || '';
              } catch {
                body = '';
              }
              if (!body) {
                try {
                  const trRows = await restQuery(
                    org.instanceUrl,
                    sid,
                    org.apiVersion,
                    `SELECT Body FROM ApexTrigger WHERE Id = '${tid}' LIMIT 1`
                  );
                  body = (trRows && trRows[0] && trRows[0].Body) || '';
                } catch {
                  body = '';
                }
              }
              reply({
                ok: true,
                body,
                name: className != null ? String(className) : '',
                coveredLines: coverageLines.coveredLines,
                uncoveredLines: coverageLines.uncoveredLines,
                org: {
                  id: org.id || orgId,
                  label: org.label || org.displayName || org.instanceUrl,
                  instanceUrl: org.instanceUrl
                }
              });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'apexSource:get': {
            const orgId = String(message.orgId || '');
            const sourceId = String(message.sourceId || '').replace(/[^a-zA-Z0-9]/g, '');
            const sourceName = String(message.sourceName || '').trim();
            const sourceType = message.sourceType === 'ApexTrigger' ? 'ApexTrigger' : 'ApexClass';
            if (!sourceId && !isApexIdentifier(sourceName)) {
              reply({ ok: false, reason: 'INVALID_REQUEST' });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, reason: 'ORG_NOT_SAVED' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const source = await fetchApexSourceForViewer(org, sid, {
                sourceId,
                sourceName,
                sourceType,
                uniqueMatch: message.uniqueMatch === true
              });
              if (source?.ambiguous) {
                reply({ ok: false, reason: 'APEX_CLASS_AMBIGUOUS' });
                break;
              }
              if (!source) {
                reply({ ok: false, reason: 'NOT_FOUND' });
                break;
              }
              reply({
                ok: true,
                source,
                org: {
                  id: org.id || orgId,
                  label: org.label || org.displayName || org.instanceUrl,
                  instanceUrl: org.instanceUrl
                }
              });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'apexSource:resolveDefinition': {
            const orgId = String(message.orgId || '');
            const currentClassName = String(message.currentClassName || '').trim();
            const source = String(message.source || '');
            const lineNumber = Number(message.lineNumber);
            const column = Number(message.column);
            if (!isApexIdentifier(currentClassName) || source.length > 2_000_000 || !Number.isSafeInteger(lineNumber) || lineNumber < 1 || !Number.isSafeInteger(column) || column < 1) {
              reply({ ok: false, reason: 'INVALID_REQUEST' });
              break;
            }
            const symbol = findApexSymbolAt(source, lineNumber, column);
            if (!symbol) {
              reply({ ok: false, reason: 'NOT_NAVIGABLE' });
              break;
            }
            const owner = inferApexCallOwner(source, currentClassName, symbol, lineNumber, column);
            if (!owner || !isApexIdentifier(owner)) {
              reply({ ok: false, reason: 'UNRESOLVED_OWNER' });
              break;
            }
            const localRow = { Id: '', Name: currentClassName, Body: source };
            if (owner === currentClassName && symbol.kind !== 'class') {
              const local = resolveDefinitionInApexClass(localRow, symbol.name, symbol.kind, symbol.argumentCount);
              reply(local);
              break;
            }
            if (!orgId) {
              reply({ ok: false, reason: 'INVALID_REQUEST' });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, reason: 'ORG_NOT_SAVED' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const soql = `SELECT Id, Name, Body, SymbolTable FROM ApexClass WHERE Name = '${escapeSoqlLiteral(owner)}' LIMIT 1`;
              const rows = await toolingQuery(org.instanceUrl, sid, org.apiVersion, soql);
              const row = rows?.[0];
              if (!row) {
                reply({ ok: false, reason: 'NOT_FOUND' });
                break;
              }
              if (!String(row.Body || '').trim()) {
                reply({ ok: false, reason: 'SOURCE_UNAVAILABLE' });
                break;
              }
              if (symbol.kind === 'class') {
                reply({ ok: true, definition: { kind: 'class', classId: String(row.Id || ''), className: String(row.Name || owner), methodName: '', lineNumber: 1, column: 1, body: String(row.Body) } });
                break;
              }
              const resolved = resolveDefinitionInApexClass(row, symbol.name, symbol.kind, symbol.argumentCount);
              if (!resolved.ok && resolved.reason === 'NOT_FOUND') {
                // La consulta ya ha recuperado la clase. Si el símbolo no se
                // puede ubicar con seguridad, mostramos esa fuente en vez de
                // dejar una pestaña roja sin contenido.
                reply({
                  ok: true,
                  definition: {
                    kind: 'class', classId: String(row.Id || ''), className: String(row.Name || owner),
                    methodName: '', lineNumber: 1, column: 1, body: String(row.Body)
                  }
                });
                break;
              }
              reply(resolved);
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'apexTests:getTestClassSource': {
            const { orgId, classId, className } = message;
            if (!classId && !className) {
              reply({ ok: false, error: 'Missing classId or className' });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const source = await fetchApexClassSource(org, sid, { classId, className });
              if (!source) {
                reply({ ok: false, error: 'NOT_FOUND' });
                break;
              }
              reply({
                ok: true,
                id: source.id,
                name: source.name,
                body: source.body
              });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'notifications:showApexTestComplete': {
            const { title, message: msg } = message;
            const nid = `sfoc_at_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
            try {
              await new Promise((resolve, reject) => {
                chrome.notifications.create(
                  nid,
                  {
                    type: 'basic',
                    iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
                    title: String(title || 'Salesforce Org Compare').slice(0, 128),
                    message: String(msg || '').slice(0, 256),
                    priority: 0
                  },
                  () => {
                    const err = chrome.runtime.lastError;
                    if (err) reject(new Error(err.message));
                    else resolve(undefined);
                  }
                );
              });
              reply({ ok: true });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'apexTests:abortRun': {
            const { orgId, jobId } = message;
            if (!jobId) {
              reply({ ok: false, error: 'Missing jobId' });
              break;
            }
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            /**
             * `AsyncApexJob` no admite PATCH por REST (CANNOT_INSERT_UPDATE_ACTIVATE_ENTITY).
             * La forma soportada es actualizar `ApexTestQueueItem` (Tooling) a Status Aborted.
             */
            try {
              const jid = escapeSoqlLiteral(String(jobId).replace(/[^a-zA-Z0-9]/g, ''));
              const soql = `SELECT Id, Status FROM ApexTestQueueItem WHERE ParentJobId = '${jid}'`;
              const rows = await toolingQuery(org.instanceUrl, sid, org.apiVersion, soql);
              if (!rows || !rows.length) {
                reply({
                  ok: false,
                  reason: 'NO_QUEUE_ITEMS',
                  error:
                    'No ApexTestQueueItem rows for this job (job may be too old or not cancelable via queue).'
                });
                break;
              }
              const isTerminalQueue = (st) => {
                const s = String(st || '')
                  .trim()
                  .toLowerCase();
                return ['completed', 'failed', 'aborted'].includes(s);
              };
              let patched = 0;
              let lastErr = '';
              for (const row of rows) {
                if (!row?.Id || isTerminalQueue(row.Status)) continue;
                try {
                  await toolingPatchSobject(
                    org.instanceUrl,
                    sid,
                    org.apiVersion,
                    'ApexTestQueueItem',
                    row.Id,
                    { Status: 'Aborted' }
                  );
                  patched++;
                } catch (e) {
                  lastErr = String(e?.message || e);
                }
              }
              if (patched > 0) {
                reply({ ok: true });
              } else {
                reply({
                  ok: false,
                  reason: 'NO_ABORTABLE_QUEUE_ITEMS',
                  error:
                    lastErr ||
                    'No queue items in a state that can be aborted (already finished or not updatable).'
                });
              }
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'dependencyExplorer:search': {
            const { orgId, seedType, query } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            const typeDef = getSeedTypeById(seedType);
            if (!typeDef) {
              reply({ ok: false, error: 'Unknown seed type' });
              break;
            }
            try {
              if (usesToolingSearch(typeDef)) {
                const soql = buildSearchSoql(seedType, query);
                if (!soql) {
                  reply({ ok: true, items: [] });
                  break;
                }
                const rows = await toolingQuery(org.instanceUrl, sid, org.apiVersion, soql);
                const items = mapSearchRows(rows, typeDef);
                reply({ ok: true, items });
                break;
              }

              const metadataType = getListMetadataType(typeDef);
              if (!metadataType) {
                reply({ ok: false, error: 'Unknown list metadata type' });
                break;
              }

              const cacheKey = `${orgId}:${seedType}`;
              let records = depExplorerListCache.get(cacheKey);
              if (!records) {
                let describeObjects = [];
                try {
                  describeObjects = await describeMetadata(org.instanceUrl, sid, org.apiVersion);
                } catch {
                  describeObjects = [];
                }
                const metaObj = describeObjects.find((o) => o.xmlName === metadataType);
                const folderHint = metaObj?.directoryName?.trim() || undefined;
                records = await listMetadataWithFolderFallback(
                  org.instanceUrl,
                  sid,
                  org.apiVersion,
                  metadataType,
                  folderHint
                );
                depExplorerListCache.set(cacheKey, records);
              }

              const filtered = filterListMetadataForSearch(records, typeDef, query);
              let items = mapListMetadataRows(filtered, typeDef);
              items = await resolveSearchItemIds(typeDef, items, (soql) =>
                toolingQuery(org.instanceUrl, sid, org.apiVersion, soql)
              );
              reply({ ok: true, items });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          case 'dependencyExplorer:analyze': {
            const { orgId, seedId, transitive, includeReferencedBy } = message;
            const saved = await loadSavedOrgs();
            const org = saved[orgId];
            if (!org) {
              reply({ ok: false, error: 'Org not saved' });
              break;
            }
            const sid = await resolveSidForOrg(org);
            if (!sid) {
              reply({ ok: false, reason: 'NO_SID' });
              break;
            }
            try {
              const analysis = await analyzeDependencies({
                seedId,
                transitive: !!transitive,
                includeReferencedBy: !!includeReferencedBy,
                queryFn: (soql) => toolingQuery(org.instanceUrl, sid, org.apiVersion, soql)
              });
              const fieldIds = collectCustomFieldIds(analysis.nodes);
              /** @type {Record<string, string>} */
              let fieldObjectById = {};
              for (const soql of buildFieldObjectSoql(fieldIds)) {
                const rows = await toolingQuery(org.instanceUrl, sid, org.apiVersion, soql);
                Object.assign(fieldObjectById, mapFieldObjectRows(rows));
              }
              /** @type {Record<string, string>} */
              let objectNameById = {};
              const objectIds = collectCustomObjectIdsFromFieldMap(fieldObjectById, objectNameById);
              for (const soql of buildCustomObjectNameSoql(objectIds)) {
                const rows = await toolingQuery(org.instanceUrl, sid, org.apiVersion, soql);
                Object.assign(objectNameById, mapObjectNameRows(rows));
              }
              let categories = groupNodesIntoCategories(
                analysis.nodes,
                fieldObjectById,
                objectNameById
              );
              const nodeIds = analysis.nodes.map((n) => n.id).filter(Boolean);
              const referencedByMap = await fetchReferencedByMap(nodeIds, (soql) =>
                toolingQuery(org.instanceUrl, sid, org.apiVersion, soql)
              );
              categories = enrichCategoriesWithReferencedBy(categories, referencedByMap);
              reply({
                ok: true,
                nodes: analysis.nodes,
                edges: analysis.edges,
                categories,
                fieldObjectById,
                objectNameById,
                truncated: analysis.truncated,
                queryCount: analysis.queryCount,
                totalCount: analysis.nodes.length
              });
            } catch (e) {
              replyHandlerError(reply, e);
            }
            break;
          }
          default:
            reply({
              ok: false,
              reason: 'UNKNOWN_MESSAGE',
              error:
                'Message type not handled (reload the extension on chrome://extensions so the service worker picks up the latest code).'
            });
        }
      } catch (e) {
        replyHandlerError(reply, e);
      }
    })();
    return true;
  });
}

export function installCookieCacheInvalidation() {
  chrome.cookies.onChanged.addListener(async (changeInfo) => {
    const cookie = changeInfo.cookie;
    if (!cookie || !cookie.domain) return;
    if (
      cookie.domain.endsWith('.salesforce.com') ||
      cookie.domain.endsWith('.my.salesforce.com') ||
      cookie.domain.endsWith('.force.com') ||
      cookie.domain.endsWith('.salesforce-setup.com')
    ) {
      versionCache.clear();
      indexCache.clear();
      sourceCache.clear();
      authStatusCache.clear();
    }
  });
}
