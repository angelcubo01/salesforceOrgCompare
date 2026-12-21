import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../shared/salesforceApi.js', () => ({
  fetchOrgLimits: vi.fn(),
  fetchOrganizationStatus: vi.fn(),
  listRestApiVersions: vi.fn(),
  restQuery: vi.fn(),
  toolingQuery: vi.fn()
}));

import { fetchOrgLimits, fetchOrganizationStatus, listRestApiVersions, restQuery, toolingQuery } from '../shared/salesforceApi.js';
import { HEALTH_MONITOR_SECTIONS, fetchHealthMonitorContext, runHealthMonitorSection } from '../background/healthMonitor.js';

const ORG = { instanceUrl: 'https://cc.example.com', apiVersion: '63.0' };

describe('healthMonitor', () => {
  beforeEach(() => vi.resetAllMocks());

  it('mantiene solo las áreas accionables del diagnóstico', () => {
    expect(HEALTH_MONITOR_SECTIONS).toHaveLength(19);
    expect(HEALTH_MONITOR_SECTIONS.map((section) => section.id)).not.toContain('entitlements');
    expect(HEALTH_MONITOR_SECTIONS.map((section) => section.id)).toEqual(expect.arrayContaining(['users', 'permissions', 'integrations', 'automationDebt']));
    // ids are unique and every one is runnable
    expect(new Set(HEALTH_MONITOR_SECTIONS.map((section) => section.id)).size).toBe(19);
  });

  it('rechaza una sección desconocida en vez de ejecutar algo inesperado, en inglés y sin texto en español', async () => {
    await expect(runHealthMonitorSection(ORG, 'sid', 'nope')).rejects.toThrow('Unknown health section: nope');
  });

  it('cada área que muestra la página tiene un runner, y ninguna falta en el módulo de fondo', () => {
    const pageIds = ['overview', 'limits', 'securityHealth', 'users', 'permissions', 'integrations', 'security', 'async', 'scheduled', 'tests', 'apiVersions', 'licenses', 'packages', 'automation', 'automationDebt', 'objects', 'sharing', 'audit', 'hygiene'];
    expect(HEALTH_MONITOR_SECTIONS.map((section) => section.id).sort()).toEqual([...pageIds].sort());
  });

  it('todas las secciones usan solo consultas de lectura', async () => {
    restQuery.mockResolvedValue([]);
    toolingQuery.mockResolvedValue([]);
    fetchOrgLimits.mockResolvedValue({});
    fetchOrganizationStatus.mockResolvedValue({});
    listRestApiVersions.mockResolvedValue([]);
    for (const section of HEALTH_MONITOR_SECTIONS) await runHealthMonitorSection(ORG, 'sid', section.id);
    const queries = [...restQuery.mock.calls, ...toolingQuery.mock.calls].map((call) => String(call[3]));
    expect(queries.length).toBeGreaterThan(20);
    expect(queries.every((soql) => /^\s*SELECT\b/i.test(soql))).toBe(true);
  });

  it('Usuarios y accesos cuenta activos, inactivos y los que llevan 90 días sin entrar', async () => {
    restQuery
      .mockResolvedValueOnce([{ IsActive: true, total: 40 }, { IsActive: false, total: 12 }])
      .mockResolvedValueOnce([{ total: 7 }])
      .mockResolvedValueOnce([{ Profile: { UserLicense: { Name: 'Salesforce' } }, total: 5 }, { Profile: { UserLicense: { Name: 'Platform' } }, total: 2 }]);
    const { section } = await runHealthMonitorSection(ORG, 'sid', 'users');
    expect(section.metrics).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: 'Usuarios activos', value: 40 }),
      expect.objectContaining({ label: 'Usuarios inactivos', value: 12 }),
      expect.objectContaining({ label: 'Sin acceso en 90 días', value: 7, tone: 'warn' })
    ]));
    expect(section.rows).toContainEqual(['Licencia recuperable', 'Salesforce', 5]);
    expect(String(restQuery.mock.calls[1][3])).toContain('LAST_N_DAYS:90');
  });

  it('Permisos de alto riesgo separa Modify All Data de View All Data y suma las asignaciones activas', async () => {
    restQuery
      .mockResolvedValueOnce([
        { Id: '0PS1', Label: 'Admin', IsOwnedByProfile: true, Profile: { Name: 'System Administrator' }, PermissionsModifyAllData: true, PermissionsViewAllData: true },
        { Id: '0PS2', Label: 'Auditor', IsOwnedByProfile: false, PermissionsModifyAllData: false, PermissionsViewAllData: true }
      ])
      .mockResolvedValueOnce([{ PermissionSetId: '0PS1', total: 3 }, { PermissionSetId: '0PS2', total: 9 }]);
    const { section } = await runHealthMonitorSection(ORG, 'sid', 'permissions');
    expect(section.rows[0]).toEqual(['System Administrator', 'Perfil', 'Modify All Data', 3]);
    expect(section.rows[1]).toEqual(['Auditor', 'Permission set', 'View All Data', 9]);
    expect(section.metrics).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: 'Con Modify All Data', value: 1 }),
      expect.objectContaining({ label: 'Con View All Data', value: 1 }),
      expect.objectContaining({ label: 'Asignaciones activas', value: 12 })
    ]));
  });

  it('Integraciones marca http:// como inseguro y no devuelve la query string del endpoint', async () => {
    restQuery.mockResolvedValueOnce([{ DeveloperName: 'Erp', Endpoint: 'https://erp.example.com/api?token=SECRET' }]);
    toolingQuery.mockResolvedValueOnce([{ SiteName: 'Legacy', EndpointUrl: 'http://legacy.example.com', IsActive: true }, { SiteName: 'Old', EndpointUrl: 'https://old.example.com', IsActive: false }]);
    const { section } = await runHealthMonitorSection(ORG, 'sid', 'integrations');
    expect(section.rows[0]).toEqual(['Remote Site', 'Legacy', 'http://legacy.example.com', 'Inseguro']);
    expect(section.rows).toContainEqual(['Named Credential', 'Erp', 'https://erp.example.com/api', 'HTTPS']);
    expect(section.rows).toContainEqual(['Remote Site', 'Old', 'https://old.example.com', 'Inactivo']);
    expect(JSON.stringify(section)).not.toContain('SECRET');
    expect(section.metrics).toContainEqual(expect.objectContaining({ label: 'Endpoints sin HTTPS', value: 1, tone: 'bad' }));
  });

  it('Deuda de automatización cuenta lo pendiente de migrar a Flow', async () => {
    restQuery.mockResolvedValueOnce([
      { ProcessType: 'Workflow', IsActive: true }, { ProcessType: 'Workflow', IsActive: true }, { ProcessType: 'Workflow', IsActive: false },
      { ProcessType: 'AutoLaunchedFlow', IsActive: false }, { ProcessType: 'AutoLaunchedFlow', IsActive: true }
    ]);
    toolingQuery.mockResolvedValueOnce([{ Id: 'a' }, { Id: 'b' }, { Id: 'c' }]);
    const { section } = await runHealthMonitorSection(ORG, 'sid', 'automationDebt');
    expect(section.metrics).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: 'Pendiente de migrar a Flow', value: 5, tone: 'warn' }),
      expect.objectContaining({ label: 'Process Builder activos', value: 2 }),
      expect.objectContaining({ label: 'Flows inactivos', value: 1 })
    ]));
  });

  it('Configuración de compartición señala los modelos abiertos', async () => {
    restQuery.mockResolvedValueOnce([{ DefaultAccountAccess: 'Read', DefaultContactAccess: 'Edit', DefaultOpportunityAccess: 'None', DefaultCaseAccess: 'ReadEditTransfer', DefaultLeadAccess: 'Read' }]);
    const { section } = await runHealthMonitorSection(ORG, 'sid', 'sharing');
    expect(section.rows).toContainEqual(['Contact', 'Edit', 'Abierto']);
    expect(section.rows).toContainEqual(['Account', 'Read', 'Restringido']);
    expect(section.metrics).toContainEqual(expect.objectContaining({ label: 'Modelos abiertos', value: 2, tone: 'warn' }));
  });

  it('Resumen de objetos agrupa por tipo en vez de volcar todos los objetos', async () => {
    toolingQuery
      .mockResolvedValueOnce([{ QualifiedApiName: 'Account' }, { QualifiedApiName: 'Contact' }, { QualifiedApiName: 'Invoice__c' }, { QualifiedApiName: 'Cfg__mdt' }, { QualifiedApiName: 'Evt__e' }])
      .mockResolvedValueOnce(Array.from({ length: 3 }, () => ({ EntityDefinition: { QualifiedApiName: 'Invoice__c' } })));
    const { section } = await runHealthMonitorSection(ORG, 'sid', 'objects');
    expect(section.rows.length).toBeLessThan(15);
    expect(section.rows).toContainEqual(['Objetos', 'Estándar', 2]);
    expect(section.rows).toContainEqual(['Objetos', 'Personalizados', 1]);
    expect(section.rows).toContainEqual(['Objetos', 'Metadatos personalizados', 1]);
    expect(section.rows).toContainEqual(['Campos personalizados', 'Invoice__c', 3]);
    expect(section.metrics).toContainEqual(expect.objectContaining({ label: 'Objetos', value: 5 }));
  });

  it('una org sin el objeto consultado devuelve "sin datos" y no rompe la ejecución', async () => {
    const missing = new Error("sObject type 'NamedCredential' is not supported");
    restQuery.mockRejectedValue(missing);
    toolingQuery.mockRejectedValue(missing);
    for (const id of ['users', 'permissions', 'integrations', 'automationDebt', 'objects', 'sharing', 'security']) {
      const { section } = await runHealthMonitorSection(ORG, 'sid', id);
      expect(section.rows, id).toEqual([]);
      expect(section.metrics, id).toEqual([]);
      expect(section.note, id).toMatch(/not supported/);
    }
  });

  it('las secciones nuevas se traducen al inglés y al francés', async () => {
    restQuery
      .mockResolvedValueOnce([{ IsActive: true, total: 4 }, { IsActive: false, total: 1 }]).mockResolvedValueOnce([{ total: 2 }]).mockResolvedValueOnce([]);
    const en = await runHealthMonitorSection(ORG, 'sid', 'users', 'en');
    expect(en.section.metrics.map((m) => m.label)).toEqual(['Active users', 'Inactive users', 'No login in 90 days']);
    expect(en.section.columns).toEqual(['Indicator', 'Detail', 'Count']);
    restQuery
      .mockResolvedValueOnce([{ IsActive: true, total: 4 }]).mockResolvedValueOnce([{ total: 0 }]).mockResolvedValueOnce([]);
    const fr = await runHealthMonitorSection(ORG, 'sid', 'users', 'fr');
    expect(fr.section.metrics.map((m) => m.label)).toContain('Utilisateurs actifs');
  });

  it('abre el contexto sin ejecutar llamadas contra Salesforce', async () => {
    const result = await fetchHealthMonitorContext({ id: 'orgA', displayName: 'CC UAT', instanceUrl: 'https://cc.example.com', apiVersion: '63.0' });
    expect(result).toMatchObject({ ok: true, org: { id: 'orgA', name: 'CC UAT', instanceUrl: 'https://cc.example.com' } });
    expect(fetchOrganizationStatus).not.toHaveBeenCalled();
    expect(listRestApiVersions).not.toHaveBeenCalled();
  });

  it('resume los límites y mantiene sus porcentajes para el gráfico', async () => {
    fetchOrgLimits.mockResolvedValue({ DailyApiRequests: { Max: 100, Remaining: 5 }, DataStorageMB: { Max: 1000, Remaining: 700 } });
    const result = await runHealthMonitorSection({ instanceUrl: 'https://cc.example.com', apiVersion: '63.0' }, 'sid', 'limits');
    expect(result.ok).toBe(true);
    expect(result.section.metrics).toEqual(expect.arrayContaining([expect.objectContaining({ label: 'Críticos ≥ 90%', value: 1, tone: 'bad' })]));
    expect(result.section.chart.values).toEqual([95, 30]);
  });

  it('usa los objetos y campos relacionales válidos para riesgos, cobertura y paquetes', async () => {
    toolingQuery
      .mockResolvedValueOnce([{ Score: 64 }])
      .mockResolvedValueOnce([{ Setting: 'TLS', SettingRiskCategory: 'High' }])
      .mockResolvedValueOnce([{ ApexClassOrTrigger: { Name: 'CaseService' }, NumLinesCovered: 8, NumLinesUncovered: 2 }])
      .mockResolvedValueOnce([{ Status: 'Completed', MethodsFailed: 0 }])
      .mockResolvedValueOnce([{ SubscriberPackage: { Name: 'Pkg', NamespacePrefix: 'pkg' }, SubscriberPackageVersion: { Name: '1.0', IsBeta: false } }]);

    const org = { instanceUrl: 'https://cc.example.com', apiVersion: '63.0' };
    await runHealthMonitorSection(org, 'sid', 'securityHealth');
    await runHealthMonitorSection(org, 'sid', 'tests');
    const packages = await runHealthMonitorSection(org, 'sid', 'packages');

    expect(toolingQuery.mock.calls[1][3]).toContain('FROM SecurityHealthCheckRisks');
    expect(toolingQuery.mock.calls[2][3]).toContain('ApexClassOrTrigger.Name');
    expect(toolingQuery.mock.calls[2][3]).not.toContain('Name name');
    expect(toolingQuery.mock.calls[4][3]).toContain('SubscriberPackageVersion.IsBeta');
    expect(packages.section.rows[0]).toEqual(['Pkg', 'pkg', '1.0', 'No']);
  });

  it('consulta el inventario de flows en REST, donde FlowDefinitionView está disponible', async () => {
    restQuery.mockResolvedValueOnce([{ ProcessType: 'AutoLaunchedFlow', IsActive: true }]);
    toolingQuery.mockResolvedValueOnce([]).mockResolvedValueOnce([{ Status: 'Active', total: 2 }]);

    await runHealthMonitorSection({ instanceUrl: 'https://cc.example.com', apiVersion: '63.0' }, 'sid', 'automation');
    expect(restQuery).toHaveBeenCalledWith('https://cc.example.com', 'sid', '63.0', expect.stringContaining('FROM FlowDefinitionView'));
  });
});
