import { escapeHtml } from '../htmlEscape.js';
import { normalizeLightningSetupBase } from '../dependencyExplorer.js';
import { t } from '../i18n.js';
import { visibleLogiUserMessage } from './logiVisibleMessage.js';
import { Marked } from '../../vendor/marked/marked.esm.js';
import DOMPurify from '../../vendor/dompurify/purify.es.mjs';

/**
 * Logi chat Markdown renderer.
 *
 * Pipeline (all local; CSP script-src 'self'; no eval / new Function):
 *   1. canonicalizeTables  - lenient pipe tables (blank line before the separator,
 *                            partial rows while streaming, pipes inside `code`)
 *                            are rewritten to strict GFM so marked parses them.
 *   2. marked (vendor/marked) with a Logi renderer: raw HTML is ESCAPED (never
 *                            passed through), images become their alt text, links
 *                            are http(s) only, and every element keeps the
 *                            `logi-md-*` classes the CSS styles.
 *   3. linkifyLogiLineRefs - L123 / L10-L20 / "log line 12" become buttons.
 *   4. DOMPurify (vendor/dompurify) with an explicit allow-list: defence in depth.
 *      Without a DOM (unit tests in Node) DOMPurify reports isSupported=false and
 *      the output of steps 1-3, which is safe by construction, is returned as is.
 */

/**
 * @typedef {{ copy?: string, openInSalesforce?: string }} LogiMarkdownLabels
 * @typedef {{ instanceUrl?: string, labels?: LogiMarkdownLabels }} LogiMarkdownOptions
 */

/** Tags the renderer can emit. Anything else is removed by DOMPurify. */
export const LOGI_MD_ALLOWED_TAGS = Object.freeze([
  'a', 'blockquote', 'br', 'button', 'code', 'del', 'div', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'hr', 'li', 'ol', 'p', 'pre', 'span', 'strong', 'table', 'tbody', 'td', 'th', 'thead', 'tr', 'ul'
]);

/** Attributes the renderer can emit (data-* and aria-* are enabled separately). */
export const LOGI_MD_ALLOWED_ATTR = Object.freeze(['class', 'href', 'rel', 'target', 'title', 'type', 'start', 'tabindex']);

/** DOMPurify configuration (exported so tests can assert the allow-list stays tight). */
export const LOGI_MD_PURIFY_CONFIG = Object.freeze({
  ALLOWED_TAGS: [...LOGI_MD_ALLOWED_TAGS],
  ALLOWED_ATTR: [...LOGI_MD_ALLOWED_ATTR],
  ALLOW_DATA_ATTR: true,
  ALLOW_ARIA_ATTR: true,
  ALLOW_UNKNOWN_PROTOCOLS: false,
  KEEP_CONTENT: true
});

