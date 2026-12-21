import { expect, openExtensionPage, test, waitForCodeBoot } from './extension.fixture.js';

/**
 * Anonymous Apex: «Ver log» y «Descargar log» pertenecen al resultado de la última ejecución.
 * Al cerrar el resultado con la X deben desaparecer con él (y el log en memoria se descarta).
 * La ejecución en la org se simula: no hay org real.
 */
test('closing the result also removes the Open log and Download log buttons', async ({ extensionContext, extensionId, extensionWorker }) => {
  await extensionWorker.evaluate(async () => chrome.storage.local.set({
    sfocUiMode: 'v2', soc_language: 'en',
    sfocOnboardingSeen: { tools: { AnonymousApex: true }, helpOpened: true, telemetryNoticeDismissed: true, firstInstallWelcomeDismissed: true }
  }));
  await extensionWorker.evaluate(async () => chrome.storage.sync.set({
    savedOrgs: { 'org-anon-close': { id: 'org-anon-close', label: 'Sandbox', instanceUrl: 'https://test.example.my.salesforce.com', apiVersion: '63.0', isSandbox: true } },
    savedOrderOrgs: ['org-anon-close'], savedOrgOrder: ['org-anon-close']
  }));
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html?nav=development&op=AnonymousApex&left=org-anon-close');
  await waitForCodeBoot(page);
  await page.evaluate(async () => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    window.executeCalls = 0;
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message?.type === 'anonymousApex:execute') {
        window.executeCalls += 1;
        return { ok: true, logId: '07L000000000001AAA', result: { compiled: true, success: true, logs: '65.0 APEX_CODE,DEBUG\nEXECUTION_STARTED' } };
      }
      return original(message, ...rest);
    };
    const navigation = await import('./ui/appModeNav.js');
    await navigation.navigateToModeAndTool('development', 'AnonymousApex', { userInitiated: true });
  });
  await expect(page.locator('#anonymousApexPanel')).toBeVisible();

  const open = page.locator('#anonymousApexOpenLogBtn');
  const download = page.locator('#anonymousApexDownloadLogBtn');
  // Antes de ejecutar nada no hay log que abrir.
  await expect(open).toBeHidden();
  await expect(download).toBeHidden();

  // El workbench dispara el Run original (oculto en V2) desde su acción de cabecera.
  await page.evaluate(() => document.getElementById('anonymousApexRunBtn').click());
  // Un sandbox puede pedir confirmación antes de ejecutar.
  const confirm = page.locator('.sfoc-modal-actions button').last();
  if (await confirm.isVisible({ timeout: 2000 }).catch(() => false)) await confirm.click();
  await expect.poll(() => page.evaluate(() => window.executeCalls)).toBe(1);

  await expect(page.locator('#anonymousApexExecStatus')).toContainText('success', { ignoreCase: true });
  await expect(open).toBeVisible();
  await expect(open).toBeEnabled();
  await expect(download).toBeVisible();

  await page.locator('#anonymousApexCloseOutputBtn').click();
  await expect(open).toBeHidden();
  await expect(download).toBeHidden();
  await expect(page.locator('#anonymousApexExecStatus')).toHaveText('');

  // Con el resultado cerrado no queda log abrible: ni botón, ni log en memoria.
  const hasLog = await page.evaluate(async () => (await import('./ui/anonymousApexPanel.js')).getAnonymousApexLogiState().hasLog ?? null);
  expect(hasLog === null || hasLog === false).toBe(true);

  // Una nueva ejecución los vuelve a mostrar.
  // El workbench dispara el Run original (oculto en V2) desde su acción de cabecera.
  await page.evaluate(() => document.getElementById('anonymousApexRunBtn').click());
  if (await confirm.isVisible({ timeout: 2000 }).catch(() => false)) await confirm.click();
  await expect.poll(() => page.evaluate(() => window.executeCalls)).toBe(2);
  await expect(open).toBeVisible();
  await expect(download).toBeVisible();
});
