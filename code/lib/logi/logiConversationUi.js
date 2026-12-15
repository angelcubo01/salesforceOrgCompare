import { getCurrentLang } from '../../../shared/i18n.js';
import { encodeLogiImage } from './logiImagePaste.js';
import { renderLogiMarkdown } from '../../../shared/logi/logiMarkdown.js';
import { MAX_LOGI_ATTACHMENT_CHARS, normalizeLogiTextFiles } from '../../../shared/logi/logiConversation.js';

const labels = {
  archived: ['Archivados', 'Archived'],
  archive: ['Archivar', 'Archive'], restore: ['Restaurar', 'Restore'],
  edit: ['Editar y reenviar', 'Edit and resend'], revisedChat: ['Revisión', 'Revision'],
  compare: ['Comparar respuestas', 'Compare answers'], use: ['Usar esta respuesta', 'Use this answer'],
  answer: ['Respuesta', 'Answer'], stopped: ['Respuesta detenida', 'Response stopped'],
  resume: ['Continuar', 'Continue'],
  attach: ['Adjuntar archivos', 'Attach files'], drop: ['Suelta los archivos para revisarlos', 'Drop files to preview'],
  filesHelp: ['Revisa el extracto que se enviará. Puedes editarlo antes de adjuntarlo.', 'Review the excerpt that will be sent. You can edit it before attaching.'],
  someSkipped: ['Se omitieron archivos incompatibles o fuera del límite.', 'Unsupported files or files beyond the limit were skipped.'],
  previousExcerpt: ['Fragmento anterior', 'Previous excerpt'], nextExcerpt: ['Siguiente fragmento', 'Next excerpt'],
  remove: ['Quitar', 'Remove'], close: ['Cerrar', 'Close'],
  guide: ['Guía de Logi', 'Logi guide'],
  context: ['Contexto', 'Context'],
  contextCurrent: ['Contexto actual', 'Current context'],
  contextPartial: ['Contexto parcial', 'Partial context'],
  contextHistorical: ['Contexto del historial', 'Historical context'],
  contextUnavailable: ['La herramienta todavía no tiene datos para esta consulta.', 'The tool has no data for this question yet.'],
  contextPending: ['El contexto de la herramienta se prepara al enviar.', 'Tool context is prepared when you send a message.'],
  contextOmitted: ['Se omitieron valores de registros o se recortó parte del contexto.', 'Record values were omitted or part of the context was shortened.'],
  recordPolicy: ['Valores de registros para el proveedor', 'Record values for the provider'],
  recordOff: ['Solo esquema y recuentos', 'Schema and counts only'],
  recordAsk: ['Pedir permiso para compartir una muestra', 'Ask before sharing a sample'],
  recordShare: ['Compartir muestra enmascarada', 'Share masked sample'],
  recordRevoke: ['Revocar el permiso de esta conversación', 'Revoke consent for this conversation'],
  recordChanged: ['Cambió el permiso para compartir registros. Puedes enviar la consulta de nuevo con el contexto actual.', 'Record sharing permission changed. You can resend your question with the current context.'],
  recordHistory: ['Revisa el permiso de la herramienta original para usar esta respuesta como contexto.', 'Review sharing permission in the original tool to use this answer as context.'],
  quickWorkflow: ['Abre un flujo', 'Opens a workflow'],
  quickDraft: ['Prepara un borrador', 'Prepares a draft'],
  quickEdit: ['Editar acción rápida', 'Edit quick action'],
  tooLarge: ['El archivo supera el límite.', 'The file exceeds the limit.'],
  editDraft: ['Se abrirá una revisión del chat al enviar.', 'Sending will open a revised conversation.']
};
export const lt = key => labels[key]?.[getCurrentLang() === 'en' ? 1 : 0] || key;

