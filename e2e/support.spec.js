import * as config from '../shared/telemetryConfig.js';
import AxeBuilder from '@axe-core/playwright';
import { ALL_ONBOARDING_TOOLS } from '../shared/helpToolIds.js';
import { SUPPORT_AVAILABILITY_KEY, SUPPORT_STATE_KEY, SUPPORT_SESSION_KEY, emptySupportState } from '../shared/supportContract.js';
import { expect, test, setLocalStorage, openExtensionPage, waitForCodeBoot } from './extension.fixture.js';

test.skip(!config.POSTHOG_SUPPORT_TOKEN, 'A public Support token must be configured; all Support traffic is mocked in the worker.');

const posthogUrls = /^https:\/\/eu(?:\.i)?\.posthog\.com\//;

test.beforeEach(async ({ extensionWorker: worker, extensionContext: context }) => {
  await context.route(posthogUrls, (route) => route.fulfill({ json: {
    featureFlags: { sfoc_support_center: true }, featureFlagPayloads: { sfoc_support_center: { enabled: true } }
  }, headers: { 'access-control-allow-origin': '*' } }));
  await worker.evaluate(() => {
    self.supportTest = { tickets: [], messages: {}, sent: [], identified: [], feedback: [], reads: [], failSend: false };
    self.supportOriginalFetch = globalThis.fetch;
    globalThis.fetch = async (input, options = {}) => {
      const url = new URL(String(input));
      const data = self.supportTest;
      const prefix = '/api/conversations/v1/widget/';
      if (url.pathname === '/capture/' && options.body) {
        const body = JSON.parse(options.body);
        if (body.event === '$identify') {
          data.identified.push(body);
          return new Response('1', { status: 200 });
        }
        if (body.event === 'support_ticket_feedback') {
          data.feedback.push(body);
          return new Response('1', { status: 200 });
        }
      }
      if (!url.pathname.startsWith(prefix)) return self.supportOriginalFetch(input, options);
      const path = url.pathname.slice(prefix.length);
      const response = (value) => new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } });
      if (path === 'tickets') return response({ count: data.tickets.length, results: data.tickets });
      if (path === 'message') {
        if (data.failSend) throw new Error('simulated network failure');
        const body = JSON.parse(options.body);
        data.sent.push(body);
        const id = body.ticket_id || `ticket-${data.tickets.length + 1}`;
        let ticket = data.tickets.find((item) => item.id === id);
        if (!ticket) { ticket = { id, status: 'new', unread_count: 0, message_count: 0 }; data.tickets.push(ticket); }
        ticket.message_count += 1;
        ticket.last_message = body.message;
        ticket.last_message_at = new Date().toISOString();
        const message = { id: `message-${data.sent.length}`, content: body.message, author_type: 'customer', created_at: ticket.last_message_at };
        (data.messages[id] ||= []).push(message);
        return response({ ticket_id: id, message_id: message.id, created_at: message.created_at });
      }
      if (path.startsWith('messages/')) {
        const [, id, action] = path.split('/');
        if (action === 'read') {
          data.reads.push(id);
          data.tickets.find((item) => item.id === id).unread_count = 0;
          return response({ success: true, unread_count: 0 });
        }
        const ticket = data.tickets.find((item) => item.id === id);
        return response({ messages: data.messages[id] || [], ticket_status: ticket?.status || 'open', unread_count: ticket?.unread_count || 0, has_more: false });
      }
      throw new Error(`Unexpected Support request: ${path}`);
    };
  });
  await setLocalStorage(worker, {
    sfocUiMode: 'v2', soc_language: 'en',
    soc_extension_config: { telemetryEnabled: false, uiTheme: 'dark' },
    [SUPPORT_AVAILABILITY_KEY]: { enabled: true, payload: { enabled: true } },
    sfocPosthogFeatureFlagsSnapshot: { fetchedAt: Date.now(), flags: { sfoc_support_center: { enabled: true, payload: { enabled: true } } } },
    lastSuccessfulFeatureFlagsFetchAt: Date.now(),
    [SUPPORT_STATE_KEY]: emptySupportState(), [SUPPORT_SESSION_KEY]: 'support-e2e-session',
    sfocOnboardingSeen: {
      tools: Object.fromEntries(ALL_ONBOARDING_TOOLS.map((id) => [id, true])),
      helpOpened: true, telemetryNoticeDismissed: true, firstInstallWelcomeDismissed: true
    }
  });
});

