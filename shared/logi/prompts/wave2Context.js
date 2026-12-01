/**
 * Pure (DOM-free) context builders for the wave-2 Logi surfaces (comparisons and security).
 * Owned by the wave-2 workstream. Everything here takes plain data (the structured state each
 * panel exposes through its get*LogiState() function) and returns a compact, redacted context
 * object. Nothing reads the DOM, chrome.* or the network, so it is unit-testable in node.
 *
 * Every builder throws `new Error('LOGI_NO_CONTEXT')` when there is nothing to analyse yet
 * (see shared/logi/logiContract.js).
 *
 * Record-data convention (see shared/logi/logiContextBudget.js): the only builder that carries
 * record field values (record compare) keeps ALL of them under the single key `rows`, so the
 * framework can gate / mask them until the user confirms sending record data.
 */
import { buildUnifiedDiffPatch } from '../../unifiedDiffCore.js';
import {
  WAVE2_LIMITS,
  classifySystemPermission,
  scrubSecrets,
  cleanValue,
  truncate,
  noContext,
  cap,
  base,
  pct
} from './wave2Shared.js';

export { WAVE2_LIMITS, LOGI_NO_CONTEXT } from './wave2Shared.js';

/**
 * Short user-chosen org label ("[group] · Alias") for the context. Never the org Id, the instance
 * URL or the host name. Pure: takes the saved-orgs list (`state.orgsList`).
 * @param {Array<{ id?: string, label?: string, displayName?: string }> | undefined} orgsList
 * @param {string | null | undefined} orgId
 */
export function compactOrgLabel(orgsList, orgId) {
  if (!orgId) return '';
  const org = (Array.isArray(orgsList) ? orgsList : []).find((o) => o && o.id === orgId);
  if (!org) return '';
  const base = String(org.label || org.displayName || '').trim();
  if (!base) return '';
  return truncate(base.split(' (')[0].split(' - ')[0].trim() || base, 80);
}

/* ---------------------------------------------------------------------------------------- */
/* Comparator: unified diff                                                                 */
/* ---------------------------------------------------------------------------------------- */

/**
 * Aligned (padded) diff texts -> approximately the original raw texts. Filler lines are the
 * empty lines facing a non-empty line on the other side.
 * @param {string} leftAligned
 * @param {string} rightAligned
 */
export function dealignAlignedTexts(leftAligned, rightAligned) {
  const l = String(leftAligned ?? '').split('\n');
  const r = String(rightAligned ?? '').split('\n');
  const total = Math.max(l.length, r.length);
  const outL = [];
  const outR = [];
  for (let i = 0; i < total; i++) {
    const a = l[i];
    const b = r[i];
    if (a === undefined) {
      outR.push(b);
    } else if (b === undefined) {
      outL.push(a);
    } else if (a === '' && b !== '') {
      outR.push(b);
    } else if (b === '' && a !== '') {
      outL.push(a);
    } else {
      outL.push(a);
      outR.push(b);
    }
  }
  return { leftText: outL.join('\n'), rightText: outR.join('\n') };
}

/**
 * Parses unified diff text into files/hunks and counts changed lines.
 * @param {string} patch
 */
export function parseUnifiedDiff(patch) {
  /** @type {{ header: string[], hunks: { header: string, lines: string[] }[] }[]} */
  const files = [];
  let file = null;
  let hunk = null;
  let hunks = 0;
  let added = 0;
  let removed = 0;
  const lines = String(patch ?? '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('diff --git ')) {
      file = { header: [line], hunks: [] };
      files.push(file);
      hunk = null;
      continue;
    }
    if (!file) {
      if (!line) continue;
      file = { header: [], hunks: [] };
      files.push(file);
    }
    if (!hunk && (line.startsWith('--- ') || line.startsWith('+++ '))) {
      file.header.push(line);
      continue;
    }
    if (line.startsWith('@@')) {
      hunk = { header: line, lines: [] };
      file.hunks.push(hunk);
      hunks++;
      continue;
    }
    if (!hunk || line === '') continue;
    hunk.lines.push(line);
    if (line[0] === '+') added++;
    else if (line[0] === '-') removed++;
  }
  return { files, hunks, added, removed };
}

/**
 * Per-hunk truncated unified diff plus real counts.
 * @param {string} patch
 * @param {Partial<typeof WAVE2_LIMITS>} [limits]
 */
export function budgetUnifiedDiff(patch, limits = {}) {
  const o = { ...WAVE2_LIMITS, ...limits };
  const parsed = parseUnifiedDiff(patch);
  const out = [];
  let chars = 0;
  let included = 0;
  let truncated = false;
  let lastFile = null;
  outer: for (const file of parsed.files) {
    for (const h of file.hunks) {
      if (included >= o.maxHunks) {
        truncated = true;
        break outer;
      }
      const kept = h.lines.slice(0, o.maxLinesPerHunk).map((l) => truncate(l, o.maxLineChars));
      const extra = h.lines.length - kept.length;
      const block = [];
      if (file !== lastFile) block.push(...file.header);
      block.push(h.header, ...kept);
      if (extra > 0) {
        block.push(`… (${extra} more lines in this hunk omitted)`);
        truncated = true;
      }
      const text = block.join('\n');
      if (included > 0 && chars + text.length + 1 > o.maxDiffChars) {
        truncated = true;
        break outer;
      }
      out.push(text);
      chars += text.length + 1;
      included++;
      lastFile = file;
    }
  }
  return {
    text: scrubSecrets(out.join('\n')),
    hunksTotal: parsed.hunks,
    hunksIncluded: included,
    added: parsed.added,
    removed: parsed.removed,
    truncated
  };
}

