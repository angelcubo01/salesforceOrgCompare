import { state } from '../core/state.js';
import { bg } from '../core/bridge.js';
import { showToast, showToastWithSpinner, dismissSpinnerToast } from '../ui/toast.js';
import { readZipFirstUsableFile, normalizeRetrieveZipPath, readZipAllTextFiles, decodeZipBase64, getZipEntries, findFirstUsableZipEntry } from '../lib/zipBinary.js';
import { classifyRetrieveFailure, summarizeRetrieveFailures } from './retrieveDiagnostics.js';
import { beginFileViewerLoading, canRetrieveInSingleView, endFileViewerLoading, updateOrgSelectorsLockedState } from '../ui/viewerChrome.js';
import { getTotalDiffLines, buildAlignedDiff, applyDiffDecorations } from '../editor/diffUtils.js';
import { languageForFileName } from '../editor/monaco.js';
import { focusDiffAtIndex, renderEditor, renderSingleFile, replaceDiffEditorModels } from '../editor/editorRender.js';
import { prepareDiffForViewer } from '../lib/viewerLimits.js';
import { clearViewerChunkState, setViewerChunkFromPrepared } from '../ui/viewerChunkUi.js';
import { clearBundleCollapsedForKey, renderSavedItems, syncListActiveHighlight } from '../ui/listUi.js';
import { updateDocumentTitle, updateFileMeta } from '../ui/documentMeta.js';
import { syncCompareUrlFromState } from '../lib/compareDeepLink.js';
import { saveItemsToStorage } from '../core/persistence.js';
import { handleToolError } from '../../shared/reportToolError.js';
import { usageDescriptorFromItem } from '../../shared/usageLogEntry.js';
import { t } from '../../shared/i18n.js';
import { buildPackageDiffSummary } from '../../shared/packageDiffSummary.js';
import {
  beginCompareRetrieveSession,
  cancelCompareRetrieve,
  clearCompareRetrieveSession,
  isCompareRetrieveActive
} from './retrieveSessionUi.js';
import { guardToolAction } from '../ui/featureControlsUi.js';

const RETRIEVE_BG_CONFIG = {
  PermissionSet: { messageType: 'metadata:retrievePermissionSet', paramName: 'permSetName' },
  Profile: { messageType: 'metadata:retrieveProfile', paramName: 'profileName' },
  FlexiPage: { messageType: 'metadata:retrieveFlexiPage', paramName: 'flexiPageName' }
};

/**
 * @param {number} retrieveGeneration
 */
export async function retrieveMetadataWithZipFromOrg(orgId, item, sideLabel, retrieveGeneration, isContextCurrent = () => true) {
  const startedAt = Date.now();
  const isActive = () => isCompareRetrieveActive(retrieveGeneration) && isContextCurrent();
  const side = sideLabel === 'left' ? 'left' : 'right';
  const label = t(side === 'left' ? 'retrieve.sideLeft' : 'retrieve.sideRight');
  const result = (ok, reason, extra = {}) => ({ ok, reason, side, durationMs: Date.now() - startedAt, ...extra });
  const failure = (raw) => {
    const reason = classifyRetrieveFailure(raw);
    const message = reason === 'timeout' ? t('toast.retrieveTimeout', { side: label }) :
      t('retrieve.sideError', { side: label, error: String(raw || t('toast.retrieveFailed', { side: label })) });
    showToast(message, 'error');
    return result(false, reason);
  };
  try {
  if (!isActive()) return result(false, 'cancelled');

  if (item.type === 'PackageXml') {
    const entry = state.packageXmlLocalContent[item.key];
    if (!entry || entry.content == null) {
      showToast(t('toast.noPackageXml'), 'warn');
      return result(false, 'package_missing');
    }
    const res = await bg({
      type: 'metadata:retrievePackageXml',
      orgId,
      packageXml: entry.content,
      retrieveGeneration
    });
    if (!isActive() || res?.cancelled) return result(false, 'cancelled');
    if (!res || !res.ok || !res.zipBase64) {
      return failure(res?.error || res?.reason);
    }
    const bytes = decodeZipBase64(res.zipBase64);
    const allFiles = await readZipAllTextFiles(bytes);
    if (!isActive()) return result(false, 'cancelled');
    if (!allFiles.length) {
      showToast(t('toast.zipNoFiles', { side: label }), 'warn');
      return result(false, 'zip_no_files');
    }
    const meta = {
      lastModifiedByName: res.lastModifiedByName || '',
      lastModifiedByUsername: res.lastModifiedByUsername || '',
      lastModifiedDate: res.lastModifiedDate || ''
    };
    return result(true, '', { value: { allFiles, meta, fromPackageXmlRetrieve: true } });
  }

  const cfg = RETRIEVE_BG_CONFIG[item.type];
  if (!cfg) return result(false, 'unsupported_type');

  const payload = { type: cfg.messageType, orgId, retrieveGeneration };
  payload[cfg.paramName] = item.key;

  const res = await bg(payload);

  if (!isActive() || res?.cancelled) return result(false, 'cancelled');

  if (!res || !res.ok || !res.zipBase64) {
    return failure(res?.error || res?.reason);
  }

  const bytes = decodeZipBase64(res.zipBase64);

  const entries = getZipEntries(bytes);
  if (entries && !findFirstUsableZipEntry(entries)) {
    showToast(t('retrieve.metadataNotReturned', { side: label }), 'warn');
    return result(false, 'metadata_not_returned');
  }

  const extracted = await readZipFirstUsableFile(bytes);
  if (!isActive()) return result(false, 'cancelled');
  if (!extracted) {
    showToast(t('toast.zipNoUsable', { side: label }), 'warn');
    return result(false, 'zip_unreadable');
  }

  const meta = {
    lastModifiedByName: res.lastModifiedByName || '',
    lastModifiedByUsername: res.lastModifiedByUsername || '',
    lastModifiedDate: res.lastModifiedDate || ''
  };

  return result(true, '', { value: { ...extracted, meta } });
  } catch (error) {
    if (!isActive()) return result(false, 'cancelled');
    return failure(error?.message || error);
  }
}

