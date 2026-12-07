import { escapeHtml } from '../../../shared/htmlEscape.js';
import { formatLogSize, formatMs } from '../../../shared/apexLogParser.js';

/**
 * El campo Status de un ApexLog es "Success" o el mensaje de la excepción completa. Para elegir un
 * log basta saber si salió bien; el mensaje entero queda en el tooltip.
 * @param {string} status
 */
export function candidateOutcome(status) {
  const raw = String(status || '').trim();
  if (!raw) return { ok: null, label: '', detail: '' };
  return { ok: /^(success|correcto|ok)$/i.test(raw), detail: raw };
}

/**
 * "hace 5 min", "hace 3 h", "hace 2 d". Sin librerías: Intl.RelativeTimeFormat lo resuelve por idioma.
 * @param {string} iso
 * @param {number} [nowMs]
 * @param {string} [lang]
 */
export function relativeAge(iso, nowMs = Date.now(), lang = 'es') {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return '';
  const diffSec = Math.round((then - nowMs) / 1000);
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  const abs = Math.abs(diffSec);
  if (abs < 60) return rtf.format(diffSec, 'second');
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
  return rtf.format(Math.round(diffSec / 86400), 'day');
}

function card(item, t) {
  const meta = item.meta || {};
  const outcome = candidateOutcome(meta.result);
  const name = meta.name || item.title || t('apexLogViewer.compare.unknownEntry');
  const method = meta.method && meta.method !== 'N/A' ? meta.method : '';
  const age = meta.date ? relativeAge(meta.date, Date.now(), document.documentElement.lang || 'es') : '';
  const absolute = meta.date ? new Date(meta.date).toLocaleString() : '';
  const pill = outcome.ok === null ? '' : `<span class="apex-log-status-pill apex-log-status-pill--${outcome.ok ? 'pass' : 'fail'}" title="${escapeHtml(outcome.detail)}">${outcome.ok ? '✓' : '✕'} ${escapeHtml(t(outcome.ok ? 'apexLogViewer.compare.result.success' : 'apexLogViewer.compare.result.failed'))}</span>`;
  return `<button type="button" class="apex-log-compare-candidate" data-compare-log="${escapeHtml(item.id)}" title="${escapeHtml(outcome.ok === false ? outcome.detail : name)}">
    <span class="apex-log-compare-candidate__main">
      <span class="apex-log-compare-candidate__title">${escapeHtml(method ? `${name} · ${method}` : name)}</span>
      <span class="apex-log-compare-candidate__details">${escapeHtml(meta.user || '—')}${age ? ` · <time datetime="${escapeHtml(meta.date)}" title="${escapeHtml(absolute)}">${escapeHtml(age)}</time>` : ''}</span>
    </span>
    <span class="apex-log-compare-candidate__side">
      ${pill}
      <span class="apex-log-compare-candidate__numbers">${formatMs(Number(meta.durationMs) || 0)} · ${formatLogSize(Number(meta.sizeBytes) || 0)}</span>
    </span>
  </button>`;
}

function candidateMatchesEntry(item, expectedEntry) {
  if (!expectedEntry?.key) return true;
  const name = String(item?.meta?.name || '').trim()
    .replace(/\([^)]*\)$/, '')
    .split('.')[0]
    .trim()
    .toLowerCase();
  // Un candidato sin punto de entrada confirmado no se ofrece: evita cargar otra clase.
  return Boolean(name) && name === String(expectedEntry.key).toLowerCase();
}

