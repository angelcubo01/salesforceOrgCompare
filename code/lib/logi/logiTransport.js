/**
 * Transport for Logi chat turns (ChatView seam: "how bytes reach the model").
 *
 * Streams over the `logi-chat-stream` runtime port when available and falls back to a
 * one-shot `aiAdvisor:chat` message otherwise (no port API, port died mid-stream,
 * postMessage failed). The service worker owns every provider call; this module never
 * sees keys.
 *
 * `chrome` and the one-shot bridge are injectable so the logic is unit-testable.
 */

export const LOGI_CHAT_PORT_NAME = 'logi-chat-stream';

/**
 * @typedef {object} LogiChatResult
 * @property {boolean} ok
 * @property {string} [reason]
 * @property {string} [error]
 * @property {string} [errorKey]
 * @property {string} [content]
 * @property {boolean} [toolsSupported]
 */

/**
 * @param {object} payload
 * @param {{ onDelta?: (text: string) => void }} [hooks]
 * @param {{
 *   bg: (message: object) => Promise<any>,
 *   chromeApi?: { runtime?: { connect?: (info: { name: string }) => any } } | null
 * }} deps
 * @returns {Promise<LogiChatResult>}
 */
export function requestLogiChat(payload, hooks = {}, deps) {
  const bg = deps.bg;
  const chromeApi = deps.chromeApi === undefined ? (typeof chrome === 'undefined' ? null : chrome) : deps.chromeApi;
  const onDelta = typeof hooks.onDelta === 'function' ? hooks.onDelta : null;
  const oneShot = () => bg({ type: 'aiAdvisor:chat', ...payload });

  if (!onDelta || !chromeApi?.runtime?.connect) return oneShot();

  return new Promise((resolve) => {
    let settled = false;
    /** @type {any} */
    let port = null;
    const finish = (/** @type {LogiChatResult} */ res) => {
      if (settled) return;
      settled = true;
      try {
        port?.disconnect();
      } catch {
        /* ignore */
      }
      resolve(res);
    };
    const fallback = () => {
      void oneShot().then(finish);
    };

    try {
      port = chromeApi.runtime.connect({ name: LOGI_CHAT_PORT_NAME });
    } catch {
      fallback();
      return;
    }

    port.onMessage.addListener((/** @type {any} */ msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'delta' && typeof msg.text === 'string') {
        onDelta(msg.text);
        return;
      }
      if (msg.type === 'done') {
        finish(msg.result || { ok: false, reason: 'LLM_ERROR' });
        return;
      }
      if (msg.type === 'error') {
        // Keep the real reason / errorKey; the UI maps them to i18n text. The raw
        // `error` string is carried for telemetry only and is never shown.
        finish({
          ok: false,
          reason: msg.reason || 'LLM_ERROR',
          error: msg.error || 'LLM_ERROR',
          ...(msg.errorKey ? { errorKey: msg.errorKey } : {})
        });
      }
    });

    port.onDisconnect.addListener(() => {
      if (settled) return;
      // The port died mid-stream: retry once without streaming.
      fallback();
    });

    try {
      port.postMessage({ type: 'aiAdvisor:chatStream', payload });
    } catch {
      fallback();
    }
  });
}
