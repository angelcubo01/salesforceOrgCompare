/**
 * LogiInsight output schema, tolerant parser and the prompt snippet that asks
 * the model for it. DOM-free (used by the service worker and by the UI).
 *
 * Providers do not all honour JSON mode, so parsing is deliberately forgiving:
 * markdown fences, leading/trailing prose and trailing commas are handled, and
 * anything that still does not parse falls back to Markdown (outputMode
 * 'fallback') instead of failing the action.
 */
import { LOGI_NEXT_STEP_KINDS, LOGI_SEVERITIES } from './logiContract.js';

export const LOGI_INSIGHT_LIMITS = Object.freeze({
  headline: 200,
  findings: 12,
  findingTitle: 160,
  findingDetail: 1200,
  findingEvidence: 300,
  nextSteps: 8,
  stepLabel: 120,
  stepPayload: 8000
});

/** JSON Schema (draft-07 subset) usable as provider structured-output hint. */
export const LOGI_INSIGHT_JSON_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['headline', 'severity', 'findings', 'nextSteps'],
  properties: {
    headline: { type: 'string', maxLength: LOGI_INSIGHT_LIMITS.headline },
    severity: { type: 'string', enum: [...LOGI_SEVERITIES] },
    findings: {
      type: 'array',
      maxItems: LOGI_INSIGHT_LIMITS.findings,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'detail'],
        properties: {
          title: { type: 'string' },
          detail: { type: 'string' },
          evidence: { type: 'string' }
        }
      }
    },
    nextSteps: {
      type: 'array',
      maxItems: LOGI_INSIGHT_LIMITS.nextSteps,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['label', 'kind'],
        properties: {
          label: { type: 'string' },
          kind: { type: 'string', enum: [...LOGI_NEXT_STEP_KINDS] },
          payload: { type: 'string' }
        }
      }
    }
  }
});

/**
 * Instruction appended to the system prompt of every `outputFormat: 'json'` action.
 * Kept language-neutral: field names stay English, text values follow the reply language.
 * @param {{ lang?: string }} [opts]
 */
export function buildInsightInstructions(opts = {}) {
  void opts;
  return [
    'OUTPUT FORMAT (strict): reply with ONE JSON object and nothing else (no Markdown fences, no prose before or after).',
    'Shape: {"headline": string, "severity": "ok"|"info"|"warn"|"critical", "findings": [{"title": string, "detail": string, "evidence"?: string}], "nextSteps": [{"label": string, "kind": "copy"|"apply"|"open"|"ask", "payload"?: string}]}',
    '- Keep the JSON keys and the enum values exactly as written (English). Write every human-readable string value (headline, title, detail, evidence, label) in the reply language.',
    '- headline: one sentence with the conclusion. severity: "critical" only for something that needs action now, "warn" for risks, "info" for neutral findings, "ok" when nothing needs attention.',
    '- findings: at most 8, most important first. evidence = a short reference to the supplied data (a name, a number, a line) - never invent it.',
    '- nextSteps: at most 5. kind "copy" puts text in payload for the clipboard; "apply" puts the artifact (for example SOQL or code) in payload for the user to review and insert into the editor - it is never executed; "open" puts an https URL in payload; "ask" puts a follow-up question for the user in payload.'
  ].join('\n');
}

/** @param {unknown} value @param {number} max */
function str(value, max) {
  if (typeof value === 'string') return value.slice(0, max);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).slice(0, max);
  return '';
}

/** Removes ```json fences wrapping (or inside) the text. */
function stripFences(text) {
  const fenced = text.match(/```(?:json|JSON)?\s*\n?([\s\S]*?)```/);
  if (fenced && fenced[1].trim().startsWith('{')) return fenced[1].trim();
  return text.trim();
}

/** Returns the first balanced `{...}` block (string/escape aware), or ''. */
export function extractFirstJsonObject(text) {
  const src = String(text || '');
  const start = src.indexOf('{');
  if (start < 0) return '';
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < src.length; i += 1) {
    const ch = src[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  return '';
}

/** Removes trailing commas before } or ] outside of string literals. */
export function removeTrailingCommas(json) {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < json.length; i += 1) {
    const ch = json[i];
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; out += ch; continue; }
    if (ch === ',') {
      let j = i + 1;
      while (j < json.length && /\s/.test(json[j])) j += 1;
      if (json[j] === '}' || json[j] === ']') continue;
    }
    out += ch;
  }
  return out;
}

