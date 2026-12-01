/**
 * Auth headers for a saved Logi provider.
 *
 * Kept in its own dependency-free module so both the provider settings (background)
 * and the request adapters (shared) can import it statically. Service workers cannot
 * use dynamic `import()`, so an import cycle between those two cannot be worked around
 * lazily.
 *
 * @param {{ authType?: string, apiKey?: string, customHeaderName?: string } | null | undefined} config
 * @returns {Record<string, string>}
 */
export function buildProviderAuthHeaders(config) {
  if (!config || config.authType === 'none') return {};
  if (config.authType === 'bearer') return { Authorization: `Bearer ${config.apiKey}` };
  if (config.authType === 'x-api-key') return { 'x-api-key': config.apiKey };
  if (config.authType === 'api-key') return { 'x-goog-api-key': config.apiKey };
  return { [config.customHeaderName]: config.apiKey };
}
