import { loadSavedOrgs, resolveSidForOrg } from '../orgHelpers.js';
import { assertLogiEntitlement } from '../../shared/logi/logiEntitlement.js';
import { assertLogiSurfaceEnabled } from '../../shared/logi/logiGate.js';
import { loadLogiAccessSettings } from '../../code/lib/logi/logiAccessSettings.js';
import { fetchApexClassSource } from '../../shared/apexClassSource.js';
import { restQuery, toolingQuery } from '../../shared/salesforceApi.js';
import { listMetadata } from '../../shared/metadataRetrieve.js';
import { buildDependencySoql, escapeSoqlLiteral, nodeFromMetadataRow, nodeFromRefRow } from '../../shared/dependencyExplorer.js';
import { LOGI_API_NAME, LOGI_SF_ID, LOGI_WORKFLOWS, logiMemberLines, parseLogiPackageMembers } from '../../shared/logi/logiWorkflows.js';
import { inspectLogiUserPermissions } from './logiWorkflowPermissions.js';
import { readLogiValidation, stopLogiValidationRequest, submitLogiPackageValidation, withLogiValidationRequest } from './logiPackageValidation.js';
import { compareWorkflowMetadataBatch, listWorkflowChoices, listWorkflowComparison } from './logiWorkflowSalesforce.js';

const byWorkflow = {
  investigate: 'logi.apex-log-viewer', compare: 'logi.metadata-type-compare',
  impact: 'logi.dependency-explorer', package: 'logi.package-xml',
  permissions: 'logi.permission-diff', test: 'logi.code-edit'
};
const literal = (value) => `'${escapeSoqlLiteral(value)}'`;
const equal = (left, right) => String(left || '').toLowerCase() === String(right || '').toLowerCase();
const sfArgs = ({ org, sid }) => [org.instanceUrl, sid, org.apiVersion];
const boundedQuery = (fn, ctx, soql, max = 50) => fn(...sfArgs(ctx), `${soql} LIMIT ${max + 1}`);

async function queryClasses(ctx, names) {
  return toolingQuery(...sfArgs(ctx), `SELECT Id, Name, Body, NamespacePrefix FROM ApexClass WHERE Name IN (${names.map(literal).join(',')}) LIMIT 200`);
}

