import { describe, expect, it, vi } from 'vitest';
import {
  clampPanelWidth,
  LOGI_PANEL_WIDTH_DEFAULT,
  LOGI_PANEL_WIDTH_MAX,
  LOGI_PANEL_WIDTH_MIN,
  normalizePanelLayout
} from '../code/lib/logi/logiPanelPrefs.js';
import {
  computeLogiAvailability,
  isLogiShortcut,
  isRealAdvisorButton,
  resolveShortcutContext,
  setLogiContextProvider,
  shouldRevealAdvisorButton
} from '../code/lib/logi/logiAvailability.js';
import { buildLogiErrorMessage, logiErrorWantsSettingsLink, resolveLogiErrorKey } from '../code/lib/logi/logiErrorText.js';
import { createStreamRenderScheduler } from '../code/lib/logi/logiStreamRender.js';
import { requestLogiChat } from '../code/lib/logi/logiTransport.js';
import { tForLang } from '../code/lib/logi/logiI18n.js';
import { buildLogiSessionKey } from '../shared/logi/logiAdvisorSession.js';
import {
  buildUserMessageHtml,
  buildToolsUnsupportedNoticeHtml,
  buildComposerAttachmentsHtml,
  buildAssistantMessageHtml,
  parseToolArguments,
  stripInvisibleChars
} from '../code/lib/logi/logiMessageView.js';
import {
  buildQueuedMessageLlmText,
  normalizeLineRef,
  normalizeQuoteRef,
  normalizeSummaryRef,
  formatLineRefBadgeLabel
} from '../code/lib/logi/logiAttachments.js';
import { LOGI_AVATAR_SVG, QUICK_ACTION_META } from '../code/lib/logi/logiIcons.js';
import {
  buildProviderConfigPayload,
  computeProviderCardState,
  describeOriginNotice,
  errorKeyFromFailure,
  formatLogiLanguageOptionLabel,
  providerIdFor,
  resolveModePatch,
  resolveOriginInfo,
  validateProviderForm
} from '../popup/logi/logiSettingsLogic.js';
import { LOGI_LANGUAGES } from '../shared/logi/logiLanguages.js';

const tEcho = (key, params) => {
  let out = key;
  if (params) for (const [k, v] of Object.entries(params)) out += ` {${k}=${v}}`;
  return out;
};

describe('logiPanelPrefs', () => {
  it('clamps width to the allowed range and rounds it', () => {
    expect(clampPanelWidth(10)).toBe(LOGI_PANEL_WIDTH_MIN);
    expect(clampPanelWidth(99999)).toBe(LOGI_PANEL_WIDTH_MAX);
    expect(clampPanelWidth(500.4)).toBe(500);
    expect(clampPanelWidth(Number.NaN)).toBe(LOGI_PANEL_WIDTH_DEFAULT);
  });

  it('normalizes stored layouts and rejects non-objects', () => {
    expect(normalizePanelLayout(null)).toBeNull();
    expect(normalizePanelLayout('docked')).toBeNull();
    expect(normalizePanelLayout({ mode: 'float', width: 600 })).toEqual({ mode: 'float', width: 600 });
    expect(normalizePanelLayout({ mode: 'weird', width: 'x' })).toEqual({ mode: 'docked', width: LOGI_PANEL_WIDTH_DEFAULT });
  });
});

