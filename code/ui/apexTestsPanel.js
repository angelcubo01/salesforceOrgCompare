import { state } from '../core/state.js';
import { isSandboxAutoActionAllowed } from '../../shared/sandboxActionPolicy.js';
import { bg } from '../core/bridge.js';
import { getSelectedArtifactType } from './artifactTypeUi.js';
import { t } from '../../shared/i18n.js';
import { showToast } from './toast.js';
import { sanitizeUiError } from '../../shared/sanitizeUiError.js';
import {
  confirmSfocOrgAction,
  confirmSfocToolAction,
  mountSfocOverlay,
  unmountSfocOverlay
} from './sfocModal.js';
import { buildOrgPicklistLabel } from '../../shared/orgPrefs.js';
import { extractApexTestRunJobId } from '../../shared/extractApexTestRunJobId.js';
import { logApexTestFailureUsage, logApexTestRunUsage } from './apexTestUsageLog.js';
import { guardToolAction } from './featureControlsUi.js';
import {
  rememberApexTestRunJob,
  updateApexTestsHubPollingState,
  stopApexTestsHubPolling,
  markApexTestsHubClosed,
  initApexTestsCoverageModal,
  initApexTestsViewTestModal,
  initApexTestsViewLogModal,
  initApexTestsClearRunsButton,
  closeHubExpandedDetail,
  tickApexTestsHubRuns,
  openApexTestClassInMonaco
} from './apexTestsHubRuns.js';
import { loadApexTestRunProfiles, saveApexTestRunProfiles } from './apexTestRunProfilesStorage.js';
import { mergeApexTestRunProfiles } from '../../shared/apexTestRunProfilesCore.js';
import {
  isApexTestRunnerSelectionFresh,
  updateApexMethodSelection
} from '../../shared/apexTestRunnerSelection.js';
import {
  loadExtensionSettings,
  saveExtensionSettings,
  getApexTestsSkipCodeCoverage
} from '../../shared/extensionSettings.js';

const APEX_TEST_RUNNER_SELECTION_KEY = 'apexTestRunnerSelection';

let persistSelectionTimer = 0;

/** Prefijo para valor de checkbox de clase cuando no hay Id (debe coincidir con background). */
const CLASS_OPT_NAME_PREFIX = 'n:';

/** @type {{ id: string | null, name: string }[]} */
let apexClassesCache = [];

/**
 * Valores de checkbox de clase (`classOptionValue`) marcados por el usuario.
 * Persiste aunque el filtro de búsqueda oculte la fila (antes solo existían en el DOM).
 */
const selectedClassOptionValues = new Set();

/** Métodos marcados por nombre de clase (persiste al añadir clases / recargar tabla). */
const methodSelectionsByClass = new Map();

/** Métodos conocidos por clase (se rellena al cargar la tabla de métodos de la clase activa). */
const methodsByClassCache = new Map();

function classOptionValue(c) {
  if (c?.id) return c.id;
  return `${CLASS_OPT_NAME_PREFIX}${c?.name || ''}`;
}

function classOptionValueForName(className) {
  const cn = String(className || '').trim();
  if (!cn) return null;
  const c = apexClassesCache.find((x) => x.name === cn);
  return c ? classOptionValue(c) : `${CLASS_OPT_NAME_PREFIX}${cn}`;
}

function classNameFromOptionValue(val) {
  const v = String(val || '');
  if (v.startsWith(CLASS_OPT_NAME_PREFIX)) return v.slice(CLASS_OPT_NAME_PREFIX.length);
  const c = apexClassesCache.find((x) => classOptionValue(x) === v || x.id === v);
  return c?.name || '';
}

/** Serializa selección actual para `chrome.storage.local` (por org). */
function snapshotRunnerSelection() {
  const methods = {};
  for (const [cn, set] of methodSelectionsByClass) {
    if (set) methods[cn] = [...set].sort((a, b) => a.localeCompare(b));
  }
  return {
    classValues: [...selectedClassOptionValues],
    methods,
    activeClass: activeClassForMethods,
    updatedAt: Date.now()
  };
}

async function removePersistedRunnerSelection(orgId) {
  if (!orgId) return;
  try {
    const res = await chrome.storage.local.get(APEX_TEST_RUNNER_SELECTION_KEY);
    const all = res[APEX_TEST_RUNNER_SELECTION_KEY] && typeof res[APEX_TEST_RUNNER_SELECTION_KEY] === 'object'
      ? { ...res[APEX_TEST_RUNNER_SELECTION_KEY] }
      : {};
    delete all[String(orgId)];
    await chrome.storage.local.set({ [APEX_TEST_RUNNER_SELECTION_KEY]: all });
  } catch {
    /* ignore */
  }
}

function schedulePersistRunnerSelection() {
  if (!state.leftOrgId) return;
  if (persistSelectionTimer) clearTimeout(persistSelectionTimer);
  persistSelectionTimer = window.setTimeout(() => {
    persistSelectionTimer = 0;
    void persistRunnerSelectionNow();
  }, 280);
}

async function persistRunnerSelectionNow() {
  const orgId = state.leftOrgId != null ? String(state.leftOrgId) : '';
  if (!orgId) return;
  try {
    const res = await chrome.storage.local.get(APEX_TEST_RUNNER_SELECTION_KEY);
    const all =
      res[APEX_TEST_RUNNER_SELECTION_KEY] && typeof res[APEX_TEST_RUNNER_SELECTION_KEY] === 'object'
        ? { ...res[APEX_TEST_RUNNER_SELECTION_KEY] }
        : {};
    all[orgId] = snapshotRunnerSelection();
    await chrome.storage.local.set({ [APEX_TEST_RUNNER_SELECTION_KEY]: all });
  } catch {
    /* ignore */
  }
}

async function restoreRunnerSelectionForOrg(orgId) {
  if (!orgId) return;
  try {
    const res = await chrome.storage.local.get(APEX_TEST_RUNNER_SELECTION_KEY);
    const all = res[APEX_TEST_RUNNER_SELECTION_KEY];
    const snap = all && typeof all === 'object' ? all[String(orgId)] : null;
    if (!snap || typeof snap !== 'object') return;
    if (!isApexTestRunnerSelectionFresh(snap)) {
      await removePersistedRunnerSelection(orgId);
      return;
    }
    selectedClassOptionValues.clear();
    methodSelectionsByClass.clear();
    if (Array.isArray(snap.classValues)) {
      for (const v of snap.classValues) {
        if (v != null && String(v).trim()) selectedClassOptionValues.add(String(v));
      }
    }
    if (snap.methods && typeof snap.methods === 'object') {
      for (const [cn, arr] of Object.entries(snap.methods)) {
        if (!Array.isArray(arr)) continue;
        methodSelectionsByClass.set(
          String(cn),
          new Set(arr.map((m) => String(m)).filter(Boolean))
        );
      }
    }
    activeClassForMethods =
      snap.activeClass != null && String(snap.activeClass).trim()
        ? String(snap.activeClass)
        : null;
    syncClassCheckboxesFromSelectionState();
  } catch {
    /* ignore */
  }
}

/** Alinea checkboxes de clase con clases seleccionadas o con métodos marcados. */
function syncClassCheckboxesFromSelectionState() {
  for (const cn of [...methodSelectionsByClass.keys()]) {
    const val = classOptionValueForName(cn);
    if (val) selectedClassOptionValues.add(val);
  }
}

function ensureClassSelectedByName(className) {
  const val = classOptionValueForName(className);
  if (!val) return;
  if (!selectedClassOptionValues.has(val)) {
    selectedClassOptionValues.add(val);
  }
  if (!activeClassForMethods) activeClassForMethods = val;
}

export function clearRunnerSelection() {
  if (persistSelectionTimer) {
    clearTimeout(persistSelectionTimer);
    persistSelectionTimer = 0;
  }
  selectedClassOptionValues.clear();
  methodSelectionsByClass.clear();
  methodsByClassCache.clear();
  activeClassForMethods = null;
  const orgId = state.leftOrgId != null ? String(state.leftOrgId) : '';
  if (orgId) {
    void removePersistedRunnerSelection(orgId);
  }
  applyClassFilter();
  clearMethodTable();
  renderMethodClassPicker();
  refreshSelectionTree();
  updateMethodBulkButtons();
  scheduleApexTestsFitScale();
}

let methodsLoadToken = 0;
let classesLoadToken = 0;
let debounceMethodsTimer = 0;
/** Org para la que tiene sentido `methodSelectionsByClass` (al cambiar de org se limpia el mapa). */
let apexTestsPanelOrgId = null;
/** Valor del checkbox (`id` o `n:nombre`) de la única clase cuyos métodos se muestran en la tabla derecha. */
let activeClassForMethods = null;

let apexTestsResizeObs = null;
let apexTestsFitDebounce = 0;
let apexTestsFitRaf = 0;

