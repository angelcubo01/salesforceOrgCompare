import AxeBuilder from '@axe-core/playwright';
import { expect, setLocalStorage, test } from './extension.fixture.js';

const exampleOrg = {
  id: '00D000000000001AAA',
  label: 'UAT',
  displayName: 'Acme UAT',
  instanceUrl: 'https://acme--uat.sandbox.my.salesforce.com',
  cookieDomain: 'acme--uat.sandbox.my.salesforce.com',
  apiVersion: '65.0',
  isSandbox: true
};

async function openWelcome({ extensionContext, extensionId, extensionWorker }, { org, theme, viewport }) {
  await expect.poll(() => extensionWorker.evaluate(async () => (
    await chrome.storage.local.get('soc_extension_config')
  ).soc_extension_config?.uiTheme)).toMatch(/^(dark|light)$/);
  const current = await extensionWorker.evaluate(async () => (
    await chrome.storage.local.get('soc_extension_config')
  ).soc_extension_config);
  await setLocalStorage(extensionWorker, {
    soc_language: 'es',
    soc_extension_config: { ...current, uiTheme: theme, telemetryEnabled: false },
    sfocOnboardingSeen: { firstInstallWelcomeDismissed: false }
  });
  const page = await extensionContext.newPage();
  await page.setViewportSize(viewport);
  await page.addInitScript((detectedOrg) => {
    const sendMessage = chrome.runtime.sendMessage.bind(chrome.runtime);
    let attempts = 0;
    chrome.runtime.sendMessage = (message) => {
      if (message.type === 'discoverActiveOrg') {
        return Promise.resolve(detectedOrg ? { ok: true, org: detectedOrg } : { ok: false });
      }
      if (message.type === 'addOrg' && attempts++ === 0) {
        return Promise.resolve({ ok: false });
      }
      return sendMessage(message);
    };
  }, org);
  await page.goto(`chrome-extension://${extensionId}/popup/popup.html`);
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-ui-theme', theme);
  return page;
}

test('la bienvenida se adapta a una ventana compacta, permite cambiar de idioma y abre Salesforce', async ({
  extensionContext, extensionId, extensionWorker
}) => {
  await extensionContext.route(/https:\/\/(?:login|test)\.salesforce\.com\//, (route) => route.fulfill({ body: 'Salesforce' }));
  const page = await openWelcome({ extensionContext, extensionId, extensionWorker }, {
    theme: 'dark', viewport: { width: 320, height: 280 }
  });
  try {
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { level: 2 })).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    const language = dialog.getByRole('combobox');
    await language.selectOption('en');
    await expect(dialog.getByRole('heading', { level: 2 })).toHaveText('Your first Salesforce org');
    const login = dialog.getByRole('button', { name: 'Open Salesforce' });
    await login.scrollIntoViewIfNeeded();
    const opened = extensionContext.waitForEvent('page');
    await login.click();
    await (await opened).waitForURL('https://login.salesforce.com/');
    expect(await extensionWorker.evaluate(async () => (
      await chrome.storage.local.get('sfocOnboardingSeen')
    ).sfocOnboardingSeen.firstInstallWelcomeDismissed)).toBe(false);
    await page.bringToFront();
    await login.focus();
    await page.keyboard.press('Tab');
    await expect(language).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.locator('#openCodeBtn')).toBeFocused();
  } finally {
    await page.close();
  }
});

test('la bienvenida guarda la org detectada, permite reintentar y confirma el resultado', async ({
  extensionContext, extensionId, extensionWorker
}) => {
  const page = await openWelcome({ extensionContext, extensionId, extensionWorker }, {
    org: exampleOrg,
    theme: 'light',
    viewport: { width: 640, height: 470 }
  });
  try {
    const dialog = page.getByRole('dialog');
    const save = dialog.getByRole('button', { name: 'Guardar entorno' });
    await expect(dialog.getByRole('status')).toContainText('Acme UAT');
    const results = await new AxeBuilder({ page })
      .include('#popupWelcomeModal')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(results.violations).toEqual([]);
    await save.click();
    await expect(dialog.getByRole('alert')).toContainText('Vuelve a intentarlo');
    await save.click();
    await expect(dialog.getByRole('status')).toContainText('Entorno guardado');
    await dialog.getByRole('button', { name: 'Ver mis entornos' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('#savedList')).toContainText('UAT');
    await page.reload();
    await expect(page.locator('#savedList')).toContainText('UAT');
    await expect(dialog).toBeHidden();
  } finally {
    await page.close();
  }
});
