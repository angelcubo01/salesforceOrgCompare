/** Detect an explicit request to change or generate editor content. */
import { isLogiApexLoadAndRunRequested, readLogiDraftExecution } from './logiExecutionPolicy.js';

export function isLogiEditRequested(text) {
  if (readLogiDraftExecution({ role: 'user', content: text })) return true;
  const value = String(text || '').toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/\b(?:como|how to|how do i|how can i)\s+(?:(?:puedo|se|i)\s+)?(?:aplic\w*|peg\w*|edit\w*|modific\w*|gener\w*|cre\w*|escrib\w*|apply|paste|edit|modify|generate|create|write)\b/.test(value)) return false;
  if (/\b(?:no|never|don't|do not|sin)\s+(?:lo\s+|me\s+)?(?:apliqu\w*|peg\w*|insert\w*|edit\w*|modifi\w*|reempl\w*|cambi\w*|gener\w*|cre\w*|escrib\w*|apply|paste|insert|edit|modify|replace|change|generate|create|write)\b/.test(value)) return false;
  if (/\b(?:informe|reporte|documento|grafico|diagrama|imagen|report|document|chart|diagram|image|pdf|csv)\b/.test(value) && !/\b(?:editor|codigo|script|clase|archivo|componente|consulta|buffer|code|class|file|component|query)\b/.test(value)) return false;
  return /\b(?:aplica(?:r|lo)?|pega(?:r|lo)?|inserta(?:r|lo)?|edita(?:r|lo)?|corrige|corregir|modifica(?:r|lo)?|crea(?:r|lo)?|genera(?:r|lo)?|escribe|escribir|prepara(?:r|lo)?|reemplaza(?:r|lo)?|haz(?:me)?|redacta|construye|apply|paste|insert|edit|fix|modify|create|generate|write|replace|draft|build|make)\b/.test(value);
}

/** A short follow-up can authorize a local edit only against the immediately preceding assistant answer. */
function isReferentialEditMessage(message) {
  if (message?.role !== 'user' || message.surfaceActionId || message.quickActionId || message.inputKind === 'contextual_action') return false;
  const value = String(message.displayText || message.content || '').toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  return /^(?:(?:si|yes|vale|ok|okay)\s*[,!.]?\s*)?(?:hazlo|adelante|aplicalo|pegalo|ponlo|aplica(?:lo)?\s+(?:ese|este|el)\s+(?:codigo|script)|do it|go ahead|apply it|paste it|put it in (?:the )?editor)[.!\s]*$/.test(value);
}

function previousAssistantForEdit(messages, acceptsRequest = isReferentialEditMessage) {
  if (!Array.isArray(messages)) return '';
  let userIndex = messages.length - 1;
  while (userIndex >= 0 && messages[userIndex]?.role !== 'user') userIndex -= 1;
  const last = messages[userIndex];
  if (!acceptsRequest(last)) return '';
  let skipFailedRequest = false;
  for (let index = userIndex - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role === 'user') {
      if (skipFailedRequest && isReferentialEditMessage(message)) { skipFailedRequest = false; continue; }
      return '';
    }
    if (message.role === 'assistant' && message.localEditStatus === 'not_applied') { skipFailedRequest = true; continue; }
    if (message.role === 'assistant' && String(message.content || '').trim()) return String(message.content);
  }
  return '';
}

export function resolvePreviousApexEdit(messages) {
  return extractSingleApexBlock(previousAssistantForEdit(messages,
    (message) => isReferentialEditMessage(message) || isLogiApexLoadAndRunRequested(message)));
}