function isApexTestsRunnerVisible() {
  const runner = document.getElementById('apexTestsRunnerView');
  return !!(runner && !runner.classList.contains('hidden'));
}

function teardownApexTestsScaleObserver() {
  if (apexTestsResizeObs) {
    apexTestsResizeObs.disconnect();
    apexTestsResizeObs = null;
  }
}

function setupApexTestsScaleObserver() {
  if (apexTestsResizeObs || typeof ResizeObserver === 'undefined') return;
  const vp = document.getElementById('apexTestsScaleViewport');
  if (!vp) return;
  apexTestsResizeObs = new ResizeObserver(() => scheduleApexTestsFitScale());
  apexTestsResizeObs.observe(vp);
}

/**
 * Si todo cabe en ancho (s ≥ 1), sin transform: altura limitada al viewport y scroll en `.apex-tests-table-scroll`.
 * Si el panel es muy estrecho, escala horizontal (rama transform).
 */
function apexTestsFitScale() {
  const runner = document.getElementById('apexTestsRunnerView');
  const viewport = document.getElementById('apexTestsScaleViewport');
  const sizer = document.getElementById('apexTestsScaleSizer');
  const content = document.getElementById('apexTestsScaleContent');
  if (!runner || !viewport || !sizer || !content) return;
  if (runner.classList.contains('hidden')) return;
  if (viewport.clientWidth < 8 || viewport.clientHeight < 8) return;

  const vw = viewport.clientWidth;

  content.style.position = 'static';
  content.style.transform = 'none';
  content.style.transformOrigin = '';
  content.style.width = '';
  content.style.height = '';
  content.style.top = '';
  content.style.left = '';
  content.style.minWidth = `${vw}px`;
  sizer.style.width = '';
  sizer.style.height = '';
  void viewport.offsetHeight;

  const cw = Math.max(sizer.scrollWidth, sizer.offsetWidth);
  const ch = Math.max(sizer.scrollHeight, sizer.offsetHeight);
  content.style.minWidth = '';
  if (cw < 1 || ch < 1) return;

  const s = Math.min(1, vw / cw);

  if (s >= 1) {
    content.style.position = 'static';
    content.style.transform = 'none';
    content.style.transformOrigin = '';
    content.style.width = '';
    content.style.height = '';
    content.style.top = '';
    content.style.left = '';
    sizer.style.width = '';
    sizer.style.height = '';
    return;
  }

  content.style.position = 'absolute';
  content.style.top = '0';
  content.style.left = '0';
  content.style.width = `${cw}px`;
  content.style.height = `${ch}px`;
  content.style.transformOrigin = 'top left';
  content.style.transform = `scale(${s})`;
  sizer.style.width = `${cw * s}px`;
  sizer.style.height = `${ch * s}px`;
}

function scheduleApexTestsFitScale() {
  if (!isApexTestsRunnerVisible()) return;
  if (apexTestsFitDebounce) window.clearTimeout(apexTestsFitDebounce);
  apexTestsFitDebounce = window.setTimeout(() => {
    apexTestsFitDebounce = 0;
    if (apexTestsFitRaf) cancelAnimationFrame(apexTestsFitRaf);
    apexTestsFitRaf = requestAnimationFrame(() => {
      apexTestsFitRaf = 0;
      apexTestsFitScale();
    });
  }, 32);
}

export function resetApexTestsShellToHub() {
  const hub = document.getElementById('apexTestsHubView');
  const runner = document.getElementById('apexTestsRunnerView');
  hub?.classList.remove('hidden');
  runner?.classList.add('hidden');
  if (runner) {
    runner.setAttribute('aria-hidden', 'true');
  }
  teardownApexTestsScaleObserver();
  const content = document.getElementById('apexTestsScaleContent');
  const sizer = document.getElementById('apexTestsScaleSizer');
  if (content) {
    content.style.transform = '';
    content.style.transformOrigin = '';
    content.style.width = '';
    content.style.height = '';
    content.style.position = '';
    content.style.top = '';
    content.style.left = '';
    content.style.minWidth = '';
  }
  if (sizer) {
    sizer.style.width = '';
    sizer.style.height = '';
  }
  updateApexTestsHubPollingState();
}

function openApexTestsRunnerView() {
  const hub = document.getElementById('apexTestsHubView');
  const runner = document.getElementById('apexTestsRunnerView');
  hub?.classList.add('hidden');
  runner?.classList.remove('hidden');
  if (runner) {
    runner.setAttribute('aria-hidden', 'false');
  }
  setupApexTestsScaleObserver();
  scheduleApexTestsFitScale();
  updateApexTestsHubPollingState();
}

function syncApexTestsHubStatus() {
  const hubStatus = document.getElementById('apexTestsHubStatus');
  if (!hubStatus) return;
  if (!state.leftOrgId) {
    hubStatus.textContent = t('apexTests.hubStatusNoLeftOrg');
    hubStatus.classList.remove('hidden');
    hubStatus.classList.add('apex-tests-hub-status--warn');
    return;
  }
  hubStatus.textContent = '';
  hubStatus.classList.add('hidden');
  hubStatus.classList.remove('apex-tests-hub-status--warn');
}

function syncRunnerOrgStatus() {
  const { status } = getEls();
  if (!status) return;
  if (!state.leftOrgId) {
    status.textContent = t('apexTests.selectOrgAbove');
    status.classList.remove('hidden');
    return;
  }
  status.textContent = '';
  status.classList.add('hidden');
}

function getEls() {
  return {
    status: document.getElementById('apexTestsOrgStatus'),
    filter: document.getElementById('apexTestsClassFilter'),
    classTbody: document.getElementById('apexTestsClassTbody'),
    methodTbody: document.getElementById('apexTestsMethodTbody'),
    methodFilter: document.getElementById('apexTestsMethodFilter'),
    methodClassPicker: document.getElementById('apexTestsMethodClassPicker'),
    methodClassSelect: document.getElementById('apexTestsMethodClassSelect'),
    selectAllMethodsToggle: document.getElementById('apexTestsSelectAllMethodsToggle'),
    tablesWrap: document.getElementById('apexTestsTablesWrap'),
    classLoading: document.getElementById('apexTestsClassLoading'),
    methodLoading: document.getElementById('apexTestsMethodLoading'),
    selectionTree: document.getElementById('apexTestsSelectionTree'),
    runBtn: document.getElementById('apexTestsRunBtn'),
    runStatus: document.getElementById('apexTestsRunStatus'),
    profileName: document.getElementById('apexTestsProfileName'),
    saveProfileBtn: document.getElementById('apexTestsSaveProfileBtn'),
    profilesModalBody: document.getElementById('apexTestsProfilesModalBody'),
    clearSelectionBtn: document.getElementById('apexTestsClearSelectionBtn')
  };
}

function openApexSourceFromCtrlClick(event) {
  const sourceTarget = event.target.closest('.apex-tests-source-target');
  if (!sourceTarget || !(event.ctrlKey || event.metaKey)) return false;
  const className = sourceTarget.dataset.apexSourceClass;
  const methodName = sourceTarget.dataset.apexSourceMethod;
  if (!className || !state.leftOrgId) return false;
  event.preventDefault();
  event.stopImmediatePropagation();
  void openApexTestClassInMonaco(
    state.leftOrgId,
    { className, label: className },
    methodName ? { methodName } : {}
  );
  return true;
}

function getActiveClassName() {
  return classNameFromOptionValue(activeClassForMethods);
}

function syncActiveMethodClassToSelection() {
  if (activeClassForMethods && selectedClassOptionValues.has(activeClassForMethods)) return false;
  const next = getCheckedClassValues()[0] ?? null;
  const changed = activeClassForMethods !== next;
  activeClassForMethods = next;
  return changed;
}

/** @returns {{ total: number, selected: number, anySelected: boolean, allSelected: boolean }} */
function getActiveClassSelectionStats() {
  const cn = getActiveClassName();
  if (!cn) return { total: 0, selected: 0, anySelected: false, allSelected: false };
  const methods = methodsByClassCache.get(cn) || [];
  const total = methods.length;
  const val = classOptionValueForName(cn);
  const methodSet = methodSelectionsByClass.get(cn);
  const wholeClass = !!(val && selectedClassOptionValues.has(val) && !methodSelectionsByClass.has(cn));
  const selected = wholeClass ? total : methodSet?.size || 0;
  const anySelected = wholeClass || selected > 0;
  const allSelected = total > 0 && selected >= total;
  return { total, selected, anySelected, allSelected };
}

function syncMethodCheckboxesFromState() {
  const { methodTbody } = getEls();
  if (!methodTbody) return;
  const cn = getActiveClassName();
  const methodSet = cn ? methodSelectionsByClass.get(cn) : null;
  const val = cn ? classOptionValueForName(cn) : null;
  const wholeClass = !!(val && selectedClassOptionValues.has(val) && !methodSelectionsByClass.has(cn));
  methodTbody.querySelectorAll('input.apex-tests-method-cb').forEach((cb) => {
    try {
      const [, mn] = JSON.parse(cb.value);
      if (wholeClass) cb.checked = true;
      else cb.checked = !!(methodSet && methodSet.has(mn));
    } catch {
      cb.checked = false;
    }
  });
}

