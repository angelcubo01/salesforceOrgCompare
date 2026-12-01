/**
 * Coalesces streaming markdown re-renders.
 *
 * `appendStreamDelta` used to re-render the WHOLE markdown on every chunk. This
 * scheduler batches them: the raw text is updated synchronously on every delta
 * (so nothing is ever lost) and the expensive render runs at most once per frame
 * (requestAnimationFrame) or, without rAF, every ~50 ms. `flush()` renders
 * immediately, which keeps the FINAL render exact.
 */

export const STREAM_RENDER_FALLBACK_MS = 50;

/**
 * @param {{
 *   render: () => void,
 *   raf?: ((cb: () => void) => unknown) | null,
 *   caf?: ((handle: unknown) => void) | null,
 *   setTimeoutFn?: (cb: () => void, ms: number) => unknown,
 *   clearTimeoutFn?: (handle: unknown) => void,
 *   delayMs?: number
 * }} opts
 */
export function createStreamRenderScheduler(opts) {
  const render = opts.render;
  const raf = opts.raf === undefined
    ? (typeof requestAnimationFrame === 'function' ? requestAnimationFrame.bind(globalThis) : null)
    : opts.raf;
  const caf = opts.caf === undefined
    ? (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame.bind(globalThis) : null)
    : opts.caf;
  const setT = opts.setTimeoutFn || ((cb, ms) => setTimeout(cb, ms));
  const clearT = opts.clearTimeoutFn || ((h) => clearTimeout(/** @type {any} */ (h)));
  const delayMs = Number.isFinite(opts.delayMs) ? Number(opts.delayMs) : STREAM_RENDER_FALLBACK_MS;

  /** @type {unknown} */
  let handle = null;
  let usingRaf = false;
  let renders = 0;

  const run = () => {
    handle = null;
    renders += 1;
    render();
  };

  return {
    /** Ask for a render soon. Repeated calls before it runs collapse into one. */
    schedule() {
      if (handle !== null) return;
      if (raf) {
        usingRaf = true;
        handle = raf(run);
      } else {
        usingRaf = false;
        handle = setT(run, delayMs);
      }
    },
    /** Render now (cancels the pending one). Use before the final render / teardown. */
    flush() {
      if (handle !== null) {
        if (usingRaf && caf) caf(handle);
        else if (!usingRaf) clearT(handle);
        handle = null;
      }
      renders += 1;
      render();
    },
    /** Drop the pending render without rendering (bubble removed). */
    cancel() {
      if (handle === null) return;
      if (usingRaf && caf) caf(handle);
      else if (!usingRaf) clearT(handle);
      handle = null;
    },
    get pending() {
      return handle !== null;
    },
    get renderCount() {
      return renders;
    }
  };
}
