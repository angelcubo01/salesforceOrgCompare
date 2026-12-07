/** Open a known extension viewer even when the caller has no live click gesture. */
export async function openViewerPage(path, { openInTab, canOpen } = {}) {
  if (canOpen && !await canOpen()) return false;
  const url = new URL(chrome.runtime.getURL(path));
  if (openInTab && chrome.tabs?.create) {
    url.searchParams.set('logi', '1');
    return Boolean(await chrome.tabs.create({ url: url.href, active: true }));
  }
  window.open(url.href, '_blank');
  return true;
}
