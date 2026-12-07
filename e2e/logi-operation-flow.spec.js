import { expect, openExtensionPage, test, waitForCodeBoot } from './extension.fixture.js';

for (const toolSupport of [true, false]) {
  test(`Logi applies, executes once and interprets Anonymous Apex with tool support ${toolSupport}`, async ({ extensionContext, extensionId }) => {
    test.setTimeout(120_000);
    const orgId = `logi-execution-org-${toolSupport}`;
    const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
    await page.evaluate(async (id) => {
      await chrome.storage.local.set({
        sfocUiMode: 'v2',
        sfocOnboardingSeen: { tools: { AnonymousApex: true }, helpOpened: true, telemetryNoticeDismissed: true, firstInstallWelcomeDismissed: true }
      });
      await chrome.storage.sync.set({
        savedOrgs: { [id]: { id, label: 'Logi test sandbox', instanceUrl: 'https://test.example.my.salesforce.com', apiVersion: '63.0', isSandbox: true } },
        savedOrderOrgs: [id], savedOrgOrder: [id]
      });
    }, orgId);
    await page.goto(`chrome-extension://${extensionId}/code/code.html?nav=development&op=AnonymousApex&left=${orgId}`, { waitUntil: 'domcontentloaded' });
    await waitForCodeBoot(page);
    await page.evaluate(async () => {
      const { navigateToModeAndTool } = await import('./ui/appModeNav.js');
      await navigateToModeAndTool('development', 'AnonymousApex', { userInitiated: true });
    });
    await expect.poll(() => page.evaluate(async () => (await import('./ui/anonymousApexPanel.js')).getAnonymousApexLogiState().tabId)).not.toBe('');
    await expect.poll(() => page.evaluate(async () => (await import('./ui/anonymousApexPanel.js')).getAnonymousApexLogiState().editorCode)).toContain('System.debug');
    await page.evaluate(async ({ orgId, toolSupport }) => {
      const original = chrome.runtime.sendMessage.bind(chrome.runtime);
      chrome.runtime.connect = () => { throw new Error('test fallback'); };
      window.logiExecutions = [];
      window.logiOperationEvidence = null;
      window.logiExecutionResult = { compiled: true, success: true, logs: '12:00:00|USER_DEBUG|[1]|DEBUG|71' };
      const code = 'System.debug(71);';
      chrome.runtime.sendMessage = async (message, ...rest) => {
        switch (message?.type) {
          case 'aiAdvisor:getConfig':
            return { ok: true, config: { enabled: true, operational: true, showButton: true } };
          case 'aiAdvisor:getSessionIteration':
            return { ok: true, iteration: 0 };
          case 'aiAdvisor:checkUsageLimits':
            return { ok: true };
          case 'aiAdvisor:chatTitle':
            return { ok: false };
          case 'anonymousApex:execute':
            window.logiExecutions.push(message.anonymousBody);
            return { ok: true, result: window.logiExecutionResult };
          case 'aiAdvisor:chat': {
            const turn = message.messages.slice(message.messages.findLastIndex((item) => item.role === 'user') + 1);
            window.logiApplyEvidence = turn.findLast((item) => item.role === 'tool' && item.name === 'apply_active_tool_change')?.content;
            const result = turn.findLast((item) => item.role === 'tool' && item.name === 'request_current_execution');
            const evidence = result?.content || message.initialContext?.confirmedOperationResults?.[0]?.result;
            if (evidence) {
              window.logiOperationEvidence = JSON.parse(evidence);
              return { ok: true, content: window.logiOperationEvidence.ok ? 'El script imprimió el valor 71.' : JSON.stringify(window.logiOperationEvidence), toolsSupported: toolSupport, localToolCalls: [] };
            }
            if (!toolSupport) return { ok: true, content: '\n```apex\n' + code + '\n\n```', toolsSupported: false, localToolCalls: [] };
            // Providers can emit both operations together, even in reverse order.
            return { ok: true, toolsSupported: true, localToolCalls: [
              { id: 'run', type: 'function', function: { name: 'request_current_execution', arguments: '{}' } },
              { id: 'edit', type: 'function', function: { name: 'apply_active_tool_change', arguments: JSON.stringify({ action_id: 'draft_script', payload: code }) } }
            ] };
          }
          default:
            return original(message, ...rest);
        }
      };
      const { saveLogiAccessPreset } = await import('./lib/logi/logiAccessSettings.js');
      await saveLogiAccessPreset({ orgId, preset: 'sandbox' });
      const { isLogiSurfaceAvailable } = await import('../shared/logi/logiGate.js');
      await isLogiSurfaceAvailable('logi.anonymous-apex', { force: true });
      const { getLogiSurface } = await import('../shared/logi/logiSurfaces.js');
      const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
      const surface = getLogiSurface('logi.anonymous-apex');
      await openLogiAdvisor({
        getParsed: () => ({}), getRawContent: () => '', getComparisonContext: () => ({}), surface,
        payload: { orgId, surfaceId: surface.id, toolId: surface.toolId, artifactId: 'operation-e2e' }
      });
    }, { orgId, toolSupport });
    page.on('dialog', (dialog) => dialog.accept());
    const modal = page.locator('.logi-advisor-modal:not([hidden])');
    const request = async (result) => {
      await page.evaluate((result) => {
        window.logiOperationEvidence = null;
        if (result) window.logiExecutionResult = result;
      }, result);
      await modal.locator('#logiAdvisorInput').fill('Crea un script Apex, lánzalo e interpreta el resultado');
      await modal.locator('#logiAdvisorSend').click();
      await expect.poll(() => page.evaluate(() => window.logiOperationEvidence)).not.toBeNull();
      await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
      return page.evaluate(() => window.logiOperationEvidence);
    };
    const evidence = await request();
    const applyEvidence = await page.evaluate(() => window.logiApplyEvidence);
    expect(evidence, JSON.stringify({ evidence, applyEvidence })).toMatchObject({ ok: true, status: 'completed', results: [{ compiled: true, success: true }] });
    expect(await page.evaluate(() => window.logiExecutions)).toEqual(['System.debug(71);']);
    await expect(modal.locator('#logiAdvisorMessages')).toContainText('El script imprimió el valor 71.');
    expect(JSON.stringify(evidence.debugOutput)).toContain('|DEBUG|71');
    if (toolSupport) {
      const compile = await request({ compiled: false, success: false, compileProblem: 'Unexpected token', line: 1, column: 8 });
      expect(compile).toMatchObject({ ok: false, status: 'failed', results: [{ compileProblem: 'Unexpected token', line: 1, column: 8 }] });
      const runtime = await request({ compiled: true, success: false, exceptionMessage: 'Invalid argument' });
      expect(runtime).toMatchObject({ ok: false, status: 'failed', results: [{ exceptionMessage: 'Invalid argument' }] });
      await page.evaluate((id) => chrome.storage.local.set({ sfocOrgReadOnlyById: { [id]: true } }), orgId);
      const blocked = await request();
      expect(blocked).toMatchObject({ ok: false, reason: 'ORG_READ_ONLY' });
      expect(await page.evaluate(() => window.logiExecutions)).toHaveLength(3);
    }
    // The send button returns before the final history write. Keep the page alive
    // until the shared session is settled so the next browser test can reopen it.
    await expect.poll(() => page.evaluate(async () => {
      const { sfocLogiGlobalChat, sfocLogiAdvisorSessions } = await chrome.storage.local.get(['sfocLogiGlobalChat', 'sfocLogiAdvisorSessions']);
      return sfocLogiAdvisorSessions?.[sfocLogiGlobalChat?.key]?.pending;
    })).toBe(false);
    await page.close();
  });
}

