import { t } from '../../shared/i18n.js';
import { classifyError, toError } from '../../shared/errorTelemetryPolicy.js';
import { captureUsageLogOnClient } from '../../shared/posthogClient.js';
import { recordHomeMilestone } from '../workbench/homeMilestones.js';

/**
 * Mensajería con el service worker (background).
 * Las peticiones HTTP a Salesforce las hace el SW, no esta página: no aparecen en la pestaña Red de code.html.
 */
export async function bg(message) {
  try {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
      return { ok: false, error: t('bridge.noExtensionApi') };
    }
    if (message?.type === 'usage:log') {
      void captureUsageLogOnClient(message.entry || {});
      if (message.entry?.kind === 'codeComparison') void recordHomeMilestone('firstComparison');
    }
    const res = await chrome.runtime.sendMessage(message);
    if (res === undefined) {
      return { ok: false, error: t('bridge.noBackgroundResponse') };
    }
    return res;
  } catch (e) {
    const err = toError(e);
    const msg = String(err.message || e);
    const phase = String(message?.type || 'sendMessage').slice(0, 64);
    const ctx = { artifact_type: 'Bridge', phase, error_handled: 1 };
    try {
      // Solo fallos de código; SW dormido, extensión recargada o red no se reportan.
      if (classifyError(err, ctx) === 'bug') {
        const { reportBug } = await import('../../shared/posthogClient.js');
        reportBug(err, ctx);
      }
    } catch {
      /* telemetría no debe romper el bridge */
    }
    return { ok: false, error: msg || t('bridge.noBackgroundResponse') };
  }
}
