import '../shared/installEarlyExceptionCapture.js';
import { loadMonaco, createSingleEditor } from './editor/monaco.js';
import { loadLang, t } from '../shared/i18n.js';
import { loadExtensionSettings, applyUiThemeToDocument } from '../shared/extensionSettings.js';
import { setupSfocSelects } from './ui/sfocSelect.js';
import { bg } from './core/bridge.js';
import { apexViewerIdbTake } from './lib/apexViewerIdb.js';
import { ApexSourceWorkspace } from './lib/apexSourceWorkspace.js';
import { renderStandaloneViewerState } from '../shared/standaloneViewerState.js';
import { findApexSymbolAt, inferApexCallOwner } from '../shared/apexSourceDefinitions.js';
import { setupStandaloneCommandPalette } from '../shared/commandPaletteBridge.js';
import { APEX_SOURCE_ACTION_IDS } from '../shared/logi/prompts/apexSource.js';
import { mountLogiAdvisor, updateLogiAdvisorContext } from './lib/logi/logiAdvisorModal.js';
import { buildLogiChatContext } from './ui/logiSurfaceRuntime.js';

function sanitizeDownloadFilename(raw) {
  const value = String(raw || 'apex-source').replace(/[/\\?%*:|"<>]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 200);
  return value || 'apex-source';
}
function downloadTextFile(text, filename) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' }); const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}
function classNameFrom(source, title) { return String(source || '').match(/\b(?:class|trigger)\s+([A-Za-z_][A-Za-z0-9_]*)/)?.[1] || String(title || '').replace(/^Apex (?:Class|Trigger)\s*[·.]\s*/i, '').replace(/\.(?:cls|trigger)$/i, '').trim() || 'Apex'; }
function sourceFileName(tab) { return `${tab?.className || 'Apex'}.${tab?.resourceType === 'ApexTrigger' ? 'trigger' : 'cls'}`; }
function viewerOrgLabel(payload) { try { return String(payload?.orgLabel || '').trim() || new URL(String(payload?.instanceUrl || '')).hostname; } catch { return ''; } }
function renderViewerOrg(el, payload) { const label = viewerOrgLabel(payload); el.hidden = !label; el.textContent = label ? t('apexSourceViewer.environment', { environment: label }) : ''; el.title = label; }
/** Which card a failure gets: a missing session is the yellow "org not authorized" card, an absent class a warning, the rest red. */
function failureKind(reason) {
  if (reason === 'NO_SID') return 'unauthorized';
  if (reason === 'NOT_FOUND' || reason === 'SOURCE_UNAVAILABLE' || reason === 'ORG_NOT_SAVED') return 'warning';
  return 'error';
}
function errorText(reason) {
  const key = { NOT_FOUND: 'apexSourceViewer.errorNotFound', SOURCE_UNAVAILABLE: 'apexSourceViewer.sourceUnavailable', NO_SID: 'apexSourceViewer.errorNoSession', ORG_NOT_SAVED: 'apexSourceViewer.errorNoOrg' }[reason];
  return t(key || 'apexSourceViewer.errorSalesforce');
}
function getQueryKeys() {
  const q = new URLSearchParams(window.location.search || ''); const line = Number(q.get('line')); const column = Number(q.get('column'));
  return { sid: q.get('staged') || q.get('sid') || '', k: q.get('k') || '', idb: q.get('idb') || '', orgId: q.get('orgId') || '', sourceId: q.get('sourceId') || '', sourceName: q.get('sourceName') || '', sourceType: q.get('sourceType') === 'ApexTrigger' ? 'ApexTrigger' : 'ApexClass', line: line > 0 ? Math.floor(line) : 0, column: column > 0 ? Math.floor(column) : 1 };
}
async function loadPayload(sid, k, idb) {
  if (sid) { const res = await bg({ type: 'apexViewer:take', id: sid }); return res?.ok ? res : null; }
  if (idb) { try { return await apexViewerIdbTake(idb); } catch { return null; } }
  if (k && chrome?.storage?.local) { try { const bag = await chrome.storage.local.get(k); await chrome.storage.local.remove(k); return bag[k] || null; } catch { return null; } }
  return null;
}
async function chooseDefinition(candidates) {
  if (!candidates?.length) return null;
  return new Promise((resolve) => {
    const root = document.createElement('div'); root.className = 'apex-src-definition-picker';
    const label = document.createElement('label'); label.textContent = t('apexSourceViewer.chooseOverload');
    const select = document.createElement('select');
    candidates.forEach((candidate, index) => { const option = document.createElement('option'); option.value = String(index); option.textContent = candidate.signature || `${candidate.methodName} (${candidate.lineNumber})`; select.appendChild(option); });
    const open = document.createElement('button'); open.type = 'button'; open.textContent = t('apexSourceViewer.open');
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = t('apexSourceViewer.cancel');
    const done = (value) => { root.remove(); resolve(value); }; open.onclick = () => done(candidates[Number(select.value)]); cancel.onclick = () => done(null); root.append(label, select, open, cancel); document.body.append(root); select.focus();
  });
}

async function main() {
  await loadLang(); await loadExtensionSettings(); applyUiThemeToDocument(document); setupSfocSelects();
  const backBtn = document.getElementById('apexSrcViewerBack'); const downloadBtn = document.getElementById('apexSrcViewerDownload');
  const titleEl = document.getElementById('apexSrcViewerTitle'); const orgEl = document.getElementById('apexSrcViewerOrg'); const mount = document.getElementById('apexSrcViewerMount');
  const tabsEl = document.getElementById('apexSrcViewerTabs'); const stateEl = document.getElementById('apexSrcViewerState'); const liveEl = document.getElementById('apexSrcViewerLive'); tabsEl.setAttribute('aria-label', t('apexSourceViewer.tabsAria'));
  document.querySelectorAll('[data-i18n]').forEach((el) => { const key = el.getAttribute('data-i18n'); if (key) el.textContent = t(key); });
  const openLogiOnMount = new URLSearchParams(location.search).get('logi') === '1';
  const query = getQueryKeys(); const { sid, k, idb, line, column } = query; let payload = await loadPayload(sid, k, idb); let payloadError = ''; let payloadReason = '';
  if (!payload && query.orgId && (query.sourceId || query.sourceName)) {
    try {
      const response = await bg({ type: 'apexSource:get', orgId: query.orgId, sourceId: query.sourceId, sourceName: query.sourceName, sourceType: query.sourceType });
      if (response?.ok && response.source) {
        const source = response.source;
        const extension = source.type === 'ApexTrigger' ? 'trigger' : 'cls';
        payload = { title: `${source.name}.${extension}`, content: String(source.body || ''), downloadFileName: `${source.name}.${extension}`, orgId: response.org?.id || query.orgId, orgLabel: response.org?.label || '', instanceUrl: response.org?.instanceUrl || '', resourceId: source.id || query.sourceId, resourceName: source.name || query.sourceName, resourceType: source.type || query.sourceType };
      } else { payloadReason = response?.reason || response?.error || 'SALESFORCE_ERROR'; payloadError = errorText(payloadReason); }
    } catch { payloadReason = 'SALESFORCE_ERROR'; payloadError = errorText('SALESFORCE_ERROR'); }
  }
  if (!payload || !mount) {
    document.documentElement.classList.add('apex-src-no-content');
    titleEl.textContent = query.sourceName || ''; downloadBtn.disabled = true;
    const kind = payloadReason ? failureKind(payloadReason) : 'error';
    renderStandaloneViewerState(stateEl || mount, {
      kind,
      title: kind === 'unauthorized' ? t('state.unauthorizedTitle') : (payloadError || t('apexSourceViewer.missingPayload')),
      description: kind === 'unauthorized' ? payloadError : (payloadReason ? t('apexSourceViewer.failureHint') : t('apexSourceViewer.missingPayloadHint')),
      action: payloadReason && payloadReason !== 'ORG_NOT_SAVED' ? { label: t('apexSourceViewer.retry'), onClick: () => window.location.reload() } : undefined
    });
    if (stateEl) stateEl.hidden = false;
    backBtn.addEventListener('click', () => { if (window.opener && !window.opener.closed) window.close(); else if (window.history.length > 1) window.history.back(); else window.close(); });
    return;
  }
  let monaco; let editor;
  try { monaco = await loadMonaco(); editor = createSingleEditor(monaco, mount); } catch {
    titleEl.textContent = t('apexLogViewer.monacoError'); downloadBtn.disabled = true;
    document.documentElement.classList.add('apex-src-no-content');
    renderStandaloneViewerState(stateEl || mount, { kind: 'error', title: t('apexLogViewer.monacoError'), description: t('state.error.description'), action: { label: t('apexSourceViewer.retry'), onClick: () => window.location.reload() } });
    if (stateEl) stateEl.hidden = false;
    return;
  }
  const syncShareUrl = (tab) => {
    if (!tab?.orgId || (!tab.classId && !tab.className)) return;
    const url = new URL(location.href); url.search = ''; url.searchParams.set('orgId', tab.orgId);
    if (tab.classId) url.searchParams.set('sourceId', tab.classId); else url.searchParams.set('sourceName', tab.className);
    url.searchParams.set('sourceType', tab.resourceType === 'ApexTrigger' ? 'ApexTrigger' : 'ApexClass');
    if (line > 0) url.searchParams.set('line', String(line)); if (column > 1) url.searchParams.set('column', String(column));
    history.replaceState(null, '', url.href);
  };
  const goBack = () => { if (window.opener && !window.opener.closed) window.close(); else if (window.history.length > 1) window.history.back(); else window.close(); };
  let workspace; let navDecorations = []; let hover = null;
  let activeLogiTab = null;
  const sourceSurface = {
    id: 'logi.apex-source-viewer', toolId: 'ApexSourceViewer', actionIds: APEX_SOURCE_ACTION_IDS,
    dataClass: 'metadata',
    getOrgId: () => workspace?.activeTab?.orgId || '',
    getContext: () => {
      const tab = workspace?.activeTab;
      return { className: tab?.className, sourceType: tab?.resourceType, source: tab?.model?.getValue().slice(0, 12_000) };
    },
    focusTab: (name) => {
      const matches = [...tabsEl.querySelectorAll('button[role="tab"]')].filter((button) =>
        [button.title, button.title.replace(/\.(cls|trigger)$/i, '')].some((value) => value.toLowerCase() === name.toLowerCase()));
      if (matches.length !== 1) return false;
      workspace.activate(matches[0].id.slice('apex-src-tab-'.length));
      return true;
    }
  };
  const sourceChatContext = () => buildLogiChatContext(sourceSurface, APEX_SOURCE_ACTION_IDS[0], sourceSurface.getContext());
  const TAB_ICON_CLASS = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 7-5 5 5 5"/><path d="m16 7 5 5-5 5"/></svg>';
  const TAB_ICON_TRIGGER = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>';
  /** The card that replaces the editor while the active class is loading, failed, or there is nothing open. */
  const renderActiveState = (active, hasTabs) => {
    let options = null;
    if (!hasTabs) options = { kind: 'empty', title: t('apexSourceViewer.noTabs'), description: t('apexSourceViewer.noTabsHint'), action: { label: t('apexLogViewer.back'), onClick: goBack } };
    else if (active?.state === 'loading') options = { kind: 'loading', title: t('apexSourceViewer.loading'), description: sourceFileName(active) };
    else if (active?.state === 'error') {
      const kind = failureKind(active.error);
      options = {
        kind,
        title: kind === 'unauthorized' ? t('state.unauthorizedTitle') : sourceFileName(active),
        description: errorText(active.error),
        action: active.error !== 'ORG_NOT_SAVED' && active.loadRequest ? { label: t('apexSourceViewer.retry'), onClick: () => startDefinitionLoad(active, active.loadRequest, active.navigationSymbol) } : undefined
      };
    }
    const signature = options ? JSON.stringify([active?.tabId, options.kind, options.description]) : '';
    if (stateEl.dataset.signature === signature && !stateEl.hidden === Boolean(options)) return;
    stateEl.dataset.signature = signature;
    if (!options) { stateEl.hidden = true; stateEl.replaceChildren(); mount.style.visibility = ''; return; }
    renderStandaloneViewerState(stateEl, options);
    stateEl.hidden = false; mount.style.visibility = 'hidden';
  };
  // Tabs that do not fit never scroll: they move to a "More" list that opens downwards (with its own vertical scroll).
  const moreWrap = document.getElementById('apexSrcViewerMore'); const moreBtn = document.getElementById('apexSrcViewerMoreBtn'); const moreMenu = document.getElementById('apexSrcViewerMoreMenu');
  const moreCount = document.getElementById('apexSrcViewerMoreCount'); const moreLabel = document.getElementById('apexSrcViewerMoreLabel');
  const closeMoreMenu = () => { moreMenu.hidden = true; moreBtn.setAttribute('aria-expanded', 'false'); };
  const openMoreMenu = () => { moreMenu.hidden = false; moreBtn.setAttribute('aria-expanded', 'true'); moreMenu.querySelector('button')?.focus(); };
  moreBtn.addEventListener('click', (event) => { event.stopPropagation(); if (moreMenu.hidden) openMoreMenu(); else closeMoreMenu(); });
  document.addEventListener('click', (event) => { if (!moreMenu.hidden && !event.target.closest('#apexSrcViewerMore')) closeMoreMenu(); });
  moreMenu.addEventListener('keydown', (event) => {
    const items = [...moreMenu.querySelectorAll('button')]; const i = items.indexOf(document.activeElement);
    if (event.key === 'ArrowDown') { event.preventDefault(); items[(i + 1) % items.length]?.focus(); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
    else if (event.key === 'Escape') { event.preventDefault(); closeMoreMenu(); moreBtn.focus(); }
  });
  let lastTabs = { tabs: [], activeId: null };
  const layoutTabs = () => {
    const wraps = [...tabsEl.querySelectorAll('.apex-src-tab-wrap')];
    for (const wrap of wraps) wrap.hidden = false;
    moreWrap.hidden = true; moreMenu.replaceChildren(); closeMoreMenu();
    const { tabs, activeId } = lastTabs;
    if (wraps.length < 2) return;
    const barStyle = getComputedStyle(tabsEl);
    // usable width = the strip minus its own padding (the scrollWidth overshoot came from ignoring it)
    const barWidth = tabsEl.clientWidth - (parseFloat(barStyle.paddingLeft) || 0) - (parseFloat(barStyle.paddingRight) || 0) - 1;
    const gap = parseFloat(barStyle.columnGap) || 0;
    const widths = wraps.map((wrap) => wrap.offsetWidth);
    const total = widths.reduce((sum, w) => sum + w, 0) + gap * (wraps.length - 1);
    if (total <= barWidth) return;
    // there is not room for everything: reserve space for the More button and keep as many tabs as fit
    moreWrap.hidden = false;
    const reserved = moreWrap.offsetWidth + gap;
    const activeIndex = Math.max(0, tabs.findIndex((tab) => tab.tabId === activeId));
    let used = 0; const visible = new Set();
    // the active tab is always shown; then the others in order while they fit
    used += widths[activeIndex]; visible.add(activeIndex);
    for (let i = 0; i < wraps.length; i++) {
      if (visible.has(i)) continue;
      if (used + gap + widths[i] + reserved > barWidth) continue;
      used += gap + widths[i]; visible.add(i);
    }
    const hidden = [];
    wraps.forEach((wrap, i) => { if (visible.has(i)) return; wrap.hidden = true; hidden.push(tabs[i]); });
    moreCount.textContent = String(hidden.length);
    moreLabel.textContent = t('apexSourceViewer.more');
    moreBtn.setAttribute('aria-label', t('apexSourceViewer.moreAria', { count: hidden.length }));
    moreMenu.replaceChildren(...hidden.map((tab) => {
      const item = document.createElement('button'); item.type = 'button'; item.setAttribute('role', 'menuitem');
      item.className = 'apex-src-more-item' + (tab.state === 'error' ? ' is-error' : '');
      item.title = sourceFileName(tab) + (tab.orgLabel ? ' · ' + tab.orgLabel : '');
      const icon = document.createElement('span'); icon.className = 'apex-src-tab-icon'; icon.setAttribute('aria-hidden', 'true'); icon.innerHTML = tab.resourceType === 'ApexTrigger' ? TAB_ICON_TRIGGER : TAB_ICON_CLASS;
      const name = document.createElement('span'); name.className = 'apex-src-more-name'; name.textContent = sourceFileName(tab);
      const status = document.createElement('span'); status.className = 'apex-src-more-status';
      if (tab.state === 'loading') { status.classList.add('is-loading'); status.setAttribute('aria-label', t('apexSourceViewer.statusLoading')); }
      else if (tab.state === 'error') { status.classList.add('is-error'); status.textContent = '!'; status.setAttribute('aria-label', errorText(tab.error)); }
      const close = document.createElement('span'); close.className = 'apex-src-more-close'; close.setAttribute('role', 'button'); close.setAttribute('aria-label', t('apexSourceViewer.closeTab', { name: sourceFileName(tab) })); close.title = t('apexSourceViewer.closeTab', { name: sourceFileName(tab) });
      close.innerHTML = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
      close.addEventListener('click', (event) => { event.stopPropagation(); workspace.close(tab.tabId); });
      item.append(icon, name, status, close);
      item.addEventListener('click', () => { closeMoreMenu(); workspace.activate(tab.tabId); document.getElementById('apex-src-tab-' + tab.tabId)?.focus(); });
      return item;
    }));
  };
  window.addEventListener('resize', () => requestAnimationFrame(layoutTabs));
  const render = ({ tabs, activeId }) => {
    tabsEl.replaceChildren(); mount.hidden = tabs.length === 0;
    document.documentElement.classList.toggle('apex-src-multi', tabs.length > 1);
    document.documentElement.classList.toggle('apex-src-no-tabs', tabs.length === 0);
    const active = tabs.find((tab) => tab.tabId === activeId);
    if (active) {
      titleEl.textContent = sourceFileName(active); document.title = sourceFileName(active);
      renderViewerOrg(orgEl, active); downloadBtn.disabled = active.state !== 'ready';
      if (active.state === 'ready') syncShareUrl(active);
    } else { titleEl.textContent = String(t('docTitle.apexSource')).split(' · ')[0]; downloadBtn.disabled = true; orgEl.hidden = true; }
    renderActiveState(active, tabs.length > 0);
    for (const tab of tabs) {
      const isActive = tab.tabId === activeId;
      const wrap = document.createElement('div'); wrap.className = 'apex-src-tab-wrap' + (isActive ? ' is-active' : '') + (tab.state === 'error' ? ' is-error' : ''); wrap.setAttribute('role', 'presentation');
      const button = document.createElement('button'); button.type = 'button'; button.className = 'apex-src-tab' + (isActive ? ' is-active' : '') + (tab.state === 'error' ? ' is-error' : '') + (tab.state === 'loading' ? ' is-loading' : '');
      button.id = 'apex-src-tab-' + tab.tabId; button.setAttribute('role', 'tab'); button.setAttribute('aria-controls', 'apexSrcViewerMount'); button.setAttribute('aria-selected', String(isActive)); button.tabIndex = isActive ? 0 : -1;
      button.title = sourceFileName(tab) + (tab.orgLabel ? ' · ' + tab.orgLabel : '');
      const icon = document.createElement('span'); icon.className = 'apex-src-tab-icon'; icon.setAttribute('aria-hidden', 'true'); icon.innerHTML = tab.resourceType === 'ApexTrigger' ? TAB_ICON_TRIGGER : TAB_ICON_CLASS;
      const name = document.createElement('span'); name.className = 'apex-src-tab-name'; name.textContent = sourceFileName(tab);
      button.append(icon, name);
      if (tab.state === 'loading') { const spin = document.createElement('span'); spin.className = 'apex-src-tab-spinner'; spin.setAttribute('role', 'img'); spin.setAttribute('aria-label', t('apexSourceViewer.loading')); button.append(spin); }
      else if (tab.state === 'error') { const error = document.createElement('span'); error.className = 'apex-src-tab-error'; error.setAttribute('role', 'img'); error.setAttribute('aria-label', errorText(tab.error)); error.title = errorText(tab.error); error.textContent = '!'; button.append(error); }
      else if (tab.pendingNavigation) { const pending = document.createElement('span'); pending.className = 'apex-src-tab-pending'; pending.setAttribute('role', 'img'); pending.setAttribute('aria-label', t('apexSourceViewer.pendingNavigation')); pending.title = t('apexSourceViewer.pendingNavigation'); button.append(pending); }
      const close = document.createElement('span'); close.className = 'apex-src-tab-close'; close.setAttribute('aria-hidden', 'true'); close.title = t('apexSourceViewer.closeTab', { name: sourceFileName(tab) });
      close.innerHTML = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
      close.onclick = (event) => { event.stopPropagation(); workspace.close(tab.tabId); };
      button.onclick = () => workspace.activate(tab.tabId); button.onauxclick = (event) => { if (event.button === 1) { event.preventDefault(); workspace.close(tab.tabId); } };
      button.setAttribute('aria-keyshortcuts', 'Delete Control+W'); button.onkeydown = (event) => { if (event.key === 'Delete') { event.preventDefault(); workspace.close(tab.tabId); return; } tabKeyDown(event, tab.tabId); }; button.append(close); wrap.append(button); tabsEl.append(wrap);
    }
    lastTabs = { tabs, activeId }; layoutTabs();
    if (active?.state === 'loading') liveEl.textContent = sourceFileName(active) + ': ' + t('apexSourceViewer.loading');
    else if (active?.state === 'error') liveEl.textContent = errorText(active.error); else liveEl.textContent = '';
    const logiTarget = JSON.stringify([activeId, active?.state]);
    if (activeLogiTab !== logiTarget) {
      activeLogiTab = logiTarget;
      void updateLogiAdvisorContext(sourceChatContext(), { keepTurn: true });
    }
  };
  const reveal = (tab, nav) => {
    const model = tab.model; if (!model || editor.getModel() !== model) return;
    const ln = Math.min(Math.max(1, Number(nav.lineNumber) || 1), model.getLineCount()); const col = Math.min(Math.max(1, Number(nav.column) || 1), model.getLineMaxColumn(ln));
    editor.revealLineInCenter(ln); editor.setPosition({ lineNumber: ln, column: col }); editor.setSelection(new monaco.Selection(ln, col, ln, Math.min(model.getLineMaxColumn(ln), col + (nav.methodName?.length || 0)))); editor.focus();
    if (nav.addToHistory) workspace.history.push({ tabId: tab.tabId, lineNumber: ln, column: col, selection: editor.getSelection?.(), scrollTop: editor.getScrollTop?.() || 0 });
    navDecorations = editor.deltaDecorations(navDecorations, [{ range: new monaco.Range(ln, 1, ln, 1), options: { isWholeLine: true, className: 'apex-src-line-highlight' } }]);
    setTimeout(() => { if (workspace.activeTab?.tabId === tab.tabId && editor.getModel() === model) navDecorations = editor.deltaDecorations(navDecorations, []); }, 2500);
  };
  workspace = new ApexSourceWorkspace({ monaco, editor, onChange: render, onReveal: reveal });
  const initialContent = String(payload.content || ''); const initialName = payload.resourceName || classNameFrom(initialContent, payload.title);
  workspace.registerInitial({ orgId: payload.orgId || '', orgLabel: payload.orgLabel || '', instanceUrl: payload.instanceUrl || '', classId: payload.resourceId || '', className: initialName, resourceType: payload.resourceType || 'ApexClass', content: initialContent, downloadFileName: payload.downloadFileName || `${initialName}.cls`, pendingNavigation: line ? { lineNumber: line, column } : null });
  void mountLogiAdvisor({ ...sourceChatContext(), getLiveContext: sourceChatContext, openOnMount: openLogiOnMount });
  const currentLocation = () => { const tab = workspace.activeTab; const pos = editor.getPosition?.() || { lineNumber: 1, column: 1 }; return tab ? { tabId: tab.tabId, lineNumber: pos.lineNumber, column: pos.column, selection: editor.getSelection?.(), scrollTop: editor.getScrollTop?.() || 0 } : null; };
  const openDefinition = (owner, symbol, sourceTab) => {
    const pendingNavigation = symbol.kind === 'class' ? { lineNumber: 1, column: 1, addToHistory: true } : { methodName: symbol.name, lineNumber: 1, column: 1, addToHistory: true };
    const result = workspace.open({ orgId: sourceTab.orgId, orgLabel: sourceTab.orgLabel, instanceUrl: sourceTab.instanceUrl, className: owner, resourceType: 'ApexClass' }, { activate: true, loading: true });
    if (!result.created && symbol.kind === 'class' && result.tab.state === 'ready') return result.tab;
    result.tab.pendingNavigation = pendingNavigation;
    const source = sourceTab.model.getValue();
    result.tab.loadRequest = { type: 'apexSource:resolveDefinition', orgId: sourceTab.orgId, currentClassName: sourceTab.className, source, lineNumber: symbol.lineNumber, column: symbol.column };
    result.tab.navigationSymbol = symbol;
    startDefinitionLoad(result.tab, result.tab.loadRequest, symbol);
    return result.tab;
  };
  function startDefinitionLoad(tab, request, symbol) {
    const run = workspace.beginLoad(tab.tabId);
    if (!run) return;
    void bg(request).then(async (response) => {
      if (!workspace.getTab(tab.tabId) || !run) return;
      if (response?.reason === 'AMBIGUOUS') {
        const selected = await chooseDefinition(response.candidates);
        if (!selected) { workspace.failLoad(tab.tabId, run.generation, 'NOT_FOUND'); return; }
        response = { ok: true, definition: selected };
      }
      const definition = response?.definition;
      if (definition) {
        const current = workspace.getTab(tab.tabId);
        if (current) current.pendingNavigation = { ...definition, methodName: symbol.name, addToHistory: true };
        workspace.completeLoad(tab.tabId, run.generation, { ok: true, ...definition, body: definition.body });
      } else workspace.failLoad(tab.tabId, run.generation, response?.reason || response?.error);
    }).catch(() => workspace.failLoad(tab.tabId, run.generation, 'SALESFORCE_ERROR'));
  }
  const resolveAt = async (position) => {
    if (!position) return; const sourceTab = workspace.activeTab; const source = sourceTab?.model?.getValue();
    if (!sourceTab || !source) return;
    const symbol = findApexSymbolAt(source, position.lineNumber, position.column); if (!symbol) return;
    const owner = inferApexCallOwner(source, sourceTab.className, symbol, position.lineNumber, position.column);
    if (!owner) return;
    const from = currentLocation(); if (from) workspace.history.push(from);
    if (owner === sourceTab.className && symbol.kind !== 'class') {
      const response = await bg({ type: 'apexSource:resolveDefinition', orgId: sourceTab.orgId, currentClassName: sourceTab.className, source, lineNumber: position.lineNumber, column: position.column });
      if (response?.ok && response.definition) reveal(sourceTab, { ...response.definition, addToHistory: true });
      return;
    }
    if (!sourceTab.orgId) return;
    openDefinition(owner, symbol, sourceTab);
  };
  const clearHint = () => { navDecorations = editor.deltaDecorations(navDecorations, []); editor.updateOptions({ mouseStyle: 'text' }); editor.getDomNode()?.removeAttribute('title'); hover = null; };
  editor.onMouseMove((event) => { const e = event?.event; const pos = event?.target?.position; const tab = workspace.activeTab; if ((!e?.ctrlKey && !e?.metaKey) || !pos || !tab?.model) return clearHint(); const symbol = findApexSymbolAt(tab.model.getValue(), pos.lineNumber, pos.column); if (!symbol) return clearHint(); hover = { symbol, pos }; navDecorations = editor.deltaDecorations(navDecorations, [{ range: new monaco.Range(symbol.lineNumber, symbol.column, symbol.lineNumber, symbol.column + symbol.name.length), options: { inlineClassName: 'apex-src-nav-symbol', inlineClassNameAffectsLetterSpacing: true, hoverMessage: { value: t(symbol.kind === 'class' ? 'apexSourceViewer.openClassHint' : 'apexSourceViewer.openMethodHint') } } }]); editor.updateOptions({ mouseStyle: 'pointer' }); editor.getDomNode()?.setAttribute('title', t(symbol.kind === 'class' ? 'apexSourceViewer.openClassHint' : 'apexSourceViewer.openMethodHint')); });
  editor.onMouseLeave(clearHint);
  editor.onMouseDown((event) => { if (!event?.event?.ctrlKey && !event?.event?.metaKey) return; const pos = event?.target?.position; if (!pos) return; event.event.preventDefault?.(); event.event.stopPropagation?.(); void resolveAt(pos); });
  function tabKeyDown(event, tabId) { const index = workspace.order.indexOf(tabId); if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); const next = workspace.order[(index + (event.key === 'ArrowRight' ? 1 : -1) + workspace.order.length) % workspace.order.length]; document.getElementById(`apex-src-tab-${next}`)?.focus(); } else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); workspace.activate(tabId); } }
  document.addEventListener('keydown', (event) => {
    const inside = document.activeElement?.closest?.('#apexSrcViewerMount, #apexSrcViewerTabs'); if (!inside) return;
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.key.toLowerCase() === 'w') { event.preventDefault(); workspace.close(workspace.activeId); }
    else if (event.ctrlKey && event.key === 'Tab') { event.preventDefault(); const ids = workspace.order; if (ids.length) workspace.activate(ids[(ids.indexOf(workspace.activeId) + (event.shiftKey ? -1 : 1) + ids.length) % ids.length]); }
    else if (event.altKey && /^Arrow(Left|Right)$/.test(event.key)) { event.preventDefault(); const target = event.key === 'ArrowLeft' ? workspace.history.back() : workspace.history.forward(); if (target && workspace.getTab(target.tabId)) { workspace.activate(target.tabId); reveal(workspace.getTab(target.tabId), target); } }
    else if (event.altKey && /^[1-9]$/.test(event.key)) workspace.activate(workspace.order[Number(event.key) - 1]);
  });
  downloadBtn.addEventListener('click', () => { const tab = workspace.activeTab; if (tab?.state === 'ready') downloadTextFile(tab.model.getValue(), sanitizeDownloadFilename(sourceFileName(tab))); });
  backBtn.addEventListener('click', goBack);
  window.addEventListener('beforeunload', () => workspace.dispose(), { once: true });
}
setupStandaloneCommandPalette();
void main();
