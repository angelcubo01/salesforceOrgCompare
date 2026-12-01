import { saveExtensionSettings } from '../shared/extensionSettings.js';

/**
 * Sets the in-memory + stored extension settings (e.g. `telemetryEnabled`) for a test.
 * Awaitable: `getTelemetryEnabled()` reads the cache this updates.
 * @param {Record<string, unknown>} partial
 */
export async function setLoadedExtensionSettingsForTests(partial) {
  return saveExtensionSettings(partial);
}
