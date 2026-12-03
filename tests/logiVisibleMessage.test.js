import { describe, expect, it } from 'vitest';
import { visibleLogiUserMessage } from '../shared/logi/logiVisibleMessage.js';
import { exportChatAsMarkdown, exportChatAsPlainText } from '../shared/logi/logiMarkdown.js';
import { buildUserMessageHtml } from '../code/lib/logi/logiMessageView.js';

describe('visible contextual actions', () => {
  const internal = 'Explain changes.\n\nContext (JSON, already limited and redacted):\n{"secret":"example"}';
  const action = { role: 'user', surfaceActionId: 'explain_change', inputKind: 'contextual_action', displayText: 'Explain changes', content: internal };
  it('renders and exports the label without the internal request', () => {
    const deps = { t: (key) => key };
    for (const result of [buildUserMessageHtml(action, deps), exportChatAsMarkdown([action]), exportChatAsPlainText([action])]) {
      expect(result).toContain('Explain changes');
      expect(result).not.toContain('secret');
      expect(result).not.toContain('Context (JSON');
    }
  });
  it('hides generated context in older messages that lack action metadata', () => {
    expect(visibleLogiUserMessage({ content: internal }, 'Action')).toBe('Action');
  });
});
