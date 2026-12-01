/**
 * Pure view-model for the Settings > Logi option rows (no DOM, unit-testable).
 * Decides which badge and detail line each option shows from the saved provider
 * list, the provider Logi currently uses and which row the user has expanded.
 */

export const PROVIDER_ORDER = Object.freeze(['openai', 'anthropic', 'gemini', 'openrouter', 'openai-compatible']);

/** One saved config per provider type; the id is stable so re-saving updates it. */
export function providerIdFor(type) {
  return `${type}-default`;
}

/**
 * @param {{
 *   type: string | null,
 *   savedProviders: Array<{ id: string, configured?: boolean, authType?: string, keySuffix?: string, model?: string }>,
 *   activeProviderId: string | null,
 *   expandedType: string | null,
 *   verified: Set<string>,
 *   providerLabel?: string
 * }} input
 * @returns {{
 *   badge: 'free' | 'notConfigured' | 'configured' | 'verified' | 'inUse',
 *   expanded: boolean,
 *   active: boolean,
 *   detailKey: string,
 *   detailValues?: Record<string, string>
 * }}
 */
export function buildLogiProviderViewModel({ type, savedProviders, activeProviderId, expandedType, verified, providerLabel = '' }) {
  if (!type) {
    const free = !activeProviderId;
    return {
      badge: free ? 'inUse' : 'free',
      expanded: expandedType === null,
      active: free,
      configured: true,
      detailKey: free ? 'settings.logi.freeSelected' : ''
    };
  }
  const id = providerIdFor(type);
  const saved = savedProviders.find((item) => item.id === id);
  const keyless = saved?.authType === 'none';
  const configured = Boolean(saved?.configured || keyless);
  const active = activeProviderId === id;
  const expanded = expandedType === type;

  let badge = 'notConfigured';
  if (active && configured) badge = 'inUse';
  else if (configured && verified?.has(id)) badge = 'verified';
  else if (configured) badge = 'configured';

  let detailKey = 'settings.logi.statusSavePending';
  /** @type {Record<string, string> | undefined} */
  let detailValues;
  if (active && configured) {
    detailKey = 'settings.logi.activeNotice';
    detailValues = { provider: providerLabel };
  } else if (configured && verified?.has(id)) {
    detailKey = 'settings.logi.statusTestPassed';
  } else if (configured) {
    detailKey = keyless ? 'settings.logi.statusConfiguredKeyless' : 'settings.logi.statusNeedsTest';
  }
  return { badge, expanded, active, configured, detailKey, detailValues };
}
