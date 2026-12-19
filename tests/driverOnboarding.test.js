import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  dismissDriverOnboardingForNavigation,
  getActiveDriverOnboardingTool,
  setDriverFactoryForTests,
  startDriverToolOnboarding,
  stopDriverToolOnboarding
} from '../code/ui/driverOnboarding.js';
import { getToolOnboardingTour } from '../code/ui/toolOnboardingTours.js';

class FakeElement {
  constructor(id = '') {
    this.id = id;
    this.dataset = {};
    this.hidden = false;
    this.disabled = false;
    this.isConnected = true;
    this.attributes = new Map();
  }

  closest(selector) {
    if (selector === '.workbench-more-menu') return this.inMoreMenu ? {} : null;
    return null;
  }
  getClientRects() { return this.hidden ? [] : [{}]; }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  removeAttribute(name) { this.attributes.delete(name); }
  focus() {}
  click() {}
}

/** Nodo mínimo para que decoratePopover construya su contenido. */
class FakeNode {
  constructor(tag = 'span') {
    this.tag = tag;
    this.children = [];
    this.className = '';
    this.textContent = '';
    this.dataset = {};
    this.attributes = new Map();
    this.style = { setProperty: (name, value) => { this.style[name] = value; } };
  }

  append(...nodes) { this.children.push(...nodes); }
  appendChild(node) { this.children.push(node); return node; }
  prepend(node) { this.children.unshift(node); }
  replaceChildren(...nodes) { this.children = nodes; }
  insertBefore(node) { this.children.push(node); }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  addEventListener() {}
  contains() { return false; }
  focus() { this.focused = true; }
  remove() { this.removed = true; }
  all() { return [this, ...this.children.flatMap((child) => (child instanceof FakeNode ? child.all() : []))]; }
  querySelector(selector) {
    const className = selector.replace(/^\./, '');
    return this.all().slice(1).find((node) => String(node.className).split(/\s+/).includes(className)) || null;
  }
}

function installFakeDom(toolIds, { extraElements = [] } = {}) {
  const selectors = new Map();
  for (const toolId of toolIds) {
    for (const item of getToolOnboardingTour(toolId).steps) {
      for (const candidate of item.anchor.split(/,\s+/)) {
        if (!selectors.has(candidate)) selectors.set(candidate, new FakeElement(candidate));
      }
    }
  }
  const body = new FakeElement('body');
  body.dataset.uiMode = 'v2';
  body.dataset.workbenchWorkspace = getToolOnboardingTour(toolIds[0]).route.workspaceId;
  body.dataset.workbenchTab = getToolOnboardingTour(toolIds[0]).route.tabId;
  const byId = new Map(extraElements.filter((element) => element.id).map((element) => [element.id, element]));
  globalThis.Element = FakeElement;
  globalThis.document = {
    body,
    activeElement: null,
    selectors,
    querySelector: (selector) => selectors.get(selector) || null,
    querySelectorAll: (selector) => {
      const match = /^\[data-(action|source)-id="(.+)"\]$/.exec(selector);
      if (!match) return [];
      const key = match[1] === 'action' ? 'actionId' : 'sourceId';
      return extraElements.filter((element) => element.dataset[key] === match[2]);
    },
    getElementById: (id) => byId.get(id) || null,
    createElement: (tag) => new FakeNode(tag),
    createElementNS: (_ns, tag) => new FakeNode(tag),
    createTextNode: (text) => ({ text })
  };
  globalThis.getComputedStyle = () => ({ display: 'block', visibility: 'visible' });
  globalThis.requestAnimationFrame = (callback) => { callback(); return 1; };
  globalThis.matchMedia = () => ({ matches: false });
}

function installFakeDriver() {
  const sessions = [];
  setDriverFactoryForTests((config) => {
    let active = false;
    const instance = {
      config,
      drive: () => { active = true; },
      isActive: () => active,
      destroy: () => {
        if (!active) return;
        active = false;
        config.onDestroyed?.();
      }
    };
    sessions.push(instance);
    return instance;
  });
  return sessions;
}

