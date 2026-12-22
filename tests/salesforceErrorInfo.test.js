import { describe, expect, it } from 'vitest';
import {
  getSalesforceErrorInfo,
  isOwnRequestHandler,
  isUserInputValidationText
} from '../shared/salesforceErrorInfo.js';
import { scrubExceptionText } from '../shared/scrubExceptionText.js';

describe('getSalesforceErrorInfo', () => {
  it('lee las propiedades estructurales de throwWithSalesforceRestError', () => {
    const err = Object.assign(new Error('bad'), { status: 400, salesforceErrorCode: 'MALFORMED_QUERY' });
    expect(getSalesforceErrorInfo(err)).toEqual({
      isSalesforceApi: true,
      status: 400,
      errorCode: 'MALFORMED_QUERY',
      soapFault: false
    });
  });

  it('lee el código de err.body (runTestsAsynchronous / executeAnonymous REST)', () => {
    const err = Object.assign(new Error('x'), { status: 400, body: [{ errorCode: 'INVALID_FIELD' }] });
    expect(getSalesforceErrorInfo(err).errorCode).toBe('INVALID_FIELD');
  });

  it('extrae el código del JSON embebido en el mensaje (DML / PATCH)', () => {
    const err = new Error('PATCH Account: 400 [{"message":"x","errorCode":"REQUIRED_FIELD_MISSING"}]');
    const info = getSalesforceErrorInfo(err);
    expect(info.errorCode).toBe('REQUIRED_FIELD_MISSING');
    expect(info.isSalesforceApi).toBe(true);
  });

  it('detecta SOAP faults', () => {
    expect(getSalesforceErrorInfo(Object.assign(new Error('INVALID_SESSION_ID'), { soapFault: true })).soapFault).toBe(true);
  });

  it('reconoce los mensajes ad-hoc sin propiedades', () => {
    for (const m of [
      'Describe Account failed: 403',
      'DML update failed: 400 {}',
      'Bulk query failed: 400 x',
      'Metadata SOAP call failed: HTTP 500 — x',
      'userinfo: HTTP 401'
    ]) {
      expect(getSalesforceErrorInfo(new Error(m)).isSalesforceApi, m).toBe(true);
    }
  });

  it('un error de código propio no es de la API', () => {
    expect(getSalesforceErrorInfo(new TypeError("Cannot read properties of undefined (reading 'a')")).isSalesforceApi).toBe(false);
    expect(getSalesforceErrorInfo(null).isSalesforceApi).toBe(false);
  });

  it('ignora status fuera de rango', () => {
    expect(getSalesforceErrorInfo(Object.assign(new Error('x'), { status: 0 })).status).toBe(0);
    expect(getSalesforceErrorInfo(Object.assign(new Error('x'), { status: 'abc' })).status).toBe(0);
  });
});

describe('isOwnRequestHandler', () => {
  it('solo los handlers con consulta fija', () => {
    expect(isOwnRequestHandler('orgLimits:get')).toBe(true);
    expect(isOwnRequestHandler('queryExplorer:run')).toBe(false);
    expect(isOwnRequestHandler('restExplorer:request')).toBe(false);
    expect(isOwnRequestHandler('anonymousApex:execute')).toBe(false);
    expect(isOwnRequestHandler('dataWorkbench:dml')).toBe(false);
    expect(isOwnRequestHandler(undefined)).toBe(false);
  });
});

describe('isUserInputValidationText', () => {
  it('reconoce validaciones de entrada', () => {
    expect(isUserInputValidationText('Org not saved')).toBe(true);
    expect(isUserInputValidationText('Trace window cannot exceed 24 hours')).toBe(true);
  });
  it('no confunde errores de código', () => {
    expect(isUserInputValidationText("Cannot read properties of undefined (reading 'x')")).toBe(false);
    expect(isUserInputValidationText('')).toBe(false);
  });
});

describe('scrubExceptionText', () => {
  it('oculta IDs de Salesforce de 15 y 18 caracteres', () => {
    expect(scrubExceptionText('record 001AbCdEfGhIjKlMnO failed')).toBe('record <sf-id> failed');
    expect(scrubExceptionText('record 001AbCdEfGhIjKl failed')).toBe('record <sf-id> failed');
  });
  it('no toca palabras largas sin dígitos ni rutas de la extensión', () => {
    expect(scrubExceptionText('InstantiationServiceHasBeenDisposed')).toBe('InstantiationServiceHasBeenDisposed');
    expect(scrubExceptionText('at fn (chrome-extension://abcdefghijklmnop/code/ui/panel.js:10:5)')).toContain(
      'code/ui/panel.js:10:5'
    );
  });
  it('oculta emails, hosts de org y valores largos entre comillas', () => {
    const out = scrubExceptionText(`user ana@example.com on acme.my.salesforce.com value 'Acme Corporation Ltd'`);
    expect(out).not.toContain('ana@example.com');
    expect(out).not.toContain('acme.my.salesforce.com');
    expect(out).not.toContain('Acme Corporation');
  });
  it('tolera valores vacíos o no string', () => {
    expect(scrubExceptionText('')).toBe('');
    expect(scrubExceptionText(undefined)).toBe('');
    expect(scrubExceptionText(42)).toBe('42');
  });
});
