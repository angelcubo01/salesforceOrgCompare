import { mountLogiResume, setLogiResumeButtonVisible } from './logiResumePanel.js';
import { escapeHtml } from '../../../shared/htmlEscape.js';
import { detectLogiWorkflow } from '../../../shared/logi/logiWorkflows.js';
import { appendLogiWorkflowActions, clearLogiWorkflow, isLogiWorkflowActive, isLogiWorkflowBusy, showLogiWorkflow, stopLogiWorkflow, submitLogiWorkflowAnswer } from './logiWorkflowUi.js';
import { workflowText } from './logiWorkflowText.js';
import { renderLogiMarkdown, logiMarkdownToPlainText } from '../../../shared/logi/logiMarkdown.js';
import {
  LOGI_AVATAR_SVG,
  QUICK_ACTIONS_WRENCH_SVG,
  QUICK_ACTIONS_ICON_SVG,
  PENCIL_ICON_SVG
} from './logiIcons.js';
import {
  buildQueuedMessageLlmText,
  normalizeLineRef,
  normalizeQuoteRef,
  normalizeSummaryRef
} from './logiAttachments.js';
import {
  buildAssistantActionsHtml,
  buildAssistantMessageHtml,
  buildComposerAttachmentsHtml,
  buildFollowUpChipsHtml,
  buildImagePreviewsHtml,
  buildStreamingBubbleHtml,
  buildThinkingBubbleHtml,
  buildToolsUnsupportedNoticeHtml,
  buildUserMessageHtml,
  stripInvisibleChars
} from './logiMessageView.js';
import { clipboardLogiImages, encodeLogiImage } from './logiImagePaste.js';
import { MAX_LOGI_IMAGES, normalizeLogiImages } from '../../../shared/logi/logiImages.js';
import {
  LOGI_PANEL_WIDTH_DEFAULT,
  clampPanelWidth,
  readPanelLayout,
  writePanelLayout,
  writeQuickActionsCollapsed
} from './logiPanelPrefs.js';
import { requestLogiChat as requestLogiChatTransport } from './logiTransport.js';
import { buildLogiErrorMessage } from './logiErrorText.js';
import { tForLang } from './logiI18n.js';
import { setupLogiFeedbackSurvey } from './logiFeedbackSurvey.js';
import { createStreamRenderScheduler } from './logiStreamRender.js';
import {
  computeLogiAvailability,
  isLogiShortcut,
  isRealAdvisorButton,
  resolveShortcutContext,
  setLogiContextProvider,
  shouldRevealAdvisorButton
} from './logiAvailability.js';

/**
 * Lets the host page provide the ACTIVE context for Ctrl/Cmd+Shift+L (otherwise the
 * context captured at mount time is used). See logiAvailability.js.
 */
export { setLogiContextProvider };
import { getCurrentLang, t } from '../../../shared/i18n.js';
import { relativeAge } from '../../../shared/relativeAge.js';
import { groupLogiAssistantMessages, visibleLogiUserMessage } from '../../../shared/logi/logiVisibleMessage.js';
import { showToast } from '../../ui/toast.js';
import { bg } from '../../core/bridge.js';
import { formatLogiModelLabel } from '../../../shared/logi/logiModelLabels.js';
import { LOGI_ADVISOR_STORAGE_KEY } from '../../../shared/logi/logiAdvisorCache.js';
import { LOGI_USER_SETTINGS_KEY } from '../../../shared/logi/logiUserSettings.js';
import { budgetLogiTranscript, flattenLogiPromptTurns, logiCompactionInput, logiOrgScope, scopedLogiTurns } from '../../../shared/logi/logiTranscript.js';
import {
  buildLogiSessionKey,
  clearLogiSession,
  createLogiSessionKey,
  LOGI_GLOBAL_CHAT_KEY,
  LOGI_HISTORY_GENERATION_KEY,
  LOGI_SESSION_STORAGE_KEY,
  listLogiSessions,
  readGlobalLogiChat,
  readLogiSession,
  selectGlobalLogiChat,
  writeLogiSession
} from '../../../shared/logi/logiAdvisorSession.js';
import {
  logiMessageId, MAX_LOGI_DRAFT_CHARS, normalizeLogiTextFiles, joinLogiContinuation, withLogiVariant
} from '../../../shared/logi/logiConversation.js';
import {
  lt, action as chatButton, node as chatNode, logiDialog, reviewLogiFiles, compareLogiVariants, openLogiGuide
} from './logiConversationUi.js';
import {
  buildInitialLogContext,
  getDefaultQuickActionUserMessage,
  quickActionUserMessage
} from '../../../shared/logi/apexLogAiContext.js';
import { normalizeLogiLanguage } from '../../../shared/logi/logiLanguages.js';
import { hashLogiSessionKey } from '../../../shared/logi/logiAiMetrics.js';
import {
  buildLogiQuickActionPromptsExport,
  createLogiCustomQuickAction,
  deleteLogiCustomQuickAction,
  getLogiCustomQuickActionsSnapshot,
  getLogiQuickActionPromptsSnapshot,
  importLogiQuickActionPromptStore,
  loadLogiQuickActionPrompts,
  applyLogiQuickActionPresets,
  LOGI_QUICK_ACTION_PROMPTS_KEY,
  saveLogiCustomQuickActionLabels,
  saveLogiQuickActionPrompt
} from '../../../shared/logi/logiQuickActionPrompts.js';
import { isLogiCustomQuickActionId } from '../../../shared/logi/apexLogAiContext.js';
import { APEX_LOG_ACTION_IDS } from '../../../shared/logi/prompts/apexLog.js';
import {
  ensureThinkingRotation,
  formatToolActivityLabel,
  stopThinkingRotation
} from './logiThinking.js';
import {
  editQueueItem,
  normalizeQueueItem,
  removeQueueItem,
  renderQueuePanel
} from './logiQueue.js';
import {
  applyUsageHint as applyUsageHintUi,
  updateIterationsLabel as updateIterationsLabelUi
} from './logiUsageUi.js';
import { runPendingOrgQueryFlow, showOrgQueryApproval } from './logiOrgApproval.js';
import { executeLocalToolCalls } from './logiToolRunner.js';
import { getLogiPrompt } from '../../../shared/logi/logiPromptRegistry.js';
import { buildLogiChatContext, prepareLogiOperationEvidence, prepareLogiRecordContext, readSurfaceContextForChat } from '../../ui/logiSurfaceRuntime.js';
import { extractCompleteEditorBlock, extractSingleApexBlock, isCurrentEditorEditRequested, isLogiEditFollowUp, isLogiEditRequested, reconcileAppliedEditorMessage, resolvePreviousApexEdit, resolvePreviousEditorEdit } from './logiApplyIntent.js';
import { isLogiApexLoadAndRunRequested, readLogiCurrentEditorOperation, readLogiDraftExecution, isLogiExecutionRequested, isLogiOperationRequested, logiActionText, logiExecutionRisk, readLogiApexTestConversation } from './logiExecutionPolicy.js';
import { LOGI_OPERATIONS, listLogiOperations } from '../../../shared/logi/logiOperations.js';
import { isSandboxAutoActionAllowed } from '../../../shared/sandboxActionPolicy.js';
import { getLogiSurface, redactLogiSurfaceContext } from '../../../shared/logi/logiSurfaces.js';
import { isLogiSurfaceAvailable, isLogiSurfaceEnabled } from '../../../shared/logi/logiGate.js';
import { inferLogiViewRequest, isLogiNavigationRequested, isLogiViewerRequested, namesLogiSurface } from './logiNavigationPolicy.js';
import { readRelatedLogiDiagnostic } from './logiRelatedDiagnostics.js';
import { showLogiExecutionApproval } from './logiExecutionApproval.js';
import { showLogiClarification } from './logiClarificationUi.js';
import { canAskLogiClarification, normalizeLogiClarificationQuestions } from '../../../shared/logi/logiClarification.js';
import { resolveSfocOrgConfirmationContext } from '../../ui/sfocModal.js';
import { LOGI_ACCESS_SETTINGS_KEY, allowsLogiRecordSamples, getLogiAccessPreset, getLogiTurnAccess, isLogiAccessAllowed, loadLogiAccessSettings, saveLogiAccessPreset, saveLogiAccessSetting, saveLogiRecordSamplePolicy } from './logiAccessSettings.js';
import { LOGI_RECORD_GRANT_PREFIX, LOGI_RECORD_PROVIDER_KEY, readLogiRecordAccess, setLogiRecordGrant, validLogiRecordShares } from './logiRecordAccess.js';
import { LOGI_LOCAL_EDITOR_SURFACES, LOGI_NAVIGABLE_SURFACES } from '../../../shared/logi/logiChatProfiles.js';
import { buildLogiModelGroups, logiModelSelectionPayload } from './logiModelPicker.js';
import { MAX_LOGI_ARTIFACTS_PER_SESSION, chartHasEvidence, diagramHasEvidence, isLogiArtifactRequested, logiArtifactFormats, normalizeLogiArtifact, readLogiDocumentReply } from '../../../shared/logi/logiArtifacts.js';
import { exportLogiArtifact, prepareLogiArtifact, renderLogiArtifact, updateLogiArtifactFormat } from './logiArtifactsUi.js';
import { randomStagingId } from '../../../shared/randomId.js';
import { ACTION_ICONS, createIcon, ensureWorkbenchIconSprite } from '../../workbench/iconRegistry.js';

/**
 * @param {string} action
 * @param {Record<string, unknown>} [props]
 */
function trackLogiUi(action, props = {}) {
  void bg({ type: 'telemetry:logiUsage', action, ...props }).catch(() => {});
}

/**
 * @param {string} sessionKey
 * @param {object | null | undefined} res
 */
function rememberTurnAiMetrics(sessionKey, res) {
  if (!res?.ok) return;
  // Core returns toolsSupported:false when the model cannot use the log tools; the chat then
  // shows a notice ("answering from the context only"). Absent = unknown = supported.
  getRuntime(sessionKey).toolsSupported = res.toolsSupported !== false;
  if (!res.aiMetrics || typeof res.aiMetrics !== 'object') return;
  getRuntime(sessionKey).lastAiMetrics = /** @type {Record<string, string | number | boolean>} */ (
    res.aiMetrics
  );
}

/**
 * One product event per visible successful chat turn.
 * @param {string} sessionKey
 * @param {object} [payload]
 */
function emitChatTurnSuccess(sessionKey, payload = {}) {
  const rt = getRuntime(sessionKey);
  const metrics = rt.lastAiMetrics || {};
  trackLogiUi('chat_turn', {
    ...metrics,
    sfoc_log_id: String(payload.logId || metrics.sfoc_log_id || '').slice(0, 64),
    sfoc_session_key: hashLogiSessionKey(sessionKey),
    ...(Number.isFinite(Number(rt.iteration)) ? { sfoc_iteration: Math.floor(Number(rt.iteration)) } : {})
  });
  rt.lastAiMetrics = null;
}

/** Tiempo máximo de un turno Logi (ms) antes de mostrar disculpa al usuario. */
const LOGI_TURN_TIMEOUT_MS = 120_000;
/** @typedef {{ startLine: number, endLine: number, logId: string }} LogiLineRef */

/** @typedef {{ content: string }} LogiQuoteRef */

/** @typedef {{ content: string }} LogiSummaryRef */

/** @typedef {{ id: string, text: string, images?: string[], quickActionId?: string, surfaceActionId?: string, inputKind?: string, lineRef?: LogiLineRef, quoteRef?: LogiQuoteRef, summaryRef?: LogiSummaryRef, displayText?: string }} QueuedMessage */

/** @typedef {{ role: string, content?: string, images?: string[], quickActionId?: string, surfaceActionId?: string, inputKind?: string, lineRef?: LogiLineRef, quoteRef?: LogiQuoteRef, summaryRef?: LogiSummaryRef, displayText?: string, tool_calls?: object[], tool_call_id?: string, name?: string, turnId?: string, orgScope?: string, orgId?: string }} ChatMessage */

let modalEl = null;
let quickActionEditModalEl = null;
let btnEl = null;

/** @type {LogiLineRef | null} */
let pendingLineAttachment = null;
/** @type {LogiQuoteRef | null} */
let pendingQuoteAttachment = null;
/** @type {LogiSummaryRef | null} */
let pendingSummaryAttachment = null;
let imageDraft = { images: [], pending: 0, ready: Promise.resolve() };
/** @type {ReturnType<typeof getLogiQuickActionPromptsSnapshot> | null} */
let customQuickActionPrompts = null;

/** @type {ReturnType<typeof getLogiCustomQuickActionsSnapshot>} */
let customQuickActions = [];
/** @type {ChatMessage[]} */
let messages = [];
let iteration = 0;
let isNewChat = true;
/** @type {object | null} */
let advisorConfig = null;
let processing = false;
/** @type {string} */
let thinkingStatus = '';
/** @type {QueuedMessage[]} */
let messageQueue = [];
let activeRequestId = null;
let activeTurnId = null;
let cancelRequested = false;
/** @type {string | null} */
let usageLimitReason = null;
/** @type {{ remainingToday?: number, maxToday?: number } | null} */
let usageHint = null;
/** @type {{ mode: 'docked' | 'float', width: number }} */
let panelLayout = { mode: 'docked', width: LOGI_PANEL_WIDTH_DEFAULT };

/**
 * @typedef {object} SessionRuntime
 * @property {ChatMessage[]} messages
 * @property {QueuedMessage[]} messageQueue
 * @property {number} iteration
 * @property {boolean} isNewChat
 * @property {boolean} processing
 * @property {string} thinkingStatus
 * @property {string} thinkingReason
 * @property {'default' | 'tools' | 'org'} thinkingMode
 * @property {number} thinkingStartedAt
 * @property {string | null} activeRequestId
 * @property {string | null} activeTurnId
 * @property {boolean} cancelRequested
 * @property {boolean} turnTimedOut
 * @property {number | null} turnDeadline
 * @property {ReturnType<typeof setTimeout> | null} turnTimeoutTimer
 * @property {string | null} usageLimitReason
 * @property {object | null} lastCtx
 * @property {Record<string, string | number | boolean> | null} lastAiMetrics
 */

/** @type {Map<string, SessionRuntime>} */
const sessionRuntimes = new Map();
const logiPageOwner = randomStagingId();
/** @type {string | null} */
let boundSessionKey = null;
/** @type {ReturnType<typeof setInterval> | null} */
let sessionPollTimer = null;
/** @type {object | null} */
let currentAdvisorPayload = null;
/** @type {import('./logiAvailability.js').LogiAvailability} */
let logiAvailability = { config: null, available: false, showButton: false, telemetryRequired: false };
let modelProviders = [];
let modelGroups = [];
let modelSwitching = false;
let customModelGroup = '';
let modelConfigRefresh = 0;

/** Display name of the assistant (config.personaName); "Logi" when none is configured. */
function getPersonaName() {
  const name = String(advisorConfig?.personaName || '').trim();
  return name || 'Logi';
}

function getMessageViewDeps() {
  return { t, persona: getPersonaName(), getQuickActionLabels };
}

function getQueueDeps() {
  return {
    t,
    escapeHtml,
    getRuntime,
    bindSession,
    persistRuntime,
    getModalRuntime,
    messageQueue,
    createRequestId,
    normalizeLineRef,
    normalizeQuoteRef,
    normalizeSummaryRef,
    syncBusyUi
  };
}

function getThinkingDeps() {
  return {
    t,
    getRuntime,
    getSessionKey: (modal) => modal._sessionKey || boundSessionKey,
    shouldShowThinking
  };
}

function getUsageUiDeps() {
  return {
    t,
    getIteration: () => iteration,
    getMaxIterations,
    getUsageHint: () => usageHint,
    setUsageHint: (hint) => {
      usageHint = hint;
    }
  };
}

function getOrgFlowDeps() {
  return {
    t,
    bg: async (message) => {
      if (message.type !== 'aiAdvisor:chat') return bg(message);
      const rt = getRuntime(message.sessionKey);
      const turnId = rt.activeTurnId;
      return requestLogiChat({ ...message, ...await modelHistory(rt, rt.activeRequestId, message.sessionKey, message.surfaceId) }, {
        isCurrent: () => shouldApplyTurnResult(message.sessionKey, turnId)
      });
    },
    readTurnAccess: (ctx, orgId) => getLogiTurnAccess({ surfaceId: ctx.surface?.id, orgId }),
    canReadOrg: async (ctx, orgId, isCurrent) => {
      const surfaceId = ctx.surface?.id || ctx.payload?.surfaceId;
      const active = () => isCurrent() && !modalEl?.hidden && contextOrgScope(modalEl?._ctx) === contextOrgScope(ctx);
      return active() && Boolean(surfaceId) && await isLogiSurfaceAvailable(surfaceId) && await isLogiAccessAllowed('compare', orgId) && active();
    },
    prepareQueryEvidence: async (value, toolName, ctx, sessionKey, isCurrent) => {
      const surfaceId = ctx.surface?.id || ctx.payload?.surfaceId;
      const prepared = await prepareLogiRecordContext(value, {
        dataClass: toolName === 'org_query' ? 'record-data' : 'metadata', sessionKey, surfaceId,
        orgIds: [ctx.payload.orgId], authorizeRecordSample: recordSampleReviewer(modalEl, sessionKey, isCurrent)
      });
      rememberRecordShare(getRuntime(sessionKey), prepared.recordShare);
      return prepared.droppedRecordData ? { ...prepared.context, recordValuesOmitted: true } : prepared.context;
    },
    getRuntime,
    bindSession,
    persistRuntime,
    refreshUiIfBound,
    shouldApplyTurnResult,
    finishTurnUi,
    appendAssistantMessageForSession,
    applyIterationState,
    isMaxIterationsResponse,
    hasTurnTimedOut,
    clearTurnTimeout,
    rememberTurnAiMetrics,
    processLlmResponse,
    mapErrorReason,
    buildChatMessageExtras,
    showOrgQueryApproval: (pending, orgId, modal) =>
      showOrgQueryApproval(pending, orgId, {
        t,
        escapeHtml,
        mount: modal?.querySelector('#logiAdvisorApproval'),
        root: modal
      })
  };
}

function updateIterationsLabel(modal) {
  updateIterationsLabelUi(modal, getUsageUiDeps());
}

function applyUsageHint(modal, usageRes) {
  applyUsageHintUi(modal, usageRes, getUsageUiDeps());
}

function createRuntime() {
  return {
    messages: [],
    messageQueue: [],
    iteration: 0,
    isNewChat: true,
    processing: false,
    thinkingStatus: '',
    thinkingReason: '',
    thinkingMode: 'default',
    thinkingStartedAt: 0,
    activeRequestId: null,
    activeTurnId: null,
    cancelRequested: false,
    turnTimedOut: false,
    turnDeadline: null,
    turnTimeoutTimer: null,
    usageLimitReason: null,
    lastCtx: null,
    lastAiMetrics: null,
    resumeSummary: null,
    createdAt: Date.now(),
    meta: null,
    contextSnapshots: [],
    /** false once a chat result reports that the active model cannot use the log tools. */
    toolsSupported: true
  };
}

/**
 * @param {string} sessionKey
 */
function getRuntime(sessionKey) {
  if (!sessionRuntimes.has(sessionKey)) {
    sessionRuntimes.set(sessionKey, createRuntime());
  }
  return /** @type {SessionRuntime} */ (sessionRuntimes.get(sessionKey));
}

/**
 * @param {string} sessionKey
 */
function bindSession(sessionKey) {
  boundSessionKey = sessionKey;
  const rt = getRuntime(sessionKey);
  messages = rt.messages;
  messageQueue = rt.messageQueue;
  iteration = rt.iteration;
  isNewChat = rt.isNewChat;
  processing = rt.processing;
  thinkingStatus = rt.thinkingStatus;
  activeRequestId = rt.activeRequestId;
  activeTurnId = rt.activeTurnId;
  cancelRequested = rt.cancelRequested;
  usageLimitReason = rt.usageLimitReason;
}

/**
 * @param {HTMLElement} modal
 */
function updateInputPlaceholder(modal) {
  const inputEl = modal.querySelector('#logiAdvisorInput');
  if (!inputEl) return;
  if (pendingLineAttachment || pendingQuoteAttachment || pendingSummaryAttachment) {
    inputEl.placeholder = t('apexLogViewer.logi.inputPlaceholderWithLines');
  } else {
    inputEl.placeholder = isLogiWorkflowActive(modal) ? workflowText('replyInChat') : t('apexLogViewer.logi.inputPlaceholder');
  }
}

/**
 * @param {HTMLElement} modal
 */
function renderInputAttachments(modal) {
  syncBusyUi(modal);
  renderLogiComposerExtras(modal);
  const imageMount = modal.querySelector('#logiAdvisorImages');
  if (imageMount) {
    const scrollLeft = imageMount.firstElementChild?.scrollLeft || 0;
    imageMount.innerHTML = buildImagePreviewsHtml(imageDraft.images, getMessageViewDeps(), true);
    imageMount.hidden = !imageDraft.images.length;
    if (imageMount.firstElementChild) imageMount.firstElementChild.scrollLeft = scrollLeft;
  }
  const mount = modal.querySelector('#logiAdvisorLineAttach');
  if (!mount) return;

  const badgesHtml = buildComposerAttachmentsHtml(
    { summary: pendingSummaryAttachment, line: pendingLineAttachment, quote: pendingQuoteAttachment },
    getMessageViewDeps()
  );
  if (!badgesHtml) {
    mount.hidden = true;
    mount.innerHTML = '';
    return;
  }

  mount.hidden = false;
  mount.innerHTML = badgesHtml;
  mount.querySelector('#logiAdvisorSummaryAttachClear')?.addEventListener('click', () => {
    pendingSummaryAttachment = null;
    const rt = getModalRuntime(modal);
    if (rt) rt.resumeSummary = null;
    renderInputAttachments(modal);
    updateInputPlaceholder(modal);
  });
  mount.querySelector('#logiAdvisorLineAttachClear')?.addEventListener('click', () => {
    pendingLineAttachment = null;
    renderInputAttachments(modal);
    updateInputPlaceholder(modal);
  });
  mount.querySelector('#logiAdvisorQuoteAttachClear')?.addEventListener('click', () => {
    pendingQuoteAttachment = null;
    renderInputAttachments(modal);
    updateInputPlaceholder(modal);
  });
}

function resetImageDraft() {
  if (modalEl) modalEl._logiTextFiles = [];
  imageDraft = { images: [], pending: 0, ready: Promise.resolve() };
}

function pasteLogiImages(event, modal) {
  const input = event.currentTarget;
  if (input.disabled) return;
  const files = clipboardLogiImages(event.clipboardData);
  if (!files.length) return;
  event.preventDefault();
  const text = event.clipboardData.getData('text/plain');
  if (text) {
    input.setRangeText(text, input.selectionStart, input.selectionEnd, 'end');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  const draft = imageDraft;
  const accepted = files.slice(0, MAX_LOGI_IMAGES - draft.images.length - draft.pending);
  if (accepted.length < files.length) {
    showToast(t('logi.ui.images.limit', { max: MAX_LOGI_IMAGES }), 'info');
  }
  if (!accepted.length) return;
  draft.pending += accepted.length;
  syncBusyUi(modal);
  draft.ready = draft.ready.then(async () => {
    let failed = false;
    for (const file of accepted) {
      if (draft !== imageDraft) return;
      try {
        draft.images.push(await encodeLogiImage(file));
      } catch {
        failed = true;
      } finally {
        draft.pending -= 1;
      }
    }
    if (draft !== imageDraft || modal.hidden) return;
    renderInputAttachments(modal);
    const strip = modal.querySelector('#logiAdvisorImages .logi-advisor-image-strip');
    if (strip) strip.scrollLeft = strip.scrollWidth;
    syncBusyUi(modal);
    if (failed) showToast(t('logi.ui.images.readError'), 'error');
  });
}

/**
 * @param {object} ctx
 * @returns {LogiLineRef | null}
 */
function lineAttachmentFromCtx(ctx) {
  return normalizeLineRef(ctx?.lineAttachment);
}

/**
 * @param {string} sessionKey
 * @param {string} turnId
 * @param {HTMLElement} modal
 */
function finishTurnUi(sessionKey, turnId, modal) {
  const rt = getRuntime(sessionKey);
  if (rt.activeTurnId !== turnId) return;
  stopThinkingRotation();
  rt.processing = false;
  rt.thinkingStatus = '';
  rt.thinkingReason = '';
  rt.thinkingMode = 'default';
  rt.thinkingStartedAt = 0;
  rt.activeTurnId = null;
  rt.activeRequestId = null;
  refreshUiIfBound(modal, sessionKey);
}

/**
 * @param {string} sessionKey
 * @param {string | null} turnId
 */
function shouldApplyTurnResult(sessionKey, turnId) {
  const rt = getRuntime(sessionKey);
  return Boolean(turnId) && rt.activeTurnId === turnId && !rt.cancelRequested;
}

/**
 * @param {SessionRuntime | null | undefined} rt
 */
function shouldShowThinking(rt) {
  return Boolean(rt?.processing && !rt.cancelRequested);
}

/**
 * @param {string} sessionKey
 */
function hasTurnTimedOut(sessionKey) {
  return getRuntime(sessionKey).turnTimedOut;
}

/**
 * @param {string} sessionKey
 */
function clearTurnTimeout(sessionKey) {
  const rt = getRuntime(sessionKey);
  if (rt.turnTimeoutTimer) {
    clearTimeout(rt.turnTimeoutTimer);
    rt.turnTimeoutTimer = null;
  }
}

/**
 * @param {string} sessionKey
 * @param {string} turnId
 * @param {HTMLElement} modal
 * @param {number} timeoutMs
 */
function startTurnTimeout(sessionKey, turnId, modal, timeoutMs) {
  clearTurnTimeout(sessionKey);
  const rt = getRuntime(sessionKey);
  rt.turnTimedOut = false;
  rt.turnDeadline = Date.now() + timeoutMs;
  rt.turnTimeoutTimer = setTimeout(() => {
    handleTurnTimeout(sessionKey, turnId, modal);
  }, timeoutMs);
}

/**
 * @param {string} sessionKey
 * @param {string} turnId
 * @param {HTMLElement} modal
 */
function handleTurnTimeout(sessionKey, turnId, modal) {
  const rt = getRuntime(sessionKey);
  if (rt.activeTurnId !== turnId || rt.turnTimedOut) return;
  rt.turnTimedOut = true;
  rt.cancelRequested = true;
  if (modal._sessionKey === sessionKey) modal.dispatchEvent(new Event('sfoc-logi-approval-cancel'));
  const requestId = rt.activeRequestId;
  if (requestId) {
    void bg({ type: 'aiAdvisor:cancel', requestId });
  }
  const partial = modal._sessionKey === sessionKey ? getVisibleAssistantContent(modal._logiStreamRaw || '') : '';
  if (partial) {
    saveStoppedLogiAnswer(rt, partial);
    clearStreamBubble(modal);
  } else if (rt.revision) {
    showToast(t('apexLogViewer.logi.error.timeout'), 'error');
  } else {
    appendAssistantMessageForSession(t('apexLogViewer.logi.error.timeout'), modal, sessionKey);
  }
  rt.revision = null;
  clearTurnTimeout(sessionKey);
  finishTurnUi(sessionKey, turnId, modal);
  void persistRuntime(sessionKey);
  trackLogiUi('error', {
    sfoc_error_reason: 'TURN_TIMEOUT',
    sfoc_session_key: hashLogiSessionKey(sessionKey),
    sfoc_timeout_ms: LOGI_TURN_TIMEOUT_MS
  });
}

/**
 * @param {string} [sessionKey]
 */
function syncGlobalsToRuntime(sessionKey = boundSessionKey) {
  if (!sessionKey || sessionKey !== boundSessionKey) return;
  const rt = getRuntime(sessionKey);
  rt.iteration = iteration;
  rt.isNewChat = isNewChat;
  rt.processing = processing;
  rt.thinkingStatus = thinkingStatus;
  rt.activeRequestId = activeRequestId;
  rt.activeTurnId = activeTurnId;
  rt.cancelRequested = cancelRequested;
  rt.usageLimitReason = usageLimitReason;
}

/**
 * @param {import('../../../shared/logi/logiAdvisorSession.js').LogiAdvisorSession | null | undefined} saved
 * @param {SessionRuntime} rt
 */
function applySavedToRuntime(saved, rt) {
  if (!saved) return;
  rt.messages = saved.messages?.length ? saved.messages.map((m) => ({ ...m })) : [];
  rt.iteration = saved.iteration || 0;
  rt.isNewChat = saved.isNewChat ?? true;
  rt.usageLimitReason = saved.usageLimitReason || null;
  rt.createdAt = saved.createdAt || saved.updatedAt || Date.now();
  rt.meta = saved.meta || null;
  rt.contextSnapshots = Array.isArray(saved.contextSnapshots) ? saved.contextSnapshots : [];
  rt.historyMemory = saved.historyMemory || {};
  rt.generation = saved.generation || 0;
  if (saved.pending) {
    rt.processing = true;
    rt.thinkingStatus = saved.thinkingStatus || '';
    rt.thinkingStartedAt = Number(saved.thinkingStartedAt) || Number(saved.updatedAt) || Date.now();
  }
}

/**
 * @param {string} sessionKey
 */
async function loadRuntimeFromStorage(sessionKey) {
  const rt = getRuntime(sessionKey);
  if (rt.processing) return;
  const saved = await readLogiSession(sessionKey);
  applySavedToRuntime(saved, rt);
}

/**
 * @param {string} sessionKey
 */
async function persistRuntime(sessionKey) {
  if (!sessionKey) return;
  syncGlobalsToRuntime(sessionKey);
  const rt = getRuntime(sessionKey);
  if (rt.deleted || (rt.processing && !rt.activeTurnId) || !rt.messages.some((message) => message.role === 'user')) return;
  for (const message of rt.messages) {
    if (!message.id && (message.role === 'assistant' || message.role === 'user')) message.id = createRequestId();
  }
  const saved = await writeLogiSession(sessionKey, {
    messages: [...rt.messages],
    meta: rt.meta,
    createdAt: rt.createdAt,
    contextSnapshots: rt.contextSnapshots,
    historyMemory: rt.historyMemory,
    generation: rt.generation,
    iteration: rt.iteration,
    isNewChat: rt.isNewChat,
    pending: rt.processing,
    pendingRequestId: rt.activeRequestId || '',
    owner: logiPageOwner,
    thinkingStatus: rt.thinkingStatus || '',
    thinkingStartedAt: rt.thinkingStartedAt || undefined,
    queuedCount: rt.messageQueue.length,
    usageLimitReason: rt.usageLimitReason || undefined,
    updatedAt: Date.now()
  });
  if (!saved && !rt.storageWarning && modalEl && !modalEl.hidden && modalEl._sessionKey === sessionKey) {
    rt.storageWarning = true;
    showToast(t('logi.framework.history.saveError'), 'error');
  } else if (saved) rt.storageWarning = false;
}

/**
 * @param {HTMLElement} modal
 * @param {string} sessionKey
 */
function refreshUiIfBound(modal, sessionKey) {
  if (!modal || boundSessionKey !== sessionKey) return;
  bindSession(sessionKey);
  if (modal.hidden) return;
  renderMessages(modal);
  syncBusyUi(modal);
  updateIterationsLabel(modal);
}

/**
 * @param {HTMLElement} modal
 * @param {string} sessionKey
 */
function refreshUiForSession(modal, sessionKey) {
  if (modal._sessionKey !== sessionKey || modal.hidden) return;
  bindSession(sessionKey);
  renderMessages(modal);
  syncBusyUi(modal);
  updateIterationsLabel(modal);
}

function stopSessionPoll() {
  if (sessionPollTimer) {
    clearInterval(sessionPollTimer);
    sessionPollTimer = null;
  }
}

/**
 * @param {HTMLElement} modal
 * @param {string} sessionKey
 */
function startSessionPoll(modal, sessionKey) {
  stopSessionPoll();
  sessionPollTimer = setInterval(async () => {
    const saved = await readLogiSession(sessionKey);
    if (!saved) return;
    const rt = getRuntime(sessionKey);

    if (saved.pending) {
      rt.processing = true;
      rt.thinkingStatus = saved.thinkingStatus || rt.thinkingStatus || '';
      if (modal._sessionKey === sessionKey && !modal.hidden) {
        bindSession(sessionKey);
        renderMessages(modal);
        syncBusyUi(modal);
        updateIterationsLabel(modal);
      }
      return;
    }

    applySavedToRuntime(saved, rt);
    rt.processing = false;
    rt.thinkingStatus = '';
    rt.thinkingStartedAt = 0;
    stopSessionPoll();
    if (modal._sessionKey === sessionKey) {
      bindSession(sessionKey);
      renderMessages(modal);
      syncBusyUi(modal);
      updateIterationsLabel(modal);
    }
    if (modal.hidden) {
      setLogiButtonBadge(true);
    }
  }, 500);
}

/**
 * @param {boolean} show
 */
function setLogiButtonBadge(show) {
  if (!btnEl) return;
  btnEl.classList.toggle('logi-advisor-btn--badge', show);
  btnEl.title = show ? t('apexLogViewer.logi.responseReady') : '';
}

/**
 * @param {HTMLElement} modal
 * @param {string} sessionKey
 */
function onAdvisorJobFinished(modal, sessionKey) {
  if (modal.hidden || boundSessionKey !== sessionKey) {
    setLogiButtonBadge(true);
  }
  refreshUiIfBound(modal, sessionKey);
}

/**
 * @param {SessionRuntime} rt
 */
function isChatBlockedFor(rt) {
  if (usesOwnLogiProvider()) return false;
  const max = getMaxIterations();
  const atIteration = rt.iteration >= max;
  return atIteration || Boolean(rt.usageLimitReason);
}

function isBusy() {
  if (boundSessionKey) {
    return getRuntime(boundSessionKey).processing;
  }
  return processing;
}

/**
 * @param {HTMLElement} modal
 */
function getModalRuntime(modal) {
  const key = modal?._sessionKey || boundSessionKey;
  return key ? getRuntime(key) : null;
}

/**
 * @param {HTMLElement} modal
 */
function isModalBusy(modal) {
  return Boolean(getModalRuntime(modal)?.processing);
}

/**
 * @param {object} opts
 */
async function ensureLogiAdvisorConfigLoaded() {
  // SW bootstrap is authoritative (cohort gate + quotaBonus).
  const boot = await bg({ type: 'aiAdvisor:bootstrap', force: true });
  customQuickActionPrompts = await loadLogiQuickActionPrompts();
  customQuickActions = getLogiCustomQuickActionsSnapshot();
  return boot;
}

function apexLogSurface() {
  return {
    id: 'logi.apex-log-viewer', toolId: 'ApexLogViewer', panelId: 'apexLogViewerMount',
    dataClass: 'metadata', getMount: () => document.getElementById('apexLogViewerMount'),
    getContext: () => ({}),
    actionIds: APEX_LOG_ACTION_IDS.filter((id) => id === 'summarize_log' || (advisorConfig?.quickActions || APEX_LOG_ACTION_IDS).includes(id))
  };
}

export async function mountLogiAdvisor(opts) {
  const { getParsed, getRawContent, getComparisonContext, getSummaryMount, payload, switchToSummary } = opts;
  const getApexSurface = () => opts.surface || (payload?.surfaceId === 'logi.apex-log-viewer'
    ? { ...apexLogSurface(), focusTab: opts.focusTab } : null);
  const liveContext = () => opts.getLiveContext?.() || {
    getParsed, getRawContent, getComparisonContext, surface: getApexSurface(), payload: payload || {}, getScopeOrgIds: opts.getScopeOrgIds
  };
  currentAdvisorPayload = payload || null;
  btnEl = document.getElementById('logiAdvisorBtn');
  if (!btnEl) return;

  mountLogiResume({
    getParsed: opts.getSummaryParsed || getParsed,
    getRawContent,
    getComparisonContext,
    getScopeOrgIds: opts.getScopeOrgIds,
    getScopeId: opts.getSummaryScopeId,
    getSummaryMount,
    payload: payload || {},
    switchToSummary,
    openAskLogi: (askCtx) => {
      void openLogiModal({
        getParsed: () => askCtx.parsed,
        getRawContent,
        getComparisonContext: () => askCtx.comparison,
        getScopeOrgIds: () => askCtx.orgIds,
        surface: getApexSurface(),
        payload: payload || {},
        summaryText: askCtx?.summaryText
      });
    }
  });

  // Hide until force bootstrap settles — avoid flashing from a stale cache / CSS override.
  btnEl.hidden = true;
  setLogiResumeButtonVisible(false);

  try {
    await ensureLogiAdvisorConfigLoaded();
  } catch (err) {
    console.warn('[logi] bootstrap failed', err);
  } finally {
    await refreshConfig();
  }

  if (chrome?.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[LOGI_ADVISOR_STORAGE_KEY]) {
        void refreshConfig();
      }
    });
  }

  btnEl.addEventListener('click', () => {
    void openLogiModal(liveContext()).catch((err) => {
      console.error('[logi] open modal failed', err);
    });
  });

  document.addEventListener('keydown', (e) => {
    if (!isLogiShortcut(e)) return;
    // The real button (apex-log-viewer) must be visible; on helper pages the shortcut works
    // as soon as Logi is available (the helper button itself stays hidden).
    const canOpen = isRealAdvisorButton(btnEl) ? Boolean(btnEl && !btnEl.hidden) : logiAvailability.available;
    if (!canOpen) return;
    e.preventDefault();
    void resolveShortcutContext(liveContext())
      .then((ctx) => openLogiModal(/** @type {any} */ (ctx)))
      .catch((err) => {
        console.error('[logi] open modal failed', err);
      });
  });
  if (opts.openOnMount && logiAvailability.available) void openLogiModal(liveContext());
}

