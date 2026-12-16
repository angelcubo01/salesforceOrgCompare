import { t } from '../../shared/i18n.js';

export function reviewLabel(key) {
  const lookup = `external.flowReview.${key}`;
  const value = t(lookup);
  return value === lookup ? key : value;
}

export const flowTypeIcon = type => ({
  start: 'player-play', decisions: 'hierarchy-3', loops: 'refresh', assignments: 'pencil',
  actionCalls: 'activity', apexPluginCalls: 'code', subflows: 'components', screens: 'table-options',
  recordLookups: 'database-search', dataLookups: 'database-search', recordCreates: 'database',
  recordUpdates: 'database-cog', recordDeletes: 'trash', recordRollbacks: 'history',
  waits: 'timeline-event', customErrors: 'alert-triangle', ends: 'circle-check',
  variables: 'brackets-contain', constants: 'lock', formulas: 'code',
  textTemplates: 'file-code', choices: 'list-tree', dynamicChoiceSets: 'list-tree'
}[type] || 'schema');

export function routeLabel(node, edge) {
  const field = edge.path.split('.').at(-1);
  const key = {
    faultConnector: 'fault', defaultConnector: 'otherwise', nextValueConnector: 'nextValue',
    noMoreValuesConnector: 'noMoreValues', connector: 'next', startElementReference: 'next'
  }[field];
  if (edge.label && edge.label !== node.label && edge.label !== node.name) return edge.label;
  return key ? reviewLabel(key) : edge.path;
}
