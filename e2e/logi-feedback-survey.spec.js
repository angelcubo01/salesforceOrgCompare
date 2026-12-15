import { LOGI_FEEDBACK_COUNT_PREFIX, LOGI_FEEDBACK_SURVEY_ID } from '../shared/logi/logiFeedbackSurvey.js';
import { isPosthogApiConfigured } from '../shared/posthogConfigured.js';
import { expect, setLocalStorage, test, waitForCodeBoot } from './extension.fixture.js';

const posthogRoutes = /^https:\/\/eu(?:\.i)?\.posthog\.com\//;
const surveyRoute = /^https:\/\/eu(?:\.i)?\.posthog\.com\/api\/surveys\/\?/;
const spanishInstallId = '20d5e0e3-7c5e-46a9-9b05-fa3fbef54dd2';
const englishInstallId = '7d51a8f4-d71c-463a-9c84-c2bb44884535';
const survey = {
  id: LOGI_FEEDBACK_SURVEY_ID,
  name: 'SFOC – Logi feedback',
  type: 'api',
  start_date: '2026-12-01T00:00:00Z',
  end_date: null,
  current_iteration: null,
  questions: [
    'rating', 'single_choice', 'open', 'single_choice', 'single_choice', 'single_choice',
    'rating', 'single_choice', 'single_choice', 'single_choice', 'open'
  ].map((type, index) => ({
    id: `logi-question-${index + 1}`,
    type,
    question: `Logi question ${index + 1}`,
    optional: index > 1,
    ...(type === 'rating' && { scale: 5, lowerBoundLabel: 'Low', upperBoundLabel: 'High' }),
    ...(type === 'single_choice' && { choices: ['Lack of context', 'None so far'] }),
    translations: {
      es: {
        question: `Pregunta de Logi ${index + 1}`,
        ...(type === 'rating' && { lowerBoundLabel: 'Baja', upperBoundLabel: 'Alta' }),
        ...(type === 'single_choice' && { choices: ['Falta de contexto', 'Nada por ahora'] })
      }
    }
  }))
};

test.skip(!isPosthogApiConfigured(), 'The browser integration needs a configured SDK; all PostHog requests are intercepted.');

test.beforeEach(async ({ extensionContext, extensionId, extensionWorker }) => {
  const storagePage = await extensionContext.newPage();
  await storagePage.goto(`chrome-extension://${extensionId}/icons/logo-horizontal.png`);
  await storagePage.evaluate(() => localStorage.clear());
  await storagePage.close();
  await extensionContext.route(posthogRoutes, async (route) => {
    const path = new URL(route.request().url()).pathname;
    const json = path === '/api/surveys/'
      ? { surveys: [survey] }
      : { surveys: true, featureFlags: {}, featureFlagPayloads: {} };
    await route.fulfill({ json, headers: { 'access-control-allow-origin': '*' } });
  });
  await setLocalStorage(extensionWorker, {
    sfocUiMode: 'v2',
    sfocOnboardingSeen: { helpOpened: true, telemetryNoticeDismissed: true, firstInstallWelcomeDismissed: true },
    soc_extension_config: { telemetryEnabled: true }
  });
});

test.afterEach(async ({ extensionContext }) => {
  await extensionContext.unroute(surveyRoute);
  await extensionContext.unroute(posthogRoutes);
  await Promise.all(extensionContext.pages().map((page) => page.close()));
});

function date(day) {
  return new Date(2026, 11, day, 12);
}

async function openLogi(context, extensionId, day, { controlTimers = false, interruptTour = false } = {}) {
  const page = await context.newPage();
  if (controlTimers) await page.clock.install({ time: date(day) });
  else await page.clock.setFixedTime(date(day));
  await page.goto(`chrome-extension://${extensionId}/code/code.html`);
  await waitForCodeBoot(page);
  if (interruptTour) {
    await page.evaluate(async () => {
      const { navigateToModeAndTool } = await import('./ui/appModeNav.js');
      const { startDriverToolOnboarding } = await import('./ui/driverOnboarding.js');
      await navigateToModeAndTool('development', 'AnonymousApex', { userInitiated: true });
      await startDriverToolOnboarding('AnonymousApex');
    });
    await expect(page.locator('body')).toHaveClass(/driver-active/);
  }
  await page.evaluate(async () => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    window.logiSurveyChatCalls = [];
    chrome.runtime.connect = () => { throw new Error('test fallback'); };
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message?.type === 'aiAdvisor:getConfig') {
        return { ok: true, config: { enabled: true, operational: true, showButton: true, maxIterationsPerChat: 20 } };
      }
      if (message?.type === 'aiAdvisor:getSessionIteration') return { ok: true, iteration: 0 };
      if (message?.type === 'aiAdvisor:checkUsageLimits' || message?.type === 'telemetry:logiUsage') return { ok: true };
      if (message?.type === 'aiAdvisor:chat') {
        window.logiSurveyChatCalls.push(message);
        return { ok: true, content: 'Use a sandbox.', iteration: 1, toolsSupported: true, localToolCalls: [] };
      }
      return original(message, ...rest);
    };
    const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
    await openLogiAdvisor({
      getParsed: () => ({}), getRawContent: () => '', getComparisonContext: () => ({}),
      surface: { id: 'logi.home', toolId: 'Home', actionIds: ['discover_tools'], getOrgId: () => null },
      payload: { logId: 'logi-survey', title: 'Logi', surfaceId: 'logi.home', toolId: 'Home' }
    });
  });
  return page;
}

