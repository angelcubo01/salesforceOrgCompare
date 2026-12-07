import { expect, openExtensionPage, test, waitForCodeBoot } from './extension.fixture.js';

test('opens the requested class and listed log and creates a trace from the shared chat', async ({ extensionContext, extensionId }) => {
  test.setTimeout(120_000);
  const orgId = 'logi-viewers-org';
  const sourceId = '01p000000000001AAA';
  const logId = '07L000000000001AAA';
  const userId = '005000000000001AAA';
  const levelId = '7dl000000000001AAA';
  const traceId = '7tf000000000001AAA';
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  await page.evaluate(async (id) => {
    await chrome.storage.local.set({
      sfocUiMode: 'v2',
      sfocOnboardingSeen: { tools: { DebugLogBrowser: true }, helpOpened: true, telemetryNoticeDismissed: true, firstInstallWelcomeDismissed: true }
    });
    await chrome.storage.sync.set({
      savedOrgs: { [id]: { id, label: 'Logi viewers sandbox', instanceUrl: 'https://test.example.my.salesforce.com', apiVersion: '63.0', isSandbox: true } },
      savedOrderOrgs: [id], savedOrgOrder: [id]
    });
  }, orgId);
  await page.goto(`chrome-extension://${extensionId}/code/code.html?op=DebugLogBrowser&left=${orgId}`, { waitUntil: 'domcontentloaded' });
  await waitForCodeBoot(page);
  await page.evaluate(async ({ orgId, sourceId, logId, userId, levelId, traceId }) => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.connect = () => { throw new Error('test fallback'); };
    window.viewerResults = [];
    window.traceRequests = [];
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
        case 'apexSource:get':
          return { ok: true, source: { id: sourceId, name: 'InvoiceService', type: 'ApexClass', body: 'public class InvoiceService {}' } };
        case 'salesforce:serverTime':
          return { ok: true, serverNowMs: Date.now() };
        case 'debugLogs:list':
          return { ok: true, logs: [{ Id: logId, StartTime: new Date().toISOString(), LogUser: { Name: 'Ada Tester' }, LogUserId: userId, Operation: 'Apex', Status: 'Success', LogLength: 100 }] };
        case 'debugLogs:resolveUsers':
          return { ok: true, users: { [userId]: 'Ada Tester' } };
        case 'debugLogs:enrichRows':
          return { ok: true, items: [] };
        case 'debugLogs:getBody':
          return { ok: true, body: '60.0 APEX_CODE,DEBUG\n12:00:00.0 (123)|EXECUTION_STARTED\n12:00:00.0 (456)|EXECUTION_FINISHED' };
        case 'debugLogs:searchUsers':
          return { ok: true, items: [{ id: userId, name: 'Ada Tester', username: 'ada@example.test' }] };
        case 'debugLogs:listDebugLevels':
          return { ok: true, levels: [{ id: levelId, developerName: 'Detailed', label: 'Detailed' }] };
        case 'debugLogs:createTrace':
          window.traceRequests.push(message);
          return { ok: true, traceFlagId: traceId };
        case 'aiAdvisor:chat': {
          const index = message.messages.findLastIndex((item) => item.role === 'user');
          const result = message.messages.slice(index + 1).find((item) => item.role === 'tool');
          if (result) {
            const evidence = JSON.parse(result.content);
            window.viewerResults.push(evidence);
            return { ok: true, toolsSupported: true, localToolCalls: [], content: evidence.ok ? 'Action completed.' : evidence.reason };
          }
          const user = message.messages[index].content;
          const trace = user.includes('trace');
          const args = trace ? { operation_id: 'create_trace', target: 'Ada Tester' }
            : user.includes('InvoiceService') ? { kind: 'apex_class', target: 'InvoiceService' }
              : { kind: 'debug_log', target: logId };
          return { ok: true, toolsSupported: true, localToolCalls: [{
            id: 'action', type: 'function', function: { name: trace ? 'run_product_operation' : 'open_logi_view', arguments: JSON.stringify(args) }
          }] };
        }
        default:
          return original(message, ...rest);
      }
    };
    const navigation = await import('./ui/appModeNav.js');
    await navigation.navigateToModeAndTool(navigation.toolToMode('DebugLogBrowser'), 'DebugLogBrowser', { userInitiated: true });
    const { saveLogiAccessPreset } = await import('./lib/logi/logiAccessSettings.js');
    await saveLogiAccessPreset({ orgId, preset: 'sandbox' });
    const { setLogiGateTransportForTests } = await import('../shared/logi/logiGate.js');
    setLogiGateTransportForTests(async () => ({ ok: true, config: { enabled: true, operational: true, showButton: true } }));
    const { getLogiSurface } = await import('../shared/logi/logiSurfaces.js');
    const { buildLogiChatContext } = await import('./ui/logiSurfaceRuntime.js');
    const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
    const surface = getLogiSurface('logi.debug-log');
    await openLogiAdvisor(buildLogiChatContext(surface, '', {}));
    const { refreshDebugLogBrowserPanel } = await import('./ui/debugLogBrowserPanel.js');
    await refreshDebugLogBrowserPanel();
  }, { orgId, sourceId, logId, userId, levelId, traceId });

  const send = async (text) => {
    await page.locator('#logiAdvisorInput').fill(text);
    await page.locator('#logiAdvisorSend').click();
  };
  const sourceOpened = extensionContext.waitForEvent('page', { timeout: 15_000 });
  await send('Open class InvoiceService');
  const source = await sourceOpened;
  await source.waitForURL(/apex-source-viewer\.html\?/);
  await expect(source.locator('#apexSrcViewerTitle')).toHaveText('InvoiceService.cls');
  await expect.poll(() => page.evaluate(() => window.viewerResults[0])).toMatchObject({ ok: true, opened: true, name: 'InvoiceService' });
  await expect(page.locator('#logiAdvisorStop')).toBeHidden();
  await source.close();

  const logOpened = extensionContext.waitForEvent('page', { timeout: 15_000 });
  await send(`Open debug log ${logId}`);
  const log = await logOpened;
  await log.waitForURL(/apex-log-viewer\.html\?/);
  await expect.poll(() => page.evaluate(() => window.viewerResults[1])).toMatchObject({ ok: true, opened: true, logId });
  await expect(page.locator('#logiAdvisorStop')).toBeHidden();
  await log.close();

  await send('Create a trace for Ada Tester for 15 minutes using Detailed');
  await expect.poll(() => page.evaluate(() => window.viewerResults.length)).toBe(3);
  const traceResult = await page.evaluate(() => window.viewerResults[2]);
  expect(traceResult, JSON.stringify(traceResult)).toMatchObject({ ok: true, traceId });
  const [trace] = await page.evaluate(() => window.traceRequests);
  expect(trace).toMatchObject({ orgId, userId, debugLevelId: levelId });
  expect(Date.parse(trace.expirationIso) - Date.parse(trace.startIso)).toBe(15 * 60_000);
  await page.close();
});
