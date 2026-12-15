import { describe, expect, it } from 'vitest';
import { analyzeFlow, buildFlowModel, compareFindings, compareFlows } from '../code/flowAnalyzer/model.js';

const flow = () => ({
  start: { connector: { targetReference: 'Loop' }, filters: [{ field: 'Status', value: { stringValue: 'Open' } }] },
  loops: [{ name: 'Loop', nextValueConnector: { targetReference: 'Update' }, noMoreValuesConnector: { targetReference: 'Done' } }],
  recordUpdates: [{ name: 'Update', connector: { targetReference: 'Loop' }, faultConnector: { targetReference: 'Done' } }],
  assignments: [{ name: 'Done' }]
});

describe('Flow Analyzer model', () => {
  it('finds a record operation inside a loop, and does not include the exit', () => {
    const metadata = flow();
    metadata.recordUpdates.push({ name: 'After', faultConnector: { targetReference: 'Done' } });
    metadata.assignments[0].connector = { targetReference: 'After' };
    const findings = analyzeFlow(buildFlowModel(metadata));
    expect(findings.filter(f => f.rule === 'recordInLoop').map(f => f.element)).toEqual(['recordUpdates:Update']);
    expect(findings.filter(f => f.rule === 'unreachable')).toEqual([]);
  });
  it('reports broken connections, unreachable elements and missing faults with evidence', () => {
    const metadata = flow();
    delete metadata.recordUpdates[0].faultConnector;
    metadata.assignments.push({ name: 'Orphan', connector: { targetReference: 'Gone' } });
    const findings = analyzeFlow(buildFlowModel(metadata));
    expect(findings).toEqual(expect.arrayContaining([
      expect.objectContaining({ rule: 'missingFault', element: 'recordUpdates:Update' }),
      expect.objectContaining({ rule: 'missingTarget', evidence: { path: 'connector', target: 'Gone' } }),
      expect.objectContaining({ rule: 'unreachable', element: 'assignments:Orphan' })
    ]));
  });
  it('compares start conditions and ordered decisions while ignoring canvas coordinates', () => {
    const a = flow();
    const b = structuredClone(a);
    b.start.filters[0].value.stringValue = 'Closed';
    b.loops[0].locationX = 25;
    b.decisions = [{ name: 'Decision', rules: [{ name: 'A' }, { name: 'B' }] }];
    a.decisions = [{ name: 'Decision', rules: [{ name: 'B' }, { name: 'A' }] }];
    const changes = compareFlows(buildFlowModel(a), buildFlowModel(b));
    expect(changes.map(c => c.key)).toEqual(['start:$start', 'decisions:Decision']);
    expect(changes[0].properties).toEqual([{ path: 'filters[0].value.stringValue', before: 'Open', after: 'Closed' }]);
  });
  it('compares findings across versions', () => {
    const a = flow();
    const b = structuredClone(a);
    b.loops[0].nextValueConnector.targetReference = 'Done';
    const result = compareFindings(analyzeFlow(buildFlowModel(a)), analyzeFlow(buildFlowModel(b)));
    expect(result).toEqual(expect.arrayContaining([expect.objectContaining({ status: 'resolved', before: expect.objectContaining({ rule: 'recordInLoop' }) })]));
  });
  it('does not claim reachability without a known entry point', () => {
    expect(analyzeFlow(buildFlowModel({ assignments: [{ name: 'A' }] })).filter(f => f.rule === 'unreachable')).toEqual([]);
  });
  it('keeps rollback and custom-error nodes, and surfaces other metadata as partial', () => {
    const metadata = {
      start: { connector: { targetReference: 'Rollback' } },
      recordRollbacks: [{ name: 'Rollback', connector: { targetReference: 'NewNode' } }],
      customErrors: [{ name: 'Error' }],
      newElements: [{ name: 'NewNode', connector: { targetReference: 'Error' } }],
      customProperties: [{ name: 'Progress' }],
      newResources: [{ name: 'Settings' }]
    };
    const result = buildFlowModel(metadata);
    expect(result.nodes.map(node => node.name)).toEqual(['$start', 'Rollback', 'Error', 'NewNode']);
    expect(result.resources.map(item => [item.name, item.partial])).toEqual([['Progress', false], ['Settings', true]]);
    expect(analyzeFlow(result).some(finding => finding.rule === 'missingTarget')).toBe(false);
  });
  it('handles legacy start references and keeps separate findings for nested loops', () => {
    const metadata = {
      startElementReference: 'Outer',
      loops: [
        { name:'Outer', nextValueConnector:{ targetReference:'Inner' }, noMoreValuesConnector:{ targetReference:'Done' } },
        { name:'Inner', nextValueConnector:{ targetReference:'Read' }, noMoreValuesConnector:{ targetReference:'Outer' } }
      ],
      recordLookups: [{ name:'Read', connector:{ targetReference:'Inner' }, faultConnector:{ targetReference:'Done' } }],
      assignments:[{ name:'Done' }]
    };
    const findings = analyzeFlow(buildFlowModel(metadata));
    expect(findings.filter(f => f.rule === 'unreachable')).toEqual([]);
    expect(new Set(findings.filter(f => f.rule === 'recordInLoop').map(f => f.key)).size).toBe(2);
  });
});
