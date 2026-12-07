import { state } from '../core/state.js';
import { bg } from '../core/bridge.js';
import { t } from '../../shared/i18n.js';
import { showToast, showToastWithSpinner, dismissSpinnerToast } from './toast.js';
import { getApexTestsTraceDebugLevel } from '../../shared/extensionSettings.js';
import { handleToolResponseFailure } from '../../shared/reportToolError.js';
import { mountSfocOverlay, unmountSfocOverlay } from './sfocModal.js';
import { createDateTimePicker } from './dateTimeRangePicker.js';
import { getSalesforceNow } from './salesforceServerClock.js';
import { toLocalDateTimeValue, toUtcIsoFromLocalDateTime } from '../../shared/salesforceTime.js';
import { confirmPanelOperation } from './panelOperationConfirmation.js';

const SEARCH_DEBOUNCE_MS = 280;
const MIN_SUGGEST_LEN = 2;
const MAX_TRACE_WINDOW_MS = 24 * 60 * 60 * 1000;

let searchTimer = null;
let suggestGeneration = 0;
/** @type {{ id: string, name: string, username: string } | null} */
let selectedUser = null;
/** @type {((trace: Record<string, unknown>) => void) | null} */
let onTraceCreated = null;
let traceStartPicker = null;
let traceEndPicker = null;
let traceFormOrg = '';

function els() {
  return {
    modal: document.getElementById('debugLogTraceModal'),
    userInput: document.getElementById('debugLogTraceUserInput'),
    userIdHidden: document.getElementById('debugLogTraceUserId'),
    suggestions: document.getElementById('debugLogTraceUserSuggestions'),
    levelSelect: document.getElementById('debugLogTraceLevelSelect'),
    startInput: document.getElementById('debugLogTraceStartInput'),
    endInput: document.getElementById('debugLogTraceEndInput'),
    submitBtn: document.getElementById('debugLogTraceSubmitBtn'),
    cancelBtn: document.getElementById('debugLogTraceCancelBtn')
  };
}

async function setDefaultDates() {
  const { startInput, endInput } = els();
  if (!startInput || !endInput) return;
  const clock = state.leftOrgId
    ? await getSalesforceNow(state.leftOrgId, { refresh: true }).catch(() => null)
    : null;
  const now = new Date(clock?.nowMs || Date.now());
  const end = new Date(now.getTime() + 30 * 60 * 1000);
  const startValue = toLocalDateTimeValue(now);
  const endValue = toLocalDateTimeValue(end);
  if (traceStartPicker) traceStartPicker.setValue(startValue);
  else startInput.value = startValue;
  if (traceEndPicker) traceEndPicker.setValue(endValue);
  else endInput.value = endValue;
}

function hideSuggestions() {
  const { suggestions } = els();
  if (!suggestions) return;
  suggestions.innerHTML = '';
  suggestions.hidden = true;
}

function clearSelectedUser() {
  selectedUser = null;
  const { userIdHidden } = els();
  if (userIdHidden) userIdHidden.value = '';
}

function formatUserLabel(item) {
  const name = String(item?.name || '').trim();
  const username = String(item?.username || '').trim();
  if (name && username) return `${name} (${username})`;
  return name || username || '';
}

function renderSuggestionsLoading() {
  const { suggestions } = els();
  if (!suggestions) return;
  suggestions.innerHTML = '';
  const row = document.createElement('div');
  row.className = 'debug-log-trace-user-suggestion is-status';
  row.setAttribute('role', 'status');
  row.textContent = t('debugLogs.traceUserSearching');
  suggestions.appendChild(row);
  suggestions.hidden = false;
}

function renderSuggestionsList(items) {
  const { suggestions } = els();
  if (!suggestions) return;
  suggestions.innerHTML = '';
  if (!items?.length) {
    const empty = document.createElement('div');
    empty.className = 'debug-log-trace-user-suggestion is-status';
    empty.setAttribute('role', 'status');
    empty.textContent = t('debugLogs.traceUserEmpty');
    suggestions.appendChild(empty);
    suggestions.hidden = false;
    return;
  }
  for (const it of items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'debug-log-trace-user-suggestion';
    btn.textContent = formatUserLabel(it);
    btn.addEventListener('mousedown', (ev) => ev.preventDefault());
    btn.addEventListener('click', () => pickUser(it));
    suggestions.appendChild(btn);
  }
  suggestions.hidden = false;
}

function pickUser(item) {
  const { userInput, userIdHidden } = els();
  selectedUser = {
    id: String(item?.id || '').replace(/[^a-zA-Z0-9]/g, ''),
    name: String(item?.name || '').trim(),
    username: String(item?.username || '').trim()
  };
  if (userInput) userInput.value = formatUserLabel(selectedUser);
  if (userIdHidden) userIdHidden.value = selectedUser.id;
  hideSuggestions();
}

