import { describe, it, expect, beforeEach } from 'vitest';
import {
  FEATURE_FLAG_RELOAD_TTL_MS,
  FEATURE_FLAG_LAST_SUCCESSFUL_FETCH_KEY,
  FEATURE_FLAGS_SNAPSHOT_STORAGE_KEY,
  MANAGED_POSTHOG_FEATURE_FLAGS,
  cacheManagedFeatureFlagsSnapshot,
  getCachedManagedFeatureFlag,
  refreshFeatureFlagsIfStale,
  reloadFeatureFlagsIfNeeded,
  resetFeatureFlagLoaderForTests,
  waitForFeatureFlags
} from '../shared/posthogFeatureFlagLoader.js';

describe('posthogFeatureFlagLoader', () => {
  beforeEach(() => {
    resetFeatureFlagLoaderForTests();
  });

  it('solo el refresco explícito del popup llama a reloadFeatureFlags', async () => {
    let reloads = 0;
    let onFlags;
    const ph = {
      reloadFeatureFlags: () => {
        reloads += 1;
        setTimeout(() => onFlags?.(), 0);
      },
      onFeatureFlags: (cb) => { onFlags = cb; },
      featureFlags: { setReloadingPaused: () => {} }
    };

    await expect(refreshFeatureFlagsIfStale(ph)).resolves.toBe(true);
    expect(reloads).toBe(1);
  });

  it('deduplica dos revalidaciones simultáneas del popup', async () => {
    let reloads = 0;
    let onFlags;
    const ph = {
      reloadFeatureFlags: () => {
        reloads += 1;
        setTimeout(() => onFlags?.(), 0);
      },
      onFeatureFlags: (cb) => { onFlags = cb; },
      featureFlags: { setReloadingPaused: () => {} }
    };

    await Promise.all([refreshFeatureFlagsIfStale(ph), refreshFeatureFlagsIfStale(ph)]);
    expect(reloads).toBe(1);
  });

  it('los helpers pasivos nunca disparan una recarga', async () => {
    let reloads = 0;
    const ph = {
      reloadFeatureFlags: () => { reloads += 1; },
      onFeatureFlags: (cb) => cb()
    };

    expect(reloadFeatureFlagsIfNeeded(ph)).toBe(false);
    await waitForFeatureFlags(ph, 100);
    expect(reloads).toBe(0);
  });

  it('TTL configurado a 6 horas', () => {
    expect(FEATURE_FLAG_RELOAD_TTL_MS).toBe(6 * 60 * 60 * 1000);
  });

  it('refresca una caché vigente de la versión anterior al abrir el popup', async () => {
    await chrome.storage.local.set({
      [FEATURE_FLAG_LAST_SUCCESSFUL_FETCH_KEY]: Date.now(),
      [FEATURE_FLAGS_SNAPSHOT_STORAGE_KEY]: {
        fetchedAt: Date.now(), flags: { sfoc_support: { enabled: true, payload: { enabled: true } } }
      }
    });
    let reloads = 0;
    let onFlags;
    const ph = {
      reloadFeatureFlags: () => { reloads += 1; setTimeout(() => onFlags?.(), 0); },
      onFeatureFlags: (cb) => { onFlags = cb; },
      featureFlags: { setReloadingPaused: () => {} },
      isFeatureEnabled: (key) => key === 'sfoc_support_center',
      getFeatureFlagPayload: () => ({ enabled: true })
    };
    await expect(refreshFeatureFlagsIfStale(ph)).resolves.toBe(true);
    expect(reloads).toBe(1);
    await expect(getCachedManagedFeatureFlag('sfoc_support_center')).resolves.toMatchObject({ enabled: true });
    await expect(refreshFeatureFlagsIfStale(ph)).resolves.toBe(false);
    expect(reloads).toBe(1);
  });

  it('guarda todas las flags gestionadas tras una única recarga', async () => {
    const ph = {
      isFeatureEnabled: (key) => key === 'sfoc_support_center',
      getFeatureFlagPayload: (key) => (key === 'sfoc_support_center' ? { enabled: true } : null)
    };

    await cacheManagedFeatureFlagsSnapshot(ph);

    await expect(getCachedManagedFeatureFlag('sfoc_support_center')).resolves.toMatchObject({
      enabled: true,
      payload: { enabled: true }
    });
    await expect(getCachedManagedFeatureFlag('sfoc_session_replay')).resolves.toMatchObject({
      enabled: false,
      payload: null
    });
    expect(MANAGED_POSTHOG_FEATURE_FLAGS).toEqual([
      'sfoc_feature_controls',
      'sfoc_popup_controls',
      'sfoc_apex_log_ai_advisor',
      'sfoc_session_replay',
      'sfoc_support_center'
    ]);
  });

  it('reconsulta soporte desactivado al abrir el popup aunque la caché siga vigente', async () => {
    await chrome.storage.local.set({
      [FEATURE_FLAG_LAST_SUCCESSFUL_FETCH_KEY]: Date.now(),
      [FEATURE_FLAGS_SNAPSHOT_STORAGE_KEY]: {
        fetchedAt: Date.now(), flags: { sfoc_support_center: { enabled: false, payload: { enabled: true } } }
      }
    });
    let onFlags;
    const ph = {
      reloadFeatureFlags: () => setTimeout(() => onFlags?.(), 0),
      onFeatureFlags: (cb) => { onFlags = cb; },
      featureFlags: { setReloadingPaused: () => {} },
      isFeatureEnabled: () => true,
      getFeatureFlagPayload: () => ({ enabled: true })
    };
    await expect(refreshFeatureFlagsIfStale(ph)).resolves.toBe(true);
    await expect(getCachedManagedFeatureFlag('sfoc_support_center')).resolves.toMatchObject({ enabled: true });
  });

  it('ignora el callback inmediato de valores antiguos y espera la respuesta nueva', async () => {
    let onFlags;
    let fresh = false;
    let subscribed = false;
    const ph = {
      onFeatureFlags: (cb) => {
        subscribed = true;
        onFlags = cb;
        cb([], { sfoc_support_center: false });
        return () => { subscribed = false; };
      },
      reloadFeatureFlags: () => setTimeout(() => { fresh = true; if (subscribed) onFlags?.(); }, 10),
      featureFlags: { setReloadingPaused: () => {} },
      isFeatureEnabled: () => fresh,
      getFeatureFlagPayload: () => ({ enabled: true })
    };
    await expect(refreshFeatureFlagsIfStale(ph, { force: true })).resolves.toBe(true);
    expect(fresh).toBe(true);
    await expect(getCachedManagedFeatureFlag('sfoc_support_center')).resolves.toMatchObject({ enabled: true });
    expect(subscribed).toBe(false);
  });

  it('conserva el snapshot cuando falla la nueva petición de flags', async () => {
    await chrome.storage.local.set({
      [FEATURE_FLAGS_SNAPSHOT_STORAGE_KEY]: {
        fetchedAt: 123, flags: { sfoc_support_center: { enabled: true, payload: { enabled: true } } }
      }
    });
    let onFlags;
    const ph = {
      onFeatureFlags: (cb) => { onFlags = cb; },
      reloadFeatureFlags: () => setTimeout(() => onFlags?.([], {}, { errorsLoading: true }), 0),
      featureFlags: { setReloadingPaused: () => {} },
      isFeatureEnabled: () => false,
      getFeatureFlagPayload: () => null
    };
    await expect(refreshFeatureFlagsIfStale(ph, { force: true })).resolves.toBe(false);
    await expect(getCachedManagedFeatureFlag('sfoc_support_center')).resolves.toMatchObject({ enabled: true, fetchedAt: 123 });
  });
});
