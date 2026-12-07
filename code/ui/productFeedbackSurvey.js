import { getTelemetryEnabled } from '../../shared/extensionSettings.js';
import { getCurrentLang, t } from '../../shared/i18n.js';
import { initPosthogClient } from '../../shared/posthogClient.js';
import { isPosthogApiConfigured } from '../../shared/posthogConfigured.js';
import {
  PRODUCT_FEEDBACK_INITIAL_QUESTIONS,
  PRODUCT_FEEDBACK_SURVEY_ID,
  canShowProductFeedback,
  findProductFeedbackSurvey,
  isProductFeedbackWindowOpen,
  localSurveyDay,
  productFeedbackEventProperties,
  productFeedbackResponse
} from '../../shared/posthogProductSurvey.js';
import { isPosthogSurveyPopupOpen } from './posthogSurveyGate.js';

const STORAGE_PREFIX = `sfoc_posthog_product_feedback:${PRODUCT_FEEDBACK_SURVEY_ID}:`;

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function button(key, type = 'button') {
  const element = node('button', 'sfoc-feedback-button', t(`productFeedback.${key}`));
  element.type = type;
  return element;
}

function renderQuestion(question) {
  if (question.type === 'rating') {
    const fieldset = node('fieldset', 'sfoc-feedback-question');
    fieldset.append(node('legend', '', question.question));
    if (question.description) fieldset.append(node('p', 'sfoc-feedback-hint', question.description));
    const choices = node('div', 'sfoc-feedback-rating');
    for (let score = 1; score <= question.scale; score += 1) {
      const label = node('label');
      const input = node('input');
      input.type = 'radio';
      input.name = question.id;
      input.value = String(score);
      input.required = !question.optional;
      const bound = score === 1 ? question.lowerBoundLabel : score === question.scale ? question.upperBoundLabel : '';
      if (bound) input.setAttribute('aria-label', `${score} · ${bound}`);
      label.append(input, node('span', '', String(score)));
      choices.append(label);
    }
    const bounds = node('div', 'sfoc-feedback-bounds');
    bounds.append(node('span', '', question.lowerBoundLabel), node('span', '', question.upperBoundLabel));
    fieldset.append(choices, bounds);
    return fieldset;
  }

  const field = node('div', 'sfoc-feedback-question');
  const label = node('label', '', question.question);
  label.htmlFor = `sfoc-feedback-${question.id}`;
  const select = question.type === 'single_choice';
  const input = node(select ? 'select' : 'textarea', 'sfoc-feedback-input');
  input.id = label.htmlFor;
  input.name = question.id;
  input.required = !question.optional;
  if (select) {
    input.add(new Option(t('productFeedback.choose'), ''));
    question.choices.forEach((choice, index) => input.add(new Option(choice, String(index))));
  } else {
    input.rows = 2;
    input.maxLength = 1000;
  }
  field.append(label, input);
  return field;
}

export function createFeedbackPanel(survey, language, onSubmit, onDismiss, { inline = false } = {}) {
  const previouslyFocused = document.activeElement;
  const panel = node('aside', 'sfoc-feedback-panel ph-no-capture');
  if (inline) panel.classList.add('sfoc-feedback-panel--inline');
  const title = node('h2', '', t(inline ? 'logiFeedback.title' : 'productFeedback.title'));
  title.id = inline ? 'sfoc-logi-feedback-title' : 'sfoc-product-feedback-title';
  panel.setAttribute('aria-labelledby', title.id);
  panel.lang = language;

  const header = node('header', 'sfoc-feedback-header');
  const later = button('close');
  header.append(title, later);

  const form = node('form', 'sfoc-feedback-form');
  const questions = node('div', 'sfoc-feedback-questions');
  const initial = node('div', 'sfoc-feedback-section');
  const optional = node('div', 'sfoc-feedback-section');
  const optionalTitle = node('h3', '', t('productFeedback.optional'));
  optionalTitle.tabIndex = -1;
  optional.append(optionalTitle, node('p', 'sfoc-feedback-hint', t('productFeedback.optionalHint')));
  survey.questions.slice(0, PRODUCT_FEEDBACK_INITIAL_QUESTIONS)
    .forEach((question) => initial.append(renderQuestion(question)));
  optional.hidden = true;
  questions.append(initial, optional);

  const footer = node('footer', 'sfoc-feedback-footer');
  const error = node('p', 'sfoc-feedback-error');
  error.setAttribute('role', 'alert');
  error.hidden = true;
  const actions = node('div', 'sfoc-feedback-actions');
  const send = button('send', 'submit');
  send.classList.add('sfoc-feedback-primary');
  const more = button('more', 'submit');
  actions.append(send, more);
  footer.append(error, actions);
  form.append(questions, footer);
  panel.append(header, form);

  let sending = false;
  const dismiss = () => {
    if (!sending) onDismiss();
  };
  later.addEventListener('click', dismiss);
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    dismiss();
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (sending) return;
    if (event.submitter === more) {
      survey.questions.slice(PRODUCT_FEEDBACK_INITIAL_QUESTIONS)
        .forEach((question) => optional.append(renderQuestion(question)));
      initial.hidden = true;
      optional.hidden = false;
      more.hidden = true;
      send.textContent = t('productFeedback.sendMore');
      questions.scrollTop = 0;
      optionalTitle.focus();
      return;
    }

    error.hidden = true;
    sending = true;
    send.disabled = more.disabled = later.disabled = true;
    try {
      await onSubmit(new FormData(form), !optional.hidden);
    } catch {
      error.textContent = t('productFeedback.sendError');
      error.hidden = false;
    } finally {
      sending = false;
      send.disabled = more.disabled = later.disabled = false;
    }
  });

  function restoreFocus() {
    if (panel.contains(document.activeElement) && previouslyFocused?.isConnected) {
      previouslyFocused.focus();
    }
  }

  return {
    element: panel,
    close() {
      restoreFocus();
      panel.remove();
    },
    thank() {
      restoreFocus();
      const status = node('p', 'sfoc-feedback-status');
      status.setAttribute('role', 'status');
      panel.replaceChildren(status);
      panel.removeAttribute('aria-labelledby');
      status.textContent = t('productFeedback.thanks');
      window.setTimeout(() => panel.remove(), 4000);
    }
  };
}

