import { bg } from '../../core/bridge.js';
import { openApexSourceViewerWithPayload } from '../openApexSourceViewer.js';
import { getLogiSurface } from '../../../shared/logi/logiSurfaces.js';

export const LOGI_VIEW_SURFACES = Object.freeze({
  debug_log: 'logi.debug-log',
  active_traces: 'logi.debug-log',
  deployment: 'logi.deploy-status',
  apex_test_detail: 'logi.apex-tests',
  apex_test_log: 'logi.apex-tests'
});

export async function resolveLogiProductSurface(surfaceId) {
  const registered = getLogiSurface(surfaceId);
  if (registered) return registered;
  const [{ buildWave1SurfaceDefinitions }, { createWave2SurfaceDefinitions }, { buildWave3SurfaceDefinitions }, { getTranslationDictionaries }, { TOOL_I18N }, { flowAnalyzerSurface }] = await Promise.all([
    import('../../ui/logiSurfaces/wave1.js'), import('../../ui/logiSurfaces/wave2.js'), import('../../ui/logiSurfaces/wave3.js'),
    import('../../../shared/i18n.js'), import('../../ui/appModeNav.js'), import('../../ui/logiSurfaces/flowAnalyzer.js')
  ]);
  const surface = [flowAnalyzerSurface, ...buildWave1SurfaceDefinitions(), ...createWave2SurfaceDefinitions(), ...buildWave3SurfaceDefinitions()]
    .find((surface) => surface.id === surfaceId);
  if (!surface) return surface;
  const dictionaries = getTranslationDictionaries();
  return { ...surface, navigationLabels: ['es', 'en'].map((lang) => dictionaries[lang]?.[TOOL_I18N[surface.toolId]]).filter(Boolean) };
}

export async function openWorkbenchToolForLogi(mode, toolId, orgId) {
  const base = chrome.runtime.getURL('code/code.html');
  const url = new URL(base);
  url.searchParams.set('nav', mode);
  url.searchParams.set('op', toolId);
  if (orgId) url.searchParams.set('left', orgId);
  url.searchParams.set('logi', '1');
  const tabs = await chrome.tabs.query({ url: `${base}*` }).catch(() => []);
  const match = tabs.find((tab) => {
    const candidate = new URL(tab.url);
    return candidate.searchParams.get('op') === toolId && (candidate.searchParams.get('left') || '') === orgId;
  });
  if (match) {
    await chrome.tabs.update(match.id, { active: true });
    await chrome.windows.update(match.windowId, { focused: true }).catch(() => {});
    return true;
  }
  return Boolean(await chrome.tabs.create({ url: url.href, active: true }));
}

async function focusExistingSource(orgId, source, canProceed) {
  const viewer = chrome.runtime.getURL('code/apex-source-viewer.html');
  const tabs = await chrome.tabs.query({ url: `${viewer}*` }).catch(() => []);
  const match = tabs.find((tab) => {
    const url = new URL(tab.url);
    return url.searchParams.get('orgId') === orgId &&
      (url.searchParams.get('sourceId') === source.id ||
        (url.searchParams.get('sourceName') === source.name && url.searchParams.get('sourceType') === source.type));
  });
  if (!match || !await canProceed()) return false;
  await chrome.tabs.update(match.id, { active: true });
  if (match.windowId != null) await chrome.windows.update(match.windowId, { focused: true }).catch(() => {});
  return true;
}

export async function openLogiViewer(kind, target, ctx, canProceed) {
  const orgId = String(ctx.payload?.orgId || '');
  if (kind === 'panel_tab') {
    if (!await canProceed()) return { ok: false, reason: 'CONTEXT_CHANGED' };
    const opened = await ctx.surface?.focusTab?.(target);
    return opened ? { ok: true, opened, kind } : { ok: false, reason: 'TAB_NOT_FOUND_OR_AMBIGUOUS' };
  }
  if (!orgId) return { ok: false, reason: 'SELECT_TARGET_ORGANIZATION' };
  if (kind === 'apex_class') {
    const sourceId = /^01[pq][a-zA-Z0-9]{12,15}$/.test(target) ? target : '';
    if (!sourceId && !/^[a-zA-Z_][a-zA-Z0-9_]{0,79}$/.test(target)) return { ok: false, reason: 'SELECT_APEX_CLASS' };
    const sourceType = sourceId.startsWith('01q') ? 'ApexTrigger' : 'ApexClass';
    const result = await bg({ type: 'apexSource:get', orgId, sourceId, sourceName: sourceId ? '' : target, sourceType, uniqueMatch: true });
    if (!result?.ok || !result.source) return { ok: false, reason: result?.reason || 'APEX_CLASS_NOT_FOUND' };
    if (!await canProceed()) return { ok: false, reason: 'CONTEXT_CHANGED' };
    const { source } = result;
    const file = `${source.name}.${source.type === 'ApexTrigger' ? 'trigger' : 'cls'}`;
    const opened = await focusExistingSource(orgId, source, canProceed) || await openApexSourceViewerWithPayload(file, source.body, {
      orgId, orgLabel: result.org?.label, instanceUrl: result.org?.instanceUrl,
      resourceId: source.id, resourceName: source.name, resourceType: source.type,
      downloadFileName: file, openInTab: true, canOpen: canProceed
    });
    return { ok: opened, opened, kind, ...(opened ? { name: source.name } : { reason: 'OPEN_FAILED' }) };
  }
  if (kind === 'debug_log' && ctx.surface?.id === 'logi.debug-log') {
    const { openDebugLogFromLogi } = await import('../../ui/debugLogBrowserPanel.js');
    return openDebugLogFromLogi(target, { canProceed, openInTab: true });
  }
  if (kind === 'active_traces' && ctx.surface?.id === 'logi.debug-log') {
    const { openDebugLogViewTracesModal } = await import('../../ui/debugLogViewTracesModal.js');
    if (!await canProceed()) return { ok: false, reason: 'CONTEXT_CHANGED' };
    openDebugLogViewTracesModal();
    return { ok: true, opened: true, kind };
  }
  if (kind === 'deployment' && ctx.surface?.id === 'logi.deploy-status') {
    const panel = await import('../../ui/deployStatusPanel.js');
    return panel.openDeploymentForLogi(target, canProceed);
  }
  if (['apex_test_detail', 'apex_test_log'].includes(kind) && ctx.surface?.id === 'logi.apex-tests') {
    const panel = await import('../../ui/apexTestsHubRuns.js');
    return panel.openApexTestViewForLogi(orgId, target, kind === 'apex_test_log', canProceed);
  }
  return { ok: false, reason: 'OPEN_RELEVANT_TOOL_FIRST' };
}
