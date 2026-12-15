import { restDescribeGlobal, restQuery, restQueryAll } from '../../shared/salesforceApi.js';
import { describePermissionAccessObject } from '../../shared/permissionAccessApi.js';
import { chunkArray, escapeSoqlLiteral } from '../../shared/dependencyExplorer.js';
import { LOGI_ACCESS_ACTIONS, LOGI_SF_ID, summarizeLogiPermissions } from '../../shared/logi/logiWorkflows.js';

const literal = (value) => `'${escapeSoqlLiteral(value)}'`;
const exact = (input, ...values) => values.some((value) => String(value || '').toLowerCase() === input.toLowerCase());

export async function inspectLogiUserPermissions({ org, sid }, { user, object, field, recordId, action }) {
  const args = [org.instanceUrl, sid, org.apiVersion];
  user = String(user || '').trim().slice(0, 100);
  object = String(object || '').trim().slice(0, 100);
  field = String(field || '').trim().slice(0, 100);
  if (!user || !object || !LOGI_ACCESS_ACTIONS.includes(action) || (recordId && !LOGI_SF_ID.test(recordId)) ||
      (field && action === 'Delete') || (recordId && action === 'Create')) throw new Error('PERMISSION_SELECTION');
  const [users, objects] = await Promise.all([
    restQuery(...args, `SELECT Id, Name, Username, IsActive FROM User WHERE ${LOGI_SF_ID.test(user) ? `Id = ${literal(user)}`
      : `(Username = ${literal(user)} OR Name = ${literal(user)})`} ORDER BY Username LIMIT 25`),
    restDescribeGlobal(...args)
  ]);
  if (!users.length) return { ok: false, reason: 'USER_NOT_FOUND' };
  if (users.length > 1) return { ok: false, reason: 'USER_AMBIGUOUS', choices: users.map(({ Id, Username }) => ({ id: Id, label: Username })) };
  const exactApi = objects.find((item) => exact(object, item.name));
  const matches = exactApi ? [exactApi] : objects.filter((item) => exact(object, item.label, item.labelPlural));
  if (matches.length !== 1) return { ok: false, reason: matches.length ? 'OBJECT_AMBIGUOUS' : 'OBJECT_NOT_FOUND',
    choices: matches.map(({ name }) => ({ id: name, label: name })) };
  const objectName = matches[0].name;
  const description = field ? await describePermissionAccessObject(...args, objectName) : null;
  const fields = description?.fields || [];
  const fieldInput = field.split('.').at(-1);
  const fieldApi = fields.find((item) => exact(fieldInput, item.name));
  const fieldMatches = fieldApi ? [fieldApi] : fields.filter((item) => exact(fieldInput, item.label));
  if (field && fieldMatches.length !== 1) return { ok: false, reason: fieldMatches.length ? 'FIELD_AMBIGUOUS' : 'FIELD_NOT_FOUND',
    choices: fieldMatches.map(({ name }) => ({ id: name, label: name })) };
  const fieldName = fieldMatches[0]?.name;
  const qualified = fieldName ? `${objectName}.${fieldName}` : '';
  const subject = users[0];
  const limitations = [];
  const attempted = async (label, request) => {
    try { return await request(); }
    catch { limitations.push(label); return null; }
  };
  const assignments = await attempted('assignments', () => restQueryAll(...args,
    `SELECT IsActive, PermissionSetId, PermissionSet.Label, PermissionSet.Type, PermissionSet.IsOwnedByProfile, PermissionSet.HasActivationRequired,
      PermissionSetGroupId, PermissionSetGroup.MasterLabel, PermissionSetGroup.Status, PermissionSetGroup.HasActivationRequired
     FROM PermissionSetAssignment WHERE AssigneeId = ${literal(subject.Id)}`));
  const sources = new Map();
  const uncalculated = new Map();
  for (const assignment of assignments || []) {
    if (assignment.IsActive === false) continue;
    const group = assignment.PermissionSetGroupId;
    const groupInfo = assignment.PermissionSetGroup;
    const set = assignment.PermissionSet;
    const source = {
      kind: group ? 'PermissionSetGroup' : set?.IsOwnedByProfile ? 'Profile' : 'PermissionSet',
      name: group ? groupInfo?.MasterLabel : set?.Label,
      verified: (!group || groupInfo?.Status === 'Updated') && set?.HasActivationRequired !== true && groupInfo?.HasActivationRequired !== true
    };
    if (group && set?.Type !== 'Group') {
      uncalculated.set(group, source);
      continue;
    }
    if (group && groupInfo?.Status !== 'Updated') limitations.push('permissionSetGroup');
    if (set?.HasActivationRequired || groupInfo?.HasActivationRequired) limitations.push('sessionActivation');
    if (assignment.PermissionSetId) addSource(assignment.PermissionSetId, source);
  }
  function addSource(id, source) {
    if (!sources.has(id)) sources.set(id, []);
    sources.get(id).push(source);
  }
  const profileSets = await attempted('profile', async () => {
    const [row] = await restQuery(...args, `SELECT ProfileId, Profile.Name FROM User WHERE Id = ${literal(subject.Id)} LIMIT 1`);
    if (!row?.ProfileId) throw new Error('PROFILE_UNAVAILABLE');
    return { row, sets: await restQuery(...args, `SELECT Id FROM PermissionSet WHERE IsOwnedByProfile = true AND ProfileId = ${literal(row.ProfileId)} LIMIT 2`) };
  });
  if (profileSets?.sets.length === 1) addSource(profileSets.sets[0].Id, { kind: 'Profile', name: profileSets.row.Profile?.Name, verified: true });
  else limitations.push('profile');
  if (uncalculated.size) {
    limitations.push('permissionSetGroup');
    for (const groupIds of chunkArray([...uncalculated.keys()], 100)) {
      const components = await attempted('permissionSetGroup', () => restQueryAll(...args,
        `SELECT PermissionSetGroupId, PermissionSetId FROM PermissionSetGroupComponent WHERE PermissionSetGroupId IN (${groupIds.map(literal).join(',')})`));
      for (const row of components || []) addSource(row.PermissionSetId, { ...uncalculated.get(row.PermissionSetGroupId), verified: false });
    }
  }
  const objectRows = [];
  const fieldRows = [];
  const broadGrants = [];
  for (const ids of chunkArray([...sources.keys()], 100)) {
    const parentList = ids.map(literal).join(',');
    const [objRows, fieldsForObject, broad] = await Promise.all([
      attempted('objectPermissions', async () => {
        const base = `ParentId, PermissionsRead, PermissionsCreate, PermissionsEdit, PermissionsDelete, PermissionsViewAllRecords, PermissionsModifyAllRecords`;
        const filter = `FROM ObjectPermissions WHERE SobjectType = ${literal(objectName)} AND ParentId IN (${parentList})`;
        try { return await restQueryAll(...args, `SELECT ${base}, PermissionsViewAllFields ${filter}`); }
        catch {
          limitations.push('viewAllFields');
          return restQueryAll(...args, `SELECT ${base} ${filter}`);
        }
      }),
      qualified ? attempted('fieldPermissions', () => restQueryAll(...args, `SELECT ParentId, PermissionsRead, PermissionsEdit
        FROM FieldPermissions WHERE Field = ${literal(qualified)} AND ParentId IN (${parentList})`)) : [],
      attempted('systemPermissions', () => restQueryAll(...args, `SELECT Id, PermissionsViewAllData, PermissionsModifyAllData FROM PermissionSet
        WHERE Id IN (${parentList}) AND (PermissionsViewAllData = true OR PermissionsModifyAllData = true)`))
    ]);
    const provenance = (rows, key) => (rows || []).flatMap((row) => (sources.get(row[key]) || []).map((source) => ({ ...row, ...source, [key]: undefined })));
    objectRows.push(...provenance(objRows, 'ParentId'));
    fieldRows.push(...provenance(fieldsForObject, 'ParentId'));
    broadGrants.push(...provenance(broad, 'Id'));
  }
  const sourcesComplete = !limitations.length;
  let record = null;
  if (recordId) {
    const [matchingRecord] = await attempted('recordObject', () => restQuery(...args,
      `SELECT Id FROM ${objectName} WHERE Id = ${literal(recordId)} LIMIT 1`)) || [];
    if (matchingRecord) {
      [record] = await attempted('UserRecordAccess', () => restQuery(...args,
        `SELECT RecordId, HasReadAccess, HasEditAccess, HasDeleteAccess, MaxAccessLevel
         FROM UserRecordAccess WHERE UserId = ${literal(subject.Id)} AND RecordId = ${literal(recordId)}`)) || [];
    }
    if (!record) limitations.push('UserRecordAccess');
    limitations.push('restrictionRules', 'sharingReasons');
  }
  const decision = summarizeLogiPermissions({
    objectRows, fieldRows, action, hasField: Boolean(fieldName), record, expectsRecord: Boolean(recordId), sourcesComplete,
    fieldHasNoFls: fieldMatches[0]?.permissionable === false,
    broadGrants: broadGrants.filter((row) => action === 'Read' || row.PermissionsModifyAllData)
  });
  if (field) limitations.push('pageLayouts');
  return {
    ok: true, checkedAt: Date.now(), subject: subject.Name, active: subject.IsActive,
    object: objectName, field: fieldName, action, decision, objectRows, fieldRows, broadGrants,
    recordAccess: record ? { MaxAccessLevel: record.MaxAccessLevel, HasReadAccess: record.HasReadAccess,
      HasEditAccess: record.HasEditAccess, HasDeleteAccess: record.HasDeleteAccess } : null,
    limitations: [...new Set(limitations)]
  };
}