/**
 * Public entry to open Ask Logi (used by resume CTA, selection, tool entry points).
 * Does nothing (renders nothing) when Logi is not available for this installation.
 * @param {object} ctx
 */
export async function openLogiAdvisor(ctx, options) {
  if (!ctx?.surface && document.documentElement.dataset.sfocDocument === 'apex-log-viewer') {
    ctx = { ...ctx, surface: apexLogSurface(), payload: { ...(ctx.payload || {}), surfaceId: 'logi.apex-log-viewer', toolId: 'ApexLogViewer' } };
  }
  return openLogiModal(ctx, options);
}

async function openWorkflowInModal(modal, workflow, text = '') {
  const ctx = modal._ctx;
  const key = modal._sessionKey;
  const scope = contextOrgScope(ctx);
  const isCurrent = () => !modal.hidden && modal._sessionKey === key && modal._ctx === ctx && contextOrgScope(ctx) === scope;
  if (!ctx || ctx._historyOnly || !isCurrent()) return false;
  let inputRequestId;
  try {
    const opened = await showLogiWorkflow(modal, workflow, {
      ctx, text, isCurrent,
      appendStep: (role, content, options) => appendWorkflowStep(modal, key, role, content, options),
      onStateChange: () => {
        syncBusyUi(modal);
        if (!isLogiWorkflowBusy(modal)) void drainQueue(modal);
      },
      onDispose: () => {
        if (inputRequestId) {
          void bg({ type: 'aiAdvisor:cancel', requestId: inputRequestId });
          inputRequestId = '';
        }
        if (modal._sessionKey === key && getRuntime(key).activeWorkflowTurn) {
          void cancelActiveGeneration(modal, { silent: true });
        }
        syncBusyUi(modal);
        if (isCurrent()) void drainQueue(modal);
      },
      onStop: () => {
        appendWorkflowStep(modal, key, 'assistant', workflowText('workflowStopped'));
        modal.querySelector('#logiAdvisorInput')?.focus();
      },
      summarize: (workflowTurn) => enqueueUserMessage(workflowTurn.label, modal, {
        displayText: workflowTurn.label, inputKind: 'guided_workflow', workflow: workflowTurn
      }),
      interpret: async (instruction) => {
        const rt = getRuntime(key);
        if (!isCurrent() || rt.processing || isChatBlockedFor(rt)) return '';
        const requestId = createRequestId();
        inputRequestId = requestId;
        const response = await requestLogiChat({
          requestId, sessionKey: key, generation: rt.generation,
          messages: [{ role: 'user', content: instruction }],
          guidedWorkflow: true, inputKind: 'workflow_input',
          logiLanguage: getPromptLang(rt.messages), surfaceId: ctx.surface?.id || ctx.payload?.surfaceId || '',
          surfaceAccess: { known: true, edit: false, navigate: false, execute: false, compare: false },
          ...buildChatMessageExtras()
        }, { isCurrent });
        if (inputRequestId !== requestId) return '';
        inputRequestId = '';
        if (!isCurrent() || !response?.ok) return '';
        applyIterationState(modal, response);
        return response.content || '';
      },
      receipt: (result) => saveGuidedWorkflowReceipt(modal, key, result)
    });
    if (opened) {
      modal.querySelector('#logiAdvisorQuickSection').hidden = true;
      modal.querySelector('#logiAdvisorSuggestions')?.setAttribute('aria-expanded', 'false');
    }
    return opened;
  } catch {
    if (isCurrent()) clearLogiWorkflow(modal);
    showToast(t('toast.fetchFailed'), 'warn');
    return false;
  }
}

// A selected action takes precedence over the current operation and queued messages.
async function replaceWithSelectedAction(modal, start) {
  if (!modal || modal._ctx?._historyOnly) return;
  const version = (modal._logiActionSelection || 0) + 1;
  modal._logiActionSelection = version;
  modal._logiReplacingAction = true;
  const key = modal._sessionKey;
  const current = () => !modal.hidden && modal._sessionKey === key && modal._logiActionSelection === version;
  try {
    stopLogiWorkflow(modal);
    await cancelActiveGeneration(modal);
    if (current()) await start(current);
  } finally {
    if (modal._logiActionSelection === version) {
      modal._logiReplacingAction = false;
      if (current()) void drainQueue(modal);
    }
  }
}

function appendWorkflowStep(modal, key, role, content, options = {}) {
  const rt = getRuntime(key);
  if (modal._sessionKey !== key || modal.hidden || rt.deleted) return;
  if (!rt.workflowSteps) rt.workflowSteps = [];
  rt.workflowSteps.push({ at: rt.messages.length, role, content, ...(options.workflowStart ? { inputKind: 'workflow_start' } : {}) });
  if (rt.workflowSteps.length > 60) rt.workflowSteps.shift();
  const home = modal.querySelector('#logiAdvisorHome');
  if (home) home.hidden = true;
  renderMessages(modal);
}

async function saveGuidedWorkflowReceipt(modal, key, result) {
  if (!key || !result?.jobId || !result.orgId) return;
  const save = async () => {
    const rt = getRuntime(key);
    if (rt.deleted) return;
    if (modal._draftSession && modal._sessionKey === key) {
      const active = await selectGlobalLogiChat({ key, generation: rt.generation }).catch(() => null);
      if (active !== key || rt.deleted) return;
      modal._draftSession = false;
    }
    const scope = logiOrgScope([result.orgId]);
    const turnId = createRequestId();
    const text = workflowText(result.status === 'queued' ? 'sent' : 'validation');
    const previous = scopedLogiReceipts(rt, scope).at(-1);
    const data = { jobId: result.jobId, orgId: result.orgId, jobKind: 'deployment',
      status: result.status, salesforceStatus: result.salesforceStatus };
    if (previous?.content === JSON.stringify(data)) return;
    rt.messages.push({ role: 'user', id: turnId, turnId, content: text, orgId: result.orgId, orgScope: scope });
    rt.messages.push({ role: 'tool', name: 'logi_operation_receipt', turnId, content: JSON.stringify(data) });
    rt.messages.push({ role: 'assistant', content: `${text} · ${result.salesforceStatus || result.status} · ${result.jobId}` });
    if (modal._sessionKey === key) {
      const home = modal.querySelector('#logiAdvisorHome');
      if (home) home.hidden = true;
    }
    await persistRuntime(key);
    refreshUiIfBound(modal, key);
  };
  if (navigator.locks?.request) await navigator.locks.request(`sfoc-logi-turn:${key}`, save);
  else await save();
}

function insertWorkflowCitations(turn, citation) {
  const body = turn.querySelector('.logi-advisor-msg-body--md');
  if (!body) return;
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, {
    acceptNode: (text) => text.parentElement.closest('pre, code, a, button') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
  });
  const matches = [];
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (/\[E\d+\]/.test(node.textContent)) matches.push(node);
  }
  for (const text of matches) {
    const fragment = document.createDocumentFragment();
    for (const part of text.textContent.split(/(\[E\d+\])/)) {
      const focus = citation.locator.get(part.slice(1, -1));
      if (!focus) { fragment.append(part); continue; }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'logi-workflow-citation';
      button.textContent = part;
      button.addEventListener('click', () => { if (citation.isCurrent()) focus(); });
      fragment.append(button);
    }
    text.replaceWith(fragment);
  }
}

function showSavedWorkflowEvidence(modal, evidence) {
  clearLogiWorkflow(modal);
  const mount = modal.querySelector('#logiAdvisorWorkflow');
  if (!mount) return;
  const panel = document.createElement('section');
  panel.className = 'logi-workflow ph-no-capture';
  const header = document.createElement('header');
  header.className = 'logi-workflow-head';
  const title = document.createElement('h3');
  title.textContent = `[${evidence.citation}] ${evidence.label}`;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'logi-workflow-button';
  close.textContent = workflowText('closed');
  close.addEventListener('click', () => clearLogiWorkflow(modal));
  header.append(title, close);
  const output = document.createElement('div');
  output.className = 'logi-workflow-output';
  const pre = document.createElement('pre');
  pre.textContent = typeof evidence.value === 'string' ? evidence.value : JSON.stringify(evidence.value, null, 2);
  output.append(pre);
  panel.append(header, output);
  mount.replaceChildren(panel);
  close.focus();
}

async function runGuidedWorkflowTurn(modal, sessionKey, requestId, turnId, workflow) {
  const rt = getRuntime(sessionKey);
  const active = () => shouldApplyTurnResult(sessionKey, turnId) && workflow.isCurrent();
  if (!active() || !await workflow.verify() || !active()) return;
  const surface = modal._ctx?.surface;
  const lang = getPromptLang(rt.messages);
  const res = await requestLogiChat({
    requestId, sessionKey, generation: rt.generation,
    messages: [{ role: 'user', content: workflow.prompt.instruction }],
    initialContext: workflow.prompt.context, guidedWorkflow: true, inputKind: 'guided_workflow',
    orgId: workflow.scope[0] || '', surfaceId: surface?.id || '', toolId: surface?.toolId || '',
    logiLanguage: lang, isNewChat: rt.isNewChat || rt.meta?.unstartedCopy,
    surfaceAccess: { known: true, edit: false, navigate: false, execute: false, compare: false },
    ...buildChatMessageExtras()
  }, { isCurrent: active });
  if (!active() || !await workflow.verify() || !active()) return;
  applyIterationState(modal, res);
  if (isUsageLimitResponse(modal, res) || isMaxIterationsResponse(modal, res)) return;
  const content = getVisibleAssistantContent(res?.content || '');
  if (!res?.ok || !content) {
    appendAssistantMessageForSession(buildLogiErrorMessage(res || {}, { t }), modal, sessionKey, { skipPersist: true });
    return;
  }
  const firstTurn = rt.isNewChat || rt.meta?.unstartedCopy;
  rt.isNewChat = false;
  if (rt.meta) rt.meta.unstartedCopy = false;
  const id = createRequestId();
  rt.workflowCitations ||= new Map();
  if (rt.workflowCitations.size >= 16) rt.workflowCitations.delete(rt.workflowCitations.keys().next().value);
  rt.workflowCitations.set(id, workflow);
  const answer = content.replace(/\[([^\]\n]+)\]\([^\n]*?\)/g, '$1');
  rt.messages.push({ role: 'assistant', id, turnId, content: answer });
  rt.contextSnapshots.push({ turnId, capturedAt: Date.now(), orgScope: logiOrgScope(workflow.scope),
    context: { ...workflow.prompt.context, guidedWorkflow: true } });
  rt.contextSnapshots = rt.contextSnapshots.slice(-16);
  if (firstTurn) void generateLogiChatTitle(modal, sessionKey, workflow.label, surface?.id, buildChatMessageExtras());
  workflow.finished(answer);
}

/** Continue a user-requested operation after a standalone page opens Workbench. */
export async function resumeLogiOperationHandoff(handoff) {
  const modal = modalEl;
  if (!modal || modal.hidden || modal._sessionKey !== handoff?.sessionKey ||
      modal._ctx?.surface?.id !== handoff.surfaceId ||
      String(modal._ctx?.payload?.orgId || '') !== handoff.orgId ||
      getRuntime(modal._sessionKey).processing || typeof handoff.text !== 'string') return false;
  await enqueueUserMessage(handoff.text, modal);
  return true;
}

export async function updateLogiAdvisorContext(ctx, { keepTurn = false } = {}) {
  const modal = modalEl;
  if (!modal || modal._logiNavigatingForOperation) return;
  const rt = modal._sessionKey && getRuntime(modal._sessionKey);
  if (rt?.activeTurnId && !keepTurn) {
    rt.messageQueue.length = 0;
    await cancelActiveGeneration(modal, { silent: true });
  }
  if (modal._ctx !== ctx) clearLogiWorkflow(modal);
  modal._ctx = ctx;
  modal._liveCtx = ctx;
  modal._pendingUndo = null;
  const undo = modal.querySelector('#logiAdvisorUndo');
  if (undo) undo.hidden = true;
  pendingLineAttachment = null;
  pendingQuoteAttachment = null;
  pendingSummaryAttachment = null;
  resetImageDraft();
  if (rt) rt.resumeSummary = null;
  if (!modal.hidden) {
    renderInputAttachments(modal);
    syncBusyUi(modal);
    renderQuickActions(modal);
    updateInputPlaceholder(modal);
    await refreshLogiAccessUi(modal);
  }
}

async function refreshConfig() {
  const refreshId = ++modelConfigRefresh;
  const res = await bg({ type: 'aiAdvisor:getConfig' });
  const availability = computeLogiAvailability(res);
  let providers = [];
  if (availability.available && availability.config?.allowedModes?.includes('byok')) {
    const response = await bg({ type: 'logi:getSettings' });
    if (response?.ok && Array.isArray(response.providers)) providers = response.providers;
  }
  if (refreshId !== modelConfigRefresh) return;
  logiAvailability = availability;
  advisorConfig = availability.config;
  modelProviders = providers;
  if (advisorConfig?.quickActionPresets?.length) {
    await refreshQuickActionPrompts();
    if (modalEl && !modalEl.hidden) renderQuickActions(modalEl);
  }

  if (!btnEl) {
    btnEl = document.getElementById('logiAdvisorBtn');
  }
  if (btnEl) {
    // code.html / health-monitor.html only create a HIDDEN bootstrap helper with this id;
    // un-hiding it left a stray "Ask Logi" button at the bottom of <body>. Only the real
    // button of apex-log-viewer.html (class .logi-advisor-btn) may ever be shown.
    if (isRealAdvisorButton(btnEl)) {
      btnEl.hidden = !shouldRevealAdvisorButton(logiAvailability, btnEl);
      // The standalone viewer does not mount the workbench SVG sprite.
      btnEl.innerHTML = LOGI_AVATAR_SVG;
      btnEl.appendChild(document.createTextNode(t('logi.framework.entry.label')));
    } else {
      btnEl.hidden = true;
    }
  }
  setLogiResumeButtonVisible(logiAvailability.showButton && isLogiSurfaceEnabled('logi.apex-log-viewer', advisorConfig));

  // Entitlement or config revoked while the panel is open: close it and render nothing.
  if (!logiAvailability.available && modalEl && !modalEl.hidden) closeLogiModal();
  else if (modalEl && !modalEl.hidden) updateLogiHeaderUi(modalEl);
}

function logiModelTone(group) {
  if (!group || group.kind === 'free') return 'free';
  const keys = modelGroups.filter((item) => item.kind !== 'free').map((item) => `${item.kind}:${item.id}`).sort();
  return String(Math.max(0, keys.indexOf(`${group.kind}:${group.id}`)) % 14);
}

function renderLogiModelOptions(modal) {
  const list = modal.querySelector('#logiAdvisorModelOptions');
  if (!list) return;
  const sections = modelGroups.map((group) => {
    if (group.kind === 'free') {
      const selected = group.models[0]?.selected === true;
      return `<div class="logi-model-group"><div class="logi-model-group-title">${escapeHtml(t('logi.framework.model.free'))}</div><button type="button" class="logi-model-option" aria-pressed="${selected}" data-model-tone="free" data-model-kind="free" data-model-group="free"><span class="logi-model-option-icon" aria-hidden="true">${LOGI_AVATAR_SVG}</span><span class="logi-model-option-copy">${escapeHtml(t('apexLogViewer.logi.modelAuto'))}</span>${selected ? '<span class="logi-model-check" aria-hidden="true">✓</span>' : ''}</button></div>`;
    }
    const models = group.models.map((model) => `<button type="button" class="logi-model-option" aria-pressed="${model.selected}" data-model-tone="${logiModelTone(group)}" data-model-kind="${escapeHtml(group.kind)}" data-model-group="${escapeHtml(group.id)}" data-model-id="${escapeHtml(model.id)}" title="${escapeHtml(model.id)}"><span class="logi-model-option-icon" aria-hidden="true">${LOGI_AVATAR_SVG}</span><span class="logi-model-option-copy">${escapeHtml(formatLogiModelLabel(model.id))}</span>${model.selected ? '<span class="logi-model-check" aria-hidden="true">✓</span>' : ''}</button>`).join('');
    const custom = group.allowCustom ? `<button type="button" class="logi-model-custom-toggle" data-model-custom="${escapeHtml(group.id)}" data-model-kind="${escapeHtml(group.kind)}">＋ ${escapeHtml(t('logi.framework.model.custom'))}</button>${customModelGroup === `${group.kind}:${group.id}` ? `<form class="logi-model-custom-form" data-model-custom-form="${escapeHtml(group.id)}" data-model-kind="${escapeHtml(group.kind)}"><input type="text" maxlength="160" autocomplete="off" aria-label="${escapeHtml(t('logi.framework.model.customPlaceholder'))}" placeholder="${escapeHtml(t('logi.framework.model.customPlaceholder'))}"/><button type="submit">${escapeHtml(t('logi.framework.model.customApply'))}</button></form>` : ''}` : '';
    return `<div class="logi-model-group"><div class="logi-model-group-title">${escapeHtml(group.name)}</div>${models}${custom}</div>`;
  });
  list.innerHTML = sections.length ? sections.join('') : `<p class="logi-model-empty">${escapeHtml(t('logi.framework.model.empty'))}</p>`;
}

/** Displays provider and model as one control; no separate mode badge. */
function updateLogiHeaderUi(modal) {
  const trigger = modal.querySelector('#logiAdvisorModel');
  if (!trigger) return;
  const cfg = advisorConfig || {};
  modelGroups = buildLogiModelGroups(cfg, modelProviders);
  const activeGroup = modelGroups.find((group) => group.models.some((model) => model.selected));
  const activeModel = activeGroup?.models.find((model) => model.selected);
  const byok = cfg.logiMode === 'byok' && cfg.modeFallback !== true;
  const provider = byok ? (activeGroup?.name || cfg.activeProvider || t('logi.framework.model.byok')) : t('logi.framework.model.free');
  const model = byok
    ? formatLogiModelLabel(activeModel?.id || cfg.userSettings?.logiSelectedByokModel || cfg.modelPickerOptions?.[0] || '') || t('apexLogViewer.logi.modelAuto')
    : t('apexLogViewer.logi.modelAuto');
  trigger.dataset.mode = byok ? 'byok' : 'free';
  trigger.dataset.modelTone = byok ? logiModelTone(activeGroup || { kind: 'provider', id: cfg.userSettings?.logiProviderId || '' }) : 'free';
  trigger.querySelector('.logi-model-trigger-name').textContent = model;
  trigger.setAttribute('aria-label', `${t('logi.framework.model.title')}: ${provider}, ${model}`);
  trigger.title = `${provider} · ${model}`;
  trigger.disabled = modelSwitching || isModalBusy(modal);
  renderLogiModelOptions(modal);
}

function buildChatMessageExtras() {
  // The picker persists a model per provider. Resolve it in the background at send time,
  // so a provider changed elsewhere cannot receive a stale model from this panel.
  return {};
}

function closeLogiModelMenu(modal, { focus = false } = {}) {
  const menu = modal?.querySelector('#logiAdvisorModelMenu');
  const trigger = modal?.querySelector('#logiAdvisorModel');
  if (menu) menu.hidden = true;
  trigger?.setAttribute('aria-expanded', 'false');
  if (focus) trigger?.focus();
}

async function selectLogiModel(modal, group, modelId, { custom = false } = {}) {
  if (modelSwitching || isModalBusy(modal) || !group) return;
  if (custom && !group.allowCustom) return;
  if (!custom && group.kind !== 'free' && !group.models.some((model) => model.id === modelId)) return;
  const payload = logiModelSelectionPayload(group, modelId);
  const error = modal.querySelector('#logiAdvisorModelError');
  if (!payload) {
    if (error) { error.textContent = t('logi.framework.model.invalid'); error.hidden = false; }
    return;
  }
  modelSwitching = true;
  let restoreFocus = false;
  if (error) error.hidden = true;
  modal.querySelector('#logiAdvisorModelMenu')?.setAttribute('aria-busy', 'true');
  syncBusyUi(modal);
  try {
    const response = await bg({ type: 'aiAdvisor:saveSettings', ...payload });
    if (!response?.ok || !response.config) throw new Error('LOGI_MODEL_SWITCH_FAILED');
    modelConfigRefresh += 1;
    advisorConfig = response.config;
    updateLogiHeaderUi(modal);
    const activeProvider = advisorConfig.userSettings?.logiProviderId || '';
    if ((payload.logiMode === 'free' && advisorConfig.logiMode !== 'free') ||
        (payload.logiMode === 'byok' && (advisorConfig.logiMode !== 'byok' || advisorConfig.modeFallback || activeProvider !== (payload.logiProviderId || '')))) {
      throw new Error('LOGI_MODEL_SWITCH_FAILED');
    }
    closeLogiModelMenu(modal);
    restoreFocus = true;
    customModelGroup = '';
  } catch {
    if (error) { error.textContent = t('logi.framework.model.error'); error.hidden = false; }
  } finally {
    modelSwitching = false;
    modal.querySelector('#logiAdvisorModelMenu')?.removeAttribute('aria-busy');
    updateLogiHeaderUi(modal);
    syncBusyUi(modal);
    if (restoreFocus && !modal.hidden) modal.querySelector('#logiAdvisorModel')?.focus();
  }
}

/**
 * @param {Record<string, import('../../../shared/logi/logiAdvisorSession.js').LogiAdvisorSession> | undefined} store
 */
async function onLogiSessionsStorageChanged(store) {
  if (!modalEl?._sessionKey) return;
  const sessionKey = modalEl._sessionKey;
  const saved = store?.[sessionKey] || await readLogiSession(sessionKey);
  if (!saved || modalEl._sessionKey !== sessionKey) return;

  const rt = getRuntime(sessionKey);
  if (saved.owner === logiPageOwner || rt.activeTurnId || rt.deleted || (saved.generation || 0) !== rt.generation) return;
  applySavedToRuntime(saved, rt);
  rt.processing = saved.pending === true;
  if (!rt.processing) stopSessionPoll();

  if (modalEl.hidden) {
    setLogiButtonBadge(true);
    return;
  }

  if (boundSessionKey === sessionKey) {
    bindSession(sessionKey);
    refreshUiForSession(modalEl, sessionKey);
  }
}

async function syncGlobalLogiConversation() {
  const modal = modalEl;
  if (!modal?._ctx) return;
  const { key, generation } = await readGlobalLogiChat();
  if (modal._historyGeneration !== generation) {
    modal.dispatchEvent(new Event('sfoc-logi-approval-cancel'));
    for (const rt of sessionRuntimes.values()) {
      rt.deleted = true;
      rt.cancelRequested = true;
      rt.messageQueue.length = 0;
      if (rt.activeRequestId) void bg({ type: 'aiAdvisor:cancel', requestId: rt.activeRequestId });
    }
    sessionRuntimes.clear();
    stopSessionPoll();
    const input = modal.querySelector('#logiAdvisorInput');
    if (input) input.value = '';
  }
  if (!modal.hidden && (modal._historyGeneration !== generation || (!modal._draftSession && key && key !== modal._sessionKey))) {
    await openLogiModal(modal._ctx, { preserveDraft: modal._historyGeneration === generation });
  }
}

const LOGI_ACCESS_ICONS = Object.freeze({
  read: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  edit: '<path d="m4 20 4-.8L19 8.2 15.8 5 4.8 16 4 20Z"/><path d="m14.5 6.3 3.2 3.2"/>',
  confirm: '<path d="M12 3 5 6v5c0 4.5 2.8 7.8 7 10 4.2-2.2 7-5.5 7-10V6l-7-3Z"/><path d="m9 12 2 2 4-4"/>',
  sandbox: '<path d="m13 2-8 12h6l-1 8 9-12h-6V2Z"/>',
  custom: '<path d="M4 7h10M18 7h2M4 17h2m4 0h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  unavailable: '<path d="M12 3 5 6v5c0 4.5 2.8 7.8 7 10 4.2-2.2 7-5.5 7-10V6l-7-3Z"/><path d="M9 9l6 6m0-6-6 6"/>'
});

function logiRecordScope(modal, ctx = modal._ctx) {
  return {
    sessionKey: modal._sessionKey,
    surfaceId: ctx?.surface?.id || ctx?.payload?.surfaceId,
    orgIds: JSON.parse(contextOrgScope(ctx))
  };
}

function rememberRecordShare(runtime, share) {
  if (!share) return;
  const user = runtime.messages.findLast((message) => message.role === 'user');
  if (!user) return;
  user.recordShares ||= [];
  if (!user.recordShares.some(({ token }) => token === share.token)) user.recordShares.push(share);
}

function recordSampleReviewer(modal, sessionKey, isCurrent) {
  return async ({ scope, access, preview }) => {
    if (modal.hidden || modal._sessionKey !== sessionKey || !isCurrent()) return null;
    const turnId = getRuntime(sessionKey).activeTurnId;
    if (turnId) clearTurnTimeout(sessionKey);
    const body = chatNode('div', null, 'logi-library-body');
    const orgs = scope.orgIds.map((id) => resolveSfocOrgConfirmationContext(id).label).join(' · ');
    body.append(chatNode('p', orgs), chatNode('p', t('logi.privacy.recordData.body', { max: 50 })));
    const sample = chatNode('pre', JSON.stringify(preview.context, null, 2), 'logi-context-preview');
    sample.tabIndex = 0;
    body.append(sample);
    const model = modal.querySelector('#logiAdvisorModel')?.title;
    if (model) body.append(chatNode('p', model));
    const dialog = logiDialog(lt('recordPolicy'), body);
    return new Promise((resolve) => {
      const cancel = () => { if (dialog.open) dialog.close(); };
      let accepted = false;
      body.append(chatButton(lt('recordOff'), cancel), chatButton(lt('recordShare'), () => { accepted = true; cancel(); }));
      modal.addEventListener('sfoc-logi-approval-cancel', cancel, { once: true });
      dialog.addEventListener('close', async () => {
        modal.removeEventListener('sfoc-logi-approval-cancel', cancel);
        const grant = accepted && isCurrent() && !modal.hidden && modal._sessionKey === sessionKey
          ? await setLogiRecordGrant(scope, access.key, true) : null;
        if (turnId && isCurrent()) startTurnTimeout(sessionKey, turnId, modal, LOGI_TURN_TIMEOUT_MS);
        resolve(grant);
      }, { once: true });
    });
  };
}

async function openLogiContext(modal) {
  const ctx = modal._ctx;
  const scope = logiRecordScope(modal, ctx);
  const access = await readLogiRecordAccess(scope);
  if (modal._ctx !== ctx || modal.hidden || modal._sessionKey !== scope.sessionKey) return;
  const body = chatNode('div', null, 'logi-library-body');
  const title = ctx.payload?.title || ctx.surface?.toolId || 'Logi';
  const orgs = scope.orgIds.map((id) => resolveSfocOrgConfirmationContext(id).label).join(' · ');
  body.append(chatNode('p', [title, orgs].filter(Boolean).join(' · ')));
  const prepared = modal._logiPreparedContext;
  const matches = prepared?.sessionKey === scope.sessionKey && prepared.surfaceId === scope.surfaceId &&
    prepared.orgScope === logiOrgScope(scope.orgIds) && prepared.contextRef === ctx;
  if (matches) {
    const { initialContext } = prepared;
    const partial = initialContext?.contextMeta?.truncated || initialContext?.contextMeta?.droppedRecordData || initialContext?.partial;
    body.append(chatNode('p', lt(ctx._historyOnly || prepared.historyReadOnly ? 'contextHistorical' : initialContext?.context?.available === false ? 'contextUnavailable'
      : partial ? 'contextPartial' : 'contextCurrent')));
    if (partial) body.append(chatNode('p', lt('contextOmitted')));
    if (!prepared.recordShares?.length || await validLogiRecordShares(scope.sessionKey, prepared.recordShares)) {
      const displayed = prepared.toolResults.length ? { ...initialContext, toolResults: prepared.toolResults } : initialContext;
      const preview = chatNode('pre', JSON.stringify(displayed, null, 2), 'logi-context-preview');
      preview.tabIndex = 0;
      body.append(preview);
    } else body.append(chatNode('p', lt('recordChanged')));
  } else {
    body.append(chatNode('p', lt(ctx._historyOnly ? 'contextHistorical' : 'contextPending')));
  }
  if (access.grant) {
    body.append(chatButton(lt('recordRevoke'), async () => {
      await setLogiRecordGrant(scope, access.key, false);
      dialog.close();
      if (modal._ctx === ctx && modal._sessionKey === scope.sessionKey && isModalBusy(modal)) await cancelActiveGeneration(modal);
    }));
  }
  const dialog = logiDialog(lt('context'), body);
}

async function refreshLogiAccessUi(modal) {
  if (!modal) return;
  const ctx = modal._ctx;
  const orgId = String(ctx?.payload?.orgId || '');
  const { ok, settings } = await loadLogiAccessSettings();
  if (modal._ctx !== ctx) return;
  const org = settings.orgs[orgId] || {};
  const preset = ok ? getLogiAccessPreset(settings, orgId) : 'unavailable';
  const trigger = modal.querySelector('.logi-advisor-access-trigger');
  const label = t(`logi.framework.access.mode.${preset}`);
  if (trigger) {
    trigger.dataset.mode = preset;
    trigger.setAttribute('aria-label', `${t('logi.framework.access.title')}: ${label}`);
    trigger.title = `${t('logi.framework.access.title')}: ${label}`;
    const icon = trigger.querySelector('svg');
    if (icon) icon.innerHTML = LOGI_ACCESS_ICONS[preset] || LOGI_ACCESS_ICONS.unavailable;
    const text = trigger.querySelector('.logi-advisor-access-label');
    if (text) text.textContent = label;
  }
  const custom = modal.querySelector('#logiAdvisorAccessCustom');
  if (custom) custom.hidden = preset !== 'custom';
  for (const input of modal.querySelectorAll('[data-logi-preset]')) {
    input.checked = input.dataset.logiPreset === preset;
    input.disabled = !ok || (!orgId && ['confirm', 'sandbox'].includes(input.dataset.logiPreset));
  }
  const orgLabel = modal.querySelector('#logiAdvisorAccessOrg');
  if (orgLabel) orgLabel.textContent = orgId
    ? `${t('logi.framework.access.org')} · ${resolveSfocOrgConfirmationContext(orgId).label}`
    : t('logi.framework.access.noOrg');
  const recordPolicy = modal.querySelector('#logiAdvisorRecordPolicy');
  if (recordPolicy) {
    recordPolicy.disabled = !ok || !orgId;
    recordPolicy.value = orgId && allowsLogiRecordSamples(settings, orgId) ? 'ask' : 'off';
  }
  const context = modal.querySelector('#logiAdvisorContext');
  if (context) {
    const tool = ctx?.payload?.title || ctx?.surface?.toolId;
    const labels = JSON.parse(contextOrgScope(ctx)).map((id) => resolveSfocOrgConfirmationContext(id).label);
    context.textContent = [lt('context'), tool && tool !== 'Logi' ? tool : ''].filter(Boolean).join(' · ');
    context.title = [lt('context'), tool, ...labels].filter(Boolean).join(' · ');
    context.setAttribute('aria-label', context.title);
  }
  for (const input of modal.querySelectorAll('[data-logi-access]')) {
    const field = input.dataset.logiAccess;
    const isUi = field === 'edit' || field === 'navigate';
    input.checked = isUi ? settings.ui[field] === true : org[field] === true;
    input.disabled = !ok || (!isUi && !orgId) || (field === 'autoWarning' && !org.warning) || (field === 'autoRed' && !org.red);
  }
}

