import { decodeZipBase64, extractZipFileBytes, getZipEntries, normalizeRetrieveZipPath } from '../../code/lib/zipBinary.js';
import { checkDeployStatus, createDeployZipBase64, createMetadataZipBase64, deployZipBase64, retrievePackageXmlZip } from '../../shared/metadataRetrieve.js';
import { buildLogiPackageManifest, inspectLogiTestDraft, LOGI_API_NAME, LOGI_SF_ID, logiMemberLines, parseLogiPackageMembers, readLogiManifestMembers } from '../../shared/logi/logiWorkflows.js';
import { assertOrgWriteAllowed } from '../orgWriteGuard.js';

const MAX_ZIP_BYTES = 32 * 1024 * 1024;
const pending = new Set();
const activeRequests = new Map();
const sfArgs = ({ org, sid }) => [org.instanceUrl, sid, org.apiVersion];

export async function withLogiValidationRequest(requestId, validate) {
  if (!/^[\w-]{12,80}$/.test(requestId || '') || activeRequests.has(requestId)) return { ok: false, reason: 'VALIDATION_REQUEST' };
  const request = { stopped: false };
  activeRequests.set(requestId, request);
  try { return await validate(() => request.stopped); }
  finally { activeRequests.delete(requestId); }
}

export function stopLogiValidationRequest(requestId) {
  const request = activeRequests.get(requestId);
  if (request) request.stopped = true;
  return { ok: Boolean(request) };
}

export async function verifyLogiPackageArchive(zipBase64, reviewedMembers, manifest) {
  if (!zipBase64 || zipBase64.length > Math.ceil(MAX_ZIP_BYTES * 4 / 3)) throw new Error('PACKAGE_ARCHIVE_SIZE');
  const zip = decodeZipBase64(zipBase64);
  const entries = getZipEntries(zip);
  const files = Object.create(null);
  const pathKeys = new Set();
  let total = 0;
  for (const entry of entries || []) {
    if (entry.fileName.endsWith('/')) continue;
    const path = normalizeRetrieveZipPath(entry.fileName);
    const pathKey = path.toLowerCase();
    if (pathKeys.has(pathKey) || /[\\:\x00-\x1f]/.test(entry.fileName) || entry.fileName.startsWith('/') ||
        path.split('/').some((part) => !part || part === '..' || part === '.') ||
        /(?:^|\/)destructivechanges[^/]*\.xml$/i.test(path)) throw new Error('PACKAGE_ARCHIVE_MISMATCH');
    pathKeys.add(pathKey);
    const content = await extractZipFileBytes(zip, entry, MAX_ZIP_BYTES - total);
    if (!content || content.length !== entry.uncompressedSize) throw new Error('PACKAGE_ARCHIVE_MISMATCH');
    total += content.length;
    files[path] = content;
  }
  if (!files['package.xml'] || Object.keys(files).length < 2) throw new Error('PACKAGE_ARCHIVE_MISMATCH');
  const retrieved = readLogiManifestMembers(new TextDecoder().decode(files['package.xml']));
  if (logiMemberLines(retrieved).join('\n') !== logiMemberLines(reviewedMembers).join('\n')) {
    throw new Error('PACKAGE_ARCHIVE_MISMATCH');
  }
  files['package.xml'] = new TextEncoder().encode(manifest);
  return createMetadataZipBase64(files);
}

