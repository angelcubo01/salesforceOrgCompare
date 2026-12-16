import { CACHE_RELOAD_INTEGRATION } from './cacheReload.js';
import { OBJECT_PERMISSION_ANALYSIS_INTEGRATION } from './objectPermissionAnalysis.js';

/**
 * Registro de integraciones UI en Salesforce.
 * Añade aquí cada integración implementada (settings + content script).
 */

/**
 * @typedef {{
 *   id: string,
 *   settingsLabelKey: string,
 *   settingsHintKey: string,
 *   settingsConfigureLabelKey?: string,
 *   settingsConfigureModalTitleKey?: string
 * }} SfInjectShippedIntegration
 */

/** Integraciones actualmente disponibles en la extensión. */
export const SF_INJECT_SHIPPED = /** @type {const} */ ([
  {
    id: 'debugLogOpenViewer',
    settingsLabelKey: 'settings.sfInjectDebugLogOpenViewer',
    settingsHintKey: 'settings.sfInjectDebugLogOpenViewerHint'
  },
  {
    id: 'debugLogsTableOrder',
    settingsLabelKey: 'settings.sfInjectDebugLogsTableOrder',
    settingsHintKey: 'settings.sfInjectDebugLogsTableOrderHint'
  },
  {
    id: 'userTraceFlagsEnhance',
    settingsLabelKey: 'settings.sfInjectUserTraceFlagsEnhance',
    settingsHintKey: 'settings.sfInjectUserTraceFlagsEnhanceHint'
  },
  {
    id: 'deployStatusInlineDetails',
    settingsLabelKey: 'settings.sfInjectDeployStatusInlineDetails',
    settingsHintKey: 'settings.sfInjectDeployStatusInlineDetailsHint'
  },
  {
    id: 'deployStatusDetailSourceLinks',
    settingsLabelKey: 'settings.sfInjectDeployStatusDetailSourceLinks',
    settingsHintKey: 'settings.sfInjectDeployStatusDetailSourceLinksHint'
  },
  {
    id: 'quickLinks',
    settingsLabelKey: 'settings.sfInjectQuickLinks',
    settingsHintKey: 'settings.sfInjectQuickLinksHint',
    settingsConfigureLabelKey: 'settings.sfInjectQuickLinksConfigure',
    settingsConfigureModalTitleKey: 'settings.sfInjectQuickLinksConfigureTitle'
  },
  {
    id: CACHE_RELOAD_INTEGRATION,
    settingsLabelKey: 'settings.sfInjectClearCacheAndReload',
    settingsHintKey: 'settings.sfInjectClearCacheAndReloadHint'
  },
  {
    id: OBJECT_PERMISSION_ANALYSIS_INTEGRATION,
    settingsLabelKey: 'settings.sfInjectObjectPermissionAnalysis',
    settingsHintKey: 'settings.sfInjectObjectPermissionAnalysisHint'
  },
  {
    id: 'setupCommandPalette',
    settingsLabelKey: 'settings.sfInjectSetupCommandPalette',
    settingsHintKey: 'settings.sfInjectSetupCommandPaletteHint',
    settingsConfigureLabelKey: 'settings.sfInjectSetupCommandPaletteConfigure',
    settingsConfigureModalTitleKey: 'settings.sfInjectSetupCommandPaletteConfigureTitle'
  },
  {
    id: 'recordViewer',
    settingsLabelKey: 'settings.sfInjectRecordViewer',
    settingsHintKey: 'settings.sfInjectRecordViewerHint',
    settingsConfigureLabelKey: 'settings.sfInjectRecordViewerConfigure',
    settingsConfigureModalTitleKey: 'settings.sfInjectRecordViewerConfigureTitle'
  }
]);

/** IDs de integraciones implementadas (derivado del registro). */
export const SF_INJECT_INTEGRATION_IDS = SF_INJECT_SHIPPED.map((item) => item.id);

/**
 * @param {string} id
 * @returns {SfInjectShippedIntegration | undefined}
 */
export function getSfInjectShippedIntegration(id) {
  return SF_INJECT_SHIPPED.find((item) => item.id === id);
}
