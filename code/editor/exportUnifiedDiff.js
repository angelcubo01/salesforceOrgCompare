import { buildUnifiedDiffPatch } from '../../shared/unifiedDiffCore.js';
import { getDisplayFileName } from '../lib/itemLabels.js';
import { t } from '../../shared/i18n.js';
import { showToast } from '../ui/toast.js';
import { splitSummaryByFile } from '../../shared/packageDiffSummary.js';
import { computeComparatorDiff } from '../../shared/logi/prompts/wave2Context.js';

function getOrgLabel(selectId) {
  try {
    const sel = document.getElementById(selectId);
    if (!sel || sel.selectedIndex < 0) return '';
    const opt = sel.options[sel.selectedIndex];
    return opt && opt.textContent ? opt.textContent.trim() : '';
  } catch {
    return '';
  }
}

function sanitizePathSegment(s) {
  return String(s || 'org')
    .replace(/[/\\?%*:|"<>]/g, '-')
    .replace(/\s+/g, '_')
    .slice(0, 60);
}

async function copyTextToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.opacity = '0';
    document.body.appendChild(textArea);
    textArea.select();
    try {
      document.execCommand('copy');
      return true;
    } catch {
      return false;
    } finally {
      document.body.removeChild(textArea);
    }
  }
}

/**
 * Copia al portapapeles un diff unificado estilo `git diff`.
 * @param {object} state Estado global (`code/core/state.js`).
 */
export async function copyUnifiedDiffToClipboard(state) {
  if (!state.diffEditor) {
    showToast(t('code.copyUnifiedDiffNoDiff'), 'warn');
    return;
  }

  let changes;
  try {
    changes = state.diffEditor.getLineChanges() || [];
  } catch {
    changes = [];
  }

  if (!changes.length) {
    showToast(t('code.copyUnifiedDiffNoDiff'), 'warn');
    return;
  }

  const originalEditor = state.diffEditor.getOriginalEditor();
  const modifiedEditor = state.diffEditor.getModifiedEditor();
  const original = originalEditor.getModel();
  const modified = modifiedEditor.getModel();
  if (!original || !modified) {
    showToast(t('code.copyUnifiedDiffNoDiff'), 'warn');
    return;
  }

  const leftText = original.getValue();
  const rightText = modified.getValue();
  const baseName = getDisplayFileName(state.selectedItem) || 'file';
  const leftOrg = sanitizePathSegment(getOrgLabel('leftOrg')) || 'left';
  const rightOrg = sanitizePathSegment(getOrgLabel('rightOrg')) || 'right';

  const isSummary =
    state.selectedItem?.type === 'PackageXml' &&
    state.selectedItem?.descriptor?.source === 'retrieveZipSummary';

  let patch;
  if (isSummary) {
    // El resumen ya es un extracto de diferencias: copiamos TODO el texto,
    // dividido por fichero (un bloque `diff --git` por cada uno), como el resumen.
    const files = splitSummaryByFile(leftText, rightText, t('packageDiffSummary.fileHeader'));
    if (files.length) {
      patch = files
        .map((f) => {
          const context = Math.max(
            f.leftText.split(/\r\n|\r|\n/).length,
            f.rightText.split(/\r\n|\r|\n/).length
          );
          return buildUnifiedDiffPatch(f.leftText, f.rightText, {
            oldPath: `${leftOrg}/${f.path}`,
            newPath: `${rightOrg}/${f.path}`,
            context
          });
        })
        .filter((p) => p.trim())
        .join('\n');
    } else {
      const context = Math.max(
        leftText.split(/\r\n|\r|\n/).length,
        rightText.split(/\r\n|\r|\n/).length
      );
      patch = buildUnifiedDiffPatch(leftText, rightText, {
        oldPath: `${leftOrg}/${baseName}`,
        newPath: `${rightOrg}/${baseName}`,
        context
      });
    }
  } else {
    patch = buildUnifiedDiffPatch(leftText, rightText, {
      oldPath: `${leftOrg}/${baseName}`,
      newPath: `${rightOrg}/${baseName}`,
      context: 3
    });
  }

  if (!patch.trim()) {
    showToast(t('code.copyUnifiedDiffNoDiff'), 'warn');
    return;
  }

  const ok = await copyTextToClipboard(patch);
  if (ok) showToast(t('code.copyUnifiedDiffDone'), 'info');
  else showToast(t('code.copyUnifiedDiffFailed'), 'error');
}

/**
 * Structured comparator state for Logi (no Monaco DOM): the unified diff built from the texts
 * currently loaded in the viewer plus hunk / line counts. Returns null when nothing is loaded.
 * @param {object} state Estado global (`code/core/state.js`).
 * @returns {{
 *   artifactType: string, name: string, leftOrg: string, rightOrg: string,
 *   unifiedDiff: string, hunks: number, added: number, removed: number,
 *   tooLarge: boolean, countsUnknown: boolean, partial: boolean, approximate: boolean,
 *   leftText: string, rightText: string
 * } | null}
 */
export function getComparatorLogiState(state) {
  const item = state?.selectedItem;
  if (!item) return null;
  // Single view / a missing org means there is no comparison to explain.
  if (state.comparatorSingleView || !state.leftOrgId || !state.rightOrgId) return null;
  const leftText = state.lastLeftContent || '';
  const rightText = state.lastRightContent || '';
  if (!leftText && !rightText) return null;
  const chunk = state.viewerChunk;
  const diff = computeComparatorDiff({
    leftText,
    rightText,
    // Chunked / skipped-heavy-diff viewers hold aligned (padded) text; the native diff holds raw text.
    aligned: chunk?.mode === 'diffAligned',
    skipDiff: chunk?.mode === 'diffParallel',
    diffChanges: state.diffChanges,
    name: getDisplayFileName(item)
  });
  return {
    artifactType: String(item.type || ''),
    name: getDisplayFileName(item),
    leftOrg: getOrgLabel('leftOrg'),
    rightOrg: getOrgLabel('rightOrg'),
    unifiedDiff: diff.unifiedDiff,
    hunks: diff.hunks,
    added: diff.added,
    removed: diff.removed,
    tooLarge: diff.tooLarge,
    countsUnknown: !!diff.countsUnknown,
    // A chunked viewer only holds a slice of the file.
    partial: !!chunk,
    approximate: diff.approximate,
    leftText: diff.leftText,
    rightText: diff.rightText
  };
}
