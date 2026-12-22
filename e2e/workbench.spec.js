import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  openExtensionPage,
  setLocalStorage,
  test,
  waitForCodeBoot
} from './extension.fixture.js';

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ extensionWorker }) => {
  const seenTools = Object.fromEntries([
    'Comparator', 'ApexTests', 'ApexCoverageCompare', 'QuickEdit', 'LightningQuickEdit',
    'AnonymousApex', 'QueryExplorer', 'RestExplorer', 'ObjectDescribe', 'DataWorkbench',
    'DebugLogBrowser', 'EventMonitor', 'FieldDependency', 'DependencyExplorer',
    'CustomSettingsCompare', 'CustomMetadataCompare', 'RecordCompare', 'EnvironmentStatus',
    'OrgLimits', 'DeployStatus', 'BulkJobMonitor', 'SetupAuditTrail', 'FieldHistory',
    'GeneratePackageXml', 'MetadataTypeCompare', 'PermissionDiff'
  ].map((tool) => [tool, true]));
  await setLocalStorage(extensionWorker, {
    sfocUiMode: 'v2',
    soc_language: 'es',
    sfocFeatureControlsCache: {
      version: 1,
      rootVersionTarget: null,
      global: null,
      modes: {},
      tools: {},
      metadataTypes: {},
      actions: {}
    },
    sfocAppNavPrefs: { lastMode: 'home', lastToolByMode: {} },
    sfocToolRecents: { recents: [], pins: [] },
    sfocWorkbenchPrefs: { panelExpanded: true, panelPinned: false, lastTabByWorkspace: {} },
    sfocOnboardingSeen: {
      tools: seenTools,
      helpOpened: true,
      telemetryNoticeDismissed: true,
      firstInstallWelcomeDismissed: true
    }
  });
});

test.afterEach(async ({ extensionContext }) => {
  const extensionPages = extensionContext.pages().filter((page) => page.url() !== 'about:blank');
  await Promise.all(extensionPages.map((page) => page.close({ runBeforeUnload: false }).catch(() => {})));
});

test('los picklists y las herramientas de una o dos orgs se manejan solo con teclado', async ({ extensionContext: context, extensionId, extensionWorker }) => {
  await extensionWorker.evaluate(async () => chrome.storage.sync.set({
    savedOrgs: {
      'org-keyboard-a': {
        id: 'org-keyboard-a', label: 'A', displayName: 'Entorno A',
        instanceUrl: 'https://a.example.my.salesforce.com', apiVersion: '63.0', isSandbox: true
      },
      'org-keyboard-b': {
        id: 'org-keyboard-b', label: 'B', displayName: 'Entorno B',
        instanceUrl: 'https://b.example.my.salesforce.com', apiVersion: '63.0', isSandbox: true
      }
    },
    savedOrgOrder: ['org-keyboard-a', 'org-keyboard-b']
  }));
  const page = await openExtensionPage(context, extensionId, 'code/code.html');
  await waitForCodeBoot(page);

  await page.locator('#workbenchMarketingPrimaryCta').click();
  await expect(page.locator('#leftOrg')).toHaveValue('org-keyboard-a');

  await page.keyboard.press('Alt+1');
  const trigger = page.locator('.org-dropdown-left .org-cd-trigger');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('#leftOrg')).toHaveValue('org-keyboard-b');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');

  await page.keyboard.press('Alt+2');
  const comparisonTrigger = page.locator('.org-dropdown-right .org-cd-trigger');
  await expect(comparisonTrigger).toBeFocused();
  await expect(comparisonTrigger).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(comparisonTrigger).toHaveAttribute('aria-expanded', 'false');

  await page.evaluate(async () => {
    const { navigateToWorkspaceTab } = await import('./workbench/workbenchShell.js');
    await navigateToWorkspaceTab('apex-quality', 'main', { userInitiated: true });
  });
  await expect(page.locator('.org-dropdown-right')).toBeHidden();
  await page.keyboard.press('Alt+1');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Alt+2');
  await expect(comparisonTrigger).toHaveAttribute('aria-expanded', 'false');
});

