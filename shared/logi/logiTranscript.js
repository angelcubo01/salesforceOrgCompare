export function logiOrgScope(orgIds) {
  return JSON.stringify([...new Set(orgIds.map((id) => String(id || '').trim()).filter(Boolean))].sort());
}

/** Separate complete turns before doing any truncation or sending summaries. */
export function scopedLogiTurns(messages, scope, legacyScope) {
  const turns = [];
  let turn;
  for (const message of messages || []) {
    if (message.role === 'user') {
      turn = { anchor: message.turnId || `legacy-${turns.length}`, scope: message.orgScope ?? legacyScope, messages: [message] };
      turns.push(turn);
    } else if (turn && (message.role === 'assistant' || (message.role === 'tool' && message.name !== 'logi_operation_receipt'))) {
      turn.messages.push(message);
    }
  }
  return turns.filter((group) => group.scope === scope);
}

export function flattenLogiPromptTurns(turns, limit = 24_000) {
  const messages = turns.flatMap((turn) => turn.messages);
  if (JSON.stringify(messages).length <= limit) return messages;
  const perMessage = Math.max(100, Math.floor(limit / Math.max(1, messages.length + 2)));
  return messages.map((message) => {
    const copy = { ...message };
    if (typeof copy.content === 'string' && copy.content.length > perMessage) {
      const excerpt = copy.content.slice(0, perMessage);
      copy.content = copy.role === 'tool' ? JSON.stringify({ truncated: true, excerpt }) : `${excerpt}\n[…]`;
    }
    if (copy.tool_calls) copy.tool_calls = copy.tool_calls.map((call) =>
      call?.function?.arguments?.length > perMessage
        ? { ...call, function: { ...call.function, arguments: '{"previousPayloadOmitted":true}' } }
        : call);
    return copy;
  });
}

export function budgetLogiTranscript(turns, memory, limit = 24_000) {
  const anchor = memory?.anchor ? turns.findIndex((turn) => turn.anchor === memory.anchor) : -1;
  const uncompressed = turns.slice(anchor + 1);
  const size = (turn) => JSON.stringify(turn.messages).length;
  let total = uncompressed.reduce((sum, turn) => sum + size(turn), 0);
  if (total <= limit) return { turns: uncompressed, older: [], summary: anchor >= 0 ? memory.summary : '' };
  let start = 0;
  while (start < uncompressed.length - 1 && (uncompressed.length - start > 4 || total > limit)) {
    total -= size(uncompressed[start]);
    start += 1;
  }
  return { turns: uncompressed.slice(start), older: uncompressed.slice(0, start), summary: anchor >= 0 ? memory.summary : '' };
}

/** Older tool calls and raw results never become executable messages again. */
export function logiCompactionInput(turns) {
  return turns.map((turn) => turn.messages.map(({ role, content }) => ({
    role,
    text: String(content || '').slice(0, role === 'tool' ? 1200 : 2400)
  }))).filter((group) => group.some((message) => message.text));
}
