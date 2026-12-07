import { ALL_ONBOARDING_TOOLS } from '../shared/helpToolIds.js';
import { isPosthogApiConfigured } from '../shared/posthogConfigured.js';
import { PRODUCT_FEEDBACK_SURVEY_ID } from '../shared/posthogProductSurvey.js';
import { expect, test, setLocalStorage, waitForCodeBoot } from './extension.fixture.js';

const posthogRoutes = /^https:\/\/eu(?:\.i)?\.posthog\.com\//;
const types = ['rating', 'single_choice', 'open', 'single_choice', 'single_choice', 'single_choice',
  'single_choice', 'single_choice', 'single_choice', 'single_choice', 'open'];
const survey = {
  id: PRODUCT_FEEDBACK_SURVEY_ID,
  name: 'SFOC – Product feedback',
  type: 'api',
  schedule: 'once',
  start_date: '2026-12-01T00:00:00Z',
  end_date: null,
  current_iteration: null,
  questions: types.map((type, index) => ({
    id: `question-${index + 1}`,
    type,
    question: `Question ${index + 1}`,
    optional: index > 1,
    ...(type === 'rating' && { scale: 5, lowerBoundLabel: 'Low', upperBoundLabel: 'High' }),
    ...(type === 'single_choice' && { choices: ['Connecting orgs', 'Comparing metadata or code'] }),
    translations: {
      es: {
        question: `Pregunta ${index + 1}`,
        ...(type === 'rating' && { lowerBoundLabel: 'Baja', upperBoundLabel: 'Alta' }),
        ...(type === 'single_choice' && { choices: ['Conectar organizaciones', 'Comparar metadatos o código'] })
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
    soc_extension_config: { telemetryEnabled: true },
    sfocUiMode: 'v2',
    sfocOnboardingSeen: {
      tools: Object.fromEntries(ALL_ONBOARDING_TOOLS.map((id) => [id, true])),
      helpOpened: true,
      telemetryNoticeDismissed: true,
      firstInstallWelcomeDismissed: true
    }
  });
});

test.afterEach(async ({ extensionContext }) => {
  await extensionContext.unroute(posthogRoutes);
  await Promise.all(extensionContext.pages().map((page) => page.close()));
});

function date(day) {
  return new Date(2026, 11, day, 12);
}

async function openWorkbench(context, extensionId, day) {
  const page = await context.newPage();
  await page.clock.setFixedTime(date(day));
  await page.goto(`chrome-extension://${extensionId}/code/code.html`);
  await waitForCodeBoot(page);
  return page;
}

async function moveToDay(page, day) {
  await page.clock.setFixedTime(date(day));
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
}

async function trackSubmission(page) {
  await page.evaluate(async () => {
    const { getPosthogClient } = await import('../shared/posthogClient.js');
    const ph = getPosthogClient();
    // The test intercepts ingestion and runs in headless Chromium.
    ph.set_config({ opt_out_useragent_filter: true });
    window.productFeedbackSubmissions = [];
    ph.on('eventCaptured', ({ event, properties }) => {
      if (event === 'survey sent') window.productFeedbackSubmissions.push(properties);
    });
  });
}

test('offers eleven localized questions and sends one response with only the answers given', async ({
  extensionContext: context, extensionId, extensionWorker
}) => {
  await setLocalStorage(extensionWorker, {
    soc_language: 'es',
    sfoc_telemetry_install_id: '98cb12b9-a5ed-4819-9465-d4791ffc986a'
  });
  const page = await openWorkbench(context, extensionId, 7);
  await page.setViewportSize({ width: 390, height: 630 });
  const panel = page.getByRole('complementary', { name: 'Tu opinión sobre Salesforce Org Compare' });
  await expect(panel).toBeVisible();
  const bounds = await panel.boundingBox();
  expect(bounds.x).toBe(16);
  expect(bounds.y + bounds.height).toBe(630 - 16);
  await expect(panel.getByText('Pregunta 4')).toHaveCount(0);

  await trackSubmission(page);
  await panel.getByRole('button', { name: 'Responder 8 preguntas más' }).click();
  await expect(panel.getByText('Pregunta 4')).toHaveCount(0);
  await panel.getByRole('radio', { name: '4', exact: true }).focus();
  await page.keyboard.press('Space');
  await panel.getByRole('combobox', { name: 'Pregunta 2' }).selectOption({ label: 'Comparar metadatos o código' });
  await panel.getByRole('button', { name: 'Responder 8 preguntas más' }).click();
  await expect(panel.getByRole('heading', { name: 'Preguntas opcionales' })).toBeFocused();
  await expect(panel.locator('.sfoc-feedback-section:not([hidden]) .sfoc-feedback-question')).toHaveCount(8);
  await panel.getByRole('textbox', { name: 'Pregunta 11' }).fill('  Vista por paquete  ');
  await panel.getByRole('button', { name: 'Enviar con lo respondido' }).click();
  await expect(page.getByText('Gracias por tu opinión.')).toBeVisible();
  const events = await page.evaluate(() => window.productFeedbackSubmissions);
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({
    $survey_id: PRODUCT_FEEDBACK_SURVEY_ID,
    $survey_language: 'es',
    $survey_completed: true,
    $survey_submission_id: expect.any(String),
    '$survey_response_question-1': 4,
    '$survey_response_question-2': 'Comparing metadata or code',
    '$survey_response_question-11': 'Vista por paquete'
  });
  expect(events[0]).not.toHaveProperty('$survey_response_question-4');

  await moveToDay(page, 8);
  await page.reload();
  await waitForCodeBoot(page);
  await expect(panel).toHaveCount(0);
});

test('shares the daily limit across tabs and ends reminders after seven local days', async ({
  extensionContext: context, extensionId, extensionWorker
}) => {
  await setLocalStorage(extensionWorker, {
    soc_language: 'en',
    sfoc_telemetry_install_id: '73b9f845-cec3-4575-bb3e-5693a4f06f0c'
  });
  const first = await openWorkbench(context, extensionId, 7);
  const card = (page) => page.getByRole('complementary', { name: 'Your feedback on Salesforce Org Compare' });
  await expect(card(first)).toBeVisible();

  const second = await openWorkbench(context, extensionId, 7);
  await expect(card(second)).toHaveCount(0);
  await first.bringToFront();
  await card(first).getByRole('button', { name: 'Later' }).click();
  await first.reload();
  await waitForCodeBoot(first);
  await expect(card(first)).toHaveCount(0);

  await moveToDay(second, 8);
  await expect(card(second)).toBeVisible();
  await card(second).getByRole('button', { name: 'Later' }).click();
  await moveToDay(second, 13);
  await expect(card(second)).toBeVisible();
  await moveToDay(second, 14);
  await expect(card(second)).toHaveCount(0);
});

test('supports the short submission and hides the survey when telemetry is disabled', async ({
  extensionContext: context, extensionId, extensionWorker
}) => {
  await setLocalStorage(extensionWorker, {
    soc_language: 'en',
    soc_extension_config: { telemetryEnabled: false },
    sfoc_telemetry_install_id: '941d907b-04a8-4d2a-9458-c6cefe502497'
  });
  const page = await openWorkbench(context, extensionId, 7);
  const panel = page.getByRole('complementary', { name: 'Your feedback on Salesforce Org Compare' });
  await expect(panel).toHaveCount(0);
  await setLocalStorage(extensionWorker, { soc_extension_config: { telemetryEnabled: true } });
  await expect(panel).toBeVisible();
  await trackSubmission(page);

  await panel.getByRole('radio', { name: '3', exact: true }).focus();
  await page.keyboard.press('Space');
  await panel.getByRole('combobox', { name: 'Question 2' }).selectOption({ label: 'Connecting orgs' });
  await panel.getByRole('button', { name: 'Send my answers' }).click();
  await expect(page.getByText('Thanks for your feedback.')).toBeVisible();
  const events = await page.evaluate(() => window.productFeedbackSubmissions);
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({ '$survey_response_question-1': 3, '$survey_response_question-2': 'Connecting orgs' });
  expect(events[0]).not.toHaveProperty('$survey_response_question-3');
});