test('Classic y V2 comparten página y el popup aplica el cambio en la siguiente apertura', async ({ extensionContext: context, extensionId, extensionWorker }) => {
  await setLocalStorage(extensionWorker, {
    sfocUiMode: 'classic',
    sfocToolRecents: { recents: ['QueryExplorer'], pins: ['QueryExplorer'] }
  });
  const classic = await openExtensionPage(context, extensionId, 'code/code.html');
  await waitForCodeBoot(classic);
  await expect(classic.locator('body')).toHaveAttribute('data-ui-mode', 'classic');
  await expect(classic.locator('#workbenchShell')).toHaveCount(0);
  await expect(classic.locator('.app-mode-tabs-wrap')).toBeVisible();

  // El popup ya no tiene selector de modo: al abrirse pasa a V2 por sí solo. La página Classic que ya
  // estaba abierta no cambia hasta que se recargue.
  const popup = await openExtensionPage(context, extensionId, 'popup/popup.html');
  await expect(popup.locator('#popupUiModeToggle')).toHaveCount(0);
  await expect.poll(async () => extensionWorker.evaluate(async () => (await chrome.storage.local.get('sfocUiMode')).sfocUiMode))
    .toBe('v2');
  await expect(popup.locator('#openCodeBtn')).toBeEnabled();
  const v2Page = context.waitForEvent('page');
  await popup.locator('#openCodeBtn').click();
  const v2 = await v2Page;
  await waitForCodeBoot(v2);
  await expect(v2.locator('body')).toHaveAttribute('data-ui-mode', 'v2');
  await expect(classic.locator('body')).toHaveAttribute('data-ui-mode', 'classic');
  await expect(classic.locator('.app-landing-tools-section--recents')).toBeVisible();
  await expect(v2.locator('.app-landing-tools-section--recents')).toHaveCount(0);
  await expect(v2.locator('#appLandingPinnedList')).toHaveCount(0);
  await expect(v2.locator('.workbench-category-button')).toHaveCount(7);
  await expect(v2.locator('#workbenchPanel, #workbenchRail, #workbenchPanelBackdrop')).toHaveCount(0);
  await expect(v2.locator('#workbenchLandingCategories')).toHaveCount(0);
  await expect(v2.locator('#workbenchMarketingHero')).toBeVisible();
  await expect(v2.locator('#workbenchLandingLogo')).toBeVisible();
  await expect(v2.locator('#workbenchLandingLogo')).toHaveAttribute('src', /logo-horizontal\.png$/);
  await expect(v2.locator('#workbenchMarketingHero')).toContainText('Haz más con tus orgs Salesforce.');
  await expect(v2.locator('#workbenchCapabilityGrid .workbench-tool-card').first()).toBeVisible();
  await expect(v2.locator('.workbench-workflow-step')).toHaveCount(3);
  await expect(v2.locator('.workbench-trust-badge')).toHaveCount(0);

  await v2.keyboard.press('Control+K');
  await expect(v2.locator('#quickOpenOverlay')).toHaveAttribute('aria-hidden', 'false');
  await expect(v2.locator('#quickOpenResults')).not.toContainText(/Ultima herramienta|Last tool|Recientes|Recent/i);
  await expect(v2.locator('#quickOpenResults')).toContainText('Favoritas');
  await v2.locator('#quickOpenInput').press('Escape');

  const sharedPrefs = await v2.evaluate(async () => chrome.storage.local.get(['sfocToolRecents', 'sfocWorkbenchPrefs']));
  expect(sharedPrefs.sfocToolRecents).toEqual({ recents: ['QueryExplorer'], pins: ['QueryExplorer'] });
  expect(sharedPrefs.sfocWorkbenchPrefs.panelExpanded).toBe(true);
});

test('las favoritas se abren y se gestionan desde el título de la herramienta activa', async ({ extensionContext: context, extensionId, extensionWorker }) => {
  await setLocalStorage(extensionWorker, {
    sfocToolRecents: { recents: [], pins: ['QueryExplorer'] }
  });
  const page = await openExtensionPage(context, extensionId, 'code/code.html');
  await waitForCodeBoot(page);

  const favorites = page.locator('#workbenchCategory-favorites');
  await expect(favorites).toBeVisible();
  await favorites.click();
  await expect(page.locator('#workbenchSubbarRegion')).toHaveAttribute('aria-hidden', 'false');
  await expect(page.locator('#workbenchToolSubbar .workbench-tool-button')).toHaveCount(1);
  await expect(page.locator('.workbench-tool-favorite-star')).toHaveCount(0);

  await page.locator('#workbenchToolSubbar .workbench-tool-button').click();
  await expect(page.locator('body')).toHaveAttribute('data-workbench-workspace', 'query-explorer');
  const favoriteButton = page.locator('#workbenchToolFavoriteBtn');
  await expect(favoriteButton).toBeVisible();
  await expect(favoriteButton).toHaveAttribute('aria-pressed', 'true');

  await favoriteButton.click();
  await expect.poll(async () => {
    const saved = await page.evaluate(async () => chrome.storage.local.get('sfocToolRecents'));
    return saved.sfocToolRecents.pins;
  }).toEqual([]);
  await expect(page.locator('#workbenchCategory-favorites')).toBeHidden();
});