const SAFE_HTTP_URL = /^https?:\/\/[^\s<>"'`\u0000-\u001f\\]+$/i;

/**
 * Only absolute http(s) URLs are ever linked from model output.
 * @param {unknown} url
 * @returns {boolean}
 */
export function isSafeLogiHttpUrl(url) {
  const value = String(url ?? '').trim();
  if (!SAFE_HTTP_URL.test(value)) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/** @type {WeakSet<object>} */
const hookedPurifiers = new WeakSet();

/** @param {any} purify */
function ensurePurifyHooks(purify) {
  if (!purify || purify.isSupported !== true || typeof purify.addHook !== 'function') return;
  if (hookedPurifiers.has(purify)) return;
  hookedPurifiers.add(purify);
  purify.addHook('afterSanitizeAttributes', (/** @type {any} */ node) => {
    if (!node || String(node.tagName || '').toUpperCase() !== 'A') return;
    const href = node.getAttribute('href');
    if (href != null && !isSafeLogiHttpUrl(href)) node.removeAttribute('href');
    if (node.hasAttribute('href')) {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    } else {
      node.removeAttribute('target');
      node.removeAttribute('rel');
    }
  });
}

/**
 * Sanitize renderer output with DOMPurify. Returns the input unchanged when there
 * is no DOM (Node / unit tests): the renderer output is already escaped by construction.
 * @param {string} html
 * @param {any} [purify] injectable for tests
 * @returns {string}
 */
export function sanitizeLogiHtml(html, purify = DOMPurify) {
  const raw = String(html || '');
  if (!raw) return '';
  if (!purify || purify.isSupported !== true || typeof purify.sanitize !== 'function') return raw;
  ensurePurifyHooks(purify);
  const out = purify.sanitize(raw, { ...LOGI_MD_PURIFY_CONFIG });
  return typeof out === 'string' ? out : String(out ?? '');
}

/**
 * @typedef {{ instanceUrl: string, labels: { copy: string, openInSalesforce: string }, linkDepth: number }} RenderCtx
 */

/** Render state of the render currently running (rendering is synchronous). @type {RenderCtx} */
let activeCtx = { instanceUrl: '', labels: { copy: 'Copy', openInSalesforce: 'Open in Salesforce' }, linkDepth: 0 };

/** @type {Marked | null} */
let markedInstance = null;

function getMarked() {
  if (markedInstance) return markedInstance;
  const instance = new Marked({ gfm: true, breaks: true, async: false });
  instance.use({
    renderer: createLogiRenderer(),
    // Indented code blocks and setext headings ("text\n---") are not part of Logi's
    // dialect: a line followed by --- means "rule", never "heading".
    tokenizer: {
      code: () => undefined,
      lheading: () => undefined
    }
  });
  markedInstance = instance;
  return instance;
}

/** @param {LogiMarkdownLabels} [custom] */
function resolveLabels(custom) {
  return {
    copy: String(custom?.copy ?? t('apexLogViewer.logi.copy')),
    openInSalesforce: String(custom?.openInSalesforce ?? t('logi.ui.md.openInSalesforce'))
  };
}

const RENDER_CACHE_MAX = 120;
const RENDER_CACHE_MAX_CHARS = 20_000;
/** @type {Map<string, string>} */
const renderCache = new Map();

/** Drop memoized renders (tests, language switches). */
export function clearLogiMarkdownCache() {
  renderCache.clear();
}

/** @param {string} raw */
function fallbackHtml(raw) {
  return `<p class="logi-md-p">${escapeHtml(raw).replace(/\n/g, '<br>')}</p>`;
}

/**
 * Renders Logi Markdown to safe HTML (no scripts, no raw HTML, http(s) links only).
 * @param {string} text
 * @param {LogiMarkdownOptions} [opts]
 * @returns {string}
 */
export function renderLogiMarkdown(text, opts = {}) {
  const raw = String(text || '');
  if (!raw.trim()) return '';
  const instanceUrl = typeof opts.instanceUrl === 'string' ? opts.instanceUrl.trim() : '';
  const labels = resolveLabels(opts.labels);

  const cacheable = raw.length <= RENDER_CACHE_MAX_CHARS;
  const cacheKey = cacheable
    ? `${labels.copy}\u0001${labels.openInSalesforce}\u0001${instanceUrl}\u0001${raw}`
    : '';
  if (cacheable && renderCache.has(cacheKey)) {
    const hit = /** @type {string} */ (renderCache.get(cacheKey));
    renderCache.delete(cacheKey);
    renderCache.set(cacheKey, hit);
    return hit;
  }

  let html;
  try {
    const source = canonicalizeTables(raw.replace(/\r\n/g, '\n'));
    activeCtx = { instanceUrl, labels, linkDepth: 0 };
    html = /** @type {string} */ (getMarked().parse(source));
    html = linkifyLogiLineRefs(html);
    html = sanitizeLogiHtml(html);
  } catch {
    html = sanitizeLogiHtml(fallbackHtml(raw));
  }

  if (cacheable) {
    renderCache.set(cacheKey, html);
    if (renderCache.size > RENDER_CACHE_MAX) {
      const oldest = renderCache.keys().next().value;
      if (oldest !== undefined) renderCache.delete(oldest);
    }
  }
  return html;
}

/** Escape after decoding the entities LLMs emit as literal text (`&quot;`, `&amp;`...). @param {unknown} value */
function textToHtml(value) {
  return escapeHtml(decodeCommonHtmlEntities(String(value ?? '')));
}

/**
 * marked renderer overrides. `this` is the marked Renderer (has `.parser`).
 * Raw HTML is never emitted: it is escaped and shown as text.
 */
function createLogiRenderer() {
  return {
    space() {
      return '';
    },
    /** @param {{ text?: string }} token */
    code({ text, lang }) {
      return renderCodeBlockHtml(String(text ?? '').replace(/\n$/, ''), activeCtx, lang);
    },
    /** @param {{ tokens: any[] }} token */
    blockquote({ tokens }) {
      const simple = tokens.every((tok) => tok.type === 'paragraph' || tok.type === 'text' || tok.type === 'space');
      const body = simple
        ? tokens
            .filter((tok) => tok.type !== 'space')
            .map((tok) => /** @type {any} */ (this).parser.parseInline(tok.tokens || [tok]))
            .join('<br><br>')
        : /** @type {any} */ (this).parser.parse(tokens);
      return `<blockquote class="logi-md-quote">${body}</blockquote>`;
    },
    /** @param {{ text?: string, block?: boolean }} token */
    html(token) {
      const body = textToHtml(token.text);
      if (token.block) return `<p class="logi-md-p">${body.replace(/\n/g, '<br>')}</p>`;
      return body;
    },
    def() {
      return '';
    },
    /** @param {{ tokens: any[], depth: number }} token */
    heading({ tokens, depth }) {
      const level = Math.min(6, Math.max(1, Number(depth) || 1));
      const cls = Math.min(level, 4);
      return `<h${level} class="logi-md-h${cls}">${/** @type {any} */ (this).parser.parseInline(tokens)}</h${level}>`;
    },
    hr() {
      return '<hr class="logi-md-hr">';
    },
    /** @param {{ ordered: boolean, items: any[] }} token */
    list({ ordered, items, start }) {
      const tag = ordered ? 'ol' : 'ul';
      const self = /** @type {any} */ (this);
      const body = items.map((item) => self.listitem(item)).join('');
      const startAttr = ordered && Number.isSafeInteger(start) && start > 1 ? ` start="${start}"` : '';
      return `<${tag} class="logi-md-${tag}"${startAttr}>${body}</${tag}>`;
    },
    /** @param {{ tokens: any[] }} item */
    listitem(item) {
      // Keep list items compact: no <p> margins even for "loose" lists.
      const parser = /** @type {any} */ (this).parser;
      let html = '';
      let lastWasInline = false;
      for (const tok of item.tokens) {
        if (tok.type === 'space') continue;
        if (tok.type === 'checkbox') {
          html += parser.parseInline([tok]);
          lastWasInline = false;
          continue;
        }
        if (tok.type === 'text' || tok.type === 'paragraph') {
          const inline = parser.parseInline(tok.tokens || [tok]);
          html += lastWasInline ? `<br>${inline}` : inline;
          lastWasInline = true;
          continue;
        }
        html += parser.parse([tok]);
        lastWasInline = false;
      }
      return `<li class="logi-md-li">${html}</li>`;
    },
    /** @param {{ checked?: boolean }} token */
    checkbox({ checked }) {
      return checked ? '[x] ' : '[ ] ';
    },
    /** @param {{ tokens: any[] }} token */
    paragraph({ tokens }) {
      return `<p class="logi-md-p">${/** @type {any} */ (this).parser.parseInline(tokens)}</p>`;
    },
    /** @param {{ header: any[], rows: any[][] }} token */
    table(token) {
      const parser = /** @type {any} */ (this).parser;
      const cell = (/** @type {any} */ c, /** @type {string} */ tag) => {
        const cls = c.align === 'center' || c.align === 'right' ? ` class="logi-md-ta-${c.align}"` : '';
        return `<${tag}${cls}>${parser.parseInline(c.tokens)}</${tag}>`;
      };
      const ths = token.header.map((c) => cell(c, 'th')).join('');
      const trs = token.rows.map((row) => `<tr>${row.map((c) => cell(c, 'td')).join('')}</tr>`).join('');
      return `<div class="logi-md-table-wrap"><table class="logi-md-table"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`;
    },
    /** @param {{ text?: string }} token */
    codespan({ text }) {
      let body = textToHtml(text);
      if (activeCtx.instanceUrl && activeCtx.linkDepth === 0) {
        body = linkifySetupPatterns(body, activeCtx.instanceUrl, true, activeCtx.labels);
      }
      return `<code class="logi-md-code">${body}</code>`;
    },
    br() {
      return '<br>';
    },
    /** @param {{ href?: string, tokens?: any[] }} token */
    link({ href, tokens }) {
      activeCtx.linkDepth += 1;
      let inner;
      try {
        inner = /** @type {any} */ (this).parser.parseInline(tokens || []);
      } finally {
        activeCtx.linkDepth -= 1;
      }
      const url = String(href ?? '').trim();
      if (!isSafeLogiHttpUrl(url)) return inner;
      return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="logi-md-link">${inner}</a>`;
    },
    /** @param {{ text?: string }} token */
    image({ text }) {
      // Never load remote images (privacy, tracking pixels): show the alt text only.
      return textToHtml(text);
    },
    /** @param {{ type?: string, text?: string, tokens?: any[] }} token */
    text(token) {
      if (token.tokens && token.tokens.length) return /** @type {any} */ (this).parser.parseInline(token.tokens);
      const body = textToHtml(token.text);
      if (token.type === 'escape' || !activeCtx.instanceUrl || activeCtx.linkDepth > 0) return body;
      return linkifySetupPatterns(body, activeCtx.instanceUrl, false, activeCtx.labels);
    }
  };
}

/**
 * Rewrites the lenient pipe tables Logi accepts into strict GFM tables.
 * Fenced code blocks are left untouched.
 * @param {string} source
 * @returns {string}
 */
function canonicalizeTables(source) {
  if (!source.includes('|')) return source;
  const lines = source.split('\n');
  /** @type {string[]} */
  const out = [];
  let inCode = false;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      inCode = !inCode;
      out.push(line);
      continue;
    }
    if (inCode) {
      out.push(line);
      continue;
    }
    const block = tryParseTableBlock(lines, i);
    if (block) {
      out.push(
        '',
        canonicalTableRow(block.header),
        canonicalTableSeparator(block.aligns),
        ...block.body.map(canonicalTableRow),
        ''
      );
      i = block.nextIndex;
      continue;
    }
    out.push(line);
  }
  return out.join('\n');
}

/** @param {string[]} cells */
function canonicalTableRow(cells) {
  return `| ${cells.map((cell) => String(cell || '').replace(/[\\|]/g, (char) => `\\${char}`)).join(' | ')} |`;
}

/** @param {Array<'left' | 'center' | 'right'>} aligns */
function canonicalTableSeparator(aligns) {
  return `| ${aligns.map((a) => (a === 'center' ? ':---:' : a === 'right' ? '---:' : '---')).join(' | ')} |`;
}

/**
 * @param {string} code
 * @param {RenderCtx} ctx
 */
function renderCodeBlockHtml(code, ctx, language = '') {
  const body = escapeHtml(code);
  const lang = String(language || '').trim().split(/\s+/)[0].replace(/[^a-zA-Z0-9_+#.-]/g, '').slice(0, 30);
  const copy = escapeHtml(ctx.labels.copy);
  return `<div class="logi-md-pre-wrap"><div class="logi-md-pre-header"><span class="logi-md-pre-language">${escapeHtml(lang || 'code')}</span><button type="button" class="logi-md-pre-copy" data-logi-copy-code="1" aria-label="${copy}">${copy}</button></div><pre class="logi-md-pre" tabindex="0"><code>${body}</code></pre></div>`;
}

/**
 * @param {string} text escaped HTML text
 * @param {string} instanceUrl
 * @param {boolean} [inCode]
 * @param {{ openInSalesforce: string }} [labels]
 */
function linkifySetupPatterns(text, instanceUrl, inCode = false, labels = { openInSalesforce: 'Open in Salesforce' }) {
  if (!instanceUrl) return text;
  const openLabel = inCode ? '↗' : escapeHtml(labels.openInSalesforce);
  const linkClass = inCode ? 'logi-md-setup-link logi-md-setup-link--inline' : 'logi-md-setup-link';

  const replaceTyped = (
    /** @type {RegExp} */ re,
    /** @type {'ApexClass' | 'ApexTrigger' | 'Flow'} */ kind
  ) =>
    text.replace(re, (match, apiName) => {
      const href = buildLogiSetupUrl(instanceUrl, kind, apiName);
      if (!href) return match;
      const safeHref = escapeHtml(href);
      const safeName = escapeHtml(apiName);
      return `${match} <a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="${linkClass}" title="${safeName}">${openLabel}</a>`;
    });

  let out = replaceTyped(/\bApexClass\/([A-Za-z][A-Za-z0-9_]*)\b/g, 'ApexClass');
  out = replaceTyped(/\bApexTrigger\/([A-Za-z][A-Za-z0-9_]*)\b/g, 'ApexTrigger');
  out = replaceTyped(/\bFlow\/([A-Za-z][A-Za-z0-9_]*)\b/g, 'Flow');
  return out;
}

/**
 * @param {{ userLabel?: string, assistantLabel?: string }} [opts]
 */
function resolveExportLabels(opts = {}) {
  return {
    userLabel: String(opts?.userLabel || t('logi.ui.export.userLabel')),
    // Persona name; callers pass config.personaName.
    assistantLabel: String(opts?.assistantLabel || 'Logi')
  };
}

/**
 * @param {Array<{ role?: string, content?: string, displayText?: string, quickActionId?: string }>} messages
 * @returns {string}
 */
export function exportChatAsMarkdown(messages, opts = {}) {
  if (!Array.isArray(messages) || !messages.length) return '';
  const { userLabel, assistantLabel } = resolveExportLabels(opts);
  const lines = [`# ${assistantLabel} chat export`, ''];
  for (const msg of messages) {
    const role = String(msg?.role || '').toLowerCase();
    if (role !== 'user' && role !== 'assistant') continue;
    const label = role === 'user' ? userLabel : assistantLabel;
    let body = String(msg.content || '').trim();
    if (role === 'user') body = visibleLogiUserMessage(msg).trim();
    if (!body) continue;
    lines.push(`## ${label}`, '', body, '');
  }
  return lines.join('\n').trim();
}

/**
 * Export chat as plain text ready to paste into a document (no Markdown syntax).
 * @param {Array<{ role?: string, content?: string, displayText?: string }>} messages
 * @returns {string}
 */
export function exportChatAsPlainText(messages, opts = {}) {
  if (!Array.isArray(messages) || !messages.length) return '';
  const { userLabel, assistantLabel } = resolveExportLabels(opts);
  /** @type {string[]} */
  const blocks = [];
  for (const msg of messages) {
    const role = String(msg?.role || '').toLowerCase();
    if (role !== 'user' && role !== 'assistant') continue;
    const label = role === 'user' ? userLabel : assistantLabel;
    let body = '';
    if (role === 'user') {
      body = visibleLogiUserMessage(msg).trim();
    } else {
      body = logiMarkdownToPlainText(String(msg.content || ''));
    }
    if (!body) continue;
    blocks.push(`${label}\n${body}`);
  }
  return blocks.join('\n\n').trim();
}

/**
 * Convert Logi Markdown to plain text suitable for pasting into Word/email/docs.
 * Strips headings, emphasis, links, tables, and fences — keeps readable content.
 * @param {string} text
 * @returns {string}
 */
export function logiMarkdownToPlainText(text) {
  let raw = decodeCommonHtmlEntities(String(text || '')).replace(/\r\n/g, '\n');
  if (!raw.trim()) return '';

  /** @type {string[]} */
  const fences = [];
  raw = raw.replace(/```[^\n]*\n?([\s\S]*?)```/g, (_m, code) => {
    const i = fences.length;
    fences.push(String(code || '').replace(/\s+$/g, ''));
    return `\n%%LOGI_FENCE_${i}%%\n`;
  });

  const lines = raw.split('\n');
  /** @type {string[]} */
  const out = [];
  /** @type {string[][]} */
  let tableRows = [];

  const flushTable = () => {
    if (!tableRows.length) return;
    const dataRows = tableRows.filter(
      (row) => !row.every((cell) => /^:?-{1,}:?$/.test(String(cell || '').replace(/\s+/g, '')))
    );
    for (const row of dataRows) {
      out.push(row.map((cell) => inlineMarkdownToPlain(cell)).filter(Boolean).join('\t'));
    }
    if (dataRows.length) out.push('');
    tableRows = [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const fenceMatch = line.trim().match(/^%%LOGI_FENCE_(\d+)%%$/);
    if (fenceMatch) {
      flushTable();
      const code = fences[Number(fenceMatch[1])] || '';
      if (code) {
        out.push(code);
        out.push('');
      }
      continue;
    }

    if (isTableDataRow(line) || isTableSeparator(line)) {
      const cells = parseTableRow(line);
      if (cells.length) tableRows.push(cells);
      continue;
    }

    flushTable();

    const trimmed = line.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      out.push('');
      continue;
    }

    const heading = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      out.push(inlineMarkdownToPlain(heading[2]));
      out.push('');
      continue;
    }

    const quote = trimmed.match(/^>\s?(.*)$/);
    if (quote) {
      out.push(inlineMarkdownToPlain(quote[1]));
      continue;
    }

    const ul = trimmed.match(/^[-*+]\s+(.+)$/);
    if (ul) {
      out.push(`• ${inlineMarkdownToPlain(ul[1])}`);
      continue;
    }

    const ol = trimmed.match(/^(\d+)\.\s+(.+)$/);
    if (ol) {
      out.push(`${ol[1]}. ${inlineMarkdownToPlain(ol[2])}`);
      continue;
    }

    out.push(inlineMarkdownToPlain(line));
  }

  flushTable();

  return out
    .join('\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * @param {string} text
 * @returns {string}
 */
function inlineMarkdownToPlain(text) {
  let s = String(text || '');
  s = s.replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1');
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1');
  s = s.replace(/\*\*([^*]+)\*\*/g, '$1');
  s = s.replace(/(?<![A-Za-z0-9_])__([^_\n]+)__(?![A-Za-z0-9_])/g, '$1');
  s = s.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '$1');
  s = s.replace(/(?<![A-Za-z0-9_])_([^_\n]+)_(?![A-Za-z0-9_])/g, '$1');
  s = s.replace(/`([^`]+)`/g, '$1');
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * @param {string} instanceUrl
 * @param {'ApexClass' | 'ApexTrigger' | 'Flow'} kind
 * @param {string} apiName
 * @returns {string | null}
 */
export function buildLogiSetupUrl(instanceUrl, kind, apiName) {
  const name = String(apiName || '').trim();
  if (!name) return null;
  const lightning = normalizeLightningSetupBase(instanceUrl);
  const classic = String(instanceUrl || '').replace(/\/$/, '');
  const encodedName = encodeURIComponent(name);
  if (kind === 'ApexClass') {
    if (lightning) {
      return `${lightning}/lightning/setup/ApexClasses/page?address=${encodeURIComponent(`/apex/${name}`)}`;
    }
    return classic ? `${classic}/01p` : null;
  }
  if (kind === 'ApexTrigger') {
    if (lightning) {
      return `${lightning}/lightning/setup/ApexTriggers/page?address=${encodeURIComponent(`/apex/${name}`)}`;
    }
    return classic ? `${classic}/01q` : null;
  }
  if (kind === 'Flow') {
    if (lightning) {
      return `${lightning}/lightning/setup/Flows/page?address=${encodeURIComponent(`/flow/${name}`)}`;
    }
    return classic ? `${classic}/300` : null;
  }
  return null;
}

/**
 * LLMs often emit HTML entities as literal text (`&quot;`, `&amp;`, …).
 * Decode a safe subset before escaping so they render as the intended characters.
 * @param {string} text
 * @returns {string}
 */
function decodeCommonHtmlEntities(text) {
  const entities = {
    amp: '&',
    quot: '"',
    '#39': "'",
    apos: "'",
    lt: '<',
    gt: '>'
  };
  return String(text ?? '').replace(/&(amp|quot|#0*39|apos|lt|gt);/gi, (match, name) => {
    return entities[String(name).toLowerCase()] ?? match;
  });
}

/**
 * Linkifica referencias a líneas de log en HTML ya escapado (solo nodos de texto).
 * @param {string} html
 * @returns {string}
 */
export function linkifyLogiLineRefs(html) {
  const raw = String(html || '');
  if (!raw) return '';
  /** @type {string[]} */
  const skipStack = [];
  return raw
    .split(/(<[^>]+>)/g)
    .map((part) => {
      if (!part) return part;
      if (part.startsWith('<')) {
        const open = part.match(/^<\s*(pre|code|button|a)\b/i);
        if (open) skipStack.push(open[1].toLowerCase());
        const close = part.match(/^<\s*\/\s*(pre|code|button|a)\b/i);
        if (close) {
          const tag = close[1].toLowerCase();
          for (let i = skipStack.length - 1; i >= 0; i -= 1) {
            if (skipStack[i] === tag) {
              skipStack.splice(i, 1);
              break;
            }
          }
        }
        return part;
      }
      if (skipStack.length) return part;
      return linkifyTextSegment(part);
    })
    .join('');
}

/**
 * Surrounding text suggests an Apex class/trigger source line, not a debug-log line.
 * @param {string} text
 * @param {number} start
 * @param {number} end
 * @returns {boolean}
 */
function isApexSourceLineContext(text, start, end) {
  const before = text.slice(Math.max(0, start - 120), start);
  const after = text.slice(end, Math.min(text.length, end + 80));
  const window = `${before} ${after}`;

  // Stack-trace style: "line 151, column 1"
  if (/^\s*[,:]?\s*(column|columna)\b/i.test(after)) return true;

  // Explicit Apex source phrasing
  if (
    /\b(en la clase|de la clase|of (the )?class|in (the )?class|en el (método|metodo|trigger|handler)|in (the )?(method|trigger|handler)|source line|línea (de|del) (código|codigo|fuente|clase|método|metodo|trigger)|class line|apex line)\b/i.test(
      window
    )
  ) {
    return true;
  }

  // "ClassName.method: line N" / "ClassName: L123"
  if (/[A-Za-z][A-Za-z0-9_]{2,}\s*([.:]\s*[A-Za-z][A-Za-z0-9_]*)?\s*:\s*$/.test(before)) {
    return true;
  }

  // Nearby class/trigger/method wording without an explicit "log" cue in the same clause
  const nearbyBefore = before.slice(-80);
  if (
    /\b(class|clase|classes|clases|trigger|método|metodo|method|handler|apex)\b/i.test(nearbyBefore) &&
    !/\b(log|debug\s*log)\b/i.test(nearbyBefore)
  ) {
    return true;
  }

  return false;
}

/**
 * @param {string} text
 */
function linkifyTextSegment(text) {
  // Only link unambiguous log-line citations:
  // - L123 / L10-L20 (Logi convention for debug-log lines)
  // - "log line 12" / "línea del log 12" / "log lines 10-20"
  // Never link bare "line 12" / "línea 12" — those often mean Apex source lines.
  const logWordRangeRe =
    /\b((?:log\s+lines?|l[ií]neas?\s+del?\s+log|lines?\s+of\s+(?:the\s+)?log)\s+)(\d+)\s*[-–—]\s*(\d+)\b/gi;
  const logWordSingleRe =
    /\b((?:log\s+line|l[ií]nea\s+del?\s+log|line\s+of\s+(?:the\s+)?log)\s+)(\d+)\b/gi;
  const lRangeRe = /\b(L)(\d+)\s*[-–—]\s*(L)?(\d+)\b/g;
  const lPrefixRe = /\b(L)(\d+)\b/g;

  /** @param {string} source @param {number} offset */
  const comparisonSideAt = (source, offset) => {
    const before = source.slice(Math.max(0, offset - 24), offset);
    const match = /\b(?:log|registro)\s+([ab])\s*$/i.exec(before);
    return match ? match[1].toLowerCase() : '';
  };

  /** @param {string} side */
  const sideAttr = (side) => (side === 'a' || side === 'b' ? ` data-log-side="${side}"` : '');

  /**
   * @param {string} match
   * @param {number} offset
   * @param {() => string} toHtml
   */
  const maybeLink = (match, offset, toHtml) => {
    if (isApexSourceLineContext(text, offset, offset + match.length)) return match;
    return toHtml();
  };

  let out = text.replace(logWordRangeRe, (match, prefix, start, end, offset) =>
    maybeLink(match, offset, () => {
      const s = Number(start);
      const e = Number(end);
      if (!Number.isFinite(s) || !Number.isFinite(e) || s < 1 || e < 1) return match;
      const a = Math.min(s, e);
      const b = Math.max(s, e);
      return `<button type="button" class="logi-md-line-ref" data-start-line="${a}" data-end-line="${b}">${prefix}${start}-${end}</button>`;
    })
  );

  out = out.replace(logWordSingleRe, (match, prefix, line, offset) =>
    maybeLink(match, offset, () => {
      const n = Number(line);
      if (!Number.isFinite(n) || n < 1) return match;
      return `<button type="button" class="logi-md-line-ref" data-line="${n}">${prefix}${line}</button>`;
    })
  );

  // Replace on `out` but evaluate Apex context against the current string offsets.
  out = out.replace(lRangeRe, (match, p1, start, _p2, end, offset) => {
    if (isApexSourceLineContext(out, offset, offset + match.length)) return match;
    const s = Number(start);
    const e = Number(end);
    if (!Number.isFinite(s) || !Number.isFinite(e) || s < 1 || e < 1) return match;
    const a = Math.min(s, e);
    const b = Math.max(s, e);
    return `<button type="button" class="logi-md-line-ref"${sideAttr(comparisonSideAt(out, offset))} data-start-line="${a}" data-end-line="${b}">${p1}${start}-${end}</button>`;
  });

  out = out.replace(lPrefixRe, (match, prefix, line, offset) => {
    if (isApexSourceLineContext(out, offset, offset + match.length)) return match;
    const n = Number(line);
    if (!Number.isFinite(n) || n < 1) return match;
    return `<button type="button" class="logi-md-line-ref"${sideAttr(comparisonSideAt(out, offset))} data-line="${n}">${prefix}${line}</button>`;
  });

  return out;
}

/**
 * Split a GFM table row on `|`, ignoring pipes inside inline `code`.
 * @param {string} line
 * @returns {string[]}
 */
function parseTableRow(line) {
  const raw = String(line || '').trim();
  if (!raw.includes('|')) return [];

  /** @type {string[]} */
  const cells = [];
  let cur = '';
  let inCode = false;

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === '`') {
      inCode = !inCode;
      cur += ch;
      continue;
    }
    if (ch === '|' && !inCode) {
      cells.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());

  if (cells.length && cells[0] === '') cells.shift();
  if (cells.length && cells[cells.length - 1] === '') cells.pop();
  return cells;
}

/**
 * @param {string} cell
 */
function isSeparatorCell(cell) {
  const compact = String(cell || '').replace(/\s+/g, '');
  return /^:?-{1,}:?$/.test(compact);
}

/**
 * @param {string} line
 */
function isTableSeparator(line) {
  const cells = parseTableRow(line);
  if (!cells.length) return false;
  return cells.every((cell) => isSeparatorCell(cell));
}

/**
 * @param {string} line
 * @param {{ minCells?: number }} [opts]
 */
function isTableDataRow(line, opts = {}) {
  const minCells = opts.minCells ?? 2;
  const trimmed = String(line || '').trim();
  if (!trimmed.includes('|')) return false;
  if (isTableSeparator(line)) return false;
  return parseTableRow(line).length >= minCells;
}

/**
 * @param {string[]} lines
 * @param {number} start
 * @param {string} instanceUrl
 */
function tryParseTableBlock(lines, start, instanceUrl = '') {
  if (!isTableDataRow(lines[start])) return null;

  let sepIdx = start + 1;
  let blanks = 0;
  while (sepIdx < lines.length && !String(lines[sepIdx] || '').trim()) {
    blanks += 1;
    sepIdx += 1;
    if (blanks > 2) return null;
  }
  if (sepIdx >= lines.length || !isTableSeparator(lines[sepIdx])) return null;

  const header = parseTableRow(lines[start]);
  const aligns = parseTableAlignments(lines[sepIdx]);
  const colCount = Math.max(header.length, aligns.length, 2);

  /** @type {string[][]} */
  const body = [];
  let i = sepIdx + 1;

  while (i < lines.length) {
    const rowLine = lines[i];
    if (!String(rowLine || '').trim()) break;
    if (isTableSeparator(rowLine)) break;
    if (!String(rowLine).includes('|')) break;
    const cells = parseTableRow(rowLine);
    if (!cells.length) break;
    body.push(normalizeRowCells(cells, colCount));
    i += 1;
  }

  return {
    header: normalizeRowCells(header, colCount),
    aligns: normalizeAligns(aligns, colCount),
    body,
    nextIndex: i - 1
  };
}

/**
 * @param {string[]} cells
 * @param {number} colCount
 */
function normalizeRowCells(cells, colCount) {
  if (cells.length <= colCount) {
    const out = cells.slice();
    while (out.length < colCount) out.push('');
    return out;
  }
  const out = cells.slice(0, colCount - 1);
  out.push(cells.slice(colCount - 1).join(' | '));
  return out;
}

/**
 * @param {Array<'left' | 'center' | 'right'>} aligns
 * @param {number} colCount
 */
function normalizeAligns(aligns, colCount) {
  /** @type {Array<'left' | 'center' | 'right'>} */
  const out = aligns.slice(0, colCount);
  while (out.length < colCount) out.push('left');
  return out;
}

/**
 * @param {string} line
 * @returns {Array<'left' | 'center' | 'right'>}
 */
function parseTableAlignments(line) {
  return parseTableRow(line).map((cell) => {
    const t = String(cell || '').replace(/\s+/g, '');
    const left = t.startsWith(':');
    const right = t.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    return 'left';
  });
}
