/**
 * Errores de herramientas UI → `$exception` solo si son fallos de código de la extensión.
 *
 * Los fallos de una respuesta `{ ok:false }` del service worker (Salesforce rechazó la
 * petición, permisos, sesión, red, entrada del usuario...) no se reportan aquí: el
 * service worker ya los ha clasificado al responder, y no son culpa nuestra.
 */
import { classifyError, toError } from './errorTelemetryPolicy.js';

/**
 * @typedef {Object} ToolErrorContext
 * @property {string} artifact_type
 * @property {string} [phase]
 * @property {string} [reason]
 * @property {boolean} [ok]
 * @property {Record<string, unknown>} [res]
 * @property {string} [comparisonUrl]
 * @property {string} [leftOrgId]
 * @property {string} [rightOrgId]
 * @property {Record<string, unknown>} [descriptor]
 */

/**
 * @param {Record<string, unknown>} ctx
 * @param {Record<string, unknown>} [res]
 */
function mergeResponseContext(ctx, res) {
  if (!res || typeof res !== 'object') return ctx;
  const reason = String(res.reason || ctx.reason || '').trim();
  return {
    ...ctx,
    ok: res.ok === false ? false : ctx.ok,
    reason: reason || undefined,
    sfoc_reason_code: reason || undefined,
    ...(Number(res.status) ? { status: Number(res.status) } : {}),
    ...(typeof res.errorCode === 'string' && res.errorCode ? { salesforceErrorCode: res.errorCode } : {})
  };
}

/**
 * @param {unknown} error
 * @param {ToolErrorContext} context
 * @returns {Promise<{ category: string, reported: boolean }>}
 */
export async function handleToolError(error, context) {
  const err = toError(error);
  const merged = mergeResponseContext(
    {
      artifact_type: context.artifact_type,
      phase: context.phase || '',
      reason: context.reason,
      ok: context.ok,
      error_handled: 1
    },
    context.res
  );

  const category = classifyError(err, merged);
  if (category !== 'bug') return { category, reported: false };

  const { reportBug } = await import('./posthogClient.js');
  reportBug(err, {
    artifact_type: String(context.artifact_type || '').slice(0, 64),
    phase: String(context.phase || '').slice(0, 64),
    ...(merged.reason ? { sfoc_reason_code: String(merged.reason).slice(0, 64) } : {}),
    error_handled: 1
  });
  return { category, reported: true };
}

/**
 * Respuesta `{ ok:false }` del bridge. No se reporta: el service worker es la única
 * autoridad sobre los fallos de sus handlers (evita además el doble envío).
 * Se mantiene la firma para no tocar a los llamadores.
 * @param {Record<string, unknown>} _res
 * @param {ToolErrorContext} _context
 * @returns {Promise<{ category: string, reported: boolean }>}
 */
export async function handleToolResponseFailure(_res, _context) {
  return { category: 'operational', reported: false };
}
