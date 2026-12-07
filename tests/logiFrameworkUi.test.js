import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildChatSessionPayload,
  buildHealthMonitorContext,
  buildSendPreview,
  createRecordDataConsent,
  errorKeyForReason,
  insightToPlainText,
  isNoContextError,
  needsRecordDataConfirmation,
  pickActiveSurface,
  safeHttpUrl,
  usableNextSteps
} from '../code/ui/logiSurfaceLogic.js';
import { getTranslationDictionaries } from '../shared/i18n.js';

const surfaces = [
  { id: 'logi.query-explorer', toolId: 'QueryExplorer', panelId: 'queryExplorerPanel' },
  { id: 'logi.org-limits', toolId: 'OrgLimits', panelId: 'orgLimitsPanel' }
];

describe('pickActiveSurface', () => {
  it('matches by the active tool id', () => {
    expect(pickActiveSurface(surfaces, { toolId: 'OrgLimits' })?.id).toBe('logi.org-limits');
  });

  it('falls back to a visible panel when the tool id is unknown', () => {
    expect(pickActiveSurface(surfaces, { toolId: '', isPanelVisible: (id) => id === 'queryExplorerPanel' })?.id).toBe('logi.query-explorer');
  });

  it('returns null when no registered surface matches (tool without Logi)', () => {
    expect(pickActiveSurface(surfaces, { toolId: 'DataWorkbench', isPanelVisible: () => false })).toBeNull();
    expect(pickActiveSurface([], { toolId: 'OrgLimits' })).toBeNull();
  });
});

describe('record-data consent', () => {
  it('is per surface AND per org, and can be reset', () => {
    const consent = createRecordDataConsent();
    expect(consent.has('logi.query-explorer', 'orgA')).toBe(false);
    consent.grant('logi.query-explorer', 'orgA');
    expect(consent.has('logi.query-explorer', 'orgA')).toBe(true);
    expect(consent.has('logi.query-explorer', 'orgB')).toBe(false);
    expect(consent.has('logi.data-import', 'orgA')).toBe(false);
    consent.reset();
    expect(consent.has('logi.query-explorer', 'orgA')).toBe(false);
  });

  it('only record-data actions need confirmation, and only once', () => {
    expect(needsRecordDataConfirmation({ dataClass: 'record-data' }, false)).toBe(true);
    expect(needsRecordDataConfirmation({ dataClass: 'record-data' }, true)).toBe(false);
    expect(needsRecordDataConfirmation({ dataClass: 'metadata' }, false)).toBe(false);
  });
});

describe('buildSendPreview (what the user sees is what the background sends)', () => {
  const context = { query: 'SELECT Id FROM Contact', rows: [{ Email: 'a@b.co', Name: 'Zed' }] };

  it('shows schema and aggregates only until consent is given', () => {
    const preview = buildSendPreview(context, { dataClass: 'record-data', confirmedRecordData: false });
    expect(preview.droppedRecordData).toBe(true);
    expect(preview.json).not.toContain('Zed');
    expect(preview.json).not.toContain('a@b.co');
    expect(preview.maskedRows).toBe(false);
  });

  it('shows masked rows after consent', () => {
    const preview = buildSendPreview(context, { dataClass: 'record-data', confirmedRecordData: true });
    expect(preview.json).toContain('Zed');
    expect(preview.json).toContain('[email]');
    expect(preview.json).not.toContain('a@b.co');
    expect(preview.maskedRows).toBe(true);
  });

  it('never previews rows for metadata actions', () => {
    expect(buildSendPreview({ a: 1 }, { dataClass: 'metadata', confirmedRecordData: true }).maskedRows).toBe(false);
  });
});

describe('errorKeyForReason', () => {
  const { es, en } = getTranslationDictionaries();

  it.each([
    ['LOGI_SURFACE_DISABLED', 'logi.framework.error.surfaceDisabled'],
    ['LOGI_EMPTY_RESPONSE', 'logi.framework.error.emptyResponse'],
    ['LOGI_ACTION_UNKNOWN', 'logi.framework.error.actionUnknown'],
    ['LOGI_NO_CONTEXT', 'logi.framework.error.actionUnknown'],
    ['', 'logi.framework.error.unknown']
  ])('keeps the framework key for %s', (reason, key) => {
    expect(errorKeyForReason(reason)).toBe(key);
    expect(es[key]).toBeTruthy();
    expect(en[key]).toBeTruthy();
  });

  it.each([
    'LOGI_NOT_ENTITLED', 'MAX_CHATS_DAY', 'LLM_TIMEOUT', 'LLM_NETWORK', 'LOGI_PROVIDER_NOT_CONFIGURED',
    'LOGI_PROVIDER_HTTP_401', 'LOGI_PROVIDER_HTTP_404', 'LOGI_PROVIDER_HTTP_429', 'LOGI_PROVIDER_HTTP_503',
    'LOGI_OPENROUTER_HTTP_500', 'TELEMETRY_REQUIRED', 'LOGI_TIMEOUT', 'SOMETHING_ELSE'
  ])('delegates %s to core taxonomy and always resolves to translated text', (reason) => {
    const key = errorKeyForReason(reason);
    expect(key).toMatch(/^logi.(error|framework.error)./);
    expect(es[key]).toBeTruthy();
    expect(en[key]).toBeTruthy();
    expect(es[key]).not.toBe(reason);
  });

  it('distinguishes provider failures instead of one generic message', () => {
    const keys = new Set(['LOGI_PROVIDER_HTTP_401', 'LOGI_PROVIDER_HTTP_404', 'LOGI_PROVIDER_HTTP_429', 'LOGI_PROVIDER_HTTP_503'].map(errorKeyForReason));
    expect(keys.size).toBeGreaterThan(2);
  });
});

