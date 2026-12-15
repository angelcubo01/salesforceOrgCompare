import { describe, expect, it } from 'vitest';
import { groupLogiAssistantMessages, visibleLogiUserMessage } from '../shared/logi/logiVisibleMessage.js';
import { buildUserMessageHtml } from '../code/lib/logi/logiMessageView.js';

describe('visible contextual actions', () => {
  const internal = 'Explain changes.\n\nContext (JSON, already limited and redacted):\n{"secret":"example"}';
  const action = { role: 'user', surfaceActionId: 'explain_change', inputKind: 'contextual_action', displayText: 'Explain changes', content: internal };
  it('renders the label without the internal request', () => {
    const result = buildUserMessageHtml(action, { t: key => key });
    expect(result).toContain('Explain changes');
    expect(result).not.toContain('secret');
    expect(result).not.toContain('Context (JSON');
  });
  it('hides generated context in older messages that lack action metadata', () => {
    expect(visibleLogiUserMessage({ content: internal }, 'Action')).toBe('Action');
  });
});

it('groups assistant fragments across tool calls within each user turn', () => {
  const messages = [
    { role: 'user', content: 'First question' },
    { role: 'assistant', content: 'Looking into it' },
    { role: 'assistant', content: '', tool_calls: [{}] },
    { role: 'tool', content: 'Result' },
    { role: 'assistant', content: 'Here is the answer' },
    { role: 'user', content: 'Next question' },
    { role: 'assistant', content: 'Another answer' }
  ];
  expect([...groupLogiAssistantMessages(messages, message => Boolean(message.content)).entries()])
    .toEqual([[4, [1, 4]], [6, [6]]]);
});
