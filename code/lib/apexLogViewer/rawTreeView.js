import { buildApexLogTreeModel, collectTreeErrorVisibleRows } from '../../../shared/apexLogParser.js';
import { createSingleEditor } from '../../editor/monaco.js';
import { registerSfocApexLogTreeLanguage, resolveTreeThemeId } from './registerTreelogLanguage.js';
import { ensurePanelSectionHeading } from './panelSectionHeading.js';
import { escapeHtml } from '../../../shared/htmlEscape.js';

/** @type {import('monaco-editor').editor.IStandaloneCodeEditor | null} */
let treeEditor = null;
/** @type {{ start: number, end: number }[]} */
let treeFoldRanges = [];
/** @type {boolean} */
let foldingProviderRegistered = false;
/** @type {Map<number, number>} */
let treeLogLineToRow = new Map();
/** @type {string[]} */
let treeAllLines = [];
let treeSourceNavigationDisposable = null;

/**
 * @param {import('monaco-editor')} monaco
 */
function ensureTreeFoldingProvider(monaco) {
  if (foldingProviderRegistered || !monaco?.languages?.registerFoldingRangeProvider) return;
  foldingProviderRegistered = true;
  monaco.languages.registerFoldingRangeProvider('sfoc-apex-log-tree', {
    provideFoldingRanges() {
      return treeFoldRanges.map((r) => ({
        start: r.start,
        end: r.end,
        kind: monaco.languages.FoldingRangeKind?.Region
      }));
    }
  });
}

/**
 * @param {import('monaco-editor').editor.IStandaloneCodeEditor} editor
 * @param {number} lineNumber
 * @param {{ start: number, end: number }[]} foldRanges
 */
function unfoldTreeToLine(editor, lineNumber, foldRanges) {
  const ranges = foldRanges
    .filter((r) => r.start < lineNumber && r.end >= lineNumber)
    .sort((a, b) => a.start - b.start);
  for (const range of ranges) {
    editor.setPosition({ lineNumber: range.start, column: 1 });
    editor.getAction('editor.unfoldRecursively')?.run();
  }
}

/**
 * @param {number} line
 * @returns {boolean}
 */
export function revealTreeLogLine(line) {
  if (!treeEditor || !line) return false;
  const row = treeLogLineToRow.get(line);
  if (!row) return false;
  unfoldTreeToLine(treeEditor, row, treeFoldRanges);
  treeEditor.revealLineInCenter(row);
  treeEditor.setPosition({ lineNumber: row, column: 1 });
  treeEditor.focus();
  return true;
}

/** @type {{ hasError: boolean, parentRow: number }[]} */
let treeRowMeta = [];
/** @type {number[][]} */
let treeChildrenOf = [];

function applyTreeFilter(query, slowOnly, errorsOnly, parsed) {
  if (!treeEditor) return;
  const q = String(query || '').trim().toLowerCase();
  let indices = treeAllLines.map((_, i) => i);
  if (errorsOnly) {
    const visible = collectTreeErrorVisibleRows(
      treeRowMeta,
      treeChildrenOf,
      treeLogLineToRow,
      parsed?.issues || []
    );
    indices = indices.filter((i) => visible.has(i + 1));
  }
  let lines = indices.map((i) => treeAllLines[i]);
  if (q) lines = lines.filter((l) => l.toLowerCase().includes(q));
  if (slowOnly) {
    lines = lines.filter((l) => {
      const m = l.match(/\((\d+(?:\.\d+)?)\s*ms\)|\((\d+\.\d+)\s*s\)/);
      if (!m) return false;
      const ms = m[1] ? Number(m[1]) : Number(m[2]) * 1000;
      return ms >= 100;
    });
  }
  treeEditor.setValue(lines.join('\n') || '—');
}

/**
 * @param {import('monaco-editor')} monaco
 * @param {HTMLElement} mount
 * @param {object} parsed
 * @param {boolean} lightTheme
 * @param {(key: string, params?: object) => string} t
 * @param {HTMLElement | null} [toolbarEl]
 * @param {(hint: { line?: number, text?: string }) => boolean} [onSourceOpen]
 */
