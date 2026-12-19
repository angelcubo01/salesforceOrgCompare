import { state } from '../core/state.js';

const CODE_EDITOR_TOOLS = new Set(['QuickEdit', 'LightningQuickEdit']);
const HEADER_SEARCH_ID = 'workbenchCodeStudioSearchInput';
const SOURCE_SEARCH_IDS = {
  QuickEdit: 'quickEditSearchInput',
  LightningQuickEdit: 'lightningQuickEditSearchInput'
};

/**
 * The workbench header mirrors the panel's own search input and hides the
 * original, so focus must go to the visible copy when it exists.
 */
function focusCodeEditorSearch(tool = state.selectedArtifactType) {
  const input = document.getElementById(HEADER_SEARCH_ID) || document.getElementById(SOURCE_SEARCH_IDS[tool] || '');
  if (!input || input.disabled) return false;
  input.focus();
  input.select?.();
  return true;
}

function isTypingTarget(target) {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], .monaco-editor'));
}

/** Empty-state action and the `/` shortcut for the Apex and LWC/Aura editors. */
export function setupCodeEditorEmptyState() {
  for (const button of document.querySelectorAll('.quick-edit-empty-action')) {
    button.addEventListener('click', () => {
      focusCodeEditorSearch(button.closest('.quick-edit-empty')?.dataset.searchInput === SOURCE_SEARCH_IDS.LightningQuickEdit
        ? 'LightningQuickEdit'
        : 'QuickEdit');
    });
  }
  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
    if (!CODE_EDITOR_TOOLS.has(state.selectedArtifactType) || isTypingTarget(event.target)) return;
    if (focusCodeEditorSearch()) event.preventDefault();
  });
}
