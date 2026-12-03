import { expect, openExtensionPage, test } from './extension.fixture.js';

test('Logi access controls persist and isolate org permissions', async ({ extensionContext, extensionId }) => {
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  await page.evaluate(async () => {
    await chrome.storage.local.remove('sfoc_logi_access_settings_v1');
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message?.type === 'aiAdvisor:getConfig') return { config: { enabled: true, operational: true, showButton: true } };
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
