import { describe, expect, it, vi } from 'vitest';
import { scheduleSupportCheck, supportCheckDelay, SUPPORT_ALARM, SUPPORT_RECENT_MS } from '../background/supportAlarm.js';
import { SUPPORT_SESSION_KEY, SUPPORT_STATE_KEY } from '../shared/supportContract.js';

describe('background support checks', () => {
  it('uses five minutes through two hours after opening a conversation, then fifteen minutes', () => {
    const now = 10_000_000;
    expect(supportCheckDelay(now, now)).toBe(300_000);
    expect(supportCheckDelay(now - SUPPORT_RECENT_MS, now)).toBe(300_000);
    expect(supportCheckDelay(now - SUPPORT_RECENT_MS - 1, now)).toBe(900_000);
    expect(supportCheckDelay(0, now)).toBe(900_000);
  });

  it('does not schedule unused profiles and resumes existing sessions without replacing an active alarm', async () => {
    const alarms = { create: vi.fn(), get: vi.fn(async () => null) };
    await scheduleSupportCheck({ alarms, now: 10_000_000 });
    expect(alarms.create).not.toHaveBeenCalled();
    await chrome.storage.local.set({ [SUPPORT_SESSION_KEY]: 'session', [SUPPORT_STATE_KEY]: { lastConversationOpenedAt: 9_999_000 } });
    await scheduleSupportCheck({ alarms, now: 10_000_000 });
    expect(alarms.create).toHaveBeenCalledWith(SUPPORT_ALARM, { when: 10_300_000 });
    alarms.get.mockResolvedValue({ name: SUPPORT_ALARM });
    await scheduleSupportCheck({ alarms, now: 10_000_000, preserveExisting: true });
    expect(alarms.create).toHaveBeenCalledTimes(1);
  });

  it('honors a longer server retry delay and reschedules immediately after reopening a chat', async () => {
    const alarms = { create: vi.fn(), get: vi.fn(async () => null) };
    await chrome.storage.local.set({ [SUPPORT_SESSION_KEY]: 'session', [SUPPORT_STATE_KEY]: { lastConversationOpenedAt: 9_999_000 } });
    await scheduleSupportCheck({ alarms, now: 10_000_000, minDelayMs: 1_200_000 });
    expect(alarms.create).toHaveBeenLastCalledWith(SUPPORT_ALARM, { when: 11_200_000 });
    await scheduleSupportCheck({ alarms, now: 10_000_000 });
    expect(alarms.create).toHaveBeenLastCalledWith(SUPPORT_ALARM, { when: 10_300_000 });
  });
});
