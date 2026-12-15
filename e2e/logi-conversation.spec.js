import { expect, test } from './extension.fixture.js';

test('Logi previews attachments, continues a stopped turn, compares variants and edits a question', async ({ extensionContext, extensionId }) => {
  const page = await extensionContext.newPage();
  await page.goto(`chrome-extension://${extensionId}/code/apex-log-viewer.html`);
  await page.evaluate(async () => {
    const history = await import('../shared/logi/logiAdvisorSession.js');
    await history.deleteAllLogiConversations();
    localStorage.setItem('sfoc-logi-composer-v1', JSON.stringify({ send: 'off', replies: ['summaryReply'] }));
    window.logiRequests = [];
    window.logiStreamEnd = null;
    chrome.runtime.connect = () => {
      let receive;
      return {
        onMessage: { addListener: fn => { receive = fn; } },
        onDisconnect: { addListener: () => {} }, disconnect: () => {},
        postMessage({ payload }) {
          window.logiRequests.push(payload);
          const number = window.logiRequests.length;
          if (number === 1) {
            receive({ type: 'delta', text: 'Saved prefix.' });
            window.logiStreamEnd = () => receive({ type: 'done', result: { ok: false, reason: 'CANCELLED' } });
          } else receive({
            type: 'done',
            result: { ok: true, content: number === 2 ? 'The continuation.' : 'Alternative answer.\n\n```text\ncomparison example\n```', toolsSupported: true }
          });
        }
      };
    };
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message.type === 'aiAdvisor:getConfig') return { ok: true, config: { enabled: true, operational: true, showButton: true } };
      if (message.type === 'aiAdvisor:cancel') { window.logiStreamEnd?.(); return { ok: true }; }
      if (['aiAdvisor:getSessionIteration', 'aiAdvisor:checkUsageLimits'].includes(message.type)) return { ok: true };
      if (message.type === 'aiAdvisor:chatTitle') return { ok: false };
      return send(message, ...rest);
    };
    const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
    await openLogiAdvisor({ getParsed: () => ({}), getRawContent: () => '', payload: {} });
  });
  const modal = page.locator('.logi-advisor-modal:not([hidden])');
  const composer = modal.locator('#logiAdvisorInput');
  const submitButtons = modal.locator('#logiAdvisorSend:visible, #logiAdvisorStop:visible');
  await expect(submitButtons).toHaveCount(1);
  expect(await page.evaluate(() => localStorage.getItem('sfoc-logi-composer-v1'))).toBeNull();
  await composer.fill('Investigate locally');
  const attach = modal.getByRole('button', { name: /Attach files|Adjuntar archivos/ });
  await expect(attach.locator('svg')).toBeVisible();
  await expect(attach).toHaveText('');
  const chooser = page.waitForEvent('filechooser');
  await attach.click();
  await (await chooser).setFiles({
    name: 'sample.log', mimeType: 'text/plain', buffer: Buffer.from('Selected log lines')
  });
  const preview = page.locator('.logi-library-dialog[open]');
  await expect(preview.locator('textarea')).toHaveValue('Selected log lines');
  expect(await page.evaluate(() => window.logiRequests.length)).toBe(0);
  await preview.getByRole('button', { name: /Attach files|Adjuntar archivos/ }).click();
  await modal.locator('#logiAdvisorSend').click();
  await expect(modal.locator('.logi-advisor-msg--streaming')).toContainText('Saved prefix.');
  const queue = modal.locator('#logiAdvisorQueue');
  await expect(queue).toBeHidden();
  await expect(modal.locator('#logiAdvisorStop')).toBeVisible();
  await expect(submitButtons).toHaveCount(1);
  await expect(modal.locator('#logiAdvisorSend')).toBeHidden();
  await composer.fill('Queued follow-up');
  await expect(modal.locator('#logiAdvisorSend')).toBeVisible();
  await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
  await expect(submitButtons).toHaveCount(1);
  await composer.fill('');
  await expect(modal.locator('#logiAdvisorStop')).toBeVisible();
  await expect(submitButtons).toHaveCount(1);
  await composer.fill('Queued follow-up');
  await modal.locator('#logiAdvisorSend').click();
  await expect(queue).toContainText('Queued follow-up');
  await expect(modal.locator('#logiAdvisorStop')).toBeVisible();
  expect((await queue.boundingBox()).y).toBeLessThan((await composer.boundingBox()).y);
  await queue.getByRole('button', { name: /Edit|Editar/ }).click();
  await queue.locator('textarea').fill('Updated follow-up');
  await queue.getByRole('button', { name: /Save|Guardar/ }).click();
  await expect(queue).toContainText('Updated follow-up');
  await queue.getByRole('button', { name: /Remove|Quitar/ }).click();
  await expect(queue).toBeHidden();
  await modal.locator('#logiAdvisorStop').click();
  await expect(modal.locator('.logi-turn')).toContainText(['Investigate locally', 'Saved prefix.']);
  await modal.locator('[data-logi-msg-action=resume]').click();
  await expect(modal.locator('.logi-turn').last()).toContainText('The continuation.');
  await modal.locator('[data-logi-msg-action=regenerate]').click();
  await expect(modal.locator('.logi-turn').last()).toContainText('Alternative answer.');
  await modal.locator('[data-logi-msg-action=compare]').click();
  await expect(preview).toContainText('Saved prefix.');
  await expect(preview).toContainText('Alternative answer.');
  await expect(preview.locator('pre code')).toContainText('comparison example');
  await expect(preview.locator('[data-logi-copy-code]')).toHaveCount(0);
  await preview.getByRole('button', { name: /Close|Cerrar/ }).click();
  const requests = await page.evaluate(() => window.logiRequests);
  expect(requests[0].messages.at(-1).content).toContain('Selected log lines');
  expect(requests.slice(1).every(request => request.historyReadOnly === true)).toBe(true);
  await expect(modal.locator('[data-logi-msg-action=fork], [data-logi-msg-action=favorite], .logi-library-fold')).toHaveCount(0);
  const edit = modal.getByRole('button', { name: /Edit and resend|Editar y reenviar/ });
  await expect(edit.locator('svg')).toBeVisible();
  await expect(edit).toHaveText('');
  await edit.press('Enter');
  await expect(composer).toHaveValue('Investigate locally');
  await composer.fill('Revised question');
  await modal.locator('#logiAdvisorSend').click();
  await expect(modal.locator('.logi-turn').first()).toContainText('Revised question');
  await expect.poll(() => page.evaluate(() => new Set(window.logiRequests.map(request => request.sessionKey)).size)).toBe(2);
  await page.close();
});

