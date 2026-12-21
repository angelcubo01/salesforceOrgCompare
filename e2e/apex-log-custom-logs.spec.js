import { expect, setLocalStorage, test } from './extension.fixture.js';

/**
 * Logs personalizados: Ajustes guarda varios objetos (cada uno con sus campos) y el visor de
 * Apex logs los muestra en Network → Logs personalizados. El background se simula: no hay org real.
 */

const SAMPLE_LOG = `65.0 APEX_CODE,FINEST
10:26:03.0 (14406125)|USER_INFO|[EXTERNAL]|005xx|Test User|GMT+01:00
10:26:03.0 (14450000)|EXECUTION_STARTED
10:26:03.0 (17000000)|USER_DEBUG|[7]|DEBUG|hola
10:26:03.0 (41000000)|EXECUTION_FINISHED`;

const ONBOARDING = {
  soc_language: 'es',
  sfocOnboardingSeen: { tools: { Comparator: true }, helpOpened: true, telemetryNoticeDismissed: true, firstInstallWelcomeDismissed: true }
};

/**
 * loadExtensionSettings() relee y reescribe la config completa; si el service worker lo hace
 * a la vez, puede pisar esta escritura. Reintentamos hasta verla estable (como el spec responsive).
 */
async function setCustomObjects(worker, objects) {
  await worker.evaluate(async (list) => {
    const same = (v) => JSON.stringify(v || []) === JSON.stringify(list);
    let stable = 0;
    for (let attempt = 0; attempt < 20 && stable < 3; attempt += 1) {
      const stored = await chrome.storage.local.get('soc_extension_config');
      if (same(stored.soc_extension_config?.apexLogCustomObjects)) {
        stable += 1;
      } else {
        stable = 0;
        await chrome.storage.local.set({
          soc_extension_config: { ...(stored.soc_extension_config || {}), apexLogCustomObjects: list }
        });
      }
      await new Promise((resolve) => setTimeout(resolve, 75));
    }
  }, objects);
}

async function openViewer(context, extensionId, worker, { mockResponse }) {
  const key = `sfoc_e2e_custom_logs_${Date.now()}`;
  await setLocalStorage(worker, {
    ...ONBOARDING,
    [key]: {
      title: 'CustomLogs test',
      content: SAMPLE_LOG,
      defaultTab: 'network',
      orgId: 'e2e-org',
      logId: '07L000000000001AAA',
      instanceUrl: 'https://example.my.salesforce.com'
    }
  });
  const page = await context.newPage();
  await page.addInitScript((response) => {
    window.__customLogRequests = [];
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message?.type === 'apexViewer:customLogRecords') {
        window.__customLogRequests.push(message);
        return response;
      }
      return original(message, ...rest);
    };
  }, mockResponse);
  await page.goto(`chrome-extension://${extensionId}/code/apex-log-viewer.html?k=${encodeURIComponent(key)}`, {
    waitUntil: 'domcontentloaded'
  });
  await expect(page.locator('#apexLogTab-network')).toBeVisible({ timeout: 30_000 });
  await page.locator('#apexLogTab-network').click();
  await expect(page.locator('#apexLogNetworkSegments')).toBeAttached({ timeout: 30_000 });
  return page;
}

test('settings saves several log objects with their own fields', async ({ extensionContext, extensionId, extensionWorker }) => {
  await setLocalStorage(extensionWorker, ONBOARDING);
  await setCustomObjects(extensionWorker, []);
  const page = await extensionContext.newPage();
  await page.goto(`chrome-extension://${extensionId}/popup/settings.html`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#settingsCustomLogsList')).toHaveAttribute('data-loaded', 'true');

  const add = page.locator('#settingsCustomLogsAdd');
  await add.click();
  await add.click();
  const rows = page.locator('.settings-custom-logs-row');
  await expect(rows).toHaveCount(2);
  await rows.nth(0).locator('[data-role="object"]').fill('Log__c');
  await rows.nth(0).locator('[data-role="fields"]').fill('Log__c.Name, Log__c.StackTrace__c');
  await rows.nth(1).locator('[data-role="object"]').fill('Bad Name');
  await rows.nth(1).locator('[data-role="fields"]').fill('Message__c');

  // Una fila inválida bloquea el guardado entero.
  await page.locator('#settingsCustomLogsSave').click();
  await expect(page.locator('#settingsCustomLogsStatus')).toContainText('Bad Name');
  await expect(rows.nth(1).locator('[data-role="object"]')).toHaveAttribute('aria-invalid', 'true');
  let saved = await extensionWorker.evaluate(async () => (await chrome.storage.local.get('soc_extension_config')).soc_extension_config?.apexLogCustomObjects);
  expect(saved).toEqual([]);

  await rows.nth(1).locator('[data-role="object"]').fill('Nebula_Log__c');
  await page.locator('#settingsCustomLogsSave').click();
  await expect(page.locator('#settingsCustomLogsStatus')).not.toBeEmpty();
  saved = await extensionWorker.evaluate(async () => (await chrome.storage.local.get('soc_extension_config')).soc_extension_config?.apexLogCustomObjects);
  expect(saved).toEqual([
    { objectApiName: 'Log__c', fields: ['Name', 'StackTrace__c'] },
    { objectApiName: 'Nebula_Log__c', fields: ['Message__c'] }
  ]);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('#settingsCustomLogsList')).toHaveAttribute('data-loaded', 'true');
  await expect(page.locator('.settings-custom-logs-row')).toHaveCount(2);
  await expect(page.locator('.settings-custom-logs-row').nth(0).locator('[data-role="fields"]')).toHaveValue('Name, StackTrace__c');
  await page.close();
});