async function exactComponent(ctx, kind, input) {
  const target = String(input || '').trim().slice(0, 255);
  if (!target) return { reason: 'SELECT_COMPONENT' };
  if (kind === 'CustomField' || kind === 'ValidationRule') {
    if (LOGI_SF_ID.test(target) && ((kind === 'CustomField' && /^00N/i.test(target)) ||
        (kind === 'ValidationRule' && /^03d/i.test(target)))) {
      const field = kind === 'CustomField' ? 'DeveloperName' : 'ValidationName';
      const [row] = await toolingQuery(...sfArgs(ctx), `SELECT Id, ${field} FROM ${kind} WHERE Id = ${literal(target)} LIMIT 1`);
      return row?.Id ? { id: row.Id, name: row[field], type: kind } : { reason: 'DEPENDENCY_ID_UNAVAILABLE' };
    }
    if (!/^[\w]+\.[\w]+$/.test(target)) return { reason: 'SELECT_QUALIFIED_FIELD' };
    const [objectName, fieldName] = target.split('.');
    if (kind === 'ValidationRule' || /__(?:c|r|s)$/i.test(fieldName)) {
      const records = (await listMetadata(...sfArgs(ctx), kind).catch(() => [])).filter((row) => equal(row.fullName, target));
      if (records.length === 1 && LOGI_SF_ID.test(records[0].id || '')) {
        return { id: records[0].id, name: records[0].fullName, type: kind, objectApiName: objectName };
      }
    }
    if (kind === 'CustomField') {
      const [definition] = await restQuery(...sfArgs(ctx), `SELECT DurableId, QualifiedApiName, DataType, Label FROM FieldDefinition
        WHERE EntityDefinition.QualifiedApiName = ${literal(objectName)} AND QualifiedApiName = ${literal(fieldName)} LIMIT 1`);
      if (definition) {
        const id = String(definition.DurableId || '').split('.').at(-1);
        return { id: /^00N/i.test(id || '') && LOGI_SF_ID.test(id) ? id : '',
          name: `${objectName}.${definition.QualifiedApiName}`, type: kind, objectApiName: objectName,
          fieldDefinition: { label: definition.Label, dataType: definition.DataType } };
      }
    }
    return { reason: 'DEPENDENCY_ID_UNAVAILABLE' };
  }
  const entity = { ApexClass: 'ApexClass', ApexTrigger: 'ApexTrigger', Flow: 'FlowDefinition', FlowDefinition: 'FlowDefinition',
    PermissionSet: 'PermissionSet', LightningComponentBundle: 'LightningComponentBundle', AuraDefinitionBundle: 'AuraDefinitionBundle' }[kind];
  if (!entity) return { reason: 'DEPENDENCY_TYPE_UNAVAILABLE' };
  const nameColumn = ['FlowDefinition', 'LightningComponentBundle', 'AuraDefinitionBundle'].includes(entity) ? 'DeveloperName' : 'Name';
  const isId = LOGI_SF_ID.test(target) && /^(?:01[pq]|300|0PS|0Rb|0Ab)/i.test(target);
  const namespaced = /^([a-z][a-z0-9]{0,14})(?:\.|__)([a-z]\w*)$/i.exec(target);
  const name = namespaced?.[2] || target;
  if (!isId && !LOGI_API_NAME.test(name)) return { reason: 'SELECT_COMPONENT' };
  const filter = isId ? `Id = ${literal(target)}`
    : `${nameColumn} = ${literal(name)}${namespaced ? ` AND NamespacePrefix = ${literal(namespaced[1])}` : ''}`;
  const rows = await boundedQuery(kind === 'PermissionSet' ? restQuery : toolingQuery, ctx,
    `SELECT Id, ${nameColumn}, NamespacePrefix${kind === 'PermissionSet' ? ', Label' : ''} FROM ${entity}
     WHERE ${filter}${kind === 'PermissionSet' ? ' AND IsOwnedByProfile = false' : ''}`, 24);
  const choices = rows.slice(0, 24).map((row) => ({
    id: row.Id, name: row[nameColumn], label: [row.NamespacePrefix, row[nameColumn]].filter(Boolean).join('.'),
    type: kind, namespace: row.NamespacePrefix || ''
  }));
  return rows.length === 1 ? choices[0]
    : { reason: rows.length ? 'COMPONENT_AMBIGUOUS' : 'COMPONENT_NOT_FOUND', choices };
}

async function inspectDependencies(ctx, component) {
  const limits = [];
  const attempt = async (label, fn) => {
    try { return await fn(); } catch { limits.push(label); return []; }
  };
  if (component.type === 'PermissionSet') {
    const quotedId = literal(component.id);
    const [objects, fields, groups, assignments] = await Promise.all([
      attempt('objectPermissions', () => boundedQuery(restQuery, ctx, `SELECT SobjectType, PermissionsRead, PermissionsCreate, PermissionsEdit, PermissionsDelete
        FROM ObjectPermissions WHERE ParentId = ${quotedId}`)),
      attempt('fieldPermissions', () => boundedQuery(restQuery, ctx, `SELECT Field, PermissionsRead, PermissionsEdit FROM FieldPermissions WHERE ParentId = ${quotedId}`)),
      attempt('permissionSetGroup', () => boundedQuery(restQuery, ctx, `SELECT PermissionSetGroupId, PermissionSetGroup.MasterLabel, PermissionSetGroup.Status
        FROM PermissionSetGroupComponent WHERE PermissionSetId = ${quotedId}`)),
      attempt('assignments', () => restQuery(...sfArgs(ctx), `SELECT COUNT(Id) total FROM PermissionSetAssignment WHERE PermissionSetId = ${quotedId} AND IsActive = true`))
    ]);
    return {
      objects: objects.slice(0, 50).map(({ SobjectType, PermissionsRead, PermissionsCreate, PermissionsEdit, PermissionsDelete }) =>
        ({ object: SobjectType, PermissionsRead, PermissionsCreate, PermissionsEdit, PermissionsDelete })),
      fields: fields.slice(0, 50).map(({ Field, PermissionsRead, PermissionsEdit }) => ({ field: Field, PermissionsRead, PermissionsEdit })),
      groups: groups.slice(0, 50).map(({ PermissionSetGroupId, PermissionSetGroup }) =>
        ({ id: PermissionSetGroupId, name: PermissionSetGroup?.MasterLabel, status: PermissionSetGroup?.Status })),
      assignments: assignments[0]?.total,
      limitations: [...limits, 'indirectAssignments', 'effectiveAccess'],
      partial: [objects, fields, groups].some((list) => list.length > 50)
    };
  }
  const edgeList = await Promise.all(['in', 'out'].map(async (direction) => {
    const raw = await attempt(direction === 'in' ? 'incomingDependencies' : 'outgoingDependencies', () =>
      boundedQuery(toolingQuery, ctx, buildDependencySoql([component.id], direction)));
    const mapper = direction === 'in' ? nodeFromMetadataRow : nodeFromRefRow;
    return { partial: raw.length > 50, nodes: raw.slice(0, 50).map(mapper) };
  }));
  return { incoming: edgeList[0].nodes, outgoing: edgeList[1].nodes, partial: edgeList.some((item) => item.partial),
    limitations: [...limits, 'dynamicReferences', 'dependencyCoverage'] };
}

