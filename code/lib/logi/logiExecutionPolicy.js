/** A generated suggestion or a negated instruction must never authorize execution. */
const EXECUTE_VERBS = String.raw`ejecuta(?:r|me|lo|la|los|las)?|ejecute(?:s|lo|la)?|lanza(?:r|me|lo|la|los|las)?|lance(?:s|lo|la)?|corre(?:r|me|lo|la|los|las)?|pasar?(?=\s+(?:(?:los|las|todos|todas)\s+)*(?:tests?|pruebas?))|run|execute|launch`;
function directRequest(verbs) {
  return new RegExp(
    `(?:^|[.!?;,]\\s*|\\b(?:y|e|and|then|despues|luego)(?:\\s+(?:then|despues|luego))?\\s+)` +
    `\\s*[¿¡]?\\s*(?:(?:logi|por favor|please|(?:me )?puedes|(?:me )?podrias|quiero que|necesito que|can you|could you|would you|i want you to)(?:\\s*,\\s*|\\s+))*(?:${verbs})\\b`
  );
}
const EXECUTE_DIRECT = directRequest(EXECUTE_VERBS);
const NAMED_APEX_TEST = new RegExp(String.raw`\b(?:${EXECUTE_VERBS})\s+(?:(?:el|la|the)\s+)?([a-z_]\w*test(?:s|case)?(?:\.[a-z_]\w*)?)\s*[.!?]*$`);
const TEST_ORG_QUALIFIER = /\b(?:en|in|against)\s+(?:(?:the|la|el)\s+)?(?:produccion|production|sandbox|org(?:anizacion|anization)?|entorno|environment)\b/;
const RESULT_REQUEST = /(?:^|\s+)(?:and|e|y)\s+(?:show|explain|interpret|tell me|report|muestra(?:me)?|dime|indica(?:me)?|interpreta|revisa|(?:explica(?:me)?|analiza|resume|resumeme|summari[sz]e|analy[sz]e)(?=\s+(?:(?:los?|las?|el|su|sus|the|any)\s+)?(?:resultados?|fallos?|errores?|salida|que fallo|results?|failures?|errors?|output)\b))\b/;
// Match the artifact only after an explicit request to execute. Typo tolerance
// is limited to the word "script", never the execution verb or a test name.
const DRAFT_EXECUTION = new RegExp(String.raw`\b(?:${EXECUTE_VERBS}|haz(?:me)?|crea(?:me)?|genera(?:me)?|prepara(?:me)?|escribe(?:me)?|write|create|generate)\s+(?:(?:un|una|an?)\s+)?(?:(?:anonymous )?apex\s+|soql\s+|sosl\s+)?(scrip(?:[a-z]{0,2}t)?|scrpit|scipt|codigo apex|apex code|apex|consulta|query)\b(?:\s+(?:apex|soql|sosl))?\s+(?:para|que|to|that|for)\s+\S`);

/** Load the prior Apex block before any execution of this follow-up. */
export function isLogiApexLoadAndRunRequested(message) {
  if (message?.role !== 'user') return false;
  const command = logiActionText(message).split(RESULT_REQUEST)[0].trim();
  return /^(?:(?:por favor|please)[,\s]+)?(?:cargalo\s+y\s+(?:lanzalo|ejecutalo)|load it and (?:run|execute) it)[.!?]*$/.test(command) &&
    isLogiExecutionRequested(message);
}

/** Identify execution requests that first need a local editor change. */
export function readLogiDraftExecution(message) {
  if (isLogiApexLoadAndRunRequested(message)) return 'run_apex';
  if (message?.role !== 'user' || !isLogiExecutionRequested(message)) return null;
  const artifact = DRAFT_EXECUTION.exec(logiActionText(message))?.[1];
  if (!artifact) return null;
  return artifact === 'consulta' || artifact === 'query' ? 'run_query' : 'run_apex';
}

/** Resolve a request for the current editor contents before considering the active panel. */
export function readLogiCurrentEditorOperation(message) {
  if (message?.role !== 'user' || !isLogiExecutionRequested(message)) return null;
  const command = logiActionText(message).split(RESULT_REQUEST)[0].trim();
  const target = /^[¿¡]?\s*(?:(?:logi|por favor|please|puedes|can you)[,\s]+)*(?:ejecuta(?:r)?|lanza(?:r)?|corre(?:r)?|run|execute)\s+(?:(?:el|la|the)\s+)?(.+?)\s*[.!?]*$/.exec(command)?.[1];
  if (/^(?:script actual (?:de|en) (?:anonymous apex|apex anonimo)|current anonymous apex script)$/.test(target)) return 'run_apex';
  if (/^(?:consulta (?:soql|sosl) actual|consulta actual (?:de|en) query explorer|current (?:soql|sosl) query)$/.test(target)) return 'run_query';
  return null;
}