async function runUserSearch() {
  const { userInput } = els();
  if (!userInput) return;
  if (!state.leftOrgId) {
    hideSuggestions();
    return;
  }
  const q = String(userInput.value || '').trim();
  if (q.length < MIN_SUGGEST_LEN) {
    hideSuggestions();
    return;
  }
  if (selectedUser && formatUserLabel(selectedUser) === q) {
    hideSuggestions();
    return;
  }
  clearSelectedUser();
  const gen = ++suggestGeneration;
  renderSuggestionsLoading();
  try {
    const res = await bg({
      type: 'debugLogs:searchUsers',
      orgId: state.leftOrgId,
      queryText: q
    });
    if (gen !== suggestGeneration) return;
    if (!res?.ok) {
      hideSuggestions();
      return;
    }
    renderSuggestionsList(Array.isArray(res.items) ? res.items : []);
  } catch {
    if (gen !== suggestGeneration) return;
    hideSuggestions();
  }
}

function scheduleUserSearch() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => void runUserSearch(), SEARCH_DEBOUNCE_MS);
}

async function loadDebugLevels() {
  const { levelSelect } = els();
  if (!levelSelect) return;
  levelSelect.innerHTML = '';
  const loadingOpt = document.createElement('option');
  loadingOpt.value = '';
  loadingOpt.textContent = t('debugLogs.traceLevelLoading');
  levelSelect.appendChild(loadingOpt);
  levelSelect.disabled = true;

  if (!state.leftOrgId) {
    loadingOpt.textContent = t('debugLogs.selectOrg');
    return;
  }

  try {
    const res = await bg({
      type: 'debugLogs:listDebugLevels',
      orgId: state.leftOrgId
    });
    levelSelect.innerHTML = '';
    if (!res?.ok || !Array.isArray(res.levels) || !res.levels.length) {
      const emptyOpt = document.createElement('option');
      emptyOpt.value = '';
      emptyOpt.textContent = t('debugLogs.traceLevelsLoadError');
      levelSelect.appendChild(emptyOpt);
      return;
    }
    const preferred = getApexTestsTraceDebugLevel();
    let preferredFound = false;
    for (const lvl of res.levels) {
      const opt = document.createElement('option');
      opt.value = lvl.id;
      const label = lvl.label || lvl.developerName || lvl.id;
      opt.textContent = lvl.developerName ? `${label} (${lvl.developerName})` : label;
      if (lvl.developerName === preferred) {
        opt.selected = true;
        preferredFound = true;
      }
      levelSelect.appendChild(opt);
    }
    if (!preferredFound && levelSelect.options.length) {
      levelSelect.selectedIndex = 0;
    }
  } catch {
    levelSelect.innerHTML = '';
    const errOpt = document.createElement('option');
    errOpt.value = '';
    errOpt.textContent = t('debugLogs.traceLevelsLoadError');
    levelSelect.appendChild(errOpt);
  } finally {
    levelSelect.disabled = false;
  }
}

function closeModal() {
  const { modal } = els();
  if (!modal) return;
  unmountSfocOverlay(modal);
  hideSuggestions();
  clearSelectedUser();
}

export function closeDebugLogTraceModal() {
  closeModal();
}

export function isDebugLogTraceModalOpen() {
  const { modal } = els();
  return !!modal && !modal.classList.contains('hidden');
}

export function setDebugLogTraceModalOnCreated(callback) {
  onTraceCreated = typeof callback === 'function' ? callback : null;
}

export function openDebugLogTraceModal() {
  if (!state.leftOrgId) {
    showToast(t('debugLogs.selectOrg'), 'warn');
    return;
  }
  const { modal, userInput, submitBtn } = els();
  if (!modal) return;
  traceFormOrg = state.leftOrgId;
  if (userInput) userInput.value = '';
  clearSelectedUser();
  void setDefaultDates();
  if (submitBtn) submitBtn.disabled = false;
  mountSfocOverlay(modal, { initialFocus: userInput, onEscape: closeModal });
  void loadDebugLevels();
}

/** @returns {string|null} mensaje de error i18n o null si válido */
export function validateTraceForm({ userId, debugLevelId, startIso, expirationIso }) {
  if (!userId) return t('debugLogs.traceUserRequired');
  if (!debugLevelId) return t('debugLogs.traceLevelRequired');
  if (!startIso || !expirationIso) return t('debugLogs.traceInvalidRange');
  const startMs = new Date(startIso).getTime();
  const endMs = new Date(expirationIso).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return t('debugLogs.traceInvalidRange');
  }
  if (endMs - startMs > MAX_TRACE_WINDOW_MS) {
    return t('debugLogs.traceMaxWindow');
  }
  return null;
}

