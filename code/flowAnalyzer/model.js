/** Pure, in-memory Flow metadata interpretation. Original metadata is never mutated. */
const ELEMENT_TYPES = [
  'actionCalls', 'apexPluginCalls', 'assignments', 'collectionProcessors', 'decisions',
  'loops', 'recordCreates', 'recordDeletes', 'recordLookups',
  'recordRollbacks', 'recordUpdates', 'screens', 'subflows', 'waits', 'transforms',
  'steps', 'orchestratedStages', 'customErrors', 'dataLookups', 'ends', 'groups', 'experiments'
];
const RESOURCE_TYPES = [
  'variables', 'constants', 'formulas', 'textTemplates', 'choices', 'dynamicChoiceSets',
  'stages', 'customProperties', 'exitRules', 'collectionFilterCriteria', 'processMetadataValues'
];
const RECORD_TYPES = new Set(['recordCreates', 'recordDeletes', 'recordLookups', 'recordUpdates', 'dataLookups']);
const FAULT_TYPES = new Set(['actionCalls', 'apexPluginCalls', 'recordCreates', 'recordDeletes', 'recordLookups', 'recordUpdates', 'subflows']);
const PARTIAL_TYPES = new Set(['collectionProcessors', 'transforms', 'orchestratedStages', 'steps', 'waits', 'apexPluginCalls', 'experiments', 'groups', 'dataLookups']);
const asArray = value => value == null ? [] : Array.isArray(value) ? value : [value];

export function knownFlowType(type) {
  return type === 'start' || ELEMENT_TYPES.includes(type) || RESOURCE_TYPES.includes(type) ? type : 'other';
}

function connectors(value, path = '') {
  if (!value || typeof value !== 'object') return [];
  if (Array.isArray(value)) return value.flatMap((item, index) => connectors(item, `${path}[${index}]`));
  return Object.entries(value).flatMap(([key, item]) => {
    const next = path ? `${path}.${key}` : key;
    if (/connector$/i.test(key) && item && typeof item === 'object' && typeof item.targetReference === 'string') {
      const edge = { path: next, target: item.targetReference };
      if (value.label || value.name) edge.label = value.label || value.name;
      return [edge];
    }
    return connectors(item, next);
  });
}

function withoutCoordinates(value) {
  if (Array.isArray(value)) return value.map(withoutCoordinates);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().filter(key => key !== 'locationX' && key !== 'locationY').map(key => [key, withoutCoordinates(value[key])]));
}
const canonical = value => JSON.stringify(withoutCoordinates(value));

/** Paths retain array indexes because rule and screen order is meaningful. */
export function changedProperties(before, after, path = '') {
  if (canonical(before) === canonical(after)) return [];
  const bothObjects = before && after && typeof before === 'object' && typeof after === 'object';
  if (!bothObjects || Array.isArray(before) !== Array.isArray(after)) return [{ path, before, after }];
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys].filter(key => key !== 'locationX' && key !== 'locationY').flatMap(key => {
    const next = Array.isArray(before) ? `${path}[${key}]` : path ? `${path}.${key}` : key;
    return changedProperties(before[key], after[key], next);
  });
}

function directReferences(value, path = '') {
  if (!value || typeof value !== 'object') return [];
  if (Array.isArray(value)) return value.flatMap((item, index) => directReferences(item, `${path}[${index}]`));
  return Object.entries(value).flatMap(([key, item]) => {
    const next = path ? `${path}.${key}` : key;
    if (/reference$/i.test(key) && key !== 'targetReference' && typeof item === 'string') return [{ path: next, target: item }];
    if (/references$/i.test(key) && Array.isArray(item)) {
      return item.flatMap((target, index) => typeof target === 'string' ? [{ path: `${next}[${index}]`, target }] : []);
    }
    return directReferences(item, next);
  });
}

