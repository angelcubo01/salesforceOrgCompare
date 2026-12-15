import { getTelemetryEnabled } from '../../../shared/extensionSettings.js';
import { getCurrentLang } from '../../../shared/i18n.js';
import {
  LOGI_FEEDBACK_COUNT_PREFIX,
  LOGI_FEEDBACK_MIN_EVENTS,
  LOGI_FEEDBACK_STATE_PREFIX,
  findLogiFeedbackSurvey
} from '../../../shared/logi/logiFeedbackSurvey.js';
import { initPosthogClient } from '../../../shared/posthogClient.js';
import { isPosthogApiConfigured } from '../../../shared/posthogConfigured.js';
import {
  canShowProductFeedback,
  isProductFeedbackWindowOpen,
  localSurveyDay,
  productFeedbackEventProperties,
  productFeedbackResponse
} from '../../../shared/posthogProductSurvey.js';
import { TELEMETRY_INSTALL_ID_KEY } from '../../../shared/telemetryInstallId.js';
import { createFeedbackPanel } from '../../ui/productFeedbackSurvey.js';

const PUBLICATION_CHECK_INTERVAL_MS = 30_000;

async function readLocal(key) {
  return (await chrome.storage.local.get(key))[key];
}

async function loadPublishedSurvey(ph, language) {
  if (!getTelemetryEnabled() || ph.has_opted_out_capturing?.()) return null;
  try {
    const surveys = await new Promise((resolve) => {
      ph.getSurveys((list, context) => resolve(context?.isLoaded === true ? list : []), true);
    });
    return findLogiFeedbackSurvey(surveys, language);
  } catch {
    return null;
  }
}