function clearClassSelectionByCheckbox(cb) {
  if (!cb) return;
  const cn = classNameFromOptionValue(cb.value);
  selectedClassOptionValues.delete(cb.value);
  if (cn) methodSelectionsByClass.delete(cn);
  cb.checked = false;
  cb.indeterminate = false;
  syncClassCheckboxPartialClass(cb);
  pruneMethodSelections();
  syncActiveMethodClassToSelection();
  syncMethodCheckboxesFromState();
  updateClassRowActiveHighlight();
  renderMethodClassPicker();
  refreshSelectionTree();
  syncAllClassCheckboxVisuals();
  updateMethodBulkButtons();
  scheduleReloadMethods();
  schedulePersistRunnerSelection();
}

function selectAllMethodsForActiveClass() {
  const cn = getActiveClassName();
  const val = classOptionValueForName(cn);
  if (!cn || !val) return;
  selectedClassOptionValues.add(val);
  methodSelectionsByClass.delete(cn);
  syncMethodCheckboxesFromState();
  const rowCb = getEls().classTbody?.querySelector(
    `input.apex-tests-class-cb[value="${CSS.escape(val)}"]`
  );
  if (rowCb) syncClassCheckboxVisual(rowCb, cn);
  refreshSelectionTree();
  updateClassRowActiveHighlight();
  updateMethodBulkButtons();
  schedulePersistRunnerSelection();
}

function selectWholeClassAndLoadMethods(classValue) {
  const className = classNameFromOptionValue(classValue);
  if (!className) return;
  activeClassForMethods = classValue;
  selectedClassOptionValues.add(classValue);
  methodSelectionsByClass.delete(className);
  const rowCb = getEls().classTbody?.querySelector(
    `input.apex-tests-class-cb[value="${CSS.escape(classValue)}"]`
  );
  if (rowCb) syncClassCheckboxVisual(rowCb, className);
  updateClassRowActiveHighlight();
  renderMethodClassPicker();
  refreshSelectionTree();
  syncAllClassCheckboxVisuals();
  updateMethodBulkButtons();
  schedulePersistRunnerSelection();
}

function unselectAllMethodsForActiveClass() {
  const cn = getActiveClassName();
  const val = classOptionValueForName(cn);
  if (!cn || !val) return;
  selectedClassOptionValues.add(val);
  methodSelectionsByClass.set(cn, new Set());
  syncMethodCheckboxesFromState();
  const rowCb = getEls().classTbody?.querySelector(
    `input.apex-tests-class-cb[value="${CSS.escape(val)}"]`
  );
  if (rowCb) syncClassCheckboxVisual(rowCb, cn);
  updateClassRowActiveHighlight();
  renderMethodClassPicker();
  refreshSelectionTree();
  syncAllClassCheckboxVisuals();
  updateMethodBulkButtons();
  schedulePersistRunnerSelection();
}

function updateMethodBulkButtons() {
  const { selectAllMethodsToggle, runBtn, filter } = getEls();
  const stats = getActiveClassSelectionStats();
  const controlsOn = !filter?.disabled;
  if (selectAllMethodsToggle) {
    selectAllMethodsToggle.disabled = !controlsOn || !stats.total;
    selectAllMethodsToggle.checked = stats.allSelected;
    selectAllMethodsToggle.indeterminate = stats.anySelected && !stats.allSelected;
  }
  if (runBtn) runBtn.disabled = !controlsOn || getClassesWithoutSelectedTests().length > 0;
}

function summarizeProfileRunBody(runBody) {
  if (!runBody || typeof runBody !== 'object') return t('apexTests.profilesSummaryAllLocal');
  const tl = String(/** @type {{ testLevel?: unknown }} */ (runBody).testLevel || '');
  if (tl === 'RunLocalTests') return t('apexTests.profilesSummaryAllLocal');
  const tests = Array.isArray(/** @type {{ tests?: unknown[] }} */ (runBody).tests)
    ? /** @type {{ tests: unknown[] }} */ (runBody).tests
    : [];
  let methods = 0;
  for (const row of tests) {
    const tm = row && typeof row === 'object' ? /** @type {{ testMethods?: unknown[] }} */ (row).testMethods : null;
    if (Array.isArray(tm)) methods += tm.length;
  }
  return t('apexTests.profilesSummary', { classes: String(tests.length), methods: String(methods) });
}

async function renderProfilesModalList() {
  const { profilesModalBody } = getEls();
  if (!profilesModalBody) return;
  const profiles = await loadApexTestRunProfiles();
  profilesModalBody.replaceChildren();
  if (!profiles.length) {
    const empty = document.createElement('p');
    empty.className = 'apex-tests-profiles-empty';
    empty.textContent = t('apexTests.profilesModalEmpty');
    profilesModalBody.appendChild(empty);
    return;
  }
  const list = document.createElement('ul');
  list.className = 'apex-tests-profiles-list';
  for (const p of profiles) {
    const li = document.createElement('li');
    li.className = 'apex-tests-profiles-item';
    const meta = document.createElement('div');
    meta.className = 'apex-tests-profiles-item-meta';
    const nameEl = document.createElement('span');
    nameEl.className = 'apex-tests-profiles-item-name';
    nameEl.textContent = p.name || p.id;
    const sumEl = document.createElement('span');
    sumEl.className = 'apex-tests-profiles-item-summary';
    sumEl.textContent = summarizeProfileRunBody(p.runBody);
    meta.appendChild(nameEl);
    meta.appendChild(sumEl);
    const actions = document.createElement('div');
    actions.className = 'apex-tests-profiles-item-actions';
    const btnRun = document.createElement('button');
    btnRun.type = 'button';
    btnRun.className = 'apex-tests-toolbar-btn';
    btnRun.textContent = t('apexTests.runProfileRun');
    btnRun.addEventListener('click', async () => {
      closeApexTestsProfilesModal();
      await runApexTestsWithBody(p.runBody);
    });
    const btnDel = document.createElement('button');
    btnDel.type = 'button';
    btnDel.className = 'apex-tests-toolbar-btn apex-tests-profiles-delete-btn';
    btnDel.textContent = t('apexTests.profilesDelete');
    btnDel.addEventListener('click', async () => {
      const label = p.name || p.id;
      if (!await confirmSfocToolAction(
        t('apexTests.profilesDeleteConfirm', { name: label }),
        t('modal.action.deleteProfile')
      )) return;
      const all = await loadApexTestRunProfiles();
      const next = all.filter((x) => (x.id || x.name) !== (p.id || p.name));
      await saveApexTestRunProfiles(next);
      showToast(t('apexTests.profilesDeleted'), 'info');
      void renderProfilesModalList();
    });
    actions.appendChild(btnRun);
    actions.appendChild(btnDel);
    li.appendChild(meta);
    li.appendChild(actions);
    list.appendChild(li);
  }
  profilesModalBody.appendChild(list);
}

function closeApexTestsProfilesModal() {
  const modal = document.getElementById('apexTestsProfilesModal');
  if (!modal) return;
  unmountSfocOverlay(modal);
}

function openApexTestsProfilesModal() {
  const modal = document.getElementById('apexTestsProfilesModal');
  if (!modal) return;
  mountSfocOverlay(modal, {
    initialFocus: document.getElementById('apexTestsProfileName'),
    onEscape: closeApexTestsProfilesModal
  });
  void renderProfilesModalList();
}

let profilesModalInitialized = false;

function initApexTestsProfilesModal() {
  if (profilesModalInitialized) return;
  profilesModalInitialized = true;
  const modal = document.getElementById('apexTestsProfilesModal');
  if (!modal) return;
  modal.querySelector('[data-apex-profiles-close]')?.addEventListener('click', closeApexTestsProfilesModal);
  document.getElementById('apexTestsProfilesModalClose')?.addEventListener('click', closeApexTestsProfilesModal);
}

let runnerSettingsModalInitialized = false;
/** @type {string | null} */
let runnerSettingsPatternsSnapshot = null;

function closeApexTestsRunnerSettingsModal() {
  const modal = document.getElementById('apexTestsRunnerSettingsModal');
  if (!modal) return;
  unmountSfocOverlay(modal);
}

