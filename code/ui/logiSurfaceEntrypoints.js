/**
 * Logi surface entry points for the main app (framework).
 *
 * Registers every wave's surfaces, then for the ACTIVE tool mounts a compact Logi
 * entry (button + action menu) into the mount point the tool registered. The
 * one-shot flow itself (disclosure, consent, run, insight card) lives in
 * ./logiSurfaceRuntime.js so standalone pages (Health Monitor) share it.
 *
 * Also owns the GLOBAL header entry (generic chat for the active surface), which
 * works in classic AND v2: v2 hides `.app-mode-tabs-wrap`, which used to swallow
 * the old #appLogiBtn at 0x0, so the entry is mounted at runtime next to the help
 * / theme buttons instead.
 *
 * Nothing renders without entitlement (single gate: shared/logi/logiGate.js); the
 * background re-checks entitlement and the remote per-surface flag on every run.
 */
import { state } from '../core/state.js';
import { getTranslationDictionaries, t } from '../../shared/i18n.js';
import { createIcon, LOGI_ICON, ensureWorkbenchIconSprite } from '../workbench/iconRegistry.js';
import {
  getLogiSurface,
  listLogiSurfaces,
  onLogiSurfaceRegistryChange,
  registerLogiSurface
} from '../../shared/logi/logiSurfaces.js';
import { isLogiAvailable, isLogiEntryVisible, isLogiSurfaceAvailable, onLogiGateChange } from '../../shared/logi/logiGate.js';
import { pickActiveSurface } from './logiSurfaceLogic.js';
import { logiOrgScope } from '../../shared/logi/logiTranscript.js';
import { showToast } from './toast.js';
import {
  buildLogiChatContext
} from './logiSurfaceRuntime.js';
import { registerWave1Surfaces } from './logiSurfaces/wave1.js';
import { registerWave2Surfaces } from './logiSurfaces/wave2.js';
import { registerWave3Surfaces } from './logiSurfaces/wave3.js';
import { MARKETING_CAPABILITIES, MARKETING_STEPS } from '../workbench/landingContentRegistry.js';
import { TOOL_I18N } from './appModeNav.js';
import { flowAnalyzerSurface } from './logiSurfaces/flowAnalyzer.js';

const HOME_SURFACE_ID = 'logi.home';
const HOME_SURFACE = {
  id: HOME_SURFACE_ID,
  toolId: 'Home',
  panelId: 'workbenchHome',
  dataClass: 'metadata',
  actionIds: ['discover_tools', 'compare_orgs', 'debug_and_tests', 'security_and_permissions'],
  getMount: () => null,
  getOrgId: () => null,
  getContext: () => ({
    application: 'Salesforce Org Compare',
    features: MARKETING_CAPABILITIES.map(({ titleKey, descriptionKey, toolIds }) => ({
      title: t(titleKey),
      description: t(descriptionKey),
      tools: toolIds
    })),
    gettingStarted: MARKETING_STEPS.map(({ titleKey, descriptionKey }) => ({
      title: t(titleKey), description: t(descriptionKey)
    }))
  })
};

const GLOBAL_ENTRY_ID = 'logiGlobalEntry';
let initialized = false;
let activeSurfaceId = '';
let renderToken = 0;
let globalEntryToken = 0;

/** @param {string} tag @param {string} [className] @param {string} [text] */
function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/* --------------------------------------------------------------- active tool */

function isPanelVisible(panelId) {
  const panel = document.getElementById(panelId);
  return Boolean(panel && !panel.hidden && !panel.classList.contains('hidden') && panel.getClientRects().length > 0);
}

/** Active tool id: the legacy `#typeSelect` value is the single source of truth in both UI modes. */
function activeToolId() {
  return String(document.getElementById('typeSelect')?.value || state.selectedArtifactType || '');
}

function resolveActiveSurface() {
  if (state.appNavMode === 'home') return getLogiSurface(HOME_SURFACE_ID);
  return pickActiveSurface(listLogiSurfaces(), { toolId: activeToolId(), isPanelVisible })
    || getLogiSurface(HOME_SURFACE_ID);
}

