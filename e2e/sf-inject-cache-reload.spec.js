import { expect, openExtensionPage, setLocalStorage, test } from './extension.fixture.js';

const orgId = '00D000000000001';
const origin = 'https://cache-reload-fixture.lightning.force.com';
const salesforcePage = `${origin}/lightning/setup/DeployStatus/home`;

test('enables cache reload in Settings and runs it from the Lightning header', async ({
  extensionContext: context, extensionId, extensionWorker: worker
}) => {
  await setLocalStorage(worker, {
    soc_language: 'es',
    sfoc_sf_inject: {
      enabled: true,
      integrations: { quickLinks: true },
      quickLinks: { [orgId]: [{ id: 'setup', label: 'Setup', url: '/lightning/setup/SetupOneHome/home' }] }
    }
  });
  await worker.evaluate(async ({ orgId, origin }) => {
    await chrome.storage.sync.set({ savedOrgs: { [orgId]: { id: orgId, instanceUrl: origin } } });
    const contains = chrome.permissions.contains;
    const browsingData = Object.getOwnPropertyDescriptor(chrome, 'browsingData');
    globalThis.cacheReloadTest = {
      calls: [],
      restore() {
        chrome.permissions.contains = contains;
        if (browsingData) Object.defineProperty(chrome, 'browsingData', browsingData);
        else delete chrome.browsingData;
      }
    };
    chrome.permissions.contains = (request) => request.permissions?.includes('browsingData')
      ? Promise.resolve(true)
      : contains(request);
    Object.defineProperty(chrome, 'browsingData', {
      configurable: true,
      value: { remove: async (...args) => globalThis.cacheReloadTest.calls.push(args) }
    });
  }, { orgId, origin });

  try {
    const settings = await openExtensionPage(context, extensionId, 'popup/settings.html');
    await settings.locator('#settingsTabSalesforceIntegration').click();
    await expect(settings.locator('#settingsSfInject_quickLinks')).toBeChecked();
    const toggle = settings.getByRole('checkbox', { name: 'Borrar caché y recargar' });
    await expect(toggle).not.toBeChecked();
    await settings.evaluate(() => {
      window.cachePermissionRequests = [];
      chrome.permissions.request = async (request) => window.cachePermissionRequests.push(request) === 2;
    });
    await toggle.click();
    await expect(settings.locator('#settingsSfInjectStatus')).toContainText('Activa el permiso de Chrome');
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    await expect(settings.locator('#settingsSfInjectStatus')).toContainText('guardada');
    await expect(toggle).toBeChecked();
    expect(await settings.evaluate(() => window.cachePermissionRequests)).toEqual([
      { permissions: ['browsingData'] }, { permissions: ['browsingData'] }
    ]);

    const page = await context.newPage();
    await page.emulateMedia({ colorScheme: 'light' });
    await page.route(salesforcePage, (route) => route.fulfill({ contentType: 'text/html', body: `<!doctype html>
      <style>
        ul { display: flex; list-style: none; }
        @media (prefers-color-scheme: dark) { body { background: #101b2c; } }
      </style>
      <ul class="slds-global-actions"><li class="slds-global-actions__item"><button>Native action</button></li></ul>` }));
    await page.goto(salesforcePage);
    const button = page.getByRole('button', { name: 'Borrar caché y recargar' });
    const reloadItem = page.locator('[data-sfoc-inject="clearCacheAndReload"]');
    await expect(page.locator('[data-sfoc-inject="quickLinks"] + li').getByRole('button', { name: 'Borrar caché y recargar' })).toBeVisible();
    await expect(button).toHaveAttribute('title', 'Borrar caché y recargar');
    await button.focus();
    await expect(button).toBeFocused();
    await Promise.all([page.waitForNavigation(), page.keyboard.press('Enter')]);
    await expect(button).toBeVisible();
    expect(await worker.evaluate(() => globalThis.cacheReloadTest.calls)).toEqual([
      [{ origins: [origin] }, { cache: true }]
    ]);

    await settings.locator('#settingsSfInject_quickLinks').uncheck();
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(16, 27, 44)');
    await expect(page.locator('.slds-global-actions > li:first-child')).toHaveAttribute('data-sfoc-inject', 'clearCacheAndReload');
    await expect(reloadItem).toBeVisible();
    await expect(button).toHaveCSS('color', 'rgb(243, 246, 251)');
    await page.keyboard.press('Tab');
    await expect(button).toBeFocused();
    await expect(button).toHaveCSS('outline-style', 'solid');

    await toggle.uncheck();
    await expect(button).toHaveCount(0);
  } finally {
    await worker.evaluate(async () => {
      globalThis.cacheReloadTest?.restore();
      delete globalThis.cacheReloadTest;
      await chrome.storage.local.remove(['sfoc_sf_inject', 'soc_language']);
      await chrome.storage.sync.remove('savedOrgs');
    });
  }
});