describe('next steps', () => {
  it('only allows http(s) links', () => {
    expect(safeHttpUrl('https://help.salesforce.com/x')).toBe('https://help.salesforce.com/x');
    expect(safeHttpUrl('http://localhost:3000/a')).toBe('http://localhost:3000/a');
    for (const bad of ['javascript:alert(1)', 'data:text/html,<script>', 'chrome-extension://x/y', 'file:///etc/passwd', 'not a url', '', null, undefined, 5]) {
      expect(safeHttpUrl(bad)).toBeNull();
    }
  });

  it('drops steps that could not work instead of rendering dead buttons', () => {
    const steps = [
      { label: 'Apply SOQL', kind: 'apply', payload: 'SELECT Id FROM Account' },
      { label: 'Apply empty', kind: 'apply', payload: '' },
      { label: 'Copy', kind: 'copy', payload: 'text' },
      { label: 'Copy nothing', kind: 'copy' },
      { label: 'Docs', kind: 'open', payload: 'https://example.com' },
      { label: 'Bad link', kind: 'open', payload: 'javascript:alert(1)' },
      { label: 'Ask', kind: 'ask', payload: 'why?' },
      { label: '', kind: 'copy', payload: 'x' },
      { label: 'Execute', kind: 'execute', payload: 'x' }
    ];
    expect(usableNextSteps(steps, { canApply: true, canAsk: true }).map((s) => s.label)).toEqual(['Apply SOQL', 'Copy', 'Docs', 'Ask']);
    // A tool without onApply never shows "apply"; without chat support never shows "ask".
    expect(usableNextSteps(steps, { canApply: false, canAsk: false }).map((s) => s.label)).toEqual(['Copy', 'Docs']);
    expect(usableNextSteps(null, { canApply: true, canAsk: true })).toEqual([]);
  });
});

describe('insightToPlainText / chat payload', () => {
  it('renders an insight as readable plain text', () => {
    const text = insightToPlainText({
      headline: 'Api at 94%', severity: 'critical',
      findings: [{ title: 'API', detail: '94% used', evidence: 'DailyApiRequests' }],
      nextSteps: [{ label: 'Review integrations', kind: 'ask' }]
    });
    expect(text).toContain('Api at 94%');
    expect(text).toContain('- API: 94% used [DailyApiRequests]');
    expect(text).toContain('1. Review integrations');
    expect(insightToPlainText({ markdown: '## hi' })).toBe('## hi');
    expect(insightToPlainText(null)).toBe('');
  });

  it('isolates the chat session per org and per surface', () => {
    const base = { surface: { id: 'logi.query-explorer' }, actionId: 'a', title: 'Query Explorer', context: {} };
    const a = buildChatSessionPayload({ ...base, orgId: 'orgA' });
    const b = buildChatSessionPayload({ ...base, orgId: 'orgB' });
    expect(a.orgId).toBe('orgA');
    expect(b.orgId).toBe('orgB');
    expect(a.logId).toBe('surface:logi.query-explorer');
    expect(buildChatSessionPayload({ ...base, orgId: '' }).orgId).toBeUndefined();
  });

  it('recognises the no-context sentinel', () => {
    expect(isNoContextError(new Error('LOGI_NO_CONTEXT'))).toBe(true);
    expect(isNoContextError(new Error('other'))).toBe(false);
  });
});

describe('buildHealthMonitorContext (structured results, never innerText)', () => {
  const sections = [
    { id: 'limits', group: 'infrastructure', title: 'limits' },
    { id: 'tests', group: 'quality', title: 'tests' },
    { id: 'async', group: 'operations', title: 'async' }
  ];

  it('throws LOGI_NO_CONTEXT until at least one section ran', () => {
    expect(() => buildHealthMonitorContext({ org: null, results: new Map(), sections })).toThrow('LOGI_NO_CONTEXT');
  });

  it('includes only sections that have results, with metrics, rows, chart and note', () => {
    const results = new Map([
      ['limits', {
        columns: ['Límite', 'Usado'], rows: Array.from({ length: 60 }, (_, i) => [`L${i}`, i]),
        metrics: [{ label: 'Críticos', value: '2' }], chart: { labels: ['A'], values: [94], suffix: '%' }, note: ''
      }],
      ['async', { columns: [], rows: [], metrics: [], note: 'No permission' }]
    ]);
    const ctx = buildHealthMonitorContext({ org: { name: 'Prod', apiVersion: '63.0' }, results, sections });
    expect(ctx.org).toEqual({ name: 'Prod', apiVersion: '63.0' });
    expect(ctx.sections.map((s) => s.id)).toEqual(['limits', 'async']);
    const limits = ctx.sections[0];
    expect(limits.rows).toHaveLength(25);
    expect(limits.rowCount).toBe(60);
    expect(limits.metrics).toEqual([{ label: 'Críticos', value: '2' }]);
    expect(limits.chart).toEqual({ labels: ['A'], values: [94], suffix: '%' });
    // A section that could not be queried is kept (the note says why), never silently dropped.
    expect(ctx.sections[1].note).toBe('No permission');
  });
});