function ensureModal() {
  if (modalEl) return modalEl;
  modalEl = document.createElement('div');
  modalEl.className = 'logi-advisor-modal ph-no-capture';
  modalEl.hidden = true;
  chrome?.storage?.onChanged?.addListener((changes, area) => {
    if (area === 'local' && changes[LOGI_SESSION_STORAGE_KEY]) {
      void onLogiSessionsStorageChanged(changes[LOGI_SESSION_STORAGE_KEY].newValue).catch(() => {});
    } else if (area === 'local' && changes[LOGI_GLOBAL_CHAT_KEY]?.newValue?.key === modalEl._sessionKey) {
      void onLogiSessionsStorageChanged().catch(() => {});
    }
    if (area === 'local' && (changes[LOGI_GLOBAL_CHAT_KEY] || changes[LOGI_HISTORY_GENERATION_KEY])) {
      void syncGlobalLogiConversation().catch(() => {});
    }
    if (area === 'local' && !modalEl.hidden && (changes[LOGI_USER_SETTINGS_KEY] || changes[LOGI_RECORD_PROVIDER_KEY])) {
      void refreshConfig();
    }
    if (area === 'local' && changes[LOGI_QUICK_ACTION_PROMPTS_KEY] && !modalEl.hidden) {
      void refreshQuickActionPrompts().then(() => { if (!modalEl.hidden) renderQuickActions(modalEl); });
    }
    const recordAccessChanged = area === 'local' && (changes[LOGI_ACCESS_SETTINGS_KEY] || changes[LOGI_USER_SETTINGS_KEY] || changes[LOGI_RECORD_PROVIDER_KEY]) ||
      area === 'session' && Object.keys(changes).some((key) => key.startsWith(LOGI_RECORD_GRANT_PREFIX));
    const key = modalEl._sessionKey;
    const runtime = key && getRuntime(key);
    if (recordAccessChanged && runtime?.activeTurnId) {
      const { activeTurnId } = runtime;
      const shares = runtime.messages.findLast(({ role }) => role === 'user')?.recordShares || [];
      if (shares.length) void validLogiRecordShares(key, shares).then(async (valid) => {
        if (valid || modalEl._sessionKey !== key || runtime.activeTurnId !== activeTurnId) return;
        await cancelActiveGeneration(modalEl, { silent: true });
        showToast(lt('recordChanged'), 'info');
      });
    }
  });
  modalEl.innerHTML = `
    <div class="logi-advisor-backdrop" data-close="1"></div>
    <div class="logi-advisor-dialog" role="dialog" aria-modal="true" aria-labelledby="logiAdvisorTitle">
      <div class="logi-advisor-resize" id="logiAdvisorResize" aria-hidden="true"></div>
      <header class="logi-advisor-header">
        <span class="logi-advisor-avatar">${LOGI_AVATAR_SVG}</span>
        <div class="logi-advisor-header-text">
          <div class="logi-advisor-heading">
            <h2 id="logiAdvisorTitle"></h2>
          </div>
          <button type="button" class="logi-advisor-context-button" id="logiAdvisorContext">${escapeHtml(lt('context'))}</button>
        </div>
        <div class="logi-advisor-header-actions">
          <button type="button" class="logi-advisor-header-btn logi-advisor-header-icon" id="logiAdvisorNewChat" aria-label="${escapeHtml(t('logi.framework.chat.new'))}" title="${escapeHtml(t('logi.framework.chat.new'))}"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M16 5h6M19 2v6"/></svg></button>
          <button type="button" class="logi-advisor-header-btn logi-advisor-header-icon" id="logiAdvisorHistoryBtn" aria-label="${escapeHtml(t('logi.framework.history.title'))}" title="${escapeHtml(t('logi.framework.history.title'))}" aria-expanded="false" aria-controls="logiAdvisorHistory"></button>
          <details class="logi-advisor-options">
            <summary class="logi-advisor-header-icon" aria-label="${escapeHtml(t('logi.framework.chat.options'))}" title="${escapeHtml(t('logi.framework.chat.options'))}"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg></summary>
            <div class="logi-advisor-options-menu">
              <button type="button" class="logi-advisor-header-btn" id="logiAdvisorDockToggle"></button>
            </div>
          </details>
          <div class="logi-advisor-close-group">
            <button type="button" class="logi-advisor-close" data-close="1" aria-label="${escapeHtml(t('logi.ui.close'))}">×</button>
            <span class="logi-advisor-beta" id="logiAdvisorBeta" hidden></span>
          </div>
        </div>
      </header>
      <section id="logiAdvisorHistory" class="logi-history ph-no-capture" aria-label="${escapeHtml(t('logi.framework.history.title'))}" hidden><div class="logi-history-heading"><strong>${escapeHtml(t('logi.framework.history.title'))}</strong><button type="button" id="logiAdvisorHistoryClose" aria-label="${escapeHtml(t('logi.ui.close'))}"></button></div><div class="logi-history-list" id="logiAdvisorHistoryList"></div></section>
      <div id="logiAdvisorHistoryNotice" class="logi-history-notice" role="note" hidden>${escapeHtml(t('logi.framework.history.archived'))}</div>
      <div class="logi-advisor-messages ph-no-capture" id="logiAdvisorMessages">
        <section class="logi-home" id="logiAdvisorHome" hidden>
          <div class="logi-home-heading" id="logiAdvisorHomeHeading"></div>
          <div id="logiAdvisorRecentChats" class="logi-home-recent"></div>
          <button type="button" class="logi-home-all" id="logiAdvisorViewAll"></button>
          <div class="logi-home-mark" aria-hidden="true">${LOGI_AVATAR_SVG}</div>
        </section>
        <div class="logi-advisor-message-list" id="logiAdvisorMessageList"></div>
        <div id="logiAdvisorWorkflow"></div>
        <div class="logi-advisor-feedback-mount" id="logiAdvisorFeedback" aria-live="polite"></div>
      </div>
      <div class="logi-advisor-approval-mount ph-no-capture" id="logiAdvisorApproval" aria-live="polite"></div>
      <footer class="logi-advisor-footer">
      <div class="logi-advisor-quick-section" id="logiAdvisorQuickSection" hidden>
        <button type="button" class="logi-advisor-quick-toggle" id="logiAdvisorQuickToggle" aria-expanded="true">
          <span class="logi-advisor-quick-toggle-lead">
            ${QUICK_ACTIONS_ICON_SVG}
            <span class="logi-advisor-quick-toggle-label" id="logiAdvisorQuickToggleLabel"></span>
          </span>
          <span class="logi-advisor-quick-close-icon" aria-hidden="true">×</span>
        </button>
        <div class="logi-advisor-quick-panel" id="logiAdvisorQuickPanel">
          <div class="logi-suggestions-tabs" role="tablist" aria-label="${escapeHtml(workflowText('suggestions'))}">
            <button type="button" role="tab" id="logiQuickTab" aria-selected="true" aria-controls="logiQuickTabPanel">${escapeHtml(t('apexLogViewer.logi.quickActions'))}</button>
            <button type="button" role="tab" id="logiWorkflowsTab" aria-selected="false" aria-controls="logiWorkflowsPanel" tabindex="-1">${escapeHtml(workflowText('workflows'))}</button>
          </div>
          <div role="tabpanel" id="logiQuickTabPanel" aria-labelledby="logiQuickTab">
            <div class="logi-advisor-quick" id="logiAdvisorQuick"></div>
            <div class="logi-quick-management">
              <button type="button" id="logiAdvisorQuickAdd"></button>
              <button type="button" id="logiAdvisorQuickImport"></button>
              <button type="button" id="logiAdvisorQuickExport"></button>
              <input type="file" id="logiAdvisorQuickImportFile" accept=".json,application/json" hidden>
            </div>
          </div>
          <div role="tabpanel" id="logiWorkflowsPanel" aria-labelledby="logiWorkflowsTab" hidden>
            <div class="logi-advisor-quick logi-workflow-cards" id="logiWorkflowCards"></div>
          </div>
        </div>
      </div>
        <button type="button" class="logi-advisor-undo" id="logiAdvisorUndo" hidden></button>
        <div class="logi-advisor-line-attach" id="logiAdvisorLineAttach" hidden></div>
        <div class="logi-advisor-queue-wrap" id="logiAdvisorQueue" hidden>
          <span class="logi-advisor-queue-summary" id="logiAdvisorQueueSummary"></span>
          <ul class="logi-advisor-queue-list" id="logiAdvisorQueueList"></ul>
        </div>
        <div class="logi-advisor-composer">
          <div id="logiAdvisorImages" hidden></div>
          <textarea id="logiAdvisorInput" class="logi-advisor-input" rows="2"></textarea>
          <div class="logi-advisor-input-row">
            <button type="button" class="logi-advisor-suggestions-button" id="logiAdvisorSuggestions" aria-expanded="false" aria-controls="logiAdvisorQuickSection" aria-label="${escapeHtml(workflowText('suggestions'))}" title="${escapeHtml(workflowText('suggestions'))}">${QUICK_ACTIONS_WRENCH_SVG}<span class="logi-advisor-suggestions-label">${escapeHtml(workflowText('suggestions'))}</span></button>
            <details class="logi-advisor-access" id="logiAdvisorAccess">
              <summary class="logi-advisor-access-trigger" aria-label="${escapeHtml(t('logi.framework.access.title'))}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LOGI_ACCESS_ICONS.edit}</svg><span class="logi-advisor-access-label">${escapeHtml(t('logi.framework.access.mode.edit'))}</span><svg class="logi-advisor-access-chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary>
              <div class="logi-advisor-access-menu">
                <strong>${escapeHtml(t('logi.framework.access.title'))}</strong>
                <span class="logi-advisor-access-caption" id="logiAdvisorAccessOrg"></span>
                <fieldset class="logi-advisor-access-presets" id="logiAdvisorAccessPresets" aria-label="${escapeHtml(t('logi.framework.access.title'))}">
                  ${['read', 'edit', 'confirm', 'sandbox'].map((preset) => `<label class="logi-advisor-access-preset" data-preset="${preset}"><input type="radio" name="logi-access-preset" data-logi-preset="${preset}" /><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LOGI_ACCESS_ICONS[preset]}</svg><span><b>${escapeHtml(t(`logi.framework.access.mode.${preset}`))}</b><small>${escapeHtml(t(`logi.framework.access.mode.${preset}Desc`))}</small></span></label>`).join('')}
                </fieldset>
                <p id="logiAdvisorAccessCustom" hidden>${escapeHtml(t('logi.framework.access.mode.custom'))}</p>
                <p>${escapeHtml(t('logi.framework.access.scopeHint'))}</p>
                <details class="logi-advisor-access-advanced"><summary>${escapeHtml(t('logi.framework.access.advanced'))}</summary>
                <span class="logi-advisor-access-caption">${escapeHtml(t('logi.framework.access.profile'))}</span>
                <fieldset class="logi-advisor-access-fields" id="logiAdvisorAccessFields">
                  <label><input type="checkbox" data-logi-access="edit" /><span>${escapeHtml(t('logi.framework.access.edit'))}</span></label>
                  <label><input type="checkbox" data-logi-access="navigate" /><span>${escapeHtml(t('logi.framework.access.navigate'))}</span></label>
                  <span class="logi-advisor-access-caption">${escapeHtml(t('logi.framework.access.org'))}</span>
                  <label><input type="checkbox" data-logi-access="compare" /><span>${escapeHtml(t('logi.framework.access.compare'))}</span></label>
                  <label><input type="checkbox" data-logi-access="warning" /><span>${escapeHtml(t('logi.framework.execution.warning'))}</span></label>
                  <label class="logi-advisor-access-sub"><input type="checkbox" data-logi-access="autoWarning" /><span>${escapeHtml(t('logi.framework.execution.autoWarning'))}</span></label>
                  <label><input type="checkbox" data-logi-access="red" /><span>${escapeHtml(t('logi.framework.execution.red'))}</span></label>
                  <label class="logi-advisor-access-sub"><input type="checkbox" data-logi-access="autoRed" /><span>${escapeHtml(t('logi.framework.execution.autoRed'))}</span></label>
                  <label class="logi-record-policy"><span>${escapeHtml(lt('recordPolicy'))}</span>
                    <select id="logiAdvisorRecordPolicy"><option value="off">${escapeHtml(lt('recordOff'))}</option><option value="ask">${escapeHtml(lt('recordAsk'))}</option></select>
                  </label>
                </fieldset>
                </details>
                <p>${escapeHtml(t('logi.framework.access.note'))}</p>
              </div>
            </details>
            <span class="logi-advisor-composer-spacer"></span>
            <div class="logi-model-picker" id="logiAdvisorModelPicker">
              <button type="button" class="logi-model-trigger" id="logiAdvisorModel" aria-haspopup="dialog" aria-expanded="false" aria-controls="logiAdvisorModelMenu">
                <span class="logi-model-trigger-icon" aria-hidden="true">${LOGI_AVATAR_SVG}</span>
                <span class="logi-model-trigger-name"></span>
                <svg class="logi-model-trigger-chevron" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
              </button>
              <div id="logiAdvisorModelMenu" class="logi-model-menu" role="dialog" aria-label="${escapeHtml(t('logi.framework.model.title'))}" hidden>
                <div class="logi-model-menu-head"><strong>${escapeHtml(t('logi.framework.model.title'))}</strong></div>
                <div id="logiAdvisorModelOptions" class="logi-model-options" role="group" aria-label="${escapeHtml(t('logi.framework.model.title'))}"></div>
                <p id="logiAdvisorModelError" class="logi-model-error" role="status" hidden></p>
              </div>
            </div>
            <span class="logi-advisor-submit-control" data-mode="send">
              <button type="button" id="logiAdvisorSend" class="logi-advisor-send"></button>
              <button type="button" id="logiAdvisorStop" class="logi-advisor-stop" hidden></button>
            </span>
          </div>
        </div>
        <div class="logi-advisor-footer-meta">
          <details class="logi-advisor-usage" id="logiAdvisorUsage">
            <summary class="logi-advisor-usage-button" id="logiAdvisorUsageButton" aria-label="${escapeHtml(t('logi.framework.usage.open'))}">
              <span class="logi-advisor-usage-ring" aria-hidden="true"><span></span></span>
              <span class="logi-advisor-chats-remaining" id="logiAdvisorChatsRemaining" hidden></span>
              <span class="logi-advisor-usage-separator" id="logiAdvisorUsageSeparator" aria-hidden="true" hidden>·</span>
              <span class="logi-advisor-iterations" id="logiAdvisorIterations"></span>
              <svg class="logi-advisor-usage-chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>
            </summary>
            <div class="logi-advisor-usage-details" id="logiAdvisorUsageDetails"></div>
          </details>
        </div>
      </footer>
    </div>`;
  document.body.appendChild(modalEl);
  setupLogiConversationControls(modalEl);
  setupLogiFeedbackSurvey(modalEl);
  void ensureWorkbenchIconSprite();
  modalEl.querySelector('#logiAdvisorHistoryBtn')?.append(createIcon(ACTION_ICONS.history, { size: 20 }));
  modalEl.querySelector('#logiAdvisorHistoryClose')?.append(createIcon(ACTION_ICONS.close, { size: 16 }));
  modalEl.querySelector('#logiAdvisorContext').addEventListener('click', () => void openLogiContext(modalEl));
  modalEl.querySelector('#logiAdvisorQuickAdd').addEventListener('click', () => openQuickActionCreateModal(modalEl));
  modalEl.querySelector('#logiAdvisorQuickExport').addEventListener('click', exportQuickActionPrompts);
  const promptImport = modalEl.querySelector('#logiAdvisorQuickImportFile');
  modalEl.querySelector('#logiAdvisorQuickImport').addEventListener('click', () => promptImport.click());
  promptImport.addEventListener('change', () => void importQuickActionPromptsFromFile(promptImport));
  modalEl.querySelector('#logiAdvisorRecordPolicy').addEventListener('change', async (event) => {
    const orgId = String(modalEl._ctx?.payload?.orgId || '');
    if (!await saveLogiRecordSamplePolicy(orgId, event.target.value === 'ask')) showToast(t('logi.framework.access.saveError'), 'error');
    await refreshLogiAccessUi(modalEl);
  });
  modalEl.querySelector('#logiAdvisorAccessPresets')?.addEventListener('change', async (event) => {
    const preset = event.target?.dataset?.logiPreset;
    if (!preset) return;
    const orgId = String(modalEl._ctx?.payload?.orgId || '');
    const presets = modalEl.querySelector('#logiAdvisorAccessPresets');
    const fields = modalEl.querySelector('#logiAdvisorAccessFields');
    if (presets) presets.disabled = true;
    if (fields) fields.disabled = true;
    const saved = await saveLogiAccessPreset({ orgId, preset });
    if (presets) presets.disabled = false;
    if (fields) fields.disabled = false;
    if (!saved) showToast(t('logi.framework.access.saveError'), 'error');
    await refreshLogiAccessUi(modalEl);
  });
  modalEl.querySelector('#logiAdvisorAccessFields')?.addEventListener('change', async (event) => {
    const input = event.target;
    const field = input?.dataset?.logiAccess;
    if (!field) return;
    const orgId = String(modalEl._ctx?.payload?.orgId || '');
    const fields = modalEl.querySelector('#logiAdvisorAccessFields');
    if (fields) fields.disabled = true;
    const saved = await saveLogiAccessSetting({ orgId, field, value: input.checked });
    if (fields) fields.disabled = false;
    if (!saved) showToast(t('logi.framework.access.saveError'), 'error');
    await refreshLogiAccessUi(modalEl);
  });
  chrome.storage?.onChanged?.addListener?.((changes, area) => {
    if (area === 'local' && changes[LOGI_ACCESS_SETTINGS_KEY] && modalEl && !modalEl.hidden) void refreshLogiAccessUi(modalEl);
  });
  modalEl.querySelector('#logiAdvisorSuggestions')?.addEventListener('click', () => {
    if (modalEl._ctx?._historyOnly) { showToast(t('logi.framework.history.archived'), 'info'); return; }
    const section = modalEl.querySelector('#logiAdvisorQuickSection');
    const button = modalEl.querySelector('#logiAdvisorSuggestions');
    if (!section) return;
    const open = section.hidden;
    section.hidden = !open;
    if (open) setQuickActionsCollapsed(modalEl, false);
    button?.setAttribute('aria-expanded', String(open));
  });
  const suggestionTabs = [...modalEl.querySelectorAll('.logi-suggestions-tabs [role=tab]')];
  const selectSuggestionTab = (next) => {
    for (const tab of suggestionTabs) {
      const selected = tab === next;
      tab.tabIndex = selected ? 0 : -1;
      tab.setAttribute('aria-selected', String(selected));
      modalEl.querySelector('#' + tab.getAttribute('aria-controls')).hidden = !selected;
    }
  };
  for (const tab of suggestionTabs) {
    tab.addEventListener('click', () => selectSuggestionTab(tab));
    tab.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === 'Home' ? suggestionTabs[0] : event.key === 'End' ? suggestionTabs.at(-1)
        : suggestionTabs.find((item) => item !== tab);
      selectSuggestionTab(next);
      next.focus();
    });
  }

  void loadPanelLayout().then(() => applyPanelLayout(modalEl));

  modalEl.querySelectorAll('[data-close]').forEach((el) => {
    el.addEventListener('click', () => {
      if (panelLayout.mode === 'docked' && el.classList.contains('logi-advisor-backdrop')) {
        return;
      }
      closeLogiModal();
    });
  });
  async function startNewChat() {
    const oldKey = modalEl?._sessionKey || boundSessionKey;
    const liveCtx = modalEl?._liveCtx || modalEl?._ctx;
    if (!oldKey || !liveCtx || isModalBusy(modalEl)) return;
    closeLogiHistory(modalEl);
    const key = createLogiSessionKey('global');
    if (!(await selectGlobalLogiChat({ key, generation: modalEl._historyGeneration }).catch(() => null))) {
      showToast(t('logi.framework.history.saveError'), 'error');
      return;
    }
    const rt = createRuntime();
    rt.generation = modalEl._historyGeneration;
    rt.meta = buildSessionMeta(liveCtx);
    rt.lastCtx = liveCtx;
    sessionRuntimes.set(key, rt);
    clearLogiWorkflow(modalEl);
    modalEl._ctx = liveCtx;
    modalEl._sessionKey = key;
    modalEl._draftSession = false;
    const notice = modalEl.querySelector('#logiAdvisorHistoryNotice');
    if (notice) notice.hidden = true;
    modalEl._pendingUndo = null;
    const undoBtn = modalEl.querySelector('#logiAdvisorUndo');
    if (undoBtn) undoBtn.hidden = true;
    bindSession(key);
    pendingLineAttachment = null;
    pendingQuoteAttachment = null;
    pendingSummaryAttachment = null;
    resetImageDraft();
    renderInputAttachments(modalEl);
    const input = modalEl.querySelector('#logiAdvisorInput');
    if (input) input.value = '';
    updateInputPlaceholder(modalEl);
    const suggestions = modalEl.querySelector('#logiAdvisorQuickSection');
    if (suggestions) suggestions.hidden = false;
    applyQuickActionsCollapsed(modalEl, false);
    modalEl.querySelector('#logiAdvisorSuggestions')?.setAttribute('aria-expanded', 'true');
    refreshUiForSession(modalEl, key);
    modalEl.querySelector('#logiAdvisorInput')?.focus();
    trackLogiUi('new_chat', { sfoc_surface: modalEl?._ctx?.surface?.id || '' });
    return true;
  }
  modalEl._startNewChat = startNewChat;
  modalEl.querySelector('#logiAdvisorNewChat')?.addEventListener('click', startNewChat);
  modalEl.querySelector('#logiAdvisorHistoryBtn')?.addEventListener('click', () => { void toggleLogiHistory(modalEl); });
  modalEl.querySelector('#logiAdvisorViewAll')?.addEventListener('click', () => { void toggleLogiHistory(modalEl); });
  modalEl.querySelector('#logiAdvisorRecentChats')?.addEventListener('click', (event) => {
    const item = event.target?.closest?.('[data-logi-history-key]');
    if (item) void openLogiHistoryEntry(modalEl, item.dataset.logiHistoryKey);
  });
  modalEl.querySelector('#logiAdvisorHistoryClose')?.addEventListener('click', () => closeLogiHistory(modalEl, true));
  modalEl.querySelector('#logiAdvisorHistoryList')?.addEventListener('click', (event) => {
    const action = event.target?.closest?.('[data-logi-history-action]');
    if (action) { void editLogiHistoryEntry(modalEl, action.dataset.logiHistoryKey, action.dataset.logiHistoryAction); return; }
    const item = event.target?.closest?.('[data-logi-history-key]');
    if (item) void openLogiHistoryEntry(modalEl, item.dataset.logiHistoryKey, item.dataset.logiJumpId);
  });
  modalEl.querySelector('#logiAdvisorUndo')?.addEventListener('click', async () => {
    const undo = modalEl?._pendingUndo;
    if (!undo?.surface || typeof undo.surface.onUndo !== 'function') return;
    if (undo.surface !== modalEl._ctx?.surface) return;
    const ok = await Promise.resolve().then(() => undo.surface.onUndo()).catch(() => false);
    if (ok) {
      modalEl._pendingUndo = null;
      const button = modalEl.querySelector('#logiAdvisorUndo');
      if (button) button.hidden = true;
      showToast(t('logi.framework.chat.undoDone'), 'success');
      trackLogiUi('undo_editor', {
        sfoc_surface: undo.surface.id,
        sfoc_tool_id: undo.surface.toolId,
        sfoc_action_id: undo.actionId,
        sfoc_tool_ok: true
      });
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (document.querySelector('.logi-library-dialog[open]')) return;
    if (quickActionEditModalEl && !quickActionEditModalEl.hidden) {
      closeQuickActionEditModal();
      return;
    }
    if (modalEl && !modalEl.querySelector('#logiAdvisorHistory')?.hidden) { e.preventDefault(); closeLogiHistory(modalEl, true); return; }
    const modelMenu = modalEl?.querySelector('#logiAdvisorModelMenu');
    if (modelMenu && !modelMenu.hidden) { e.preventDefault(); closeLogiModelMenu(modalEl, { focus: true }); return; }
    const access = modalEl?.querySelector('#logiAdvisorAccess');
    if (access?.open) { access.open = false; access.querySelector('summary')?.focus(); return; }
    const usage = modalEl?.querySelector('#logiAdvisorUsage');
    if (usage?.open) { usage.open = false; usage.querySelector('summary')?.focus(); return; }
    if (modalEl && !modalEl.hidden) closeLogiModal();
  });
  document.addEventListener('pointerdown', (event) => {
    const history = modalEl?.querySelector('#logiAdvisorHistory');
    const historyButton = modalEl?.querySelector('#logiAdvisorHistoryBtn');
    if (history && !history.hidden && !history.contains(event.target) && !historyButton?.contains(event.target)) closeLogiHistory(modalEl);
    const access = modalEl?.querySelector('#logiAdvisorAccess');
    if (access?.open && !access.contains(event.target)) access.open = false;
    const usage = modalEl?.querySelector('#logiAdvisorUsage');
    if (usage?.open && !usage.contains(event.target)) usage.open = false;
    const picker = modalEl?.querySelector('#logiAdvisorModelPicker');
    const modelMenu = modalEl?.querySelector('#logiAdvisorModelMenu');
    if (modelMenu && !modelMenu.hidden && !picker?.contains(event.target)) closeLogiModelMenu(modalEl);
  });

  modalEl.querySelector('#logiAdvisorQuickToggle')?.addEventListener('click', () => {
    const section = modalEl.querySelector('#logiAdvisorQuickSection');
    if (section) section.hidden = true;
    modalEl.querySelector('#logiAdvisorSuggestions')?.setAttribute('aria-expanded', 'false');
    modalEl.querySelector('#logiAdvisorSuggestions')?.focus();
  });

  modalEl.querySelector('#logiAdvisorSend')?.addEventListener('click', () => {
    void onSendFromInput();
  });

  modalEl.querySelector('#logiAdvisorModel')?.addEventListener('click', async () => {
    const menu = modalEl.querySelector('#logiAdvisorModelMenu');
    const trigger = modalEl.querySelector('#logiAdvisorModel');
    if (!menu || modelSwitching || isModalBusy(modalEl)) return;
    if (!menu.hidden) { closeLogiModelMenu(modalEl); return; }
    await refreshConfig();
    if (modalEl.hidden || modelSwitching || isModalBusy(modalEl)) return;
    const access = modalEl.querySelector('#logiAdvisorAccess');
    if (access) access.open = false;
    customModelGroup = '';
    const error = modalEl.querySelector('#logiAdvisorModelError');
    if (error) error.hidden = true;
    updateLogiHeaderUi(modalEl);
    menu.hidden = false;
    trigger?.setAttribute('aria-expanded', 'true');
    (menu.querySelector('.logi-model-option[aria-pressed="true"]') || menu.querySelector('.logi-model-option'))?.focus();
  });
  modalEl.querySelector('#logiAdvisorModelMenu')?.addEventListener('click', (event) => {
    const toggle = event.target?.closest?.('[data-model-custom]');
    if (toggle && !modelSwitching) {
      customModelGroup = `${toggle.dataset.modelKind}:${toggle.dataset.modelCustom}`;
      renderLogiModelOptions(modalEl);
      modalEl.querySelector('.logi-model-custom-form input')?.focus();
      return;
    }
    const option = event.target?.closest?.('[data-model-group]');
    if (!option) return;
    const group = modelGroups.find((item) => item.kind === option.dataset.modelKind && item.id === option.dataset.modelGroup);
    void selectLogiModel(modalEl, group, option.dataset.modelId || '');
  });
  modalEl.querySelector('#logiAdvisorModelMenu')?.addEventListener('submit', (event) => {
    const form = event.target?.closest?.('[data-model-custom-form]');
    if (!form) return;
    event.preventDefault();
    const group = modelGroups.find((item) => item.kind === form.dataset.modelKind && item.id === form.dataset.modelCustomForm);
    void selectLogiModel(modalEl, group, String(form.querySelector('input')?.value || '').trim(), { custom: true });
  });
  modalEl.querySelector('#logiAdvisorModelMenu')?.addEventListener('keydown', (event) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    if (event.target?.closest?.('.logi-model-custom-form')) return;
    const buttons = [...modalEl.querySelectorAll('#logiAdvisorModelOptions .logi-model-option:not(:disabled)')];
    if (!buttons.length) return;
    const index = buttons.indexOf(document.activeElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : event.key === 'ArrowUp' ? Math.max(0, index - 1) : Math.min(buttons.length - 1, index + 1);
    event.preventDefault();
    buttons[next]?.focus();
  });
  modalEl.querySelector('#logiAdvisorStop')?.addEventListener('click', () => {
    if (!stopLogiWorkflow(modalEl)) void cancelActiveGeneration(modalEl);
  });
  modalEl.querySelector('#logiAdvisorDockToggle')?.addEventListener('click', () => {
    void togglePanelMode(modalEl);
  });
  wirePanelResize(modalEl);
  wireMessagesDelegation(modalEl);
  modalEl.querySelector('#logiAdvisorQueue')?.addEventListener('click', (e) => {
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    const id = target.dataset.queueId;
    if (!id) return;
    if (target.classList.contains('logi-advisor-queue-remove')) {
      removeQueueItem(modalEl, id, getQueueDeps());
    } else if (target.classList.contains('logi-advisor-queue-edit')) {
      editQueueItem(modalEl, id, getQueueDeps());
    }
  });
  modalEl.querySelector('#logiAdvisorImages')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-logi-remove-image]');
    if (!button) return;
    imageDraft.images.splice(Number(button.dataset.logiRemoveImage), 1);
    renderInputAttachments(modalEl);
    modalEl.querySelector('#logiAdvisorInput')?.focus();
  });
  modalEl.querySelector('#logiAdvisorInput')?.addEventListener('paste', (event) => pasteLogiImages(event, modalEl));
  modalEl.querySelector('#logiAdvisorInput')?.addEventListener('input', () => syncBusyUi(modalEl));
  modalEl.querySelector('#logiAdvisorInput')?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing || e.defaultPrevented) return;
    const el = e.target;
    if (!(el instanceof HTMLTextAreaElement)) return;
    if (e.shiftKey || e.altKey) return;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      el.setRangeText('\n', el.selectionStart, el.selectionEnd, 'end');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    e.preventDefault();
    void onSendFromInput();
  });

  return modalEl;
}

export function closeLogiModal() {
  if (!modalEl) return;
  closeQuickActionEditModal();
  closeLogiHistory(modalEl);
  closeLogiModelMenu(modalEl);
  clearLogiWorkflow(modalEl);
  const usage = modalEl.querySelector('#logiAdvisorUsage');
  if (usage) usage.open = false;
  modalEl.dispatchEvent(new Event('sfoc-logi-approval-cancel'));
  if (boundSessionKey) {
    void persistRuntime(boundSessionKey);
  }
  modalEl.hidden = true;
}

/**
 * @returns {boolean}
 */
export function isLogiAdvisorButtonVisible() {
  return Boolean(btnEl && !btnEl.hidden);
}

/**
 * Whether Logi may be opened right now (last aiAdvisor:getConfig: enabled + operational).
 * Host pages can use it to decide whether to show their own Logi entry points.
 * @returns {boolean}
 */
export function isLogiAdvisorAvailable() {
  return logiAvailability.available;
}

async function loadPanelLayout() {
  const stored = await readPanelLayout();
  if (stored) panelLayout = stored;
}

async function savePanelLayout() {
  await writePanelLayout(panelLayout);
}

/**
 * @param {HTMLElement} modal
 */
function applyPanelLayout(modal) {
  const docked = panelLayout.mode === 'docked';
  modal.classList.toggle('logi-advisor-modal--docked', docked);
  modal.querySelector('.logi-advisor-dialog')?.setAttribute('aria-modal', String(!docked));
  modal.style.setProperty('--logi-panel-width', `${clampPanelWidth(panelLayout.width)}px`);
  const toggle = modal.querySelector('#logiAdvisorDockToggle');
  if (toggle) {
    toggle.textContent = docked ? t('apexLogViewer.logi.float') : t('apexLogViewer.logi.dock');
    toggle.setAttribute(
      'aria-label',
      docked ? t('apexLogViewer.logi.float') : t('apexLogViewer.logi.dock')
    );
  }
  const backdrop = modal.querySelector('.logi-advisor-backdrop');
  if (backdrop) {
    if (docked) backdrop.removeAttribute('data-close');
    else backdrop.setAttribute('data-close', '1');
  }
}

/**
 * @param {HTMLElement} modal
 */
async function togglePanelMode(modal) {
  panelLayout.mode = panelLayout.mode === 'docked' ? 'float' : 'docked';
  applyPanelLayout(modal);
  await savePanelLayout();
}

/**
 * @param {HTMLElement} modal
 */
function wirePanelResize(modal) {
  const handle = modal.querySelector('#logiAdvisorResize');
  if (!handle) return;
  let dragging = false;
  let startX = 0;
  let startWidth = 0;

  const onMove = (ev) => {
    if (!dragging) return;
    const delta = startX - ev.clientX;
    const next = clampPanelWidth(startWidth + delta);
    panelLayout.width = next;
    modal.style.setProperty('--logi-panel-width', `${next}px`);
  };

  const onUp = () => {
    if (!dragging) return;
    dragging = false;
    modal.classList.remove('logi-advisor-modal--resizing');
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp);
    void savePanelLayout();
  };

  handle.addEventListener('pointerdown', (ev) => {
    if (panelLayout.mode !== 'docked') return;
    dragging = true;
    startX = ev.clientX;
    startWidth = clampPanelWidth(panelLayout.width);
    modal.classList.add('logi-advisor-modal--resizing');
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    ev.preventDefault();
  });
}

/**
 * @param {HTMLElement} modal
 */
function wireMessagesDelegation(modal) {
  const mount = modal.querySelector('#logiAdvisorMessages');
  if (!mount || mount.dataset.logiDelegated === '1') return;
  mount.dataset.logiDelegated = '1';

  mount.addEventListener('change', (event) => {
    if (event.target instanceof HTMLSelectElement && event.target.matches('[data-logi-artifact-format]')) {
      updateLogiArtifactFormat(event.target);
    }
  });
  mount.addEventListener('click', (e) => {
    const target = e.target;
    if (!(target instanceof Element)) return;

    const artifactButton = target.closest('[data-logi-artifact-download], [data-logi-artifact-open]');
    if (artifactButton instanceof HTMLElement) {
      const sessionKey = modal._sessionKey;
      const rt = getModalRuntime(modal);
      const index = Number(artifactButton.closest('.logi-artifact')?.dataset.msgIndex);
      const artifact = rt?.messages?.[index]?.artifact;
      if (!artifact || !sessionKey) return;
      const request = rt.messages.slice(0, index).findLast((item) => item.role === 'user');
      const open = artifactButton.hasAttribute('data-logi-artifact-open');
      const format = artifactButton.dataset.logiArtifactOpen || artifactButton.dataset.logiArtifactDownload;
      const isCurrent = () => !modal.hidden && modal._sessionKey === sessionKey && getModalRuntime(modal)?.messages?.[index]?.artifact === artifact;
      artifactButton.setAttribute('disabled', '');
      void exportLogiArtifact(artifact, format, { open, request, isCurrent })
        .catch(() => { if (isCurrent()) showToast(t(open ? 'logi.framework.artifact.openError' : 'logi.framework.artifact.downloadError'), 'error'); })
        .finally(() => artifactButton.removeAttribute('disabled'));
      return;
    }

    const lineRef = target.closest('.logi-md-line-ref');
    if (lineRef instanceof HTMLElement) {
      dispatchLogiLineHighlight(lineRef);
      return;
    }

    const actionBtn = target.closest('[data-logi-msg-action]');
    if (actionBtn instanceof HTMLElement) {
      const action = actionBtn.getAttribute('data-logi-msg-action');
      const idx = Number(actionBtn.getAttribute('data-msg-index'));
      void handleMessageAction(modal, action, idx);
      return;
    }

    const chip = target.closest('[data-logi-suggest-action]');
    if (chip instanceof HTMLElement) {
      const actionId = chip.getAttribute('data-logi-suggest-action');
      if (!actionId) return;
      void runQuickAction(modal, actionId);
    }
  });
}

/**
 * @param {HTMLElement} el
 */
function dispatchLogiLineHighlight(el) {
  const start =
    Number(el.getAttribute('data-start-line') || el.getAttribute('data-line')) || 0;
  const end = Number(el.getAttribute('data-end-line') || start) || start;
  if (!Number.isFinite(start) || start < 1) return;
  try {
    window.dispatchEvent(
      new CustomEvent('sfoc-logi-highlight-lines', {
        detail: { startLine: start, endLine: end > 0 ? end : start }
      })
    );
  } catch {
    /* ignore */
  }
}

/**
 * @param {HTMLElement} modal
 * @param {string | null} action
 * @param {number} msgIndex
 */
async function handleMessageAction(modal, action, msgIndex) {
  const rt = getModalRuntime(modal);
  if (!rt || !Number.isFinite(msgIndex) || msgIndex < 0) return;
  const msg = rt.messages[msgIndex];
  if (!msg || !['assistant', 'user'].includes(msg.role)) return;
  if (action === 'edit' && msg.role === 'user') { startLogiMessageEdit(modal, msgIndex); return; }
  if (msg.role !== 'assistant') return;
  if (action === 'compare') { openLogiComparison(modal, msgIndex); return; }
  if (action === 'regenerate' || action === 'resume') {
    await reviseLogiAnswer(modal, msgIndex, action === 'resume');
    return;
  }
  const groups = groupLogiAssistantMessages(rt.messages, isVisibleLogiAssistantMessage);
  const text = (groups.get(msgIndex) || [msgIndex]).map((index) => rt.messages[index].content || '').join('\n\n');

  if (action === 'copy') {
    const plain = logiMarkdownToPlainText(text);
    if (plain && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(plain).then(() => {
        showToast(t('apexLogViewer.logi.copied'), 'info');
      });
    }
    return;
  }
  if (action === 'quote') {
    const authoringTurn = rt.messages.slice(0, msgIndex + 1).findLast((item) => item.role === 'user');
    if (authoringTurn?.orgScope !== contextOrgScope(modal._ctx)) {
      showToast(t('logi.framework.chat.contextChanged'), 'info');
      return;
    }
    const surfaceId = modal._ctx?.surface?.id || modal._ctx?.payload?.surfaceId || '';
    const turn = scopedLogiTurns(rt.messages, authoringTurn.orgScope).find(({ messages }) => messages[0] === authoringTurn);
    if (turn && !(await filterLogiRecordHistory([turn], rt.contextSnapshots, modal._sessionKey, surfaceId, authoringTurn.orgScope)).length) {
      showToast(lt('recordHistory'), 'info');
      return;
    }
    pendingQuoteAttachment = normalizeQuoteRef({ content: logiMarkdownToPlainText(text) || text, recordShares: authoringTurn.recordShares });
    renderInputAttachments(modal);
    updateInputPlaceholder(modal);
    modal.querySelector('#logiAdvisorInput')?.focus();
    return;
  }
}

