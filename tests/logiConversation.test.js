import { describe, expect, it } from 'vitest';
import { flattenLogiPromptTurns } from '../shared/logi/logiTranscript.js';
import { joinLogiContinuation, withLogiVariant } from '../shared/logi/logiConversation.js';

describe('Logi conversation attachments and variants', () => {
  it('keeps the most recent selected file excerpt intact when trimming earlier turns', () => {
    const textFiles = [{ name: 'test.log', text: 'selected-file-excerpt' }];
    const latest = { role: 'user', displayText: 'Review', textFiles, content: 'Review' };
    const prompt = flattenLogiPromptTurns([
      { messages: [{ role: 'user', content: 'Earlier '.repeat(4000) }] },
      { messages: [latest] }
    ], 1200);
    expect(prompt.at(-1).content).toContain('selected-file-excerpt');
    expect(prompt.at(-1)).not.toHaveProperty('textFiles');
    expect(latest.content).toBe('Review');
  });

  it('preserves the prior answer and joins a streamed continuation without duplicating its prefix', () => {
    const prior = { id: 'm2', role: 'assistant', content: 'A stopped answer.' };
    expect(withLogiVariant(prior, { content: 'New answer.' })).toMatchObject({
      id: 'm2', content: 'New answer.', variants: [{ content: prior.content }]
    });
    expect(joinLogiContinuation(prior.content, `${prior.content} And the second part.`)).toBe(`${prior.content} And the second part.`);
  });
});
