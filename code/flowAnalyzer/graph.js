import { cytoscape, dagre } from '../../vendor/flow-graph/flow-graph.mjs';
import { flowTypeIcon } from './labels.js';

const NODE_WIDTH = 192;
const NODE_HEIGHT = 64;
const iconCache = new Map();

function iconUrl(type) {
  const icon = flowTypeIcon(type);
  if (iconCache.has(icon)) return iconCache.get(icon);
  const symbol = document.getElementById(`icon-${icon}`);
  if (!symbol) return 'none';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#159adb" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${symbol.innerHTML}</svg>`;
  const url = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  iconCache.set(icon, url);
  return url;
}

function graphElements(left, right, changes, labelFor, routeLabel) {
  const nodes = new Map([...left.nodes, ...(right?.nodes || [])].map(node => [node.key, node]));
  const routes = new Map();
  for (const [model, side] of right ? [[left, 'removed'], [right, 'added']] : [[left, 'present']]) {
    const names = new Map(model.nodes.map(node => [node.name, node.key]));
    for (const node of model.nodes) {
      for (const edge of node.edges) {
        const target = names.get(edge.target);
        if (!target) continue;
        const key = JSON.stringify([node.key, target, edge.path]);
        const status = routes.has(key) ? 'present' : side;
        const fault = edge.path.endsWith('faultConnector');
        const label = routeLabel(node, edge);
        routes.set(key, { source: node.key, target, label, status, fault });
      }
    }
  }
  return [
    ...Array.from(nodes.values(), node => {
      const { label, type, status } = labelFor(node, changes.get(node.key));
      const kind = changes.get(node.key)?.kind;
      return {
        data: { id: node.key, icon: iconUrl(node.type), label: `${label}\n${type}${status ? ` · ${status}` : ''}` },
        classes: [node.type === 'start' ? 'entry' : '', node.type === 'decisions' ? 'decision' : '', node.type === 'loops' ? 'repeat' : '', kind || ''].join(' ')
      };
    }),
    ...Array.from(routes.values(), (route, index) => ({
      data: { ...route, id: `edge-${index}` },
      classes: [route.status, route.fault ? 'fault' : ''].join(' ')
    }))
  ];
}

function stylesheet(theme) {
  const light = theme === 'light';
  const palette = {
    added: light ? '#06714f' : '#53d9a1',
    removed: light ? '#b23146' : '#ff8391',
    modified: light ? '#936011' : '#ffcb75',
    fault: light ? '#984675' : '#df93c6'
  };
  return [
    { selector: 'node', style: {
      width: NODE_WIDTH, height: NODE_HEIGHT, shape: 'round-rectangle',
      'background-color': light ? '#f5f9ff' : '#17263a',
      'border-color': light ? '#9aafc9' : '#5d7493', 'border-width': 1.5,
      color: light ? '#182e49' : '#edf5ff', label: 'data(label)',
      'font-family': 'system-ui, sans-serif', 'font-size': 12, 'font-weight': 600,
      'text-wrap': 'wrap', 'text-max-width': NODE_WIDTH - 53, 'text-margin-x': 13,
      'text-valign': 'center', 'text-halign': 'center', 'min-zoomed-font-size': 6,
      'background-image': 'data(icon)', 'background-width': 20, 'background-height': 20,
      'background-position-x': 8, 'background-position-y': '50%'
    } },
    { selector: 'node.entry', style: { 'background-color': light ? '#dff3fa' : '#173c50', 'border-width': 2 } },
    { selector: 'node.decision', style: { 'background-color': light ? '#fff7e6' : '#372c23' } },
    { selector: 'node.repeat', style: { 'background-color': light ? '#f5efff' : '#292541' } },
    { selector: 'edge', style: {
      'curve-style': 'bezier', width: 1.6, opacity: .76,
      'line-color': light ? '#7086a1' : '#7890ae',
      'target-arrow-color': light ? '#7086a1' : '#7890ae', 'target-arrow-shape': 'triangle'
    } },
    { selector: 'edge.routed', style: {
      'curve-style': 'segments', 'segment-weights': 'data(weights)',
      'segment-distances': 'data(distances)', 'edge-distances': 'node-position'
    } },
    { selector: 'edge.feedback', style: {
      'curve-style': 'unbundled-bezier', 'control-point-weights': .5, 'control-point-distances': 64
    } },
    { selector: 'edge.feedback:loop', style: { 'curve-style': 'bezier' } },
    { selector: 'edge.fault', style: {
      'line-color': palette.fault, 'target-arrow-color': palette.fault, 'line-style': 'dashed'
    } },
    ...['added', 'removed', 'modified'].map(kind => ({
      selector: `node.${kind}`, style: { 'border-color': palette[kind], 'border-width': 3 }
    })),
    ...['added', 'removed'].map(kind => ({
      selector: `edge.${kind}`, style: {
        'line-color': palette[kind], 'target-arrow-color': palette[kind], 'line-style': 'dashed'
      }
    })),
    { selector: 'node:selected', style: { 'underlay-color': '#2d9bf0', 'underlay-padding': 6, 'underlay-opacity': .55 } },
    { selector: 'edge.related', style: { opacity: 1, width: 2.4, 'z-index': 10 } },
    { selector: 'edge.labeled', style: {
      label: 'data(label)', 'font-size': 11, 'min-zoomed-font-size': 7,
      color: light ? '#20304a' : '#e5f1ff', 'text-background-opacity': 1,
      'text-background-color': light ? '#f5f9ff' : '#17263a', 'text-background-padding': 3,
      'text-wrap': 'ellipsis', 'text-max-width': 145
    } },
    { selector: '.dimmed', style: { opacity: .19 } },
    { selector: '.outside-branch', style: { display: 'none' } }
  ];
}