describe('driverOnboarding lifecycle', () => {
  beforeEach(() => {
    installFakeDom(['QueryExplorer', 'RestExplorer']);
  });

  afterEach(async () => {
    await stopDriverToolOnboarding('cancelled');
    setDriverFactoryForTests(null);
    delete globalThis.document;
    delete globalThis.Element;
    delete globalThis.getComputedStyle;
    delete globalThis.requestAnimationFrame;
    delete globalThis.matchMedia;
  });

  it('marca como visto al finalizar y destruye la única instancia activa', async () => {
    const sessions = installFakeDriver();
    const seen = [];
    expect(await startDriverToolOnboarding('QueryExplorer', { onSeen: (tool) => seen.push(tool) })).toBe(true);
    expect(getActiveDriverOnboardingTool()).toBe('QueryExplorer');
    sessions[0].config.onDoneClick();
    await Promise.resolve();
    await Promise.resolve();
    expect(seen).toEqual(['QueryExplorer']);
    expect(getActiveDriverOnboardingTool()).toBe(null);
  });

  it('trata cierre y destrucción externa como salto', async () => {
    const sessions = installFakeDriver();
    const seen = [];
    await startDriverToolOnboarding('QueryExplorer', { onSeen: (tool) => seen.push(tool) });
    sessions[0].config.onCloseClick();
    await Promise.resolve();
    expect(seen).toEqual(['QueryExplorer']);

    await startDriverToolOnboarding('QueryExplorer', { onSeen: (tool) => seen.push(tool) });
    sessions[1].config.onDestroyed();
    await Promise.resolve();
    expect(seen).toEqual(['QueryExplorer', 'QueryExplorer']);
  });

  it('marca Escape o backdrop aunque Driver destruya durante la animacion inicial', async () => {
    const sessions = installFakeDriver();
    const seen = [];
    await startDriverToolOnboarding('QueryExplorer', { onSeen: (tool) => seen.push(tool) });
    sessions[0].config.onDestroyStarted();
    await Promise.resolve();
    await Promise.resolve();
    expect(seen).toEqual(['QueryExplorer']);
    expect(getActiveDriverOnboardingTool()).toBe(null);
  });

  it('marca el tour anterior al navegar a otra herramienta', async () => {
    installFakeDriver();
    const seen = [];
    await startDriverToolOnboarding('QueryExplorer', { onSeen: (tool) => seen.push(tool) });
    await dismissDriverOnboardingForNavigation('RestExplorer');
    expect(seen).toEqual(['QueryExplorer']);
    expect(getActiveDriverOnboardingTool()).toBe(null);
  });

  it('no intenta cambiar de vista en una herramienta de pantalla única', async () => {
    installFakeDom(['ApexTests']);
    document.body.dataset.workbenchTab = 'main';
    const sessions = installFakeDriver();

    await startDriverToolOnboarding('ApexTests', { manual: true });
    expect(document.body.dataset.workbenchTab).toBe('main');
    sessions[0].config.onDoneClick();
    await Promise.resolve();
    expect(document.body.dataset.workbenchTab).toBe('main');
  });

  it('decora cada paso con el índice que Driver.js pasa a onPopoverRender', async () => {
    const sessions = installFakeDriver();
    await startDriverToolOnboarding('QueryExplorer');
    const popover = {
      wrapper: new FakeNode('div'),
      title: new FakeNode('header'),
      description: new FakeNode('div'),
      closeButton: new FakeNode('button'),
      nextButton: new FakeNode('button'),
      progress: new FakeNode('div'),
      footer: new FakeNode('footer'),
      footerButtons: new FakeNode('span')
    };
    sessions[0].config.onPopoverRender(popover, { index: 1 });

    expect(popover.wrapper.dataset.tourStep).toBe('context');
    const stack = popover.title.querySelector('.sfoc-driver-title-stack');
    expect(stack, 'badge y título apilados en su propio contenedor').toBeTruthy();
    expect(stack.children.map((child) => child.className.split(' ')[0]))
      .toEqual(['sfoc-driver-step-badge', 'sfoc-driver-step-title']);
    const fill = popover.wrapper.querySelector('.sfoc-driver-meter-fill');
    expect(fill.style['--sfoc-tour-to']).toBe('40%');
    expect(popover.nextButton.focused).toBe(true);
  });

  it('señala la copia visible de la cabecera cuando el botón original está oculto', async () => {
    const headerRun = new FakeElement('');
    headerRun.dataset.actionId = 'query-run';
    installFakeDom(['QueryExplorer'], { extraElements: [headerRun] });
    document.selectors.get('#queryExplorerRunBtn').hidden = true;
    const sessions = installFakeDriver();
    await startDriverToolOnboarding('QueryExplorer');

    const action = sessions[0].config.steps.find((step) => step.data.stepId === 'action');
    expect(action.element()).toBe(headerRun);
  });

  it('cae en «Más acciones» si la acción está en el menú de desbordamiento', async () => {
    const overflowSaved = new FakeElement('');
    overflowSaved.dataset.actionId = 'query-saved';
    overflowSaved.inMoreMenu = true;
    const more = new FakeElement('workbenchMoreActionsBtn');
    installFakeDom(['QueryExplorer'], { extraElements: [overflowSaved, more] });
    document.selectors.get('#queryExplorerOpenSavedModalBtn').hidden = true;
    const sessions = installFakeDriver();
    await startDriverToolOnboarding('QueryExplorer');

    const prepare = sessions[0].config.steps.find((step) => step.data.stepId === 'prepare');
    expect(prepare.element()).toBe(more);
  });

  it('usa la siguiente alternativa visible del anchor en orden de preferencia', async () => {
    installFakeDom(['PermissionDiff']);
    document.selectors.get('#permissionDiffTable').hidden = true;
    const sessions = installFakeDriver();
    await startDriverToolOnboarding('PermissionDiff');

    const result = sessions[0].config.steps.find((step) => step.data.stepId === 'result');
    expect(result.element()).toBe(document.selectors.get('#permissionDiffContainerBlock'));
    document.selectors.get('#permissionDiffTable').hidden = false;
    expect(result.element()).toBe(document.selectors.get('#permissionDiffTable'));
  });

  it('no marca como visto si Driver.js falla antes de mostrarse', async () => {
    const seen = [];
    setDriverFactoryForTests(() => { throw new Error('driver init failed'); });
    expect(await startDriverToolOnboarding('QueryExplorer', { onSeen: (tool) => seen.push(tool) })).toBe(false);
    expect(seen).toEqual([]);
    expect(getActiveDriverOnboardingTool()).toBe(null);
  });
});
