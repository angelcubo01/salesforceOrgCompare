/**
 * Shared one-shot Logi flow for any page (app tools AND standalone pages such as
 * Health Monitor):
 *
 *   action -> context (def.getContext) -> "What will be sent" disclosure
 *   (+ one-time, per-org record-data consent) -> bg('logi:runAction') -> insight card.
 *
 * It depends only on a surface definition (LogiSurfaceDefinition) and a couple of
 * injectable collaborators, so it never imports the app's tool panels.
 */
import { bg } from '../core/bridge.js';
import { isLogiAccessAllowed } from '../lib/logi/logiAccessSettings.js';
import { readLogiRecordAccess, setLogiRecordGrant } from '../lib/logi/logiRecordAccess.js';
import { t } from '../../shared/i18n.js';
import { createIcon, LOGI_ICON } from '../workbench/iconRegistry.js';
import { getLogiPrompt } from '../../shared/logi/logiPromptRegistry.js';
import { budgetLogiContext, LOGI_RECORD_ROW_CAP } from '../../shared/logi/logiContextBudget.js';
import { logiOrgScope } from '../../shared/logi/logiTranscript.js';
import { showToast } from './toast.js';
import { renderLogiError, renderLogiInsight, renderLogiLoading } from './logiInsightCard.js';
import {
  buildChatSessionPayload,
  buildSendPreview,
  isNoContextError
} from './logiSurfaceLogic.js';

/** @type {Map<string, AbortController>} */
const inflight = new Map();
let openMenuClose = /** @type {null | (() => void)} */ (null);

/** @param {string} tag @param {string} [className] @param {string} [text] */
function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function notify(message, kind = 'info') {
  try { showToast(message, kind === 'success' ? 'success' : kind === 'error' ? 'error' : 'info'); } catch { /* cosmetic */ }
}

/** @param {import('../../shared/logi/logiContract.js').LogiSurfaceDefinition} surface */
export function orgIdFor(surface) {
  try { return String(surface.getOrgId?.() || '').trim() || null; } catch { return null; }
}

function surfaceScope(surface) {
  return surface.getScopeOrgIds?.() || [orgIdFor(surface)];
}

function surfaceTitle(surface) {
  if (surface.id === 'logi.home') return 'Logi';
  const key = `logi.framework.title.${surface.id}`;
  return t(key) !== key ? t(key) : surface.toolId;
}

/**
 * Opens the shared chat with this surface's context and organization scope.
 * The chat sends `getComparisonContext()` to the provider, so the context goes through the
 * same budget as `logi:runAction`, with masked, capped record samples when enabled
 * for that tool and organization scope.
 * @param {import('../../shared/logi/logiContract.js').LogiSurfaceDefinition} surface
 * @param {string} actionId
 * @param {object} context raw `getContext` output
 */
export async function openChatFor(surface, actionId, context) {
  const { openLogiAdvisor } = await import('../lib/logi/logiAdvisorModal.js');
  await openLogiAdvisor(buildLogiChatContext(surface, actionId, context));
}

