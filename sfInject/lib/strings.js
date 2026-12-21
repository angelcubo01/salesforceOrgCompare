import { externalGroup } from '../../shared/i18n/external.js';
/** Cadenas para content scripts (es/en/fr) tomadas del idioma de la app. */

/** @param {'es' | 'en' | 'fr' | string | undefined} lang @param {string} key */
export function sfInjectT(lang, key) {
  return externalGroup(lang, 'inject')[key] || key;
}

/**
 * Mensaje común cuando el service worker no responde (extensión recargada).
 * @param {{ reason?: string } | null | undefined} res
 * @param {string | undefined} lang
 * @returns {string}
 */
export function sfInjectCommonError(res, lang) {
  return res?.reason === 'EXTENSION_CONTEXT_INVALIDATED'
    ? sfInjectT(lang, 'sfInject.common.extensionReloaded')
    : '';
}
