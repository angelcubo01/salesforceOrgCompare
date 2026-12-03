import { expect, openExtensionPage, setLocalStorage, test, waitForCodeBoot } from './extension.fixture.js';

test.beforeEach(async ({ extensionWorker }) => {
  await setLocalStorage(extensionWorker, {
    sfocUiMode: 'v2',
    soc_language: 'en',
    soc_extension_config: { uiTheme: 'dark', monacoTheme: 'sfoc-editor-dark' },
    sfocFeatureControlsCache: { version: 1, rootVersionTarget: null, global: null, modes: {}, tools: {}, metadataTypes: {}, actions: {} },
    sfocOnboardingSeen: { tools: { PermissionDiff: true }, helpOpened: true, telemetryNoticeDismissed: true, firstInstallWelcomeDismissed: true }
  });
  await extensionWorker.evaluate(async () => chrome.storage.sync.set({
    savedOrgs: {
      'org-left': { id: 'org-left', label: 'Left sandbox', instanceUrl: 'https://left.example.salesforce.com', isSandbox: true },
      'org-right': { id: 'org-right', label: 'Right sandbox', instanceUrl: 'https://right.example.salesforce.com', isSandbox: true }
    },
    savedOrgOrder: ['org-left', 'org-right']
  }));
});

test('user assignments, search and access results share a scroll without overlapping', async ({ extensionContext, extensionId }) => {
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html?nav=analysis&op=PermissionDiff');
  await waitForCodeBoot(page);
  await expect(page.locator('#permissionDiffPanel')).toBeVisible();
  await page.evaluate(async () => {
    const { state } = await import('./core/state.js');
    state.leftOrgId = 'org-left';
    state.rightOrgId = 'org-right';
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = async (message) => {
      if (message?.type === 'permissionsDiff:searchUser') return {
        ok: true, items: [{ id: '005000000000001', name: 'Ana Test User', username: 'ana@example.test' }]
      };
      if (message?.type === 'permissionsDiff:fetchByUser') return {
        ok: true,
        user: { name: 'Ana Test User', username: 'ana@example.test' },
        assignments: Array.from({ length: 13 }, (_, index) => ({ type: 'PermissionSet', name: index === 0 ? `Assignment_${'long_'.repeat(35)}` : `Assignment_${String(index).padStart(2, '0')}` })),
        objectPermissions: Array.from({ length: 100 }, (_, index) => ({ SobjectType: `Object_${String(index).padStart(3, '0')}__c`, PermissionsRead: true })),
        fieldPermissions: [], setupEntityAccess: []
      };
      if (message?.type === 'permissionsDiff:searchResource') return { ok: true, items: [{ name: 'Account' }] };
      if (message?.type === 'permissionsDiff:fetchByResource') return { ok: true, grants: [{ key: 'Profile:Admin', containerName: 'Admin', containerType: 'Profile', PermissionsRead: true }] };
      return original(message);
    };
  });
  await page.locator('#permissionDiffTabUser').click();
  await page.locator('#permissionDiffUserLeftInput').fill('Ana');
  await page.locator('#permissionDiffUserLeftSuggestions button').click();
  const scroll = page.locator('#permissionDiffResultsScroll');
  const assignments = page.locator('#permissionDiffUserAssignments details');
  await expect(scroll).toBeVisible();
  await expect(assignments).toBeVisible();
  await assignments.locator('summary').click();
  await expect(assignments).toHaveAttribute('open', '');
  await expect(assignments.locator('tbody tr')).toHaveCount(13);
  await expect(page.locator('#permissionDiffTbody > tr')).toHaveCount(100);

  const layout = await scroll.evaluate((node) => {
    const assignment = node.querySelector('#permissionDiffUserAssignments').getBoundingClientRect();
    const filter = node.querySelector('.permission-diff-filters-shared').getBoundingClientRect();
    const summary = node.querySelector('#permissionDiffSummary').getBoundingClientRect();
    const table = node.querySelector('#permissionDiffGenericResults').getBoundingClientRect();
    const assignmentWrap = node.querySelector('.permission-diff-user-assignment-table-wrap');
    return {
      overflow: getComputedStyle(node).overflowY,
      scrollable: node.scrollHeight > node.clientHeight,
      horizontallyScrollable: node.scrollWidth > node.clientWidth,
      height: node.clientHeight,
      assignmentBottom: assignment.bottom, filterTop: filter.top, filterBottom: filter.bottom,
      summaryTop: summary.top, summaryBottom: summary.bottom, tableTop: table.top,
      assignmentHasOwnScroll: assignmentWrap.scrollHeight > assignmentWrap.clientHeight
    };
  });
  expect(layout.overflow).toBe('auto');
  expect(layout.height).toBeGreaterThan(0);
  expect(layout.scrollable).toBe(true);
  expect(layout.horizontallyScrollable).toBe(true);
  expect(layout.assignmentHasOwnScroll).toBe(false);
  expect(layout.filterTop).toBeGreaterThanOrEqual(layout.assignmentBottom);
  expect(layout.summaryTop).toBeGreaterThanOrEqual(layout.filterBottom);
  expect(layout.tableTop).toBeGreaterThanOrEqual(layout.summaryBottom);
  await scroll.evaluate((node) => { node.scrollLeft = node.scrollWidth; });
  await expect.poll(() => scroll.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0);
  const rightEdgeVisible = await scroll.evaluate((node) => {
    const longCell = [...node.querySelectorAll('#permissionDiffUserAssignments tbody td:first-child')].find((cell) => cell.textContent.startsWith('Assignment_long_'));
    return longCell.getBoundingClientRect().right <= node.getBoundingClientRect().right + 1;
  });
  expect(rightEdgeVisible).toBe(true);
  await scroll.evaluate((node) => { node.scrollLeft = 0; });

  await page.locator('#permissionDiffFilter').fill('Object_099');
  await expect(page.locator('#permissionDiffTbody > tr')).toHaveCount(1);
  await expect(assignments).toHaveAttribute('open', '');
  await expect(page.locator('#permissionDiffTbody')).toContainText('Object_099__c');
  await page.locator('#permissionDiffFilter').fill('');
  await expect(page.locator('#permissionDiffTbody > tr')).toHaveCount(100);
  await scroll.focus();
  await page.keyboard.press('End');
  await expect.poll(() => scroll.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);

  await page.setViewportSize({ width: 900, height: 550 });
  await expect(scroll).toBeVisible();
  expect(await scroll.evaluate((node) => node.clientHeight)).toBeGreaterThan(0);
  await page.setViewportSize({ width: 700, height: 430 });
  expect(await scroll.evaluate((node) => node.clientHeight)).toBeGreaterThan(0);
  await scroll.evaluate((node) => { node.scrollTop = 0; });
  await expect(assignments.locator('summary')).toBeVisible();
  await assignments.locator('summary').click();
  await expect(assignments).not.toHaveAttribute('open', '');

  await page.setViewportSize({ width: 1280, height: 900 });
  if (await page.locator('html').getAttribute('data-ui-theme') !== 'light') await page.locator('#workbenchThemeBtn').click();
  await expect(page.locator('html')).toHaveAttribute('data-ui-theme', 'light');
  await page.evaluate(async () => {
    const { state } = await import('./core/state.js');
    const toggle = document.getElementById('permissionDiffCompareToggle');
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change', { bubbles: true }));
    state.rightOrgId = 'org-right';
  });
  await page.locator('#permissionDiffUserRightInput').fill('Ana');
  await page.locator('#permissionDiffUserRightSuggestions button').click();
  await expect(scroll).toBeVisible();
  await assignments.locator('summary').click();
  await expect(assignments.locator('thead th')).toHaveCount(4);
  await expect(page.locator('#permissionDiffTbody > tr')).toHaveCount(100);
  const compareSpacing = await scroll.evaluate((node) => {
    const assignment = node.querySelector('#permissionDiffUserAssignments').getBoundingClientRect();
    const filter = node.querySelector('.permission-diff-filters-shared').getBoundingClientRect();
    return filter.top - assignment.bottom;
  });
  expect(compareSpacing).toBeGreaterThanOrEqual(0);
  await page.locator('#permissionDiffTabResource').click();
  await expect(scroll).toBeHidden();
  await page.locator('#permissionDiffResourceInput').fill('Acc');
  await page.locator('#permissionDiffResourceSuggestions button').click();
  await expect(scroll).toBeVisible();
  await expect(page.locator('#permissionDiffTbody')).toContainText('Admin');
});