async function moveToDay(page, day) {
  await page.clock.setFixedTime(date(day));
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
}

function logiCard(page) {
  return page.locator('#logiAdvisorFeedback .sfoc-feedback-panel--inline');
}

async function trackSubmissions(page) {
  await page.evaluate(async () => {
    const { getPosthogClient } = await import('../shared/posthogClient.js');
    const ph = getPosthogClient();
    ph.set_config({ opt_out_useragent_filter: true });
    window.logiSurveySubmissions = [];
    ph.on('eventCaptured', ({ event, properties }) => {
      if (event === 'survey sent') window.logiSurveySubmissions.push(properties);
    });
  });
}

test('opens at 30 in the shared slot, yields to Logi and sends the optional block only on request', async ({
  extensionContext: context, extensionId, extensionWorker
}) => {
  const countKey = `${LOGI_FEEDBACK_COUNT_PREFIX}${spanishInstallId}`;
  await setLocalStorage(extensionWorker, {
    soc_language: 'es', sfoc_telemetry_install_id: spanishInstallId, [countKey]: 29
  });
  const page = await openLogi(context, extensionId, 7, { interruptTour: true });
  await expect(page.locator('body')).not.toHaveClass(/driver-active/);
  const feedback = logiCard(page);
  const composer = page.locator('#logiAdvisorInput');
  await composer.fill('Draft for Logi');
  await expect(feedback).toHaveCount(0);

  await page.evaluate(async () => {
    const { showLogiClarification } = await import('./lib/logi/logiClarificationUi.js');
    const { t } = await import('../shared/i18n.js');
    const { escapeHtml } = await import('../shared/htmlEscape.js');
    const mount = document.querySelector('#logiAdvisorApproval');
    void showLogiClarification({
      mount, root: mount.closest('.logi-advisor-modal'), t, escapeHtml,
      questions: [{ question: 'Sandbox or production?', options: [{ label: 'Sandbox' }, { label: 'Production' }] }]
    });
  });
  const clarification = page.locator('.logi-clarification');
  await expect(clarification).toBeVisible();
  await setLocalStorage(extensionWorker, { [countKey]: 30 });
  await expect(feedback).toHaveCount(0);
  await clarification.locator('.logi-clarification-cancel').click();
  await composer.focus();
  await expect(feedback.getByRole('heading', { name: 'Tu opinión sobre Logi' })).toBeVisible();
  await expect(composer).toHaveValue('Draft for Logi');
  await expect(composer).toBeFocused();
  const [cardBounds, inputBounds] = await Promise.all([feedback.boundingBox(), composer.boundingBox()]);
  expect(cardBounds.y + cardBounds.height).toBeLessThan(inputBounds.y);
  const footerBounds = await feedback.locator('.sfoc-feedback-footer').boundingBox();
  expect(footerBounds.y + footerBounds.height).toBeLessThanOrEqual(cardBounds.y + cardBounds.height + 1);
  const questions = feedback.locator('.sfoc-feedback-questions');
  const hasInternalScroll = (element) => element.scrollHeight > element.clientHeight;
  expect(await questions.evaluate(hasInternalScroll)).toBe(false);

  await trackSubmissions(page);
  await feedback.getByRole('radio', { name: '4', exact: true }).focus();
  await page.keyboard.press('Space');
  await feedback.getByRole('combobox', { name: 'Pregunta de Logi 2' }).selectOption({ label: 'Falta de contexto' });

  await page.evaluate(async () => {
    const { showLogiExecutionApproval } = await import('./lib/logi/logiExecutionApproval.js');
    const { t } = await import('../shared/i18n.js');
    const { escapeHtml } = await import('../shared/htmlEscape.js');
    const mount = document.querySelector('#logiAdvisorApproval');
    void showLogiExecutionApproval({
      mount, root: mount.closest('.logi-advisor-modal'), t, escapeHtml,
      context: { id: 'test-org', label: 'Test Org', org: { isSandbox: true }, environment: { label: 'Sandbox' } },
      action: { confirmLabel: 'Run', risk: 'yellow' }, risk: 'yellow', isStillValid: () => true
    });
  });
  const approval = page.locator('.logi-advisor-execution-approval');
  await expect(approval).toBeVisible();
  await expect(feedback).toHaveCount(0);
  await approval.locator('.logi-advisor-approval-deny').click();
  await expect(feedback).toBeVisible();
  await expect(feedback.getByRole('radio', { name: '4', exact: true })).toBeChecked();

  await feedback.getByRole('button', { name: 'Responder 8 preguntas más' }).click();
  await expect(feedback.getByRole('heading', { name: 'Preguntas opcionales' })).toBeFocused();
  await expect(feedback.locator('.sfoc-feedback-section:not([hidden]) .sfoc-feedback-question')).toHaveCount(8);
  expect(await questions.evaluate(hasInternalScroll)).toBe(false);
  await feedback.getByRole('textbox', { name: 'Pregunta de Logi 11' }).fill('Probar Apex de principio a fin');
  await feedback.getByRole('button', { name: 'Enviar con lo respondido' }).click();
  await expect(feedback.getByRole('status')).toHaveText('Gracias por tu opinión.');
  const events = await page.evaluate(() => window.logiSurveySubmissions);
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({
    $survey_id: LOGI_FEEDBACK_SURVEY_ID, $survey_language: 'es', $survey_completed: true,
    '$survey_response_logi-question-1': 4, '$survey_response_logi-question-2': 'Lack of context',
    '$survey_response_logi-question-11': 'Probar Apex de principio a fin'
  });
  expect(events[0]).not.toHaveProperty('$survey_response_logi-question-4');
  expect(await page.evaluate(() => window.logiSurveyChatCalls)).toEqual([]);
  await expect(composer).toHaveValue('Draft for Logi');
  const next = await openLogi(context, extensionId, 8);
  await expect(logiCard(next)).toHaveCount(0);
});

