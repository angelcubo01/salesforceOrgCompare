import { t } from '../../shared/i18n.js';
import { getToolOnboardingTour } from './toolOnboardingTours.js';
import { WORKBENCH_HEADER_ACTIONS } from '../workbench/workspaceRegistry.js';

const TARGET_WAIT_MS = 4000;
const TARGET_POLL_MS = 40;

let activeSession = null;
let sessionSequence = 0;
let driverFactory = null;

const TOUR_STEP_PRESENTATION = Object.freeze({
  overview: { icon: 'spark', tone: 'discover', labelKey: 'onboarding.common.overviewLabel', noteKey: 'onboarding.common.overviewNote', animated: true },
  context: { icon: 'target', tone: 'context', labelKey: 'onboarding.common.contextLabel' },
  prepare: { icon: 'sliders', tone: 'prepare', labelKey: 'onboarding.common.prepareLabel' },
  action: { icon: 'bolt', tone: 'action', labelKey: 'onboarding.common.actionLabel', noteKey: 'onboarding.common.actionNote', animated: true },
  result: { icon: 'check', tone: 'result', labelKey: 'onboarding.common.resultLabel', noteKey: 'onboarding.common.resultNote', animated: true }
});

function presentationForStep(stepId) {
  return TOUR_STEP_PRESENTATION[stepId] || TOUR_STEP_PRESENTATION.context;
}

function createTourIcon(icon) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '2');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  path.setAttribute('d', {
    spark: 'm12 2 1.7 6.3L20 10l-6.3 1.7L12 18l-1.7-6.3L4 10l6.3-1.7L12 2Zm6 13 .8 2.2L21 18l-2.2.8L18 21l-.8-2.2L15 18l2.2-.8L18 15Z',
    target: 'M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5m-5-2a2 2 0 1 0 2 2m0-9v4m-4 5h4',
    sliders: 'M4 6h16M4 12h16M4 18h16M8 4v4m8-4v4m-5 8v4',
    bolt: 'm13 2-8 12h6l-1 8 8-12h-6l1-8Z',
    check: 'm5 12 4.2 4.2L19 6.5'
  }[icon] || 'M5 12h14');
  svg.appendChild(path);
  return svg;
}

function decoratePopover(popover, item, stepIndex, totalSteps) {
  const presentation = presentationForStep(item.id);
  const title = popover.title;
  const description = popover.description;
  if (!title || !description) return;

  popover.wrapper.dataset.tourStep = item.id;
  popover.wrapper.dataset.tourTone = presentation.tone;
  // Driver.js fija `style.display` en el título; el apilado vive en un
  // contenedor propio para que badge y título no compartan línea.
  title.replaceChildren();
  const stack = document.createElement('span');
  stack.className = 'sfoc-driver-title-stack';
  const badge = document.createElement('span');
  badge.className = `sfoc-driver-step-badge is-${presentation.tone}${presentation.animated ? ' is-animated' : ''}`;
  badge.appendChild(createTourIcon(presentation.icon));
  const badgeLabel = document.createElement('span');
  badgeLabel.textContent = t(presentation.labelKey);
  badge.appendChild(badgeLabel);
  const titleText = document.createElement('span');
  titleText.className = 'sfoc-driver-step-title';
  titleText.textContent = t(item.titleKey);
  stack.append(badge, titleText);
  title.appendChild(stack);

  popover.wrapper.querySelector('.sfoc-driver-meter')?.remove();
  if (totalSteps > 1 && Number.isInteger(stepIndex)) {
    const meter = document.createElement('span');
    meter.className = `sfoc-driver-meter is-${presentation.tone}`;
    meter.setAttribute('aria-hidden', 'true');
    const fill = document.createElement('span');
    fill.className = 'sfoc-driver-meter-fill';
    fill.style.setProperty('--sfoc-tour-from', `${(Math.max(stepIndex, 0) / totalSteps) * 100}%`);
    fill.style.setProperty('--sfoc-tour-to', `${((stepIndex + 1) / totalSteps) * 100}%`);
    meter.appendChild(fill);
    popover.wrapper.prepend(meter);
  }

  description.replaceChildren();
  const guidance = document.createElement('p');
  guidance.className = 'sfoc-driver-guidance';
  const emphasis = document.createElement('strong');
  emphasis.textContent = `${t('onboarding.common.stepFocus')}: `;
  guidance.append(emphasis, document.createTextNode(t(item.descriptionKey)));
  description.appendChild(guidance);
  if (presentation.noteKey) {
    const note = document.createElement('p');
    note.className = `sfoc-driver-note is-${presentation.tone}${presentation.animated ? ' is-animated' : ''}`;
    note.appendChild(createTourIcon(presentation.icon));
    const noteText = presentation.noteKey === 'onboarding.common.overviewNote'
      ? t(presentation.noteKey, { count: totalSteps })
      : t(presentation.noteKey);
    note.appendChild(document.createTextNode(noteText));
    description.appendChild(note);
  }
}

