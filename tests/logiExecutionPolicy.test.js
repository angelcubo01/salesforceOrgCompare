import { describe, expect, it } from 'vitest';
import { isLogiExecutionRequested, isLogiComparisonRequested, isLogiOperationRequested, logiExecutionGrantKey, logiExecutionRisk, logiRiskGrantKey, readLogiApexTestRequest } from '../code/lib/logi/logiExecutionPolicy.js';
import { isSandboxAutoActionAllowed } from '../shared/sandboxActionPolicy.js';
import { LOGI_OPERATIONS } from '../shared/logi/logiOperations.js';

describe('Logi execution authorization', () => {
  it('distinguishes selected, named and all-local Apex tests without routing to another runner', () => {
    const request = (content) => ({ role: 'user', content });
    expect(readLogiApexTestRequest(request('¿Logi, puedes pasar los tests de InvoiceTest.factura y BillingTest?')))
      .toEqual({ kind: 'named', names: ['invoicetest.factura', 'billingtest'] });
    expect(readLogiApexTestRequest(request('Run InvoiceServiceTest'))).toEqual({ kind: 'named', names: ['invoiceservicetest'] });
    expect(readLogiApexTestRequest(request('Run tests for InvoiceServiceTest and tell me if they pass'))).toEqual({ kind: 'named', names: ['invoiceservicetest'] });
    expect(readLogiApexTestRequest(request('Ejecuta los tests y dime el resultado'))).toEqual({ kind: 'selected' });
    expect(readLogiApexTestRequest(request('Run all local Apex tests'))).toEqual({ kind: 'allLocal' });
    expect(readLogiApexTestRequest(request('No pases los tests de InvoiceTest'))).toBeNull();
    expect(readLogiApexTestRequest(request('Explica cómo ejecutar los tests'))).toBeNull();
    expect(isLogiOperationRequested(request('Run the Apex tests'), LOGI_OPERATIONS.run_apex)).toBe(false);
    expect(isLogiOperationRequested(request('Run the Apex tests'), LOGI_OPERATIONS.run_query)).toBe(false);
    expect(isLogiOperationRequested(request('Envía la solicitud de REST y dime si ha funcionado'), LOGI_OPERATIONS.send_rest_write)).toBe(true);
  });
  it.each(['ejecuta el código', 'puedes lanzar los tests', 'run the selected tests'])('requires an explicit execution request: %s', (content) => {
    expect(isLogiExecutionRequested({ role: 'user', content })).toBe(true);
  });
  it.each(['no ejecutes el código', 'no lo ejecutes', 'do not run tests', 'explica cómo ejecutar los tests'])('rejects non-authorizing requests: %s', (content) => {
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
