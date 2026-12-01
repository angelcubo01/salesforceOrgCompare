/**
 * Logi i18n fragment owned by one workstream ("framework").
 * Keys MUST exist in both es and en (enforced by tests/i18nParity.test.js).
 * Key namespace convention: logi.<area>.* (see plan section 3.6).
 *
 * Namespaces owned here: logi.framework.*, logi.insight.*, logi.privacy.*
 */
export const logiFrameworkEs = {
  // Entry points
  'logi.framework.entry.label': 'Logi',
  'logi.framework.entry.title': 'Acciones de Logi para esta herramienta',
  'logi.framework.menu.label': 'Acciones de Logi',

  // Health Monitor reference actions
  'logi.framework.health.interpret.label': 'Interpretar el análisis',
  'logi.framework.health.interpret.description': 'Prioriza por severidad lo que muestra el análisis del entorno: límites, trabajos fallidos, cobertura y señales de seguridad.',
  'logi.framework.health.summary.label': 'Resumen ejecutivo',
  'logi.framework.health.summary.description': 'Resume el estado del entorno en lenguaje claro para compartirlo con tu equipo.',

  // Flow
  'logi.framework.action.send': 'Enviar a Logi',
  'logi.framework.preview.title': 'Antes de enviar',
  'logi.framework.preview.intro': 'Logi analizará solo los datos de esta herramienta que ves a continuación.',
  'logi.framework.loading.title': 'Logi está analizando…',
  'logi.framework.loading.hint': 'Puede tardar unos segundos.',
  'logi.framework.noContext': 'Todavía no hay datos que analizar en esta herramienta. Ejecuta primero la herramienta y vuelve a intentarlo.',
  'logi.framework.contextError': 'No se han podido leer los datos de la herramienta.',
  'logi.framework.result.title': 'Análisis de Logi',
  'logi.framework.result.model': 'Modelo: {model}',
  'logi.framework.result.fallback': 'Logi no devolvió el formato estructurado, así que se muestra como texto.',
  'logi.framework.result.truncated': 'Se analizó una versión reducida de los datos.',
  'logi.framework.result.dismiss': 'Cerrar el análisis',
  'logi.framework.chat.open': 'Abrir el chat de Logi con el contexto de esta herramienta',

  // Errors (reason code -> message)
  'logi.framework.error.title': 'Logi no ha podido completar la acción',
  'logi.framework.error.retry': 'Reintentar',
  'logi.framework.error.notEntitled': 'Logi no está disponible para tu cuenta.',
  'logi.framework.error.surfaceDisabled': 'Logi está desactivado temporalmente para esta herramienta.',
  'logi.framework.error.limit': 'Has alcanzado el límite de uso de Logi. Inténtalo de nuevo más tarde.',
  'logi.framework.error.timeout': 'Logi ha tardado demasiado en responder. Inténtalo de nuevo.',
  'logi.framework.error.network': 'No se ha podido conectar con el servicio de IA. Revisa tu conexión.',
  'logi.framework.error.provider': 'El proveedor de IA ha rechazado la petición. Revisa la configuración de Logi en Ajustes.',
  'logi.framework.error.notConfigured': 'Falta configurar el proveedor de IA o el modelo en los ajustes de Logi.',
  'logi.framework.error.telemetryRequired': 'Logi requiere tener activada la telemetría para funcionar.',
  'logi.framework.error.emptyResponse': 'El modelo no ha devuelto ninguna respuesta. Inténtalo de nuevo.',
  'logi.framework.error.actionUnknown': 'Esta acción de Logi no está disponible.',
  'logi.framework.error.unknown': 'Se ha producido un error inesperado. Inténtalo de nuevo.',

  // Insight card
  'logi.insight.region': 'Resultado de Logi',
  'logi.insight.severity.ok': 'Correcto',
  'logi.insight.severity.info': 'Información',
  'logi.insight.severity.warn': 'Atención',
  'logi.insight.severity.critical': 'Crítico',
  'logi.insight.findings': 'Hallazgos',
  'logi.insight.noFindings': 'Sin hallazgos relevantes.',
  'logi.insight.evidence': 'Evidencia',
  'logi.insight.nextSteps': 'Siguientes pasos',
  'logi.insight.step.copy': 'Copiar',
  'logi.insight.step.apply': 'Aplicar al editor',
  'logi.insight.step.open': 'Abrir',
  'logi.insight.step.ask': 'Preguntar más',
  'logi.insight.copyAll': 'Copiar análisis',
  'logi.insight.copied': 'Copiado al portapapeles.',
  'logi.insight.copyFailed': 'No se ha podido copiar al portapapeles.',
  'logi.insight.applied': 'Aplicado al editor. Revísalo antes de ejecutarlo.',
  'logi.insight.disclaimer': 'Generado por IA. Revisa la información antes de actuar.',

  // Privacy / transparency
  'logi.privacy.whatWillBeSent': 'Qué se enviará',
  'logi.privacy.whatWasSent': 'Qué se envió',
  'logi.privacy.contextHeading': 'Datos que se enviarán al modelo',
  'logi.privacy.actionHeading': 'Acción',
  'logi.privacy.noExecute': 'Logi nunca ejecuta ni modifica nada en tu org.',
  'logi.privacy.provider': 'El análisis lo realiza el proveedor de IA configurado en Logi.',
  'logi.privacy.masked': 'Los emails, teléfonos e IBAN se enmascaran antes de enviarse.',
  'logi.privacy.truncated': 'Los datos se han acortado para respetar el límite de tamaño.',
  'logi.privacy.recordData.title': 'Esta acción puede enviar datos de registros',
  'logi.privacy.recordData.body': 'Si lo confirmas, se enviarán como máximo {max} filas con los emails, teléfonos e IBAN enmascarados. Sin confirmar, solo se envían metadatos, esquema y agregados.',
  'logi.privacy.recordData.confirm': 'Confirmar y enviar filas',
  'logi.privacy.recordData.skip': 'Enviar solo esquema y agregados',
  'logi.privacy.recordData.dropped': 'No se han enviado filas de registros.'
};

