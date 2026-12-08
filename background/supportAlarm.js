import { SUPPORT_SESSION_KEY, SUPPORT_STATE_KEY } from '../shared/supportContract.js';

export const SUPPORT_ALARM = 'sfocSupportUnreadCheck';
export const SUPPORT_RECENT_MS = 2 * 60 * 60 * 1000;
export const SUPPORT_RECENT_INTERVAL_MS = 5 * 60 * 1000;
export const SUPPORT_IDLE_INTERVAL_MS = 15 * 60 * 1000;

export function supportCheckDelay(lastOpenedAt, now = Date.now()) {
  const opened = Number(lastOpenedAt);
  return Number.isFinite(opened) && opened > 0 && now - opened <= SUPPORT_RECENT_MS && opened <= now
    ? SUPPORT_RECENT_INTERVAL_MS : SUPPORT_IDLE_INTERVAL_MS;
}

/** Restore a one-shot alarm only for profiles with a Support session. */
export async function scheduleSupportCheck({ storage = chrome.storage.local, alarms = chrome.alarms, now = Date.now(), preserveExisting = false, minDelayMs = 0 } = {}) {
  if (!alarms) return;
  const stored = await storage.get([SUPPORT_SESSION_KEY, SUPPORT_STATE_KEY]);
  if (!stored[SUPPORT_SESSION_KEY]) return;
  if (preserveExisting && await alarms.get(SUPPORT_ALARM)) return;
  const delay = Math.max(supportCheckDelay(stored[SUPPORT_STATE_KEY]?.lastConversationOpenedAt, now), minDelayMs);
  await alarms.create(SUPPORT_ALARM, { when: now + delay });
}

export function installSupportAlarm(getSupportController) {
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name !== SUPPORT_ALARM) return;
    void (async () => {
      let retryAfterMs = 0;
      try {
        await getSupportController().sync({ force: true });
      } catch (error) {
        if (error?.code === 'rate_limited') retryAfterMs = Number(error.retryAfterMs) || 0;
      } finally {
        await scheduleSupportCheck({ preserveExisting: true, minDelayMs: retryAfterMs });
      }
    })().catch(() => {});
  });
  void scheduleSupportCheck({ preserveExisting: true }).catch(() => {});
}