export function buildFlowModel(metadata) {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) throw new TypeError('Flow metadata must be an object');
  const nodes = [];
  if (metadata.start) nodes.push({ key: 'start:$start', type: 'start', name: '$start', label: 'Start', value: metadata.start, edges: connectors(metadata.start), partial: false });
  else if (metadata.startElementReference) nodes.push({ key: 'start:$start', type: 'start', name: '$start', label: 'Start', value: { startElementReference: metadata.startElementReference }, edges: [{ path: 'startElementReference', target: metadata.startElementReference }], partial: true });
  const known = new Set(['start', ...ELEMENT_TYPES, ...RESOURCE_TYPES]);
  const items = (type, partial = false) => asArray(metadata[type])
    .filter(value => value && typeof value.name === 'string' && value.name)
    .map(value => ({
      key: `${type}:${value.name}`, type, name: value.name,
      label: value.label || value.name, value, partial, edges: connectors(value)
    }));
  for (const type of ELEMENT_TYPES) nodes.push(...items(type, PARTIAL_TYPES.has(type)));
  const resources = RESOURCE_TYPES.flatMap(type => items(type));
  const unknown = Object.keys(metadata).filter(type => !known.has(type)).flatMap(type => items(type, true));
  const targets = new Set([...nodes, ...unknown].flatMap(item => item.edges.map(edge => edge.target)));
  for (const item of unknown) {
    if (item.edges.length || targets.has(item.name)) nodes.push(item);
    else resources.push(item);
  }
  for (const item of [...nodes, ...resources]) item.references = directReferences(item.value);
  const partialCollections = [...new Set(unknown.map(item => item.type))];
  return { metadata, nodes, resources, partialCollections };
}

export function compareFlows(left, right) {
  const changes = [];
  for (const category of ['nodes', 'resources']) {
    const a = new Map(left[category].map(item => [item.key, item]));
    const b = new Map(right[category].map(item => [item.key, item]));
    for (const key of new Set([...a.keys(), ...b.keys()])) {
      const before = a.get(key), after = b.get(key);
      if (!before || !after || canonical(before.value) !== canonical(after.value)) {
        changes.push({ category, key, kind: !before ? 'added' : !after ? 'removed' : 'modified', before: before || null, after: after || null,
          routeChanged: !!before && !!after && canonical(before.edges?.map(({ path, target }) => [path, target])) !== canonical(after.edges?.map(({ path, target }) => [path, target])),
          properties: before && after ? changedProperties(before.value, after.value) : [] });
      }
    }
  }
  return changes;
}

export function analyzeFlow(model) {
  const findings = [];
  const byName = new Map(model.nodes.map(node => [node.name, node]));
  const add = (rule, node, evidence) => findings.push({ key: `${rule}:${node.key}:${evidence.path || ''}:${evidence.target || ''}:${evidence.loop || ''}`, rule, element: node.key, evidence });
  for (const node of model.nodes) {
    for (const { path, target } of node.edges) if (!byName.has(target)) add('missingTarget', node, { path, target });
    if (FAULT_TYPES.has(node.type) && !node.value.faultConnector?.targetReference) add('missingFault', node, { path: 'faultConnector' });
  }
  const visit = (name, seen, stop) => {
    if (!name || stop?.has(name) || seen.has(name)) return;
    const node = byName.get(name);
    if (!node) return;
    seen.add(name);
    for (const edge of node.edges) visit(edge.target, seen, stop);
  };
  const start = model.nodes.find(node => node.type === 'start');
  // Older metadata may not include a start object; without an entry point reachability is unknown.
  if (start && !model.nodes.some(node => model.partialCollections.includes(node.type))) {
    const reachable = new Set();
    visit(start.name, reachable);
    for (const node of model.nodes) if (!reachable.has(node.name)) add('unreachable', node, { path: node.name });
  }
  for (const loop of model.nodes.filter(node => node.type === 'loops')) {
    const body = new Set();
    // Do not traverse the loop's exit as part of its body, including nested loops.
    const exit = loop.value.noMoreValuesConnector?.targetReference;
    visit(loop.value.nextValueConnector?.targetReference, body, new Set([loop.name, exit]));
    if (exit) body.delete(exit);
    for (const name of body) {
      const node = byName.get(name);
      if (node && RECORD_TYPES.has(node.type)) add('recordInLoop', node, { path: 'nextValueConnector', loop: loop.name });
    }
  }
  return findings;
}

export function compareFindings(left, right) {
  const a = new Map(left.map(item => [item.key, item]));
  const b = new Map(right.map(item => [item.key, item]));
  return [...new Set([...a.keys(), ...b.keys()])].map(key => ({ key, status: !a.has(key) ? 'new' : !b.has(key) ? 'resolved' : 'present', before: a.get(key) || null, after: b.get(key) || null }));
}

