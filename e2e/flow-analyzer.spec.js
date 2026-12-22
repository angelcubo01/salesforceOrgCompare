import { expect, openExtensionPage, test, waitForCodeBoot } from './extension.fixture.js';

test('Flow Analyzer compares two environments and keeps selection across views', async ({ extensionContext, extensionId }) => {
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  await page.evaluate(async () => {
    await chrome.storage.local.set({ sfocUiMode: 'v2', sfocOnboardingSeen: { tools: { FlowAnalyzer: true, Comparator: true }, helpOpened: true, telemetryNoticeDismissed: true, firstInstallWelcomeDismissed: true } });
    const savedOrgs = Object.fromEntries(['pro','uat'].map(id => [id, { id, label:id.toUpperCase(), instanceUrl:`https://${id}.example.my.salesforce.com`, apiVersion:'63.0' }]));
    await chrome.storage.sync.set({ savedOrgs, savedOrderOrgs:['pro','uat'], savedOrgOrder:['pro','uat'] });
  });
  await page.goto(`chrome-extension://${extensionId}/code/code.html?op=Comparator&left=pro&right=uat`, { waitUntil:'domcontentloaded' });
  await waitForCodeBoot(page);
  await page.evaluate(async () => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    window.flowReads = [];
    window.flowUsage = [];
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message?.type === 'usage:log' && message.entry?.artifactType === 'FlowAnalyzer') window.flowUsage.push(message.entry);
      if (message?.type !== 'flowAnalyzer:read') return original(message, ...rest);
      window.flowReads.push(message);
      const target = message.orgId === 'uat';
      if (message.kind === 'catalog') return { ok:true, records:[{ Id:target?'defU':'defP', DeveloperName:'Order', MasterLabel:'Order flow', ActiveVersionId:target?'v19':'v12' }] };
      if (message.kind === 'versions') return { ok:true, records:[
        { Id:target?'v19':'v12', VersionNumber:target?19:12, Status:'Active' },
        ...(target ? [] : [{ Id:'v11', VersionNumber:11, Status:'Obsolete' }])
      ] };
      if (message.kind === 'metadata') {
        const branches = Array.from({ length: 32 }, (_, index) => ({
          name: `Queue_${index}`, label: `Queue ${index}`, connector: { targetReference: `Route_${index}` },
          conditions: [{ leftValueReference:'QueueId', operator:'EqualTo', rightValue:{ numberValue:index } }]
        }));
        return { ok:true, metadata:{
        start:{ filters:[{ field:'Status', value:target?'Closed':'Open' }], connector:{ targetReference:'Loop' },
          scheduledPaths:[{ name:'Later', connector:{ targetReference:'Routing' } }] },
        loops:[{ name:'Loop', collectionReference:'OrderRows', nextValueConnector:{ targetReference:target?'Update':'Done' }, noMoreValuesConnector:{ targetReference:'Done' } }],
        ...(target ? { recordUpdates:[{ name:'Update', connector:{ targetReference:'Loop' } }] } : {}),
        decisions:[{ name:'Routing', rules:branches }],
        assignments:[{ name:'Done' }, ...branches.map(({ connector }) => ({
          name: connector.targetReference, connector: { targetReference:'Done' }
        }))],
        variables:[{ name:'OrderRows', dataType:'SObject', isCollection:true }],
        customProperties:[{ name:'ExampleProperty', value:{ stringValue:'Example' } }]
        } };
      }
    };
  });
  await page.locator('#workbenchCategory-analysis').click();
  await page.locator('#workbenchToolSubbar [data-workspace-id="flow-analyzer"]').click();
  await expect(page.locator('#flowAnalyzerPanel')).toBeVisible();
  await expect(page.locator('.org-dropdown-right')).toBeHidden();
  await expect(page.locator('#faRightVersionWrap')).toBeHidden();
  await page.locator('#workbenchHelpBtn').click();
  await expect(page.locator('#appHelpModalTitle')).toHaveText(/Flow Analyzer/);
  await page.locator('#appHelpModalTourBtn').click();
  await expect(page.locator('.driver-popover-title')).toContainText('Flow Analyzer');
  await page.locator('.sfoc-driver-skip').click();
  const compareToggle = page.locator('.workbench-tool-comparison-toggle[data-source-id="flowAnalyzerCompareToggle"]');
  await expect(compareToggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#faMode option')).toHaveCount(2);
  await expect(page.locator('#faFlow option')).toHaveCount(2);
  await page.locator('#faFlow').selectOption('defP');
  await expect(page.locator('#faLeftVersion')).toHaveValue('v12');
  await page.locator('#faMode').selectOption('same');
  await expect(page.locator('#faLeftVersion')).toHaveValue('v11');
  await expect(page.locator('#faRightVersion')).toHaveValue('v12');
  await expect(page.locator('.org-dropdown-right')).toBeHidden();
  await compareToggle.click();
  await expect(compareToggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.org-dropdown-right')).toBeVisible();
  await expect(page.locator('#faMode')).toBeHidden();
  await expect(page.locator('#faFlow')).toHaveValue('defP');
  await expect(page.locator('#faLeftVersion')).toHaveValue('v12');
  await expect(page.locator('#faRightVersion')).toHaveValue('v19');
  await expect(page.locator('.fa-graph canvas').first()).toBeVisible();
  await expect(page.locator('.fa-overview')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.flowUsage.some(entry => entry.success && entry.descriptor.section === 'cross'))).toBe(true);
  const usage = await page.evaluate(() => window.flowUsage);
  expect(usage.some(entry => entry.phase === 'analyze' && entry.descriptor.section === 'single')).toBe(true);
  expect(usage.some(entry => entry.phase === 'compare' && entry.descriptor.section === 'same')).toBe(true);
  expect(JSON.stringify(usage)).not.toMatch(/OrderRows|ExampleProperty|Queue_0|Routing/);
  await page.locator('.fa-explorer-tabs button').filter({ hasText:/Resources|Recursos/ }).click();
  await page.locator('#faFilter').fill('ExampleProperty');
  await page.locator('[data-fa-key="customProperties:ExampleProperty"]').click();
  await expect(page.locator('.fa-selected-title')).toHaveText('ExampleProperty');
  const details = page.locator('.fa-details');
  const raw = details.locator('details').filter({ has: page.locator('summary').filter({ hasText:/Element JSON|JSON del elemento/ }) });
  await expect(details.locator('details[open] summary').filter({ hasText:/Element information|Información del elemento/ }).first()).toBeVisible();
  await expect(raw.first()).not.toHaveAttribute('open', '');

  await page.locator('.fa-explorer-tabs button').filter({ hasText:/Changes|Cambios/ }).click();
  await page.locator('#faFilter').fill('Update');
  await page.locator('[data-fa-key="recordUpdates:Update"]').click();
  await expect(page.locator('.fa-selected-title')).toHaveText('Update');
  const graph = page.locator('.fa-graph');
  await graph.scrollIntoViewIfNeeded();
  const box = await graph.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 135, y + 35, { steps: 10 });
  await page.mouse.up();
  // Changing the search leaves the same canvas and the dragged node in place.
  await page.locator('#faFilter').fill('');
  await page.getByRole('button', { name:/Clear selection|Quitar selección/ }).click();
  await expect(page.locator('.fa-selected-title')).toHaveCount(0);
  await page.mouse.click(x + 135, y + 35);
  await expect(page.locator('.fa-selected-title')).toHaveText('Update');
  await page.getByRole('button', { name:/Isolate connections|Aislar conexiones/ }).click();
  await expect(page.getByRole('button', { name:/Isolate connections|Aislar conexiones/ })).toHaveAttribute('aria-pressed', 'true');

  await page.locator('.fa-explorer-tabs button').filter({ hasText:/Elements|Elementos/ }).click();
  await page.locator('#faFilter').fill('Routing');
  await page.locator('[data-fa-key="decisions:Routing"]').click();
  await expect(details.locator('details[open] > summary').filter({ hasText:/^Outgoing|^Salidas/ })).toHaveCount(0);
  const branch = details.locator('.fa-outcome').first();
  await expect(branch.locator('.fa-field-row')).toBeVisible();
  await expect(branch.locator('.fa-operator')).toHaveText(/Equals|Es igual a/);
  await expect(branch.locator('.fa-facts')).toContainText('Queue_0');
  await expect(branch.locator('.fa-field-row .fa-value')).toHaveText('0');
  await details.getByRole('button', { name:/Collapse all|Plegar todo/ }).click();
  await expect(details.locator('details[open]')).toHaveCount(0);

  await page.locator('#faFilter').fill('');
  await page.locator('.fa-explorer-tabs button').filter({ hasText:/Changes|Cambios/ }).click();
  await page.locator('[data-fa-key="start:$start"]').click();
  await expect(details.locator('.fa-field-row .fa-value').first()).toHaveText('Open');
  await expect(details.locator('.fa-field-row .fa-value').first()).toBeVisible();
  await expect(details.locator('pre')).toHaveCount(0);
  const logi = await page.evaluate(async () => {
    const { getLogiSurface } = await import('../shared/logi/logiSurfaces.js');
    const surface = getLogiSurface('logi.flow-analyzer');
    return { scope: surface.getScopeOrgIds(), context: surface.getContext() };
  });
  expect(logi.scope).toEqual(['pro', 'uat']);
  expect(logi.context).toMatchObject({ available: true, mode: 'cross', source: { elements: 36 }, target: { elements: 37 } });
  expect(JSON.stringify(logi.context)).not.toMatch(/OrderRows|ExampleProperty|Open|Closed|Routing/);
  const before = await page.evaluate(() => window.flowReads.filter(x => x.kind === 'metadata').length);
  await page.locator('.fa-property').filter({ hasText:'filters[0].value' }).click();
  await expect(page.locator('.monaco-diff-editor')).toBeVisible({ timeout:15000 });
  expect(await page.evaluate(() => window.flowReads.filter(x => x.kind === 'metadata').length)).toBe(before);
  await compareToggle.click();
  await expect(compareToggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.org-dropdown-right')).toBeHidden();
  await expect(page.locator('#faMode')).toBeVisible();
  await expect(page.locator('#faMode')).toHaveValue('same');
  await expect(page.locator('#faFlow')).toHaveValue('defP');
});

