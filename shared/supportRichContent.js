import { marked } from '../vendor/marked/marked.esm.js';

function safeUrl(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

function isSupportImage(url) {
  const parsed = new URL(url);
  return ['eu-media.posthog.com', 'us-media.posthog.com'].includes(parsed.hostname)
    && parsed.pathname.startsWith('/uploaded_media/');
}

function link(label, url) {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.referrerPolicy = 'no-referrer';
  anchor.textContent = label || url;
  return anchor;
}

function image(label, url, unavailable) {
  const wrapper = document.createElement('figure');
  wrapper.className = 'sfoc-support-image';
  const anchor = link('', url);
  anchor.textContent = '';
  anchor.setAttribute('aria-label', label || unavailable);
  const img = document.createElement('img');
  img.src = url;
  img.alt = label || '';
  img.loading = 'lazy';
  img.referrerPolicy = 'no-referrer';
  img.addEventListener('load', () => {
    img.closest('[data-support-messages]')?.dispatchEvent(new CustomEvent('sfoc:support-image-loaded'));
  });
  img.addEventListener('error', () => {
    anchor.replaceChildren(document.createTextNode(label || unavailable));
  }, { once: true });
  anchor.appendChild(img);
  wrapper.appendChild(anchor);
  return wrapper;
}

/** Render support Markdown using DOM nodes only; raw HTML is always text. */
export function renderSupportContent(content, { unavailable = 'Image unavailable', richContent = null } = {}) {
  const container = document.createElement('div');
  container.className = 'sfoc-support-message-content';
  if (richContent?.type === 'doc' && Array.isArray(richContent.content) && richContent.content.length) {
    let remaining = 5000;
    const renderRich = (item, depth = 0) => {
      if (!item || typeof item !== 'object' || depth > 30 || remaining-- <= 0) return null;
      if (item.type === 'text') {
        let current = document.createTextNode(String(item.text || ''));
        for (const mark of Array.isArray(item.marks) ? item.marks : []) {
          const tags = { bold: 'strong', italic: 'em', underline: 'u', strike: 's', code: 'code' };
          let wrapper;
          if (mark?.type === 'link') {
            const url = safeUrl(mark.attrs?.href);
            if (url) { wrapper = link('', url); wrapper.textContent = ''; }
          } else if (tags[mark?.type]) wrapper = document.createElement(tags[mark.type]);
          if (wrapper) { wrapper.appendChild(current); current = wrapper; }
        }
        return current;
      }
      if (item.type === 'image') {
        const url = safeUrl(item.attrs?.src);
        const alt = String(item.attrs?.alt || '');
        if (url && isSupportImage(url)) return image(alt, url, unavailable);
        if (url) return link(alt || unavailable, url);
        return document.createTextNode(alt || unavailable);
      }
      const tags = { doc: 'div', paragraph: 'p', hardBreak: 'br', codeBlock: 'pre', bulletList: 'ul', orderedList: 'ol', listItem: 'li', blockquote: 'blockquote', heading: 'p', horizontalRule: 'hr' };
      const element = document.createElement(tags[item.type] || 'span');
      if (item.type === 'orderedList' && Number.isInteger(item.attrs?.start) && item.attrs.start > 0) element.start = item.attrs.start;
      for (const child of Array.isArray(item.content) ? item.content : []) {
        const rendered = renderRich(child, depth + 1);
        if (rendered) element.appendChild(rendered);
      }
      if (item.type === 'paragraph' && !element.hasChildNodes()) element.appendChild(document.createElement('br'));
      return element;
    };
    const rich = renderRich(richContent);
    if (rich?.hasChildNodes()) { container.appendChild(rich); return container; }
  }
  const render = (tokens, parent) => {
    for (const token of tokens || []) {
      switch (token.type) {
        case 'paragraph': case 'heading': case 'blockquote': case 'list_item': {
          const el = document.createElement(token.type === 'list_item' ? 'li' : token.type === 'blockquote' ? 'blockquote' : 'p');
          render(token.tokens, el); parent.appendChild(el); break;
        }
        case 'list': {
          const el = document.createElement(token.ordered ? 'ol' : 'ul');
          for (const item of token.items || []) render([item], el);
          parent.appendChild(el); break;
        }
        case 'strong': case 'em': case 'del': {
          const el = document.createElement(token.type); render(token.tokens, el); parent.appendChild(el); break;
        }
        case 'link': {
          const url = safeUrl(token.href);
          if (url) parent.appendChild(link(token.text, url));
          else parent.appendChild(document.createTextNode(token.text || ''));
          break;
        }
        case 'image': {
          const url = safeUrl(token.href);
          if (url && isSupportImage(url)) parent.appendChild(image(token.text, url, unavailable));
          else if (url) parent.appendChild(link(token.text || unavailable, url));
          else parent.appendChild(document.createTextNode(token.text || unavailable));
          break;
        }
        case 'br': parent.appendChild(document.createElement('br')); break;
        case 'code': case 'codespan': {
          const el = document.createElement(token.type === 'code' ? 'pre' : 'code');
          el.textContent = token.text || ''; parent.appendChild(el); break;
        }
        case 'space': break;
        default:
          if (token.tokens) render(token.tokens, parent);
          else parent.appendChild(document.createTextNode(token.text ?? token.raw ?? ''));
      }
    }
  };
  render(marked.lexer(String(content || ''), { gfm: true, breaks: true }), container);
  return container;
}
