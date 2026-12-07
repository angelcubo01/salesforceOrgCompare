import { expect, setLocalStorage, test } from './extension.fixture.js';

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
