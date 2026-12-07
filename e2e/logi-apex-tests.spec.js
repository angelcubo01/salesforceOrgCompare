import { expect, openExtensionPage, test, waitForCodeBoot } from './extension.fixture.js';

test('Logi runs the named Apex method from another tool and reports the actual result even when the model gives no tool call', async ({ extensionContext, extensionId }) => {
  test.setTimeout(120_000);
  const orgId = 'logi-apex-tests-org';
  const classId = '01p000000000001AAA';
  const jobId = '707000000000001AAA';
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  await page.evaluate(async (id) => {
    await chrome.storage.local.set({
      sfocUiMode: 'v2',
      sfocOnboardingSeen: { tools: { QueryExplorer: true, ApexTests: true }, helpOpened: true, telemetryNoticeDismissed: true, firstInstallWelcomeDismissed: true }
    });
    await chrome.storage.sync.set({
      savedOrgs: { [id]: { id, label: 'Apex tests sandbox', instanceUrl: 'https://test.example.my.salesforce.com', apiVersion: '63.0', isSandbox: true } },
      savedOrderOrgs: [id], savedOrgOrder: [id]
    });
  }, orgId);
  await page.goto(`chrome-extension://${extensionId}/code/code.html?op=QueryExplorer&left=${orgId}`, { waitUntil: 'domcontentloaded' });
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
        case 'apexTests:listClasses':
          return { ok: true, classes: message.exactNames?.includes('invoiceservicetest') ? [{ id: classId, name: 'InvoiceServiceTest' }] : [] };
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
            return { ok: true, toolsSupported: true, content: parsed.failures?.[0]?.message || parsed.reason };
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
    await navigation.navigateToModeAndTool(navigation.toolToMode('QueryExplorer'), 'QueryExplorer', { userInitiated: true });
    const { saveLogiAccessPreset } = await import('./lib/logi/logiAccessSettings.js');
    await saveLogiAccessPreset({ orgId, preset: 'sandbox' });
    const { getLogiSurface } = await import('../shared/logi/logiSurfaces.js');
    const { buildLogiChatContext } = await import('./ui/logiSurfaceRuntime.js');
    const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
    await openLogiAdvisor(buildLogiChatContext(getLogiSurface('logi.query-explorer'), '', {}));
  }, { orgId, classId, jobId });

  const send = async (content, count) => {
    await page.locator('#logiAdvisorInput').fill(content);
    await page.locator('#logiAdvisorSend').click();
    await expect.poll(() => page.evaluate(() => window.testResults.length)).toBe(count);
    await expect(page.locator('#logiAdvisorStop')).toBeHidden();
  };
  await send('¿Logi, puedes lanzar los tests de InvoiceServiceTest.createsInvoice?', 1);
  await expect(page.locator('#typeSelect')).toHaveValue('ApexTests');
  await expect(page.locator('#logiAdvisorMessages')).toContainText('Expected one invoice');
  await expect(page.locator('#logiAdvisorMessages')).not.toContainText('Please run the tests yourself.');
  expect(await page.evaluate(() => window.testRuns)).toEqual([{
    orgId,
    body: { testLevel: 'RunSpecifiedTests', tests: [{ classId, className: 'InvoiceServiceTest', testMethods: ['createsInvoice'] }], skipCodeCoverage: expect.any(Boolean) }
  }]);

  await send('Run the selected tests', 2);
  expect(await page.evaluate(() => window.testResults[1])).toMatchObject({ ok: false, reason: 'NO_TESTS_SELECTED' });
  await send('Run tests for InvoiceServiceTest.missingMethod', 3);
  expect(await page.evaluate(() => window.testResults[2])).toMatchObject({ ok: false, reason: 'TEST_METHOD_NOT_FOUND' });
  await send('Run all local Apex tests', 4);
  expect(await page.evaluate(() => window.testRuns[1])).toMatchObject({ orgId, body: { testLevel: 'RunLocalTests' } });
  await page.evaluate((id) => chrome.storage.local.set({ sfocOrgReadOnlyById: { [id]: true } }), orgId);
  await send('Run all local Apex tests', 5);
  expect(await page.evaluate(() => window.testResults[4])).toMatchObject({ ok: false, reason: 'ORG_READ_ONLY' });
  expect(await page.evaluate(() => window.testRuns)).toHaveLength(2);
  await page.close();
});