function routeEdge(edge, points) {
  const bends = points.slice(1, -1);
  if (!bends.length || edge.isLoop()) return;
  const a = edge.source().position(), b = edge.target().position();
  const dx = b.x - a.x, dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (!length) return;
  edge.data({
    weights: bends.map(p => ((p.x - a.x) * dx + (p.y - a.y) * dy) / length ** 2).join(' '),
    distances: bends.map(p => ((p.y - a.y) * dx - (p.x - a.x) * dy) / length).join(' ')
  });
  edge.addClass('routed');
}

// Back edges still render, but they must not move the loop header past its body.
function feedbackEdges(cy) {
  const outgoing = new Map(cy.nodes().map(node => [node.id(), []]));
  cy.edges().forEach(edge => outgoing.get(edge.source().id()).push(edge));
  for (const edges of outgoing.values()) {
    const priority = edge => Number(edge.hasClass('fault')) + Number(edge.hasClass('removed'));
    edges.sort((a, b) => priority(a) - priority(b));
  }
  const visited = new Set();
  const ancestors = new Set();
  const feedback = new Set();
  const roots = cy.nodes('.entry').union(cy.nodes());
  for (const root of roots) {
    if (visited.has(root.id())) continue;
    const stack = [];
    function enter(id) {
      visited.add(id);
      ancestors.add(id);
      stack.push({ id, index: 0 });
    }
    enter(root.id());
    while (stack.length) {
      const current = stack.at(-1);
      const edge = outgoing.get(current.id)[current.index++];
      if (!edge) {
        ancestors.delete(current.id);
        stack.pop();
        continue;
      }
      const target = edge.target().id();
      if (ancestors.has(target)) feedback.add(edge.id());
      else if (!visited.has(target)) enter(target);
    }
  }
  return feedback;
}

function arrange(cy, direction) {
  const feedback = feedbackEdges(cy);
  const layout = new dagre.graphlib.Graph({ multigraph: true });
  layout.setGraph({ rankdir: direction, ranksep: 76, nodesep: 36, edgesep: 20, acyclicer: 'greedy' });
  layout.setDefaultEdgeLabel(() => ({}));
  cy.nodes().forEach(node => layout.setNode(node.id(), { width: NODE_WIDTH, height: NODE_HEIGHT }));
  cy.edges().forEach(edge => {
    if (feedback.has(edge.id())) return;
    const weight = edge.hasClass('fault') || edge.hasClass('removed') ? 1 : 4;
    layout.setEdge(edge.source().id(), edge.target().id(), { weight }, edge.id());
  });
  dagre.layout(layout);
  cy.batch(() => {
    cy.nodes().positions(node => {
      const { x, y } = layout.node(node.id());
      return { x, y };
    });
    cy.edges().removeClass('routed feedback').forEach(edge => {
      if (feedback.has(edge.id())) {
        edge.addClass('feedback');
        return;
      }
      const { points } = layout.edge(edge.source().id(), edge.target().id(), edge.id());
      routeEdge(edge, points);
    });
  });
}