test('las favoritas agrupan las herramientas de un mismo espacio de trabajo', async ({ extensionContext: context, extensionId, extensionWorker }) => {
  await setLocalStorage(extensionWorker, {
    sfocToolRecents: { recents: [], pins: ['QuickEdit', 'LightningQuickEdit'] }
  });
  const page = await openExtensionPage(context, extensionId, 'code/code.html');
  await waitForCodeBoot(page);

  await page.locator('#workbenchCategory-favorites').click();
  await expect(page.locator('#workbenchToolSubbar .workbench-tool-button')).toHaveCount(1);
  await expect(page.locator('#workbenchToolSubbar .workbench-tool-button')).toHaveAttribute('data-workspace-id', 'code-studio');
  await page.locator('#workbenchToolSubbar .workbench-tool-button').click();
  await expect(page.locator('#workbenchToolFavoriteBtn')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#workbenchTab-code-studio-lwc-aura').click();
  await expect(page.locator('#workbenchToolFavoriteBtn')).toHaveAttribute('aria-pressed', 'true');
});

test('el favorito de una sección se refleja en todas sus pestañas', async ({ extensionContext: context, extensionId, extensionWorker }) => {
  await setLocalStorage(extensionWorker, {
    sfocToolRecents: { recents: [], pins: ['QuickEdit'] }
  });
  const page = await openExtensionPage(context, extensionId, 'code/code.html');
  await waitForCodeBoot(page);

  await page.locator('#workbenchCategory-favorites').click();
  await page.locator('#workbenchToolSubbar .workbench-tool-button').click();
  await expect(page.locator('#workbenchToolFavoriteBtn')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#workbenchTab-code-studio-lwc-aura').click();
  await expect(page.locator('#workbenchToolFavoriteBtn')).toHaveAttribute('aria-pressed', 'true');
});

test('la Home adapta sus capacidades a sfoc_feature_controls', async ({ extensionContext: context, extensionId, extensionWorker }) => {
  const hiddenOperations = [
    'DebugLogBrowser', 'EventMonitor', 'EnvironmentStatus', 'OrgLimits', 'DeployStatus',
    'BulkJobMonitor', 'SetupAuditTrail', 'FieldHistory', 'DataWorkbench'
  ];
  await setLocalStorage(extensionWorker, {
    sfocFeatureControlsCache: {
      version: 1,
      rootVersionTarget: null,
      global: null,
      modes: {},
      tools: Object.fromEntries(hiddenOperations.map((toolId) => [toolId, { hidden: true }])),
      metadataTypes: {},
      actions: {}
    }
  });

  const page = await openExtensionPage(context, extensionId, 'code/code.html');
  await waitForCodeBoot(page);
  // Las herramientas ocultas por feature controls no se ofrecen en la Home; el resto sí.
  const cards = page.locator('#workbenchCapabilityGrid .workbench-tool-card');
  await expect(cards.first()).toBeVisible();
  const titles = await cards.locator('.workbench-tool-card-title').allTextContents();
  expect(titles.length).toBeGreaterThan(0);
  for (const hidden of ['Debug Log Browser', 'Event Monitor', 'Org Limits', 'Deploy Status', 'Bulk Job Monitor', 'Field History', 'Dashboard de Límites', 'Historial de campos']) {
    expect(titles.join('|')).not.toContain(hidden);
  }
  expect(titles.join('|')).toMatch(/Comparator|Comparador/);
  // Con todas sus herramientas ocultas, la sección de operaciones desaparece del catálogo.
  const sections = await page.locator('#workbenchCapabilityGrid .workbench-tool-catalog-section h3').allTextContents();
  expect(sections.join('|')).not.toMatch(/Operations|Operaciones/);
  await expect(page.locator('#workbenchCategory-monitoring')).toBeHidden();
});

test('barra superior, subbarra, herramientas sin vistas y command palette son operables por teclado', async ({ extensionContext: context, extensionId }) => {
  const page = await openExtensionPage(context, extensionId, 'code/code.html');
  await waitForCodeBoot(page);
  await expect(page.locator('#workbenchShell')).toBeVisible();
  await expect(page.locator('.workbench-category-button')).toHaveCount(7);

  await page.locator('#workbenchMarketingPrimaryCta').click();
  await expect(page.locator('body')).toHaveAttribute('data-workbench-workspace', 'comparator');
  await expect.poll(async () => {
    const width = await page.locator('.sidebar').evaluate((element) => element.getBoundingClientRect().width);
    return width;
  }).toBeGreaterThan(260);
  await expect(page.locator('#workbenchSubbarRegion')).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('#workbenchOrgContext')).toHaveCount(0);
  await expect(page.locator('.org-dropdown-left .org-cd-trigger')).toBeVisible();
  await expect(page.locator('.org-dropdown-right .org-cd-trigger')).toBeVisible();
  await page.locator('#workbenchCategory-home').click();
  await expect(page.locator('#workbenchMarketingHero')).toBeVisible();

  const comparator = page.locator('#workbenchCategory-comparator');
  await comparator.click();
  await expect(page.locator('body')).toHaveAttribute('data-workbench-workspace', 'comparator');
  await expect(page.locator('#workbenchSubbarRegion')).toHaveAttribute('aria-hidden', 'true');
  await expect(comparator).not.toHaveAttribute('aria-expanded');
  await expect.poll(() => page.evaluate(() => Object.fromEntries(new URL(location.href).searchParams))).toMatchObject({
    nav: 'comparator', op: 'Comparator'
  });
  await page.locator('#workbenchCategory-home').click();
  await expect(page.locator('#workbenchContextTitle')).toHaveText('Inicio');

  const development = page.locator('#workbenchCategory-development');
  await development.click();
  await expect(page.locator('#workbenchSubbarRegion')).toHaveAttribute('aria-hidden', 'false');
  await expect(page.locator('#workbenchToolSubbar .workbench-tool-button')).toHaveCount(8);
  const apexWorkspaceButton = page.getByRole('button', { name: /Calidad Apex/ });
  await apexWorkspaceButton.click();
  await expect(page.locator('#workbenchSubbarRegion')).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('body')).toHaveAttribute('data-workbench-tab', 'main');
  await expect(page.locator('#workbenchWorkspaceTabs')).toHaveCount(0);
  await expect(page.locator('[data-action-id="apex-run"]')).toBeHidden();
  await expect(page.locator('[data-action-id="apex-select-run"]')).toBeVisible();
  await page.locator('[data-action-id="apex-select-run"]').click();
  await expect(page.locator('#apexTestsRunnerView')).toBeVisible();
  await expect(page.locator('[data-action-id="apex-select-run"]')).toBeHidden();
  await expect(page.locator('[data-action-id="apex-run"]')).toBeVisible();
  await page.locator('#apexTestsBackToHubBtn').click();
  await expect(page.locator('#apexTestsHubView')).toBeVisible();
  await expect(page.locator('[data-action-id="apex-run"]')).toBeHidden();
  await expect(page.locator('[data-action-id="apex-select-run"]')).toBeVisible();

  await development.click();
  await page.getByRole('button', { name: /Editar código/ }).click();
  await expect(page.locator('body')).toHaveAttribute('data-workbench-workspace', 'code-studio', { timeout: 500 });
  await development.click();
  await page.getByRole('button', { name: /Calidad Apex/ }).click();
  await expect(page.locator('body')).toHaveAttribute('data-workbench-workspace', 'apex-quality', { timeout: 500 });

  await development.click();
  await development.click();
  await expect(page.locator('#workbenchSubbarRegion')).toHaveAttribute('aria-hidden', 'true');
  await development.click();
  await page.locator('#workbenchCategory-analysis').click();
  await expect(page.locator('#workbenchToolSubbar')).toContainText('Analizar permisos');
  await page.locator('#workbenchCategory-analysis').press('Escape');
  await expect(page.locator('#workbenchSubbarRegion')).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('#workbenchCategory-analysis')).toBeFocused();

  await development.click();
  await expect(page.locator('#workbenchSubbarRegion')).toHaveAttribute('aria-hidden', 'false');
  await page.locator('#workbenchContextHeader').click({ position: { x: 8, y: 8 } });
  await expect(page.locator('#workbenchSubbarRegion')).toHaveAttribute('aria-hidden', 'true');

  await page.keyboard.press('Control+K');
  await expect(page.locator('#quickOpenOverlay')).toHaveAttribute('aria-hidden', 'false');
  await expect(page.locator('#quickOpenInput')).toBeFocused();
  await page.locator('#quickOpenInput').fill('Query');
  await page.waitForTimeout(350);
  await expect(page.locator('#quickOpenResults .quick-open-item').first()).toBeVisible();
  await page.locator('#quickOpenInput').press('ArrowDown');
  await expect(page.locator('#quickOpenInput')).toHaveAttribute('aria-activedescendant', /quickOpenResult-/);
  await page.locator('#quickOpenInput').press('Escape');
  await expect(page.locator('#quickOpenOverlay')).toHaveAttribute('aria-hidden', 'true');

});