export async function submitLogiPackageValidation({ message, source, destination, recheck, queryClasses, isCancelled = () => false }) {
  const { members, apiVersion, draftCode, testLevel, tests, requestId } = message;
  if (!/^[\w-]{12,80}$/.test(requestId || '')) throw new Error('VALIDATION_REQUEST');
  if (!['RunLocalTests', 'RunSpecifiedTests'].includes(testLevel) || !Array.isArray(tests) || tests.length > 50 ||
      tests.some((name) => typeof name !== 'string' || name.length > 80 || !LOGI_API_NAME.test(name)) ||
      (testLevel === 'RunSpecifiedTests') !== Boolean(tests.length)) throw new Error('VALIDATION_TESTS');
  const reviewed = parseLogiPackageMembers(members);
  const manifest = buildLogiPackageManifest(members, apiVersion);
  const draft = draftCode ? inspectLogiTestDraft(draftCode) : null;
  if (draftCode && (!draft || reviewed.size !== 1 || reviewed.get('ApexClass')?.size !== 1 ||
      !reviewed.get('ApexClass').has(draft.name) || source.org.id !== destination.org.id)) throw new Error('TEST_DRAFT_INVALID');
  if (!draft && source.org.id === destination.org.id) throw new Error('PACKAGE_ORGS');
  if (draft && (await queryClasses(destination, [draft.name])).length) throw new Error('TEST_CLASS_EXISTS');
  if (testLevel === 'RunSpecifiedTests') {
    const staged = reviewed.get('ApexClass') || new Set();
    const deployed = await queryClasses(destination, tests);
    if (tests.some((name) => !staged.has(name) && !deployed.some((row) =>
      row.Name.toLowerCase() === name.toLowerCase() && /@isTest\b|\btestMethod\b/i.test(row.Body || '')))) throw new Error('VALIDATION_TESTS');
  }
  const fingerprint = new TextEncoder().encode(JSON.stringify([source.org.id, destination.org.id, manifest, draftCode || '', testLevel, tests]));
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', fingerprint)), (byte) =>
    byte.toString(16).padStart(2, '0')).join('');
  const key = `logiValidation:${hash}`;
  const receiptOnly = ({ requestId: _requestId, ...receipt }) => ({ ok: true, ...receipt });
  const previous = (await chrome.storage.session.get(key))[key];
  if (previous?.jobId) {
    if (previous.requestId === requestId) return receiptOnly(previous);
    const result = await readLogiValidation(destination, previous.jobId).catch(() => null);
    if (!result || result.status === 'queued') return receiptOnly(previous);
  } else if (previous) return { ok: false, reason: 'VALIDATION_SUBMISSION_UNKNOWN', status: 'unknown' };
  if (pending.has(key)) return { ok: false, reason: 'VALIDATION_SUBMISSION_UNKNOWN', status: 'unknown' };
  pending.add(key);
  try {
    await recheck();
    if (isCancelled()) return { ok: false, reason: 'CANCELLED' };
    const zip = draft
      ? createDeployZipBase64('ApexClass', draft.name, draft.code, apiVersion)
      : await verifyLogiPackageArchive((await retrievePackageXmlZip(...sfArgs(source), manifest, { isCancelled })).zipBase64, reviewed, manifest);
    if (isCancelled()) return { ok: false, reason: 'CANCELLED' };
    const guard = await assertOrgWriteAllowed(destination.org, destination.sid, { checkOnly: true, action: 'quick_edit_save' });
    if (!guard.ok) return guard;
    if (draft && (await queryClasses(destination, [draft.name])).length) throw new Error('TEST_CLASS_EXISTS');
    await recheck();
    if (isCancelled()) return { ok: false, reason: 'CANCELLED' };
    const target = { orgId: destination.org.id, status: 'unknown', jobKind: 'deployment' };
    await chrome.storage.session.set({ [key]: target });
    if (isCancelled()) {
      await chrome.storage.session.remove(key);
      return { ok: false, reason: 'CANCELLED' };
    }
    try {
      const { asyncId } = await deployZipBase64(...sfArgs(destination), zip, {
        deployOptions: { checkOnly: true, testLevel, runTests: tests }
      });
      const receipt = { ...target, jobId: asyncId, status: 'queued' };
      await chrome.storage.session.set({ [key]: { ...receipt, requestId } }).catch(() => {});
      return { ok: true, ...receipt };
    } catch {
      return { ok: false, ...target, reason: 'VALIDATION_SUBMISSION_UNKNOWN' };
    }
  } finally { pending.delete(key); }
}

export async function readLogiValidation(destination, jobId) {
  if (!LOGI_SF_ID.test(jobId || '')) throw new Error('VALIDATION_ID');
  const result = await checkDeployStatus(...sfArgs(destination), jobId);
  return {
    ok: true, jobId, orgId: destination.org.id, jobKind: 'deployment',
    status: result.done ? (result.success ? 'completed' : 'failed') : 'queued',
    salesforceStatus: result.status,
    checkedAt: Date.now(),
    error: result.errorMessage,
    componentFailures: result.componentFailures.slice(0, 30),
    testFailures: (result.runTestResult?.failures || []).slice(0, 30),
    testProgress: { total: result.numberTestsTotal, completed: result.numberTestsCompleted, errors: result.numberTestErrors },
    partial: result.componentFailures.length > 30 || (result.runTestResult?.failures?.length || 0) > 30
  };
}