/**
 * @param {object | null | undefined} parsed
 * @returns {string[]}
 */
function getEmptySuggestActionIds(parsed) {
  /** @type {string[]} */
  const ids = [];
  if (parsed?.issues?.length) ids.push('debug_errors');
  if (
    Number(parsed?.meta?.failedExecutionCount) > 0 ||
    parsed?.meta?.isTestLog === true ||
    (parsed?.executions || []).some((e) => e?.hasError)
  ) {
    ids.push('test_failure');
  }
  const highLimits = (parsed?.limits || []).some((entry) => {
    const used = Number(entry.used ?? entry.value);
    const max = Number(entry.max ?? entry.limit);
    return Number.isFinite(used) && Number.isFinite(max) && max > 0 && used / max >= 0.7;
  });
  if (highLimits) ids.push('limits');
  const soqlDmlCount = (parsed?.soql?.length || 0) + (parsed?.dml?.length || 0);
  if (soqlDmlCount >= 5) ids.push('soql_dml');
  if (!ids.length) ids.push('explain_flow');
  return [...new Set(ids)].slice(0, 4);
}

/**
 * @param {string} content
 * @param {object | null | undefined} parsed
 * @returns {string[]}
 */
function getFollowUpActionIds(content, parsed) {
  const lower = String(content || '').toLowerCase();
  /** @type {string[]} */
  const ids = [];
  if (/error|exception|fail|nullpointer|suger|fix|correcci/i.test(lower)) {
    ids.push('suggest_fix');
  }
  if (/soql|dml|query|consulta/i.test(lower) || (parsed?.soql?.length || 0) >= 3) {
    ids.push('soql_dml');
  }
  if (/limit|governor|l[ií]mite/i.test(lower)) {
    ids.push('limits');
  }
  if (!ids.includes('suggest_fix') && parsed?.issues?.length) ids.push('suggest_fix');
  if (!ids.length) ids.push('explain_flow');
  return [...new Set(ids)].slice(0, 3);
}

/**
 * @param {string} actionId
 * @param {'empty' | 'followUp'} kind
 */
function getSuggestChipLabel(actionId, kind) {
  const emptyMap = {
    debug_errors: 'apexLogViewer.logi.emptySuggestDebugErrors',
    test_failure: 'apexLogViewer.logi.emptySuggestTestFailure',
    limits: 'apexLogViewer.logi.emptySuggestLimits',
    soql_dml: 'apexLogViewer.logi.emptySuggestSoqlDml',
    explain_flow: 'apexLogViewer.logi.emptySuggestExplainFlow'
  };
  const followMap = {
    suggest_fix: 'apexLogViewer.logi.followUpSuggestFix',
    soql_dml: 'apexLogViewer.logi.followUpSoqlDml',
    limits: 'apexLogViewer.logi.followUpLimits',
    explain_flow: 'apexLogViewer.logi.followUpExplainFlow',
    debug_errors: 'apexLogViewer.logi.followUpDebugErrors'
  };
  const key = kind === 'empty' ? emptyMap[actionId] : followMap[actionId];
  if (key) return t(key);
  return getQuickActionLabels()[actionId] || actionId;
}

/**
 * @param {ChatMessage[]} sessionMessages
 */
function isGreetingOnlyChat(sessionMessages) {
  return !sessionMessages.some((m) => m.role === 'user');
}

/**
 * @param {HTMLElement} modal
 * @param {object} ctx
 */
async function persistSession(modal, sessionKey) {
  const key = sessionKey || boundSessionKey || modal._sessionKey;
  if (!key) return;
  await persistRuntime(key);
}

function closeLogiHistory(modal, focus = false) {
  if (!modal) return;
  const panel = modal.querySelector('#logiAdvisorHistory');
  const button = modal.querySelector('#logiAdvisorHistoryBtn');
  if (panel) panel.hidden = true;
  button?.setAttribute('aria-expanded', 'false');
  if (focus) button?.focus();
}

async function toggleLogiHistory(modal) {
  const panel = modal?.querySelector('#logiAdvisorHistory');
  const list = modal?.querySelector('#logiAdvisorHistoryList');
  if (!panel || !list || isModalBusy(modal)) return;
  if (!panel.hidden) { closeLogiHistory(modal, true); return; }
  const generation = modal._historyGeneration;
  panel.hidden = false;
  modal.querySelector('#logiAdvisorHistoryBtn')?.setAttribute('aria-expanded', 'true');
  list.textContent = '…';
  const entries = await listLogiSessions().catch(() => []);
  if (panel.hidden || modal._historyGeneration !== generation) return;
  modal._historyEntries = entries;
  renderLogiHistoryEntries(modal);
}

function logiHistoryTitle(session) {
  const firstUser = session.messages.find(message => message.role === 'user');
  const caption = visibleLogiUserMessage(firstUser, t('logi.framework.chat.actionSent'));
  return session.meta.chatTitle || caption.replace(/\s+/g, ' ').trim().slice(0, 100) || session.meta.title ||
    t('logi.framework.history.untitled');
}

function renderLogiHistoryEntries(modal) {
  const list = modal.querySelector('#logiAdvisorHistoryList');
  const entries = [...(modal._historyEntries || [])].sort((a, b) => Number(a.session.meta.archived) - Number(b.session.meta.archived));
  if (!entries.length) {
    list.innerHTML = `<p class="logi-history-empty">${escapeHtml(t('logi.framework.history.empty'))}</p>`;
    return;
  }
  const now = Date.now();
  const lang = getCurrentLang();
  list.innerHTML = entries.map(({ key, session }, index) => {
    const { meta, updatedAt } = session;
    const title = logiHistoryTitle(session);
    const date = relativeAge(updatedAt, now, lang);
    const current = key === modal._sessionKey;
    const pinned = meta?.pinned === true;
    const entryKey = escapeHtml(key);
    const renameLabel = escapeHtml(t('logi.framework.history.rename'));
    const pinLabel = escapeHtml(t(pinned ? 'logi.framework.history.unpin' : 'logi.framework.history.pin'));
    const deleteLabel = escapeHtml(t('logi.framework.history.delete'));
    const archiveAction = meta.archived ? 'restore' : 'archive';
    const archiveHeading = meta.archived && !entries[index - 1]?.session.meta.archived
      ? `<h3 class="logi-history-group">${escapeHtml(lt('archived'))}</h3>` : '';
    return `${archiveHeading}<div class="logi-history-row">
      <button type="button" class="logi-history-item" data-logi-history-key="${entryKey}" ${current ? 'aria-current="true"' : ''}>
        <span class="logi-history-item-title">${escapeHtml(title)}</span>
        <time class="logi-history-item-meta" datetime="${new Date(updatedAt).toISOString()}">${escapeHtml(date)}</time>
      </button>
      <button type="button" class="logi-history-action" data-logi-history-action="rename" data-logi-history-key="${entryKey}" aria-label="${renameLabel}" title="${renameLabel}"></button>
      <button type="button" class="logi-history-action" data-logi-history-action="pin" data-logi-history-key="${entryKey}" aria-pressed="${pinned}" aria-label="${pinLabel}" title="${pinLabel}"></button>
      <button type="button" class="logi-history-action logi-history-action--delete" data-logi-history-action="delete" data-logi-history-key="${entryKey}" aria-label="${deleteLabel}" title="${deleteLabel}"></button>
      <button type="button" class="logi-library-button logi-history-archive" data-logi-history-action="${archiveAction}" data-logi-history-key="${entryKey}">${escapeHtml(lt(archiveAction))}</button>
    </div>`;
  }).join('');
  list.querySelectorAll('.logi-history-action').forEach((button) => {
    const icon = button.dataset.logiHistoryAction === 'rename' ? ACTION_ICONS.rename : button.dataset.logiHistoryAction === 'delete' ? ACTION_ICONS.delete : ACTION_ICONS.pin;
    button.append(createIcon(icon, { size: 16 }));
  });
}

async function showLogiHome(modal, entries) {
  const home = modal.querySelector('#logiAdvisorHome');
  if (!home) return;
  home.hidden = false;
  modal.querySelector('#logiAdvisorHomeHeading').textContent = t('logi.framework.history.title');
  const generation = modal._historyGeneration;
  const sessionKey = modal._sessionKey;
  entries ??= await listLogiSessions().catch(() => []);
  if (home.hidden || modal.hidden || modal._sessionKey !== sessionKey || modal._historyGeneration !== generation) return;
  modal._historyEntries = entries;
  const now = Date.now();
  const lang = getCurrentLang();
  modal.querySelector('#logiAdvisorRecentChats').innerHTML = entries.filter(entry => !entry.session.meta.archived).slice(0, 3).map(({ key, session }) => {
    const { updatedAt } = session;
    return `<button type="button" class="logi-home-chat" data-logi-history-key="${escapeHtml(key)}"><span>${escapeHtml(logiHistoryTitle(session))}</span><time datetime="${new Date(updatedAt).toISOString()}">${escapeHtml(relativeAge(updatedAt, now, lang))}</time></button>`;
  }).join('');
  const viewAll = modal.querySelector('#logiAdvisorViewAll');
  viewAll.textContent = `${t('logi.framework.history.viewAll')} (${entries.length})`;
  viewAll.hidden = entries.length === 0;
}

async function editLogiHistoryEntry(modal, key, action) {
  if (action === 'delete') {
    const rt = sessionRuntimes.get(key);
    if (rt) rt.deleted = true;
    if (key === modal._sessionKey && !(await modal._startNewChat())) {
      if (rt) rt.deleted = false;
      return;
    }
    if (!(await clearLogiSession(key))) {
      if (rt) rt.deleted = false;
      showToast(t('logi.framework.history.deleteError'), 'error');
      return;
    }
    sessionRuntimes.delete(key);
    if (!modal.hidden) {
      closeLogiHistory(modal);
      await toggleLogiHistory(modal);
    }
    return;
  }
  const session = await readLogiSession(key);
  if (!session) return;
  if (action === 'archive' || action === 'restore') {
    if (!await writeLogiSession(key, session, { archived: action === 'archive' })) {
      showToast(t('logi.framework.history.saveError'), 'error');
      return;
    }
    if (!modal.hidden && !modal.querySelector('#logiAdvisorHistory').hidden) {
      modal._historyEntries = await listLogiSessions().catch(() => []);
      renderLogiHistoryEntries(modal);
      if (!modal.querySelector('#logiAdvisorHome').hidden) await showLogiHome(modal, modal._historyEntries);
      modal.querySelector(`.logi-history-item[data-logi-history-key="${CSS.escape(key)}"]`)?.focus();
    }
    return;
  }
  const meta = { ...session.meta };
  if (action === 'rename') {
    const first = session.messages.find((message) => message.role === 'user');
    const existing = meta.chatTitle || visibleLogiUserMessage(first, t('logi.framework.chat.actionSent')).replace(/\s+/g, ' ').trim().slice(0, 100);
    const value = window.prompt(t('logi.framework.history.renamePrompt'), existing);
    if (value === null || !value.trim()) return;
    meta.chatTitle = value.replace(/\s+/g, ' ').trim().slice(0, 100);
  } else if (action === 'pin') meta.pinned = !meta.pinned;
  else return;
  const rt = sessionRuntimes.get(key);
  if (rt) { rt.meta = { ...rt.meta, ...meta }; await persistRuntime(key); }
  else if (!(await writeLogiSession(key, { ...session, meta }))) { showToast(t('logi.framework.history.saveError'), 'error'); return; }
  if (!modal.hidden && !modal.querySelector('#logiAdvisorHistory')?.hidden) {
    closeLogiHistory(modal);
    await toggleLogiHistory(modal);
  }
}

async function generateLogiChatTitle(modal, sessionKey, text, surfaceId, selection) {
  const rt = getRuntime(sessionKey);
  try {
    const res = await bg({ type: 'aiAdvisor:chatTitle', text, surfaceId, ...selection });
    if (!res?.ok || !res.title || rt.deleted || rt.meta?.chatTitle) return;
    rt.meta = { ...rt.meta, chatTitle: String(res.title).replace(/\s+/g, ' ').trim().slice(0, 100) };
    await persistRuntime(sessionKey);
    if (!modal.hidden && !modal.querySelector('#logiAdvisorHistory')?.hidden && !isModalBusy(modal)) {
      closeLogiHistory(modal);
      await toggleLogiHistory(modal);
    }
  } catch { /* The first user message remains the title. */ }
}

async function openLogiHistoryEntry(modal, key) {
  if (!modal || isModalBusy(modal) || !key) return;
  if (key === modal._sessionKey) { closeLogiHistory(modal, true); return; }
  const listed = modal._historyEntries?.find((entry) => entry.key === key);
  const liveCtx = modal._liveCtx || modal._ctx;
  if (!listed || !liveCtx) return;
  const session = await readLogiSession(key);
  if (!session || modal.hidden || isModalBusy(modal) || session.generation !== modal._historyGeneration) return;
  if (!(await selectGlobalLogiChat({ key, generation: session.generation }).catch(() => null))) {
    showToast(t('logi.framework.history.saveError'), 'error');
    return;
  }
  await openLogiModal(liveCtx);
}

function buildSessionMeta(ctx) {
  const payload = ctx?.payload || {};
  return {
    baseKey: buildLogiSessionKey(payload), orgId: String(payload.orgId || ''),
    surfaceId: String(payload.surfaceId || ctx?.surface?.id || ''),
    toolId: String(payload.toolId || ctx?.surface?.toolId || ''),
    artifactId: String(payload.artifactId || ''), logId: String(payload.logId || ''), title: String(payload.title || '')
  };
}

/**
 * @param {object} ctx
 */
async function openLogiModal(ctx, { preserveDraft = false, resumeSessionKey = '' } = {}) {
  await refreshConfig();
  // Gate: no entitlement / disabled / not operational => render nothing at all.
  if (!logiAvailability.available) {
    if (modalEl) { modalEl.dispatchEvent(new Event('sfoc-logi-approval-cancel')); modalEl.hidden = true; }
    return;
  }
  const modal = ensureModal();
  if (modal._ctx !== ctx) {
    clearLogiWorkflow(modal);
    const identity = (value) => [value?.surface?.id || value?.payload?.surfaceId, contextOrgScope(value),
      value?.payload?.artifactId, value?.payload?.logId].join('|');
    if (!modal.hidden && identity(modal._ctx) !== identity(ctx)) await cancelActiveGeneration(modal, { silent: true });
  }
  const openingHome = modal.hidden && !preserveDraft && !resumeSessionKey;
  closeLogiHistory(modal);
  modal._historyEntries = [];
  modal._pendingUndo = null;
  const pendingUndoButton = modal.querySelector('#logiAdvisorUndo');
  if (pendingUndoButton) pendingUndoButton.hidden = true;
  const previousSurfaceId = String(modal._ctx?.surface?.id || modal._ctx?.payload?.surfaceId || '');
  modal.removeAttribute('aria-hidden');
  closeQuickActionEditModal();
  const { key, generation } = await readGlobalLogiChat().catch(() => ({ key: '', generation: 0 }));
  if (resumeSessionKey && key !== resumeSessionKey) return;
  const sessionKey = openingHome ? createLogiSessionKey('global') : key || (modal._draftSession && modal._historyGeneration === generation ? modal._sessionKey : createLogiSessionKey('global'));
  if (modal._sessionKey && modal._sessionKey !== sessionKey) modal.dispatchEvent(new Event('sfoc-logi-approval-cancel'));
  const rt = getRuntime(sessionKey);
  const wasProcessingInMemory = Boolean(rt.activeTurnId);
  const saved = await readLogiSession(sessionKey);
  if (saved?.meta?.detached) ctx = {
    _historyOnly: true, _liveCtx: ctx._liveCtx || ctx, getScopeOrgIds: () => [], payload: {}
  };
  rt.generation = generation;

  if (!wasProcessingInMemory) {
    applySavedToRuntime(saved, rt);
  } else {
    rt.processing = true;
    rt.thinkingStatus = saved?.thinkingStatus || rt.thinkingStatus || '';
  }

  bindSession(sessionKey);
  rt.lastCtx = ctx;
  if (!rt.meta?.baseKey) rt.meta = buildSessionMeta(ctx);
  modal._ctx = ctx;
  modal._liveCtx = ctx._liveCtx || ctx;
  modal._historyGeneration = generation;
  modal._draftSession = openingHome || !key;
  modal._sessionKey = sessionKey;
  const historyNotice = modal.querySelector('#logiAdvisorHistoryNotice');
  if (historyNotice) historyNotice.hidden = ctx._historyOnly !== true;
  await refreshLogiAccessUi(modal);
  const nextSurfaceId = String(ctx.surface?.id || ctx.payload?.surfaceId || '');
  if (previousSurfaceId && nextSurfaceId && previousSurfaceId !== nextSurfaceId) {
    showToast(t('logi.framework.chat.contextChanged'), 'info');
  }
  rt.resumeSummary = typeof ctx.summaryText === 'string' ? ctx.summaryText.trim() : null;
  setLogiButtonBadge(false);

  if (rt.processing && !wasProcessingInMemory) {
    startSessionPoll(modal, sessionKey);
  } else {
    stopSessionPoll();
  }

  const iterRes = await bg({
    type: 'aiAdvisor:getSessionIteration',
    sessionKey
  });
  if (iterRes?.ok) {
    iteration = Math.max(iteration, iterRes.iteration || 0);
    rt.iteration = iteration;
  }

  if (isNewChat) {
    const usageRes = await bg({ type: 'aiAdvisor:checkUsageLimits' });
    applyUsageHint(modal, usageRes);
    if (!usageRes?.ok && isUsageLimitReason(usageRes?.reason)) {
      handleUsageLimit(modal, usageRes);
    }
  } else {
    const usageRes = await bg({ type: 'aiAdvisor:checkUsageLimits' });
    applyUsageHint(modal, usageRes);
  }

  await loadPanelLayout();
  applyPanelLayout(modal);

  const titleEl = modal.querySelector('#logiAdvisorTitle');
  const betaEl = modal.querySelector('#logiAdvisorBeta');
  const sendBtn = modal.querySelector('#logiAdvisorSend');
  const stopBtn = modal.querySelector('#logiAdvisorStop');
  const inputEl = modal.querySelector('#logiAdvisorInput');
  const closeBtn = modal.querySelector('.logi-advisor-close');
  const dockBtn = modal.querySelector('#logiAdvisorDockToggle');
  const newChatBtn = modal.querySelector('#logiAdvisorNewChat');
  if (titleEl) titleEl.textContent = getPersonaName();
  if (newChatBtn) {
    newChatBtn.title = t('logi.framework.chat.new');
    newChatBtn.setAttribute('aria-label', t('logi.framework.chat.new'));
  }
  const undoBtn = modal.querySelector('#logiAdvisorUndo');
  if (undoBtn) undoBtn.textContent = t('logi.framework.chat.undo');
  if (betaEl) {
    betaEl.textContent = advisorConfig?.beta ? t('apexLogViewer.logi.beta') : '';
    betaEl.hidden = !advisorConfig?.beta;
  }
  updateLogiHeaderUi(modal);
  if (sendBtn) {
    sendBtn.innerHTML = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M22 2 11 13"/><path d="m22 2-7 20-4-9-9-4Z"/></svg>';
    sendBtn.setAttribute('aria-label', t('apexLogViewer.logi.send'));
    sendBtn.title = t('apexLogViewer.logi.send');
  }
  if (stopBtn) {
    stopBtn.textContent = '';
    stopBtn.setAttribute('aria-label', t('apexLogViewer.logi.stop'));
    stopBtn.title = t('apexLogViewer.logi.stop');
  }
  if (dockBtn) applyPanelLayout(modal);
  pendingLineAttachment = lineAttachmentFromCtx(ctx);
  pendingQuoteAttachment = null;
  pendingSummaryAttachment = normalizeSummaryRef(
    ctx.summaryText ? { content: String(ctx.summaryText).trim() } : null
  );
  if (!preserveDraft) {
    modal._logiMessageEdit = null;
    resetImageDraft();
  }
  renderInputAttachments(modal);
  if (inputEl && !preserveDraft) {
    updateInputPlaceholder(modal);
    // Keep free text empty when an attachment badge is shown; only use string prefill otherwise.
    const hasAttachment =
      pendingLineAttachment || pendingQuoteAttachment || pendingSummaryAttachment;
    inputEl.value =
      hasAttachment || typeof ctx.prefill !== 'string' ? '' : ctx.prefill;
    if (hasAttachment || ctx.prefill) {
      inputEl.focus();
    }
  }
  if (closeBtn) closeBtn.setAttribute('aria-label', t('apexLogViewer.logi.close'));
  await refreshQuickActionPrompts();
  renderQuickActions(modal);
  renderLogiComposerExtras(modal);
  const suggestions = modal.querySelector('#logiAdvisorQuickSection');
  if (suggestions) suggestions.hidden = openingHome || !isGreetingOnlyChat(rt.messages);
  applyQuickActionsCollapsed(modal, false);
  modal.querySelector('#logiAdvisorSuggestions')?.setAttribute('aria-expanded', String(Boolean(suggestions && !suggestions.hidden)));
  if (stripWelcomeGreetings(rt) && sessionKey) {
    void persistRuntime(sessionKey);
  }
  bindSession(sessionKey);
  syncBusyUi(modal);
  updateIterationsLabel(modal);

  modal.hidden = false;
  if (document.body.classList.contains('driver-active')) {
    const { stopDriverToolOnboarding } = await import('../../ui/driverOnboarding.js');
    await stopDriverToolOnboarding('cancelled');
  }
  modal.querySelector('#logiAdvisorHome').hidden = !openingHome;
  if (openingHome) void showLogiHome(modal);
  // Paint after unhiding: refreshUiIfBound skips render while modal.hidden.
  renderMessages(modal);
  inputEl?.focus();
}

/**
 * Remove legacy Logi welcome bubbles from the session (no longer shown).
 * @param {SessionRuntime} rt
 * @returns {boolean} true if messages were modified
 */
function stripWelcomeGreetings(rt) {
  const before = rt.messages.length;
  rt.messages = rt.messages.filter((m) => !(m.role === 'assistant' && isLogiWelcomeGreeting(m.content || '')));
  return rt.messages.length !== before;
}

/**
 * @param {string} content
 */
function isLogiWelcomeGreeting(content) {
  const raw = stripInvisibleChars(content).trim();
  if (!raw) return false;
  if (raw === t('apexLogViewer.logi.greeting')) return true;
  // Match both UI languages so a session opened after a language switch still strips it.
  return (
    raw === 'Hola, soy Logi. Puedo ayudarte a entender errores, SOQL, límites y el flujo de este log.' ||
    raw === "Hi, I'm Logi. I can help you understand errors, SOQL, limits, and the flow of this log."
  );
}

/**
 * @param {HTMLElement} modal
 * @param {boolean} collapsed
 */
function applyQuickActionsCollapsed(modal, collapsed) {
  const section = modal.querySelector('#logiAdvisorQuickSection');
  const toggle = modal.querySelector('#logiAdvisorQuickToggle');
  const label = modal.querySelector('#logiAdvisorQuickToggleLabel');
  if (!section || !toggle) return;

  ensureQuickToggleLead(toggle, label);
  section.classList.toggle('logi-advisor-quick-section--collapsed', collapsed);
  toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  toggle.setAttribute('aria-label', t('logi.framework.chat.closeActions'));
  if (label) label.textContent = workflowText('suggestions');
}

/**
 * @param {Element} toggle
 * @param {Element | null} label
 */
function ensureQuickToggleLead(toggle, label) {
  if (!label || toggle.querySelector('.logi-advisor-quick-toggle-lead')) return;
  const lead = document.createElement('span');
  lead.className = 'logi-advisor-quick-toggle-lead';
  lead.innerHTML = QUICK_ACTIONS_ICON_SVG;
  label.replaceWith(lead);
  lead.appendChild(label);
}

/**
 * @param {HTMLElement} modal
 * @param {boolean} collapsed
 */
function setQuickActionsCollapsed(modal, collapsed) {
  writeQuickActionsCollapsed(collapsed);
  applyQuickActionsCollapsed(modal, collapsed);
}

/**
 * @param {HTMLElement} modal
 */
function quickActionWorkflow(surfaceId, actionId) {
  return {
    'logi.comparator:explain_change': 'compare', 'logi.metadata-type-compare:summarize_drift': 'compare',
    'logi.dependency-explorer:impact_analysis': 'impact'
  }[`${surfaceId}:${actionId}`];
}

async function refreshQuickActionPrompts() {
  customQuickActionPrompts = await loadLogiQuickActionPrompts();
  if (advisorConfig?.quickActionPresets?.length) customQuickActionPrompts = await applyLogiQuickActionPresets(advisorConfig.quickActionPresets);
  customQuickActions = getLogiCustomQuickActionsSnapshot();
}

function renderQuickActions(modal) {
  const section = modal.querySelector('#logiAdvisorQuickSection');
  const mount = modal.querySelector('#logiAdvisorQuick');
  const surface = modal._ctx?.surface;
  const cards = modal.querySelector('#logiWorkflowCards');
  if (!cards.childElementCount) {
    appendLogiWorkflowActions(cards, (workflow) => {
      section.hidden = true;
      modal.querySelector('#logiAdvisorSuggestions').setAttribute('aria-expanded', 'false');
      void replaceWithSelectedAction(modal, () => openWorkflowInModal(modal, workflow));
    });
  }
  for (const [id, label] of [['Add', 'quickActionsAdd'], ['Import', 'quickActionsImport'], ['Export', 'quickActionsExport']]) {
    modal.querySelector('#logiAdvisorQuick' + id).textContent = t('apexLogViewer.logi.' + label);
  }
  const personalActionsOpen = mount.querySelector('.logi-advisor-custom-actions')?.open === true;
  mount.replaceChildren();
  const addEditButton = (row, id, label) => {
    const edit = chatButton('', () => openQuickActionEditModal(id, modal));
    edit.innerHTML = PENCIL_ICON_SVG;
    edit.className = 'logi-quick-edit';
    edit.title = `${lt('quickEdit')} ? ${label}`;
    edit.setAttribute('aria-label', edit.title);
    row.append(edit);
  };
  for (const id of surface?.actionIds || []) {
    const prompt = getLogiPrompt(surface.id, id);
    if (!prompt) continue;
    const label = t(prompt.labelKey);
    const row = chatNode('div', null, 'logi-quick-card-row');
    const card = chatButton('', () => void runSurfaceQuickAction(modal, id));
    card.className = 'logi-advisor-context-card';
    card.dataset.surfaceAction = id;
    const icon = chatNode('span', null, 'logi-advisor-context-card-icon');
    icon.innerHTML = LOGI_AVATAR_SVG;
    const workflow = quickActionWorkflow(surface.id, id);
    const verb = workflow ? lt('quickWorkflow') : prompt.mode === 'assist' ? lt('quickDraft') : '';
    card.append(icon, chatNode('span', label, 'logi-advisor-context-card-label'),
      chatNode('span', [verb, t(prompt.descriptionKey)].filter(Boolean).join(' ? '), 'logi-advisor-context-card-desc'));
    row.append(card);
    if (surface.id === 'logi.apex-log-viewer' && id !== 'summarize_log') addEditButton(row, id, label);
    mount.append(row);
  }
  if (customQuickActions.length) {
    const custom = chatNode('details', null, 'logi-advisor-custom-actions');
    custom.open = personalActionsOpen;
    const labels = getQuickActionLabels();
    custom.append(chatNode('summary', t('logi.framework.chat.customActions')));
    for (const action of customQuickActions) {
      const row = chatNode('div', null, 'logi-advisor-custom-action');
      const label = labels[action.id] || action.id;
      row.append(chatButton(label, () => void runQuickAction(modal, action.id)));
      addEditButton(row, action.id, label);
      custom.append(row);
    }
    mount.append(custom);
  }
}

async function runSurfaceQuickAction(modal, actionId) {
  if (modal?._ctx?._historyOnly) { showToast(t('logi.framework.history.archived'), 'info'); return; }
  const ctx = modal._ctx;
  const scope = contextOrgScope(ctx);
  return replaceWithSelectedAction(modal, async (current) => {
    if (!current() || modal._ctx !== ctx || contextOrgScope(ctx) !== scope) return;
    const surface = ctx?.surface;
    const prompt = getLogiPrompt(surface?.id, actionId);
    if (!prompt) return;
    const workflow = quickActionWorkflow(surface.id, actionId);
    if (workflow) { await openWorkflowInModal(modal, workflow); return; }
    const text = surface.id === 'logi.apex-log-viewer' && actionId !== 'summarize_log'
      ? quickActionUserMessage(actionId, getPromptLang(), customQuickActionPrompts)
      : prompt.buildUserMessage({});
    await enqueueUserMessage(text, modal, {
      displayText: t(prompt.labelKey), surfaceActionId: actionId, inputKind: 'contextual_action', priority: true
    });
  });
}

function getPromptLang() {
  return normalizeLogiLanguage(advisorConfig?.userSettings?.logiLanguage || advisorConfig?.logiLanguage);
}

/**
 * @param {string} actionId
 */
function getCustomQuickActionPrompt(actionId) {
  const lang = getPromptLang();
  return customQuickActionPrompts?.[lang]?.[actionId] || '';
}

/**
 * @param {string} actionId
 * @param {HTMLElement} parentModal
 */
function openQuickActionEditModal(actionId, parentModal) {
  ensureQuickActionEditModal();
  if (!quickActionEditModalEl) return;
  const lang = getPromptLang();
  const labels = getQuickActionLabels();
  const title = quickActionEditModalEl.querySelector('#logiQuickActionEditTitle');
  const labelRow = quickActionEditModalEl.querySelector('#logiQuickActionEditLabelRow');
  const labelInput = quickActionEditModalEl.querySelector('#logiQuickActionEditLabel');
  const textarea = quickActionEditModalEl.querySelector('#logiQuickActionEditText');
  const status = quickActionEditModalEl.querySelector('#logiQuickActionEditStatus');
  const resetBtn = quickActionEditModalEl.querySelector('#logiQuickActionEditReset');
  const deleteBtn = quickActionEditModalEl.querySelector('#logiQuickActionEditDelete');
  if (!textarea) return;

  const isCustom = isLogiCustomQuickActionId(actionId);
  quickActionEditModalEl.dataset.actionId = actionId;
  quickActionEditModalEl.dataset.mode = 'edit';
  if (title) {
    title.textContent = t('apexLogViewer.logi.quickActionEditTitle', {
      action: labels[actionId] || actionId
    });
  }
  if (labelRow) labelRow.hidden = !isCustom;
  if (labelInput) labelInput.value = labels[actionId] || '';
  textarea.value =
    getCustomQuickActionPrompt(actionId) || getDefaultQuickActionUserMessage(actionId, lang);
  if (status) status.textContent = '';
  if (resetBtn) resetBtn.hidden = isCustom;
  if (deleteBtn) deleteBtn.hidden = !isCustom;
  quickActionEditModalEl._returnFocus = document.activeElement;
  quickActionEditModalEl.hidden = false;
  parentModal.inert = true;
  (isCustom && labelInput ? labelInput : textarea).focus();
}

/**
 * @param {HTMLElement} parentModal
 */
function openQuickActionCreateModal(parentModal) {
  ensureQuickActionEditModal();
  if (!quickActionEditModalEl) return;
  const title = quickActionEditModalEl.querySelector('#logiQuickActionEditTitle');
  const labelRow = quickActionEditModalEl.querySelector('#logiQuickActionEditLabelRow');
  const labelInput = quickActionEditModalEl.querySelector('#logiQuickActionEditLabel');
  const textarea = quickActionEditModalEl.querySelector('#logiQuickActionEditText');
  const status = quickActionEditModalEl.querySelector('#logiQuickActionEditStatus');
  const resetBtn = quickActionEditModalEl.querySelector('#logiQuickActionEditReset');
  const deleteBtn = quickActionEditModalEl.querySelector('#logiQuickActionEditDelete');
  if (!textarea) return;

  delete quickActionEditModalEl.dataset.actionId;
  quickActionEditModalEl.dataset.mode = 'create';
  if (title) title.textContent = t('apexLogViewer.logi.quickActionCreateTitle');
  if (labelRow) labelRow.hidden = false;
  if (labelInput) labelInput.value = '';
  textarea.value = '';
  if (status) status.textContent = '';
  if (resetBtn) resetBtn.hidden = true;
  if (deleteBtn) deleteBtn.hidden = true;
  quickActionEditModalEl._returnFocus = document.activeElement;
  quickActionEditModalEl.hidden = false;
  parentModal.inert = true;
  labelInput?.focus();
}

function closeQuickActionEditModal() {
  if (!quickActionEditModalEl || quickActionEditModalEl.hidden) return;
  const trigger = quickActionEditModalEl._returnFocus;
  quickActionEditModalEl.hidden = true;
  delete quickActionEditModalEl.dataset.actionId;
  delete quickActionEditModalEl.dataset.mode;
  if (modalEl) modalEl.inert = false;
  const focus = trigger?.isConnected ? trigger : modalEl?.querySelector('#logiAdvisorQuickAdd');
  focus?.focus({ preventScroll: true });
}