test.afterEach(async ({ extensionContext: context, extensionWorker: worker }) => {
  await Promise.all(context.pages().map((page) => page.close({ runBeforeUnload: false }).catch(() => {})));
  await worker.evaluate(() => { globalThis.fetch = self.supportOriginalFetch; });
  await context.unroute(posthogUrls);
});

async function openPopup(context, extensionId) {
  const page = await openExtensionPage(context, extensionId, 'popup/popup.html');
  await page.setViewportSize({ width: 390, height: 630 });
  await page.locator('#openPopupHelpBtn').click();
  await expect(page.locator('#popupHelpModal [data-support-entry]')).toBeVisible();
  // Apply the user's opt-out after fresh-install lifecycle normalization finishes.
  await page.evaluate(async () => {
    const settings = await import('../shared/extensionSettings.js');
    await settings.saveExtensionSettings({ telemetryEnabled: false });
    const client = await import('../shared/posthogClient.js');
    await client.syncPosthogOptOut(false);
  });
  return page;
}
async function openPopupSupport(page) {
  await page.locator('#popupHelpModal [data-support-entry]').click();
  await expect(page.locator('#sfocSupportModal')).toHaveAttribute('aria-hidden', 'false');
}
async function createTicket(page, subject, description) {
  await page.locator('[data-support-new]').click();
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill('customer@example.test');
  await page.getByRole('textbox', { name: 'Name (optional)', exact: true }).fill('Customer');
  await page.getByRole('textbox', { name: 'Subject', exact: true }).fill(subject);
  await page.getByRole('combobox', { name: 'Request type' }).selectOption('bug');
  await page.getByRole('textbox', { name: 'Description', exact: true }).fill(description);
  await page.getByRole('button', { name: 'Send ticket', exact: true }).click();
  await expect(page.locator('[data-support-messages]')).toContainText(description);
}

test('popup ? opens Help, its new icon button opens Support, drafts survive reload and sending identifies the Person without analytics', async ({ extensionContext: context, extensionId, extensionWorker: worker }) => {
  const page = await openPopup(context, extensionId);
  await openPopupSupport(page);
  await page.locator('[data-support-new]').click();
  await page.getByRole('textbox', { name: 'Subject', exact: true }).fill('Persistent draft');
  await page.getByRole('textbox', { name: 'Description', exact: true }).fill('Saved from popup');
  await expect.poll(() => worker.evaluate(async () => (await chrome.storage.local.get('sfocSupportStateV1')).sfocSupportStateV1.draft.description)).toBe('Saved from popup');
  await page.reload();
  await page.locator('#openPopupHelpBtn').click();
  await openPopupSupport(page);
  await page.locator('[data-support-new]').click();
  await expect(page.getByRole('textbox', { name: 'Description', exact: true })).toHaveValue('Saved from popup');
  const panel = page.locator('.sfoc-support-panel');
  const bounds = await panel.boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(630);
  await createTicket(page, 'Popup problem', 'Please help with the popup');
  const firstMessage = page.locator('[data-support-messages] .sfoc-support-message').first();
  await expect(firstMessage.locator('p')).toHaveText('Please help with the popup');
  await expect(firstMessage).not.toContainText('Tool:');
  const { sent, identified, settings } = await worker.evaluate(async () => ({
    sent: self.supportTest.sent, identified: self.supportTest.identified,
    settings: (await chrome.storage.local.get('soc_extension_config')).soc_extension_config
  }));
  expect(sent).toHaveLength(1);
  expect(sent[0].traits.email).toBe('customer@example.test');
  expect(sent[0].message).toContain('Tool: Popup');
  expect(sent[0].message).toContain('Popup problem\n\nPlease help with the popup');
  await page.getByRole('button', { name: 'Back to my tickets' }).click();
  await expect(page.locator('[data-support-ticket="ticket-1"] .sfoc-support-preview')).toHaveText('Please help with the popup');
  expect(sent[0]).not.toHaveProperty('session_context');
  expect(identified[0].distinct_id).toBe(sent[0].distinct_id);
  expect(identified[0].properties.$set.$email).toBe('customer@example.test');
  expect(settings.telemetryEnabled).toBe(false);
  await page.keyboard.press('Escape');
  await expect(page.locator('#sfocSupportModal')).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('#popupHelpModal')).toHaveAttribute('aria-hidden', 'false');
  await expect(page.locator('#popupHelpModal [data-support-entry]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#openPopupHelpBtn')).toBeFocused();
  expect(await page.locator('#ph-conversations-widget-container').count()).toBe(0);
});

