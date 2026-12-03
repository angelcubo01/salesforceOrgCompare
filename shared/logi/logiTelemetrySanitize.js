/**
 * Privacy gate for every Logi PostHog property bag (no DOM, no transport imports,
 * so both the service worker telemetry senders and the metric builders can use it).
 *
 * Rules (defence in depth, content must NEVER leave the device):
 *  1. Only `sfoc_*`, `$ai_*` and `action` keys can pass. Anything else (rows,
 *     SOQL, XML diffs, free text under an arbitrary key) is dropped.
 *  2. An explicit deny-list wins even inside those prefixes.
 *  3. Only primitives survive; strings are capped at 256 chars and strings with
 *     line breaks are dropped (identifiers and codes never contain them, prompts,
 *     SOQL, XML and answers always do).
 */

/** Keys that carry user / org / model content under any prefix. */
export const LOGI_TELEMETRY_FORBIDDEN_KEYS = Object.freeze(
  new Set([
    'content', 'messages', 'queryText', 'query_text', 'initialContext', 'initial_context',
    '$ai_input', '$ai_output_choices', '$ai_input_state', '$ai_output_state',
    'input', 'output', 'outputChoices', 'inputMessages', 'outputContent',
    'toolCalls', 'tool_calls', 'arguments', 'prompt', 'completion', 'text', 'markdown',
    'result', 'context', 'records', 'rows', 'soql', 'query', 'body', 'xml', 'diff',
    'headline', 'findings', 'nextSteps', 'next_steps', 'answer', 'response', 'system',
    'apiKey', 'api_key', 'authorization', 'token', 'secret',
    'sfoc_content', 'sfoc_messages', 'sfoc_prompt', 'sfoc_completion', 'sfoc_text',
    'sfoc_markdown', 'sfoc_result', 'sfoc_context', 'sfoc_records', 'sfoc_rows',
    'artifact', 'sfoc_artifact', 'sfoc_artifact_title', 'sfoc_artifact_description', 'sfoc_artifact_body', 'sfoc_artifact_data',
    'sfoc_soql', 'sfoc_query', 'sfoc_query_text', 'sfoc_body', 'sfoc_xml', 'sfoc_diff',
    'sfoc_answer', 'sfoc_response', 'sfoc_system', 'sfoc_input', 'sfoc_output',
    'sfoc_api_key', 'sfoc_token', 'sfoc_arguments', 'sfoc_error_message', 'sfoc_provider_message'
  ])
);

const ALLOWED_KEY_RE = /^(?:sfoc_[a-z0-9_]+|\$ai_[a-z0-9_]+|action)$/;
const MAX_STRING = 256;

/** @param {unknown} key */
export function isAllowedLogiTelemetryKey(key) {
  const k = String(key || '');
  return ALLOWED_KEY_RE.test(k) && !LOGI_TELEMETRY_FORBIDDEN_KEYS.has(k);
}

/**
 * @param {Record<string, unknown> | null | undefined} props
 * @returns {Record<string, string | number | boolean>}
 */
export function sanitizeLogiTelemetryProps(props) {
  /** @type {Record<string, string | number | boolean>} */
  const out = {};
  for (const [key, raw] of Object.entries(props || {})) {
    if (!isAllowedLogiTelemetryKey(key)) continue;
    if (raw == null || raw === '') continue;
    if (typeof raw === 'boolean') out[key] = raw;
    else if (typeof raw === 'number' && Number.isFinite(raw)) out[key] = raw;
    else if (typeof raw === 'string') {
      if (/[\r\n]/.test(raw)) continue;
      out[key] = raw.slice(0, MAX_STRING);
    }
  }
  return out;
}
