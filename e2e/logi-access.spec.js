import { expect, openExtensionPage, test } from './extension.fixture.js';

test('Logi access controls persist and isolate org permissions', async ({ extensionContext, extensionId }) => {
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  await page.evaluate(async () => {
    await chrome.storage.local.remove('sfoc_logi_access_settings_v1');
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message?.type === 'aiAdvisor:getConfig') return { ok: true, config: { enabled: true, operational: true, showButton: true } };
      if (message?.type === 'aiAdvisor:getSessionIteration') return { ok: true, iteration: 0 };
      return original(message, ...rest);
    };
    const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
    window.openAccessTest = (orgId) => openLogiAdvisor({
      getParsed: () => ({}), getRawContent: () => '', getComparisonContext: () => ({}),
      surface: { id: 'logi.apex-tests', toolId: 'ApexTests', actionIds: ['explain_test_failure'], getOrgId: () => orgId },
      payload: { logId: `surface:logi.apex-tests:${orgId}`, title: 'Tests', surfaceId: 'logi.apex-tests', toolId: 'ApexTests', orgId }
    });
    await window.openAccessTest('orgA');
  });
  const modal = page.locator('.logi-advisor-modal:not([hidden])');
  await expect(modal).toBeVisible();
  await expect(modal.locator('#logiAdvisorSuggestions + #logiAdvisorAccess')).toHaveCount(1);
  const trigger = modal.locator('#logiAdvisorAccess > summary');
  await expect(trigger).toHaveAttribute('data-mode', 'edit');
  const initialIcon = await trigger.locator('svg').first().innerHTML();
  const initialColor = await trigger.evaluate((node) => getComputedStyle(node).color);
  const aligned = await modal.evaluate((node) => {
    const quick = node.querySelector('#logiAdvisorSuggestions').getBoundingClientRect();
    const access = node.querySelector('#logiAdvisorAccess > summary').getBoundingClientRect();
    return Math.abs((quick.top + quick.height / 2) - (access.top + access.height / 2));
  });
  expect(aligned).toBeLessThan(2);
  await trigger.click();
  const menu = modal.locator('.logi-advisor-access-menu');
  await expect(menu).toBeVisible();
  const fits = await menu.evaluate((node) => {
    const menuBox = node.getBoundingClientRect();
    const panelBox = node.closest('.logi-advisor-dialog').getBoundingClientRect();
    return menuBox.left >= panelBox.left && menuBox.right <= panelBox.right;
  });
  expect(fits).toBe(true);
  const preset = (name) => menu.locator(`[data-logi-preset="${name}"]`);
  await preset('read').check();
  await expect(trigger).toHaveAttribute('data-mode', 'read');
  expect(await trigger.locator('svg').first().innerHTML()).not.toBe(initialIcon);
  expect(await trigger.evaluate((node) => getComputedStyle(node).color)).not.toBe(initialColor);
  await preset('confirm').check();
  await expect(trigger).toHaveAttribute('data-mode', 'confirm');
  expect(await page.evaluate(async () => {
    const { isLogiAccessAllowed } = await import('./lib/logi/logiAccessSettings.js');
    return [await isLogiAccessAllowed('warning', 'orgA'), await isLogiAccessAllowed('red', 'orgA'), await isLogiAccessAllowed('autoRed', 'orgA')];
  })).toEqual([true, true, false]);
  await preset('sandbox').check();
  await expect(trigger).toHaveAttribute('data-mode', 'sandbox');
  await modal.locator('.logi-advisor-dialog').evaluate((node) => { node.style.width = '340px'; });
  const narrow = await modal.evaluate((node) => {
    const composer = node.querySelector('.logi-advisor-composer').getBoundingClientRect();
    const quick = node.querySelector('#logiAdvisorSuggestions').getBoundingClientRect();
    const access = node.querySelector('#logiAdvisorAccess > summary').getBoundingClientRect();
    const send = node.querySelector('#logiAdvisorSend').getBoundingClientRect();
    return { aligned: Math.abs(quick.top + quick.height / 2 - access.top - access.height / 2), fits: access.right <= composer.right && send.right <= composer.right };
  });
  expect(narrow.aligned).toBeLessThan(2);
  expect(narrow.fits).toBe(true);
  await page.evaluate(() => window.openAccessTest('orgB'));
  await expect(trigger).toHaveAttribute('data-mode', 'edit');
  await page.evaluate(() => window.openAccessTest('orgA'));
  await expect(trigger).toHaveAttribute('data-mode', 'sandbox');
  await menu.locator('.logi-advisor-access-advanced > summary').click();
  const field = (name) => menu.locator(`[data-logi-access="${name}"]`);
  await expect(field('warning')).toBeChecked();
  await expect(field('autoWarning')).toBeEnabled();
  await expect(field('autoWarning')).toBeChecked();
  await field('red').uncheck();
  await expect(trigger).toHaveAttribute('data-mode', 'custom');
  await expect(field('autoRed')).not.toBeChecked();
  await field('edit').uncheck();
  await expect.poll(() => page.evaluate(async () => {
    const { isLogiAccessAllowed } = await import('./lib/logi/logiAccessSettings.js');
    return [await isLogiAccessAllowed('warning', 'orgA'), await isLogiAccessAllowed('autoWarning', 'orgA'), await isLogiAccessAllowed('edit')];
  })).toEqual([true, true, false]);

  await page.evaluate(() => window.openAccessTest('orgB'));
  await expect(field('warning')).not.toBeChecked();
  await expect(field('edit')).not.toBeChecked();
  await page.evaluate(() => window.openAccessTest('orgA'));
  await expect(field('warning')).toBeChecked();
  await expect(field('autoWarning')).toBeChecked();
  await field('warning').uncheck();
  await expect(field('autoWarning')).toBeDisabled();
  await expect(field('autoWarning')).not.toBeChecked();
  await page.evaluate(() => window.openAccessTest(''));
  await expect(preset('confirm')).toBeDisabled();
  await expect(preset('sandbox')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(modal).toBeVisible();
  await expect(modal.locator('#logiAdvisorAccess')).not.toHaveAttribute('open', '');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(async () => {
    const { isLogiAccessAllowed } = await import('./lib/logi/logiAccessSettings.js');
    return [await isLogiAccessAllowed('warning', 'orgA'), await isLogiAccessAllowed('autoWarning', 'orgA'), await isLogiAccessAllowed('edit')];
  })).toEqual([false, false, false]);
});

