import { state } from '../core/state.js';
import { bg } from '../core/bridge.js';
import { getCurrentLang } from '../../shared/i18n.js';
import { buildFlowModel } from '../flowAnalyzer/model.js';
import { matchFlow, defaultVersions } from '../flowAnalyzer/selection.js';
import { mountFlowReview } from '../flowAnalyzer/review.js';
import { updateOrgDropdownLayout } from './orgs.js';
import { applyArtifactTypeUi } from './artifactTypeUi.js';
import { createIcon } from '../workbench/iconRegistry.js';
import { handleToolError } from '../../shared/reportToolError.js';

const copy = {
  es: { title:'Flow Analyzer', intro:'Revisa el comportamiento y los hallazgos de una o dos versiones.', mode:'Revisión', single:'Una versión', same:'Dos versiones en la misma org', cross:'Entre entornos', search:'Buscar por etiqueta o nombre API', flow:'Flow', choose:'Selecciona un flow', source:'Origen', target:'Destino', version:'Versión', view:'Visor', visual:'Visual', text:'Texto', elements:'Elementos y recursos', changes:'Cambios funcionales', findings:'Análisis', empty:'Selecciona un flow para comenzar.', noChanges:'No hay cambios funcionales detectados.', noFindings:'No se han detectado hallazgos con las reglas disponibles.', loading:'Cargando…', selectOrg:'Selecciona el entorno de origen.', selectRight:'Selecciona también el entorno de destino.', absent:'El flow no existe en el entorno de destino.', NO_SID:'La sesión ha caducado o no está disponible. Vuelve a conectar el entorno.', FORBIDDEN:'Acceso denegado a los metadatos de Flow.', PROTECTED:'Los metadatos de esta versión están protegidos.', NOT_FOUND:'La versión seleccionada ya no existe.', REQUEST_FAILED:'No se ha podido leer el flow. Comprueba los permisos y la conexión.', ORG_MISSING:'No se encuentra el entorno.', fallback:'Sin versión activa: se ha seleccionado la última.', noVersions:'No hay versiones disponibles.', added:'Añadido', removed:'Eliminado', modified:'Modificado', route:'Ruta modificada', new:'Nuevo', resolved:'Resuelto', present:'En ambas', recordInLoop:'Lectura o escritura dentro de un bucle', missingTarget:'Conector con destino inexistente', unreachable:'Elemento inalcanzable', missingFault:'Operación sin ruta de error', partial:'Interpretación parcial', partialWarning:'Algunos tipos de elementos no se interpretan completamente:', details:'Detalles', zoomIn:'Acercar', zoomOut:'Alejar', filter:'Buscar elemento o recurso', noResults:'Sin resultados', json:'Ver en texto', connections:'Conexiones', evidence:'Evidencia', original:'Origen', modifiedSide:'Destino' },
  en: { title:'Flow Analyzer', intro:'Review behavior and findings in one or two versions.', mode:'Review', single:'One version', same:'Two versions in one org', cross:'Across environments', search:'Search by label or API name', flow:'Flow', choose:'Select a flow', source:'Source', target:'Target', version:'Version', view:'View', visual:'Visual', text:'Text', elements:'Elements and resources', changes:'Functional changes', findings:'Analysis', empty:'Select a flow to begin.', noChanges:'No functional changes detected.', noFindings:'No findings detected by the available rules.', loading:'Loading…', selectOrg:'Select the source environment.', selectRight:'Select the target environment as well.', absent:'The flow does not exist in the target environment.', NO_SID:'The session has expired or is unavailable. Reconnect the environment.', FORBIDDEN:'Access to Flow metadata was denied.', PROTECTED:'This version’s metadata is protected.', NOT_FOUND:'The selected version no longer exists.', REQUEST_FAILED:'The flow could not be read. Check permissions and connection.', ORG_MISSING:'The environment could not be found.', fallback:'No active version: the latest version was selected.', noVersions:'No versions available.', added:'Added', removed:'Removed', modified:'Modified', route:'Route changed', new:'New', resolved:'Resolved', present:'In both', recordInLoop:'Record read or write inside a loop', missingTarget:'Connector with missing destination', unreachable:'Unreachable element', missingFault:'Operation without a fault path', partial:'Partial interpretation', partialWarning:'Some element types are only partially interpreted:', details:'Details', zoomIn:'Zoom in', zoomOut:'Zoom out', filter:'Search elements or resources', noResults:'No results', json:'View in text', connections:'Connections', evidence:'Evidence', original:'Source', modifiedSide:'Target' }
};
const tr = key => (copy[getCurrentLang() === 'en' ? 'en' : 'es'][key] || key);
const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const node = document.createElement(tag); if (text != null) node.textContent = text; if (cls) node.className = cls; return node; };
const fa = {
  mode: 'single', view: 'visual', generation: 0, catalogs: [],
  versions: [[], []], selection: '', review: null, orgKey: ''
};
function button(text, fn, cls) { const b = el('button', text, cls); b.type = 'button'; b.addEventListener('click', fn); return b; }
function option(value, label) { const o = el('option', label); o.value = value; return o; }
function status(message) { const node = $('faStatus'); if (node) node.textContent = message || ''; }
const readReasons = new Set(['ORG_MISSING', 'NO_SID', 'FORBIDDEN', 'PROTECTED', 'NOT_FOUND', 'REQUEST_FAILED', 'INVALID_REQUEST']);
async function read(orgId, kind, id) {
  const result = await bg({ type:'flowAnalyzer:read', orgId, kind, id });
  if (!result?.ok) {
    const reason = readReasons.has(result?.reason) ? result.reason : 'REQUEST_FAILED';
    const error = new Error(reason);
    error.flowReadFailure = true;
    throw error;
  }
  return result;
}
function logAnalysis(success, reason = '') {
  const [left, right] = currentOrgs();
  void bg({ type: 'usage:log', entry: {
    kind: 'codeComparison', action: 'flowAnalyzerAnalyze', artifactType: 'FlowAnalyzer',
    phase: fa.mode === 'single' ? 'analyze' : 'compare',
    descriptor: { section: fa.mode }, leftOrgId: left || '',
    rightOrgId: fa.mode === 'cross' ? (right || '') : '',
    comparisonUrl: typeof window !== 'undefined' ? window.location.href : '',
    success, ...(reason ? { reason } : {})
  } }).catch(() => {});
}
function reportFailure(error, phase) {
  const reason = error?.flowReadFailure ? error.message : 'UNEXPECTED_ERROR';
  // Avoid sending Flow metadata or arbitrary Salesforce responses in error messages.
  const safeError = new Error(reason);
  void handleToolError(safeError, {
    artifact_type: 'FlowAnalyzer', phase,
    ...(error?.flowReadFailure ? { reason, ok: false } : {})
  }).catch(() => {});
  return reason;
}
function clearContent() {
  fa.review?.destroy();
  fa.review = null;
  $('faResults')?.replaceChildren();
}
function setView(view) {
  fa.view = view;
  setVisibility();
  fa.review?.show(view);
}
function currentOrgs() { return [state.leftOrgId, fa.mode === 'cross' ? state.rightOrgId : state.leftOrgId]; }
function versionLabel(v) { return `v${v.VersionNumber} · ${v.Status || '—'}`; }
function setOptions(id, versions, selected) { const select = $(id); select.replaceChildren(); if (!versions.length) select.append(option('', tr('noVersions'))); for (const v of versions) select.append(option(v.Id, versionLabel(v))); select.value = selected?.Id || ''; }
function setVisibility() {
  $('faModeWrap').hidden = fa.mode === 'cross';
  $('faRightVersionWrap').hidden = fa.mode === 'single';
  document.body.classList.toggle('artifact-flow-analyzer-cross', fa.mode === 'cross');
  if (state.selectedArtifactType === 'FlowAnalyzer') updateOrgDropdownLayout();
  $('faViewVisual').setAttribute('aria-pressed', String(fa.view === 'visual'));
  $('faViewText').setAttribute('aria-pressed', String(fa.view === 'text'));
}
function renderCatalog() {
  const select = $('faFlow'), search = $('faSearch').value.toLocaleLowerCase();
  const previous = fa.selection;
  select.replaceChildren(option('', tr('choose')));
  for (const definition of fa.catalogs[0] || []) {
    const label = `${definition.MasterLabel || definition.DeveloperName} · ${definition.NamespacePrefix ? `${definition.NamespacePrefix}__` : ''}${definition.DeveloperName}`;
    if (definition.Id === previous || label.toLocaleLowerCase().includes(search)) select.append(option(definition.Id, label));
  }
  select.value = previous;
  if (!select.value) select.value = '';
}
async function reloadCatalog({ keepSelection = false } = {}) {
  const token = ++fa.generation;
  fa.orgKey = currentOrgs().join('|');
  if (!keepSelection) fa.selection = '';
  fa.catalogs = []; fa.versions = [[], []]; clearContent(); renderCatalog(); setOptions('faLeftVersion', [], null); setOptions('faRightVersion', [], null);
  $('faFallback').textContent = '';
  const [left, right] = currentOrgs();
  if (!left) { status(tr('selectOrg')); return; }
  status(tr('loading'));
  try {
    const catalogs = await Promise.all([read(left, 'catalog'), fa.mode === 'cross' && right && right !== left ? read(right, 'catalog') : Promise.resolve(null)]);
    if (token !== fa.generation) return;
    fa.catalogs = [catalogs[0].records, catalogs[1]?.records || catalogs[0].records];
    renderCatalog();
    if (fa.mode === 'cross' && !right) status(tr('selectRight'));
    else if ($('faFlow').value) await selectFlow();
    else status(fa.catalogs[0].length ? tr('empty') : tr('noResults'));
  } catch (error) { if (token === fa.generation) { reportFailure(error, 'catalog'); status(tr(error?.flowReadFailure ? error.message : 'REQUEST_FAILED')); } }
}
async function selectFlow() {
  const token = ++fa.generation;
  fa.selection = $('faFlow').value; clearContent(); fa.versions = [[], []];
  setOptions('faLeftVersion', [], null); setOptions('faRightVersion', [], null);
  if (!fa.selection) { status(tr('empty')); return; }
  const [left, right] = currentOrgs();
  if (fa.mode === 'cross' && !right) { status(tr('selectRight')); return; }
  const leftDef = fa.catalogs[0].find(x => x.Id === fa.selection);
  const rightDef = fa.mode === 'cross' ? matchFlow(leftDef, fa.catalogs[1]) : leftDef;
  $('faFallback').textContent = '';
  if (fa.mode === 'cross' && !rightDef) { status(tr('absent')); return; }
  status(tr('loading'));
  try {
    const results = await Promise.all([read(left, 'versions', leftDef.Id), fa.mode === 'cross' && right !== left ? read(right, 'versions', rightDef.Id) : Promise.resolve(null)]);
    if (token !== fa.generation) return;
    fa.versions = [results[0].records, results[1]?.records || results[0].records];
    const same = fa.mode === 'same' || (fa.mode === 'cross' && left === right);
    const defaults = defaultVersions(leftDef, fa.versions[0], same);
    const other = fa.mode === 'single' ? null : same ? defaults.right : defaultVersions(rightDef, fa.versions[1]).left;
    setOptions('faLeftVersion', fa.versions[0], defaults.left); setOptions('faRightVersion', fa.versions[1], other);
    const fallback = !same && (defaults.fallback || (fa.mode === 'cross' && defaultVersions(rightDef, fa.versions[1]).fallback));
    $('faFallback').textContent = fallback ? tr('fallback') : '';
    if (!defaults.left || (fa.mode !== 'single' && !other)) { status(tr('noVersions')); return; }
    await loadVersions();
  } catch (error) { if (token === fa.generation) { reportFailure(error, 'versions'); status(tr(error?.flowReadFailure ? error.message : 'REQUEST_FAILED')); } }
}
async function loadVersions() {
  const token = ++fa.generation; clearContent();
  const [left, right] = currentOrgs(), leftId = $('faLeftVersion').value, rightId = $('faRightVersion').value;
  if (!leftId || (fa.mode !== 'single' && !rightId)) return;
  status(tr('loading'));
  try {
    const data = await Promise.all([read(left, 'metadata', leftId), fa.mode !== 'single' ? read(right, 'metadata', rightId) : Promise.resolve(null)]);
    if (token !== fa.generation) return;
    const models = data.map(side => side ? buildFlowModel(side.metadata) : null);
    fa.review = mountFlowReview($('faResults'), models, { tr, view: fa.view, onViewChange: setView });
    status('');
    logAnalysis(true);
  } catch (error) { if (token === fa.generation) { const reason = reportFailure(error, 'analyze'); logAnalysis(false, reason); status(tr(error?.flowReadFailure ? error.message : 'REQUEST_FAILED')); } }
}
export function setupFlowAnalyzerPanel() {
  const root = $('flowAnalyzerPanel'); if (!root || root.dataset.ready) return; root.dataset.ready = '1';
  root.innerHTML = `
    <div class="fa-shell flow-analyzer-panel-inner">
      <header><h2 id="faTitle"></h2><p id="faIntro"></p></header>
      <div class="fa-setup">
        <div class="fa-controls">
          <label id="faModeWrap"><span id="faModeLabel"></span><select id="faMode"></select></label>
          <label class="fa-search"><span id="faSearchLabel"></span><input id="faSearch" type="search" autocomplete="off"></label>
          <label class="fa-flow"><span id="faFlowLabel"></span><select id="faFlow"></select></label>
          <label><span id="faLeftVersionLabel"></span><select id="faLeftVersion"></select></label>
          <label id="faRightVersionWrap"><span id="faRightVersionLabel"></span><select id="faRightVersion"></select></label>
        </div>
        <div class="fa-view-switch">
          <span id="faViewLabel"></span><button type="button" id="faViewVisual"></button><button type="button" id="faViewText"></button>
        </div>
      </div>
      <p id="faFallback" class="fa-warning"></p>
      <p id="faStatus" role="status" aria-live="polite"></p>
      <div id="faResults"></div>
    </div>`;
  $('faTitle').textContent = tr('title'); $('faIntro').textContent = tr('intro'); $('faModeLabel').textContent = tr('mode'); $('faSearchLabel').textContent = tr('search'); $('faFlowLabel').textContent = tr('flow'); $('faLeftVersionLabel').textContent = `${tr('source')} · ${tr('version')}`; $('faRightVersionLabel').textContent = `${tr('target')} · ${tr('version')}`; $('faViewLabel').textContent = tr('view'); $('faViewVisual').textContent = tr('visual'); $('faViewText').textContent = tr('text');
  const retry = button(getCurrentLang() === 'en' ? 'Reload' : 'Recargar', () => { if (fa.selection) void selectFlow(); else void reloadCatalog(); }, 'fa-button fa-reload');
  $('faViewVisual').prepend(createIcon('hierarchy-3', { size: 16 }));
  $('faViewText').prepend(createIcon('code', { size: 16 }));
  retry.prepend(createIcon('refresh', { size: 16 }));
  $('faViewText').after(retry);
  const versionMode = $('faMode');
  const compareOrgs = $('flowAnalyzerCompareToggle');
  for (const key of ['single', 'same']) versionMode.append(option(key, tr(key)));
  const updateMode = () => {
    const mode = compareOrgs.checked ? 'cross' : versionMode.value;
    if (mode === fa.mode) return;
    fa.mode = mode;
    setVisibility();
    applyArtifactTypeUi();
    void reloadCatalog({ keepSelection: true });
  };
  versionMode.addEventListener('change', updateMode);
  compareOrgs.addEventListener('change', updateMode);
  $('faSearch').addEventListener('input', renderCatalog);
  $('faFlow').addEventListener('change', () => void selectFlow());
  for (const id of ['faLeftVersion', 'faRightVersion']) $(id).addEventListener('change', () => { $('faFallback').textContent = ''; void loadVersions(); });
  for (const [id, view] of [['faViewVisual','visual'], ['faViewText','text']]) {
    $(id).addEventListener('click', () => setView(view));
  }
  for (const id of ['leftOrg', 'rightOrg']) $(id)?.addEventListener('change', () => queueMicrotask(() => refreshFlowAnalyzerPanel()));
  $('swapOrgsBtn')?.addEventListener('click', () => setTimeout(() => refreshFlowAnalyzerPanel(), 0));
  setVisibility(); renderCatalog(); setOptions('faLeftVersion', [], null); setOptions('faRightVersion', [], null); status(tr('empty'));
}
export function refreshFlowAnalyzerPanel() {
  if (state.selectedArtifactType !== 'FlowAnalyzer') return;
  setupFlowAnalyzerPanel();
  const key = currentOrgs().join('|');
  if (key !== fa.orgKey) {
    void reloadCatalog({ keepSelection: fa.orgKey.split('|')[0] === state.leftOrgId });
  }
}

export function getFlowAnalyzerLogiContext() {
  return {
    available: Boolean(fa.review),
    mode: fa.mode,
    view: fa.view,
    ...(fa.review?.summarize() || {})
  };
}

export function getFlowAnalyzerLogiFlowName() {
  return fa.catalogs[0].find((item) => item.Id === fa.selection)?.DeveloperName || '';
}

export function getFlowAnalyzerLogiScope() {
  return fa.mode === 'cross' ? currentOrgs().filter(Boolean) : [state.leftOrgId].filter(Boolean);
}
