import { describe, expect, it } from 'vitest';
import { budgetLogiTranscript, flattenLogiPromptTurns, logiOrgScope, scopedLogiTurns } from '../shared/logi/logiTranscript.js';

describe('shared Logi conversation context', () => {
  const first = logiOrgScope(['org-a']);
  const comparison = logiOrgScope(['org-b', 'org-a']);
  const turn = (id, orgScope, content) => [
    { role: 'user', turnId: id, orgScope, content },
    { role: 'assistant', content: '', tool_calls: [{ id, type: 'function', function: { name: 'inspect', arguments: '{}' } }] },
    { role: 'tool', tool_call_id: id, name: 'inspect', content: JSON.stringify({ result: content }) }
  ];

  it('keeps only results from the exact selected org scope', () => {
    const transcript = [...turn('a', first, 'current data'), ...turn('ab', comparison, 'comparison only'), ...turn('b', logiOrgScope(['org-b']), 'other org')];
    expect(JSON.stringify(flattenLogiPromptTurns(scopedLogiTurns(transcript, first, 'legacy')))).toContain('current data');
    expect(JSON.stringify(flattenLogiPromptTurns(scopedLogiTurns(transcript, first, 'legacy')))).not.toMatch(/comparison only|other org/);
    expect(comparison).toBe(logiOrgScope(['org-a', 'org-b', 'org-a']));
  });

  it('compacts old turns and preserves complete tool pairs in the recent window', () => {
    const transcript = Array.from({ length: 10 }, (_, index) => turn(String(index), first, 'x'.repeat(2500))).flat();
    const turns = scopedLogiTurns(transcript, first, 'legacy');
    const budget = budgetLogiTranscript(turns, null);
    expect(budget.older.length).toBeGreaterThan(0);
    expect(budget.turns.length).toBeLessThanOrEqual(4);
    const prompt = flattenLogiPromptTurns(budget.turns);
    expect(JSON.stringify(prompt).length).toBeLessThanOrEqual(24000);
    for (const result of prompt.filter((message) => message.role === 'tool')) {
      expect(prompt.some((message) => message.tool_calls?.some((call) => call.id === result.tool_call_id))).toBe(true);
    }
    expect(budgetLogiTranscript(turns, { anchor: budget.older.at(-1).anchor, summary: 'Remember this decision.' })).toMatchObject({
      older: [], summary: 'Remember this decision.'
    });
  });
});