function showIncompatibleLogModal(t, expectedEntry, actualEntry) {
  const dialog = document.createElement('dialog');
  dialog.className = 'apex-log-compare-incompatible-dialog';
  const expected = [expectedEntry?.type, expectedEntry?.name, expectedEntry?.method !== 'N/A' ? expectedEntry?.method : ''].filter(Boolean).join(' · ');
  const actual = [actualEntry?.type, actualEntry?.name, actualEntry?.method !== 'N/A' ? actualEntry?.method : ''].filter(Boolean).join(' · ');
  dialog.innerHTML = `<form method="dialog" class="apex-log-compare-incompatible-dialog__body"><header><span class="apex-log-compare-incompatible-dialog__icon" aria-hidden="true">!</span><div><h2>${escapeHtml(t('apexLogViewer.compare.incompatibleTitle'))}</h2><p>${escapeHtml(t('apexLogViewer.compare.incompatibleHelp'))}</p></div></header><dl><div><dt>${escapeHtml(t('apexLogViewer.compare.currentRoute'))}</dt><dd>${escapeHtml(expected || '—')}</dd></div><div><dt>${escapeHtml(t('apexLogViewer.compare.selectedRoute'))}</dt><dd>${escapeHtml(actual || '—')}</dd></div></dl><footer><button type="submit" class="apex-log-viewer-download">${escapeHtml(t('apexLogViewer.compare.accept'))}</button></footer></form>`;
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove());
  dialog.showModal();
}

