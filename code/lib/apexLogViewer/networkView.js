import { renderCalloutView } from './calloutAnalysisView.js';
import { renderDebugView } from './apexDebugView.js';
import { renderCustomLogsView } from './customLogsView.js';
import { mountSegmentControl } from './analysisTableUtils.js';
import { panelSectionHeading, wirePanelHelpButtons } from './panelSectionHeading.js';

/**
 * @typedef {{
 *   getState: () => import('./customLogsView.js').CustomLogsState,
 *   load: (force?: boolean) => Promise<void>,
 *   recordUrl?: (id: string) => string,
 *   isTestRun?: boolean
 * }} NetworkCustomLogsOptions
 */

/**
 * @param {HTMLElement} mount
 * @param {object} parsed
 * @param {(line: number) => void} onJump
 * @param {(key: string) => string} t
 * @param {{ customLogs?: NetworkCustomLogsOptions | null }} [opts]
 */
export function renderNetworkView(mount, parsed, onJump, t, opts = {}) {
  if (!mount) return;
  mount.innerHTML = `
    ${panelSectionHeading('network', t('apexLogViewer.tab.network'), t)}
    <div class="apex-log-view-switcher apex-log-network-segments" id="apexLogNetworkSegments"></div>
    <div class="apex-log-view-content" id="apexLogNetworkContent"></div>`;

  const content = mount.querySelector('#apexLogNetworkContent');
  const segmentsEl = mount.querySelector('#apexLogNetworkSegments');
  if (!content || !segmentsEl) return;

  const sections = [
    { id: 'callouts', label: t('apexLogViewer.tab.callouts') },
    { id: 'debug', label: t('apexLogViewer.tab.debug') }
  ];
  const customLogs = opts.customLogs || null;
  if (customLogs) sections.push({ id: 'customLogs', label: t('apexLogViewer.tab.customLogs') });

  let active = (parsed?.callouts || []).length ? 'callouts' : 'debug';
  const renderSection = () => {
    if (!content) return;
    content.innerHTML = `<div class="apex-log-subview" id="apexLogNetworkSectionMount"></div>`;
    const sectionMount = content.querySelector('#apexLogNetworkSectionMount');
    if (!sectionMount) return;
    if (active === 'callouts') renderCalloutView(sectionMount, parsed, onJump, t);
    else if (active === 'customLogs' && customLogs) renderCustomLogsSection(sectionMount);
    else renderDebugView(sectionMount, parsed, onJump, t);
    wirePanelHelpButtons(sectionMount, t);
  };

  /** @param {HTMLElement} sectionMount */
  function renderCustomLogsSection(sectionMount) {
    const paint = () => {
      // Si el usuario cambió de segmento mientras cargaba, no pintamos encima.
      if (active !== 'customLogs' || !sectionMount.isConnected) return;
      renderCustomLogsView(sectionMount, customLogs.getState(), t, {
        recordUrl: customLogs.recordUrl,
        isTestRun: Boolean(customLogs.isTestRun),
        onJump,
        onRetry: () => {
          void customLogs.load(true).then(paint);
          paint();
        }
      });
    };
    paint();
    const status = customLogs.getState().status;
    if (status === 'idle') {
      void customLogs.load().then(paint);
      paint();
    }
  }

  mountSegmentControl(segmentsEl, active, sections, (id) => {
    active = id;
    segmentsEl.querySelectorAll('.apex-log-segment-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.mode === id);
    });
    renderSection();
  });
  renderSection();
  wirePanelHelpButtons(mount, t);
}
