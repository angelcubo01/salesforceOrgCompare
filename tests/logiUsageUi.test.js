import { describe, expect, it } from 'vitest';
import { parseUsageHint } from '../code/lib/logi/logiUsageUi.js';

describe('Logi usage indicator', () => {
  it('uses the server remaining and maximum counts for each quota', () => {
    expect(parseUsageHint({
      remaining: { today: 4, month: 18, user: 90 },
      max: { today: 10, month: 40, user: 100 }
    })).toEqual({
      remainingToday: 4, maxToday: 10,
      remainingMonth: 18, maxMonth: 40,
      remainingUser: 90, maxUser: 100
    });
  });
  it('keeps a zero quota instead of treating it as missing', () => {
    expect(parseUsageHint({ remaining: { today: 0 }, max: { today: 0 } }))
      .toEqual({ remainingToday: 0, maxToday: 0 });
  });
});