describe('logiAvailability: gating of the Logi entry points', () => {
  it('is available only when enabled AND operational and telemetry is not required-but-off', () => {
    expect(computeLogiAvailability({ config: { enabled: true, operational: true, showButton: true } }).available).toBe(true);
    expect(computeLogiAvailability({ config: { enabled: true, operational: false } }).available).toBe(false);
    expect(computeLogiAvailability({ config: { enabled: false, operational: true } }).available).toBe(false);
    expect(
      computeLogiAvailability({ config: { enabled: true, operational: true }, telemetryRequired: true }).available
    ).toBe(false);
    expect(computeLogiAvailability(null).available).toBe(false);
    expect(computeLogiAvailability(undefined).available).toBe(false);
  });

  it('shows the button only when showButton is also true', () => {
    const btn = { classList: { contains: (c) => c === 'logi-advisor-btn' } };
    const on = computeLogiAvailability({ config: { enabled: true, operational: true, showButton: true } });
    const off = computeLogiAvailability({ config: { enabled: true, operational: true, showButton: false } });
    expect(shouldRevealAdvisorButton(on, btn)).toBe(true);
    expect(shouldRevealAdvisorButton(off, btn)).toBe(false);
  });

  it('never reveals the hidden bootstrap helper of code.html / health-monitor.html', () => {
    const helper = { classList: { contains: () => false }, dataset: {} };
    const available = computeLogiAvailability({ config: { enabled: true, operational: true, showButton: true } });
    expect(isRealAdvisorButton(helper)).toBe(false);
    expect(shouldRevealAdvisorButton(available, helper)).toBe(false);
  });

  it('honours an explicit data-logi-bootstrap="hidden" even on the real button', () => {
    const btn = { classList: { contains: (c) => c === 'logi-advisor-btn' }, dataset: { logiBootstrap: 'hidden' } };
    const available = computeLogiAvailability({ config: { enabled: true, operational: true, showButton: true } });
    expect(isRealAdvisorButton(btn)).toBe(false);
    expect(shouldRevealAdvisorButton(available, btn)).toBe(false);
  });

  it('recognises the Ctrl/Cmd+Shift+L shortcut only', () => {
    expect(isLogiShortcut({ key: 'l', ctrlKey: true, shiftKey: true })).toBe(true);
    expect(isLogiShortcut({ key: 'L', metaKey: true, shiftKey: true })).toBe(true);
    expect(isLogiShortcut({ key: 'l', ctrlKey: true, shiftKey: false })).toBe(false);
    expect(isLogiShortcut({ key: 'k', ctrlKey: true, shiftKey: true })).toBe(false);
    expect(isLogiShortcut({ key: 'l', shiftKey: true })).toBe(false);
  });
});

describe('logiAvailability: host context provider for the shortcut', () => {
  it('uses the host provider when it returns an object', async () => {
    setLogiContextProvider(() => ({ payload: { logId: 'host' } }));
    expect(await resolveShortcutContext({ payload: { logId: 'mount' } })).toEqual({ payload: { logId: 'host' } });
    setLogiContextProvider(null);
  });

  it('falls back to the mount-time context when no provider, a null result or a throw', async () => {
    const fallback = { payload: { logId: 'mount' } };
    setLogiContextProvider(null);
    expect(await resolveShortcutContext(fallback)).toBe(fallback);
    setLogiContextProvider(() => null);
    expect(await resolveShortcutContext(fallback)).toBe(fallback);
    setLogiContextProvider(() => {
      throw new Error('boom');
    });
    expect(await resolveShortcutContext(fallback)).toBe(fallback);
    setLogiContextProvider(null);
  });

  it('awaits an async provider', async () => {
    setLogiContextProvider(async () => ({ payload: { logId: 'async' } }));
    expect(await resolveShortcutContext({})).toEqual({ payload: { logId: 'async' } });
    setLogiContextProvider(null);
  });
});

