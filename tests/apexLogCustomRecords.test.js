import { describe, it, expect, vi } from 'vitest';
import {
  normalizeExtensionConfig,
  normalizeApexLogCustomObjects,
  normalizeApexLogCustomFields,
  APEX_LOG_CUSTOM_OBJECTS_MAX
} from '../shared/extensionSettings.js';
import {
  buildCustomLogSoql,
  fetchApexLogCustomRecords,
  readFieldPath,
  CUSTOM_LOG_MAX_RECORDS
} from '../background/apexLogCustomRecords.js';

describe('apexLogCustomObjects setting', () => {
  it('defaults to an empty list when absent (existing saved configs)', () => {
    expect(normalizeExtensionConfig({}).apexLogCustomObjects).toEqual([]);
    expect(normalizeExtensionConfig({ uiTheme: 'light' }).apexLogCustomObjects).toEqual([]);
  });

  it('keeps several objects with their own fields and strips the object prefix', () => {
    const cfg = normalizeExtensionConfig({
      apexLogCustomObjects: [
        { objectApiName: 'Log__c', fields: 'Log__c.Name, Log__c.StackTrace__c, CreatedBy.Name' },
        { objectApiName: 'Nebula_Log__c', fields: ['Message__c'] }
      ]
    });
    expect(cfg.apexLogCustomObjects).toEqual([
      { objectApiName: 'Log__c', fields: ['Name', 'StackTrace__c', 'CreatedBy.Name'] },
      { objectApiName: 'Nebula_Log__c', fields: ['Message__c'] }
    ]);
  });

  it('rejects SOQL injection attempts in object and field names', () => {
    const out = normalizeApexLogCustomObjects([
      { objectApiName: 'Log__c WHERE Id != null', fields: ['Name'] },
      { objectApiName: 'Account', fields: ['Name FROM User --', "Name'", 'Id', 'Name'] }
    ]);
    expect(out).toEqual([{ objectApiName: 'Account', fields: ['Name'] }]);
  });

  it('drops entries without valid fields, duplicates, and caps the list', () => {
    const many = Array.from({ length: APEX_LOG_CUSTOM_OBJECTS_MAX + 3 }, (_, i) => ({
      objectApiName: `Log${i}__c`,
      fields: ['Name']
    }));
    expect(normalizeApexLogCustomObjects(many)).toHaveLength(APEX_LOG_CUSTOM_OBJECTS_MAX);
    expect(
      normalizeApexLogCustomObjects([
        { objectApiName: 'Log__c', fields: [] },
        { objectApiName: 'A__c', fields: ['Name'] },
        { objectApiName: 'a__c', fields: ['Name'] }
      ])
    ).toEqual([{ objectApiName: 'A__c', fields: ['Name'] }]);
    expect(normalizeApexLogCustomObjects('nope')).toEqual([]);
  });

  it('parses newline/semicolon separated field text', () => {
    expect(normalizeApexLogCustomFields('Name\nMessage__c; Level__c', 'Log__c')).toEqual([
      'Name',
      'Message__c',
      'Level__c'
    ]);
  });
});

describe('fetchApexLogCustomRecords', () => {
  const objects = [
    { objectApiName: 'Log__c', fields: ['Name', 'StackTrace__c', 'CreatedBy.Name'] },
    { objectApiName: 'Broken__c', fields: ['Name'] }
  ];

  it('queries each object inside the ApexLog time window and maps values', async () => {
    const toolingQuery = vi.fn(async () => [
      { Id: '07L000000000001AAA', StartTime: '2026-01-10T10:00:00.000+0000', DurationMilliseconds: 2000, LogUserId: '005000000000001AAA' }
    ]);
    const query = vi.fn(async (soql) => {
      if (soql.includes('FROM Broken__c')) throw new Error('<b>No such column</b> Name');
      return [
        {
          Id: 'a00000000000001AAA',
          CreatedDate: '2026-01-10T10:00:01.000+0000',
          CreatedById: '005000000000001',
          Name: 'LOG-1',
          StackTrace__c: 'Class.Foo.bar: line 3',
          CreatedBy: { Name: 'Ada' }
        },
        { Id: 'a00000000000002AAA', CreatedDate: '2026-01-10T10:00:02.000+0000', CreatedById: '005000000000009AAA', Name: 'LOG-2' }
      ];
    });
    const res = await fetchApexLogCustomRecords({ logId: '07L000000000001AAA', objects, query, toolingQuery });
    const logSoql = query.mock.calls.find(([s]) => s.includes('FROM Log__c'))[0];
    expect(logSoql).toContain('CreatedDate >= 2026-01-10T09:59:59Z');
    expect(logSoql).toContain('CreatedDate <= 2026-01-10T10:01:02Z');
    expect(res.objects[0].records).toHaveLength(2);
    expect(res.objects[0].records[0]).toMatchObject({
      sameUser: true,
      values: { Name: 'LOG-1', StackTrace__c: 'Class.Foo.bar: line 3', 'CreatedBy.Name': 'Ada' }
    });
    expect(res.objects[0].records[1].sameUser).toBe(false);
    expect(res.objects[1].records).toEqual([]);
    expect(res.objects[1].error).toBe('No such column Name');
  });

  it('marks results as truncated past the record cap', async () => {
    const rows = Array.from({ length: CUSTOM_LOG_MAX_RECORDS + 1 }, (_, i) => ({ Id: `a0${i}`, Name: `L${i}` }));
    const res = await fetchApexLogCustomRecords({
      logId: '07L000000000001AAA',
      objects: [objects[0]],
      query: async () => rows,
      toolingQuery: async () => [{ StartTime: '2026-01-10T10:00:00.000Z', DurationMilliseconds: 0 }]
    });
    expect(res.objects[0].truncated).toBe(true);
    expect(res.objects[0].records).toHaveLength(CUSTOM_LOG_MAX_RECORDS);
  });

  it('fails clearly when the ApexLog no longer exists', async () => {
    await expect(
      fetchApexLogCustomRecords({
        logId: '07L000000000001AAA',
        objects,
        query: async () => [],
        toolingQuery: async () => []
      })
    ).rejects.toThrow('ApexLog not found');
  });

  it('builds SOQL without duplicating base columns', () => {
    const soql = buildCustomLogSoql(
      { objectApiName: 'Log__c', fields: ['Name', 'createddate'] },
      new Date('2026-01-10T10:00:00Z'),
      new Date('2026-01-10T10:01:00Z')
    );
    expect(soql).toMatch(/^SELECT Id, CreatedDate, CreatedById, Name FROM Log__c WHERE/);
  });

  it('reads relationship paths case-insensitively', () => {
    expect(readFieldPath({ CreatedBy: { Name: 'Ada' } }, 'createdby.name')).toBe('Ada');
    expect(readFieldPath({ CreatedBy: null }, 'CreatedBy.Name')).toBeNull();
  });
});