/** Modal equivalente a la carga local de Debug Logs, con selector de org para logs remotos. */
export function openComparisonSelector({ t, loadCandidates, onPick, orgs = [], initialOrgId = '', comparisonEntry = null }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'apex-log-compare-dialog';
  const orgLabel = (org) => String(org?.label || org?.displayName || org?.instanceUrl || org?.id || '');
  const selectedOrg = orgs.find((org) => org.id === initialOrgId) || orgs[0] || null;
  const options = orgs.map((org) => `<option value="${escapeHtml(org.id)}" ${org.id === selectedOrg?.id ? 'selected' : ''}>${escapeHtml(orgLabel(org))}</option>`).join('');
  const pickerRows = orgs.map((org) => `<button type="button" role="option" aria-selected="${org.id === selectedOrg?.id}" class="apex-log-compare-org-row${org.id === selectedOrg?.id ? ' is-selected' : ''}${org.authStatus === 'active' ? ' is-connected' : ' is-disconnected'}" data-org-choice="${escapeHtml(org.id)}"><span>${escapeHtml(orgLabel(org))}</span></button>`).join('');
  dialog.innerHTML = `<form method="dialog" class="apex-log-compare-dialog__body">
    <header class="apex-log-compare-dialog__header"><div><h2>${escapeHtml(t('apexLogViewer.compare.title'))}</h2><p>${escapeHtml(t('apexLogViewer.compare.help'))}</p></div><button class="apex-log-compare-dialog__icon" value="cancel" aria-label="${escapeHtml(t('apexLogViewer.compare.cancel'))}">×</button></header>
    <section class="apex-log-compare-upload">
      <input data-file type="file" accept=".log,text/plain" hidden>
      <button type="button" class="apex-log-compare-dropzone" data-local>
        <strong>${escapeHtml(t('apexLogViewer.compare.localTitle'))}</strong><span>${escapeHtml(t('apexLogViewer.compare.localHint'))}</span>
      </button>
    </section>
    <div class="apex-log-compare-divider"><span>${escapeHtml(t('apexLogViewer.compare.orRemote'))}</span></div>
    <section class="apex-log-compare-remote">
      <label for="apexLogCompareOrg">${escapeHtml(t('apexLogViewer.compare.orgLabel'))}</label>
      <div class="apex-log-compare-org-picker" data-org-picker>
        <button type="button" class="apex-log-compare-org-trigger${selectedOrg?.authStatus === 'active' ? ' is-connected' : ''}" data-org-trigger aria-haspopup="listbox" aria-expanded="false"><span data-org-label>${escapeHtml(orgLabel(selectedOrg) || t('apexLogViewer.compare.noOrgs'))}</span><span class="apex-log-compare-org-info" aria-hidden="true">i</span></button>
        <div class="apex-log-compare-org-popup" data-org-popup role="listbox" hidden>${pickerRows || `<span class="apex-log-compare-empty">${escapeHtml(t('apexLogViewer.compare.noOrgs'))}</span>`}</div>
        <select id="apexLogCompareOrg" data-org hidden>${options || `<option value="">${escapeHtml(t('apexLogViewer.compare.noOrgs'))}</option>`}</select>
      </div>
      <div class="apex-log-compare-candidates" aria-live="polite" data-candidates></div>
    </section>
  </form>`;
  document.body.append(dialog);
  dialog.showModal();
  const list = dialog.querySelector('[data-candidates]');
  const orgSelect = dialog.querySelector('[data-org]');
  const orgPicker = dialog.querySelector('[data-org-picker]');
  const orgTrigger = dialog.querySelector('[data-org-trigger]');
  const orgPopup = dialog.querySelector('[data-org-popup]');
  const close = () => {
    if (dialog.open) dialog.close();
    // El selector puede tener una carga remota pendiente. Retirarlo evita que
    // una actualización asíncrona vuelva a dejar el modal visible tras aceptar Log B.
    queueMicrotask(() => { if (dialog.isConnected) dialog.remove(); });
  };
  dialog.addEventListener('close', () => dialog.remove());
  let items = [];
  let cursor = '';
  let hasMore = false;
  let scannedTotal = 0;
  let searchToken = 0;
  const showMessage = (key) => { list.innerHTML = `<p class="apex-log-compare-empty">${escapeHtml(t(key))}</p>`; };
  const showProgress = () => {
    list.innerHTML = `<span class="apex-log-compare-spinner" aria-label="${escapeHtml(t('apexLogViewer.compare.loading'))}"></span>
      <p class="apex-log-compare-empty">${escapeHtml(t('apexLogViewer.compare.scanning', { count: scannedTotal }))}</p>`;
  };
  const pick = async (item, button) => {
    try {
      if (button) { button.disabled = true; button.setAttribute('aria-busy', 'true'); }
      const outcome = await onPick(item);
      if (outcome?.accepted === true || outcome === true) {
        close();
        return;
      }
      else if (outcome?.reason === 'differentClass') {
        if (outcome?.source === 'local') showIncompatibleLogModal(t, outcome.expectedEntry || comparisonEntry, outcome.actualEntry);
        else showMessage('apexLogViewer.compare.differentClass');
      }
      else if (outcome?.reason === 'notReady') showMessage('apexLogViewer.compare.notReady');
    } catch { showMessage('apexLogViewer.compare.loadError'); }
    finally { if (button) { button.disabled = false; button.removeAttribute('aria-busy'); } }
  };
  // Muestra los candidatos ya encontrados y el botón de seguir buscando si quedan logs por revisar.
  const renderList = () => {
    const cards = items.map((item) => card(item, t)).join('');
    const more = hasMore
      ? `<button type="button" class="apex-log-viewer-download apex-log-compare-load-more" data-load-more>${escapeHtml(t('apexLogViewer.compare.loadMore'))}</button>`
      : '';
    const summary = `<p class="apex-log-compare-empty">${escapeHtml(t('apexLogViewer.compare.scannedSummary', { count: scannedTotal }))}</p>`;
    if (!items.length) {
      list.innerHTML = `<p class="apex-log-compare-empty">${escapeHtml(t('apexLogViewer.compare.emptyCompatible'))}</p>${summary}${more}`;
    } else {
      list.innerHTML = `${cards}${summary}${more}`;
    }
    list.querySelectorAll('[data-compare-log]').forEach((button) => button.addEventListener('click', () => {
      const item = items.find((candidate) => candidate.id === button.dataset.compareLog);
      if (item) void pick(item, button);
    }));
    list.querySelector('[data-load-more]')?.addEventListener('click', () => void searchPages({ continueSearch: true }));
  };

  // Pide páginas del servidor hasta encontrar al menos un candidato compatible o agotar la ventana.
  // `continueSearch` añade a los resultados ya mostrados en lugar de empezar de cero.
  const searchPages = async ({ continueSearch = false } = {}) => {
    const token = ++searchToken;
    const orgId = orgSelect?.value || '';
    if (!orgId) { showMessage('apexLogViewer.compare.noOrgs'); return; }
    if (!continueSearch) { items = []; cursor = ''; scannedTotal = 0; hasMore = false; }
    showProgress();
    try {
      let foundAny = items.length > 0;
      let first = true;
      const startCount = items.length;
      do {
        const response = await loadCandidates({ orgId, cursor });
        if (token !== searchToken || !dialog.isConnected) return; // cambio de org o diálogo cerrado
        scannedTotal += response.scanned || 0;
        // El servidor ya filtra por clase; se revalida aquí para no ofrecer nunca un log de otra clase.
        const seen = new Set(items.map((item) => item.id));
        items = items.concat((response.items || []).filter((item) => !seen.has(item.id) && candidateMatchesEntry(item, comparisonEntry)));
        cursor = response.nextCursor || '';
        hasMore = Boolean(response.hasMore);
        // "Load more" debe aportar algo nuevo; la búsqueda inicial, al menos un candidato.
        foundAny = items.length > startCount;
        if (!foundAny && hasMore) showProgress();
        first = false;
        // Sigue hasta encontrar un compatible o agotar la ventana de 14 días. El progreso se muestra en pantalla
        // y el diálogo se puede cerrar en cualquier momento (la búsqueda se detiene).
      } while (!foundAny && hasMore);
      if (first) return;
      renderList();
    } catch { if (token === searchToken) showMessage('apexLogViewer.compare.loadError'); }
  };
  const closeOrgPicker = () => {
    if (!orgPopup) return;
    orgPopup.hidden = true;
    orgTrigger?.setAttribute('aria-expanded', 'false');
  };
  orgTrigger?.addEventListener('click', () => {
    if (!orgPopup) return;
    orgPopup.hidden = !orgPopup.hidden;
    orgTrigger.setAttribute('aria-expanded', String(!orgPopup.hidden));
  });
  orgPicker?.querySelectorAll('[data-org-choice]').forEach((choice) => choice.addEventListener('click', () => {
    const id = choice.dataset.orgChoice || '';
    const org = orgs.find((item) => item.id === id);
    if (!org || !orgSelect) return;
    orgSelect.value = id;
    const label = orgPicker.querySelector('[data-org-label]');
    if (label) label.textContent = orgLabel(org);
    orgTrigger?.classList.toggle('is-connected', org.authStatus === 'active');
    orgPicker.querySelectorAll('[data-org-choice]').forEach((row) => {
      const selected = row.dataset.orgChoice === id;
      row.classList.toggle('is-selected', selected);
      row.setAttribute('aria-selected', String(selected));
    });
    closeOrgPicker();
    orgSelect.dispatchEvent(new Event('change'));
  }));
  dialog.addEventListener('click', (event) => { if (event.target === dialog) closeOrgPicker(); });
  orgSelect?.addEventListener('change', () => void searchPages());
  dialog.querySelector('[data-local]')?.addEventListener('click', () => dialog.querySelector('[data-file]')?.click());
  dialog.querySelector('[data-local]')?.addEventListener('dragover', (event) => { event.preventDefault(); event.currentTarget.classList.add('is-dragover'); });
  dialog.querySelector('[data-local]')?.addEventListener('dragleave', (event) => event.currentTarget.classList.remove('is-dragover'));
  dialog.querySelector('[data-local]')?.addEventListener('drop', async (event) => {
    event.preventDefault(); event.currentTarget.classList.remove('is-dragover'); const file = event.dataTransfer?.files?.[0];
    if (file) await handleFile(file);
  });
  const handleFile = async (file) => {
    if (!/\.log$/i.test(file.name)) { list.innerHTML = `<p class="apex-log-compare-empty">${escapeHtml(t('apexLogViewer.compare.invalidFile'))}</p>`; return; }
    await pick({ id: `local:${file.name}`, environment: t('apexLogViewer.compare.localEnvironment'), title: file.name, content: await file.text(), meta: { sizeBytes: file.size } });
  };
  dialog.querySelector('[data-file]')?.addEventListener('change', (event) => { const file = event.target.files?.[0]; if (file) void handleFile(file); });
  void searchPages();
}
