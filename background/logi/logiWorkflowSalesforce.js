import { restDescribeGlobal, restQuery, toolingQuery, toolingQueryAll } from '../../shared/salesforceApi.js';
import { searchPermissionUsers } from '../../shared/permissionsDiffApi.js';
import { describePermissionAccessObject } from '../../shared/permissionAccessApi.js';
import { describeMetadata, retrievePackageXmlZip } from '../../shared/metadataRetrieve.js';
import { compareRestMemberBatch, compareRetrieveZipFiles, listMembersForMetadataType } from '../../shared/metadataTypeCompareApi.js';
import { isRestComparableMetadataType, mergeMemberRows } from '../../shared/metadataTypeCompareCore.js';
import { decodeZipBase64, readZipAllMetadataCompareFiles } from '../../code/lib/zipBinary.js';
import { chunkArray, escapeSoqlLiteral } from '../../shared/dependencyExplorer.js';
import { buildLogiPackageManifest, LOGI_API_NAME } from '../../shared/logi/logiWorkflows.js';

const sfArgs = ({ org, sid }) => [org.instanceUrl, sid, org.apiVersion];
const safeName = (value) => typeof value === 'string' && value.length <= 100 && LOGI_API_NAME.test(value);
const literal = (value) => `'${escapeSoqlLiteral(value)}'`;
// Escape each input character once: escaping the generated LIKE backslashes again
// would turn literal underscores and percent signs into wildcard patterns.
const likeLiteral = (value) => `'%${String(value).replace(/[\\'%_]/g, '\\$&')}%'`;
const option = (id, label = id, name = id) => ({ id, label, name });
const validationType = 'ValidationRule';
async function catalogMetadata(ctx) {
  const described = await describeMetadata(...sfArgs(ctx));
  if (described.some(({ xmlName }) => xmlName === 'CustomObject') &&
      !described.some(({ xmlName }) => xmlName === validationType)) {
    return [...described, { xmlName: validationType, label: validationType }];
  }
  return described;
}

async function listValidationRules(ctx, names = []) {
  const filters = names.map((name) => {
    const [object, rule, extra] = name.split('.');
    if (!safeName(object) || !safeName(rule) || extra) throw new Error('SELECT_ORGS_AND_METADATA_TYPE');
    return `(EntityDefinition.QualifiedApiName = ${literal(object)} AND ValidationName = ${literal(rule)})`;
  });
  const where = filters.length ? ` WHERE ${filters.join(' OR ')}` : '';
  const rows = await toolingQueryAll(...sfArgs(ctx),
    `SELECT Id, ValidationName, EntityDefinition.QualifiedApiName FROM ValidationRule${where}`);
  return rows.filter(({ EntityDefinition, ValidationName }) => EntityDefinition?.QualifiedApiName && ValidationName)
    .map(({ Id, EntityDefinition, ValidationName }) => ({ id: Id, name: `${EntityDefinition.QualifiedApiName}.${ValidationName}` }));
}

async function listWorkflowMembers(ctx, type, folder) {
  return type === validationType ? (await listValidationRules(ctx)).map(({ name }) => name)
    : listMembersForMetadataType(...sfArgs(ctx), type, folder);
}

export async function listWorkflowChoices(ctx, target, request) {
  const { kind, object, componentType, metadataType } = request;
  const query = String(request.query || '').trim().slice(0, 100);
  const contains = (...values) => values.some((value) => String(value || '').toLowerCase().includes(query.toLowerCase()));
  const args = sfArgs(ctx);
  let choices;
  switch (kind) {
    case 'metadataTypes': {
      const [source, other] = await Promise.all([catalogMetadata(ctx), target ? catalogMetadata(target) : null]);
      const supported = other && new Set(other.map(({ xmlName }) => xmlName));
      choices = source.filter(({ xmlName }) => (!supported || supported.has(xmlName)) && contains(xmlName))
        .map(({ xmlName, label }) => option(xmlName, label || xmlName));
      break;
    }
    case 'members': {
      if (!safeName(metadataType)) return [];
      const type = (await catalogMetadata(ctx)).find(({ xmlName }) => xmlName === metadataType);
      if (!type) return [];
      const names = await listWorkflowMembers(ctx, metadataType, type.directoryName);
      choices = names.filter((name) => contains(name)).map((name) => option(`${metadataType}:${name}`, name));
      break;
    }
    case 'objects': {
      const objects = await restDescribeGlobal(...args);
      choices = objects.filter(({ name, label, queryable }) => queryable && contains(name, label))
        .map(({ name, label }) => option(name, label && label !== name ? `${label} · ${name}` : name, label || name));
      break;
    }
    case 'fields': {
      if (!safeName(object)) return [];
      const schema = await describePermissionAccessObject(...args, object);
      choices = schema.fields.filter(({ name, label }) => contains(name, label))
        .map(({ name, label }) => option(request.qualified ? `${object}.${name}` : name, label === name ? name : `${label} · ${name}`, label));
      break;
    }
    case 'users': {
      if (query.length < 2) return [];
      choices = (await searchPermissionUsers(...args, query)).map(({ id, name, username }) =>
        option(id, `${name} · ${username}`, name));
      break;
    }
    case 'components': {
      const entity = { ApexClass: 'ApexClass', ApexTrigger: 'ApexTrigger', Flow: 'FlowDefinition', PermissionSet: 'PermissionSet' }[componentType];
      if (!entity) return [];
      const nameField = entity === 'FlowDefinition' ? 'DeveloperName' : 'Name';
      const search = query ? ` WHERE ${nameField} LIKE ${likeLiteral(query)}` : '';
      const excludeProfiles = entity === 'PermissionSet' ? `${search ? ' AND' : ' WHERE'} IsOwnedByProfile = false` : '';
      const find = entity === 'PermissionSet' ? restQuery : toolingQuery;
      const rows = await find(...args, `SELECT Id, ${nameField}, NamespacePrefix FROM ${entity}${search}${excludeProfiles} ORDER BY ${nameField} LIMIT 30`);
      choices = rows.map((row) => option(row.Id, [row.NamespacePrefix, row[nameField]].filter(Boolean).join('.'), row[nameField]));
      break;
    }
    case 'logs': {
      const rows = await toolingQuery(...args, `SELECT Id, Operation, StartTime, Status FROM ApexLog ORDER BY StartTime DESC LIMIT 20`);
      choices = rows.filter(({ Operation, Status, Id }) => contains(Operation, Status, Id)).map(({ Id, Operation, StartTime, Status }) =>
        option(Id, [Operation, StartTime, Status].filter(Boolean).join(' · ')));
      break;
    }
    default: return [];
  }
  return choices.slice(0, 80);
}

