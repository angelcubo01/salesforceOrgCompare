const ALIASES = Object.freeze({
  'logi.apex-tests': ['apex tests', 'tests de apex', 'pruebas apex', 'pruebas de apex'],
  'logi.anonymous-apex': ['anonymous apex', 'apex anonimo'],
  'logi.debug-log': ['debug log', 'debug logs', 'logs de depuracion'],
  'logi.deploy-status': ['deploy status', 'estado del despliegue', 'despliegues'],
  'logi.org-limits': ['org limits', 'limites de la organizacion'],
  'logi.comparator': ['comparator', 'comparador'],
  'logi.query-explorer': ['query explorer', 'explorador de consultas']
});

const normalize = (value) => String(value || '').toLocaleLowerCase().normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Require a human navigation instruction naming the destination, not a model suggestion. */
export function isLogiNavigationRequested(message, surfaceId, toolId, labels) {
  if (!message || message.surfaceActionId || message.quickActionId || message.inputKind === 'contextual_action') return false;
  const text = normalize(message.displayText || message.content);
  if (/\b(?:no|nunca|never|dont|don t|do not)\b(?:\s+\w+){0,4}\s+(?:abras|abra|abran|vayas|open|navigate|go)\b/.test(text)) return false;
  if (!/\b(?:abre|abrir|abreme|ir a|ve a|vamos a|open|navigate to|go to)\b/.test(text)) return false;
  return namesLogiSurface(message, surfaceId, toolId, labels);
}

export function namesLogiSurface(message, surfaceId, toolId, labels = []) {
  const text = normalize(message?.displayText || message?.content);
  const names = [String(surfaceId || '').replace(/^logi\./, ''), String(toolId || '').replace(/([a-z])([A-Z])/g, '$1 $2'), ...(ALIASES[surfaceId] || []), ...labels]
    .map(normalize).filter((name) => name.length >= 4);
  return names.some((name) => (` ${text} `).includes(` ${name} `));
}

const VIEW_TARGETS = {
  apex_class: /\b(?:clase|class|trigger|codigo apex|apex source)\b/,
  debug_log: /\b(?:log|registro de depuracion)\b/,
  apex_test_detail: /\b(?:prueba|test|tests)\b/,
  apex_test_log: /\b(?:prueba|test|tests)\b.*\blog\b|\blog\b.*\b(?:prueba|test|tests)\b/,
  deployment: /\b(?:despliegue|deployment)\b/,
  active_traces: /\b(?:trazas?|traces?)\b/,
  panel_tab: /\b(?:tab|pestana|summary|resumen|analysis|analisis|timeline|cronologia|text|texto)\b/
};

export function isLogiViewerRequested(message, kind, target = '') {
  if (message?.role !== 'user' || message.quickActionId || message.surfaceActionId || message.inputKind === 'contextual_action') return false;
  const text = normalize(message.displayText || message.content);
  if (/\b(?:como|how|no|never|nunca|sin|without)\b/.test(text)) return false;
  if (!/\b(?:abre|abrir|abreme|muestra|muestrame|ver|open|show|view|focus|ve|go|cambia|switch)\b/.test(text)) return false;
  if (!VIEW_TARGETS[kind]?.test(text)) return false;
  if (!target) return kind !== 'apex_class' && kind !== 'panel_tab';
  if (kind === 'debug_log' && target === 'latest') return /\b(?:ultimo|reciente|latest|last|most recent)\b/.test(text);
  const needle = normalize(target);
  return needle && (` ${text} `).includes(` ${needle} `);
}

export function inferLogiViewRequest(message) {
  const raw = String(message?.displayText || message?.content || '');
  const className = raw.match(/\b(?:clase|class)\s+`?([A-Za-z_][A-Za-z0-9_]*)/i)?.[1];
  if (className && isLogiViewerRequested(message, 'apex_class', className)) return { kind: 'apex_class', target: className };
  const log = raw.match(/\b07L[a-zA-Z0-9]{12,15}\b/i)?.[0];
  if (log && isLogiViewerRequested(message, 'debug_log', log)) return { kind: 'debug_log', target: log };
  if (isLogiViewerRequested(message, 'debug_log', 'latest') && !isLogiViewerRequested(message, 'apex_test_log')) return { kind: 'debug_log', target: 'latest' };
  const tab = raw.match(/\b(?:tab|pestaña)\s+(?:de\s+|del\s+)?["“`]?([\p{L}\p{N}_.-]+)["”`]?/iu)?.[1];
  if (tab && isLogiViewerRequested(message, 'panel_tab', tab)) return { kind: 'panel_tab', target: tab };
  if (isLogiViewerRequested(message, 'active_traces') && /\b(?:activas|activas?|active)\b/i.test(raw)) return { kind: 'active_traces' };
  return null;
}