/** Conservative no-tools fallback: only a complete block matching the active file type. */
export function extractCompleteEditorBlock(text, fileName, { explicitFullReplacement = false } = {}) {
  const blocks = [...String(text || '').matchAll(/(?:^|\n)```([^\n]*)\n([\s\S]*?)\n```(?=\s|$)/g)];
  if (blocks.length !== 1) return '';
  const lang = blocks[0][1].trim().toLowerCase();
  const code = blocks[0][2];
  const file = String(fileName || '').toLowerCase();
  if (!code.trim() || code.length > 100000) return '';
  if (/\.(?:cls|trigger)$/.test(file)) {
    return /^(?:apex|java|)$/.test(lang) && /\b(?:class|interface|enum|trigger)\s+[a-z_$][\w$]*/i.test(code) && /}\s*$/.test(code) ? code : '';
  }
  if (/\.(?:js|mjs)$/.test(file)) {
    return /^(?:javascript|js|)$/.test(lang) && (/\bexport\s+default\b/.test(code) || (explicitFullReplacement && /[{};]/.test(code))) ? code : '';
  }
  if (/\.(?:html|cmp|app)$/.test(file)) {
    return /^(?:html|xml|)$/.test(lang) && /<(?:template|aura:[\w-]+)\b/i.test(code) && /<\/(?:template|aura:[\w-]+)>\s*$/i.test(code) ? code : '';
  }
  if (/\.xml$/.test(file)) {
    return /^(?:xml|)$/.test(lang) && /<(?:LightningComponentBundle|AuraDefinitionBundle)\b/i.test(code) && /<\/(?:LightningComponentBundle|AuraDefinitionBundle)>\s*$/i.test(code) ? code : '';
  }
  if (/\.css$/.test(file)) return /^(?:css|)$/.test(lang) && explicitFullReplacement && /\{[\s\S]*\}/.test(code) ? code : '';
  return '';
}

export function resolvePreviousEditorEdit(messages, fileName) {
  return extractCompleteEditorBlock(previousAssistantForEdit(messages), fileName);
}

export function isCurrentEditorEditRequested(text) {
  const value = String(text || '').toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return isLogiEditRequested(text) && /\b(?:modifica\w*|edita\w*|corrige\w*|cambia\w*|arregla\w*|reemplaza\w*|refactoriza\w*|modify|edit|fix|change|update|replace|refactor)\b/.test(value) &&
    !/\b(?:crea|genera|create|generate)\s+(?:un\s+|a\s+)?(?:test|tests|prueba|pruebas)\b/.test(value);
}

/** Use a prior single code block to resolve a follow-up, but never authorize execution. */
export function isLogiEditFollowUp(messages) {
  const previous = previousAssistantForEdit(messages);
  const blocks = [...previous.matchAll(/(?:^|\n)```([^\n]*)\n([\s\S]*?)\n```(?=\s|$)/g)];
  return blocks.length === 1 && /^(?:apex|java|javascript|js|typescript|ts|html|xml|css|soql|sql|)$/i.test(blocks[0][1].trim()) && !!blocks[0][2].trim() && blocks[0][2].length <= 100000;
}

/** Only accept one explicit, bounded Apex code block for the local fallback. */
export function extractSingleApexBlock(text) {
  const blocks = [...String(text || '').matchAll(/(?:^|\n)```([^\n]*)\n([\s\S]*?)\n```(?=\s|$)/g)];
  if (blocks.length !== 1 || !/^(?:apex|java|)$/i.test(blocks[0][1].trim())) return '';
  const code = blocks[0][2];
  return code.trim() && code.length <= 100000 ? code : '';
}

/** Remove only an obsolete claim about local insertion, never code or execution warnings. */
export function reconcileAppliedEditorMessage(text) {
  return String(text || '').split(/(```[\s\S]*?```)/g).map((part, index) => {
    if (index % 2) return part;
    return part.replace(/(?:\b(?:ademas|además)\s*,?\s*)?\b(?:no\s+(?:puedo|he podido|se pudo|se ha podido)|i\s+(?:cannot|can['’]t|could not|couldn['’]t))\s+(?:aplicar(?:lo)?|insertar(?:lo)?|pegar(?:lo)?|poner(?:lo)?|apply(?:\s+it)?|insert(?:\s+it)?|paste(?:\s+it)?)[^.!?\n]*[.!]?/gi, '').replace(/^[ \t]+/gm, '');
  }).join('').trim();
}