function ensureQuickActionEditModal() {
  if (quickActionEditModalEl) return quickActionEditModalEl;
  quickActionEditModalEl = document.createElement('div');
  quickActionEditModalEl.className = 'logi-advisor-edit-modal ph-no-capture';
  quickActionEditModalEl.hidden = true;
  quickActionEditModalEl.innerHTML = `
    <div class="logi-advisor-edit-backdrop" data-close-edit="1"></div>
    <div class="logi-advisor-edit-dialog" role="dialog" aria-modal="true" aria-labelledby="logiQuickActionEditTitle">
      <header class="logi-advisor-edit-header">
        <h3 id="logiQuickActionEditTitle"></h3>
        <button type="button" class="logi-advisor-close" data-close-edit="1" aria-label="${escapeHtml(t('logi.ui.closeEdit'))}">×</button>
      </header>
      <p class="logi-advisor-edit-hint" id="logiQuickActionEditHint"></p>
      <label class="logi-advisor-edit-label-row" id="logiQuickActionEditLabelRow" hidden>
        <span id="logiQuickActionEditLabelCaption"></span>
        <input type="text" id="logiQuickActionEditLabel" class="logi-advisor-edit-label-input" maxlength="40" />
      </label>
      <textarea id="logiQuickActionEditText" class="logi-advisor-edit-textarea" aria-labelledby="logiQuickActionEditTitle" aria-describedby="logiQuickActionEditHint" rows="12" spellcheck="false"></textarea>
      <footer class="logi-advisor-edit-footer">
        <button type="button" class="logi-advisor-edit-secondary" id="logiQuickActionEditReset"></button>
        <button type="button" class="logi-advisor-edit-danger" id="logiQuickActionEditDelete"></button>
        <div class="logi-advisor-edit-actions">
          <button type="button" class="logi-advisor-edit-secondary" id="logiQuickActionEditCancel"></button>
          <button type="button" class="logi-advisor-edit-primary" id="logiQuickActionEditSave"></button>
        </div>
      </footer>
      <p id="logiQuickActionEditStatus" class="logi-advisor-edit-status" role="status"></p>
    </div>`;
  document.body.appendChild(quickActionEditModalEl);

  quickActionEditModalEl.querySelector('#logiQuickActionEditHint').textContent = t(
    'apexLogViewer.logi.quickActionEditHint'
  );
  quickActionEditModalEl.querySelector('#logiQuickActionEditLabelCaption').textContent = t(
    'apexLogViewer.logi.quickActionLabel'
  );
  quickActionEditModalEl.querySelector('#logiQuickActionEditLabel').placeholder = t(
    'apexLogViewer.logi.quickActionLabelPlaceholder'
  );
  quickActionEditModalEl.querySelector('#logiQuickActionEditReset').textContent = t(
    'apexLogViewer.logi.quickActionEditReset'
  );
  quickActionEditModalEl.querySelector('#logiQuickActionEditDelete').textContent = t(
    'apexLogViewer.logi.quickActionDelete'
  );
  quickActionEditModalEl.querySelector('#logiQuickActionEditCancel').textContent = t(
    'apexLogViewer.logi.quickActionEditCancel'
  );
  quickActionEditModalEl.querySelector('#logiQuickActionEditSave').textContent = t(
    'apexLogViewer.logi.quickActionEditSave'
  );

  quickActionEditModalEl.querySelectorAll('[data-close-edit]').forEach((el) => {
    el.addEventListener('click', () => closeQuickActionEditModal());
  });

  quickActionEditModalEl.querySelector('#logiQuickActionEditCancel')?.addEventListener('click', () => {
    closeQuickActionEditModal();
  });

  quickActionEditModalEl.querySelector('#logiQuickActionEditReset')?.addEventListener('click', async () => {
    const actionId = quickActionEditModalEl.dataset.actionId;
    if (!actionId || isLogiCustomQuickActionId(actionId)) return;
    const lang = getPromptLang();
    customQuickActionPrompts = await saveLogiQuickActionPrompt(actionId, lang, null);
    const textarea = quickActionEditModalEl.querySelector('#logiQuickActionEditText');
    const status = quickActionEditModalEl.querySelector('#logiQuickActionEditStatus');
    if (textarea) textarea.value = getDefaultQuickActionUserMessage(actionId, lang);
    if (status) status.textContent = t('apexLogViewer.logi.quickActionEditResetDone');
    if (modalEl) renderQuickActions(modalEl);
  });

  quickActionEditModalEl.querySelector('#logiQuickActionEditDelete')?.addEventListener('click', async () => {
    const actionId = quickActionEditModalEl.dataset.actionId;
    if (!actionId || !isLogiCustomQuickActionId(actionId)) return;
    const status = quickActionEditModalEl.querySelector('#logiQuickActionEditStatus');
    const deleteBtn = quickActionEditModalEl.querySelector('#logiQuickActionEditDelete');
    if (deleteBtn?.dataset.confirmPending === '1') {
      customQuickActionPrompts = await deleteLogiCustomQuickAction(actionId);
      customQuickActions = getLogiCustomQuickActionsSnapshot();
      if (modalEl) renderQuickActions(modalEl);
      closeQuickActionEditModal();
      return;
    }
    if (deleteBtn) {
      deleteBtn.dataset.confirmPending = '1';
      deleteBtn.textContent = t('apexLogViewer.logi.quickActionDeleteConfirmBtn');
    }
    if (status) status.textContent = t('apexLogViewer.logi.quickActionDeleteConfirm');
  });

  quickActionEditModalEl.querySelector('#logiQuickActionEditSave')?.addEventListener('click', async () => {
    const mode = quickActionEditModalEl.dataset.mode || 'edit';
    const actionId = quickActionEditModalEl.dataset.actionId;
    const labelInput = quickActionEditModalEl.querySelector('#logiQuickActionEditLabel');
    const textarea = quickActionEditModalEl.querySelector('#logiQuickActionEditText');
    const status = quickActionEditModalEl.querySelector('#logiQuickActionEditStatus');
    if (!textarea) return;
    const lang = getPromptLang();
    const text = String(textarea.value || '').trim();
    const label = String(labelInput?.value || '').trim();
    if (!text || (mode === 'create' && !label)) {
      if (status) status.textContent = t('apexLogViewer.logi.quickActionEditEmpty');
      return;
    }

    if (mode === 'create') {
      const created = await createLogiCustomQuickAction({
        labels: { es: label, en: label },
        prompt: text,
        lang
      });
      if (!created.ok) {
        if (status) {
          status.textContent =
            created.error === 'limit'
              ? t('apexLogViewer.logi.quickActionCreateLimit')
              : t('apexLogViewer.logi.quickActionEditEmpty');
        }
        return;
      }
      customQuickActionPrompts = getLogiQuickActionPromptsSnapshot();
      customQuickActions = getLogiCustomQuickActionsSnapshot();
      if (modalEl) renderQuickActions(modalEl);
      closeQuickActionEditModal();
      showToast(t('apexLogViewer.logi.quickActionCreateSaved'), 'success');
      return;
    }

    if (!actionId) return;

    if (isLogiCustomQuickActionId(actionId)) {
      const current = customQuickActions.find((a) => a.id === actionId);
      const labelLanguage = getCurrentLang();
      const labels = {
        es: labelLanguage === 'es' ? label : current?.labels?.es || label,
        en: labelLanguage === 'en' ? label : current?.labels?.en || label
      };
      customQuickActions = await saveLogiCustomQuickActionLabels(actionId, labels);
    }

    const defaultText = getDefaultQuickActionUserMessage(actionId, lang);
    customQuickActionPrompts = await saveLogiQuickActionPrompt(
      actionId,
      lang,
      isLogiCustomQuickActionId(actionId) || text !== defaultText ? text : null
    );
    if (modalEl) renderQuickActions(modalEl);
    closeQuickActionEditModal();
    showToast(t('apexLogViewer.logi.quickActionEditSaved'), 'success');
  });

  return quickActionEditModalEl;
}

function exportQuickActionPrompts() {
  const payload = buildLogiQuickActionPromptsExport();
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8'
  });
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = URL.createObjectURL(blob);
  a.download = `sfoc-logi-quick-actions-${stamp}.json`;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(a.href);
}

/**
 * @param {HTMLInputElement} input
 */
async function importQuickActionPromptsFromFile(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('LOGI_PROMPT_IMPORT');
    customQuickActionPrompts = await importLogiQuickActionPromptStore(data);
    customQuickActions = getLogiCustomQuickActionsSnapshot();
    if (modalEl) renderQuickActions(modalEl);
  } catch {
    showToast(t('toast.fetchFailed'), 'error');
  }
}

function getQuickActionLabels() {
  const lang = getCurrentLang();
  /** @type {Record<string, string>} */
  const labels = {
    debug_errors: t('apexLogViewer.logi.action.debugErrors'),
    explain_flow: t('apexLogViewer.logi.action.explainFlow'),
    soql_dml: t('apexLogViewer.logi.action.soqlDml'),
    test_failure: t('apexLogViewer.logi.action.testFailure'),
    limits: t('apexLogViewer.logi.action.limits'),
    suggest_fix: t('apexLogViewer.logi.action.suggestFix'),
    callouts: t('apexLogViewer.logi.action.callouts'),
    validations: t('apexLogViewer.logi.action.validations'),
    hotspots: t('apexLogViewer.logi.action.hotspots')
  };
  for (const action of customQuickActions) {
    labels[action.id] = action.labels[lang] || action.labels.es || action.labels.en || action.id;
  }
  return labels;
}


/**
 * @param {HTMLElement} modal
 */
function setupLogiConversationControls(modal) {
  try { localStorage.removeItem('sfoc-logi-composer-v1'); } catch { /* The composer works without local preferences. */ }
  const menu = modal.querySelector('.logi-advisor-options-menu');
  const input = modal.querySelector('#logiAdvisorInput');
  const composer = modal.querySelector('.logi-advisor-composer');
  input.maxLength = MAX_LOGI_DRAFT_CHARS;
  const counter = chatNode('output', '', 'logi-library-counter');
  counter.id = 'logiAdvisorCharCount';
  counter.setAttribute('for', input.id);
  input.setAttribute('aria-describedby', counter.id);
  input.after(counter);
  input.addEventListener('input', () => { counter.value = `${input.value.length} / ${input.maxLength}`; });
  const textFiles = chatNode('div', null, 'logi-library-attachments');
  textFiles.id = 'logiAdvisorTextFiles';
  input.before(textFiles);
  menu.prepend(chatButton(lt('guide'), () => {
    openLogiGuide();
  }));
  const fileInput = chatNode('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/png,image/jpeg,image/webp,image/gif,.txt,.log,.csv,.tsv,.md,.json';
  fileInput.multiple = true;
  fileInput.hidden = true;
  const addFiles = async (files) => {
    if (!files.length || modal.hidden) return;
    const key = modal._sessionKey;
    const context = modal._ctx;
    await reviewLogiFiles(files, modal._logiTextFiles || [], ({ images, textFiles }) => {
      if (modal.hidden || key !== modal._sessionKey || context !== modal._ctx) return false;
      if (imageDraft.images.length + images.length > MAX_LOGI_IMAGES) { showToast(lt('tooLarge'), 'error'); return false; }
      imageDraft.images.push(...images);
      modal._logiTextFiles = textFiles;
      renderInputAttachments(modal);
      return true;
    });
  };
  fileInput.addEventListener('change', () => {
    void addFiles([...fileInput.files]);
    fileInput.value = '';
  });
  const attach = chatButton('', () => fileInput.click());
  attach.id = 'logiAdvisorAttachFile';
  attach.className = 'logi-advisor-suggestions-button logi-advisor-attach-button';
  attach.setAttribute('aria-label', lt('attach'));
  attach.title = lt('attach');
  attach.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21 11.5-9 9a5.1 5.1 0 0 1-7.2-7.2l9.1-9.1a3.4 3.4 0 0 1 4.8 4.8l-9.1 9.1a1.7 1.7 0 0 1-2.4-2.4l8.4-8.4"/></svg>';
  composer.querySelector('.logi-advisor-input-row').prepend(fileInput, attach);
  const drag = chatNode('span', lt('drop'), 'logi-library-drop');
  drag.hidden = true;
  composer.prepend(drag);
  modal.addEventListener('dragover', event => {
    if (event.dataTransfer?.types.includes('Files')) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; drag.hidden = false; }
  });
  modal.addEventListener('dragleave', event => { if (!modal.contains(event.relatedTarget)) drag.hidden = true; });
  modal.addEventListener('drop', event => {
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault();
    drag.hidden = true;
    void addFiles([...event.dataTransfer.files]);
  });
}

function renderLogiComposerExtras(modal) {
  const input = modal?.querySelector('#logiAdvisorInput');
  const counter = modal?.querySelector('#logiAdvisorCharCount');
  if (counter && input) counter.value = `${input.value.length} / ${input.maxLength}`;
  const files = modal?.querySelector('#logiAdvisorTextFiles');
  files?.replaceChildren();
  for (const [index, file] of (modal?._logiTextFiles || []).entries()) {
    files?.append(chatButton(`${file.name} · ${lt('remove')}`, () => {
      modal._logiTextFiles.splice(index, 1);
      renderLogiComposerExtras(modal);
    }));
  }
  if (modal?._logiMessageEdit) files?.append(chatNode('span', lt('editDraft')), chatButton(lt('close'), () => {
    modal._logiMessageEdit = null;
    input.value = '';
    pendingLineAttachment = null;
    pendingQuoteAttachment = null;
    pendingSummaryAttachment = null;
    resetImageDraft();
    renderInputAttachments(modal);
    updateInputPlaceholder(modal);
  }));
}

function startLogiMessageEdit(modal, index) {
  const message = getModalRuntime(modal)?.messages?.[index];
  if (!message || isModalBusy(modal)) return;
  const scope = contextOrgScope(modal._ctx);
  if ((message.orgScope ?? scope) !== scope) { showToast(t('logi.framework.chat.contextChanged'), 'info'); return; }
  const input = modal.querySelector('#logiAdvisorInput');
  resetImageDraft();
  modal._logiMessageEdit = { key: modal._sessionKey, index, scope };
  imageDraft.images = normalizeLogiImages(message.images);
  modal._logiTextFiles = normalizeLogiTextFiles(message.textFiles);
  pendingLineAttachment = normalizeLineRef(message.lineRef);
  pendingQuoteAttachment = normalizeQuoteRef(message.quoteRef);
  pendingSummaryAttachment = normalizeSummaryRef(message.summaryRef);
  const note = pendingLineAttachment || pendingQuoteAttachment || pendingSummaryAttachment
    ? String(message.displayText || '') : visibleLogiUserMessage(message, '');
  input.value = note.slice(0, input.maxLength);
  renderInputAttachments(modal);
  input.focus();
}

async function openLogiRevisionChat(modal, end, { preserveDraft = false } = {}) {
  if (isModalBusy(modal)) return false;
  const currentKey = modal._sessionKey;
  const generation = modal._historyGeneration;
  const original = await readLogiSession(currentKey) || getModalRuntime(modal);
  if (!original || modal._sessionKey !== currentKey || modal.hidden) return false;
  const messages = original.messages.slice(0, end);
  const key = createLogiSessionKey('global');
  const meta = {
    ...original.meta, pinned: false, archived: false, unstartedCopy: true,
    chatTitle: `${original.meta?.chatTitle || original.meta?.title || 'Logi'} · ${lt('revisedChat')}`.slice(0, 100)
  };
  if (!await writeLogiSession(key, {
    messages, meta, generation, isNewChat: !messages.some(message => message.role === 'user'),
    // Branches retain their messages but obtain their own quota and live access checks.
    iteration: 0
  }) || !await selectGlobalLogiChat({ key, generation })) {
    showToast(t('logi.framework.history.saveError'), 'error');
    return false;
  }
  await openLogiModal(modal._liveCtx || modal._ctx, { preserveDraft });
  return modal._sessionKey === key;
}

function openLogiComparison(modal, index) {
  const key = modal._sessionKey;
  const rt = getModalRuntime(modal);
  const answer = rt?.messages[index];
  if (!answer?.variants?.length) return;
  const alternatives = [...answer.variants, answer];
  compareLogiVariants(alternatives, alternatives.length - 1, (choice) => {
    if (choice === alternatives.length - 1 || modal._sessionKey !== key || isModalBusy(modal) || rt.messages[index] !== answer) return;
    const remaining = alternatives.filter((_, n) => n !== choice).map(({ content, stopped, artifact }) => ({ content, stopped, artifact }));
    const { content, stopped, artifact } = alternatives[choice];
    rt.messages[index] = { ...answer, content, stopped, artifact, variants: remaining };
    rt.historyMemory = {};
    renderMessages(modal);
    void persistRuntime(key);
  });
}

async function reviseLogiAnswer(modal, index, resume) {
  if (isModalBusy(modal) || isChatBlocked()) return;
  const original = getModalRuntime(modal);
  const target = original?.messages[index];
  if (!target || target.role !== 'assistant' || (resume && !target.stopped)) return;
  const user = original.messages.slice(0, index).findLast(item => item.role === 'user');
  const scope = contextOrgScope(modal._ctx);
  if (!user || user.orgScope !== scope) { showToast(t('logi.framework.chat.contextChanged'), 'info'); return; }
  // An older answer is revised in its own copy so follow-up turns remain valid.
  if (original.messages.slice(index + 1).some(item => item.role === 'user') &&
      !await openLogiRevisionChat(modal, index + 1)) return;
  const key = modal._sessionKey;
  const run = async () => {
    if (modal._sessionKey !== key || isModalBusy(modal) || contextOrgScope(modal._ctx) !== scope) return;
    const rt = getRuntime(key);
    const latest = await readLogiSession(key);
    if (latest?.pending || (latest && latest.messages[index]?.id !== target.id)) return;
    if (latest) applySavedToRuntime(latest, rt);
    const answer = rt.messages[index];
    if (!answer || answer.role !== 'assistant') return;
    const ctx = modal._ctx;
    const turnId = createRequestId();
    const requestId = createRequestId();
    const lang = getPromptLang(rt.messages);
    // Build a read-only turn. The response is rendered as text and no model
    // tool call is executed, including calls returned by a provider in error.
    const requested = scopedLogiTurns(rt.messages.slice(0, index), scope);
    const surfaceId = ctx.surface?.id || ctx.payload?.surfaceId || '';
    const allowed = await filterLogiRecordHistory(requested, rt.contextSnapshots, key, surfaceId, scope);
    if (!allowed.includes(requested.at(-1))) { showToast(lt('recordHistory'), 'info'); return; }
    const recordShares = allowed.flatMap(({ messages }) => messages[0]?.recordShares || []);
    const requestTurn = requested.at(-1);
    const previousContext = rt.contextSnapshots.findLast(({ turnId, orgScope }) => turnId === requestTurn.anchor && orgScope === scope)?.context;
    const scoped = allowed.map(turn => ({
      ...turn,
      messages: turn.messages.filter(item => item.role === 'user' || (item.role === 'assistant' && !item.tool_calls?.length))
    }));
    const transcript = flattenLogiPromptTurns(scoped);
    const prefix = resume ? String(answer.content || '') : '';
    const instruction = resume ? (lang === 'es'
      ? 'Completa esta respuesta desde el fragmento guardado. Escribe solo la continuación.'
      : 'Finish this response from the saved fragment. Write only the continuation.')
      : (lang === 'es' ? 'Da una nueva respuesta a la última pregunta.' : 'Give a new answer to the last question.');
    if (prefix) transcript.push({ role: 'assistant', content: prefix.slice(-10000) });
    transcript.push({ role: 'user', content: instruction });
    clearStreamBubble(modal);
    Object.assign(rt, { activeTurnId: turnId, activeRequestId: requestId, thinkingStartedAt: Date.now(),
      processing: true, cancelRequested: false, revision: { index, resume } });
    bindSession(key);
    renderMessages(modal);
    syncBusyUi(modal);
    await persistRuntime(key);
    startTurnTimeout(key, turnId, modal, LOGI_TURN_TIMEOUT_MS);
    try {
      const payload = ctx.payload || {};
      const response = await requestLogiChat({
        requestId, sessionKey: key, generation: rt.generation, messages: transcript, logiLanguage: lang, recordShares,
        initialContext: previousContext,
        orgId: payload.orgId || '', surfaceId: payload.surfaceId || ctx.surface?.id || '',
        toolId: payload.toolId || '', isNewChat: rt.isNewChat || rt.meta?.unstartedCopy, historyReadOnly: true,
        surfaceAccess: { known: true, edit: false, navigate: false, execute: false, compare: false },
        ...buildChatMessageExtras()
      }, { isCurrent: () => shouldApplyTurnResult(key, turnId), onDelta: delta => {
        if (shouldApplyTurnResult(key, turnId) && modal._sessionKey === key) appendStreamDelta(modal, key, delta);
      } });
      if (!shouldApplyTurnResult(key, turnId) || modal._ctx !== ctx) return;
      const content = getVisibleAssistantContent(response?.content || '');
      if (!response?.ok || !content) {
        if (response?.interrupted) {
          const partial = getVisibleAssistantContent(modal._logiStreamRaw || '');
          if (partial) saveStoppedLogiAnswer(rt, partial);
        }
        showToast(response?.ok ? lt('empty') : mapErrorReason(response?.reason, response?.error, response?.errorKey), 'error');
        return;
      }
      rt.messages[index] = resume
        ? { ...answer, content: joinLogiContinuation(prefix, content), stopped: false }
        : withLogiVariant(answer, { content });
      rt.isNewChat = false;
      if (rt.meta) rt.meta.unstartedCopy = false;
      const source = rt.messages.slice(0, index).findLast((item) => item.role === 'user');
      if (source && recordShares.length) source.recordShares = [...new Map(recordShares.map((share) => [share.token, share])).values()];
      rt.historyMemory = {};
      applyIterationState(modal, response);
    } finally {
      if (rt.activeTurnId === turnId) {
        clearTurnTimeout(key);
        if (modal._sessionKey === key) clearStreamBubble(modal);
        rt.revision = null;
        finishTurnUi(key, turnId, modal);
        await persistRuntime(key);
      }
      if (modal._sessionKey === key && rt.messageQueue.length) void drainQueue(modal);
    }
  };
  // Do not wait behind a running turn in another tab to revise a stale answer.
  if (navigator.locks?.request) await navigator.locks.request(`sfoc-logi-turn:${key}`, { ifAvailable: true }, lock => lock && run());
  else await run();
}

function logiTurnMarkup(message, index, body) {
  const id = logiMessageId(message, index);
  const buttons = [
    ...(message.role === 'user' ? [['edit', lt('edit')]] : []),
    ...(message.stopped ? [['resume', lt('resume')]] : []),
    ...(message.variants?.length ? [['compare', lt('compare')]] : [])
  ];
  return `<div class="logi-turn" data-logi-message-id="${escapeHtml(id)}" tabindex="-1">${body}
    ${message.stopped ? `<span class="logi-library-stopped">${escapeHtml(lt('stopped'))}</span>` : ''}
    ${buttons.length ? `<div class="logi-library-turn-actions${message.role === 'user' ? ' logi-library-turn-actions--compact' : ''}">${buttons.map(([action, label]) => {
      const attributes = `type="button" data-logi-msg-action="${action}" data-msg-index="${index}"`;
      const text = escapeHtml(label);
      return action === 'edit'
        ? `<button ${attributes} class="logi-library-edit-icon" aria-label="${text}" title="${text}">${PENCIL_ICON_SVG}</button>`
        : `<button ${attributes} class="logi-library-button">${text}</button>`;
    }).join('')}</div>` : ''}
  </div>`;
}

function isVisibleLogiAssistantMessage(message) {
  return !isLogiWelcomeGreeting(message.content || '') &&
    (isVisibleAssistantContent(message.content || '') || message.stopped);
}

function renderMessages(modal) {
  const mount = modal.querySelector('#logiAdvisorMessageList');
  const scroller = mount?.parentElement;
  if (!scroller) return;
  const stickToBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 72;
  const previousScrollTop = scroller.scrollTop;
  const rt = getModalRuntime(modal);
  const sessionMessages = rt?.messages ?? messages;
  const showThinking = shouldShowThinking(rt);
  const parsed = modal._ctx?.getParsed?.() || null;
  const greetingOnly = isGreetingOnlyChat(sessionMessages);
  const viewDeps = getMessageViewDeps();
  const assistantGroups = groupLogiAssistantMessages(sessionMessages, isVisibleLogiAssistantMessage);
  const groupedAssistantIndices = new Set([...assistantGroups.values()].flat());

  /** @type {number} */
  let lastVisibleAssistantIndex = -1;
  sessionMessages.forEach((m, idx) => {
    if (
      m.role === 'assistant' &&
      !isLogiWelcomeGreeting(m.content || '') &&
      isVisibleAssistantContent(m.content || '')
    ) {
      lastVisibleAssistantIndex = idx;
    }
  });

  let request;
  const pendingFiles = [];
  const takeFiles = () => pendingFiles.splice(0).join('');
  const renderFileOnlyMessage = () => {
    const filesHtml = takeFiles();
    return filesHtml ? buildAssistantMessageHtml({ bodyHtml: '', filesHtml }, viewDeps) : '';
  };
  const guidedSteps = new Map();
  for (const step of rt?.workflowSteps || []) {
    const position = Math.min(step.at, sessionMessages.length);
    const bubble = step.role === 'user' ? buildUserMessageHtml(step, viewDeps)
      : buildAssistantMessageHtml({ bodyHtml: formatAssistantHtml(step.content, modal) }, viewDeps);
    guidedSteps.set(position, (guidedSteps.get(position) || '') + `<div class="logi-guided-chat-step" data-guided-role="${step.role}">${bubble}</div>`);
  }
  const messageHtml = sessionMessages
    .map((m, idx) => {
      if (m.role === 'user') {
        request = m;
        const files = (m.textFiles || []).map(file => `<span class="logi-advisor-line-badge">${escapeHtml(file.name)}</span>`).join('');
        return renderFileOnlyMessage() + logiTurnMarkup(m, idx, buildUserMessageHtml(m, viewDeps) + files);
      }
      if (m.role === 'assistant') {
        // Las actividades son un estado temporal del turno activo. No deben
        // quedar como líneas huérfanas cuando Logi ya ha contestado.
        const toolTrace = '';
        if (isLogiWelcomeGreeting(m.content || '')) return toolTrace;
        const fileHtml = m.artifact ? renderLogiArtifact(m.artifact, idx, t, request) : '';
        if (groupedAssistantIndices.has(idx) && !assistantGroups.has(idx)) {
          if (fileHtml) pendingFiles.push(fileHtml);
          return toolTrace;
        }
        const content = (assistantGroups.get(idx) || [idx]).map((index) => sessionMessages[index].content || '').filter(Boolean).join('\n\n');
        const bodyHtml = formatAssistantHtml(content, modal);
        if ((!isVisibleAssistantContent(m.content || '') || !bodyHtml.trim()) && !m.stopped) {
          if (fileHtml) pendingFiles.push(fileHtml);
          return toolTrace;
        }
        const actionsHtml = buildAssistantActionsHtml(idx, viewDeps);
        let followUpsHtml = '';
        if (!modal._ctx?.surface && !showThinking && idx === lastVisibleAssistantIndex && !greetingOnly) {
          const ids = getFollowUpActionIds(content, parsed);
          followUpsHtml = buildFollowUpChipsHtml(
            ids.map((id) => ({ id, label: getSuggestChipLabel(id, 'followUp') })),
            t('apexLogViewer.logi.followUpTitle')
          );
        }
        return logiTurnMarkup(m, idx, buildAssistantMessageHtml({
          bodyHtml, filesHtml: takeFiles() + fileHtml, toolTrace, actionsHtml, followUpsHtml
        }, viewDeps));
      }
      if (m.role === 'system') {
        return `<div class="logi-advisor-msg logi-advisor-msg--system">${escapeHtml(m.content || '')}</div>`;
      }
      if (m.role === 'tool' && m.name === 'ask_user_questions') {
        try {
          const result = JSON.parse(String(m.content || '{}'));
          const count = result.ok === true && Array.isArray(result.answers) ? result.answers.length : 0;
          if (count > 0) return `<div class="logi-advisor-msg logi-advisor-msg--system logi-clarification-result">${escapeHtml(count === 1 ? t('logi.framework.clarify.answeredOne') : t('logi.framework.clarify.answeredMany', { count }))}</div>`;
        } catch { /* malformed or cancelled calls are not displayed */ }
      }
      if (m.role === 'tool' && m.artifact) pendingFiles.push(renderLogiArtifact(m.artifact, idx, t, request));
      return '';
    })
    .map((html, index) => (guidedSteps.get(index) || '') + html)
    .join('') + (guidedSteps.get(sessionMessages.length) || '');
  mount.innerHTML = messageHtml + (showThinking ? '' : renderFileOnlyMessage());
  for (const turn of mount.querySelectorAll('[data-logi-message-id]')) {
    const citation = rt?.workflowCitations?.get(turn.dataset.logiMessageId);
    if (citation?.isCurrent()) {
      insertWorkflowCitations(turn, citation);
      continue;
    }
    const message = sessionMessages.find((entry) => entry.id === turn.dataset.logiMessageId && entry.role === 'assistant');
    const context = rt?.contextSnapshots?.find((item) => item.turnId === message?.turnId && item.context?.guidedWorkflow)?.context;
    if (Array.isArray(context?.evidence)) {
      insertWorkflowCitations(turn, { isCurrent: () => !modal.hidden,
        locator: new Map(context.evidence.map((item) => [item.citation, () => showSavedWorkflowEvidence(modal, item)])) });
    }
  }

  if (rt?.toolsSupported === false && !showThinking && sessionMessages.some((m) => m.role === 'assistant')) {
    mount.insertAdjacentHTML('beforeend', buildToolsUnsupportedNoticeHtml(viewDeps));
  }

  if (showThinking) {
    mount.insertAdjacentHTML('beforeend', buildThinkingBubbleHtml(getMessageViewDeps()));
    ensureThinkingRotation(modal, getThinkingDeps());
  } else {
    stopThinkingRotation();
  }
  scroller.scrollTop = stickToBottom ? scroller.scrollHeight : previousScrollTop;
}

/**
 * @param {HTMLElement} modal
 */
function syncBusyUi(modal) {
  updateInputPlaceholder(modal);
  const sendBtn = modal.querySelector('#logiAdvisorSend');
  const stopBtn = modal.querySelector('#logiAdvisorStop');
  const input = modal.querySelector('#logiAdvisorInput');
  const mount = modal.querySelector('#logiAdvisorMessages');
  const rt = getModalRuntime(modal);
  const busy = isModalBusy(modal);
  const workflow = isLogiWorkflowActive(modal);
  const hasDraft = Boolean(input?.value?.trim() || imageDraft.images.length || modal._logiTextFiles?.length ||
    pendingLineAttachment || pendingQuoteAttachment || pendingSummaryAttachment);
  const showStop = (busy || workflow) && !hasDraft;
  const blocked = isChatBlocked();
  const submitControl = modal.querySelector('.logi-advisor-submit-control');
  if (submitControl) submitControl.dataset.mode = showStop ? 'stop' : 'send';

  if (sendBtn) {
    sendBtn.hidden = showStop;
    sendBtn.disabled = blocked || modelSwitching || imageDraft.pending > 0;
  }
  if (stopBtn) {
    stopBtn.hidden = !showStop;
    const title = workflow ? workflowText('stopWorkflow') : t('apexLogViewer.logi.stop');
    stopBtn.setAttribute('aria-label', title);
    stopBtn.title = title;
  }
  if (input) input.disabled = blocked || modelSwitching;
  const modelTrigger = modal.querySelector('#logiAdvisorModel');
  if (modelTrigger) modelTrigger.disabled = busy || modelSwitching;
  for (const id of ['#logiAdvisorNewChat', '#logiAdvisorHistoryBtn']) {
    const button = modal.querySelector(id);
    if (button) button.disabled = busy;
  }
  if (busy) closeLogiModelMenu(modal);
  modal.querySelectorAll('.logi-advisor-chip').forEach((btn) => {
    btn.disabled = blocked || modelSwitching;
  });
  modal.querySelectorAll('[data-logi-msg-action="document"]').forEach((btn) => { btn.disabled = busy; });
  if (mount) mount.setAttribute('aria-busy', busy ? 'true' : 'false');

  renderQueuePanel(modal, getQueueDeps());
}

/**
 * @param {string} text
 */
function formatAssistantHtml(text, modal) {
  const instanceUrl = modal?._ctx?.payload?.instanceUrl || '';
  return renderLogiMarkdown(text, { instanceUrl });
}

/**
 * @param {string} content
 */
