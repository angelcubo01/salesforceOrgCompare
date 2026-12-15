import { bg } from '../../core/bridge.js';
import { state } from '../../core/state.js';
import { getCurrentLang, t } from '../../../shared/i18n.js';
import { buildLogiPackageManifest, detectLogiWorkflow, inspectLogiTestDraft, LOGI_ACCESS_ACTIONS, LOGI_API_NAME, LOGI_SF_ID, LOGI_WORKFLOWS } from '../../../shared/logi/logiWorkflows.js';
import { LOGI_WORKFLOW_COMPONENTS, makeWorkflowInputPrompt, parseWorkflowInput, requiredWorkflowFields, resetWorkflowOrgValues, resolveWorkflowChoice, workflowLookupKey } from '../../../shared/logi/logiWorkflowConversation.js';
import { maskLogiText } from '../../../shared/logi/logiContextBudget.js';
import { isLogiSurfaceAvailable } from '../../../shared/logi/logiGate.js';
import { isSafeLogiHttpUrl } from '../../../shared/logi/logiMarkdown.js';
import { buildOrgPicklistLabel } from '../../../shared/orgPrefs.js';
import { collectLogiWorkflow, readLogiWorkflowDefaults, workflowPrompt } from './logiWorkflowEvidence.js';
import { workflowError, workflowText as w } from './logiWorkflowText.js';
import { loadLogiAccessSettings, isLogiAccessAllowed } from './logiAccessSettings.js';
import { showLogiExecutionApproval } from './logiExecutionApproval.js';
import { resolveSfocOrgConfirmationContext } from '../../ui/sfocModal.js';
import { escapeHtml } from '../../../shared/htmlEscape.js';
import { PENCIL_ICON_SVG, QUICK_ACTIONS_ICON_SVG } from './logiIcons.js';
import { createWorkflowOrgPicker, createWorkflowSearch } from './logiWorkflowPicklists.js';

const activeFlows = new WeakMap();
const mainOrgKeys = ['orgId', 'targetOrgId'];
const orgKeys = new Set([...mainOrgKeys, 'deploymentOrgId']);
const searchKeys = new Set(['object', 'field', 'user', 'target', 'metadataType', 'members', 'logId']);
const limitationText = {
  assignments: ['Asignaciones activas', 'Active assignments'],
  profile: ['Permisos del perfil', 'Profile permissions'],
  permissionSetGroup: ['Grupos calculados y permisos silenciados', 'Calculated groups and muted permissions'],
  recordObject: ['Existencia del registro en el objeto seleccionado', 'Record existence on the selected object'],
  sharingReasons: ['Origen de las reglas de compartición', 'Sharing rule provenance'],
  restrictionRules: ['Reglas de restricción', 'Restriction rules'],
  dynamicReferences: ['Referencias resueltas en tiempo de ejecución', 'References resolved at runtime'],
  dependencyCoverage: ['Componentes sin cobertura en la API de dependencias', 'Components outside dependency API coverage'],
  indirectAssignments: ['Asignaciones indirectas por grupo', 'Indirect group assignments'],
  effectiveAccess: ['Efecto combinado con otros permisos del usuario', 'Combined effect with other user permissions'],
  dependencySource: ['Código fuente de las dependencias restantes', 'Source of remaining dependencies'],
  orgEvidence: ['Evidencia de Salesforce de la organización', 'Salesforce evidence from the organization'],
  objectAutomation: ['Automatizaciones del objeto', 'Object automation'],
  recordTriggeredFlows: ['Flows activados por el objeto', 'Flows triggered by the object'],
  triggers: ['Triggers del objeto', 'Object triggers'],
  validationRules: ['Reglas de validación', 'Validation rules'],
  UserRecordAccess: ['Acceso al registro mediante UserRecordAccess', 'Record access from UserRecordAccess'],
  objectPermissions: ['Permisos de objeto', 'Object permissions'],
  fieldPermissions: ['Permisos de campo', 'Field permissions'],
  systemPermissions: ['Permisos de sistema', 'System permissions'],
  sessionActivation: ['Activación de permisos en la sesión del usuario', 'Permission activation in the user session'],
  viewAllFields: ['Permiso de ver todos los campos', 'View All Fields permission'],
  pageLayouts: ['Diseños de página y controles de edición de la interfaz', 'Page layouts and interface editing controls'],
  incomingDependencies: ['Referencias entrantes', 'Incoming dependencies'],
  outgoingDependencies: ['Referencias salientes', 'Outgoing dependencies']
};
const limitLabel = (key) => limitationText[key]?.[getCurrentLang().startsWith('es') ? 0 : 1] || w(key);

function node(tag, label, cls) {
  const element = document.createElement(tag);
  if (label) element.textContent = label;
  if (cls) element.className = cls;
  return element;
}

function action(label, callback) {
  const button = node('button', w(label), 'logi-workflow-button');
  button.type = 'button';
  button.addEventListener('click', callback);
  return button;
}

export function appendLogiWorkflowActions(mount, open) {
  for (const id of Object.keys(LOGI_WORKFLOWS)) {
    const button = node('button', '', 'logi-advisor-context-card logi-workflow-card');
    button.type = 'button';
    button.dataset.logiWorkflow = id;
    const icon = node('span', '', 'logi-advisor-context-card-icon');
    icon.innerHTML = QUICK_ACTIONS_ICON_SVG;
    button.append(icon, node('span', w(id), 'logi-advisor-context-card-label'),
      node('span', w(`${id}Desc`), 'logi-advisor-context-card-desc'));
    button.addEventListener('click', () => open(id));
    mount.append(button);
  }
}

export function submitLogiWorkflowAnswer(modal, text, files = []) {
  return activeFlows.get(modal)?.answer?.(text, files) === true;
}

export const isLogiWorkflowActive = (modal) => activeFlows.has(modal);
export const isLogiWorkflowBusy = (modal) => Boolean(activeFlows.get(modal)?.busy);

export function stopLogiWorkflow(modal) {
  const active = activeFlows.get(modal);
  if (!active) return false;
  clearLogiWorkflow(modal);
  active.onStop?.();
  return true;
}

