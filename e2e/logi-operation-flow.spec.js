import { expect, openExtensionPage, test, waitForCodeBoot } from './extension.fixture.js';

for (const toolSupport of [true, false]) {
  test(`Logi applies, executes once and interprets Anonymous Apex with tool support ${toolSupport}`, async ({ extensionContext, extensionId }) => {
    test.setTimeout(120_000);
    const orgId = `logi-execution-org-${toolSupport}`;
    const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
    await page.evaluate(async (id) => {
      await chrome.storage.local.set({
        sfocUiMode: 'v2',
        sfocAnonymousApexSession: { activeTabId: 'blank-apex', tabs: [{ id: 'blank-apex', content: '' }] },
        sfocOnboardingSeen: { tools: { AnonymousApex: true, Comparator: true }, helpOpened: true, telemetryNoticeDismissed: true, firstInstallWelcomeDismissed: true }
      });
      await chrome.storage.sync.set({
        savedOrgs: { [id]: { id, label: 'Logi test sandbox', instanceUrl: 'https://test.example.my.salesforce.com', apiVersion: '63.0', isSandbox: true } },
        savedOrderOrgs: [id], savedOrgOrder: [id]
      });
    }, orgId);
    await page.goto(`chrome-extension://${extensionId}/code/code.html?op=Comparator&left=${orgId}`, { waitUntil: 'domcontentloaded' });
    await waitForCodeBoot(page);
    await expect.poll(() => page.evaluate(async () => (await import('./ui/anonymousApexPanel.js')).getAnonymousApexLogiState().tabId)).toBe('');
    await page.evaluate(async ({ orgId, toolSupport }) => {
      const original = chrome.runtime.sendMessage.bind(chrome.runtime);
      chrome.runtime.connect = () => { throw new Error('test fallback'); };
      window.logiExecutions = [];
      window.logiOperationEvidence = null;
      window.logiExecutionResult = { compiled: true, success: true, logs: '12:00:00|USER_DEBUG|[1]|DEBUG|71\n12:00:00|USER_DEBUG|[2]|DEBUG|contact@example.com' };
      const code = 'System.debug([SELECT COUNT() FROM Account WHERE CreatedById = :UserInfo.getUserId() AND CreatedDate = TODAY]);';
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
          case 'queryExplorer:run':
            window.executedQuery = message.queryText;
            return { ok: true, totalSize: 1, done: true, records: [{ Name: 'contact@example.com' }] };
          case 'aiAdvisor:chat': {
            const turn = message.messages.slice(message.messages.findLastIndex((item) => item.role === 'user') + 1);
            window.logiApplyEvidence = turn.findLast((item) => item.role === 'tool' && item.name === 'apply_active_tool_change')?.content;
            const result = turn.findLast((item) => item.role === 'tool' && ['request_current_execution', 'run_product_operation'].includes(item.name));
            const evidence = result?.content || message.initialContext?.confirmedOperationResults?.find(({ operation }) => ['request_current_execution', 'run_product_operation'].includes(operation))?.result;
            if (evidence) {
              window.logiOperationEvidence = JSON.parse(evidence);
              const line = window.logiOperationEvidence.debugOutput?.evidence?.rows?.[0]?.line;
              const count = line?.match(/\|DEBUG\|(\d+)$/)?.[1];
              return { ok: true, content: count ? `Hoy has creado ${count} cuentas.` : evidence, toolsSupported: toolSupport, localToolCalls: [] };
            }
            if (message.messages.findLast((item) => item.role === 'user')?.content === 'Muestra un ejemplo de Apex') {
              return { ok: true, content: '```apex\nSystem.debug(42);\n```', toolsSupported: toolSupport, localToolCalls: [] };
            }
            if (message.messages.findLast((item) => item.role === 'user')?.content === 'ejecutame un scripoot para ver cuantas cuentas se han creado hoy') {
              const { getAnonymousApexLogiState } = await import('./ui/anonymousApexPanel.js');
              window.apexAtDraft = { operation: message.draftExecution, editor: getAnonymousApexLogiState().editorCode };
              return {
                ok: true, content: '```apex\nSystem.debug([SELECT COUNT() FROM Account WHERE CreatedDate = TODAY]);\n```', toolsSupported: toolSupport,
                localToolCalls: toolSupport ? [{ id: 'premature-draft-run', type: 'function', function: { name: 'request_current_execution', arguments: '{}' } }] : []
              };
            }
            if (window.changeEditorDuringDraft) {
              window.changeEditorDuringDraft = false;
              const { applyAnonymousApexLogiCode } = await import('./ui/anonymousApexPanel.js');
              await applyAnonymousApexLogiCode('System.debug(99);');
            }
            if (message.draftExecution === 'run_query') return { ok: true, content: '```soql\nSELECT Name FROM Account LIMIT 1\n```', toolsSupported: true, localToolCalls: [] };
            if (!toolSupport) return { ok: true, content: '\n```apex\n' + code + '\n\n```', toolsSupported: false, localToolCalls: [] };
            if (window.skipDraft) return { ok: true, toolsSupported: true, localToolCalls: [
              { id: 'premature-run', type: 'function', function: { name: 'request_current_execution', arguments: '{}' } }
            ] };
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
      const { navigateToModeAndTool, toolToMode } = await import('./ui/appModeNav.js');
      await navigateToModeAndTool(toolToMode('Comparator'), 'Comparator', { userInitiated: true });
      const { buildLogiChatContext } = await import('./ui/logiSurfaceRuntime.js');
      await openLogiAdvisor(buildLogiChatContext(getLogiSurface('logi.comparator'), '', {}));
    }, { orgId, toolSupport });
    const nativeDialogs = [];
    page.on('dialog', async (dialog) => {
      nativeDialogs.push(dialog.message());
      await dialog.dismiss();
    });
    const modal = page.locator('.logi-advisor-modal:not([hidden])');
    const request = async (result, prompt = 'ejecutame un script para contar cuantantas cuentas he creado hoy', shareSample = false) => {
      await page.evaluate((result) => {
        window.logiOperationEvidence = null;
        if (result) window.logiExecutionResult = result;
      }, result);
      await modal.locator('#logiAdvisorInput').fill(prompt);
      await modal.locator('#logiAdvisorSend').click();
      if (shareSample) await page.getByRole('button', { name: /Share masked sample|Compartir muestra enmascarada/ }).click();
      await expect.poll(() => page.evaluate(() => window.logiOperationEvidence)).not.toBeNull();
      await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
      return page.evaluate(() => window.logiOperationEvidence);
    };
    const evidence = await request(null, 'ejecutame un scripoot para ver cuantas cuentas se han creado hoy', true);
    const applyEvidence = await page.evaluate(() => window.logiApplyEvidence);
    expect(evidence, JSON.stringify({ evidence, applyEvidence })).toMatchObject({ ok: true, status: 'completed', results: [{ compiled: true, success: true }] });
    await expect(page.locator('#typeSelect')).toHaveValue('AnonymousApex');
    expect(await page.evaluate(() => window.apexAtDraft?.operation)).toBe('run_apex');
    expect(await page.evaluate(() => window.logiExecutions)).toEqual(['System.debug([SELECT COUNT() FROM Account WHERE CreatedDate = TODAY]);']);
    await expect(modal.locator('#logiAdvisorMessages')).toContainText('Hoy has creado 71 cuentas.');
    expect(JSON.stringify(evidence.debugOutput)).toContain('|DEBUG|71');
    expect(JSON.stringify(evidence.debugOutput)).toContain('|DEBUG|[email]');
    expect(JSON.stringify(evidence.debugOutput)).not.toContain('contact@example.com');
    const showExample = async () => {
      await modal.locator('#logiAdvisorInput').fill('Muestra un ejemplo de Apex');
      await modal.locator('#logiAdvisorSend').click();
      await expect(modal.locator('#logiAdvisorMessages')).toContainText('System.debug(42);');
      await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
    };
    await showExample();
    expect(await request(null, 'cargalo y lanzalo')).toMatchObject({ ok: true, status: 'completed' });
    expect(await page.evaluate(() => window.logiExecutions.at(-1))).toBe('System.debug(42);');
    await expect.poll(() => page.evaluate(async () => (await import('./ui/anonymousApexPanel.js')).getAnonymousApexLogiState().editorCode)).toBe('System.debug(42);');
    if (toolSupport) {
      await showExample();
      await page.evaluate(async () => {
        const { saveLogiAccessSetting } = await import('./lib/logi/logiAccessSettings.js');
        await saveLogiAccessSetting({ field: 'edit', value: false });
      });
      expect(await request(null, 'cargalo y lanzalo')).toMatchObject({ ok: false, reason: 'REQUESTED_EDIT_NOT_APPLIED', editReason: 'EDIT_PERMISSION_DISABLED' });
      await expect(modal.locator('.logi-advisor-msg--system').last()).toContainText(/edición local está desactivada|local editing is disabled/i);
      expect(await page.evaluate(() => window.logiExecutions)).toHaveLength(2);
      await page.evaluate(async () => {
        const { saveLogiAccessSetting } = await import('./lib/logi/logiAccessSettings.js');
        await saveLogiAccessSetting({ field: 'edit', value: true });
      });
      await page.evaluate(() => { window.changeEditorDuringDraft = true; });
      expect(await request()).toMatchObject({ ok: false, editReason: 'EDIT_TARGET_CHANGED' });
      await expect(modal.locator('.logi-advisor-msg--system').last()).toContainText(/cambió mientras Logi preparaba la edición|changed while Logi was preparing the edit/i);
      expect(await page.evaluate(() => window.logiExecutions)).toHaveLength(2);
      await expect.poll(() => page.evaluate(async () => (await import('./ui/anonymousApexPanel.js')).getAnonymousApexLogiState().editorCode)).toBe('System.debug(99);');
      const compile = await request({ compiled: false, success: false, compileProblem: 'Unexpected token', line: 1, column: 8 });
      expect(compile).toMatchObject({ ok: false, status: 'failed', results: [{ compileProblem: 'Unexpected token', line: 1, column: 8 }] });
      const runtime = await request({ compiled: true, success: false, exceptionMessage: 'Invalid argument' });
      expect(runtime).toMatchObject({ ok: false, status: 'failed', results: [{ exceptionMessage: 'Invalid argument' }] });
      await page.evaluate(() => { window.skipDraft = true; });
      expect(await request()).toMatchObject({ ok: false, reason: 'REQUESTED_EDIT_NOT_APPLIED', editReason: 'APEX_SCRIPT_NOT_PREPARED' });
      await page.evaluate(() => { window.skipDraft = false; });
      await page.evaluate((id) => chrome.storage.local.set({ sfocOrgReadOnlyById: { [id]: true } }), orgId);
      const blocked = await request();
      expect(blocked).toMatchObject({ ok: false, reason: 'ORG_READ_ONLY' });
      expect(await page.evaluate(() => window.logiExecutions)).toHaveLength(4);
    } else {
      const query = await request(null, 'Ejecuta una consulta para ver el nombre de una cuenta', true);
      expect(query).toMatchObject({ ok: true, status: 'completed' });
      expect(await page.evaluate(() => window.executedQuery)).toBe('SELECT Name FROM Account LIMIT 1');
      await expect(page.locator('#typeSelect')).toHaveValue('QueryExplorer');
      const { initial, inspected, otherSession } = await page.evaluate(async () => {
        const { getLogiSurface } = await import('../shared/logi/logiSurfaces.js');
        const { readSurfaceContextForChat } = await import('./ui/logiSurfaceRuntime.js');
        const surface = getLogiSurface('logi.query-explorer');
        const { readGlobalLogiChat } = await import('../shared/logi/logiAdvisorSession.js');
        const read = (sessionKey) => readSurfaceContextForChat(surface, 'interpret_results', { sessionKey });
        return { initial: await read('inspection'), inspected: await read((await readGlobalLogiChat()).key), otherSession: await read('other-chat') };
      });
      expect(initial.meta.droppedRecordData).toBe(true);
      expect(inspected.context.rows).toEqual([{ Name: '[email]' }]);
      expect(otherSession.meta.droppedRecordData).toBe(true);
    }
    expect(nativeDialogs).toEqual([]);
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
          id: 'open-rest', type: 'function', function: { name: 'open_product_tool', arguments: JSON.stringify({ surface_id: 'logi.rest-explorer' }) }
        }] };
      }
      if (message.type === 'restExplorer:request') {
        window.restRequests.push({ orgId: message.orgId, method: message.method, body: message.body });
        return { ok: true, status: 201, json: { success: true, contact: 'contact@example.com' } };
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
  await page.getByRole('button', { name: /Share masked sample|Compartir muestra enmascarada/ }).click();
  await expect(modal.locator('#logiAdvisorMessages')).toContainText('Salesforce returned HTTP 201.');
  expect(await page.evaluate(() => window.restRequests)).toEqual([{ orgId, method: 'POST', body: '{"Name":"Test"}' }]);
  expect(await page.evaluate(() => window.restEvidence)).toMatchObject({
    ok: true, httpStatus: 201, status: 'completed', dataOmitted: false,
    rows: [{ body: { success: true, contact: '[email]' } }]
  });
  await page.close();
});
