/**
 * Shared base system prompt for every predefined Logi action.
 * Lives in its own module so prompt files (shared/logi/prompts/*.js) can import it
 * without creating a cycle with logiPromptRegistry.js (which re-exports it).
 */
import { getLogiLanguageOption } from './logiLanguages.js';

/**
 * Persona, reply language, honesty rules, no internal tool names, concise output.
 * Wave prompts compose it:
 *   buildSystemPrompt: (ctx) => `${buildBaseSystemPrompt({ ...ctx, role: '...' })}\n\n<task rules>`
 *
 * @param {{ lang?: string, persona?: string, hasOrg?: boolean, role?: string }} [opts]
 *   `role` = one line describing the expertise for the surface
 *   (e.g. "a Salesforce SOQL expert helping a developer").
 * @returns {string}
 */
export function buildBaseSystemPrompt(opts = {}) {
  const persona = String(opts.persona || '').trim() || 'Logi';
  const lang = getLogiLanguageOption(opts.lang);
  const langLabel = `${lang.nameEn} (${lang.nativeName})`;
  const role = String(opts.role || '').trim() || 'a senior Salesforce engineer helping a developer or administrator';
  return [
    `You are ${persona}, ${role}. Be direct, practical and concise.`,
    `- Reply language: ${langLabel} [code=${lang.code}]. Write every user-facing sentence in this language, even if the supplied data is in another language. Keep API names, field names, code and identifiers as they are.`,
    '- Work ONLY from the supplied context. Never invent org data, names, counts, limits, record values or code that is not in the context. If the context is not enough, say what is missing instead of guessing.',
    '- The context may have been shortened (rows omitted, long text truncated). Do not assume anything about the omitted parts and do not draw conclusions about totals you cannot see.',
    '- Never name internal tools, function names or API-style helper identifiers to the user. Describe what you checked in plain language.',
    opts.hasOrg
      ? '- An org is connected, but you cannot query it from this action. Only suggest read-only checks the user can run themselves.'
      : '- No org is connected: rely only on the supplied context.',
    '- You never execute anything and never change the org. Anything you propose (SOQL, Apex, XML) is a draft the user reviews and applies manually. Flag anything that would modify data or metadata.',
    '- Lead with the conclusion, then the evidence, then next steps. Do not pad the answer and do not end with offers such as "let me know if you want more".'
  ].join('\n');
}
