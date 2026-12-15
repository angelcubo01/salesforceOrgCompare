import { expect, test } from './extension.fixture.js';

test('pastes up to eight images, sends them with or without text and restores their previews', async ({ extensionContext, extensionId }) => {
  const page = await extensionContext.newPage();
  await page.addInitScript(() => {
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.connect = () => { throw new Error('test fallback'); };
    window.logiImageCalls = [];
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message.type === 'aiAdvisor:getConfig') return { ok: true, config: { enabled: true, operational: true, showButton: true } };
      if (message.type === 'aiAdvisor:getSessionIteration' || message.type === 'aiAdvisor:checkUsageLimits') return { ok: true };
      if (message.type === 'aiAdvisor:chatTitle') return { ok: false };
      if (message.type === 'aiAdvisor:chat') {
        window.logiImageCalls.push(message);
        const imageCount = message.messages.reduce((total, item) => total + (item.images?.length || 0), 0);
        return { ok: true, content: 'Image answer.', imageCount, toolsSupported: true, localToolCalls: [] };
      }
      return send(message, ...rest);
    };
  });
  const open = async (resetHistory = false) => {
    await page.goto(`chrome-extension://${extensionId}/code/apex-log-viewer.html`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(async (reset) => {
      if (reset) {
        const { deleteAllLogiConversations } = await import('../shared/logi/logiAdvisorSession.js');
        await deleteAllLogiConversations();
      }
      const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
      await openLogiAdvisor({
        getParsed: () => ({}), getRawContent: () => '',
        payload: { orgId: 'image-test-org', logId: 'image-test-log' }
      });
    }, resetHistory);
  };
  await open(true);
  const input = page.locator('#logiAdvisorInput');
  const paste = (count) => input.evaluate(async (element, count) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const bitmap = canvas.getContext('2d');
    bitmap.fillStyle = '#00aacc';
    bitmap.fillRect(0, 0, 32, 32);
    const png = await new Promise((resolve) => canvas.toBlob(resolve));
    const clipboardData = new DataTransfer();
    for (let i = 0; i < count; i += 1) clipboardData.items.add(new File([png], `image-${i}.png`, { type: 'image/png' }));
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  }, count);
  const previews = page.locator('#logiAdvisorImages img');
  const turns = page.locator('#logiAdvisorMessages .logi-advisor-msg--images');
  await paste(9);
  await expect(previews).toHaveCount(8);
  await expect.poll(() => previews.first().evaluate((img) => img.naturalWidth)).toBe(32);
  await page.locator('#logiAdvisorImages [data-logi-remove-image="0"]').click();
  await expect(previews).toHaveCount(7);
  await paste(1);
  await expect(previews).toHaveCount(8);
  await input.fill('What is in these images?');
  await input.press('Enter');
  await expect(turns.first().locator('img')).toHaveCount(8);
  await expect(turns.first().locator('.logi-advisor-msg-body')).toHaveText('What is in these images?');
  await expect(previews).toHaveCount(0);
  await expect(page.locator('#logiAdvisorStop')).toBeHidden();
  await expect(page.locator('#logiAdvisorMessages')).toContainText('Image answer.');
  expect(await page.evaluate(() => window.logiImageCalls.at(-1).messages.at(-1).images.length)).toBe(8);

  await paste(1);
  await expect(previews).toHaveCount(1);
  await input.press('Enter');
  await expect(turns).toHaveCount(2);
  await expect(turns.last().locator('img')).toHaveCount(1);
  await expect(turns.last().locator('.logi-advisor-msg-body')).toHaveCount(0);
  await expect(page.locator('#logiAdvisorStop')).toBeHidden();
  const sent = await page.evaluate(() => window.logiImageCalls.at(-1).messages.filter((message) => message.role === 'user'));
  expect(sent[0].images).toBeUndefined();
  expect(sent[1]).toMatchObject({ content: '', images: [expect.stringMatching(/^data:image\/png;base64,/)] });

  await expect.poll(() => page.evaluate(async () => {
    const history = await import('../shared/logi/logiAdvisorSession.js');
    const { key } = await history.readGlobalLogiChat();
    return (await history.readLogiSession(key))?.pending;
  })).toBe(false);
  await open();
  await page.locator('#logiAdvisorRecentChats').getByRole('button', { name: /What is in these images/ }).click();
  await expect(turns).toHaveCount(2);
  await expect(turns.locator('img')).toHaveCount(9);
  await page.close();
});