function isVisibleAssistantContent(content) {
  const raw = stripInvisibleChars(content).trim();
  if (!raw) return false;
  const html = formatAssistantHtml(raw, null);
  if (!html.trim()) return false;
  const text = stripInvisibleChars(raw.replace(/[\s`*_#>|-]/g, '')).trim();
  return text.length > 0 || /<(?:pre|hr|h[1-4]|ul|ol|table)\b/i.test(html);
}

/**
 * @param {string} content
 */
function getVisibleAssistantContent(content) {
  const raw = stripInvisibleChars(content).trim();
  return isVisibleAssistantContent(raw) ? raw : '';
}

function createRequestId() {
  return randomStagingId();
}

function getMaxIterations() {
  return usesOwnLogiProvider() ? Infinity : advisorConfig?.maxIterationsPerChat || 10;
}

function usesOwnLogiProvider() {
  return advisorConfig?.logiMode === 'byok' && advisorConfig.modeFallback !== true;
}

function isAtIterationLimit() {
  return iteration >= getMaxIterations();
}

/**
 * @param {string} [reason]
 */
function isUsageLimitReason(reason) {
  return (
    reason === 'MAX_CHATS_USER' || reason === 'MAX_CHATS_DAY' || reason === 'MAX_CHATS_MONTH'
  );
}

function isChatBlocked() {
  return !usesOwnLogiProvider() && (isAtIterationLimit() || Boolean(usageLimitReason));
}

/**
 * @param {HTMLElement} modal
 * @param {object} [res]
 */
function applyIterationState(modal, res) {
  if (res && Number.isFinite(Number(res.iteration))) {
    iteration = Math.max(iteration, Math.floor(Number(res.iteration)));
    if (boundSessionKey) {
      getRuntime(boundSessionKey).iteration = iteration;
    }
  }
  updateIterationsLabel(modal);
}

/**
 * @param {HTMLElement} modal
 * @param {object} [res]
 */
function handleMaxIterations(modal, res) {
  applyIterationState(modal, res);
  messageQueue.length = 0;
  if (boundSessionKey) {
    getRuntime(boundSessionKey).messageQueue.length = 0;
  }
  syncBusyUi(modal);
  appendAssistantMessage(t('apexLogViewer.logi.error.maxIterations'), modal);
}

/**
 * @param {HTMLElement} modal
 * @param {object} [res]
 */
function handleUsageLimit(modal, res) {
  const reason = res?.reason || usageLimitReason || 'MAX_CHATS_DAY';
  const wasBlocked = Boolean(usageLimitReason);
  usageLimitReason = reason;
  if (boundSessionKey) {
    getRuntime(boundSessionKey).usageLimitReason = reason;
  }
  messageQueue.length = 0;
  if (boundSessionKey) {
    getRuntime(boundSessionKey).messageQueue.length = 0;
  }
  syncBusyUi(modal);
  if (!wasBlocked) {
    appendAssistantMessage(mapErrorReason(reason), modal);
  }
}

/**
 * @param {HTMLElement} modal
 * @param {object} res
 * @returns {boolean}
 */
function isUsageLimitResponse(modal, res) {
  if (!res || res.ok) return false;
  if (isUsageLimitReason(res.reason)) {
    handleUsageLimit(modal, res);
    return true;
  }
  return false;
}

/**
 * @param {HTMLElement} modal
 * @param {object} res
 * @returns {boolean}
 */
function isMaxIterationsResponse(modal, res) {
  if (!res || res.ok) return false;
  if (res.reason === 'MAX_ITERATIONS') {
    handleMaxIterations(modal, res);
    return true;
  }
  return false;
}

/**
 * @param {string} text
 * @param {HTMLElement} modal
 * @param {{ quickActionId?: string, surfaceActionId?: string, inputKind?: string, lineRef?: LogiLineRef, quoteRef?: LogiQuoteRef, summaryRef?: LogiSummaryRef, displayText?: string }} [opts]
 */
async function enqueueUserMessage(text, modal, opts = {}) {
  if (modelSwitching) return;
  const trimmed = String(text || '').trim();
  const lineRef = normalizeLineRef(opts.lineRef);
  const quoteRef = normalizeQuoteRef(opts.quoteRef);
  const summaryRef = normalizeSummaryRef(opts.summaryRef);
  const images = normalizeLogiImages(opts.images);
  const textFiles = normalizeLogiTextFiles(opts.textFiles);
  if (!trimmed && !lineRef && !quoteRef && !summaryRef && !images.length && !textFiles.length) return;
  const quickSection = modal.querySelector('#logiAdvisorQuickSection');
  if (quickSection) quickSection.hidden = true;
  modal.querySelector('#logiAdvisorSuggestions')?.setAttribute('aria-expanded', 'false');

  if (isChatBlocked()) {
    if (usageLimitReason) {
      handleUsageLimit(modal, { reason: usageLimitReason });
    } else {
      handleMaxIterations(modal);
    }
    return;
  }

  /** @type {QueuedMessage} */
  if (modal._draftSession) {
    const key = await selectGlobalLogiChat({
      key: modal._sessionKey, generation: modal._historyGeneration
    }).catch(() => null);
    if (!key) { showToast(t('logi.framework.history.saveError'), 'error'); return; }
    if (key !== modal._sessionKey) await openLogiModal(modal._ctx, { preserveDraft: true });
    modal._draftSession = false;
  }
  const home = modal.querySelector('#logiAdvisorHome');
  if (home) home.hidden = true;
  const queueItem = {
    id: createRequestId(),
    text: buildQueuedMessageLlmText(trimmed, lineRef, quoteRef, summaryRef),
    context: modal._ctx
  };
  if (opts.workflow) queueItem.workflow = opts.workflow;
  if (images.length) queueItem.images = images;
  if (textFiles.length) queueItem.textFiles = textFiles;
  if (opts.answerOnly) queueItem.answerOnly = true;
  if (opts.quickActionId) {
    queueItem.quickActionId = opts.quickActionId;
  }
  if (opts.surfaceActionId) queueItem.surfaceActionId = opts.surfaceActionId;
  queueItem.inputKind = opts.inputKind || (opts.quickActionId ? 'contextual_action' : 'free_text');
  if (lineRef) {
    queueItem.lineRef = lineRef;
  }
  if (quoteRef) {
    queueItem.quoteRef = quoteRef;
  }
  if (summaryRef) {
    queueItem.summaryRef = summaryRef;
  }
  if (opts.displayText) queueItem.displayText = opts.displayText;
  else if (textFiles.length || (trimmed && (lineRef || quoteRef || summaryRef))) {
    queueItem.displayText = trimmed;
  }
  if (opts.priority) messageQueue.unshift(queueItem);
  else messageQueue.push(queueItem);
  syncBusyUi(modal);
  void drainQueue(modal);
}

/**
 * @param {HTMLElement} modal
 */
async function drainQueue(modal) {
  const key = modal._sessionKey;
  if (!key || !getRuntime(key).messageQueue.length) return;
  const run = async () => {
    if (key !== modal._sessionKey || modal._logiReplacingAction) return;
    const rt = getRuntime(key);
    if (rt.activeTurnId || rt.deleted) return;
    const saved = await readLogiSession(key);
    if (key !== modal._sessionKey || rt.deleted) return;
    if (saved) {
      applySavedToRuntime(saved, rt);
      rt.processing = false;
    }
    await drainOwnedQueue(modal);
  };
  if (navigator.locks?.request) {
    await navigator.locks.request(`sfoc-logi-turn:${key}`, run);
  } else {
    await run();
  }
}

async function drainOwnedQueue(modal) {
  const sessionKey = modal._sessionKey;
  if (!sessionKey) return;
  const rt = getRuntime(sessionKey);

  if (rt.processing || isLogiWorkflowBusy(modal) || !rt.messageQueue.length) return;
  if (isChatBlockedFor(rt)) {
    rt.messageQueue.length = 0;
    bindSession(sessionKey);
    if (rt.usageLimitReason) {
      handleUsageLimit(modal, { reason: rt.usageLimitReason });
    } else {
      handleMaxIterations(modal);
    }
    return;
  }

  const next = normalizeQueueItem(rt.messageQueue[0], getQueueDeps());
  const workflow = rt.messageQueue[0]?.workflow;
  if (rt.messageQueue[0]?.context && rt.messageQueue[0].context !== modal._ctx) {
    rt.messageQueue.shift();
    showToast(t('logi.framework.chat.contextChanged'), 'info');
    void drainQueue(modal);
    return;
  }
  if (!next || (workflow && !workflow.isCurrent())) {
    rt.messageQueue.shift();
    void drainQueue(modal);
    return;
  }

  const turnId = createRequestId();
  rt.processing = true;
  rt.thinkingStatus = '';
  rt.thinkingMode = 'default';
  rt.thinkingStartedAt = Date.now();
  rt.cancelRequested = false;
  rt.activeTurnId = turnId;
  rt.compactionInTurn = false;
  rt.activeRequestId = createRequestId();
  rt.lastCtx = modal._ctx;
  rt.lastAiMetrics = null;
  rt.messageQueue.shift();

  /** @type {ChatMessage} */
  const userMessage = {
    role: 'user', id: turnId, content: next.text, turnId,
    orgScope: workflow ? logiOrgScope(workflow.scope) : contextOrgScope(modal._ctx),
    orgId: workflow ? (workflow.scope[0] || '') : String(modal._ctx?.payload?.orgId || '')
  };
  if (next.images?.length) userMessage.images = next.images;
  if (next.textFiles?.length) userMessage.textFiles = next.textFiles;
  if (next.answerOnly) userMessage.answerOnly = true;
  if (next.quickActionId) {
    userMessage.quickActionId = next.quickActionId;
  }
  if (next.surfaceActionId) userMessage.surfaceActionId = next.surfaceActionId;
  if (next.inputKind) userMessage.inputKind = next.inputKind;
  if (next.lineRef) {
    userMessage.lineRef = next.lineRef;
  }
  if (next.quoteRef) {
    userMessage.quoteRef = next.quoteRef;
    if (next.quoteRef.recordShares?.length) userMessage.recordShares = next.quoteRef.recordShares;
  }
  if (next.summaryRef) {
    userMessage.summaryRef = next.summaryRef;
  }
  if (next.displayText) {
    userMessage.displayText = next.displayText;
  }
  rt.messages.push(userMessage);

  bindSession(sessionKey);
  await persistRuntime(sessionKey);
  syncBusyUi(modal);
  renderMessages(modal);

  const requestId = rt.activeRequestId;

  startTurnTimeout(sessionKey, turnId, modal, LOGI_TURN_TIMEOUT_MS);

  try {
    if (workflow) {
      rt.activeWorkflowTurn = turnId;
      try { await runGuidedWorkflowTurn(modal, sessionKey, requestId, turnId, workflow); }
      finally {
        if (rt.activeWorkflowTurn === turnId) rt.activeWorkflowTurn = '';
        finishTurnUi(sessionKey, turnId, modal);
      }
    } else await runChatTurn(modal, sessionKey, requestId, turnId);
  } finally {
    clearTurnTimeout(sessionKey);
    const rtAfter = getRuntime(sessionKey);
    rtAfter.turnDeadline = null;
    rtAfter.turnTimedOut = false;
    if (rt.activeTurnId === turnId) {
      stopThinkingRotation();
      rt.processing = false;
      rt.thinkingStatus = '';
      rt.thinkingReason = '';
      rt.thinkingMode = 'default';
      rt.thinkingStartedAt = 0;
      rt.activeTurnId = null;
      rt.activeRequestId = null;
    }
    rt.cancelRequested = false;
    await persistRuntime(sessionKey);
    onAdvisorJobFinished(modal, sessionKey);
    if (rt.messageQueue.length && modal._sessionKey === sessionKey) void drainQueue(modal);
  }
}

/**
 * @param {HTMLElement} modal
 * @param {string} sessionKey
 */
/**
 * @param {HTMLElement} modal
 * @param {{ silent?: boolean }} [opts]
 */
async function cancelActiveGeneration(modal, opts = {}) {
  const sessionKey = boundSessionKey || modal._sessionKey;
  if (!sessionKey) return;
  const rt = getRuntime(sessionKey);
  if (!rt.processing) return;
  if (!rt.activeTurnId) {
    const saved = await readLogiSession(sessionKey);
    if (saved?.pendingRequestId) await bg({ type: 'aiAdvisor:cancel', requestId: saved.pendingRequestId });
    return;
  }

  rt.cancelRequested = true;
  modal.dispatchEvent(new Event('sfoc-logi-approval-cancel'));
  const requestId = rt.activeRequestId;
  const partial = getVisibleAssistantContent(modal._logiStreamRaw || '');

  stopThinkingRotation();
  rt.processing = false;
  rt.thinkingStatus = '';
  rt.thinkingReason = '';
  rt.thinkingMode = 'default';
  rt.thinkingStartedAt = 0;
  rt.activeTurnId = null;
  rt.activeRequestId = null;
  clearStreamBubble(modal);

  if (!opts.silent) saveStoppedLogiAnswer(rt, partial);
  rt.revision = null;
  clearTurnTimeout(sessionKey);

  bindSession(sessionKey);
  renderMessages(modal);
  syncBusyUi(modal);

  if (requestId) {
    void bg({ type: 'aiAdvisor:cancel', requestId });
  }
  await persistRuntime(sessionKey);
}

function saveStoppedLogiAnswer(rt, content) {
  if (!rt.revision) {
    rt.messages.push({ id: createRequestId(), role: 'assistant', content, stopped: true });
    return;
  }
  const { index, resume } = rt.revision;
  const original = rt.messages[index];
  if (!content || !original) return;
  rt.messages[index] = resume
    ? { ...original, content: joinLogiContinuation(original.content || '', content), stopped: true }
    : withLogiVariant(original, { content, stopped: true });
}

/**
 * @param {string} sessionKey
 */
function wasCancelled(sessionKey) {
  return getRuntime(sessionKey).cancelRequested;
}

/**
 * @param {string} text
 * @param {HTMLElement} modal
 * @param {{ skipPersist?: boolean }} [opts]
 */
function appendAssistantMessage(text, modal, opts = {}) {
  const sessionKey = boundSessionKey || modal._sessionKey;
  if (!sessionKey) return;
  appendAssistantMessageForSession(text, modal, sessionKey, opts);
}

/**
 * @param {string} text
 * @param {HTMLElement} modal
 * @param {string} sessionKey
 * @param {{ skipPersist?: boolean }} [opts]
 */
function appendAssistantMessageForSession(text, modal, sessionKey, opts = {}) {
  const visible = getVisibleAssistantContent(text);
  if (!visible) return;
  const rt = getRuntime(sessionKey);
  rt.messages.push({ role: 'assistant', content: visible });
  refreshUiIfBound(modal, sessionKey);
  if (!opts.skipPersist) {
    void persistRuntime(sessionKey);
  }
}

async function onSendFromInput() {
  const modal = modalEl;
  if (!modal || modelSwitching || imageDraft.pending) return;
  const input = modal.querySelector('#logiAdvisorInput');
  const text = input?.value?.trim() || '';
  const lineRef = pendingLineAttachment;
  const quoteRef = pendingQuoteAttachment;
  const summaryRef = pendingSummaryAttachment;
  const images = imageDraft.images;
  const textFiles = modal._logiTextFiles || [];
  const edit = modal._logiMessageEdit;
  if (!text && !lineRef && !quoteRef && !summaryRef && !images.length && !textFiles.length) return;
  if (edit && (edit.key !== modal._sessionKey || edit.scope !== contextOrgScope(modal._ctx))) return;
  const inProgress = isModalBusy(modal) || isLogiWorkflowBusy(modal);
  if (!inProgress && !edit && !lineRef && !quoteRef && !summaryRef && !images.length &&
      submitLogiWorkflowAnswer(modal, text, textFiles)) {
    input.value = '';
    modal._logiTextFiles = [];
    renderInputAttachments(modal);
    updateInputPlaceholder(modal);
    syncBusyUi(modal);
    return;
  }
  const requestedWorkflow = !inProgress && !edit && !lineRef && !quoteRef && !summaryRef && !images.length && !textFiles.length && detectLogiWorkflow(text);
  const isLightningTest = requestedWorkflow === 'test' &&
    (modal._ctx?.surface?.id === 'logi.code-edit-lightning' || /\b(?:jest|lwc|aura)\b/i.test(text));
  const workflow = isLightningTest ? '' : requestedWorkflow;
  if (workflow && !modal._ctx?._historyOnly) {
    if (await openWorkflowInModal(modal, workflow, text)) {
      input.value = '';
      updateInputPlaceholder(modal);
      syncBusyUi(modal);
    }
    return;
  }
  if (edit) {
    if (modal._logiPreparingEdit) return;
    modal._logiPreparingEdit = true;
    try { if (!await openLogiRevisionChat(modal, edit.index, { preserveDraft: true })) return; }
    finally { modal._logiPreparingEdit = false; }
  }
  modal._logiMessageEdit = null;
  if (input) input.value = '';
  pendingLineAttachment = null;
  pendingQuoteAttachment = null;
  pendingSummaryAttachment = null;
  resetImageDraft();
  renderInputAttachments(modal);
  updateInputPlaceholder(modal);
  await enqueueUserMessage(text, modal, {
    images, textFiles, answerOnly: Boolean(edit),
    ...(lineRef ? { lineRef } : {}),
    ...(quoteRef ? { quoteRef } : {}),
    ...(summaryRef ? { summaryRef } : {})
  });
}

/**
 * Chat via the streaming port when available; falls back to a one-shot bg message.
 * (Implementation lives in logiTransport.js.)
 * @param {object} payload
 * @param {{ onDelta?: (text: string) => void }} [hooks]
 */
async function requestLogiChat(payload, hooks = {}) {
  if (payload.recordAccessChanged || payload.recordShares?.length && !await validLogiRecordShares(payload.sessionKey, payload.recordShares)) {
    return { ok: false, reason: 'LOGI_RECORD_ACCESS_CHANGED' };
  }
  if (hooks.isCurrent && !hooks.isCurrent()) return { ok: false, reason: 'CANCELLED' };
  if (modalEl?._sessionKey === payload.sessionKey && payload.initialContext != null) {
    const ctx = modalEl._ctx;
    const userIndex = payload.messages.findLastIndex(({ role }) => role === 'user');
    const toolResults = payload.messages.slice(userIndex + 1).filter(({ role, name }) => role === 'tool' && name !== 'logi_operation_receipt')
      .map(({ content }) => {
        try { return JSON.parse(content); } catch { return content; }
      });
    modalEl._logiPreparedContext = {
      sessionKey: payload.sessionKey, surfaceId: payload.surfaceId || ctx?.surface?.id || ctx?.payload?.surfaceId,
      orgScope: payload.orgScope || contextOrgScope(ctx), contextRef: ctx, initialContext: payload.initialContext,
      recordShares: payload.recordShares, historyReadOnly: payload.historyReadOnly, toolResults
    };
  }
  return requestLogiChatTransport(payload, hooks, { bg });
}

/**
 * @param {HTMLElement} modal
 * @param {string} sessionKey
 * @param {string} delta
 */
function appendStreamDelta(modal, sessionKey, delta) {
  if (!delta || !modal || modal.hidden) return;
  if (boundSessionKey !== sessionKey) return;
  const mount = modal.querySelector('#logiAdvisorMessageList');
  if (!mount) return;

  let bubble = mount.querySelector('.logi-advisor-msg--streaming');
  const existingBody = bubble?.querySelector('[data-stream-body]');
  const prev = existingBody?.dataset.raw || modal._logiStreamRaw || '';
  const next = prev + delta;
  modal._logiStreamRaw = next;

  // Los primeros fragmentos pueden contener solo sintaxis Markdown incompleta.
  // Hasta disponer de texto real conservamos la tarjeta de actividad, en lugar
  // de pintar bloques o líneas sin significado para la persona usuaria.
  const visible = getVisibleAssistantContent(next);
  const meaningful = visible.replace(/[\s#>*_`|\-]/g, '');
  if (meaningful.length < 3) return;

  if (!bubble) {
    // Sustituye el estado de actividad solo cuando ya existe respuesta visible.
    mount.querySelector('.logi-advisor-msg--thinking')?.remove();
    stopThinkingRotation();
    bubble = document.createElement('div');
    bubble.className = 'logi-advisor-msg logi-advisor-msg--assistant logi-advisor-msg--streaming';
    bubble.innerHTML = buildStreamingBubbleHtml(getMessageViewDeps());
    mount.appendChild(bubble);
  }

  const body = bubble.querySelector('[data-stream-body]');
  if (!body) return;
  // The raw text is updated on every delta (nothing is lost); the markdown render is
  // coalesced to one per animation frame. The final render stays exact: runChatTurn
  // calls clearStreamBubble() (which drops the pending frame) and then renders the
  // finished message through renderMessages().
  body.dataset.raw = next;
  const scheduler = getStreamScheduler(modal);
  if (!body.firstChild) {
    // First visible chunk: paint right away so the new bubble is never an empty box.
    scheduler.flush();
  } else {
    scheduler.schedule();
  }
}

/** @param {HTMLElement} modal */
function getStreamScheduler(modal) {
  if (modal._logiStreamScheduler) return modal._logiStreamScheduler;
  modal._logiStreamScheduler = createStreamRenderScheduler({
    render: () => {
      const body = modal.querySelector('.logi-advisor-msg--streaming [data-stream-body]');
      const mountEl = modal.querySelector('#logiAdvisorMessages');
      if (!body || !mountEl) return;
      const raw = String(body.dataset.raw || modal._logiStreamRaw || '');
      const stickToBottom = mountEl.scrollHeight - mountEl.scrollTop - mountEl.clientHeight < 72;
      body.innerHTML = formatAssistantHtml(getVisibleAssistantContent(raw), modal);
      if (stickToBottom) mountEl.scrollTop = mountEl.scrollHeight;
    }
  });
  return modal._logiStreamScheduler;
}

/**
 * @param {HTMLElement} modal
 */
function clearStreamBubble(modal) {
  modal?._logiStreamScheduler?.cancel();
  if (modal) modal._logiStreamRaw = '';
  modal?.querySelector('.logi-advisor-msg--streaming')?.remove();
}

/** Local editor edits must still target the buffer and permission current at turn start. */
async function logiEditBlockReason(modal, sessionKey, turnId, ctx) {
  const targetFailure = () => {
    if (modal.hidden || modal._sessionKey !== sessionKey || modal._ctx?.surface !== ctx.surface || !shouldApplyTurnResult(sessionKey, turnId)) return 'CONTEXT_CHANGED';
    if (contextOrgScope(modal._ctx) !== contextOrgScope(ctx)) return 'EDIT_ORGANIZATION_CHANGED';
    try {
      if (typeof ctx.surface?.getOrgId === 'function' && String(ctx.surface.getOrgId() || '') !== String(ctx.payload?.orgId || '')) return 'EDIT_ORGANIZATION_CHANGED';
      if (ctx._logiEditorReady === false) return 'EDITOR_NOT_READY';
      if (typeof ctx.surface?.getApplyTarget === 'function') {
        if (!ctx._logiApplyTarget) return 'EDITOR_NOT_READY';
        if (JSON.stringify(ctx.surface.getApplyTarget()) !== ctx._logiApplyTarget) return 'EDIT_TARGET_CHANGED';
      }
      return '';
    } catch { return 'EDITOR_NOT_READY'; }
  };
  const initialFailure = targetFailure();
  if (initialFailure) return initialFailure;
  if (!await isLogiSurfaceAvailable(ctx.surface.id)) return 'FEATURE_DISABLED';
  if (!await isLogiAccessAllowed('edit')) return 'EDIT_PERMISSION_DISABLED';
  if (await snapshotLogiOperationTarget(ctx).catch(() => '') !== ctx._logiOperationTarget) return 'EDIT_TARGET_CHANGED';
  return targetFailure();
}

function rememberLogiAppliedTarget(ctx, code) {
  if (ctx.surface?.id !== 'logi.anonymous-apex') return true;
  const target = ctx.surface.getApplyTarget?.();
  const initialTarget = JSON.parse(ctx._logiApplyTarget || '{}');
  const normalizeEditorText = (text) => text.replace(/\r\n/g, '\n').trim();
  if (typeof target?.editorCode === 'string' && target.orgId === ctx.payload?.orgId &&
      target.rightOrgId === initialTarget.rightOrgId && (!initialTarget.tabId || target.tabId === initialTarget.tabId) &&
      normalizeEditorText(target.editorCode) === normalizeEditorText(code)) {
    ctx._logiAppliedTarget = JSON.stringify(target);
    ctx._logiExecutionTarget = ctx._logiAppliedTarget;
    return true;
  }
  return false;
}

function logiOperationReason(reason, lang = getPromptLang()) {
  const key = `logi.framework.operation.reason.${reason}`;
  const localized = tForLang(lang, key);
  return localized === key ? '' : localized;
}

function logiEditFailureMessage(reason, lang) {
  const detail = logiOperationReason(reason, lang) || logiOperationReason('EDITOR_REJECTED_CHANGE', lang);
  return tForLang(lang, 'logi.framework.chat.localChangeFailed', { detail });
}

async function applyLogiChange(modal, sessionKey, turnId, ctx, actionId, code) {
  let failure = '';
  const canProceed = async () => !(failure = await logiEditBlockReason(modal, sessionKey, turnId, ctx));
  if (!await canProceed()) return failure;
  const surface = ctx.surface;
  let applied = false;
  try {
    const result = await surface.onApply({ markdown: code }, { actionId, payload: code, source: 'chat', canProceed });
    applied = result !== false && rememberLogiAppliedTarget(ctx, code);
  } catch { /* the tool reports an unsuccessful edit */ }
  if (!applied) return failure || 'EDITOR_REJECTED_CHANGE';
  ctx._logiLocalEditApplied = true;
  ctx._logiOperationTarget = await snapshotLogiOperationTarget(ctx).catch(() => undefined);
  if (modal._sessionKey === sessionKey && shouldApplyTurnResult(sessionKey, turnId)) showLogiUndoForSurface(modal, surface, actionId);
  return '';
}

async function snapshotLogiOperationTarget(ctx) {
  const { captureLogiPanelTarget } = await import('../../ui/logiPanelOperations.js');
  return JSON.stringify(await captureLogiPanelTarget(ctx.surface?.id));
}

function showLogiUndoForSurface(modal, surface, actionId) {
  if (typeof surface?.onUndo !== 'function') return;
  modal._pendingUndo = { surface, actionId };
  const button = modal.querySelector('#logiAdvisorUndo');
  if (button) button.hidden = false;
}

/**
 * @param {HTMLElement} modal
 * @param {string} sessionKey
 * @param {string} requestId
 * @param {string} turnId
 */
async function runChatTurn(modal, sessionKey, requestId, turnId) {
  const rt = getRuntime(sessionKey);
  const currentCtx =
    sessionKey === modal._sessionKey ? modal._ctx || {} : rt.lastCtx || modal._ctx || {};
  const ctx = { ...currentCtx };
  const lastUser = rt.messages.findLast((message) => message.role === 'user');
  if (lastUser?.answerOnly) ctx._historyOnly = true;
  ctx._logiInspectionOnly = ['contextual_action', 'custom_action'].includes(lastUser?.inputKind);
  if (!ctx._historyOnly && ctx.surface && !await isLogiSurfaceAvailable(ctx.surface.id, { force: true })) {
    if (shouldApplyTurnResult(sessionKey, turnId)) {
      appendAssistantMessageForSession(mapErrorReason('LOGI_SURFACE_DISABLED'), modal, sessionKey);
      finishTurnUi(sessionKey, turnId, modal);
    }
    return;
  }
  ctx._logiOperations = new Set();
  ctx._logiOperationResults = new Map();
  ctx._logiToolRounds = 0;
  const canAct = !ctx._historyOnly && !ctx._logiInspectionOnly;
  const loadPreviousApex = canAct && isLogiApexLoadAndRunRequested(lastUser);
  let apexToLoad = '';
  if (loadPreviousApex) {
    const userIndex = rt.messages.lastIndexOf(lastUser);
    const precedingUser = rt.messages.slice(0, userIndex).findLast((message) => message.role === 'user');
    if (precedingUser && precedingUser.orgScope === lastUser.orgScope && precedingUser.orgId === lastUser.orgId) {
      apexToLoad = resolvePreviousApexEdit(scopedLocalMessages(rt));
    }
    if (!apexToLoad) {
      appendAssistantMessageForSession(tForLang(getPromptLang(rt.messages), 'logi.framework.chat.apexBlockUnavailable'), modal, sessionKey);
      finishTurnUi(sessionKey, turnId, modal);
      return;
    }
  }
  const draftOperation = canAct && readLogiDraftExecution(lastUser);
  if (draftOperation && ctx.surface?.id !== LOGI_OPERATIONS[draftOperation].surfaceId) {
    const { resolveLogiProductSurface } = await import('./logiViewerActions.js');
    const target = await resolveLogiProductSurface(LOGI_OPERATIONS[draftOperation].surfaceId);
    let reason = target ? 'SELECT_TARGET_ORGANIZATION' : 'FEATURE_DISABLED';
    if (target && ctx.payload?.orgId && contextOrgScope(ctx) === lastUser.orgScope) {
      if (document.getElementById('typeSelect')) {
        reason = await moveLogiToWorkbenchSurface(target, modal, sessionKey, rt, turnId, ctx);
      } else {
        const tc = { function: { name: 'run_product_operation' } };
        const result = await executeLogiProductOperation(tc, modal, sessionKey, ctx, draftOperation);
        if (!shouldApplyTurnResult(sessionKey, turnId)) return;
        if (result.handoff) {
          await handOffLogiTurn(result.handoff, modal, sessionKey, turnId);
          return;
        }
        reason = JSON.parse(result.toolResult).reason;
      }
    }
    if (!shouldApplyTurnResult(sessionKey, turnId)) return;
    if (reason) {
      await storeLogiOperationReceipt(sessionKey, turnId, { ok: false, status: 'blocked', reason });
      finishTurnUi(sessionKey, turnId, modal);
      return;
    }
  }
  if (canAct && typeof ctx.surface?.prepareApplyTarget === 'function') {
    ctx._logiEditorReady = await ctx.surface.prepareApplyTarget().catch(() => false);
    if (!shouldApplyTurnResult(sessionKey, turnId)) return;
  }
  if (typeof ctx.surface?.getApplyTarget === 'function') {
    try { const target = ctx.surface.getApplyTarget(); ctx._logiApplyTarget = target ? JSON.stringify(target) : ''; }
    catch { ctx._logiApplyTarget = ''; }
  }
  ctx._logiExecutionTarget = ctx._logiApplyTarget;
  ctx._logiOperationTarget = canAct ? await snapshotLogiOperationTarget(ctx).catch(() => undefined) : 'null';
  const payload = ctx.payload || {};
  if (!ctx._historyOnly && ctx.getLiveSurfaceContext) {
    const queryDraft = ctx.surface?.id === 'logi.query-explorer' && isLogiEditRequested(lastUser?.displayText || lastUser?.content);
    const current = () => shouldApplyTurnResult(sessionKey, turnId) && modal._sessionKey === sessionKey &&
      modal._ctx?.surface === ctx.surface && contextOrgScope(modal._ctx) === lastUser?.orgScope;
    const review = lastUser?.surfaceActionId ? recordSampleReviewer(modal, sessionKey, current) : undefined;
    const { recordShare, ...prepared } = await ctx.getLiveSurfaceContext(sessionKey, lastUser?.surfaceActionId || (queryDraft ? 'nl_to_soql' : ''), review);
    if (!current()) { if (shouldApplyTurnResult(sessionKey, turnId)) finishTurnUi(sessionKey, turnId, modal); return; }
    ctx.surfaceContext = prepared;
    rememberRecordShare(rt, recordShare);
  }
  if (!shouldApplyTurnResult(sessionKey, turnId)) return;
  const scope = contextOrgScope(ctx);
  if (scope !== lastUser?.orgScope || (ctx.surface?.getOrgId && String(ctx.surface.getOrgId() || '') !== String(payload.orgId || ''))) {
    if (draftOperation) {
      await storeLogiOperationReceipt(sessionKey, turnId, { ok: false, status: 'blocked', reason: 'EDIT_ORGANIZATION_CHANGED' });
    } else {
      appendAssistantMessageForSession(t('logi.framework.chat.contextChanged'), modal, sessionKey);
    }
    finishTurnUi(sessionKey, turnId, modal);
    return;
  }
  ctx.scope = scope;
  const parsed = ctx.getParsed?.();
  const raw = ctx.getRawContent?.() || '';
  const lang = getPromptLang(rt.messages);

  const currentContext = buildCurrentLogContext(modal, parsed, payload, sessionKey, ctx);
  rt.contextSnapshots.push({ turnId, capturedAt: Date.now(), orgScope: scope, context: redactLogiSurfaceContext(currentContext) });
  rt.contextSnapshots = rt.contextSnapshots.slice(-16);
  await persistRuntime(sessionKey);
  if (!shouldApplyTurnResult(sessionKey, turnId)) return;
  const surface = ctx.surface;
  const resumedJob = canAct && await checkLogiPendingJob(modal, sessionKey, turnId, ctx, lastUser);

  // An edit-only follow-up can insert the previous block without calling the model.
  let activeFile = '';
  try { activeFile = JSON.parse(ctx._logiApplyTarget || '{}').file || ''; } catch { /* unavailable */ }
  const scopedMessages = scopedLocalMessages(rt);
  const previousCode = !canAct || loadPreviousApex || lastUser?.images?.length ? '' : surface?.id === 'logi.anonymous-apex' ? resolvePreviousApexEdit(scopedMessages)
    : LOGI_LOCAL_EDITOR_SURFACES.includes(surface?.id) ? resolvePreviousEditorEdit(scopedMessages, activeFile) : '';
  const editActionId = surface?.id === 'logi.anonymous-apex' ? 'draft_script' : 'edit_current_buffer';
  if (previousCode && typeof surface?.onApply === 'function') {
    const failure = await applyLogiChange(modal, sessionKey, turnId, ctx, editActionId, previousCode);
    if (!shouldApplyTurnResult(sessionKey, turnId)) return;
    const applied = !failure;
    const message = failure ? logiEditFailureMessage(failure, lang)
      : tForLang(lang, 'logi.framework.chat.localApplied');
    appendAssistantMessageForSession(message, modal, sessionKey, { skipPersist: true });
    const statusMessage = rt.messages.at(-1);
    if (statusMessage?.role === 'assistant') statusMessage.localEditStatus = applied ? 'applied' : 'not_applied';
    trackLogiUi('apply_to_editor', { sfoc_surface: surface.id, sfoc_tool_id: surface.toolId, sfoc_action_id: editActionId, sfoc_tool_ok: applied });
    finishTurnUi(sessionKey, turnId, modal);
    await persistRuntime(sessionKey);
    return;
  }

  const surfaceAccess = !canAct ? { known: true, edit: false, navigate: false, execute: false, compare: false }
    : await getLogiTurnAccess({ surfaceId: surface?.id, orgId: payload.orgId, canApply: typeof surface?.onApply === 'function' });

  const chatPayload = {
    requestId,
    sessionKey,
    ...await modelHistory(rt, requestId, sessionKey, payload.surfaceId || surface?.id || ''),
    initialContext: resumedJob ? { ...currentContext, confirmedOperationResults: [resumedJob] } : currentContext,
    ...(resumedJob ? { interpretOperationOnly: true } : {}),
    orgId: payload.orgId || '',
    logId: payload.logId || '',
    logiLanguage: lang,
    isNewChat: rt.isNewChat || rt.meta?.unstartedCopy,
    surfaceId: payload.surfaceId || surface?.id || '',
    toolId: payload.toolId || surface?.toolId || '',
    entryActionId: lastUser?.surfaceActionId || '',
    inputKind: lastUser?.inputKind || 'free_text',
    contextRevision: lastUser?.surfaceActionId ? Date.now() : payload.contextRevision || 0,
    surfaceCanApply: surfaceAccess.edit,
    draftExecution: draftOperation || undefined,
    surfaceAccess,
    historyReadOnly: ctx._historyOnly === true,
    inspectionOnly: ctx._logiInspectionOnly,
    ...buildChatMessageExtras()
  };
  if (!shouldApplyTurnResult(sessionKey, turnId)) return;

  let res = await requestLogiChat(chatPayload, {
    isCurrent: () => shouldApplyTurnResult(sessionKey, turnId),
    onDelta: (text) => {
      if (loadPreviousApex || !shouldApplyTurnResult(sessionKey, turnId)) return;
      appendStreamDelta(modal, sessionKey, text);
    }
  });
  if (res?.interrupted && shouldApplyTurnResult(sessionKey, turnId)) {
    const partial = getVisibleAssistantContent(modal._logiStreamRaw || '');
    clearStreamBubble(modal);
    saveStoppedLogiAnswer(rt, partial);
    finishTurnUi(sessionKey, turnId, modal);
    return;
  }
  if (res?.ok && chatPayload.isNewChat) {
    rt.isNewChat = false;
    if (rt.meta) rt.meta.unstartedCopy = false;
    if (Number.isFinite(Number(res.iteration))) rt.iteration = Math.max(rt.iteration, Math.floor(Number(res.iteration)));
    if (boundSessionKey === sessionKey) bindSession(sessionKey);
  }
  // If edit access was granted during this request, the model saw an obsolete
  // tool set. Reconsider once under the same chat/iteration reservation.
  if (res?.ok && !ctx._historyOnly && !loadPreviousApex && !chatPayload.surfaceCanApply && res.toolsSupported !== false &&
      !res.pendingOrgQuery && !(res.localToolCalls || []).length &&
      isLogiEditRequested(lastUser?.displayText || lastUser?.content || '') && shouldApplyTurnResult(sessionKey, turnId)) {
    const updatedAccess = await getLogiTurnAccess({ surfaceId: surface?.id, orgId: payload.orgId, canApply: typeof surface?.onApply === 'function' });
    if (updatedAccess.edit && shouldApplyTurnResult(sessionKey, turnId)) {
      clearStreamBubble(modal);
      res = await requestLogiChat({ ...chatPayload, isNewChat: false, skipIterationReserve: true, surfaceCanApply: true, surfaceAccess: updatedAccess }, {
        onDelta: (text) => { if (shouldApplyTurnResult(sessionKey, turnId)) appendStreamDelta(modal, sessionKey, text); }
      });
    }
  }
  if (chatPayload.isNewChat) {
    void bg({ type: 'aiAdvisor:checkUsageLimits' }).then((usageRes) => {
      if (modal._sessionKey === sessionKey) applyUsageHint(modal, usageRes);
    }).catch(() => {});
  }
  clearStreamBubble(modal);
  if (!shouldApplyTurnResult(sessionKey, turnId)) return;

  if (res?.ok) {
    rt.isNewChat = false;
  }
  if (Number.isFinite(Number(res?.iteration))) {
    rt.iteration = Math.max(rt.iteration, Math.floor(Number(res.iteration)));
  }
  bindSession(sessionKey);
  applyIterationState(modal, res);
  await persistRuntime(sessionKey);
  refreshUiIfBound(modal, sessionKey);

  if (!shouldApplyTurnResult(sessionKey, turnId)) return;

  if (isUsageLimitResponse(modal, res)) return;
  if (isMaxIterationsResponse(modal, res)) return;

  if (!shouldApplyTurnResult(sessionKey, turnId)) return;

  if (!res?.ok) {
    if (res?.reason === 'CANCELLED' || hasTurnTimedOut(sessionKey)) return;
    const reason = res?.reason || inferBridgeFailureReason(res);
    if (reason === 'LLM_TIMEOUT') {
      rt.turnTimedOut = true;
      clearTurnTimeout(sessionKey);
    }
    appendAssistantMessageForSession(
      mapErrorReason(reason, res?.error, res?.errorKey),
      modal,
      sessionKey
    );
    finishTurnUi(sessionKey, turnId, modal);
    return;
  }

  if (chatPayload.isNewChat && lastUser) {
    const titleText = lastUser?.quoteRef || lastUser?.summaryRef || lastUser?.lineRef
      ? lastUser.displayText || t('logi.framework.chat.actionSent')
      : visibleLogiUserMessage(lastUser, t('logi.framework.chat.actionSent'));
    void generateLogiChatTitle(modal, sessionKey, titleText, chatPayload.surfaceId, buildChatMessageExtras());
  }
  rememberTurnAiMetrics(sessionKey, res);
  if (loadPreviousApex) {
    res = { ...res, content: '', pendingOrgQuery: null, localToolCalls: [{
      id: `logi-load-apex-${turnId}`, type: 'function', function: {
        name: 'apply_active_tool_change', arguments: JSON.stringify({ action_id: 'draft_script', payload: apexToLoad })
      }
    }] };
  }
  await processLlmResponse(res, modal, sessionKey, ctx, parsed, raw, payload, lang, requestId, turnId);
  if (shouldApplyTurnResult(sessionKey, turnId)) {
    await persistRuntime(sessionKey);
    refreshUiIfBound(modal, sessionKey);
  }
}

function contextOrgScope(ctx) {
  return ctx?.scope || logiOrgScope(ctx?.getScopeOrgIds?.() || [ctx?.payload?.orgId, ctx?.payload?.rightOrgId]);
}

function scopedLocalMessages(rt) {
  const scope = rt.messages.findLast((message) => message.role === 'user')?.orgScope || '[]';
  return scopedLogiTurns(rt.messages, scope).flatMap((turn) => turn.messages);
}

function scopedLogiReceipts(rt, scope) {
  const receipts = [];
  let turnScope;
  for (const message of rt.messages) {
    if (message.role === 'user') turnScope = message.orgScope;
    if (turnScope === scope && message.name === 'logi_operation_receipt') receipts.push(message);
  }
  return receipts;
}

function stampLogiTargets(rt, targets) {
  const user = rt.messages.findLast((message) => message.role === 'user');
  if (!user || !targets.length) return;
  user.orgScope = logiOrgScope([...JSON.parse(user.orgScope || '[]'), ...targets]);
}

function legacyRecordTurn(turn, snapshots) {
  return snapshots.some(({ turnId, context }) => turnId === turn.anchor && context?.contextMeta?.confirmedRecordData === true) ||
    turn.messages.some(({ role, name, content }) => role === 'tool' &&
      (name === 'org_query' && /"records"\s*:\s*\[\s*\{/.test(content) ||
        ['inspect_active_tool', 'run_product_operation', 'request_current_execution'].includes(name) && /"(?:rows|records)"\s*:\s*\[\s*[\[{"-]/.test(content)));
}

async function filterLogiRecordHistory(turns, snapshots, sessionKey, surfaceId, scope) {
  const allowed = await Promise.all(turns.map(async (turn) => {
    const shares = turn.messages[0]?.recordShares;
    if (!shares?.length) return !legacyRecordTurn(turn, snapshots);
    return shares.every((share) => share.surfaceId === surfaceId && share.orgScope === scope) &&
      await validLogiRecordShares(sessionKey, shares);
  }));
  return turns.filter((_turn, index) => allowed[index]);
}

async function modelHistory(rt, requestId, sessionKey, surfaceId) {
  const scope = rt.messages.findLast((message) => message.role === 'user')?.orgScope || '[]';
  // Old entries predate per-turn scope and may include another org's results.
  const legacyScope = 'unscoped-legacy';
  const scoped = scopedLogiTurns(rt.messages, scope, legacyScope);
  const snapshots = rt.contextSnapshots || [];
  const turns = await filterLogiRecordHistory(scoped, snapshots, sessionKey, surfaceId, scope);
  const active = scoped.at(-1);
  const activeShares = active?.messages[0]?.recordShares || [];
  if (activeShares.length && !turns.includes(active)) {
    return { messages: [], recordAccessChanged: true, generation: rt.generation };
  }
  rt.historyMemory ||= {};
  const memory = rt.historyMemory[scope];
  const budget = budgetLogiTranscript(turns, memory?.recordSafe ? memory : null);
  let summary = budget.summary;
  const compactable = budget.older.filter(({ messages }) => !messages[0]?.recordShares?.length);
  if (compactable.length && !rt.compactionInTurn && !rt.cancelRequested && !rt.deleted) {
    rt.compactionInTurn = true;
    const compacted = await bg({
      type: 'aiAdvisor:compactHistory', requestId, generation: rt.generation,
      previousSummary: summary, turns: logiCompactionInput(compactable), ...buildChatMessageExtras()
    });
    if (compacted?.ok && compacted.summary && !rt.cancelRequested && !rt.deleted) {
      summary = compacted.summary;
      rt.historyMemory[scope] = { anchor: budget.older.at(-1).anchor, summary, recordSafe: true };
      await persistRuntime(sessionKey);
    }
  }
  const jobs = [];
  const seen = new Set();
  const scopedOrgIds = JSON.parse(scope);
  for (const message of scopedLogiReceipts(rt, scope).reverse()) {
    try {
      const { jobId, orgId, jobKind, status } = JSON.parse(message.content);
      if (!orgId || !jobId || !scopedOrgIds.includes(orgId) || seen.has(jobId)) continue;
      seen.add(jobId);
      if (status === 'queued') jobs.push({ orgId, jobId, jobKind, status });
      if (jobs.length === 5) break;
    } catch { /* skip malformed historical receipts */ }
  }
  const historySummary = jobs.length ? `${summary.slice(0, 2650)}\nPending job references: ${JSON.stringify(jobs)}` : summary;
  const recordShares = new Map(activeShares.map((share) => [share.token, share]));
  for (const turn of budget.turns) {
    for (const share of turn.messages[0]?.recordShares || []) recordShares.set(share.token, share);
  }
  for (const share of recordShares.values()) rememberRecordShare(rt, share);
  return { messages: flattenLogiPromptTurns(budget.turns), historySummary, generation: rt.generation,
    ...(recordShares.size ? { recordShares: [...recordShares.values()] } : {}) };
}

async function checkLogiPendingJob(modal, sessionKey, turnId, ctx, user) {
  const text = logiActionText(user);
  if (!ctx.surface || !/\b(?:estado|status|resultado|resultados|result|results|termino|finished|completed)\b/.test(text) ||
      !isLogiOperationRequested(user, { intent: 'read' })) return null;
  const rt = getRuntime(sessionKey);
  const orgId = ctx.payload?.orgId;
  const isCurrent = () => !modal.hidden && modal._sessionKey === sessionKey && shouldApplyTurnResult(sessionKey, turnId) &&
    orgId === ctx.surface.getOrgId?.();
  if (!orgId || !isCurrent()) return null;
  const seen = new Set();
  let pending;
  const scope = contextOrgScope(ctx);
  for (const message of scopedLogiReceipts(rt, scope).reverse()) {
    let receipt;
    try { receipt = JSON.parse(message.content); } catch { continue; }
    if (receipt.orgId !== orgId || !receipt.jobId || seen.has(receipt.jobId)) continue;
    seen.add(receipt.jobId);
    if (receipt.status === 'queued' && ['apexTests', 'deployment'].includes(receipt.jobKind)) { pending = receipt; break; }
  }
  if (!pending) return null;
  if (!await isLogiSurfaceAvailable(ctx.surface.id) || !await isLogiAccessAllowed('compare', orgId)) {
    return { ok: false, reason: 'OPERATION_PERMISSION_DISABLED' };
  }
  if (!isCurrent()) return null;
  const result = pending.jobKind === 'apexTests'
    ? await (await import('../../ui/apexTestsPanel.js')).readApexTestResultForLogi(orgId, pending.jobId, isCurrent)
    : await (await import('../../ui/logiPanelOperations.js')).pollLogiDeployment(pending, isCurrent);
  if (!isCurrent()) return null;
  const { evidence } = await prepareLogiOperationEvidence(ctx.surface, result);
  rt.messages.push({ role: 'tool', name: 'logi_operation_receipt', content: JSON.stringify(evidence), turnId });
  rt.messages.push({ role: 'system', content: t(`logi.framework.operation.${evidence.status}`, { detail: pending.jobId }), turnId });
  await persistRuntime(sessionKey);
  return evidence;
}

/**
 * @param {object} res
 * @param {HTMLElement} modal
 * @param {string} sessionKey
 * @param {object} ctx
 * @param {object} parsed
 * @param {string} raw
 * @param {object} payload
 * @param {'es'|'en'} lang
 * @param {string} requestId
 * @param {string} turnId
 */
async function processLlmResponse(res, modal, sessionKey, ctx, parsed, raw, payload, lang, requestId, turnId) {
  if (!shouldApplyTurnResult(sessionKey, turnId)) return;
  if (modal._sessionKey === sessionKey && contextOrgScope(modal._ctx) !== contextOrgScope(ctx)) {
    appendAssistantMessageForSession(t('logi.framework.chat.contextChanged'), modal, sessionKey);
    finishTurnUi(sessionKey, turnId, modal);
    return;
  }

  const rt = getRuntime(sessionKey);
  const canAct = !ctx._historyOnly && !ctx._logiInspectionOnly;
  if (ctx._logiInspectionOnly) {
    const readOnlyTools = ['inspect_active_tool', 'inspect_related_diagnostic', 'ask_user_questions', 'prepare_logi_result',
      'fetch_log_lines', 'fetch_parsed_section', 'search_log', 'get_stack_around', 'get_hotspots'];
    res = { ...res, pendingOrgQuery: null, localToolCalls: (res.localToolCalls || []).filter((call) => readOnlyTools.includes(call?.function?.name)) };
  }

  const isActing = (res.localToolCalls || []).some((call) =>
    ['run_product_operation', 'request_current_execution', 'run_selected_comparison', 'open_logi_view', 'open_product_tool'].includes(call?.function?.name));
  let visibleContent = isActing ? '' : getVisibleAssistantContent(res.content || '');
  const lastUser = [...rt.messages].reverse().find((item) => item.role === 'user');
  const userRequest = String(lastUser?.surfaceActionId ? lastUser.content : lastUser?.displayText || lastUser?.content || '');
  const draftOperation = canAct && readLogiDraftExecution(lastUser);
  const requestedCalls = [...(res.localToolCalls || [])];
  if (draftOperation === 'run_apex' && canAct && ctx.surface?.id === 'logi.anonymous-apex' &&
      !ctx._logiFallbackProposed && !res.pendingOrgQuery &&
      !requestedCalls.some((call) => ['apply_active_tool_change', 'ask_user_questions'].includes(call?.function?.name))) {
    const code = extractSingleApexBlock(getVisibleAssistantContent(res.content || ''));
    if (code) requestedCalls.unshift({ id: `logi-apply-apex-${turnId}`, type: 'function', function: {
      name: 'apply_active_tool_change', arguments: JSON.stringify({ action_id: 'draft_script', payload: code })
    } });
  }
  let fallbackCode = '';
  const fallbackActionId = {
    'logi.anonymous-apex': 'draft_script',
    'logi.query-explorer': 'nl_to_soql'
  }[ctx.surface?.id] || 'edit_current_buffer';
  if (canAct && !ctx._logiLocalEditApplied && !ctx._logiOperations.size &&
      (res.toolsSupported === false || (draftOperation && !requestedCalls.length)) && modal._sessionKey === sessionKey) {
    if (ctx.surface?.id === 'logi.anonymous-apex' && !draftOperation && isLogiEditRequested(userRequest)) fallbackCode = extractSingleApexBlock(visibleContent);
    else if (ctx.surface?.id === 'logi.query-explorer' && isLogiEditRequested(userRequest)) {
      const blocks = [...visibleContent.matchAll(/(?:^|\n)```(?:soql|sosl|sql)?[ \t]*\n([\s\S]*?)\n```(?=\s|$)/gi)];
      const query = blocks.length === 1 ? blocks[0][1].trim() : '';
      if (/^(?:SELECT|FIND)\b/i.test(query) && query.length <= 100_000) fallbackCode = query;
    }
    else if (['logi.code-edit', 'logi.code-edit-lightning'].includes(ctx.surface?.id) && isCurrentEditorEditRequested(userRequest)) {
      let fileName = '';
      try { fileName = JSON.parse(ctx._logiApplyTarget || '{}').file || ''; } catch { /* unavailable */ }
      const explicitFullReplacement = /\b(?:todo el archivo|archivo completo|entire file|whole file|full file)\b/i.test(userRequest);
      fallbackCode = extractCompleteEditorBlock(visibleContent, fileName, { explicitFullReplacement });
    }
  }
  let fallbackFailure = null;
  if (fallbackCode && typeof ctx.surface?.onApply === 'function') {
    fallbackFailure = await applyLogiChange(modal, sessionKey, turnId, ctx, fallbackActionId, fallbackCode);
    ctx._logiEditFailure = fallbackFailure;
    trackLogiUi('apply_to_editor', { sfoc_surface: ctx.surface.id, sfoc_tool_id: ctx.surface.toolId, sfoc_action_id: fallbackActionId, sfoc_tool_ok: !fallbackFailure });
    if (!fallbackFailure) visibleContent = reconcileAppliedEditorMessage(visibleContent);
  }
  if (!shouldApplyTurnResult(sessionKey, turnId)) return;

  const apexTestRequest = draftOperation ? null : readLogiApexTestConversation(rt.messages);
  const canRouteApexTests = canAct && apexTestRequest && !res.pendingOrgQuery &&
    !ctx._logiFallbackProposed && !ctx._logiOperations.has('request_current_execution');
  // The target and organization are known for a named test, regardless of panel selection.
  const routeNamedTests = canRouteApexTests && apexTestRequest.kind === 'named' && Boolean(ctx.payload?.orgId);
  const clarificationCall = routeNamedTests ? null : requestedCalls.find((call) => call?.function?.name === 'ask_user_questions');
  const localCalls = clarificationCall ? [clarificationCall] : [...requestedCalls];
  if (draftOperation && !clarificationCall && canAct && !res.pendingOrgQuery &&
      !ctx._logiFallbackProposed && !ctx._logiOperations.size && (ctx._logiLocalEditApplied ||
        localCalls.some((call) => call.function?.name === 'apply_active_tool_change'))) {
    ctx._logiFallbackProposed = true;
    const edits = localCalls.filter((call) => call.function?.name === 'apply_active_tool_change');
    localCalls.splice(0, localCalls.length, ...edits, { id: `logi-draft-${turnId}`, type: 'function', function: {
      name: draftOperation === 'run_apex' ? 'request_current_execution' : 'run_product_operation',
      arguments: draftOperation === 'run_apex' ? '{}' : JSON.stringify({ operation_id: draftOperation })
    } });
  }
  const editorOperation = readLogiCurrentEditorOperation(lastUser);
  if (editorOperation && canAct && !res.pendingOrgQuery && !ctx._logiFallbackProposed && !ctx._logiOperations.size) {
    ctx._logiFallbackProposed = true;
    localCalls.splice(0, localCalls.length, { id: `logi-editor-${turnId}`, type: 'function', function: {
      name: 'run_product_operation', arguments: JSON.stringify({ operation_id: editorOperation })
    } });
  }
  if (canRouteApexTests && !clarificationCall && (routeNamedTests ||
      localCalls.every((call) => ['inspect_active_tool', 'open_product_tool'].includes(call?.function?.name)))) {
    ctx._logiFallbackProposed = true;
    localCalls.splice(0, localCalls.length, { id: `logi-tests-${turnId}`, type: 'function', function: {
      name: 'run_product_operation', arguments: JSON.stringify({ operation_id: 'run_tests' })
    } });
  }
  if (canAct && res.toolsSupported === false && !localCalls.length && ctx._logiOperations.size === 0 && !ctx._logiFallbackProposed) {
    const viewer = inferLogiViewRequest(lastUser);
    if (viewer) {
      ctx._logiFallbackProposed = true;
      localCalls.push({ id: `logi-view-${turnId}`, type: 'function', function: { name: 'open_logi_view', arguments: JSON.stringify(viewer) } });
    }
  }
  if (!clarificationCall && canAct && !apexTestRequest && ctx.surface?.id === 'logi.anonymous-apex' &&
      isLogiExecutionRequested(lastUser) && !ctx._logiOperations.has('request_current_execution') &&
      !localCalls.some((call) => call?.function?.name === 'request_current_execution' || call?.function?.name === 'run_product_operation') &&
      (ctx._logiAppliedTarget || localCalls.some((call) => call?.function?.name === 'apply_active_tool_change') ||
        (!isLogiEditRequested(userRequest) && localCalls.length === 0))) {
    localCalls.push({ id: `logi-run-${turnId}`, type: 'function', function: { name: 'request_current_execution', arguments: '{}' } });
  }
  const proposedNavigation = localCalls.length === 1 && localCalls[0].function?.name === 'open_product_tool';
  if (!clarificationCall && !draftOperation && canAct && !res.pendingOrgQuery &&
      (!localCalls.length || proposedNavigation) && !ctx._logiFallbackProposed && ctx._logiOperations.size === 0) {
    const activeOperations = listLogiOperations(ctx.surface?.id || '_').filter((operation) => isLogiOperationRequested(lastUser, operation));
    const { resolveLogiProductSurface } = await import('./logiViewerActions.js');
    const namedCandidates = await Promise.all(listLogiOperations().map(async (operation) => {
      if (operation.surfaceId === ctx.surface?.id || !isLogiOperationRequested(lastUser, operation)) return false;
      const target = await resolveLogiProductSurface(operation.surfaceId);
      return target && namesLogiSurface(lastUser, target.id, target.toolId, target.navigationLabels) ? operation : null;
    }));
    const namedOperations = namedCandidates.filter(Boolean);
    const candidates = namedOperations.length || proposedNavigation ? namedOperations : activeOperations.filter((operation) =>
      !['read', 'read_or_compare'].includes(operation.intent) ||
      /\b(?:carga|actualiza|recarga|refresca|analiza|describe|compara|load|refresh|fetch|analy[sz]e|compare)\b/.test(logiActionText(lastUser)) ||
      namesLogiSurface(lastUser, operation.surfaceId, ctx.surface?.toolId, ctx.surface?.navigationLabels));
    if (candidates.length === 2 && candidates.every(({ intent }) => intent === 'rest')) {
      const { getRestExplorerLogiState, isLogiReadOnlyRestRequest } = await import('../../ui/restExplorerPanel.js');
      const { method, uri } = getRestExplorerLogiState().form;
      const read = isLogiReadOnlyRestRequest(method, uri);
      const incompatible = candidates.findIndex(({ id }) => id === (read ? 'send_rest_write' : 'send_rest_read'));
      if (incompatible !== -1) candidates.splice(incompatible, 1);
    }
    if (candidates.length === 1) {
      ctx._logiFallbackProposed = true;
      localCalls.splice(0, localCalls.length, { id: `logi-operation-${turnId}`, type: 'function', function: {
        name: 'run_product_operation', arguments: JSON.stringify({ operation_id: candidates[0].id })
      } });
    }
  }
  if (canAct && !res.pendingOrgQuery && !localCalls.length && !ctx._logiFallbackProposed) {
    const destinations = LOGI_NAVIGABLE_SURFACES.filter((id) => {
      const target = getLogiSurface(id);
      return id !== ctx.surface?.id && isLogiNavigationRequested(lastUser, id, target?.toolId, target?.navigationLabels);
    });
    if (destinations.length === 1) {
      ctx._logiFallbackProposed = true;
      localCalls.push({ id: `logi-nav-${turnId}`, type: 'function', function: {
        name: 'open_product_tool', arguments: JSON.stringify({ surface_id: destinations[0] })
      } });
    }
  }
  const acting = localCalls.some((call) => ['run_product_operation', 'request_current_execution', 'run_selected_comparison',
    'open_logi_view', 'open_product_tool'].includes(call?.function?.name));
  if (visibleContent && (!acting || fallbackFailure !== null)) {
    const document = !localCalls.length && !res.pendingOrgQuery && !modal.hidden && modal._sessionKey === sessionKey &&
      isLogiArtifactRequested(lastUser, 'document') && !rt.messages.some((item) => item.turnId === turnId && item.artifact?.kind === 'document')
      ? prepareLogiArtifact(readLogiDocumentReply(visibleContent), lastUser) : null;
    const hasFormat = document && logiArtifactFormats(document, lastUser).length > 0;
    const canAttach = hasFormat && rt.messages.filter((item) => item.artifact).length < MAX_LOGI_ARTIFACTS_PER_SESSION;
    rt.messages.push({ role: 'assistant', content: visibleContent, ...(canAttach ? { artifact: document, turnId } : {}) });
    if (document && !canAttach) showToast(t(hasFormat ? 'logi.framework.artifact.limit' : 'logi.framework.artifact.unsupportedFormat'), 'info');
    await persistRuntime(sessionKey);
    refreshUiIfBound(modal, sessionKey);
  }
  if (fallbackFailure !== null && shouldApplyTurnResult(sessionKey, turnId)) {
    appendAssistantMessageForSession(fallbackFailure ? logiEditFailureMessage(fallbackFailure, lang)
      : tForLang(lang, 'logi.framework.chat.localApplied'), modal, sessionKey, { skipPersist: true });
    const statusMessage = rt.messages.at(-1);
    if (statusMessage?.role === 'assistant') statusMessage.localEditStatus = fallbackFailure ? 'not_applied' : 'applied';
  }
  // An execution in a compound request must use the result of the edit, even
  // when the provider emitted both calls together or listed execution first.
  const priority = (call) => {
    if (call?.function?.name === 'apply_active_tool_change') return 0;
    if (call?.function?.name === 'run_product_operation') {
      try {
        const { operation_id } = JSON.parse(call.function.arguments);
        if (operation_id === 'validate_code' || operation_id === 'validate_lightning') return 1;
      } catch { /* malformed calls are validated before execution */ }
    }
    return 2;
  };
  localCalls.sort((a, b) => priority(a) - priority(b));
  const toolBatch = localCalls.map(({ function: call }) => [call?.name, call?.arguments]);
  const batchSignature = JSON.stringify(toolBatch);
  const clarificationLimitReported = rt.messages.some(({ turnId: id, name, content }) =>
    id === turnId && name === 'ask_user_questions' && content?.includes('clarification_limit'));
  const repeats = localCalls.length && batchSignature === ctx._lastLogiToolBatch && (!clarificationCall || clarificationLimitReported);
  ctx._lastLogiToolBatch = batchSignature;
  const capped = localCalls.length && res.limited !== false && !usesOwnLogiProvider() && ++ctx._logiToolRounds > 8;
  if (repeats || capped) {
    appendAssistantMessageForSession(t(repeats ? 'logi.framework.operation.repeated' : 'logi.framework.operation.stepLimit'), modal, sessionKey);
    finishTurnUi(sessionKey, turnId, modal);
    return;
  }
  const batch = [];
  const executesDraftApex = draftOperation === 'run_apex' && localCalls.some((call) => call.function?.name === 'request_current_execution');
  for (const tc of localCalls) {
    const contextual = await executeContextualToolCall(tc, modal, sessionKey, ctx);
    if (!shouldApplyTurnResult(sessionKey, turnId)) return;
    if (contextual?.handoff) {
      await handOffLogiTurn(contextual.handoff, modal, sessionKey, turnId);
      return;
    }
    if (contextual?.interrupted) { finishTurnUi(sessionKey, turnId, modal); return; }
    if (tc?.function?.name === 'ask_user_questions' && (modal.hidden || modal._sessionKey !== sessionKey)) {
      finishTurnUi(sessionKey, turnId, modal);
      return;
    }
    const fallback = contextual || (ctx._historyOnly
      ? { name: tc?.function?.name || 'unavailable', args: {}, toolResult: JSON.stringify({ ok: false, error: 'historical_context_only' }) }
      : executeLocalToolCalls([tc], { raw, parsed, lang })[0]);
    if (!fallback) continue;
    const { name, args, toolResult, artifact } = fallback;
    if (['run_product_operation', 'run_selected_comparison', 'request_current_execution'].includes(name)) {
      try {
        const result = JSON.parse(toolResult);
        if (!result.ok && !result.status) await storeLogiOperationReceipt(sessionKey, turnId, { ...result, status: 'blocked' });
      } catch { /* use the available tool result */ }
    }
    batch.push({ tc, message: {
      role: 'tool',
      tool_call_id: tc.id,
      name,
      content: toolResult,
      ...(artifact ? { artifact } : {}),
      turnId
    } });
    if (name === 'apply_active_tool_change') {
      const { ok, reason } = JSON.parse(toolResult);
      if (ok || !executesDraftApex) {
        rt.messages.push({ role: 'system', content: ok ? tForLang(lang, 'logi.framework.chat.localChangeApplied')
          : logiEditFailureMessage(reason, lang), turnId });
      }
    }

    rt.thinkingMode = 'tools';
    rt.thinkingStatus = t('apexLogViewer.logi.thinkingTools');
    rt.thinkingReason = formatToolActivityLabel(name, args, t);
  }
  if (batch.length) {
    const operationEvidence = res.toolsSupported === false
      ? batch.map(({ message }) => ({ operation: message.name, result: message.content }))
      : null;
    if (res.toolsSupported !== false) {
      rt.messages.push({ role: 'assistant', content: '', tool_calls: batch.map(({ tc }) => tc), turnId });
      rt.messages.push(...batch.map(({ message }) => message));
    }
    await persistRuntime(sessionKey);
    refreshUiIfBound(modal, sessionKey);

    if (!shouldApplyTurnResult(sessionKey, turnId)) return;
    if (modal._sessionKey === sessionKey && contextOrgScope(modal._ctx) !== contextOrgScope(ctx)) {
      appendAssistantMessageForSession(t('logi.framework.chat.contextChanged'), modal, sessionKey);
      finishTurnUi(sessionKey, turnId, modal);
      return;
    }
    if (res.limited === false || usesOwnLogiProvider()) startTurnTimeout(sessionKey, turnId, modal, LOGI_TURN_TIMEOUT_MS);

    payload = ctx.payload || payload;
    const surfaceAccess = !canAct ? { known: true, edit: false, navigate: false, execute: false, compare: false }
      : await getLogiTurnAccess({ surfaceId: ctx.surface?.id, orgId: payload.orgId, canApply: typeof ctx.surface?.onApply === 'function' });
    if (!shouldApplyTurnResult(sessionKey, turnId)) return;
    const followUp = await requestLogiChat({
      requestId,
      sessionKey,
      ...await modelHistory(rt, requestId, sessionKey, payload.surfaceId || ctx.surface?.id || ''),
      initialContext: {
        ...buildLogContextForModal(modal, ctx.getParsed?.(), payload, sessionKey, ctx),
        ...(operationEvidence ? { confirmedOperationResults: operationEvidence } : {})
      },
      orgId: payload.orgId || '',
      logId: payload.logId || '',
      logiLanguage: lang,
      interpretOperationOnly: routeNamedTests || res.toolsSupported === false ||
        Boolean(draftOperation && batch.some(({ message }) => ['request_current_execution', 'run_product_operation'].includes(message.name))),
      draftExecution: draftOperation && !ctx._logiLocalEditApplied ? draftOperation : undefined,
      isNewChat: false,
      skipIterationReserve: true,
      surfaceId: payload.surfaceId || ctx.surface?.id || '',
      toolId: payload.toolId || ctx.surface?.toolId || '',
      entryActionId: [...rt.messages].reverse().find((item) => item.role === 'user')?.surfaceActionId || '',
      inputKind: [...rt.messages].reverse().find((item) => item.role === 'user')?.inputKind || 'free_text',
      contextRevision: payload.contextRevision || 0,
      surfaceCanApply: surfaceAccess.edit,
      surfaceAccess,
      historyReadOnly: ctx._historyOnly === true,
      inspectionOnly: ctx._logiInspectionOnly,
      ...buildChatMessageExtras()
    });
    if (Number.isFinite(Number(followUp?.iteration))) {
      rt.iteration = Math.max(rt.iteration, Math.floor(Number(followUp.iteration)));
    }
    bindSession(sessionKey);
    applyIterationState(modal, followUp);
    await persistRuntime(sessionKey);
    refreshUiIfBound(modal, sessionKey);

    if (!shouldApplyTurnResult(sessionKey, turnId)) return;
    if (isMaxIterationsResponse(modal, followUp)) return;

    if (!followUp?.ok) {
      if (followUp?.reason === 'CANCELLED' || !shouldApplyTurnResult(sessionKey, turnId)) return;
      if (hasTurnTimedOut(sessionKey)) return;
      if (followUp?.reason === 'LLM_TIMEOUT') {
        rt.turnTimedOut = true;
        clearTurnTimeout(sessionKey);
      }
      appendAssistantMessageForSession(
        mapErrorReason(followUp?.reason, followUp?.error, followUp?.errorKey),
        modal,
        sessionKey
      );
      finishTurnUi(sessionKey, turnId, modal);
      return;
    }
    rememberTurnAiMetrics(sessionKey, followUp);
    await processLlmResponse(followUp, modal, sessionKey, ctx, parsed, raw, payload, lang, requestId, turnId);
    if (!shouldApplyTurnResult(sessionKey, turnId)) return;
    return;
  }

  if (res.pendingOrgQuery && canAct) {
    await runPendingOrgQueryFlow(
      modal,
      sessionKey,
      ctx,
      parsed,
      raw,
      payload,
      lang,
      requestId,
      res.pendingOrgQuery,
      turnId,
      getOrgFlowDeps()
    );
    return;
  }

  emitChatTurnSuccess(sessionKey, payload);
  finishTurnUi(sessionKey, turnId, modal);
  const pendingNavigation = rt.pendingNavigation;
  rt.pendingNavigation = null;
  if (pendingNavigation?.turnId === turnId && modal._sessionKey === sessionKey && !modal.hidden && !rt.cancelRequested) {
    const target = getLogiSurface(pendingNavigation.surfaceId);
    const navigation = await import('../../ui/appModeNav.js');
    const mode = target && navigation.toolToMode(target.toolId);
    if (mode && navigation.getVisibleToolsForMode(mode).includes(target.toolId) &&
        await isLogiSurfaceAvailable(target.id) && await isLogiAccessAllowed('navigate') && modal._sessionKey === sessionKey && !modal.hidden && !rt.cancelRequested && !rt.processing) {
      await navigation.navigateToModeAndTool(mode, target.toolId, { userInitiated: true });
    }
  }
}

async function executeContextualToolCall(tc, modal, sessionKey, ctx) {
  const name = String(tc?.function?.name || '');
  if (!['ask_user_questions', 'inspect_active_tool', 'inspect_related_diagnostic', 'open_product_tool', 'open_logi_view', 'run_selected_comparison', 'run_product_operation', 'apply_active_tool_change', 'request_current_execution', 'prepare_logi_result'].includes(name)) return null;
  let args = {};
  try { args = JSON.parse(tc?.function?.arguments || '{}'); } catch { args = {}; }
  const surface = ctx?.surface;
  if (ctx?._historyOnly && !['ask_user_questions', 'prepare_logi_result'].includes(name)) {
    return { tc, name, args: {}, toolResult: JSON.stringify({ ok: false, error: 'historical_context_only', guidance: 'This is saved historical context. Ask the user to reopen the original item before inspecting current data or performing actions.' }) };
  }
  if (name === 'run_product_operation' || name === 'run_selected_comparison') {
    const operationId = name === 'run_selected_comparison' ? 'compare_metadata_types' : args.operation_id;
    return executeLogiProductOperation(tc, modal, sessionKey, ctx, operationId, args.target);
  }
  if (name === 'open_logi_view') {
    const rt = getRuntime(sessionKey);
    const turnId = rt.activeTurnId;
    const kind = String(args.kind || '');
    const target = String(args.target || '').trim().slice(0, 100);
    const user = rt.messages.findLast((message) => message.role === 'user');
    const orgId = String(ctx.payload?.orgId || '');
    const current = () => !modal.hidden && modal._sessionKey === sessionKey && modal._ctx?.surface === ctx.surface &&
      contextOrgScope(modal._ctx) === contextOrgScope(ctx) &&
      String(ctx.surface?.getOrgId?.() || '') === orgId && shouldApplyTurnResult(sessionKey, turnId);
    const canProceed = async () => current() && await isLogiAccessAllowed('navigate') &&
      (kind === 'panel_tab' || await isLogiAccessAllowed('compare', orgId)) && current();
    const respond = (result) => ({ tc, name, args: {}, toolResult: JSON.stringify(result) });
    if (!isLogiViewerRequested(user, kind, target)) return respond({ ok: false, reason: 'OPERATION_NOT_REQUESTED' });
    if (!await canProceed()) return respond({ ok: false, reason: 'OPERATION_PERMISSION_DISABLED' });
    const requestKey = JSON.stringify([name, kind, target]);
    if (ctx._logiOperations.has(requestKey)) return respond(ctx._logiOperationResults.get(requestKey) || { ok: false, reason: 'ALREADY_REQUESTED_THIS_TURN' });
    ctx._logiOperations.add(requestKey);
    const { LOGI_VIEW_SURFACES, openLogiViewer } = await import('./logiViewerActions.js');
    const destination = LOGI_VIEW_SURFACES[kind];
    if (destination && destination !== ctx.surface?.id && document.getElementById('typeSelect')) {
      const targetSurface = getLogiSurface(destination);
      if (!orgId || !targetSurface) return respond({ ok: false, reason: 'SELECT_TARGET_ORGANIZATION' });
      const moved = await moveLogiToWorkbenchSurface(targetSurface, modal, sessionKey, rt, turnId, ctx);
      if (moved) return respond({ ok: false, reason: moved });
    }
    const result = await openLogiViewer(kind, target, ctx, canProceed).catch(() => ({ ok: false, reason: 'OPEN_FAILED' }));
    ctx._logiOperationResults.set(requestKey, result);
    return respond(result);
  }
  if (name === 'prepare_logi_result') {
    const rt = getRuntime(sessionKey);
    const lastUser = [...rt.messages].reverse().find((item) => item.role === 'user');
    const artifact = prepareLogiArtifact(normalizeLogiArtifact(args), lastUser);
    if (!artifact || modal.hidden || modal._sessionKey !== sessionKey || !isLogiArtifactRequested(lastUser, artifact.kind)) {
      return { tc, name, args: {}, toolResult: JSON.stringify({ ok: false, error: 'invalid_or_unrequested_result' }) };
    }
    const formats = logiArtifactFormats(artifact, lastUser);
    if (!formats.length) {
      const guidance = artifact.kind === 'document' && !artifact.columns.length
        ? 'If the requested format is CSV, prepare the actual table with columns and rows. For other unsupported formats, say that the format is unavailable and ask which supported one to use.'
        : 'Say that the requested format is unavailable and ask which supported one to use.';
      return { tc, name, args: {}, toolResult: JSON.stringify({ ok: false, error: 'unsupported_result_format', guidance }) };
    }
    if (rt.messages.filter((item) => item.artifact).length >= MAX_LOGI_ARTIFACTS_PER_SESSION) {
      return { tc, name, args: {}, toolResult: JSON.stringify({ ok: false, error: 'result_limit', guidance: 'Explain that this conversation has reached its local result limit and ask the user to start a new conversation.' }) };
    }
    if (artifact.kind === 'chart' || artifact.kind === 'diagram') {
      const sourceContext = { ...buildLogContextForModal(modal, ctx.getParsed?.(), ctx.payload || {}, sessionKey, ctx) };
      delete sourceContext.resumeSummary;
      const sources = [sourceContext];
      for (const message of scopedLocalMessages(rt)) {
        if (message.role === 'user' && !message.surfaceActionId && !message.quickActionId) sources.push(String(message.displayText || message.content || ''));
        if (message.role === 'tool' && ['inspect_active_tool', 'inspect_related_diagnostic', 'fetch_log_lines', 'fetch_parsed_section', 'search_log', 'get_stack_around', 'get_hotspots'].includes(message.name)) {
          try {
            const result = JSON.parse(String(message.content || '{}'));
            const contextual = ['inspect_active_tool', 'inspect_related_diagnostic'].includes(message.name);
            if (contextual ? result.ok === true : result && !result.error) sources.push(result);
          } catch { /* ignore malformed results */ }
        }
      }
      const verified = artifact.kind === 'chart' ? chartHasEvidence(artifact, sources) : diagramHasEvidence(artifact, sources);
      if (!verified) return { tc, name, args: {}, toolResult: JSON.stringify({ ok: false, error: 'visualization_evidence_missing', guidance: 'Do not invent values or relationships; ask the user to load or provide the underlying data.' }) };
    }
    return { tc, name, args: {}, artifact, toolResult: JSON.stringify({
      ok: true, result: 'file_ready', formats, guidance: 'Briefly describe the file. It appears below your reply with buttons to open or download it.'
    }) };
  }
  if (name === 'ask_user_questions') {
    const questions = normalizeLogiClarificationQuestions(args.questions);
    if (!questions || modal._sessionKey !== sessionKey || modal.hidden) {
      return { tc, name, args: {}, toolResult: JSON.stringify({ ok: false, error: 'invalid_or_unavailable_questions' }) };
    }
    const rt = getRuntime(sessionKey);
    const turnId = rt.activeTurnId;
    if (!canAskLogiClarification(rt.messages, turnId)) {
      return { tc, name, args: {}, toolResult: JSON.stringify({ ok: false, error: 'clarification_limit', guidance: 'Do not ask again this turn. Explain what remains uncertain and provide safe next steps.' }) };
    }
    clearTurnTimeout(sessionKey);
    rt.thinkingStatus = t('logi.framework.clarify.waiting');
    rt.thinkingReason = '';
    refreshUiIfBound(modal, sessionKey);
    stopThinkingRotation();
    let interrupted = false;
    const answers = await showLogiClarification({ questions, mount: modal.querySelector('#logiAdvisorApproval'), root: modal, t, escapeHtml, onInterrupt: () => { interrupted = true; } });
    if (!interrupted && shouldApplyTurnResult(sessionKey, turnId) && modal._sessionKey === sessionKey && !modal.hidden) {
      startTurnTimeout(sessionKey, turnId, modal, LOGI_TURN_TIMEOUT_MS);
    }
    return { tc, name, args: {}, interrupted, toolResult: JSON.stringify(answers ? { ok: true, answers } : { ok: false, error: 'user_cancelled' }) };
  }
  if (name === 'open_product_tool') {
    const { resolveLogiProductSurface, openWorkbenchToolForLogi } = await import('./logiViewerActions.js');
    const target = await resolveLogiProductSurface(String(args.surface_id || ''));
    const rt = getRuntime(sessionKey);
    const turnId = rt.activeTurnId;
    const lastUser = [...rt.messages].reverse().find((item) => item.role === 'user');
    if (!target || target.id === 'logi.home' || target.id === surface?.id || modal._sessionKey !== sessionKey || modal.hidden ||
        !(await isLogiAccessAllowed('navigate')) ||
        !isLogiNavigationRequested(lastUser, target.id, target.toolId, target.navigationLabels) || !(await isLogiSurfaceAvailable(target.id)) || modal._sessionKey !== sessionKey || !shouldApplyTurnResult(sessionKey, turnId)) {
      return { tc, name, args: {}, toolResult: JSON.stringify({ ok: false, error: 'navigation_not_authorized' }) };
    }
    const navigation = await import('../../ui/appModeNav.js');
    const mode = navigation.toolToMode(target.toolId);
    if (!mode || !navigation.getVisibleToolsForMode(mode).includes(target.toolId) || modal._sessionKey !== sessionKey || !shouldApplyTurnResult(sessionKey, turnId)) {
      return { tc, name, args: {}, toolResult: JSON.stringify({ ok: false, error: 'tool_not_available' }) };
    }
    if (!document.getElementById('typeSelect')) {
      if (!await isLogiAccessAllowed('navigate') || !shouldApplyTurnResult(sessionKey, turnId)) {
        return { tc, name, args: {}, toolResult: JSON.stringify({ ok: false, error: 'navigation_not_authorized' }) };
      }
      const opened = await openWorkbenchToolForLogi(mode, target.toolId, String(ctx.payload?.orgId || '')).catch(() => false);
      return { tc, name, args: {}, toolResult: JSON.stringify({ ok: opened, navigated: opened }) };
    }
    rt.pendingNavigation = { surfaceId: target.id, turnId: rt.activeTurnId };
    return { tc, name, args: {}, toolResult: JSON.stringify({ ok: true, queued: true, navigated: false, guidance: 'Navigation is queued until the response ends; it does not execute the destination tool.' }) };
  }
  if (name === 'inspect_related_diagnostic') {
    const targetId = String(args.surface_id || '');
    const actionId = String(args.action_id || '');
    const target = getLogiSurface(targetId);
    const orgId = String(ctx?.payload?.orgId || '');
    const result = await readRelatedLogiDiagnostic({
      source: surface, target, actionId, orgId, sessionKey,
      isCurrent: () => modal._sessionKey === sessionKey && !modal.hidden,
      isAvailable: isLogiSurfaceAvailable, readContext: readSurfaceContextForChat
    });
    trackLogiUi('tool_call', { sfoc_surface: surface?.id, sfoc_tool_id: surface?.toolId, sfoc_internal_tool: name, sfoc_tool_ok: result.ok });
    if (!result.ok && result.error !== 'context_changed') {
      const hint = result.hintKey ? tForLang('en', result.hintKey) : '';
      result.guidance = hint && hint !== result.hintKey ? hint : 'Open the relevant tool in the extension and load its results first.';
      delete result.hintKey;
    }
    return { tc, name, args: {}, toolResult: JSON.stringify(result) };
  }
  if (name === 'request_current_execution') {
    const rt = getRuntime(sessionKey);
    const lastUser = rt.messages.findLast((item) => item.role === 'user');
    const tests = readLogiDraftExecution(lastUser) ? null : readLogiApexTestConversation(rt.messages);
    if (tests && surface?.id !== 'logi.apex-tests') {
      return executeLogiProductOperation(tc, modal, sessionKey, ctx, 'run_tests');
    }
    const editorOperation = readLogiCurrentEditorOperation(lastUser);
    if (editorOperation && (editorOperation !== 'run_apex' || surface?.id !== 'logi.anonymous-apex')) {
      return executeLogiProductOperation(tc, modal, sessionKey, ctx, editorOperation);
    }
    const asksToRun = surface?.id === 'logi.apex-tests' ? Boolean(tests) : isLogiExecutionRequested(lastUser);
    if (modal._sessionKey !== sessionKey || !asksToRun || !['logi.anonymous-apex', 'logi.apex-tests'].includes(surface?.id)) {
      return { tc, name, args: {}, toolResult: JSON.stringify({ ok: false, reason: 'OPERATION_NOT_REQUESTED' }) };
    }
    const risk = logiExecutionRisk(surface.id);
    const orgId = String(ctx?.payload?.orgId || '');
    const toTool = (result) => ({ tc, name, args: {}, toolResult: JSON.stringify(result) });
    if (!orgId) return toTool({ ok: false, reason: 'SELECT_TARGET_ORGANIZATION' });
    const isApex = surface.id === 'logi.anonymous-apex';
    if (isApex && (ctx._logiEditFailure || (isLogiEditRequested(lastUser?.displayText || lastUser?.content) && !ctx._logiAppliedTarget))) {
      const editReason = ctx._logiEditFailure || 'APEX_SCRIPT_NOT_PREPARED';
      return toTool({ ok: false, reason: 'REQUESTED_EDIT_NOT_APPLIED', editReason, detail: logiOperationReason(editReason) });
    }
    if (!risk || !(await isLogiAccessAllowed(risk, orgId))) {
      return { tc, name, args: {}, toolResult: JSON.stringify({ ok: false, reason: 'EXECUTION_PERMISSION_DISABLED', guidance: `Ask the user to enable ${risk} execution permission in the Logi access menu for this organization.` }) };
    }
    if (ctx._logiOperations.has(name)) {
      return toTool(ctx._logiOperationResults.get(name) || { ok: false, reason: 'ALREADY_REQUESTED_THIS_TURN' });
    }
    try {
      const readOnlyKey = 'sfocOrgReadOnlyById';
      const turnId = rt.activeTurnId;
      const expected = ctx._logiExecutionTarget && JSON.parse(ctx._logiExecutionTarget);
      const orgIds = [orgId, ...(expected?.rightOrgId ? [expected.rightOrgId] : [])];
      const currentTarget = () => !isApex || (!!expected && JSON.stringify(surface.getApplyTarget?.()) === ctx._logiExecutionTarget);
      const canProceed = async (orgIds) => {
        const [available, permissions, ...allowed] = await Promise.all([
          isLogiSurfaceAvailable(surface.id), chrome.storage.local.get(readOnlyKey),
          ...orgIds.map((id) => isLogiAccessAllowed(risk, id))
        ]);
        const sameSelection = isApex || tests?.kind !== 'selected' || await snapshotLogiOperationTarget(ctx).catch(() => '') === ctx._logiOperationTarget;
        return modal._sessionKey === sessionKey && !modal.hidden && modal._ctx?.surface === surface &&
          contextOrgScope(modal._ctx) === contextOrgScope(ctx) &&
          shouldApplyTurnResult(sessionKey, turnId) &&
          available && permissions && allowed.every(Boolean) && surface.getOrgId?.() === ctx.payload.orgId &&
          orgIds.every((id) => !permissions[readOnlyKey]?.[id]) && sameSelection && currentTarget();
      };
      if (!currentTarget()) return toTool({ ok: false, reason: 'CONTEXT_CHANGED' });
      const readOnly = await chrome.storage.local.get(readOnlyKey);
      if (orgIds.some((id) => readOnly?.[readOnlyKey]?.[id])) return toTool({ ok: false, reason: 'ORG_READ_ONLY' });
      if (!(await canProceed(orgIds))) return toTool({ ok: false, reason: 'PERMISSION_OR_CONTEXT_CHANGED' });
      stampLogiTargets(rt, orgIds);
      ctx._logiOperations.add(name);
      const autoField = risk === 'red' ? 'autoRed' : 'autoWarning';
      const canSkipConfirmation = async (targets) => targets.length === 1 && await isLogiAccessAllowed(autoField, orgId) && await canProceed(targets);
      const confirmAction = async (action) => {
        if (!(await canProceed([action.orgId]))) return false;
        const context = resolveSfocOrgConfirmationContext(action.orgId);
        const expectedSandbox = context.org?.isSandbox;
        clearTurnTimeout(sessionKey);
        const approved = await showLogiExecutionApproval({
          mount: modal.querySelector('#logiAdvisorApproval'), root: modal, context, action, risk, t, escapeHtml,
          isStillValid: async () => {
            if (!(await canProceed([action.orgId]))) return false;
            const current = resolveSfocOrgConfirmationContext(action.orgId);
            return current.id === context.id && current.label === context.label &&
              current.org?.isSandbox === expectedSandbox;
          }
        });
        if (shouldApplyTurnResult(sessionKey, turnId)) startTurnTimeout(sessionKey, turnId, modal, LOGI_TURN_TIMEOUT_MS);
        return approved;
      };
      let result;
      let debugOutput;
      if (isApex) {
        const panel = await import('../../ui/anonymousApexPanel.js');
        result = await panel.runAnonymousApex({ canProceed, canSkipConfirmation, confirmAction, expectedTarget: currentTarget });
        if (shouldApplyTurnResult(sessionKey, turnId) && modal._sessionKey === sessionKey && !modal.hidden && result?.logSources?.length) {
          const output = (await Promise.all(result.logSources.map(async (source) => ({
            org: source.label, output: await panel.readAnonymousApexLogiOutput(source)
          })))).filter(({ output }) => output);
          if (output.some(({ output }) => output.lines.length)) {
            const prepared = await prepareLogiOperationEvidence(surface, {
              rows: output.flatMap(({ org, output }) => output.lines.map((line) => ({ org, line }))),
              logTruncated: output.some(({ output }) => output.truncated)
            }, { sessionKey, dataClass: 'record-data', authorizeRecordSample: recordSampleReviewer(modal, sessionKey,
              () => shouldApplyTurnResult(sessionKey, turnId) && contextOrgScope(modal._ctx) === contextOrgScope(ctx)) });
            const { recordShare, ...evidence } = prepared;
            rememberRecordShare(rt, recordShare);
            debugOutput = evidence.dataOmitted ? { status: 'record_values_omitted' } : evidence;
          }
          if (!debugOutput && output.length) debugOutput = { status: 'no_debug_lines' };
        }
      } else {
        const panel = await import('../../ui/apexTestsPanel.js');
        result = await panel.runApexTestsForLogi(tests, { canProceed, canSkipConfirmation, confirmAction,
          isCurrent: () => shouldApplyTurnResult(sessionKey, turnId) && modal._sessionKey === sessionKey && !modal.hidden });
      }
      const ok = result?.ok === true;
      trackLogiUi('tool_call', { sfoc_surface: surface.id, sfoc_tool_id: surface.toolId, sfoc_internal_tool: name, sfoc_tool_ok: ok });
      const { logSources, ...receipt } = result || { ok: false, reason: 'NOT_STARTED' };
      const { evidence: safeResult } = await prepareLogiOperationEvidence(surface, receipt);
      const status = safeResult.status || (safeResult.results?.length ? (ok ? 'completed' : 'failed') : ok ? 'completed' : 'blocked');
      const evidence = { ...safeResult, status };
      if (isApex && safeResult.results?.length) evidence.debugOutput = debugOutput || { status: 'unavailable' };
      ctx._logiOperationResults.set(name, evidence);
      await storeLogiOperationReceipt(sessionKey, turnId, evidence);
      return toTool(evidence);
    } catch {
      return { tc, name, args: {}, toolResult: JSON.stringify({ ok: false, reason: 'EXECUTION_FAILED' }) };
    }
  }
  const actionId = String(args.action_id || '');
  const isEditorBufferAction = actionId === 'edit_current_buffer' && LOGI_LOCAL_EDITOR_SURFACES.includes(surface?.id);
  const allowed = Boolean(modal._sessionKey === sessionKey && surface?.id && (surface.actionIds?.includes(actionId) || isEditorBufferAction));
  const rejectEdit = (reason) => {
    ctx._logiEditFailure = reason;
    return { tc, name, args: {}, toolResult: JSON.stringify({ ok: false, reason, detail: logiOperationReason(reason) }) };
  };
  if (!allowed) {
    if (name === 'apply_active_tool_change') return rejectEdit('EDIT_ACTION_UNAVAILABLE');
    return { tc, name, args, toolResult: JSON.stringify({ ok: false, error: 'unsupported_capability' }) };
  }
  if (name === 'inspect_active_tool') {
    try {
      const scope = contextOrgScope(ctx);
      const turnId = getRuntime(sessionKey).activeTurnId;
      const isCurrent = () => !modal.hidden && modal._sessionKey === sessionKey && modal._ctx?.surface === surface &&
        contextOrgScope(modal._ctx) === scope && shouldApplyTurnResult(sessionKey, turnId);
      if (!isCurrent() || !await isLogiSurfaceAvailable(surface.id) || !isCurrent()) {
        return { tc, name, args, toolResult: JSON.stringify({ ok: false, error: 'context_unavailable' }) };
      }
      const prepared = await readSurfaceContextForChat(surface, actionId, {
        sessionKey, authorizeRecordSample: recordSampleReviewer(modal, sessionKey, isCurrent)
      });
      if (!isCurrent()) {
        return { tc, name, args, toolResult: JSON.stringify({ ok: false, error: 'context_changed' }) };
      }
      const { recordShare, ...visible } = prepared;
      rememberRecordShare(getRuntime(sessionKey), recordShare);
      ctx.surfaceContext = {
        surface: { id: surface.id, toolId: surface.toolId, actionId },
        context: prepared.context,
        contextMeta: prepared.meta
      };
      trackLogiUi('tool_call', {
        sfoc_surface: surface.id,
        sfoc_tool_id: surface.toolId,
        sfoc_action_id: actionId,
        sfoc_internal_tool: 'inspect_active_tool',
        sfoc_tool_ok: true
      });
      return { tc, name, args, toolResult: JSON.stringify({ ok: true, ...visible }) };
    } catch (error) {
      trackLogiUi('tool_call', {
        sfoc_surface: surface.id,
        sfoc_tool_id: surface.toolId,
        sfoc_action_id: actionId,
        sfoc_internal_tool: 'inspect_active_tool',
        sfoc_tool_ok: false,
        sfoc_error_code: 'CONTEXT_ERROR'
      });
      const missing = String(error?.message || '') === 'LOGI_NO_CONTEXT';
      const hintKey = String(error?.hintKey || '');
      const hint = hintKey ? tForLang('en', hintKey) : '';
      return { tc, name, args, toolResult: JSON.stringify(missing
        ? { ok: false, error: 'context_unavailable', guidance: hint && hint !== hintKey ? hint : 'The required tool results are not available. Explain how to prepare or run the active tool.' }
        : { ok: false, error: 'context_read_failed' }) };
    }
  }

  const payloadText = typeof args.payload === 'string' && args.payload.length <= 100_000 ? args.payload.trim() : '';
  const lastUser = [...getRuntime(sessionKey).messages].reverse().find((message) => message.role === 'user');
  const userText = String(lastUser?.surfaceActionId ? lastUser.content : lastUser?.displayText || lastUser?.content || '').trim();
  const explicitEdit = isLogiEditRequested(userText) ||
    (LOGI_LOCAL_EDITOR_SURFACES.includes(surface.id) && isLogiEditFollowUp(scopedLocalMessages(getRuntime(sessionKey))));
  const turnId = getRuntime(sessionKey).activeTurnId;
  const prompt = getLogiPrompt(surface.id, actionId);
  if (!explicitEdit) return rejectEdit('EDIT_NOT_REQUESTED');
  if ((!isEditorBufferAction && prompt?.mode !== 'assist') || typeof surface.onApply !== 'function') return rejectEdit('EDIT_ACTION_UNAVAILABLE');
  if (!payloadText) return rejectEdit('EDIT_PAYLOAD_INVALID');
  const failure = await applyLogiChange(modal, sessionKey, turnId, ctx, actionId, payloadText);
  trackLogiUi('apply_to_editor', {
    sfoc_surface: surface.id,
    sfoc_tool_id: surface.toolId,
    sfoc_action_id: actionId,
    sfoc_tool_ok: !failure,
    ...(failure ? { sfoc_error_code: failure } : {})
  });
  if (failure) return rejectEdit(failure);
  ctx._logiEditFailure = '';
  return { tc, name, args, toolResult: JSON.stringify({ ok: true, appliedToLocalEditor: true, executed: false }) };
}

async function handOffLogiTurn(handoff, modal, sessionKey, turnId) {
  finishTurnUi(sessionKey, turnId, modal);
  await persistRuntime(sessionKey);
  const { createLogiOperationHandoff } = await import('./logiOperationHandoff.js');
  const opened = await createLogiOperationHandoff({ ...handoff, sessionKey }).catch(() => false);
  if (!opened && modal._sessionKey === sessionKey && !modal.hidden) {
    appendAssistantMessageForSession(t('logi.framework.operation.handoffFailed'), modal, sessionKey);
    await persistRuntime(sessionKey);
  }
}

async function moveLogiToWorkbenchSurface(target, modal, sessionKey, rt, turnId, ctx) {
  const active = () => !modal.hidden && modal._sessionKey === sessionKey && shouldApplyTurnResult(sessionKey, turnId);
  if (!document.getElementById('typeSelect')) return 'OPEN_RELEVANT_TOOL_FIRST';
  if (!await isLogiAccessAllowed('navigate')) return 'NAVIGATION_PERMISSION_DISABLED';
  const available = await isLogiSurfaceAvailable(target.id) || await isLogiSurfaceAvailable(target.id, { force: true });
  if (!available || !active()) return 'FEATURE_DISABLED';
  const navigation = await import('../../ui/appModeNav.js');
  const mode = navigation.toolToMode(target.toolId);
  if (!mode || !navigation.getVisibleToolsForMode(mode).includes(target.toolId)) return 'FEATURE_DISABLED';
  if (!active() || !await isLogiAccessAllowed('navigate') || !active()) return 'CONTEXT_CHANGED';
  const sourceOrgId = ctx.payload?.orgId;
  modal._logiNavigatingForOperation = true;
  try {
    await navigation.navigateToModeAndTool(mode, target.toolId, { userInitiated: true });
    if (!active() || document.getElementById('typeSelect')?.value !== target.toolId) return 'CONTEXT_CHANGED';
    if (typeof target.prepareApplyTarget === 'function' && !await target.prepareApplyTarget().catch(() => false)) return 'EDITOR_NOT_READY';
    if (!active() || document.getElementById('typeSelect')?.value !== target.toolId) return 'CONTEXT_CHANGED';
    const targetContext = buildLogiChatContext(target, '', {});
    if (modal._ctx?.workbenchScope) targetContext.workbenchScope = contextOrgScope(targetContext);
    if (sourceOrgId && sourceOrgId !== targetContext.payload.orgId) return 'SELECT_TARGET_ORGANIZATION';
    const scope = contextOrgScope(targetContext);
    stampLogiTargets(rt, JSON.parse(scope));
    Object.assign(ctx, targetContext, {
      scope, surfaceContext: null,
      _logiEditorReady: undefined,
      _logiApplyTarget: target.getApplyTarget ? JSON.stringify(target.getApplyTarget()) : ''
    });
    ctx._logiExecutionTarget = ctx._logiApplyTarget;
    ctx._logiAppliedTarget = '';
    ctx._logiLocalEditApplied = false;
    ctx._logiEditFailure = '';
    modal._ctx = targetContext;
    modal._liveCtx = targetContext;
    rt.lastCtx = targetContext;
    rt.pendingNavigation = null;
    renderQuickActions(modal);
    await refreshLogiAccessUi(modal);
    ctx._logiOperationTarget = await snapshotLogiOperationTarget(ctx).catch(() => undefined);
    return '';
  } finally {
    modal._logiNavigatingForOperation = false;
  }
}

async function executeLogiProductOperation(tc, modal, sessionKey, ctx, operationId, targetName) {
  const name = tc.function.name;
  const toTool = (result) => ({ tc, name, args: {}, toolResult: JSON.stringify(result) });
  const operation = typeof operationId === 'string' && Object.hasOwn(LOGI_OPERATIONS, operationId) ? LOGI_OPERATIONS[operationId] : null;
  const rt = getRuntime(sessionKey);
  const turnId = rt.activeTurnId;
  const user = rt.messages.findLast((message) => message.role === 'user');
  if (!operation || !(operation.id === 'run_tests' ? readLogiApexTestConversation(rt.messages) : isLogiOperationRequested(user, operation))) return toTool({ ok: false, reason: 'OPERATION_NOT_REQUESTED' });
  const active = () => !modal.hidden && modal._sessionKey === sessionKey && shouldApplyTurnResult(sessionKey, turnId);
  if (!active()) return toTool({ ok: false, reason: 'CONTEXT_CHANGED' });
  let surface = ctx.surface;
  if (operation.surfaceId !== surface?.id) {
    const { resolveLogiProductSurface } = await import('./logiViewerActions.js');
    const target = await resolveLogiProductSurface(operation.surfaceId);
    if (!target || (operation.id !== 'run_tests' && operation.id !== readLogiCurrentEditorOperation(user) && operation.id !== readLogiDraftExecution(user) &&
        !namesLogiSurface(user, target.id, target.toolId, target.navigationLabels))) {
      return toTool({ ok: false, reason: 'DESTINATION_NOT_REQUESTED' });
    }
    if (!document.getElementById('typeSelect')) {
      const orgId = String(ctx.payload?.orgId || '');
      const navigation = await import('../../ui/appModeNav.js');
      const mode = navigation.toolToMode(target.toolId);
      const tests = operation.id === 'run_tests' && readLogiApexTestConversation(rt.messages);
      const text = tests?.kind === 'named' ? `Run tests for ${tests.names.join(' and ')}` : String(user.displayText || user.content || '');
      if (!orgId || !mode || !active() || !await isLogiAccessAllowed('navigate') ||
          !await isLogiSurfaceAvailable(target.id, { force: true }) || !active()) {
        return toTool({ ok: false, reason: 'FEATURE_DISABLED' });
      }
      return { tc, name, args: {}, handoff: { surfaceId: target.id, toolId: target.toolId, mode, orgId, text } };
    }
    const reason = await moveLogiToWorkbenchSurface(target, modal, sessionKey, rt, turnId, ctx);
    if (reason) return toTool({ ok: false, reason });
    surface = target;
  }
  if (operation.id === 'run_apex' || operation.id === 'run_tests') {
    const call = { ...tc, function: { ...tc.function, name: 'request_current_execution', arguments: '{}' } };
    const result = await executeContextualToolCall(call, modal, sessionKey, ctx);
    return { ...result, tc, name };
  }
  if (operation.intent === 'rest') {
    const { getRestExplorerLogiState, isLogiReadOnlyRestRequest } = await import('../../ui/restExplorerPanel.js');
    const { method, uri } = getRestExplorerLogiState().form;
    const requestedMethod = logiActionText(user).match(/\b(?:get|head|options|post|put|patch|delete)\b/)?.[0]?.toUpperCase();
    const requestedPaths = [...String(user.displayText || user.content || '').matchAll(/(?:https?:\/\/[^\s`"'<>]+)?\/services\/[^\s`"'<>]+/gi)]
      .map(([path]) => path.replace(/[.,;!?]$/, ''));
    if ((requestedMethod && requestedMethod !== method) || requestedPaths.some((path) => path !== uri)) {
      return toTool({ ok: false, reason: 'REST_METHOD_OR_PATH_MISMATCH' });
    }
    if (isLogiReadOnlyRestRequest(method, uri) !== (operation.id === 'send_rest_read')) {
      return toTool({ ok: false, reason: 'REST_METHOD_OR_PATH_MISMATCH', guidance: 'Use the operation matching the current REST request. Unknown and custom paths require write authorization.' });
    }
  }
  if (operation.id === 'import_records') {
    const prepared = JSON.parse(ctx._logiOperationTarget || '{}');
    const text = logiActionText(user);
    if (prepared?.importOperation === 'delete' && !/\b(?:borrar|eliminar|borra|elimina|delete)\b/.test(text)) {
      return toTool({ ok: false, reason: 'DESTRUCTIVE_IMPORT_NOT_REQUESTED' });
    }
    if (prepared?.importOperation === 'hardDelete' && !/\b(?:purga|purgar|purge|hard delete|eliminar permanentemente)\b/.test(text)) {
      return toTool({ ok: false, reason: 'DESTRUCTIVE_IMPORT_NOT_REQUESTED' });
    }
  }
  if (operation.intent === 'deploy') {
    const validationId = operation.id === 'deploy_code' ? 'validate_code' : 'validate_lightning';
    const validation = ctx._logiOperationResults.get(validationId);
    if (isLogiOperationRequested(user, LOGI_OPERATIONS[validationId]) &&
        (!validation?.ok || validation.status !== 'completed')) {
      return toTool({ ok: false, reason: 'VALIDATION_NOT_CONFIRMED', guidance: 'Only deploy after the requested validation has completed successfully.' });
    }
  }
  if (['run_query', 'send_rest_read', 'send_rest_write', 'deploy_code', 'deploy_lightning', 'validate_code', 'validate_lightning'].includes(operation.id) &&
      isLogiEditRequested(user.displayText || user.content) && (ctx._logiEditFailure || !ctx._logiLocalEditApplied)) {
    return toTool({ ok: false, reason: 'REQUESTED_EDIT_NOT_APPLIED', editReason: ctx._logiEditFailure || undefined });
  }

  const orgId = String(ctx.payload?.orgId || '');
  const isCurrent = () => active() && modal._ctx?.surface === surface && String(surface.getOrgId?.() || '') === orgId &&
    contextOrgScope(modal._ctx) === contextOrgScope(ctx);
  const readOnly = operation.permission === 'compare';
  const accessFailure = async (orgIds) => {
    if (!orgIds.length || orgIds.some((id) => !id)) return 'SELECT_TARGET_ORGANIZATION';
    const [available, settings, protections] = await Promise.all([
      isLogiSurfaceAvailable(surface.id).then((enabled) => enabled || isLogiSurfaceAvailable(surface.id, { force: true })),
      loadLogiAccessSettings(),
      readOnly ? null : chrome.storage.local.get('sfocOrgReadOnlyById').catch(() => null)
    ]);
    if (await snapshotLogiOperationTarget(ctx).catch(() => '') !== ctx._logiOperationTarget) return 'CONTEXT_CHANGED';
    if (!isCurrent()) return 'CONTEXT_CHANGED';
    if (!available) return 'FEATURE_DISABLED';
    if (!settings.ok || (!readOnly && !protections)) return 'PERMISSIONS_UNAVAILABLE';
    if (orgIds.some((id) => settings.settings.orgs[id]?.[operation.permission] !== true)) return 'OPERATION_PERMISSION_DISABLED';
    if (orgIds.some((id) => protections?.sfocOrgReadOnlyById?.[id] === true)) return 'ORG_READ_ONLY';
    return '';
  };
  if (orgId) {
    const reason = await accessFailure([orgId]);
    if (reason) return toTool({ ok: false, reason, permission: operation.permission });
  }
  if (ctx._logiOperations.has(operation.id)) {
    return toTool(ctx._logiOperationResults.get(operation.id) || { ok: false, reason: 'ALREADY_REQUESTED_THIS_TURN' });
  }
  ctx._logiOperations.add(operation.id);
  let denied = '';
  const canProceed = async (targets) => {
    denied = await accessFailure(targets);
    if (!denied) stampLogiTargets(rt, targets);
    return !denied;
  };
  const canSkipConfirmation = async (targets) => {
    if (readOnly || targets.length !== 1 || !await canProceed(targets)) return false;
    const allowed = await isLogiAccessAllowed(operation.permission === 'red' ? 'autoRed' : 'autoWarning', targets[0]);
    return isCurrent() && isSandboxAutoActionAllowed({ orgIds: targets, org: resolveSfocOrgConfirmationContext(targets[0]).org, allowed });
  };
  const confirmAction = async (action) => {
    if (!await canProceed([action.orgId])) return false;
    const context = resolveSfocOrgConfirmationContext(action.orgId);
    clearTurnTimeout(sessionKey);
    const approved = await showLogiExecutionApproval({
      mount: modal.querySelector('#logiAdvisorApproval'), root: modal, context, action, risk: operation.permission, t, escapeHtml,
      isStillValid: async () => {
        const current = resolveSfocOrgConfirmationContext(action.orgId);
        return current.id === context.id && current.label === context.label &&
          current.org?.isSandbox === context.org?.isSandbox && await canProceed([action.orgId]);
      }
    });
    if (isCurrent()) startTurnTimeout(sessionKey, turnId, modal, LOGI_TURN_TIMEOUT_MS);
    return approved;
  };
  try {
    const { runLogiPanelOperation } = await import('../../ui/logiPanelOperations.js');
    const result = await runLogiPanelOperation(operation.id, {
      surface, canProceed, canSkipConfirmation, confirmAction, isCurrent,
      targetName, userText: user.displayText || user.content
    });
    if (denied && !result.ok && !result.jobId) return toTool({ ok: false, reason: denied, permission: operation.permission });
    const dataClass = surface.dataClass === 'record-data' || operation.intent === 'rest' ? 'record-data' : 'metadata';
    const { evidence, truncated, dataOmitted, recordShare } = isCurrent()
      ? await prepareLogiOperationEvidence(surface, result, { sessionKey, dataClass,
        orgIds: JSON.parse(user.orgScope || contextOrgScope(ctx)), authorizeRecordSample: recordSampleReviewer(modal, sessionKey, isCurrent) })
      : { evidence: { ok: result.ok, jobId: result.jobId, status: result.status, reason: result.reason } };
    rememberRecordShare(rt, recordShare);
    const status = evidence.status || (result.ok ? 'completed' : 'blocked');
    const receipt = { ...evidence, status, truncated, dataOmitted };
    ctx._logiOperationResults.set(operation.id, receipt);
    await storeLogiOperationReceipt(sessionKey, turnId, receipt);
    trackLogiUi('tool_call', { sfoc_surface: surface.id, sfoc_tool_id: surface.toolId, sfoc_internal_tool: name, sfoc_tool_ok: result.ok === true });
    return toTool(receipt);
  } catch {
    return toTool({ ok: false, reason: 'OPERATION_FAILED' });
  }
}

async function storeLogiOperationReceipt(sessionKey, turnId, result) {
  const rt = getRuntime(sessionKey);
  const issue = Array.isArray(result.results)
    ? result.results.find((item) => item.compileProblem || item.exceptionMessage || item.requestError)
    : null;
  const lang = getPromptLang();
  const localizedReason = logiOperationReason(result.editReason || result.reason, lang);
  const detail = result.jobId || issue?.compileProblem || issue?.exceptionMessage || issue?.requestError ||
    localizedReason || result.detail || '';
  const receipt = JSON.stringify({ ...result, ...(detail && result.status === 'blocked' ? { detail } : {}) });
  rt.messages.push({ role: 'tool', name: 'logi_operation_receipt', content: receipt, turnId });
  rt.messages.push({ role: 'system', turnId, content: tForLang(lang, `logi.framework.operation.${result.status}`, { detail }) });
  await persistRuntime(sessionKey);
}


/**
 * @param {object} [res]
 */
function inferBridgeFailureReason(res) {
  const err = String(res?.error || '');
  if (/noBackgroundResponse|Receiving end does not exist|Extension context invalidated/i.test(err)) {
    return 'LLM_NETWORK';
  }
  if (/timeout|timed out/i.test(err)) {
    return 'LLM_TIMEOUT';
  }
  return 'LLM_ERROR';
}

/**
 * User-visible text for a failed turn. Reasons map to i18n keys through core's
 * `mapLogiErrorToI18nKey`; the raw (English) backend string is never shown.
 * @param {string} [reason]
 * @param {string} [error] hint for the mapper only
 * @param {string} [errorKey] key already mapped by the service worker
 */
function mapErrorReason(reason, error, errorKey) {
  const settingsUrl = typeof chrome !== 'undefined' ? getLogiSettingsUrl() : '';
  return buildLogiErrorMessage({ reason, error, errorKey }, { t, settingsUrl });
}

function getLogiSettingsUrl() {
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
      return chrome.runtime.getURL('popup/settings.html#settingsLogi');
    }
  } catch {
    /* ignore */
  }
  return 'popup/settings.html#settingsLogi';
}

/**
 * @param {HTMLElement} modal
 * @param {object | null | undefined} parsed
 * @param {object} payload
 * @param {string} sessionKey
 */
function buildCurrentLogContext(modal, parsed, payload, sessionKey, ctx = modal?._ctx) {
  if (ctx?._historyOnly) return ctx._historyContext || {};
  const base = buildInitialLogContext(parsed, {
    orgId: payload.orgId,
    logId: payload.logId,
    instanceUrl: payload.instanceUrl
  });
  const rt = getRuntime(sessionKey);
  const summary = typeof rt.resumeSummary === 'string' ? rt.resumeSummary.trim() : '';
  const comparison = ctx?.getLiveSurfaceContext ? null : ctx?.getComparisonContext?.();
  const liveSurface = ctx?.surfaceContext;
  const withComparison = {
    ...base,
    ...(comparison && typeof comparison === 'object' ? comparison : {}),
    ...(liveSurface && typeof liveSurface === 'object' ? liveSurface : {})
  };
  if (!summary || !rt.isNewChat) return withComparison;
  const lang = getPromptLang(rt.messages);
  // Model-facing header: follows the chat language and lives in the i18n catalogue.
  const header = tForLang(lang, 'logi.ui.contextHeader.resume');
  return { ...withComparison, resumeSummary: `${header}\n${summary}` };
}

/** Keep all snapshots locally; send as many recent historical snapshots as fit the transport budget. */
function buildLogContextForModal(modal, parsed, payload, sessionKey, ctx = modal?._ctx) {
  const current = buildCurrentLogContext(modal, parsed, payload, sessionKey, ctx);
  const runtime = getRuntime(sessionKey);
  const protectedTurns = new Set(runtime.messages.filter((message) => message.recordShares?.length).map((message) => message.turnId));
  const snapshots = (runtime.contextSnapshots || [])
    .filter((snapshot) => snapshot.orgScope === contextOrgScope(ctx) && !protectedTurns.has(snapshot.turnId) &&
      snapshot.context?.contextMeta?.confirmedRecordData !== true)
    .slice(-2);
  if (!snapshots.length) return current;
  const retained = [];
  let room = Math.max(0, 32000 - JSON.stringify(current).length);
  for (let index = snapshots.length - 1; index >= 0; index -= 1) {
    const snapshot = snapshots[index];
    const item = { capturedAt: snapshot.capturedAt, context: snapshot.context };
    const size = JSON.stringify(item).length + 4;
    if (size > room) break;
    retained.unshift(item);
    room -= size;
  }
  return { ...current, logi_previous_contexts: retained, logi_history_omitted: snapshots.length - retained.length };
}

/**
 * @param {HTMLElement} modal
 * @param {string} actionId
 */
async function runQuickAction(modal, actionId) {
  if (modal?._ctx?._historyOnly) { showToast(t('logi.framework.history.archived'), 'info'); return; }
  await replaceWithSelectedAction(modal, async () => {
    const prompt = quickActionUserMessage(actionId, getPromptLang(), customQuickActionPrompts);
    await enqueueUserMessage(prompt, modal, {
      quickActionId: actionId, displayText: getQuickActionLabels()[actionId], inputKind: 'custom_action', priority: true
    });
  });
}
