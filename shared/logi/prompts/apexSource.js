import { buildBaseSystemPrompt } from '../logiBasePrompt.js';

const actions = {
  explain_source: 'Explain what the active Apex source does and identify its main dependencies.',
  review_source: 'Review the active Apex source and explain concrete correctness and maintainability findings.'
};

export const APEX_SOURCE_ACTION_IDS = Object.keys(actions);
export const APEX_SOURCE_PROMPTS = Object.entries(actions).map(([id, instruction]) => ({
  id,
  surfaceId: 'logi.apex-source-viewer',
  mode: 'chat',
  dataClass: 'metadata',
  promptVersion: 1,
  labelKey: `logi.framework.source.${id}`,
  descriptionKey: `logi.framework.source.${id}.description`,
  outputFormat: 'markdown',
  buildSystemPrompt: (ctx) => `${buildBaseSystemPrompt({ ...ctx, role: 'a Salesforce Apex source code reader' })}\n${instruction}`,
  buildUserMessage: () => instruction
}));
