/**
 * Central registry of predefined Logi actions: surface x action -> prompt.
 *
 * Prompts are static data (shared/logi/prompts/*.js) so the service worker can
 * resolve them without any UI code. The registry validates every definition
 * (ids, enums, version, es/en i18n keys, reply-language contract) and exposes
 * `buildBaseSystemPrompt` so every action starts from the same safety rules.
 *
 * Wave workstreams only export arrays; they never register anything at runtime.
 */
import { LOGI_ACTION_MODES, LOGI_DATA_CLASSES } from './logiContract.js';
import { getLogiLanguageOption } from './logiLanguages.js';
import { buildBaseSystemPrompt } from './logiBasePrompt.js';
import { buildInsightInstructions } from './logiInsightSchema.js';
import { getTranslationDictionaries } from '../i18n.js';
import { WAVE1_PROMPTS } from './prompts/wave1.js';
import { WAVE2_PROMPTS } from './prompts/wave2.js';
import { WAVE3_PROMPTS } from './prompts/wave3.js';
import { FRAMEWORK_PROMPTS } from './prompts/framework.js';
import { APEX_LOG_PROMPTS } from './prompts/apexLog.js';
import { APEX_SOURCE_PROMPTS } from './prompts/apexSource.js';

/** @typedef {import('./logiContract.js').LogiPromptDefinition} LogiPromptDefinition */

