import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMetadataZipBase64 } from '../shared/metadataRetrieve.js';
import { pickUsageLogEntry } from '../shared/usageLogEntry.js';
import { usageEntryToPosthogEvent } from '../shared/posthogEventMap.js';
import { summarizeRetrieveFailures } from '../code/flows/retrieveDiagnostics.js';

const mocks = vi.hoisted(() => ({ bg: vi.fn(), toast: vi.fn(), active: vi.fn(() => true) }));
vi.mock('../code/core/bridge.js', () => ({ bg: mocks.bg }));
vi.mock('../code/ui/toast.js', () => ({ showToast: mocks.toast, showToastWithSpinner: vi.fn(), dismissSpinnerToast: vi.fn() }));
vi.mock('../code/flows/retrieveSessionUi.js', () => ({
  beginCompareRetrieveSession: vi.fn(async () => 1), cancelCompareRetrieve: vi.fn(),
  clearCompareRetrieveSession: vi.fn(), isCompareRetrieveActive: mocks.active
}));
vi.mock('../code/ui/featureControlsUi.js', () => ({ guardToolAction: () => false }));

import { retrieveMetadataWithZipFromOrg, retrieveAndLoadFromZip } from '../code/flows/retrieveFlow.js';
import { state } from '../code/core/state.js';

describe('retrieve diagnostics', () => {
  beforeEach(() => { mocks.bg.mockReset(); mocks.toast.mockReset(); mocks.active.mockReturnValue(true); });

  it('preserves the failing side and classifies timeouts without sending the message', async () => {
    mocks.bg.mockResolvedValue({ ok: false, error: 'Metadata retrieve agotó el tiempo de espera secret' });
    const result = await retrieveMetadataWithZipFromOrg('org', { type: 'Profile', key: 'Admin' }, 'left', 1);
    expect(result).toMatchObject({ ok: false, side: 'left', reason: 'timeout', durationMs: expect.any(Number) });
    expect(JSON.stringify(result)).not.toContain('secret');
    expect(mocks.toast).toHaveBeenCalled();
  });

  it('distinguishes an empty metadata ZIP from an unreadable ZIP and a successful retrieve', async () => {
    const item = { type: 'PermissionSet', key: 'Test' };
    mocks.bg.mockResolvedValueOnce({ ok: true, zipBase64: createMetadataZipBase64({ 'package.xml': '<Package/>' }) });
    expect(await retrieveMetadataWithZipFromOrg('org', item, 'right', 1)).toMatchObject({ reason: 'metadata_not_returned', side: 'right' });
    mocks.bg.mockResolvedValueOnce({ ok: true, zipBase64: btoa('invalid zip') });
    expect(await retrieveMetadataWithZipFromOrg('org', item, 'right', 1)).toMatchObject({ reason: 'zip_unreadable' });
    mocks.bg.mockResolvedValueOnce({ ok: true, zipBase64: createMetadataZipBase64({ 'permissionsets/Test.permissionset': '<PermissionSet/>' }) });
    expect(await retrieveMetadataWithZipFromOrg('org', item, 'right', 1)).toMatchObject({ ok: true, value: { content: '<PermissionSet/>' } });
  });

  it('retains both failure codes through the usage log and PostHog mapping', () => {
    const details = summarizeRetrieveFailures(
      { ok: false, side: 'left', reason: 'session', durationMs: 120 },
      { ok: false, side: 'right', reason: 'timeout', durationMs: 220 }
    );
    const entry = pickUsageLogEntry({ kind: 'codeComparison', artifactType: 'Profile', ok: false, ...details });
    const event = usageEntryToPosthogEvent(entry);
    expect(event.properties).toMatchObject({ result_reason: 'retrieve_failed', retrieve_failure_side: 'both', left_retrieve_code: 'session', right_retrieve_code: 'timeout', left_retrieve_duration_ms: 120, right_retrieve_duration_ms: 220 });
  });

  it('does not classify cancellation as a retrieve error', () => {
    expect(summarizeRetrieveFailures({ ok: false, reason: 'cancelled' }, { ok: true })).toBeNull();
  });

  it('records each side when a comparison fails', async () => {
    state.leftOrgId = 'left';
    state.rightOrgId = 'right';
    vi.stubGlobal('window', { location: { href: 'chrome-extension://test/code/code.html' } });
    mocks.bg.mockImplementation(async (message) => {
      if (message.type === 'usage:log') return { ok: true };
      return message.orgId === 'left' ? { ok: false, reason: 'NO_SID' } :
        { ok: false, error: 'Metadata retrieve agotó el tiempo de espera' };
    });
    try {
      expect(await retrieveAndLoadFromZip({ type: 'Profile', key: 'Admin' })).toEqual({ ok: false, reason: 'retrieve_failed' });
      const log = mocks.bg.mock.calls.find(([message]) => message.type === 'usage:log')[0].entry;
      expect(log).toMatchObject({ retrieveFailureSide: 'both', leftRetrieveCode: 'session', rightRetrieveCode: 'timeout' });
    } finally { vi.unstubAllGlobals(); }
  });
});
