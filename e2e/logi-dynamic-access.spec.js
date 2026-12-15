import { expect, openExtensionPage, test, waitForCodeBoot } from './extension.fixture.js';

test('Logi uses current permissions throughout the conversation and never infers execution from a vague follow-up', async ({ extensionContext, extensionId }) => {
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  await waitForCodeBoot(page);
  await page.evaluate(async () => {
    const { saveLogiAccessPreset } = await import('./lib/logi/logiAccessSettings.js');
    await chrome.storage.local.remove('sfoc_logi_access_settings_v1');
    await saveLogiAccessPreset({ orgId: 'org-a', preset: 'read' });
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.connect = () => { throw new Error('test fallback'); };
    window.editorBuffer = 'Original';
    window.appliedEdits = 0;
    window.chatCalls = [];
    window.orgActions = [];
    window.responseMode = 'suggest';
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message?.type === 'aiAdvisor:getConfig') return { ok: true, config: { enabled: true, operational: true, showButton: true } };
      if (message?.type === 'aiAdvisor:getSessionIteration') return { ok: true, iteration: 0 };
      if (message?.type === 'aiAdvisor:checkUsageLimits') return { ok: true };
      if (message?.type === 'aiAdvisor:chat') {
        window.chatCalls.push(structuredClone(message));
        if (window.holdChat) { window.holdChat = false; await new Promise((resolve) => { window.releaseChat = resolve; }); }
        const messages = message.messages || [];
        const lastUser = messages.findLastIndex((item) => item.role === 'user');
        const result = messages.slice(lastUser + 1).find((item) => item.role === 'tool' && item.name === 'apply_active_tool_change');
        if (result) return { ok: true, content: JSON.parse(result.content).ok ? 'Editor updated.' : 'The editor was not changed.', iteration: 1, toolsSupported: true, localToolCalls: [] };
        if (window.responseMode === 'no-tools') return { ok: true, content: 'No puedo aplicarlo al editor. No puedo ejecutarlo en la organización.\n```apex\nSystem.debug(77);\n```', iteration: 1, toolsSupported: false, localToolCalls: [] };
        if (window.responseMode === 'suggest' || !message.surfaceCanApply) return { ok: true, content: 'Use this Apex:\n```apex\nSystem.debug(42);\n```', iteration: 1, toolsSupported: true, localToolCalls: [] };
        return { ok: true, content: '', iteration: 1, toolsSupported: true, localToolCalls: [{ id: 'apply-1', function: { name: 'apply_active_tool_change', arguments: JSON.stringify({ action_id: 'edit_current_buffer', payload: 'System.debug(99);' }) } }] };
      }
      if (['aiAdvisor:runQuery', 'anonymousApex:execute', 'apexTests:run'].includes(message?.type)) window.orgActions.push(message.type);
      return original(message, ...rest);
    };
    const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
    await openLogiAdvisor({
      getParsed: () => ({}), getRawContent: () => '', getComparisonContext: () => ({}),
      surface: {
        id: 'logi.anonymous-apex', toolId: 'AnonymousApex', actionIds: ['draft_script', 'suggest_apex_fix'],
        getOrgId: () => 'org-a', getContext: () => ({}),
        getApplyTarget: () => ({ tabId: 'one', orgId: 'org-a', editorCode: window.editorBuffer }),
        onApply: async (_result, { payload, canProceed }) => {
          if (window.holdApply) { window.holdApply = false; await new Promise((resolve) => { window.releaseApply = resolve; }); }
          if (typeof canProceed === 'function' && !(await canProceed())) return false;
          window.oldEditorBuffer = window.editorBuffer;
          window.editorBuffer = payload;
          window.appliedEdits += 1;
          return true;
        },
        onUndo: () => { window.editorBuffer = window.oldEditorBuffer; return true; }
      },
      payload: { logId: 'permissions-test', title: 'Anonymous Apex', surfaceId: 'logi.anonymous-apex', toolId: 'AnonymousApex', orgId: 'org-a' }
    });
  });
  const modal = page.locator('.logi-advisor-modal:not([hidden])');
  const send = async (text) => {
    const userCount = await modal.locator('.logi-advisor-msg--user').count();
    await modal.locator('#logiAdvisorInput').fill(text);
    await modal.locator('#logiAdvisorSend').click();
    await expect(modal.locator('.logi-advisor-msg--user')).toHaveCount(userCount + 1);
    await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
  };
  const setPreset = async (name) => {
    await modal.locator('#logiAdvisorAccess > summary').click();
    await modal.locator(`[data-logi-preset="${name}"]`).check();
    await expect(modal.locator('#logiAdvisorAccess > summary')).toHaveAttribute('data-mode', name);
    await modal.locator('#logiAdvisorAccess > summary').click();
  };
  await send('Genera un script Apex');
  expect((await page.evaluate(() => window.chatCalls[0])).surfaceCanApply).toBe(false);
  await send('hazlo');
  expect(await page.evaluate(() => window.editorBuffer)).toBe('Original');
  await expect(modal.locator('#logiAdvisorMessages')).toContainText(/local editing is disabled|edición local está desactivada/i);
  await setPreset('sandbox');
  await send('hazlo');
  expect(await page.evaluate(() => window.editorBuffer)).toBe('System.debug(42);');
  expect(await page.evaluate(() => window.chatCalls.length)).toBe(1);
  await expect(modal.locator('#logiAdvisorMessages')).toContainText('has not been run');
  await modal.locator('#logiAdvisorUndo').click();
  expect(await page.evaluate(() => window.editorBuffer)).toBe('Original');

  await page.evaluate(() => { window.responseMode = 'apply'; });
  await send('Modifica el código del editor');
  expect(await page.evaluate(() => window.editorBuffer)).toBe('System.debug(99);');
  expect((await page.evaluate(() => window.chatCalls.at(-2))).surfaceAccess).toMatchObject({ edit: true, execute: true });
  await setPreset('read');
  await send('Genera otro script Apex');
  expect((await page.evaluate(() => window.chatCalls.at(-1))).surfaceCanApply).toBe(false);

  // Granting edit while a generation is in flight reconsiders it once with the
  // new tool set, without reserving another chat/iteration.
  await page.evaluate(() => { window.holdChat = true; window.releaseChat = null; });
  await modal.locator('#logiAdvisorInput').fill('Genera un script Apex nuevo');
  await modal.locator('#logiAdvisorSend').click();
  await expect.poll(() => page.evaluate(() => typeof window.releaseChat)).toBe('function');
  await setPreset('sandbox');
  await page.evaluate(() => window.releaseChat());
  await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
  const calls = await page.evaluate(() => window.chatCalls);
  const retry = calls.findLast((call) => call.skipIterationReserve === true && call.surfaceCanApply === true && !call.messages.slice(call.messages.findLastIndex((item) => item.role === 'user') + 1).some((item) => item.role === 'tool'));
  expect(retry).toBeTruthy();
  expect(await page.evaluate(() => window.editorBuffer)).toBe('System.debug(99);');

  // A buffer changed while the model was thinking must never be overwritten.
  await page.evaluate(() => { window.holdChat = true; window.releaseChat = null; });
  await modal.locator('#logiAdvisorInput').fill('Modifica el código del editor');
  await modal.locator('#logiAdvisorSend').click();
  await expect.poll(() => page.evaluate(() => typeof window.releaseChat)).toBe('function');
  await page.evaluate(() => { window.editorBuffer = 'User changed this'; window.releaseChat(); });
  await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
  expect(await page.evaluate(() => window.editorBuffer)).toBe('User changed this');

  // Revoking permission while the editor is being prepared stops the mutation.
  await page.evaluate(() => { window.holdApply = true; window.releaseApply = null; });
  await modal.locator('#logiAdvisorInput').fill('Modifica el código del editor');
  await modal.locator('#logiAdvisorSend').click();
  await expect.poll(() => page.evaluate(() => typeof window.releaseApply)).toBe('function');
  await setPreset('read');
  await page.evaluate(() => window.releaseApply());
  await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
  expect(await page.evaluate(() => window.editorBuffer)).toBe('User changed this');
  await setPreset('sandbox');
  await page.evaluate(() => { window.responseMode = 'no-tools'; });
  await send('Genera un script Apex nuevo');
  expect(await page.evaluate(() => window.editorBuffer)).toBe('System.debug(77);');
  await expect(modal.locator('#logiAdvisorMessages')).not.toContainText('No puedo aplicarlo al editor');
  await expect(modal.locator('#logiAdvisorMessages')).toContainText('No puedo ejecutarlo en la organización');
  expect(await page.evaluate(() => window.orgActions)).toEqual([]);
});