export function clearLogiWorkflow(modal) {
  const previous = activeFlows.get(modal);
  if (activeFlows.delete(modal)) {
    modal.dispatchEvent(new Event('sfoc-logi-approval-cancel'));
    previous.onDispose?.();
    if (previous.validationRequestId) {
      void bg({ type: 'logi:workflow', workflow: 'package', operation: 'cancelValidation', requestId: previous.validationRequestId });
    }
  }
  if (previous?.home && !modal.querySelector('#logiAdvisorMessageList .logi-turn')) previous.home.hidden = false;
  modal.querySelector('#logiAdvisorWorkflow')?.replaceChildren();
}

function seedFromQuestion(workflow, text, defaults) {
  const raw = String(text || '').trim();
  if (!raw) return;
  const compact = raw.replace(/[¿?]/g, '');
  if (workflow === 'investigate') {
    if (!/^(?:investiga|investigate)(?:\s+(?:(?:este|el|un|this|the|an?)\s+)?(?:error|log|fallo|issue))?[.!?]*$/i.test(raw)) {
      defaults.error = raw;
    }
    const object = /\b(?:objeto|object)\s+([a-z][\w]*)\b/i.exec(raw)?.[1];
    if (object) defaults.object = object;
    else if (/\b(?:opportunities|opportunity|oportunidades|oportunidad)\b/i.test(raw)) defaults.object = 'Opportunity';
  }
  if (workflow === 'impact' || workflow === 'test') {
    const matched = /\b(?:permission\s*set|flow|flujo|campo|field|clase|class)\s+([a-z][\w.]{0,80})\b/i.exec(compact);
    if (matched && !/^(?:Apex|actual|seleccionad[oa]|selected|this|este|esta|el|la)$/i.test(matched[1])) {
      defaults.target = matched[1];
      if (workflow === 'impact') {
        const type = matched[0].toLowerCase();
        defaults.componentType = type.startsWith('permission') ? 'PermissionSet'
          : /^(flow|flujo)/.test(type) ? 'Flow' : /^(campo|field)/.test(type) ? 'CustomField' : 'ApexClass';
      }
    }
  }
  if (workflow === 'permissions') {
    const es = /\bpor qu[eé]\s+(.+?)\s+(?:no\s+)?puede\s+(leer|crear|editar|eliminar|borrar)\s+(?:(?:el|la)\s+)?(?:(campo|objeto|registro)\s+)?(.+)$/i.exec(compact);
    if (es) {
      const [, user, verb, kind, resource] = es;
      defaults.user = user;
      defaults.action = { leer: 'Read', crear: 'Create', editar: 'Edit', eliminar: 'Delete', borrar: 'Delete' }[verb.toLowerCase()];
      if (kind?.toLowerCase() === 'campo') {
        const [left, right] = resource.trim().split('.');
        defaults.field = right || left;
        if (right) defaults.object = left;
      } else if (kind?.toLowerCase() === 'registro') defaults.recordId = resource.trim();
      else defaults.object = resource.trim();
    }
    const en = /\bwhy\s+(?:can(?:['’]t|not)?|does(?:n['’]t)?)\s+(.+?)\s+(?:not\s+)?(read|create|edit|delete)\s+(?:the\s+)?(?:(field|object|record)\s+)?(.+)$/i.exec(compact);
    if (en) {
      const [, user, verb, kind, resource] = en;
      defaults.user = user;
      defaults.action = verb[0].toUpperCase() + verb.slice(1).toLowerCase();
      if (kind?.toLowerCase() === 'field') {
        const [left, right] = resource.trim().split('.');
        defaults.field = right || left;
        if (right) defaults.object = left;
      } else if (kind?.toLowerCase() === 'record') defaults.recordId = resource.trim();
      else defaults.object = resource.trim();
    }
  }
  if (['package', 'compare'].includes(workflow)) {
    defaults.jobId = /\b0Af[a-z0-9]{12}(?:[a-z0-9]{3})?\b/i.exec(raw)?.[0] || defaults.jobId;
  }
}

function approvalText(values, orgs) {
  const name = (id) => orgs.find((org) => org.id === id)?.label || '';
  return [`${w('source')} · ${name(values.orgId)}`, `${w('destination')} · ${name(values.targetOrgId)}`,
    values.manifest, `${w('tests')} · ${values.testLevel}`, ...values.tests, ...(values.draftCode ? [values.draftCode] : [])].join('\n');
}

async function openEvidence(link, current, ctx, result) {
  if (!link || !current() || !await isLogiAccessAllowed('navigate')) return;
  if (link.url && isSafeLogiHttpUrl(link.url)) {
    await chrome.tabs.create({ url: link.url, active: true });
  } else if (link.kind === 'log' && link.line > 0) {
    window.dispatchEvent(new CustomEvent('sfoc-logi-highlight-lines', { detail: { startLine: link.line, endLine: link.line } }));
  } else if (link.kind === 'browserLog') {
    if (!LOGI_SF_ID.test(link.logId || '') || !await isLogiAccessAllowed('compare', link.orgId) || !current()) return;
    const url = new URL(chrome.runtime.getURL('code/apex-log-viewer.html'));
    url.search = new URLSearchParams({ orgId: link.orgId, logId: link.logId, line: String(link.line) }).toString();
    await chrome.tabs.create({ url: url.href, active: true });
  } else if (link.kind === 'difference') {
    await result.comparisonSnapshot?.open(link.row, link.line);
  } else if (link.kind === 'source') {
    if (!await isLogiAccessAllowed('compare', result.scope[0])) return;
    const { component } = link;
    const source = await bg({ type: 'apexSource:get', orgId: result.scope[0], sourceId: component.id,
      sourceType: component.type, uniqueMatch: true });
    if (!source?.ok || !source.source || !current() || !await isLogiAccessAllowed('compare', result.scope[0])) return;
    const { openApexSourceViewerWithPayload } = await import('../openApexSourceViewer.js');
    const file = `${source.source.name}.${source.source.type === 'ApexTrigger' ? 'trigger' : 'cls'}`;
    await openApexSourceViewerWithPayload(file, source.source.body, {
      orgId: result.scope[0], orgLabel: source.org?.label, instanceUrl: source.org?.instanceUrl,
      initialLine: link.line, downloadFileName: file, resourceId: component.id, resourceType: component.type, resourceName: source.source.name, openInTab: true
    });
  } else if (link.kind === 'validation') {
    if (!await isLogiAccessAllowed('compare', link.orgId)) return;
    if (ctx.surface?.id === 'logi.deploy-status' && ctx.payload?.orgId === link.orgId) {
      const { openDeploymentForLogi } = await import('../../ui/deployStatusPanel.js');
      await openDeploymentForLogi(link.jobId, current);
    } else {
      const url = new URL(chrome.runtime.getURL('code/code.html'));
      url.search = new URLSearchParams({ nav: 'monitoring', op: 'DeployStatus', left: link.orgId, logiValidation: link.jobId }).toString();
      await chrome.tabs.create({ url: url.href, active: true });
    }
  }
}