function workbenchLogiContext(surface) {
  const context = buildLogiChatContext(surface, '', surface.id === HOME_SURFACE_ID ? surface.getContext() : {});
  return { ...context, workbenchScope: logiOrgScope(context.getScopeOrgIds()) };
}

/* ----------------------------------------------------------- per-tool entry */

/** Tracks the active surface for the shared Logi chat. */
async function mountActiveSurface() {
  const token = ++renderToken;
  const surface = resolveActiveSurface();
  if (!surface) { activeSurfaceId = ''; return; }
  const available = await isLogiSurfaceAvailable(surface.id);
  if (token !== renderToken) return; // a newer navigation superseded this one
  activeSurfaceId = available ? surface.id : '';
  const openModal = document.querySelector('.logi-advisor-modal:not([hidden])');
  if (openModal?._logiNavigatingForOperation || !openModal?._ctx?.workbenchScope) return;
  const currentOrg = String(surface.getOrgId?.() || '');
  const modalOrg = String(openModal?._ctx?.payload?.orgId || '');
  const modalSurfaceId = openModal?._ctx?.surface?.id;
  const context = workbenchLogiContext(surface);
  if (modalSurfaceId !== surface.id || currentOrg !== modalOrg || openModal._ctx.workbenchScope !== context.workbenchScope) {
    const { updateLogiAdvisorContext } = await import('../lib/logi/logiAdvisorModal.js');
    if (token !== renderToken) return;
    await updateLogiAdvisorContext(context);
  }
}

/* ------------------------------------------------------- global (header) entry */

/** Opens the generic chat for the active surface (Ctrl+Shift+L and the header button). */
async function openGlobalChat(options) {
  if (!(await isLogiAvailable())) return;
  const surface = resolveActiveSurface();
  if (surface && !(await isLogiSurfaceAvailable(surface.id))) {
    showToast(t('logi.error.surfaceDisabled'), 'info');
    return;
  }
  const { openLogiAdvisor } = await import('../lib/logi/logiAdvisorModal.js');
  if (!surface) {
    await openLogiAdvisor({
      getParsed: () => ({}), getRawContent: () => '', getComparisonContext: () => ({}),
      payload: { logId: 'surface:logi.app', surfaceId: 'logi.app', title: 'Logi' }
    });
    return;
  }
  if (resolveActiveSurface()?.id === surface.id) {
    await openLogiAdvisor(workbenchLogiContext(surface), options);
  }
}

/**
 * v2: next to the help/theme icon buttons of the workbench header (the classic toolbar,
 * including #appThemeToggle, is inside `.app-mode-tabs-wrap` which v2 hides with
 * display:none, so anchoring there would render the entry at 0x0). Classic: the
 * toolbar trailing group. Returns null until the right header exists; the header
 * observer retries when it is (re)built.
 */
function globalEntryAnchor() {
  const isV2 = document.body?.dataset?.uiMode === 'v2';
  if (isV2) return document.getElementById('workbenchHelpBtn');
  return document.getElementById('appThemeToggle');
}

function ensureGlobalEntry() {
  const anchor = globalEntryAnchor();
  const existing = document.getElementById(GLOBAL_ENTRY_ID);
  if (!anchor || !anchor.parentElement) { existing?.remove(); return; }
  if (existing && existing.nextElementSibling === anchor) return;
  existing?.remove();
  const wrap = el('div', 'logi-entry logi-global-entry');
  wrap.id = GLOBAL_ENTRY_ID;
  const button = el('button', 'logi-entry-btn');
  button.type = 'button';
  button.id = 'logiGlobalEntryBtn';
  const label = t('logi.framework.entry.label');
  button.title = label;
  button.setAttribute('aria-label', label);
  button.appendChild(createIcon(LOGI_ICON, { size: 20 }));
  button.appendChild(el('span', 'logi-entry-label', label));
  button.addEventListener('click', () => { void openGlobalChat(); });
  wrap.appendChild(button);
  anchor.parentElement.insertBefore(wrap, anchor);
}