test('a follow-up applies and undoes the proposed code in the real Anonymous Apex editor', async ({ extensionContext, extensionId, extensionWorker }) => {
  await extensionWorker.evaluate(async () => chrome.storage.local.set({ sfocUiMode: 'v2', sfocOnboardingSeen: { tools: { AnonymousApex: true }, helpOpened: true, telemetryNoticeDismissed: true, firstInstallWelcomeDismissed: true } }));
  await extensionWorker.evaluate(async () => chrome.storage.sync.set({ savedOrgs: { 'org-real-test': { id: 'org-real-test', label: 'Test', instanceUrl: 'https://test.example.my.salesforce.com', apiVersion: '63.0', isSandbox: true } }, savedOrderOrgs: ['org-real-test'], savedOrgOrder: ['org-real-test'] }));
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html?nav=development&op=AnonymousApex&left=org-real-test');
  await waitForCodeBoot(page);
  await page.evaluate(async () => {
    const navigation = await import('./ui/appModeNav.js');
    await navigation.navigateToModeAndTool('development', 'AnonymousApex', { userInitiated: true });
  });
  await expect(page.locator('#anonymousApexPanel')).toBeVisible();
  await expect.poll(() => page.evaluate(async () => (await import('./ui/anonymousApexPanel.js')).getAnonymousApexLogiState().tabId)).not.toBe('');
  await expect.poll(() => page.evaluate(async () => (await import('./ui/anonymousApexPanel.js')).getAnonymousApexLogiState().editorCode)).toContain('System.debug');
  await page.evaluate(async () => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.connect = () => { throw new Error('test fallback'); };
    window.realEditorChatCalls = 0;
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message?.type === 'aiAdvisor:getConfig') return { ok: true, config: { enabled: true, operational: true, showButton: true } };
      if (message?.type === 'aiAdvisor:getSessionIteration') return { ok: true, iteration: 0 };
      if (message?.type === 'aiAdvisor:checkUsageLimits') return { ok: true };
      if (message?.type === 'aiAdvisor:chat') { window.realEditorChatCalls += 1; return { ok: true, content: 'Use this Apex:\n```apex\nSystem.debug(2026);\n```', iteration: 1, toolsSupported: true, localToolCalls: [] }; }
      return original(message, ...rest);
    };
    const { saveLogiAccessPreset } = await import('./lib/logi/logiAccessSettings.js');
    await saveLogiAccessPreset({ preset: 'edit' });
    const { getLogiSurface } = await import('../shared/logi/logiSurfaces.js');
    const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
    const surface = getLogiSurface('logi.anonymous-apex');
    window.editorBeforeLogi = (await import('./ui/anonymousApexPanel.js')).getAnonymousApexLogiState().editorCode;
    await openLogiAdvisor({ getParsed: () => ({}), getRawContent: () => '', getComparisonContext: () => ({}), surface, payload: { logId: 'actual-anonymous-editor', surfaceId: surface.id, toolId: surface.toolId, orgId: surface.getOrgId() || '' } });
  });
  const modal = page.locator('.logi-advisor-modal:not([hidden])');
  await modal.locator('#logiAdvisorInput').fill('Genera un script Apex');
  await modal.locator('#logiAdvisorSend').click();
  await expect(modal.locator('#logiAdvisorMessages')).toContainText('System.debug(2026);');
  await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
  await modal.locator('#logiAdvisorInput').fill('hazlo');
  await modal.locator('#logiAdvisorSend').click();
  await expect.poll(() => page.evaluate(async () => (await import('./ui/anonymousApexPanel.js')).getAnonymousApexLogiState().editorCode)).toBe('System.debug(2026);');
  expect(await page.evaluate(() => window.realEditorChatCalls)).toBe(1);
  await modal.locator('#logiAdvisorUndo').click();
  expect(await page.evaluate(async () => (await import('./ui/anonymousApexPanel.js')).getAnonymousApexLogiState().editorCode)).toBe(await page.evaluate(() => window.editorBeforeLogi));
});

