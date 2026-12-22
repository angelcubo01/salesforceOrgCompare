import { expect, openExtensionPage, setLocalStorage, test, waitForCodeBoot } from './extension.fixture.js';

test.describe.configure({ mode: 'serial' });

const LIVE = { id: 'org-live', label: 'LIVE', displayName: 'LIVE', instanceUrl: 'https://live.my.salesforce.com', apiVersion: '63.0', isSandbox: true };
const EXPIRED = { id: 'org-expired', label: 'EXPIRED', displayName: 'EXPIRED', instanceUrl: 'https://expired.my.salesforce.com', apiVersion: '63.0', isSandbox: false };

test.beforeEach(async ({ extensionWorker }) => {
  await setLocalStorage(extensionWorker, {
    sfocUiMode: 'v2',
    soc_language: 'en',
    soc_extension_config: { uiTheme: 'dark', monacoTheme: 'sfoc-editor-dark' },
    sfocFeatureControlsCache: { version: 1, rootVersionTarget: null, global: null, modes: {}, tools: {}, metadataTypes: {}, actions: {} },
    sfocOnboardingSeen: { tools: {}, helpOpened: true, telemetryNoticeDismissed: true, firstInstallWelcomeDismissed: true }
  });
  await extensionWorker.evaluate(async ({ live, expired }) => chrome.storage.sync.set({
    savedOrgs: { [live.id]: live, [expired.id]: expired }, savedOrgOrder: [live.id, expired.id]
  }), { live: LIVE, expired: EXPIRED });
});

test.afterEach(async ({ extensionContext }) => {
  const pages = extensionContext.pages().filter((page) => page.url() !== 'about:blank');
  await Promise.all(pages.map((page) => page.close({ runBeforeUnload: false }).catch(() => {})));
});

/**
 * Abre la home con las respuestas de auth y Trust simuladas en la propia página, sin red real.
 * Solo la org LIVE tiene sesión activa; EXPIRED debe quedar fuera del panel de Trust.
 */
async function openHome(context, extensionId, extensionWorker) {
  await extensionWorker.evaluate(async () => chrome.storage.local.set({ sfocHomeDashboard: { checklist: { eligible: true, dismissed: false, completed: {} }, tipsShown: [], toolsOpened: [] } }));
  const page = await openExtensionPage(context, extensionId, 'code/code.html');
  await page.addInitScript(() => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    window.__trustRequests = [];
    chrome.runtime.sendMessage = (message, callback) => {
      const reply = (value) => { if (typeof callback === 'function') { callback(value); return undefined; } return Promise.resolve(value); };
      if (message?.type === 'environmentStatus:getAll') {
        window.__trustRequests.push(message);
        return reply({
          ok: true,
          fetchedAt: new Date().toISOString(),
          rows: [
            {
              orgId: 'org-live', auth: 'active', saved: { id: 'org-live', label: 'LIVE', displayName: 'LIVE', isSandbox: true, apiVersion: '63.0' },
              sf: { name: 'Acme Corp', isSandbox: true }, liveApiVersion: '65.0', instanceKey: 'NA1',
              trust: { status: 'OK', Maintenances: [] }, activeIncidentCount: 0, errors: []
            },
            {
              orgId: 'org-expired', auth: 'expired', saved: { id: 'org-expired', displayName: 'EXPIRED', isSandbox: false, apiVersion: '63.0' },
              sf: null, liveApiVersion: null, instanceKey: 'NA2', trust: { status: 'MINOR_INCIDENT_NONCORE' }, activeIncidentCount: 1, errors: []
            }
          ]
        });
      }
      if (message?.type === 'aiAdvisor:getConfig') return reply({ ok: true, config: { enabled: false, operational: false } });
      return original(message, callback);
    };
  });
  await page.goto(`chrome-extension://${extensionId}/code/code.html`, { waitUntil: 'domcontentloaded' });
  await waitForCodeBoot(page);
  return page;
}

