import { describe, expect, it } from 'vitest';
import { parseWorkflowInput, requiredWorkflowFields, resetWorkflowOrgValues, resolveWorkflowChoice, workflowLookupKey } from '../shared/logi/logiWorkflowConversation.js';

describe('conversational workflow inputs', () => {
  it('accepts only fields for that workflow and discards actions and invalid values', () => {
    const response = JSON.stringify({ user: 'Ana', object: 'Opportunity', field: 'Discount__c', action: 'Update',
      orgId: 'Sandbox', submit: true, jobId: '0Af000000000001AAA', __proto__: 'invalid' });
    expect(parseWorkflowInput('permissions', response))
      .toEqual({ user: 'Ana', object: 'Opportunity', field: 'Discount__c', orgId: 'Sandbox' });
    expect(parseWorkflowInput('package', '{"testLevel":"NoTestRun","tests":"ServiceTest"}')).toEqual({ tests: 'ServiceTest' });
    expect(parseWorkflowInput('test', 'Run the test now')).toEqual({});
  });

  it('does not silently select one of several Salesforce matches', () => {
    const options = [{ id: 'one', name: 'Ana', label: 'Ana · ana.a@example.test' },
      { id: 'two', name: 'Ana', label: 'Ana · ana.b@example.test' }];
    expect(resolveWorkflowChoice('Ana', options)).toBe('');
    expect(resolveWorkflowChoice('ANA · ana.b@example.test', options)).toBe('two');
    expect(resolveWorkflowChoice('two', options)).toBe('two');
  });

  it('asks only for workflow inputs that still matter and distinguishes a status lookup', () => {
    expect(requiredWorkflowFields('investigate', { logId: 'log' }, { hasLog: true })).toEqual([]);
    expect(requiredWorkflowFields('permissions', { action: 'Read' })).toEqual(['orgId', 'user', 'object', 'action']);
    expect(requiredWorkflowFields('package', { testLevel: 'RunSpecifiedTests' })).toContain('tests');
    expect(requiredWorkflowFields('package', { jobId: '0Af000000000001AAA' })).toEqual(['orgId']);
  });

  it('invalidates org-dependent answers and separates delayed catalog results by org and object', () => {
    const values = { orgId: 'sandbox', object: 'Opportunity', user: 'ana', field: 'Discount__c', action: 'Edit', error: 'Keep description' };
    expect(resetWorkflowOrgValues('permissions', values, 'orgId')).toEqual({ object: '', user: '', field: '' });
    const lookup = { kind: 'fields', orgId: 'sandbox', object: 'Opportunity', query: 'discount' };
    expect(workflowLookupKey(lookup)).not.toBe(workflowLookupKey({ ...lookup, orgId: 'production' }));
    expect(workflowLookupKey(lookup)).not.toBe(workflowLookupKey({ ...lookup, object: 'Account' }));
  });
});