test('Calidad Apex, Logs y trazas y Metadata Dependencies no renderizan vistas internas', async ({
  extensionContext: context,
  extensionId
}) => {
  const page = await openExtensionPage(context, extensionId, 'code/code.html?nav=development&op=ApexTests');
  for (const route of [
    { nav: 'development', op: 'ApexTests', workspace: 'apex-quality', panel: 'apexTestsPanel', source: 'apexTestsOpenRunnerBtn', action: 'apex-select-run' },
    { nav: 'development', op: 'DebugLogBrowser', workspace: 'diagnostics', panel: 'debugLogBrowserPanel', source: 'debugLogBrowserViewTracesBtn', action: 'logs-view-traces' },
    { nav: 'analysis', op: 'DependencyExplorer', workspace: 'dependencies', panel: 'dependencyExplorerPanel', source: 'depExplorerAnalyzeBtn', action: 'dependencies-analyze' }
  ]) {
    await page.goto(`chrome-extension://${extensionId}/code/code.html?nav=${route.nav}&op=${route.op}`);
    await waitForCodeBoot(page);
    await expect(page.locator('body')).toHaveAttribute('data-workbench-workspace', route.workspace);
    await expect(page.locator('body')).toHaveAttribute('data-workbench-tab', 'main');
    await expect(page.locator('#workbenchWorkspaceTabs')).toHaveCount(0);
    await expect(page.locator(`#${route.panel}`)).toBeVisible();
    await expect(page.locator(`#${route.source}`)).toBeHidden();
    await expect(page.locator(`[data-action-id="${route.action}"]`)).toBeVisible();
  }
  await expect(page.locator('#dependencyExplorerGraphHost')).toHaveCount(0);
  await expect(page.locator('#debugLogViewTracesInlineHost')).toHaveCount(0);
});

