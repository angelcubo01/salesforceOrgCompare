import { state } from '../../core/state.js';
import { getFlowAnalyzerLogiContext, getFlowAnalyzerLogiScope } from '../flowAnalyzerPanel.js';

export const flowAnalyzerSurface = Object.freeze({
  id: 'logi.flow-analyzer',
  toolId: 'FlowAnalyzer',
  panelId: 'flowAnalyzerPanel',
  dataClass: 'metadata',
  actionIds: ['review_flow'],
  getMount: () => null,
  getOrgId: () => state.leftOrgId,
  getScopeOrgIds: getFlowAnalyzerLogiScope,
  getContext: getFlowAnalyzerLogiContext
});
