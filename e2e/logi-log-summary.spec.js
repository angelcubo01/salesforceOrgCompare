import AxeBuilder from '@axe-core/playwright';
import { expect, setLocalStorage, test } from './extension.fixture.js';

const LOG = `65.0 APEX_CODE,DEBUG
12:00:00.0 (100)|EXECUTION_STARTED
12:00:00.0 (200)|CODE_UNIT_STARTED|[EXTERNAL]|01pxx|InvoiceTest.first
12:00:00.0 (300)|USER_DEBUG|[1]|DEBUG|first execution marker
12:00:00.0 (400)|CODE_UNIT_FINISHED|InvoiceTest.first
12:00:00.0 (500)|EXECUTION_FINISHED
12:00:00.0 (600)|EXECUTION_STARTED
12:00:00.0 (700)|CODE_UNIT_STARTED|[EXTERNAL]|01pxx|InvoiceTest.second
12:00:00.0 (800)|USER_DEBUG|[1]|DEBUG|second execution marker
12:00:00.0 (900)|CODE_UNIT_FINISHED|InvoiceTest.second
12:00:00.0 (1000)|EXECUTION_FINISHED`;

async function openViewer({ extensionContext, extensionId, extensionWorker }, entitled) {
  const key = `sfoc-logi-summary-e2e-${entitled}`;
  await setLocalStorage(extensionWorker, { [key]: { title: 'Invoice test log', content: LOG } });
  const page = await extensionContext.newPage();
  await page.addInitScript((entitled) => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    const config = entitled
      ? { ok: true, config: { enabled: true, operational: true, showButton: true } }
      : { ok: false, reason: 'LOGI_NOT_ENTITLED' };
    window.summaries = [];
    window.chatMessages = [];
    window.cancelledSummaries = [];
    window.configChecked = false;
    chrome.runtime.connect = () => { throw new Error('test fallback'); };
    chrome.runtime.sendMessage = async (message, ...rest) => {
      switch (message?.type) {
        case 'aiAdvisor:bootstrap':
        case 'aiAdvisor:getConfig':
          window.configChecked = true;
          return config;
        case 'aiAdvisor:getSessionIteration': return { ok: true, iteration: 0 };
        case 'aiAdvisor:checkUsageLimits': return { ok: true };
        case 'aiAdvisor:chatTitle': return { ok: false };
        case 'aiAdvisor:cancel':
          window.cancelledSummaries.push(message.requestId);
          return { ok: true };
        case 'aiAdvisor:chat':
          window.chatMessages.push(message);
          return { ok: true, content: 'The next step is to check the second test.', toolsSupported: true };
        case 'aiAdvisor:summarize': {
          window.summaries.push(message);
          if (message.comparisonSummary) return { ok: true, content: 'Comparison evidence for both logs.' };
          const execution = message.initialContext.selectedExecution;
          if (!execution) return { ok: true, content: 'Both executions completed. The `InvoiceTest` log has evidence at L3.' };
          if (execution.startLine === 2) {
            return new Promise((resolve) => {
              window.completeFirstExecution = () => resolve({ ok: true, content: 'Late result for the first execution.' });
            });
          }
          if (!message.messages.length) {
            if (!window.failedOnce) {
              window.failedOnce = true;
              return { ok: false, reason: 'NETWORK' };
            }
            return { ok: true, localToolCalls: [{
              id: 'check-execution-range', type: 'function',
              function: { name: 'fetch_log_lines', arguments: JSON.stringify({ start_line: 1, end_line: 11 }) }
            }] };
          }
          return { ok: true, content: 'The second execution completed. The `InvoiceTest.second` entry starts at L8.' };
        }
        default: return original(message, ...rest);
      }
    };
  }, entitled);
  await page.goto(`chrome-extension://${extensionId}/code/apex-log-viewer.html?k=${key}`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.apex-log-summary-grid')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => window.configChecked)).toBe(true);
  return page;
}