async function openApexTestsRunnerSettingsModal() {
  const modal = document.getElementById('apexTestsRunnerSettingsModal');
  if (!modal) return;
  const patternsInp = document.getElementById('apexTestsRunnerSettingsClassPatterns');
  const skipCb = document.getElementById('apexTestsRunnerSettingsSkipCoverage');
  const statusEl = document.getElementById('apexTestsRunnerSettingsStatus');
  if (statusEl) statusEl.textContent = '';
  const cfg = await loadExtensionSettings();
  runnerSettingsPatternsSnapshot = String(cfg.apexTestsClassNameLikePatterns ?? '');
  if (patternsInp) patternsInp.value = runnerSettingsPatternsSnapshot;
  if (skipCb) skipCb.checked = cfg.apexTestsSkipCodeCoverage === true;
  mountSfocOverlay(modal, {
    initialFocus: patternsInp,
    onEscape: closeApexTestsRunnerSettingsModal
  });
}

async function saveApexTestsRunnerSettings() {
  const patternsInp = document.getElementById('apexTestsRunnerSettingsClassPatterns');
  const skipCb = document.getElementById('apexTestsRunnerSettingsSkipCoverage');
  const statusEl = document.getElementById('apexTestsRunnerSettingsStatus');
  const prevPatterns = runnerSettingsPatternsSnapshot;
  const cfg = await saveExtensionSettings({
    apexTestsClassNameLikePatterns: patternsInp?.value ?? '',
    apexTestsSkipCodeCoverage: !!skipCb?.checked
  });
  runnerSettingsPatternsSnapshot = String(cfg.apexTestsClassNameLikePatterns ?? '');
  if (patternsInp) patternsInp.value = runnerSettingsPatternsSnapshot;
  if (skipCb) skipCb.checked = cfg.apexTestsSkipCodeCoverage === true;
  if (statusEl) {
    statusEl.textContent = t('apexTests.runnerSettingsSaved');
    statusEl.style.color = '#94a3b8';
  }
  if (
    prevPatterns !== runnerSettingsPatternsSnapshot &&
    isApexTestsRunnerVisible() &&
    state.leftOrgId
  ) {
    await loadApexClasses();
  }
}

function initApexTestsRunnerSettingsModal() {
  if (runnerSettingsModalInitialized) return;
  runnerSettingsModalInitialized = true;
  const modal = document.getElementById('apexTestsRunnerSettingsModal');
  if (!modal) return;
  modal
    .querySelector('[data-apex-runner-settings-close]')
    ?.addEventListener('click', closeApexTestsRunnerSettingsModal);
  document
    .getElementById('apexTestsRunnerSettingsModalClose')
    ?.addEventListener('click', closeApexTestsRunnerSettingsModal);
  document
    .getElementById('apexTestsRunnerSettingsSaveBtn')
    ?.addEventListener('click', () => void saveApexTestsRunnerSettings());
}

function renderMethodClassPicker() {
  const { methodClassPicker, methodClassSelect, methodFilter } = getEls();
  if (!methodClassPicker || !methodClassSelect) return;
  syncActiveMethodClassToSelection();
  const names = getSelectedClassNamesOrdered();
  const activeName = getActiveClassName();
  names.sort((a, b) => a.localeCompare(b));
  const controlsOn = !getEls().filter?.disabled;
  if (methodFilter) methodFilter.disabled = !activeName || !controlsOn;
  methodClassSelect.replaceChildren();
  if (!activeName) {
    methodClassPicker.classList.add('hidden');
    return;
  }
  methodClassPicker.classList.remove('hidden');
  for (const cn of names) {
    const c = apexClassesCache.find((x) => x.name === cn);
    const val = c ? classOptionValue(c) : `${CLASS_OPT_NAME_PREFIX}${cn}`;
    const option = document.createElement('option');
    option.value = val;
    option.textContent = cn;
    option.selected = val === activeClassForMethods;
    methodClassSelect.appendChild(option);
  }
  methodClassSelect.disabled = !controlsOn || names.length < 2;
}

function showClassLoading(show) {
  const el = getEls().classLoading;
  if (el) el.classList.toggle('hidden', !show);
}

function showMethodLoading(show) {
  const el = getEls().methodLoading;
  if (el) el.classList.toggle('hidden', !show);
}

/** Quita selección de métodos de clases que ya no están marcadas. */
function pruneMethodSelections() {
  const names = new Set(getSelectedClassNamesOrdered());
  for (const k of [...methodSelectionsByClass.keys()]) {
    if (!names.has(k)) methodSelectionsByClass.delete(k);
  }
}

