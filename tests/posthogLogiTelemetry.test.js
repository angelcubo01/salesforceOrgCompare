import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../tests/setup.js';
import { LOGI_USAGE_EVENT } from '../shared/logi/logiTelemetryConstants.js';
import { LOGI_FEEDBACK_COUNT_PREFIX, LOGI_FEEDBACK_MIN_EVENTS } from '../shared/logi/logiFeedbackSurvey.js';
import { TELEMETRY_INSTALL_ID_KEY } from '../shared/telemetryInstallId.js';

describe('captureLogiUsage', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('envía logi_usage chat_turn al endpoint PostHog', async () => {
    await chrome.storage.local.set({ soc_extension_config: { telemetryEnabled: true } });

    vi.doMock('../shared/telemetryConfig.js', () => ({
      POSTHOG_API_KEY: 'phc_test_key_for_unit_tests',
      POSTHOG_HOST: 'https://eu.i.posthog.com',
      POSTHOG_DEBUG: false,
      POSTHOG_CSAT_SURVEY_ID: ''
    }));
    vi.doMock('../shared/posthogConfigured.js', () => ({
      isPosthogApiConfigured: () => true,
      isPosthogCsatConfigured: () => false
    }));

    /** @type {{ url: string, body: Record<string, unknown> } | null} */
    let captured = null;
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (url, opts) => {
      captured = {
        url: String(url),
        body: JSON.parse(String(opts?.body || '{}'))
      };
      return new Response(JSON.stringify({ status: 'Ok' }), { status: 200 });
    };

    try {
      const { captureLogiUsage } = await import('../background/logi/posthogLogiTelemetry.js');
      const ok = await captureLogiUsage({
        action: 'chat_turn',
        sfoc_log_id: 'test-log-id',
        sfoc_model: 'test-model'
      });
      expect(ok).toBe(true);
      expect(captured?.url).toContain('/capture/');
      expect(captured?.body.event).toBe(LOGI_USAGE_EVENT);
      expect(captured?.body.properties).toMatchObject({
        action: 'chat_turn',
        sfoc_log_id: 'test-log-id'
      });
      expect(captured?.body.properties).not.toHaveProperty('type');
      const setProps = /** @type {Record<string, unknown>} */ (captured?.body.properties)?.$set;
      expect(setProps).toMatchObject({
        sfoc_ai_last_model: 'test-model'
      });
      expect(setProps).toHaveProperty('sfoc_ai_last_used_at');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('actualiza person properties también en summarize', async () => {
    await chrome.storage.local.set({ soc_extension_config: { telemetryEnabled: true } });

    vi.doMock('../shared/telemetryConfig.js', () => ({
      POSTHOG_API_KEY: 'phc_test_key_for_unit_tests',
      POSTHOG_HOST: 'https://eu.i.posthog.com',
      POSTHOG_DEBUG: false,
      POSTHOG_CSAT_SURVEY_ID: ''
    }));
    vi.doMock('../shared/posthogConfigured.js', () => ({
      isPosthogApiConfigured: () => true,
      isPosthogCsatConfigured: () => false
    }));

    /** @type {{ url: string, body: Record<string, unknown> } | null} */
    let captured = null;
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (url, opts) => {
      captured = {
        url: String(url),
        body: JSON.parse(String(opts?.body || '{}'))
      };
      return new Response(JSON.stringify({ status: 'Ok' }), { status: 200 });
    };

    try {
      const { captureLogiUsage } = await import('../background/logi/posthogLogiTelemetry.js');
      const ok = await captureLogiUsage({
        action: 'summarize',
        sfoc_summary: true,
        sfoc_model: 'summary-model'
      });
      expect(ok).toBe(true);
      const setProps = /** @type {Record<string, unknown>} */ (captured?.body.properties)?.$set;
      expect(setProps).toMatchObject({
        sfoc_ai_last_model: 'summary-model'
      });
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('counts accepted events per installation and preserves the threshold during concurrent calls', async () => {
    const installId = 'c681ebc7-6010-42bc-bfcc-5892d0c101c5';
    const countKey = `${LOGI_FEEDBACK_COUNT_PREFIX}${installId}`;
    await chrome.storage.local.set({
      [TELEMETRY_INSTALL_ID_KEY]: installId,
      [countKey]: LOGI_FEEDBACK_MIN_EVENTS - 2,
      soc_extension_config: { telemetryEnabled: true }
    });
    const send = vi.fn(async () => true);
    vi.doMock('../background/posthogTelemetry.js', () => ({ sendPosthogLogiUsage: send }));

    try {
      const { captureLogiUsage } = await import('../background/logi/posthogLogiTelemetry.js');
      send.mockResolvedValueOnce(false);
      expect(await captureLogiUsage({ action: 'tool_call' })).toBe(false);
      expect((await chrome.storage.local.get(countKey))[countKey]).toBe(LOGI_FEEDBACK_MIN_EVENTS - 2);

      await Promise.all(['tool_call', 'new_chat'].map((action) => captureLogiUsage({ action })));
      expect((await chrome.storage.local.get(countKey))[countKey]).toBe(LOGI_FEEDBACK_MIN_EVENTS);
      await captureLogiUsage({ action: 'tool_call' });
      expect((await chrome.storage.local.get(countKey))[countKey]).toBe(LOGI_FEEDBACK_MIN_EVENTS);

      await chrome.storage.local.set({ soc_extension_config: { telemetryEnabled: false }, [countKey]: LOGI_FEEDBACK_MIN_EVENTS - 1 });
      expect(await captureLogiUsage({ action: 'tool_call' })).toBe(false);
      expect((await chrome.storage.local.get(countKey))[countKey]).toBe(LOGI_FEEDBACK_MIN_EVENTS - 1);
      expect(send).toHaveBeenCalledTimes(4);
    } finally {
      vi.doUnmock('../background/posthogTelemetry.js');
      await chrome.storage.local.remove([TELEMETRY_INSTALL_ID_KEY, countKey, 'soc_extension_config']);
    }
  });
});
