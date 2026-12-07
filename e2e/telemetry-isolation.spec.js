import { expect, test } from './extension.fixture.js';

test('extension worker cannot reach production PostHog during browser tests', async ({ extensionWorker }) => {
  for (const host of ['eu.i.posthog.com', 'eu.posthog.com']) {
    const reachable = await extensionWorker.evaluate(async (hostname) => {
      try {
        await fetch(`https://${hostname}/`, { signal: AbortSignal.timeout(5000) });
        return true;
      } catch {
        return false;
      }
    }, host);
    expect(reachable, `${host} must be blocked before the extension starts`).toBe(false);
  }
});