test('Flow Analyzer ignores an obsolete response and reports protected metadata', async ({ extensionContext, extensionId }) => {
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  await page.evaluate(async () => {
    await chrome.storage.local.set({ sfocOnboardingSeen:{ tools:{ FlowAnalyzer:true, Comparator:true }, helpOpened:true, telemetryNoticeDismissed:true, firstInstallWelcomeDismissed:true } });
    const org = { id:'source', label:'Source', instanceUrl:'https://source.example.my.salesforce.com', apiVersion:'63.0' };
    await chrome.storage.sync.set({ savedOrgs:{ source:org }, savedOrderOrgs:['source'], savedOrgOrder:['source'] });
  });
  await page.goto(`chrome-extension://${extensionId}/code/code.html?op=Comparator&left=source`, { waitUntil:'domcontentloaded' });
  await waitForCodeBoot(page);
  await page.evaluate(async () => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    window.flowUsage = [];
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message?.type === 'usage:log' && message.entry?.artifactType === 'FlowAnalyzer') window.flowUsage.push(message.entry);
      if (message?.type !== 'flowAnalyzer:read') return original(message, ...rest);
      if (message.kind === 'catalog') return { ok:true, records:[{ Id:'a', DeveloperName:'A', MasterLabel:'A' }, { Id:'b', DeveloperName:'B', MasterLabel:'B' }] };
      if (message.kind === 'versions' && message.id === 'a') return new Promise(resolve => { window.finishOld = () => resolve({ ok:true, records:[{ Id:'old', VersionNumber:1 }] }); });
      if (message.kind === 'versions') return { ok:true, records:[{ Id:'protected', VersionNumber:2 }] };
      return { ok:false, reason:'PROTECTED' };
    };
    const { navigateToModeAndTool } = await import('./ui/appModeNav.js');
    await navigateToModeAndTool('analysis', 'FlowAnalyzer', { userInitiated:true });
  });
  await expect(page.locator('#faFlow option')).toHaveCount(3);
  await page.locator('#faFlow').selectOption('a');
  await expect.poll(() => page.evaluate(() => typeof window.finishOld)).toBe('function');
  await page.locator('#faFlow').selectOption('b');
  await expect(page.locator('#faLeftVersion')).toHaveValue('protected');
  await expect(page.locator('#faStatus')).toContainText(/protected|protegidos/i);
  await expect.poll(() => page.evaluate(() => window.flowUsage.some(entry => entry.success === false && entry.reason === 'PROTECTED' && entry.phase === 'analyze'))).toBe(true);
  // A protected flow is an org restriction, not an extension fault: nothing is sent as a failure event.
  await expect.poll(() => page.evaluate(() => window.flowUsage.some(entry => entry.kind === 'extension_failure'))).toBe(false);
  await page.evaluate(() => window.finishOld());
  await expect(page.locator('#faLeftVersion')).toHaveValue('protected');
  await expect(page.locator('#faStatus')).toContainText(/protected|protegidos/i);
});