export function buildLogiChatContext(surface, actionId, context) {
  const orgId = orgIdFor(surface);
  const getScopeOrgIds = () => surfaceScope(surface);
  const prompt = getLogiPrompt(surface.id, actionId);
  const dataClass = prompt?.dataClass || surface.dataClass || 'metadata';
  const safe = budgetLogiContext(context, { dataClass }).context;
  return {
    getParsed: () => ({}),
    getRawContent: () => '',
    getComparisonContext: () => ({ surface: { id: surface.id, actionId }, context: safe }),
    getScopeOrgIds,
    getLiveSurfaceContext: async (sessionKey, requestedActionId, authorizeRecordSample) => {
      const currentActionId = requestedActionId || actionId || surface.actionIds[0];
      const active = { id: surface.id, toolId: surface.toolId, actionId: currentActionId };
      if (!currentActionId) return { surface: active, context: {} };
      const read = async (id) => {
        const { context: live, meta, recordShare } = await readSurfaceContextForChat(surface, id, { sessionKey, authorizeRecordSample });
        return { surface: { ...active, actionId: id }, context: live, contextMeta: meta, recordShare };
      };
      try {
        // A generic query chat should see the result already on screen before
        // falling back to schema context used for drafting a new query.
        if (!requestedActionId && surface.id === 'logi.query-explorer' && currentActionId !== 'interpret_results') {
          try { return await read('interpret_results'); }
          catch (error) { if (error?.message !== 'LOGI_NO_CONTEXT') throw error; }
        }
        return await read(currentActionId);
      } catch (error) {
        // Anonymous Apex still has a useful editor buffer before its first run.
        if (!requestedActionId && error?.message === 'LOGI_NO_CONTEXT' &&
            surface.id === 'logi.anonymous-apex' && currentActionId !== 'draft_script') {
          try { return await read('draft_script'); } catch { /* retain the original guidance */ }
        }
        const hintKey = String(error?.hintKey || '');
        const guidance = hintKey && t(hintKey);
        return { surface: active, context: { available: false, ...(guidance ? { guidance } : {}) } };
      }
    },
    surface,
    payload: buildChatSessionPayload({
      surface, actionId, orgId, title: surfaceTitle(surface), context: safe
    })
  };
}

/**
 * Reads a capability for the contextual chat. Requesting record data enables
 * a masked sample for this tool, organization scope and chat session.
 */
export async function readSurfaceContextForChat(surface, actionId, opts = {}) {
  const prompt = getLogiPrompt(surface?.id, actionId);
  if (!surface || !prompt || !surface.actionIds.includes(actionId)) {
    throw new Error('LOGI_ACTION_UNKNOWN');
  }
  const activeScope = logiOrgScope(surfaceScope(surface));
  const orgIds = opts.scopeOrgId ? [opts.scopeOrgId] : surfaceScope(surface);
  const raw = await surface.getContext({ actionId, ...(opts.scopeOrgId ? { scopeOrgId: opts.scopeOrgId } : {}) });
  if (activeScope !== logiOrgScope(surfaceScope(surface))) throw new Error('LOGI_CONTEXT_CHANGED');
  const { context, truncated, droppedRecordData, recordShare } = await prepareLogiRecordContext(raw, {
    ...opts, orgIds, surfaceId: surface.id, dataClass: prompt.dataClass
  });
  if (activeScope !== logiOrgScope(surfaceScope(surface))) throw new Error('LOGI_CONTEXT_CHANGED');
  return {
    context, recordShare,
    meta: { dataClass: prompt.dataClass, confirmedRecordData: Boolean(recordShare), truncated, droppedRecordData }
  };
}

export async function prepareLogiRecordContext(raw, { dataClass = 'metadata', sessionKey, surfaceId, orgIds, authorizeRecordSample } = {}) {
  const budgeted = budgetLogiContext(raw, {
    dataClass
  });
  if (dataClass !== 'record-data' || !budgeted.droppedRecordData) return budgeted;
  const scope = { sessionKey, surfaceId, orgIds };
  const access = await readLogiRecordAccess(scope);
  if (!access.allowed) return budgeted;
  const preview = budgetLogiContext(raw, { dataClass, confirmedRecordData: true });
  const recordShare = access.grant || (authorizeRecordSample && await authorizeRecordSample({ scope, access, preview }));
  return recordShare ? { ...preview, recordShare } : budgeted;
}

/** Chat operation results use the same masking and row limits as contextual inspection. */
export async function prepareLogiOperationEvidence(surface, raw, opts = {}) {
  const result = await prepareLogiRecordContext(raw, { ...opts, surfaceId: surface.id, orgIds: opts.orgIds || surfaceScope(surface) });
  return { evidence: result.context, truncated: result.truncated, dataOmitted: result.droppedRecordData, recordShare: result.recordShare };
}

/**
 * "What will be sent" disclosure. Resolves with the user's choice:
 * `{ send: true, confirmedRecordData }` or `{ send: false }`.
 */
