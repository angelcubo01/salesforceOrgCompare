import { describe, expect, it } from 'vitest';
import {
  LOGI_MD_ALLOWED_ATTR,
  LOGI_MD_ALLOWED_TAGS,
  LOGI_MD_PURIFY_CONFIG,
  clearLogiMarkdownCache,
  isSafeLogiHttpUrl,
  renderLogiMarkdown,
  sanitizeLogiHtml
} from '../shared/logi/logiMarkdown.js';

/**
 * The renderer must be safe BY CONSTRUCTION (there is no DOM in Node, so DOMPurify reports
 * isSupported=false here and is a second layer in the browser). These tests never weaken
 * that: they assert on the HTML string a browser would receive.
 */

/** Tags that may appear in output; anything else would be a regression. */
const SAFE_TAGS = new Set(LOGI_MD_ALLOWED_TAGS);

function tagsIn(html) {
  return [...html.matchAll(/<\s*\/?\s*([a-zA-Z][a-zA-Z0-9-]*)/g)].map((m) => m[1].toLowerCase());
}

/** All attributes (name) found inside opening tags. */
function attrNamesIn(html) {
  const names = [];
  for (const tag of html.matchAll(/<\s*[a-zA-Z][^>]*>/g)) {
    for (const a of tag[0].matchAll(/\s([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?=\s*=|\s|>|\/)/g)) names.push(a[1].toLowerCase());
  }
  return names;
}

function expectOnlySafeTags(html) {
  for (const tag of tagsIn(html)) expect(SAFE_TAGS.has(tag), `unexpected <${tag}> in: ${html}`).toBe(true);
}

describe('renderLogiMarkdown XSS: raw HTML', () => {
  it('escapes <script> and never emits a script tag', () => {
    const html = renderLogiMarkdown('Hello <script>alert(1)</script> world');
    expect(html).not.toMatch(/<script/i);
    expect(html).toContain('&lt;script&gt;');
    expectOnlySafeTags(html);
  });

  it('escapes a block-level <script> as well', () => {
    const html = renderLogiMarkdown('<script>alert(document.cookie)</script>');
    expect(html).not.toMatch(/<script/i);
    expect(html).toContain('&lt;script&gt;');
  });

  it('escapes inline event handlers (onerror=)', () => {
    const html = renderLogiMarkdown('<img src=x onerror=alert(1)> and <svg onload=alert(1)>');
    expect(html).not.toMatch(/<img/i);
    expect(html).not.toMatch(/<svg/i);
    expect(html).toContain('&lt;img');
    // the dangerous text survives only as inert, escaped text
    expectOnlySafeTags(html);
    expect(attrNamesIn(html).filter((a) => a.startsWith('on'))).toEqual([]);
  });

  it('does not let a handler ride on an allowed tag', () => {
    const html = renderLogiMarkdown('<a href="https://ok.example" onclick="alert(1)">x</a> <b onmouseover=alert(1)>b</b>');
    expect(html).not.toMatch(/<a\b[^>]*onclick/i);
    expect(html).not.toMatch(/<b\b/i);
    expect(attrNamesIn(html).filter((a) => a.startsWith('on'))).toEqual([]);
  });

  it('escapes iframe, object, embed, style, link and meta', () => {
    const html = renderLogiMarkdown(
      '<iframe src="https://evil.example"></iframe><object data="x"></object><embed src="x"><style>*{}</style><link rel=stylesheet href=x><meta http-equiv=refresh content=0>'
    );
    for (const bad of ['iframe', 'object', 'embed', 'style', 'link', 'meta']) {
      expect(html).not.toMatch(new RegExp(`<${bad}\\b`, 'i'));
    }
    expectOnlySafeTags(html);
  });

  it('keeps nested HTML inside markdown inert', () => {
    const html = renderLogiMarkdown(
      '**bold <img src=x onerror=alert(1)>** and `<script>x</script>` and\n\n> quote <script>alert(1)</script>\n\n- item <iframe src=x></iframe>\n\n| a | b |\n| - | - |\n| <script>1</script> | <img src=x onerror=1> |'
    );
    expect(html).not.toMatch(/<(script|img|iframe)\b/i);
    expectOnlySafeTags(html);
    expect(attrNamesIn(html).filter((a) => a.startsWith('on'))).toEqual([]);
  });

  it('does not decode entities into live markup (double-encoded payloads stay text)', () => {
    const html = renderLogiMarkdown('&lt;script&gt;alert(1)&lt;/script&gt; and &amp;lt;img src=x onerror=alert(1)&amp;gt;');
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<img/i);
    expectOnlySafeTags(html);
  });

  it('survives numeric character references of dangerous characters', () => {
    const html = renderLogiMarkdown('&#60;script&#62;alert(1)&#60;/script&#62; &#x3c;img src=x onerror=alert(1)&#x3e;');
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<img/i);
    expectOnlySafeTags(html);
  });

  it('neutralizes HTML comments and CDATA', () => {
    const html = renderLogiMarkdown('a <!-- <script>alert(1)</script> --> b <![CDATA[<script>alert(1)</script>]]>');
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<!--/);
  });

  it('keeps the allowed-tag allow-list tight (no script/img/iframe/style/svg/form)', () => {
    for (const bad of ['script', 'img', 'iframe', 'style', 'svg', 'form', 'input', 'object', 'embed', 'link', 'meta', 'base', 'math']) {
      expect(LOGI_MD_ALLOWED_TAGS).not.toContain(bad);
    }
    for (const bad of ['onerror', 'onclick', 'onload', 'style', 'src', 'srcset', 'formaction', 'xlink:href']) {
      expect(LOGI_MD_ALLOWED_ATTR).not.toContain(bad);
    }
  });
});

