import { cleanupLogiHistory } from '../../shared/logi/logiAdvisorSession.js';

const ALARM = 'sfoc-logi-history-cleanup';

export function installLogiHistoryCleanup() {
  if (!chrome?.alarms) return;
  chrome.alarms.onAlarm.addListener((alarm) => { if (alarm.name === ALARM) void cleanupLogiHistory(); });
  void Promise.resolve(chrome.alarms.get(ALARM)).then((existing) => {
    if (!existing) return chrome.alarms.create(ALARM, { periodInMinutes: 24 * 60 });
  }).catch(() => {});
  void cleanupLogiHistory();
}
