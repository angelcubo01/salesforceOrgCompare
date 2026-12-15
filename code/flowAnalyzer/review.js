import { loadMonaco, resolveMonacoThemeId } from '../editor/monaco.js';
import { compareFlows, analyzeFlow, compareFindings, knownFlowType } from './model.js';
import { findJsonPathOffset, flowItemPath } from './jsonNavigation.js';
import { reviewLabel as label, routeLabel, flowTypeIcon } from './labels.js';
import { createIcon, ensureWorkbenchIconSprite } from '../workbench/iconRegistry.js';
import { describeFlowItem, formatFlowValue } from './inspector.js';
import { savedFlowPositions } from './positions.js';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function button(text, activate, className = 'fa-button') {
  const node = element('button', className, text);
  node.type = 'button';
  node.addEventListener('click', activate);
  return node;
}

function withIcon(node, icon) {
  node.prepend(createIcon(icon, { size: 16 }));
  return node;
}

function disclosure(title, icon, count, open = false) {
  const section = element('details', 'fa-disclosure');
  section.open = open;
  const summary = element('summary', 'fa-disclosure-summary');
  summary.append(
    createIcon('chevron-right', { size: 16, className: 'fa-disclosure-arrow' }),
    createIcon(icon, { size: 16, className: 'fa-disclosure-icon' }),
    element('span', 'fa-disclosure-label', title)
  );
  if (count != null) summary.append(element('span', 'fa-disclosure-count', count));
  const content = element('div', 'fa-disclosure-content');
  section.append(summary, content);
  return { section, content };
}

function inspectorValue(value) {
  if (typeof value === 'boolean') return element('span', 'fa-value', label(value ? 'yes' : 'no'));
  const text = formatFlowValue(value);
  const trimmed = text.trim();
  if (text.length <= 110 && !text.includes('\n')) return element('code', 'fa-value', text);
  let formatted = text;
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try { formatted = JSON.stringify(JSON.parse(trimmed), null, 2); } catch { /* Salesforce formulas are also strings. */ }
  }
  const { section, content } = disclosure(label('showValue'), 'code', null, true);
  section.classList.add('fa-value-disclosure');
  content.append(element('pre', '', formatted));
  return section;
}

