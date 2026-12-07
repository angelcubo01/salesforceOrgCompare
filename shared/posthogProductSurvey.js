export const PRODUCT_FEEDBACK_SURVEY_ID = '01a25106-f68b-0000-d177-2213d752a828';
export const PRODUCT_FEEDBACK_INITIAL_QUESTIONS = 3;
export const PRODUCT_FEEDBACK_WINDOW_DAYS = 7;

const QUESTION_TYPES = [
  'rating', 'single_choice', 'open',
  'single_choice', 'single_choice', 'single_choice', 'single_choice', 'single_choice', 'single_choice', 'single_choice', 'open'
];

// Number local calendar days consecutively, including across daylight-saving changes.
export function localSurveyDay(date = new Date()) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

export function isProductFeedbackWindowOpen(state, day) {
  return !state || (!state.completed && day < state.firstShownDay + PRODUCT_FEEDBACK_WINDOW_DAYS);
}

export function canShowProductFeedback(state, day) {
  return isProductFeedbackWindowOpen(state, day) && (!state || day > state.lastShownDay);
}

export function findProductFeedbackSurvey(surveys, language, now = Date.now()) {
  return findFeedbackSurvey(surveys, PRODUCT_FEEDBACK_SURVEY_ID, QUESTION_TYPES, language, now);
}

export function findFeedbackSurvey(surveys, surveyId, questionTypes, language, now = Date.now()) {
  if (!Array.isArray(surveys)) return null;
  const survey = surveys.find((item) => item?.id === surveyId);
  if (
    !survey || survey.type !== 'api' || survey.archived ||
    !(Date.parse(survey.start_date) <= now) ||
    (survey.end_date && !(Date.parse(survey.end_date) > now)) ||
    survey.questions?.length !== questionTypes.length
  ) return null;

  // The split after question three is part of the application flow.
  const ids = survey.questions.map((question) => question?.id);
  if (ids.some((id) => typeof id !== 'string' || !id) || new Set(ids).size !== ids.length) return null;
  const usable = survey.questions.every((question, index) => {
    if (question.type !== questionTypes[index] || typeof question.question !== 'string') return false;
    if (question.type === 'rating') return question.scale === 5;
    if (question.type === 'single_choice') {
      return Array.isArray(question.choices) && question.choices.length > 1 &&
        question.choices.every((choice) => typeof choice === 'string');
    }
    return true;
  });
  if (!usable) return null;

  return {
    ...survey,
    questions: survey.questions.map((question, index) => {
      const translated = question.translations?.[language];
      return {
        ...question,
        ...translated,
        id: question.id,
        type: question.type,
        scale: question.scale,
        optional: index >= 2,
        canonicalQuestion: question.question,
        canonicalChoices: question.choices,
        choices: Array.isArray(translated?.choices) && translated.choices.length === question.choices?.length
          ? translated.choices
          : question.choices
      };
    })
  };
}

export function productFeedbackEventProperties(survey, language) {
  return {
    $survey_id: survey.id,
    $survey_iteration: survey.current_iteration,
    $survey_language: language
  };
}

export function productFeedbackResponse(survey, language, submissionId, fields, includeOptionalQuestions) {
  const questions = includeOptionalQuestions
    ? survey.questions
    : survey.questions.slice(0, PRODUCT_FEEDBACK_INITIAL_QUESTIONS);
  const properties = {
    ...productFeedbackEventProperties(survey, language),
    $survey_submission_id: submissionId,
    $survey_completed: true,
    $survey_questions: survey.questions.map(({ id, canonicalQuestion }) => ({ id, question: canonicalQuestion }))
  };
  for (const question of questions) {
    const value = fields.get(question.id);
    let response;
    if (typeof value === 'string' && value.trim()) {
      if (question.type === 'rating') {
        const rating = Number(value);
        if (Number.isInteger(rating) && rating >= 1 && rating <= question.scale) response = rating;
      } else if (question.type === 'single_choice') {
        // Store the original label so PostHog groups both languages into the same choice.
        response = question.canonicalChoices[Number(value)];
      } else {
        response = value.trim();
      }
    }
    if (response !== undefined) properties[`$survey_response_${question.id}`] = response;
    else if (!question.optional) return null;
  }
  return properties;
}
