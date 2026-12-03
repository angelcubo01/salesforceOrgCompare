import { expect, setLocalStorage, test, waitForCodeBoot } from './extension.fixture.js';

test('a recent entry appears before revalidation, but a denial hides it and prevents opening', async ({ extensionContext, extensionId, extensionWorker }) => {
  await setLocalStorage(extensionWorker, {
    sfocLogiEntryVisibility: { available: true, checkedAt: Date.now() }
  });
  const page = await extensionContext.newPage();
  await page.addInitScript(() => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (message, ...rest) => {
      if (message?.type === 'aiAdvisor:getConfig') {
        return new Promise((resolve) => { window.releaseLogiGate = () => resolve({ ok: false, reason: 'LOGI_NOT_ENTITLED' }); });
      }
      return original(message, ...rest);
    };
  });
  await page.goto(`chrome-extension://${extensionId}/code/code.html`, { waitUntil: 'domcontentloaded' });
  await waitForCodeBoot(page);
  const button = page.locator('#logiGlobalEntryBtn');
  await expect(button).toBeVisible();
  await expect.poll(() => page.evaluate(() => typeof window.releaseLogiGate)).toBe('function');
  await button.click();
  await expect(page.locator('.logi-advisor-modal:not([hidden])')).toHaveCount(0);
  await page.evaluate(() => window.releaseLogiGate());
  await expect(button).toHaveCount(0);
  await expect(page.locator('.logi-advisor-modal:not([hidden])')).toHaveCount(0);
  await expect.poll(() => extensionWorker.evaluate(async () => (await chrome.storage.local.get('sfocLogiEntryVisibility')).sfocLogiEntryVisibility?.available)).toBe(false);
});

test('a denial from another window removes an already visible entry', async ({ extensionContext, extensionId, extensionWorker }) => {
  const page = await extensionContext.newPage();
  await page.addInitScript(() => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (message, ...rest) => message?.type === 'aiAdvisor:getConfig'
      ? Promise.resolve({ ok: true, config: { enabled: true, operational: true, surfaces: {} } })
      : original(message, ...rest);
  });
  await page.goto(`chrome-extension://${extensionId}/code/code.html`, { waitUntil: 'domcontentloaded' });
  await waitForCodeBoot(page);
  const button = page.locator('#logiGlobalEntryBtn');
  await expect(button).toBeVisible();
  await setLocalStorage(extensionWorker, {
    sfocLogiEntryVisibility: { available: false, checkedAt: Date.now() }
  });
  await expect(button).toHaveCount(0);
});