async function fetchComparisonFiles(ctx, type, names) {
  const apiVersion = (Number(ctx.org.apiVersion) || 60).toFixed(1);
  const manifest = buildLogiPackageManifest(names.map((name) => `${type}:${name}`).join('\n'), apiVersion);
  const { zipBase64 } = await retrievePackageXmlZip(...sfArgs(ctx), manifest);
  if (!zipBase64 || zipBase64.length > 32_000_000) throw new Error('COMPARE_CONTENT_UNAVAILABLE');
  return readZipAllMetadataCompareFiles(decodeZipBase64(zipBase64));
}

async function readValidationRuleSignatures(ctx, names) {
  const members = await listValidationRules(ctx, names);
  const signatures = new Map();
  for (const batch of chunkArray(members, 6)) {
    await Promise.all(batch.map(async ({ id, name }) => {
      try {
        const [result] = await toolingQuery(...sfArgs(ctx), `SELECT Metadata FROM ValidationRule WHERE Id = ${literal(id)}`);
        const m = result?.Metadata;
        if (m) signatures.set(name, JSON.stringify([m.active, m.description, m.errorConditionFormula, m.errorDisplayField, m.errorMessage]));
      } catch {
        // A missing signature is reported as an unread member by the batch caller.
      }
    }));
  }
  return signatures;
}

export async function listWorkflowComparison(source, target, metadataType) {
  if (!safeName(metadataType) || !target || source.org.id === target.org.id) throw new Error('SELECT_ORGS_AND_METADATA_TYPE');
  const [leftCatalog, rightCatalog] = await Promise.all([catalogMetadata(source), catalogMetadata(target)]);
  const leftType = leftCatalog.find(({ xmlName }) => xmlName === metadataType);
  const rightType = rightCatalog.find(({ xmlName }) => xmlName === metadataType);
  if (!leftType || !rightType) throw new Error('SELECT_ORGS_AND_METADATA_TYPE');
  const [left, right] = await Promise.all([
    listWorkflowMembers(source, metadataType, leftType.directoryName),
    listWorkflowMembers(target, metadataType, rightType.directoryName)
  ]);
  const rightSet = new Set(right);
  const common = [...new Set(left.filter((name) => rightSet.has(name)))];
  const rows = mergeMemberRows(left, right, new Map()).filter(({ status }) => status !== 'match');
  return {
    ok: true, checkedAt: Date.now(), metadataType, common,
    rows: rows.map(({ key, status }) => ({ type: metadataType, name: key, status }))
  };
}

export async function compareWorkflowMetadataBatch(source, target, metadataType, names) {
  if (!safeName(metadataType) || !target || source.org.id === target.org.id || !Array.isArray(names) ||
      !names.length || names.length > 30 || names.some((name) => typeof name !== 'string' || name.length > 255 || !name.trim())) {
    throw new Error('SELECT_ORGS_AND_METADATA_TYPE');
  }
  let checks = new Map();
  if (metadataType === validationType) {
    const [left, right] = await Promise.all([readValidationRuleSignatures(source, names), readValidationRuleSignatures(target, names)]);
    for (const name of names) {
      if (left.has(name) && right.has(name)) checks.set(name, { status: left.get(name) === right.get(name) ? 'match' : 'diff' });
    }
  } else if (isRestComparableMetadataType(metadataType)) {
    checks = await compareRestMemberBatch({
      leftInstanceUrl: source.org.instanceUrl, leftSid: source.sid,
      rightInstanceUrl: target.org.instanceUrl, rightSid: target.sid,
      apiVersion: Math.min(Number(source.org.apiVersion) || 60, Number(target.org.apiVersion) || 60).toFixed(1),
      metadataType, memberNames: names
    });
  } else {
    const sides = await Promise.all([fetchComparisonFiles(source, metadataType, names), fetchComparisonFiles(target, metadataType, names)]);
    checks = new Map(compareRetrieveZipFiles(...sides, metadataType).map((row) => [row.key, row]));
  }
  const rows = names.map((name) => {
    const result = checks.get(name);
    // Both listings contain this name. A failed or omitted content read cannot establish absence.
    const status = ['match', 'diff'].includes(result?.status) ? result.status : 'error';
    return { type: metadataType, name, status, detail: status === 'diff' ? result.detail : undefined };
  });
  return { ok: true, rows: rows.filter(({ status }) => status !== 'match'), partial: rows.some(({ status }) => status === 'error') };
}