function getSelectedClassNamesOrdered() {
  const names = new Set();
  for (const v of selectedClassOptionValues) {
    const n = classNameFromOptionValue(v);
    if (n) names.add(n);
  }
  for (const cn of methodSelectionsByClass.keys()) {
    const set = methodSelectionsByClass.get(cn);
    if (set?.size) names.add(cn);
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

/** Clases que el usuario ha mantenido seleccionadas pero sin métodos marcados. */
function getClassesWithoutSelectedTests() {
  return getSelectedClassNamesOrdered().filter((className) => {
    const methods = methodSelectionsByClass.get(className);
    return methodSelectionsByClass.has(className) && (!methods || methods.size === 0);
  });
}

function syncClassCheckboxPartialClass(cb) {
  cb.classList.toggle('apex-tests-cb--partial', !!cb.indeterminate);
}

function syncClassCheckboxVisual(cb, className) {
  if (!cb) return;
  const cn = className || classNameFromOptionValue(cb.value);
  const valInSet = selectedClassOptionValues.has(cb.value);
  const methodSet = methodSelectionsByClass.get(cn);

  cb.indeterminate = false;

  if (!valInSet && (!methodSet || methodSet.size === 0)) {
    cb.checked = false;
    syncClassCheckboxPartialClass(cb);
    return;
  }

  if (valInSet && !methodSelectionsByClass.has(cn)) {
    cb.checked = true;
    syncClassCheckboxPartialClass(cb);
    return;
  }

  const allMethods = methodsByClassCache.get(cn);
  if (allMethods && allMethods.length > 0 && methodSet) {
    const allSelected =
      allMethods.length === methodSet.size && allMethods.every((m) => methodSet.has(m));
    if (allSelected) {
      cb.checked = true;
      syncClassCheckboxPartialClass(cb);
      return;
    }
    if (methodSet.size > 0) {
      cb.checked = false;
      cb.indeterminate = true;
      syncClassCheckboxPartialClass(cb);
      return;
    }
  }

  if (methodSet && methodSet.size > 0) {
    cb.checked = false;
    cb.indeterminate = true;
    syncClassCheckboxPartialClass(cb);
    return;
  }

  cb.checked = valInSet;
  syncClassCheckboxPartialClass(cb);
}

function syncAllClassCheckboxVisuals() {
  const { classTbody } = getEls();
  if (!classTbody) return;
  classTbody.querySelectorAll('input.apex-tests-class-cb').forEach((cb) => {
    syncClassCheckboxVisual(cb);
  });
}

function syncMethodCheckboxToMap(cb) {
  try {
    const [cn, mn] = JSON.parse(cb.value);
    if (!cn || !mn) return;
    const val = classOptionValueForName(cn);
    const knownMethods = methodsByClassCache.get(cn) || [];
    const existing = methodSelectionsByClass.get(cn);
    const wholeClass = !!(val && selectedClassOptionValues.has(val) && !methodSelectionsByClass.has(cn));
    const next = updateApexMethodSelection({
      knownMethods,
      selectedMethods: [...(existing || [])],
      wholeClass,
      methodName: mn,
      checked: cb.checked
    });
    if (next.selectedClass) {
      ensureClassSelectedByName(cn);
    } else {
      if (val) selectedClassOptionValues.delete(val);
    }
    if (next.selectedMethods !== null) {
      methodSelectionsByClass.set(cn, new Set(next.selectedMethods));
    } else {
      methodSelectionsByClass.delete(cn);
    }
    if (val) {
      const rowCb = getEls().classTbody?.querySelector(
        `input.apex-tests-class-cb[value="${CSS.escape(val)}"]`
      );
      if (rowCb) syncClassCheckboxVisual(rowCb, cn);
    }
    syncMethodCheckboxesFromState();
    schedulePersistRunnerSelection();
  } catch {
    /* ignore */
  }
  updateMethodBulkButtons();
}

function renderMethodRows(className) {
  const { methodTbody, classTbody, methodFilter } = getEls();
  if (!methodTbody) return;
  methodTbody.replaceChildren();
  if (!className) {
    const hintRow = document.createElement('tr');
    hintRow.className = 'apex-tests-method-empty-row';
    const hintCell = document.createElement('td');
    hintCell.colSpan = 2;
    hintCell.className = 'apex-tests-empty-cell';
    hintCell.textContent = t('apexTests.methodsPickClass');
    hintRow.appendChild(hintCell);
    methodTbody.appendChild(hintRow);
    return;
  }
  const allMethods = methodsByClassCache.get(className) || [];
  const q = String(methodFilter?.value || '').trim().toLowerCase();
  const methods = q
    ? allMethods.filter((methodName) => methodName.toLowerCase().includes(q))
    : allMethods;
  if (!allMethods.length || !methods.length) {
    const tr = document.createElement('tr');
    tr.className = 'apex-tests-method-empty-row';
    const td = document.createElement('td');
    td.colSpan = 2;
    td.className = 'apex-tests-empty-cell';
    td.textContent = allMethods.length ? t('apexTests.noMatchingMethods') : t('apexTests.noMethodsUseFallback');
    tr.appendChild(td);
    methodTbody.appendChild(tr);
    return;
  }
  const firstClassCb = classTbody?.querySelector('input.apex-tests-class-cb');
  const disabled = !!(firstClassCb && firstClassCb.disabled);
  for (const methodName of methods) {
    const tr = document.createElement('tr');
    const tdCb = document.createElement('td');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.className = 'apex-tests-method-cb';
    cb.value = JSON.stringify([className, methodName]);
    cb.disabled = disabled;
    tdCb.appendChild(cb);
    const tdName = document.createElement('td');
    tdName.className = 'apex-tests-td-name apex-tests-source-target';
    tdName.textContent = methodName;
    tdName.dataset.apexSourceClass = className;
    tdName.dataset.apexSourceMethod = methodName;
    tdName.title = t('apexTests.methodOpenCtrlClickHint');
    tr.append(tdCb, tdName);
    methodTbody.appendChild(tr);
  }
  syncMethodCheckboxesFromState();
}

function removeClassFromRunnerSelection(className) {
  const val = classOptionValueForName(className);
  if (val) selectedClassOptionValues.delete(val);
  methodSelectionsByClass.delete(className);
  const activeChanged = syncActiveMethodClassToSelection();
  syncAllClassCheckboxVisuals();
  syncMethodCheckboxesFromState();
  updateClassRowActiveHighlight();
  renderMethodClassPicker();
  refreshSelectionTree();
  updateMethodBulkButtons();
  if (activeChanged) scheduleReloadMethods();
  schedulePersistRunnerSelection();
}

function removeMethodFromRunnerSelection(className, methodName) {
  const methods = methodSelectionsByClass.get(className);
  if (!methods) return;
  methods.delete(methodName);
  const activeChanged = syncActiveMethodClassToSelection();
  syncAllClassCheckboxVisuals();
  syncMethodCheckboxesFromState();
  updateClassRowActiveHighlight();
  renderMethodClassPicker();
  refreshSelectionTree();
  updateMethodBulkButtons();
  if (activeChanged) scheduleReloadMethods();
  schedulePersistRunnerSelection();
}

function refreshSelectionTree() {
  const { selectionTree, clearSelectionBtn, runBtn } = getEls();
  if (!selectionTree) return;
  selectionTree.setAttribute('aria-label', t('apexTests.treeAria'));
  selectionTree.innerHTML = '';
  const classNames = getSelectedClassNamesOrdered();
  if (clearSelectionBtn) clearSelectionBtn.disabled = classNames.length === 0;
  if (runBtn) {
    runBtn.textContent = classNames.length
      ? t('apexTests.runSelectionButton', { count: String(classNames.length) })
      : t('apexTests.runAllLocalButton');
  }
  if (!classNames.length) {
    const empty = document.createElement('div');
    empty.className = 'apex-tests-tree-empty';
    const title = document.createElement('p');
    title.className = 'apex-tests-tree-empty-title';
    title.textContent = t('apexTests.treeEmpty');
    const hint = document.createElement('p');
    hint.className = 'apex-tests-tree-empty-hint';
    hint.textContent = t('apexTests.treeEmptyHint');
    empty.append(title, hint);
    selectionTree.appendChild(empty);
    return;
  }
  const ul = document.createElement('ul');
  ul.className = 'apex-tests-tree-root';
  for (const cn of classNames) {
    const li = document.createElement('li');
    li.className = 'apex-tests-tree-item';
    li.setAttribute('role', 'treeitem');
    const head = document.createElement('div');
    head.className = 'apex-tests-tree-class-row';
    const classTarget = document.createElement('span');
    classTarget.className = 'apex-tests-tree-class apex-tests-source-target';
    classTarget.textContent = cn;
    classTarget.dataset.apexSourceClass = cn;
    classTarget.title = t('apexTests.classOpenCtrlClickHint');
    const removeClass = document.createElement('button');
    removeClass.type = 'button';
    removeClass.className = 'apex-tests-selection-remove';
    removeClass.textContent = '×';
    removeClass.title = t('apexTests.removeClassSelection', { name: cn });
    removeClass.setAttribute('aria-label', removeClass.title);
    removeClass.addEventListener('click', () => removeClassFromRunnerSelection(cn));
    head.append(classTarget, removeClass);
    li.appendChild(head);
    const set = methodSelectionsByClass.get(cn);
    const methods = set && set.size > 0 ? [...set].sort((a, b) => a.localeCompare(b)) : [];
    if (methods.length) {
      const sub = document.createElement('ul');
      sub.className = 'apex-tests-tree-methods';
      for (const m of methods) {
        const liM = document.createElement('li');
        liM.className = 'apex-tests-tree-method';
        liM.setAttribute('role', 'treeitem');
        const methodTarget = document.createElement('span');
        methodTarget.className = 'apex-tests-source-target';
        methodTarget.textContent = m;
        methodTarget.dataset.apexSourceClass = cn;
        methodTarget.dataset.apexSourceMethod = m;
        methodTarget.title = t('apexTests.methodOpenCtrlClickHint');
        const removeMethod = document.createElement('button');
        removeMethod.type = 'button';
        removeMethod.className = 'apex-tests-selection-remove apex-tests-selection-remove--method';
        removeMethod.textContent = '×';
        removeMethod.title = t('apexTests.removeMethodSelection', { name: m });
        removeMethod.setAttribute('aria-label', removeMethod.title);
        removeMethod.addEventListener('click', () => removeMethodFromRunnerSelection(cn, m));
        liM.append(methodTarget, removeMethod);
        sub.appendChild(liM);
      }
      li.appendChild(sub);
    } else if (!methodSelectionsByClass.has(cn)) {
      const whole = document.createElement('div');
      whole.className = 'apex-tests-tree-whole';
      whole.textContent = t('apexTests.treeAllMethodsInClass');
      li.appendChild(whole);
    } else {
      const empty = document.createElement('div');
      empty.className = 'apex-tests-tree-whole';
      empty.textContent = t('apexTests.treeNoMethodsSelected');
      li.appendChild(empty);
    }
    ul.appendChild(li);
  }
  selectionTree.appendChild(ul);
}

function getCheckedClassValues() {
  return [...selectedClassOptionValues];
}

function updateClassRowActiveHighlight() {
  const { classTbody } = getEls();
  if (!classTbody) return;
  classTbody.querySelectorAll('tr').forEach((tr) => {
    const cb = tr.querySelector('input.apex-tests-class-cb');
    tr.classList.toggle(
      'apex-tests-class-row-active',
      !!(cb && cb.value === activeClassForMethods)
    );
  });
}

function setControlsEnabled(enabled) {
  const {
    filter, methodFilter, tablesWrap, runBtn, clearSelectionBtn, selectAllMethodsToggle
  } =
    getEls();
  if (filter) filter.disabled = !enabled;
  if (methodFilter) methodFilter.disabled = !enabled || !getActiveClassName();
  if (tablesWrap) {
    tablesWrap.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      cb.disabled = !enabled;
    });
  }
  if (runBtn) runBtn.disabled = !enabled;
  if (clearSelectionBtn) clearSelectionBtn.disabled = !enabled;
  if (!enabled) {
    if (selectAllMethodsToggle) selectAllMethodsToggle.disabled = true;
  } else {
    updateMethodBulkButtons();
  }
}

function clearMethodTable() {
  const { methodTbody } = getEls();
  if (methodTbody) methodTbody.innerHTML = '';
}

function resetApexTestsUi() {
  apexClassesCache = [];
  clearRunnerSelection();
  const { filter, methodFilter, classTbody, runStatus } = getEls();
  if (filter) filter.value = '';
  if (methodFilter) methodFilter.value = '';
  if (classTbody) classTbody.innerHTML = '';
  clearMethodTable();
  if (runStatus) runStatus.textContent = '';
  showClassLoading(false);
  showMethodLoading(false);
  renderMethodClassPicker();
  refreshSelectionTree();
  scheduleApexTestsFitScale();
}

function applyClassFilter() {
  const { classTbody, filter } = getEls();
  if (!classTbody) return;
  const q = (filter?.value || '').trim().toLowerCase();
  classTbody.innerHTML = '';
  for (const c of apexClassesCache) {
    if (q && !String(c.name).toLowerCase().includes(q)) continue;
    const val = classOptionValue(c);
    const tr = document.createElement('tr');
    const tdCb = document.createElement('td');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.className = 'apex-tests-class-cb';
    cb.value = val;
    syncClassCheckboxVisual(cb, c.name);
    tdCb.appendChild(cb);
    const tdName = document.createElement('td');
    tdName.className = 'apex-tests-td-name apex-tests-source-target';
    tdName.textContent = c.name;
    tdName.dataset.apexSourceClass = c.name;
    tdName.title = t('apexTests.classOpenCtrlClickHint');
    tr.appendChild(tdCb);
    tr.appendChild(tdName);
    classTbody.appendChild(tr);
  }
  updateClassRowActiveHighlight();
  renderMethodClassPicker();
  refreshSelectionTree();
  syncAllClassCheckboxVisuals();
  updateMethodBulkButtons();
  scheduleApexTestsFitScale();
}

