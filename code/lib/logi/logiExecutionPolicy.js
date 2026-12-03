/** A generated suggestion or a negated instruction must never authorize execution. */
export function isLogiExecutionRequested(message) {
  if (!message || message.surfaceActionId || message.quickActionId || message.inputKind === 'contextual_action') return false;
  const text = String(message.displayText || message.content || '').toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/\b(?:como|how to|how do i|how can i)\s+(?:se\s+)?(?:ejecutar|lanzar|correr|run|execute|launch)\b/.test(text)) return false;
  if (/\b(?:no|nunca|never|don't|do not)\s+(?:(?:lo|los|las|me)\s+)?(?:ejecut\w*|lanc\w*|corr\w*|run|execute|launch)\b/.test(text)) return false;
  return /\b(?:ejecuta(?:r|lo)?|lanza(?:r|lo)?|corre(?:r|lo)?|run|execute|launch)\b/.test(text);
}

export function logiExecutionGrantKey(ctx, sessionKey) {
  const surfaceId = ctx?.surface?.id;
  const orgId = String(ctx?.payload?.orgId || '').trim();
  if (!sessionKey || !orgId || !['logi.anonymous-apex', 'logi.apex-tests'].includes(surfaceId)) return '';
  return JSON.stringify([sessionKey, orgId, surfaceId]);
}

/** These classifications are deliberately independent of the model's arguments. */
export function logiExecutionRisk(surfaceId) {
  if (surfaceId === 'logi.apex-tests') return 'warning';
  if (surfaceId === 'logi.anonymous-apex') return 'red';
  return '';
}

export function logiRiskGrantKey(ctx, sessionKey, risk) {
  const base = logiExecutionGrantKey(ctx, sessionKey);
  if (!base || !['warning', 'red'].includes(risk)) return '';
  return JSON.stringify([base, risk]);
}

export function isLogiComparisonRequested(message) {
  if (!message || message.surfaceActionId || message.quickActionId || message.inputKind === 'contextual_action') return false;
  const text = String(message.displayText || message.content || '').toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/\b(?:no|nunca|never|don't|do not)\b.{0,30}\b(?:compar\w*|ejecut\w*|lanc\w*|compare|run)\b/.test(text)) return false;
  return /\b(?:compara|compare|comparad|comparemos)\b/.test(text) ||
    (/\b(?:ejecuta|lanza|inicia|run|start)\b/.test(text) && /\b(?:comparacion|comparison)\b/.test(text));
}