describe('logiErrorText: no raw backend strings reach the user', () => {
  it('maps known backend codes to i18n keys', () => {
    expect(resolveLogiErrorKey('LOGI_NOT_ENTITLED')).toBe('logi.error.notEntitled');
    expect(resolveLogiErrorKey('LOGI_PROVIDER_NOT_CONFIGURED')).toBe('logi.error.providerNotConfigured');
    expect(resolveLogiErrorKey('LOGI_OPENROUTER_HTTP_429')).toMatch(/^logi\.error\.provider/);
    expect(resolveLogiErrorKey('MAX_CHATS_DAY')).toBe('logi.error.maxChatsDay');
  });

  it('uses the service worker errorKey when it is present', () => {
    expect(resolveLogiErrorKey('LLM_ERROR', 'x', 'logi.error.providerAuth')).toBe('logi.error.providerAuth');
  });

  it('ignores a non-i18n errorKey and falls back to mapping', () => {
    expect(resolveLogiErrorKey('LOGI_NOT_ENTITLED', '', 'javascript:alert(1)')).toBe('logi.error.notEntitled');
  });

  it('never appends the raw English error text (the old "(error)" suffix is gone)', () => {
    const msg = buildLogiErrorMessage(
      { reason: 'LLM_ERROR', error: 'Provider said: secret raw English text' },
      { t: tEcho }
    );
    expect(msg).not.toContain('secret raw English');
    expect(msg).not.toContain('(');
    expect(msg).toBe('logi.error.generic');
  });

  it('maps legacy UI reasons to their message', () => {
    expect(buildLogiErrorMessage({ reason: 'LLM_TIMEOUT' }, { t: tEcho })).toBe('logi.error.timeout');
    expect(buildLogiErrorMessage({ reason: 'LLM_NETWORK' }, { t: tEcho })).toBe('logi.error.network');
  });

  it('adds the settings link only for keys the user can fix in Settings', () => {
    expect(logiErrorWantsSettingsLink('logi.error.noKey')).toBe(true);
    expect(logiErrorWantsSettingsLink('logi.error.timeout')).toBe(false);
    const withLink = buildLogiErrorMessage(
      { reason: 'LOGI_PROVIDER_NOT_CONFIGURED' },
      { t: tEcho, settingsUrl: 'chrome-extension://x/popup/settings.html#settingsLogi' }
    );
    expect(withLink).toContain('[apexLogViewer.logi.error.openSettings](chrome-extension://x/popup/settings.html#settingsLogi)');
    const noLink = buildLogiErrorMessage({ reason: 'LLM_TIMEOUT' }, { t: tEcho, settingsUrl: 'x' });
    expect(noLink).not.toContain('](');
  });
});

