import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  parseApexTestMethodNames,
  parseApexTestMethodNamesFromBody,
  stripLeadingWhileOneJson,
  sourceSignatureFromFiles,
  normalizeApexLogBodyText,
  parseApexLogExecutionContext,
  parseLocalApexLogPreview,
  inferApexLogExecutionFromMetadata,
  mergeApexLogExecutionContext,
  resolveApexLogExecutionContext,
  filterApexTestRunCandidateLogs,
  filterApexTestRunLogsByExecutionType,
  apexLogLocationMatchesTestClass,
  apexLogBodyLooksLikeTestClass,
  pickBestApexLogForTestRun,
  restSoqlQueryPage,
  searchIndex,
  listIndexAll,
  fetchSource,
  fetchSourceListOnly,
  probeApiVersion,
  getSalesforceServerTime,
  resolveApexLogsInWindowLimit,
  queryApexLogsInWindow
} from '../shared/salesforceApi.js';

describe('queryApexLogsInWindow ordering and cursor', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function soqlFor(opts, untilIso = '') {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ done: true, records: [] }), {
      status: 200, headers: { 'Content-Type': 'application/json' }
    }));
    vi.stubGlobal('fetch', fetchMock);
    await queryApexLogsInWindow('https://example.my.salesforce.com', 'sid', '66.0', '2026-12-01T00:00:00.000Z', untilIso, opts);
    return new URL(String(fetchMock.mock.calls[0][0])).searchParams.get('q') || '';
  }

  it('keeps ascending order by default for existing callers', async () => {
    const soql = await soqlFor({ limit: 25 });
    expect(soql).toContain('ORDER BY StartTime ASC LIMIT 25');
  });

  it('orders newest first when requested', async () => {
    const soql = await soqlFor({ limit: 25, newestFirst: true });
    expect(soql).toContain('ORDER BY StartTime DESC LIMIT 25');
  });

  it('uses an exclusive upper bound as a page cursor', async () => {
    const soql = await soqlFor({ limit: 25, newestFirst: true, untilExclusive: true }, '2026-12-03T10:00:00.000Z');
    expect(soql).toContain('StartTime < 2026-12-03T10:00:00.000+0000');
    expect(soql).not.toContain('StartTime <=');
  });

  it('keeps an inclusive upper bound by default', async () => {
    const soql = await soqlFor({ limit: 25 }, '2026-12-03T10:00:00.000Z');
    expect(soql).toContain('StartTime <= 2026-12-03T10:00:00.000+0000');
  });

  it('filters by operation when given', async () => {
    const soql = await soqlFor({ limit: 25, newestFirst: true, operationEquals: '/aura' });
    expect(soql).toContain("Operation = '/aura'");
  });
});

describe('parseApexTestMethodNames', () => {
  it('detecta @IsTest y testMethod', () => {
    const st = {
      methods: [
        { name: 'testFoo', annotations: [{ name: 'IsTest' }] },
        { name: 'legacy', modifiers: ['testMethod'] },
        { name: 'helper', modifiers: ['public'] }
      ]
    };
    expect(parseApexTestMethodNames(st)).toEqual(['legacy', 'testFoo']);
  });

  it('detecta nombres que empiezan por test', () => {
    expect(parseApexTestMethodNames({ methods: [{ name: 'testBar' }] })).toEqual(['testBar']);
  });

  it('parsea SymbolTable en string JSON', () => {
    const st = JSON.stringify({ methods: [{ name: 'testX', annotations: [{ name: 'istest' }] }] });
    expect(parseApexTestMethodNames(st)).toEqual(['testX']);
  });

  it('devuelve [] con JSON inválido', () => {
    expect(parseApexTestMethodNames('not json')).toEqual([]);
  });
});

describe('stripLeadingWhileOneJson', () => {
  it('elimina while(1); al inicio', () => {
    expect(stripLeadingWhileOneJson('while(1);{"ok":true}')).toBe('{"ok":true}');
    expect(stripLeadingWhileOneJson('  while ( 1 ) ;  []')).toBe('[]');
  });
});

describe('sourceSignatureFromFiles', () => {
  it('ordena por fileName y concatena fechas', () => {
    const sig = sourceSignatureFromFiles([
      { fileName: 'b.js', lastModifiedDate: '2' },
      { fileName: 'a.js', lastModifiedDate: '1' }
    ]);
    expect(sig).toBe('a.js\t1\nb.js\t2');
  });
});

