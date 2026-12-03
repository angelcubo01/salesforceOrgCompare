import { expect, openExtensionPage, test, waitForCodeBoot } from './extension.fixture.js';
import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';

test('Logi prepares verified charts and local documents without automatic downloads', async ({ extensionContext, extensionId }) => {
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  await waitForCodeBoot(page);
  await page.evaluate(async () => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.connect = () => { throw new Error('test fallback'); };
    window.artifactMode = 'chart';
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message?.type === 'aiAdvisor:getConfig') return { ok: true, config: { enabled: true, operational: true, showButton: true } };
      if (message?.type === 'aiAdvisor:getSessionIteration') return { ok: true, iteration: 0 };
      if (message?.type === 'aiAdvisor:checkUsageLimits') return { ok: true };
      if (message?.type === 'aiAdvisor:chat') {
        if (window.artifactMode === 'unsupported') return { ok: true, content: 'A verified explanation.', iteration: 1, toolsSupported: false, localToolCalls: [] };
        const previous = message.messages?.find((item) => item.role === 'tool' && item.name === 'prepare_logi_result');
        if (previous) return { ok: true, content: JSON.parse(previous.content).ok ? 'The result is ready.' : 'The source data is insufficient.', iteration: 1, toolsSupported: true, localToolCalls: [] };
        const args = window.artifactMode === 'diagram'
          ? { kind: 'diagram', title: 'Dependencies', nodes: [{ id: 'a', label: 'Account' }, { id: 'b', label: 'Invoice' }], edges: [{ from: 'a', to: 'b' }] }
          : window.artifactMode === 'bad-chart'
          ? { kind: 'chart', title: 'Errors', points: [{ label: 'Apex', value: 999 }] }
          : { kind: 'chart', title: 'Errors', unit: 'errors', points: [{ label: 'Apex', value: 3 }, { label: 'Flow', value: 2 }] };
        return { ok: true, content: '', iteration: 1, toolsSupported: true, localToolCalls: [{ id: 'result-1', function: { name: 'prepare_logi_result', arguments: JSON.stringify(args) } }] };
      }
      return original(message, ...rest);
    };
    const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
    window.openArtifactTest = (artifactId) => openLogiAdvisor({
      getParsed: () => ({}), getRawContent: () => '',
      getComparisonContext: () => ({ rows: [['Apex', 3], ['Flow', 2]], dependencies: [{ source: 'Account', target: 'Invoice' }] }),
      surface: { id: 'logi.home', toolId: 'Home', actionIds: ['discover_tools'], getOrgId: () => null },
      payload: { logId: artifactId, surfaceId: 'logi.home', toolId: 'Home', title: 'Logi' }
    });
    await window.openArtifactTest('artifact-chart');
  });
  const modal = page.locator('.logi-advisor-modal:not([hidden])');
  expect(await modal.locator('#logiAdvisorSuggestions svg path').getAttribute('d')).toContain('6.4 6.4');
  expect(await modal.locator('#logiAdvisorQuickSection .logi-advisor-quick-toggle-icon path').getAttribute('d')).toContain('4.5 13.5');
  let downloadCount = 0;
  page.on('download', () => { downloadCount += 1; });
  await modal.locator('#logiAdvisorInput').fill('Genera un gráfico de los errores');
  await modal.locator('#logiAdvisorSend').click();
  const result = modal.locator('.logi-artifact');
  await expect(result).toHaveCount(1);
  await expect(result.locator('table')).toContainText('Apex');
  expect((await new AxeBuilder({ page }).include('.logi-artifact').withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([]);
  await modal.locator('.logi-advisor-dialog').evaluate((node) => { node.style.width = '340px'; });
  expect(await result.evaluate((node) => node.getBoundingClientRect().right <= node.closest('.logi-advisor-dialog').getBoundingClientRect().right)).toBe(true);
  await page.evaluate(() => { document.documentElement.dataset.uiTheme = 'light'; });
  await expect(result).toBeVisible();
  await page.evaluate(() => { document.documentElement.dataset.uiTheme = 'dark'; });
  await modal.locator('.logi-advisor-dialog').evaluate((node) => { node.style.width = ''; });
  expect(downloadCount).toBe(0);
  for (const format of ['svg', 'png', 'csv', 'json']) {
    const pending = page.waitForEvent('download', { timeout: 10000 });
    await result.locator(`[data-logi-artifact-download="${format}"]`).click();
    const download = await pending;
    expect(download.suggestedFilename()).toMatch(new RegExp(`\\.${format}$`));
    const data = await readFile(await download.path());
    if (format === 'svg') { expect(data.toString()).toContain('<svg'); expect(data.toString()).not.toContain('<script'); }
    if (format === 'png') expect(data.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  }
  await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
  await page.evaluate(() => { window.artifactMode = 'unsupported'; return window.openArtifactTest('artifact-no-tools'); });
  await expect(modal.locator('.logi-artifact')).toHaveCount(0);
  await modal.locator('#logiAdvisorInput').fill('Explain the results');
  await modal.locator('#logiAdvisorSend').click();
  await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
  await expect(modal.locator('[data-logi-msg-action="document"]')).toBeVisible();
  await modal.locator('[data-logi-msg-action="document"]').click();
  await expect(modal.locator('.logi-artifact')).toHaveCount(1);
  await modal.locator('.logi-artifact-preview summary').click();
  await expect(modal.locator('.logi-artifact-preview')).toContainText('A verified explanation.');
  for (const format of ['md', 'txt', 'pdf']) {
    const pending = page.waitForEvent('download', { timeout: 10000 });
    await modal.locator(`[data-logi-artifact-download="${format}"]`).click();
    const download = await pending;
    expect(download.suggestedFilename()).toMatch(new RegExp(`\\.${format}$`));
    if (format === 'pdf') expect((await readFile(await download.path())).subarray(0, 5).toString()).toBe('%PDF-');
  }
  await page.evaluate(() => window.openArtifactTest('artifact-chart'));
  await expect(modal.locator('.logi-artifact table')).toHaveCount(1);
  await page.evaluate(() => { window.artifactMode = 'diagram'; return window.openArtifactTest('artifact-diagram'); });
  await modal.locator('#logiAdvisorInput').fill('Genera un diagrama de dependencias');
  await modal.locator('#logiAdvisorSend').click();
  await expect(modal.locator('.logi-artifact-diagram')).toContainText('Account');
  await expect(modal.locator('.logi-artifact-diagram')).toContainText('Invoice');
  const diagramDownload = page.waitForEvent('download', { timeout: 10000 });
  await modal.locator('[data-logi-artifact-download="svg"]').click();
  expect((await diagramDownload).suggestedFilename()).toMatch(/\.svg$/);
  await page.evaluate(() => { window.artifactMode = 'bad-chart'; return window.openArtifactTest('artifact-invalid'); });
  await modal.locator('#logiAdvisorInput').fill('Genera un gráfico de los errores');
  await modal.locator('#logiAdvisorSend').click();
  await expect(modal.locator('.logi-advisor-msg-body').last()).toContainText('The source data is insufficient.');
  await expect(modal.locator('.logi-artifact')).toHaveCount(0);
  await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
  await page.evaluate(() => { window.artifactMode = 'unsupported'; return window.openArtifactTest('artifact-limit'); });
  for (let index = 0; index < 6; index += 1) {
    await modal.locator('#logiAdvisorInput').fill(`Explain result ${index}`);
    await modal.locator('#logiAdvisorSend').click();
    await expect(modal.locator('[data-logi-msg-action="document"]')).toHaveCount(index + 1);
    await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
    await modal.locator('[data-logi-msg-action="document"]').last().click();
    await expect(modal.locator('.logi-artifact')).toHaveCount(Math.min(index + 1, 5));
  }
});

test('the bundled PDF library is available in standalone Logi surfaces', async ({ extensionContext, extensionId }) => {
  for (const path of ['code/apex-log-viewer.html', 'code/health-monitor.html']) {
    const page = await openExtensionPage(extensionContext, extensionId, path);
    expect(await page.evaluate(() => typeof globalThis.jspdf?.jsPDF)).toBe('function');
    await page.close();
  }
});