async function resolveDriverFactory() {
  if (driverFactory) return driverFactory;
  const module = await import('../../vendor/driver.js/driver.js.mjs');
  driverFactory = module.driver;
  return driverFactory;
}

function isV2() {
  return typeof document !== 'undefined' && document.body?.dataset.uiMode === 'v2';
}

function isElementVisible(element) {
  if (!(element instanceof Element) || !element.isConnected) return false;
  if (element.closest('[hidden], .hidden, [aria-hidden="true"]')) return false;
  const style = globalThis.getComputedStyle?.(element);
  if (style?.display === 'none' || style?.visibility === 'hidden') return false;
  return element.getClientRects().length > 0;
}

/** targetId del control legacy -> id de la acción que lo replica en la cabecera v2. */
const HEADER_ACTION_BY_TARGET = new Map(
  Object.values(WORKBENCH_HEADER_ACTIONS)
    .filter((action) => action.handler?.targetId)
    .map((action) => [action.handler.targetId, action.id])
);

function cssEscape(value) {
  return globalThis.CSS?.escape ? globalThis.CSS.escape(value) : String(value).replace(/["\\]/g, '\\$&');
}

/**
 * En v2 muchas acciones legacy quedan ocultas y la cabecera muestra una copia
 * que delega en ellas. El tour debe señalar lo que el usuario ve: la copia de
 * la cabecera o, si está en el menú de desbordamiento, el botón «Más acciones».
 */
function findHeaderProxy(selector) {
  const idMatch = /^#([\w-]+)$/.exec(selector);
  if (!idMatch) return undefined;
  const targetId = idMatch[1];
  const proxy = Array.from(document.querySelectorAll(`[data-source-id="${cssEscape(targetId)}"]`))
    .find(isElementVisible);
  if (proxy) return proxy;
  const actionId = HEADER_ACTION_BY_TARGET.get(targetId);
  if (!actionId) return undefined;
  const actions = Array.from(document.querySelectorAll(`[data-action-id="${cssEscape(actionId)}"]`));
  const visibleAction = actions.find((element) => !element.closest('.workbench-more-menu') && isElementVisible(element));
  if (visibleAction) return visibleAction;
  if (actions.some((element) => element.closest('.workbench-more-menu') && !element.hidden)) {
    const more = document.getElementById('workbenchMoreActionsBtn');
    if (isElementVisible(more)) return more;
  }
  return undefined;
}

/**
 * Un anchor puede declarar alternativas separadas por coma, en orden de
 * preferencia: muchas zonas solo existen con datos o en modo comparación, y el
 * paso debe caer en el siguiente bloque visible en lugar de saltarse.
 */
function splitAnchorCandidates(selector) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const char of String(selector || '')) {
    if (char === '[' || char === '(') depth += 1;
    if (char === ']' || char === ')') depth -= 1;
    if (char === ',' && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function findVisibleElement(selector) {
  for (const candidate of splitAnchorCandidates(selector)) {
    const element = document.querySelector(candidate);
    if (isElementVisible(element)) return element;
    const proxy = findHeaderProxy(candidate);
    if (proxy) return proxy;
  }
  return undefined;
}

async function waitForRouteReady(definition) {
  const route = definition.route;
  if (!route) return false;
  const deadline = Date.now() + TARGET_WAIT_MS;
  while (Date.now() <= deadline) {
    const workspaceReady = document.body.dataset.workbenchWorkspace === route.workspaceId;
    const tabReady = document.body.dataset.workbenchTab === route.tabId;
    const panelReady = !!findVisibleElement(`#${route.panelId}`);
    if (workspaceReady && tabReady && panelReady) return true;
    await new Promise((resolve) => setTimeout(resolve, TARGET_POLL_MS));
  }
  return false;
}

function tagAnchors(definition) {
  const previous = new Map();
  for (const item of definition.steps) {
    const element = findVisibleElement(item.anchor)
      || document.querySelector(splitAnchorCandidates(item.anchor)[0] || item.anchor);
    if (!element || previous.has(element)) continue;
    previous.set(element, element.getAttribute('data-onboarding-anchor'));
    element.setAttribute('data-onboarding-anchor', `${definition.toolId}.${item.id}`);
  }
  return () => {
    for (const [element, value] of previous) {
      if (!element.isConnected) continue;
      if (value == null) element.removeAttribute('data-onboarding-anchor');
      else element.setAttribute('data-onboarding-anchor', value);
    }
  };
}

async function activateCanonicalTab(session) {
  const { definition } = session;
  if (!definition.canonicalTabId || !definition.route) return true;
  const { workspaceId } = definition.route;
  const deadline = Date.now() + TARGET_WAIT_MS;
  while (Date.now() <= deadline && activeSession === session) {
    if (document.body.dataset.workbenchWorkspace === workspaceId
      && document.body.dataset.workbenchTab === definition.canonicalTabId) return true;
    const target = document.getElementById(`workbenchTab-${workspaceId}-${definition.canonicalTabId}`);
    if (target && !target.disabled) target.click();
    await new Promise((resolve) => setTimeout(resolve, TARGET_POLL_MS));
  }
  return false;
}

function restoreManualTab(session) {
  if (!session.manual || !session.previousTab?.workspaceId || !session.previousTab.tabId) return;
  const { workspaceId, tabId } = session.previousTab;
  if (document.body.dataset.workbenchWorkspace !== workspaceId) return;
  if (document.body.dataset.workbenchTab === tabId) return;
  const target = document.getElementById(`workbenchTab-${workspaceId}-${tabId}`);
  if (target && !target.disabled) target.click();
}

function restoreFocus(session) {
  requestAnimationFrame(() => {
    if (document.activeElement?.closest('.logi-advisor-modal:not([hidden])')) return;
    const preferred = session.focusOrigin?.isConnected && !session.focusOrigin.hidden
      ? session.focusOrigin
      : document.getElementById('workbenchHelpBtn') || document.getElementById('appHelpBtn');
    preferred?.focus?.({ preventScroll: true });
  });
}

function cleanupSession(session) {
  session.restoreAnchors?.();
  session.restoreAnchors = null;
  restoreManualTab(session);
  restoreFocus(session);
  if (activeSession === session) activeSession = null;
}

async function finalizeSession(session, outcome, { alreadyDestroyed = false } = {}) {
  if (!session || session.finalized) return;
  session.finalized = true;
  const shouldMarkSeen = session.started && (outcome === 'completed' || outcome === 'skipped');
  const persist = shouldMarkSeen
    ? Promise.resolve().then(() => session.onSeen?.(session.toolId)).catch(() => {})
    : Promise.resolve();
  try {
    if (!alreadyDestroyed && session.driverObj?.isActive?.()) {
      session.driverObj.destroy();
    }
  } catch {
    // La limpieza y la persistencia no deben depender del estado interno de Driver.js.
  } finally {
    cleanupSession(session);
  }
  await persist;
}

function renderCustomPopover(popover, session, hookOptions) {
  const index = hookOptions?.index;
  const activeStep = session.definition.steps[index];
  if (activeStep) decoratePopover(popover, activeStep, index, session.definition.steps.length);
  popover.closeButton.setAttribute('aria-label', t('onboarding.common.skip'));
  popover.closeButton.title = t('onboarding.common.skip');
  popover.progress.setAttribute('aria-live', 'polite');
  // Driver enfoca la X por defecto; la acción esperada en cada paso es avanzar.
  requestAnimationFrame(() => {
    if (popover.wrapper.contains(document.activeElement) && document.activeElement !== popover.closeButton) return;
    popover.nextButton?.focus?.({ preventScroll: true });
  });

  if (popover.footer.querySelector('.sfoc-driver-skip')) return;
  const skip = document.createElement('button');
  skip.type = 'button';
  skip.className = 'driver-popover-footer-btn sfoc-driver-skip';
  skip.textContent = t('onboarding.common.skip');
  skip.addEventListener('click', () => {
    void finalizeSession(session, 'skipped');
  });
  popover.footer.insertBefore(skip, popover.footerButtons);
}

function buildDriverSteps(definition) {
  return definition.steps.map((item) => ({
    element: () => findVisibleElement(item.anchor),
    disableActiveInteraction: item.interaction !== 'safe',
    advanceOnClick: item.advanceOnClick === true,
    skipMissingElement: true,
    waitForElement: TARGET_WAIT_MS,
    data: { toolId: definition.toolId, stepId: item.id, interaction: item.interaction },
    popover: {
      title: t(item.titleKey),
      description: t(item.descriptionKey),
      side: item.side || 'bottom',
      align: item.align || 'start'
    }
  }));
}

/**
 * Inicia el tour V2 de una herramienta.
 * @param {string} toolId
 * @param {{ manual?: boolean, focusOrigin?: HTMLElement | null, onSeen?: (toolId: string) => Promise<void> | void }} [options]
 */
export async function startDriverToolOnboarding(toolId, options = {}) {
  if (!isV2()) return false;
  const definition = getToolOnboardingTour(toolId);
  if (!definition?.route || !definition.steps.length) return false;
  if (activeSession?.toolId === toolId) return true;
  if (activeSession) await finalizeSession(activeSession, activeSession.started ? 'skipped' : 'cancelled');

  const session = {
    id: ++sessionSequence,
    toolId,
    definition,
    manual: options.manual === true,
    focusOrigin: options.focusOrigin || null,
    onSeen: options.onSeen,
    previousTab: {
      workspaceId: document.body.dataset.workbenchWorkspace || '',
      tabId: document.body.dataset.workbenchTab || ''
    },
    driverObj: null,
    restoreAnchors: null,
    started: false,
    finalized: false
  };
  activeSession = session;

  try {
    if (!await activateCanonicalTab(session) || activeSession !== session || session.finalized) {
      await finalizeSession(session, 'cancelled', { alreadyDestroyed: true });
      return false;
    }
    if (!await waitForRouteReady(definition)) {
      await finalizeSession(session, 'cancelled', { alreadyDestroyed: true });
      return false;
    }

    const hasVisibleStep = definition.steps.some((item) => findVisibleElement(item.anchor));
    if (!hasVisibleStep) {
      await finalizeSession(session, 'cancelled', { alreadyDestroyed: true });
      return false;
    }

    session.restoreAnchors = tagAnchors(definition);
    const steps = buildDriverSteps(definition);
    if (!steps.length) {
      await finalizeSession(session, 'cancelled', { alreadyDestroyed: true });
      return false;
    }

    const prefersReducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
    const createDriver = await resolveDriverFactory();
    if (activeSession !== session || session.finalized) return false;
    if (!session.manual && document.querySelector('.logi-advisor-modal:not([hidden])')) {
      await finalizeSession(session, 'cancelled', { alreadyDestroyed: true });
      return false;
    }
    session.driverObj = createDriver({
      steps,
      animate: !prefersReducedMotion,
      duration: prefersReducedMotion ? 0 : 220,
      allowClose: true,
      allowKeyboardControl: true,
      allowScroll: true,
      smoothScroll: !prefersReducedMotion,
      overlayClickBehavior: 'close',
      overlayColor: '#020617',
      overlayOpacity: 0.66,
      stagePadding: 8,
      stageRadius: 10,
      popoverOffset: 12,
      popoverClass: 'sfoc-driver-popover',
      showButtons: ['previous', 'next', 'close'],
      showProgress: true,
      progressText: t('onboarding.common.progress'),
      prevBtnText: t('onboarding.common.previous'),
      nextBtnText: t('onboarding.common.next'),
      doneBtnText: t('onboarding.common.finish'),
      skipMissingElement: true,
      waitForElement: TARGET_WAIT_MS,
      onPopoverRender: (popover, hookOptions) => renderCustomPopover(popover, session, hookOptions),
      onCloseClick: () => void finalizeSession(session, 'skipped'),
      onDoneClick: () => void finalizeSession(session, 'completed'),
      onDestroyStarted: () => void finalizeSession(session, 'skipped'),
      onDestroyed: () => {
        if (!session.finalized) void finalizeSession(session, 'skipped', { alreadyDestroyed: true });
      }
    });
    session.driverObj.drive();
    session.started = true;
    return true;
  } catch {
    await finalizeSession(session, 'cancelled', { alreadyDestroyed: true });
    return false;
  }
}

export async function dismissDriverOnboardingForNavigation(nextToolId = '') {
  if (!activeSession || activeSession.toolId === nextToolId) return;
  await finalizeSession(activeSession, activeSession.started ? 'skipped' : 'cancelled');
}

export async function stopDriverToolOnboarding(outcome = 'skipped') {
  if (!activeSession) return;
  await finalizeSession(activeSession, outcome);
}

export function getActiveDriverOnboardingTool() {
  return activeSession?.toolId || null;
}

/** Inyección acotada para tests unitarios; no se usa en runtime. */
export function setDriverFactoryForTests(factory) {
  driverFactory = typeof factory === 'function' ? factory : null;
}
