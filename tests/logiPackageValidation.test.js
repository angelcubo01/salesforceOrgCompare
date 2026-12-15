import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildLogiPackageManifest } from '../shared/logi/logiWorkflows.js';
import { createMetadataZipBase64, deployZipBase64, retrievePackageXmlZip } from '../shared/metadataRetrieve.js';
import { stopLogiValidationRequest, submitLogiPackageValidation, withLogiValidationRequest } from '../background/logi/logiPackageValidation.js';

vi.mock('../shared/metadataRetrieve.js', async (importOriginal) => ({
  ...await importOriginal(), retrievePackageXmlZip: vi.fn(), deployZipBase64: vi.fn()
}));
vi.mock('../background/orgWriteGuard.js', () => ({ assertOrgWriteAllowed: vi.fn(async () => ({ ok: true })) }));

const source = { org: { id: 'sandbox', apiVersion: '63.0', instanceUrl: 'https://sandbox.example' }, sid: 'origin-session' };
const destination = { org: { id: 'production', apiVersion: '63.0', instanceUrl: 'https://production.example' }, sid: 'destination-session' };
const message = { members: 'ApexClass:Service', apiVersion: '63.0', testLevel: 'RunLocalTests', tests: [], requestId: 'approved-request-123' };
const submit = (recheck = async () => {}) =>
  submitLogiPackageValidation({ message, source, destination, recheck, queryClasses: async () => [] });

describe('package validation submission', () => {
  beforeEach(() => {
    const stored = {};
    vi.stubGlobal('chrome', { storage: { session: {
      async get(key) { return { [key]: stored[key] }; },
      async set(value) { Object.assign(stored, value); }
    } } });
    const manifest = buildLogiPackageManifest(message.members, message.apiVersion);
    vi.mocked(retrievePackageXmlZip).mockResolvedValue({
      zipBase64: createMetadataZipBase64({ 'unpackaged/package.xml': manifest, 'unpackaged/classes/Service.cls': 'public class Service {}' })
    });
    vi.mocked(deployZipBase64).mockResolvedValue({ asyncId: '0Af000000000001AAA' });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it('submits only a check-only request and reuses the receipt on replay', async () => {
    const result = await submit();
    expect(result).toMatchObject({ ok: true, orgId: 'production', status: 'queued', jobId: '0Af000000000001AAA' });
    expect(await submit()).toEqual(result);
    expect(deployZipBase64).toHaveBeenCalledExactlyOnceWith(
      destination.org.instanceUrl, destination.sid, destination.org.apiVersion, expect.any(String),
      { deployOptions: { checkOnly: true, testLevel: 'RunLocalTests', runTests: [] } }
    );
  });

  it('honors permission revocation during retrieval before submitting', async () => {
    const recheck = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('OPERATION_PERMISSION_DISABLED'));
    await expect(submit(recheck)).rejects.toThrow('OPERATION_PERMISSION_DISABLED');
    expect(retrievePackageXmlZip).toHaveBeenCalledTimes(1);
    expect(deployZipBase64).not.toHaveBeenCalled();
  });

  it('keeps an uncertain submission from being sent again', async () => {
    vi.mocked(deployZipBase64).mockRejectedValueOnce(new Error('Network disconnected'));
    await expect(submit()).resolves.toMatchObject({ ok: false, status: 'unknown', reason: 'VALIDATION_SUBMISSION_UNKNOWN' });
    await expect(submit()).resolves.toMatchObject({ ok: false, status: 'unknown', reason: 'VALIDATION_SUBMISSION_UNKNOWN' });
    expect(deployZipBase64).toHaveBeenCalledTimes(1);
  });

  it('stops a guided validation during package retrieval before Salesforce receives it', async () => {
    const original = vi.mocked(retrievePackageXmlZip).getMockImplementation();
    const archive = await original();
    vi.mocked(retrievePackageXmlZip).mockImplementationOnce(async () => {
      expect(stopLogiValidationRequest(message.requestId)).toEqual({ ok: true });
      return archive;
    });
    const result = await withLogiValidationRequest(message.requestId, (isCancelled) =>
      submitLogiPackageValidation({ message, source, destination, recheck: async () => {}, queryClasses: async () => [], isCancelled }));
    expect(result).toEqual({ ok: false, reason: 'CANCELLED' });
    expect(deployZipBase64).not.toHaveBeenCalled();
  });
});
