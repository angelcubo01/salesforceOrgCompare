/** A generated suggestion or a negated instruction must never authorize execution. */
const EXECUTE_VERBS = String.raw`ejecuta(?:r|lo|la|los|las)?|ejecute(?:s|lo|la)?|lanza(?:r|lo|la|los|las)?|lance(?:s|lo|la)?|corre(?:r|lo|la|los|las)?|pasar?(?=\s+(?:(?:los|las|todos|todas)\s+)*(?:tests?|pruebas?))|run|execute|launch`;
function directRequest(verbs) {
  return new RegExp(
    `(?:^|[.!?;,]\\s*|\\b(?:y|e|and|then|despues|luego)(?:\\s+(?:then|despues|luego))?\\s+)` +
    `\\s*[¿¡]?\\s*(?:(?:logi|por favor|please|(?:me )?puedes|(?:me )?podrias|quiero que|necesito que|can you|could you|would you|i want you to)(?:\\s*,\\s*|\\s+))*(?:${verbs})\\b`
  );
}
const EXECUTE_DIRECT = directRequest(EXECUTE_VERBS);
const RESULT_REQUEST = /(?:^|\s+)(?:and|e|y)\s+(?:show|explain|interpret|tell me|report|muestra|dime|indica(?:me)?|interpreta|revisa)\b/;

export function isLogiExecutionRequested(message) {
  if (!message || message.surfaceActionId || message.quickActionId || message.inputKind === 'contextual_action') return false;
  const text = logiActionText(message);
  const execution = /\b(?:ejecut\w*|lanc\w*|lanz\w*|corr\w*|pas(?:a|ar|alos|alas)|run|execute|launch)\b/;
  const qualification = /\b(?:como|how to|how do i|how can i|no|nunca|never|don.t|do not|without|sin|avoid|evita|si|if|unless|cuando|when)\b[^.!?\n]{0,65}/g;
  if ([...text.matchAll(qualification)].some((match) => execution.test(match[0]))) return false;
  return EXECUTE_DIRECT.test(text);
}

