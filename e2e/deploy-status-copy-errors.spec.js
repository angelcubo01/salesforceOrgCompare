import { expect, openExtensionPage, setLocalStorage, test, waitForCodeBoot } from './extension.fixture.js';

test('Deployment details copy test and coverage failures as a Markdown table', async ({
  extensionContext, extensionId, extensionWorker
}) => {
  const orgId = 'deploy-copy-errors';
  await setLocalStorage(extensionWorker, {
    sfocUiMode: 'v2',
    soc_language: 'en',
    soc_extension_config: { uiTheme: 'dark', monacoTheme: 'sfoc-editor-dark' },
    sfocOnboardingSeen: {
      tools: { DeployStatus: true }, helpOpened: true, telemetryNoticeDismissed: true, firstInstallWelcomeDismissed: true
    }
  });
  await extensionWorker.evaluate(async (id) => chrome.storage.sync.set({
    savedOrgs: { [id]: { id, label: 'Sandbox', instanceUrl: 'https://test.example.my.salesforce.com', isSandbox: true } },
    savedOrgOrder: [id]
  }), orgId);

  const page = await openExtensionPage(extensionContext, extensionId, `code/code.html?left=${orgId}`);
  await waitForCodeBoot(page);
  await page.evaluate(async () => {
    const sendMessage = chrome.runtime.sendMessage.bind(chrome.runtime);
    navigator.clipboard.writeText = async (text) => { window.copiedDeployErrors = text; };
    chrome.runtime.sendMessage = async (message, ...args) => {
      if (message.type !== 'deployStatus:poll') return sendMessage(message, ...args);

      const { selectedAsyncId: asyncId } = message;
      const status = asyncId === 'success' ? 'Succeeded' : 'Failed';
      const runTestResult = { numTestsRun: 1 };
      if (asyncId === 'tests-and-coverage' || asyncId === 'late-failure') {
        runTestResult.failures = [{
          className: 'InvoiceTest',
          methodName: 'createsInvoice',
          message: 'Expected A | B &lt;value&gt;',
          stackTrace: 'Class.InvoiceTest.createsInvoice: line 29, column 1\r\nClass.InvoiceService.create: line 10, column 1'
        }];
        runTestResult.codeCoverageWarnings = [{ namespace: 'pkg', name: 'InvoiceService', message: 'Coverage is 65%' }];
      }
      const row = { asyncId, status, testsTotal: 1 };
      if (asyncId === 'coverage-only') row.errorMessage = 'Average test coverage is 70%, at least 75% is required.';
      if (asyncId === 'late-failure') await new Promise((resolve) => { window.releaseDeployResponse = resolve; });
      return {
        ok: true,
        detail: asyncId ? { row, soap: { status, done: true, runTestResult } } : null
      };
    };
    const { navigateToWorkspaceTab } = await import('./workbench/workbenchShell.js');
    await navigateToWorkspaceTab('deploy-status', 'main');
  });

  const copy = page.getByRole('button', { name: 'Copy errors' });
  const coverage = page.getByRole('button', { name: 'View coverage', exact: true });
  const openDetail = (asyncId) => page.evaluate(async (id) => {
    const { openDeployStatusDetail } = await import('./ui/deployStatusPanel.js');
    openDeployStatusDetail(id);
  }, asyncId);
  const header = ['| Class | Method | Message | Stack trace |', '| --- | --- | --- | --- |'];

  await openDetail('tests-and-coverage');
  await expect(coverage).toBeVisible();
  await expect(copy).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-ui-theme', 'dark');
  await coverage.focus();
  await page.keyboard.press('Tab');
  await expect(copy).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.copiedDeployErrors)).toBe([
    ...header,
    '| InvoiceTest | createsInvoice | Expected A &#124; B &lt;value&gt; | Class.InvoiceTest.createsInvoice: line 29, column 1<br>Class.InvoiceService.create: line 10, column 1 |',
    '| pkg.InvoiceService |  | Coverage is 65% |  |'
  ].join('\n'));

  await page.locator('#workbenchThemeBtn').click();
  await expect(page.locator('html')).toHaveAttribute('data-ui-theme', 'light');
  await openDetail('coverage-only');
  await expect(copy).toBeVisible();
  await copy.click();
  await expect.poll(() => page.evaluate(() => window.copiedDeployErrors)).toBe([
    ...header,
    '| Code coverage failure |  | Average test coverage is 70%, at least 75% is required. |  |'
  ].join('\n'));

  await openDetail('late-failure');
  await page.waitForFunction(() => typeof window.releaseDeployResponse === 'function');
  await openDetail('success');
  await expect(page.locator('#deployStatusDetailViewId')).toHaveText('success');
  await page.evaluate(() => { window.releaseDeployResponse(); });
  await expect(page.locator('#deployStatusDetailViewId')).toHaveText('success');
  await expect(coverage).toBeVisible();
  await expect(copy).toBeHidden();
});

