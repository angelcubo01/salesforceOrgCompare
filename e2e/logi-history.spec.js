import { expect, openExtensionPage, test } from './extension.fixture.js';

test('opens on recent chats and starts a separate conversation when sending', async ({ extensionContext, extensionId }) => {
  const page = await extensionContext.newPage();
  await page.goto(`chrome-extension://${extensionId}/code/apex-log-viewer.html`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(async () => {
    const history = await import('../shared/logi/logiAdvisorSession.js');
    await history.deleteAllLogiConversations();
    const { generation } = await history.readGlobalLogiChat();
    const key = history.createLogiSessionKey('global');
    await history.selectGlobalLogiChat({ key, generation });
    await history.writeLogiSession(key, { generation, meta: { chatTitle: 'Previous chat' }, messages: [{ role: 'user', content: 'Previous question' }] });
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.connect = () => { throw new Error('test fallback'); };
    window.homeCalls = [];
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message?.type === 'aiAdvisor:getConfig') return { ok: true, config: { enabled: true, operational: true, showButton: true } };
      if (message?.type === 'aiAdvisor:getSessionIteration') return { ok: true, iteration: 0 };
      if (message?.type === 'aiAdvisor:checkUsageLimits') return { ok: true };
      if (message?.type === 'aiAdvisor:chat') { window.homeCalls.push(message); return { ok: true, content: 'Answer', localToolCalls: [], toolsSupported: true }; }
      return original(message, ...rest);
    };
    const logi = await import('./lib/logi/logiAdvisorModal.js');
    window.openHomeTest = () => logi.openLogiAdvisor({ getParsed: () => ({}), getRawContent: () => '', payload: {} });
    window.closeHomeTest = () => logi.closeLogiModal();
    await window.openHomeTest();
  });
  const home = page.locator('#logiAdvisorHome');
  await expect(home).toBeVisible();
  await expect(home).toContainText('Previous chat');
  await page.locator('#logiAdvisorInput').fill('A new question');
  await page.locator('#logiAdvisorSend').click();
  await expect.poll(() => page.evaluate(() => window.homeCalls.length)).toBe(1);
  await expect(home).toBeHidden();
  expect(JSON.stringify(await page.evaluate(() => window.homeCalls[0].messages))).not.toContain('Previous question');
  await expect(page.locator('#logiAdvisorStop')).toBeHidden();
  await page.evaluate(async () => { window.closeHomeTest(); await window.openHomeTest(); });
  await expect(home).toContainText('Previous chat');
  await home.getByRole('button', { name: /Previous chat/ }).click();
  await expect(home).toBeHidden();
  await expect(page.locator('#logiAdvisorMessages')).toContainText('Previous question');
  await page.close();
});