function currentTraceForm() {
  const { userIdHidden, levelSelect, startInput, endInput } = els();
  return {
    userId: userIdHidden?.value || selectedUser?.id || '',
    debugLevelId: levelSelect?.value || '',
    startIso: toUtcIsoFromLocalDateTime(startInput?.value),
    expirationIso: toUtcIsoFromLocalDateTime(endInput?.value)
  };
}

export function getTraceLogiTarget() {
  const orgId = state.leftOrgId;
  return { orgId, form: traceFormOrg === orgId ? currentTraceForm() : null };
}

export async function createTraceForLogi(options) {
  const orgId = state.leftOrgId;
  if (!orgId || !await options.canProceed([orgId])) return { ok: false, reason: 'PERMISSION_OR_CONTEXT_CHANGED' };
  const prepared = traceFormOrg === orgId ? currentTraceForm() : {};
  const untouched = () => state.leftOrgId === orgId &&
    (traceFormOrg !== orgId || JSON.stringify(currentTraceForm()) === JSON.stringify(prepared));
  const userText = String(options.userText || '');
  const namedUser = userText.match(/\b(?:para|for)\s+(.+?)(?=\s+(?:por|durante|con|usando|for|using|with)\s+|[;\n]|$)/i)?.[1]?.trim();
  const selected = /^(?:el usuario seleccionado|the selected user)$/i.test(namedUser || '');
  const inferred = namedUser && !selected && !/^\d+\s*(?:min\w*|h\w*)\b/i.test(namedUser) ? namedUser : '';
  const requested = String(options.targetName || inferred).trim().slice(0, 180);
  if (requested && !userText.toLowerCase().includes(requested.toLowerCase())) {
    return { ok: false, reason: 'TRACE_USER_REQUIRED' };
  }
  let user = traceFormOrg === orgId && selectedUser?.id === prepared.userId ? selectedUser : null;
  if (requested) {
    const response = await bg({ type: 'debugLogs:searchUsers', orgId, queryText: requested });
    if (!response?.ok) return { ok: false, reason: response?.reason || 'TRACE_USER_LOOKUP_FAILED' };
    const exact = (response.items || []).filter((item) => [item.id, item.name, item.username]
      .some((value) => String(value || '').toLowerCase() === requested.toLowerCase()));
    if (exact.length !== 1) return { ok: false, reason: exact.length ? 'TRACE_USER_AMBIGUOUS' : 'TRACE_USER_REQUIRED' };
    user = exact[0];
  }
  if (!/^[a-zA-Z0-9]{15,18}$/.test(user?.id || '')) return { ok: false, reason: 'TRACE_USER_REQUIRED' };
  const levels = await bg({ type: 'debugLogs:listDebugLevels', orgId });
  if (!levels?.ok) return { ok: false, reason: levels?.reason || 'TRACE_LEVEL_REQUIRED' };
  const namedLevel = (levels.levels || []).filter((item) => {
    const name = String(item.developerName || '');
    return name && new RegExp(`(?:^|[^a-z0-9_])${name.replace(/[^a-zA-Z0-9_]/g, '')}(?:$|[^a-z0-9_])`, 'i').test(userText);
  });
  if (namedLevel.length > 1) return { ok: false, reason: 'TRACE_LEVEL_REQUIRED' };
  const level = namedLevel[0] || levels.levels?.find((item) => item.id === prepared.debugLevelId) ||
    levels.levels?.find((item) => item.developerName === getApexTestsTraceDebugLevel()) ||
    (levels.levels?.length === 1 ? levels.levels[0] : null);
  if (!level) return { ok: false, reason: 'TRACE_LEVEL_REQUIRED' };
  const clock = await getSalesforceNow(orgId, { refresh: true }).catch(() => null);
  const now = clock?.nowMs || Date.now();
  const duration = userText.match(/\b(\d{1,4})\s*(min(?:utos?|utes?)?|h(?:oras?|ours?)?)\b/i);
  const durationMs = duration ? Number(duration[1]) * (/^h/i.test(duration[2]) ? 60 : 1) * 60_000 : 0;
  if (duration && (!durationMs || durationMs > MAX_TRACE_WINDOW_MS)) return { ok: false, reason: 'TRACE_RANGE_INVALID' };
  const usePreparedDates = !duration && Date.parse(prepared.expirationIso) > now;
  const trace = {
    userId: user.id,
    debugLevelId: level.id,
    startIso: usePreparedDates ? prepared.startIso : new Date(now).toISOString(),
    expirationIso: usePreparedDates ? prepared.expirationIso : new Date(now + (durationMs || 30 * 60_000)).toISOString()
  };
  if (validateTraceForm(trace)) return { ok: false, reason: 'TRACE_RANGE_INVALID' };
  const reason = await confirmPanelOperation(options, {
    orgId,
    description: t('logi.framework.trace.confirm', {
      user: formatUserLabel(user), level: level.developerName || level.label, expiration: trace.expirationIso
    }),
    confirmLabel: t('logi.framework.trace.create'),
    risk: 'write'
  }, untouched);
  if (reason) return { ok: false, reason };
  const response = await bg({ type: 'debugLogs:createTrace', orgId, ...trace });
  if (!response?.ok) return { ok: false, reason: response?.reason || 'TRACE_FAILED' };
  if (options.isCurrent()) onTraceCreated?.({
    id: response.traceFlagId, tracedEntityId: user.id, userName: user.name, username: user.username,
    userLabel: user.name || user.id, debugLevelId: level.id, debugLevelLabel: level.label,
    debugLevelDeveloperName: level.developerName, startIso: trace.startIso, expirationIso: trace.expirationIso, logType: 'USER_DEBUG'
  });
  return { ok: true, traceId: response.traceFlagId, startIso: trace.startIso, expirationIso: trace.expirationIso };
}