function scheduleReloadMethods() {
  if (debounceMethodsTimer) clearTimeout(debounceMethodsTimer);
  debounceMethodsTimer = window.setTimeout(() => {
    debounceMethodsTimer = 0;
    void reloadMethodsForSelection();
  }, 350);
}

async function reloadMethodsForSelection() {
  const { methodTbody, runStatus } = getEls();
  if (!methodTbody) return;
  const token = ++methodsLoadToken;
  const checked = getCheckedClassValues();
  if (!activeClassForMethods && checked.length) activeClassForMethods = checked[0];
  if (!activeClassForMethods) {
    showMethodLoading(false);
    renderMethodRows('');
    renderMethodClassPicker();
    if (runStatus) runStatus.textContent = '';
    updateClassRowActiveHighlight();
    refreshSelectionTree();
    updateMethodBulkButtons();
    scheduleApexTestsFitScale();
    return;
  }
  renderMethodClassPicker();
  const activeAtSend = activeClassForMethods;
  const singleIds = [activeAtSend];
  pruneMethodSelections();
  showMethodLoading(true);
  clearMethodTable();
  if (runStatus) runStatus.textContent = t('apexTests.loadingMethods');
  let res;
  try {
    res = await bg({ type: 'apexTests:listTestMethods', orgId: state.leftOrgId, classIds: singleIds });
  } finally {
    if (token === methodsLoadToken) showMethodLoading(false);
  }
  if (token !== methodsLoadToken) return;
  if (activeClassForMethods !== activeAtSend) {
    scheduleReloadMethods();
    return;
  }
  if (!res.ok) {
    const msg =
      res.reason === 'NO_SID'
        ? t('toast.noSession')
        : sanitizeUiError(res.error) || t('apexTests.loadMethodsError');
    void logApexTestFailureUsage(state.leftOrgId, 'load_methods', {
      reason: res.reason || '',
      error: msg
    });
    if (runStatus) runStatus.textContent = msg;
    showToast(msg, 'warn');
    refreshSelectionTree();
    updateMethodBulkButtons();
    scheduleApexTestsFitScale();
    return;
  }
  if (!res.byClass || res.byClass.length === 0) {
    const className = classNameFromOptionValue(activeAtSend);
    if (className) methodsByClassCache.set(className, []);
    renderMethodRows(className);
    if (runStatus) runStatus.textContent = t('apexTests.noMethodsUseFallback');
    updateMethodBulkButtons();
    scheduleApexTestsFitScale();
    return;
  }
  for (const entry of res.byClass) {
    methodsByClassCache.set(entry.name, [...(entry.methods || [])]);
  }
  const activeName = classNameFromOptionValue(activeAtSend);
  renderMethodRows(activeName);
  const activeEntry = res.byClass.find((entry) => entry.name === activeName) || res.byClass[0];
  if (runStatus) {
    runStatus.textContent = activeEntry?.methods?.length
        ? ''
        : t('apexTests.noMethodsUseFallback');
  }
  updateClassRowActiveHighlight();
  renderMethodClassPicker();
  refreshSelectionTree();
  syncAllClassCheckboxVisuals();
  updateMethodBulkButtons();
  scheduleApexTestsFitScale();
}

async function loadApexClasses() {
  const { status, runBtn, classTbody } = getEls();
  if (!state.leftOrgId) return;
  if (apexTestsPanelOrgId !== state.leftOrgId) {
    selectedClassOptionValues.clear();
    methodSelectionsByClass.clear();
    methodsByClassCache.clear();
    activeClassForMethods = null;
    apexTestsPanelOrgId = state.leftOrgId;
    await restoreRunnerSelectionForOrg(state.leftOrgId);
  }
  if (runBtn) runBtn.disabled = true;
  const cToken = ++classesLoadToken;
  showClassLoading(true);
  if (status) status.textContent = t('apexTests.loadingClasses');
  let res;
  try {
    res = await bg({ type: 'apexTests:listClasses', orgId: state.leftOrgId });
  } finally {
    if (cToken === classesLoadToken) showClassLoading(false);
  }
  if (cToken !== classesLoadToken) return;
  if (runBtn) runBtn.disabled = false;
  if (!res.ok) {
    apexClassesCache = [];
    selectedClassOptionValues.clear();
    methodSelectionsByClass.clear();
    activeClassForMethods = null;
    if (classTbody) classTbody.innerHTML = '';
    clearMethodTable();
    const detail = [res.error, res.reason === 'UNKNOWN_MESSAGE' ? null : res.reason].filter(Boolean).join(' — ');
    const msg =
      res.reason === 'NO_SID'
        ? t('toast.noSession')
        : detail || t('apexTests.loadClassesError');
    void logApexTestFailureUsage(state.leftOrgId, 'load_classes', {
      reason: res.reason || '',
      error: msg
    });
    if (status) {
      status.textContent =
        res.reason === 'NO_SID' ? msg : `${msg} ${t('apexTests.swNetworkHint')}`;
    }
    showToast(msg, 'error');
    refreshSelectionTree();
    scheduleApexTestsFitScale();
    return;
  }
  apexClassesCache = res.classes || [];
  syncClassCheckboxesFromSelectionState();
  const validVals = new Set(apexClassesCache.map((c) => classOptionValue(c)));
  let prunedSelection = false;
  for (const v of [...selectedClassOptionValues]) {
    if (!validVals.has(v)) {
      selectedClassOptionValues.delete(v);
      prunedSelection = true;
    }
  }
  for (const cn of [...methodSelectionsByClass.keys()]) {
    const val = classOptionValueForName(cn);
    if (val && validVals.has(val)) selectedClassOptionValues.add(val);
  }
  const prevActive = activeClassForMethods;
  if (activeClassForMethods && !validVals.has(activeClassForMethods)) {
    activeClassForMethods = getCheckedClassValues()[0] ?? null;
  }
  if (!activeClassForMethods && getCheckedClassValues().length) {
    activeClassForMethods = getCheckedClassValues()[0];
  }
  pruneMethodSelections();
  applyClassFilter();
  if (activeClassForMethods) {
    scheduleReloadMethods();
  } else if (prunedSelection || prevActive !== activeClassForMethods) {
    scheduleReloadMethods();
  } else {
    renderMethodRows('');
    renderMethodClassPicker();
    updateMethodBulkButtons();
  }
  syncRunnerOrgStatus();
  scheduleApexTestsFitScale();
}

function buildRunBody() {
  const skipCodeCoverage = getApexTestsSkipCodeCoverage();
  const { classTbody } = getEls();
  if (!classTbody) return { testLevel: 'RunLocalTests', skipCodeCoverage };

  const classNames = getSelectedClassNamesOrdered();
  if (!classNames.length) return { testLevel: 'RunLocalTests', skipCodeCoverage };

  /** Mismo cuerpo que Developer Console (HAR): classId + testMethods, skipCodeCoverage. */
  const tests = [];
  for (const cn of classNames) {
    const c = apexClassesCache.find((x) => x.name === cn);
    const set = methodSelectionsByClass.get(cn);
    const methods =
      set && set.size > 0 ? [...set].sort((a, b) => a.localeCompare(b)) : null;
    // Una entrada vacía representa una clase seleccionada sin tests; no debe
    // degradarse a una ejecución de la clase completa.
    if (methodSelectionsByClass.has(cn) && !methods?.length) continue;
    if (c?.id) {
      /** `className` es solo para UI / hub; la API usa `classId` (se elimina en background). */
      if (methods?.length) tests.push({ classId: c.id, className: cn, testMethods: methods });
      else tests.push({ classId: c.id, className: cn });
    } else if (methods?.length) {
      tests.push({ className: cn, testMethods: methods });
    } else {
      tests.push({ className: cn });
    }
  }
  return { tests, testLevel: 'RunSpecifiedTests', skipCodeCoverage };
}

async function rememberQueuedApexRun(orgId, jobId, runBody, traceFlagId) {
  const org = state.orgsList.find((o) => String(o.id) === String(orgId));
  let envLabel = '';
  try {
    const extras = await chrome.storage.sync.get(['orgAliases', 'orgGroups']);
    envLabel = org
      ? buildOrgPicklistLabel(org, {
          aliases: extras.orgAliases || {},
          groups: extras.orgGroups || {}
        })
      : '';
  } catch {
    envLabel = org ? org.displayName || org.label || '' : '';
  }
  await rememberApexTestRunJob(orgId, jobId, envLabel, runBody, traceFlagId);
}