async function coverageFor(ctx, id) {
  const rows = await boundedQuery(toolingQuery, ctx, `SELECT ApexTestClassId, TestMethodName, NumLinesCovered, NumLinesUncovered
    FROM ApexCodeCoverage WHERE ApexClassOrTriggerId = ${literal(id)}`, 30);
  const sample = rows.slice(0, 30);
  const ids = [...new Set(sample.map((row) => row.ApexTestClassId).filter(Boolean))];
  const tests = ids.length ? await toolingQuery(...sfArgs(ctx), `SELECT Id, Name FROM ApexClass WHERE Id IN (${ids.map(literal).join(',')})`) : [];
  const names = new Map(tests.map(({ Id, Name }) => [Id, Name]));
  return { partial: rows.length > 30, tests: sample.map((row) => ({
    name: names.get(row.ApexTestClassId), method: row.TestMethodName,
    covered: row.NumLinesCovered, uncovered: row.NumLinesUncovered
  })).filter((row) => row.name) };
}

async function inspectLogiApex(ctx, message) {
  const component = await exactComponent(ctx, 'ApexClass', message.target);
  if (!component.id) return { ok: false, ...component };
  const [source, dependencies, coverage] = await Promise.all([
    fetchApexClassSource(ctx.org, ctx.sid, { classId: component.id }),
    inspectDependencies(ctx, component),
    coverageFor(ctx, component.id).catch(() => null)
  ]);
  if (!source?.body) return { ok: false, reason: 'SOURCE_UNAVAILABLE' };
  const relatedSources = await Promise.all(dependencies.outgoing.filter((node) => node.type === 'ApexClass' && LOGI_SF_ID.test(node.id)).slice(0, 3)
    .map((node) => fetchApexClassSource(ctx.org, ctx.sid, { classId: node.id })));
  const body = source.body;
  return { ok: true, checkedAt: Date.now(), component, body, modifiedAt: source.lastModifiedDate, dependencies, coverage,
    relatedSources: relatedSources.filter(Boolean).map(({ name, body: text }) => ({ name, excerpt: text.slice(0, 1600), partial: text.length > 1600 })),
    limitations: ['dependencyCoverage', ...(coverage ? [] : ['testCoverage']),
      ...(dependencies.outgoing.filter((node) => node.type === 'ApexClass').length > relatedSources.filter(Boolean).length ? ['dependencySource'] : [])] };
}

