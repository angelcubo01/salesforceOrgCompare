/**
 * Display and export text for a user turn. Older stored action turns can lack
 * metadata, so known generated context blocks are treated as internal too.
 */
export function visibleLogiUserMessage(message, fallback = 'Quick action') {
  const display = String(message?.displayText || '').trim();
  const content = String(message?.content || '');
  if (message?.textFiles?.length) return display;
  const isAction = Boolean(message?.surfaceActionId || message?.quickActionId || message?.inputKind === 'contextual_action');
  const hasInternalContext = /(?:^|\n)Context \(JSON(?:, already limited and redacted)?\):/i.test(content);
  if (isAction || hasInternalContext) {
    if (display && !/(?:^|\n)Context \(JSON/i.test(display)) return display;
    return fallback;
  }
  return display || content;
}

/** Index the visible assistant fragments belonging to each user turn by their last fragment. */
export function groupLogiAssistantMessages(messages, isVisible) {
  const groups = new Map();
  let indices = [];
  const flush = () => {
    if (indices.length) groups.set(indices[indices.length - 1], indices);
    indices = [];
  };
  for (let index = 0; index < messages.length; index++) {
    const message = messages[index];
    if (message.role === 'user') flush();
    else if (message.role === 'assistant' && isVisible(message)) indices.push(index);
  }
  flush();
  return groups;
}
