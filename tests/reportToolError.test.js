import { beforeEach, describe, expect, it, vi } from 'vitest';

const reportBug = vi.fn();

vi.mock('../shared/posthogClient.js', () => ({ reportBug: (...args) => reportBug(...args) }));

const { handleToolError, handleToolResponseFailure } = await import('../shared/reportToolError.js');

describe('reportToolError', () => {
  beforeEach(() => reportBug.mockClear());

  it('reporta un fallo de código propio con herramienta y fase', async () => {
    const res = await handleToolError(new TypeError('x is not a function'), {
      artifact_type: 'QueryExplorer',
      phase: 'render'
    });
    expect(res).toEqual({ category: 'bug', reported: true });
    expect(reportBug).toHaveBeenCalledTimes(1);
    expect(reportBug.mock.calls[0][1]).toMatchObject({ artifact_type: 'QueryExplorer', phase: 'render' });
  });

  it('no reporta un Error genérico con el texto de Salesforce (throw new Error(res.error))', async () => {
    for (const message of [
      'Describe Account failed: 403',
      'insufficient access rights on object id',
      'No such column Foo__c on entity Account'
    ]) {
      const res = await handleToolError(new Error(message), { artifact_type: 'ObjectDescribe', phase: 'describe_sobject' });
      expect(res.reported, message).toBe(false);
    }
    expect(reportBug).not.toHaveBeenCalled();
  });

  it('no reporta cuando la respuesta del SW trae status o código de Salesforce', async () => {
    const res = await handleToolError(new TypeError('boom'), {
      artifact_type: 'DataWorkbench',
      phase: 'save',
      res: { ok: false, status: 400, errorCode: 'FIELD_CUSTOM_VALIDATION_EXCEPTION' }
    });
    expect(res.reported).toBe(false);
    expect(reportBug).not.toHaveBeenCalled();
  });

  it('handleToolResponseFailure nunca reporta: el SW ya clasificó el fallo', async () => {
    const res = await handleToolResponseFailure(
      { ok: false, error: 'something odd' },
      { artifact_type: 'PackageXml', phase: 'describe' }
    );
    expect(res.reported).toBe(false);
    expect(reportBug).not.toHaveBeenCalled();
  });
});
