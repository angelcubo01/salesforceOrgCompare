import { createMetadataZipBase64 } from '../shared/metadataRetrieve.js';
import {
  expect,
  openExtensionPage,
  setLocalStorage,
  test,
  waitForCodeBoot
} from './extension.fixture.js';

test.describe.configure({ mode: 'serial' });

const SEEN_TOOLS = Object.fromEntries(
  ['Comparator', 'ApexTests', 'AnonymousApex', 'QueryExplorer', 'OrgLimits'].map((tool) => [tool, true])
);

test.beforeEach(async ({ extensionWorker }) => {
  await setLocalStorage(extensionWorker, {
    sfocUiMode: 'v2',
    soc_language: 'es',
    sfocAppNavPrefs: { lastMode: 'home', lastToolByMode: {} },
    sfocOnboardingSeen: {
      tools: SEEN_TOOLS,
      helpOpened: true,
      telemetryNoticeDismissed: true,
      firstInstallWelcomeDismissed: true
    }
  });
  await extensionWorker.evaluate(async () => chrome.storage.sync.set({
    savedOrgs: {
      'org-single-a': {
        id: 'org-single-a', label: 'A', displayName: 'Entorno A',
        instanceUrl: 'https://a.example.my.salesforce.com', apiVersion: '63.0', isSandbox: true
      },
      'org-single-b': {
        id: 'org-single-b', label: 'B', displayName: 'Entorno B',
        instanceUrl: 'https://b.example.my.salesforce.com', apiVersion: '63.0', isSandbox: true
      }
    },
    savedOrderOrgs: ['org-single-a', 'org-single-b'],
    savedOrgOrder: ['org-single-a', 'org-single-b']
  }));
});

test.afterEach(async ({ extensionContext }) => {
  const pages = extensionContext.pages().filter((page) => page.url() !== 'about:blank');
  await Promise.all(pages.map((page) => page.close({ runBeforeUnload: false }).catch(() => {})));
});

async function openComparator(context, extensionId) {
  const page = await openExtensionPage(
    context,
    extensionId,
    'code/code.html?nav=comparator&op=Comparator&left=org-single-a&right=org-single-b'
  );
  await waitForCodeBoot(page);
  await expect(page.locator('body')).toHaveAttribute('data-workbench-workspace', 'comparator');
  return page;
}

test('Vista única está desactivada por defecto y el comparador sigue en modo dual', async ({
  extensionContext: context,
  extensionId
}) => {
  const page = await openComparator(context, extensionId);

  const toggle = page.locator('.workbench-tool-comparison-toggle');
  await expect(toggle).toBeVisible();
  await expect(toggle).toContainText('Vista única');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('body')).not.toHaveClass(/artifact-comparator-single-view/);
  await expect(page.locator('.org-dropdown-right')).toBeVisible();
  await expect(page.locator('#rightOrg')).toHaveValue('org-single-b');
});

test('activar Vista única oculta la org derecha y los controles de diff; desactivar los restaura', async ({
  extensionContext: context,
  extensionId
}) => {
  const page = await openComparator(context, extensionId);
  const toggle = page.locator('.workbench-tool-comparison-toggle');

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('body')).toHaveClass(/artifact-comparator-single-view/);
  await expect(page.locator('.org-dropdown-right')).toBeHidden();
  await expect(page.locator('#swapOrgsBtn')).toBeHidden();
  await expect(page.locator('#rightOrg')).toHaveValue('');
  await expect(page.locator('#leftOrg')).toHaveValue('org-single-a');
  for (const id of ['prevDiffBtn', 'nextDiffBtn', 'toggleWhitespaceBtn', 'copyUnifiedDiffBtn', 'exportDiffHtmlBtn']) {
    await expect(page.locator(`#${id}`)).toHaveClass(/hidden/);
  }
  // El estado de diff tampoco aplica sin comparación.
  await expect(page.locator('.workbench-compare-status')).toBeHidden();

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('body')).not.toHaveClass(/artifact-comparator-single-view/);
  await expect(page.locator('.org-dropdown-right')).toBeVisible();
  // La org derecha aparcada vuelve al desactivar.
  await expect(page.locator('#rightOrg')).toHaveValue('org-single-b');
  await expect(page.locator('#prevDiffBtn')).not.toHaveClass(/hidden/);
});

test('Vista única no aparece en otras herramientas ni arrastra su estado', async ({
  extensionContext: context,
  extensionId
}) => {
  const page = await openComparator(context, extensionId);
  await page.locator('.workbench-tool-comparison-toggle').click();
  await expect(page.locator('body')).toHaveClass(/artifact-comparator-single-view/);

  await page.evaluate(async () => {
    const { navigateToWorkspaceTab } = await import('./workbench/workbenchShell.js');
    await navigateToWorkspaceTab('apex-quality', 'main', { userInitiated: true });
  });
  // Otra herramienta: sin la clase de vista única y sin el toggle del comparador.
  await expect(page.locator('body')).not.toHaveClass(/artifact-comparator-single-view/);
  await expect(page.locator('.workbench-tool-comparison-toggle')).toHaveCount(0);
});