async function runApexTestsWithBody(body, options = {}) {
  if (guardToolAction('apex_test_run')) return { ok: false, reason: 'FEATURE_DISABLED' };
  if (!state.leftOrgId) return { ok: false, reason: 'NO_ORG' };
  const targetOrgId = state.leftOrgId;
  const autoApproved = typeof options.canSkipConfirmation === 'function' &&
    await options.canSkipConfirmation([targetOrgId]) &&
    isSandboxAutoActionAllowed({ orgIds: [targetOrgId], org: state.orgsList.find((item) => item.id === targetOrgId), allowed: true });
  const confirmAction = typeof options.confirmAction === 'function' ? options.confirmAction : confirmSfocOrgAction;
  if (!autoApproved && !await confirmAction({
    orgId: targetOrgId,
    description: body.testLevel === 'RunLocalTests'
      ? t('apexTests.confirmRunAllLocal')
      : t('modal.confirmApexTests'),
    confirmLabel: t('modal.action.runTests'),
    risk: 'write',
    variant: 'standard',
    ...(typeof options.confirmAction === 'function' ? {
      preview: (body.tests || []).map((item) => `${item.className || item.classId}${item.testMethods?.length ? `: ${item.testMethods.join(', ')}` : ''}`).join('\n')
    } : {})
  })) return typeof options.confirmAction === 'function' ? { ok: false, reason: 'USER_CANCELLED' } : undefined;
  if (typeof options.canProceed === 'function' && !(await options.canProceed([targetOrgId]))) {
    return { ok: false, reason: 'PERMISSION_CHANGED' };
  }
  const selectionUnchanged = options.selectionUnchanged || (() => true);
  if (state.leftOrgId !== targetOrgId || !selectionUnchanged()) return { ok: false, reason: 'CONTEXT_CHANGED' };
  if (autoApproved && (!(await options.canSkipConfirmation([targetOrgId])) || state.leftOrgId !== targetOrgId ||
      !selectionUnchanged() || !isSandboxAutoActionAllowed({ orgIds: [targetOrgId], org: state.orgsList.find((item) => item.id === targetOrgId), allowed: true }))) return { ok: false, reason: 'PERMISSION_CHANGED' };
  const { runBtn, runStatus } = getEls();
  if (runBtn) runBtn.disabled = true;
  if (runStatus) runStatus.textContent = t('apexTests.running');
  const res = await bg({ type: 'apexTests:run', orgId: targetOrgId, runBody: body });
  if (runBtn) runBtn.disabled = false;
  if (!res.ok) {
    const msg =
      res.reason === 'NO_SID'
        ? t('toast.noSession')
        : sanitizeUiError(res.error) || t('apexTests.runError');
    void logApexTestFailureUsage(targetOrgId, 'run', {
      reason: res.reason || '',
      error: msg
    });
    if (runStatus) runStatus.textContent = msg;
    showToast(msg, 'error');
    scheduleApexTestsFitScale();
    return { ok: false, reason: res.reason || 'SALESFORCE_REQUEST_FAILED', detail: msg };
  }
  const id = extractApexTestRunJobId(res.result);
  void logApexTestRunUsage(targetOrgId, body, getSelectedClassNamesOrdered());
  if (id) {
    await rememberQueuedApexRun(targetOrgId, id, body, res.traceFlagId);
  }
  if (runStatus) {
    runStatus.textContent = id ? t('apexTests.runStarted', { id }) : t('apexTests.runOk');
  }
  if (id) {
    showToast(t('apexTests.runStarted', { id }), 'info');
  } else {
    showToast(t('apexTests.runOkNoId'), 'warn');
  }
  scheduleApexTestsFitScale();
  // La ejecución consume este borrador. La siguiente apertura empieza limpia
  // y no puede repetir por accidente una selección antigua.
  if (options.consumeSelection !== false) {
    clearRunnerSelection();
    resetApexTestsShellToHub();
  }
  syncApexTestsHubStatus();
  return { ok: true, status: 'queued', jobId: id || null };
}

async function runApexTests() {
  if (!state.leftOrgId) return;
  if (getClassesWithoutSelectedTests().length) {
    const msg = t('apexTests.selectionNoMethodsToRun');
    const { runStatus } = getEls();
    if (runStatus) runStatus.textContent = msg;
    showToast(msg, 'warn');
    return;
  }
  const body = buildRunBody();
  await runApexTestsWithBody(body);
}

async function resolveNamedApexTests(orgId, names) {
  const references = names.map((name) => {
    const [className, method] = name.split('.');
    return { className, method };
  });
  const exactNames = [...new Set(references.map(({ className }) => className))];
  const listed = await bg({ type: 'apexTests:listClasses', orgId, exactNames });
  if (!listed?.ok) return { ok: false, reason: listed?.reason || 'TEST_CLASS_LOOKUP_FAILED' };
  const requested = new Map();
  for (const { className, method } of references) {
    const matches = (listed.classes || []).filter(({ id, name }) => id && String(name).toLowerCase() === className);
    if (matches.length !== 1) return { ok: false, reason: matches.length ? 'TEST_CLASS_AMBIGUOUS' : 'TEST_CLASS_NOT_FOUND', detail: className };
    const { id, name } = matches[0];
    if (!requested.has(id)) requested.set(id, { classId: id, className: name, methods: new Set(), wholeClass: false });
    const entry = requested.get(id);
    if (method) entry.methods.add(method);
    else entry.wholeClass = true;
  }
  const testClasses = [...requested.values()];
  const methodIds = testClasses.filter(({ wholeClass }) => !wholeClass).map(({ classId }) => classId);
  const available = methodIds.length ? await bg({ type: 'apexTests:listTestMethods', orgId, classIds: methodIds }) : { ok: true, byClass: [] };
  if (!available?.ok) return { ok: false, reason: available?.reason || 'TEST_METHOD_LOOKUP_FAILED' };
  const tests = [];
  for (const { classId, className, methods, wholeClass } of testClasses) {
    const test = { classId, className };
    if (!wholeClass) {
      const actual = available.byClass?.find(({ id }) => id === classId)?.methods || [];
      test.testMethods = [...methods].map((method) => actual.find((value) => String(value).toLowerCase() === method));
      if (test.testMethods.some((method) => !method)) return { ok: false, reason: 'TEST_METHOD_NOT_FOUND', detail: className };
    }
    tests.push(test);
  }
  return { ok: true, body: { tests, testLevel: 'RunSpecifiedTests', skipCodeCoverage: getApexTestsSkipCodeCoverage() } };
}

/** Reuse the runner with exactly the selection or names requested in Logi. */
export async function runApexTestsForLogi(request, options) {
  const orgId = state.leftOrgId;
  if (!orgId || !await options.canProceed([orgId])) return { ok: false, reason: 'PERMISSION_OR_CONTEXT_CHANGED' };
  const selected = request.kind === 'selected';
  let body;
  if (selected) {
    if (apexTestsPanelOrgId !== orgId || !getSelectedClassNamesOrdered().length || getClassesWithoutSelectedTests().length) {
      return { ok: false, reason: 'NO_TESTS_SELECTED' };
    }
    body = buildRunBody();
    if (!body.tests?.length) return { ok: false, reason: 'NO_TESTS_SELECTED' };
  } else if (request.kind === 'allLocal') {
    body = { testLevel: 'RunLocalTests', skipCodeCoverage: getApexTestsSkipCodeCoverage() };
  } else if (request.kind === 'named') {
    const resolved = await resolveNamedApexTests(orgId, request.names);
    if (!resolved.ok) return resolved;
    body = resolved.body;
  } else {
    return { ok: false, reason: 'TEST_SCOPE_REQUIRED' };
  }
  if (state.leftOrgId !== orgId || !await options.canProceed([orgId])) return { ok: false, reason: 'PERMISSION_OR_CONTEXT_CHANGED' };
  const expected = JSON.stringify(body);
  const result = await runApexTestsWithBody(body, {
    ...options,
    consumeSelection: selected,
    selectionUnchanged: () => !selected || (apexTestsPanelOrgId === orgId && JSON.stringify(buildRunBody()) === expected)
  });
  if (!result?.jobId) return result || { ok: false, reason: 'NOT_STARTED' };
  return readApexTestResultForLogi(orgId, result.jobId, options.isCurrent);
}

export function getApexTestLogiTarget() {
  return { orgId: state.leftOrgId, body: apexTestsPanelOrgId === state.leftOrgId ? buildRunBody() : null };
}

