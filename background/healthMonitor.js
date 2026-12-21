import { externalGroup } from '../shared/i18n/external.js';
import {
  fetchOrgLimits,
  fetchOrganizationStatus,
  listRestApiVersions,
  restQuery,
  toolingQuery
} from '../shared/salesforceApi.js';

const SECTION_IDS = [
  'overview', 'limits', 'securityHealth', 'users', 'permissions', 'integrations', 'security', 'async', 'scheduled', 'tests', 'apiVersions',
  'licenses', 'packages', 'automation', 'automationDebt', 'objects', 'sharing', 'audit', 'hygiene'
];

export const HEALTH_MONITOR_SECTIONS = [
  ['overview', 'Infraestructura', 'Estado de instancia'], ['limits', 'Infraestructura', 'Límites y almacenamiento'],
  ['securityHealth', 'Seguridad', 'Security Health Check'], ['users', 'Seguridad', 'Usuarios y accesos'], ['permissions', 'Seguridad', 'Permisos de alto riesgo'],
  ['integrations', 'Seguridad', 'Integraciones y endpoints'], ['security', 'Seguridad', 'Actividad de acceso'], ['async', 'Operaciones', 'Trabajos asíncronos'],
  ['scheduled', 'Operaciones', 'Apex programado'], ['tests', 'Calidad de código', 'Cobertura Apex'],
  ['apiVersions', 'Calidad de código', 'Versiones API'], ['licenses', 'Licencias', 'Uso de licencias'],
  ['packages', 'Licencias', 'Paquetes instalados'], ['automation', 'Automatización', 'Automatizaciones'],
  ['automationDebt', 'Automatización', 'Deuda de automatización'], ['objects', 'Metadatos', 'Resumen de objetos'], ['sharing', 'Metadatos', 'Configuración de compartición'],
  ['audit', 'Operaciones', 'Setup Audit Trail'], ['hygiene', 'Metadatos', 'Higiene de la organización']
].map(([id, group, title]) => ({ id, group, title }));

