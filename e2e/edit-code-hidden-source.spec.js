import { expect, openExtensionPage, setLocalStorage, test, waitForCodeBoot } from './extension.fixture.js';

test.describe.configure({ mode: 'serial' });

const ORG = {
  id: 'org-edit', label: 'PROD', displayName: 'PROD', instanceUrl: 'https://edit.my.salesforce.com', apiVersion: '63.0', isSandbox: false
};
const SANDBOX = {
  id: 'org-sbx', label: 'SBX', displayName: 'SBX', instanceUrl: 'https://edit--dev.sandbox.my.salesforce.com', apiVersion: '63.0', isSandbox: true
};

const apexTab = (id, name, content, orgId = ORG.id) => ({
  id, artType: 'ApexClass', name, fileName: `${name}.cls`, content, originalContent: content,
  lastModifiedDate: '2026-12-16T20:16:00.000Z', lastModifiedByName: 'Administrador de sistema', lastModifiedByUsername: '',
  sourceOrgId: orgId, bundleId: '', pendingRemoteLoad: false, localSavedAt: null
});

test.beforeEach(async ({ extensionWorker }) => {
  await setLocalStorage(extensionWorker, {
    sfocUiMode: 'v2',
    soc_language: 'en',
    soc_extension_config: { uiTheme: 'dark', monacoTheme: 'sfoc-editor-dark', codeEditorPersistence: true },
    sfocFeatureControlsCache: { version: 1, rootVersionTarget: null, global: null, modes: {}, tools: {}, metadataTypes: {}, actions: {} },
    sfocOnboardingSeen: { tools: { QuickEdit: true }, helpOpened: true, telemetryNoticeDismissed: true, firstInstallWelcomeDismissed: true }
  });
  await extensionWorker.evaluate(async ({ org, sandbox }) => chrome.storage.sync.set({
    savedOrgs: { [org.id]: org, [sandbox.id]: sandbox }, savedOrgOrder: [org.id, sandbox.id]
  }), { org: ORG, sandbox: SANDBOX });
});

async function openWithSession(context, extensionId, extensionWorker, tabs, orgId = SANDBOX.id) {
  await extensionWorker.evaluate(async ({ tabs: seeded, orgId: org }) => chrome.storage.local.set({
    sfocQuickEditSession: { activeTabId: seeded[0].id, orgId: org, deployApiVersion: null, tabs: seeded }
  }), { tabs, orgId });
  const page = await context.newPage();
  // Both orgs have an active session. Without this the tab is blocked by an expired session and the editor is read-only for THAT
  // reason, which would make every assertion below pass or fail for the wrong cause.
  await page.addInitScript((active) => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (message, callback) => {
      if (message?.type === 'auth:getStatuses') {
        const reply = { ok: true, statuses: Object.fromEntries(active.map((id) => [id, 'active'])) };
        if (typeof callback === 'function') { callback(reply); return undefined; }
        return Promise.resolve(reply);
      }
      return original(message, callback);
    };
  }, [ORG.id, SANDBOX.id]);
  await page.goto(`chrome-extension://${extensionId}/code/code.html?nav=development&op=QuickEdit&left=${orgId}`);
  await waitForCodeBoot(page);
  return page;
}

const monacoReadOnly = (page) => page.evaluate(() => {
  const editors = window.monaco?.editor?.getEditors?.() || [];
  const visible = editors.find((editor) => editor.getContainerDomNode().getClientRects().length > 0);
  return visible ? visible.getOption(window.monaco.editor.EditorOption.readOnly) : null;
});

test('una clase con el cuerpo "(hidden)" se abre en solo lectura y sin Validate ni Deploy; una normal sigue editable', async ({ extensionContext: context, extensionId, extensionWorker }) => {
  const page = await openWithSession(context, extensionId, extensionWorker, [
    apexTab('apex_hidden', 'Managed_Class', '(hidden)'),
    apexTab('apex_real', 'Own_Class', 'public class Own_Class {}')
  ]);
  await expect(page.locator('#quickEditDocTabs')).toBeVisible();
  // premise of this test: the read-only state below comes from "(hidden)", not from an expired session
  await expect(page.locator('#quickEditDocTabs .vscode-tab--auth-expired')).toHaveCount(0);

  // hidden class: read-only and nothing to validate or deploy
  await expect.poll(() => monacoReadOnly(page)).toBe(true);
  await expect(page.locator('#quickEditValidateBtn')).toBeDisabled();
  await expect(page.locator('#quickEditDeployBtn')).toBeDisabled();
  await expect(page.locator('#quickEditSaveBtn')).toBeDisabled();

  // a normal class in the same session stays editable and can be validated
  await page.locator('#quickEditDocTabs .vscode-tab', { hasText: 'Own_Class' }).click();
  await expect.poll(() => monacoReadOnly(page)).toBe(false);
  await expect(page.locator('#quickEditValidateBtn')).toBeEnabled();
});

test('la pestaña lleva solo el nombre cuando es único; la org ya está en la barra del archivo', async ({ extensionContext: context, extensionId, extensionWorker }) => {
  const page = await openWithSession(context, extensionId, extensionWorker, [
    apexTab('apex_a', 'Foo', 'public class Foo {}'),
    apexTab('apex_b', 'Bar', 'public class Bar {}')
  ]);
  const labels = await page.locator('#quickEditDocTabs .vscode-tab').allInnerTexts();
  expect(labels.map((text) => text.trim()).filter(Boolean)).toEqual(expect.arrayContaining(['Foo', 'Bar']));
  expect(labels.join(' ')).not.toContain('·');
  // the org is still visible, once, in the file bar
  await expect(page.locator('#quickEditCurrentFile .quick-edit-source-org')).toHaveCount(1);
});

test('el mismo archivo abierto desde dos orgs se distingue en las pestañas por la org', async ({ extensionContext: context, extensionId, extensionWorker }) => {
  const page = await openWithSession(context, extensionId, extensionWorker, [
    apexTab('apex_prod', 'Same_Class', 'public class Same_Class {}', ORG.id),
    apexTab('apex_sbx', 'Same_Class', 'public class Same_Class {}', SANDBOX.id)
  ]);
  const labels = (await page.locator('#quickEditDocTabs .vscode-tab').allInnerTexts()).map((text) => text.trim()).filter(Boolean);
  expect(labels).toHaveLength(2);
  expect(new Set(labels).size).toBe(2); // never two identical tabs
  expect(labels.every((label) => label.includes('·'))).toBe(true);
});