test('shares the active conversation across tools and isolates organization data in model requests', async ({ extensionContext, extensionId }) => {
  test.setTimeout(120_000);
  const page = await extensionContext.newPage();
  await page.addInitScript(() => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.connect = () => { throw new Error('test fallback'); };
    window.historyCalls = [];
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message?.type === 'aiAdvisor:getConfig') return { ok: true, config: { enabled: true, operational: true, showButton: true } };
      if (message?.type === 'aiAdvisor:getSessionIteration') return { ok: true, iteration: 0 };
      if (message?.type === 'aiAdvisor:checkUsageLimits') return { ok: true };
      if (message?.type === 'aiAdvisor:chatTitle') return message.text === 'First question' ? { ok: true, title: 'Generated first' } : { ok: false };
      if (message?.type === 'aiAdvisor:chat') {
        window.historyCalls.push(structuredClone(message));
        return { ok: true, content: 'Answer saved.', iteration: 1, toolsSupported: true, localToolCalls: [] };
      }
      return original(message, ...rest);
    };
  });
  // Use the standalone shell without a log so its navigation cannot replace the
  // synthetic tool context that this test changes explicitly.
  await page.goto(`chrome-extension://${extensionId}/code/apex-log-viewer.html`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(async () => (await import('../shared/logi/logiAdvisorSession.js')).deleteAllLogiConversations());
  const setup = async () => {
    const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
    window.openHistoryTest = (orgId = 'history-org', surfaceId = 'logi.anonymous-apex', artifactId = 'tab-a') => openLogiAdvisor({
      getParsed: () => ({}), getRawContent: () => '', getComparisonContext: () => null,
      surface: { id: surfaceId, toolId: 'AnonymousApex', actionIds: [], getOrgId: () => orgId, getContext: () => ({}) },
      surfaceContext: { editor: `Editor context for ${orgId}` },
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
  await expect(history.locator('input[type="search"]')).toHaveCount(0);
  await expect(history.locator('.logi-history-item').first()).toContainText('Second question');
  const firstRow = history.locator('.logi-history-row').filter({ hasText: 'Generated first' });
  await expect(firstRow).toBeVisible();
  await expect(firstRow.locator('time')).toHaveText(/now|ago|ahora|hace/i);
  await expect(firstRow).not.toContainText('tab-a');
  await expect(firstRow.locator('[data-logi-history-action="rename"] svg use')).toHaveAttribute('href', '#icon-pencil');
  await expect(firstRow.locator('[data-logi-history-action="pin"] svg use')).toHaveAttribute('href', '#icon-pin');
  await expect(history.locator('#logiAdvisorHistoryClose svg use')).toHaveAttribute('href', '#icon-x');
  await firstRow.getByRole('button', { name: /pin chat|fijar chat/i }).click();
  await expect(history.locator('.logi-history-item').first()).toContainText('Generated first');
  await expect(firstRow.locator('[data-logi-history-action="pin"]')).toHaveAttribute('aria-pressed', 'true');
  page.once('dialog', (dialog) => dialog.accept('My renamed chat'));
  await history.locator('.logi-history-row').filter({ hasText: 'Generated first' }).getByRole('button', { name: /rename chat|renombrar chat/i }).click();
  await expect(history.locator('.logi-history-item').first()).toContainText('My renamed chat');
  await history.getByRole('button', { name: /My renamed chat/ }).click();
  await expect(modal.locator('#logiAdvisorMessages')).toContainText('First question');
  await expect(modal.locator('#logiAdvisorMessages')).not.toContainText('Second question');
  await send('Continue first');
  const call = await page.evaluate(() => window.historyCalls.at(-1));
  expect(JSON.stringify(call)).toContain('Editor context for history-org');
  expect(JSON.stringify(call)).toContain('First question');
  await expect.poll(() => page.evaluate(async () => {
    const { readGlobalLogiChat, readLogiSession } = await import('../shared/logi/logiAdvisorSession.js');
    const { key } = await readGlobalLogiChat();
    return (await readLogiSession(key))?.pending;
  })).toBe(false);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.evaluate(setup);
  await modal.locator('#logiAdvisorRecentChats').getByRole('button', { name: /My renamed chat/ }).click();
  await expect(modal.locator('#logiAdvisorMessages')).toContainText('Continue first');
  await page.evaluate(() => window.openHistoryTest('history-org', 'logi.query-explorer', 'tab-b'));
  await expect(modal.locator('#logiAdvisorMessages')).toContainText('Continue first');
  await expect(modal.locator('#logiAdvisorSurfaceBadge')).toHaveCount(0);
  await send('Same organization in another tool');
  const acrossTools = await page.evaluate(() => window.historyCalls.at(-1));
  expect(acrossTools).toMatchObject({ surfaceId: 'logi.query-explorer', sessionKey: call.sessionKey });
  expect(JSON.stringify(acrossTools.messages)).toContain('First question');
  await page.evaluate(() => window.openHistoryTest('other-org', 'logi.query-explorer'));
  await expect(modal.locator('#logiAdvisorMessages')).toContainText('First question');
  await send('Current organization only');
  const scoped = await page.evaluate(() => window.historyCalls.at(-1));
  expect(scoped).toMatchObject({ orgId: 'other-org', sessionKey: call.sessionKey });
  expect(JSON.stringify(scoped)).not.toContain('Editor context for history-org');
  expect(JSON.stringify(scoped.messages)).not.toContain('First question');
  await modal.locator('#logiAdvisorHistoryBtn').click();
  await expect(history.locator('.logi-history-item')).toHaveCount(2);
  const secondRow = history.locator('.logi-history-row').filter({ hasText: 'Second question' });
  await expect(secondRow.locator('[data-logi-history-action="delete"] svg use')).toHaveAttribute('href', '#icon-trash');
  await secondRow.getByRole('button', { name: /delete chat|eliminar chat/i }).click();
  await expect(history.locator('.logi-history-item')).toHaveCount(1);
  await expect(history).not.toContainText('Second question');
  await history.locator('[data-logi-history-action="delete"]').click();
  await expect(history.locator('.logi-history-item')).toHaveCount(0);
  await expect(modal.locator('#logiAdvisorMessages')).not.toContainText('First question');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.evaluate(setup);
  await expect(modal.locator('#logiAdvisorMessages')).not.toContainText('First question');
  await modal.locator('#logiAdvisorHistoryBtn').click();
  await expect(history.locator('.logi-history-item')).toHaveCount(0);
  await page.close();
});

test('keeps more than 40 conversations and retains old history', async ({ extensionContext, extensionId }) => {
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  const result = await page.evaluate(async () => {
    const lib = await import('../shared/logi/logiAdvisorSession.js');
    const { generation } = await lib.readGlobalLogiChat();
    const payload = { orgId: 'archive-test', surfaceId: 'logi.anonymous-apex', artifactId: 'tab' };
    const baseKey = lib.buildLogiSessionKey(payload);
    const legacyKey = lib.createLogiSessionKey(baseKey);
    const storageKey = lib.LOGI_SESSION_STORAGE_KEY;
    const cached = (await chrome.storage.local.get(storageKey))[storageKey] || {};
    await chrome.storage.local.set({
      [storageKey]: {
        ...cached,
        [legacyKey]: {
          generation, updatedAt: Date.now(),
          messages: [{ role: 'user', content: 'Cached conversation' }],
          meta: { ...payload, baseKey, tags: ['old label'], favorites: ['legacy-0'], archived: true }
        }
      }
    });
    const migrated = (await lib.listLogiSessions(payload)).find(entry => entry.key === legacyKey)?.session;
    const cleanedCache = (await chrome.storage.local.get(storageKey))[storageKey][legacyKey]?.meta;
    const keys = [];
    for (let i = 0; i < 45; i += 1) {
      const key = lib.createLogiSessionKey(baseKey);
      keys.push(key);
      await lib.writeLogiSession(key, { generation, meta: { ...payload, baseKey }, messages: [{ role: 'user', content: `Question ${i}` }] });
    }
    const archive = await import('../shared/logi/logiHistoryDb.js');
    const oldKey = lib.createLogiSessionKey(baseKey);
    await archive.putLogiHistory(oldKey, {
      generation, updatedAt: Date.now() - 180 * 24 * 60 * 60 * 1000,
      messages: [{ role: 'user', content: 'Old conversation' }], meta: { ...payload, baseKey }
    });
    return {
      count: (await lib.listLogiSessions(payload)).length,
      first: (await lib.readLogiSession(keys[0]))?.messages[0]?.content,
      old: (await lib.readLogiSession(oldKey))?.messages[0]?.content,
      migrated: migrated?.messages[0]?.content,
      archived: migrated?.meta.archived,
      removedMetadata: cleanedCache && !('tags' in cleanedCache) && !('favorites' in cleanedCache)
    };
  });
  expect(result).toEqual({
    count: 47, first: 'Question 0', old: 'Old conversation',
    migrated: 'Cached conversation', archived: true, removedMetadata: true
  });
  await page.close();
});

test('settings clear a shared conversation in two tabs and reject a late response', async ({ extensionContext, extensionId }) => {
  test.setTimeout(120_000);
  const first = await openExtensionPage(extensionContext, extensionId, 'code/apex-log-viewer.html');
  const second = await openExtensionPage(extensionContext, extensionId, 'code/apex-log-viewer.html');
  const setup = async (seed) => {
    const history = await import('../shared/logi/logiAdvisorSession.js');
    if (seed) {
      await history.deleteAllLogiConversations();
      const { generation } = await history.readGlobalLogiChat();
      const key = history.createLogiSessionKey('global');
      await history.selectGlobalLogiChat({ key, generation });
      await history.writeLogiSession(key, {
        generation, meta: { chatTitle: 'To be cleared', pinned: true },
        messages: [{ role: 'user', content: 'Shared conversation', orgScope: '[]', turnId: 'original' }]
      });
    }
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.connect = () => { throw new Error('test fallback'); };
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message?.type === 'aiAdvisor:getConfig') return { ok: true, config: { enabled: true, operational: true, showButton: true } };
      if (message?.type === 'aiAdvisor:getSessionIteration') return { ok: true, iteration: 0 };
      if (message?.type === 'aiAdvisor:checkUsageLimits') return { ok: true };
      if (message?.type === 'aiAdvisor:chat') {
        await new Promise((resolve) => { window.completeLateChat = resolve; });
        return { ok: true, content: 'Late answer', localToolCalls: [] };
      }
      return original(message, ...rest);
    };
    const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
    await openLogiAdvisor({ getParsed: () => ({}), getRawContent: () => '', payload: {} });
  };
  await first.evaluate(setup, true);
  await second.evaluate(setup, false);
  for (const page of [first, second]) {
    await page.locator('#logiAdvisorRecentChats').getByRole('button', { name: /To be cleared/ }).click();
  }
  for (const page of [first, second]) await expect(page.locator('#logiAdvisorMessages')).toContainText('Shared conversation');
  await first.locator('#logiAdvisorInput').fill('Keep this reply pending');
  await first.locator('#logiAdvisorSend').click();
  await expect.poll(() => first.evaluate(() => typeof window.completeLateChat)).toBe('function');
  await expect(second.locator('#logiAdvisorMessages')).toContainText('Keep this reply pending');

  const settings = await extensionContext.newPage();
  await settings.addInitScript(() => {
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message?.type === 'aiAdvisor:bootstrap') return { ok: true };
      if (message?.type === 'aiAdvisor:getConfig') return { ok: true, config: { enabled: true, showLogiSettings: true } };
      return send(message, ...rest);
    };
  });
  await settings.goto(`chrome-extension://${extensionId}/popup/settings.html`, { waitUntil: 'domcontentloaded' });
  await settings.locator('#settingsTabLogi').click();
  const clearHistory = settings.locator('#settingsLogiClearHistory');
  const confirmation = settings.getByRole('alertdialog', { name: /clear chat history|borrar historial de chats/i });
  await clearHistory.click();
  await expect(confirmation).toContainText(/including pinned chats|incluidos los fijados/i);
  await confirmation.getByRole('button', { name: /cancel/i }).click();
  await expect(confirmation).toHaveCount(0);
  await expect(clearHistory).toBeFocused();
  await expect(second.locator('#logiAdvisorMessages')).toContainText('Shared conversation');

  await clearHistory.click();
  await confirmation.getByRole('button', { name: /clear chat history|borrar historial de chats/i }).click();
  await expect(confirmation).toHaveCount(0);
  await expect(settings.locator('#settingsLogiHistoryStatus')).toContainText(/history cleared|historial de chats borrado/i);

  await first.evaluate(() => window.completeLateChat());
  for (const page of [first, second]) {
    await expect(page.locator('#logiAdvisorMessages')).not.toContainText(/Shared conversation|Keep this reply pending|Late answer/);
  }
  await expect.poll(() => second.evaluate(async () =>
    (await (await import('../shared/logi/logiAdvisorSession.js')).listLogiSessions()).length)).toBe(0);
  await Promise.all([first.close(), second.close(), settings.close()]);
});
