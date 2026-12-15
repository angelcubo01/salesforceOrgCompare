import { expect, openExtensionPage, test, waitForCodeBoot } from './extension.fixture.js';
import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';

test('Logi generates requested documents and verified charts without automatic downloads', async ({ extensionContext, extensionId }) => {
  test.setTimeout(120_000);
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
        if (window.artifactMode === 'document-text') return { ok: true, content: '# Informe de diagnóstico\n\nEl resultado contiene tres errores Apex.', iteration: 1, toolsSupported: false, localToolCalls: [] };
        const messages = message.messages || [];
        const userIndex = messages.findLastIndex((item) => item.role === 'user');
        const previous = messages.slice(userIndex + 1).find((item) => item.role === 'tool' && item.name === 'prepare_logi_result');
        if (previous) return { ok: true, content: JSON.parse(previous.content).ok ? 'The result is ready.' : 'The source data is insufficient.', iteration: 1, toolsSupported: true, localToolCalls: [] };
        const args = window.artifactMode === 'diagram'
          ? { kind: 'diagram', title: 'Dependencies', nodes: [{ id: 'a', label: 'Account' }, { id: 'b', label: 'Invoice' }], edges: [{ from: 'a', to: 'b' }] }
          : window.artifactMode === 'document-tool'
          ? { kind: 'document', title: 'Informe de errores', body: '## Resumen\n\nHay **tres errores de Apex** y dos de Flow.' }
          : window.artifactMode === 'bad-chart'
          ? { kind: 'chart', title: 'Errors', points: [{ label: 'Apex', value: 999 }] }
          : { kind: 'chart', title: 'Errors', unit: 'errors', points: [{ label: 'Apex', value: 3 }, { label: 'Flow', value: 2 }] };
        return { ok: true, content: '', iteration: 1, toolsSupported: true, localToolCalls: [{ id: 'result-1', function: { name: 'prepare_logi_result', arguments: JSON.stringify(args) } }] };
      }
      return original(message, ...rest);
    };
    const { isLogiSurfaceAvailable } = await import('../shared/logi/logiGate.js');
    await isLogiSurfaceAvailable('logi.home', { force: true });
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
  const newChat = async (mode) => {
    await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
    await page.evaluate((value) => { window.artifactMode = value; }, mode);
    await modal.locator('#logiAdvisorNewChat').click();
    await expect(modal.locator('.logi-advisor-msg--user')).toHaveCount(0);
    await expect(modal.locator('.logi-artifact')).toHaveCount(0);
  };
  const send = async (text) => {
    await modal.locator('#logiAdvisorInput').fill(text);
    await modal.locator('#logiAdvisorSend').click();
  };
  expect(await modal.locator('#logiAdvisorSuggestions svg path').getAttribute('d')).toContain('6.4 6.4');
  expect(await modal.locator('#logiAdvisorQuickToggle .logi-advisor-quick-toggle-icon path').getAttribute('d')).toContain('4.5 13.5');
  let downloadCount = 0;
  page.on('download', () => { downloadCount += 1; });
  await modal.locator('#logiAdvisorInput').fill('Genera un gráfico de los errores');
  await modal.locator('#logiAdvisorSend').click();
  const result = modal.locator('.logi-artifact');
  await expect(result).toHaveCount(1);
  await expect(result.locator('[data-logi-artifact-filename]')).toHaveText('logi-Errors.svg');
  const response = modal.locator('.logi-advisor-msg--assistant').filter({ hasText: 'The result is ready.' }).last();
  await expect(response.locator('.logi-advisor-msg-body .logi-artifact')).toHaveCount(1);
  expect((await new AxeBuilder({ page }).include('.logi-artifact').withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([]);
  await modal.locator('.logi-advisor-dialog').evaluate((node) => { node.style.width = '340px'; });
  expect(await result.evaluate((node) => node.getBoundingClientRect().right <= node.closest('.logi-advisor-dialog').getBoundingClientRect().right)).toBe(true);
  await page.evaluate(() => { document.documentElement.dataset.uiTheme = 'light'; });
  await expect(result).toBeVisible();
  await page.evaluate(() => { document.documentElement.dataset.uiTheme = 'dark'; });
  await modal.locator('.logi-advisor-dialog').evaluate((node) => { node.style.width = ''; });
  expect(downloadCount).toBe(0);
  for (const format of ['svg', 'png', 'csv', 'json']) {
    await result.locator('[data-logi-artifact-format]').selectOption(format);
    const pending = page.waitForEvent('download', { timeout: 10000 });
    await result.locator(`[data-logi-artifact-download="${format}"]`).click();
    const download = await pending;
    expect(download.suggestedFilename()).toMatch(new RegExp(`\\.${format}$`));
    const data = await readFile(await download.path());
    if (format === 'svg') { expect(data.toString()).toContain('<svg'); expect(data.toString()).not.toContain('<script'); }
    if (format === 'png') expect(data.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  }
  await newChat('unsupported');
  await send('Explain the results');
  await expect(modal.locator('.logi-advisor-msg-body').last()).toContainText('A verified explanation.');
  await expect(modal.locator('[data-logi-msg-action="document"]')).toHaveCount(0);
  await expect(result).toHaveCount(0);

  await newChat('document-tool');
  await send('Redacta un informe PDF de los errores');
  await expect(result).toHaveCount(1);
  await expect(result.locator('[data-logi-artifact-filename]')).toHaveText('logi-Informe-de-errores.pdf');
  await expect(result.locator('[data-logi-artifact-format], details')).toHaveCount(0);
  await expect(result.locator('[data-logi-artifact-open]')).toHaveAttribute('data-logi-artifact-open', 'pdf');
  expect(downloadCount).toBe(4);
  const pendingPdf = page.waitForEvent('download', { timeout: 10000 });
  await result.locator('[data-logi-artifact-download="pdf"]').click();
  const pdfDownload = await pendingPdf;
  expect(pdfDownload.suggestedFilename()).toBe('logi-Informe-de-errores.pdf');
  expect((await readFile(await pdfDownload.path())).subarray(0, 5).toString()).toBe('%PDF-');
  const pendingPdfTab = extensionContext.waitForEvent('page', { timeout: 10000 });
  await result.locator('[data-logi-artifact-open="pdf"]').click();
  const pdfTab = await pendingPdfTab;
  await expect.poll(() => pdfTab.url()).toMatch(/^blob:/);
  await pdfTab.close();

  await newChat('document-text');
  await send('Crea un documento de diagnóstico');
  await expect(result).toHaveCount(1);
  await result.locator('[data-logi-artifact-format]').selectOption('md');
  const previewTab = extensionContext.waitForEvent('page', { timeout: 10000 });
  await result.locator('[data-logi-artifact-open="md"]').click();
  const preview = await previewTab;
  await expect(preview.getByRole('heading', { name: 'Informe de diagnóstico' })).toBeVisible();
  await expect(preview.locator('main')).toContainText('El resultado contiene tres errores Apex.');
  await preview.close();
  await result.locator('[data-logi-artifact-format]').selectOption('txt');
  const textDownload = page.waitForEvent('download', { timeout: 10000 });
  await result.locator('[data-logi-artifact-download="txt"]').click();
  expect((await readFile(await (await textDownload).path())).toString()).toContain('El resultado contiene tres errores Apex.');

  await newChat('diagram');
  await send('Genera un diagrama de dependencias');
  await expect(result.locator('[data-logi-artifact-filename]')).toHaveText('logi-Dependencies.svg');
  const diagramDownload = page.waitForEvent('download', { timeout: 10000 });
  await modal.locator('[data-logi-artifact-download="svg"]').click();
  const diagram = await diagramDownload;
  expect(diagram.suggestedFilename()).toMatch(/\.svg$/);
  expect((await readFile(await diagram.path())).toString()).toContain('Account');
  await newChat('bad-chart');
  await send('Genera un gráfico de los errores');
  await expect(modal.locator('.logi-advisor-msg-body').last()).toContainText('The source data is insufficient.');
  await expect(modal.locator('.logi-artifact')).toHaveCount(0);
  await newChat('document-text');
  for (let index = 0; index < 6; index += 1) {
    await send(`Crea el documento ${index + 1}`);
    await expect(modal.locator('.logi-advisor-msg--user')).toHaveCount(index + 1);
    await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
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
