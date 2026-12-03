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
export function isLogiNavigationRequested(message, surfaceId, toolId) {
  if (!message || message.surfaceActionId || message.quickActionId || message.inputKind === 'contextual_action') return false;
  const text = normalize(message.displayText || message.content);
  if (/\b(?:no|nunca|never|dont|don t|do not)\b(?:\s+\w+){0,4}\s+(?:abras|abra|abran|vayas|open|navigate|go)\b/.test(text)) return false;
  if (!/\b(?:abre|abrir|abreme|ir a|ve a|vamos a|open|navigate to|go to)\b/.test(text)) return false;
  const names = [String(surfaceId || '').replace(/^logi\./, ''), String(toolId || '').replace(/([a-z])([A-Z])/g, '$1 $2'), ...(ALIASES[surfaceId] || [])]
    .map(normalize).filter((name) => name.length >= 4);
  return names.some((name) => (` ${text} `).includes(` ${name} `));
}
