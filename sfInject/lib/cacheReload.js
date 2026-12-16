export const CACHE_RELOAD_INTEGRATION = 'clearCacheAndReload';
export const CACHE_RELOAD_PERMISSION = { permissions: ['browsingData'] };

export async function hasCacheReloadPermission() {
  try {
    return await chrome.permissions.contains(CACHE_RELOAD_PERMISSION);
  } catch {
    return false;
  }
}