test('unread dots reach both popup ? and Workbench Help; opening Help does not read tickets, and reading one preserves the other', async ({ extensionContext: context, extensionId, extensionWorker: worker }) => {
  await worker.evaluate(() => {
    self.supportTest.tickets = [
      { id: 'ticket-1', status: 'open', unread_count: 1 },
      { id: 'ticket-2', status: 'pending', unread_count: 1 }
    ];
    self.supportTest.messages = {
      'ticket-1': [{ id: 'reply-1', content: 'First support answer', author_type: 'human', created_at: new Date().toISOString() }],
      'ticket-2': [{ id: 'reply-2', content: 'Second support answer', author_type: 'human', created_at: new Date().toISOString() }]
    };
  });
  const app = await openExtensionPage(context, extensionId, 'code/code.html?nav=development&op=QueryExplorer');
  await waitForCodeBoot(app);
  await expect(app.locator('#workbenchHelpBtn')).toHaveClass(/sfoc-support-unread/);
  await app.locator('#workbenchHelpBtn').click();
  const entry = app.locator('#appHelpModal [data-support-entry]');
  await expect(entry).toHaveClass(/sfoc-support-unread/);
  const left = await entry.boundingBox();
  const right = await app.locator('#appHelpModalTourBtn').boundingBox();
  expect(left.x).toBeLessThan(right.x);
  expect(await worker.evaluate(() => self.supportTest.reads)).toEqual([]);
  const popup = await openPopup(context, extensionId);
  await expect(popup.locator('#openPopupHelpBtn')).toHaveClass(/sfoc-support-unread/);
  await openPopupSupport(popup);
  expect(await worker.evaluate(() => self.supportTest.reads)).toEqual([]);
  await popup.locator('[data-support-ticket="ticket-1"]').click();
  await expect(popup.locator('[data-support-messages]')).toContainText('First support answer');
  await expect.poll(() => worker.evaluate(() => self.supportTest.reads)).toContain('ticket-1');
  await expect(app.locator('#workbenchHelpBtn')).toHaveClass(/sfoc-support-unread/);
  await popup.getByRole('button', { name: 'Back to my tickets' }).click();
  await popup.locator('[data-support-ticket="ticket-2"]').click();
  await expect(popup.locator('[data-support-messages]')).toContainText('Second support answer');
  await expect(popup.locator('#openPopupHelpBtn')).not.toHaveClass(/sfoc-support-unread/);
  await expect(app.locator('#workbenchHelpBtn')).not.toHaveClass(/sfoc-support-unread/);
  await expect.poll(() => worker.evaluate(() => self.supportTest.reads)).toEqual(['ticket-1', 'ticket-2']);
});

test('tickets and explicit replies survive page changes, failed sending keeps the draft, and flag removal hides access', async ({ extensionContext: context, extensionId, extensionWorker: worker }) => {
  const page = await openPopup(context, extensionId);
  await openPopupSupport(page);
  await createTicket(page, 'First ticket', 'First issue');
  await createTicket(page, 'Second ticket', 'Second issue');
  await page.getByRole('button', { name: 'Back to my tickets' }).click();
  await page.locator('[data-support-ticket="ticket-1"]').click();
  await worker.evaluate(() => { self.supportTest.failSend = true; });
  await page.getByRole('textbox', { name: 'Your reply' }).fill('Saved reply for the first ticket');
  await page.getByRole('button', { name: 'Send reply', exact: true }).click();
  await expect(page.locator('[data-support-error]')).toContainText('Could not connect');
  await expect(page.getByRole('textbox', { name: 'Your reply' })).toHaveValue('Saved reply for the first ticket');
  await worker.evaluate(() => { self.supportTest.failSend = false; });
  await page.reload();
  await page.locator('#openPopupHelpBtn').click();
  await openPopupSupport(page);
  await expect(page.getByRole('textbox', { name: 'Your reply' })).toHaveValue('Saved reply for the first ticket');
  await page.getByRole('button', { name: 'Send reply', exact: true }).click();
  await expect(page.locator('[data-support-messages]')).toContainText('Saved reply for the first ticket');
  expect(await worker.evaluate(() => self.supportTest.sent.at(-1).ticket_id)).toBe('ticket-1');
  await setLocalStorage(worker, {
    sfocPosthogFeatureFlagsSnapshot: { flags: { sfoc_support_center: { enabled: false, payload: { enabled: false } } } },
    [SUPPORT_AVAILABILITY_KEY]: { enabled: false, payload: { enabled: false } }
  });
  await expect(page.locator('[data-support-content]')).toContainText('Support is not available');
  await page.locator('[data-support-close]').click();
  await expect(page.locator('#popupHelpModal [data-support-entry]')).toBeHidden();
});

