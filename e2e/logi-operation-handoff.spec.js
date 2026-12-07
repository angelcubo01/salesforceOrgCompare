import { expect, openExtensionPage, test } from './extension.fixture.js';

test('a test requested in a standalone viewer continues in the Apex Tests panel', async ({ extensionContext, extensionId }) => {
  test.setTimeout(120_000);
  const orgId = 'handoff-test-org';
  const classId = '01p000000000001AAA';
  const jobId = '707000000000001AAA';
  await extensionContext.addInitScript(({ classId, jobId }) => {
    if (!chrome.runtime?.sendMessage) return;
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.connect = () => { throw new Error('test fallback'); };
    chrome.runtime.sendMessage = async (message, ...rest) => {
      switch (message?.type) {
        case 'aiAdvisor:getConfig': return { ok: true, config: { enabled: true, operational: true, showButton: true } };
        case 'aiAdvisor:getSessionIteration': return { ok: true, iteration: 0 };
        case 'aiAdvisor:checkUsageLimits': return { ok: true };
        case 'aiAdvisor:chatTitle': return { ok: false };
        case 'apexTests:listClasses': return { ok: true, classes: [{ id: classId, name: 'CBK_Log_Test' }] };
        case 'apexTests:run':
          await chrome.storage.local.set({ handoffRun: { orgId: message.orgId, body: message.runBody } });
          return { ok: true, result: { id: jobId } };
        case 'apexTests:pollRuns': return { ok: true, runs: [{ job: { Id: jobId, Status: 'Completed', NumberOfErrors: 0 }, outcomeCounts: {} }] };
        case 'apexTests:getRunFailures': return { ok: true, failures: [] };
        case 'aiAdvisor:chat': {
          const index = message.messages.findLastIndex((item) => item.role === 'user');
          const evidence = message.messages.slice(index + 1).find((item) => item.role === 'tool');
          return { ok: true, toolsSupported: true, localToolCalls: [], content: evidence ? 'Test completed.' : 'Please run the test.' };
        }
        default: return original(message, ...rest);
      }
    };
  }, { classId, jobId });
  const setup = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  await setup.evaluate(async (id) => {
    await chrome.storage.local.set({ sfocUiMode: 'v2', sfocOnboardingSeen: { tools: { ApexTests: true }, helpOpened: true, telemetryNoticeDismissed: true, firstInstallWelcomeDismissed: true } });
    await chrome.storage.sync.set({ savedOrgs: { [id]: { id, label: 'Sandbox', instanceUrl: 'https://test.example.my.salesforce.com', apiVersion: '63.0', isSandbox: true } }, savedOrderOrgs: [id], savedOrgOrder: [id] });
    const { saveLogiAccessPreset } = await import('./lib/logi/logiAccessSettings.js');
    await saveLogiAccessPreset({ orgId: id, preset: 'sandbox' });
  }, orgId);
  const viewer = await openExtensionPage(extensionContext, extensionId, 'code/apex-log-viewer.html');
  await viewer.evaluate(async (id) => {
    const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
    await openLogiAdvisor({ surface: { id: 'logi.apex-log-viewer', toolId: 'ApexLogViewer', actionIds: [], getContext: () => ({}) }, payload: { orgId: id, surfaceId: 'logi.apex-log-viewer', logId: 'test-log' }, getParsed: () => ({}), getRawContent: () => '' });
  }, orgId);
  await viewer.locator('#logiAdvisorInput').fill('ejecuta el CBK_Log_Test');
  const opened = extensionContext.waitForEvent('page');
  await viewer.locator('#logiAdvisorSend').click();
  const workbench = await opened;
  await expect.poll(() => setup.evaluate(async () => (await chrome.storage.local.get('handoffRun')).handoffRun), { timeout: 45_000 }).toMatchObject({ orgId, body: { testLevel: 'RunSpecifiedTests', tests: [{ classId, className: 'CBK_Log_Test' }] } });
  await expect(workbench.locator('#typeSelect')).toHaveValue('ApexTests');
  await expect(workbench.locator('#logiAdvisorMessages')).toContainText('Test completed.');
});