/** Line counts from Monaco line changes or aligned changes (used when the diff is too large). */
export function countLineChanges(changes) {
  let added = 0;
  let removed = 0;
  for (const c of Array.isArray(changes) ? changes : []) {
    if (!c) continue;
    const orig = c.originalEndLineNumber > 0 ? c.originalEndLineNumber - c.originalStartLineNumber + 1 : 0;
    const mod = c.modifiedEndLineNumber > 0 ? c.modifiedEndLineNumber - c.modifiedStartLineNumber + 1 : 0;
    if (c.kind === 'added') added += mod;
    else if (c.kind === 'removed') removed += orig;
    else {
      added += mod;
      removed += orig;
    }
  }
  return { added, removed };
}

/**
 * Builds the structured comparator state from the two texts currently loaded in the viewer.
 * @param {{ leftText?: string, rightText?: string, aligned?: boolean, diffChanges?: unknown[], name?: string, maxChars?: number }} input
 */
export function computeComparatorDiff(input = {}) {
  let left = String(input.leftText ?? '');
  let right = String(input.rightText ?? '');
  const aligned = !!input.aligned;
  const maxChars = input.maxChars ?? WAVE2_LIMITS.diffAlgorithmChars;
  const changes = Array.isArray(input.diffChanges) ? input.diffChanges : [];
  if (input.skipDiff) {
    // The viewer holds raw slices at the same offsets (file too large for the diff algorithm):
    // diffing them would produce a misleading result, so report that no comparison is available.
    return {
      unifiedDiff: '',
      hunks: 0,
      added: 0,
      removed: 0,
      tooLarge: true,
      countsUnknown: true,
      approximate: false,
      leftText: '',
      rightText: ''
    };
  }
  if (aligned) {
    const d = dealignAlignedTexts(left, right);
    left = d.leftText;
    right = d.rightText;
  }
  if (Math.max(left.length, right.length) > maxChars) {
    const counts = countLineChanges(changes);
    return {
      unifiedDiff: '',
      hunks: changes.length,
      added: counts.added,
      removed: counts.removed,
      tooLarge: true,
      countsUnknown: false,
      approximate: aligned,
      leftText: left,
      rightText: right
    };
  }
  const safeName = String(input.name || 'file').replace(/[\\/?%*:|"<>\s]+/g, '_').slice(0, 80) || 'file';
  const patch = buildUnifiedDiffPatch(left, right, {
    oldPath: `left/${safeName}`,
    newPath: `right/${safeName}`,
    context: 3
  });
  const parsed = parseUnifiedDiff(patch);
  return {
    unifiedDiff: patch,
    hunks: parsed.hunks,
    added: parsed.added,
    removed: parsed.removed,
    tooLarge: false,
    countsUnknown: false,
    approximate: aligned,
    leftText: left,
    rightText: right
  };
}

/* ---------------------------------------------------------------------------------------- */
/* Comparator: Profile / PermissionSet XML -> access gained / lost                          */
/* ---------------------------------------------------------------------------------------- */

const PERMISSION_CATEGORIES = Object.freeze({
  userPermissions: { id: 'name', flags: ['enabled'] },
  objectPermissions: {
    id: 'object',
    flags: ['allowRead', 'allowCreate', 'allowEdit', 'allowDelete', 'viewAllRecords', 'modifyAllRecords', 'viewAllFields']
  },
  fieldPermissions: { id: 'field', flags: ['readable', 'editable'] },
  customPermissions: { id: 'name', flags: ['enabled'] },
  classAccesses: { id: 'apexClass', flags: ['enabled'] },
  pageAccesses: { id: 'apexPage', flags: ['enabled'] },
  flowAccesses: { id: 'flow', flags: ['enabled'] },
  customMetadataTypeAccesses: { id: 'name', flags: ['enabled'] },
  customSettingAccesses: { id: 'name', flags: ['enabled'] },
  externalDataSourceAccesses: { id: 'externalDataSource', flags: ['enabled'] },
  applicationVisibilities: { id: 'application', flags: ['visible', 'default'] },
  recordTypeVisibilities: { id: 'recordType', flags: ['visible', 'default'] },
  tabSettings: { id: 'tab', flags: [], visibility: true }
});

const CATEGORY_ORDER = Object.keys(PERMISSION_CATEGORIES);
const VISIBILITY_RANK = { hidden: 0, none: 0, defaultoff: 1, available: 1, defaulton: 2, visible: 2 };
const PERMISSION_XML_HINT =
  /<(?:objectPermissions|fieldPermissions|userPermissions|classAccesses|tabSettings|customPermissions)>/;

function decodeXml(text) {
  return String(text ?? '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

/**
 * Extracts permission entries from Profile / PermissionSet metadata XML (regex based, no DOM).
 * @param {string} xml
 * @returns {Map<string, { category: string, id: string, attrs: Record<string, string> }>}
 */
export function extractPermissionEntries(xml) {
  const entries = new Map();
  const names = CATEGORY_ORDER.join('|');
  const blockRe = new RegExp(`<(${names})>([\\s\\S]*?)<\\/\\1>`, 'g');
  const childRe = /<([A-Za-z][A-Za-z0-9]*)>([^<]*)<\/\1>/g;
  const text = String(xml ?? '');
  let block;
  while ((block = blockRe.exec(text))) {
    const category = block[1];
    const spec = PERMISSION_CATEGORIES[category];
    /** @type {Record<string, string>} */
    const attrs = {};
    let child;
    childRe.lastIndex = 0;
    while ((child = childRe.exec(block[2]))) attrs[child[1]] = decodeXml(child[2]);
    const id = attrs[spec.id];
    if (!id) continue;
    entries.set(`${category}:${id}`, { category, id, attrs });
  }
  return entries;
}

function visibilityRank(value) {
  return VISIBILITY_RANK[String(value ?? '').toLowerCase()] ?? 0;
}

/**
 * Access gained (present on RIGHT only) and lost (present on LEFT only) between two
 * Profile / PermissionSet XML documents.
 * @param {string} leftXml
 * @param {string} rightXml
 * @param {string} [artifactType]
 */
export function diffPermissionXml(leftXml, rightXml, artifactType = '') {
  const l = String(leftXml ?? '');
  const r = String(rightXml ?? '');
  const applicable =
    /^(?:Profile|PermissionSet)$/.test(String(artifactType)) || PERMISSION_XML_HINT.test(l) || PERMISSION_XML_HINT.test(r);
  if (!applicable) return { applicable: false, reason: 'not_profile_or_permission_set_xml' };
  if (l.length > WAVE2_LIMITS.permissionXmlChars || r.length > WAVE2_LIMITS.permissionXmlChars) {
    return { applicable: true, tooLarge: true, changes: [], totals: { entriesChanged: 0 } };
  }
  const left = extractPermissionEntries(l);
  const right = extractPermissionEntries(r);
  const keys = [...new Set([...left.keys(), ...right.keys()])];
  const changes = [];
  /** @type {Record<string, { gained: number, lost: number }>} */
  const byCategory = {};
  let gainedCount = 0;
  let lostCount = 0;
  let criticalGained = 0;

  for (const key of keys) {
    const le = left.get(key);
    const re = right.get(key);
    const entry = re || le;
    const spec = PERMISSION_CATEGORIES[entry.category];
    let gained = [];
    let lost = [];
    if (spec.visibility) {
      const from = le?.attrs?.visibility ?? 'none';
      const to = re?.attrs?.visibility ?? 'none';
      const delta = visibilityRank(to) - visibilityRank(from);
      if (delta > 0) gained = [`visibility ${from}→${to}`];
      else if (delta < 0) lost = [`visibility ${from}→${to}`];
    } else {
      gained = spec.flags.filter((f) => re?.attrs?.[f] === 'true' && le?.attrs?.[f] !== 'true');
      lost = spec.flags.filter((f) => le?.attrs?.[f] === 'true' && re?.attrs?.[f] !== 'true');
    }
    if (!gained.length && !lost.length) continue;

    let risk;
    if (entry.category === 'userPermissions' && gained.includes('enabled')) {
      const level = classifySystemPermission(entry.id);
      if (level === 'critical') risk = 'critical';
      else if (level === 'elevated') risk = 'elevated';
    } else if (entry.category === 'objectPermissions') {
      if (gained.includes('modifyAllRecords')) risk = 'critical';
      else if (gained.includes('viewAllRecords') || gained.includes('viewAllFields')) risk = 'elevated';
    }
    const bucket = (byCategory[entry.category] ||= { gained: 0, lost: 0 });
    if (gained.length) {
      bucket.gained++;
      gainedCount++;
    }
    if (lost.length) {
      bucket.lost++;
      lostCount++;
    }
    if (risk === 'critical') criticalGained++;
    changes.push({ category: entry.category, name: entry.id, gained, lost, ...(risk ? { risk } : {}) });
  }

  const riskRank = { critical: 0, elevated: 1 };
  changes.sort(
    (a, b) =>
      (riskRank[a.risk] ?? 2) - (riskRank[b.risk] ?? 2) ||
      CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) ||
      a.name.localeCompare(b.name)
  );
  const { items, omitted } = cap(changes, WAVE2_LIMITS.accessChanges);
  return {
    applicable: true,
    totals: { entriesChanged: changes.length, gainedCount, lostCount, criticalGained },
    byCategory,
    changes: items,
    omitted
  };
}

/**
 * @param {object | null | undefined} raw  Result of getComparatorLogiState()
 * @param {{ actionId?: string, leftOrg?: string, rightOrg?: string }} [opts]
 */
export function buildComparatorContext(raw, opts = {}) {
  if (!raw || typeof raw !== 'object') throw noContext();
  const actionId = String(opts.actionId || '');
  const diff = budgetUnifiedDiff(raw.unifiedDiff);
  const hunks = raw.tooLarge ? Number(raw.hunks) || 0 : diff.hunksTotal;
  const added = raw.tooLarge ? Number(raw.added) || 0 : diff.added;
  const removed = raw.tooLarge ? Number(raw.removed) || 0 : diff.removed;
  const ctx = base('logi.comparator', {
    artifactType: String(raw.artifactType || ''),
    name: cleanValue(raw.name || '', '', 200) || '',
    leftOrg: cleanValue(opts.leftOrg || raw.leftOrg || '', '', 80) || '',
    rightOrg: cleanValue(opts.rightOrg || raw.rightOrg || '', '', 80) || '',
    direction: 'LEFT is the baseline; "-" lines exist only on LEFT, "+" lines only on RIGHT',
    counts: raw.countsUnknown ? null : { hunks, addedLines: added, removedLines: removed },
    identical: !raw.tooLarge && hunks === 0,
    ...(raw.tooLarge
      ? {
          diffOmitted: raw.countsUnknown
            ? 'file too large to diff in the viewer; no diff or line counts are available'
            : 'file too large to diff; only line counts are available'
        }
      : {}),
    ...(raw.partial ? { partialView: 'only the part of the file currently loaded in the viewer was compared' } : {}),
    ...(raw.approximate ? { approximate: true } : {})
  });
  if (actionId === 'access_delta') {
    ctx.accessDelta = diffPermissionXml(raw.leftText, raw.rightText, raw.artifactType);
    return ctx;
  }
  if (!raw.tooLarge && hunks > 0) {
    ctx.unifiedDiff = diff.text;
    ctx.hunksIncluded = diff.hunksIncluded;
    if (diff.truncated) ctx.diffTruncated = true;
  }
  return ctx;
}

/* ---------------------------------------------------------------------------------------- */
/* Permission diff (Analyze permissions)                                                    */
/* ---------------------------------------------------------------------------------------- */

const OBJECT_FLAG_DEFS = [
  ['PermissionsRead', 'read'],
  ['PermissionsCreate', 'create'],
  ['PermissionsEdit', 'edit'],
  ['PermissionsDelete', 'delete'],
  ['PermissionsViewAllRecords', 'viewAll'],
  ['PermissionsModifyAllRecords', 'modifyAll']
];
const FIELD_FLAG_DEFS = [
  ['PermissionsRead', 'read'],
  ['PermissionsEdit', 'edit']
];

function flagsOf(rec, defs) {
  return rec ? defs.filter(([k]) => rec[k] === true).map(([, s]) => s) : [];
}

function objectElevation(flags) {
  if (flags.includes('modifyAll')) return 3;
  if (flags.includes('viewAll')) return 2;
  if (flags.includes('delete')) return 1;
  return 0;
}

function viaOf(rec, max = 5) {
  return Array.isArray(rec?.sources)
    ? rec.sources.slice(0, max).map((s) => `${s.type}:${s.name}`)
    : [];
}

function setupName(rec) {
  const type = String(rec?.SetupEntityType || '').trim();
  const name = String(rec?.SetupEntityName || rec?.SetupEntityId || '').trim();
  return type ? `${type}:${name}` : name;
}

function riskyFromObject(name, flags, side) {
  const hits = [];
  if (flags.includes('modifyAll')) hits.push({ kind: 'object', name, permission: 'ModifyAllRecords', level: 'critical', ...(side ? { side } : {}) });
  else if (flags.includes('viewAll')) hits.push({ kind: 'object', name, permission: 'ViewAllRecords', level: 'high', ...(side ? { side } : {}) });
  return hits;
}

function riskyFromSetup(rec, side) {
  const raw = String(rec?.SetupEntityName || '').trim();
  const level = classifySystemPermission(raw);
  return level ? [{ kind: 'setup', name: raw, level, ...(side ? { side } : {}) }] : [];
}

function dedupeHits(hits) {
  const seen = new Set();
  const out = [];
  for (const h of hits) {
    const k = `${h.kind}|${h.name}|${h.permission || ''}|${h.side || ''}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(h);
  }
  const order = { critical: 0, high: 1, elevated: 2 };
  out.sort((a, b) => (order[a.level] ?? 3) - (order[b.level] ?? 3) || a.name.localeCompare(b.name));
  return cap(out, WAVE2_LIMITS.hits).items;
}

function summarizeSingleBundle(bundle) {
  const hits = [];
  const objects = (bundle?.objectPermissions || []).map((rec) => {
    const flags = flagsOf(rec, OBJECT_FLAG_DEFS);
    hits.push(...riskyFromObject(rec.key || rec.SobjectType, flags));
    return { name: rec.key || rec.SobjectType, flags, via: viaOf(rec), _e: objectElevation(flags) };
  });
  objects.sort((a, b) => b._e - a._e || String(a.name).localeCompare(String(b.name)));
  const fieldsAll = (bundle?.fieldPermissions || []).map((rec) => ({
    name: rec.key || `${rec.SobjectType}.${rec.Field}`,
    flags: flagsOf(rec, FIELD_FLAG_DEFS),
    via: viaOf(rec, 3)
  }));
  const editable = fieldsAll.filter((f) => f.flags.includes('edit'));
  const setupAll = bundle?.setupEntityAccess || [];
  /** @type {Record<string, number>} */
  const setupByType = {};
  for (const rec of setupAll) {
    hits.push(...riskyFromSetup(rec));
    const type = String(rec.SetupEntityType || 'Other');
    setupByType[type] = (setupByType[type] || 0) + 1;
  }
  const objectsCap = cap(objects, WAVE2_LIMITS.listItems);
  const fieldsCap = cap(editable.length ? editable : fieldsAll, WAVE2_LIMITS.fieldItems);
  const setupCap = cap(
    setupAll.map((rec) => ({ name: setupName(rec), via: viaOf(rec, 3) })),
    WAVE2_LIMITS.setupItems
  );
  return {
    objects: {
      total: objects.length,
      items: objectsCap.items.map(({ _e, ...rest }) => rest),
      omitted: objectsCap.omitted
    },
    fields: {
      total: fieldsAll.length,
      editable: editable.length,
      itemsAre: editable.length ? 'editable fields only' : 'all fields',
      items: fieldsCap.items,
      omitted: fieldsCap.omitted
    },
    setup: { total: setupAll.length, byType: setupByType, items: setupCap.items, omitted: setupCap.omitted },
    hits
  };
}

function compareSection(section, mapRow) {
  const rows = Array.isArray(section?.rows) ? section.rows : [];
  const diffRows = rows.filter((r) => r.status !== 'same').map(mapRow);
  const capped = cap(diffRows, WAVE2_LIMITS.rows);
  return { summary: section?.summary || null, items: capped.items, omitted: capped.omitted };
}

function summarizeCompareBundle(bundle) {
  const hits = [];
  const objects = compareSection(bundle?.objectPermissions, (row) => {
    const l = flagsOf(row.left, OBJECT_FLAG_DEFS);
    const r = flagsOf(row.right, OBJECT_FLAG_DEFS);
    hits.push(...riskyFromObject(row.key, l, 'left'), ...riskyFromObject(row.key, r, 'right'));
    return { name: row.key, status: row.status, left: l, right: r, leftVia: viaOf(row.left, 3), rightVia: viaOf(row.right, 3) };
  });
  const fields = compareSection(bundle?.fieldPermissions, (row) => ({
    name: row.key,
    status: row.status,
    left: flagsOf(row.left, FIELD_FLAG_DEFS),
    right: flagsOf(row.right, FIELD_FLAG_DEFS)
  }));
  const setup = compareSection(bundle?.setupEntityAccess, (row) => {
    hits.push(...riskyFromSetup(row.left, 'left'), ...riskyFromSetup(row.right, 'right'));
    return { name: setupName(row.left || row.right), status: row.status };
  });
  return { objects, fields, setup, hits };
}

function summarizeAssignments(list) {
  const capped = cap(
    (Array.isArray(list) ? list : []).map((a) => ({ type: String(a?.type || ''), name: String(a?.name || '') })),
    WAVE2_LIMITS.assignments
  );
  return { total: Array.isArray(list) ? list.length : 0, items: capped.items, omitted: capped.omitted };
}

function userRole(user) {
  const profile = String(user?.profileName || user?.profile || '').trim();
  return profile ? { profile: cleanValue(profile, '', 80) } : {};
}

/**
 * @param {object | null | undefined} raw  Result of getPermissionDiffLogiState()
 * @param {{ actionId?: string, leftOrg?: string, rightOrg?: string }} [opts]
 */
export function buildPermissionDiffContext(raw, opts = {}) {
  if (!raw || typeof raw !== 'object' || !raw.data) throw noContext();
  const compare = !!raw.compare;
  const common = {
    mode: raw.mode,
    compare,
    leftOrg: cleanValue(opts.leftOrg || '', '', 80) || '',
    ...(compare ? { rightOrg: cleanValue(opts.rightOrg || '', '', 80) || '' } : {}),
    direction: compare ? 'LEFT is the baseline org/user; RIGHT is compared against it' : undefined,
    coverage:
      'Object permissions, field permissions and setup-entity access only. System permissions (ModifyAllData, ViewAllData, ' +
      'ManageUsers, AuthorApex, CustomizeApplication, ...) are NOT part of this data: say they could not be verified instead of assuming they are absent.'
  };

  if (raw.mode === 'container') {
    const summary = compare ? summarizeCompareBundle(raw.data) : summarizeSingleBundle(raw.data);
    const { hits, ...sections } = summary;
    return base('logi.permission-diff', {
      ...common,
      subject: { kind: raw.container?.containerType || 'container', name: cleanValue(raw.container?.name || '', '', 120) },
      ...sections,
      riskyHits: dedupeHits(hits)
    });
  }

  if (raw.mode === 'resource') {
    const resourceType = raw.resource?.resourceType === 'field' ? 'field' : 'object';
    const defs = resourceType === 'field' ? FIELD_FLAG_DEFS : OBJECT_FLAG_DEFS;
    const hits = [];
    let holders;
    if (compare) {
      const rows = Array.isArray(raw.data.rows) ? raw.data.rows : [];
      const mapped = rows
        .filter((r) => r.status !== 'same')
        .map((r) => {
          const left = flagsOf(r.left, defs);
          const right = flagsOf(r.right, defs);
          const name = r.left?.containerName || r.right?.containerName || r.key;
          if (resourceType === 'object') hits.push(...riskyFromObject(name, left, 'left'), ...riskyFromObject(name, right, 'right'));
          return {
            name,
            type: r.left?.containerType || r.right?.containerType || '',
            status: r.status,
            left,
            right,
            _e: Math.max(objectElevation(left), objectElevation(right))
          };
        })
        .sort((a, b) => b._e - a._e || String(a.name).localeCompare(String(b.name)));
      const capped = cap(mapped, WAVE2_LIMITS.rows);
      holders = { summary: raw.data.summary || null, items: capped.items.map(({ _e, ...rest }) => rest), omitted: capped.omitted };
    } else {
      const mapped = (raw.data.grants || [])
        .map((g) => {
          const flags = flagsOf(g, defs);
          if (resourceType === 'object') hits.push(...riskyFromObject(g.containerName, flags));
          return {
            name: g.containerName,
            type: g.containerType,
            ...(g.viaPermissionSet ? { via: g.viaPermissionSet } : {}),
            flags,
            _e: objectElevation(flags)
          };
        })
        .sort((a, b) => b._e - a._e || String(a.name).localeCompare(String(b.name)));
      const capped = cap(mapped, WAVE2_LIMITS.rows);
      holders = { total: mapped.length, items: capped.items.map(({ _e, ...rest }) => rest), omitted: capped.omitted };
    }
    return base('logi.permission-diff', {
      ...common,
      subject: { kind: resourceType, name: cleanValue(raw.resource?.name || '', '', 120) },
      holders,
      riskyHits: dedupeHits(hits)
    });
  }

  if (raw.mode === 'user') {
    const data = raw.data;
    const bundle = data.bundle;
    if (!bundle) throw noContext();
    const summary = compare ? summarizeCompareBundle(bundle) : summarizeSingleBundle(bundle);
    const { hits, ...sections } = summary;
    return base('logi.permission-diff', {
      ...common,
      subject: compare
        ? { kind: 'user-vs-user', left: userRole(data.left?.user), right: userRole(data.right?.user) }
        : { kind: 'user', ...userRole(data.user) },
      assignments: compare
        ? { left: summarizeAssignments(data.left?.assignments), right: summarizeAssignments(data.right?.assignments) }
        : summarizeAssignments(data.assignments),
      ...sections,
      riskyHits: dedupeHits(hits)
    });
  }
  throw noContext();
}

/* ---------------------------------------------------------------------------------------- */
/* Object & Field Access (queued changes)                                                   */
/* ---------------------------------------------------------------------------------------- */

const ELEVATED_ACCESS_KEYS = new Set(['modifyAllRecords', 'viewAllRecords', 'viewAllFields', 'delete']);

function resourceLabel(resource) {
  if (!resource) return '';
  return resource.type === 'field' ? `${resource.objectApiName}.${resource.fieldApiName}` : String(resource.objectApiName || '');
}

function grantedKeys(map) {
  return Object.entries(map || {})
    .filter(([, v]) => v === true)
    .map(([k]) => k);
}

/**
 * @param {object | null | undefined} raw  Result of getPermissionAccessLogiState()
 * @param {{ actionId?: string, org?: string }} [opts]
 */
export function buildPermissionAccessContext(raw, opts = {}) {
  if (!raw || typeof raw !== 'object') throw noContext();
  const actionId = String(opts.actionId || '');
  const operations = Array.isArray(raw.operations) ? raw.operations : [];
  const pending = operations.map((op) => {
    const before = grantedKeys(op.current);
    const after = grantedKeys(op.final);
    const grants = after.filter((k) => !before.includes(k));
    const revokes = before.filter((k) => !after.includes(k));
    return {
      target: { type: op.target?.type, name: cleanValue(op.target?.label || op.target?.name || '', '', 120) },
      resource: resourceLabel(op.resource),
      resourceType: op.resource?.type === 'field' ? 'field' : 'object',
      before,
      after,
      grants,
      revokes,
      elevated: grants.some((k) => ELEVATED_ACCESS_KEYS.has(k)),
      status: String(op.status || 'pending'),
      ...(op.error ? { error: cleanValue(op.error, '', 200) } : {})
    };
  });

  if (actionId === 'least_privilege') {
    if (!raw.matrix && !pending.length) throw noContext();
    const holders = raw.matrix?.holders || [];
    const mapped = holders
      .map((h) => ({
        type: h.type,
        name: cleanValue(h.label || h.name || '', '', 120),
        granted: Array.isArray(h.granted) ? h.granted : [],
        _e: h.granted?.includes('modifyAllRecords') ? 3 : h.granted?.includes('viewAllRecords') ? 2 : h.granted?.includes('delete') ? 1 : 0
      }))
      .sort((a, b) => b._e - a._e || String(a.name).localeCompare(String(b.name)));
    const capped = cap(mapped, WAVE2_LIMITS.rows);
    return base('logi.permission-access', {
      org: cleanValue(opts.org || '', '', 80) || '',
      resource: resourceLabel(raw.resource),
      resourceType: raw.resource?.type === 'field' ? 'field' : 'object',
      holders: raw.matrix
        ? {
            totalTargets: raw.matrix.total,
            withAccess: raw.matrix.withAccess,
            items: capped.items.map(({ _e, ...rest }) => rest),
            omitted: capped.omitted
          }
        : null,
      queuedChanges: cap(pending, WAVE2_LIMITS.rows).items
    });
  }

  if (!pending.length) throw noContext();
  const capped = cap(pending, WAVE2_LIMITS.rows);
  return base('logi.permission-access', {
    org: cleanValue(opts.org || '', '', 80) || '',
    counts: {
      operations: pending.length,
      grants: pending.reduce((n, p) => n + p.grants.length, 0),
      revokes: pending.reduce((n, p) => n + p.revokes.length, 0),
      elevated: pending.filter((p) => p.elevated).length
    },
    pendingChanges: capped.items,
    omitted: capped.omitted
  });
}

/* ---------------------------------------------------------------------------------------- */
/* Metadata type compare                                                                    */
/* ---------------------------------------------------------------------------------------- */

/**
 * @param {object | null | undefined} raw  Result of getMetadataTypeCompareLogiState()
 * @param {{ leftOrg?: string, rightOrg?: string }} [opts]
 */
export function buildMetadataTypeCompareContext(raw, opts = {}) {
  const rows = Array.isArray(raw?.rows) ? raw.rows : [];
  if (!rows.length) throw noContext();
  const counts = { total: rows.length, match: 0, diff: 0, leftOnly: 0, rightOnly: 0, error: 0 };
  for (const r of rows) counts[r.status] = (counts[r.status] || 0) + 1;
  const names = (status) => cap(rows.filter((r) => r.status === status).map((r) => cleanValue(r.key, '', 120)), WAVE2_LIMITS.listItems);
  const withDetail = (status, n) =>
    cap(
      rows.filter((r) => r.status === status).map((r) => ({ name: cleanValue(r.key, '', 120), ...(r.detail ? { detail: cleanValue(r.detail, '', 200) } : {}) })),
      n
    );
  const leftOnly = names('leftOnly');
  const rightOnly = names('rightOnly');
  const diff = withDetail('diff', WAVE2_LIMITS.listItems);
  const error = withDetail('error', 40);
  return base('logi.metadata-type-compare', {
    metadataType: String(raw?.metadataType || ''),
    leftOrg: cleanValue(opts.leftOrg || '', '', 80) || '',
    rightOrg: cleanValue(opts.rightOrg || '', '', 80) || '',
    note: 'Members that match in both orgs are omitted; leftOnly exists only in the left org, rightOnly only in the right org.',
    counts,
    leftOnly: leftOnly.items,
    leftOnlyOmitted: leftOnly.omitted,
    rightOnly: rightOnly.items,
    rightOnlyOmitted: rightOnly.omitted,
    differing: diff.items,
    differingOmitted: diff.omitted,
    errors: error.items
  });
}

/* ---------------------------------------------------------------------------------------- */
/* Custom settings / Custom metadata                                                        */
/* ---------------------------------------------------------------------------------------- */

/**
 * @param {object | null | undefined} raw  Result of getSetupRecordsCompareLogiState(config)
 * @param {{ surfaceId?: string, leftOrg?: string, rightOrg?: string }} [opts]
 */
export function buildSetupRecordsCompareContext(raw, opts = {}) {
  const rows = Array.isArray(raw?.rows) ? raw.rows : [];
  if (!rows.length) throw noContext();
  const counts = { total: rows.length, match: 0, diff: 0, leftOnly: 0, rightOnly: 0 };
  for (const r of rows) counts[r.status] = (counts[r.status] || 0) + 1;
  /** @type {Record<string, number>} */
  const fieldDrift = {};
  const diffRows = [];
  for (const r of rows) {
    if (r.status !== 'diff') continue;
    const diffs = Array.isArray(r.diffs) ? r.diffs : [];
    for (const d of diffs) fieldDrift[d.field] = (fieldDrift[d.field] || 0) + 1;
    diffRows.push({
      record: cleanValue(r.label || r.key, '', 120),
      diffs: diffs.slice(0, 12).map((d) => ({
        field: String(d.field),
        left: cleanValue(d.left, d.field),
        right: cleanValue(d.right, d.field)
      })),
      ...(diffs.length > 12 ? { moreFields: diffs.length - 12 } : {})
    });
  }
  const topFields = Object.entries(fieldDrift)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 30)
    .map(([field, records]) => ({ field, records }));
  const only = (status) =>
    cap(rows.filter((r) => r.status === status).map((r) => cleanValue(r.label || r.key, '', 120)), WAVE2_LIMITS.listItems);
  const leftOnly = only('leftOnly');
  const rightOnly = only('rightOnly');
  const diffCap = cap(diffRows, 60);
  return base(opts.surfaceId || 'logi.custom-settings-compare', {
    type: String(raw?.typeApiName || ''),
    leftOrg: cleanValue(opts.leftOrg || '', '', 80) || '',
    rightOrg: cleanValue(opts.rightOrg || '', '', 80) || '',
    alignedBy: String(raw?.alignment || ''),
    note: 'Records that match in both orgs are omitted. Values of fields with sensitive names are shown as [REDACTED] and must not be guessed.',
    ...(raw?.truncatedLeft || raw?.truncatedRight
      ? { fetchTruncated: { left: !!raw.truncatedLeft, right: !!raw.truncatedRight } }
      : {}),
    counts,
    fieldsDriftingMost: topFields,
    differingRecords: diffCap.items,
    differingOmitted: diffCap.omitted,
    leftOnly: leftOnly.items,
    leftOnlyOmitted: leftOnly.omitted,
    rightOnly: rightOnly.items,
    rightOnlyOmitted: rightOnly.omitted
  });
}

/* ---------------------------------------------------------------------------------------- */
/* Record compare                                                                           */
/* ---------------------------------------------------------------------------------------- */

const SYSTEM_NOISE_FIELD_RE =
  /^(?:Id|IsDeleted|attributes|CreatedDate|CreatedById|CreatedBy|LastModifiedDate|LastModifiedById|LastModifiedBy|SystemModstamp|LastViewedDate|LastReferencedDate|LastActivityDate)$/i;
const OWNER_FIELD_RE = /^(?:OwnerId|Owner)$/i;
const SF_ID_RE = /^[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?$/;

/** @param {unknown} name */
export function isSystemNoiseField(name) {
  return SYSTEM_NOISE_FIELD_RE.test(String(name ?? '').trim());
}

function looksLikeSalesforceId(value) {
  const s = String(value ?? '').trim();
  return SF_ID_RE.test(s) && /\d/.test(s) && /[a-zA-Z]/.test(s);
}

/**
 * @param {object | null | undefined} raw  Result of getRecordCompareLogiState()
 * @param {{ leftOrg?: string, rightOrg?: string }} [opts]
 */
export function buildRecordCompareContext(raw, opts = {}) {
  const rows = Array.isArray(raw?.rows) ? raw.rows : [];
  if (!rows.length) throw noContext();
  const dual = !!raw.dual;
  const systemNoise = [];
  const crossOrgIds = [];
  const meaningful = [];
  let differing = 0;
  for (const row of rows) {
    if (!row.isDiff) continue;
    differing++;
    const name = String(row.fieldApiName || '');
    if (isSystemNoiseField(name) || (dual && OWNER_FIELD_RE.test(name))) {
      systemNoise.push(name);
      continue;
    }
    if (dual && row.isReference && looksLikeSalesforceId(row.leftDisplay) && looksLikeSalesforceId(row.rightDisplay)) {
      crossOrgIds.push(name);
      continue;
    }
    meaningful.push({
      field: name,
      label: cleanValue(row.fieldLabel || name, '', 80),
      left: cleanValue(row.leftDisplay, name),
      right: cleanValue(row.rightDisplay, name),
      ...(row.isReference ? { lookup: true } : {})
    });
  }
  const capped = cap(meaningful, WAVE2_LIMITS.recordRows);
  return base('logi.record-compare', {
    object: cleanValue(raw.objectApiName || '', '', 80) || '',
    mode: dual ? 'two-orgs' : 'same-org-two-records',
    leftOrg: cleanValue(opts.leftOrg || '', '', 80) || '',
    ...(dual ? { rightOrg: cleanValue(opts.rightOrg || '', '', 80) || '' } : {}),
    note:
      'Only differing fields are listed. Values are masked ([email], [phone], [iban], [REDACTED]) on purpose. ' +
      'Record Ids differ between orgs by design.',
    counts: {
      fieldsCompared: rows.length,
      differing,
      meaningful: meaningful.length,
      systemNoise: systemNoise.length,
      crossOrgIds: crossOrgIds.length
    },
    // Field API names are metadata and always sent; the values live ONLY under `rows` so the
    // framework can gate / mask them until the user confirms sending record data.
    meaningfulFieldNames: meaningful.slice(0, WAVE2_LIMITS.recordRows).map((m) => m.field),
    rows: capped.items,
    rowsOmitted: capped.omitted,
    systemNoiseFields: systemNoise,
    crossOrgIdFields: crossOrgIds
  });
}

/* ---------------------------------------------------------------------------------------- */
/* Apex coverage compare                                                                    */
/* ---------------------------------------------------------------------------------------- */

/**
 * @param {object | null | undefined} raw  Result of getApexCoverageCompareLogiState()
 * @param {{ leftOrg?: string, rightOrg?: string }} [opts]
 */
export function buildApexCoverageContext(raw, opts = {}) {
  const rows = Array.isArray(raw?.rows) ? raw.rows : [];
  if (!rows.length) throw noContext();
  const onlyLeft = rows.filter((r) => r.inLeft && !r.inRight);
  const onlyRight = rows.filter((r) => !r.inLeft && r.inRight);
  const both = rows.filter((r) => r.inLeft && r.inRight);
  const deltas = both.filter((r) => Number.isFinite(r.delta));
  const drops = deltas.filter((r) => r.delta < -0.05).sort((a, b) => a.delta - b.delta);
  const gains = deltas.filter((r) => r.delta > 0.05).sort((a, b) => b.delta - a.delta);
  const avg = (list, key) => {
    const vals = list.map((r) => r[key]).filter((v) => Number.isFinite(v));
    return vals.length ? pct(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
  };
  const below = (key) => rows.filter((r) => Number.isFinite(r[key]) && r[key] < 75);
  const fmt = (r) => ({ name: cleanValue(r.name, '', 120), left: pct(r.leftPct), right: pct(r.rightPct), delta: pct(r.delta) });
  const low = rows
    .filter((r) => (Number.isFinite(r.leftPct) && r.leftPct < 75) || (Number.isFinite(r.rightPct) && r.rightPct < 75))
    .sort((a, b) => Math.min(a.leftPct ?? 101, a.rightPct ?? 101) - Math.min(b.leftPct ?? 101, b.rightPct ?? 101));
  const lowCap = cap(low.map(fmt), 40);
  const leftOnlyCap = cap(onlyLeft.map((r) => ({ name: cleanValue(r.name, '', 120), coverage: pct(r.leftPct) })), 60);
  const rightOnlyCap = cap(onlyRight.map((r) => ({ name: cleanValue(r.name, '', 120), coverage: pct(r.rightPct) })), 60);
  return base('logi.apex-coverage', {
    leftOrg: cleanValue(opts.leftOrg || '', '', 80) || '',
    rightOrg: cleanValue(opts.rightOrg || '', '', 80) || '',
    note:
      'Percentages are per class/trigger (null = no executable lines). Averages are simple means of class percentages, not line-weighted. ' +
      'Salesforce requires 75% overall Apex coverage to deploy to production and some coverage on every trigger.',
    counts: {
      total: rows.length,
      inBoth: both.length,
      onlyInLeft: onlyLeft.length,
      onlyInRight: onlyRight.length,
      regressions: drops.length,
      improvements: gains.length,
      below75Left: below('leftPct').length,
      below75Right: below('rightPct').length
    },
    simpleAverage: { left: avg(rows, 'leftPct'), right: avg(rows, 'rightPct') },
    biggestDrops: drops.slice(0, 25).map(fmt),
    biggestGains: gains.slice(0, 15).map(fmt),
    onlyInLeft: leftOnlyCap.items,
    onlyInLeftOmitted: leftOnlyCap.omitted,
    onlyInRight: rightOnlyCap.items,
    onlyInRightOmitted: rightOnlyCap.omitted,
    below75: lowCap.items,
    below75Omitted: lowCap.omitted
  });
}

/* ---------------------------------------------------------------------------------------- */
/* Picklist dependencies                                                                    */
/* ---------------------------------------------------------------------------------------- */

const PAIR_SEP = '\x1e';

/**
 * @param {object | null | undefined} raw  Result of getFieldDependencyLogiState()
 * @param {{ leftOrg?: string, rightOrg?: string }} [opts]
 */
export function buildFieldDependencyContext(raw, opts = {}) {
  if (!raw || typeof raw !== 'object') throw noContext();
  const left = raw.left && typeof raw.left === 'object' ? raw.left : {};
  const right = raw.right && typeof raw.right === 'object' ? raw.right : {};
  const fields = [...new Set([...Object.keys(left), ...Object.keys(right)])].sort();
  if (!fields.length) throw noContext();
  const pairKey = (p) => `${p.controllingFieldValue}${PAIR_SEP}${p.valueName}`;
  const toPair = (key) => {
    const i = key.indexOf(PAIR_SEP);
    return { controllingValue: cleanValue(key.slice(0, i), '', 80), dependentValue: cleanValue(key.slice(i + 1), '', 80) };
  };
  const counts = { dependentFields: fields.length, same: 0, diff: 0, leftOnly: 0, rightOnly: 0 };
  const drifting = [];
  for (const field of fields) {
    const l = left[field];
    const r = right[field];
    if (l && !r) {
      counts.leftOnly++;
      drifting.push({ field, status: 'leftOnly', controllingField: l.controllingField, valueMappings: (l.pairs || []).length });
      continue;
    }
    if (!l && r) {
      counts.rightOnly++;
      drifting.push({ field, status: 'rightOnly', controllingField: r.controllingField, valueMappings: (r.pairs || []).length });
      continue;
    }
    const lk = new Set((l.pairs || []).map(pairKey));
    const rk = new Set((r.pairs || []).map(pairKey));
    const onlyL = [...lk].filter((k) => !rk.has(k));
    const onlyR = [...rk].filter((k) => !lk.has(k));
    if (!onlyL.length && !onlyR.length && l.controllingField === r.controllingField) {
      counts.same++;
      continue;
    }
    counts.diff++;
    drifting.push({
      field,
      status: 'diff',
      controllingField: l.controllingField,
      ...(l.controllingField !== r.controllingField ? { controllingFieldRight: r.controllingField } : {}),
      leftMappings: lk.size,
      rightMappings: rk.size,
      onlyInLeft: onlyL.slice(0, 20).map(toPair),
      onlyInRight: onlyR.slice(0, 20).map(toPair),
      ...(onlyL.length > 20 || onlyR.length > 20 ? { mappingsOmitted: Math.max(0, onlyL.length - 20) + Math.max(0, onlyR.length - 20) } : {})
    });
  }
  const capped = cap(drifting, WAVE2_LIMITS.fieldItems);
  return base('logi.field-dependency', {
    object: cleanValue(raw.objectApiName || '', '', 80) || '',
    leftOrg: cleanValue(opts.leftOrg || '', '', 80) || '',
    rightOrg: cleanValue(opts.rightOrg || '', '', 80) || '',
    ...(raw.rightMissing ? { rightObjectMissing: true } : {}),
    note: 'Each mapping is (controlling value -> allowed dependent value). Dependencies that are identical in both orgs are omitted.',
    counts,
    drifting: capped.items,
    driftingOmitted: capped.omitted
  });
}
