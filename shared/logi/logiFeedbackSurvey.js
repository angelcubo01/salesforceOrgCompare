import { findFeedbackSurvey } from '../posthogProductSurvey.js';

export const LOGI_FEEDBACK_SURVEY_ID = '01a25119-f0dd-0000-9d08-ca5b4ba2e988';
export const LOGI_FEEDBACK_MIN_EVENTS = 20;
export const LOGI_FEEDBACK_COUNT_PREFIX = 'sfoc_posthog_logi_feedback_count:';
export const LOGI_FEEDBACK_STATE_PREFIX = `sfoc_posthog_logi_feedback:${LOGI_FEEDBACK_SURVEY_ID}:`;

const QUESTION_TYPES = [
  'rating', 'single_choice', 'open', 'single_choice', 'single_choice', 'single_choice',
  'rating', 'single_choice', 'single_choice', 'single_choice', 'open'
];

export function findLogiFeedbackSurvey(surveys, language, now = Date.now()) {
  return findFeedbackSurvey(surveys, LOGI_FEEDBACK_SURVEY_ID, QUESTION_TYPES, language, now);
}
