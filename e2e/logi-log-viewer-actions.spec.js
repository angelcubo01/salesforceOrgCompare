import { expect, openExtensionPage, test, waitForCodeBoot } from './extension.fixture.js';

test('log viewer actions use contextual cards and retain the current log context', async ({ extensionContext, extensionId }) => {
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  await waitForCodeBoot(page);
  await page.evaluate(async () => {
    const { getCurrentLang, setLang } = await import('../shared/i18n.js');
    const previousLanguage = getCurrentLang();
    window.restoreLogiLanguage = () => setLang(previousLanguage);
    setLang('es');
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.connect = () => { throw new Error('test fallback'); };
    window.logViewerCalls = [];
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message?.type === 'aiAdvisor:getConfig' || message?.type === 'aiAdvisor:bootstrap') return { ok: true, config: { enabled: true, operational: true, showButton: true } };
      if (message?.type === 'aiAdvisor:getSessionIteration') return { ok: true, iteration: 0 };
      if (message?.type === 'aiAdvisor:checkUsageLimits') return { ok: true };
      if (message?.type === 'aiAdvisor:chat') {
        window.logViewerCalls.push(structuredClone(message));
        return { ok: true, content: 'Done.', iteration: 1, toolsSupported: true, localToolCalls: [] };
      }
      return original(message, ...rest);
    };
    document.getElementById('logiAdvisorBtn')?.remove();
    const button = document.createElement('button');
    button.id = 'logiAdvisorBtn';
    button.className = 'logi-advisor-btn';
    document.body.appendChild(button);
    const { mountLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
    await mountLogiAdvisor({
      getParsed: () => ({ issues: [{ line: 42, type: 'exception', message: 'Example exception' }] }),
      getRawContent: () => '', getComparisonContext: () => null,
      payload: { surfaceId: 'logi.apex-log-viewer', toolId: 'ApexLogViewer', logId: 'log-test' }
    });
    window.logiButtonHasSparkles = Boolean(button.querySelector('svg path'));
    button.click();
  });
  expect(await page.evaluate(() => window.logiButtonHasSparkles)).toBe(true);
  const modal = page.locator('.logi-advisor-modal:not([hidden])');
  await expect(modal).toBeVisible();
  if (!(await modal.locator('[data-surface-action="debug_errors"]').isVisible())) {
    await modal.locator('#logiAdvisorSuggestions').click();
  }
  await expect(modal.locator('[data-surface-action="debug_errors"]')).toBeVisible();
  await expect(modal.locator('[data-surface-action="summarize_log"]')).toBeVisible();
  await expect(modal.locator('#logiAdvisorQuick .logi-advisor-chip')).toHaveCount(0);
  await modal.locator('[data-surface-action="debug_errors"]').click();
  await expect.poll(() => page.evaluate(() => window.logViewerCalls.length)).toBe(1);
  const call = await page.evaluate(() => window.logViewerCalls[0]);
  expect(call.entryActionId).toBe('debug_errors');
  expect(call.inputKind).toBe('contextual_action');
  expect(JSON.stringify(call.initialContext)).toContain('Example exception');

  await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
  await modal.locator('#logiAdvisorSuggestions').click();
  await modal.locator('#logiAdvisorQuickAdd').click();
  const editor = page.locator('.logi-advisor-edit-modal');
  await editor.locator('#logiQuickActionEditLabel').fill('Review the stack');
  await editor.locator('#logiQuickActionEditText').fill('Explain the current exception and stack.');
  await editor.locator('#logiQuickActionEditSave').click();
  await expect(editor).toBeHidden();
  await expect(modal.locator('#logiAdvisorQuickAdd')).toBeFocused();
  const custom = modal.locator('.logi-advisor-custom-actions');
  await custom.locator('summary').click();
  await custom.getByRole('button', { name: /Edit quick action|Editar acción rápida/ }).click();
  await editor.locator('#logiQuickActionEditLabel').fill('Explain stack');
  await editor.locator('#logiQuickActionEditSave').click();
  await expect(editor).toBeHidden();
  if (!await custom.getByRole('button', { name: 'Explain stack', exact: true }).isVisible()) await custom.locator('summary').click();
  await custom.getByRole('button', { name: 'Explain stack', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.logViewerCalls.length)).toBe(2);
  const customCall = await page.evaluate(() => window.logViewerCalls.at(-1));
  expect(customCall).toMatchObject({ inputKind: 'custom_action', inspectionOnly: true });
  expect(customCall.messages.findLast(({ role }) => role === 'user').content).toBe('Explain the current exception and stack.');
  await page.evaluate(() => window.restoreLogiLanguage());
});
