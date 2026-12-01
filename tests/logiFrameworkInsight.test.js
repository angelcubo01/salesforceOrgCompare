import { describe, expect, it } from 'vitest';
import {
  buildInsightInstructions,
  extractFirstJsonObject,
  LOGI_INSIGHT_JSON_SCHEMA,
  normalizeLogiInsight,
  parseLogiInsight,
  removeTrailingCommas,
  resolveLogiActionResult
} from '../shared/logi/logiInsightSchema.js';

const GOOD = {
  headline: 'DailyApiRequests is at 94%',
  severity: 'critical',
  findings: [{ title: 'API quota', detail: '94% used', evidence: 'DailyApiRequests 94%' }],
  nextSteps: [{ label: 'Review integrations', kind: 'ask', payload: 'Which integrations use the most calls?' }]
};

describe('parseLogiInsight', () => {
  it('parses plain JSON', () => {
    const out = parseLogiInsight(JSON.stringify(GOOD));
    expect(out.ok).toBe(true);
    expect(out.insight).toEqual(GOOD);
  });

  it('handles ```json fences', () => {
    const out = parseLogiInsight(`\`\`\`json\n${JSON.stringify(GOOD, null, 2)}\n\`\`\``);
    expect(out.ok).toBe(true);
    expect(out.insight.headline).toBe(GOOD.headline);
  });

  it('handles unlabeled fences and leading/trailing prose', () => {
    const out = parseLogiInsight(`Sure, here is the analysis:\n\`\`\`\n${JSON.stringify(GOOD)}\n\`\`\`\nHope it helps!`);
    expect(out.ok).toBe(true);
    const bare = parseLogiInsight(`Here you go: ${JSON.stringify(GOOD)} -- done`);
    expect(bare.ok).toBe(true);
  });

  it('repairs trailing commas without touching commas inside strings', () => {
    const text = '{"headline":"a, ]b,","severity":"warn","findings":[{"title":"t","detail":"d",},],"nextSteps":[],}';
    const out = parseLogiInsight(text);
    expect(out.ok).toBe(true);
    expect(out.insight.headline).toBe('a, ]b,');
    expect(removeTrailingCommas('{"a":[1,2,],}')).toBe('{"a":[1,2]}');
  });

  it('ignores braces inside strings when extracting the object', () => {
    const text = `prefix {"headline":"use { and } carefully","severity":"info","findings":[],"nextSteps":[]} suffix`;
    expect(extractFirstJsonObject(text)).toContain('use { and } carefully');
    expect(parseLogiInsight(text).ok).toBe(true);
  });

  it('coerces unknown severity and step kinds to safe defaults', () => {
    const out = parseLogiInsight(JSON.stringify({
      headline: 'x', severity: 'URGENT', findings: [], nextSteps: [{ label: 'Run it', kind: 'execute', payload: 'rm -rf' }]
    }));
    expect(out.ok).toBe(true);
    expect(out.insight.severity).toBe('info');
    // An unknown kind can never become something executable: it is downgraded to a clipboard copy.
    expect(out.insight.nextSteps[0].kind).toBe('copy');
  });

  it('caps list sizes and field lengths', () => {
    const out = parseLogiInsight(JSON.stringify({
      headline: 'h'.repeat(1000), severity: 'ok',
      findings: Array.from({ length: 40 }, (_, i) => ({ title: `t${i}`, detail: 'd'.repeat(5000) })),
      nextSteps: Array.from({ length: 40 }, (_, i) => ({ label: `l${i}`, kind: 'copy' }))
    }));
    expect(out.ok).toBe(true);
    expect(out.insight.headline.length).toBe(200);
    expect(out.insight.findings).toHaveLength(12);
    expect(out.insight.findings[0].detail.length).toBe(1200);
    expect(out.insight.nextSteps).toHaveLength(8);
  });

  it('accepts a headline-less insight that still has findings', () => {
    const out = parseLogiInsight(JSON.stringify({ severity: 'warn', findings: [{ title: 'Only finding', detail: 'x' }] }));
    expect(out.ok).toBe(true);
    expect(out.insight.headline).toBe('Only finding');
  });

  it('rejects markdown, empty, arrays and JSON without insight content', () => {
    for (const bad of ['## Findings\n- one', '', '   ', '[1,2,3]', '{"foo":"bar"}', '{"headline":', null, undefined, 42]) {
      expect(parseLogiInsight(bad)).toEqual({ ok: false });
    }
  });
});

describe('resolveLogiActionResult', () => {
  it('returns the insight for json output', () => {
    const out = resolveLogiActionResult(JSON.stringify(GOOD), 'json');
    expect(out.outputMode).toBe('json');
    expect(out.result.headline).toBe(GOOD.headline);
  });

  it('falls back to markdown when json was requested but the model replied with prose', () => {
    const out = resolveLogiActionResult('## Analysis\nAll good', 'json');
    expect(out).toEqual({ result: { markdown: '## Analysis\nAll good' }, outputMode: 'fallback' });
  });

  it('keeps markdown output as is', () => {
    expect(resolveLogiActionResult('text', 'markdown')).toEqual({ result: { markdown: 'text' }, outputMode: 'markdown' });
  });
});

describe('schema and instructions', () => {
  it('exposes a JSON schema with the frozen contract fields', () => {
    expect(LOGI_INSIGHT_JSON_SCHEMA.required).toEqual(['headline', 'severity', 'findings', 'nextSteps']);
    expect(LOGI_INSIGHT_JSON_SCHEMA.properties.severity.enum).toEqual(['ok', 'info', 'warn', 'critical']);
    expect(LOGI_INSIGHT_JSON_SCHEMA.properties.nextSteps.items.properties.kind.enum).toEqual(['copy', 'apply', 'open', 'ask']);
  });

  it('builds the instruction snippet used by the prompt registry', () => {
    const text = buildInsightInstructions();
    expect(text).toContain('OUTPUT FORMAT (strict)');
    expect(text).toContain('"severity"');
    expect(text).toContain('never executed');
  });

  it('normalizeLogiInsight rejects non-objects', () => {
    expect(normalizeLogiInsight(null)).toBeNull();
    expect(normalizeLogiInsight([])).toBeNull();
    expect(normalizeLogiInsight('x')).toBeNull();
  });
});