describe('apexLogLocationMatchesTestClass', () => {
  it('coincide por igualdad o segmento', () => {
    expect(apexLogLocationMatchesTestClass('MyTest.testMethod', 'MyTest')).toBe(true);
    expect(apexLogLocationMatchesTestClass('ns.MyTest', 'MyTest')).toBe(true);
    expect(apexLogLocationMatchesTestClass('Other', 'MyTest')).toBe(false);
  });

  it('sin className acepta cualquier location', () => {
    expect(apexLogLocationMatchesTestClass('anything', '')).toBe(true);
  });
});

describe('apexLogBodyLooksLikeTestClass', () => {
  it('encuentra el nombre de clase en el cuerpo', () => {
    const body = 'EXECUTION_STARTED\nClass.MyTest.testSomething';
    expect(apexLogBodyLooksLikeTestClass(body, 'MyTest')).toBe(true);
  });

  it('devuelve false sin className o cuerpo', () => {
    expect(apexLogBodyLooksLikeTestClass('log', '')).toBe(false);
    expect(apexLogBodyLooksLikeTestClass(null, 'X')).toBe(false);
  });
});

describe('parseApexLogExecutionContext', () => {
  it('detecta apex://Class/ACTION$Method', () => {
    const parsed = parseApexLogExecutionContext(
      '66.0 APEX_CODE,DEBUG\napex://CC_MyClass/ACTION$runProcess\n...'
    );
    expect(parsed).toEqual({
      logType: 'Apex',
      logName: 'CC_MyClass',
      logMethod: 'runProcess'
    });
  });

  it('detecta Trigger y evento', () => {
    const parsed = parseApexLogExecutionContext(
      'CODE_UNIT_STARTED|[EXTERNAL]|01qxx|CC_MyTrigger on Case trigger event BeforeUpdate'
    );
    expect(parsed).toEqual({
      logType: 'Trigger',
      logName: 'CC_MyTrigger',
      logMethod: 'BeforeUpdate'
    });
  });

  it('normaliza body JSON con campo Body', () => {
    const parsed = parseApexLogExecutionContext(
      JSON.stringify({
        Body: 'CODE_UNIT_STARTED|[EXTERNAL]|01qxx|CC_MyTrigger on Case trigger event BeforeUpdate'
      })
    );
    expect(parsed.logType).toBe('Trigger');
    expect(parsed.logName).toBe('CC_MyTrigger');
  });

  it('devuelve N/A si no hay coincidencia', () => {
    const parsed = parseApexLogExecutionContext('UNRELATED_LINE|foo');
    expect(parsed).toEqual({
      logType: 'N/A',
      logName: 'N/A',
      logMethod: 'N/A'
    });
  });
});

describe('parseLocalApexLogPreview', () => {
  const VALID_LOG = `65.0 APEX_CODE,FINEST;APEX_PROFILING,INFO
10:26:03.0 (14406125)|USER_INFO|[EXTERNAL]|005xx|Test User|GMT+01:00
10:26:03.0 (14450000)|EXECUTION_STARTED
apex://CC_MyClass/ACTION$runProcess
10:26:03.0 (15000000)|CODE_UNIT_STARTED|[EXTERNAL]|01pxx|CC_MyClass.runProcess()
`;

  it('extrae usuario, hora y clase de un Apex debug log válido', () => {
    const parsed = parseLocalApexLogPreview(VALID_LOG);
    expect(parsed.isValid).toBe(true);
    expect(parsed.executionStartTime).toBe('10:26:03.0');
    expect(parsed.user).toEqual({ id: '005xx', name: 'Test User' });
    expect(parsed.logType).toBe('Apex');
    expect(parsed.logName).toBe('CC_MyClass');
    expect(parsed.logMethod).toBe('runProcess');
  });

  it('devuelve isValid false con texto vacío', () => {
    const parsed = parseLocalApexLogPreview('');
    expect(parsed.isValid).toBe(false);
    expect(parsed.user).toBeNull();
    expect(parsed.executionStartTime).toBeNull();
  });

  it('devuelve isValid false sin EXECUTION_STARTED', () => {
    const parsed = parseLocalApexLogPreview('<?xml version="1.0"?><root/>');
    expect(parsed.isValid).toBe(false);
    expect(parsed.executionStartTime).toBeNull();
  });

  it('devuelve isValid false con EXECUTION_STARTED sin timestamp válido', () => {
    const parsed = parseLocalApexLogPreview('INVALID|EXECUTION_STARTED');
    expect(parsed.isValid).toBe(false);
  });
});