async function inspectLogiError(ctx, message) {
  const limitations = [];
  const check = async (name, fn, fallback = []) => {
    try { return await fn(); } catch { limitations.push(name); return fallback; }
  };
  const object = String(message.object || '').trim();
  const hasObject = LOGI_API_NAME.test(object) && object.length <= 80;
  const entity = hasObject ? await check('objectAutomation', async () => {
    const [row] = await restQuery(...sfArgs(ctx), `SELECT DurableId FROM EntityDefinition WHERE QualifiedApiName = ${literal(object)} LIMIT 1`);
    return row || null;
  }, null) : null;
  const candidates = hasObject ? await Promise.all([
    check('triggers', () => boundedQuery(toolingQuery, ctx, `SELECT Id, Name, Status FROM ApexTrigger WHERE TableEnumOrId = ${literal(entity?.DurableId || object)}`, 20)),
    check('validationRules', () => boundedQuery(toolingQuery, ctx, `SELECT Id, ValidationName, Active FROM ValidationRule
      WHERE EntityDefinition.QualifiedApiName = ${literal(object)}`, 20)),
    check('recordTriggeredFlows', async () => {
      if (!entity?.DurableId) throw new Error('OBJECT_NOT_FOUND');
      return boundedQuery(restQuery, ctx, `SELECT DurableId, ApiName, IsActive FROM FlowDefinitionView WHERE TriggerObjectOrEventId = ${literal(entity.DurableId)}`, 20);
    })
  ]) : [[], [], []];
  if (!hasObject) limitations.push('objectAutomation');
  const type = message.componentType === 'ApexTrigger' ? 'ApexTrigger' : 'ApexClass';
  const component = message.target ? await check('apexSource', () => exactComponent(ctx, type, message.target), null) : null;
  if (component?.reason === 'COMPONENT_AMBIGUOUS') return { ok: false, ...component };
  const coverage = component?.id ? await check('testCoverage', () => coverageFor(ctx, component.id), null) : null;
  const line = Number(message.line);
  let sourceLine;
  if (component?.id && Number.isSafeInteger(line) && line > 0) {
    sourceLine = await check('apexSource', async () => {
      const source = component.type === 'ApexClass' ? await fetchApexClassSource(ctx.org, ctx.sid, { classId: component.id })
        : (await toolingQuery(...sfArgs(ctx), `SELECT Body FROM ApexTrigger WHERE Id = ${literal(component.id)} LIMIT 1`))[0];
      const body = source?.body || source?.Body;
      const lines = body?.split(/\r?\n/);
      if (!lines || line > lines.length) throw new Error('SOURCE_UNAVAILABLE');
      const first = Math.max(0, line - 5);
      return { line, firstLine: first + 1, excerpt: lines.slice(first, line + 4).join('\n').slice(0, 2400), currentVersion: true };
    }, null);
  }
  if (message.target && !component?.id && !limitations.includes('apexSource')) limitations.push('apexSource');
  const [triggers, validationRules, flows] = candidates;
  return { ok: true, checkedAt: Date.now(), component: component?.id ? component : null, coverage, sourceLine,
    triggers: triggers.slice(0, 20).map(({ Id, Name, Status }) => ({ id: Id, name: Name, status: Status })),
    validationRules: validationRules.slice(0, 20).map(({ Id, ValidationName, Active }) => ({ id: Id, name: ValidationName, active: Active })),
    flows: flows.slice(0, 20).map(({ DurableId, ApiName, IsActive }) => ({ id: DurableId, name: ApiName, active: IsActive })),
    partial: candidates.some((items) => items.length > 20), limitations };
}

async function inspectLogiPackage(ctx, message) {
  const selected = logiMemberLines(parseLogiPackageMembers(message.members));
  const checks = [];
  const dependencies = [];
  const testNames = new Set();
  for (const line of selected.slice(0, 12)) {
    const [type, name] = line.split(':');
    try {
      const component = await exactComponent(ctx, type, name);
      if (!component.id) { checks.push({ line, reason: component.reason }); continue; }
      const result = await inspectDependencies(ctx, component);
      const outgoing = result.outgoing || [];
      dependencies.push(...outgoing.map((node) => ({ forMember: line, type: node.type, name: node.name, namespace: node.namespace })));
      if (['ApexClass', 'ApexTrigger'].includes(type)) {
        const coverage = await coverageFor(ctx, component.id).catch(() => null);
        for (const test of coverage?.tests || []) testNames.add(test.name);
        if (!coverage || coverage.partial) result.limitations.push('testCoverage');
      }
      checks.push({ line, limitations: result.limitations, partial: result.partial });
    } catch { checks.push({ line, reason: 'DEPENDENCIES_UNAVAILABLE' }); }
  }
  return { ok: true, checkedAt: Date.now(), checks, dependencies: dependencies.slice(0, 100),
    tests: [...testNames].sort().slice(0, 50), partial: selected.length > 12 || dependencies.length > 100 };
}

