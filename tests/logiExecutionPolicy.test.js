import { describe, expect, it } from 'vitest';
import { isLogiExecutionRequested, isLogiComparisonRequested, logiExecutionGrantKey, logiExecutionRisk, logiRiskGrantKey } from '../code/lib/logi/logiExecutionPolicy.js';
import { isSandboxAutoActionAllowed } from '../shared/sandboxActionPolicy.js';

describe('Logi execution authorization', () => {
  it.each(['ejecuta el código', 'puedes lanzar los tests', 'run the selected tests'])('requires an explicit execution request: %s', (content) => {
    expect(isLogiExecutionRequested({ role: 'user', content })).toBe(true);
  });
  it.each(['no ejecutes el código', 'no lo ejecutes', 'do not run tests', 'explica cómo ejecutar los tests'])('rejects non-authorizing requests: %s', (content) => {
    expect(isLogiExecutionRequested({ content })).toBe(false);
  });
  it('does not trust generated suggestions as authorization', () => {
    expect(isLogiExecutionRequested({ content: 'run tests', inputKind: 'contextual_action' })).toBe(false);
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