test('standalone coverage and log section Help open the same accessible Support modal in Spanish and light theme', async ({ extensionContext: context, extensionId, extensionWorker: worker }, testInfo) => {
  await setLocalStorage(worker, { soc_language: 'es', soc_extension_config: { telemetryEnabled: false, uiTheme: 'light' } });
  const page = await openExtensionPage(context, extensionId, 'code/apex-coverage-viewer.html');
  await page.setViewportSize({ width: 390, height: 630 });
  await page.locator('#apexCovViewerHelp').click();
  await expect(page.locator('.apex-log-help-modal [data-support-entry]')).toBeVisible();
  await page.locator('.apex-log-help-modal [data-support-entry]').click();
  await page.locator('[data-support-new]').click();
  await expect(page.getByRole('textbox', { name: 'Asunto', exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Descripción', exact: true })).toBeVisible();
  const panel = page.locator('.sfoc-support-panel');
  expect(await panel.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe('rgb(255, 255, 255)');
  const accessibility = await new AxeBuilder({ page }).include('#sfocSupportModal').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(accessibility.violations).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('support-light.png') });
  await page.keyboard.press('Escape');
  await expect(page.locator('.apex-log-help-modal')).toBeVisible();
  await expect(page.locator('.apex-log-help-modal [data-support-entry]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#apexCovViewerHelp')).toBeFocused();

  // Open the existing log section Help component without staging Salesforce data.
  await page.evaluate(async () => {
    const { openTabHelpModal } = await import('../code/lib/apexLogViewer/tabHelpModal.js');
    const { t } = await import('../shared/i18n.js');
    openTabHelpModal(t, 'summary');
  });
  await page.locator('.apex-log-help-modal:not([hidden]) [data-support-entry]').click();
  await expect(page.locator('#sfocSupportModal')).toHaveAttribute('aria-hidden', 'false');
  await expect(page.locator('#ph-conversations-widget-container')).toHaveCount(0);
});

test('a late reply keeps both dots until its visible conversation is read; private notes and HTML never render', async ({ extensionContext: context, extensionId, extensionWorker: worker }) => {
  const page = await openPopup(context, extensionId);
  await openPopupSupport(page);
  await createTicket(page, 'Reply test', 'Original issue');
  await page.keyboard.press('Escape');
  await worker.evaluate(async () => {
    const ticket = self.supportTest.tickets[0];
    ticket.unread_count = 1;
    self.supportTest.messages[ticket.id].push(
      { id: 'public', content: '<img src=x onerror=alert(1)> A real answer', author_type: 'human', created_at: new Date().toISOString() },
      { id: 'private', content: 'Internal note must not render', author_type: 'human', is_private: true, created_at: new Date().toISOString() }
    );
    const stored = await chrome.storage.local.get('sfocSupportStateV1');
    stored.sfocSupportStateV1.lastSyncAt = 0;
    await chrome.storage.local.set(stored);
  });
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('#openPopupHelpBtn')).toHaveClass(/sfoc-support-unread/);
  await expect(page.locator('#popupHelpModal [data-support-entry]')).toHaveClass(/sfoc-support-unread/);
  expect(await worker.evaluate(() => self.supportTest.reads)).toEqual([]);
  await openPopupSupport(page);
  await expect(page.locator('[data-support-messages]')).toContainText('<img src=x onerror=alert(1)> A real answer');
  await expect(page.locator('[data-support-messages] img')).toHaveCount(0);
  await expect(page.locator('[data-support-messages]')).not.toContainText('Internal note must not render');
  await expect(page.locator('#openPopupHelpBtn')).not.toHaveClass(/sfoc-support-unread/);
});

test('a reply appearing within the cache window shows both dots on focus without opening Support', async ({ extensionContext: context, extensionId, extensionWorker: worker }) => {
  const page = await openPopup(context, extensionId);
  await openPopupSupport(page);
  await createTicket(page, 'Waiting', 'Please help');
  await page.keyboard.press('Escape');
  await expect(page.locator('#openPopupHelpBtn')).not.toHaveClass(/sfoc-support-unread/);
  await worker.evaluate(async () => {
    self.supportTest.tickets[0].unread_count = 1;
    self.supportTest.messages['ticket-1'].push({ id: 'support-reply', content: 'Hello', author_type: 'human', created_at: new Date().toISOString() });
    const stored = await chrome.storage.local.get('sfocSupportStateV1');
    stored.sfocSupportStateV1.lastSyncAt = Date.now();
    await chrome.storage.local.set(stored);
  });
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('#openPopupHelpBtn')).toHaveClass(/sfoc-support-unread/);
  await expect(page.locator('#popupHelpModal [data-support-entry]')).toHaveClass(/sfoc-support-unread/);
  expect(await worker.evaluate(() => self.supportTest.reads)).toEqual([]);
});

