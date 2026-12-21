import { readFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import { createMetadataZipBase64 } from '../shared/metadataRetrieve.js';
import {
  applyPermissionAccessBatch,
  applyPermissionSetOperations,
  applyProfileOperations,
  countFieldReaders,
  describePermissionAccessObject,
  filterPermissionAccessObjects,
  patchProfilePermissionXml
} from '../shared/permissionAccessApi.js';

function previewOperation(overrides = {}) {
  return {
    operationId: 'op-1',
    target: { type: 'PermissionSet', id: '0PS1', name: 'Custom', parentId: '0PS1' },
    resource: { type: 'object', objectApiName: 'Account' },
    desired: { read: 'grant' }, current: { read: false }, final: {
      read: true, create: false, edit: false, delete: false, viewAllRecords: false,
      modifyAllRecords: false, viewAllFields: false
    }, changes: { read: { current: false, final: true } }, status: 'pending', recordId: null,
    ...overrides
  };
}

describe('permission access API', () => {
  it('revalida single-org y aplica los bloqueos de escritura en background', async () => {
    const source = await readFile(new URL('../background/messageHandlers.js', import.meta.url), 'utf8');
    const handler = source.slice(source.indexOf("case 'permissionAccess:preview'"), source.indexOf("case 'permissionsDiff:search'"));
    expect(handler).toContain('COMPARISON_MODE_NOT_SUPPORTED');
    expect(handler).toContain("featureControlBlockedResponse('deploy')");
    expect(handler).toContain("assertOrgWriteAllowed(org, sid, { action: 'deploy' })");
  });

  it('filtra objetos queryables del describe global', () => {
    expect(filterPermissionAccessObjects([
      { name: 'Account', label: 'Cuenta', queryable: true },
      { name: 'Hidden__c', label: 'Oculto', queryable: false }
    ], 'cuenta')).toEqual([{ name: 'Account', label: 'Cuenta', custom: false }]);
  });

  describe('campos sin ningún permiso', () => {
    const describeFn = async () => ({
      name: 'Case__c',
      label: 'Case',
      fields: [
        { name: 'Secret__c', label: 'Secret', type: 'string', nillable: true },
        { name: 'Shared__c', label: 'Shared', type: 'string', nillable: true },
        { name: 'Required__c', label: 'Required', type: 'string', nillable: false, defaultedOnCreate: false, calculated: false },
        { name: 'Formula__c', label: 'Formula', type: 'string', nillable: true, permissionable: false }
      ]
    });
    // one row per profile / permission set that can read the field; Secret__c has none
    // answers each query by what it asks for: FieldPermissions rows, and the FieldDefinition list (which includes fields the describe hides)
    const orgAnswering = ({ permissions, definitions } = {}) => async (_url, _sid, _version, soql) => {
      if (soql.includes('FROM FieldDefinition')) {
        if (definitions instanceof Error) throw definitions;
        return definitions || [];
      }
      if (permissions instanceof Error) throw permissions;
      return permissions || [];
    };
    const fieldRows = [{ Field: 'Case__c.Shared__c' }, { Field: 'Case__c.Shared__c' }, { Field: 'Case__c.Shared__c' }];
    const byName = (object) => Object.fromEntries(object.fields.map((field) => [field.name, field]));

    it('muestra un campo que el describe oculta (tu usuario no lo ve) y nadie más puede leer', async () => {
      const object = await describePermissionAccessObject('https://x', 'sid', '63.0', 'Case__c', {
        describe: describeFn,
        queryAll: orgAnswering({
          permissions: fieldRows,
          definitions: [{ QualifiedApiName: 'Case__c.Secret__c', Label: 'Secret', DataType: 'Text' }, { QualifiedApiName: 'Case__c.Hidden_But_Shared__c', Label: 'Shared hidden', DataType: 'Text' }]
        })
      });
      const fields = byName(object);
      // the describe never returned CBK_AffectedRecord-like fields: they come from FieldDefinition and are flagged
      expect(fields.Hidden_But_Shared__c).toMatchObject({ hiddenFromDescribe: true, readerCount: 0, noAccess: true });
      expect(object.fields.some((field) => field.hiddenFromDescribe && field.noAccess)).toBe(true);
    });

    it('un campo oculto al describe pero legible en algún perfil no se marca como sin permiso', async () => {
      const object = await describePermissionAccessObject('https://x', 'sid', '63.0', 'Case__c', {
        describe: describeFn,
        queryAll: orgAnswering({
          permissions: [{ Field: 'Case__c.Visible_Elsewhere__c' }],
          definitions: [{ QualifiedApiName: 'Case__c.Visible_Elsewhere__c', Label: 'Elsewhere', DataType: 'Text' }]
        })
      });
      expect(byName(object).Visible_Elsewhere__c).toMatchObject({ hiddenFromDescribe: true, readerCount: 1, noAccess: false });
    });

    it('no duplica los campos que el describe sí devuelve ni lista fórmulas ocultas', async () => {
      const object = await describePermissionAccessObject('https://x', 'sid', '63.0', 'Case__c', {
        describe: describeFn,
        queryAll: orgAnswering({
          permissions: fieldRows,
          definitions: [
            { QualifiedApiName: 'Case__c.Secret__c', Label: 'Secret', DataType: 'Text' },
            { QualifiedApiName: 'Case__c.Hidden_Formula__c', Label: 'Formula', DataType: 'Text', IsCalculated: true }
          ]
        })
      });
      expect(object.fields.filter((field) => field.name === 'Secret__c')).toHaveLength(1);
      expect(object.fields.some((field) => field.name === 'Hidden_Formula__c')).toBe(false);
    });

    it('si FieldDefinition falla, conserva los campos del describe y lo dice', async () => {
      const object = await describePermissionAccessObject('https://x', 'sid', '63.0', 'Case__c', {
        describe: describeFn,
        queryAll: orgAnswering({ permissions: fieldRows, definitions: new Error('INSUFFICIENT_ACCESS definitions') })
      });
      expect(object.fields.length).toBe(4);
      expect(object.accessCheck.ok).toBe(false);
      expect(object.accessCheck.error).toContain('FieldDefinition');
    });

    it('marca como sin acceso el campo que ningún perfil ni permission set puede leer', async () => {
      const fields = byName(await describePermissionAccessObject('https://x', 'sid', '63.0', 'Case__c', {
        describe: describeFn, queryAll: async () => fieldRows
      }));
      expect(fields.Secret__c).toMatchObject({ readerCount: 0, noAccess: true });
      expect(fields.Shared__c).toMatchObject({ readerCount: 3, noAccess: false });
    });

    it('no marca como sin acceso los obligatorios ni los que no admiten permisos: no tienen fila por diseño', async () => {
      const fields = byName(await describePermissionAccessObject('https://x', 'sid', '63.0', 'Case__c', {
        describe: describeFn, queryAll: async () => fieldRows
      }));
      expect(fields.Required__c).toMatchObject({ readerCount: null, noAccess: false });
      expect(fields.Formula__c).toMatchObject({ readerCount: null, noAccess: false });
    });

    it('si no se puede medir el acceso, no afirma que nadie tenga permiso y dice por qué', async () => {
      const object = await describePermissionAccessObject('https://x', 'sid', '63.0', 'Case__c', {
        describe: describeFn, queryAll: async () => { throw new Error('INSUFFICIENT_ACCESS: no puedes leer FieldPermissions'); }
      });
      const fields = byName(object);
      expect(Object.values(fields).every((field) => field.noAccess === false && field.readerCount === null)).toBe(true);
      // the failure is reported, not swallowed: the panel shows this reason instead of a list that looks complete
      expect(object.accessCheck.ok).toBe(false);
      expect(object.accessCheck.error).toContain('INSUFFICIENT_ACCESS');
    });

    it('cuando la medición funciona lo indica, sin error', async () => {
      const object = await describePermissionAccessObject('https://x', 'sid', '63.0', 'Case__c', { describe: describeFn, queryAll: async () => fieldRows });
      expect(object.accessCheck).toEqual({ ok: true, error: '' });
    });

    it('un objeto con muchos campos sin permiso los marca todos', async () => {
      const many = { name: 'Big__c', label: 'Big', fields: Array.from({ length: 300 }, (_, index) => ({ name: `F${index}__c`, label: `F${index}`, type: 'string', nillable: true })) };
      const rows = Array.from({ length: 40 }, (_, index) => ({ Field: `Big__c.F${index}__c` }));
      const object = await describePermissionAccessObject('https://x', 'sid', '63.0', 'Big__c', { describe: async () => many, queryAll: async () => rows });
      expect(object.fields.filter((field) => field.noAccess)).toHaveLength(260);
      expect(object.fields.filter((field) => field.readerCount > 0)).toHaveLength(40);
    });

    it('consulta una sola vez, solo lectura, agrupando por campo y acotada al objeto', async () => {
      const calls = [];
      const { readers, error } = await countFieldReaders('https://x', 'sid', '63.0', "O'Brien__c", async (...args) => { calls.push(args); return fieldRows; });
      expect(calls).toHaveLength(1);
      const soql = calls[0][3];
      expect(error).toBe('');
      // plain rows, no aggregate: FieldPermissions is a restricted setup object and the rest of the app reads it row by row
      expect(soql.startsWith('SELECT Field FROM FieldPermissions ')).toBe(true);
      expect(soql).not.toContain('GROUP BY');
      expect(soql).not.toContain('COUNT(');
      expect(soql).toContain('PermissionsRead = true');
      const backslash = String.fromCharCode(92);
      expect(soql).toContain(`SobjectType = 'O${backslash}'Brien__c'`); // quoted and escaped, so an object name cannot change the query
      expect(readers.get('Case__c.Shared__c')).toBe(3);
    });
  });

  it('crea, actualiza y continúa un Composite después de un error individual', async () => {
    const operations = [previewOperation(), previewOperation({
      operationId: 'op-2', recordId: '110x', resource: { type: 'field', objectApiName: 'Account', fieldApiName: 'Name' },
      final: { read: true, edit: true }
    })];
    const rest = vi.fn().mockResolvedValue({ ok: true, json: { compositeResponse: [
      { httpStatusCode: 201, body: { id: '110new' } },
      { httpStatusCode: 400, body: [{ errorCode: 'INVALID_FIELD', message: 'Denied' }] }
    ] } });
    const results = await applyPermissionSetOperations('https://example.test', 'sid', '63.0', operations, { restRequestWithSid: rest });
    expect(results.map((item) => item.status)).toEqual(['success', 'failed']);
    const payload = JSON.parse(rest.mock.calls[0][4].body);
    expect(payload.allOrNone).toBe(false);
    expect(payload.compositeRequest).toHaveLength(2);
  });

  it('no envía operaciones sin cambios', async () => {
    const rest = vi.fn();
    const results = await applyPermissionSetOperations('url', 'sid', '63.0', [previewOperation({ status: 'unchanged' })], { restRequestWithSid: rest });
    expect(results[0].status).toBe('unchanged');
    expect(rest).not.toHaveBeenCalled();
  });

  it('modifica solo el nodo de perfil solicitado', () => {
    const xml = '<?xml version="1.0"?><Profile xmlns="http://soap.sforce.com/2006/04/metadata"><fieldPermissions><editable>false</editable><field>Case.Subject</field><readable>true</readable></fieldPermissions><userLicense>Salesforce</userLicense></Profile>';
    const patched = patchProfilePermissionXml(xml, [previewOperation({
      target: { type: 'Profile', id: '00e1', name: 'Agent' },
      resource: { type: 'field', objectApiName: 'Case', fieldApiName: 'Priority' },
      final: { read: true, edit: false }
    })]);
    expect(patched).toContain('<field>Case.Priority</field>');
    expect(patched).toContain('<field>Case.Subject</field>');
    expect(patched).toContain('<readable>true</readable>');
    expect(patched).toContain('<userLicense>Salesforce</userLicense>');
  });

  it('divide despliegues de perfil para aislar campos fallidos', async () => {
    const profileXml = '<?xml version="1.0"?><Profile xmlns="http://soap.sforce.com/2006/04/metadata"></Profile>';
    const zipBase64 = createMetadataZipBase64({ 'unpackaged/profiles/Agent.profile': profileXml, 'unpackaged/package.xml': '<Package />' });
    const operations = ['Name', 'Priority'].map((field, index) => previewOperation({
      operationId: `profile-${index}`, target: { type: 'Profile', id: '00e1', name: 'Agent', parentId: '0PSP' },
      resource: { type: 'field', objectApiName: 'Case', fieldApiName: field }, final: { read: true, edit: false }
    }));
    const deploy = vi.fn(async (_url, _sid, _version, zip) => {
      const call = deploy.mock.calls.length;
      if (call === 1) return { success: false, asyncId: '0AfGroup', errorMessage: 'group failed' };
      return { success: call === 2, asyncId: `0Af${call}`, errorMessage: call === 3 ? 'bad field' : '' };
    });
    const result = await applyProfileOperations('url', 'sid', '63.0', operations, {
      retrievePackageXmlZip: vi.fn().mockResolvedValue({ zipBase64 }), deployAndWait: deploy
    });
    expect(deploy).toHaveBeenCalledTimes(3);
    expect(result.results.map((item) => item.status).sort()).toEqual(['failed', 'success']);
  });

  it('combina resultados parciales sin rollback global', async () => {
    const ops = [previewOperation(), previewOperation({ operationId: 'op-2', status: 'unchanged' })];
    const result = await applyPermissionAccessBatch('url', 'sid', '63.0', [], {
      preview: vi.fn().mockResolvedValue({ results: ops }),
      restRequestWithSid: vi.fn().mockResolvedValue({ ok: true, json: { compositeResponse: [{ httpStatusCode: 204, body: null }] } })
    });
    expect(result.summary).toMatchObject({ applied: 1, unchanged: 1, failed: 0 });
  });
});