describe('inferApexLogExecutionFromMetadata', () => {
  it('usa Location clase.metodo', () => {
    expect(
      inferApexLogExecutionFromMetadata({
        Location: 'CC_MyClass.testMethod',
        Operation: 'ApexTestHandler'
      })
    ).toEqual({
      logType: 'Apex',
      logName: 'CC_MyClass',
      logMethod: 'testMethod'
    });
  });

  it('usa Operation si no hay Location', () => {
    expect(inferApexLogExecutionFromMetadata({ Operation: 'Api' })).toEqual({
      logType: 'Api',
      logName: 'N/A',
      logMethod: 'N/A'
    });
  });
});

describe('resolveApexLogExecutionContext', () => {
  it('prioriza body y rellena huecos con metadata', () => {
    const resolved = resolveApexLogExecutionContext('', {
      Location: 'CC_Fallback.test',
      Operation: 'ApexTestHandler'
    });
    expect(resolved.logName).toBe('CC_Fallback');
    expect(resolved.logMethod).toBe('test');
  });
});

describe('normalizeApexLogBodyText', () => {
  it('extrae Body de JSON', () => {
    expect(normalizeApexLogBodyText('{"Body":"line1\\nline2"}')).toBe('line1\nline2');
  });
});

describe('filterApexTestRunCandidateLogs', () => {
  const jobStart = Date.parse('2024-06-17T10:00:00Z');

  it('excluye logs con StartTime anterior al job', () => {
    const rows = filterApexTestRunCandidateLogs(
      [
        { Id: '1', StartTime: '2024-06-17T09:59:00Z' },
        { Id: '2', StartTime: '2024-06-17T10:00:00Z' },
        { Id: '3', StartTime: '2024-06-17T10:01:00Z' }
      ],
      jobStart
    );
    expect(rows.map((r) => r.Id)).toEqual(['2', '3']);
  });
});

describe('filterApexTestRunLogsByExecutionType', () => {
  it('conserva solo Type Apex', () => {
    const rows = filterApexTestRunLogsByExecutionType([
      { Id: '1', Type: 'Apex', Name: 'MyClass', Method: 'test' },
      { Id: '2', Type: 'Trigger', Name: 'MyTrigger', Method: 'BeforeInsert' }
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].Id).toBe('1');
  });
});

describe('pickBestApexLogForTestRun', () => {
  const createdMs = Date.parse('2024-01-01T10:00:00Z');
  const completedMs = Date.parse('2024-01-01T10:05:00Z');

  it('prioriza Location que coincide con la clase de test', () => {
    const logs = [
      {
        Id: '1',
        StartTime: '2024-01-01T10:02:00Z',
        Operation: 'Api',
        LogLength: 5000,
        LogUserId: '005xx',
        Location: 'Unrelated'
      },
      {
        Id: '2',
        StartTime: '2024-01-01T10:02:00Z',
        Operation: 'ApexTestHandler',
        LogLength: 1000,
        LogUserId: '005xx',
        Location: 'MyTestClass'
      }
    ];
    const best = pickBestApexLogForTestRun(logs, {
      createdById: '005xx',
      createdMs,
      completedMs,
      apexTestClassName: 'MyTestClass'
    });
    expect(best.Id).toBe('2');
  });

  it('devuelve null sin logs', () => {
    expect(pickBestApexLogForTestRun([], {})).toBeNull();
  });
});

describe('restSoqlQueryPage (fetch mock)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('construye path SOQL y devuelve records', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          records: [{ Id: '001' }],
          done: true,
          totalSize: 1
        })
      }))
    );
    const page = await restSoqlQueryPage('https://example.my.salesforce.com', 'sid', '62.0', 'SELECT Id FROM Account');
    expect(page.records).toHaveLength(1);
    expect(page.done).toBe(true);
    expect(page.nextPath).toBeNull();
  });

  it('lanza con mensaje Salesforce en error HTTP', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 401,
        text: async () => '[{"message":"Unauthorized"}]'
      }))
    );
    await expect(
      restSoqlQueryPage('https://example.my.salesforce.com/', 'bad', '62.0', 'SELECT x')
    ).rejects.toThrow('Unauthorized');
  });
});

describe('probeApiVersion', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => [{ version: '60.0' }, { version: '62.0' }]
      }))
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('devuelve la última versión de la lista', async () => {
    const v = await probeApiVersion('https://example.my.salesforce.com', 'sid');
    expect(v).toBe('62.0');
  });
});

