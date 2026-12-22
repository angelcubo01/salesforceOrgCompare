import AxeBuilder from '@axe-core/playwright';
import { expect, setLocalStorage, test } from './extension.fixture.js';

async function openWelcome({ extensionContext, extensionId, extensionWorker }, theme) {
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
  await page.setViewportSize({ width: 560, height: 480 });
  await page.goto(`chrome-extension://${extensionId}/popup/popup.html`);
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-ui-theme', theme);
  return page;
}

test('welcome title defaults to English and follows the selected language', async ({ extensionContext, extensionId, extensionWorker }) => {
  await extensionWorker.evaluate(async () => {
    await chrome.storage.local.remove('soc_language');
    await chrome.storage.local.set({ sfocOnboardingSeen: { firstInstallWelcomeDismissed: false } });
  });
  const page = await extensionContext.newPage();
  try {
    await page.goto(`chrome-extension://${extensionId}/popup/popup.html`);
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const title = dialog.locator('#popupWelcomeTitle');
    await expect(title).toHaveText('Choose your language');
    await dialog.locator('[data-language="es"]').click();
    await expect(title).toHaveText('Elige tu idioma');
    await dialog.locator('[data-language="fr"]').click();
    await expect(title).toHaveText('Choisissez votre langue');
    await dialog.locator('[data-language="en"]').click();
    await expect(title).toHaveText('Choose your language');
  } finally {
    await page.close();
  }
});

for (const [theme, language, code] of [['dark', 'English', 'en'], ['light', 'Español', 'es']]) {
  test(`language selection works in ${theme} theme`, async ({ extensionContext, extensionId, extensionWorker }) => {
    const page = await openWelcome({ extensionContext, extensionId, extensionWorker }, theme);
    try {
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('heading')).toBeFocused();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(560);
      const panel = await dialog.boundingBox();
      expect(panel.width).toBeGreaterThanOrEqual(380);
      expect(Math.abs(panel.x + panel.width / 2 - 280)).toBeLessThanOrEqual(2);
      const results = await new AxeBuilder({ page }).include('#popupWelcomeModal')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(results.violations).toEqual([]);
      await page.keyboard.press('Tab');
      await expect(dialog.getByRole('button', { name: 'Español' })).toBeFocused();
      if (code === 'en') await page.keyboard.press('Tab');
      await expect(dialog.getByRole('button', { name: language })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('button', { name: language })).toHaveAttribute('aria-pressed', 'true');
      const newTheme = theme === 'dark' ? 'light' : 'dark';
      await dialog.locator(`[data-theme="${newTheme}"]`).click();
      await expect(page.locator('html')).toHaveAttribute('data-ui-theme', newTheme);
      await expect(dialog.locator(`[data-theme="${newTheme}"]`)).toHaveAttribute('aria-pressed', 'true');
      await dialog.locator('#popupWelcomeContinue').click();
      await expect(dialog).toBeHidden();
      await expect.poll(() => extensionWorker.evaluate(async () => (
        await chrome.storage.local.get('soc_language')
      ).soc_language)).toBe(code);
      await expect.poll(() => extensionWorker.evaluate(async () => (
        await chrome.storage.local.get('soc_extension_config')
      ).soc_extension_config.uiTheme)).toBe(newTheme);
      await page.reload();
      await expect(page.locator('#popupWelcomeModal')).toBeHidden();
      await expect(page.locator('html')).toHaveAttribute('lang', code);
      await expect(page.locator('html')).toHaveAttribute('data-ui-theme', newTheme);
    } finally {
      await page.close();
    }
  });
}