async function submitTrace() {
  const { userIdHidden, levelSelect, startInput, endInput, submitBtn } = els();
  const userId = String(userIdHidden?.value || selectedUser?.id || '').replace(/[^a-zA-Z0-9]/g, '');
  const debugLevelId = String(levelSelect?.value || '').replace(/[^a-zA-Z0-9]/g, '');
  const startIso = toUtcIsoFromLocalDateTime(startInput?.value);
  const expirationIso = toUtcIsoFromLocalDateTime(endInput?.value);

  const validationError = validateTraceForm({ userId, debugLevelId, startIso, expirationIso });
  if (validationError) {
    showToast(validationError, 'warn');
    return;
  }
  if (!state.leftOrgId) {
    showToast(t('debugLogs.selectOrg'), 'warn');
    return;
  }

  if (submitBtn) submitBtn.disabled = true;
  showToastWithSpinner(t('debugLogs.traceCreating'));
  try {
    const res = await bg({
      type: 'debugLogs:createTrace',
      orgId: state.leftOrgId,
      userId,
      debugLevelId,
      startIso,
      expirationIso
    });
    if (!res?.ok) {
      const msg =
        res?.reason === 'NO_SID'
          ? t('toast.noSession')
          : res?.error || t('debugLogs.traceError');
      void handleToolResponseFailure(res, { artifact_type: 'DebugLogs', phase: 'create_trace' });
      showToast(msg, 'error');
      return;
    }
    const userLabel = selectedUser ? formatUserLabel(selectedUser) : userId;
    const selectedLevel = levelSelect?.selectedOptions?.[0];
    showToast(t('debugLogs.traceSuccess', { user: userLabel }), 'info');
    closeModal();
    // La consulta de TraceFlag puede tardar unos instantes en reflejar un alta
    // recién confirmada. Entregamos la traza creada a la vista para que no
    // desaparezca entre el POST correcto y la siguiente lectura.
    onTraceCreated?.({
      id: String(res.traceFlagId || '').replace(/[^a-zA-Z0-9]/g, ''),
      tracedEntityId: userId,
      userName: selectedUser?.name || '',
      username: selectedUser?.username || '',
      userLabel: selectedUser?.name || userLabel,
      debugLevelId,
      debugLevelLabel: String(selectedLevel?.textContent || '').trim(),
      debugLevelDeveloperName: '',
      startIso,
      expirationIso,
      logType: 'USER_DEBUG'
    });
  } catch {
    showToast(t('debugLogs.traceError'), 'error');
  } finally {
    dismissSpinnerToast();
    if (submitBtn) submitBtn.disabled = false;
  }
}

export function setupDebugLogTraceModal() {
  const { modal, userInput, cancelBtn, submitBtn, startInput, endInput } = els();
  if (!modal) return;

  traceStartPicker = createDateTimePicker(startInput, { label: t('dateRange.openCalendar') });
  traceEndPicker = createDateTimePicker(endInput, { label: t('dateRange.openCalendar') });

  cancelBtn?.addEventListener('click', () => closeModal());
  submitBtn?.addEventListener('click', () => void submitTrace());

  modal.querySelector('[data-debug-log-trace-close="1"]')?.addEventListener('click', () => closeModal());

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (modal.classList.contains('hidden')) return;
    closeModal();
  });

  userInput?.addEventListener('input', () => {
    if (selectedUser && userInput.value !== formatUserLabel(selectedUser)) {
      clearSelectedUser();
    }
    scheduleUserSearch();
  });

  userInput?.addEventListener('blur', () => {
    setTimeout(() => hideSuggestions(), 150);
  });

  document.addEventListener('click', (e) => {
    const target = /** @type {Node | null} */ (e.target);
    if (!target || modal.classList.contains('hidden')) return;
    const wrap = modal.querySelector('.debug-log-trace-modal-user-wrap');
    if (wrap && !wrap.contains(target)) hideSuggestions();
  });
}