/**
 * Coerces a parsed value into a LogiInsight, or returns null when it does not
 * carry enough structure to be rendered as a card.
 * @param {any} raw
 * @returns {import('./logiContract.js').LogiInsight | null}
 */
export function normalizeLogiInsight(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const headline = str(raw.headline ?? raw.summary ?? raw.title, LOGI_INSIGHT_LIMITS.headline).trim();
  const findings = (Array.isArray(raw.findings) ? raw.findings : [])
    .map((item) => {
      if (typeof item === 'string') return { title: item.slice(0, LOGI_INSIGHT_LIMITS.findingTitle), detail: '' };
      if (!item || typeof item !== 'object') return null;
      const title = str(item.title ?? item.name, LOGI_INSIGHT_LIMITS.findingTitle).trim();
      const detail = str(item.detail ?? item.description, LOGI_INSIGHT_LIMITS.findingDetail).trim();
      if (!title && !detail) return null;
      const evidence = str(item.evidence, LOGI_INSIGHT_LIMITS.findingEvidence).trim();
      return { title, detail, ...(evidence ? { evidence } : {}) };
    })
    .filter(Boolean)
    .slice(0, LOGI_INSIGHT_LIMITS.findings);
  const nextSteps = (Array.isArray(raw.nextSteps) ? raw.nextSteps : [])
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const label = str(item.label ?? item.title, LOGI_INSIGHT_LIMITS.stepLabel).trim();
      if (!label) return null;
      const kind = LOGI_NEXT_STEP_KINDS.includes(item.kind) ? item.kind : 'copy';
      const payload = str(item.payload, LOGI_INSIGHT_LIMITS.stepPayload);
      return { label, kind, ...(payload ? { payload } : {}) };
    })
    .filter(Boolean)
    .slice(0, LOGI_INSIGHT_LIMITS.nextSteps);
  // An object with neither a headline nor any finding is not an insight.
  if (!headline && !findings.length) return null;
  const severity = LOGI_SEVERITIES.includes(raw.severity) ? raw.severity : 'info';
  return { headline: headline || findings[0].title, severity, findings, nextSteps };
}

/**
 * Tolerant parser for model output.
 * @param {unknown} text
 * @returns {{ ok: true, insight: import('./logiContract.js').LogiInsight } | { ok: false }}
 */
export function parseLogiInsight(text) {
  const source = typeof text === 'string' ? text : '';
  if (!source.trim()) return { ok: false };
  const candidates = [];
  const unfenced = stripFences(source);
  candidates.push(unfenced);
  const block = extractFirstJsonObject(unfenced);
  if (block && block !== unfenced) candidates.push(block);
  const blockFromRaw = extractFirstJsonObject(source);
  if (blockFromRaw && !candidates.includes(blockFromRaw)) candidates.push(blockFromRaw);
  for (const candidate of candidates) {
    for (const attempt of [candidate, removeTrailingCommas(candidate)]) {
      try {
        const insight = normalizeLogiInsight(JSON.parse(attempt));
        if (insight) return { ok: true, insight };
      } catch { /* try the next repair */ }
    }
  }
  return { ok: false };
}

/**
 * Resolves the final result + output mode for an action.
 * json requested + parsed -> 'json'; json requested + unparseable -> markdown 'fallback';
 * markdown requested -> 'markdown'.
 * @param {string} text
 * @param {'json' | 'markdown'} outputFormat
 */
export function resolveLogiActionResult(text, outputFormat) {
  const content = String(text || '').trim();
  if (outputFormat === 'json') {
    const parsed = parseLogiInsight(content);
    if (parsed.ok) return { result: parsed.insight, outputMode: /** @type {const} */ ('json') };
    return { result: { markdown: content }, outputMode: /** @type {const} */ ('fallback') };
  }
  return { result: { markdown: content }, outputMode: /** @type {const} */ ('markdown') };
}
