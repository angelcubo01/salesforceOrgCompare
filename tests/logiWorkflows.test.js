import { describe, expect, it } from 'vitest';
import { decodeZipBase64, getZipEntries } from '../code/lib/zipBinary.js';
import { createMetadataZipBase64 } from '../shared/metadataRetrieve.js';
import { verifyLogiPackageArchive } from '../background/logi/logiPackageValidation.js';
import { workflowPrompt } from '../code/lib/logi/logiWorkflowEvidence.js';
import {
  buildLogiInvestigation, buildLogiPackageManifest, detectLogiWorkflow, filterLogiComparison,
  inspectLogiTestDraft, logiMemberKeys, parseLogiPackageMembers, summarizeLogiPermissions
} from '../shared/logi/logiWorkflows.js';

describe('guided Logi workflows', () => {
  it.each([
    ['Investiga por qué falla la creación de oportunidades', 'investigate'],
    ['Resume las diferencias entre las orgs', 'compare'],
    ['¿Qué podría romper si cambio este campo?', 'impact'],
    ['Prepara el despliegue de sandbox a producción', 'package'],
    ['¿Por qué Ana no puede editar el campo Descuento?', 'permissions'],
    ['Genera pruebas para la clase OpportunityService', 'test'],
    ['Ejecuta los tests de OpportunityServiceTest', '']
  ])('routes %s', (message, workflow) => {
    expect(detectLogiWorkflow(message)).toBe(workflow);
  });

  it('extracts stack references and respects the selected execution', () => {
    const raw = 'Class.Other.run: line 5, column 1\nClass.ns.Service.save: line 38, column 1';
    const result = buildLogiInvestigation(raw, {
      scopedExecution: { startLine: 2, endLine: 2 },
      issues: [{ event: 'EXCEPTION_THROWN', line: 2, message: 'DmlException' }],
      limitPeak: { DML: { used: 150, max: 150, line: 2 } }
    });
    expect(result.frames).toEqual([{ name: 'Service', namespace: 'ns', type: 'ApexClass', line: 38 }]);
    expect(result.issues[0]).toMatchObject({ line: 2, message: 'DmlException' });
    expect(result.limitPeak.DML.used).toBe(150);
  });

  it('intersects object, team and deployment filters using type-qualified members', () => {
    const included = { type: 'ValidationRule', name: 'Opportunity.Restrict', status: 'rightOnly' };
    const otherKind = { type: 'CustomField', name: included.name, status: 'leftOnly' };
    const unrelated = { type: 'ValidationRule', name: 'Account.Restrict', status: 'diff' };
    expect(filterLogiComparison([included, otherKind, unrelated], {
      object: 'Opportunity', team: logiMemberKeys([included, otherKind, unrelated]), deployment: logiMemberKeys([included, unrelated])
    })).toEqual([included]);
    expect(filterLogiComparison([{ ...included, status: 'match' }])).toEqual([]);
  });

  it('keeps a partial permission group and missing record access indeterminate', () => {
    const partial = { name: 'Group', verified: false, PermissionsEdit: true };
    const evidence = { action: 'Edit', hasField: true, expectsRecord: true, sourcesComplete: false,
      objectRows: [partial], fieldRows: [partial] };
    expect(summarizeLogiPermissions(evidence)).toEqual({ object: 'unknown', field: 'unknown', record: 'unknown' });
    expect(summarizeLogiPermissions({ ...evidence, objectRows: [{ ...partial, verified: true }], record: { HasEditAccess: false } }))
      .toEqual({ object: 'granted', field: 'unknown', record: 'notGranted' });
    expect(summarizeLogiPermissions({ hasField: true, action: 'Read',
      objectRows: [{ verified: true, PermissionsRead: true, PermissionsViewAllFields: true }] }))
      .toEqual({ object: 'granted', field: 'granted', record: 'notApplicable' });
  });

  it('accepts a separate isolated Apex test draft', () => {
    const code = '@IsTest private class OpportunityServiceTest { @IsTest static void saves() { System.assert(true); } }';
    expect(inspectLogiTestDraft(code, 'OpportunityService')).toEqual({ name: 'OpportunityServiceTest', code });
    expect(inspectLogiTestDraft(code, 'opportunityservicetest')).toBeNull();
    expect(inspectLogiTestDraft(code.replace('@IsTest', '@IsTest(SeeAllData=true)'))).toBeNull();
  });

  it('rebuilds the verified retrieve package and rejects unexpected manifests and destructive content', async () => {
    const members = parseLogiPackageMembers('ApexClass:OpportunityService');
    const xml = buildLogiPackageManifest('ApexClass:OpportunityService', '63.0');
    const files = { 'unpackaged/package.xml': xml, 'unpackaged/classes/OpportunityService.cls': 'public class OpportunityService {}' };
    const zip = await verifyLogiPackageArchive(createMetadataZipBase64(files), members, xml);
    expect(getZipEntries(decodeZipBase64(zip)).map((file) => file.fileName)).toEqual(['package.xml', 'classes/OpportunityService.cls']);
    await expect(verifyLogiPackageArchive(createMetadataZipBase64({ ...files, 'unpackaged/destructiveChanges.xml': '<Package />' }), members, xml))
      .rejects.toThrow('PACKAGE_ARCHIVE_MISMATCH');
    await expect(verifyLogiPackageArchive(createMetadataZipBase64(files), parseLogiPackageMembers('ApexClass:Other'), xml))
      .rejects.toThrow('PACKAGE_ARCHIVE_MISMATCH');
    expect(() => buildLogiPackageManifest('ApexClass:*', '63.0')).toThrow('PACKAGE_MEMBERS');
  });

  it('keeps evidence references while removing Salesforce IDs and masking personal data', () => {
    const { instruction, context } = workflowPrompt('investigate', { scope: ['local'],
      evidence: [{ id: 'E1', label: 'Error', link: { url: 'https://local.example' },
        data: { id: '005000000000001AAA', message: 'contact@example.com / 001000000000001AAA' } }] });
    expect(instruction).toContain('[E1]');
    expect(context.evidence).toMatchObject([{ citation: 'E1', value: { message: '[email] / [salesforce-id]' } }]);
    expect(JSON.stringify(context)).not.toMatch(/005000000000001AAA|001000000000001AAA|local\.example/);
  });
});