export function createFlowGraph(container, { left, right, changes, labelFor, routeLabel, onSelect, savedPositions, overview }) {
  const root = document.documentElement;
  const cy = cytoscape({
    container, elements: graphElements(left, right, changes, labelFor, routeLabel),
    style: stylesheet(root.dataset.uiTheme), layout: { name: 'preset', fit: false },
    minZoom: .025, maxZoom: 2.5, selectionType: 'single', boxSelectionEnabled: false
  });
  const resize = new ResizeObserver(() => cy.resize());
  resize.observe(container);
  const theme = new MutationObserver(() => cy.style(stylesheet(root.dataset.uiTheme)));
  theme.observe(root, { attributes: true, attributeFilter: ['data-ui-theme'] });
  let selected = cy.collection();
  let branch = false;
  let overviewFrame = 0;
  let overviewTransform;

  function drawOverview() {
    overviewFrame = 0;
    if (!overview || !cy.nodes().length || overview.hidden) return;
    const ctx = overview.getContext('2d');
    const { width, height } = overview;
    const nodes = cy.nodes();
    const bounds = nodes.boundingBox({ includeLabels: false, includeEdges: false });
    const scale = Math.min((width - 14) / bounds.w, (height - 14) / bounds.h);
    const x = (width - bounds.w * scale) / 2 - bounds.x1 * scale;
    const y = (height - bounds.h * scale) / 2 - bounds.y1 * scale;
    const zoom = cy.zoom(), pan = cy.pan();
    overviewTransform = { x, y, scale };
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#7395b8';
    nodes.forEach(node => {
      const p = node.position();
      ctx.globalAlpha = node.hasClass('outside-branch') ? .2 : .8;
      ctx.fillRect(x + p.x * scale - 2, y + p.y * scale - 1, Math.max(3, NODE_WIDTH * scale), Math.max(2, NODE_HEIGHT * scale));
    });
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#269ee8';
    ctx.lineWidth = 2;
    ctx.strokeRect(x - pan.x * scale / zoom, y - pan.y * scale / zoom, cy.width() * scale / zoom, cy.height() * scale / zoom);
  }

  function refreshOverview() {
    if (overview && !overviewFrame) overviewFrame = requestAnimationFrame(drawOverview);
  }

  function useOverview(event) {
    if (!overviewTransform) return;
    const rect = overview.getBoundingClientRect();
    const { x, y, scale } = overviewTransform;
    const targetX = ((event.clientX - rect.x) * overview.width / rect.width - x) / scale;
    const targetY = ((event.clientY - rect.y) * overview.height / rect.height - y) / scale;
    cy.pan({ x: cy.width() / 2 - targetX * cy.zoom(), y: cy.height() / 2 - targetY * cy.zoom() });
  }
  overview?.addEventListener('pointerdown', useOverview);
  cy.on('viewport position resize', refreshOverview);

  function decorate() {
    const related = selected.closedNeighborhood().union(selected);
    const all = cy.elements();
    cy.batch(() => {
      all.removeClass('dimmed outside-branch related labeled');
      if (selected.empty()) return;
      all.difference(related).addClass(branch ? 'outside-branch' : 'dimmed');
      const edges = related.edges().addClass('related');
      if (edges.length <= 8) edges.addClass('labeled');
    });
  }

  function center(node) {
    if (node.empty()) return;
    cy.zoom(Math.max(.9, cy.zoom()));
    cy.center(node);
  }

  function fit() {
    const items = cy.elements(':visible');
    if (!items.nodes().length) return;
    cy.fit(items, 34);
    if (cy.zoom() > 1.15) {
      cy.zoom(1.15);
      cy.center(items);
    }
  }

  function order(direction) {
    if (cy.nodes().empty()) return;
    if (direction === 'salesforce' && savedPositions) {
      cy.batch(() => {
        cy.edges().removeClass('routed feedback');
        cy.nodes().positions(node => savedPositions.get(node.id()));
      });
    } else arrange(cy, direction);
    fit();
    if (cy.zoom() < .55 && !branch) {
      const start = cy.nodes('.entry');
      center(selected.length ? selected : start.length ? start.first() : cy.nodes().first());
    }
  }

  cy.on('tap', 'node', event => onSelect(event.target.id()));
  cy.on('tap', event => { if (event.target === cy) onSelect(''); });
  cy.on('drag', 'node', event => event.target.connectedEdges().removeClass('routed'));

  return {
    order, fit,
    zoom(factor) {
      cy.zoom({ level: cy.zoom() * factor, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
    },
    select(key, reveal = false) {
      selected = cy.getElementById(key).nodes();
      cy.nodes(':selected').difference(selected).unselect();
      selected.select();
      decorate();
      if (reveal) center(selected);
    },
    focusBranch(enabled) {
      branch = enabled;
      decorate();
      fit();
    },
    resize() { cy.resize(); },
    destroy() {
      cancelAnimationFrame(overviewFrame);
      overview?.removeEventListener('pointerdown', useOverview);
      resize.disconnect();
      theme.disconnect();
      cy.destroy();
    }
  };
}
