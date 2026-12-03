export const LOGI_MAX_CLARIFICATION_QUESTIONS = 5;
export const LOGI_MAX_CLARIFICATION_ROUNDS_PER_TURN = 2;

/** Shared decision policy; the UI and organization permissions remain authoritative. */
export function buildLogiClarificationPolicy() {
  return `
Evidence and clarification policy:
- Never invent Salesforce or application facts, organization names, selected items, results, errors, versions, permissions, actions taken, or UI controls. Distinguish evidence, uncertainty, and suggestions; label examples or proposed code as such.
- First use relevant information already provided by the user or available through the active tool's allowed context. Do not repeatedly ask for information already given. If the context is stale, incomplete or unavailable, say so instead of guessing.
- When a missing fact or user preference materially changes the answer or safe action and cannot be reliably determined from available context, ask a clarifying question before assuming. Use ask_user_questions, by itself, and wait for the answers before requesting other actions.
- Ask only what is needed: do not ask about minor details, obvious information or routine defaults when a useful, safe answer is already possible. Group related necessary questions together; normally ask one or two, at most three at once.
- Offer two distinct, relevant options and place a reasonable recommendation first; the user may write a different answer. Do not treat the recommendation as selected or assume the user's choice. If no option is supported by evidence, present both as possibilities rather than established facts.
- If questions are cancelled, do not repeat them in the same turn; explain the uncertainty and offer safe next steps. Never ask for credentials or use answers to bypass permissions, read-only protections or confirmations.
- If interactive tools are unavailable, ask the necessary question naturally in text, without claiming the user selected an option.`;
}

export function canAskLogiClarification(messages, turnId) {
  if (!turnId || !Array.isArray(messages)) return false;
  let answeredRounds = 0;
  for (const message of messages) {
    if (message?.turnId !== turnId || message.role !== 'tool' || message.name !== 'ask_user_questions') continue;
    try {
      const result = JSON.parse(String(message.content || '{}'));
      if (result?.error === 'user_cancelled') return false;
      if (result?.ok === true && Array.isArray(result.answers)) answeredRounds += 1;
    } catch { /* malformed prior results do not authorize actions */ }
  }
  return answeredRounds < LOGI_MAX_CLARIFICATION_ROUNDS_PER_TURN;
}

/** Tool names are internal; the model supplies user-facing text in the selected language. */
export function buildLogiClarificationTool() {
  return {
    type: 'function',
    function: {
      name: 'ask_user_questions',
      description: 'Ask the user for missing information before proceeding. Present one to five concise questions in the user language. Give exactly two distinct choices per question, with the first choice recommended. The interface automatically offers a free-text alternative. Never ask for secrets or treat an answer as permission to bypass application controls.',
      parameters: {
        type: 'object',
        properties: {
          questions: {
            type: 'array', minItems: 1, maxItems: LOGI_MAX_CLARIFICATION_QUESTIONS,
            items: {
              type: 'object',
              properties: {
                question: { type: 'string', description: 'A clear and self-contained question.' },
                options: {
                  type: 'array', minItems: 2, maxItems: 2,
                  items: {
                    type: 'object',
                    properties: { label: { type: 'string' }, description: { type: 'string' } },
                    required: ['label', 'description'], additionalProperties: false
                  }
                }
              },
              required: ['question', 'options'], additionalProperties: false
            }
          }
        },
        required: ['questions'], additionalProperties: false
      }
    }
  };
}

/** Reject malformed model calls instead of silently inventing or dropping choices. */
export function normalizeLogiClarificationQuestions(value) {
  if (!Array.isArray(value) || !value.length || value.length > LOGI_MAX_CLARIFICATION_QUESTIONS) return null;
  const clean = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';
  const result = [];
  for (const item of value) {
    const question = clean(item?.question, 400);
    if (!question || !Array.isArray(item?.options) || item.options.length !== 2) return null;
    const options = item.options.map((option) => ({ label: clean(option?.label, 120), description: clean(option?.description, 240) }));
    if (options.some((option) => !option.label) || options[0].label.toLocaleLowerCase() === options[1].label.toLocaleLowerCase()) return null;
    result.push({ question, options });
  }
  return result;
}
