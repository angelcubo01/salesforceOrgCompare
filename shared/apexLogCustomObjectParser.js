/**
 * Extrae de un Apex log los registros de objetos de log personalizados (p. ej. CBK_Log__c).
 *
 * Con APEX_CODE FINEST/FINER Salesforce vuelca cada variable:
 *   VARIABLE_SCOPE_BEGIN|[n]|log|CBK_Log__c|true|false   → el tipo de la variable
 *   VARIABLE_ASSIGNMENT|[n]|log|{}|0xADDR                → instancia nueva (dirección)
 *   VARIABLE_ASSIGNMENT|[n]|this.Campo__c|"valor"|0xADDR → campo de esa instancia
 *   VARIABLE_ASSIGNMENT|[n]|EvtLog|{"Campo__c":"v"}|0xADDR → volcado JSON de la instancia
 * Sirve cuando el registro ya no existe en la org (p. ej. tests Apex, que revierten el DML).
 * Salesforce trunca los valores largos como `"texto (320 more) ..."`; se marcan como truncados.
 */

const EVENT_START_RE = /^(\d{1,2}:\d{2}:\d{2}\.\d+) \((\d+)\)\|/;
const TRUNCATED_RE = /\(\d+ more\) \.\.\.$/;

/** @param {string} raw */
function parseLoggedValue(raw) {
  const s = String(raw ?? '').trim();
  if (s === 'null' || s === '') return { value: null, truncated: false };
  if (s.startsWith('"')) {
    let text = s;
    try {
      text = JSON.parse(s);
    } catch {
      text = s.replace(/^"|"$/g, '');
    }
    return { value: text, truncated: TRUNCATED_RE.test(text) };
  }
  return { value: s, truncated: false };
}

/**
 * Une las líneas de continuación (valores con saltos de línea) al evento anterior.
 * @param {string} content
 * @returns {Generator<{ line: number, time: string, text: string }>}
 */
function* iterateEvents(content) {
  const lines = String(content || '').split(/\r?\n/);
  let current = null;
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i];
    const m = EVENT_START_RE.exec(text);
    if (m) {
      if (current) yield current;
      current = { line: i + 1, time: m[1], text };
    } else if (current) {
      current.text += `\n${text}`;
    }
  }
  if (current) yield current;
}

/**
 * @param {string} content
 * @param {{ objectApiName: string, fields: string[] }[]} objects
 * @returns {{
 *   objectApiName: string,
 *   fields: string[],
 *   records: { id: string, createdDate: string, time: string, line: number, sameUser: boolean, source: 'log',
 *              values: Record<string, unknown>, truncatedFields: string[] }[],
 *   truncated: boolean,
 *   error: string,
 *   source: 'log'
 * }[]}
 */
export function extractCustomLogObjectsFromLog(content, objects) {
  const wanted = new Map(); // tipo en minúsculas → config
  for (const o of objects || []) wanted.set(o.objectApiName.toLowerCase(), o);
  const results = new Map();
  for (const o of objects || []) {
    results.set(o.objectApiName.toLowerCase(), {
      cfg: o,
      byAddress: new Map(),
      fieldKeys: new Map(o.fields.map((f) => [f.toLowerCase(), f]))
    });
  }
  if (!wanted.size || !String(content || '').includes('VARIABLE_')) return finalize(results);

  /** nombre de variable → tipo declarado en el último VARIABLE_SCOPE_BEGIN */
  const varTypes = new Map();
  /** dirección → objeto de log al que pertenece */
  const addressOwner = new Map();

  for (const ev of iterateEvents(content)) {
    if (!ev.text.includes('|VARIABLE_')) continue;
    // "13:52:15.703 (141322055595)|VARIABLE_SCOPE_BEGIN|[1406]|log|CBK_Log__c|true|false"
    const parts = ev.text.split('|');
    const type = parts[1];
    if (type === 'VARIABLE_SCOPE_BEGIN') {
      varTypes.set(parts[3], String(parts[4] || '').toLowerCase());
      continue;
    }
    if (type !== 'VARIABLE_ASSIGNMENT' || parts.length < 6) continue;
    const name = parts[3];
    const address = parts[parts.length - 1].trim();
    if (!/^0x[0-9a-f]+$/i.test(address)) continue;
    const rawValue = parts.slice(4, -1).join('|');

    if (name.startsWith('this.')) {
      const owner = addressOwner.get(address);
      if (!owner) continue;
      const key = owner.fieldKeys.get(name.slice(5).toLowerCase());
      if (!key) continue;
      const rec = ensureRecord(owner, address, ev);
      const { value, truncated } = parseLoggedValue(rawValue);
      rec.values[key] = value;
      rec.truncatedFields = rec.truncatedFields.filter((f) => f !== key);
      if (truncated) rec.truncatedFields.push(key);
      continue;
    }
    if (name.includes('.')) continue;
    const owner = results.get(varTypes.get(name) || '');
    if (!owner) continue;
    addressOwner.set(address, owner);
    const rec = ensureRecord(owner, address, ev);
    if (rawValue.startsWith('{') && rawValue.length > 2) {
      let obj = null;
      try {
        obj = JSON.parse(rawValue);
      } catch {
        obj = null;
      }
      if (obj && typeof obj === 'object') {
        for (const [k, v] of Object.entries(obj)) {
          const key = owner.fieldKeys.get(k.toLowerCase());
          if (!key) continue;
          const { value, truncated } = parseLoggedValue(typeof v === 'string' ? JSON.stringify(v) : String(v));
          rec.values[key] = value;
          rec.truncatedFields = rec.truncatedFields.filter((f) => f !== key);
          if (truncated) rec.truncatedFields.push(key);
        }
      }
    }
  }
  return finalize(results);
}

function ensureRecord(owner, address, ev) {
  let rec = owner.byAddress.get(address);
  if (!rec) {
    rec = {
      id: '',
      createdDate: '',
      time: ev.time,
      line: ev.line,
      sameUser: true,
      source: 'log',
      values: Object.fromEntries(owner.cfg.fields.map((f) => [f, null])),
      truncatedFields: [],
      touched: false
    };
    owner.byAddress.set(address, rec);
  }
  return rec;
}

function finalize(results) {
  return [...results.values()].map(({ cfg, byAddress }) => {
    const records = [...byAddress.values()]
      // Descarta instancias de las que el log no muestra ninguno de los campos configurados.
      .filter((r) => Object.values(r.values).some((v) => v != null && v !== ''))
      .map(({ touched, ...rest }) => rest);
    return {
      objectApiName: cfg.objectApiName,
      fields: [...cfg.fields],
      records,
      truncated: false,
      error: '',
      source: 'log'
    };
  });
}
