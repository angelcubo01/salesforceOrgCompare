/**
 * Pure helpers that decide whether Logi may be shown / opened on this page.
 * No DOM access beyond duck-typed button properties, so they run in Node tests.
 *
 * Gating rule (plan 2.2 item 6 and 7): nothing Logi is revealed or opened unless the
 * last advisor config says enabled + operational (and telemetry is not required-but-off).
 */

/**
 * @typedef {object} LogiAvailability
 * @property {object | null} config  sanitized advisor config (null when none)
 * @property {boolean} available     Logi can be opened (chat, shortcut, "Ask Logi" entry points)
 * @property {boolean} showButton    the in-page Logi button may be revealed
 * @property {boolean} telemetryRequired
 */

/**
 * @param {{ config?: object | null, telemetryRequired?: boolean } | null | undefined} res
 *   reply of `aiAdvisor:getConfig`
 * @returns {LogiAvailability}
 */
export function computeLogiAvailability(res) {
  const config = res && typeof res === 'object' && res.config && typeof res.config === 'object' ? res.config : null;
  const telemetryRequired = res?.telemetryRequired === true;
  const available = Boolean(
    config && config.enabled === true && config.operational === true && !telemetryRequired
  );
  const showButton = available && config?.showButton === true;
  return { config, available, showButton, telemetryRequired };
}

/**
 * `#logiAdvisorBtn` is created in two very different ways:
 *   - apex-log-viewer.html ships the REAL, visible "Ask Logi" button in its markup
 *     (class `logi-advisor-btn`);
 *   - code.html / health-monitor.html create an invisible bootstrap helper with the
 *     same id (no class) just so `mountLogiAdvisor` has an anchor.
 * Only the real button may ever be un-hidden. A host can also mark a helper explicitly
 * with `data-logi-bootstrap="hidden"`.
 *
 * @param {{ dataset?: Record<string, string | undefined>, classList?: { contains: (name: string) => boolean } } | null | undefined} btn
 * @returns {boolean}
 */
export function isRealAdvisorButton(btn) {
  if (!btn) return false;
  if (btn.dataset?.logiBootstrap === 'hidden') return false;
  return Boolean(btn.classList?.contains('logi-advisor-btn'));
}

/**
 * @param {LogiAvailability} availability
 * @param {Parameters<typeof isRealAdvisorButton>[0]} btn
 * @returns {boolean} whether the button must be visible
 */
export function shouldRevealAdvisorButton(availability, btn) {
  return Boolean(availability?.showButton && isRealAdvisorButton(btn));
}

/** @type {(() => unknown) | null} */
let contextProvider = null;

/**
 * Lets the host page tell Logi what "the active context" is when the user presses
 * Ctrl/Cmd+Shift+L (instead of the context captured at mount time).
 *
 * The provider returns the same object `openLogiAdvisor(ctx)` accepts:
 *   { getParsed, getRawContent, getComparisonContext, payload, ... }
 * (or a Promise of it). Return null/undefined to fall back to the mount-time context.
 * Pass null to clear the provider.
 *
 * @param {(() => unknown) | null} provider
 */
export function setLogiContextProvider(provider) {
  contextProvider = typeof provider === 'function' ? provider : null;
}

/** @returns {boolean} */
export function hasLogiContextProvider() {
  return contextProvider !== null;
}

/**
 * Context for the keyboard shortcut: the host provider wins, then the fallback.
 * A throwing or empty provider never blocks the shortcut.
 * @template T
 * @param {T} fallback
 * @returns {Promise<T | object>}
 */
export async function resolveShortcutContext(fallback) {
  if (!contextProvider) return fallback;
  try {
    const ctx = await contextProvider();
    if (ctx && typeof ctx === 'object') return ctx;
  } catch {
    /* fall back to the mount-time context */
  }
  return fallback;
}

/**
 * @param {{ key?: string, ctrlKey?: boolean, metaKey?: boolean, shiftKey?: boolean }} e
 * @returns {boolean} true for Ctrl/Cmd+Shift+L
 */
export function isLogiShortcut(e) {
  if (!e || !(e.ctrlKey || e.metaKey) || !e.shiftKey) return false;
  return String(e.key || '').toLowerCase() === 'l';
}
