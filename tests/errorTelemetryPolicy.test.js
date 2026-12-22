import { describe, expect, it } from 'vitest';
import {
  classifyError,
  isBenignErrorText,
  isBenignPageErrorEvent,
  isBenignPageRejectionEvent,
  isMonacoCanceledError,
  isMonacoDisposedError,
  isOperationalError,
  isSalesforceOrNetworkOperationalText,
  shouldReportAsBug
} from '../shared/errorTelemetryPolicy.js';

describe('errorTelemetryPolicy', () => {
  it('clasifica ruido Monaco como benign', () => {
    expect(classifyError(new Error('Canceled'))).toBe('benign');
    expect(classifyError(new Error('no diff result available'))).toBe('benign');
    expect(classifyError(new Error('Illegal value for lineNumber'))).toBe('benign');
    expect(
      classifyError(new Error('fail'), {
        filename: 'chrome-extension://id/vendor/monaco-editor/min/vs/editor/editor.main.js'
      })
    ).toBe('benign');
  });

  it('isMonacoCanceledError detecta rechazos de cancelación de Monaco', () => {
    const err = new Error('Canceled');
    err.name = 'Canceled';
    expect(isMonacoCanceledError(err)).toBe(true);
    expect(isMonacoCanceledError('Canceled: Canceled')).toBe(true);
    expect(isMonacoCanceledError(new Error('unexpected'))).toBe(false);
  });

  it('isMonacoDisposedError detecta avisos de ciclo de vida de Monaco', () => {
    expect(isMonacoDisposedError(new Error('InstantiationService has been disposed'))).toBe(true);
    expect(isMonacoDisposedError('TextModel got disposed before DiffEditorWidget model')).toBe(true);
    expect(isMonacoDisposedError(new Error('unexpected'))).toBe(false);
  });

  it('clasifica rechazos de página benignos', () => {
    const canceled = new Error('Canceled');
    canceled.name = 'Canceled';
    expect(isBenignPageRejectionEvent({ reason: canceled })).toBe(true);
    expect(
      isBenignPageRejectionEvent({ reason: 'Error: no diff result available' })
    ).toBe(true);
    expect(
      isBenignPageErrorEvent({
        message: 'ResizeObserver loop limit exceeded',
        filename: 'code/code.js'
      })
    ).toBe(true);
  });

  it('clasifica operacionales por reason y mensaje', () => {
    expect(classifyError(new Error('No session'), { reason: 'NO_SID' })).toBe('operational');
    expect(classifyError(new Error('Test already enqueued 01pXXX'))).toBe('operational');
    expect(isOperationalError(new Error('x'), { ok: false, reason: 'NOT_FOUND' })).toBe(true);
  });

  it('clasifica bugs con stack en código SFOC', () => {
    const err = new TypeError("Cannot read properties of undefined (reading 'items')");
    err.stack =
      "TypeError: Cannot read properties of undefined (reading 'items')\n    at foo (chrome-extension://id/code/ui/panel.js:10:5)";
    expect(classifyError(err, { error_handled: 1 })).toBe('bug');
    expect(shouldReportAsBug(err)).toBe(true);
  });

  it('un Error genérico manejado se descarta aunque su stack sea de la extensión', () => {
    const err = new Error('unexpected');
    err.stack = 'Error: unexpected\n    at foo (chrome-extension://id/code/ui/panel.js:10:5)';
    expect(classifyError(err, { error_handled: 1 })).toBe('operational');
    // Sin manejar (window.error / unhandledrejection) sí es un bug.
    expect(classifyError(err, { error_handled: 0 })).toBe('bug');
  });

  it('errores manejados sin stack de app van a operational', () => {
    const err = new Error('Session expired or invalid');
    expect(classifyError(err, { error_handled: 1 })).toBe('operational');
  });

  it('isBenignErrorText cubre extension invalidated', () => {
    expect(isBenignErrorText('Extension context invalidated')).toBe(true);
  });

  it('isBenignErrorText cubre dockview appendChild/parentElement', () => {
    expect(isBenignErrorText("Failed to execute 'appendChild' on 'Node'")).toBe(true);
    expect(isBenignErrorText('Cannot read properties of null (reading \'parentElement\')')).toBe(true);
    expect(
      classifyError(new Error('appendChild'), {
        filename: 'chrome-extension://id/vendor/dockview-core/dist/dockview.js'
      })
    ).toBe('benign');
  });

  it('isSalesforceOrNetworkOperationalText cubre patrones de auditoría PostHog', () => {
    expect(isSalesforceOrNetworkOperationalText('TypeError: Failed to fetch')).toBe(true);
    expect(isSalesforceOrNetworkOperationalText('Metadata retrieve finished without ZIP')).toBe(true);
    expect(isSalesforceOrNetworkOperationalText('package.xml sin bloques <types>')).toBe(true);
    expect(isSalesforceOrNetworkOperationalText("sObject type 'ApexClass' is not supported")).toBe(true);
    expect(classifyError(new Error('ApexTestQueueServlet STATUS: HTTP 500'))).toBe('operational');
    expect(isSalesforceOrNetworkOperationalText('Bulk job failed: 400 InvalidUrl unknown version')).toBe(true);
    expect(isSalesforceOrNetworkOperationalText('Trace is not active')).toBe(true);
    expect(isSalesforceOrNetworkOperationalText('Access from current IP address is not allowed')).toBe(true);
    expect(classifyError(new Error('Failed to fetch'))).toBe('operational');
    expect(classifyError(new Error('An unknown exception occurred'))).toBe('operational');
    expect(shouldReportAsBug(new Error('Failed to fetch'))).toBe(false);
  });

  describe('fallos del usuario, la org o Salesforce no son bugs', () => {
    /** Stack de extensión: antes bastaba para convertirlos en `$exception`. */
    const withAppStack = (err) => {
      err.stack = `${err.name}: ${err.message}\n    at fn (chrome-extension://id/shared/salesforceApi.js:10:5)\n    at h (chrome-extension://id/background/messageHandlers.js:20:5)`;
      return err;
    };
    const sfError = (message, props = {}) => withAppStack(Object.assign(new Error(message), props));
    const handled = { error_handled: 1 };

    it.each([
      ['SOQL del usuario mal formada', { status: 400, salesforceErrorCode: 'MALFORMED_QUERY' }, 'unexpected token: FROM'],
      ['campo inexistente', { status: 400, salesforceErrorCode: 'INVALID_FIELD' }, "No such column 'Foo__c' on entity 'Account'"],
      ['sin permisos', { status: 403, salesforceErrorCode: 'INSUFFICIENT_ACCESS_OR_READONLY' }, 'insufficient access rights on object id'],
      ['validación de datos', { status: 400, salesforceErrorCode: 'FIELD_CUSTOM_VALIDATION_EXCEPTION' }, 'Name is required'],
      ['límite de API', { status: 403, salesforceErrorCode: 'REQUEST_LIMIT_EXCEEDED' }, 'TotalRequests Limit exceeded.'],
      ['sesión', { status: 401, salesforceErrorCode: 'INVALID_SESSION_ID' }, 'Session expired or invalid']
    ])('REST con código estructurado: %s', (_label, props, message) => {
      expect(classifyError(sfError(message, props), handled)).toBe('operational');
    });

    it.each([
      'Describe Account failed: 403',
      'Describe Foo__c failed: 404',
      'DML update failed: 400 [{"message":"bad","errorCode":"REQUIRED_FIELD_MISSING"}]',
      'PATCH Account: 400 [{"message":"x","errorCode":"INVALID_FIELD"}]',
      'DELETE composite/sobjects: 400 []',
      'Tooling PATCH ApexClass: 400 something',
      'Bulk query failed: 400 InvalidBatch bad',
      'Metadata SOAP call failed: HTTP 500 — INVALID_TYPE',
      'userinfo: HTTP 401',
      'Org query failed: 403',
      'executeAnonymous SOAP failed: HTTP 500'
    ])('error ad-hoc de HTTP sin propiedades: %s', (message) => {
      expect(classifyError(sfError(message), handled)).toBe('operational');
    });

    it.each([
      'Org not saved',
      'Missing trace flag id',
      'Invalid date range',
      'End date must be after start date',
      'Trace window cannot exceed 24 hours',
      'Trace flag not found',
      'Organization not found'
    ])('validación de entrada: %s', (message) => {
      expect(classifyError(sfError(message), handled)).toBe('operational');
    });

    it('respuesta no JSON (login, mantenimiento o proxy) no es un bug', () => {
      const err = withAppStack(
        new SyntaxError(`Unexpected token '<', "<!DOCTYPE "... is not valid JSON`)
      );
      expect(classifyError(err, handled)).toBe('operational');
    });

    it('un SyntaxError real de nuestro código sí es bug', () => {
      const err = withAppStack(new SyntaxError('Invalid regular expression: /(/: Unterminated group'));
      expect(classifyError(err, handled)).toBe('bug');
    });

    it('red y cancelaciones no son bugs', () => {
      expect(classifyError(withAppStack(new TypeError('Failed to fetch')), handled)).toBe('operational');
      expect(classifyError(withAppStack(new Error('The user aborted a request.')), handled)).toBe('benign');
    });
  });

  describe('fallos de código propio sí son bugs', () => {
    it('TypeError / ReferenceError / RangeError manejados', () => {
      for (const Ctor of [TypeError, ReferenceError, RangeError]) {
        expect(classifyError(new Ctor('boom in our code'), { error_handled: 1 })).toBe('bug');
      }
    });

    it('force_bug gana siempre', () => {
      expect(classifyError(new Error('invariant broken'), { error_handled: 1, force_bug: true })).toBe('bug');
    });

    it('petición propia mal formada: solo en handlers declarados como propios', () => {
      const err = Object.assign(new Error('unexpected token'), { status: 400, salesforceErrorCode: 'MALFORMED_QUERY' });
      expect(classifyError(err, { error_handled: 1, sfoc_own_request: true })).toBe('bug');
      expect(classifyError(err, { error_handled: 1 })).toBe('operational');
    });

    it('en una petición propia, INVALID_FIELD sigue sin ser bug (depende de la org)', () => {
      const err = Object.assign(new Error('No such column'), { status: 400, salesforceErrorCode: 'INVALID_FIELD' });
      expect(classifyError(err, { error_handled: 1, sfoc_own_request: true })).toBe('operational');
    });

    it('no capturado: error genérico con stack propio es bug, la red no', () => {
      const err = new Error('state exploded');
      err.stack = 'Error: state exploded\n    at x (chrome-extension://id/code/ui/panel.js:1:1)';
      expect(classifyError(err, { error_handled: 0 })).toBe('bug');
      expect(classifyError(new Error('Failed to fetch'), { error_handled: 0 })).toBe('operational');
    });
  });

  describe('el ruido benigno solo se mira en nombre, mensaje y frame superior', () => {
    it('una palabra de ruido en un frame lejano no esconde un bug real', () => {
      const err = new TypeError('x is not a function');
      err.stack = [
        'TypeError: x is not a function',
        '    at ourCode (chrome-extension://id/code/ui/panel.js:5:1)',
        '    at Object.parentElement (chrome-extension://id/vendor/dockview-core/dist/dockview.js:9:9)'
      ].join('\n');
      expect(classifyError(err, { error_handled: 1 })).toBe('bug');
    });

    it('un error que nace en Monaco sigue siendo benigno', () => {
      const err = new Error('boom');
      err.stack = 'Error: boom\n    at w (chrome-extension://id/vendor/monaco-editor/min/vs/editor/editor.main.js:1:1)';
      expect(classifyError(err, { error_handled: 0 })).toBe('benign');
    });
  });

  it('issues activos PostHog 2026-07: sesión, Monaco dispose y retrieve timeout', () => {
    expect(classifyError(new Error('Session expired or invalid'), { error_handled: 1 })).toBe(
      'operational'
    );
    expect(
      classifyError(
        new Error('TextModel got disposed before DiffEditorWidget model got reset'),
        {
          filename:
            'chrome-extension://id/vendor/monaco-editor/min/vs/editor/editor.main.js'
        }
      )
    ).toBe('benign');
    const timeout = new Error(
      'Metadata retrieve agotó el tiempo de espera tras 90 intentos (package.xml).'
    );
    timeout.stack =
      'Error: Metadata retrieve agotó…\n    at we (chrome-extension://id/shared/metadataRetrieve.js:1:1)\n    at anonymous (async chrome-extension://id/background/messageHandlers.js:1:1)';
    expect(classifyError(timeout, { error_handled: 1, artifact_type: 'Retrieve' })).toBe(
      'operational'
    );
    expect(shouldReportAsBug(timeout, { error_handled: 1 })).toBe(false);
  });
});