test('settings backup exports and restores log objects', async ({ extensionContext, extensionId, extensionWorker }) => {
  const objects = [
    { objectApiName: 'Log__c', fields: ['Name', 'StackTrace__c'] },
    { objectApiName: 'Nebula_Log__c', fields: ['Message__c'] }
  ];
  await setLocalStorage(extensionWorker, ONBOARDING);
  await setCustomObjects(extensionWorker, objects);
  const page = await extensionContext.newPage();
  await page.goto(`chrome-extension://${extensionId}/popup/settings.html`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#settingsCustomLogsList')).toHaveAttribute('data-loaded', 'true');
  await expect(page.locator('.settings-custom-logs-row')).toHaveCount(2);

  const pending = page.waitForEvent('download');
  await page.locator('#settingsExportOrgs').click();
  const backupPath = await (await pending).path();

  await setCustomObjects(extensionWorker, []);
  await expect(page.locator('.settings-custom-logs-row')).toHaveCount(0);

  await page.locator('#settingsOrgsFile').setInputFiles({
    name: 'sfoc-backup.sfocbackup',
    mimeType: 'application/octet-stream',
    buffer: await import('node:fs/promises').then((fs) => fs.readFile(backupPath))
  });
  const confirm = page.locator('.sfoc-modal-actions button').last();
  await confirm.click();
  // La tarjeta se refresca sola tras importar, sin recargar la página.
  await expect(page.locator('.settings-custom-logs-row')).toHaveCount(2);
  const restored = await extensionWorker.evaluate(async () => (await chrome.storage.local.get('soc_extension_config')).soc_extension_config?.apexLogCustomObjects);
  expect(restored).toEqual(objects);
  await page.close();
});

test('viewer shows configured log objects under Network', async ({ extensionContext, extensionId, extensionWorker }) => {
  await setCustomObjects(extensionWorker, [
    { objectApiName: 'Log__c', fields: ['Name', 'StackTrace__c'] },
    { objectApiName: 'Nebula_Log__c', fields: ['Message__c'] }
  ]);
  const page = await openViewer(extensionContext, extensionId, extensionWorker, {
    mockResponse: {
      ok: true,
      objects: [
        {
          objectApiName: 'Log__c',
          fields: ['Name', 'StackTrace__c'],
          truncated: false,
          error: '',
          records: [
            { id: 'a00000000000001AAA', createdDate: '2026-01-10T10:00:01.000Z', sameUser: true, values: { Name: 'LOG-1', StackTrace__c: '<img src=x onerror=alert(1)>' } },
            { id: 'a00000000000002AAA', createdDate: '2026-01-10T10:00:02.000Z', sameUser: false, values: { Name: 'LOG-OTHER', StackTrace__c: null } }
          ]
        },
        { objectApiName: 'Nebula_Log__c', fields: ['Message__c'], truncated: false, error: 'No such column', records: [] }
      ]
    }
  });

  const segment = page.locator('#apexLogNetworkSegments [data-mode="customLogs"]');
  await page.locator('#apexLogTab-network').hover();
  const menuItem = page.locator('.apex-log-tab-menu-item[data-sub="customLogs"]');
  await expect(menuItem).toHaveText('Logs personalizados');
  await menuItem.click();
  await expect(segment).toHaveClass(/is-active/);
  await expect(page.locator('#apexLogNetworkSegments [data-mode="debug"]')).not.toHaveClass(/is-active/);

  const table = page.locator('#apexLogNetworkSectionMount .apex-log-data-table');
  await expect(table.locator('th')).toHaveText(['Creado', 'Name', 'StackTrace__c']);
  await expect(table.locator('tbody tr')).toHaveCount(1);
  // El contenido de Salesforce se escapa, nunca se interpreta como HTML.
  await expect(table.locator('tbody td').nth(2)).toHaveText('<img src=x onerror=alert(1)>');
  await expect(table.locator('img')).toHaveCount(0);
  await expect(table.locator('tbody a')).toHaveAttribute('href', 'https://example.my.salesforce.com/a00000000000001AAA');

  await page.locator('#apexLogCustomLogsSameUser').uncheck();
  await expect(table.locator('tbody tr')).toHaveCount(2);

  await page.locator('#apexLogCustomLogsObject').selectOption('1');
  await expect(page.locator('#apexLogNetworkSectionMount [role="alert"]')).toContainText('Nebula_Log__c');

  const requests = await page.evaluate(() => window.__customLogRequests);
  expect(requests).toEqual([{ type: 'apexViewer:customLogRecords', orgId: 'e2e-org', logId: '07L000000000001AAA' }]);
  await page.close();
});

test('viewer hides the segment when no log objects are configured', async ({ extensionContext, extensionId, extensionWorker }) => {
  await setCustomObjects(extensionWorker, []);
  const page = await openViewer(extensionContext, extensionId, extensionWorker, { mockResponse: { ok: true, objects: [] } });
  await page.locator('#apexLogTab-network').hover();
  await expect(page.locator('.apex-log-tab-menu-item[data-sub="debug"]')).toBeVisible();
  await expect(page.locator('.apex-log-tab-menu-item[data-sub="customLogs"]')).toHaveCount(0);
  expect(await page.evaluate(() => window.__customLogRequests.length)).toBe(0);
  await page.close();
});

test('viewer paints log objects from the log itself when the org has none (Apex test)', async ({ extensionContext, extensionId, extensionWorker }) => {
  await setCustomObjects(extensionWorker, [{ objectApiName: 'Acme_Log__c', fields: ['Apex_Class__c', 'Apex_Stack_Trace__c'] }]);
  const testLog = [
    '65.0 APEX_CODE,FINEST',
    '10:26:03.0 (14406125)|USER_INFO|[EXTERNAL]|005xx|Test User|GMT+01:00',
    '10:26:03.0 (14450000)|EXECUTION_STARTED',
    '10:26:03.0 (15000000)|VARIABLE_SCOPE_BEGIN|[10]|log|Acme_Log__c|true|false',
    '10:26:03.0 (15000100)|VARIABLE_ASSIGNMENT|[10]|log|{}|0xaaa',
    '10:26:03.0 (15000200)|VARIABLE_ASSIGNMENT|[11]|this.Apex_Class__c|"<b>MyHandler</b>"|0xaaa',
    '10:26:03.0 (15000300)|VARIABLE_ASSIGNMENT|[12]|this.Apex_Stack_Trace__c|"Class.MyHandler (320 more) ..."|0xaaa',
    '10:26:03.0 (41000000)|EXECUTION_FINISHED',
    '',
    'External entry point: public static testMethod void foo(): executed 1 time in 10 ms'
  ].join('\n');
  const key = `sfoc_e2e_custom_logs_test_${Date.now()}`;
  await setLocalStorage(extensionWorker, {
    ...ONBOARDING,
    [key]: { title: 'Test log', content: testLog, defaultTab: 'network', orgId: 'e2e-org', logId: '07L000000000001AAA', instanceUrl: 'https://example.my.salesforce.com' }
  });
  const page = await extensionContext.newPage();
  await page.addInitScript(() => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = async (message, ...rest) =>
      message?.type === 'apexViewer:customLogRecords'
        ? { ok: true, objects: [{ objectApiName: 'Acme_Log__c', fields: ['Apex_Class__c', 'Apex_Stack_Trace__c'], records: [], truncated: false, error: '' }] }
        : original(message, ...rest);
  });
  await page.goto(`chrome-extension://${extensionId}/code/apex-log-viewer.html?k=${encodeURIComponent(key)}`, { waitUntil: 'domcontentloaded' });
  await page.locator('#apexLogTab-network').hover();
  await page.locator('.apex-log-tab-menu-item[data-sub="customLogs"]').click();

  const table = page.locator('#apexLogNetworkSectionMount .apex-log-custom-logs-table');
  await expect(table.locator('th')).toHaveText(['Línea log', 'Apex_Class__c', 'Apex_Stack_Trace__c']);
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await expect(table.locator('tbody td').nth(1)).toHaveText('<b>MyHandler</b>');
  await expect(table.locator('b')).toHaveCount(0);
  await expect(table.locator('.apex-log-custom-logs-trunc')).toHaveCount(1);
  await expect(page.locator('#apexLogCustomLogsSourceHint')).toContainText('test Apex');
  await expect(page.locator('#apexLogCustomLogsSameUserWrap')).toBeHidden();

  // Clic en la fila: salta a la línea del texto del log.
  await table.locator('tbody tr').click();
  await expect(page.locator('#apexLogTab-text')).toHaveClass(/is-active/);
  await page.close();
});