test('background alarm detects a reply with every extension page closed', async ({ extensionContext: context, extensionId, extensionWorker: worker }) => {
  test.setTimeout(80000);
  const page = await openPopup(context, extensionId);
  await openPopupSupport(page);
  await createTicket(page, 'Background', 'Please help');
  await expect.poll(() => worker.evaluate(async () => !!(await chrome.alarms.get('sfocSupportUnreadCheck')))).toBe(true);
  const alarm = await worker.evaluate(async () => ({
    scheduled: (await chrome.alarms.get('sfocSupportUnreadCheck')).scheduledTime,
    opened: (await chrome.storage.local.get('sfocSupportStateV1')).sfocSupportStateV1.lastConversationOpenedAt
  }));
  expect(alarm.scheduled - alarm.opened).toBeGreaterThanOrEqual(299000);
  expect(alarm.scheduled - alarm.opened).toBeLessThan(305000);
  await Promise.all(context.pages().map((current) => current.close()));
  await worker.evaluate(async () => {
    self.supportTest.tickets[0].unread_count = 1;
    await chrome.alarms.create('sfocSupportUnreadCheck', { when: Date.now() + 100 });
  });
  await expect.poll(() => worker.evaluate(async () => {
    const stored = await chrome.storage.local.get('sfocSupportStateV1');
    return stored.sfocSupportStateV1.tickets[0]?.unread_count;
  }), { timeout: 45000 }).toBe(1);
  expect(await worker.evaluate(() => self.supportTest.reads)).toEqual([]);
  await expect.poll(() => worker.evaluate(async () => !!(await chrome.alarms.get('sfocSupportUnreadCheck')))).toBe(true);
});