export async function showLogiWorkflow(modal, workflow, { text, ctx, isCurrent, summarize, interpret, receipt, appendStep,
  onStateChange, onDispose, onStop } = {}) {
  if (!Object.hasOwn(LOGI_WORKFLOWS, workflow) || !ctx || ctx._historyOnly) return false;
  const mount = modal.querySelector('#logiAdvisorWorkflow');
  if (!mount) return false;
  clearLogiWorkflow(modal);
  const token = { onDispose, onStop, busy: true };
  activeFlows.set(modal, token);
  onStateChange?.();
  const current = () => activeFlows.get(modal) === token && isCurrent();
  const selectedOrgIds = [state.leftOrgId, state.rightOrgId].join('|');
  const currentSelection = () => current() && selectedOrgIds === [state.leftOrgId, state.rightOrgId].join('|');
  const [defaults, saved, prefs] = await Promise.all([readLogiWorkflowDefaults(ctx, workflow), bg({ type: 'listSavedOrgs' }),
    chrome.storage.sync.get(['orgAliases', 'orgGroups']).catch(() => ({}))]);
  if (!currentSelection()) {
    if (activeFlows.get(modal) === token) clearLogiWorkflow(modal);
    onStateChange?.();
    return false;
  }
  seedFromQuestion(workflow, text, defaults);
  const orgs = saved?.orgs || [];
  const orgChoices = orgs.map((org) => ({ id: org.id, label: buildOrgPicklistLabel(org, { aliases: prefs.orgAliases, groups: prefs.orgGroups }),
    name: prefs.orgAliases?.[org.id] || org.label }));
  const resolveOrg = (value) => {
    const direct = resolveWorkflowChoice(value, orgChoices) || resolveWorkflowChoice(value, orgs);
    if (direct) return direct;
    const label = String(value).normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();
    const sandbox = /^(sandbox|entorno de pruebas|test environment)$/.test(label);
    const production = /^(pro|prod|production|produccion)$/.test(label);
    const sameEnvironment = sandbox || production ? orgs.filter((org) => org.isSandbox === sandbox) : [];
    return sameEnvironment.length === 1 ? sameEnvironment[0].id : '';
  };
  if (workflow === 'compare' && defaults.comparison) {
    [defaults.orgId, defaults.targetOrgId] = defaults.comparison.orgIds;
    defaults.metadataType = defaults.comparison.metadataType;
  }
  if (workflow === 'impact' && !defaults.target && !text) defaults.componentType = '';
  if (workflow === 'impact' && defaults.componentType === 'CustomField' && defaults.target?.includes('.')) {
    defaults.object = defaults.target.split('.')[0];
    if (defaults.target.endsWith('.')) defaults.target = '';
  }
  if (!orgChoices.some(({ id }) => id === defaults.orgId)) defaults.orgId = '';
  if (defaults.orgId === defaults.targetOrgId || !orgChoices.some(({ id }) => id === defaults.targetOrgId)) defaults.targetOrgId = '';
  if (workflow === 'investigate' && defaults.logSelection?.orgId === defaults.orgId) defaults.logId = defaults.logSelection.logId;
  const section = node('section', '', 'logi-workflow ph-no-capture');
  section.dataset.workflow = workflow;
  const head = node('header', '', 'logi-workflow-head');
  const heading = node('h3', w(workflow));
  head.append(heading);
  const environments = node('div', '', 'logi-workflow-environments');
  section.append(head);
  const form = node('form', '', 'logi-workflow-form');
  form.noValidate = true;
  const fields = new Map();
  const fieldRows = new Map();
  const orgPickers = new Map();
  const searches = new Map();
  const labels = new Map();
  const optionLabels = new Map(orgChoices.map(({ id, label }) => [id, label]));
  const field = (key, label = key, { choices, multiline, required, maxLength } = {}) => {
    const wrap = node('div', '', 'logi-workflow-field');
    const labelNode = node('label', w(label), 'logi-workflow-field-label');
    const input = node(choices ? 'select' : multiline ? 'textarea' : 'input');
    input.name = key;
    input.id = 'logi-workflow-field-' + key;
    labelNode.htmlFor = input.id;
    input.required = Boolean(required);
    if (choices) {
      const blank = new Option(w('select'), '');
      input.append(blank, ...choices.map((item) => typeof item === 'string' ? new Option(w(item), item) : new Option(item.label, item.id)));
    }
    if (multiline) input.rows = key === 'error' ? 4 : 3;
    if (key === 'members') input.placeholder = w('memberFormat');
    if (maxLength) input.maxLength = maxLength;
    input.value = defaults[key] || '';
    fields.set(key, input);
    fieldRows.set(key, wrap);
    labels.set(key, label);
    if (orgKeys.has(key)) {
      const picker = createWorkflowOrgPicker(form, w(label), orgChoices, state.authStatuses || {},
        (value) => commitField(key, value), () => {
          for (const other of orgPickers.values()) other.close();
        });
      orgPickers.set(key, picker);
      input.hidden = true;
      wrap.append(picker.root, input);
    } else {
      if (choices) input.classList.add('sfoc-query-select');
      wrap.append(labelNode, input);
      if (searchKeys.has(key)) {
        const searchInput = key === 'members' ? node('input') : input;
        const searchLabel = key === 'members' ? w('memberPicker') : w(label);
        const searchHost = node('div', '', 'logi-workflow-search');
        if (key === 'members') {
          searchInput.setAttribute('aria-label', searchLabel);
          searchHost.append(searchInput);
          wrap.prepend(searchHost);
        } else searchHost.append(input);
        if (key !== 'members') wrap.append(searchHost);
        const search = createWorkflowSearch(form, searchInput,
          (choice) => selectCandidate(key, choice), () => void loadChoices(key, searchInput.value), searchLabel);
        searches.set(key, search);
      }
    }
    (mainOrgKeys.includes(key) ? environments : form).append(wrap);
    return input;
  };
  field('orgId', ['package', 'compare'].includes(workflow) ? 'source' : 'org', { choices: orgChoices });
  if (workflow === 'investigate') {
    field('error', 'error', { multiline: true, maxLength: 2_000_000 });
    field('logId', 'logId', { maxLength: 18 });
    field('object', 'object', { maxLength: 80 });
    field('target', 'class', { maxLength: 100 });
  }
  if (workflow === 'compare') {
    field('targetOrgId', 'destination', { choices: orgChoices });
    field('metadataType', 'metadataType', { maxLength: 100 });
    field('object', 'filterObject', { maxLength: 80 });
    field('team', 'team', { multiline: true, maxLength: 70_000 });
    field('jobId', 'deployment', { maxLength: 18 });
    field('deploymentOrgId', 'deploymentOrg', { choices: orgChoices });
  }
  if (workflow === 'impact') {
    field('componentType', 'componentType', { choices: LOGI_WORKFLOW_COMPONENTS });
    field('object', 'fieldObject', { maxLength: 100 });
    field('target', 'component', { maxLength: 255 });
  }
  if (workflow === 'package') {
    field('targetOrgId', 'destination', { choices: orgChoices });
    field('metadataType', 'metadataType', { maxLength: 100 });
    field('members', 'members', { multiline: true, maxLength: 125_000 });
    field('testLevel', 'tests', { choices: ['RunLocalTests', 'RunSpecifiedTests'], required: true });
    field('tests', 'specifiedTests', { multiline: true, maxLength: 4100 });
    field('jobId', 'job', { maxLength: 18 });
  }
  if (workflow === 'permissions') {
    field('user', 'user', { required: true, maxLength: 100 });
    field('object', 'permissionObject', { required: true, maxLength: 100 });
    field('field', 'field', { maxLength: 100 });
    field('recordId', 'record', { maxLength: 18 });
    field('action', 'action', { choices: LOGI_ACCESS_ACTIONS, required: true });
  }
  if (workflow === 'test') field('target', 'class', { required: true, maxLength: 100 });
  const logAction = workflow === 'investigate' ? action('logId', () => showStep('logId', true)) : null;
  const review = node('div', '', 'logi-workflow-review');
  const controls = node('div', '', 'logi-workflow-actions');
  const message = node('p', '', 'logi-workflow-meta');
  message.setAttribute('role', 'status');
  const output = node('div', '', 'logi-workflow-output');
  section.append(form, message, output);
  form.prepend(environments);
  form.append(review, controls);
  const home = modal.querySelector('#logiAdvisorHome');
  if (home && !home.hidden) {
    token.home = home;
    home.hidden = true;
  }
  mount.replaceChildren(section);
  section.scrollIntoView?.({ block: 'nearest' });
  const values = () => Object.fromEntries([...fields].map(([key, element]) => [key, element.value.trim()]));
  let committed = values();
  let activeKey = '';
  let revision = 0;
  let lookupSequence = 0;
  let lookupTimer;
  let candidates = [];
  let readingAnswer = false;
  let completed = false;
  let lastQuestion = '';
  const setStatus = (key) => { if (current()) message.textContent = workflowError(key); };
  const allowed = async (ids, edit = false, writeOrg = '') => {
    if (!currentSelection() || !await isLogiSurfaceAvailable(ctx.surface?.id || ctx.payload?.surfaceId || 'logi.home', { force: true })) return false;
    const [{ ok, settings }, protection] = await Promise.all([loadLogiAccessSettings(),
      writeOrg ? chrome.storage.local.get('sfocOrgReadOnlyById').catch(() => null) : null]);
    return currentSelection() && ok && ids.every((id) => settings.orgs[id]?.compare) && (!edit || settings.ui.edit) &&
      (!writeOrg || (protection && protection.sfocOrgReadOnlyById?.[writeOrg] !== true && settings.orgs[writeOrg]?.warning));
  };
  const busy = async (work) => {
    if (form.inert || !currentSelection()) return;
    form.inert = true;
    output.inert = true;
    token.busy = true;
    onStateChange?.();
    try { await work(); }
    catch (error) { if (current()) section.hidden = false; setStatus(error?.message === 'Failed to fetch' ? 'WORKFLOW_QUERY_FAILED' : error?.message); }
    finally {
      form.inert = false;
      output.inert = false;
      token.busy = false;
      onStateChange?.();
    }
  };
  const ofCurrentForm = (original) => {
    const version = revision;
    return () => currentSelection() && revision === version && Object.entries(values()).every(([key, value]) => original[key] === value);
  };
  const gather = node('button', w('gather'), 'logi-workflow-button logi-workflow-primary');
  gather.type = 'submit';
  const next = action('next', () => commitField(activeKey, fields.get(activeKey)?.value || ''));
  next.classList.add('logi-workflow-primary');
  const skip = action('skip', () => commitField(activeKey, ''));
  const cancel = action('backToReview', () => {
    fields.get(activeKey).value = committed[activeKey];
    showStep(nextQuestion(), true);
  });
  const statusButton = workflow === 'package' ? action('status', () => void busy(() => run('status'))) : null;
  controls.append(next, skip, cancel, gather);
  if (logAction) controls.append(logAction);
  if (statusButton) controls.append(statusButton);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (activeKey) commitField(activeKey, fields.get(activeKey).value);
    else void busy(() => run('inspect'));
  });

  function needed(input = committed) {
    const hasLog = Boolean(input.logId || (ctx.getRawContent?.() && input.orgId === String(ctx.payload?.orgId || '')));
    const required = requiredWorkflowFields(workflow, input, { hasLog });
    if (workflow === 'impact' && input.componentType === 'CustomField' && !input.target?.includes('.')) required.splice(required.length - 1, 0, 'object');
    if (workflow === 'compare' && input.jobId) required.push('deploymentOrgId');
    return required;
  }

  function addTurn(reply, user = false, workflowStart = false) {
    if (reply) appendStep?.(user ? 'user' : 'assistant', reply.slice(0, 330), { workflowStart });
  }

  function labelFor(key, value) {
    return optionLabels.get(value) || (['action', 'componentType', 'testLevel'].includes(key) ? w(value) : value);
  }

  function updateInputs(patch) {
    let update = { ...patch };
    if (fields.has('targetOrgId') && (update.orgId || committed.orgId) === (update.targetOrgId || committed.targetOrgId)) {
      if (update.targetOrgId) update.orgId = '';
      else if (update.orgId) update.targetOrgId = '';
    }
    if (update.orgId !== undefined && update.orgId !== committed.orgId) {
      if (committed.orgId) update = { ...resetWorkflowOrgValues(workflow, committed, 'orgId'), logId: '', ...update };
      offeredPackageCatalog = false;
    }
    if (update.targetOrgId !== undefined && update.targetOrgId !== committed.targetOrgId) {
      update = { ...resetWorkflowOrgValues(workflow, committed, 'targetOrgId'), ...update };
    }
    if (Object.hasOwn(update, 'object') && update.object !== committed.object && !Object.hasOwn(patch, 'field')) {
      update.field = '';
      if (workflow === 'impact' && committed.componentType === 'CustomField' && !Object.hasOwn(patch, 'target')) update.target = '';
    }
    if (update.componentType && update.componentType !== committed.componentType && !Object.hasOwn(patch, 'target')) update.target = '';
    const updated = { ...committed, ...update };
    for (const [key, input] of fields) input.value = updated[key] || '';
    committed = values();
    revision += 1;
    lookupSequence += 1;
    completed = false;
    output.replaceChildren();
    mount.querySelector('.logi-workflow-package-review')?.remove();
    mount.querySelector('.logi-workflow-draft-actions')?.remove();
    message.textContent = '';
  }

  function nextQuestion() {
    const missing = needed().find((key) => !committed[key]);
    if (workflow === 'package' && missing === 'members' && !committed.metadataType && !offeredPackageCatalog) return 'metadataType';
    return missing || '';
  }

  let offeredPackageCatalog = false;
  function showStep(key = nextQuestion(), focus = false, lookup = true) {
    activeKey = key;
    lookupSequence += 1;
    clearTimeout(lookupTimer);
    candidates = [];
    for (const [name, picker] of orgPickers) {
      picker.update(committed[name]);
      fieldRows.get(name).classList.toggle('is-current', name === key);
    }
    for (const [name, wrap] of fieldRows) wrap.hidden = name !== key && !mainOrgKeys.includes(name);
    for (const [name, search] of searches) {
      search.render();
      if (name === 'members') search.input.value = '';
    }
    const orgPicker = orgPickers.get(key);
    const field = fields.get(key);
    const search = searches.get(key);
    const query = searchKeys.has(key) ? lookupRequest(key, '') : null;
    if (key === 'members') search.input.parentElement.hidden = !query;
    review.hidden = !!key;
    next.hidden = !key || field.tagName === 'SELECT';
    skip.hidden = !key || needed().includes(key);
    cancel.hidden = !key || nextQuestion() !== '';
    gather.hidden = !!key;
    if (logAction) logAction.hidden = key !== 'error' || !committed.orgId;
    if (statusButton) statusButton.hidden = !!key || !committed.jobId;
    if (key) {
      if (workflow === 'package' && key === 'metadataType') offeredPackageCatalog = true;
      const label = labels.get(key);
      const ask = { org: 'askOrg', source: 'askSource', destination: 'askDestination', metadataType: 'askMetadataType',
        user: 'askUser', object: 'askObject', permissionObject: 'askObject', fieldObject: 'askObject',
        field: 'askField', action: 'askAction', component: 'askComponent', componentType: 'askComponentType',
        class: 'askClass', members: 'askMembers', error: 'askError', logId: 'askLogId' }[label] || label;
      if (lastQuestion !== ask) addTurn(w(ask));
      lastQuestion = ask;
      if (focus) {
        const control = orgPicker?.trigger || (query ? search.input : field);
        control.focus();
        if (control.type === 'search' && control.value) control.select();
      }
      if (query && lookup) {
        search.open();
        const initialQuery = search.input.value;
        void loadChoices(key, optionLabels.has(initialQuery) ? '' : initialQuery);
      }
      return;
    }
    lastQuestion = '';
    const summary = node('h4', w('review'));
    const details = node('div', '', 'logi-workflow-review-grid');
    const extraFields = node('details', '', 'logi-workflow-optional');
    const extraGrid = node('div', '', 'logi-workflow-review-grid');
    extraFields.append(node('summary', w('optionalDetails')), extraGrid);
    const required = needed();
    const show = [...fields.keys()].filter((name) => !mainOrgKeys.includes(name) &&
      !(name === 'tests' && committed.testLevel !== 'RunSpecifiedTests') &&
      !(name === 'deploymentOrgId' && !committed.jobId) &&
      !(workflow === 'impact' && name === 'object' && committed.componentType !== 'CustomField'));
    for (const name of show) {
      const line = node('button', '', 'logi-workflow-edit');
      line.type = 'button';
      line.dataset.workflowEdit = name;
      const label = w(labels.get(name));
      line.setAttribute('aria-label', label);
      const display = labelFor(name, committed[name]);
      line.append(node('span', label, 'logi-workflow-edit-label'),
        node('span', display ? display.slice(0, 125) : w('select'), 'logi-workflow-edit-value'));
      const icon = node('span', '', 'logi-workflow-edit-icon');
      icon.innerHTML = PENCIL_ICON_SVG;
      line.append(icon);
      line.addEventListener('click', () => showStep(name, true));
      (display || required.includes(name) ? details : extraGrid).append(line);
    }
    review.replaceChildren(summary, details);
    if (extraGrid.childElementCount) review.append(extraFields);
    if (focus) {
      review.scrollIntoView?.({ block: 'start' });
      gather.focus({ preventScroll: true });
    }
  }

  function lookupRequest(key, query) {
    const { orgId, targetOrgId, object, componentType, metadataType } = committed;
    if (!orgId) return null;
    const kinds = { object: 'objects', field: 'fields', user: 'users', target: 'components', metadataType: 'metadataTypes',
      members: metadataType ? 'members' : '', logId: 'logs' };
    const kind = key === 'target' && workflow === 'impact' && componentType === 'CustomField' ? 'fields' : kinds[key];
    if (!kind || (kind === 'fields' && !object)) return null;
    return { type: 'logi:workflow', workflow, operation: 'lookup', surfaceId: ctx.surface?.id || ctx.payload?.surfaceId,
      orgId, targetOrgId: kind === 'metadataTypes' && workflow === 'compare' ? targetOrgId : '',
      kind, object, componentType: workflow === 'test' || workflow === 'investigate' ? 'ApexClass' : componentType,
      metadataType, qualified: key === 'target', query: String(query || '').trim().slice(0, 100) };
  }

  async function loadChoices(key, query, forAnswer = false) {
    const request = lookupRequest(key, query);
    if (!request) return [];
    const search = searches.get(key);
    const sequence = ++lookupSequence;
    const signature = workflowLookupKey(request);
    const matchesScope = () => currentSelection() && sequence === lookupSequence && activeKey === key &&
      signature === workflowLookupKey(lookupRequest(key, query) || {});
    if (forAnswer) search.open();
    if (request.kind === 'users' && request.query.length < 2) {
      search.render([], w('typeForSearch'));
      return [];
    }
    search.render([], w('choiceLoading'));
    const ids = [request.orgId, request.targetOrgId].filter(Boolean);
    const response = await allowed(ids) ? await bg(request) : { ok: false, reason: 'OPERATION_PERMISSION_DISABLED' };
    if (!matchesScope()) return [];
    if (!response?.ok) {
      search.render([], workflowError(response?.reason));
      return [];
    }
    candidates = response.choices || [];
    for (const choice of candidates) optionLabels.set(choice.id, choice.label);
    search.render(candidates, candidates.length ? (forAnswer && candidates.length > 1 ? w('chooseMatch') : '') : w('noChoices'));
    return candidates;
  }

  function selectCandidate(key, choice) {
    if (key !== 'members') {
      commitField(key, choice.id);
      return;
    }
    const input = fields.get(key);
    input.value = [...new Set([...input.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean), choice.id])].join('\n');
    searches.get(key).close();
  }

  for (const [key, input] of fields) {
    if (orgKeys.has(key)) continue;
    if (input.tagName === 'SELECT') {
      input.addEventListener('change', () => commitField(key, input.value));
      continue;
    }
    const search = searches.get(key);
    search?.input.addEventListener('input', () => {
      clearTimeout(lookupTimer);
      lookupSequence += 1;
      candidates = [];
      search.render();
      search.open();
      const query = search.input.value;
      if (lookupRequest(key, query)) lookupTimer = setTimeout(() => void loadChoices(key, query), 240);
    });
  }

  function commitField(key, raw) {
    if (!key || !currentSelection()) return;
    const field = fields.get(key);
    let value = String(raw || '').trim();
    if (needed().includes(key) && !value) return setStatus('checkInput');
    if (value && field.tagName === 'SELECT') {
      value = resolveWorkflowChoice(value, [...field.options].map((item) => ({ id: item.value, label: item.label })));
      if (!value) return setStatus('checkInput');
    } else if (value) {
      if (activeKey === key) value = resolveWorkflowChoice(value, candidates) || value;
      if (key === 'target' && workflow === 'impact' && committed.componentType === 'CustomField' && committed.object && !value.includes('.')) {
        value = `${committed.object}.${value}`;
      }
    }
    addTurn(key === 'error' && value.includes('\n') ? w('logReceived') : labelFor(key, value), true);
    updateInputs({ [key]: value });
    showStep(nextQuestion(), true);
  }

  async function answer(text, files, initial = false) {
    if (readingAnswer || !currentSelection() || form.inert) return;
    const requested = activeKey;
    const logFiles = workflow === 'investigate' ? files.map(({ text }) => text).join('\n') : '';
    if (logFiles || (!initial && workflow === 'investigate' && (requested === 'error' || /\|(?:FATAL_ERROR|EXCEPTION_THROWN)\|/i.test(text)))) {
      commitField('error', logFiles || text);
      return;
    }
    readingAnswer = true;
    token.busy = true;
    onStateChange?.();
    const version = revision;
    try {
      if (requested && !initial) {
        const field = fields.get(requested);
        const simple = /^[\w.@'-]+(?:[ ]+[\w.@'-]+){0,4}$/u.test(text) && !/^(?:use|pick|cambia|elige|usa|quiero|pon|change|select)\b/i.test(text);
        const choices = field.tagName === 'SELECT'
          ? [...field.options].map((item) => ({ id: item.value, label: item.label }))
          : (simple && lookupRequest(requested, text) ? await loadChoices(requested, text, true) : []);
        if (!currentSelection() || version !== revision) return;
        const exact = orgKeys.has(requested) ? resolveOrg(text)
          : resolveWorkflowChoice(text, choices);
        if (exact) { commitField(requested, exact); return; }
        if (simple && choices.length > 1 && field.tagName !== 'SELECT') {
          const search = searches.get(requested);
          search.input.value = text;
          search.input.focus();
          return;
        }
        if (simple && field.tagName !== 'SELECT' && !choices.length) { commitField(requested, text); return; }
      }
      const scrubbed = maskLogiText(text).replace(/\b0[a-z\d]{14}(?:[a-z\d]{3})?\b/gi, '[salesforce-id]');
      message.textContent = w('interpreting');
      gather.disabled = true;
      const response = await interpret?.(makeWorkflowInputPrompt(workflow, requested, scrubbed));
      if (!currentSelection() || version !== revision) return;
      message.textContent = '';
      const changes = parseWorkflowInput(workflow, response);
      const patch = {};
      for (const [key, value] of Object.entries(changes)) {
        const field = fields.get(key);
        if (!field) continue;
        if (field.tagName === 'SELECT') {
          const exact = orgKeys.has(key) ? resolveOrg(value)
            : resolveWorkflowChoice(value, [...field.options].map((item) => ({ id: item.value, label: item.label })));
          if (exact) patch[key] = exact;
        } else patch[key] = value;
      }
      if (!Object.keys(patch).length) {
        if (requested && !initial && fields.get(requested).tagName !== 'SELECT') {
          fields.get(requested).value = text;
          fields.get(requested).focus();
          void loadChoices(requested, text);
        } else if (!initial) setStatus('checkInput');
        return;
      }
      if (!initial) addTurn(text, true);
      updateInputs(patch);
      const candidateField = Object.keys(patch).find((key) => {
        const spec = lookupRequest(key, patch[key]);
        return spec && ['users', 'fields', 'components', 'objects', 'metadataTypes'].includes(spec.kind);
      });
      if (candidateField) {
        showStep(candidateField, false, false);
        const matches = await loadChoices(candidateField, patch[candidateField], true);
        if (!currentSelection() || activeKey !== candidateField) return;
        const exact = resolveWorkflowChoice(patch[candidateField], matches);
        if (exact) updateInputs({ [candidateField]: exact });
        else if (matches.length) {
          searches.get(candidateField).input.focus();
          return;
        }
      }
      showStep(nextQuestion(), true);
    } finally {
      readingAnswer = false;
      gather.disabled = false;
      token.busy = false;
      onStateChange?.();
    }
  }

  token.answer = (input, files) => {
    if (!currentSelection() || (!input && !files.length) || (files.length && workflow !== 'investigate')) return false;
    const other = detectLogiWorkflow(input);
    if (other && other !== workflow) return false;
    if (completed && !activeKey && !/^(cambia|usa|corrige|change|use|switch|correct)\b/i.test(input)) return false;
    if (readingAnswer || form.inert) return false;
    void answer(input, files).catch(() => setStatus('WORKFLOW_QUERY_FAILED'));
    return true;
  };

  function showChoices(result) {
    if (!result?.choices?.length) return;
    const choices = node('div', '', 'logi-workflow-actions');
    const targetKey = { USER_AMBIGUOUS: 'user', OBJECT_AMBIGUOUS: 'object', FIELD_AMBIGUOUS: 'field' }[result.reason] || 'target';
    for (const option of result.choices) {
      const button = action(option.label || option.name, () => {
        optionLabels.set(option.id, option.label || option.name);
        commitField(targetKey, option.id);
      });
      choices.append(button);
    }
    output.append(choices);
  }

  async function run(operation, override = {}) {
    if (operation === 'inspect' && workflow === 'package' && committed.jobId && !committed.members) operation = 'status';
    const original = values();
    if (operation === 'inspect' && needed(original).some((key) => !original[key])) {
      showStep(nextQuestion(), true);
      return;
    }
    const same = ofCurrentForm(original);
    const input = { ...original, ...override, operation };
    if (operation === 'status') input.orgId = input.targetOrgId || input.orgId;
    if (workflow === 'package' && operation === 'inspect') {
      if (!input.targetOrgId || input.targetOrgId === input.orgId) return setStatus('PACKAGE_ORGS');
      input.apiVersion = packageVersion(input);
      input.manifest = buildLogiPackageManifest(input.members, input.apiVersion);
    }
    if (workflow === 'test' && ctx.surface?.id === 'logi.code-edit') {
      const target = ctx.surface.getApplyTarget?.();
      if (target?.file?.endsWith('.cls')) defaults.editor = { orgId: target.orgId, name: target.name, value: target.content };
    }
    output.replaceChildren();
    mount.querySelector('.logi-workflow-package-review')?.remove();
    section.hidden = true;
    const progress = node('p', w(workflow === 'compare' ? 'comparing' : 'gathering'), 'logi-workflow-meta');
    progress.setAttribute('role', 'status');
    mount.append(progress);
    let result;
    try {
      result = await collectLogiWorkflow({
        workflow, values: input, ctx, defaults, orgs, allowed: async (ids) => same() && await allowed(ids),
        onProgress: (done, total) => { if (same()) progress.textContent = `${w('comparing')} ${done} / ${total}`; }
      });
    } finally { progress.remove(); }
    if (!same() || result?.comparisonSnapshot?.current?.() === false) { if (current()) section.hidden = false; setStatus('stale'); return; }
    message.textContent = '';
    if (!result?.ok) { section.hidden = false; setStatus(result?.reason); showChoices(result); return; }
    completed = true;
    if (operation === 'status' && result.jobId) await receipt?.(result);
    if (!same()) return;
    await renderResult(result, input, same);
  }

  function packageVersion(input) {
    const versions = [input.orgId, input.targetOrgId].map((id) => Number(orgs.find((org) => org.id === id)?.apiVersion) || 60);
    return Math.min(...versions).toFixed(1);
  }

  async function renderResult(result, input, same) {
    section.hidden = false;
    if (result.empty) output.append(node('p', w('noMatches')));
    if (result.partial) output.append(node('p', w('partial'), 'logi-workflow-meta'));
    if (workflow === 'permissions') output.append(node('p', `${result.subject} · ${w('permissionScope')}`, 'logi-workflow-meta'));
    const locator = new Map();
    for (const item of result.evidence) {
      locator.set(item.id, () => {
        mount.querySelector('.logi-workflow-evidence')?.remove();
        const list = node('details', '', 'logi-workflow-evidence');
        list.open = true;
        list.append(node('summary', w('evidence')));
        const row = node('details');
        row.dataset.workflowEvidence = item.id;
        row.open = true;
        const summary = node('summary', `[${item.id}] ${item.label}`);
        summary.tabIndex = 0;
        row.append(summary, node('pre', typeof item.data === 'string' ? item.data : JSON.stringify(item.data, null, 2)));
        if (item.link?.kind || item.link?.url) {
          row.append(action('↗', () => void openEvidence(item.link, same, ctx, result)));
        }
        list.append(row);
        mount.append(list);
        summary.focus();
        row.scrollIntoView?.({ block: 'nearest' });
      });
    }
    if (input.manifest) {
      const packageReview = node('div', '', 'logi-workflow logi-workflow-output logi-workflow-package-review');
      const review = node('details');
      review.open = true;
      review.append(node('summary', w('manifest')), node('pre', input.manifest));
      packageReview.append(review);
      for (const dep of result.dependencies?.slice(0, 20) || []) {
        const name = dep.namespace && !dep.name.startsWith(`${dep.namespace}__`) ? `${dep.namespace}__${dep.name}` : dep.name;
        const line = `${dep.type === 'FlowDefinition' ? 'Flow' : dep.type}:${name}`;
        const inputMembers = fields.get('members');
        if (!name || input.members.split(/\r?\n/).includes(line)) continue;
        const button = action(`${w('include')} · ${line}`, () => {
          inputMembers.value = `${inputMembers.value.trim()}\n${line}`;
          void busy(() => run('inspect'));
        });
        packageReview.append(button);
      }
      packageReview.append(action('validate', () => { section.hidden = false; void busy(() => validate(input, same)); }));
      mount.append(packageReview);
    }
    if (result.evidence.length) {
      if (!same() || !await allowed(result.scope)) return;
      const prompt = workflowPrompt(workflow, result);
      const preview = node('details', '', 'logi-workflow-send-preview');
      const summary = node('summary', t('logi.privacy.whatWillBeSent'));
      const names = [result.orgLabel, result.targetOrgLabel].filter(Boolean).join(' → ');
      if (names) preview.append(summary, node('p', names));
      else preview.append(summary);
      const sourceList = node('ul');
      for (const { citation, label } of prompt.context.evidence || []) sourceList.append(node('li', `[${citation}] ${label}`));
      preview.append(sourceList, node('pre', JSON.stringify(prompt.context, null, 2), 'logi-context-preview'));
      for (const limitation of result.limitations || []) preview.append(node('p', w(limitation), 'logi-workflow-meta'));
      const send = action(workflow === 'test' ? 'generate' : input.operation === 'status' ? 'explainValidation' : 'explain', async () => {
        if (send.disabled) return;
        send.disabled = true;
        if (!same() || result.comparisonSnapshot?.current?.() === false || !await allowed(result.scope)) {
          preview.remove();
          send.remove();
          setStatus('stale');
          return;
        }
        section.hidden = true;
        try {
          await summarize({ prompt, scope: result.scope, label: w(workflow), locator, isCurrent: same,
            verify: () => allowed(result.scope),
            finished: (answer) => workflow === 'test' && same() && showDraft(answer, result, input, same) });
        } finally { send.disabled = false; }
      });
      send.dataset.logiSendEvidence = '1';
      output.append(preview, send);
      summary.focus();
    }
  }

  function showDraft(answer, result, input, same) {
    mount.querySelector('.logi-workflow-draft-actions')?.remove();
    const match = /\x60{3}(?:apex)?[^\S\n]*\n([\s\S]*?)\x60{3}/i.exec(answer);
    const draft = inspectLogiTestDraft(match?.[1], result.component.name);
    if (!draft) { section.hidden = false; return setStatus('TEST_DRAFT_INVALID'); }
    const items = node('div', '', 'logi-workflow logi-workflow-actions logi-workflow-draft-actions');
    items.append(action('openDraft', () => void busy(async () => {
      if (!same() || !await allowed(result.scope, true)) return setStatus('OPERATION_PERMISSION_DISABLED');
      const { openLogiTestDraft } = await import('./logiWorkflowDraft.js');
      const response = await openLogiTestDraft({ ...draft, orgId: input.orgId, originalName: result.component.name }, same);
      if (!response.ok) setStatus(response.reason);
    })), action('validateDraft', () => void busy(() => {
      section.hidden = false;
      const packageInput = { ...input, targetOrgId: input.orgId, testLevel: 'RunSpecifiedTests', tests: draft.name,
        members: `ApexClass:${draft.name}`, draftCode: draft.code };
      packageInput.apiVersion = packageVersion(packageInput);
      packageInput.manifest = buildLogiPackageManifest(packageInput.members, packageInput.apiVersion);
      return validate(packageInput, same);
    })), action('openTests', async () => {
      if (!same() || !await isLogiAccessAllowed('navigate')) return;
      const { openWorkbenchToolForLogi } = await import('./logiViewerActions.js');
      await openWorkbenchToolForLogi('development', 'ApexTests', input.orgId);
    }));
    mount.append(items);
  }

  async function validate(input, same) {
    const tests = input.testLevel === 'RunSpecifiedTests' ? String(input.tests || '').split(/[,\n]+/).map((value) => value.trim()).filter(Boolean) : [];
    if (input.testLevel === 'RunSpecifiedTests' && (!tests.length || tests.some((name) => !LOGI_API_NAME.test(name)))) return setStatus('VALIDATION_TESTS');
    const canValidate = async () => same() && await allowed([input.orgId, input.targetOrgId], false, input.targetOrgId);
    if (!await canValidate()) return setStatus('OPERATION_PERMISSION_DISABLED');
    const confirmation = resolveSfocOrgConfirmationContext(input.targetOrgId, orgs);
    const approved = await showLogiExecutionApproval({
      mount: modal.querySelector('#logiAdvisorApproval'), root: modal, context: confirmation, risk: 'warning', t, escapeHtml,
      isStillValid: canValidate,
      action: { risk: 'warning', description: w('manifest'), confirmLabel: w('validate'), preview: approvalText({ ...input, tests }, orgs) }
    });
    if (!approved || !await canValidate()) return;
    message.textContent = w('gathering');
    const requestId = crypto.randomUUID();
    token.validationRequestId = requestId;
    const response = await bg({
      type: 'logi:workflow', workflow: 'package', operation: 'validation', surfaceId: ctx.surface?.id || ctx.payload?.surfaceId,
      orgId: input.orgId, targetOrgId: input.targetOrgId, members: input.members, apiVersion: input.apiVersion,
      testLevel: input.testLevel, tests, draftCode: input.draftCode, requestId
    });
    delete token.validationRequestId;
    if (response?.jobId) await receipt?.(response);
    if (!same()) return;
    if (!response?.ok) { setStatus(response?.reason || 'VALIDATION_SUBMISSION_UNKNOWN'); return; }
    message.textContent = `${w('sent')} · ${response.jobId}`;
    if (fields.has('jobId')) fields.get('jobId').value = response.jobId;
    output.append(action('status', () => void busy(async () => {
      if (workflow === 'package') return run('status', { targetOrgId: response.orgId, jobId: response.jobId });
      const status = await bg({ type: 'logi:workflow', workflow: 'package', operation: 'status', orgId: response.orgId, jobId: response.jobId });
      if (status?.ok) await receipt?.(status);
      if (!same()) return;
      if (!status?.ok) return setStatus(status.reason);
      message.textContent = `${status.salesforceStatus} · ${status.jobId}`;
      const evidence = [{ id: 'E1', label: w('validation'), data: { status: status.salesforceStatus, components: status.componentFailures, tests: status.testFailures } }];
      await renderResult({ ...status, evidence, scope: [response.orgId], orgLabel: confirmation.label }, { operation: 'status' }, same);
    })));
  }
  if (text) {
    addTurn(/\|(?:FATAL_ERROR|EXCEPTION_THROWN|USER_DEBUG)\|/i.test(text) ? w('logReceived') : text, true);
  } else addTurn(w(workflow), true, true);
  showStep(nextQuestion(), true);
  token.busy = false;
  onStateChange?.();
  if (text) {
    if (!committed.user && !/\|(?:FATAL_ERROR|EXCEPTION_THROWN|USER_DEBUG)\|/i.test(text)) {
      void answer(text, [], true).catch(() => setStatus('WORKFLOW_QUERY_FAILED'));
    }
  }
  return true;
}
