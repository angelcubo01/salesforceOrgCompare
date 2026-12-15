import { beforeEach, describe, expect, it, vi } from 'vitest';
import { compareWorkflowMetadataBatch, listWorkflowChoices, listWorkflowComparison } from '../background/logi/logiWorkflowSalesforce.js';
import { compareRestMemberBatch, listMembersForMetadataType } from '../shared/metadataTypeCompareApi.js';
import { describeMetadata } from '../shared/metadataRetrieve.js';
import { toolingQuery, toolingQueryAll } from '../shared/salesforceApi.js';

vi.mock('../shared/metadataRetrieve.js', async (original) => ({ ...await original(), describeMetadata: vi.fn() }));
vi.mock('../shared/metadataTypeCompareApi.js', async (original) => ({
  ...await original(), listMembersForMetadataType: vi.fn(), compareRestMemberBatch: vi.fn()
}));
vi.mock('../shared/salesforceApi.js', async (original) => ({ ...await original(), toolingQuery: vi.fn(), toolingQueryAll: vi.fn() }));

const source = { org: { id: 'sandbox', apiVersion: '63.0', instanceUrl: 'https://sandbox.example' }, sid: 'origin-session' };
const target = { org: { id: 'production', apiVersion: '63.0', instanceUrl: 'https://production.example' }, sid: 'target-session' };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(describeMetadata).mockImplementation(async (url) => [
    { xmlName: 'CustomObject' }, { xmlName: 'ApexClass' }, ...(url === source.org.instanceUrl ? [{ xmlName: 'SourceOnly' }] : [])
  ]);
});

describe('Salesforce-backed workflow choices and comparisons', () => {
  it('escapes component search terms once for SOQL LIKE', async () => {
    vi.mocked(toolingQuery).mockResolvedValue([]);
    for (const [query, expected] of [
      ['cc_', "'%cc\\_%'"],
      ['cc%', "'%cc\\%%'"],
      ["a'b", "'%a\\'b%'"],
      ['cc\\_', "'%cc\\\\\\_%'"]
    ]) {
      await listWorkflowChoices(source, null, { kind: 'components', componentType: 'ApexClass', query });
      expect(vi.mocked(toolingQuery).mock.lastCall[3]).toBe(
        `SELECT Id, Name, NamespacePrefix FROM ApexClass WHERE Name LIKE ${expected} ORDER BY Name LIMIT 30`
      );
    }
  });

  it('offers metadata supported by both selected orgs', async () => {
    const choices = await listWorkflowChoices(source, target, { kind: 'metadataTypes' });
    expect(choices.map(({ id }) => id)).toEqual(['CustomObject', 'ApexClass', 'ValidationRule']);
  });

  it('uses listings as evidence of absence and marks failed shared reads as partial', async () => {
    vi.mocked(listMembersForMetadataType).mockResolvedValueOnce(['Common', 'SourceOnly'])
      .mockResolvedValueOnce(['Common', 'TargetOnly']);
    const listing = await listWorkflowComparison(source, target, 'ApexClass');
    expect(listing.common).toEqual(['Common']);
    expect(listing.rows).toEqual([
      { type: 'ApexClass', name: 'SourceOnly', status: 'leftOnly' },
      { type: 'ApexClass', name: 'TargetOnly', status: 'rightOnly' }
    ]);
    vi.mocked(compareRestMemberBatch).mockResolvedValue(new Map([['Common', { status: 'rightOnly' }]]));
    const result = await compareWorkflowMetadataBatch(source, target, 'ApexClass', listing.common);
    expect(result).toMatchObject({ partial: true, rows: [{ name: 'Common', status: 'error' }] });
  });

  it('reads the content of a shared validation rule through Tooling API', async () => {
    const rule = { Id: '03d000000000001AAA', ValidationName: 'Required', EntityDefinition: { QualifiedApiName: 'Opportunity' } };
    vi.mocked(toolingQueryAll).mockResolvedValue([rule]);
    vi.mocked(toolingQuery).mockImplementation(async (url) => [
      { Metadata: { active: url === target.org.instanceUrl, errorConditionFormula: 'ISBLANK(Name)' } }
    ]);
    const listing = await listWorkflowComparison(source, target, 'ValidationRule');
    expect(listing.common).toEqual(['Opportunity.Required']);
    const result = await compareWorkflowMetadataBatch(source, target, 'ValidationRule', listing.common);
    expect(result).toMatchObject({ partial: false, rows: [{ name: 'Opportunity.Required', status: 'diff' }] });
  });
});