describe('logiStreamRender: coalesced streaming renders', () => {
  function fakeFrames() {
    const queue = new Map();
    let next = 1;
    return {
      raf: (cb) => {
        const id = next;
        next += 1;
        queue.set(id, cb);
        return id;
      },
      caf: (id) => queue.delete(id),
      runFrame: () => {
        const cbs = [...queue.values()];
        queue.clear();
        cbs.forEach((cb) => cb());
      },
      size: () => queue.size
    };
  }

  it('renders once per frame however many deltas arrived', () => {
    const frames = fakeFrames();
    const render = vi.fn();
    const sched = createStreamRenderScheduler({ render, raf: frames.raf, caf: frames.caf });
    for (let i = 0; i < 50; i += 1) sched.schedule();
    expect(frames.size()).toBe(1);
    expect(render).not.toHaveBeenCalled();
    frames.runFrame();
    expect(render).toHaveBeenCalledTimes(1);
    expect(sched.pending).toBe(false);
  });

  it('flush renders immediately and cancels the pending frame (final render is exact)', () => {
    const frames = fakeFrames();
    const render = vi.fn();
    const sched = createStreamRenderScheduler({ render, raf: frames.raf, caf: frames.caf });
    sched.schedule();
    sched.flush();
    expect(render).toHaveBeenCalledTimes(1);
    expect(frames.size()).toBe(0);
    frames.runFrame();
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('cancel drops the pending render without rendering', () => {
    const frames = fakeFrames();
    const render = vi.fn();
    const sched = createStreamRenderScheduler({ render, raf: frames.raf, caf: frames.caf });
    sched.schedule();
    sched.cancel();
    expect(frames.size()).toBe(0);
    expect(render).not.toHaveBeenCalled();
  });

  it('falls back to a ~50 ms timer without requestAnimationFrame', () => {
    vi.useFakeTimers();
    try {
      const render = vi.fn();
      const sched = createStreamRenderScheduler({ render, raf: null });
      sched.schedule();
      sched.schedule();
      expect(render).not.toHaveBeenCalled();
      vi.advanceTimersByTime(49);
      expect(render).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(render).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('timer fallback cancels cleanly on flush', () => {
    vi.useFakeTimers();
    try {
      const render = vi.fn();
      const sched = createStreamRenderScheduler({ render, raf: null });
      sched.schedule();
      sched.flush();
      vi.advanceTimersByTime(200);
      expect(render).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('logiTransport: streaming port with one-shot fallback', () => {
  function fakePort() {
    const listeners = { message: [], disconnect: [] };
    return {
      postMessage: vi.fn(),
      disconnect: vi.fn(),
      onMessage: { addListener: (fn) => listeners.message.push(fn) },
      onDisconnect: { addListener: (fn) => listeners.disconnect.push(fn) },
      emitMessage: (msg) => listeners.message.forEach((fn) => fn(msg)),
      emitDisconnect: () => listeners.disconnect.forEach((fn) => fn())
    };
  }

  it('uses the one-shot message when there is no port API or no onDelta', async () => {
    const bg = vi.fn(async () => ({ ok: true, content: 'x' }));
    const res = await requestLogiChat({ requestId: 1 }, {}, { bg, chromeApi: {} });
    expect(res).toEqual({ ok: true, content: 'x' });
    expect(bg).toHaveBeenCalledWith({ type: 'aiAdvisor:chat', requestId: 1 });
  });

  it('streams deltas and resolves with the done result', async () => {
    const port = fakePort();
    const bg = vi.fn();
    const onDelta = vi.fn();
    const promise = requestLogiChat({ requestId: 2 }, { onDelta }, {
      bg,
      chromeApi: { runtime: { connect: vi.fn(() => port) } }
    });
    port.emitMessage({ type: 'delta', text: 'Hel' });
    port.emitMessage({ type: 'delta', text: 'lo' });
    port.emitMessage({ type: 'done', result: { ok: true, content: 'Hello' } });
    expect(onDelta.mock.calls.map((c) => c[0])).toEqual(['Hel', 'lo']);
    expect(await promise).toEqual({ ok: true, content: 'Hello' });
    expect(port.disconnect).toHaveBeenCalled();
    expect(bg).not.toHaveBeenCalled();
  });

  it('discards an old background reply that did not acknowledge the attachment', async () => {
    const port = fakePort();
    const onDelta = vi.fn();
    const promise = requestLogiChat({ messages: [{ role: 'user', images: ['attached'] }] }, { onDelta }, {
      bg: vi.fn(),
      chromeApi: { runtime: { connect: () => port } }
    });
    port.emitMessage({ type: 'delta', text: 'I cannot see it.' });
    port.emitMessage({ type: 'done', result: { ok: true, content: 'I cannot see it.' } });
    expect(onDelta).not.toHaveBeenCalled();
    expect(await promise).toEqual({ ok: false, reason: 'LOGI_IMAGES_EXTENSION_RELOAD' });
  });

  it('keeps the real reason and errorKey from a port error (no raw text is surfaced)', async () => {
    const port = fakePort();
    const promise = requestLogiChat({}, { onDelta: () => {} }, {
      bg: vi.fn(),
      chromeApi: { runtime: { connect: () => port } }
    });
    port.emitMessage({ type: 'error', reason: 'LOGI_PROVIDER_HTTP_401', error: 'raw', errorKey: 'logi.error.providerAuth' });
    const res = await promise;
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('LOGI_PROVIDER_HTTP_401');
    expect(res.errorKey).toBe('logi.error.providerAuth');
  });

  it('falls back to a one-shot request when the port disconnects mid-stream', async () => {
    const port = fakePort();
    const bg = vi.fn(async () => ({ ok: true, content: 'recovered' }));
    const promise = requestLogiChat({ requestId: 3 }, { onDelta: () => {} }, {
      bg,
      chromeApi: { runtime: { connect: () => port } }
    });
    port.emitDisconnect();
    expect(await promise).toEqual({ ok: true, content: 'recovered' });
    expect(bg).toHaveBeenCalledTimes(1);
  });

  it('falls back when connect throws', async () => {
    const bg = vi.fn(async () => ({ ok: true }));
    const res = await requestLogiChat({}, { onDelta: () => {} }, {
      bg,
      chromeApi: {
        runtime: {
          connect: () => {
            throw new Error('Extension context invalidated');
          }
        }
      }
    });
    expect(res).toEqual({ ok: true });
  });
});

describe('logiI18n: model-facing text follows the chat language', () => {
  const dict = {
    en: { 'k.header': 'Prior summary:' },
    es: { 'k.header': 'Resumen previo:', 'k.params': 'Hola {name}' }
  };
  it('uses es for es and en for everything else', () => {
    expect(tForLang('es', 'k.header', undefined, dict)).toBe('Resumen previo:');
    expect(tForLang('es-ES', 'k.header', undefined, dict)).toBe('Resumen previo:');
    expect(tForLang('en', 'k.header', undefined, dict)).toBe('Prior summary:');
    expect(tForLang('fr', 'k.header', undefined, dict)).toBe('Prior summary:');
  });
  it('substitutes placeholders and falls back to the key', () => {
    expect(tForLang('es', 'k.params', { name: 'Ana' }, dict)).toBe('Hola Ana');
    expect(tForLang('en', 'missing.key', undefined, dict)).toBe('missing.key');
  });
});

describe('logiMessageView: pure builders', () => {
  const deps = { t: tEcho, persona: 'Aria' };

  it('uses the persona name (config.personaName) instead of a fixed "Logi"', () => {
    const html = buildAssistantMessageHtml({ bodyHtml: '<p>x</p>' }, deps);
    expect(html).toContain('Aria');
    expect(html).not.toContain('>Logi<');
  });

  it('falls back to "Logi" when no persona is configured', () => {
    const html = buildAssistantMessageHtml({ bodyHtml: '' }, { t: tEcho });
    expect(html).toContain('>Logi<');
  });

  it('escapes the persona name', () => {
    const html = buildAssistantMessageHtml({ bodyHtml: '' }, { t: tEcho, persona: '<img src=x onerror=1>' });
    expect(html).not.toContain('<img');
  });

  it('renders a quick-action pill for known actions and escapes plain user text', () => {
    const pill = buildUserMessageHtml({ role: 'user', quickActionId: 'limits' }, { t: tEcho, getQuickActionLabels: () => ({ limits: 'L' }) });
    expect(pill).toContain('logi-advisor-msg--quick-action');
    const plain = buildUserMessageHtml({ role: 'user', content: '<b>hi</b>' }, deps);
    expect(plain).toContain('&lt;b&gt;hi&lt;/b&gt;');
  });

  it('renders the tools-unsupported notice from i18n keys only', () => {
    const html = buildToolsUnsupportedNoticeHtml({ t: tEcho });
    expect(html).toContain('logi.ui.toolsUnsupported.title');
    expect(html).toContain('logi.ui.toolsUnsupported.body');
    expect(html).toContain('role="note"');
  });

  it('tolerates malformed tool arguments', () => {
    expect(parseToolArguments('{"a":1}')).toEqual({ a: 1 });
    expect(parseToolArguments('[1,2]')).toEqual({});
    expect(parseToolArguments('{not json')).toEqual({});
    expect(parseToolArguments(undefined)).toEqual({});
  });

  it('strips zero-width characters', () => {
    expect(stripInvisibleChars('a​b﻿c')).toBe('abc');
  });

  it('exports an avatar and icons for every quick action', () => {
    expect(LOGI_AVATAR_SVG).toContain('<svg');
    for (const meta of Object.values(QUICK_ACTION_META)) expect(meta.icon).toContain('<svg');
  });
});

describe('logiMessageView: composer attachment badges', () => {
  const deps = { t: tEcho };
  it('renders nothing when there is nothing attached', () => {
    expect(buildComposerAttachmentsHtml({}, deps)).toBe('');
    expect(buildComposerAttachmentsHtml({ summary: null, line: null, quote: null }, deps)).toBe('');
  });

  it('renders one badge per attachment with a stable remove button id and an i18n aria-label', () => {
    const html = buildComposerAttachmentsHtml(
      { summary: { content: 'S' }, line: { startLine: 3, endLine: 9, logId: 'L1' }, quote: { content: 'Q' } },
      deps
    );
    expect(html.match(/logi-advisor-line-badge"/g)?.length ?? 0).toBeGreaterThanOrEqual(1);
    for (const id of ['logiAdvisorSummaryAttachClear', 'logiAdvisorLineAttachClear', 'logiAdvisorQuoteAttachClear']) {
      expect(html).toContain(`id="${id}"`);
    }
    expect(html).toContain('aria-label="apexLogViewer.logi.lineBadgeRemove"');
  });

  it('escapes attachment content (a quoted reply can contain markup)', () => {
    const html = buildComposerAttachmentsHtml({ quote: { content: '<img src=x onerror=alert(1)>' } }, deps);
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });
});

describe('logiAttachments: composer state', () => {
  it('normalizes line refs (order, bounds, logId)', () => {
    expect(normalizeLineRef({ startLine: 9, endLine: 3, logId: 'a' })).toEqual({ startLine: 3, endLine: 9, logId: 'a' });
    expect(normalizeLineRef({ startLine: 0, endLine: 3 })).toBeNull();
    expect(normalizeLineRef(null)).toBeNull();
  });

  it('normalizes quote and summary refs', () => {
    expect(normalizeQuoteRef({ content: '  hi  ' })).toEqual({ content: 'hi' });
    expect(normalizeQuoteRef({ content: '   ' })).toBeNull();
    expect(normalizeSummaryRef({ content: 'S' })).toEqual({ content: 'S' });
  });

  it('labels a single line and a range', () => {
    expect(formatLineRefBadgeLabel({ startLine: 4, endLine: 4, logId: 'L1' })).toContain('4');
    expect(formatLineRefBadgeLabel({ startLine: 4, endLine: 9, logId: 'L1' })).toContain('9');
  });

  it('builds the model text for a bare follow-up', () => {
    expect(buildQueuedMessageLlmText('hello', null, null, null)).toBe('hello');
  });
});

describe('logiSettingsLogic: provider settings gating', () => {
  it('provider ids are stable', () => {
    expect(providerIdFor('openai')).toBe('openai-default');
  });

  it('rejects an invalid URL before any permission prompt', () => {
    const res = validateProviderForm({ type: 'openai', baseUrl: 'http://evil.example', apiKey: 'k', authType: 'bearer' }, null);
    expect(res.ok).toBe(false);
  });

  it('accepts localhost http for local servers', () => {
    const res = validateProviderForm(
      { type: 'openai-compatible', baseUrl: 'http://localhost:11434/v1', apiKey: '', authType: 'none' },
      null
    );
    expect(res.ok).toBe(true);
    expect(res.pattern).toBe('http://localhost:11434/*');
  });

  it('requires a key for keyed providers and says which key message applies', () => {
    const fresh = validateProviderForm({ type: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', apiKey: '', authType: 'x-api-key' }, null);
    expect(fresh).toEqual({ ok: false, messageKey: 'logi.error.noKey' });
    const existing = validateProviderForm(
      { type: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', apiKey: '', authType: 'x-api-key' },
      { keySuffix: '1234', provider: 'anthropic', baseUrl: 'https://api.anthropic.com/v1' }
    );
    expect(existing.ok).toBe(true);
  });

  it('never reuses a stored key for a different host', () => {
    const res = validateProviderForm(
      { type: 'openai-compatible', baseUrl: 'https://other.example/v1', apiKey: '', authType: 'bearer' },
      { keySuffix: '1234', provider: 'openai-compatible', baseUrl: 'https://mine.example/v1' }
    );
    expect(res).toEqual({ ok: false, messageKey: 'logi.error.providerKeyRequired' });
  });

  it('keeps a keyless local server valid', () => {
    const res = validateProviderForm(
      { type: 'openai-compatible', baseUrl: 'http://127.0.0.1:1234/v1', apiKey: '', authType: 'none' },
      null
    );
    expect(res.ok).toBe(true);
  });

  it('requires a custom header name for the custom auth type', () => {
    const bad = validateProviderForm(
      { type: 'openai-compatible', baseUrl: 'https://x.example/v1', apiKey: 'k', authType: 'custom', customHeaderName: '' },
      null
    );
    expect(bad.ok).toBe(false);
  });

  it('validates a models endpoint only on the same origin', () => {
    const ok = validateProviderForm(
      { type: 'openai-compatible', baseUrl: 'https://x.example/v1', apiKey: 'k', authType: 'bearer', modelsEndpoint: 'https://x.example/v1/models' },
      null
    );
    expect(ok.ok).toBe(true);
    const cross = validateProviderForm(
      { type: 'openai-compatible', baseUrl: 'https://x.example/v1', apiKey: 'k', authType: 'bearer', modelsEndpoint: 'https://y.example/models' },
      null
    );
    expect(cross.ok).toBe(false);
  });

  it('asks Chrome only for the exact origin of the base URL', () => {
    expect(resolveOriginInfo('https://llm.example.com/v1/chat')).toEqual({
      pattern: 'https://llm.example.com/*',
      display: 'https://llm.example.com'
    });
    expect(resolveOriginInfo('not a url')).toBeNull();
  });

  it('describes the origin notice only when a grant is still needed', () => {
    expect(describeOriginNotice({ baseUrl: '', granted: false })).toEqual({ state: 'hidden' });
    expect(describeOriginNotice({ baseUrl: 'nope', granted: false })).toEqual({ state: 'invalid' });
    expect(describeOriginNotice({ baseUrl: 'https://a.example', granted: true }).state).toBe('hidden');
    const ask = describeOriginNotice({ baseUrl: 'https://a.example/v1', granted: false });
    expect(ask.state).toBe('permission');
    expect(ask.display).toBe('https://a.example');
  });

  it('builds the save payload with the auth type and only the fields that apply', () => {
    const payload = buildProviderConfigPayload(
      { type: 'openai-compatible', baseUrl: 'http://localhost:11434/v1', apiKey: 'ignored', authType: 'none', model: 'llama3', modelsEndpoint: '' },
      'Ollama'
    );
    expect(payload.apiKey).toBe('');
    expect(payload.authType).toBe('none');
    expect(payload.customHeaderName).toBe('');
    expect(payload.id).toBe('openai-compatible-default');
  });

  it('derives the status line and the buttons from saved/active/tested state', () => {
    const unsaved = computeProviderCardState({ saved: null, active: false, tested: false, dirty: false });
    expect(unsaved.canUse).toBe(false);
    expect(unsaved.status[0].key).toBe('settings.logi.statusSavePending');

    const dirty = computeProviderCardState({ saved: { configured: true, model: 'm' }, active: false, tested: true, dirty: true });
    expect(dirty.canUse).toBe(false);
    expect(dirty.status[0].key).toBe('settings.logi.statusDirty');

    const needsTest = computeProviderCardState({ saved: { configured: true, keySuffix: '9999', model: 'm' }, active: false, tested: false, dirty: false });
    expect(needsTest.canUse).toBe(true);
    expect(needsTest.status.map((s) => s.key)).toContain('settings.logi.statusNeedsTest');

    const noModel = computeProviderCardState({ saved: { configured: true, keySuffix: '9999' }, active: false, tested: false, dirty: false });
    expect(noModel.canLoadModels).toBe(true);
    expect(noModel.canUse).toBe(false);
    expect(noModel.canTest).toBe(false);
    expect(noModel.status.map((s) => s.key)).toContain('settings.logi.statusNeedsModel');

    const active = computeProviderCardState({ saved: { configured: true, keySuffix: '9999', model: 'm' }, active: true, tested: true, dirty: false });
    expect(active.inUse).toBe(true);
    expect(active.canUse).toBe(false);
  });

  it('never persists a provider selection that is not usable (the save-before-test rule)', () => {
    expect(resolveModePatch({ draftProviderId: null, persistedProviderId: 'openai-default', usable: false })).toEqual({
      logiMode: 'free',
      logiProviderId: null
    });
    expect(resolveModePatch({ draftProviderId: 'openai-default', persistedProviderId: null, usable: false })).toBeNull();
    expect(resolveModePatch({ draftProviderId: 'openai-default', persistedProviderId: null, usable: true })).toEqual({
      logiMode: 'byok',
      logiProviderId: 'openai-default'
    });
    expect(resolveModePatch({ draftProviderId: 'openai-default', persistedProviderId: 'openai-default', usable: false })).toEqual({
      logiMode: 'byok',
      logiProviderId: 'openai-default'
    });
  });

  it('maps failures to i18n keys and prefers the errorKey from the service worker', () => {
    expect(errorKeyFromFailure({ ok: false, reason: 'LOGI_PROVIDER_HTTP_401', errorKey: 'logi.error.providerAuth' })).toBe('logi.error.providerAuth');
    expect(errorKeyFromFailure({ ok: false, reason: 'LOGI_PROVIDER_KEY_REQUIRED' })).toBe('logi.error.providerKeyRequired');
    expect(errorKeyFromFailure(new Error('LOGI_PROVIDER_HOST_PERMISSION_DENIED'))).toBe('logi.error.providerHostDenied');
    expect(errorKeyFromFailure({ ok: false, reason: 'x' })).toBe('logi.error.generic');
  });

  it('formats language options with the native name and the localized name', () => {
    const en = LOGI_LANGUAGES.find((l) => l.code === 'en');
    const es = LOGI_LANGUAGES.find((l) => l.code === 'es');
    expect(formatLogiLanguageOptionLabel(en, 'es', () => 'inglés')).toBe('English — inglés');
    expect(formatLogiLanguageOptionLabel(es, 'en', () => 'Spanish')).toBe('Español — Spanish');
    // identical names are shown once; a failing name source falls back to the English name
    expect(formatLogiLanguageOptionLabel(en, 'en', () => 'English')).toBe('English');
    expect(formatLogiLanguageOptionLabel(es, 'en', () => { throw new Error('x'); })).toBe('Español — Spanish');
  });
});

describe('logiUi i18n namespace', () => {
  it('keeps every new key present in both languages (already enforced by i18nParity)', async () => {
    const { logiUiEs, logiUiEn } = await import('../shared/i18n/logiUi.js');
    expect(Object.keys(logiUiEs).sort()).toEqual(Object.keys(logiUiEn).sort());
    for (const key of Object.keys(logiUiEs)) {
      expect(logiUiEs[key].trim(), key).not.toBe('');
      expect(logiUiEn[key].trim(), key).not.toBe('');
    }
  });

  it('uses the documented namespaces only', async () => {
    const { logiUiEs } = await import('../shared/i18n/logiUi.js');
    for (const key of Object.keys(logiUiEs)) {
      expect(key.startsWith('logi.ui.') || key.startsWith('settings.logi.'), key).toBe(true);
    }
  });

  it('builds the chat session key from the org + log, unchanged', () => {
    expect(buildLogiSessionKey({ orgId: 'org1', logId: 'L1' })).toBe('org1::L1');
  });
});
