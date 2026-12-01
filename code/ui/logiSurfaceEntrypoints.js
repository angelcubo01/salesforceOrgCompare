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
import { t } from '../../shared/i18n.js';
import { createIcon, LOGI_ICON, ensureWorkbenchIconSprite } from '../workbench/iconRegistry.js';
import {
  getLogiSurface,
  listLogiSurfaces,
  onLogiSurfaceRegistryChange,
  registerLogiSurface
} from '../../shared/logi/logiSurfaces.js';
import { isLogiAvailable, isLogiSurfaceAvailable, onLogiGateChange } from '../../shared/logi/logiGate.js';
import { pickActiveSurface } from './logiSurfaceLogic.js';
import {
  buildSurfaceEntry,
  cancelSurfaceAction,
  closeOpenLogiMenu,
  installLogiMenuOutsideClick,
  openChatFor
} from './logiSurfaceRuntime.js';
import { registerWave1Surfaces } from './logiSurfaces/wave1.js';
import { registerWave2Surfaces } from './logiSurfaces/wave2.js';
import { registerWave3Surfaces } from './logiSurfaces/wave3.js';

const GLOBAL_ENTRY_ID = 'logiGlobalEntry';
let initialized = false;
let activeSurfaceId = '';
let renderToken = 0;
/** @type {Map<string, HTMLElement>} per-surface host elements currently attached to a mount */
const hosts = new Map();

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
  return pickActiveSurface(listLogiSurfaces(), { toolId: activeToolId(), isPanelVisible });
}

/* ----------------------------------------------------------- per-tool entry */

function detachSurfaceHosts() {
  closeOpenLogiMenu();
  for (const [surfaceId, host] of hosts) {
    host.remove();
    hosts.delete(surfaceId);
    cancelSurfaceAction(surfaceId);
  }
}

/** Mounts the active surface's entry. Idempotent: re-running for the same surface keeps the existing host. */
async function mountActiveSurface() {
  const token = ++renderToken;
  const surface = resolveActiveSurface();
  if (!surface) { activeSurfaceId = ''; detachSurfaceHosts(); return; }
  if (!(await isLogiSurfaceAvailable(surface.id))) { activeSurfaceId = ''; detachSurfaceHosts(); return; }
  if (token !== renderToken) return; // a newer navigation superseded this one

  const mount = (() => { try { return surface.getMount(); } catch { return null; } })();
  if (!mount) { detachSurfaceHosts(); return; }
  const existing = hosts.get(surface.id);
  if (existing?.isConnected && existing.parentElement === mount && activeSurfaceId === surface.id) return;
  detachSurfaceHosts();
  activeSurfaceId = surface.id;

  const host = el('div', 'logi-surface-host');
  host.dataset.logiSurface = surface.id;
  const resultHost = el('div', 'logi-surface-result');
  resultHost.setAttribute('aria-live', 'polite');
  const { wrap, hasActions } = buildSurfaceEntry(surface, resultHost);
  if (!hasActions) return;
  host.append(wrap, resultHost);
  mount.appendChild(host);
  hosts.set(surface.id, host);
}

/* ------------------------------------------------------- global (header) entry */

/** Opens the generic chat for the active surface (Ctrl+Shift+L and the header button). */
async function openGlobalChat() {
  if (!(await isLogiAvailable())) return;
  const surface = resolveActiveSurface();
  const { openLogiAdvisor } = await import('../lib/logi/logiAdvisorModal.js');
  if (!surface) {
    await openLogiAdvisor({
      getParsed: () => ({}), getRawContent: () => '', getComparisonContext: () => ({}),
      payload: { logId: 'surface:logi.app', title: 'Logi' }
    });
    return;
  }
  // The chat opens with the ACTIVE tool's structured context (never the page text).
  const firstAction = surface.actionIds[0];
  let context = null;
  try { context = await surface.getContext({ actionId: firstAction }); } catch { context = null; }
  await openChatFor(surface, firstAction, context || {});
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
  const label = t('logi.entry.ask');
  button.title = label;
  button.setAttribute('aria-label', label);
  button.appendChild(createIcon(LOGI_ICON, { size: 20 }));
  button.appendChild(el('span', 'logi-entry-label', label));
  button.addEventListener('click', () => { void openGlobalChat(); });
  wrap.appendChild(button);
  anchor.parentElement.insertBefore(wrap, anchor);
}

async function syncGlobalEntry() {
  if (!(await isLogiAvailable())) { document.getElementById(GLOBAL_ENTRY_ID)?.remove(); return; }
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
export async function setupLogiSurfaceEntrypoints() {
  if (initialized) return;
  initialized = true;
  retireLegacyButton();
  try { void ensureWorkbenchIconSprite(); } catch { /* icons fall back to the internal sprite */ }
  for (const register of [registerWave1Surfaces, registerWave2Surfaces, registerWave3Surfaces]) {
    try { register({ registerLogiSurface }); } catch (error) { console.warn('[logi] surface registration failed', error); }
  }
  installShortcut();
  installLogiMenuOutsideClick();
  document.addEventListener('sfoc:navigationchange', scheduleSync);
  document.addEventListener('sfoc:artifact-ui-applied', scheduleSync);
  document.addEventListener('sfoc:theme-ui-synced', scheduleSync);
  onLogiSurfaceRegistryChange(scheduleSync);
  onLogiGateChange(() => { detachSurfaceHosts(); activeSurfaceId = ''; scheduleSync(); });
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