function showDisclosure(host, { surface, prompt, preview, needsConsent }) {
  return new Promise((resolve) => {
    const box = el('section', 'logi-disclosure');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', t('logi.framework.preview.title'));
    box.appendChild(el('h3', '', t('logi.framework.preview.title')));
    const action = el('p', 'logi-disclosure-action');
    action.append(`${t('logi.privacy.actionHeading')}: `, el('span', '', t(prompt.labelKey)));
    box.appendChild(action);
    box.appendChild(el('p', '', t(prompt.descriptionKey)));
    box.appendChild(el('p', '', t('logi.framework.preview.intro')));

    if (needsConsent) {
      const consentBox = el('div', 'logi-consent');
      consentBox.appendChild(el('strong', '', t('logi.privacy.recordData.title')));
      consentBox.appendChild(el('p', '', t('logi.privacy.recordData.body', { max: LOGI_RECORD_ROW_CAP })));
      box.appendChild(consentBox);
    }

    // The disclosure shows EXACTLY what the background will receive (same budget function).
    const details = document.createElement('details');
    details.appendChild(el('summary', '', t('logi.privacy.whatWillBeSent')));
    const pre = el('pre', '');
    pre.tabIndex = 0;
    pre.setAttribute('aria-label', t('logi.privacy.contextHeading'));
    details.appendChild(pre);
    box.appendChild(details);
    const notes = el('p', '');
    const showPreview = (withRows) => {
      const value = preview(withRows);
      pre.textContent = value.json;
      const parts = [t('logi.privacy.noExecute'), t('logi.privacy.provider')];
      if (value.maskedRows) parts.push(t('logi.privacy.masked'));
      if (value.droppedRecordData) parts.push(t('logi.privacy.recordData.dropped'));
      else if (value.truncated) parts.push(t('logi.privacy.truncated'));
      notes.textContent = parts.join(' ');
    };
    showPreview(false);
    box.appendChild(notes);

    const buttons = el('div', 'logi-disclosure-buttons');
    const cancel = el('button', 'logi-btn logi-btn--ghost', t('common.cancel'));
    cancel.type = 'button';
    const done = (value) => { box.remove(); resolve(value); };
    cancel.addEventListener('click', () => done({ send: false }));
    buttons.appendChild(cancel);
    if (needsConsent) {
      const schemaOnly = el('button', 'logi-btn', t('logi.privacy.recordData.skip'));
      schemaOnly.type = 'button';
      schemaOnly.addEventListener('click', () => done({ send: true, confirmedRecordData: false }));
      const withRows = el('button', 'logi-btn logi-btn--primary', t('logi.privacy.recordData.confirm'));
      withRows.type = 'button';
      withRows.addEventListener('click', () => done({ send: true, confirmedRecordData: true }));
      buttons.append(schemaOnly, withRows);
      // Let the user inspect BOTH payloads before choosing: schema/aggregates vs masked rows.
      const toggle = el('div', 'logi-preview-toggle');
      toggle.setAttribute('role', 'group');
      toggle.setAttribute('aria-label', t('logi.privacy.whatWillBeSent'));
      const optionSchema = el('button', 'logi-btn logi-btn--ghost', t('logi.privacy.recordData.skip'));
      const optionRows = el('button', 'logi-btn logi-btn--ghost', t('logi.privacy.recordData.confirm'));
      for (const option of [optionSchema, optionRows]) option.type = 'button';
      const select = (rows) => {
        optionSchema.setAttribute('aria-pressed', String(!rows));
        optionRows.setAttribute('aria-pressed', String(rows));
        showPreview(rows);
        details.open = true;
      };
      optionSchema.addEventListener('click', () => select(false));
      optionRows.addEventListener('click', () => select(true));
      optionSchema.setAttribute('aria-pressed', 'true');
      optionRows.setAttribute('aria-pressed', 'false');
      toggle.append(optionSchema, optionRows);
      details.insertBefore(toggle, pre);
    } else {
      const send = el('button', 'logi-btn logi-btn--primary', t('logi.framework.action.send'));
      send.type = 'button';
      send.addEventListener('click', () => done({ send: true, confirmedRecordData: false }));
      buttons.appendChild(send);
    }
    box.appendChild(buttons);
    host.replaceChildren(box);
    /** @type {HTMLElement | null} */ (box.querySelector('.logi-btn--primary') || box.querySelector('button'))?.focus?.();
  });
}

