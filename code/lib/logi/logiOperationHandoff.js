// A one-use, short-lived handoff lets a standalone viewer continue an action in
// the actual Workbench panel, where its normal permissions and confirmations run.
const PREFIX = 'sfocLogiHandoff:';
const MAX_AGE = 60_000;

export async function createLogiOperationHandoff({ surfaceId, toolId, mode, orgId, sessionKey, text }) {
  if (!surfaceId || !toolId || !mode || !orgId || !sessionKey || !text || !chrome.storage.session) return false;
  const token = crypto.randomUUID();
  const key = PREFIX + token;
  await chrome.storage.session.set({ [key]: { surfaceId, toolId, orgId, sessionKey, text, createdAt: Date.now() } });
  const url = new URL(chrome.runtime.getURL('code/code.html'));
  url.searchParams.set('nav', mode);
  url.searchParams.set('op', toolId);
  url.searchParams.set('left', orgId);
  url.searchParams.set('logiHandoff', token);
  try {
    await chrome.tabs.create({ url: url.href, active: true });
    return true;
  } catch {
    await chrome.storage.session.remove(key);
    return false;
  }
}

export async function takeLogiOperationHandoff(token) {
  if (!/^[\da-f-]{36}$/i.test(token || '') || !chrome.storage.session) return null;
  const key = PREFIX + token;
  const consume = async () => {
    const item = (await chrome.storage.session.get(key))[key];
    await chrome.storage.session.remove(key);
    if (!item || Date.now() - item.createdAt < 0 || Date.now() - item.createdAt > MAX_AGE) return null;
    return item;
  };
  return navigator.locks?.request ? navigator.locks.request(key, consume) : consume();
}