const SURFACE_ID_RE = /^logi\.[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ACTION_ID_RE = /^[a-z][a-z0-9_]*$/;
/** Marker used to detect that a system prompt already carries the JSON output contract. */
export const LOGI_OUTPUT_FORMAT_MARKER = 'OUTPUT FORMAT (strict)';

/** @type {LogiPromptDefinition[] | null} */
let overrideForTests = null;

/** @returns {LogiPromptDefinition[]} */
function allPrompts() {
  if (overrideForTests) return overrideForTests;
  return [...FRAMEWORK_PROMPTS, ...APEX_LOG_PROMPTS, ...APEX_SOURCE_PROMPTS, ...WAVE1_PROMPTS, ...WAVE2_PROMPTS, ...WAVE3_PROMPTS];
}

/** For tests: replace (array) or restore (null) the prompt list. */
export function setLogiPromptsForTests(list) {
  overrideForTests = Array.isArray(list) ? list : null;
}

/**
 * @param {string} surfaceId
 * @param {string} actionId
 * @returns {LogiPromptDefinition | null}
 */
export function getLogiPrompt(surfaceId, actionId) {
  const sid = String(surfaceId || '');
  const aid = String(actionId || '');
  return allPrompts().find((p) => p && p.surfaceId === sid && p.id === aid) || null;
}

/**
 * @param {string} [surfaceId] When omitted, every prompt is returned.
 * @returns {LogiPromptDefinition[]}
 */
export function listLogiPrompts(surfaceId) {
  const all = allPrompts().filter(Boolean);
  if (surfaceId == null) return [...all];
  return all.filter((p) => p.surfaceId === String(surfaceId));
}

export { buildBaseSystemPrompt };

/**
 * Builds the full system prompt for an action: the action's own prompt plus,
 * for `outputFormat: 'json'`, the insight JSON contract (appended once).
 * @param {LogiPromptDefinition} prompt
 * @param {{ lang: string, persona: string, hasOrg: boolean }} ctx
 */
export function composeLogiSystemPrompt(prompt, ctx) {
  const base = String(prompt.buildSystemPrompt(ctx) || '').trim();
  if (prompt.outputFormat === 'json' && !declaresJsonOutput(base)) {
    return `${base}\n\n${buildInsightInstructions({ lang: ctx.lang })}`;
  }
  return base;
}

/**
 * True when a system prompt already carries its own JSON output contract (our marker or
 * a hand written "Output format: ... ONE JSON object ..." block), so it is not duplicated.
 * @param {string} text
 */
export function declaresJsonOutput(text) {
  const s = String(text || '');
  return s.includes(LOGI_OUTPUT_FORMAT_MARKER) || /output format[\s\S]{0,400}json object/i.test(s) || /ONE JSON object/.test(s);
}

/**
 * Validates every registered prompt. Returns human readable errors; an empty
 * array means the registry is consistent.
 * @param {{ prompts?: LogiPromptDefinition[], dictionaries?: { es: Record<string, string>, en: Record<string, string> } }} [opts]
 * @returns {string[]}
 */
export function validateLogiPromptRegistry(opts = {}) {
  const errors = [];
  const dictionaries = opts.dictionaries || getTranslationDictionaries();
  const prompts = opts.prompts || allPrompts();
  const seen = new Set();
  const probeLang = 'fr';
  const probe = getLogiLanguageOption(probeLang);

  prompts.forEach((p, index) => {
    const label = p && typeof p === 'object' ? `${p.surfaceId || '?'}/${p.id || `#${index}`}` : `#${index}`;
    if (!p || typeof p !== 'object') { errors.push(`${label}: prompt must be an object`); return; }
    if (typeof p.surfaceId !== 'string' || !SURFACE_ID_RE.test(p.surfaceId)) errors.push(`${label}: invalid surfaceId`);
    if (typeof p.id !== 'string' || !ACTION_ID_RE.test(p.id)) errors.push(`${label}: invalid action id`);
    const key = `${p.surfaceId}::${p.id}`;
    if (seen.has(key)) errors.push(`${label}: duplicate action id for this surface`);
    seen.add(key);
    if (!LOGI_ACTION_MODES.includes(p.mode)) errors.push(`${label}: mode must be one of ${LOGI_ACTION_MODES.join('|')}`);
    if (!LOGI_DATA_CLASSES.includes(p.dataClass)) errors.push(`${label}: dataClass must be one of ${LOGI_DATA_CLASSES.join('|')}`);
    if (typeof p.promptVersion !== 'number' || !Number.isInteger(p.promptVersion) || p.promptVersion < 1) {
      errors.push(`${label}: promptVersion must be a positive integer`);
    }
    if (p.outputFormat !== 'json' && p.outputFormat !== 'markdown') errors.push(`${label}: outputFormat must be json|markdown`);
    for (const field of ['labelKey', 'descriptionKey']) {
      const i18nKey = p[field];
      if (typeof i18nKey !== 'string' || !i18nKey) { errors.push(`${label}: ${field} is required`); continue; }
      for (const lang of ['es', 'en']) {
        const text = dictionaries?.[lang]?.[i18nKey];
        if (typeof text !== 'string' || !text.trim()) errors.push(`${label}: ${field} "${i18nKey}" missing in ${lang}`);
      }
    }
    if (typeof p.buildUserMessage !== 'function') errors.push(`${label}: buildUserMessage must be a function`);
    if (typeof p.buildSystemPrompt !== 'function') {
      errors.push(`${label}: buildSystemPrompt must be a function`);
      return;
    }
    try {
      const system = String(p.buildSystemPrompt({ lang: probeLang, persona: 'Logi', hasOrg: true }) || '');
      if (!system.trim()) errors.push(`${label}: buildSystemPrompt returned an empty prompt`);
      else {
        const mentionsLanguage = system.includes(probe.nameEn) || system.includes(probe.nativeName) || system.includes(`code=${probe.code}`);
        if (!mentionsLanguage) errors.push(`${label}: system prompt must instruct the model to reply in the requested language`);
        if (!/never invent|do not invent|don't invent|not invent/i.test(system)) {
          errors.push(`${label}: system prompt must tell the model never to invent org data`);
        }
      }
    } catch (e) {
      errors.push(`${label}: buildSystemPrompt threw (${String(e?.message || e).slice(0, 80)})`);
    }
  });
  return errors;
}
