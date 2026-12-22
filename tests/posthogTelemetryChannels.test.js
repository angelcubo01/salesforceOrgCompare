import { describe, expect, it, vi, beforeEach } from 'vitest';
import { sanitizeExceptionContext } from '../shared/sanitizeExceptionContext.js';

describe('sanitizeExceptionContext', () => {
  it('keeps allowed sfoc keys', () => {
    const out = sanitizeExceptionContext({
      sfoc_action: 'retrieve',
      sfoc_reason_code: 'TIMEOUT',
      error_handled: true
    });
    expect(out.sfoc_action).toBe('retrieve');
    expect(out.sfoc_reason_code).toBe('TIMEOUT');
    expect(out.error_handled).toBe(true);
  });

  it('drops forbidden secret-like keys', () => {
    const out = sanitizeExceptionContext({
      proxyAuthToken: 'secret',
      sid: '00D',
      sfoc_action: 'ok'
    });
    expect(out.proxyAuthToken).toBeUndefined();
    expect(out.sid).toBeUndefined();
    expect(out.sfoc_action).toBe('ok');
  });
});

describe('posthogTelemetry channels', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('sendPosthogException ignores telemetryEnabled', async () => {
    vi.doMock('../shared/extensionSettings.js', () => ({
      loadExtensionSettings: async () => ({ telemetryEnabled: false })
    }));
    vi.doMock('../shared/posthogConfigured.js', () => ({
      isPosthogApiConfigured: () => true
    }));
    vi.doMock('../shared/telemetryConfig.js', () => ({
      POSTHOG_API_KEY: 'phc_test',
      POSTHOG_HOST: 'https://eu.i.posthog.com',
      POSTHOG_DEBUG: false
    }));

    let captured = null;
    vi.doMock('../shared/telemetryInstallId.js', () => ({
      getOrCreateTelemetryInstallId: async () => 'install-test',
      getOrCreateTelemetrySessionId: async () => 'session-test'
    }));

    globalThis.fetch = async (_url, init) => {
      captured = JSON.parse(String(init.body));
      return new Response('{}', { status: 200 });
    };

    const { sendPosthogException } = await import('../background/posthogTelemetry.js');
    // Un Error genérico manejado ya no es un bug: solo los fallos de código propio.
    const ok = await sendPosthogException(new TypeError('boom'), {
      error_handled: 1,
      sfoc_action: 'test_handler'
    });
    expect(ok).toBe(true);
    expect(captured?.event).toBe('$exception');
  });

  describe('sendPosthogException no envía fallos de usuario/org', () => {
    async function setup() {
      vi.doMock('../shared/extensionSettings.js', () => ({
        loadExtensionSettings: async () => ({ telemetryEnabled: true })
      }));
      vi.doMock('../shared/posthogConfigured.js', () => ({ isPosthogApiConfigured: () => true }));
      vi.doMock('../shared/telemetryConfig.js', () => ({
        POSTHOG_API_KEY: 'phc_test',
        POSTHOG_HOST: 'https://eu.i.posthog.com',
        POSTHOG_DEBUG: false
      }));
      vi.doMock('../shared/telemetryInstallId.js', () => ({
        getOrCreateTelemetryInstallId: async () => 'install-test',
        getOrCreateTelemetrySessionId: async () => 'session-test'
      }));
      /** @type {Array<Record<string, any>>} */
      const sent = [];
      globalThis.fetch = async (_url, init) => {
        sent.push(JSON.parse(String(init.body)));
        return new Response('{}', { status: 200 });
      };
      const mod = await import('../background/posthogTelemetry.js');
      return { sent, ...mod };
    }

    it('MALFORMED_QUERY de la SOQL de un usuario no sale', async () => {
      const { sent, sendPosthogException } = await setup();
      const err = Object.assign(new Error('unexpected token: FROM'), {
        status: 400,
        salesforceErrorCode: 'MALFORMED_QUERY'
      });
      const ok = await sendPosthogException(err, {
        error_handled: 1,
        handler: 'queryExplorer:run',
        salesforceErrorCode: 'MALFORMED_QUERY'
      });
      expect(ok).toBe(false);
      expect(sent).toHaveLength(0);
    });

    it('describe sin permisos no sale', async () => {
      const { sent, sendPosthogException } = await setup();
      const ok = await sendPosthogException(new Error('Describe Account failed: 403'), { error_handled: 1 });
      expect(ok).toBe(false);
      expect(sent).toHaveLength(0);
    });

    it('MALFORMED_QUERY en una petición propia sí sale', async () => {
      const { sent, sendPosthogException } = await setup();
      const err = Object.assign(new Error('unexpected token'), { status: 400, salesforceErrorCode: 'MALFORMED_QUERY' });
      const ok = await sendPosthogException(err, { error_handled: 1, sfoc_own_request: true });
      expect(ok).toBe(true);
      expect(sent[0]?.event).toBe('$exception');
    });

    it('conserva artifact_type/phase y oculta IDs, emails y hosts del mensaje', async () => {
      const { sent, sendPosthogException } = await setup();
      const err = new TypeError(
        "Cannot read 'x' of 001AbCdEfGhIjKlMnO for ana@example.com at acme.my.salesforce.com"
      );
      await sendPosthogException(err, {
        error_handled: 1,
        artifact_type: 'Retrieve',
        phase: 'retrieve',
        error_source: 'service_worker.handler',
        sid: 'SECRET'
      });
      const props = sent[0].properties;
      expect(props.artifact_type).toBe('Retrieve');
      expect(props.phase).toBe('retrieve');
      expect(props.error_source).toBe('service_worker.handler');
      expect(props.sid).toBeUndefined();
      const text = JSON.stringify(props);
      expect(text).not.toContain('001AbCdEfGhIjKlMnO');
      expect(text).not.toContain('ana@example.com');
      expect(text).not.toContain('acme.my.salesforce.com');
    });
  });
});

describe('sanitizeExceptionContext (contexto de diagnóstico)', () => {
  it('conserva las claves que identifican herramienta y origen', () => {
    const out = sanitizeExceptionContext({
      artifact_type: 'Diff',
      phase: 'jsdiff_worker',
      error_source: 'window.error',
      filename: 'chrome-extension://id/code/x.js',
      lineno: 3,
      colno: 9,
      session_replay_url: 'https://eu.posthog.com/replay/abc'
    });
    expect(out).toMatchObject({
      artifact_type: 'Diff',
      phase: 'jsdiff_worker',
      error_source: 'window.error',
      lineno: 3,
      colno: 9
    });
    expect(out.session_replay_url).toContain('replay');
  });
});