test('Logi archives and restores a chat from the history list', async ({ extensionContext, extensionId }) => {
  const page = await extensionContext.newPage();
  await page.goto(`chrome-extension://${extensionId}/code/apex-log-viewer.html`);
  await page.evaluate(async () => {
    const history = await import('../shared/logi/logiAdvisorSession.js');
    await history.deleteAllLogiConversations();
    const { generation } = await history.readGlobalLogiChat();
    await history.writeLogiSession(history.createLogiSessionKey('global'), {
      generation, meta: { chatTitle: 'Library example' },
      messages: [
        { role: 'user', content: 'Inspect the example', orgScope: '[]' },
        { role: 'assistant', content: 'Example answer' }
      ]
    });
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message.type === 'aiAdvisor:getConfig') return { ok: true, config: { enabled: true, operational: true, showButton: true } };
      if (['aiAdvisor:getSessionIteration', 'aiAdvisor:checkUsageLimits'].includes(message.type)) return { ok: true };
      return send(message, ...rest);
    };
    const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
    await openLogiAdvisor({ getParsed: () => ({}), getRawContent: () => '', payload: {} });
  });
  const modal = page.locator('.logi-advisor-modal:not([hidden])');
  await modal.locator('#logiAdvisorHistoryBtn').click();
  const history = modal.locator('#logiAdvisorHistory');
  const row = history.locator('.logi-history-row').filter({ hasText: 'Library example' });
  const recent = modal.locator('#logiAdvisorRecentChats').getByRole('button', { name: /Library example/ });
  await expect(history.locator('input, select')).toHaveCount(0);
  await row.locator('[data-logi-history-action=archive]').click();
  await expect(history.getByRole('heading', { name: /Archived|Archivados/ })).toBeVisible();
  await expect(row.locator('[data-logi-history-action=restore]')).toBeVisible();
  await expect(recent).toHaveCount(0);
  await row.locator('[data-logi-history-action=restore]').click();
  await expect(history.getByRole('heading', { name: /Archived|Archivados/ })).toHaveCount(0);
  await expect(recent).toHaveCount(1);
  await row.getByRole('button', { name: /Library example/ }).click();
  await expect(modal.locator('#logiAdvisorMessages')).toContainText('Example answer');
  await modal.locator('.logi-advisor-options > summary').click();
  const menu = modal.locator('.logi-advisor-options-menu');
  await expect(menu.getByRole('button')).toHaveCount(2);
  await menu.getByRole('button', { name: /Logi guide|Gu.a de Logi/ }).click();
  const guide = page.getByRole('dialog', { name: /Logi guide|Gu.a de Logi/ });
  await expect(guide).toContainText(/paperclip|icono del clip/);
  await expect(guide.locator('details')).toHaveCount(5);
  const workflows = guide.locator('summary').filter({ hasText: /Quick actions and workflows|Acciones rápidas y workflows/ });
  await workflows.click();
  await expect(guide.getByText(/Stop a workflow|Detener un workflow/, { exact: true })).toBeVisible();
  const approvals = guide.locator('summary').filter({ hasText: /Access, approvals and models|Acceso, confirmaciones y modelos/ });
  await approvals.click();
  await expect(guide.getByText(/uses checkOnly|usa checkOnly/)).toBeVisible();
  await page.close();
});
