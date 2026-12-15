/**
 * Transport for Logi chat turns (ChatView seam: "how bytes reach the model").
 *
 * Streams over the `logi-chat-stream` runtime port when available and falls back to a
 * one-shot `aiAdvisor:chat` message if streaming cannot start. The service worker owns every provider call; this module never
 * sees keys.
 *
 * `chrome` and the one-shot bridge are injectable so the logic is unit-testable.
 */
import { countLogiImages } from '../../../shared/logi/logiImages.js';

export const LOGI_CHAT_PORT_NAME = 'logi-chat-stream';

/**
 * @typedef {object} LogiChatResult
 * @property {boolean} ok
 * @property {string} [reason]
 * @property {string} [error]
 * @property {string} [errorKey]
 * @property {string} [content]
 * @property {number} [imageCount]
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
  const isCurrent = typeof hooks.isCurrent === 'function' ? hooks.isCurrent : () => true;
  const imageCount = countLogiImages(payload.messages);
  const confirmImages = (result) => imageCount && result?.ok && result.imageCount !== imageCount
    ? { ok: false, reason: 'LOGI_IMAGES_EXTENSION_RELOAD' }
    : result;
  const oneShot = async () => confirmImages(await bg({ type: 'aiAdvisor:chat', ...payload }));

  if (!onDelta || !chromeApi?.runtime?.connect) return oneShot();

  return new Promise((resolve) => {
    let settled = false;
    let fallingBack = false;
    let receivedDelta = false;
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
      if (settled || fallingBack) return;
      if (!isCurrent()) { finish({ ok: false, reason: 'CANCELLED' }); return; }
      if (receivedDelta) { finish({ ok: false, reason: 'LLM_NETWORK', interrupted: true }); return; }
      fallingBack = true;
      void oneShot().then(finish, () => finish({ ok: false, reason: 'LLM_NETWORK' }));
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
        if (!imageCount || msg.imageCount === imageCount) {
          receivedDelta = true;
          if (isCurrent()) onDelta(msg.text);
        }
        return;
      }
      if (msg.type === 'done') {
        finish(confirmImages(msg.result) || { ok: false, reason: 'LLM_ERROR' });
        return;
      }
      if (msg.type === 'error') {
        // Keep the real reason / errorKey; the UI maps them to i18n text. The raw
        // `error` string is carried for telemetry only and is never shown.
        finish({
          ok: false,
          reason: msg.reason || 'LLM_ERROR',
          error: msg.error || 'LLM_ERROR',
          ...(receivedDelta ? { interrupted: true } : {}),
          ...(msg.errorKey ? { errorKey: msg.errorKey } : {})
        });
      }
    });

    port.onDisconnect.addListener(() => {
      if (settled) return;
      // Retry only before receiving any content.
      fallback();
    });

    try {
      port.postMessage({ type: 'aiAdvisor:chatStream', payload });
    } catch {
      fallback();
    }
  });
}
