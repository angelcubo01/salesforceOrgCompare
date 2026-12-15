import { expect, openExtensionPage, test } from './extension.fixture.js';

test('Logi asks multiple questions, resumes with answers and shows the count', async ({ extensionContext, extensionId }) => {
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  await page.evaluate(async () => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    const questions = [
      { question: 'Which environment?', options: [{ label: 'Sandbox', description: 'Safer' }, { label: 'Production', description: 'Live' }] },
      { question: 'Which scope?', options: [{ label: 'Selected tests', description: 'Faster' }, { label: 'All tests', description: 'Broader' }] }
    ];
    window.chatCalls = [];
    window.telemetryCalls = [];
    chrome.runtime.connect = () => { throw new Error('test fallback'); };
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message?.type === 'aiAdvisor:getConfig') return { ok: true, config: { enabled: true, operational: true, showButton: true, maxIterationsPerChat: 20 } };
      if (message?.type === 'aiAdvisor:getSessionIteration') return { ok: true, iteration: 0 };
      if (message?.type === 'aiAdvisor:checkUsageLimits') return { ok: true };
      if (message?.type === 'telemetry:logiUsage') { window.telemetryCalls.push(message); return { ok: true }; }
      if (message?.type === 'aiAdvisor:chat') {
        window.chatCalls.push(message);
        if (window.chatCalls.length === 1 || window.askAgain || window.repeatCount > 0) {
          window.askAgain = false;
          if (window.repeatCount > 0) window.repeatCount -= 1;
          return { ok: true, content: '', iteration: 1, toolsSupported: true, localToolCalls: [{ id: 'call_1', type: 'function', function: { name: 'ask_user_questions', arguments: JSON.stringify({ questions }) } }] };
        }
        return { ok: true, content: 'Thanks, I can help with that.', iteration: 1, toolsSupported: true, localToolCalls: [] };
      }
      return original(message, ...rest);
    };
    const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
    window.openClarificationSession = (logId) => openLogiAdvisor({
      getParsed: () => ({}), getRawContent: () => '', getComparisonContext: () => ({}),
      surface: { id: 'logi.home', toolId: 'Home', actionIds: ['discover_tools'], getOrgId: () => null },
      payload: { logId, title: 'Logi', surfaceId: 'logi.home', toolId: 'Home' }
    });
    await window.openClarificationSession('clarification-test');
  });
  const modal = page.locator('.logi-advisor-modal:not([hidden])');
  await modal.locator('#logiAdvisorInput').fill('Help me choose how to test.');
  await modal.locator('#logiAdvisorSend').click();
  const card = modal.locator('.logi-clarification');
  await expect(card).toBeVisible();
  await expect(card).toContainText('1 / 2');
  await expect(card.locator('input:checked')).toHaveCount(0);
  await expect(card.locator('.logi-clarification-recommended')).toHaveCount(1);
  await card.locator('textarea').fill('A different environment');
  await card.locator('label').filter({ hasText: 'Sandbox' }).click();
  await expect(card.locator('textarea')).toHaveValue('');
  await card.locator('.logi-clarification-submit').click();
  await expect(card).toContainText('2 / 2');
  await card.locator('textarea').fill('Only the billing tests');
  await expect(card.locator('input:checked')).toHaveCount(0);
  await card.locator('[data-step="previous"]').click();
  await expect(card.locator('input[value="0"]')).toBeChecked();
  await card.locator('[data-step="next"]').click();
  await expect(card.locator('textarea')).toHaveValue('Only the billing tests');
  await card.locator('.logi-clarification-submit').click();
  await expect(card).toHaveCount(0);
  await expect(modal.locator('.logi-clarification-result')).toContainText(/2 (preguntas respondidas|questions answered)/);
  await expect(modal.locator('#logiAdvisorMessages')).toContainText('Thanks, I can help with that.');
  const calls = await page.evaluate(() => window.chatCalls);
  expect(calls).toHaveLength(2);
  const result = calls[1].messages.find((m) => m.role === 'tool' && m.name === 'ask_user_questions');
  expect(JSON.parse(result.content).answers.map((answer) => answer.answer)).toEqual(['Sandbox', 'Only the billing tests']);
  expect(JSON.stringify(await page.evaluate(() => window.telemetryCalls))).not.toContain('Only the billing tests');

  await page.evaluate(() => { window.askAgain = true; });
  await modal.locator('#logiAdvisorInput').fill('Help with a different choice.');
  await modal.locator('#logiAdvisorSend').click();
  await expect(card).toBeVisible();
  await page.evaluate(() => window.openClarificationSession('another-session'));
  await expect(card).toHaveCount(0);
  await expect(modal.locator('.logi-clarification-result')).toContainText('2 questions answered');
  expect(await page.evaluate(() => window.chatCalls.length)).toBe(3);
  await page.evaluate(() => window.openClarificationSession('clarification-test'));
  await expect(modal.locator('.logi-clarification-result')).toContainText(/2 (preguntas respondidas|questions answered)/);
  await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
  await page.evaluate(() => { window.repeatCount = 2; });
  await modal.locator('#logiAdvisorInput').fill('I am unsure about the deployment.');
  await modal.locator('#logiAdvisorSend').click();
  await expect(card).toBeVisible();
  await card.locator('.logi-clarification-cancel').click();
  await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
  await expect(card).toHaveCount(0);
  const finalCalls = await page.evaluate(() => window.chatCalls);
  expect(finalCalls).toHaveLength(6);
  expect(finalCalls[5].messages.some((message) => message.role === 'tool' && message.content.includes('clarification_limit'))).toBe(true);
});

test('closing the panel cancels unanswered questions', async ({ extensionContext, extensionId }) => {
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  await page.evaluate(async () => {
    const { showLogiClarification } = await import('./lib/logi/logiClarificationUi.js');
    const { escapeHtml } = await import('../shared/htmlEscape.js');
    const root = document.createElement('div');
    root.id = 'clarification-root';
    document.body.appendChild(root);
    window.clarificationResult = 'pending';
    void showLogiClarification({
      root, mount: root, escapeHtml, t: (key) => key,
      questions: [{ question: 'Pick one', options: [{ label: 'A', description: '' }, { label: 'B', description: '' }] }]
    }).then((result) => { window.clarificationResult = result; });
  });
  await expect(page.locator('.logi-clarification')).toBeVisible();
  await page.evaluate(() => document.getElementById('clarification-root').dispatchEvent(new Event('sfoc-logi-approval-cancel')));
  await expect.poll(() => page.evaluate(() => window.clarificationResult)).toBe(null);
  await expect(page.locator('.logi-clarification')).toHaveCount(0);
});