test('previews masked samples and revokes their use in future turns', async ({ extensionContext, extensionId }) => {
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  await page.evaluate(async () => {
    const orgId = 'samples-org';
    const { saveLogiAccessPreset } = await import('./lib/logi/logiAccessSettings.js');
    await saveLogiAccessPreset({ orgId, preset: 'confirm' });
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.connect = () => { throw new Error('test fallback'); };
    window.sampleCalls = [];
    chrome.runtime.sendMessage = async (message, ...args) => {
      if (message.type === 'aiAdvisor:getConfig') return { ok: true, config: { enabled: true, operational: true, showButton: true } };
      if (['aiAdvisor:getSessionIteration', 'aiAdvisor:checkUsageLimits'].includes(message.type)) return { ok: true };
      if (message.type === 'aiAdvisor:chatTitle') return { ok: false };
      if (message.type === 'aiAdvisor:chat') {
        window.sampleCalls.push(structuredClone(message));
        const samples = JSON.stringify(message.initialContext).includes('Sample Account');
        return { ok: true, content: samples ? 'Found Sample Account' : 'Schema only', toolsSupported: true };
      }
      return send(message, ...args);
    };
    const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
    const { buildLogiChatContext } = await import('./ui/logiSurfaceRuntime.js');
    const surface = { id: 'logi.query-explorer', toolId: 'QueryExplorer', actionIds: ['interpret_results'],
      dataClass: 'record-data', getOrgId: () => orgId,
      getContext: () => ({ count: 1, rows: [{ Name: 'Sample Account', Email: 'person@example.test' }] }) };
    await openLogiAdvisor(buildLogiChatContext(surface, 'interpret_results', {}));
  });
  const modal = page.locator('.logi-advisor-modal:not([hidden])');
  if (!await modal.locator('[data-surface-action=interpret_results]').isVisible()) await modal.locator('#logiAdvisorSuggestions').click();
  await modal.locator('[data-surface-action=interpret_results]').click();
  const preview = page.locator('dialog[open]');
  await expect(preview.locator('pre')).toContainText('Sample Account');
  await expect(preview.locator('pre')).toContainText('[email]');
  await expect(preview.locator('pre')).not.toContainText('person@example.test');
  expect(await page.evaluate(() => window.sampleCalls.length)).toBe(0);
  await preview.getByRole('button', { name: /Share masked sample|Compartir muestra enmascarada/ }).click();
  await expect(modal.locator('#logiAdvisorMessageList')).toContainText('Found Sample Account');
  await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
  await modal.locator('#logiAdvisorContext').click();
  await preview.getByRole('button', { name: /Revoke consent|Revocar el permiso/ }).click();
  await modal.locator('#logiAdvisorInput').fill('Explain the columns');
  await modal.locator('#logiAdvisorSend').click();
  await expect(modal.locator('#logiAdvisorMessageList')).toContainText('Schema only');
  const calls = await page.evaluate(() => window.sampleCalls);
  expect(calls[0].recordShares).toHaveLength(1);
  expect(JSON.stringify(calls[1])).not.toContain('Sample Account');
  await expect(modal.locator('#logiAdvisorMessageList')).toContainText('Found Sample Account');
});