async function describeDeployment(ctx, jobId) {
  if (!LOGI_SF_ID.test(jobId || '')) throw new Error('VALIDATION_ID');
  const { checkDeployStatus } = await import('../../shared/metadataRetrieve.js');
  const result = await checkDeployStatus(...sfArgs(ctx), jobId);
  const components = [...result.componentSuccesses, ...result.componentFailures].filter(({ fullName, componentType }) => fullName && componentType);
  return { ok: true, checkedAt: Date.now(), jobId, partial: !result.done || components.length < result.numberComponentsTotal || components.length > 1000,
    components: components.slice(0, 1000).map(({ fullName, componentType }) => ({ name: fullName, type: componentType })) };
}

async function inspectComparedRules(ctx, members) {
  const targets = Array.isArray(members) ? [...new Set(members)] : [];
  if (!targets.length || targets.length > 12 || targets.some((name) => typeof name !== 'string' || name.length > 255 ||
      !/^[a-z]\w*\.[a-z]\w*$/i.test(name))) throw new Error('SELECT_COMPONENT');
  const filters = targets.map((target) => {
    const [object, rule] = target.split('.');
    return `(EntityDefinition.QualifiedApiName = ${literal(object)} AND ValidationName = ${literal(rule)})`;
  });
  const rows = await boundedQuery(toolingQuery, ctx, `SELECT Id, ValidationName, Active, EntityDefinition.QualifiedApiName
    FROM ValidationRule WHERE ${filters.join(' OR ')}`, 24);
  return { ok: true, checkedAt: Date.now(), partial: rows.length > 24,
    rules: rows.slice(0, 24).map(({ Id, ValidationName, Active, EntityDefinition }) =>
      ({ id: Id, name: `${EntityDefinition?.QualifiedApiName}.${ValidationName}`, active: Active })) };
}

export async function handleLogiWorkflow(message) {
  if (message.workflow === 'package' && message.operation === 'cancelValidation') return stopLogiValidationRequest(message.requestId);
  if (message.workflow === 'package' && message.operation === 'validation') {
    return withLogiValidationRequest(message.requestId, (isCancelled) => executeWorkflow(message, isCancelled));
  }
  return executeWorkflow(message);
}