const legacyRoutes = [
  ['comparator', 'Comparator', 'comparator', 'main', 'standardComparePanel'],
  ['development', 'ApexTests', 'apex-quality', 'main', 'apexTestsPanel'],
  ['development', 'ApexCoverageCompare', 'apex-coverage', 'main', 'apexCoverageComparePanel'],
  ['development', 'QuickEdit', 'code-studio', 'apex-vf', 'quickEditPanel'],
  ['development', 'LightningQuickEdit', 'code-studio', 'lwc-aura', 'lightningQuickEditPanel'],
  ['development', 'AnonymousApex', 'anonymous-apex', 'main', 'anonymousApexPanel'],
  ['development', 'QueryExplorer', 'query-explorer', 'main', 'queryExplorerPanel'],
  ['development', 'RestExplorer', 'rest-explorer', 'main', 'restExplorerPanel'],
  ['development', 'DebugLogBrowser', 'diagnostics', 'main', 'debugLogBrowserPanel'],
  ['development', 'EventMonitor', 'event-monitor', 'main', 'eventMonitorPanel'],
  ['analysis', 'FieldDependency', 'field-dependency', 'main', 'fieldDependencyPanel'],
  ['analysis', 'DependencyExplorer', 'dependencies', 'main', 'dependencyExplorerPanel'],
  ['analysis', 'PermissionDiff', 'security-access', 'main', 'permissionDiffPanel'],
  ['analysis', 'CustomSettingsCompare', 'data-compare', 'custom-settings', 'customSettingsComparePanel'],
  ['analysis', 'CustomMetadataCompare', 'data-compare', 'custom-metadata', 'customMetadataComparePanel'],
  ['analysis', 'RecordCompare', 'data-compare', 'records', 'recordComparePanel'],
  ['analysis', 'ObjectDescribe', 'object-describe', 'main', 'objectDescribePanel'],
  ['development', 'DataWorkbench', 'data-workbench', 'main', 'dataWorkbenchPanel'],
  ['monitoring', 'EnvironmentStatus', 'org-environments', 'main', 'environmentStatusPanel'],
  ['monitoring', 'OrgLimits', 'org-limits', 'main', 'orgLimitsPanel'],
  ['monitoring', 'DeployStatus', 'deploy-status', 'main', 'deployStatusPanel'],
  ['monitoring', 'BulkJobMonitor', 'bulk-job-monitor', 'main', 'bulkJobMonitorPanel'],
  ['monitoring', 'SetupAuditTrail', 'setup-audit', 'main', 'setupAuditTrailPanel'],
  ['monitoring', 'FieldHistory', 'field-history', 'main', 'fieldHistoryPanel'],
  ['manifests', 'GeneratePackageXml', 'generate-package', 'main', 'generatePackageXmlPanel'],
  ['manifests', 'MetadataTypeCompare', 'metadata-type-compare', 'main', 'metadataTypeComparePanel']
];