test('models without tools only replace a matching complete Lightning file', async ({ extensionContext, extensionId }) => {
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  await waitForCodeBoot(page);
  await page.evaluate(async () => {
    const { saveLogiAccessPreset } = await import('./lib/logi/logiAccessSettings.js');
    await saveLogiAccessPreset({ preset: 'edit' });
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.connect = () => { throw new Error('test fallback'); };
    window.lightningBuffer = 'export default class Old {}';
    window.lightningReply = '```javascript\nexport default class Updated {}\n```';
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message?.type === 'aiAdvisor:getConfig') return { ok: true, config: { enabled: true, operational: true, showButton: true } };
      if (message?.type === 'aiAdvisor:getSessionIteration') return { ok: true, iteration: 0 };
      if (message?.type === 'aiAdvisor:checkUsageLimits') return { ok: true };
      if (message?.type === 'aiAdvisor:chat') return { ok: true, content: window.lightningReply, iteration: 1, toolsSupported: false, localToolCalls: [] };
      return original(message, ...rest);
    };
    const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
    await openLogiAdvisor({
      getParsed: () => ({}), getRawContent: () => '', getComparisonContext: () => ({}),
      surface: {
        id: 'logi.code-edit-lightning', toolId: 'LightningQuickEdit', actionIds: ['generate_test'], getOrgId: () => null,
        getApplyTarget: () => ({ file: 'component.js', content: window.lightningBuffer }),
        onApply: async (_result, { payload, canProceed }) => { if (!(await canProceed())) return false; window.previousLightningBuffer = window.lightningBuffer; window.lightningBuffer = payload; return true; },
        onUndo: () => { window.lightningBuffer = window.previousLightningBuffer; return true; }
      },
      payload: { logId: 'lightning-fallback', surfaceId: 'logi.code-edit-lightning', toolId: 'LightningQuickEdit' }
    });
  });
  const modal = page.locator('.logi-advisor-modal:not([hidden])');
  await modal.locator('#logiAdvisorInput').fill('Corrige el código del componente');
  await modal.locator('#logiAdvisorSend').click();
  await expect.poll(() => page.evaluate(() => window.lightningBuffer)).toBe('export default class Updated {}');
  await expect(modal.locator('#logiAdvisorUndo')).toBeVisible();
  await modal.locator('#logiAdvisorUndo').click();
  expect(await page.evaluate(() => window.lightningBuffer)).toBe('export default class Old {}');
  await page.evaluate(() => { window.lightningReply = '```javascript\nconsole.log(1);\n```'; });
  await modal.locator('#logiAdvisorInput').fill('Corrige el código del componente');
  await modal.locator('#logiAdvisorSend').click();
  await expect(modal.locator('#logiAdvisorMessages')).toContainText('console.log(1)');
  await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
  expect(await page.evaluate(() => window.lightningBuffer)).toBe('export default class Old {}');
});
