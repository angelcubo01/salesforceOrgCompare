import { expect, setLocalStorage, test } from './extension.fixture.js';

test('asks the administrator to revoke Logi access after confirmation', async ({ extensionContext, extensionId, extensionWorker }) => {
  const page = await extensionContext.newPage();
  const installId = '647c9c4a-746f-404b-825e-c96c9096d08f';
  await setLocalStorage(extensionWorker, {
    sfoc_telemetry_install_id: installId,
    sfocLogiAccessRequestedInstallId: installId,
    testLogiAccessGranted: true
  });
  await page.addInitScript(() => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    window.testRevokeRequests = [];
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message?.type === 'aiAdvisor:bootstrap') return { ok: true };
      if (message?.type === 'logi:getSettings' || message?.type === 'aiAdvisor:checkUsageLimits') return { ok: true };
      if (message?.type === 'aiAdvisor:getConfig') {
        const { testLogiAccessGranted } = await chrome.storage.local.get('testLogiAccessGranted');
        if (testLogiAccessGranted === 'telemetryRequired') return { ok: false, reason: 'TELEMETRY_REQUIRED' };
        return testLogiAccessGranted
          ? { ok: true, config: { enabled: true, showLogiSettings: true } }
          : { ok: false, reason: 'LOGI_NOT_ENTITLED' };
      }
      if (message?.type === 'logi:requestRevokeAccess') {
        window.testRevokeRequests.push(message);
        const { sfoc_telemetry_install_id: installId } = await chrome.storage.local.get('sfoc_telemetry_install_id');
        return window.testRevokeRequests.length === 1 ? { ok: false } : { ok: true, installId, expiresAt: Date.now() + 60_000 };
      }
      return original(message, ...rest);
    };
  });

  await page.goto(`chrome-extension://${extensionId}/popup/settings.html`);
  await page.locator('#settingsLang').selectOption('es');
  await page.locator('#settingsUiTheme').selectOption('light');
  await page.locator('#settingsTabLogi').click();
  const label = 'Solicitar baja de Logi';
  const revoke = page.locator('#settingsLogiRevokeAccess');
  const clearHistory = page.locator('#settingsLogiClearHistory');
  const language = page.locator('#settingsLogiLanguage');
  const saveLanguage = page.locator('#settingsLogiSave');
  await expect(revoke).toHaveText(label);
  await expect(revoke).toHaveCSS('color', 'rgb(185, 28, 28)');
  const languageBox = await language.boundingBox();
  const saveBox = await saveLanguage.boundingBox();
  expect(saveBox.x).toBeGreaterThan(languageBox.x + languageBox.width);
  expect(Math.abs(saveBox.y - languageBox.y)).toBeLessThan(3);
  const clearBox = await clearHistory.boundingBox();
  const revokeBox = await revoke.boundingBox();
  expect(revokeBox.x).toBeGreaterThan(clearBox.x + clearBox.width);
  expect(revokeBox.y).toBe(clearBox.y);

  await language.focus();
  await page.keyboard.press('Tab');
  await expect(saveLanguage).toBeFocused();
  await clearHistory.focus();
  await page.keyboard.press('Tab');
  await expect(revoke).toBeFocused();
  await revoke.press('Enter');
  const dialog = page.getByRole('alertdialog', { name: label });
  await expect(dialog).toContainText('cuando apruebe la baja');
  await dialog.getByRole('button', { name: 'Cancelar' }).press('Enter');
  await expect(revoke).toBeFocused();
  expect(await page.evaluate(() => window.testRevokeRequests)).toEqual([]);

  await revoke.click();
  const confirm = dialog.getByRole('button', { name: label });
  await confirm.click();
  await expect(dialog.getByRole('alert')).toContainText('No pudimos enviar');
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#settingsLogiRevokeStatus')).toBeFocused();
  await expect(page.locator('#settingsLogiRevokeStatus')).toContainText('Pendiente de aprobación');
  await expect(revoke).toBeDisabled();
  expect(await page.evaluate(() => window.testRevokeRequests)).toEqual([
    { type: 'logi:requestRevokeAccess' },
    { type: 'logi:requestRevokeAccess' }
  ]);
  await page.reload();
  await page.locator('#settingsUiTheme').selectOption('dark');
  await page.locator('#settingsTabLogi').click();
  await expect(revoke).toBeDisabled();
  await expect(revoke).toHaveCSS('color', 'rgb(252, 165, 165)');
  expect((await revoke.boundingBox()).y).toBe((await clearHistory.boundingBox()).y);

  const desktopViewport = page.viewportSize();
  await page.setViewportSize({ width: 320, height: desktopViewport.height });
  const narrowClearBox = await clearHistory.boundingBox();
  const narrowRevokeBox = await revoke.boundingBox();
  expect(narrowRevokeBox.y).toBeGreaterThan(narrowClearBox.y);
  expect(narrowRevokeBox.x + narrowRevokeBox.width).toBeLessThanOrEqual(320);
  await page.setViewportSize(desktopViewport);

  await setLocalStorage(extensionWorker, { testLogiAccessGranted: 'telemetryRequired' });
  await page.reload();
  await expect(page.locator('#settingsLogiRevokeGeneral').getByRole('button', { name: label })).toBeVisible();
  await expect(page.locator('#settingsTabLogi')).toBeHidden();

  await setLocalStorage(extensionWorker, { testLogiAccessGranted: false });
  await page.reload();
  await expect(page.locator('#settingsTabLogi')).toBeHidden();
  await expect(page.locator('#settingsLogiAccessRequest').getByRole('button', { name: 'Pedir acceso' })).toBeEnabled();
  await page.close();
});