export function setupLogiFeedbackSurvey(modal) {
  if (!isPosthogApiConfigured()) return;

  const approval = modal.querySelector('#logiAdvisorApproval');
  const mount = modal.querySelector('#logiAdvisorFeedback');
  const messages = modal.querySelector('#logiAdvisorMessages');
  const history = modal.querySelector('#logiAdvisorHistory');
  const archivedNotice = modal.querySelector('#logiAdvisorHistoryNotice');
  if (!approval || !mount || !messages || !history || !archivedNotice) return;

  let active;
  let checking = false;
  let checkAgain = false;
  let midnightTimer;
  let publicationTimer;

  function canPresent() {
    return getTelemetryEnabled() && document.visibilityState === 'visible' && !modal.hidden &&
      history.hidden && archivedNotice.hidden && messages.getAttribute('aria-busy') !== 'true' &&
      approval.childElementCount === 0;
  }

  function showPanel(panel) {
    const nearBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 72;
    mount.append(panel.element);
    if (nearBottom) panel.element.scrollIntoView({ block: 'nearest' });
  }

  function closePanel() {
    window.clearTimeout(publicationTimer);
    active?.panel.close();
    active = undefined;
  }

  function schedulePublicationCheck() {
    window.clearTimeout(publicationTimer);
    publicationTimer = window.setTimeout(revalidatePanel, PUBLICATION_CHECK_INTERVAL_MS);
  }

  async function revalidatePanel() {
    const current = active;
    if (!current || current.state.completed || current.revalidating || !canPresent()) return;
    current.revalidating = true;
    const published = await current.confirmPublication();
    current.revalidating = false;
    if (active !== current || current.state.completed) return;
    if (!published) {
      closePanel();
    } else if (canPresent()) {
      if (!current.panel.element.isConnected) showPanel(current.panel);
      schedulePublicationCheck();
    }
  }

  function scheduleMidnightCheck() {
    if (midnightTimer !== undefined) return;
    const next = new Date();
    next.setHours(24, 0, 0, 0);
    midnightTimer = window.setTimeout(() => {
      midnightTimer = undefined;
      void refresh();
    }, Math.max(1, next.getTime() - Date.now()));
  }

  async function refresh() {
    if (modal.hidden || !getTelemetryEnabled()) {
      closePanel();
      return;
    }
    scheduleMidnightCheck();
    const day = localSurveyDay();
    if (active) {
      const { state, panel } = active;
      if (state.completed) {
        if (!canPresent() || !panel.element.isConnected) closePanel();
      } else if (!isProductFeedbackWindowOpen(state, day)) {
        closePanel();
      } else if (!canPresent()) {
        window.clearTimeout(publicationTimer);
        panel.element.remove();
      } else if (!panel.element.isConnected) {
        void revalidatePanel();
      }
      return;
    }
    if (!canPresent()) return;
    if (checking) {
      checkAgain = true;
      return;
    }

    checking = true;
    try {
      const installId = await readLocal(TELEMETRY_INSTALL_ID_KEY);
      if (!installId) return;
      const count = await readLocal(`${LOGI_FEEDBACK_COUNT_PREFIX}${installId}`);
      if (!Number.isSafeInteger(count) || count < LOGI_FEEDBACK_MIN_EVENTS) return;
      const key = `${LOGI_FEEDBACK_STATE_PREFIX}${installId}`;
      if (!canShowProductFeedback(await readLocal(key), day) || !canPresent()) return;

      const ph = await initPosthogClient({ awaitReady: true });
      if (!ph || ph.has_opted_out_capturing?.() || ph.get_distinct_id() !== installId) return;
      const language = getCurrentLang();
      const survey = await loadPublishedSurvey(ph, language);
      if (!survey) return;

      const confirmPublication = async () => {
        const latest = await loadPublishedSurvey(ph, language);
        return Boolean(latest && latest.start_date === survey.start_date &&
          latest.current_iteration === survey.current_iteration &&
          latest.questions.every((question, index) => question.id === survey.questions[index].id));
      };

      await navigator.locks.request(key, async () => {
        const stored = await chrome.storage.local.get([key, TELEMETRY_INSTALL_ID_KEY]);
        const previous = stored[key];
        const today = localSurveyDay();
        if (stored[TELEMETRY_INSTALL_ID_KEY] !== installId || !canShowProductFeedback(previous, today) ||
            !canPresent() || ph.has_opted_out_capturing?.()) return;
        const state = {
          firstShownDay: previous?.firstShownDay ?? today,
          lastShownDay: today,
          submissionId: previous?.submissionId ?? crypto.randomUUID(),
          completed: false
        };
        const eventProperties = productFeedbackEventProperties(survey, language);
        const panel = createFeedbackPanel(survey, language, async (fields, includeOptionalQuestions) => {
          const properties = productFeedbackResponse(survey, language, state.submissionId, fields, includeOptionalQuestions);
          if (!properties) throw new Error('Missing Logi feedback answers');

          if (!await confirmPublication()) {
            if (active?.panel === panel) closePanel();
            return;
          }

          await navigator.locks.request(key, async () => {
            const latest = await chrome.storage.local.get([key, TELEMETRY_INSTALL_ID_KEY]);
            const current = latest[key];
            if (latest[TELEMETRY_INSTALL_ID_KEY] !== installId || active?.panel !== panel ||
                current?.lastShownDay !== state.lastShownDay ||
                !isProductFeedbackWindowOpen(current, localSurveyDay()) ||
                !getTelemetryEnabled() || ph.has_opted_out_capturing?.()) {
              if (active?.panel === panel) closePanel();
              return;
            }
            if (!ph.capture('survey sent', properties, { send_instantly: true })) {
              throw new Error('Logi feedback event was not accepted');
            }
            state.completed = true;
            try {
              await chrome.storage.local.set({ [key]: { ...current, completed: true } });
            } catch (failure) {
              state.completed = false;
              throw failure;
            }
            window.clearTimeout(publicationTimer);
            if (panel.element.isConnected) panel.thank();
          });
        }, () => {
          if (active?.panel === panel) closePanel();
          if (getTelemetryEnabled() && !ph.has_opted_out_capturing?.()) ph.capture('survey dismissed', eventProperties);
        }, { inline: true });

        await chrome.storage.local.set({ [key]: state });
        if (!canPresent() || ph.has_opted_out_capturing?.()) {
          if (previous) await chrome.storage.local.set({ [key]: previous });
          else await chrome.storage.local.remove(key);
          return;
        }
        active = { key, state, panel, confirmPublication };
        showPanel(panel);
        schedulePublicationCheck();
        ph.capture('survey shown', eventProperties);
      });
    } catch {
      // Logi can keep running if survey delivery or local storage is unavailable.
    } finally {
      checking = false;
      if (checkAgain) {
        checkAgain = false;
        void refresh();
      }
    }
  }

  const observer = new MutationObserver(refresh);
  for (const element of [modal, history, archivedNotice]) {
    observer.observe(element, { attributeFilter: ['hidden'] });
  }
  observer.observe(messages, { attributeFilter: ['aria-busy'] });
  observer.observe(approval, { childList: true });
  observer.observe(mount, { childList: true });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[TELEMETRY_INSTALL_ID_KEY]) closePanel();
    const updated = active && changes[active.key]?.newValue;
    if (updated && ((updated.completed && !active.state.completed) || updated.lastShownDay > active.state.lastShownDay)) {
      closePanel();
    }
    if (changes[TELEMETRY_INSTALL_ID_KEY] || Object.entries(changes).some(([key, change]) => (
      key.startsWith(LOGI_FEEDBACK_COUNT_PREFIX) && change.newValue === LOGI_FEEDBACK_MIN_EVENTS
    ))) void refresh();
  });
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('focus', () => {
    void refresh();
    if (active?.panel.element.isConnected) void revalidatePanel();
  });
  window.addEventListener('online', refresh);
  window.addEventListener('sfoc:extension-settings-changed', refresh);
}