function number(value) { return Number(value || 0); }
function percent(value, max) { return max > 0 ? Math.round((value / max) * 100) : 0; }
function asError(error) { return String(error?.message || error || ''); }
function table(columns, rows, metrics = [], chart = null, note = '') { return { columns, rows, metrics, chart, note }; }
async function safe(task) { try { return { value: await task(), error: '' }; } catch (error) { return { value: null, error: asError(error) }; } }
const EN = {
  'Dato':'Data', 'Valor':'Value', 'Organización':'Organization', 'Instancia':'Instance', 'Tipo':'Type', 'Límite':'Limit', 'Usado':'Used', 'Restante':'Remaining', 'Máximo':'Maximum', '% uso':'% used', 'Métrica':'Metric', 'Inicio':'Start', 'Fin':'End', 'Grupo':'Group', 'Ajuste':'Setting', 'Nivel':'Level', 'Valor org.':'Org value', 'Estándar':'Standard', 'Estado':'Status', 'Cantidad':'Count', 'Clase / trigger':'Class / trigger', 'Cubiertas':'Covered', 'No cubiertas':'Uncovered', 'Cobertura':'Coverage', 'Versión API':'API version', 'Componentes':'Components', 'Licencia':'License', 'Usadas':'Used', 'Total':'Total', 'Paquete':'Package', 'Namespace':'Namespace', 'Versión':'Version', 'Beta':'Beta', 'Automatización':'Automation', 'API name':'API name', 'Etiqueta':'Label', 'Personalizable':'Customizable', 'Modelo de compartición':'Sharing model', 'Fecha':'Date', 'Usuario':'User', 'Acción':'Action', 'Sección':'Section', 'Detalle':'Detail', 'Señal':'Signal', 'Indicador':'Indicator',
  'Sí':'Yes', 'No':'No', 'Activo':'Active', 'Inactivo':'Inactive', 'Válidas':'Valid', 'No válidas':'Invalid', 'Configuradas':'Configured', 'No disponible':'Not available', 'Consultas correctas':'Successful queries', 'Límites medidos':'Limits measured', 'Críticos ≥ 90%':'Critical ≥ 90%', 'Avisos ≥ 75%':'Warnings ≥ 75%', 'Métricas disponibles':'Available metrics', 'Puntuación':'Score', 'Riesgos':'Risks', 'Estados':'Statuses', 'Fallidos / abortados':'Failed / aborted', 'Fallidos / abortados (7 días)':'Failed / aborted (7 days)', 'Jobs':'Jobs', 'Con error':'With errors', 'Cobertura global':'Overall coverage', 'Último run':'Latest run', 'Fallos último run':'Latest run failures', 'API más reciente usada':'Latest API version used', 'Tipos':'Types', 'Licencias usadas':'Licenses used', 'Paquetes':'Packages', 'Licencias de paquete/PSL':'Package / PSL licenses', 'Licencias ≥ 90%':'Licenses ≥ 90%', 'Flows':'Flows', 'Triggers':'Triggers', 'Workflow rules':'Workflow rules', 'Objetos':'Objects', 'Custom objects':'Custom objects', 'Eventos mostrados':'Events shown', 'Estados de login':'Login statuses', 'Connected apps':'Connected apps', 'Clases no válidas':'Invalid classes', 'Trace flags activos':'Active trace flags', 'Líneas':'Lines'
};
function toEnglish(value) { if (typeof value !== 'string') return value; return EN[value] || externalGroup('en', 'healthResult')[value] || value; }
function localizeResult(result, locale) {
  if (locale !== 'en' && locale !== 'fr') return result;
  const translate = locale === 'fr' ? (value) => externalGroup('fr', 'healthResult')[value] || value : toEnglish;
  return {
    ...result,
    columns: (result.columns || []).map(translate),
    rows: (result.rows || []).map((row) => row.map(translate)),
    metrics: (result.metrics || []).map((metric) => ({ ...metric, label: translate(metric.label), ...(locale === 'fr' ? { sourceLabel: metric.label } : {}) })),
    chart: result.chart ? { ...result.chart, labels: (result.chart.labels || []).map(translate), suffix: translate(result.chart.suffix) } : result.chart,
    note: result.note === 'Salesforce solo expone esta información cuando la funcionalidad está disponible en la organización.' ? 'Salesforce exposes this information only when the feature is available in the organization.' : typeof result.note === 'string' ? result.note.split(' · ').map(translate).join(' · ') : result.note
  };
}
function limitRows(limits) {
  return Object.entries(limits || {}).map(([name, item]) => {
    const max = number(item?.Max); const remaining = number(item?.Remaining); const used = Math.max(0, max - remaining);
    return { name, max, remaining, used, percent: percent(used, max) };
  }).filter((row) => row.max > 0).sort((a, b) => b.percent - a.percent || a.name.localeCompare(b.name));
}