export async function readApexTestResultForLogi(orgId, jobId, isCurrent = () => true) {
  const receipt = { ok: true, status: 'queued', jobKind: 'apexTests', orgId, jobId };
  for (let attempt = 0; attempt < 4 && isCurrent(); attempt += 1) {
    const response = await bg({ type: 'apexTests:pollRuns', orgId, jobIds: [jobId] });
    if (!response?.ok) return { ...receipt, reason: response?.reason || 'STATUS_UNAVAILABLE' };
    const run = response.runs?.[0];
    const job = run?.job;
    if (job && ['Completed', 'Failed', 'Aborted', 'Error'].includes(job.Status)) {
      const { failures } = await bg({ type: 'apexTests:getRunFailures', orgId, jobId });
      const passed = job.Status === 'Completed' && !Number(job.NumberOfErrors) &&
        !Number(run.outcomeCounts?.Fail) && !Number(run.outcomeCounts?.CompileFail);
      return {
        ...receipt, ok: passed,
        status: passed ? 'completed' : 'failed',
        salesforceStatus: job.Status,
        processed: job.JobItemsProcessed,
        total: job.TotalJobItems,
        errors: job.NumberOfErrors,
        outcomes: run.outcomeCounts,
        failures: failures?.slice(0, 15).map((row) => ({ class: row.ApexClass?.Name, method: row.MethodName, message: row.Message, stack: row.StackTrace }))
      };
    }
    if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  return receipt;
}

export async function refreshApexTestsPanel() {
  if (getSelectedArtifactType() !== 'ApexTests') {
    stopApexTestsHubPolling();
    markApexTestsHubClosed();
    return;
  }
  syncApexTestsHubStatus();
  syncRunnerOrgStatus();
  updateApexTestsHubPollingState();
  if (!state.leftOrgId) {
    apexTestsPanelOrgId = null;
    setControlsEnabled(false);
    resetApexTestsUi();
    return;
  }
  if (!isApexTestsRunnerVisible()) {
    return;
  }
  setControlsEnabled(true);
  await loadApexClasses();
  scheduleApexTestsFitScale();
}

export function setupApexTestsPanel() {
  if (getSelectedArtifactType() === 'ApexTests') {
    resetApexTestsShellToHub();
  }

  const openRunner = document.getElementById('apexTestsOpenRunnerBtn');
  openRunner?.addEventListener('click', () => {
    openApexTestsRunnerView();
    void refreshApexTestsPanel();
  });
  // The empty-state button reuses the real "Select & run" action instead of duplicating it.
  document.querySelector('[data-apex-tests-open-runner]')?.addEventListener('click', () => openRunner?.click());
  document.getElementById('apexTestsRefreshRunsBtn')?.addEventListener('click', async (event) => {
    const btn = /** @type {HTMLButtonElement} */ (event.currentTarget);
    if (btn.disabled) return;
    btn.disabled = true;
    btn.classList.add('is-loading');
    btn.setAttribute('aria-busy', 'true');
    try {
      await tickApexTestsHubRuns();
    } finally {
      btn.disabled = false;
      btn.classList.remove('is-loading');
      btn.removeAttribute('aria-busy');
    }
  });
  const backHub = document.getElementById('apexTestsBackToHubBtn');
  backHub?.addEventListener('click', () => {
    resetApexTestsShellToHub();
    resetApexTestsUi();
    syncApexTestsHubStatus();
  });

  const {
    filter, methodFilter, methodClassSelect, tablesWrap, runBtn, classTbody, selectAllMethodsToggle
  } = getEls();
  if (filter) filter.addEventListener('input', () => applyClassFilter());
  methodFilter?.addEventListener('input', () => {
    renderMethodRows(getActiveClassName());
    updateMethodBulkButtons();
  });
  methodClassSelect?.addEventListener('change', () => {
    if (!methodClassSelect.value || methodClassSelect.value === activeClassForMethods) return;
    activeClassForMethods = methodClassSelect.value;
    updateClassRowActiveHighlight();
    renderMethodClassPicker();
    void reloadMethodsForSelection();
  });
  classTbody?.addEventListener(
    'click',
    (e) => {
      if (openApexSourceFromCtrlClick(e)) return;
      const cb = e.target.closest('input.apex-tests-class-cb');
      if (cb?.indeterminate) {
        e.preventDefault();
        clearClassSelectionByCheckbox(cb);
      }
    },
    true
  );
  classTbody?.addEventListener('click', (e) => {
    if (e.target.closest('input.apex-tests-class-cb')) return;
    const tr = e.target.closest('tr');
    if (!tr || !classTbody.contains(tr)) return;
    const cb = tr.querySelector('input.apex-tests-class-cb');
    if (!cb || cb.disabled) return;
    selectWholeClassAndLoadMethods(cb.value);
    void reloadMethodsForSelection();
  });
  const { methodTbody } = getEls();
  methodTbody?.addEventListener('click', (e) => {
    if (openApexSourceFromCtrlClick(e)) return;
    if (e.target.closest('input.apex-tests-method-cb')) return;
    const tr = e.target.closest('tr');
    if (!tr || !methodTbody.contains(tr)) return;
    const cb = tr.querySelector('input.apex-tests-method-cb');
    if (!cb || cb.disabled) return;
    cb.checked = !cb.checked;
    cb.dispatchEvent(new Event('change', { bubbles: true }));
  });
  getEls().selectionTree?.addEventListener('click', (e) => {
    void openApexSourceFromCtrlClick(e);
  });
  tablesWrap?.addEventListener('change', (ev) => {
    const el = ev.target;
    if (el?.classList.contains('apex-tests-class-cb')) {
      const cn = classNameFromOptionValue(el.value);
      if (el.checked) {
        selectedClassOptionValues.add(el.value);
        if (cn) methodSelectionsByClass.delete(cn);
        el.indeterminate = false;
        syncClassCheckboxPartialClass(el);
        activeClassForMethods = el.value;
      } else {
        selectedClassOptionValues.delete(el.value);
        if (cn) methodSelectionsByClass.delete(cn);
        el.indeterminate = false;
        syncClassCheckboxPartialClass(el);
      }
      pruneMethodSelections();
      syncActiveMethodClassToSelection();
      updateClassRowActiveHighlight();
      renderMethodClassPicker();
      scheduleReloadMethods();
      schedulePersistRunnerSelection();
      updateMethodBulkButtons();
    } else if (el?.classList.contains('apex-tests-method-cb')) {
      syncMethodCheckboxToMap(el);
      syncActiveMethodClassToSelection();
      refreshSelectionTree();
      updateClassRowActiveHighlight();
      syncAllClassCheckboxVisuals();
      renderMethodClassPicker();
      updateMethodBulkButtons();
    }
  });
  selectAllMethodsToggle?.addEventListener('change', () => {
    if (selectAllMethodsToggle.checked) selectAllMethodsForActiveClass();
    else unselectAllMethodsForActiveClass();
  });
  if (runBtn) runBtn.addEventListener('click', () => void runApexTests());
  const { clearSelectionBtn } = getEls();
  clearSelectionBtn?.addEventListener('click', () => {
    clearRunnerSelection();
    showToast(t('apexTests.clearSelectionDone'), 'info');
  });
  document.getElementById('apexTestsProfilesBtn')?.addEventListener('click', () => {
    openApexTestsProfilesModal();
  });
  document.getElementById('apexTestsRunnerSettingsBtn')?.addEventListener('click', () => {
    void openApexTestsRunnerSettingsModal();
  });
  const { saveProfileBtn, profileName } = getEls();
  saveProfileBtn?.addEventListener('click', async () => {
    const body = buildRunBody();
    if (body.testLevel === 'RunLocalTests') {
      showToast(t('apexTests.runProfileEmpty'), 'warn');
      return;
    }
    const name = (profileName?.value || '').trim();
    if (!name) {
      showToast(t('apexTests.runProfileNamePh'), 'warn');
      return;
    }
    const profiles = await loadApexTestRunProfiles();
    const id = `p_${Date.now()}`;
    const next = mergeApexTestRunProfiles(profiles, [
      { id, name: name.slice(0, 80), runBody: JSON.parse(JSON.stringify(body)) }
    ]);
    await saveApexTestRunProfiles(next);
    showToast(t('apexTests.runProfileSaved'), 'success');
    if (profileName) profileName.value = '';
    void renderProfilesModalList();
  });
  document.addEventListener('keydown', (e) => {
    if (getSelectedArtifactType() !== 'ApexTests') return;
    if (e.key === 'Escape') {
      closeApexTestsProfilesModal();
      closeApexTestsRunnerSettingsModal();
      closeHubExpandedDetail();
      return;
    }
    if (e.key === 'F5' && !isApexTestsRunnerVisible()) {
      e.preventDefault();
      void tickApexTestsHubRuns();
      return;
    }
    if (isApexTestsRunnerVisible() && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void runApexTests();
    }
  });
  initApexTestsCoverageModal();
  initApexTestsViewTestModal();
  initApexTestsViewLogModal();
  initApexTestsProfilesModal();
  initApexTestsRunnerSettingsModal();
  initApexTestsClearRunsButton();
  void refreshApexTestsPanel();
}