async function syncGlobalEntry() {
  const token = ++globalEntryToken;
  const visible = await isLogiEntryVisible();
  if (token !== globalEntryToken) return;
  if (!visible) { document.getElementById(GLOBAL_ENTRY_ID)?.remove(); return; }
  ensureGlobalEntry();
}

/** The legacy toolbar button is superseded by the dynamic global entry (no phantom, no 0x0 button). */
function retireLegacyButton() {
  const legacy = document.getElementById('appLogiBtn');
  if (legacy) { legacy.hidden = true; legacy.classList.add('logi-legacy-hidden'); }
}

/* --------------------------------------------------------------- bootstrap */

let scheduled = false;
function scheduleSync() {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    void syncGlobalEntry();
    void mountActiveSurface();
  });
}

function installShortcut() {
  document.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || String(event.key).toLowerCase() !== 'l') return;
    if (!document.getElementById(GLOBAL_ENTRY_ID)) return; // not entitled: the shortcut does nothing
    event.preventDefault();
    void openGlobalChat();
  });
}

/**
 * Called once from code/code.js. Runs for every user: without entitlement it renders
 * nothing and performs a single, cached, shared availability check (no per-load storm).
 */
export async function setupLogiSurfaceEntrypoints({ handoffToken = '' } = {}) {
  if (initialized) return;
  initialized = true;
  retireLegacyButton();
  try { void ensureWorkbenchIconSprite(); } catch { /* icons fall back to the internal sprite */ }
  const dictionaries = getTranslationDictionaries();
  const registerWorkbenchSurface = (surface) => registerLogiSurface({
    ...surface,
    navigationLabels: ['es', 'en'].map((lang) => dictionaries[lang]?.[TOOL_I18N[surface.toolId]]).filter(Boolean)
  });
  for (const register of [registerWave1Surfaces, registerWave2Surfaces, registerWave3Surfaces]) {
    try { register({ registerLogiSurface: registerWorkbenchSurface }); } catch (error) { console.warn('[logi] surface registration failed', error); }
  }
  registerWorkbenchSurface(flowAnalyzerSurface);
  registerLogiSurface(HOME_SURFACE);
  if (handoffToken) {
    const { takeLogiOperationHandoff } = await import('../lib/logi/logiOperationHandoff.js');
    const handoff = await takeLogiOperationHandoff(handoffToken);
    // Drop the token from the address bar so a reload cannot replay an action.
    const cleanUrl = new URL(location.href);
    cleanUrl.searchParams.delete('logiHandoff');
    history.replaceState(null, '', cleanUrl.href);
    const surface = resolveActiveSurface();
    if (handoff && surface?.id === handoff.surfaceId && activeToolId() === handoff.toolId &&
        String(surface.getOrgId?.() || '') === handoff.orgId) {
      await openGlobalChat({ resumeSessionKey: handoff.sessionKey });
      const { resumeLogiOperationHandoff } = await import('../lib/logi/logiAdvisorModal.js');
      await resumeLogiOperationHandoff(handoff);
    }
  }
  if (new URLSearchParams(location.search).get('logi') === '1') void openGlobalChat();
  installShortcut();
  document.addEventListener('sfoc:navigationchange', scheduleSync);
  document.addEventListener('sfoc:artifact-ui-applied', scheduleSync);
  document.addEventListener('sfoc:theme-ui-synced', scheduleSync);
  onLogiSurfaceRegistryChange(scheduleSync);
  onLogiGateChange(() => { activeSurfaceId = ''; scheduleSync(); });
  // The v2 workbench header is rebuilt on navigation; keep the global entry attached to it.
  try {
    const container = document.getElementById('editorContainer') || document.body;
    // The old header (and our entry inside it) is replaced as a whole, so the entry may be gone:
    // re-sync from the cached gate (no network) whenever a direct child is added/removed.
    new MutationObserver(() => {
      if (globalEntryAnchor() && !document.getElementById(GLOBAL_ENTRY_ID)) void syncGlobalEntry();
    }).observe(container, { childList: true });
  } catch { /* observer is best effort */ }
  scheduleSync();
}

/** Test/diagnostic hook. */
export function getActiveLogiSurface() {
  return activeSurfaceId ? getLogiSurface(activeSurfaceId) : null;
}