describe('renderLogiMarkdown XSS: links and URLs', () => {
  const hrefsOf = (html) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);

  it('drops javascript: links but keeps their label', () => {
    const html = renderLogiMarkdown('[click me](javascript:alert(1)) and [again](JaVaScRiPt:alert(1))');
    expect(html).not.toMatch(/javascript:/i);
    expect(hrefsOf(html)).toEqual([]);
    expect(html).toContain('click me');
    expect(html).toContain('again');
  });

  it('drops javascript: links disguised with whitespace, entities and control characters', () => {
    const payloads = [
      '[a](java\tscript:alert(1))',
      '[a](java&#x09;script:alert(1))',
      '[a](&#106;avascript:alert(1))',
      '[a](  javascript:alert(1))',
      '[a](\u0001javascript:alert(1))',
      '[a](javascript&colon;alert(1))'
    ];
    for (const p of payloads) {
      const html = renderLogiMarkdown(p);
      expect(html, p).not.toMatch(/href="[^"]*script/i);
      expect(hrefsOf(html), p).toEqual([]);
    }
  });

  it('drops data: URLs (links and images)', () => {
    const html = renderLogiMarkdown(
      '[x](data:text/html,<script>alert(1)</script>) ![y](data:image/svg+xml;base64,PHN2Zz4=) [z](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)'
    );
    expect(html).not.toMatch(/data:/i);
    expect(hrefsOf(html)).toEqual([]);
    expect(html).not.toMatch(/<img/i);
  });

  it('drops vbscript:, file:, blob:, about: and relative URLs', () => {
    const html = renderLogiMarkdown(
      '[a](vbscript:msgbox(1)) [b](file:///etc/passwd) [c](blob:https://x/1) [d](about:blank) [e](/relative) [f](//protocol-relative.example) [g](#anchor) [h](mailto:a@b.c) [i](tel:123)'
    );
    expect(hrefsOf(html)).toEqual([]);
  });

  it('only creates links for absolute http(s) URLs, always with rel and target', () => {
    const html = renderLogiMarkdown('[ok](https://example.com/a?b=1&c=2) [plain](http://example.com)');
    const anchors = [...html.matchAll(/<a\b[^>]*>/g)].map((m) => m[0]);
    expect(anchors.length).toBe(2);
    for (const a of anchors) {
      expect(a).toContain('target="_blank"');
      expect(a).toContain('rel="noopener noreferrer"');
      expect(a).toMatch(/href="https?:\/\//);
    }
  });

  it('escapes quotes in URLs so an attribute can not be broken out of', () => {
    const html = renderLogiMarkdown('[x](https://example.com/"onmouseover="alert(1))');
    // A URL containing a quote is rejected outright, so no link (and no attribute) is created.
    expect(html).not.toMatch(/<a\b/i);
    expect(html).not.toMatch(/\sonmouseover\s*=/i);
    expect(attrNamesIn(html).filter((a) => a.startsWith('on'))).toEqual([]);
  });

  it('does not auto-link javascript: bare text or angle autolinks', () => {
    const html = renderLogiMarkdown('<javascript:alert(1)> javascript:alert(1) <data:text/html,x>');
    expect(html).not.toMatch(/href="javascript:/i);
    expect(html).not.toMatch(/href="data:/i);
  });

  it('never emits images (no remote loads / tracking pixels)', () => {
    const html = renderLogiMarkdown('![pixel](https://tracker.example/p.png) <img src="https://tracker.example/p.png">');
    expect(html).not.toMatch(/<img/i);
    // the second one is raw HTML: it may survive only as escaped text, never as a tag/attribute
    expect(attrNamesIn(html).filter((a) => a === 'src')).toEqual([]);
    expect(html).toContain('&lt;img');
  });

  it('isSafeLogiHttpUrl accepts only absolute http(s)', () => {
    expect(isSafeLogiHttpUrl('https://example.com/a')).toBe(true);
    expect(isSafeLogiHttpUrl('http://localhost:3000/x')).toBe(true);
    expect(isSafeLogiHttpUrl('HTTPS://EXAMPLE.COM')).toBe(true);
    for (const bad of [
      'javascript:alert(1)', 'data:text/html,x', 'ftp://x', '//x.example', '/x', 'x', '', null, undefined,
      'https://a b', 'https://x"onmouseover=1', 'https://x\\evil', 'https://x<script>'
    ]) {
      expect(isSafeLogiHttpUrl(/** @type {any} */ (bad)), String(bad)).toBe(false);
    }
  });
});

describe('renderLogiMarkdown XSS: Salesforce links and code', () => {
  const instanceUrl = 'https://acme.my.salesforce.com';

  it('escapes hostile Apex/Flow names and builds links only from validated identifiers', () => {
    const html = renderLogiMarkdown('ApexClass/Foo"><img src=x onerror=alert(1)> and Flow/Bar<script>', { instanceUrl });
    expect(html).not.toMatch(/<img/i);
    expect(html).not.toMatch(/<script/i);
    expectOnlySafeTags(html);
  });

  it('escapes code-block content, including closing-tag breakouts', () => {
    const html = renderLogiMarkdown('```html\n</code></pre><script>alert(1)</script>\n```');
    expect(html).not.toMatch(/<script/i);
    expect(html).toContain('&lt;/code&gt;&lt;/pre&gt;&lt;script&gt;');
    expect(html.match(/<pre\b/g)?.length).toBe(1);
  });

  it('escapes inline code content', () => {
    const html = renderLogiMarkdown('`<img src=x onerror=alert(1)>` and ``<script>``');
    expect(html).not.toMatch(/<img/i);
    expect(html).not.toMatch(/<script/i);
  });

  it('does not let an unclosed fence or odd backticks leak raw HTML', () => {
    const html = renderLogiMarkdown('```\n<script>alert(1)</script>');
    expect(html).not.toMatch(/<script/i);
  });

  it('uses the localized copy label and escapes it (labels come from i18n, never trusted)', () => {
    clearLogiMarkdownCache();
    const html = renderLogiMarkdown('```\nx\n```', { labels: { copy: '"><img src=x onerror=alert(1)>' } });
    expect(html).not.toMatch(/<img/i);
    expect(html).toContain('data-logi-copy-code="1"');
    clearLogiMarkdownCache();
  });

  it('escapes a hostile Open in Salesforce label', () => {
    clearLogiMarkdownCache();
    const html = renderLogiMarkdown('Flow/My_Flow', {
      instanceUrl,
      labels: { openInSalesforce: '<script>alert(1)</script>' }
    });
    expect(html).not.toMatch(/<script/i);
    clearLogiMarkdownCache();
  });
});

describe('renderLogiMarkdown output contract', () => {
  it('only emits allowed tags and attributes for a rich document', () => {
    const md = [
      '# H1', '## H2', '### H3', '#### H4', '##### H5',
      '',
      'Para with **b**, _i_, `c`, L12, L3-L5, [l](https://example.com), https://auto.example and ApexClass/Foo',
      '',
      '- a', '  - nested', '- b',
      '',
      '1. one', '2. two',
      '',
      '> quote',
      '',
      '| A | B |', '| --- | :---: |', '| 1 | 2 |',
      '',
      '---',
      '',
      '```apex', "System.debug('x');", '```'
    ].join('\n');
    const html = renderLogiMarkdown(md, { instanceUrl: 'https://acme.my.salesforce.com' });
    expectOnlySafeTags(html);
    const allowedAttrs = new Set([
      ...LOGI_MD_ALLOWED_ATTR,
      'data-start-line', 'data-end-line', 'data-line', 'data-log-side', 'data-logi-copy-code', 'aria-label'
    ]);
    for (const a of attrNamesIn(html)) expect(allowedAttrs.has(a), `attr ${a}`).toBe(true);
  });

  it('returns an empty string for empty / whitespace input', () => {
    expect(renderLogiMarkdown('')).toBe('');
    expect(renderLogiMarkdown('   \n  ')).toBe('');
    expect(renderLogiMarkdown(/** @type {any} */ (null))).toBe('');
  });

  it('is deterministic and cache-safe across options', () => {
    clearLogiMarkdownCache();
    const a1 = renderLogiMarkdown('Flow/Alpha', { instanceUrl: 'https://a.my.salesforce.com' });
    const b1 = renderLogiMarkdown('Flow/Alpha', { instanceUrl: 'https://b.my.salesforce.com' });
    const a2 = renderLogiMarkdown('Flow/Alpha', { instanceUrl: 'https://a.my.salesforce.com' });
    expect(a1).toBe(a2);
    expect(a1).not.toBe(b1);
  });

  it('handles very long and pathological input without throwing', () => {
    const nasty = ['*'.repeat(5000), '`'.repeat(5001), '['.repeat(3000) + ']('.repeat(3000), '|'.repeat(4000), '> '.repeat(500) + 'x'];
    for (const n of nasty) expect(() => renderLogiMarkdown(n)).not.toThrow();
  });
});

describe('sanitizeLogiHtml (DOMPurify layer)', () => {
  it('returns the input unchanged without a DOM (Node)', () => {
    expect(sanitizeLogiHtml('<p class="logi-md-p">x</p>')).toBe('<p class="logi-md-p">x</p>');
    expect(sanitizeLogiHtml('')).toBe('');
  });

  it('uses the tight allow-list config when a DOM purifier is available', () => {
    const seen = [];
    const hooks = [];
    const fake = {
      isSupported: true,
      addHook: (name, fn) => hooks.push([name, fn]),
      sanitize: (html, cfg) => {
        seen.push(cfg);
        return `SANITIZED:${html}`;
      }
    };
    expect(sanitizeLogiHtml('<p>x</p>', fake)).toBe('SANITIZED:<p>x</p>');
    expect(seen[0].ALLOWED_TAGS).toEqual([...LOGI_MD_ALLOWED_TAGS]);
    expect(seen[0].ALLOWED_ATTR).toEqual([...LOGI_MD_ALLOWED_ATTR]);
    expect(seen[0].ALLOW_UNKNOWN_PROTOCOLS).toBe(false);
    expect(hooks.map(([n]) => n)).toEqual(['afterSanitizeAttributes']);
  });

  it('installs its link hook once per purifier and forces rel/target / strips unsafe hrefs', () => {
    const hooks = [];
    const fake = { isSupported: true, addHook: (n, fn) => hooks.push(fn), sanitize: (h) => h };
    sanitizeLogiHtml('<a>', fake);
    sanitizeLogiHtml('<a>', fake);
    expect(hooks.length).toBe(1);

    const makeNode = (href) => {
      const attrs = new Map(href == null ? [] : [['href', href]]);
      return {
        tagName: 'A',
        getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
        hasAttribute: (k) => attrs.has(k),
        setAttribute: (k, v) => attrs.set(k, v),
        removeAttribute: (k) => attrs.delete(k),
        attrs
      };
    };
    const ok = makeNode('https://example.com');
    hooks[0](ok);
    expect(ok.attrs.get('target')).toBe('_blank');
    expect(ok.attrs.get('rel')).toBe('noopener noreferrer');

    const bad = makeNode('javascript:alert(1)');
    hooks[0](bad);
    expect(bad.attrs.has('href')).toBe(false);
    expect(bad.attrs.has('target')).toBe(false);
    expect(bad.attrs.has('rel')).toBe(false);

    const dataUrl = makeNode('data:text/html,x');
    hooks[0](dataUrl);
    expect(dataUrl.attrs.has('href')).toBe(false);
  });

  it('exposes a frozen configuration', () => {
    expect(Object.isFrozen(LOGI_MD_PURIFY_CONFIG)).toBe(true);
    expect(Object.isFrozen(LOGI_MD_ALLOWED_TAGS)).toBe(true);
  });
});
