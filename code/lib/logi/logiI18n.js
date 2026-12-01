/**
 * Translation of a key in a SPECIFIC language, independent of the UI language.
 *
 * Used for text that is sent to the model (it must follow the chat language, `logiLanguage`),
 * as opposed to `t()` which follows the extension UI language. The catalogue only has es/en;
 * every other chat language falls back to English (the model still answers in `logiLanguage`).
 */
import { getTranslationDictionaries } from '../../../shared/i18n.js';

/**
 * @param {string} lang chat language code (`es`, `en`, `fr`, ...)
 * @param {string} key
 * @param {Record<string, unknown>} [params]
 * @param {{ es?: Record<string, string>, en?: Record<string, string> }} [dictionaries] injectable for tests
 * @returns {string}
 */
export function tForLang(lang, key, params, dictionaries = getTranslationDictionaries()) {
  const code = String(lang || '').toLowerCase().startsWith('es') ? 'es' : 'en';
  let text = dictionaries?.[code]?.[key] ?? dictionaries?.en?.[key] ?? key;
  if (params) {
    for (const [name, value] of Object.entries(params)) {
      text = text.replaceAll(`{${name}}`, String(value ?? ''));
    }
  }
  return text;
}
