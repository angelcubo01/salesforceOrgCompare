import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../shared/telemetryInstallId.js', () => ({
  TELEMETRY_INSTALL_ID_KEY: 'install_id',
  getOrCreateTelemetryInstallId: vi.fn(async () => 'synthetic-id')
}));
vi.mock('../background/posthogTelemetry.js', () => ({
  sendPosthogLifecycleEvent: vi.fn(async () => {})
}));
vi.mock('../shared/extensionSettings.js', () => ({
  loadExtensionSettings: vi.fn(async () => ({ telemetryEnabled: false }))
}));

import { handleExtensionInstalled } from '../background/extensionLifecycleTelemetry.js';
import { sendPosthogLifecycleEvent } from '../background/posthogTelemetry.js';

describe('install welcome page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('chrome', {
      tabs: { create: vi.fn(async () => ({})) },
      storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) } },
      runtime: { getManifest: () => ({ version: '1.0' }), setUninstallURL: vi.fn(async () => {}) }
    });
  });

  it('opens the welcome page on a new installation', async () => {
    await handleExtensionInstalled({ reason: 'install' });
    expect(chrome.tabs.create).toHaveBeenCalledOnce();
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: 'https://salesforceorgcompare.com/welcome' });
  });

  it.each(['update', 'chrome_update'])('does not open the page for %s', async (reason) => {
    await handleExtensionInstalled({ reason });
    expect(chrome.tabs.create).not.toHaveBeenCalled();
  });

  it('continues initialization if opening the page fails', async () => {
    chrome.tabs.create.mockRejectedValueOnce(new Error('Tab unavailable'));
    await handleExtensionInstalled({ reason: 'install' });
    expect(sendPosthogLifecycleEvent).toHaveBeenCalledWith('extension_installed', expect.anything(), expect.anything());
  });
});