async function executeWorkflow(message, isCancelled) {
  const { workflow, operation, surfaceId, orgId, targetOrgId } = message;
  if (!Object.hasOwn(LOGI_WORKFLOWS, workflow)) return { ok: false, reason: 'WORKFLOW_UNKNOWN' };
  const validOperation = operation === 'lookup' ? ({
    investigate: ['objects', 'logs', 'components'], compare: ['metadataTypes', 'objects'],
    impact: ['objects', 'fields', 'components'], package: ['metadataTypes', 'members', 'components'],
    permissions: ['users', 'objects', 'fields'], test: ['components']
  }[workflow] || []).includes(message.kind)
    : workflow === 'test' ? ['inspect', 'checkDraftName'].includes(operation)
    : workflow === 'compare' ? ['inspect', 'rules', 'compare', 'compareBatch'].includes(operation)
    : ['investigate', 'impact', 'permissions'].includes(workflow) ? operation === 'inspect'
    : ['inspect', 'validation', 'status'].includes(operation);
  if (!validOperation) return { ok: false, reason: 'WORKFLOW_UNKNOWN' };
  const usePair = ['compare', 'compareBatch', 'validation'].includes(operation) || (operation === 'lookup' && message.kind === 'metadataTypes' && targetOrgId);
  const orgIds = [...new Set(usePair ? [orgId, targetOrgId] : [orgId])];
  if (orgIds.some((id) => !/^[a-z0-9_-]{1,80}$/i.test(id || ''))) return { ok: false, reason: 'SELECT_TARGET_ORGANIZATION' };
  const recheck = async () => {
    const config = await assertLogiEntitlement();
    assertLogiSurfaceEnabled(byWorkflow[workflow], config);
    if (surfaceId) assertLogiSurfaceEnabled(surfaceId, config);
    const [{ ok, settings }, protections] = await Promise.all([loadLogiAccessSettings(),
      operation === 'validation' ? chrome.storage.local.get('sfocOrgReadOnlyById') : null]);
    if (!ok || orgIds.some((id) => !settings.orgs[id]?.compare) ||
        (operation === 'validation' && !settings.orgs[targetOrgId]?.warning)) throw new Error('OPERATION_PERMISSION_DISABLED');
    if (protections?.sfocOrgReadOnlyById?.[targetOrgId] === true) throw new Error('ORG_READ_ONLY');
  };
  try {
    await recheck();
    const saved = await loadSavedOrgs();
    const connections = new Map(await Promise.all(orgIds.map(async (id) => {
      const org = Object.hasOwn(saved, id) ? saved[id] : null;
      if (!org) throw new Error('SELECT_TARGET_ORGANIZATION');
      const sid = await resolveSidForOrg(org);
      if (!sid) throw new Error('NO_SID');
      return [id, { org: { ...org, id }, sid }];
    })));
    const ctx = connections.get(orgId);
    if (['lookup', 'compare', 'compareBatch'].includes(operation)) {
      const target = connections.get(targetOrgId);
      const result = operation === 'lookup'
        ? { ok: true, choices: await listWorkflowChoices(ctx, target, message) }
        : operation === 'compare' ? await listWorkflowComparison(ctx, target, message.metadataType)
          : await compareWorkflowMetadataBatch(ctx, target, message.metadataType, message.memberNames);
      await recheck();
      return result;
    }
    let result;
    switch (workflow) {
      case 'investigate': result = await inspectLogiError(ctx, message); break;
      case 'compare': result = operation === 'rules' ? await inspectComparedRules(ctx, message.ruleNames) : await describeDeployment(ctx, message.jobId); break;
      case 'impact': {
        const component = await exactComponent(ctx, message.componentType, message.target);
        if (component.id) result = { ok: true, checkedAt: Date.now(), component, ...await inspectDependencies(ctx, component) };
        else if (component.fieldDefinition) result = { ok: true, checkedAt: Date.now(), component, partial: true,
          limitations: ['dependencyCoverage', 'incomingDependencies', 'outgoingDependencies'] };
        else result = { ok: false, ...component };
        break;
      }
      case 'permissions': result = await inspectLogiUserPermissions(ctx, message); break;
      case 'test':
        if (operation === 'checkDraftName') {
          if (!LOGI_API_NAME.test(message.target || '') || message.target.length > 80) throw new Error('TEST_DRAFT_INVALID');
          const exists = (await queryClasses(ctx, [message.target])).length;
          result = exists ? { ok: false, reason: 'TEST_CLASS_EXISTS' } : { ok: true };
        } else result = await inspectLogiApex(ctx, message);
        break;
      case 'package':
        if (operation === 'status') result = await readLogiValidation(ctx, message.jobId);
        else if (operation === 'validation') return await submitLogiPackageValidation({
          message, source: ctx, destination: connections.get(targetOrgId), recheck, queryClasses, isCancelled
        });
        else result = await inspectLogiPackage(ctx, message);
        break;
    }
    await recheck();
    return result;
  } catch (error) {
    if (isCancelled?.()) return { ok: false, reason: 'CANCELLED' };
    const reason = error?.reason || error?.message;
    return { ok: false, reason: /^[A-Z][A-Z_]{2,64}$/.test(reason || '') ? reason : 'WORKFLOW_QUERY_FAILED' };
  }
}