test('shares the reminder limit between tabs and supports the short English submission', async ({
  extensionContext: context, extensionId, extensionWorker
}) => {
  await setLocalStorage(extensionWorker, {
    soc_language: 'en', sfoc_telemetry_install_id: englishInstallId,
    [`${LOGI_FEEDBACK_COUNT_PREFIX}${englishInstallId}`]: 30
  });
  const first = await openLogi(context, extensionId, 7);
  await expect(logiCard(first).getByRole('heading', { name: 'Your feedback on Logi' })).toBeVisible();
  await logiCard(first).getByRole('button', { name: 'Later' }).click();
  const second = await openLogi(context, extensionId, 7);
  await expect(logiCard(second)).toHaveCount(0);

  await moveToDay(second, 8);
  await expect(logiCard(second)).toBeVisible();
  await logiCard(second).getByRole('button', { name: 'Later' }).click();
  await moveToDay(second, 13);
  const feedback = logiCard(second);
  await expect(feedback).toBeVisible();
  await trackSubmissions(second);
  await feedback.getByRole('radio', { name: '3', exact: true }).focus();
  await second.keyboard.press('Space');
  await feedback.getByRole('combobox', { name: 'Logi question 2' }).selectOption({ label: 'None so far' });
  await feedback.getByRole('button', { name: 'Send my answers' }).click();
  await expect(feedback.getByRole('status')).toHaveText('Thanks for your feedback.');
  const events = await second.evaluate(() => window.logiSurveySubmissions);
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({ '$survey_response_logi-question-1': 3, '$survey_response_logi-question-2': 'None so far' });
  expect(events[0]).not.toHaveProperty('$survey_response_logi-question-4');
});

test('requires a published survey at display, while open, and before sending', async ({
  extensionContext: context, extensionId, extensionWorker
}) => {
  const installId = '168cbca5-0704-44cb-a0c7-d7a7467ce446';
  await setLocalStorage(extensionWorker, {
    soc_language: 'en', sfoc_telemetry_install_id: installId,
    [`${LOGI_FEEDBACK_COUNT_PREFIX}${installId}`]: 30
  });
  let published = { ...survey, start_date: null };
  let unavailable = false;
  let requests = 0;
  await context.route(surveyRoute, async (route) => {
    requests += 1;
    await route.fulfill({
      status: unavailable ? 503 : 200,
      json: { surveys: published ? [published] : [] },
      headers: { 'access-control-allow-origin': '*' }
    });
  });
  const page = await openLogi(context, extensionId, 7, { controlTimers: true });
  const feedback = logiCard(page);
  await expect.poll(() => requests).toBeGreaterThan(0);
  await expect(feedback).toHaveCount(0);

  published = survey;
  unavailable = true;
  const draftRequests = requests;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect.poll(() => requests).toBeGreaterThan(draftRequests);
  await expect(feedback).toHaveCount(0);

  unavailable = false;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(feedback).toBeVisible();
  await trackSubmissions(page);

  published = { ...survey, end_date: '2026-12-06T00:00:00Z' };
  await page.clock.fastForward(31_000);
  await expect(feedback).toHaveCount(0);

  published = survey;
  await moveToDay(page, 8);
  await expect(feedback).toBeVisible();
  await feedback.getByRole('radio', { name: '3', exact: true }).focus();
  await page.keyboard.press('Space');
  await feedback.getByRole('combobox', { name: 'Logi question 2' }).selectOption({ label: 'None so far' });
  published = null;
  await feedback.getByRole('button', { name: 'Send my answers' }).click();
  await expect(feedback).toHaveCount(0);
  expect(await page.evaluate(() => window.logiSurveySubmissions)).toEqual([]);
});
