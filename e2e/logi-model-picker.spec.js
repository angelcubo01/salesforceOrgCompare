import { expect, openExtensionPage, test } from './extension.fixture.js';

test('model picker switches Free and configured BYOK providers without mixing selections', async ({ extensionContext, extensionId }) => {
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  await page.evaluate(async () => {
    const { setLang } = await import('../shared/i18n.js');
    setLang('en');
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    window.modelConfig = {
      enabled: true, operational: true, showButton: true, logiMode: 'free', modeFallback: false,
      allowedModes: ['free', 'byok'], modes: { free: { enabled: true }, byok: { enabled: true, allowModelPickerInChat: true, allowCustomModelId: true, allowedModels: [] } },
      userSettings: { logiProviderId: null, logiSelectedModelByProvider: {}, hasByokKey: false }
    };
    window.modelProviders = [
      { id: 'openai-card', provider: 'openai', name: 'OpenAI account', configured: true, model: 'gpt-4o', models: ['gpt-4o', 'gpt-4o-mini', ...Array.from({ length: 45 }, (_, i) => `model-${i}`)] },
      { id: 'gemini-card', provider: 'gemini', name: 'Gemini account', configured: true, model: 'gemini-2.5-flash', models: ['gemini-2.5-flash'] },
      { id: 'unconfigured', provider: 'openai', name: 'Draft provider', configured: true, model: '', models: ['draft-model'] }
    ];
    window.modelSaves = [];
    window.modelChats = [];
    chrome.runtime.connect = () => { throw new Error('test fallback'); };
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message?.type === 'aiAdvisor:getConfig') return { ok: true, config: structuredClone(window.modelConfig) };
      if (message?.type === 'logi:getSettings') return { ok: true, providers: structuredClone(window.modelProviders) };
      if (message?.type === 'aiAdvisor:getSessionIteration') return { ok: true, iteration: 0 };
      if (message?.type === 'aiAdvisor:checkUsageLimits') return { ok: true, remaining: { today: 12, month: 42, user: 90 }, max: { today: 20, month: 50, user: 100 } };
      if (message?.type === 'aiAdvisor:chat') { window.modelChats.push({ message, config: structuredClone(window.modelConfig) }); return { ok: true, content: 'Done.', iteration: 1, toolsSupported: true, localToolCalls: [] }; }
      if (message?.type === 'aiAdvisor:saveSettings') {
        window.modelSaves.push(structuredClone(message));
        if (window.failModelSwitch) return { ok: false, reason: 'LOGI_PROVIDER_NOT_CONFIGURED' };
        if (window.holdModelSwitch) await new Promise((resolve) => { window.releaseModelSwitch = resolve; });
        const cfg = window.modelConfig;
        cfg.logiMode = message.logiMode;
        cfg.userSettings.logiProviderId = message.logiProviderId || null;
        if (message.logiProviderId) {
          cfg.userSettings.logiSelectedModelByProvider[message.logiProviderId] = message.logiSelectedByokModel;
          cfg.userSettings.logiSelectedByokModel = message.logiSelectedByokModel;
          cfg.activeProvider = window.modelProviders.find((item) => item.id === message.logiProviderId)?.provider;
        } else cfg.activeProvider = null;
        return { ok: true, config: structuredClone(cfg) };
      }
      return original(message, ...rest);
    };
    const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
    await openLogiAdvisor({
      getParsed: () => ({}), getRawContent: () => '', getComparisonContext: () => ({}),
      surface: { id: 'logi.home', toolId: 'Home', actionIds: ['discover_tools'], getOrgId: () => null },
      payload: { logId: 'model-picker-test', title: 'Logi', surfaceId: 'logi.home', toolId: 'Home' }
    });
  });

  const modal = page.locator('.logi-advisor-modal:not([hidden])');
  const trigger = modal.locator('#logiAdvisorModel');
  const menu = modal.locator('#logiAdvisorModelMenu');
  await expect(trigger).toHaveAttribute('data-mode', 'free');
  await expect(trigger).toHaveAttribute('title', /Free/);
  await expect(trigger).toContainText('Automatic');
  await expect(trigger).not.toContainText('recommended');
  const usage = modal.locator('#logiAdvisorUsage');
  const usageTrigger = modal.locator('#logiAdvisorUsageButton');
  await expect(usageTrigger).toContainText('12 chats left today');
  await expect(usageTrigger).toContainText('0/10 iterations');
  await expect(modal.locator('#logiAdvisorUsageDetails')).toBeHidden();
  await usageTrigger.click();
  await expect(modal.locator('#logiAdvisorUsageDetails')).toContainText('12 of 20 remaining');
  await expect(modal.locator('#logiAdvisorUsageDetails')).toContainText('42 of 50 remaining');
  await modal.locator('.logi-advisor-dialog').evaluate((node) => { node.style.width = '340px'; });
  const usageFits = await usage.evaluate((node) => {
    const panel = node.closest('.logi-advisor-dialog').getBoundingClientRect();
    const summary = node.querySelector('summary').getBoundingClientRect();
    const details = node.querySelector('.logi-advisor-usage-details').getBoundingClientRect();
    return summary.right <= panel.right && details.right <= panel.right && details.left >= panel.left;
  });
  expect(usageFits).toBe(true);
  await modal.locator('.logi-advisor-dialog').evaluate((node) => { node.style.width = ''; });
  await page.keyboard.press('Escape');
  await expect(usage).not.toHaveAttribute('open', '');
  await expect(usageTrigger).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(modal.locator('#logiAdvisorUsageDetails')).toBeVisible();
  await modal.locator('.logi-advisor-header').click();
  await expect(usage).not.toHaveAttribute('open', '');
  await expect(modal.locator('#logiAdvisorModeBadge')).toHaveCount(0);
  await expect(modal.locator('select#logiAdvisorModel')).toHaveCount(0);
  await trigger.click();
  await expect(menu).toBeVisible();
  await expect(menu.locator('[data-model-kind="free"]')).toHaveText('Automatic✓');
  await expect(menu).toContainText('OpenAI account');
  await expect(menu).toContainText('Gemini account');
  await expect(menu).not.toContainText('Draft provider');
  await expect(menu.locator('#logiAdvisorModelSearch')).toHaveCount(0);
  await expect(menu).not.toContainText('Your provider');
  await expect(menu.locator('[data-model-id="model-44"]')).toHaveCount(1);
  const freeTone = await menu.locator('[data-model-kind="free"]').getAttribute('data-model-tone');
  const openAiTone = await menu.locator('[data-model-group="openai-card"][data-model-id="gpt-4o"]').getAttribute('data-model-tone');
  const geminiTone = await menu.locator('[data-model-group="gemini-card"][data-model-id="gemini-2.5-flash"]').getAttribute('data-model-tone');
  expect(new Set([freeTone, openAiTone, geminiTone]).size).toBe(3);
  const iconColors = await menu.locator('.logi-model-option-icon').evaluateAll((icons) => [icons[0], icons[1], icons.at(-1)].map((icon) => getComputedStyle(icon).color));
  expect(new Set(iconColors).size).toBe(3);
  await page.evaluate(() => { document.documentElement.dataset.uiTheme = 'light'; });
  const lightIconColors = await menu.locator('.logi-model-option-icon').evaluateAll((icons) => [icons[0], icons[1], icons.at(-1)].map((icon) => getComputedStyle(icon).color));
  expect(new Set(lightIconColors).size).toBe(3);
  await page.evaluate(() => { document.documentElement.dataset.uiTheme = 'dark'; });
  expect(await menu.locator('.logi-model-option-icon svg path').first().getAttribute('d')).toBe(await trigger.locator('svg path').first().getAttribute('d'));
  await expect(menu.locator('[data-model-kind="free"]')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.locator('[data-model-group="openai-card"][data-model-id="gpt-4o"]')).toBeFocused();
  await menu.locator('[data-model-group="openai-card"][data-model-id="gpt-4o-mini"]').click();
  await expect(trigger).toHaveAttribute('data-mode', 'byok');
  await expect(trigger).toHaveAttribute('data-model-tone', openAiTone);
  await expect(trigger).toHaveAttribute('title', /OpenAI account/);
  await expect(trigger).toContainText('4o Mini');
  await expect(menu).toBeHidden();

  await modal.locator('#logiAdvisorInput').fill('Explain this.');
  await modal.locator('#logiAdvisorSend').click();
  await expect.poll(() => page.evaluate(() => window.modelChats.length)).toBe(1);
  const firstChat = await page.evaluate(() => window.modelChats[0]);
  expect(firstChat.message.selectedModel).toBeUndefined();
  expect(firstChat.config.userSettings.logiSelectedModelByProvider['openai-card']).toBe('gpt-4o-mini');
  await expect(modal.locator('#logiAdvisorStop')).toBeHidden();

  await trigger.click();
  await menu.locator('[data-model-group="gemini-card"][data-model-id="gemini-2.5-flash"]').click();
  await expect(trigger).toHaveAttribute('data-model-tone', geminiTone);
  await expect(trigger).toHaveAttribute('title', /Gemini account/);
  await trigger.click();
  await menu.locator('[data-model-kind="free"]').click();
  await expect(trigger).toHaveAttribute('data-mode', 'free');
  await expect(trigger).toHaveAttribute('data-model-tone', freeTone);
  await modal.locator('#logiAdvisorInput').fill('Explain again.');
  await modal.locator('#logiAdvisorSend').click();
  await expect.poll(() => page.evaluate(() => window.modelChats.length)).toBe(2);
  expect((await page.evaluate(() => window.modelChats[1])).message.selectedModel).toBeUndefined();
  await expect(modal.locator('#logiAdvisorStop')).toBeHidden();

  await trigger.click();
  await menu.locator('[data-model-custom="openai-card"]').click();
  const custom = menu.locator('.logi-model-custom-form input');
  await custom.fill('bad model');
  await menu.locator('.logi-model-custom-form button').click();
  await expect(modal.locator('#logiAdvisorModelError')).toBeVisible();
  await custom.fill('gpt-custom');
  await menu.locator('.logi-model-custom-form button').click();
  await expect(trigger).toContainText('Gpt Custom');

  await page.evaluate(() => { window.failModelSwitch = true; });
  await trigger.click();
  await menu.locator('[data-model-kind="free"]').click();
  await expect(modal.locator('#logiAdvisorModelError')).toBeVisible();
  await expect(trigger).toHaveAttribute('data-mode', 'byok');
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();

  await page.evaluate(() => { window.failModelSwitch = false; window.holdModelSwitch = true; });
  await trigger.click();
  await menu.locator('[data-model-kind="free"]').click();
  await expect(trigger).toBeDisabled();
  await expect(modal.locator('#logiAdvisorInput')).toBeDisabled();
  await page.evaluate(() => { window.holdModelSwitch = false; window.releaseModelSwitch(); });
  await expect(trigger).toHaveAttribute('data-mode', 'free');
  await expect(modal.locator('#logiAdvisorInput')).toBeEnabled();

  await page.evaluate(() => { window.modelConfig.allowedModes = ['free']; window.modelConfig.modes.byok.enabled = false; });
  await trigger.click();
  await expect(menu).not.toContainText('OpenAI account');
  await expect(menu.locator('.logi-model-option')).toHaveCount(1);

  await page.keyboard.press('Escape');
  await page.evaluate(async () => {
    window.modelConfig.allowedModes = ['free', 'byok'];
    window.modelConfig.modes.byok.enabled = true;
    window.modelConfig.logiMode = 'byok';
    window.modelConfig.userSettings.logiProviderId = 'gemini-card';
    window.modelConfig.userSettings.logiSelectedModelByProvider['gemini-card'] = 'gemini-2.5-flash';
    await chrome.storage.local.set({ sfoc_logi_user_settings: { testExternalChange: true } });
  });
  await expect(trigger).toHaveAttribute('data-mode', 'byok');
  await expect(trigger).toHaveAttribute('title', /Gemini account/);
});
