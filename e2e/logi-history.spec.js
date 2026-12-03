import { expect, openExtensionPage, test, waitForCodeBoot } from './extension.fixture.js';

test('keeps separate conversations, restores their context and isolates tools and orgs', async ({ extensionContext, extensionId }) => {
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  await waitForCodeBoot(page);
  const setup = async () => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.connect = () => { throw new Error('test fallback'); };
    window.historyCalls = [];
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message?.type === 'aiAdvisor:getConfig') return { ok: true, config: { enabled: true, operational: true, showButton: true } };
      if (message?.type === 'aiAdvisor:getSessionIteration') return { ok: true, iteration: 0 };
      if (message?.type === 'aiAdvisor:checkUsageLimits') return { ok: true };
      if (message?.type === 'aiAdvisor:chat') {
        window.historyCalls.push(structuredClone(message));
        return { ok: true, content: 'Answer saved.', iteration: 1, toolsSupported: true, localToolCalls: [] };
      }
      return original(message, ...rest);
    };
    const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
    window.openHistoryTest = (orgId = 'history-org', surfaceId = 'logi.anonymous-apex', artifactId = 'tab-a') => openLogiAdvisor({
      getParsed: () => ({}), getRawContent: () => '', getComparisonContext: () => null,
      surface: { id: surfaceId, toolId: 'AnonymousApex', actionIds: [], getOrgId: () => orgId, getContext: () => ({}) },
      surfaceContext: { editor: 'Original editor context' },
      payload: { orgId, surfaceId, artifactId, title: artifactId, toolId: 'AnonymousApex' }
    });
    await window.openHistoryTest();
  };
  await page.evaluate(setup);
  const modal = page.locator('.logi-advisor-modal:not([hidden])');
  const send = async (text) => {
    const calls = await page.evaluate(() => window.historyCalls.length);
    await modal.locator('#logiAdvisorInput').fill(text);
    await modal.locator('#logiAdvisorSend').click();
    await expect.poll(() => page.evaluate(() => window.historyCalls.length)).toBe(calls + 1);
    await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
  };
  await send('First question');
  await modal.locator('#logiAdvisorNewChat').click();
  await expect(modal.locator('#logiAdvisorMessages')).not.toContainText('First question');
  await send('Second question');
  await modal.locator('#logiAdvisorHistoryBtn').click();
  const history = modal.locator('#logiAdvisorHistory');
  await expect(history.locator('.logi-history-item')).toHaveCount(2);
  await expect(history.locator('input')).toHaveCount(0);
  await history.getByRole('button', { name: /First question/ }).click();
  await expect(modal.locator('#logiAdvisorMessages')).toContainText('First question');
  await expect(modal.locator('#logiAdvisorMessages')).not.toContainText('Second question');
  await send('Continue first');
  const call = await page.evaluate(() => window.historyCalls.at(-1));
  expect(JSON.stringify(call)).toContain('Original editor context');
  expect(JSON.stringify(call)).toContain('First question');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForCodeBoot(page);
  await page.evaluate(setup);
  await expect(modal.locator('#logiAdvisorMessages')).toContainText('Continue first');
  await page.evaluate(() => window.openHistoryTest('history-org', 'logi.anonymous-apex', 'tab-b'));
  await modal.locator('#logiAdvisorHistoryBtn').click();
  await history.getByRole('button', { name: /First question/ }).click();
  await expect(modal.locator('#logiAdvisorHistoryNotice')).toBeVisible();
  await send('Explain the saved context');
  const archivedCall = await page.evaluate(() => window.historyCalls.at(-1));
  expect(archivedCall.historyReadOnly).toBe(true);
  expect(archivedCall.surfaceCanApply).toBe(false);
  expect(archivedCall.surfaceAccess.execute).toBe(false);
  await page.evaluate(() => window.openHistoryTest('history-org', 'logi.query-explorer'));
  await modal.locator('#logiAdvisorHistoryBtn').click();
  await expect(history.locator('.logi-history-item')).toHaveCount(0);
  await page.evaluate(() => window.openHistoryTest('other-org'));
  await modal.locator('#logiAdvisorHistoryBtn').click();
  await expect(history.locator('.logi-history-item')).toHaveCount(0);
});

test('archives more than 40 conversations without dropping unexpired history', async ({ extensionContext, extensionId }) => {
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  const result = await page.evaluate(async () => {
    const lib = await import('../shared/logi/logiAdvisorSession.js');
    const payload = { orgId: 'archive-test', surfaceId: 'logi.anonymous-apex', artifactId: 'tab' };
    const baseKey = lib.buildLogiSessionKey(payload);
    const keys = [];
    for (let i = 0; i < 45; i += 1) {
      const key = lib.createLogiSessionKey(baseKey);
      keys.push(key);
      await lib.writeLogiSession(key, { meta: { ...payload, baseKey }, messages: [{ role: 'user', content: `Question ${i}` }] });
    }
    const archive = await import('../shared/logi/logiHistoryDb.js');
    const expiredKey = lib.createLogiSessionKey(baseKey);
    await archive.putLogiHistory(expiredKey, { updatedAt: Date.now() - lib.LOGI_HISTORY_TTL_MS, messages: [{ role: 'user', content: 'Expired' }], meta: { ...payload, baseKey } }, lib.LOGI_HISTORY_TTL_MS);
    const hidden = await lib.readLogiSession(expiredKey) === null;
    await lib.cleanupLogiHistory();
    return { count: (await lib.listLogiSessions(payload)).length, first: (await lib.readLogiSession(keys[0]))?.messages[0]?.content, hidden, removed: await archive.readLogiHistory(expiredKey) === null };
  });
  expect(result).toEqual({ count: 45, first: 'Question 0', hidden: true, removed: true });
});