test('home muestra solo las orgs con sesión activa en Trust', async ({ extensionContext, extensionId, extensionWorker }) => {
  const page = await openHome(extensionContext, extensionId, extensionWorker);
  const trust = page.locator('#workbenchHomeTrust');
  await expect(trust).toBeVisible();
  await expect(trust.locator('.workbench-home-trust-card')).toHaveCount(1);
  await expect(trust.locator('.workbench-home-trust-name')).toHaveText('LIVE');
  await expect(trust.locator('.workbench-home-trust-company')).toHaveText('Acme Corp');
  const instance = trust.locator('.workbench-home-trust-instance');
  await expect(instance).toHaveText('NA1');
  await expect(instance).toHaveAttribute('href', 'https://status.salesforce.com/instances/NA1');
  await expect(instance).toHaveAttribute('target', '_blank');
  await expect(trust.locator('.workbench-home-trust-card')).toContainText('API version65.0');
  await expect(trust).not.toContainText('EXPIRED');
  const requests = await page.evaluate(() => window.__trustRequests);
  expect(requests.length).toBeGreaterThan(0);
  expect(requests.every((request) => request.activeOnly === true)).toBe(true);
});

test('la checklist aparece para usuarios nuevos y se oculta al descartarla', async ({ extensionContext, extensionId, extensionWorker }) => {
  const page = await openHome(extensionContext, extensionId, extensionWorker);
  const checklist = page.locator('#workbenchHomeChecklist');
  await expect(checklist).toBeVisible();
  await checklist.getByRole('button', { name: 'Hide' }).click();
  await expect(page.locator('#workbenchHomeChecklist')).toHaveCount(0);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForCodeBoot(page);
  await expect(page.locator('#workbenchHomeTrust')).toBeVisible();
  await expect(page.locator('#workbenchHomeChecklist')).toHaveCount(0);
});

test('la checklist no aparece para quien ya tenía orgs antes de la actualización', async ({ extensionContext, extensionId, extensionWorker }) => {
  await extensionWorker.evaluate(async () => chrome.storage.local.set({ sfocHomeDashboard: { checklist: { eligible: false, dismissed: false, completed: {} }, tipsShown: [], toolsOpened: [] } }));
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  await waitForCodeBoot(page);
  await expect(page.locator('#workbenchHomeTrust')).toBeVisible();
  await expect(page.locator('#workbenchHomeChecklist')).toHaveCount(0);
});

test('"Another tip" cambia solo el consejo y no vuelve a consultar Trust', async ({ extensionContext, extensionId, extensionWorker }) => {
  const page = await openHome(extensionContext, extensionId, extensionWorker);
  const card = page.locator('#workbenchHomeTrust .workbench-home-trust-card');
  await expect(card).toHaveCount(1);
  const before = await page.evaluate(() => window.__trustRequests.length);
  await card.evaluate((node) => { node.dataset.sameNode = '1'; });
  const tip = page.locator('#workbenchHomeTip strong');
  const firstTip = await tip.textContent();
  await page.getByRole('button', { name: 'Another tip' }).click();
  await expect(tip).not.toHaveText(firstTip);
  expect(await page.evaluate(() => window.__trustRequests.length)).toBe(before);
  await expect(page.locator('#workbenchHomeTrust .workbench-home-trust-card[data-same-node="1"]')).toHaveCount(1);
});

test('el orden de la home es tarjeta principal, consejo, tres pasos y panel de estado', async ({ extensionContext, extensionId, extensionWorker }) => {
  const page = await openHome(extensionContext, extensionId, extensionWorker);
  await expect(page.locator('#workbenchHomeTrust')).toBeVisible();
  const order = await page.evaluate(() => {
    const top = (selector) => document.querySelector(selector)?.getBoundingClientRect().top ?? null;
    return {
      hero: top('#workbenchMarketingHero'),
      tip: top('#workbenchHomeTip'),
      steps: top('.workbench-workflow'),
      trust: top('#workbenchHomeTrust'),
      context: document.querySelector('.workbench-trust-band'),
      recents: document.querySelector('#workbenchRecents')
    };
  });
  expect(order.hero).toBeLessThan(order.tip);
  expect(order.tip).toBeLessThan(order.steps);
  expect(order.steps).toBeLessThan(order.trust);
  expect(order.context).toBeNull();
  expect(order.recents).toBeNull();
  await expect(page.locator('.workbench-workflow-example')).toHaveCount(3);
  await expect(page.locator('#workbenchHomeTrust')).not.toContainText('Only orgs with an active session');
});

test("la rejilla de Trust muestra como mucho 6 orgs por fila", async ({ extensionContext, extensionId, extensionWorker }) => {
  const page = await openHome(extensionContext, extensionId, extensionWorker);
  await page.setViewportSize({ width: 1900, height: 1100 });
  const columns = await page.locator(".workbench-home-trust-grid").evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(" ").length);
  expect(columns).toBeLessThanOrEqual(6);
});
