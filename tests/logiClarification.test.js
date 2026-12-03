import { describe, expect, it } from 'vitest';
import { buildLogiClarificationPolicy, buildLogiClarificationTool, canAskLogiClarification, normalizeLogiClarificationQuestions } from '../shared/logi/logiClarification.js';

const question = { question: 'Which org?', options: [{ label: 'Sandbox', description: 'Safer for testing' }, { label: 'Production', description: 'Live environment' }] };

describe('Logi clarification contract', () => {
  it('provides a bounded tool with two options per question', () => {
    const tool = buildLogiClarificationTool().function;
    expect(tool.name).toBe('ask_user_questions');
    expect(tool.parameters.properties.questions.maxItems).toBe(5);
    expect(tool.parameters.properties.questions.items.properties.options).toMatchObject({ minItems: 2, maxItems: 2 });
    expect(normalizeLogiClarificationQuestions([question])).toEqual([question]);
  });
  it('rejects invalid and ambiguous model output', () => {
    expect(normalizeLogiClarificationQuestions([])).toBeNull();
    expect(normalizeLogiClarificationQuestions(Array(6).fill(question))).toBeNull();
    expect(normalizeLogiClarificationQuestions([{ ...question, question: ' ' }])).toBeNull();
    expect(normalizeLogiClarificationQuestions([{ ...question, options: [question.options[0]] }])).toBeNull();
    expect(normalizeLogiClarificationQuestions([{ ...question, options: [question.options[0], { label: 'sandbox' }] }])).toBeNull();
  });
  it('bounds untrusted model text and never treats extra fields as instructions', () => {
    const [value] = normalizeLogiClarificationQuestions([{ ...question, question: 'q'.repeat(800), extra: 'ignored', options: [{ label: 'x'.repeat(200), description: 'd'.repeat(500), hidden: true }, question.options[1]] }]);
    expect(value.question).toHaveLength(400);
    expect(value.options[0].label).toHaveLength(120);
    expect(value.options[0].description).toHaveLength(240);
    expect(value).not.toHaveProperty('extra');
    expect(value.options[0]).not.toHaveProperty('hidden');
  });
  it('uses existing context, asks only for material missing facts and never presents guesses as evidence', () => {
    const policy = buildLogiClarificationPolicy();
    expect(policy).toContain('Never invent Salesforce or application facts');
    expect(policy).toContain('already provided by the user');
    expect(policy).toContain('materially changes the answer or safe action');
    expect(policy).toContain('do not ask about minor details');
    expect(policy).toContain('Do not repeatedly ask for information already given');
    expect(policy).toContain('without claiming the user selected an option');
  });
  it('prevents repeated clarification after cancellation or two answered rounds in one turn', () => {
    const result = (value, turnId = 'turn-a') => ({ role: 'tool', name: 'ask_user_questions', turnId, content: JSON.stringify(value) });
    expect(canAskLogiClarification([], 'turn-a')).toBe(true);
    expect(canAskLogiClarification([result({ ok: true, answers: [{}] })], 'turn-a')).toBe(true);
    expect(canAskLogiClarification([result({ ok: true, answers: [{}] }), result({ ok: true, answers: [{}] })], 'turn-a')).toBe(false);
    expect(canAskLogiClarification([result({ ok: false, error: 'user_cancelled' })], 'turn-a')).toBe(false);
    expect(canAskLogiClarification([result({ ok: false, error: 'user_cancelled' }, 'old-turn')], 'turn-a')).toBe(true);
  });
});