export const logiFrameworkEn = {
  // Entry points
  'logi.framework.entry.label': 'Logi',
  'logi.framework.entry.title': 'Logi actions for this tool',
  'logi.framework.menu.label': 'Logi actions',

  // Health Monitor reference actions
  'logi.framework.health.interpret.label': 'Interpret the analysis',
  'logi.framework.health.interpret.description': 'Prioritises by severity what the environment analysis shows: limits, failing jobs, coverage and security signals.',
  'logi.framework.health.summary.label': 'Executive summary',
  'logi.framework.health.summary.description': 'Summarises the state of the environment in plain language to share with your team.',

  // Flow
  'logi.framework.action.send': 'Send to Logi',
  'logi.framework.preview.title': 'Before sending',
  'logi.framework.preview.intro': 'Logi will analyse only the data from this tool shown below.',
  'logi.framework.loading.title': 'Logi is analysing…',
  'logi.framework.loading.hint': 'This can take a few seconds.',
  'logi.framework.noContext': 'There is nothing to analyse in this tool yet. Run the tool first and try again.',
  'logi.framework.contextError': 'The tool data could not be read.',
  'logi.framework.result.title': 'Logi analysis',
  'logi.framework.result.model': 'Model: {model}',
  'logi.framework.result.fallback': 'Logi did not return the structured format, so it is shown as text.',
  'logi.framework.result.truncated': 'A reduced version of the data was analysed.',
  'logi.framework.result.dismiss': 'Close the analysis',
  'logi.framework.chat.open': 'Open the Logi chat with the context of this tool',

  // Errors (reason code -> message)
  'logi.framework.error.title': 'Logi could not complete the action',
  'logi.framework.error.retry': 'Retry',
  'logi.framework.error.notEntitled': 'Logi is not available for your account.',
  'logi.framework.error.surfaceDisabled': 'Logi is temporarily disabled for this tool.',
  'logi.framework.error.limit': 'You have reached your Logi usage limit. Try again later.',
  'logi.framework.error.timeout': 'Logi took too long to respond. Try again.',
  'logi.framework.error.network': 'Could not reach the AI service. Check your connection.',
  'logi.framework.error.provider': 'The AI provider rejected the request. Check the Logi settings.',
  'logi.framework.error.notConfigured': 'The AI provider or model is not configured in the Logi settings.',
  'logi.framework.error.telemetryRequired': 'Logi requires telemetry to be enabled to work.',
  'logi.framework.error.emptyResponse': 'The model returned no answer. Try again.',
  'logi.framework.error.actionUnknown': 'This Logi action is not available.',
  'logi.framework.error.unknown': 'An unexpected error occurred. Try again.',

  // Insight card
  'logi.insight.region': 'Logi result',
  'logi.insight.severity.ok': 'OK',
  'logi.insight.severity.info': 'Info',
  'logi.insight.severity.warn': 'Warning',
  'logi.insight.severity.critical': 'Critical',
  'logi.insight.findings': 'Findings',
  'logi.insight.noFindings': 'No relevant findings.',
  'logi.insight.evidence': 'Evidence',
  'logi.insight.nextSteps': 'Next steps',
  'logi.insight.step.copy': 'Copy',
  'logi.insight.step.apply': 'Apply to editor',
  'logi.insight.step.open': 'Open',
  'logi.insight.step.ask': 'Ask more',
  'logi.insight.copyAll': 'Copy analysis',
  'logi.insight.copied': 'Copied to the clipboard.',
  'logi.insight.copyFailed': 'Could not copy to the clipboard.',
  'logi.insight.applied': 'Applied to the editor. Review it before running it.',
  'logi.insight.disclaimer': 'AI-generated. Review the information before acting.',

  // Privacy / transparency
  'logi.privacy.whatWillBeSent': 'What will be sent',
  'logi.privacy.whatWasSent': 'What was sent',
  'logi.privacy.contextHeading': 'Data that will be sent to the model',
  'logi.privacy.actionHeading': 'Action',
  'logi.privacy.noExecute': 'Logi never runs or changes anything in your org.',
  'logi.privacy.provider': 'The analysis is performed by the AI provider configured in Logi.',
  'logi.privacy.masked': 'Emails, phone numbers and IBANs are masked before sending.',
  'logi.privacy.truncated': 'The data was shortened to fit the size limit.',
  'logi.privacy.recordData.title': 'This action can send record data',
  'logi.privacy.recordData.body': 'If you confirm, up to {max} rows are sent with emails, phone numbers and IBANs masked. Without confirmation only metadata, schema and aggregates are sent.',
  'logi.privacy.recordData.confirm': 'Confirm and send rows',
  'logi.privacy.recordData.skip': 'Send schema and aggregates only',
  'logi.privacy.recordData.dropped': 'No record rows were sent.'
};