async function overview(ctx) {
  const [org, versions] = await Promise.all([safe(() => fetchOrganizationStatus(ctx.instanceUrl, ctx.sid, ctx.apiVersion)), safe(() => listRestApiVersions(ctx.instanceUrl, ctx.sid))]);
  const value = org.value || {};
  return table(['Dato', 'Valor'], [
    ['Organización', value.name || '—'], ['Instancia', value.instanceName || '—'], ['Tipo', value.organizationType || '—'],
    ['Sandbox', value.isSandbox ? 'Sí' : 'No'], ['API configurada', ctx.apiVersion], ['API máxima', Array.isArray(versions.value) ? versions.value.at(-1) || '—' : '—']
  ], [{ label: 'Consultas correctas', value: [org, versions].filter((r) => r.value).length, tone: 'good' }], null, [org.error, versions.error].filter(Boolean).join(' · '));
}
async function limits(ctx) {
  const result = await safe(() => fetchOrgLimits(ctx.instanceUrl, ctx.sid, ctx.apiVersion)); const rows = limitRows(result.value).slice(0, 60);
  const critical = rows.filter((row) => row.percent >= 90).length; const warning = rows.filter((row) => row.percent >= 75 && row.percent < 90).length;
  return table(['Límite', 'Usado', 'Restante', 'Máximo', '% uso'], rows.map((row) => [row.name, row.used, row.remaining, row.max, `${row.percent}%`]), [
    { label: 'Límites medidos', value: rows.length }, { label: 'Críticos ≥ 90%', value: critical, tone: critical ? 'bad' : 'good' }, { label: 'Avisos ≥ 75%', value: warning, tone: warning ? 'warn' : 'good' }
  ], { labels: rows.slice(0, 12).map((row) => row.name), values: rows.slice(0, 12).map((row) => row.percent), suffix: '%' }, result.error);
}
async function securityHealth(ctx) {
  const [score, risks] = await Promise.all([
    safe(() => toolingQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT Id, Score, CustomBaselineId FROM SecurityHealthCheck LIMIT 1')),
    safe(() => toolingQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT Id, RiskType, Setting, SettingGroup, OrgValue, StandardValue, SettingRiskCategory FROM SecurityHealthCheckRisks LIMIT 200'))
  ]);
  const riskRows = risks.value || []; const scoreValue = number(score.value?.[0]?.Score);
  return table(['Grupo', 'Ajuste', 'Nivel', 'Valor org.', 'Estándar'], riskRows.map((row) => [row.SettingGroup, row.Setting, row.SettingRiskCategory || row.RiskType, row.OrgValue, row.StandardValue]), [
    { label: 'Puntuación', value: score.value?.length ? `${scoreValue}%` : 'No disponible', tone: scoreValue >= 80 ? 'good' : scoreValue >= 50 ? 'warn' : 'bad' }, { label: 'Riesgos', value: riskRows.length }
  ], null, [score.error, risks.error].filter(Boolean).join(' · '));
}
async function asyncJobs(ctx) {
  const result = await safe(() => restQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, "SELECT JobType, Status, COUNT(Id) total FROM AsyncApexJob WHERE CreatedDate = LAST_N_DAYS:7 GROUP BY JobType, Status ORDER BY JobType, Status"));
  const rows = result.value || []; const failed = rows.filter((r) => ['Failed', 'Aborted'].includes(r.Status)).reduce((sum, r) => sum + number(r.total), 0);
  return table(['Tipo', 'Estado', 'Cantidad'], rows.map((r) => [r.JobType, r.Status, r.total]), [{ label: 'Estados', value: rows.length }, { label: 'Fallidos / abortados (7 días)', value: failed, tone: failed ? 'bad' : 'good' }], { labels: rows.slice(0, 12).map((r) => `${r.JobType} · ${r.Status}`), values: rows.slice(0, 12).map((r) => number(r.total)) }, result.error);
}
async function scheduled(ctx) {
  const result = await safe(() => restQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, "SELECT State, CronJobDetail.JobType, COUNT(Id) total FROM CronTrigger WHERE State IN ('WAITING', 'ACQUIRED', 'BLOCKED', 'ERROR') GROUP BY State, CronJobDetail.JobType ORDER BY State"));
  const rows = result.value || []; const blocked = rows.filter((r) => ['ERROR', 'BLOCKED'].includes(String(r.State).toUpperCase())).reduce((sum, r) => sum + number(r.total), 0);
  return table(['Tipo', 'Estado', 'Cantidad'], rows.map((r) => [r.CronJobDetail?.JobType || '—', r.State, r.total]), [{ label: 'Jobs', value: rows.reduce((sum, r) => sum + number(r.total), 0) }, { label: 'Con error', value: blocked, tone: blocked ? 'bad' : 'good' }], null, result.error);
}
async function tests(ctx) {
  const [coverageResult, latestRun] = await Promise.all([
    safe(() => toolingQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT ApexClassOrTrigger.Name, NumLinesCovered, NumLinesUncovered FROM ApexCodeCoverageAggregate ORDER BY ApexClassOrTrigger.Name')),
    safe(() => toolingQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT Status, MethodsEnqueued, MethodsCompleted, MethodsFailed, StartTime FROM ApexTestRunResult ORDER BY StartTime DESC LIMIT 1'))
  ]);
  const rows = coverageResult.value || []; const run = latestRun.value?.[0]; const covered = rows.reduce((sum, r) => sum + number(r.NumLinesCovered), 0); const uncovered = rows.reduce((sum, r) => sum + number(r.NumLinesUncovered), 0); const coverage = percent(covered, covered + uncovered);
  return table(['Clase / trigger', 'Cubiertas', 'No cubiertas', 'Cobertura'], rows.map((r) => { const total = number(r.NumLinesCovered) + number(r.NumLinesUncovered); return [r.ApexClassOrTrigger?.Name || '—', r.NumLinesCovered, r.NumLinesUncovered, `${percent(number(r.NumLinesCovered), total)}%`]; }), [{ label: 'Cobertura global', value: `${coverage}%`, tone: coverage >= 75 ? 'good' : 'bad' }, { label: 'Componentes', value: rows.length }, { label: 'Último run', value: run?.Status || 'No disponible', tone: run?.MethodsFailed ? 'bad' : 'good' }, { label: 'Fallos último run', value: number(run?.MethodsFailed), tone: number(run?.MethodsFailed) ? 'bad' : 'good' }], { labels: ['Cubiertas', 'No cubiertas'], values: [covered, uncovered], suffix: ' líneas' }, [coverageResult.error, latestRun.error].filter(Boolean).join(' · '));
}
async function apiVersions(ctx) {
  const [classes, triggers] = await Promise.all([safe(() => toolingQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT ApiVersion FROM ApexClass')), safe(() => toolingQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT ApiVersion FROM ApexTrigger'))]);
  const byVersion = new Map(); for (const row of [...(classes.value || []), ...(triggers.value || [])]) byVersion.set(String(row.ApiVersion), (byVersion.get(String(row.ApiVersion)) || 0) + 1);
  const rows = [...byVersion.entries()].sort((a, b) => number(a[0]) - number(b[0])); const current = Math.max(...rows.map((r) => number(r[0])), 0);
  return table(['Versión API', 'Componentes'], rows.map(([version, count]) => [version, count]), [{ label: 'Componentes', value: rows.reduce((s, [, count]) => s + count, 0) }, { label: 'API más reciente usada', value: current || '—' }], { labels: rows.map(([v]) => v), values: rows.map(([, c]) => c) }, [classes.error, triggers.error].filter(Boolean).join(' · '));
}
async function licenses(ctx) {
  const result = await safe(() => restQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT Name, TotalLicenses, UsedLicenses, Status FROM UserLicense ORDER BY Name'));
  const rows = result.value || [];
  return table(['Licencia', 'Usadas', 'Total', '% uso', 'Estado'], rows.map((r) => [r.Name, r.UsedLicenses, r.TotalLicenses, `${percent(number(r.UsedLicenses), number(r.TotalLicenses))}%`, r.Status]), [{ label: 'Tipos', value: rows.length }, { label: 'Licencias usadas', value: rows.reduce((s, r) => s + number(r.UsedLicenses), 0) }], { labels: rows.slice(0, 12).map((r) => r.Name), values: rows.slice(0, 12).map((r) => percent(number(r.UsedLicenses), number(r.TotalLicenses))), suffix: '%' }, result.error);
}
async function packages(ctx) {
  const [installed, packageLicenses, psLicenses] = await Promise.all([
    safe(() => toolingQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT Id, SubscriberPackage.Name, SubscriberPackage.NamespacePrefix, SubscriberPackageVersion.Name, SubscriberPackageVersion.IsBeta FROM InstalledSubscriberPackage ORDER BY SubscriberPackage.Name')),
    safe(() => restQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT NamespacePrefix, AllowedLicenses, UsedLicenses, ExpirationDate, Status FROM PackageLicense ORDER BY NamespacePrefix')),
    safe(() => restQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT MasterLabel, TotalLicenses, UsedLicenses, Status, ExpirationDate FROM PermissionSetLicense ORDER BY MasterLabel'))
  ]);
  const rows = installed.value || []; const licenseRows = [...(packageLicenses.value || []), ...(psLicenses.value || [])]; const nearLimit = licenseRows.filter((row) => percent(number(row.UsedLicenses), number(row.AllowedLicenses || row.TotalLicenses)) >= 90).length;
  return table(['Paquete', 'Namespace', 'Versión', 'Beta'], rows.map((r) => [r.SubscriberPackage?.Name || '—', r.SubscriberPackage?.NamespacePrefix || '—', r.SubscriberPackageVersion?.Name || '—', r.SubscriberPackageVersion?.IsBeta ? 'Sí' : 'No']), [{ label: 'Paquetes', value: rows.length }, { label: 'Licencias de paquete/PSL', value: licenseRows.length }, { label: 'Licencias ≥ 90%', value: nearLimit, tone: nearLimit ? 'warn' : 'good' }], null, [installed.error, packageLicenses.error, psLicenses.error].filter(Boolean).join(' · '));
}
async function automation(ctx) {
  const [flows, workflows, triggers] = await Promise.all([
    safe(() => restQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT ProcessType, IsActive FROM FlowDefinitionView')),
    safe(() => toolingQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT Id FROM WorkflowRule LIMIT 2000')),
    safe(() => toolingQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT Status, COUNT(Id) total FROM ApexTrigger GROUP BY Status'))
  ]);
  const flowRows = flows.value || []; const triggerRows = triggers.value || [];
  return table(['Automatización', 'Estado', 'Cantidad'], [
    ...[...flowRows.reduce((summary, row) => { const key = `${row.ProcessType || '—'}|${row.IsActive ? 'Activo' : 'Inactivo'}`; summary.set(key, (summary.get(key) || 0) + 1); return summary; }, new Map()).entries()].map(([key, total]) => { const [type, status] = key.split('|'); return [`Flow · ${type}`, status, total]; }),
    ...triggerRows.map((r) => ['Apex Trigger', r.Status || '—', r.total]), ['Workflow Rules', 'Configuradas', (workflows.value || []).length]
  ], [{ label: 'Flows', value: flowRows.length }, { label: 'Triggers', value: triggerRows.reduce((s, r) => s + number(r.total), 0) }, { label: 'Workflow rules', value: (workflows.value || []).length }], null, [flows.error, workflows.error, triggers.error].filter(Boolean).join(' · '));
}
async function objects(ctx) {
  const [entities, fields] = await Promise.all([
    safe(() => toolingQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT QualifiedApiName FROM EntityDefinition WHERE IsCustomSetting = false ORDER BY QualifiedApiName LIMIT 2000')),
    safe(() => toolingQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT EntityDefinition.QualifiedApiName FROM CustomField LIMIT 2000'))
  ]);
  const names = (entities.value || []).map((r) => String(r.QualifiedApiName || ''));
  if (!names.length) return table(['Indicador', 'Detalle', 'Cantidad'], [], [], null, entities.error || 'No disponible');
  const kind = (name) => (name.endsWith('__mdt') ? 'Metadatos personalizados' : name.endsWith('__e') ? 'Eventos de plataforma' : name.endsWith('__x') ? 'Objetos externos' : name.endsWith('__b') ? 'Big objects' : name.endsWith('__c') ? 'Personalizados' : 'Estándar');
  const byKind = new Map(); for (const name of names) byKind.set(kind(name), (byKind.get(kind(name)) || 0) + 1);
  const perObject = new Map(); for (const row of fields.value || []) { const owner = row.EntityDefinition?.QualifiedApiName; if (owner) perObject.set(owner, (perObject.get(owner) || 0) + 1); }
  const top = [...perObject.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10);
  const heavy = [...perObject.values()].filter((count) => count >= 400).length;
  const partial = (fields.value || []).length >= 2000;
  const note = [entities.error, fields.error, partial ? 'Recuento de campos sobre una muestra de 2000 campos personalizados.' : ''].filter(Boolean).join(' · ');
  return table(['Indicador', 'Detalle', 'Cantidad'], [
    ...[...byKind.entries()].map(([label, count]) => ['Objetos', label, count]),
    ...top.map(([name, count]) => ['Campos personalizados', name, count])
  ], [
    { label: 'Objetos', value: names.length }, { label: 'Custom objects', value: byKind.get('Personalizados') || 0 },
    { label: 'Objetos con ≥ 400 campos', value: fields.value ? heavy : 'No disponible', tone: heavy ? 'warn' : 'good' }
  ], top.length ? { labels: top.map(([name]) => name), values: top.map(([, count]) => count) } : null, note);
}
const OPEN_ACCESS = new Set(['Edit', 'ReadEditTransfer', 'ReadEditTransferAll']);
async function sharing(ctx) {
  const result = await safe(() => restQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT DefaultAccountAccess, DefaultContactAccess, DefaultOpportunityAccess, DefaultCaseAccess, DefaultLeadAccess FROM Organization LIMIT 1'));
  const row = result.value?.[0];
  if (!row) return table(['Modelo de compartición', 'Valor', 'Apertura'], [], [], null, result.error || 'No disponible');
  const items = [['Account', row.DefaultAccountAccess], ['Contact', row.DefaultContactAccess], ['Opportunity', row.DefaultOpportunityAccess], ['Case', row.DefaultCaseAccess], ['Lead', row.DefaultLeadAccess]];
  const open = items.filter(([, value]) => OPEN_ACCESS.has(value)).length;
  return table(['Modelo de compartición', 'Valor', 'Apertura'], items.map(([name, value]) => [name, value || 'No disponible', OPEN_ACCESS.has(value) ? 'Abierto' : value ? 'Restringido' : '—']), [{ label: 'Modelos abiertos', value: open, tone: open ? 'warn' : 'good' }], null, result.error);
}
async function audit(ctx) {
  const result = await safe(() => restQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT CreatedDate, CreatedBy.Name, Action, Section, Display FROM SetupAuditTrail ORDER BY CreatedDate DESC LIMIT 100'));
  const rows = result.value || [];
  return table(['Fecha', 'Usuario', 'Acción', 'Sección', 'Detalle'], rows.map((r) => [r.CreatedDate, r.CreatedBy?.Name || '—', r.Action, r.Section, r.Display]), [{ label: 'Eventos mostrados', value: rows.length }], null, result.error);
}
async function security(ctx) {
  const [logins, apps] = await Promise.all([
    safe(() => restQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT Status, COUNT(Id) total FROM LoginHistory WHERE LoginTime = LAST_N_DAYS:30 GROUP BY Status')),
    safe(() => toolingQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT Id, Name FROM ConnectedApplication ORDER BY Name LIMIT 200'))
  ]);
  const loginRows = (logins.value || []).slice().sort((a, b) => number(b.total) - number(a.total));
  if (!loginRows.length && !(apps.value || []).length) return table(['Señal', 'Valor'], [], [], null, [logins.error, apps.error].filter(Boolean).join(' · ') || 'No disponible');
  const total = loginRows.reduce((sum, r) => sum + number(r.total), 0); const failed = loginRows.filter((r) => r.Status !== 'Success').reduce((sum, r) => sum + number(r.total), 0);
  return table(['Señal', 'Valor'], [
    ...loginRows.map((r) => [`Login · ${r.Status}`, r.total]), ['Connected apps', (apps.value || []).length]
  ], [{ label: 'Logins (30 días)', value: total }, { label: 'Logins fallidos (30 días)', value: failed }, { label: 'Connected apps', value: (apps.value || []).length }], loginRows.length ? { labels: loginRows.slice(0, 8).map((r) => r.Status), values: loginRows.slice(0, 8).map((r) => number(r.total)) } : null, [logins.error, apps.error].filter(Boolean).join(' · '));
}
async function hygiene(ctx) {
  const [classes, flags, deploys] = await Promise.all([
    safe(() => toolingQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT IsValid, Status, COUNT(Id) total FROM ApexClass GROUP BY IsValid, Status')),
    safe(() => toolingQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT Id FROM TraceFlag WHERE ExpirationDate > TODAY LIMIT 2000')),
    safe(() => toolingQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT Status, COUNT(Id) total FROM DeployRequest GROUP BY Status'))
  ]);
  const rows = classes.value || []; const invalid = rows.filter((r) => r.IsValid === false).reduce((s, r) => s + number(r.total), 0);
  return table(['Indicador', 'Estado', 'Cantidad'], [...rows.map((r) => ['Apex classes', `${r.IsValid ? 'Válidas' : 'No válidas'} · ${r.Status}`, r.total]), ...(deploys.value || []).map((r) => ['Deploys', r.Status, r.total]), ['Trace flags activos', 'Activos', (flags.value || []).length]], [{ label: 'Clases no válidas', value: invalid, tone: invalid ? 'bad' : 'good' }, { label: 'Trace flags activos', value: (flags.value || []).length }], null, [classes.error, flags.error, deploys.error].filter(Boolean).join(' · '));
}

const STALE_USERS = "IsActive = true AND UserType = 'Standard' AND (LastLoginDate < LAST_N_DAYS:90 OR LastLoginDate = null)";
async function users(ctx) {
  const [byState, stale, byLicense] = await Promise.all([
    safe(() => restQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, "SELECT IsActive, COUNT(Id) total FROM User WHERE UserType = 'Standard' GROUP BY IsActive")),
    safe(() => restQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, `SELECT COUNT(Id) total FROM User WHERE ${STALE_USERS}`)),
    safe(() => restQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, `SELECT Profile.UserLicense.Name, COUNT(Id) total FROM User WHERE ${STALE_USERS} GROUP BY Profile.UserLicense.Name`))
  ]);
  const states = byState.value || [];
  if (!states.length) return table(['Indicador', 'Detalle', 'Cantidad'], [], [], null, byState.error || 'No disponible');
  const count = (active) => states.filter((r) => Boolean(r.IsActive) === active).reduce((sum, r) => sum + number(r.total), 0);
  const staleTotal = number(stale.value?.[0]?.total);
  const licenseRows = (byLicense.value || []).map((r) => [r.Profile?.UserLicense?.Name || '—', number(r.total)]).sort((a, b) => b[1] - a[1]);
  return table(['Indicador', 'Detalle', 'Cantidad'], [
    ['Usuarios', 'Activos', count(true)], ['Usuarios', 'Inactivos', count(false)], ['Sin acceso en 90 días', 'Usuarios activos', staleTotal],
    ...licenseRows.slice(0, 15).map(([name, total]) => ['Licencia recuperable', name, total])
  ], [
    { label: 'Usuarios activos', value: count(true) }, { label: 'Usuarios inactivos', value: count(false) },
    { label: 'Sin acceso en 90 días', value: stale.value ? staleTotal : 'No disponible', tone: staleTotal ? 'warn' : 'good' }
  ], licenseRows.length ? { labels: licenseRows.slice(0, 8).map(([name]) => name), values: licenseRows.slice(0, 8).map(([, total]) => total) } : null, [byState.error, stale.error, byLicense.error].filter(Boolean).join(' · '));
}
async function permissions(ctx) {
  const [sets, assignments] = await Promise.all([
    safe(() => restQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT Id, Label, IsOwnedByProfile, Profile.Name, PermissionsModifyAllData, PermissionsViewAllData FROM PermissionSet WHERE PermissionsModifyAllData = true OR PermissionsViewAllData = true')),
    safe(() => restQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT PermissionSetId, COUNT(Id) total FROM PermissionSetAssignment WHERE Assignee.IsActive = true AND (PermissionSet.PermissionsModifyAllData = true OR PermissionSet.PermissionsViewAllData = true) GROUP BY PermissionSetId'))
  ]);
  if (!sets.value) return table(['Nombre', 'Tipo', 'Permiso', 'Asignaciones'], [], [], null, sets.error || 'No disponible');
  const assigned = new Map((assignments.value || []).map((r) => [r.PermissionSetId, number(r.total)]));
  const rows = sets.value.map((r) => ({
    name: r.IsOwnedByProfile ? (r.Profile?.Name || r.Label) : r.Label, type: r.IsOwnedByProfile ? 'Perfil' : 'Permission set',
    modify: Boolean(r.PermissionsModifyAllData), total: assigned.get(r.Id) || 0
  })).sort((a, b) => Number(b.modify) - Number(a.modify) || b.total - a.total || a.name.localeCompare(b.name));
  const modify = rows.filter((r) => r.modify);
  return table(['Nombre', 'Tipo', 'Permiso', 'Asignaciones'], rows.slice(0, 100).map((r) => [r.name, r.type, r.modify ? 'Modify All Data' : 'View All Data', r.total]), [
    { label: 'Con Modify All Data', value: modify.length }, { label: 'Con View All Data', value: rows.length - modify.length },
    { label: 'Asignaciones activas', value: assignments.value ? rows.reduce((sum, r) => sum + r.total, 0) : 'No disponible' }
  ], null, [sets.error, assignments.error].filter(Boolean).join(' · '));
}
const hostOnly = (url) => String(url || '').split('?')[0].split('#')[0];
const isInsecure = (url) => /^http:\/\//i.test(String(url || '').trim());
async function integrations(ctx) {
  const [named, remote] = await Promise.all([
    safe(() => restQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT DeveloperName, Endpoint FROM NamedCredential ORDER BY DeveloperName')),
    safe(() => toolingQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT SiteName, EndpointUrl, IsActive, DisableProtocolSecurity FROM RemoteProxy ORDER BY SiteName'))
  ]);
  if (!named.value && !remote.value) return table(['Tipo', 'Nombre', 'Endpoint', 'Estado'], [], [], null, [named.error, remote.error].filter(Boolean).join(' · ') || 'No disponible');
  const items = [
    ...(named.value || []).map((r) => ({ type: 'Named Credential', name: r.DeveloperName, endpoint: hostOnly(r.Endpoint), insecure: isInsecure(r.Endpoint), inactive: false })),
    ...(remote.value || []).map((r) => ({ type: 'Remote Site', name: r.SiteName, endpoint: hostOnly(r.EndpointUrl), insecure: isInsecure(r.EndpointUrl) || Boolean(r.DisableProtocolSecurity), inactive: r.IsActive === false }))
  ];
  const insecure = items.filter((item) => item.insecure).length;
  return table(['Tipo', 'Nombre', 'Endpoint', 'Estado'], items.sort((a, b) => Number(b.insecure) - Number(a.insecure) || a.name.localeCompare(b.name)).slice(0, 200).map((item) => [item.type, item.name, item.endpoint || '—', item.insecure ? 'Inseguro' : item.inactive ? 'Inactivo' : 'HTTPS']), [
    { label: 'Named Credentials', value: (named.value || []).length }, { label: 'Remote Sites', value: (remote.value || []).length },
    { label: 'Endpoints sin HTTPS', value: insecure, tone: insecure ? 'bad' : 'good' }
  ], null, [named.error, remote.error].filter(Boolean).join(' · '));
}
async function automationDebt(ctx) {
  const [flows, workflows] = await Promise.all([
    safe(() => restQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT ProcessType, IsActive FROM FlowDefinitionView')),
    safe(() => toolingQuery(ctx.instanceUrl, ctx.sid, ctx.apiVersion, 'SELECT Id FROM WorkflowRule LIMIT 2000'))
  ]);
  if (!flows.value && !workflows.value) return table(['Automatización', 'Estado', 'Cantidad'], [], [], null, [flows.error, workflows.error].filter(Boolean).join(' · ') || 'No disponible');
  const processes = (flows.value || []).filter((r) => r.ProcessType === 'Workflow');
  const activeProcesses = processes.filter((r) => r.IsActive).length;
  const inactiveFlows = (flows.value || []).filter((r) => r.ProcessType !== 'Workflow' && !r.IsActive).length;
  const workflowRules = (workflows.value || []).length;
  const pending = activeProcesses + workflowRules;
  return table(['Automatización', 'Estado', 'Cantidad'], [
    ['Process Builder', 'Activo', activeProcesses], ['Process Builder', 'Inactivo', processes.length - activeProcesses],
    ['Workflow Rules', 'Configuradas', workflowRules], ['Flows', 'Inactivo', inactiveFlows]
  ], [
    { label: 'Pendiente de migrar a Flow', value: pending, tone: pending ? 'warn' : 'good' }, { label: 'Process Builder activos', value: activeProcesses }, { label: 'Workflow rules', value: workflowRules }, { label: 'Flows inactivos', value: inactiveFlows }
  ], null, [flows.error, workflows.error].filter(Boolean).join(' · '));
}

const RUNNERS = { overview, limits, securityHealth, users, permissions, integrations, security, async: asyncJobs, scheduled, tests, apiVersions, licenses, packages, automation, automationDebt, objects, sharing, audit, hygiene };

export async function fetchHealthMonitorContext(org) {
  return { ok: true, org: { id: org.id, name: org.displayName || org.label || org.username || '', instanceUrl: org.instanceUrl, apiVersion: org.apiVersion || '63.0', instanceName: '' }, contextError: '' };
}

export async function runHealthMonitorSection(org, sid, sectionId, locale = 'es') {
  if (!SECTION_IDS.includes(sectionId)) throw new Error(`Unknown health section: ${sectionId}`);
  const definition = HEALTH_MONITOR_SECTIONS.find((item) => item.id === sectionId);
  const result = await RUNNERS[sectionId]({ instanceUrl: org.instanceUrl, sid, apiVersion: org.apiVersion || '63.0' });
  return { ok: true, section: { ...definition, ...localizeResult(result, locale) } };
}