test('Deployment details show component and Apex error tables in full and copy component errors', async ({
  extensionContext, extensionId, extensionWorker
}) => {
  const orgId = 'deploy-component-errors';
  await setLocalStorage(extensionWorker, {
    sfocUiMode: 'v2',
    soc_language: 'en',
    soc_extension_config: { uiTheme: 'dark', monacoTheme: 'sfoc-editor-dark' },
    sfocOnboardingSeen: {
      tools: { DeployStatus: true }, helpOpened: true, telemetryNoticeDismissed: true, firstInstallWelcomeDismissed: true
    }
  });
  await extensionWorker.evaluate(async (id) => chrome.storage.sync.set({
    savedOrgs: { [id]: { id, label: 'Sandbox', instanceUrl: 'https://test.example.my.salesforce.com', isSandbox: true } },
    savedOrgOrder: [id]
  }), orgId);

  const page = await openExtensionPage(extensionContext, extensionId, `code/code.html?left=${orgId}`);
  await waitForCodeBoot(page);
  await page.evaluate(async () => {
    const sendMessage = chrome.runtime.sendMessage.bind(chrome.runtime);
    navigator.clipboard.writeText = async (text) => { window.copiedDeployErrors = text; };
    chrome.runtime.sendMessage = async (message, ...args) => {
      if (message.type !== 'deployStatus:poll') return sendMessage(message, ...args);
      const componentFailures = Array.from({ length: 14 }, (_, i) => ({
        componentType: 'CustomField',
        fullName: `Account.Field${i}__c`,
        problem: `Missing dependency ${i}`,
        problemType: 'Error',
        fileName: `fields/Field${i}__c.field-meta.xml`,
        lineNumber: 3
      }));
      const failures = Array.from({ length: 12 }, (_, i) => ({
        className: `Svc${i}Test`, methodName: 'works', message: `Boom ${i}`, stackTrace: `Class.Svc${i}Test.works: line 4, column 1`
      }));
      const row = { asyncId: message.selectedAsyncId, status: 'Failed', testsTotal: 12 };
      return {
        ok: true,
        detail: { row, soap: { status: 'Failed', done: true, componentFailures, runTestResult: { numTestsRun: 12, failures } } }
      };
    };
    const { navigateToWorkspaceTab } = await import('./workbench/workbenchShell.js');
    await navigateToWorkspaceTab('deploy-status', 'main');
    const { openDeployStatusDetail } = await import('./ui/deployStatusPanel.js');
    openDeployStatusDetail('component-errors');
  });

  const copy = page.getByRole('button', { name: 'Copy errors' });
  await expect(copy).toBeVisible();
  // El botón lleva su icono (máscara CSS en ::before).
  const icon = await copy.evaluate((el) => {
    const style = getComputedStyle(el, '::before');
    return { content: style.content, mask: style.maskImage || style.webkitMaskImage, width: style.width };
  });
  expect(icon.content).not.toBe('none');
  expect(icon.mask).toContain('url(');
  expect(icon.width).toBe('14px');

  // Las dos tablas de errores se ven enteras: sin tope de altura ni scroll propio.
  for (const [section, rows] of [['#deployStatusFailuresSection', 14], ['#deployStatusTestFailuresSection', 12]]) {
    await expect(page.locator(`${section} tbody tr`)).toHaveCount(rows);
    const wrap = page.locator(`${section} .deploy-status-table-wrap`);
    const metrics = await wrap.evaluate((el) => ({
      overflow: getComputedStyle(el).overflowY,
      maxHeight: getComputedStyle(el).maxHeight,
      clipped: el.scrollHeight > el.clientHeight + 1
    }));
    expect(metrics).toEqual({ overflow: 'visible', maxHeight: 'none', clipped: false });
    await expect(page.locator(`${section} tbody tr`).last()).toBeInViewport({ ratio: 0 }).catch(() => {});
  }

  await copy.click();
  const copied = await page.evaluate(() => window.copiedDeployErrors);
  expect(copied).toContain('### Component errors');
  expect(copied).toContain('| Type | Name | Problem | Error type |');
  expect(copied).toContain(String.raw`| CustomField | Account.Field0\_\_c | Missing dependency 0 (line 3)<br>fields/Field0\_\_c.field-meta.xml | Error |`);
  expect(copied).toContain('### Apex test failures');
  expect(copied).toContain('| Svc0Test | works | Boom 0 | Class.Svc0Test.works: line 4, column 1 |');
});