test('los 26 Tool IDs conservan ruta, workspace, tab, titulo y panel visible', async ({ extensionContext: context, extensionId }) => {
  test.setTimeout(120_000);
  const page = await openExtensionPage(context, extensionId, 'code/code.html');
  const runtimeErrors = [];
  page.on('pageerror', (error) => runtimeErrors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') runtimeErrors.push(`console: ${message.text()}`);
  });
  for (const [nav, op, workspace, tab, panelId] of legacyRoutes) {
    const route = new URL(page.url());
    route.search = new URLSearchParams({ nav, op }).toString();
    await page.goto(route.href, { waitUntil: 'domcontentloaded' });
    await waitForCodeBoot(page);
    await expect(page.locator('body'), `${op}: workspace`).toHaveAttribute('data-workbench-workspace', workspace);
    await expect(page.locator('body'), `${op}: tab`).toHaveAttribute('data-workbench-tab', tab);
    await expect(page.locator('#typeSelect'), `${op}: Tool ID`).toHaveValue(op);
    await expect(page.locator('#workbenchContextTitle'), `${op}: titulo contextual`).not.toHaveText('');
    await expect(page.locator(`#${panelId}`), `${op}: panel`).toBeVisible();
  }
  expect(runtimeErrors).toEqual([]);
});

test('atrás/adelante y estado interno conservan el workspace', async ({ extensionContext: context, extensionId }) => {
  const page = await openExtensionPage(context, extensionId, 'code/code.html?nav=development&op=QueryExplorer');
  await waitForCodeBoot(page);
  await expect(page.locator('body')).toHaveAttribute('data-workbench-workspace', 'query-explorer');
  await page.locator('#workbenchCategory-development').click();
  await expect(page.locator('#workbenchToolSubbar')).toContainText('Editar código');
  await page.getByRole('button', { name: /Editar código/ }).click();
  await expect(page.locator('body')).toHaveAttribute('data-workbench-workspace', 'code-studio');
  await expect(page).toHaveURL(/op=QuickEdit/);
  await page.goBack();
  await expect(page).toHaveURL(/op=QueryExplorer/);
  await expect(page.locator('body')).toHaveAttribute('data-workbench-workspace', 'query-explorer');
  await page.goForward();
  await expect(page).toHaveURL(/op=QuickEdit/);
  await expect(page.locator('body')).toHaveAttribute('data-workbench-workspace', 'code-studio');
});

test('reiniciar el service worker conserva modo, preferencias y ruta', async ({ extensionContext: context, extensionId }) => {
  const page = await openExtensionPage(context, extensionId, 'code/code.html?nav=analysis&op=PermissionDiff');
  await waitForCodeBoot(page);
  await expect(page.locator('body')).toHaveAttribute('data-workbench-workspace', 'security-access');
  const session = await context.newCDPSession(page);
  await session.send('ServiceWorker.enable');
  await session.send('ServiceWorker.stopAllWorkers');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForCodeBoot(page);
  const response = await page.evaluate(async () => chrome.runtime.sendMessage({ type: 'listSavedOrgs' }));
  expect(response?.ok).not.toBe(false);
  const activeWorkers = context.serviceWorkers();
  expect(activeWorkers.length).toBeGreaterThan(0);
  await expect(activeWorkers.at(-1).evaluate(() => 'running')).resolves.toBe('running');
  await expect(page.locator('body')).toHaveAttribute('data-ui-mode', 'v2');
  await expect(page.locator('body')).toHaveAttribute('data-workbench-workspace', 'security-access');
  const stored = await page.evaluate(async () => chrome.storage.local.get(['sfocUiMode', 'sfocWorkbenchPrefs']));
  expect(stored.sfocUiMode).toBe('v2');
  expect(stored.sfocWorkbenchPrefs.panelExpanded).toBe(true);
});