export function isLogiExecutionRequested(message) {
  if (!message || message.surfaceActionId || message.quickActionId || message.inputKind === 'contextual_action') return false;
  // A standalone «no,» can introduce a correction. Negation inside the request still applies.
  const fullText = logiActionText(message);
  const text = fullText.split(RESULT_REQUEST)[0];
  if (/\b(?:no|never|don't|do not|sin|without)\s+(?:(?:lo|la|los|las)\s+)?(?:ejecut\w*|lan[cz]\w*|corr\w*|run\w*|execut\w*)\b/.test(fullText.slice(text.length))) return false;
  const corrected = text.replace(/^\s*no\s*,\s*/, '');
  const command = EXECUTE_DIRECT.exec(corrected);
  if (!command || (corrected !== text && command.index !== 0)) return false;
  const execution = /\b(?:ejecut\w*|lanc\w*|lanz\w*|corr\w*|pas(?:a|ar|alos|alas)|run|execute|launch)\b/;
  const qualification = /\b(?:como|how to|how do i|how can i|no|nunca|never|don.t|do not|without|sin|avoid|evita|si|if|unless|cuando|when)\b[^.!?\n]{0,65}/g;
  return ![...corrected.matchAll(qualification)].some((match) => execution.test(match[0]));
}

/** Resolve the requested test scope from the human message before any launch. */
export function readLogiApexTestRequest(message) {
  if (message?.role !== 'user' || !isLogiExecutionRequested(message) || readLogiDraftExecution(message)) return null;
  const text = String(message.displayText || message.content || '').replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([a-zA-Z_][\w.]*)`/g, '$1')
    .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(RESULT_REQUEST)[0].trim();
  const orgQualifier = TEST_ORG_QUALIFIER.exec(text);
  const named = NAMED_APEX_TEST.exec(text) || (orgQualifier && NAMED_APEX_TEST.exec(text.slice(0, orgQualifier.index)));
  if (named) return orgQualifier ? { kind: 'unclear' } : { kind: 'named', names: [named[1]] };
  const noun = /(?<![.\w])(?:apex\s+)?(?:unit\s+)?(?:tests?|pruebas?)(?:\s+unitari[ao]s?)?(?:\s+(?:de\s+)?apex)?(?!\w|\.\w)/;
  const test = noun.exec(text);
  if (!test) return null;
  const before = text.slice(0, test.index);
  const after = text.slice(test.index + test[0].length).trim();
  if (orgQualifier) return { kind: 'unclear' };
  if (/\b(?:all|todos?|todas?)\s+(?:(?:the|los|las|local(?:es)?)\s+)*$/.test(before) &&
      /^(?:local(?:es)?\b)?\s*(?:[.!?,;]|$)/.test(after)) {
    return { kind: 'allLocal' };
  }
  const target = after
    .split(/[!?;]|\.\s/)[0]
    .replace(/^(?:(?:de|del|en|para|for|in|of)\s+)?(?:the\s+|la\s+|las\s+)?(?:(?:test\s+)?class(?:es)?\s+|clases?\s+|methods?\s+|metodos?\s+)/, '')
    .replace(/^(?:de|del|en|para|for|in|of)\s+/, '')
    .replace(/[.,]+$/, '').trim();
  const prefixedClass = /\b([a-z_]\w*(?:test(?:s|case)?|_test))\s+$/.exec(before)?.[1];
  if (!target && prefixedClass) return { kind: 'named', names: [prefixedClass] };
  if (!target || /^(?:(?:que|currently|already|ahora)\s+)*(?:seleccionad[ao]s?|selected)$/.test(target)) {
    return { kind: 'selected' };
  }
  const names = target.split(/\s*(?:,|\s+(?:y|and)\s+)\s*/);
  if (!names.length || !names.every((name) => /^[a-z_][\w]*(?:\.[a-z_][\w]*)?$/.test(name))) return { kind: 'unclear' };
  return { kind: 'named', names: [...new Set(names)] };
}

/** Recover a test target supplied in response to a question about an earlier run request. */
export function readLogiApexTestConversation(messages) {
  const items = Array.isArray(messages) ? messages : [];
  const userIndex = items.findLastIndex((item) => item.role === 'user');
  if (userIndex < 0) return null;
  const user = items[userIndex];
  if (user.quickActionId || user.surfaceActionId || user.inputKind === 'contextual_action') return null;
  const direct = readLogiApexTestRequest(user);
  if (direct?.kind === 'named') return direct;
  const exact = (value) => {
    const text = String(value || '').trim().replace(/^`|`$/g, '');
    if (/^(?:no|cancelar|cancela|cancel|stop|ninguno|ninguna|none)$/i.test(text)) return '';
    return /^[a-z_][\w]*(?:\.[a-z_][\w]*)?$/i.test(text) ? text.toLowerCase() : '';
  };
  if (direct) {
    const clarification = items.slice(userIndex + 1).findLast((item) => item.role === 'tool' && item.name === 'ask_user_questions');
    try {
      const result = JSON.parse(clarification?.content || '{}');
      const answers = result.ok && result.answers?.filter((answer) => /\b(?:clase|class|m[eé]todo|method|test|prueba)\b/i.test(answer.question || ''));
      if (answers?.length === 1 && exact(answers[0].answer)) return { kind: 'named', names: [exact(answers[0].answer)] };
    } catch { /* malformed clarification is not an authorization */ }
    return direct;
  }
  const previous = items.slice(0, userIndex);
  const previousIndex = previous.findLastIndex((item) => item.role === 'user');
  const previousUser = previous[previousIndex];
  if (!previousUser || previousUser.orgScope !== user.orgScope || previousUser.orgId !== user.orgId) return null;
  const intervening = previous.slice(previousIndex + 1);
  const started = intervening.some((item) => {
    if (item.role !== 'tool' || !['request_current_execution', 'run_product_operation', 'logi_operation_receipt'].includes(item.name)) return false;
    try {
      const result = JSON.parse(item.content || '{}');
      return result.ok === true || Boolean(result.jobId) || ['completed', 'failed', 'queued'].includes(result.status);
    } catch { return false; }
  });
  if (started) return null;
  const followUp = logiActionText(user).trim();
  if (/^(?:hazlo(?: tu)?|hazla(?: tu)?|ejecutalo(?: tu)?|lanzalo(?: tu)?|run it|do it)(?:[.!?])*$/.test(followUp)) {
    const prior = readLogiApexTestConversation(previous);
    return prior?.kind === 'named' ? prior : null;
  }
  const answer = exact(user.displayText || user.content);
  if (!answer || !readLogiApexTestRequest(previousUser)) return null;
  const asked = intervening.some((item) => item.role === 'assistant' &&
    /\b(?:clase|class|m[eé]todo|method)\b/i.test(item.content || '') && /\b(?:test|prueba)\b/i.test(item.content || '') && /\?|indica|which|specify/i.test(item.content || ''));
  return asked ? { kind: 'named', names: [answer] } : null;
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
  read: '(?:re)?carga(?:r|lo|la)?|actualiza(?:r|lo|la)?|refresca(?:r|lo|la)?|consulta(?:r|lo|la)?|analiza(?:r|lo|la)?|busca(?:r|lo|la)?|revisa(?:r|lo|la)?|muestra(?:me)?|describe|refresh|load|fetch|analy[sz]e|check|show|look up',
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
  const editorOperation = readLogiDraftExecution(message) || readLogiCurrentEditorOperation(message);
  if (editorOperation) return operation.id === editorOperation;
  if (operation.intent === 'execute' && readLogiApexTestRequest(message)) return false;
  if (/\b(?:como|how|sin|without|evita|avoid|never|nunca|no|don't|do not|unless|if|si|cuando|when)\b/.test(text)) return false;
  if (/\b(?:explica(?:me)?|explain|what is|que es|que pasa|what happens|deberia|should i)\b[^.!?\n]{0,80}\b(?:run|execute|deploy|send|apply|delete|import|save|cancel|ejecut\w*|elimin\w*|borra\w*|aplic\w*|guard\w*|import\w*|despleg\w*|valid\w*|cancel\w*)\b/.test(text)) return false;
  if (operation.intent === 'execute') return isLogiExecutionRequested(message);
  if (operation.intent === 'compare' || operation.intent === 'read_or_compare') {
    if (isLogiComparisonRequested(message)) return true;
    if (operation.intent === 'compare') return false;
  }
  if (operation.id === 'run_health_analysis') return isLogiExecutionRequested(message) || /\b(?:analiza|analyze|analisa|refresh|actualiza)\b/.test(text);
  const verbs = ACTION_VERBS[operation.intent === 'read_or_compare' ? 'read' : operation.intent];
  if (!verbs || !directRequest(verbs).test(text)) return false;
  if (operation.intent === 'rest') return /\b(?:rest|solicitud|peticion|request)\b/.test(text);
  if (operation.intent === 'apply') return /\b(?:permisos?|permissions?|access|accesos?|cambios|changes)\b/.test(text);
  if (operation.intent === 'delete' && /\b(?:purga|purge|hard delete|permanentemente|definitivamente|permanently)\b/.test(text)) return false;
  if (['delete', 'save', 'restore', 'purge'].includes(operation.intent)) return /\b(?:registro|record)\b/.test(text);
  if (operation.intent === 'cancel') return /\b(?:despliegue|deployment|deploy)\b/.test(text);
  if (operation.intent === 'trace') return /\b(?:trazas?|traces?|trace flag)\b/.test(text);
  return true;
}