test('support replies show trusted images and safe links without rendering unsafe HTML or tracking images', async ({ extensionContext: context, extensionId, extensionWorker: worker }) => {
  const imageUrl = 'https://eu-media.posthog.com/uploaded_media/01a25702-4153-0000-f5af-38e92d3a5fd6';
  await worker.evaluate((url) => {
    self.supportTest.tickets = [{ id: 'ticket-1', status: 'open', unread_count: 0 }];
    self.supportTest.messages['ticket-1'] = [
      { id: 'a', content: `Here is the image:\n\n![fondo.jpg](${url})\n\n[Guide](https://example.com/guide)\n\n![tracker](https://evil.example/track)\n\n<script>alert(1)</script>`, author_type: 'human', created_at: new Date().toISOString() },
      { id: 'b', content: '![bad](javascript:alert(1))', author_type: 'human', created_at: new Date().toISOString() }
    ];
  }, imageUrl);
  await context.route(imageUrl, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lxsAAAAASUVORK5CYII=', 'base64') }));
  const page = await openPopup(context, extensionId);
  await openPopupSupport(page);
  await page.locator('[data-support-ticket="ticket-1"]').click();
  const messages = page.locator('[data-support-messages]');
  await expect(messages.locator('img')).toHaveCount(1);
  await expect(messages.locator('img')).toHaveAttribute('src', imageUrl);
  await expect(messages.locator('img')).toHaveAttribute('alt', 'fondo.jpg');
  await expect(messages.getByRole('link', { name: 'Guide' })).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(messages).toContainText('<script>alert(1)</script>');
  await expect(messages.locator('script')).toHaveCount(0);
  await expect(messages.locator('a[href^="javascript:"]')).toHaveCount(0);
  await context.unroute(imageUrl);
});

test('support replies retain rich formatting, lists, links and code from the support editor', async ({ extensionContext: context, extensionId, extensionWorker: worker }) => {
  await worker.evaluate(() => {
    self.supportTest.tickets = [{ id: 'ticket-1', status: 'open', unread_count: 0 }];
    self.supportTest.messages['ticket-1'] = [{
      id: 'rich', content: 'Plain fallback', author_type: 'human', created_at: new Date().toISOString(),
      rich_content: { type: 'doc', content: [
        { type: 'paragraph', content: [
          { type: 'text', text: 'Bold', marks: [{ type: 'bold' }] },
          { type: 'text', text: ' italic', marks: [{ type: 'italic' }] },
          { type: 'text', text: ' underline', marks: [{ type: 'underline' }] },
          { type: 'text', text: ' link', marks: [{ type: 'link', attrs: { href: 'https://example.com/guide' } }] },
          { type: 'text', text: ' unsafe', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }
        ] },
        { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Item one' }] }] }] },
        { type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Third item' }] }] }] },
        { type: 'codeBlock', content: [{ type: 'text', text: '<script>not executable</script>' }] },
        { type: 'image', attrs: { src: 'javascript:alert(1)', alt: 'Blocked image' } }
      ] }
    }];
  });
  const page = await openPopup(context, extensionId);
  await openPopupSupport(page);
  await page.locator('[data-support-ticket="ticket-1"]').click();
  const message = page.locator('[data-support-messages] .sfoc-support-message');
  await expect(message.locator('strong')).toHaveText('Bold');
  await expect(message.locator('em')).toHaveText(' italic');
  await expect(message.locator('u')).toHaveText(' underline');
  await expect(message.locator('ul li')).toContainText('Item one');
  await expect(message.locator('ol')).toHaveAttribute('start', '3');
  await expect(message.locator('ol li')).toContainText('Third item');
  await expect(message.locator('pre')).toHaveText('<script>not executable</script>');
  await expect(message.locator('a')).toHaveCount(1);
  await expect(message.locator('a')).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(message.locator('script, img')).toHaveCount(0);
  await expect(message).toContainText('Blocked image');
});

test('new replies remain unread while the user is scrolled up in the conversation', async ({ extensionContext: context, extensionId, extensionWorker: worker }) => {
  await worker.evaluate(() => {
    self.supportTest.tickets = [{ id: 'ticket-1', status: 'open', unread_count: 0 }];
    self.supportTest.messages['ticket-1'] = Array.from({ length: 30 }, (_, index) => ({
      id: `old-${index}`, content: `Previous message ${index}\nA second line of context.`, author_type: 'human', created_at: new Date().toISOString()
    }));
  });
  const page = await openPopup(context, extensionId);
  await openPopupSupport(page);
  await page.locator('[data-support-ticket="ticket-1"]').click();
  const messages = page.locator('[data-support-messages]');
  await expect(messages).toContainText('Previous message 29');
  await messages.evaluate((element) => { element.scrollTop = 0; });
  await worker.evaluate(() => {
    self.supportTest.tickets[0].unread_count = 1;
    self.supportTest.messages['ticket-1'].push({
      id: 'new-reply', content: 'New answer at the bottom', author_type: 'human', created_at: new Date().toISOString()
    });
  });
  await page.evaluate(async () => {
    await chrome.runtime.sendMessage({ type: 'support:request', action: 'sync', force: true });
    window.dispatchEvent(new Event('focus'));
  });
  await expect(messages).toContainText('New answer at the bottom');
  await expect(page.locator('#openPopupHelpBtn')).toHaveClass(/sfoc-support-unread/);
  expect(await worker.evaluate(() => self.supportTest.reads)).toEqual([]);
  await messages.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await expect(page.locator('#openPopupHelpBtn')).not.toHaveClass(/sfoc-support-unread/);
});

test('resolved tickets show a rating once, preserve it across reload and allow a reply', async ({ extensionContext: context, extensionId, extensionWorker: worker }) => {
  const page = await openPopup(context, extensionId);
  await openPopupSupport(page);
  await createTicket(page, 'Help', 'Need assistance');
  await expect(page.locator('[data-support-status]')).toContainText('New');
  await worker.evaluate(() => { self.supportTest.tickets[0].status = 'resolved'; });
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('[data-support-status]')).toContainText('Resolved');
  await expect(page.getByText('How would you rate the help you received?')).toBeVisible();
  await page.getByRole('radio', { name: '5 out of 5' }).check();
  await page.getByRole('button', { name: 'Send rating' }).click();
  await expect(page.getByText('Thank you for your feedback.')).toBeVisible();
  expect(await worker.evaluate(() => self.supportTest.feedback.map((event) => event.properties))).toEqual([{ ticket_id: 'ticket-1', rating: 5 }]);
  await page.reload();
  await page.locator('#openPopupHelpBtn').click();
  await openPopupSupport(page);
  await expect(page.getByText('Thank you for your feedback.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Your reply' }).fill('I still need help');
  await page.getByRole('button', { name: 'Send reply' }).click();
  await expect(page.locator('[data-support-messages]')).toContainText('I still need help');
  expect(await worker.evaluate(() => self.supportTest.feedback.length)).toBe(1);
});

test('activating Support reveals the button in open Anonymous Apex Help despite a recent disabled cache', async ({ extensionContext: context, extensionId, extensionWorker: worker }, testInfo) => {
  await setLocalStorage(worker, {
    [SUPPORT_AVAILABILITY_KEY]: { enabled: false, payload: { enabled: true } },
    sfocPosthogFeatureFlagsSnapshot: {
      fetchedAt: Date.now(), flags: { sfoc_support_center: { enabled: false, payload: { enabled: true } } }
    },
    lastSuccessfulFeatureFlagsFetchAt: Date.now()
  });
  await context.unroute(posthogUrls);
  let enabled = false;
  let flagRequests = 0;
  await context.route(posthogUrls, async (route) => {
    if (new URL(route.request().url()).pathname.startsWith('/flags')) {
      flagRequests += 1;
      // Make the SDK's immediate cached callback arrive before the new response.
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    await route.fulfill({ json: {
      featureFlags: { sfoc_support_center: enabled },
      featureFlagPayloads: { sfoc_support_center: { enabled: true } }
    }, headers: { 'access-control-allow-origin': '*' } });
  });

  const app = await openExtensionPage(context, extensionId, 'code/code.html?nav=development&op=AnonymousApex');
  await waitForCodeBoot(app);
  await app.locator('#workbenchHelpBtn').click();
  const entry = app.locator('#appHelpModal [data-support-entry]');
  await expect(app.locator('#appHelpModalTourBtn')).toHaveText('Repeat tour');
  await expect(entry).toBeHidden();

  const popup = await openExtensionPage(context, extensionId, 'popup/popup.html');
  await popup.evaluate(async () => {
    const { initPosthogClient } = await import('../shared/posthogClient.js');
    const { refreshFeatureFlagsIfStale } = await import('../shared/posthogFeatureFlagLoader.js');
    const ph = await initPosthogClient({ awaitReady: true });
    await refreshFeatureFlagsIfStale(ph, { force: true });
  });
  await expect.poll(() => flagRequests).toBeGreaterThan(0);
  const beforeActivation = flagRequests;
  enabled = true;
  await popup.reload();
  await popup.locator('#openPopupHelpBtn').click();
  await expect(popup.locator('#popupHelpModal [data-support-entry]')).toBeVisible();
  await expect(entry).toBeVisible();
  expect(flagRequests).toBeGreaterThan(beforeActivation);
  const left = await entry.boundingBox();
  const right = await app.locator('#appHelpModalTourBtn').boundingBox();
  expect(left.x).toBeLessThan(right.x);
  await app.bringToFront();
  await app.locator('#appHelpModal .app-help-modal-panel').screenshot({ path: testInfo.outputPath('anonymous-apex-support-visible.png') });
  await entry.click();
  await expect(app.locator('#sfocSupportModal')).toHaveAttribute('aria-hidden', 'false');
});
