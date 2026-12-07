import { describe, expect, it } from 'vitest';
import {
  PRODUCT_FEEDBACK_SURVEY_ID,
  canShowProductFeedback,
  findProductFeedbackSurvey,
  isProductFeedbackWindowOpen,
  localSurveyDay,
  productFeedbackResponse
} from '../shared/posthogProductSurvey.js';

const now = Date.parse('2026-12-07T12:00:00Z');
const activeSurvey = {
  id: PRODUCT_FEEDBACK_SURVEY_ID,
  type: 'api',
  start_date: '2026-12-07T11:00:00Z',
  current_iteration: null,
  questions: [
    'rating', 'single_choice', 'open', 'single_choice', 'single_choice', 'single_choice',
    'single_choice', 'single_choice', 'single_choice', 'single_choice', 'open'
  ].map((type, index) => ({
    id: `q${index + 1}`,
    type,
    question: `Question ${index + 1}`,
    ...(type === 'rating' && { scale: 5 }),
    ...(type === 'single_choice' && { choices: ['Yes', 'No'] }),
    translations: {
      es: {
        question: `Pregunta ${index + 1}`,
        ...(type === 'single_choice' && { choices: ['Sí', 'No'] })
      }
    }
  }))
};

describe('product feedback survey', () => {
  it('uses seven local calendar dates with no repeat in the same day', () => {
    const firstShownDay = localSurveyDay(new Date(2026, 9, 24, 23, 59));
    const nextDay = localSurveyDay(new Date(2026, 9, 25, 0, 1));
    const state = { firstShownDay, lastShownDay: firstShownDay, completed: false };
    expect(nextDay - firstShownDay).toBe(1);
    expect(canShowProductFeedback(state, firstShownDay)).toBe(false);
    expect(canShowProductFeedback(state, nextDay)).toBe(true);
    expect(canShowProductFeedback(state, firstShownDay + 6)).toBe(true);
    expect(isProductFeedbackWindowOpen(state, firstShownDay + 7)).toBe(false);
    expect(canShowProductFeedback({ ...state, completed: true }, nextDay)).toBe(false);
  });

  it('requires a published survey with the expected question structure', () => {
    for (const unavailable of [
      { start_date: null },
      { start_date: '2026-12-07T13:00:00Z' },
      { end_date: '2026-12-07T12:00:00Z' },
      { archived: true },
      { questions: activeSurvey.questions.slice(0, 3) }
    ]) {
      expect(findProductFeedbackSurvey([{ ...activeSurvey, ...unavailable }], 'en', now)).toBeNull();
    }
    expect(findProductFeedbackSurvey([activeSurvey], 'es', now)?.questions[1]).toMatchObject({
      question: 'Pregunta 2',
      choices: ['Sí', 'No'],
      canonicalChoices: ['Yes', 'No']
    });
  });

  it('keeps canonical response values and omits the optional block from a short submission', () => {
    const survey = findProductFeedbackSurvey([activeSurvey], 'es', now);
    const fields = new Map([['q1', '4'], ['q2', '0'], ['q3', '  '], ['q11', '  Mejores diffs  ']]);
    const short = productFeedbackResponse(survey, 'es', 'submission', fields, false);
    expect(short).toMatchObject({
      $survey_submission_id: 'submission',
      $survey_completed: true,
      $survey_response_q1: 4,
      $survey_response_q2: 'Yes'
    });
    expect(short).not.toHaveProperty('$survey_response_q3');
    expect(short).not.toHaveProperty('$survey_response_q11');
    expect(productFeedbackResponse(survey, 'es', 'submission', fields, true))
      .toHaveProperty('$survey_response_q11', 'Mejores diffs');
    expect(productFeedbackResponse(survey, 'es', 'submission', new Map(), false)).toBeNull();
  });
});