/**
 * Runs one action end to end inside `resultHost`.
 * @param {import('../../shared/logi/logiContract.js').LogiSurfaceDefinition} surface
 * @param {string} actionId
 * @param {HTMLElement} resultHost
 */
export async function runSurfaceAction(surface, actionId, resultHost) {
  const prompt = getLogiPrompt(surface.id, actionId);
  if (!prompt) { renderLogiError(resultHost, { reason: 'LOGI_ACTION_UNKNOWN' }); return; }
  inflight.get(surface.id)?.abort();
  const controller = new AbortController();
  inflight.set(surface.id, controller);
  const requestId = `logi-${surface.id}-${Date.now().toString(36)}`;
  const orgId = orgIdFor(surface);
  const recordScope = { sessionKey: requestId, surfaceId: surface.id, orgIds: surfaceScope(surface) };
  const orgScope = logiOrgScope(recordScope.orgIds);

  /** @type {object} */
  let context;
  try {
    context = await surface.getContext({ actionId });
  } catch (err) {
    if (isNoContextError(err)) {
      const hint = /** @type {any} */ (err).hintKey;
      renderLogiError(resultHost, { message: hint ? t(hint) : t('logi.framework.noContext') });
    } else {
      renderLogiError(resultHost, { message: t('logi.framework.contextError') });
    }
    return;
  }
  if (!context || typeof context !== 'object') {
    renderLogiError(resultHost, { message: t('logi.framework.noContext') });
    return;
  }

  // Transparency + consent (record data) before anything leaves the page.
  const access = prompt.dataClass === 'record-data' ? await readLogiRecordAccess(recordScope) : null;
  const needsConsent = Boolean(access?.allowed);
  const preview = (withRows) => buildSendPreview(context, {
    dataClass: prompt.dataClass,
    confirmedRecordData: withRows
  });
  const choice = await showDisclosure(resultHost, { surface, prompt, preview, needsConsent });
  if (controller.signal.aborted) return;
  if (!choice.send) { resultHost.replaceChildren(); inflight.delete(surface.id); return; }
  const recordShare = choice.confirmedRecordData && access?.allowed
    ? await setLogiRecordGrant(recordScope, access.key, true) : null;

  const run = async () => {
    if (orgScope !== logiOrgScope(surfaceScope(surface))) {
      renderLogiError(resultHost, { message: t('logi.framework.chat.contextChanged') });
      return;
    }
    renderLogiLoading(resultHost, {
      onCancel: () => { controller.abort(); void bg({ type: 'aiAdvisor:cancel', requestId }); resultHost.replaceChildren(); }
    });
    const response = await bg({
      type: 'logi:runAction',
      surfaceId: surface.id,
      actionId,
      context,
      recordShare,
      orgId: orgId || undefined,
      requestId
    });
    if (controller.signal.aborted) return;
    inflight.delete(surface.id);
    if (!response?.ok) {
      renderLogiError(resultHost, { reason: response?.reason || 'LLM_ERROR', onRetry: () => { void run(); } });
      return;
    }
    const sentPreview = buildSendPreview(context, {
      dataClass: prompt.dataClass,
      confirmedRecordData: Boolean(recordShare)
    });
    renderLogiInsight(resultHost, {
      result: response.result,
      outputMode: response.outputMode,
      title: t(prompt.labelKey),
      model: response.model,
      truncated: response.meta?.truncated,
      droppedRecordData: response.meta?.droppedRecordData,
      // `apply` gets the full result plus the step so the tool can pick the payload itself.
      onApply: typeof surface.onApply === 'function'
        ? async (payload, step) => {
            if (!(await isLogiAccessAllowed('edit'))) { notify(t('logi.framework.access.editDisabled'), 'error'); return; }
            try { await surface.onApply(response.result, { actionId, payload, step }); } catch { /* the tool reports its own apply errors */ }
          }
        : undefined,
      onAsk: () => { void openChatFor(surface, actionId, context); },
      onShowSent: () => {
        const dialog = el('div', 'logi-disclosure');
        dialog.appendChild(el('h3', '', t('logi.privacy.whatWasSent')));
        const pre = el('pre', '', sentPreview.json);
        pre.tabIndex = 0;
        dialog.appendChild(pre);
        const close = el('button', 'logi-btn logi-btn--ghost', t('common.close'));
        close.type = 'button';
        close.addEventListener('click', () => dialog.remove());
        dialog.appendChild(close);
        resultHost.appendChild(dialog);
      },
      onDismiss: () => resultHost.replaceChildren(),
      notify
    });
  };
  await run();
}