export function renderTreeView(monaco, mount, parsed, lightTheme, t, toolbarEl, onSourceOpen) {
  if (!mount || !parsed?.tree) return null;
  ensurePanelSectionHeading(mount.parentElement, 'tree', t('apexLogViewer.tab.tree'), t);
  registerSfocApexLogTreeLanguage(monaco);
  ensureTreeFoldingProvider(monaco);

  const { lines, foldRanges, logLineToRow, rowMeta, childrenOf } = buildApexLogTreeModel(parsed.tree, t);
  treeFoldRanges = foldRanges;
  treeLogLineToRow = logLineToRow;
  treeRowMeta = rowMeta;
  treeChildrenOf = childrenOf;
  treeAllLines = lines;
  const text = lines.join('\n') || '—';

  if (toolbarEl) {
    toolbarEl.innerHTML = `
      <input type="search" class="apex-log-filter" id="apexLogTreeFilter" placeholder="${escapeHtml(t('apexLogViewer.filter.treePlaceholder'))}" />
      <label class="apex-log-text-filter-label"><input type="checkbox" id="apexLogTreeSlow" /> ${escapeHtml(t('apexLogViewer.tree.slowOnly'))}</label>
      <label class="apex-log-text-filter-label"><input type="checkbox" id="apexLogTreeErrors" /> ${escapeHtml(t('apexLogViewer.tree.errorsOnly'))}</label>`;
  }

  // The section mount is rebuilt when the user switches sections; an editor bound to the old (detached) node would stay blank.
  if (treeEditor) {
    let attached = false;
    try { attached = mount.contains(treeEditor.getContainerDomNode()); } catch { attached = false; }
    if (!attached) {
      try { treeEditor.dispose(); } catch { /* ignore */ }
      treeEditor = null;
    }
  }
  if (!treeEditor) {
    treeEditor = createSingleEditor(monaco, mount);
    treeEditor.updateOptions({
      theme: resolveTreeThemeId(lightTheme),
      folding: true,
      showFoldingControls: 'always',
      foldingHighlight: true,
      glyphMargin: true
    });
    monaco.editor.setModelLanguage(treeEditor.getModel(), 'sfoc-apex-log-tree');
  } else {
    treeEditor.updateOptions({ theme: resolveTreeThemeId(lightTheme) });
  }

  treeEditor.setValue(text);
  treeSourceNavigationDisposable?.dispose?.();
  treeSourceNavigationDisposable = treeEditor.onMouseDown((event) => {
    const browserEvent = event?.event;
    const position = event?.target?.position;
    if ((!browserEvent?.ctrlKey && !browserEvent?.metaKey) || !position || !onSourceOpen) return;
    const displayedText = treeEditor?.getModel()?.getLineContent(position.lineNumber) || '';
    let logLine = 0;
    for (const [candidateLine, row] of treeLogLineToRow) {
      if (row === position.lineNumber) {
        logLine = candidateLine;
        break;
      }
    }
    if (!onSourceOpen({ line: logLine, text: displayedText })) return;
    browserEvent.preventDefault?.();
    browserEvent.stopPropagation?.();
  });

  const filterInput = toolbarEl?.querySelector('#apexLogTreeFilter');
  const slowCb = toolbarEl?.querySelector('#apexLogTreeSlow');
  const errorsCb = toolbarEl?.querySelector('#apexLogTreeErrors');
  const runFilter = () =>
    applyTreeFilter(filterInput?.value, slowCb?.checked, errorsCb?.checked, parsed);
  filterInput?.addEventListener('input', runFilter);
  slowCb?.addEventListener('change', runFilter);
  errorsCb?.addEventListener('change', runFilter);

  requestAnimationFrame(() => {
    try {
      treeEditor?.updateOptions({
        folding: true,
        showFoldingControls: 'always',
        foldingHighlight: true,
        glyphMargin: true
      });
      treeEditor?.layout();
    } catch {
      /* ignore */
    }
  });
  return treeEditor;
}

export function layoutTreeEditor() {
  try {
    treeEditor?.layout();
  } catch {
    /* ignore */
  }
}
