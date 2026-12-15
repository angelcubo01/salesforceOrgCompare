import { logiTextWithFiles } from './logiConversation.js';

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

function withoutLogiUiFields(message) {
  const { variants, textFiles, id, stopped, answerOnly, recordShares, ...modelMessage } = message;
  if (message.role === 'user' && textFiles?.length) modelMessage.content = logiTextWithFiles(modelMessage.content, textFiles);
  return modelMessage;
}

function withoutLogiImages(message) {
  if (!message.images?.length) return message;
  const { images, ...textMessage } = message;
  return {
    ...textMessage,
    content: [message.content, '[Earlier image attachments omitted]'].filter(Boolean).join('\n')
  };
}

export function flattenLogiPromptTurns(turns, limit = 24_000) {
  const source = turns.flatMap(turn => turn.messages);
  const full = source.map(withoutLogiUiFields);
  const imageIndex = full.findLastIndex((message) => message.role === 'user' && message.images?.length);
  const messages = full.map(withoutLogiImages);
  if (imageIndex >= 0) messages[imageIndex] = { ...full[imageIndex], images: undefined };
  const withLatestImages = (result) => {
    if (imageIndex >= 0) result[imageIndex].images = full[imageIndex].images;
    return result;
  };
  if (JSON.stringify(messages).length <= limit) return withLatestImages(messages);
  const latestUser = source.findLastIndex(message => message.role === 'user');
  const preserve = source[latestUser]?.textFiles?.length ? latestUser : -1;
  const remaining = preserve < 0 ? limit : limit - JSON.stringify(messages[preserve]).length;
  const perMessage = Math.max(100, Math.floor(remaining / Math.max(1, messages.length + 2)));
  return withLatestImages(messages.map((message, index) => {
    if (index === preserve) return message;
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
  }));
}

export function budgetLogiTranscript(turns, memory, limit = 24_000) {
  const anchor = memory?.anchor ? turns.findIndex((turn) => turn.anchor === memory.anchor) : -1;
  const uncompressed = turns.slice(anchor + 1);
  const size = (turn) => JSON.stringify(turn.messages.map(withoutLogiUiFields).map(withoutLogiImages)).length;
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
  return turns.map((turn) => turn.messages.map(withoutLogiImages).map(({ role, content }) => ({
    role,
    text: String(content || '').slice(0, role === 'tool' ? 1200 : 2400)
  }))).filter((group) => group.some((message) => message.text));
}