/** Closes whichever action menu is open (single menu at a time). */
export function closeOpenLogiMenu() {
  if (openMenuClose) { openMenuClose(); openMenuClose = null; }
}

/** Aborts and forgets any in-flight action of a surface. */
export function cancelSurfaceAction(surfaceId) {
  inflight.get(surfaceId)?.abort();
  inflight.delete(surfaceId);
}

/**
 * Builds the compact entry (button + menu of the surface's actions).
 * A surface with a single action runs it directly (no menu).
 * @param {import('../../shared/logi/logiContract.js').LogiSurfaceDefinition} surface
 * @param {HTMLElement} resultHost
 * @param {{ iconSize?: 16 | 20, label?: string }} [opts]
 */
export function buildSurfaceEntry(surface, resultHost, opts = {}) {
  const wrap = el('div', 'logi-entry');
  wrap.dataset.logiSurface = surface.id;
  const button = el('button', 'logi-entry-btn');
  button.type = 'button';
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  button.title = t('logi.framework.entry.title');
  button.appendChild(createIcon(LOGI_ICON, { size: opts.iconSize || 16 }));
  button.appendChild(el('span', 'logi-entry-label', opts.label || t('logi.framework.entry.label')));
  const menu = el('div', 'logi-menu');
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', t('logi.framework.menu.label'));
  menu.hidden = true;

  const actions = surface.actionIds.map((id) => getLogiPrompt(surface.id, id)).filter(Boolean);
  const close = () => { menu.hidden = true; button.setAttribute('aria-expanded', 'false'); };
  const open = () => {
    closeOpenLogiMenu();
    menu.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    openMenuClose = close;
    /** @type {HTMLElement | null} */ (menu.querySelector('button'))?.focus();
  };
  for (const prompt of actions) {
    const item = el('button', 'logi-menu-item');
    item.type = 'button';
    item.setAttribute('role', 'menuitem');
    item.append(el('span', 'logi-menu-item-label', t(prompt.labelKey)), el('span', 'logi-menu-item-desc', t(prompt.descriptionKey)));
    item.addEventListener('click', () => { close(); void runSurfaceAction(surface, prompt.id, resultHost); });
    menu.appendChild(item);
  }
  button.addEventListener('click', () => {
    if (!actions.length) return;
    if (actions.length === 1) { void runSurfaceAction(surface, actions[0].id, resultHost); return; }
    if (menu.hidden) open(); else close();
  });
  menu.addEventListener('keydown', (event) => {
    const items = /** @type {HTMLElement[]} */ ([...menu.querySelectorAll('button')]);
    const index = items.indexOf(/** @type {HTMLElement} */ (document.activeElement));
    if (event.key === 'Escape') { event.preventDefault(); close(); button.focus(); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); items[(index + 1) % items.length]?.focus(); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); items[(index - 1 + items.length) % items.length]?.focus(); }
  });
  wrap.append(button, menu);
  return { wrap, hasActions: actions.length > 0 };
}

/** One document-level listener closes the open menu on an outside click. */
let outsideClickInstalled = false;
export function installLogiMenuOutsideClick() {
  if (outsideClickInstalled) return;
  outsideClickInstalled = true;
  document.addEventListener('pointerdown', (event) => {
    if (!openMenuClose) return;
    const target = event.target;
    if (target instanceof Element && target.closest('.logi-entry')) return;
    closeOpenLogiMenu();
  }, true);
}