export async function compareCurrentMetadataForLogi({ canProceed }) {
  const { leftOrgId, rightOrgId, selectedItem } = state;
  if (!selectedItem || !leftOrgId || !rightOrgId) return { ok: false, reason: 'SELECT_ORGS_AND_METADATA' };
  const { resolveRetrieveTargetItem } = await import('../ui/viewerChrome.js');
  const item = resolveRetrieveTargetItem(selectedItem);
  if (!item) return { ok: false, reason: 'METADATA_RETRIEVAL_UNAVAILABLE' };
  if (!await canProceed([leftOrgId, rightOrgId]) || state.selectedItem !== selectedItem ||
      state.leftOrgId !== leftOrgId || state.rightOrgId !== rightOrgId) return { ok: false, reason: 'CONTEXT_CHANGED' };
  const result = await retrieveAndLoadFromZip(item, { canProceed, expectedSelection: selectedItem });
  if (!result?.ok) return result || { ok: false, reason: 'COMPARISON_FAILED' };
  const { getComparatorLogiState } = await import('../editor/exportUnifiedDiff.js');
  return { ...result, ...getComparatorLogiState(state) };
}

export async function retrieveAndLoadFromZip(item, { canProceed, expectedSelection } = {}) {
  if (guardToolAction('compare_run') || guardToolAction('retrieve')) return;
  const { leftOrgId, rightOrgId, selectedItem, selectedArtifactType } = state;
  const singleView = canRetrieveInSingleView(item);
  if (!singleView && (!leftOrgId || !rightOrgId)) {
    showToast(t('toast.selectTwoOrgs'), 'warn');
    return;
  }
  const singleEditor = singleView ? state.editor : null;
  const singleModel = singleEditor?.getModel();
  if (singleView && (!singleModel || item !== selectedItem)) return;
  const isContextCurrent = () => state.leftOrgId === leftOrgId && state.rightOrgId === rightOrgId &&
    state.selectedItem === selectedItem && state.selectedArtifactType === selectedArtifactType &&
    (!singleView || (state.comparatorSingleView && state.editor === singleEditor && singleEditor.getModel() === singleModel));

  const retrieveGeneration = await beginCompareRetrieveSession();

  /** Un envío por pulsación: `usage:log` → service worker → `appendUsageLog` (POST al endpoint configurado). */
  async function logRetrieveOnce(extra = {}) {
    const entry = {
      kind: 'codeComparison',
      artifactType: item.type,
      descriptor: usageDescriptorFromItem(item),
      leftOrgId,
      rightOrgId,
      comparisonUrl: window.location.href,
      viaRetrieveZip: true,
      ...extra
    };
    await bg({ type: 'usage:log', entry });
  }

  try {
    if ((canProceed && (!await canProceed([leftOrgId, rightOrgId]) || state.selectedItem !== expectedSelection)) ||
        !isContextCurrent()) {
      return { ok: false, reason: 'CONTEXT_CHANGED' };
    }
    if (!isCompareRetrieveActive(retrieveGeneration)) return { ok: false, reason: 'cancelled' };
    showToastWithSpinner(t(singleView ? 'toast.fetchingMetadata' : 'toast.fetchingBoth'), {
      onCancel: () => {
        void cancelCompareRetrieve();
      }
    });

    const [leftResult, rightResult] = await Promise.all([
      retrieveMetadataWithZipFromOrg(leftOrgId, item, 'left', retrieveGeneration, isContextCurrent),
      rightOrgId ? retrieveMetadataWithZipFromOrg(rightOrgId, item, 'right', retrieveGeneration, isContextCurrent) : null
    ]);

    if (!isCompareRetrieveActive(retrieveGeneration)) {
      await logRetrieveOnce({ ok: false, reason: 'cancelled' });
      return;
    }

    dismissSpinnerToast();
    if (!isContextCurrent() || leftResult.reason === 'cancelled' || rightResult?.reason === 'cancelled') {
      await logRetrieveOnce({ ok: false, reason: 'cancelled' });
      return { ok: false, reason: 'cancelled' };
    }
    const failureDetails = summarizeRetrieveFailures(leftResult, rightResult);
    if (failureDetails) {
      await logRetrieveOnce({ ok: false, ...failureDetails });
      return { ok: false, reason: failureDetails.reason };
    }
    const leftExtracted = leftResult.value;
    if (singleView) {
      renderSingleFile({ ...leftExtracted, ...leftExtracted.meta }, item, leftOrgId, rightOrgId);
      showToast(t('toast.retrieveMetadataComplete'), 'info');
      await logRetrieveOnce({
        ok: true,
        leftRetrieveDurationMs: leftResult.durationMs,
        leftChars: leftExtracted.content.length
      });
      return { ok: true };
    }

    const rightExtracted = rightResult.value;

    if (!state.monaco || !state.diffEditor) {
      showToast(t('toast.openDiffFirst'), 'warn');
      await logRetrieveOnce({
        ok: false,
        reason: 'no_diff_editor',
        leftChars: 0,
        rightChars: 0
      });
      return;
    }

    beginFileViewerLoading();
    try {
    clearViewerChunkState();
    if (item.type === 'PackageXml' && leftExtracted.fromPackageXmlRetrieve && rightExtracted.fromPackageXmlRetrieve) {
      if (!isCompareRetrieveActive(retrieveGeneration)) return;

      const leftByPath = {};
      const rightByPath = {};
      for (const f of leftExtracted.allFiles || []) {
        const raw = String(f.path || '').replace(/\\/g, '/');
        if (raw.toLowerCase().endsWith('-meta.xml')) continue;
        const p = normalizeRetrieveZipPath(raw);
        if (!p) continue;
        leftByPath[p] = f.content ?? '';
      }
      for (const f of rightExtracted.allFiles || []) {
        const raw = String(f.path || '').replace(/\\/g, '/');
        if (raw.toLowerCase().endsWith('-meta.xml')) continue;
        const p = normalizeRetrieveZipPath(raw);
        if (!p) continue;
        rightByPath[p] = f.content ?? '';
      }
      const paths = [...new Set([...Object.keys(leftByPath), ...Object.keys(rightByPath)])].sort((a, b) =>
        a.localeCompare(b)
      );
      if (!paths.length) {
        showToast(t('toast.zipsNoComparable'), 'warn');
        await logRetrieveOnce({ ok: false, reason: 'no_files_in_zip' });
        return;
      }

      const diffLinesFn =
        typeof Diff !== 'undefined' && Diff && typeof Diff.diffLines === 'function'
          ? Diff.diffLines.bind(Diff)
          : null;
      const summary = buildPackageDiffSummary(leftByPath, rightByPath, paths, {
        diffLines: diffLinesFn,
        contextLines: 3,
        header: (p) => t('packageDiffSummary.fileHeader', { path: p })
      });

      state.packageRetrieveZipCache[item.key] = {
        leftByPath,
        rightByPath,
        paths,
        summaryLeft: summary.summaryLeft,
        summaryRight: summary.summaryRight,
        summaryChangedCount: summary.changedFileCount
      };
      state.savedItems = state.savedItems.filter(
        (s) =>
          !(
            (s.descriptor?.source === 'retrieveZipFile' ||
              s.descriptor?.source === 'retrieveZipSummary') &&
            s.descriptor?.parentKey === item.key
          )
      );
      if (summary.changedFileCount > 0) {
        state.savedItems.push({
          type: 'PackageXml',
          key: `${item.key}::__sfoc_summary__`,
          descriptor: { source: 'retrieveZipSummary', parentKey: item.key },
          fileName: t('packageDiffSummary.fileName')
        });
      }
      for (const p of paths) {
        state.savedItems.push({
          type: 'PackageXml',
          key: `${item.key}::${p}`,
          descriptor: { source: 'retrieveZipFile', parentKey: item.key, relativePath: p },
          fileName: p.includes('/') ? p.split('/').pop() : p
        });
      }
      const bundleKey = `PackageXmlRZ:${item.key}`;
      clearBundleCollapsedForKey(bundleKey);

      state.selectedItem = item;
      saveItemsToStorage();
      renderSavedItems(true);
      syncListActiveHighlight();
      updateDocumentTitle();
      updateOrgSelectorsLockedState();
      syncCompareUrlFromState(state, { method: 'push' });

      if (!isCompareRetrieveActive(retrieveGeneration)) return;
      await renderEditor();

      const pkgEntry = state.packageXmlLocalContent[item.key];
      const pkgChars = (pkgEntry?.content ?? '').length;
      await logRetrieveOnce({
        ok: true,
        leftRetrieveDurationMs: leftResult.durationMs,
        rightRetrieveDurationMs: rightResult.durationMs,
        retrieveMode: 'packageXml',
        zipFileCount: paths.length,
        leftChars: pkgChars,
        rightChars: pkgChars,
        diffBlocks: 0,
        diffLines: 0
      });
      showToast(t('toast.retrieveComplete', { count: paths.length }), 'info');
      return { ok: true, files: paths.length };
    }

    const leftRetrievedContent = leftExtracted.content || '';
    const rightRetrievedContent = rightExtracted.content || '';
    const targetFileName = rightExtracted.fileName;
    const rightFileName = targetFileName || (item.fileName || `${item.key}.permissionset`);

    const prepared = await prepareDiffForViewer(leftRetrievedContent, rightRetrievedContent, { buildAlignedDiff });
    if (!isCompareRetrieveActive(retrieveGeneration) || !isContextCurrent()) return;
    if (prepared.userMessage) {
      showToast(prepared.userMessage, prepared.skippedHeavyDiff ? 'warn' : 'info');
    }
    setViewerChunkFromPrepared(prepared, rightFileName, rightFileName);
    state.lastLeftContent = prepared.leftText;
    state.lastRightContent = prepared.rightText;
    state.renderedComparison = { item, leftOrgId, rightOrgId, checkedAt: Date.now() };
    const original = state.monaco.editor.createModel(prepared.leftText, languageForFileName(rightFileName));
    const modified = state.monaco.editor.createModel(prepared.rightText, languageForFileName(rightFileName));
    replaceDiffEditorModels(original, modified);

    const diffStatus = document.getElementById('diffStatus');
    try {
      const changes = prepared.changes || [];
      state.diffChanges = changes;
      if (!changes.length) {
        state.currentDiffIndex = -1;
        if (diffStatus) {
          if (prepared.skippedHeavyDiff) {
            diffStatus.textContent = t('diff.tooLargeForDiff');
          } else if (prepared.userMessage) {
            diffStatus.textContent = t('diff.truncatedNoNav');
          } else {
            diffStatus.textContent = t('diff.noDifferences');
          }
        }
        applyDiffDecorations([]);
      } else {
        if (state.currentDiffIndex < 0 || state.currentDiffIndex >= changes.length) {
          state.currentDiffIndex = 0;
        }
        applyDiffDecorations(changes);
        if (typeof state.updateDiffNavButtons === 'function') {
          state.updateDiffNavButtons();
        }
        focusDiffAtIndex(state.currentDiffIndex);
      }
    } catch {
      state.diffChanges = [];
      state.currentDiffIndex = -1;
      if (diffStatus) diffStatus.textContent = t('diff.noDifferences');
      applyDiffDecorations([]);
      if (typeof state.updateDiffNavButtons === 'function') {
        state.updateDiffNavButtons();
      }
    }

    updateFileMeta(leftExtracted.meta || {}, rightExtracted.meta || {}, true);

    const changes = Array.isArray(prepared.changes) ? prepared.changes : [];
    await logRetrieveOnce({
      ok: true,
      leftRetrieveDurationMs: leftResult.durationMs,
      rightRetrieveDurationMs: rightResult.durationMs,
      leftChars: leftRetrievedContent.length,
      rightChars: rightRetrievedContent.length,
      diffBlocks: changes.length,
      diffLines: getTotalDiffLines(changes)
    });

    showToast(t('toast.retrieveComparing'), 'info');
    return { ok: true, changes: changes.length };
    } finally {
      endFileViewerLoading();
    }
  } catch (e) {
    void handleToolError(e, { artifact_type: 'Retrieve', phase: 'retrieve' });
    if (isCompareRetrieveActive(retrieveGeneration)) {
      dismissSpinnerToast();
      await logRetrieveOnce({ ok: false, error: String(e || '') });
      showToast(t('toast.retrieveError'), 'error');
    }
  } finally {
    clearCompareRetrieveSession(retrieveGeneration);
  }
}

/** Cancela el retrieve de comparación en curso (p. ej. desde otro módulo). */
export function cancelActiveCompareRetrieve() {
  return cancelCompareRetrieve();
}