export function node(tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

export function action(text, run) {
  const el = node('button', text, 'logi-library-button');
  el.type = 'button';
  el.addEventListener('click', run);
  return el;
}

export function labeled(text, field) {
  const label = node('label', null, 'logi-library-field');
  label.append(node('span', text), field);
  return label;
}

export function logiDialog(title, body) {
  const dialog = node('dialog', null, 'logi-library-dialog ph-no-capture');
  const heading = node('h2', title);
  heading.id = `logi-library-dialog-${crypto.randomUUID()}`;
  const close = action(lt('close'), () => dialog.close());
  const header = node('header');
  header.append(heading, close);
  dialog.setAttribute('aria-labelledby', heading.id);
  dialog.append(header, body);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

const guideTopics = [
  {
    title: ['Preguntar y adjuntar archivos', 'Ask and attach files'],
    intro: [
      'Abre Ask Logi desde el panel en el que trabajas. Logi usa la org y la herramienta activas como contexto. También puedes abrirlo con Ctrl+Mayús+L (Cmd+Mayús+L en macOS).',
      'Open Ask Logi from the panel you are working in. Logi uses the active org and tool as context. You can also open it with Ctrl+Shift+L (Cmd+Shift+L on macOS).'
    ],
    items: [
      [['Escribir', 'Write'], ['Indica qué quieres averiguar y qué componente o resultado quieres revisar. Pulsa Intro para enviar o Mayús+Intro para añadir una línea.', 'Say what you want to find out and which component or result you want to review. Press Enter to send or Shift+Enter for a new line.']],
      [['Adjuntar', 'Attach'], ['Usa el icono del clip o arrastra imágenes, logs, CSV o texto al chat. Revisa y, si hace falta, recorta el extracto antes de enviarlo.', 'Use the paperclip or drop images, logs, CSV or text into the chat. Review and, if needed, trim the excerpt before sending.']]
    ]
  },
  {
    title: ['Acciones rápidas y workflows', 'Quick actions and workflows'],
    intro: [
      'Abre el menú de la llave junto al cuadro de mensaje. Acciones rápidas muestra sugerencias para el panel activo. En Workflows, elige una tarjeta y responde en el chat o con los selectores de Salesforce.',
      'Open the wrench menu next to the message box. Quick actions shows suggestions for the active panel. In Workflows, choose a card and answer in chat or use the Salesforce selectors.'
    ],
    items: [
      [['Investigar un error', 'Investigate an error'], ['Pega un mensaje de error, adjunta un log o elige un log de la org. Abre las referencias para comprobar la evidencia.', 'Paste an error, attach a log or pick a log from the org. Open the references to check the evidence.']],
      [['Comparar orgs', 'Compare orgs'], ['Elige origen, destino y tipo de metadatos. Puedes acotar las diferencias por objeto, equipo o despliegue.', 'Choose the source org, target org and metadata type. You can filter the differences by object, team or deployment.']],
      [['Analizar impacto', 'Analyze impact'], ['Selecciona un campo, clase, Flow o permission set. Revisa las referencias encontradas y las comprobaciones pendientes.', 'Select a field, class, Flow or permission set. Review the references found and the checks still outstanding.']],
      [['Preparar un despliegue', 'Prepare a deployment'], ['Selecciona los miembros y revisa el manifiesto y las pruebas. Confirma la validación para consultar después su estado.', 'Select the members and review the manifest and tests. Confirm validation to check its status later.']],
      [['Diagnosticar permisos', 'Diagnose permissions'], ['Elige usuario, objeto y acción. Añade un campo o registro si el diagnóstico lo requiere.', 'Choose a user, object and action. Add a field or record if the diagnosis calls for it.']],
      [['Generar una prueba Apex', 'Draft an Apex test'], ['Elige la clase y revisa el código generado. Puedes abrir el borrador en una pestaña aparte del editor.', 'Choose the class and review the generated code. You can open the draft in a separate editor tab.']],
      [['Revisar el envío', 'Review what is sent'], ['Pulsa Reunir evidencias y abre Qué se enviará para revisar el contenido antes de mandarlo al proveedor.', 'Choose Gather evidence and open What will be sent to review the payload before sending it to the provider.']],
      [['Detener un workflow', 'Stop a workflow'], ['Pulsa el botón cuadrado junto al cuadro de mensaje para volver al chat normal. Si Salesforce ya recibió una validación, puedes seguir consultando su estado.', 'Press the square button next to the message box to return to regular chat. If Salesforce already received a validation, you can still check its status.']]
    ]
  },
  {
    title: ['Revisar mensajes y respuestas', 'Review messages and answers'],
    items: [
      [['Editar y reenviar', 'Edit and resend'], ['Pulsa el lápiz bajo tu mensaje. Edita el texto y envíalo para abrir una revisión de la conversación.', 'Press the pencil below your message. Edit the text and send it to open a revised conversation.']],
      [['Regenerar y comparar', 'Regenerate and compare'], ['Regenera una respuesta para obtener otra versión. Usa Comparar respuestas para revisar las versiones y elegir cuál mostrar en el chat.', 'Regenerate an answer to get another version. Use Compare answers to review the versions and choose which one to show in chat.']],
      [['Detener y continuar', 'Stop and resume'], ['Pulsa Detener mientras Logi responde. Si quedó un fragmento, usa Continuar para retomar la respuesta desde ese punto.', 'Press Stop while Logi is responding. If a partial answer was saved, use Continue to resume from that point.']]
    ]
  },
  {
    title: ['Acceso, confirmaciones y modelos', 'Access, approvals and models'],
    items: [
      [['Acceso por org', 'Org access'], ['Abre los ajustes de acceso junto al cuadro de mensaje para decidir si Logi puede consultar Salesforce, editar en local o solicitar una ejecución en la org seleccionada.', 'Open the access settings beside the message box to control whether Logi can read Salesforce, edit locally or request execution in the selected org.']],
      [['Antes de ejecutar', 'Before execution'], ['Comprueba la org de destino, la acción y su vista previa en la confirmación. La opción de autonomía se aplica según los permisos y el entorno. Validar un paquete desde Workflows requiere confirmación y usa checkOnly.', 'Check the target org, action and preview in the approval. Autonomy follows the permissions and environment. Validating a package from Workflows requires confirmation and uses checkOnly.']],
      [['Modelo y datos', 'Model and data'], ['Usa el selector para elegir proveedor y modelo. Abre Contexto en la cabecera para ver la herramienta, las orgs y los datos preparados. Si Acceso permite compartir registros, puedes revisar una muestra enmascarada y revocar su permiso desde Contexto.', 'Use the picker to choose a provider and model. Open Context in the header to see the tool, orgs and prepared data. If Access permits sharing records, you can preview a masked sample and revoke consent from Context.']]
    ]
  },
  {
    title: ['Historial y exportación', 'History and export'],
    items: [
      [['Gestionar conversaciones', 'Manage conversations'], ['Abre el historial para volver a un chat, fijarlo, renombrarlo o archivarlo. Puedes restaurar los chats desde Archivados.', 'Open chat history to reopen, pin, rename or archive a conversation. You can restore chats from Archived.']],
      [['Guardar material', 'Save material'], ['Usa Crear documento en una respuesta. Revisa la vista previa y elige un formato de descarga.', 'Use Create document on an answer. Review the preview and choose a download format.']]
    ]
  }
];

export function openLogiGuide() {
  const lang = getCurrentLang() === 'en' ? 1 : 0;
  const body = node('div', null, 'logi-library-body logi-guide');
  guideTopics.forEach(({ title, intro, items }, index) => {
    const topic = node('details', null, 'logi-guide-topic');
    topic.open = index === 0;
    topic.append(node('summary', title[lang]));
    const content = node('div', null, 'logi-guide-content');
    if (intro) content.append(node('p', intro[lang]));
    const list = node('ul');
    for (const [label, text] of items) {
      const item = node('li');
      item.append(node('strong', label[lang]), node('p', text[lang]));
      list.append(item);
    }
    content.append(list);
    topic.append(content);
    body.append(topic);
  });
  return logiDialog(lt('guide'), body);
}

export async function reviewLogiFiles(files, existing, add) {
  const body = node('div', null, 'logi-library-body');
  const dialog = logiDialog(lt('attach'), body);
  body.append(node('p', lt('filesHelp')));
  const draft = [];
  let skipped = files.length > 14;
  for (const file of files.slice(0, 14)) {
    if (!dialog.open) return;
    try {
      if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.name)) {
        const url = await encodeLogiImage(file);
        if (!url) throw new Error('LOGI_IMAGE');
        const img = node('img');
        img.src = url;
        img.alt = file.name;
        const item = node('div', null, 'logi-library-image');
        item.append(img, node('span', file.name));
        draft.push({ item, image: url });
      } else if (/\.(txt|log|csv|tsv|md|json)$/i.test(file.name) || /^text\//i.test(file.type)) {
        const excerpt = await file.slice(0, MAX_LOGI_ATTACHMENT_CHARS).text();
        if (/\x00/.test(excerpt) || !excerpt.trim()) throw new Error('LOGI_TEXT_FILE');
        const textarea = node('textarea');
        textarea.value = excerpt.slice(0, MAX_LOGI_ATTACHMENT_CHARS);
        textarea.maxLength = MAX_LOGI_ATTACHMENT_CHARS;
        textarea.rows = 7;
        const item = node('div', null, 'logi-library-body');
        item.append(labeled(file.name, textarea));
        if (file.size > MAX_LOGI_ATTACHMENT_CHARS) {
          let start = 0;
          const controls = node('div', null, 'logi-library-tabs');
          const location = node('output');
          const sync = () => {
            previous.disabled = start === 0;
            next.disabled = start + MAX_LOGI_ATTACHMENT_CHARS >= file.size;
            location.textContent = `${Math.floor(start / MAX_LOGI_ATTACHMENT_CHARS) + 1} / ${Math.ceil(file.size / MAX_LOGI_ATTACHMENT_CHARS)}`;
          };
          const step = async (delta) => {
            start += delta * MAX_LOGI_ATTACHMENT_CHARS;
            const position = start;
            sync();
            try {
              const text = await file.slice(start, start + MAX_LOGI_ATTACHMENT_CHARS).text();
              if (position === start && dialog.open) textarea.value = text;
            } catch { if (position === start) textarea.value = ''; }
          };
          const previous = action(lt('previousExcerpt'), () => void step(-1));
          const next = action(lt('nextExcerpt'), () => void step(1));
          controls.append(previous, location, next);
          sync();
          item.prepend(controls);
        }
        draft.push({ item, name: file.name, textarea });
      } else skipped = true;
    } catch { skipped = true; }
  }
  if (!dialog.open) return;
  if (skipped || !draft.length) body.append(node('p', lt('someSkipped')));
  for (const entry of draft) {
    const remove = action(lt('remove'), () => entry.item.remove());
    entry.item.append(remove);
    body.append(entry.item);
  }
  body.append(action(lt('attach'), () => {
    const selected = draft.filter(entry => entry.item.isConnected);
    const images = selected.flatMap(entry => entry.image ? [entry.image] : []);
    const newFiles = selected.flatMap(entry => entry.textarea?.value.trim()
      ? [{ name: entry.name, text: entry.textarea.value }]
      : []);
    const textFiles = normalizeLogiTextFiles([...existing, ...newFiles]);
    // Keep the preview open on overflow so the user can choose the exact excerpt.
    if (textFiles.reduce((sum, file) => sum + file.text.length, 0) < [...existing, ...newFiles].reduce((sum, file) => sum + file.text.length, 0)) {
      body.querySelector('[role=status]')?.remove();
      const notice = node('p', lt('tooLarge'));
      notice.setAttribute('role', 'status');
      body.append(notice);
      return;
    }
    if (add({ images, textFiles }) !== false) dialog.close();
  }));
}