function indexed(model) {
  const items = model ? [...model.nodes, ...model.resources] : [];
  const names = new Map(items.map(item => [item.name, item]));
  const nodes = new Map((model?.nodes || []).map(node => [node.name, node]));
  const incoming = new Map();
  const usages = new Map();
  function add(map, key, value) {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(value);
  }
  function resolve(ref) {
    return names.get(ref) || names.get(ref.split(/[.\[]/, 1)[0]);
  }
  for (const node of nodes.values()) {
    for (const edge of node.edges) add(incoming, edge.target, { node, edge });
  }
  for (const item of items) {
    for (const reference of item.references) {
      const related = resolve(reference.target);
      if (related) add(usages, related.key, { item, reference });
    }
  }
  return {
    items: new Map(items.map(item => [item.key, item])),
    nodes, incoming, usages, resolve
  };
}

export function mountFlowReview(host, [left, right], { tr, view, onViewChange }) {
  const source = indexed(left);
  const target = indexed(right);
  const all = new Map([...source.items, ...target.items]);
  const nodeKeys = new Set([...left.nodes, ...(right?.nodes || [])].map(node => node.key));
  const changes = right ? compareFlows(left, right) : [];
  const changeByKey = new Map(changes.map(change => [change.key, change]));
  const before = analyzeFlow(left);
  const findings = right ? compareFindings(before, analyzeFlow(right)) : before.map(item => ({ before: item }));
  const savedPositions = right ? null : savedFlowPositions(left.nodes);
  let selected = '';
  let property = '';
  let activeTab = 'elements';
  let direction = savedPositions ? 'salesforce' : 'TB';
  let focus = false;
  let graph;
  let graphPending;
  let textPending;
  let editor;
  const textModels = [];
  let destroyed = false;

  const warnings = [...new Set([...left.partialCollections, ...(right?.partialCollections || [])])];
  if (warnings.length) host.append(element('p', 'fa-warning', `${tr('partialWarning')} ${warnings.join(', ')}`));

  const layout = element('div', 'fa-layout');
  const sidebar = element('aside', 'fa-sidebar');
  const main = element('section', 'fa-main');
  const inspector = element('aside', 'fa-details');
  let collapseAllButton;
  inspector.addEventListener('toggle', () => {
    if (collapseAllButton) collapseAllButton.hidden = !inspector.querySelector('details[open]');
  }, true);
  host.append(layout);
  layout.append(sidebar, main, inspector);

  const filters = element('div', 'fa-explorer-head');
  const input = element('input');
  input.id = 'faFilter';
  input.type = 'search';
  input.placeholder = tr('filter');
  input.setAttribute('aria-label', tr('filter'));
  input.addEventListener('input', renderList);
  const tabs = element('div', 'fa-explorer-tabs');
  const list = element('div', 'fa-list');
  const tabButtons = new Map();
  const counts = {
    elements: nodeKeys.size, resources: all.size - nodeKeys.size,
    changes: changes.length, findings: findings.length
  };
  for (const key of ['elements', 'resources', ...(right ? ['changes'] : []), 'findings']) {
    const tab = button('', () => {
      activeTab = key;
      renderList();
    });
    const icon = { elements: 'hierarchy-3', resources: 'database', changes: 'arrows-diff', findings: 'alert-triangle' }[key];
    tab.append(createIcon(icon, { size: 16 }), element('span', '', label(key)), element('span', 'fa-count', counts[key]));
    tabButtons.set(key, tab);
    tabs.append(tab);
  }
  filters.append(input, tabs);
  sidebar.append(filters, list);

  const visual = element('section', 'fa-visual');
  const textMount = element('div', 'fa-editor');
  const toolbar = element('div', 'fa-toolbar');
  const stage = element('div', 'fa-stage');
  const canvas = element('div', 'fa-graph');
  canvas.setAttribute('role', 'region');
  canvas.setAttribute('aria-label', label('diagram'));
  const zoomOut = button('−', () => graph?.zoom(1 / 1.25));
  zoomOut.title = tr('zoomOut');
  zoomOut.setAttribute('aria-label', tr('zoomOut'));
  const zoomIn = button('+', () => graph?.zoom(1.25));
  zoomIn.title = tr('zoomIn');
  zoomIn.setAttribute('aria-label', tr('zoomIn'));
  const arrange = withIcon(button(label('arrange'), () => graph?.order(direction)), 'refresh');
  const orientation = element('select', 'fa-orientation');
  orientation.setAttribute('aria-label', label('diagram'));
  for (const [value, key] of [
    ...(savedPositions ? [['salesforce', 'salesforce']] : []),
    ['TB', 'vertical'], ['LR', 'horizontal']
  ]) {
    const option = element('option', '', label(key));
    option.value = value;
    orientation.append(option);
  }
  orientation.value = direction;
  orientation.addEventListener('change', () => {
    direction = orientation.value;
    graph?.order(direction);
  });
  const isolate = button(label('focus'), () => {
    focus = !focus;
    isolate.setAttribute('aria-pressed', String(focus));
    graph?.focusBranch(focus);
  });
  toolbar.append(zoomOut, zoomIn, button(label('fit'), () => graph?.fit()));
  if (nodeKeys.has('start:$start')) toolbar.append(button(label('goToStart'), () => select('start:$start')));
  toolbar.append(orientation, arrange, withIcon(isolate, 'link'));
  stage.append(canvas);
  const overview = element('canvas', 'fa-overview');
  overview.width = 146;
  overview.height = 88;
  overview.title = label('overview');
  overview.setAttribute('aria-label', label('overview'));
  if (nodeKeys.size >= 20) stage.append(overview);
  visual.append(toolbar, stage);
  const legend = element('div', 'fa-legend');
  legend.append(element('span', 'fa-fault', label('fault')));
  if (right) {
    for (const kind of ['added', 'removed', 'modified']) legend.append(element('span', `fa-${kind}`, tr(kind)));
  }
  visual.append(legend);
  main.append(visual, textMount);

  function itemLabel(item) {
    return item.type === 'start' ? label('start') : item.label || item.name;
  }

  function select(key, { reveal = true, toText = false, path = '' } = {}) {
    selected = key;
    property = path;
    if (!nodeKeys.has(key) && focus) {
      focus = false;
      graph?.focusBranch(false);
    }
    isolate.disabled = !nodeKeys.has(key);
    isolate.setAttribute('aria-pressed', String(focus));
    graph?.select(key, reveal && view === 'visual');
    updateListSelection();
    renderInspector();
    if (toText) onViewChange('text');
    else if (view === 'text') revealText();
  }

  function updateListSelection() {
    for (const row of list.querySelectorAll('[data-fa-key]')) {
      row.setAttribute('aria-pressed', String(row.dataset.faKey === selected));
    }
  }

  function itemButton(item, detail = '') {
    const row = button('', () => select(item.key), 'fa-list-item');
    row.dataset.faKey = item.key;
    row.append(withIcon(element('strong', 'fa-item-title', itemLabel(item)), flowTypeIcon(item.type)));
    const change = changeByKey.get(item.key);
    const notes = [
      itemLabel(item) === item.name || item.type === 'start' ? '' : item.name,
      detail, change ? tr(change.kind) : '', item.partial ? tr('partial') : ''
    ].filter(Boolean);
    if (notes.length) row.append(element('small', change ? `fa-${change.kind}` : '', notes.join(' · ')));
    return row;
  }

  function renderList() {
    const query = input.value.trim().toLocaleLowerCase();
    const matches = (...parts) => parts.join(' ').toLocaleLowerCase().includes(query);
    for (const [key, tab] of tabButtons) tab.setAttribute('aria-pressed', String(key === activeTab));
    list.replaceChildren();
    list.scrollTop = 0;
    if (activeTab === 'elements' || activeTab === 'resources') {
      const byType = new Map();
      for (const item of all.values()) {
        if (nodeKeys.has(item.key) !== (activeTab === 'elements')) continue;
        if (!matches(itemLabel(item), item.name, item.type, label(item.type))) continue;
        if (!byType.has(item.type)) byType.set(item.type, []);
        byType.get(item.type).push(item);
      }
      const groups = [...byType].sort(([a], [b]) => {
        if (a === 'start') return -1;
        if (b === 'start') return 1;
        return label(a).localeCompare(label(b));
      });
      for (const [type, items] of groups) {
        const group = element('details', 'fa-group');
        group.open = !!query || groups.length < 3 || type === 'start';
        group.append(element('summary', '', `${label(type)} · ${items.length}`));
        items.sort((a, b) => itemLabel(a).localeCompare(itemLabel(b)));
        for (const item of items) group.append(itemButton(item));
        list.append(group);
      }
    } else if (activeTab === 'changes') {
      for (const change of changes) {
        const item = all.get(change.key);
        if (!matches(itemLabel(item), item.name, tr(change.kind), change.properties.map(entry => entry.path))) continue;
        list.append(itemButton(item, change.routeChanged ? tr('route') : label(item.type)));
      }
    } else {
      for (const entry of findings) {
        const finding = entry.after || entry.before;
        const item = all.get(finding.element);
        const summary = [entry.status ? tr(entry.status) : '', tr(finding.rule)].filter(Boolean).join(' · ');
        const evidence = Object.values(finding.evidence).join(' → ');
        if (!matches(summary, itemLabel(item), item.name, evidence)) continue;
        const row = button('', () => select(item.key), 'fa-list-item');
        row.dataset.faKey = item.key;
        row.append(element('strong', '', summary), element('small', '', `${itemLabel(item)} · ${evidence}`));
        list.append(row);
      }
    }
    if (!list.childElementCount) {
      const empty = { changes: 'noChanges', findings: 'noFindings' }[activeTab];
      list.append(element('p', 'fa-muted', tr(!query && empty ? empty : 'noResults')));
    }
    updateListSelection();
  }

  function linkedItem(text, key) {
    return key
      ? button(text, () => select(key), 'fa-link')
      : element('span', '', text);
  }

  function inspectorSide(side, sideLabel) {
    const item = side.items.get(selected);
    const panel = element('section', 'fa-inspector-side');
    if (right) panel.append(element('h4', '', sideLabel));
    if (!item) {
      panel.append(element('p', 'fa-muted', '—'));
      return panel;
    }
    function renderFields(parent, fields) {
      if (!fields?.length) return;
      const facts = element('dl', 'fa-facts');
      for (const [key, value] of fields) {
        const field = element('dd');
        const translatedKey = key === 'recordCount'
          ? { first: 'countFirst', all: 'countAll', limited: 'countLimited' }[value]
          : key === 'iteration' ? { Asc: 'iterationAsc', Desc: 'iterationDesc' }[value] : null;
        field.append(translatedKey ? element('span', 'fa-value', label(translatedKey)) : inspectorValue(value));
        facts.append(element('dt', '', label(key)), field);
      }
      parent.append(facts);
    }
    function renderRows(parent, group) {
      if (group.logic) {
        const logic = element('div', 'fa-logic');
        const normalized = String(group.logic).toLowerCase();
        const requirement = { and: 'logicAnd', or: 'logicOr' }[normalized];
        logic.append(element('span', '', label('logic')), element('span', 'fa-value', requirement ? label(requirement) : group.logic));
        parent.append(logic);
      }
      if (!group.rows.length) return;
      const rows = element('ol', 'fa-logic-lines');
      for (const [index, condition] of group.rows.entries()) {
        const row = element('li', 'fa-field-row');
        const name = element('div', 'fa-field-name');
        name.append(
          element('span', 'fa-row-index', index + 1),
          element('span', 'fa-field-caption', label(group.nameKey || 'resource')),
          element('strong', '', condition.name || '—')
        );
        const value = element('div', 'fa-field-value');
        if (condition.operator) {
          const operator = element('span', 'fa-operator', label(condition.operator));
          operator.title = condition.operator;
          value.append(operator);
        }
        value.append(element('span', 'fa-field-caption', label('value')));
        value.append(inspectorValue(condition.value));
        row.append(name, value);
        rows.append(row);
      }
      parent.append(rows);
    }
    const detail = describeFlowItem(item);
    const sectionIcons = {
      identity: 'info-circle', conditions: 'list-tree', entryConditions: 'list-tree',
      filters: 'database-search', entryFormula: 'code', sort: 'table-options',
      recordStorage: 'database', assignmentValues: 'pencil', fieldValues: 'pencil',
      inputs: 'download', outputs: 'file-export', storedFieldMappings: 'file-export'
    };
    for (const group of detail.sections) {
      const { section, content } = disclosure(label(group.key), sectionIcons[group.key] || 'settings', group.rows?.length ?? group.fields.length, true);
      if (group.fields) renderFields(content, group.fields);
      else renderRows(content, group);
      panel.append(section);
    }
    if (detail.expression) {
      const { section, content } = disclosure(label('expression'), 'code', null, true);
      content.append(element('pre', '', detail.expression));
      panel.append(section);
    }
    if (detail.outcomes.length) {
      const { section, content } = disclosure(label('outcomes'), 'hierarchy-3', detail.outcomes.length, true);
      for (const [index, outcome] of detail.outcomes.entries()) {
        const title = outcome.fallback
          ? (outcome.title || label('otherwise'))
          : `${index + 1}. ${outcome.title || '—'}`;
        const branch = disclosure(title, outcome.fallback ? 'circle-check' : 'hierarchy-3', outcome.rows.length || null, true);
        branch.section.classList.add('fa-outcome');
        renderFields(branch.content, outcome.fields);
        if (outcome.target) branch.content.append(linkedItem(`→ ${outcome.target}`, side.nodes.get(outcome.target)?.key));
        else branch.content.append(element('small', 'fa-muted', label('endPath')));
        renderRows(branch.content, outcome);
        content.append(branch.section);
      }
      panel.append(section);
    }
    const outgoing = item.edges || [];
    const incoming = nodeKeys.has(item.key) ? side.incoming.get(item.name) || [] : [];
    const usages = side.usages.get(item.key) || [];
    for (const [key, icon, rows] of [
      ['incoming', 'download', incoming.map(({ node, edge }) => [itemLabel(node), routeLabel(node, edge), node.key])],
      ['outgoing', 'file-export', outgoing.map(edge => [edge.target, routeLabel(item, edge), side.nodes.get(edge.target)?.key])],
      ['references', 'link', item.references.map(ref => [ref.target, ref.path, side.resolve(ref.target)?.key])],
      ['usedBy', 'components', usages.map(({ item: owner, reference }) => [itemLabel(owner), reference.path, owner.key])]
    ]) {
      if (!rows.length) continue;
      const { section, content } = disclosure(label(key), icon, rows.length);
      const links = element('ul', 'fa-references');
      for (const [text, subtitle, id] of rows) {
        const row = element('li');
        row.append(linkedItem(text, id), element('small', 'fa-muted', subtitle));
        links.append(row);
      }
      content.append(links);
      panel.append(section);
    }
    const raw = disclosure(label('raw'), 'file-code');
    raw.section.addEventListener('toggle', () => {
      if (raw.section.open && !raw.content.firstChild) {
        raw.content.append(element('pre', '', JSON.stringify(item.value, null, 2)));
      }
    });
    panel.append(raw.section);
    return panel;
  }

  function renderInspector() {
    collapseAllButton = null;
    inspector.replaceChildren();
    inspector.append(element('h3', '', tr('details')));
    const item = all.get(selected);
    if (!item) {
      inspector.append(element('p', 'fa-muted', label('selectElement')));
      return;
    }
    inspector.append(
      withIcon(element('h4', 'fa-selected-title fa-item-title', itemLabel(item)), flowTypeIcon(item.type)),
      element('p', 'fa-muted', `${label(item.type)} · ${item.name}${item.partial ? ` · ${tr('partial')}` : ''}`)
    );
    const actions = element('div', 'fa-inspector-actions');
    if (view === 'visual') actions.append(withIcon(button(tr('json'), () => select(selected, { toText: true })), 'code'));
    actions.append(withIcon(button(label('clear'), () => select('')), 'x'));
    collapseAllButton = withIcon(button(label('collapseAll'), () => {
      inspector.querySelector('details[open] > summary')?.focus();
      inspector.querySelectorAll('details[open]').forEach(section => { section.open = false; });
    }), 'list-tree');
    collapseAllButton.hidden = true;
    actions.append(collapseAllButton);
    inspector.append(actions);
    const change = changeByKey.get(selected);
    if (change?.properties.length) {
      const properties = disclosure(label('changes'), 'arrows-diff', change.properties.length, true);
      for (const entry of change.properties) {
        const row = button('', () => select(selected, { path: entry.path, toText: true }), 'fa-list-item fa-property');
        row.append(element('strong', '', entry.path));
        for (const [value, key, kind] of [
          [entry.before, 'source', 'removed'], [entry.after, 'target', 'added']
        ]) {
          const preview = element('span', `fa-property-preview fa-${kind}`);
          preview.append(element('small', '', tr(key)), element('code', '', JSON.stringify(value) ?? '—'));
          row.append(preview);
        }
        properties.content.append(row);
      }
      inspector.append(properties.section);
    }
    inspector.append(inspectorSide(source, tr('source')));
    if (right) inspector.append(inspectorSide(target, tr('target')));
    collapseAllButton.hidden = !inspector.querySelector('details[open]');
    inspector.scrollTop = 0;
  }

  function revealText() {
    if (!editor || !selected) return;
    const editors = right ? [[editor.getModifiedEditor(), right], [editor.getOriginalEditor(), left]] : [[editor, left]];
    for (const [codeEditor, model] of editors) {
      const path = flowItemPath(model.metadata, selected, property);
      const textModel = codeEditor.getModel();
      const offset = path ? findJsonPathOffset(textModel.getValue(), path) : -1;
      if (offset >= 0) {
        const position = textModel.getPositionAt(offset);
        codeEditor.setPosition(position);
        codeEditor.revealPositionInCenter(position);
        return;
      }
    }
  }

  async function ensureText() {
    try {
      const monaco = await loadMonaco();
      if (destroyed) return;
      const options = { readOnly: true, automaticLayout: true, minimap: { enabled: false }, theme: resolveMonacoThemeId(), scrollBeyondLastLine: false };
      const createModel = model => monaco.editor.createModel(JSON.stringify(model.metadata, null, 2), 'json');
      textModels.push(createModel(left));
      if (right) {
        textModels.push(createModel(right));
        editor = monaco.editor.createDiffEditor(textMount, { ...options, renderSideBySide: true, originalEditable: false });
        editor.setModel({ original: textModels[0], modified: textModels[1] });
      } else {
        editor = monaco.editor.create(textMount, { ...options, model: textModels[0] });
      }
      if (view === 'text') revealText();
    } catch {
      if (!destroyed) textMount.textContent = tr('REQUEST_FAILED');
    }
  }

  async function ensureGraph() {
    if (!nodeKeys.size) {
      canvas.replaceChildren(element('p', 'fa-graph-message', label('noNodes')));
      toolbar.hidden = true;
      legend.hidden = true;
      return;
    }
    try {
      const [{ createFlowGraph }] = await Promise.all([import('./graph.js'), ensureWorkbenchIconSprite()]);
      if (destroyed) return;
      if (view !== 'visual') {
        graphPending = null;
        return;
      }
      graph = createFlowGraph(canvas, {
        left, right, changes: changeByKey, routeLabel, savedPositions,
        overview: overview.isConnected ? overview : null,
        labelFor: (node, change) => ({
          label: itemLabel(node).slice(0, 68), type: label(node.type), status: change ? tr(change.kind) : ''
        }),
        onSelect: key => select(key, { reveal: false })
      });
      graph.order(direction);
      graph.select(selected, !!selected);
    } catch {
      graph?.destroy();
      graph = null;
      toolbar.hidden = true;
      canvas.replaceChildren(element('p', 'fa-graph-message', label('graphError')));
    }
  }

  function show(next) {
    view = next;
    visual.hidden = view !== 'visual';
    textMount.hidden = view !== 'text';
    if (view === 'visual') {
      if (graph) graph.resize();
      else graphPending ||= ensureGraph();
    } else if (editor) {
      editor.layout();
      revealText();
    } else {
      textPending ||= ensureText();
    }
    renderInspector();
  }

  renderList();
  select('');
  show(view);
  return {
    show,
    summarize() {
      const tally = (entries, key) => {
        const counts = {};
        for (const entry of entries) {
          const value = key(entry);
          counts[value] = (counts[value] || 0) + 1;
        }
        return counts;
      };
      const summary = model => ({
        elements: model.nodes.length,
        resources: model.resources.length,
        elementTypes: tally(model.nodes, node => knownFlowType(node.type)),
        routes: model.nodes.reduce((sum, node) => sum + node.edges.length, 0)
      });
      const currentItem = all.get(selected);
      return {
        source: summary(left),
        ...(right ? { target: summary(right), changes: tally(changes, change => change.kind) } : {}),
        findings: tally(findings, entry => (entry.after || entry.before).rule),
        ...(right ? { findingStatus: tally(findings, entry => entry.status) } : {}),
        ...(currentItem ? { selection: {
          category: nodeKeys.has(selected) ? 'element' : 'resource',
          type: knownFlowType(currentItem.type),
          outgoingRoutes: currentItem.edges?.length || 0,
          directReferences: currentItem.references.length,
          findings: tally(findings.filter(entry => (entry.after || entry.before).element === selected), entry => (entry.after || entry.before).rule),
          change: changeByKey.get(selected)?.kind || null
        } } : {})
      };
    },
    destroy() {
      destroyed = true;
      graph?.destroy();
      editor?.dispose();
      textModels.forEach(model => model.dispose());
    }
  };
}