test('Logi places a scoped log summary below the metrics and passes its reference into chat', async ({ extensionContext, extensionId, extensionWorker }) => {
  test.setTimeout(120_000);
  const page = await openViewer({ extensionContext, extensionId, extensionWorker }, true);
  const button = page.locator('#logiAdvisorBtn + #logiResumeBtn');
  const summary = page.locator('.apex-log-summary-grid + #apexLogSummaryLogiMount > #logiSummaryResume');
  const execution = page.locator('#apexLogExecutionSelect');
  await expect(button).toBeVisible();
  await expect(button.locator('svg')).toHaveCount(1);
  await expect(summary).toHaveCount(0);

  await page.locator('.apex-log-tab[data-tab="errors"]').click();
  await button.click();
  await expect(summary).toContainText('Both executions completed.');
  await expect(summary.locator('h3')).toHaveText(/Log summary by Logi|Resumen del log por Logi/);
  await expect(page.locator('#apexLogPanel-summary')).toBeVisible();
  await summary.locator('.logi-md-line-ref[data-line="3"]').click();
  await expect(page.locator('#apexLogPanel-text')).toBeVisible();
  await expect(page.locator('#apexLogPanel-text .apex-log-line-highlight')).toBeVisible();

  await button.click();
  await expect(summary).toContainText('Both executions completed.');
  expect(await page.evaluate(() => window.summaries.length)).toBe(1);
  await execution.selectOption({ index: 1 });
  await expect(summary).toHaveCount(0);
  await button.click();
  await expect(summary.getByRole('status')).toBeVisible();
  await expect.poll(() => page.evaluate(() => typeof window.completeFirstExecution)).toBe('function');
  await execution.selectOption({ index: 2 });
  await expect(summary).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.cancelledSummaries.length)).toBe(1);
  await page.evaluate(() => window.completeFirstExecution());

  await button.click();
  await expect(summary.locator('[data-logi-resume-action="retry"]')).toBeVisible();
  await expect(summary).not.toContainText('Late result');
  await summary.locator('[data-logi-resume-action="retry"]').click();
  await expect(summary).toContainText('The second execution completed.');
  const evidence = await page.evaluate(() => window.summaries.at(-1).messages.find((m) => m.role === 'tool').content);
  expect(evidence).toContain('second execution marker');
  expect(evidence).not.toContain('first execution marker');
  expect(JSON.parse(evidence)).toMatchObject({ startLine: 7, endLine: 11 });

  await page.setViewportSize({ width: 390, height: 860 });
  for (const theme of ['dark', 'light']) {
    await page.evaluate((value) => { document.documentElement.dataset.uiTheme = value; }, theme);
    await expect(summary.locator('.logi-md-code')).toHaveCSS('border-top-width', '0px');
    await expect(summary.locator('.logi-md-line-ref')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).include('#logiSummaryResume').withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([]);
  }
  await summary.locator('[data-logi-resume-action="ask"]').click();
  const modal = page.locator('.logi-advisor-modal:not([hidden])');
  await expect(modal).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.chatMessages.length)).toBe(0);
  await modal.locator('#logiAdvisorInput').fill('What should I check next?');
  await modal.locator('#logiAdvisorSend').click();
  await expect.poll(() => page.evaluate(() => window.chatMessages.length)).toBe(1);
  const sent = await page.evaluate(() => window.chatMessages[0].messages.findLast((m) => m.role === 'user'));
  expect(sent.summaryRef?.content).toContain('The second execution completed.');
  expect(sent.content).toContain('What should I check next?');
  await expect(modal.locator('#logiAdvisorStop')).toBeHidden();

  await modal.locator('.logi-advisor-close').click();
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.locator('#apexLogCompareBtn').click();
  await page.locator('input[data-file]').setInputFiles({ name: 'other.log', mimeType: 'text/plain', buffer: Buffer.from(LOG.replace('second execution marker', 'comparison marker')) });
  await page.locator('#apexLogComparisonLogiSummary').click();
  const comparison = page.locator('#logiComparisonSummaryResume');
  await expect(comparison).toContainText('Comparison evidence for both logs.');
  expect(await page.evaluate(() => window.summaries.at(-1).comparisonSummary)).toBe(true);
  await button.click();
  await expect(summary).toContainText('The second execution completed.');
  await expect(comparison).toBeHidden();
  await page.close();
});

test('the Logi summary stays hidden when the installation has no access', async ({ extensionContext, extensionId, extensionWorker }) => {
  const page = await openViewer({ extensionContext, extensionId, extensionWorker }, false);
  await expect(page.locator('#logiAdvisorBtn')).toBeHidden();
  await expect(page.locator('#logiResumeBtn')).toBeHidden();
  await expect(page.locator('#logiSummaryResume')).toHaveCount(0);
  expect(await page.evaluate(() => window.summaries.length)).toBe(0);
  await page.close();
});