/** Resolve the requested test scope from the human message before any launch. */
export function readLogiApexTestRequest(message) {
  if (message?.role !== 'user' || !isLogiExecutionRequested(message)) return null;
  const text = String(message.displayText || message.content || '').replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([a-zA-Z_][\w.]*)`/g, '$1')
    .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(RESULT_REQUEST)[0].trim();
  const named = /\b(?:run|execute|launch|ejecuta(?:r)?|lanza(?:r)?|corre(?:r)?)\s+([a-z_]\w*(?:test(?:s|case)?|_test)(?:\.[a-z_]\w*)?)\s*[.!?]*$/.exec(text);
  if (named) return { kind: 'named', names: [named[1]] };
  const noun = /(?<![.\w])(?:apex\s+)?(?:unit\s+)?(?:tests?|pruebas?)(?:\s+(?:de\s+)?apex)?(?!\w|\.\w)/;
  const test = noun.exec(text);
  if (!test) return null;
  const before = text.slice(0, test.index);
  const after = text.slice(test.index + test[0].length).trim();
  if (/^(?:en|in|against)\s+(?:(?:the|la|el)\s+)?(?:produccion|production|sandbox|org(?:anizacion|anization)?|entorno|environment)\b/.test(after)) {
    return { kind: 'unclear' };
  }
  if (/\b(?:all|todos?|todas?)\s+(?:(?:the|los|las|local(?:es)?)\s+)*$/.test(before) &&
      /^(?:local(?:es)?\b)?\s*(?:[.!?,;]|$)/.test(after)) {
    return { kind: 'allLocal' };
  }
  const target = after
    .split(/[!?;]|\.\s/)[0]
    .replace(/^(?:de|del|en|para|for|in|of)\s+(?:the\s+|la\s+|las\s+)?(?:(?:test\s+)?class(?:es)?\s+|clases?\s+)?/, '')
    .replace(/[.,]+$/, '').trim();
  const prefixedClass = /\b([a-z_]\w*(?:test(?:s|case)?|_test))\s+$/.exec(before)?.[1];
  if (!target && prefixedClass) return { kind: 'named', names: [prefixedClass] };
  if (!target || /^(?:(?:que|currently|already|ahora)\s+)*(?:seleccionad\w*|selected)(?:\s+\w+){0,3}$/.test(target) ||
      /\b(?:seleccionad\w*|selected)\s*$/.test(before)) return { kind: 'selected' };
  const names = target.split(/\s*(?:,|\s+(?:y|and)\s+)\s*/);
  if (!names.length || !names.every((name) => /^[a-z_][\w]*(?:\.[a-z_][\w]*)?$/.test(name))) return { kind: 'unclear' };
  return { kind: 'named', names: [...new Set(names)] };
}

export function logiActionText(message) {
  return String(message?.displayText || message?.content || '')
    .replace(/```[\s\S]*?```|`[^`\n]*`/g, ' ')
    .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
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

const ACTION_VERBS = {
  rest: 'envia(?:r|la|lo)?|mande?|mandar|send|ejecuta(?:r|la)?|run|execute',
  read: 'carga(?:r|lo|la)?|actualiza(?:r|lo|la)?|consulta(?:r|lo|la)?|analiza(?:r|lo|la)?|busca(?:r|lo|la)?|revisa(?:r|lo|la)?|muestra(?:me)?|describe|refresh|load|fetch|analy[sz]e|check|describe|show|look up',
  deploy: 'despliega|desplegar|publica|deploy',
  validate: 'valida(?:r|lo|la)?|validate',
  apply: 'aplica(?:r|lo|la)?|guarda(?:r|lo|la)?|apply|save',
  import: 'importa(?:r|lo|la)?|import|carga(?:r|lo|la)?|ejecuta(?:r|la)?|lanza(?:r|la)?|run|execute',
  save: 'guarda(?:r|lo|la)?|save',
  delete: 'elimina(?:r|lo|la)?|borra(?:r|lo|la)?|delete',
  restore: 'restaura(?:r|lo|la)?|recupera(?:r|lo|la)?|undelete|restore',
  purge: 'purga(?:r|lo|la)?|purge|hard delete|elimina permanentemente|borra definitivamente',
  cancel: 'cancela(?:r|lo|la)?|deten|cancel|abort',
  trace: 'pon(?:er|me)?|crea(?:r|la)?|activa(?:r|la)?|configura(?:r|la)?|set(?: up)?|create|enable|add'
};

export function isLogiOperationRequested(message, operation) {
  if (!message || message.role !== 'user' || message.surfaceActionId || message.quickActionId || message.inputKind === 'contextual_action') return false;
  const text = logiActionText(message).split(RESULT_REQUEST)[0];
  if (operation.id === 'run_tests') return Boolean(readLogiApexTestRequest(message));
  if (operation.intent === 'execute' && readLogiApexTestRequest(message)) return false;
  if (/\b(?:como|how|sin|without|evita|avoid|never|nunca|no|don't|do not|unless|if|si|cuando|when)\b/.test(text)) return false;
  if (/\b(?:explica(?:me)?|explain|what is|que es|que pasa|what happens|deberia|should i)\b[^.!?\n]{0,80}\b(?:run|execute|deploy|send|apply|delete|import|save|cancel|ejecut\w*|elimin\w*|borra\w*|aplic\w*|guard\w*|import\w*|despleg\w*|valid\w*|cancel\w*)\b/.test(text)) return false;
  if (operation.intent === 'execute') return isLogiExecutionRequested(message);
  if (operation.intent === 'compare') return isLogiComparisonRequested(message);
  if (operation.id === 'run_health_analysis') return isLogiExecutionRequested(message) || /\b(?:analiza|analyze|analisa|refresh|actualiza)\b/.test(text);
  const verbs = ACTION_VERBS[operation.intent];
  if (!verbs || !directRequest(verbs).test(text)) return false;
  if (operation.intent === 'rest') return /\b(?:rest|solicitud|peticion|request)\b/.test(text);
  if (operation.intent === 'apply') return /\b(?:permisos?|permissions?|access|accesos?|cambios|changes)\b/.test(text);
  if (operation.intent === 'delete' && /\b(?:purga|purge|hard delete|permanentemente|definitivamente|permanently)\b/.test(text)) return false;
  if (['delete', 'save', 'restore', 'purge'].includes(operation.intent)) return /\b(?:registro|record)\b/.test(text);
  if (operation.intent === 'cancel') return /\b(?:despliegue|deployment|deploy)\b/.test(text);
  if (operation.intent === 'trace') return /\b(?:trazas?|traces?|trace flag)\b/.test(text);
  return true;
}
