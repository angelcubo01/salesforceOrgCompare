/**
 * Service worker (MV3): entry mínimo. Lógica en ./background/
 */
import { installApexTraceAlarmListener } from './background/apexTestTraceAlarms.js';
import { installCookieCacheInvalidation, installMessageHandlers } from './background/messageHandlers.js';
import { installLogiChatStreamPort } from './background/logi/logiChatStreamPort.js';
import { installLogiHistoryCleanup } from './background/logi/logiHistoryCleanup.js';
import { installExtensionLifecycleTelemetry } from './background/extensionLifecycleTelemetry.js';
import {
  maybeReportInitialTelemetryPreference,
  installServiceWorkerExceptionCapture
} from './background/posthogTelemetry.js';
import { ensureTelemetryInstallId } from './shared/telemetryInstallId.js';
import { installFeatureControlsGuard } from './background/featureControlsGuard.js';
import { hydrateLogiAdvisorCache } from './shared/logi/logiAdvisorCache.js';
import { loadExtensionSettings } from './shared/extensionSettings.js';
import { loadSfInjectSettings } from './sfInject/lib/settings.js';
import { sendPosthogException } from './background/posthogTelemetry.js';
import { installSupportAlarm } from './background/supportAlarm.js';
import { getSupportController } from './background/supportController.js';

try {
  installMessageHandlers();
  installSupportAlarm(getSupportController);
  installLogiChatStreamPort();
  installLogiHistoryCleanup();
  void installFeatureControlsGuard();
  void loadExtensionSettings()
    .then(() => loadSfInjectSettings())
    // No consultar Logi al arrancar: la configuración se refresca al abrir
    // Ajustes o el detalle de un log, con una ventana compartida de 6 h.
    .then(() => hydrateLogiAdvisorCache());
  installCookieCacheInvalidation();
  installApexTraceAlarmListener();
  installExtensionLifecycleTelemetry();
  ensureTelemetryInstallId();
  installServiceWorkerExceptionCapture();
  void maybeReportInitialTelemetryPreference();
} catch (e) {
  console.error('[SFOC] service worker no pudo arrancar', e);
  void sendPosthogException(e, {
    error_source: 'service_worker.startup',
    error_handled: 0,
    force_bug: true
  });
}