async function readState(key) {
  return (await chrome.storage.local.get(key))[key];
}

function hasActiveOverlay() {
  return document.body.classList.contains('driver-active') || isPosthogSurveyPopupOpen();
}

export function setupProductFeedbackSurvey() {
  if (!isPosthogApiConfigured()) return;

  let active;
  let checking = false;
  let midnightTimer;
  let overlayTimer;

  function closePanel() {
    active?.panel.close();
    active = undefined;
  }

  function scheduleMidnightCheck() {
    window.clearTimeout(midnightTimer);
    const next = new Date();
    next.setHours(24, 0, 0, 0);
    midnightTimer = window.setTimeout(check, Math.max(1, next.getTime() - Date.now()));
  }

  async function check() {
    if (checking || document.visibilityState !== 'visible') return;
    if (!getTelemetryEnabled()) {
      closePanel();
      return;
    }

    scheduleMidnightCheck();
    const day = localSurveyDay();
    if (active) {
      if (!isProductFeedbackWindowOpen(active.state, day)) closePanel();
      return;
    }
    if (hasActiveOverlay()) {
      window.clearTimeout(overlayTimer);
      overlayTimer = window.setTimeout(check, 1500);
      return;
    }

    checking = true;
    try {
      const ph = await initPosthogClient({ awaitReady: true });
      if (!ph || ph.has_opted_out_capturing?.() || !getTelemetryEnabled()) return;
      const key = `${STORAGE_PREFIX}${ph.get_distinct_id()}`;
      if (!canShowProductFeedback(await readState(key), day)) return;

      const language = getCurrentLang();
      // The app owns the reminder cadence, including redisplay after a dismissal.
      const surveys = await new Promise((resolve) => {
        ph.getSurveys(resolve, true);
      });
      const survey = findProductFeedbackSurvey(surveys, language);
      if (!survey) return;

      await navigator.locks.request(key, async () => {
        const previous = await readState(key);
        const today = localSurveyDay();
        if (!canShowProductFeedback(previous, today) || !getTelemetryEnabled() ||
            document.visibilityState !== 'visible' || ph.has_opted_out_capturing?.()) return;
        if (hasActiveOverlay()) {
          window.clearTimeout(overlayTimer);
          overlayTimer = window.setTimeout(check, 1500);
          return;
        }

        const state = {
          firstShownDay: previous?.firstShownDay ?? today,
          lastShownDay: today,
          submissionId: previous?.submissionId ?? crypto.randomUUID(),
          completed: false
        };
        const eventProperties = productFeedbackEventProperties(survey, language);
        const panel = createFeedbackPanel(survey, language, async (fields, includeOptionalQuestions) => {
          const properties = productFeedbackResponse(survey, language, state.submissionId, fields, includeOptionalQuestions);
          if (!properties) throw new Error('Missing product feedback answers');

          await navigator.locks.request(key, async () => {
            const current = await readState(key);
            if (current?.lastShownDay !== state.lastShownDay || !isProductFeedbackWindowOpen(current, localSurveyDay()) ||
                !getTelemetryEnabled() || ph.has_opted_out_capturing?.()) {
              closePanel();
              return;
            }
            if (!ph.capture('survey sent', properties, { send_instantly: true })) {
              throw new Error('Product feedback event was not accepted');
            }
            state.completed = true;
            try {
              await chrome.storage.local.set({ [key]: { ...current, completed: true } });
            } catch (failure) {
              state.completed = false;
              throw failure;
            }
            if (panel.element.isConnected) panel.thank();
            if (active?.panel === panel) active = undefined;
          });
        }, () => {
          closePanel();
          if (getTelemetryEnabled()) ph.capture('survey dismissed', eventProperties);
        });

        await chrome.storage.local.set({ [key]: state });
        if (!getTelemetryEnabled() || document.visibilityState !== 'visible') {
          if (previous) await chrome.storage.local.set({ [key]: previous });
          else await chrome.storage.local.remove(key);
          return;
        }
        active = { key, state, panel };
        document.body.append(panel.element);
        ph.capture('survey shown', eventProperties);
      });
    } catch {
      // Survey loading and persistence must not interrupt the workbench.
    } finally {
      checking = false;
    }
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !active) return;
    const updated = changes[active.key]?.newValue;
    if (updated && ((updated.completed && !active.state.completed) || updated.lastShownDay > active.state.lastShownDay)) {
      closePanel();
    }
  });
  window.addEventListener('sfoc:extension-settings-changed', () => {
    if (!getTelemetryEnabled()) closePanel();
    else void check();
  });
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', check);
  void check();
}