describe('static guarantees of the UI sources', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
  const uiFiles = ['code/ui/logiSurfaceEntrypoints.js', 'code/ui/logiSurfaceRuntime.js', 'code/ui/logiInsightCard.js'];

  it('every literal t() key used by the framework UI exists in es and en', () => {
    const { es, en } = getTranslationDictionaries();
    const missing = [];
    for (const file of uiFiles) {
      for (const match of read(file).matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'/g)) {
        const key = match[1];
        if (!es[key]) missing.push(`${file}: ${key} (es)`);
        if (!en[key]) missing.push(`${file}: ${key} (en)`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('dynamic insight keys (severity, step kinds) exist in es and en', () => {
    const { es, en } = getTranslationDictionaries();
    for (const key of ['ok', 'info', 'warn', 'critical'].map((s) => `logi.insight.severity.${s}`)
      .concat(['copy', 'apply', 'open', 'ask'].map((k) => `logi.insight.step.${k}`))) {
      expect(es[key], key).toBeTruthy();
      expect(en[key], key).toBeTruthy();
    }
  });

  /** Failure output shows only the offending snippet, never a whole source file. */
  const offending = (source, pattern) => {
    const match = source.match(pattern);
    return match ? `…${source.slice(Math.max(0, match.index - 40), match.index + 80)}…` : null;
  };

  it('never builds markup from model output: no innerHTML/outerHTML/insertAdjacentHTML in the card, runtime or entrypoints', () => {
    for (const file of uiFiles) {
      expect(offending(read(file), /\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML/), file).toBeNull();
    }
  });

  it('does not read the DOM text of a tool to build context', () => {
    for (const file of [...uiFiles, 'code/health-monitor.js']) {
      const source = read(file);
      const logiPart = file === 'code/health-monitor.js'
        ? source.slice(source.indexOf('const HEALTH_SURFACE_ID'), source.indexOf('function groupLabel'))
        : source;
      expect(offending(logiPart, /innerText/), file).toBeNull();
    }
  });

  it('the phantom #logiAdvisorBtn is never created and the hardcoded Ask Logi ternary is gone', () => {
    for (const file of [...uiFiles, 'code/health-monitor.js']) {
      const source = read(file);
      expect(offending(source, /\.id\s*=\s*['"]logiAdvisorBtn/), file).toBeNull();
      expect(offending(source, /'Ask Logi'|'Preguntar a Logi'/), file).toBeNull();
    }
  });

  it('classic and v2 entry is created at runtime; the static legacy button markup is gone', () => {
    expect(read('code/code.html')).not.toContain('id="appLogiBtn"');
    expect(read('code/code.html')).toContain('./ui/logiInsightCard.css');
    expect(read('code/health-monitor.html')).not.toContain('healthMonitorLogi');
    expect(read('code/health-monitor.html')).toContain('./ui/logiInsightCard.css');
  });

  it('every path that hands context to the chat goes through the context budget (no raw getContext output)', () => {
    const runtime = read('code/ui/logiSurfaceRuntime.js');
    const entry = read('code/ui/logiSurfaceEntrypoints.js');
    // The only place that builds the chat context is openChatFor, and it budgets it.
    expect(runtime).toMatch(/budgetLogiContext\(context,/);
    expect(runtime.match(/getComparisonContext:/g)).toHaveLength(1);
    expect(entry.match(/getComparisonContext:/g)?.length).toBe(1);
    // The one in the entrypoints is the context-free fallback for tools without a surface.
    expect(entry).toMatch(/getComparisonContext: \(\) => \(\{\}\)/);
    expect(read('code/health-monitor.js')).not.toMatch(/openLogiAdvisor/);
  });

  it('code.js keeps exactly one setupLogiSurfaceEntrypoints call', () => {
    expect([...read('code/code.js').matchAll(/\bsetupLogiSurfaceEntrypoints\s*\(/g)]).toHaveLength(1);
  });

  it('every var(--sfoc-*) in the framework CSS has a fallback', () => {
    const css = read('code/ui/logiInsightCard.css');
    const withoutFallback = [...css.matchAll(/var\(--sfoc-[a-z0-9-]+\)/g)].map((m) => m[0]);
    expect(withoutFallback).toEqual([]);
  });

  it('the framework CSS defines a light-theme override', () => {
    expect(read('code/ui/logiInsightCard.css')).toContain("[data-ui-theme='light']");
  });
});