for (const { type, parameter, theme } of [
  { type: 'Profile', parameter: 'profileName', theme: 'dark' },
  { type: 'PermissionSet', parameter: 'permSetName', theme: 'light' },
  { type: 'FlexiPage', parameter: 'flexiPageName', theme: 'dark' }
]) {
  test(`Single view retrieves ${type} from the selected org and displays its XML`, async ({
    extensionContext, extensionId, extensionWorker
  }) => {
    await setLocalStorage(extensionWorker, {
      soc_extension_config: { uiTheme: theme, telemetryEnabled: false }
    });
    const key = `Sample${type}`;
    const zipByOrg = Object.fromEntries(['org-single-a', 'org-single-b'].map((orgId) => [
      orgId,
      createMetadataZipBase64({
        [`unpackaged/${type.toLowerCase()}s/${key}.${type.toLowerCase()}`]:
          `<${type}><description>${orgId}</description></${type}>`
      })
    ]));
    const page = await extensionContext.newPage();
    const messageType = `metadata:retrieve${type}`;
    await page.addInitScript(({ messageType, zipByOrg }) => {
      const sendMessage = chrome.runtime.sendMessage.bind(chrome.runtime);
      window.retrieveRequests = [];
      chrome.runtime.sendMessage = async (message, ...args) => {
        if (message.type === 'auth:getStatuses') {
          if (window.authGate) await window.authGate;
          return { ok: true, statuses: { 'org-single-a': 'active', 'org-single-b': 'active' } };
        }
        if (message.type === 'fetchSource') return { ok: true, files: [] };
        if (message.type !== messageType) return sendMessage(message, ...args);
        window.retrieveRequests.push(message);
        if (window.deferRetrieve) {
          await new Promise((resolve) => { window.releaseRetrieve = resolve; });
        }
        return { ok: true, zipBase64: zipByOrg[message.orgId], lastModifiedByName: 'Sample User' };
      };
    }, { messageType, zipByOrg });

    await page.goto(`chrome-extension://${extensionId}/code/code.html?nav=comparator&op=Comparator&left=org-single-a&right=org-single-b&type=${type}&key=${key}`);
    await waitForCodeBoot(page);
    await expect(page.locator('html')).toHaveAttribute('data-ui-theme', theme);
    const singleViewToggle = page.locator('.workbench-tool-comparison-toggle');
    if (type !== 'PermissionSet') await singleViewToggle.click();
    const retrieve = page.locator('.workbench-compare-control[data-source-id="retrieveAllBtn"]');
    if (type !== 'FlexiPage') {
      await page.evaluate(() => {
        window.authGate = new Promise((resolve) => { window.releaseAuth = resolve; });
      });
    }
    await page.locator('.list-item-name').filter({ hasText: key }).click();
    await expect(retrieve).toBeVisible();
    if (type !== 'FlexiPage') {
      await expect(retrieve).toBeDisabled();
      await page.evaluate(() => {
        window.authGate = null;
        window.releaseAuth();
      });
    }
    if (type === 'PermissionSet') {
      await expect(retrieve).toBeEnabled();
      await singleViewToggle.click();
      await expect(retrieve).toBeVisible();
    }
    await expect(retrieve).toBeEnabled();
    await retrieve.focus();
    await expect(retrieve).toBeFocused();
    await page.keyboard.press('Enter');
    const editor = page.locator('#monacoContainer .view-lines');
    await expect(editor).toContainText(`<${type}><description>org-single-a</description></${type}>`);
    await expect(page.locator('#leftFileMeta')).toHaveText('Sample User');
    await expect(page.locator('.org-dropdown-right')).toBeHidden();
    const requests = await page.evaluate(() => window.retrieveRequests);
    expect(requests).toEqual([
      expect.objectContaining({ type: messageType, orgId: 'org-single-a', [parameter]: key })
    ]);

    if (type === 'Profile') {
      await page.evaluate(() => { window.deferRetrieve = true; });
      await retrieve.click();
      await page.waitForFunction(() => typeof window.releaseRetrieve === 'function');
      await page.keyboard.press('Alt+1');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await expect(page.locator('#leftOrg')).toHaveValue('org-single-b');
      await expect(editor).not.toContainText('org-single-a');
      await page.evaluate(() => {
        window.deferRetrieve = false;
        window.releaseRetrieve();
      });
      await expect(page.locator('.toast-spinner')).toHaveCount(0);
      await expect(editor).not.toContainText('org-single-a');
      await retrieve.click();
      await expect(editor).toContainText('<Profile><description>org-single-b</description></Profile>');
    }
  });
}