describe('parseApexTestMethodNamesFromBody', () => {
  it('recupera métodos @IsTest, testMethod y por convención desde el código', () => {
    const body = `
      @IsTest
      private static void validatesAccount() { System.assert(true); }
      static testMethod void legacyTest() { System.assert(true); }
      private static void testByConvention() { System.assert(true); }
      private static void helper() {}
    `;
    expect(parseApexTestMethodNamesFromBody(body)).toEqual([
      'legacyTest', 'testByConvention', 'validatesAccount'
    ]);
  });

  it('ignora firmas escritas dentro de comentarios o strings', () => {
    const body = `
      // @IsTest static void fakeOne() {}
      /* testMethod void fakeTwo() {} */
      static String helper() { return 'testMethod void fakeThree() {}'; }
      @IsTest static void realTest() {}
    `;
    expect(parseApexTestMethodNamesFromBody(body)).toEqual(['realTest']);
  });
});

describe('ApexClass y ApexTrigger del comparador', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(['ApexClass', 'ApexTrigger'])('usa REST estándar para buscar, listar y cargar %s', async (type) => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      done: true,
      records: [{
        Name: 'ClaseDePrueba',
        Body: 'public class ClaseDePrueba {}',
        LastModifiedDate: '2026-10-28T16:00:00.000+0000',
        LastModifiedBy: { Name: 'Administrador', Username: 'admin@example.com' }
      }]
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    await searchIndex('https://example.my.salesforce.com', 'sid', '66.0', type, 'Prueba');
    await listIndexAll('https://example.my.salesforce.com', 'sid', '66.0', type);
    await fetchSourceListOnly('https://example.my.salesforce.com', 'sid', '66.0', type, { name: 'ClaseDePrueba' });
    await fetchSource('https://example.my.salesforce.com', 'sid', '66.0', type, { name: 'ClaseDePrueba' });

    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls).toHaveLength(4);
    expect(urls).toEqual(expect.arrayContaining([
      expect.stringContaining('/services/data/v66.0/query?')
    ]));
    expect(urls.every((url) => !url.includes('/tooling/'))).toBe(true);
  });
});

describe('getSalesforceServerTime', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lee la hora desde el recurso Versions, sin requerir acceso a /limits', async () => {
    const fetchMock = vi.fn(async () => new Response('[]', {
      status: 200,
      headers: { date: 'Wed, 17 Sep 2026 10:30:00 GMT' }
    }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await getSalesforceServerTime('https://example.my.salesforce.com', 'sid', '63.0');

    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.my.salesforce.com/services/data/',
      expect.objectContaining({ method: 'GET' })
    );
    expect(result.serverNowIso).toBe('2026-09-17T10:30:00.000Z');
  });
});

describe('resolveApexLogsInWindowLimit', () => {
  it('respeta el límite configurado sin capar a 200', () => {
    expect(resolveApexLogsInWindowLimit({ limit: 15_000 })).toBe(15_000);
    expect(resolveApexLogsInWindowLimit({ limit: 500 })).toBe(500);
    expect(resolveApexLogsInWindowLimit({ limit: 200 })).toBe(200);
  });

  it('acota al máximo de plataforma/ajustes', () => {
    expect(resolveApexLogsInWindowLimit({ limit: 99_999 })).toBe(50_000);
    expect(resolveApexLogsInWindowLimit({ limit: 5 })).toBe(10);
  });

  it('usa 80 por defecto cuando no hay límite válido', () => {
    expect(resolveApexLogsInWindowLimit({})).toBe(80);
    expect(resolveApexLogsInWindowLimit({ limit: 0 })).toBe(80);
  });
});

describe('buildActiveUserSearchSoql', () => {
  it('genera LIKE por Name y Username sin ESCAPE', async () => {
    const { buildActiveUserSearchSoql } = await import('../shared/salesforceApi.js');
    const byName = buildActiveUserSearchSoql('Name', 'Angel');
    const byUser = buildActiveUserSearchSoql('Username', 'Angel');
    expect(byName).toMatch(/Name LIKE '%Angel%'/);
    expect(byUser).toMatch(/Username LIKE '%Angel%'/);
    expect(byName).not.toMatch(/ESCAPE/i);
    expect(byUser).not.toMatch(/ESCAPE/i);
  });

  it('elimina comodines LIKE del término', async () => {
    const { buildActiveUserSearchSoql } = await import('../shared/salesforceApi.js');
    expect(buildActiveUserSearchSoql('Name', 'A%ng_el')).toMatch(/LIKE '%Angel%'/);
  });

  it('devuelve null con término demasiado corto', async () => {
    const { buildActiveUserSearchSoql } = await import('../shared/salesforceApi.js');
    expect(buildActiveUserSearchSoql('Name', 'A')).toBeNull();
  });
});
