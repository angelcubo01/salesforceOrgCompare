import { describe, expect, it } from 'vitest';
import { isLogiExecutionRequested, isLogiComparisonRequested, isLogiOperationRequested, logiExecutionGrantKey, logiExecutionRisk, logiRiskGrantKey, readLogiApexTestRequest, readLogiApexTestConversation, readLogiDraftExecution } from '../code/lib/logi/logiExecutionPolicy.js';
import { isSandboxAutoActionAllowed } from '../shared/sandboxActionPolicy.js';
import { LOGI_OPERATIONS } from '../shared/logi/logiOperations.js';

describe('Logi execution authorization', () => {
  it('chooses the requested editor independently of the visible panel', () => {
    const request = (content, operation) => isLogiOperationRequested({ role: 'user', content }, LOGI_OPERATIONS[operation]);
    const script = 'Ejecuta el script actual de Anonymous Apex y resume el resultado';
    const query = 'Ejecuta la consulta SOQL actual y explícame la salida';
    expect(request(script, 'run_apex')).toBe(true);
    expect(request(script, 'run_query')).toBe(false);
    expect(request(query, 'run_query')).toBe(true);
    expect(request(query, 'run_apex')).toBe(false);
    expect(request('Run the current SOQL query and explain the results, but do not run it yet', 'run_query')).toBe(false);
  });
  it('routes loading and running a previous script to Anonymous Apex', () => {
    const user = { role: 'user', content: 'Cárgalo y lánzalo' };
    expect(isLogiOperationRequested(user, LOGI_OPERATIONS.run_apex)).toBe(true);
    expect(isLogiOperationRequested(user, LOGI_OPERATIONS.run_query)).toBe(false);
    expect(isLogiOperationRequested({ ...user, content: 'Cárgalo, pero no lo lances' }, LOGI_OPERATIONS.run_apex)).toBe(false);
    expect(isLogiOperationRequested({ ...user, content: 'Listo' }, LOGI_OPERATIONS.run_apex)).toBe(false);
  });
  it.each([
    'ejecutame un scripoot para ver cuantas cuentas se han creado hoy',
    'Ejecuta Apex para contar las cuentas creadas hoy',
    'Haz un código Apex para contar las cuentas y lánzalo',
    'Run an Apex scrpit to count accounts created today'
  ])('recognizes a request for new Apex from %s', (content) => {
    const user = { role: 'user', content };
    expect(readLogiDraftExecution(user)).toBe('run_apex');
    expect(isLogiOperationRequested(user, LOGI_OPERATIONS.run_query)).toBe(false);
  });
  it.each([
    'No ejecutes un scripoot para contar las cuentas',
    'Explícame cómo ejecutar un script para contar las cuentas',
    'Ejecuta el script actual de Apex anónimo'
  ])('does not request new Apex from %s', (content) => {
    expect(readLogiDraftExecution({ role: 'user', content })).toBeNull();
  });
  it('runs the corrected test request and keeps the target on a follow-up in the same organization', () => {
    const orgScope = '["org-a","org-b"]';
    const user = { role: 'user', content: 'no, ejecutar el test CBK', orgScope, orgId: 'org-a' };
    const expected = { kind: 'named', names: ['cbk'] };
    const response = { role: 'assistant', content: 'Abre Apex Tests.' };
    const followUp = { ...user, content: 'hazlo' };
    expect(readLogiApexTestRequest(user)).toEqual(expected);
    expect(isLogiOperationRequested(user, LOGI_OPERATIONS.run_apex)).toBe(false);
    expect(readLogiApexTestConversation([user, response, followUp])).toEqual(expected);
    expect(readLogiApexTestConversation([user, response, { ...followUp, orgId: 'org-b' }])).toBeNull();
    expect(readLogiApexTestConversation([user, response, { ...followUp, inputKind: 'contextual_action' }])).toBeNull();
    const queued = { role: 'tool', name: 'logi_operation_receipt', content: '{"status":"queued","jobId":"job"}' };
    expect(readLogiApexTestConversation([user, response, queued, followUp])).toBeNull();
    expect(readLogiApexTestConversation([response, followUp])).toBeNull();
  });
  it('uses the exact test named in a clarification, without requiring the suggested prefix', () => {
    const user = { role: 'user', content: 'lanzame un test de CC_ aleatorio' };
    const answer = { role: 'tool', name: 'ask_user_questions', content: JSON.stringify({ ok: true, answers: [{ question: 'Indica la clase o el método de prueba', answer: 'CBK_Log_Test' }] }) };
    expect(readLogiApexTestConversation([user, answer])).toEqual({ kind: 'named', names: ['cbk_log_test'] });
    expect(readLogiApexTestConversation([user, { role: 'assistant', content: '¿Qué clase de test quieres ejecutar?' }, { role: 'user', content: 'CBK_Log_Test' }])).toEqual({ kind: 'named', names: ['cbk_log_test'] });
    expect(readLogiApexTestConversation([user, { role: 'assistant', content: 'Aquí está el resultado.' }, { role: 'user', content: 'CBK_Log_Test' }])).toBeNull();
    expect(readLogiApexTestConversation([{ ...user, content: 'No lances un test' }, answer])).toBeNull();
    expect(readLogiApexTestConversation([user, answer, { role: 'assistant', content: 'No se ha podido ejecutar.' }, { role: 'user', content: 'hazlo tu' }])).toEqual({ kind: 'named', names: ['cbk_log_test'] });
    expect(readLogiApexTestConversation([user, answer, { role: 'tool', name: 'request_current_execution', content: '{"ok":true}' }, { role: 'user', content: 'hazlo tu' }])).toBeNull();
  });
  it('uses a named class or method after an article as the exact target', () => {
    const user = { role: 'user', content: 'ejecuta el CBK_Log_Test' };
    const otherClass = { role: 'tool', name: 'ask_user_questions', content: JSON.stringify({ ok: true, answers: [{ question: 'Elige una clase de test', answer: 'Otro_Test' }] }) };
    const target = { kind: 'named', names: ['cbk_log_test'] };
    expect(readLogiApexTestRequest(user)).toEqual(target);
    expect(readLogiApexTestConversation([user, otherClass])).toEqual(target);
    expect(isLogiOperationRequested(user, LOGI_OPERATIONS.run_apex)).toBe(false);
    expect(readLogiApexTestRequest({ ...user, content: 'Ejecuta el `CBK_Log_Test.miMetodo` y dime si pasa' }))
      .toEqual({ kind: 'named', names: ['cbk_log_test.mimetodo'] });
    expect(readLogiApexTestRequest({ ...user, content: 'En producción, ejecuta el CBK_Log_Test' })).toEqual({ kind: 'unclear' });
    expect(readLogiApexTestRequest({ ...user, content: 'Ejecuta el CBK_Log_Test en producción' })).toEqual({ kind: 'unclear' });
  });
  it('distinguishes selected, named and all-local Apex tests without routing to another runner', () => {
    const request = (content) => ({ role: 'user', content });
    expect(readLogiApexTestRequest(request('¿Logi, puedes pasar los tests de InvoiceTest.factura y BillingTest?')))
      .toEqual({ kind: 'named', names: ['invoicetest.factura', 'billingtest'] });
    expect(readLogiApexTestRequest(request('Run InvoiceServiceTest'))).toEqual({ kind: 'named', names: ['invoiceservicetest'] });
    expect(readLogiApexTestRequest(request('Run tests for InvoiceServiceTest and tell me if they pass'))).toEqual({ kind: 'named', names: ['invoiceservicetest'] });
    expect(readLogiApexTestRequest(request('Ejecuta los tests y dime el resultado'))).toEqual({ kind: 'selected' });
    expect(readLogiApexTestRequest(request('Run all local Apex tests'))).toEqual({ kind: 'allLocal' });
    expect(readLogiApexTestRequest(request('Ejecuta los tests de InvoiceTest.factura y dime si pasan')))
      .toEqual({ kind: 'named', names: ['invoicetest.factura'] });
    expect(readLogiApexTestRequest(request('Run test class InvoiceChecks')))
      .toEqual({ kind: 'named', names: ['invoicechecks'] });
    expect(readLogiApexTestRequest(request('Run the selected tests in production'))).toEqual({ kind: 'unclear' });
    expect(readLogiApexTestRequest(request('No pases los tests de InvoiceTest'))).toBeNull();
    expect(readLogiApexTestRequest(request('Explica cómo ejecutar los tests'))).toBeNull();
    expect(isLogiOperationRequested(request('Run the Apex tests'), LOGI_OPERATIONS.run_apex)).toBe(false);
    expect(isLogiOperationRequested(request('Run the Apex tests'), LOGI_OPERATIONS.run_query)).toBe(false);
    expect(isLogiOperationRequested(request('Envía la solicitud de REST y dime si ha funcionado'), LOGI_OPERATIONS.send_rest_write)).toBe(true);
    expect(isLogiOperationRequested(request('Actualiza los límites del entorno'), LOGI_OPERATIONS.refresh_org_limits)).toBe(true);
    expect(isLogiOperationRequested(request('Carga los permisos seleccionados'), LOGI_OPERATIONS.compare_permissions)).toBe(true);
  });
  it.each(['ejecuta el código', 'puedes lanzar los tests', 'run the selected tests'])('requires an explicit execution request: %s', (content) => {
    expect(isLogiExecutionRequested({ role: 'user', content })).toBe(true);
  });
  it.each([
    'no ejecutes el código', 'no lo ejecutes', 'do not run tests', 'explica cómo ejecutar los tests',
    'no, no ejecutes el test CBK', 'no, cómo ejecutar el test CBK', 'no, explícame, ejecutar el test CBK es necesario?'
  ])('rejects non-authorizing requests: %s', (content) => {
    expect(isLogiExecutionRequested({ content })).toBe(false);
  });
  it('does not trust generated suggestions as authorization', () => {
    expect(isLogiExecutionRequested({ content: 'run tests', inputKind: 'contextual_action' })).toBe(false);
  });
  it('distinguishes a compound script request from advice, negation, and a quoted command', () => {
    const request = (content) => isLogiExecutionRequested({ role: 'user', content });
    expect(request('Crea un script Apex, lánzalo e interpreta el resultado')).toBe(true);
    expect(request('Create an Apex script and then run it')).toBe(true);
    expect(request('Crea un script Apex sin ejecutarlo')).toBe(false);
    expect(request('If you think it is safe, run it')).toBe(false);
    expect(request('Explain `run` in the logs')).toBe(false);
  });
  it('does not treat a normal delete request as authorization to purge the record', () => {
    const request = { role: 'user', content: 'Borra este registro' };
    expect(isLogiOperationRequested(request, LOGI_OPERATIONS.delete_record)).toBe(true);
    expect(isLogiOperationRequested(request, LOGI_OPERATIONS.purge_record)).toBe(false);
    expect(isLogiOperationRequested({ ...request, content: 'Explica cómo borrar el registro' }, LOGI_OPERATIONS.delete_record)).toBe(false);
  });
  it('separates permissions by org, surface and session', () => {
    const ctx = { surface: { id: 'logi.apex-tests' }, payload: { orgId: 'org-a' } };
    const keys = [logiExecutionGrantKey(ctx, 's1'), logiExecutionGrantKey(ctx, 's2'), logiExecutionGrantKey({ ...ctx, payload: { orgId: 'org-b' } }, 's1')];
    expect(new Set(keys).size).toBe(3);
    expect(logiExecutionGrantKey({ surface: { id: 'logi.query-explorer' }, payload: { orgId: 'org-a' } }, 's1')).toBe('');
  });
  it('separates warning and red grants and classifies actions independently of model input', () => {
    const ctx = { surface: { id: 'logi.apex-tests' }, payload: { orgId: 'org-a' } };
    expect(logiExecutionRisk('logi.apex-tests')).toBe('warning');
    expect(logiExecutionRisk('logi.anonymous-apex')).toBe('red');
    expect(logiExecutionRisk('logi.query-explorer')).toBe('');
    expect(logiRiskGrantKey(ctx, 's1', 'warning')).not.toBe(logiRiskGrantKey(ctx, 's1', 'red'));
    expect(logiRiskGrantKey(ctx, 's1', 'other')).toBe('');
  });
  it('only allows automatic execution for one explicitly identified sandbox', () => {
    const org = { id: 'a', isSandbox: true };
    expect(isSandboxAutoActionAllowed({ orgIds: ['a'], org, allowed: true })).toBe(true);
    expect(isSandboxAutoActionAllowed({ orgIds: ['a'], org, allowed: false })).toBe(false);
    expect(isSandboxAutoActionAllowed({ orgIds: ['a', 'b'], org, allowed: true })).toBe(false);
    expect(isSandboxAutoActionAllowed({ orgIds: ['b'], org, allowed: true })).toBe(false);
    expect(isSandboxAutoActionAllowed({ orgIds: ['a'], org: { id: 'a', isSandbox: false }, allowed: true })).toBe(false);
    expect(isSandboxAutoActionAllowed({ orgIds: ['a'], org: { id: 'a' }, allowed: true })).toBe(false);
  });
  it('only starts comparisons upon an explicit human instruction', () => {
    expect(isLogiComparisonRequested({ content: 'ejecuta la comparación' })).toBe(true);
    expect(isLogiComparisonRequested({ content: 'compare the selected metadata' })).toBe(true);
    expect(isLogiComparisonRequested({ content: 'no ejecutes la comparación' })).toBe(false);
    expect(isLogiComparisonRequested({ content: 'explica la comparación' })).toBe(false);
    expect(isLogiComparisonRequested({ content: 'compara', inputKind: 'contextual_action' })).toBe(false);
  });
});
