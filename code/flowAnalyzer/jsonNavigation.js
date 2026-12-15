/** Locate a JSON property in formatted JSON without relying on repeated names. */
export function findJsonPathOffset(text, path) {
  let i = 0;
  const ws = () => { while (/\s/.test(text[i] || '') && i < text.length) i++; };
  function string() {
    const begin = i++;
    while (i < text.length) { if (text[i] === '\\') i += 2; else if (text[i++] === '"') break; }
    return JSON.parse(text.slice(begin, i));
  }
  function value(depth) {
    ws(); const begin = i;
    if (depth === path.length) return begin;
    if (text[i] === '{') {
      i++; ws();
      while (i < text.length && text[i] !== '}') {
        const keyOffset = i; const key = string(); ws(); i++; ws();
        if (String(path[depth]) === key) {
          if (depth === path.length - 1) return keyOffset;
          return value(depth + 1);
        }
        skip(); ws(); if (text[i] === ',') { i++; ws(); } else break;
      }
      return -1;
    }
    if (text[i] === '[') {
      i++; ws(); let index = 0;
      while (i < text.length && text[i] !== ']') {
        if (Number(path[depth]) === index) return value(depth + 1);
        skip(); index++; ws(); if (text[i] === ',') { i++; ws(); } else break;
      }
    }
    return -1;
  }
  function skip() {
    ws();
    if (text[i] === '"') { string(); return; }
    if (text[i] === '{' || text[i] === '[') {
      const close = text[i++] === '{' ? '}' : ']';
      while (i < text.length && text[i] !== close) { if (text[i] === '"') string(); else if (text[i] === '{' || text[i] === '[') skip(); else i++; }
      i++; return;
    }
    while (i < text.length && !/[\s,}\]]/.test(text[i])) i++;
  }
  try { return value(0); } catch { return -1; }
}

export function flowItemPath(metadata, key, property = '') {
  const separator = key.indexOf(':');
  const type = key.slice(0, separator), name = key.slice(separator + 1);
  if (type === 'start' && !metadata.start && metadata.startElementReference) return ['startElementReference'];
  const collection = metadata[type];
  const path = [type];
  if (Array.isArray(collection)) { const index = collection.findIndex(item => item?.name === name); if (index < 0) return null; path.push(index); }
  else if (!collection || (type !== 'start' && collection.name !== name)) return null;
  if (property) path.push(...property.match(/[^.\[\]]+/g).map(part => /^\d+$/.test(part) ? Number(part) : part));
  return path;
}