export function compareLogiVariants(variants, activeIndex, use) {
  const body = node('div', null, 'logi-library-body');
  const columns = node('div', null, 'logi-library-comparison');
  const dialog = logiDialog(lt('compare'), body);
  dialog.classList.add('logi-library-dialog--wide');
  const mobile = node('select', null, 'logi-library-compare-mobile');
  mobile.setAttribute('aria-label', lt('answer'));
  mobile.append(new Option(`${lt('answer')} 1`, '0'), new Option(`${lt('answer')} 2`, '1'));
  mobile.addEventListener('change', () => { columns.dataset.mobileChoice = mobile.value; });
  columns.dataset.mobileChoice = '0';
  body.append(mobile, columns);
  for (const [column, start] of [Math.max(0, activeIndex - 1), activeIndex].entries()) {
    const panel = node('section');
    panel.dataset.column = String(column);
    const select = node('select');
    select.setAttribute('aria-label', `${lt('answer')} ${column + 1}`);
    variants.forEach((_, index) => select.append(new Option(`${lt('answer')} ${index + 1}`, String(index))));
    select.value = String(start);
    const content = node('div', null, 'logi-advisor-msg-body--md');
    const render = () => { content.innerHTML = renderLogiMarkdown(variants[Number(select.value)].content); };
    select.addEventListener('change', render);
    render();
    panel.append(select, action(lt('use'), () => { use(Number(select.value)); dialog.close(); }), content);
    columns.append(panel);
  }
}
