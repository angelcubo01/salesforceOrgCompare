import { expect, openExtensionPage, test, waitForCodeBoot } from './extension.fixture.js';

test('Logi runs an unselected Apex test by name and reports the actual result', async ({ extensionContext, extensionId }) => {
  test.setTimeout(120_000);
  const orgId = 'logi-apex-tests-org';
  const classId = '01p000000000001AAA';
  const jobId = '707000000000001AAA';
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  await page.evaluate(async (id) => {
    await chrome.storage.local.set({
      sfocUiMode: 'v2',
      sfocOnboardingSeen: { tools: { Comparator: true, ApexTests: true, AnonymousApex: true }, helpOpened: true, telemetryNoticeDismissed: true, firstInstallWelcomeDismissed: true }
    });
    await chrome.storage.sync.set({
      savedOrgs: { [id]: { id, label: 'Apex tests sandbox', instanceUrl: 'https://test.example.my.salesforce.com', apiVersion: '63.0', isSandbox: true } },
      savedOrderOrgs: [id], savedOrgOrder: [id]
    });
  }, orgId);
  await page.goto(`chrome-extension://${extensionId}/code/code.html?op=Comparator&left=${orgId}`, { waitUntil: 'domcontentloaded' });
  await waitForCodeBoot(page);
  await page.evaluate(async ({ orgId, classId, jobId }) => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    const config = { enabled: true, operational: true, showButton: true };
    chrome.runtime.connect = () => { throw new Error('test fallback'); };
    window.testRuns = [];
    window.testResults = [];
    chrome.runtime.sendMessage = async (message, ...rest) => {
      switch (message?.type) {
        case 'aiAdvisor:getConfig': return { ok: true, config };
        case 'aiAdvisor:getSessionIteration': return { ok: true, iteration: 0 };
        case 'aiAdvisor:checkUsageLimits': return { ok: true };
        case 'aiAdvisor:chatTitle': return { ok: false };
        case 'anonymousApex:execute':
          window.executedApex = { orgId: message.orgId, script: message.anonymousBody };
          return { ok: true, result: { compiled: true, success: true } };
        case 'apexTests:listClasses':
          return { ok: true, classes: ['CBK_Log_Test', 'InvoiceServiceTest'].filter((name) => message.exactNames?.includes(name.toLowerCase())).map((name) => ({ id: classId, name })) };
        case 'apexTests:listTestMethods':
          return { ok: true, byClass: [{ id: classId, methods: ['createsInvoice', 'rejectsInvalidInvoice'] }] };
        case 'apexTests:run':
          window.testRuns.push({ orgId: message.orgId, body: message.runBody });
          return { ok: true, result: { id: jobId } };
        case 'apexTests:pollRuns':
          return { ok: true, runs: [{ job: { Id: jobId, Status: 'Completed', NumberOfErrors: 1 }, outcomeCounts: { Fail: 1 } }] };
        case 'apexTests:getRunFailures':
          return { ok: true, failures: [{ ApexClass: { Name: 'InvoiceServiceTest' }, MethodName: 'createsInvoice', Message: 'Expected one invoice' }] };
        case 'aiAdvisor:chat': {
          const index = message.messages.findLastIndex((item) => item.role === 'user');
          const result = message.messages.slice(index + 1).find((item) => item.role === 'tool');
          const evidence = result?.content || message.initialContext?.confirmedOperationResults?.[0]?.result;
          if (evidence) {
            const parsed = JSON.parse(evidence);
            window.testResults.push(parsed);
            return { ok: true, toolsSupported: true, content: parsed.failures?.[0]?.message || parsed.reason || parsed.status };
          }
          const userText = message.messages[index]?.content || '';
          if (userText === 'ejecuta el CBK_Log_Test') {
            return { ok: true, toolsSupported: true, localToolCalls: [{
              id: 'select-test', type: 'function', function: { name: 'ask_user_questions', arguments: JSON.stringify({ questions: [{
                question: '¿Qué clase de test quieres seleccionar?', options: [{ label: 'CBK_Log_Test' }, { label: 'Otra clase' }]
              }] }) }
            }] };
          }
          if (userText === 'hazlo') {
            return { ok: true, toolsSupported: true, content: 'Open Apex Tests first.', localToolCalls: [{
              id: 'open-tests', type: 'function', function: { name: 'open_product_tool', arguments: '{"surface_id":"logi.apex-tests"}' }
            }] };
          }
          return {
            ok: true, toolsSupported: !message.messages[index]?.content.includes('all local'),
            content: 'Please run the tests yourself.'
          };
        }
        default: return original(message, ...rest);
      }
    };
    const gate = await import('../shared/logi/logiGate.js');
    gate.setLogiGateTransportForTests(async () => ({ ok: true, config }));
    await gate.isLogiSurfaceAvailable('logi.apex-tests', { force: true });
    const navigation = await import('./ui/appModeNav.js');
    await navigation.navigateToModeAndTool(navigation.toolToMode('Comparator'), 'Comparator', { userInitiated: true });
    const { saveLogiAccessPreset, saveLogiAccessSetting } = await import('./lib/logi/logiAccessSettings.js');
    await saveLogiAccessPreset({ orgId, preset: 'sandbox' });
    await saveLogiAccessSetting({ field: 'navigate', value: false });
    const { getLogiSurface } = await import('../shared/logi/logiSurfaces.js');
    const { buildLogiChatContext } = await import('./ui/logiSurfaceRuntime.js');
    const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
    await openLogiAdvisor(buildLogiChatContext(getLogiSurface('logi.comparator'), '', {}));
  }, { orgId, classId, jobId });

  const send = async (content, count) => {
    await page.locator('#logiAdvisorInput').fill(content);
    await page.locator('#logiAdvisorSend').click();
    await expect.poll(() => page.evaluate(() => window.testResults.length)).toBe(count);
    await expect(page.locator('#logiAdvisorStop')).toBeHidden();
  };
  await send('ejecuta el CBK_Log_Test', 1);
  expect(await page.evaluate(() => window.testResults[0])).toMatchObject({ ok: false, reason: 'NAVIGATION_PERMISSION_DISABLED' });
  await expect(page.locator('#typeSelect')).toHaveValue('Comparator');
  expect(await page.evaluate(() => window.testRuns)).toHaveLength(0);

  await page.evaluate(async () => {
    const { saveLogiAccessSetting } = await import('./lib/logi/logiAccessSettings.js');
    await saveLogiAccessSetting({ field: 'navigate', value: true });
  });
  await send('hazlo', 2);
  await expect(page.locator('#typeSelect')).toHaveValue('ApexTests');
  expect(await page.evaluate(() => window.testRuns)).toEqual([{
    orgId,
    body: { testLevel: 'RunSpecifiedTests', tests: [{ classId, className: 'CBK_Log_Test' }], skipCodeCoverage: expect.any(Boolean) }
  }]);

  await send('¿Logi, puedes lanzar los tests de InvoiceServiceTest.createsInvoice y explícame los fallos?', 3);
  await expect(page.locator('#logiAdvisorMessages')).toContainText('Expected one invoice');
  await expect(page.locator('#logiAdvisorMessages')).not.toContainText('Please run the tests yourself.');
  expect(await page.evaluate(() => window.testResults[2])).toMatchObject({ ok: false, status: 'failed' });
  expect(await page.evaluate(() => window.testRuns[1])).toEqual({
    orgId,
    body: { testLevel: 'RunSpecifiedTests', tests: [{ classId, className: 'InvoiceServiceTest', testMethods: ['createsInvoice'] }], skipCodeCoverage: expect.any(Boolean) }
  });

  await send('Run the selected tests', 4);
  expect(await page.evaluate(() => window.testResults[3])).toMatchObject({ ok: false, reason: 'NO_TESTS_SELECTED' });
  await send('Run tests for InvoiceServiceTest.missingMethod', 5);
  expect(await page.evaluate(() => window.testResults[4])).toMatchObject({ ok: false, reason: 'TEST_METHOD_NOT_FOUND' });
  await send('Ejecuta el test C', 6);
  expect(await page.evaluate(() => window.testResults[5])).toMatchObject({ ok: false, reason: 'TEST_CLASS_NOT_FOUND', detail: 'c' });
  await send('Run all local Apex tests', 7);
  expect(await page.evaluate(() => window.testRuns[2])).toMatchObject({ orgId, body: { testLevel: 'RunLocalTests' } });
  await page.evaluate((id) => chrome.storage.local.set({ sfocOrgReadOnlyById: { [id]: true } }), orgId);
  await send('Run all local Apex tests', 8);
  expect(await page.evaluate(() => window.testResults[7])).toMatchObject({ ok: false, reason: 'ORG_READ_ONLY' });
  expect(await page.evaluate(() => window.testRuns)).toHaveLength(3);
  await page.evaluate(() => chrome.storage.local.set({ sfocOrgReadOnlyById: {} }));
  await send('Ejecuta el script actual de Anonymous Apex y resume el resultado', 9);
  await expect(page.locator('#typeSelect')).toHaveValue('AnonymousApex');
  expect(await page.evaluate(() => window.executedApex)).toMatchObject({ orgId, script: expect.stringContaining('System.debug') });
  expect(await page.evaluate(() => window.testResults[8])).toMatchObject({ ok: true, status: 'completed', debugOutput: { status: 'unavailable' } });
  await page.close();
});