import { extractCustomLogObjectsFromLog } from '../shared/apexLogCustomObjectParser.js';
import { mergeCustomLogSources } from '../code/lib/apexLogViewer/customLogsView.js';

describe('extractCustomLogObjectsFromLog', () => {
  const cfg = [{ objectApiName: 'Acme_Log__c', fields: ['Apex_Class__c', 'Apex_Stack_Trace__c', 'num_Line__c'] }];
  const log = [
    '65.0 APEX_CODE,FINEST',
    '10:00:00.1 (100)|VARIABLE_SCOPE_BEGIN|[10]|log|Acme_Log__c|true|false',
    '10:00:00.1 (110)|VARIABLE_ASSIGNMENT|[10]|log|{}|0xaaa',
    '10:00:00.1 (120)|VARIABLE_ASSIGNMENT|[11]|this.Apex_Class__c|"MyHandler"|0xaaa',
    '10:00:00.1 (130)|VARIABLE_ASSIGNMENT|[12]|this.Apex_Stack_Trace__c|"Class.MyHandler (320 more) ..."|0xaaa',
    '10:00:00.1 (140)|VARIABLE_ASSIGNMENT|[13]|this.num_Line__c|"88"|0xaaa',
    '10:00:00.1 (150)|VARIABLE_ASSIGNMENT|[14]|this.Other__c|"ignored"|0xaaa',
    '10:00:00.2 (200)|VARIABLE_SCOPE_BEGIN|[10]|log|Acme_Log__c|true|false',
    '10:00:00.2 (210)|VARIABLE_ASSIGNMENT|[10]|log|{}|0xbbb',
    '10:00:00.2 (220)|VARIABLE_ASSIGNMENT|[11]|this.Apex_Class__c|"Other|Pipe"|0xbbb',
    '10:00:00.3 (300)|VARIABLE_SCOPE_BEGIN|[20]|acc|Account|true|false',
    '10:00:00.3 (310)|VARIABLE_ASSIGNMENT|[20]|acc|{}|0xccc',
    '10:00:00.3 (320)|VARIABLE_ASSIGNMENT|[21]|this.Apex_Class__c|"NotALog"|0xccc',
    '10:00:00.4 (400)|VARIABLE_SCOPE_BEGIN|[30]|EvtLog|Acme_Log__c|true|false',
    '10:00:00.4 (410)|VARIABLE_ASSIGNMENT|[30]|EvtLog|{"Apex_Class__c":"FromJson","num_Line__c":7.0}|0xddd'
  ].join('\n');

  it('rebuilds records per object address and keeps only configured fields', () => {
    const [res] = extractCustomLogObjectsFromLog(log, cfg);
    expect(res.source).toBe('log');
    expect(res.records).toHaveLength(3);
    expect(res.records[0]).toMatchObject({
      line: 3,
      time: '10:00:00.1',
      values: { Apex_Class__c: 'MyHandler', num_Line__c: '88' },
      truncatedFields: ['Apex_Stack_Trace__c']
    });
    expect(res.records[0].values).not.toHaveProperty('Other__c');
    expect(res.records[1].values.Apex_Class__c).toBe('Other|Pipe');
    expect(res.records[2].values).toMatchObject({ Apex_Class__c: 'FromJson', num_Line__c: '7' });
  });

  it('ignores other types and logs without variable output', () => {
    expect(extractCustomLogObjectsFromLog('65.0 APEX_CODE,DEBUG\n10:00:00.1 (1)|EXECUTION_STARTED', cfg)[0].records).toEqual([]);
    expect(extractCustomLogObjectsFromLog(log, [])).toEqual([]);
  });

  it('prefers org records and falls back to the log when the org has none', () => {
    const fromLog = extractCustomLogObjectsFromLog(log, cfg);
    const orgEmpty = [{ objectApiName: 'Acme_Log__c', fields: cfg[0].fields, records: [], truncated: false, error: '' }];
    expect(mergeCustomLogSources(orgEmpty, fromLog)[0].source).toBe('log');
    const orgFull = [{ ...orgEmpty[0], records: [{ id: 'a01', createdDate: '', sameUser: true, values: {} }] }];
    const merged = mergeCustomLogSources(orgFull, fromLog)[0];
    expect(merged.source).toBe('org');
    expect(merged.records).toHaveLength(1);
    // Un fallo de consulta tampoco debe dejar la vista vacía si el log trae los valores.
    const orgError = [{ ...orgEmpty[0], error: 'No such column' }];
    expect(mergeCustomLogSources(orgError, fromLog)[0].source).toBe('log');
  });
});
