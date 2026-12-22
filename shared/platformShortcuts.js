/**
 * Presentación de atajos de teclado según la plataforma.
 *
 * Los atajos se guardan y se escriben en las traducciones en forma canónica
 * de Windows/Linux («Ctrl+Shift+E», «Ctrl+clic», «Alt+1»). Los manejadores de
 * teclado ya aceptan Cmd en macOS (ctrlKey || metaKey), así que aquí solo se
 * adapta el texto visible: en Mac se muestra «⇧ + ⌘ + E», «⌘ + clic», «⌥ + 1», con el mismo « + » que en Windows.
 */

const MAC_MODIFIER_ORDER = ['⌃', '⌥', '⇧', '⌘'];
const MAC_MODIFIERS = { ctrl: '⌘', alt: '⌥', shift: '⇧', 'mayús': '⇧', maj: '⇧' };
const ENTER_KEYS = new Set(['enter', 'intro', 'entrée']);
const CLICK_WORDS = new Set(['clic', 'click']);

/** Combinación con uno o más modificadores y una tecla final o «clic». */
const COMBO_RE = /\b((?:(?:Ctrl|Alt|Shift|Mayús|Maj)\s*\+\s*)+)(clic|click|Enter|Intro|Entrée|[A-Za-z0-9](?![\wÀ-ÿ]))/g;

let cachedIsMac = null;

/** @returns {boolean} true en macOS / iPadOS. */
export function isMacPlatform() {
  if (cachedIsMac !== null) return cachedIsMac;
  try {
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    const platform = String(nav?.userAgentData?.platform || nav?.platform || '');
    cachedIsMac = /mac|iphone|ipad|ipod/i.test(platform);
  } catch {
    cachedIsMac = false;
  }
  return cachedIsMac;
}

/** Separator between the parts of a shortcut, the same one the Windows text uses ("Ctrl + K"). */
const SEP = ' + ';

function macCombo(modifiersText, key) {
  const symbols = new Set(
    modifiersText.split('+').map((part) => MAC_MODIFIERS[part.trim().toLowerCase()]).filter(Boolean)
  );
  // Mac's own order of modifiers (⌃ ⌥ ⇧ ⌘) is kept; only the way they are joined changes
  const modifiers = MAC_MODIFIER_ORDER.filter((symbol) => symbols.has(symbol));
  const lowerKey = key.toLowerCase();
  const last = CLICK_WORDS.has(lowerKey) ? key : ENTER_KEYS.has(lowerKey) ? '↵' : key.toUpperCase();
  return [...modifiers, last].join(SEP);
}

/**
 * Formatea un atajo canónico («Ctrl+Shift+E») para la plataforma actual.
 * @param {string} shortcut
 * @param {boolean} [mac]
 */
export function formatShortcut(shortcut, mac = isMacPlatform()) {
  const text = String(shortcut || '');
  if (!mac) return text;
  return text.replace(COMBO_RE, (_, modifiers, key) => macCombo(modifiers, key));
}

/**
 * Deja una sola variante del atajo en un texto traducido: quita las
 * alternativas de Mac del texto de Windows («Ctrl/Cmd», «(⌘K en Mac)») y, en
 * Mac, convierte las combinaciones a símbolos.
 * @param {string} text
 * @param {boolean} [mac]
 */
export function localizeShortcutText(text, mac = isMacPlatform()) {
  if (typeof text !== 'string' || !/Ctrl|Cmd|Alt\s*\+|Shift\s*\+|Mayús\s*\+|Maj\s*\+|⌘/.test(text)) return text;
  let out = text
    // «(⌘K en Mac)», «(Cmd+Shift+L on macOS)», «(⌘S sur Mac)»
    .replace(/\s*\([^()]*\s(?:en|on|sur)\s+(?:Mac|macOS)\)/g, '')
    // «(⌘↵)», «(⌘S)»
    .replace(/\s*\([⌘⇧⌥⌃][^()]*\)/g, '')
    // «Ctrl+clic/Cmd+clic»
    .replace(/Ctrl\+(\w+)\s*\/\s*Cmd\+\1/g, 'Ctrl+$1')
    // «Ctrl/Cmd», «Ctrl/Meta»
    .replace(/Ctrl\s*\/\s*(?:Cmd|⌘|Meta)\b/g, 'Ctrl')
    .replace(/Ctrl\s*\/\s*⌘/g, 'Ctrl')
    .replace(/\bCmd\b/g, 'Ctrl');
  if (!mac) return out;
  out = formatShortcut(out, true).replace(/\bCtrl\b/g, '⌘');
  return out;
}