test('requests Logi access from General settings using the stored installation ID', async ({ extensionContext, extensionId, extensionWorker }) => {
  const page = await extensionContext.newPage();
  const requests = [];
  await page.addInitScript(() => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message?.type === 'aiAdvisor:bootstrap') return { ok: true };
      if (message?.type === 'aiAdvisor:getConfig') {
        const { testLogiAccessGranted } = await chrome.storage.local.get('testLogiAccessGranted');
        return testLogiAccessGranted === true
          ? { ok: true, config: { enabled: true, showLogiSettings: true } }
          : { ok: false, reason: 'LOGI_NOT_ENTITLED' };
      }
      return original(message, ...rest);
    };
  });
  await page.route('https://sfoc-logi-proxy.angelpicadocuadrado.workers.dev/v1/access-request', async (route) => {
    const request = route.request();
    requests.push({ method: request.method(), body: request.postDataJSON() });
    await route.fulfill({ status: requests.length === 1 ? 503 : 200, json: { ok: requests.length > 1 } });
  });

  await page.goto(`chrome-extension://${extensionId}/popup/settings.html`);
  await page.locator('#settingsLang').selectOption('es');
  const card = page.locator('#settingsLogiAccessRequest');
  await expect(card).toBeVisible();
  const installId = await page.evaluate(async () => {
    const { sfoc_telemetry_install_id: id } = await chrome.storage.local.get('sfoc_telemetry_install_id');
    return id;
  });
  expect(installId).toMatch(/^[a-f0-9-]{36}$/i);
  const openButton = card.getByRole('button', { name: 'Pedir acceso' });
  await openButton.click();
  const dialog = page.getByRole('dialog', { name: 'Pide acceso a Logi' });
  const name = dialog.getByLabel('Nombre', { exact: true });
  const email = dialog.getByLabel('Correo electrónico');
  await expect(name).toBeFocused();
  await expect(dialog.locator('input')).toHaveCount(2);
  await expect(dialog).not.toContainText(installId);
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(openButton).toBeFocused();
  expect(requests).toHaveLength(0);

  await openButton.click();
  await name.fill('  Test User  ');
  await email.fill('invalid-email');
  await dialog.getByRole('button', { name: 'Enviar solicitud' }).click();
  await expect(email).toBeFocused();
  expect(requests).toHaveLength(0);
  await email.fill('test@example.com');
  await dialog.getByRole('button', { name: 'Enviar solicitud' }).click();
  await expect(dialog.getByRole('alert')).toContainText('No pudimos enviar tu solicitud');
  await expect(name).toHaveValue('Test User');
  await email.press('Enter');

  await expect(dialog).toBeHidden();
  await expect(card.getByRole('button', { name: 'Solicitud enviada' })).toBeDisabled();
  await expect(card.getByRole('status')).toContainText('Te avisaremos por correo');
  const expected = { method: 'POST', body: { name: 'Test User', email: 'test@example.com', installId } };
  expect(requests).toEqual([expected, expected]);

  await page.reload();
  await expect(card.getByRole('button', { name: 'Solicitud enviada' })).toBeDisabled();
  await setLocalStorage(extensionWorker, { testLogiAccessGranted: true });
  await page.reload();
  await expect(page.locator('#settingsTabLogi')).toBeVisible();
  await expect(card).toBeHidden();
  expect(requests).toHaveLength(2);
  await page.close();
});