test('reflow, tema y WCAG A/AA del shell', async ({ extensionContext: context, extensionId }) => {
  const page = await openExtensionPage(context, extensionId, 'code/code.html');
  await waitForCodeBoot(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(page.locator('#workbenchShell')).toBeVisible();
  await expect(page.locator('#workbenchOpenCommandPalette')).toHaveCount(0);
  await page.locator('#workbenchCategory-home').click();
  await expect(page.locator('#workbenchMarketingHero')).toBeVisible();

  // 640 CSS px reproduce el reflow de un viewport de 1280 px con zoom al 200 %.
  await page.setViewportSize({ width: 640, height: 450 });
  const shellFitsViewport = await page.locator('#workbenchShell').evaluate((shell) => (
    shell.getBoundingClientRect().right <= window.innerWidth
  ));
  expect(shellFitsViewport).toBe(true);
  const landingFitsViewport = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(landingFitsViewport).toBe(true);
  const primaryCtaHeight = await page.locator('#workbenchMarketingPrimaryCta').evaluate((button) => (
    button.getBoundingClientRect().height
  ));
  expect(primaryCtaHeight).toBeGreaterThanOrEqual(44);
  const categoryBarScrolls = await page.locator('#workbenchCategoryNav').evaluate((nav) => nav.scrollWidth > nav.clientWidth);
  expect(categoryBarScrolls).toBe(true);
  await page.locator('#workbenchCategory-development').click();
  const toolBarScrolls = await page.locator('.workbench-subbar-overflow').evaluate((nav) => nav.scrollWidth > nav.clientWidth);
  expect(toolBarScrolls).toBe(true);

  await page.setViewportSize({ width: 1440, height: 900 });
  const categoryCenterOffset = await page.locator('#workbenchCategoryNav').evaluate((nav) => {
    const buttons = [...nav.querySelectorAll('.workbench-category-button')];
    const first = buttons[0].getBoundingClientRect();
    const last = buttons.at(-1).getBoundingClientRect();
    return Math.abs(((first.left + last.right) / 2) - (window.innerWidth / 2));
  });
  expect(categoryCenterOffset).toBeLessThan(2);
  const subbarCenterOffset = await page.locator('#workbenchToolSubbar').evaluate((nav) => {
    const buttons = [...nav.querySelectorAll('.workbench-tool-button')];
    const first = buttons[0].getBoundingClientRect();
    const last = buttons.at(-1).getBoundingClientRect();
    return Math.abs(((first.left + last.right) / 2) - (window.innerWidth / 2));
  });
  expect(subbarCenterOffset).toBeLessThan(2);

  await page.evaluate(async () => chrome.storage.local.set({ soc_language: 'en' }));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForCodeBoot(page);
  await expect(page.locator('#workbenchCategory-development')).toContainText('Development');

  await page.locator('#workbenchThemeBtn').click();
  await expect(page.locator('html')).toHaveAttribute('data-ui-theme', 'light');
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .include('#workbenchShell')
    .include('#workbenchContextHeader')
    .include('#appLandingPanel')
    .analyze();
  expect(results.violations).toEqual([]);
});

test('la UI no solicita scripts, estilos, fuentes ni iconos remotos', async ({ extensionContext: context, extensionId }) => {
  const page = await context.newPage();
  const remoteUiRequests = [];
  page.on('request', (request) => {
    if (!['script', 'stylesheet', 'font', 'image'].includes(request.resourceType())) return;
    if (!request.url().startsWith(`chrome-extension://${extensionId}/`) && !request.url().startsWith('data:')) {
      remoteUiRequests.push(request.url());
    }
  });
  await page.goto(`chrome-extension://${extensionId}/code/code.html`);
  await waitForCodeBoot(page);
  expect(remoteUiRequests).toEqual([]);
});