test('Logi opens a named tool, honors confirmation and interprets the REST response', async ({ extensionContext, extensionId }) => {
  test.setTimeout(120_000);
  const orgId = 'logi-rest-org';
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  await page.evaluate(async (id) => {
    await chrome.storage.local.set({
      sfocUiMode: 'v2',
      sfocOnboardingSeen: { tools: { QueryExplorer: true, RestExplorer: true }, helpOpened: true, telemetryNoticeDismissed: true, firstInstallWelcomeDismissed: true }
    });
    await chrome.storage.sync.set({
      savedOrgs: { [id]: { id, label: 'REST sandbox', instanceUrl: 'https://test.example.my.salesforce.com', apiVersion: '63.0', isSandbox: true } },
      savedOrderOrgs: [id], savedOrgOrder: [id]
    });
  }, orgId);
  await page.goto(`chrome-extension://${extensionId}/code/code.html?nav=development&op=QueryExplorer&left=${orgId}`, { waitUntil: 'domcontentloaded' });
  await waitForCodeBoot(page);
  await page.evaluate(async (id) => {
    const navigation = await import('./ui/appModeNav.js');
    await navigation.navigateToModeAndTool(navigation.toolToMode('QueryExplorer'), 'QueryExplorer', { userInitiated: true });
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.connect = () => { throw new Error('test fallback'); };
    window.restRequests = [];
    window.restEvidence = null;
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message.type === 'aiAdvisor:getConfig') return { ok: true, config: { enabled: true, operational: true, showButton: true } };
      if (message.type === 'aiAdvisor:getSessionIteration') return { ok: true, iteration: 0 };
      if (message.type === 'aiAdvisor:checkUsageLimits') return { ok: true };
      if (message.type === 'aiAdvisor:chatTitle') return { ok: false };
      if (message.type === 'aiAdvisor:chat') {
        const turn = message.messages.slice(message.messages.findLastIndex((item) => item.role === 'user') + 1);
        const result = turn.find((item) => item.role === 'tool' && item.name === 'run_product_operation');
        if (result) {
          window.restEvidence = JSON.parse(result.content);
          return { ok: true, toolsSupported: true, localToolCalls: [], content: window.restEvidence.ok ? 'Salesforce returned HTTP 201.' : window.restEvidence.reason };
        }
        if (window.restWithoutToolCall) return { ok: true, toolsSupported: true, content: 'Send the request manually.' };
        return { ok: true, toolsSupported: true, localToolCalls: [{
          id: 'send', type: 'function', function: { name: 'run_product_operation', arguments: JSON.stringify({ operation_id: 'send_rest_write' }) }
        }] };
      }
      if (message.type === 'restExplorer:request') {
        window.restRequests.push({ orgId: message.orgId, method: message.method, body: message.body });
        return { ok: true, status: 201, json: { success: true } };
      }
      return original(message, ...rest);
    };
    const { applyRestExplorerLogiRequest } = await import('./ui/restExplorerPanel.js');
    applyRestExplorerLogiRequest({ method: 'POST', uri: '/services/data/v63.0/sobjects/Account', body: '{"Name":"Test"}' });
    const { saveLogiAccessPreset } = await import('./lib/logi/logiAccessSettings.js');
    await saveLogiAccessPreset({ orgId: id, preset: 'confirm' });
    const { setLogiGateTransportForTests, isLogiSurfaceAvailable } = await import('../shared/logi/logiGate.js');
    setLogiGateTransportForTests(async () => ({ ok: true, config: { enabled: true, operational: true, showButton: true } }));
    await isLogiSurfaceAvailable('logi.rest-explorer', { force: true });
    if (!await isLogiSurfaceAvailable('logi.rest-explorer', { force: true })) throw new Error('The mocked REST surface did not become available');
    const { getLogiSurface } = await import('../shared/logi/logiSurfaces.js');
    const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
    const surface = getLogiSurface('logi.query-explorer');
    await openLogiAdvisor({
      getParsed: () => ({}), getRawContent: () => '', getComparisonContext: () => ({}), surface,
      payload: { orgId: id, surfaceId: surface.id, toolId: surface.toolId, artifactId: 'rest-operation-e2e' }
    });
  }, orgId);
  page.on('dialog', (dialog) => dialog.dismiss());
  const modal = page.locator('.logi-advisor-modal:not([hidden])');
  const send = async () => {
    await page.evaluate(() => { window.restEvidence = null; });
    await modal.locator('#logiAdvisorInput').fill('Envía la solicitud de REST Explorer y revisa el resultado');
    await modal.locator('#logiAdvisorSend').click();
  };
  await send();
  const approval = modal.locator('.logi-advisor-execution-approval');
  await expect(approval).toBeVisible();
  await expect(page.locator('#typeSelect')).toHaveValue('RestExplorer');
  expect(await page.evaluate(() => window.restRequests)).toEqual([]);
  await approval.locator('.logi-advisor-approval-deny').click();
  await expect.poll(() => page.evaluate(() => window.restEvidence?.reason)).toBe('USER_CANCELLED');
  await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
  await page.evaluate(async (id) => {
    const { saveLogiAccessPreset } = await import('./lib/logi/logiAccessSettings.js');
    await saveLogiAccessPreset({ orgId: id, preset: 'sandbox' });
    window.restWithoutToolCall = true;
  }, orgId);
  await send();
  await expect(modal.locator('#logiAdvisorMessages')).toContainText('Salesforce returned HTTP 201.');
  expect(await page.evaluate(() => window.restRequests)).toEqual([{ orgId, method: 'POST', body: '{"Name":"Test"}' }]);
  expect(await page.evaluate(() => window.restEvidence)).toMatchObject({ ok: true, httpStatus: 201, status: 'completed', dataOmitted: true });
  await page.close();
});
