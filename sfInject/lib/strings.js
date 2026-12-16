import { externalGroup } from '../../shared/i18n/external.js';
/** Cadenas mínimas para content scripts (ES/EN). */

/** @type {Record<'es' | 'en', Record<string, string>>} */


/** @param {'es' | 'en' | string | undefined} lang @param {string} key */
export function sfInjectT(lang, key) {
  return externalGroup(lang, 'inject')[key] || key;
}