test('classic layout also keeps the user results in one scroll region', async ({ extensionContext, extensionId, extensionWorker }) => {
  await setLocalStorage(extensionWorker, { sfocUiMode: 'classic' });
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html?nav=analysis&op=PermissionDiff');
  await waitForCodeBoot(page);
  await page.evaluate(async () => {
    const { state } = await import('./core/state.js');
    state.leftOrgId = 'org-left';
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = async (message) => {
      if (message?.type === 'permissionsDiff:searchUser') return { ok: true, items: [{ id: '005000000000001', name: 'Ana Test User' }] };
      if (message?.type === 'permissionsDiff:fetchByUser') return {
        ok: true, user: { name: 'Ana Test User' },
        assignments: Array.from({ length: 13 }, (_, index) => ({ type: 'PermissionSet', name: `Assignment_${index}` })),
        objectPermissions: Array.from({ length: 40 }, (_, index) => ({ SobjectType: `Object_${index}__c`, PermissionsRead: true })),
        fieldPermissions: [], setupEntityAccess: []
      };
      return original(message);
    };
  });
  await page.locator('#permissionDiffTabUser').click();
  await page.locator('#permissionDiffUserLeftInput').fill('Ana');
  await page.locator('#permissionDiffUserLeftSuggestions button').click();
  const assignments = page.locator('#permissionDiffUserAssignments details');
  await assignments.locator('summary').click();
  const scroll = page.locator('#permissionDiffResultsScroll');
  await expect(scroll).toBeVisible();
  expect(await scroll.evaluate((node) => {
    const assignment = node.querySelector('#permissionDiffUserAssignments').getBoundingClientRect();
    const search = node.querySelector('.permission-diff-filters-shared').getBoundingClientRect();
    return node.scrollHeight > node.clientHeight && node.clientHeight > 0 && search.top >= assignment.bottom;
  })).toBe(true);
  await page.locator('#permissionDiffFilter').fill('Object_39');
  await expect(assignments).toHaveAttribute('open', '');
  await expect(page.locator('#permissionDiffTbody > tr')).toHaveCount(1);
});
