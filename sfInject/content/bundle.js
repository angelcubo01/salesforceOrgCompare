/* SFOC sfInject content script (bundled; do not edit) */
(() => {
  // shared/platformShortcuts.js
  var MAC_MODIFIER_ORDER = ["\u2303", "\u2325", "\u21E7", "\u2318"];
  var MAC_MODIFIERS = { ctrl: "\u2318", alt: "\u2325", shift: "\u21E7", "may\xFAs": "\u21E7", maj: "\u21E7" };
  var ENTER_KEYS = /* @__PURE__ */ new Set(["enter", "intro", "entr\xE9e"]);
  var CLICK_WORDS = /* @__PURE__ */ new Set(["clic", "click"]);
  var COMBO_RE = /\b((?:(?:Ctrl|Alt|Shift|Mayús|Maj)\s*\+\s*)+)(clic|click|Enter|Intro|Entrée|[A-Za-z0-9](?![\wÀ-ÿ]))/g;
  var cachedIsMac = null;
  function isMacPlatform() {
    if (cachedIsMac !== null) return cachedIsMac;
    try {
      const nav = typeof navigator !== "undefined" ? navigator : null;
      const platform = String(nav?.userAgentData?.platform || nav?.platform || "");
      cachedIsMac = /mac|iphone|ipad|ipod/i.test(platform);
    } catch {
      cachedIsMac = false;
    }
    return cachedIsMac;
  }
  function macCombo(modifiersText, key2) {
    const symbols = new Set(
      modifiersText.split("+").map((part) => MAC_MODIFIERS[part.trim().toLowerCase()]).filter(Boolean)
    );
    const prefix = MAC_MODIFIER_ORDER.filter((symbol) => symbols.has(symbol)).join("");
    const lowerKey = key2.toLowerCase();
    if (CLICK_WORDS.has(lowerKey)) return `${prefix}+${key2}`;
    if (ENTER_KEYS.has(lowerKey)) return `${prefix}\u21B5`;
    return `${prefix}${key2.toUpperCase()}`;
  }
  function formatShortcut(shortcut, mac = isMacPlatform()) {
    const text = String(shortcut || "");
    if (!mac) return text;
    return text.replace(COMBO_RE, (_, modifiers, key2) => macCombo(modifiers, key2));
  }
  function localizeShortcutText(text, mac = isMacPlatform()) {
    if (typeof text !== "string" || !/Ctrl|Cmd|Alt\s*\+|Shift\s*\+|Mayús\s*\+|Maj\s*\+|⌘/.test(text)) return text;
    let out = text.replace(/\s*\([^()]*\s(?:en|on|sur)\s+(?:Mac|macOS)\)/g, "").replace(/\s*\([⌘⇧⌥⌃][^()]*\)/g, "").replace(/Ctrl\+(\w+)\s*\/\s*Cmd\+\1/g, "Ctrl+$1").replace(/Ctrl\s*\/\s*(?:Cmd|⌘|Meta)\b/g, "Ctrl").replace(/Ctrl\s*\/\s*⌘/g, "Ctrl").replace(/\bCmd\b/g, "Ctrl");
    if (!mac) return out;
    out = formatShortcut(out, true).replace(/\bCtrl\b/g, "\u2318");
    return out;
  }

  // shared/i18n/external.js
  var external_es = {
    "external.flowReview.elements": "Elementos",
    "external.flowReview.resources": "Recursos",
    "external.flowReview.changes": "Cambios",
    "external.flowReview.findings": "Hallazgos",
    "external.flowReview.fit": "Ajustar vista",
    "external.flowReview.goToStart": "Ir al inicio",
    "external.flowReview.focus": "Aislar conexiones",
    "external.flowReview.vertical": "Vertical",
    "external.flowReview.horizontal": "Horizontal",
    "external.flowReview.arrange": "Reordenar",
    "external.flowReview.diagram": "Diagrama del flow",
    "external.flowReview.noNodes": "Esta versi\xF3n no contiene nodos para dibujar.",
    "external.flowReview.graphError": "No se pudo abrir el diagrama. Puedes revisar el flow en Texto.",
    "external.flowReview.clear": "Quitar selecci\xF3n",
    "external.flowReview.selectElement": "Selecciona un nodo o un recurso para ver sus detalles.",
    "external.flowReview.incoming": "Entradas",
    "external.flowReview.outgoing": "Salidas",
    "external.flowReview.references": "Referencias",
    "external.flowReview.usedBy": "Usado por",
    "external.flowReview.configuration": "Configuraci\xF3n",
    "external.flowReview.identity": "Informaci\xF3n del elemento",
    "external.flowReview.label": "Etiqueta",
    "external.flowReview.apiName": "Nombre API",
    "external.flowReview.description": "Descripci\xF3n",
    "external.flowReview.collapseAll": "Plegar todo",
    "external.flowReview.showValue": "Ver valor",
    "external.flowReview.raw": "JSON del elemento",
    "external.flowReview.outcomes": "Resultados de la decisi\xF3n",
    "external.flowReview.outcomeLabel": "Etiqueta del resultado",
    "external.flowReview.outcomeApiName": "Nombre API del resultado",
    "external.flowReview.outcomeInstructions": "Instrucciones del resultado",
    "external.flowReview.onlyNewlyMet": "Solo cuando el registro pasa a cumplir los criterios",
    "external.flowReview.decisionLogic": "M\xE9todo de decisi\xF3n",
    "external.flowReview.conditions": "Condiciones",
    "external.flowReview.entryConditions": "Condiciones de entrada",
    "external.flowReview.entryFormula": "F\xF3rmula de entrada",
    "external.flowReview.formula": "F\xF3rmula",
    "external.flowReview.filters": "Filtrar registros",
    "external.flowReview.logic": "Requisitos de condici\xF3n",
    "external.flowReview.logicAnd": "Se cumplen todas (AND)",
    "external.flowReview.logicOr": "Se cumple alguna (OR)",
    "external.flowReview.field": "Campo",
    "external.flowReview.resource": "Recurso",
    "external.flowReview.variable": "Variable",
    "external.flowReview.parameter": "Par\xE1metro",
    "external.flowReview.value": "Valor",
    "external.flowReview.object": "Objeto",
    "external.flowReview.trigger": "Disparador",
    "external.flowReview.recordTrigger": "Evento del registro",
    "external.flowReview.record": "Registro o colecci\xF3n",
    "external.flowReview.updateExisting": "Actualizar registros existentes",
    "external.flowReview.fieldValues": "Establecer valores de campos",
    "external.flowReview.action": "Acci\xF3n",
    "external.flowReview.actionType": "Tipo de acci\xF3n",
    "external.flowReview.calledFlow": "Flow llamado",
    "external.flowReview.collection": "Variable de colecci\xF3n",
    "external.flowReview.iteration": "Direcci\xF3n",
    "external.flowReview.iterationAsc": "Del primer elemento al \xFAltimo",
    "external.flowReview.iterationDesc": "Del \xFAltimo elemento al primero",
    "external.flowReview.dataType": "Tipo de datos",
    "external.flowReview.scale": "Decimales",
    "external.flowReview.isCollection": "Es colecci\xF3n",
    "external.flowReview.input": "Disponible como entrada",
    "external.flowReview.output": "Disponible como salida",
    "external.flowReview.initialValue": "Valor inicial",
    "external.flowReview.expression": "Expresi\xF3n",
    "external.flowReview.sort": "Ordenar registros",
    "external.flowReview.sortOrder": "Orden",
    "external.flowReview.sortField": "Campo de ordenaci\xF3n",
    "external.flowReview.recordStorage": "Almacenar registros",
    "external.flowReview.recordCount": "Cu\xE1ntos registros almacenar",
    "external.flowReview.countFirst": "Solo el primer registro",
    "external.flowReview.countAll": "Todos los registros",
    "external.flowReview.countLimited": "Hasta el l\xEDmite indicado",
    "external.flowReview.recordLimit": "L\xEDmite",
    "external.flowReview.automaticStorage": "Almacenar autom\xE1ticamente",
    "external.flowReview.outputVariable": "Variable de salida",
    "external.flowReview.recordIdVariable": "Variable para el ID del registro",
    "external.flowReview.storedFields": "Campos almacenados",
    "external.flowReview.assignNull": "Asignar nulos si no se encuentran registros",
    "external.flowReview.storedFieldMappings": "Asignar campos a variables",
    "external.flowReview.inputs": "Establecer valores de entrada",
    "external.flowReview.outputs": "Almacenar valores de salida",
    "external.flowReview.assignmentValues": "Establecer valores de variables",
    "external.flowReview.EqualTo": "Es igual a",
    "external.flowReview.NotEqualTo": "No es igual a",
    "external.flowReview.GreaterThan": "Mayor que",
    "external.flowReview.GreaterThanOrEqualTo": "Mayor o igual que",
    "external.flowReview.LessThan": "Menor que",
    "external.flowReview.LessThanOrEqualTo": "Menor o igual que",
    "external.flowReview.IsNull": "Es nulo",
    "external.flowReview.Contains": "Contiene",
    "external.flowReview.StartsWith": "Empieza por",
    "external.flowReview.EndsWith": "Termina en",
    "external.flowReview.Assign": "Igual a",
    "external.flowReview.Add": "Sumar",
    "external.flowReview.Subtract": "Restar",
    "external.flowReview.endPath": "Finaliza la ruta",
    "external.flowReview.yes": "S\xED",
    "external.flowReview.no": "No",
    "external.flowReview.salesforce": "Lienzo de Salesforce",
    "external.flowReview.overview": "Mapa del flow",
    "external.flowReview.fault": "Ruta de error",
    "external.flowReview.next": "Siguiente",
    "external.flowReview.otherwise": "Por defecto",
    "external.flowReview.nextValue": "Siguiente elemento",
    "external.flowReview.noMoreValues": "Al terminar el bucle",
    "external.flowReview.start": "Inicio",
    "external.flowReview.actionCalls": "Acciones",
    "external.flowReview.apexPluginCalls": "Plugins de Apex",
    "external.flowReview.assignments": "Asignaciones",
    "external.flowReview.collectionProcessors": "Procesadores de colecci\xF3n",
    "external.flowReview.decisions": "Decisiones",
    "external.flowReview.loops": "Bucles",
    "external.flowReview.recordCreates": "Crear registros",
    "external.flowReview.recordDeletes": "Eliminar registros",
    "external.flowReview.recordLookups": "Obtener registros",
    "external.flowReview.recordRollbacks": "Revertir registros",
    "external.flowReview.recordUpdates": "Actualizar registros",
    "external.flowReview.screens": "Pantallas",
    "external.flowReview.subflows": "Subflows",
    "external.flowReview.waits": "Esperas",
    "external.flowReview.transforms": "Transformaciones",
    "external.flowReview.steps": "Pasos",
    "external.flowReview.orchestratedStages": "Etapas de orquestaci\xF3n",
    "external.flowReview.customErrors": "Errores personalizados",
    "external.flowReview.dataLookups": "Consultas de datos",
    "external.flowReview.ends": "Finales",
    "external.flowReview.groups": "Grupos",
    "external.flowReview.experiments": "Experimentos",
    "external.flowReview.variables": "Variables",
    "external.flowReview.constants": "Constantes",
    "external.flowReview.formulas": "F\xF3rmulas",
    "external.flowReview.textTemplates": "Plantillas de texto",
    "external.flowReview.choices": "Opciones",
    "external.flowReview.dynamicChoiceSets": "Conjuntos de opciones",
    "external.flowReview.stages": "Etapas",
    "external.flowReview.customProperties": "Propiedades personalizadas",
    "external.flowReview.exitRules": "Reglas de salida",
    "external.flowReview.collectionFilterCriteria": "Filtros de colecci\xF3n",
    "external.flowReview.processMetadataValues": "Metadatos del proceso",
    "external.flowPanel.title": "Flow Analyzer",
    "external.flowPanel.intro": "Revisa el comportamiento y los hallazgos de una o dos versiones.",
    "external.flowPanel.mode": "Revisi\xF3n",
    "external.flowPanel.single": "Una versi\xF3n",
    "external.flowPanel.same": "Dos versiones en la misma org",
    "external.flowPanel.cross": "Entre entornos",
    "external.flowPanel.search": "Buscar por etiqueta o nombre API",
    "external.flowPanel.flow": "Flow",
    "external.flowPanel.choose": "Selecciona un flow",
    "external.flowPanel.source": "Origen",
    "external.flowPanel.target": "Destino",
    "external.flowPanel.version": "Versi\xF3n",
    "external.flowPanel.view": "Visor",
    "external.flowPanel.visual": "Visual",
    "external.flowPanel.text": "Texto",
    "external.flowPanel.elements": "Elementos y recursos",
    "external.flowPanel.changes": "Cambios funcionales",
    "external.flowPanel.findings": "An\xE1lisis",
    "external.flowPanel.empty": "Selecciona un flow para comenzar.",
    "external.flowPanel.emptyHint": "Elige un flow y una versi\xF3n arriba para ver sus elementos, conectores y hallazgos como diagrama.",
    "external.flowPanel.noChanges": "No hay cambios funcionales detectados.",
    "external.flowPanel.noFindings": "No se han detectado hallazgos con las reglas disponibles.",
    "external.flowPanel.loading": "Cargando\u2026",
    "external.flowPanel.selectOrg": "Selecciona el entorno de origen.",
    "external.flowPanel.selectRight": "Selecciona tambi\xE9n el entorno de destino.",
    "external.flowPanel.absent": "El flow no existe en el entorno de destino.",
    "external.flowPanel.NO_SID": "La sesi\xF3n ha caducado o no est\xE1 disponible. Vuelve a conectar el entorno.",
    "external.flowPanel.FORBIDDEN": "Acceso denegado a los metadatos de Flow.",
    "external.flowPanel.PROTECTED": "Los metadatos de esta versi\xF3n est\xE1n protegidos.",
    "external.flowPanel.NOT_FOUND": "La versi\xF3n seleccionada ya no existe.",
    "external.flowPanel.REQUEST_FAILED": "No se ha podido leer el flow. Comprueba los permisos y la conexi\xF3n.",
    "external.flowPanel.ORG_MISSING": "No se encuentra el entorno.",
    "external.flowPanel.fallback": "Sin versi\xF3n activa: se ha seleccionado la \xFAltima.",
    "external.flowPanel.noVersions": "No hay versiones disponibles.",
    "external.flowPanel.added": "A\xF1adido",
    "external.flowPanel.removed": "Eliminado",
    "external.flowPanel.modified": "Modificado",
    "external.flowPanel.route": "Ruta modificada",
    "external.flowPanel.new": "Nuevo",
    "external.flowPanel.resolved": "Resuelto",
    "external.flowPanel.present": "En ambas",
    "external.flowPanel.recordInLoop": "Lectura o escritura dentro de un bucle",
    "external.flowPanel.missingTarget": "Conector con destino inexistente",
    "external.flowPanel.unreachable": "Elemento inalcanzable",
    "external.flowPanel.missingFault": "Operaci\xF3n sin ruta de error",
    "external.flowPanel.partial": "Interpretaci\xF3n parcial",
    "external.flowPanel.partialWarning": "Algunos tipos de elementos no se interpretan completamente:",
    "external.flowPanel.details": "Detalles",
    "external.flowPanel.zoomIn": "Acercar",
    "external.flowPanel.zoomOut": "Alejar",
    "external.flowPanel.filter": "Buscar elemento o recurso",
    "external.flowPanel.noResults": "Sin resultados",
    "external.flowPanel.json": "Ver en texto",
    "external.flowPanel.connections": "Conexiones",
    "external.flowPanel.evidence": "Evidencia",
    "external.flowPanel.original": "Origen",
    "external.flowPanel.modifiedSide": "Destino",
    "external.flowPanel.reload": "Recargar",
    "external.health.title": "An\xE1lisis de entorno",
    "external.health.back": "Volver",
    "external.health.rerun": "Reejecutar an\xE1lisis",
    "external.health.loadingOrg": "Cargando entorno\u2026",
    "external.health.all": "Todas las \xE1reas",
    "external.health.startKicker": "Diagn\xF3stico bajo demanda",
    "external.health.startTitle": "Revisa el estado real de tu entorno",
    "external.health.startText": "Lanza una revisi\xF3n estructurada de capacidad, configuraci\xF3n, automatizaci\xF3n y seguridad. La informaci\xF3n se consulta directamente en Salesforce y no modifica ning\xFAn registro.",
    "external.health.startAction": "Ejecutar diagn\xF3stico",
    "external.health.startNote": "No se ejecutar\xE1 ninguna llamada hasta confirmar esta acci\xF3n.",
    "external.health.readOnly": "Solo lectura",
    "external.health.readOnlyDetail": "Sin cambios en la organizaci\xF3n",
    "external.health.live": "Datos actuales",
    "external.health.liveDetail": "Sin cach\xE9 ni resultados de ayer",
    "external.health.selective": "Control granular",
    "external.health.selectiveDetail": "Cada \xE1rea se puede repetir por separado",
    "external.health.scopeTitle": "\xC1reas incluidas",
    "external.health.scopeText": "La ejecuci\xF3n consulta solo las \xE1reas disponibles para tu edici\xF3n y permisos. Las consultas que Salesforce no permita se indicar\xE1n sin detener el resto del diagn\xF3stico.",
    "external.health.infrastructure": "Infraestructura",
    "external.health.security": "Seguridad",
    "external.health.operations": "Operaciones",
    "external.health.quality": "Calidad de c\xF3digo",
    "external.health.licensing": "Licencias",
    "external.health.automation": "Automatizaci\xF3n",
    "external.health.metadata": "Metadatos",
    "external.health.instance": "Estado de instancia",
    "external.health.limits": "L\xEDmites y almacenamiento",
    "external.health.healthCheck": "Security Health Check",
    "external.health.async": "Trabajos as\xEDncronos",
    "external.health.scheduled": "Apex programado",
    "external.health.tests": "Cobertura Apex",
    "external.health.apiVersions": "Versiones API",
    "external.health.licenses": "Uso de licencias",
    "external.health.packages": "Paquetes instalados",
    "external.health.automations": "Automatizaciones",
    "external.health.objects": "Resumen de objetos",
    "external.health.sharing": "Configuraci\xF3n de compartici\xF3n",
    "external.health.audit": "Setup Audit Trail",
    "external.health.signals": "Actividad de acceso",
    "external.health.hygiene": "Higiene de la organizaci\xF3n",
    "external.health.users": "Usuarios y accesos",
    "external.health.highRisk": "Permisos de alto riesgo",
    "external.health.integrations": "Integraciones y endpoints",
    "external.health.automationDebt": "Deuda de automatizaci\xF3n",
    "external.health.monitor": "Health Monitor",
    "external.health.analysing": "Analizando {done} de {total} \xE1reas\u2026",
    "external.health.complete": "Diagn\xF3stico completado: {done} \xE1reas consultadas.",
    "external.health.score": "\xCDndice de salud",
    "external.health.filter": "Filtrar \xE1reas",
    "external.health.filterRisks": "Filtrar riesgos, ajustes o valores\u2026",
    "external.health.moreRows": "{count} m\xE1s en la tabla",
    "external.health.showAllRows": "Ver {count} restantes",
    "external.health.showFewerRows": "Mostrar menos",
    "external.health.showSummary": "Abrir resumen",
    "external.health.hideSummary": "Cerrar resumen",
    "external.health.pending": "Pendiente de ejecuci\xF3n.",
    "external.health.querying": "Consultando\u2026",
    "external.health.retry": "Repetir",
    "external.health.noData": "No hay datos que mostrar.",
    "external.health.noSession": "No hay una sesi\xF3n Salesforce activa para este entorno.",
    "external.health.requestFailed": "La consulta no se ha podido completar.",
    "external.health.noOrg": "No se ha indicado un entorno para analizar.",
    "external.health.contextFailed": "No se ha podido obtener el entorno.",
    "external.health.summary": "Resumen ejecutivo",
    "external.health.actionItems": "se\xF1ales para revisar",
    "external.health.unavailable": "\xE1reas con acceso limitado",
    "external.health.criticalLimits": "l\xEDmites cr\xEDticos",
    "external.health.coverage": "cobertura Apex",
    "external.health.recentFailures": "fallos as\xEDncronos (7 d\xEDas)",
    "external.health.scheduledErrors": "jobs programados con error",
    "external.health.recommendation": "Prioridades",
    "external.health.summaryClean": "No hay se\xF1ales cr\xEDticas en las \xE1reas ya consultadas.",
    "external.health.summaryIncomplete": "El resumen se completar\xE1 al finalizar las consultas.",
    "external.health.scoreNone": "Sin calcular",
    "external.health.scoreNoneDetail": "Faltan datos de l\xEDmites y cobertura para calcular la nota.",
    "external.health.summaryUnmeasured": "No se ha podido consultar ninguna \xE1rea: no hay datos para valorar el entorno.",
    "external.health.summaryPartial": "{count} \xE1reas no se han podido consultar. La valoraci\xF3n solo cubre las dem\xE1s.",
    "external.health.areasMeasured": "\xE1reas medidas",
    "external.health.areasUnavailable": "sin datos",
    "external.health.unauthorizedTitle": "Entorno sin autorizar",
    "external.health.unauthorizedText": "No hay sesi\xF3n activa para este entorno. Abre Salesforce en una pesta\xF1a, autent\xEDcate y vuelve a ejecutar el diagn\xF3stico.",
    "external.health.contextTitle": "No se pudo abrir el entorno",
    "external.health.orgNotSavedTitle": "Entorno no guardado",
    "external.health.orgNotSavedText": "Este entorno ya no est\xE1 guardado en la extensi\xF3n. Vuelve a a\xF1adirlo y abre el an\xE1lisis de nuevo.",
    "external.health.noOrgTitle": "Falta el entorno",
    "external.health.contextText": "No se ha podido obtener la informaci\xF3n del entorno. Comprueba la conexi\xF3n y vuelve a intentarlo.",
    "external.health.sectionFailedTitle": "No se pudo consultar esta \xE1rea",
    "external.health.sectionNoAccess": "Sin permisos o no disponible en esta organizaci\xF3n.",
    "external.health.retryAll": "Reintentar",
    "external.health.emptyTitle": "Sin datos en esta \xE1rea",
    "external.health.emptyText": "La consulta no ha devuelto resultados para esta organizaci\xF3n.",
    "external.health_pdfReportText.cover": "Informe de salud del entorno",
    "external.health_pdfReportText.coverSub": "Diagn\xF3stico de capacidad, configuraci\xF3n, automatizaci\xF3n y seguridad",
    "external.health_pdfReportText.score": "\xCDndice de salud",
    "external.health_pdfReportText.scoreNone": "Sin calcular",
    "external.health_pdfReportText.findings": "Hallazgos prioritarios",
    "external.health_pdfReportText.noFindings": "No se han detectado hallazgos prioritarios en las \xE1reas medidas.",
    "external.health_pdfReportText.unmeasured": "\xC1reas sin datos",
    "external.health_pdfReportText.contents": "Contenido",
    "external.health_pdfReportText.areas": "\xC1reas",
    "external.health_pdfReportText.measured": "medidas",
    "external.health_pdfReportText.unavailable": "sin datos",
    "external.health_pdfReportText.rowsOf": "{shown} de {total} filas",
    "external.health_pdfReportText.page": "P\xE1gina {page} de {pages}",
    "external.health_pdfReportText.footer": "Salesforce Org Compare \xB7 Informe generado a partir de lecturas, sin cambios en la organizaci\xF3n.",
    "external.health_pdfReportText.severityBad": "Cr\xEDtico",
    "external.health_pdfReportText.severityWarn": "Atenci\xF3n",
    "external.health_pdfReportText.severityGood": "Correcto",
    "external.health_pdfReportText.environmentCol": "Entorno",
    "external.health_pdfReportText.noDataArea": "Esta \xE1rea no devolvi\xF3 datos.",
    "external.logiConversation.archived": "Archivados",
    "external.logiConversation.archive": "Archivar",
    "external.logiConversation.restore": "Restaurar",
    "external.logiConversation.edit": "Editar y reenviar",
    "external.logiConversation.revisedChat": "Revisi\xF3n",
    "external.logiConversation.compare": "Comparar respuestas",
    "external.logiConversation.use": "Usar esta respuesta",
    "external.logiConversation.answer": "Respuesta",
    "external.logiConversation.stopped": "Respuesta detenida",
    "external.logiConversation.resume": "Continuar",
    "external.logiConversation.attach": "Adjuntar archivos",
    "external.logiConversation.drop": "Suelta los archivos para revisarlos",
    "external.logiConversation.filesHelp": "Revisa el extracto que se enviar\xE1. Puedes editarlo antes de adjuntarlo.",
    "external.logiConversation.someSkipped": "Se omitieron archivos incompatibles o fuera del l\xEDmite.",
    "external.logiConversation.previousExcerpt": "Fragmento anterior",
    "external.logiConversation.nextExcerpt": "Siguiente fragmento",
    "external.logiConversation.remove": "Quitar",
    "external.logiConversation.close": "Cerrar",
    "external.logiConversation.guide": "Gu\xEDa de Logi",
    "external.logiConversation.context": "Contexto",
    "external.logiConversation.contextCurrent": "Contexto actual",
    "external.logiConversation.contextPartial": "Contexto parcial",
    "external.logiConversation.contextHistorical": "Contexto del historial",
    "external.logiConversation.contextUnavailable": "La herramienta todav\xEDa no tiene datos para esta consulta.",
    "external.logiConversation.contextPending": "El contexto de la herramienta se prepara al enviar.",
    "external.logiConversation.contextOmitted": "Se omitieron valores de registros o se recort\xF3 parte del contexto.",
    "external.logiConversation.recordPolicy": "Valores de registros para el proveedor",
    "external.logiConversation.recordOff": "Solo esquema y recuentos",
    "external.logiConversation.recordAsk": "Pedir permiso para compartir una muestra",
    "external.logiConversation.recordShare": "Compartir muestra enmascarada",
    "external.logiConversation.recordRevoke": "Revocar el permiso de esta conversaci\xF3n",
    "external.logiConversation.recordChanged": "Cambi\xF3 el permiso para compartir registros. Puedes enviar la consulta de nuevo con el contexto actual.",
    "external.logiConversation.recordHistory": "Revisa el permiso de la herramienta original para usar esta respuesta como contexto.",
    "external.logiConversation.quickWorkflow": "Abre un flujo",
    "external.logiConversation.quickDraft": "Prepara un borrador",
    "external.logiConversation.quickEdit": "Editar acci\xF3n r\xE1pida",
    "external.logiConversation.tooLarge": "El archivo supera el l\xEDmite.",
    "external.logiConversation.editDraft": "Se abrir\xE1 una revisi\xF3n del chat al enviar.",
    "external.inject.sfInject.debugLogOpenViewer.button": "Abrir en SFOC",
    "external.inject.sfInject.cacheReload.button": "Borrar cach\xE9 y recargar",
    "external.inject.sfInject.cacheReload.error": "No se pudo borrar la cach\xE9 y recargar esta pesta\xF1a. Int\xE9ntalo de nuevo.",
    "external.inject.sfInject.cacheReload.permissionRequired": "Activa el permiso de Chrome en Ajustes \u2192 Salesforce UI para borrar la cach\xE9.",
    "external.inject.sfInject.cacheReload.pageChanged": "La pesta\xF1a de Salesforce cambi\xF3. Vuelve a pulsar Borrar cach\xE9 y recargar en la p\xE1gina actual.",
    "external.inject.sfInject.cacheReload.reloadFailed": "Se borr\xF3 la cach\xE9 de Salesforce, pero Chrome no pudo recargar la pesta\xF1a.",
    "external.inject.sfInject.objectPermissionAnalysis.button": "Analizar permisos",
    "external.inject.sfInject.objectPermissionAnalysis.pageChanged": "La p\xE1gina de Setup cambi\xF3. Vuelve a pulsar Analizar permisos en el objeto o campo actual.",
    "external.inject.sfInject.objectPermissionAnalysis.noSession": "La organizaci\xF3n no tiene una sesi\xF3n activa de Salesforce en este perfil de Chrome.",
    "external.inject.sfInject.objectPermissionAnalysis.orgNotSaved": "Guarda esta organizaci\xF3n en Salesforce Org Compare para analizar sus permisos.",
    "external.inject.sfInject.objectPermissionAnalysis.resourceNotFound": "No se encontr\xF3 el objeto o campo en esta organizaci\xF3n.",
    "external.inject.sfInject.objectPermissionAnalysis.openError": "No se pudo abrir el an\xE1lisis de permisos. Int\xE9ntalo de nuevo.",
    "external.inject.sfInject.debugLogOpenViewer.ariaOpen": "Abrir log de depuraci\xF3n en Salesforce Org Compare",
    "external.inject.sfInject.debugLogOpenViewer.errorNoSession": "Sesi\xF3n no disponible. Inicia sesi\xF3n en Salesforce.",
    "external.inject.sfInject.debugLogOpenViewer.errorOpen": "No se pudo abrir el log en SFOC.",
    "external.inject.sfInject.debugLogOpenViewer.errorOrgNotSaved": "Entorno no guardado en SFOC.",
    "external.inject.sfInject.common.openToolError": "No se pudo abrir la herramienta en SFOC.",
    "external.inject.sfInject.common.quickLinksSettingsError": "No se pudo abrir la configuraci\xF3n de Quick Links.",
    "external.inject.sfInject.recordViewer.noRecord": "Abre un registro de Salesforce para usar View All Data & Editor.",
    "external.inject.sfInject.recordViewer.openError": "No se pudo abrir View All Data & Editor.",
    "external.inject.sfInject.common.extensionReloaded": "La extensi\xF3n se actualiz\xF3 o reinici\xF3. Recarga la p\xE1gina de Salesforce e int\xE9ntalo de nuevo.",
    "external.inject.sfInject.userTraceFlags.filterLabel": "Solo trazas activas o caducadas hace menos de 30 min",
    "external.inject.sfInject.userTraceFlags.badgeExpired": "Caducada",
    "external.inject.sfInject.userTraceFlags.extend": "Ampliar 15 min",
    "external.inject.sfInject.userTraceFlags.reactivate": "Reactivar 15 min",
    "external.inject.sfInject.userTraceFlags.ariaExtend": "Ampliar la traza 15 minutos",
    "external.inject.sfInject.userTraceFlags.ariaReactivate": "Reactivar la traza 15 minutos",
    "external.inject.sfInject.userTraceFlags.extending": "Ampliando traza\u2026",
    "external.inject.sfInject.userTraceFlags.extendOk": "Traza ampliada 15 minutos.",
    "external.inject.sfInject.userTraceFlags.reactivateOk": "Traza reactivada 15 minutos.",
    "external.inject.sfInject.userTraceFlags.extendError": "No se pudo ampliar la traza.",
    "external.inject.sfInject.userTraceFlags.extendMaxWindow": "La traza ya alcanza el m\xE1ximo de 24 horas.",
    "external.inject.sfInject.userTraceFlags.errorNoSession": "Sesi\xF3n no disponible. Inicia sesi\xF3n en Salesforce.",
    "external.inject.sfInject.userTraceFlags.errorOrgNotSaved": "Entorno no guardado en SFOC.",
    "external.inject.sfInject.userTraceFlags.emptyFiltered": "No hay trazas que cumplan el filtro.",
    "external.inject.sfInject.deployStatus.toggleOpen": "Mostrar detalles del despliegue fallido",
    "external.inject.sfInject.deployStatus.toggleClose": "Ocultar detalles del despliegue fallido",
    "external.inject.sfInject.deployStatus.loading": "Cargando detalles del despliegue\u2026",
    "external.inject.sfInject.deployStatus.retry": "Reintentar",
    "external.inject.sfInject.deployStatus.empty": "Salesforce no devolvi\xF3 detalles para este despliegue.",
    "external.inject.sfInject.deployStatus.components": "Fallos de componentes",
    "external.inject.sfInject.deployStatus.tests": "Fallos de tests",
    "external.inject.sfInject.deployStatus.globalError": "Error general",
    "external.inject.sfInject.deployStatus.coverageWarnings": "Avisos de cobertura",
    "external.inject.sfInject.deployStatus.apiName": "API Name",
    "external.inject.sfInject.deployStatus.type": "Type",
    "external.inject.sfInject.deployStatus.line": "Line",
    "external.inject.sfInject.deployStatus.column": "Column",
    "external.inject.sfInject.deployStatus.errorMessage": "Error Message",
    "external.inject.sfInject.deployStatus.apexClass": "Apex Class",
    "external.inject.sfInject.deployStatus.testMethod": "Test Method",
    "external.inject.sfInject.deployStatus.stackTrace": "Stack Trace",
    "external.inject.sfInject.deployStatus.time": "Time",
    "external.inject.sfInject.deployStatus.openApex": "Ctrl+clic para abrir en SFOC",
    "external.inject.sfInject.deployStatus.errorNoSession": "Sesi\xF3n no disponible. Inicia sesi\xF3n en Salesforce.",
    "external.inject.sfInject.deployStatus.errorOrgNotSaved": "Entorno no guardado en SFOC.",
    "external.inject.sfInject.deployStatus.errorOpenApex": "No se pudo abrir la clase Apex en SFOC.",
    "external.inject.sfInject.deployStatus.errorLoad": "No se pudieron cargar los detalles del despliegue.",
    "external.inject.sfInject.deployDetailSource.orgLabel": "Organizaci\xF3n para abrir el c\xF3digo",
    "external.inject.sfInject.deployDetailSource.noOrgs": "No hay organizaciones conectadas",
    "external.inject.sfInject.deployDetailSource.chooseOrg": "Selecciona una organizaci\xF3n",
    "external.inject.sfInject.deployDetailSource.selectOrg": "Selecciona una organizaci\xF3n para abrir el c\xF3digo.",
    "external.inject.sfInject.deployDetailSource.openHint": "Ctrl/Cmd+clic para abrir en SFOC",
    "external.inject.sfInject.deployDetailSource.noSession": "La organizaci\xF3n seleccionada no tiene una sesi\xF3n activa.",
    "external.inject.sfInject.deployDetailSource.orgNotSaved": "La organizaci\xF3n seleccionada ya no est\xE1 guardada en SFOC.",
    "external.inject.sfInject.deployDetailSource.classNotFound": "La clase Apex no existe en la organizaci\xF3n seleccionada.",
    "external.inject.sfInject.deployDetailSource.openError": "No se pudo abrir la clase Apex en SFOC.",
    "external.setupPalette.title": "Paleta de configuraci\xF3n Salesforce",
    "external.setupPalette.search": "Buscar Setup, Quick links, herramientas, scripts o ficheros\u2026",
    "external.setupPalette.searchLabel": "Buscar en la paleta de configuraci\xF3n Salesforce",
    "external.setupPalette.hint": "\u2191\u2193 navegar \xB7 Enter abrir \xB7 Esc cerrar",
    "external.setupPalette.noResults": "No hay resultados.",
    "external.setupPalette.loadingFiles": "Buscando ficheros del entorno\u2026",
    "external.setupPalette.setup": "Setup Salesforce",
    "external.setupPalette.users": "Usuarios",
    "external.setupPalette.active": "Activo",
    "external.setupPalette.inactive": "Inactivo",
    "external.setupPalette.openUser": "Abrir usuario",
    "external.setupPalette.loginAs": "Login As",
    "external.setupPalette.viewUser": "Ver usuario",
    "external.setupPalette.loginCurrent": "Login As en esta pesta\xF1a",
    "external.setupPalette.loginNew": "Login As en una nueva pesta\xF1a",
    "external.setupPalette.loginIncognito": "Login As en inc\xF3gnito",
    "external.setupPalette.summary": "Resumen",
    "external.setupPalette.permissionSets": "Permission Sets",
    "external.setupPalette.permissionGroups": "Permission Set Groups",
    "external.setupPalette.logs": "Logs",
    "external.setupPalette.close": "Cerrar",
    "external.setupPalette.copyId": "Copiar ID",
    "external.setupPalette.copied": "Copiado.",
    "external.setupPalette.name": "Nombre",
    "external.setupPalette.username": "Username",
    "external.setupPalette.email": "Email",
    "external.setupPalette.alias": "Alias",
    "external.setupPalette.federation": "Federation Identifier",
    "external.setupPalette.profile": "Perfil",
    "external.setupPalette.role": "Rol",
    "external.setupPalette.userType": "Tipo de usuario",
    "external.setupPalette.language": "Idioma",
    "external.setupPalette.locale": "Configuraci\xF3n regional",
    "external.setupPalette.timeZone": "Zona horaria",
    "external.setupPalette.lastLogin": "\xDAltimo acceso",
    "external.setupPalette.created": "Creado",
    "external.setupPalette.userId": "User ID",
    "external.setupPalette.available": "Disponibles",
    "external.setupPalette.assigned": "Asignados",
    "external.setupPalette.filter": "Filtrar",
    "external.setupPalette.assign": "Asignar \u2192",
    "external.setupPalette.remove": "\u2190 Retirar",
    "external.setupPalette.direct": "Directo",
    "external.setupPalette.inherited": "Heredado por grupo",
    "external.setupPalette.empty": "No hay elementos.",
    "external.setupPalette.loading": "Cargando\u2026",
    "external.setupPalette.done": "Actualizado.",
    "external.setupPalette.partial": "Actualizaci\xF3n parcial; revisa los elementos.",
    "external.setupPalette.confirmRemove": "\xBFQuieres retirar las asignaciones seleccionadas?",
    "external.setupPalette.debugLevel": "Debug Level",
    "external.setupPalette.expires": "Expira",
    "external.setupPalette.activate": "Activar logs",
    "external.setupPalette.renew": "Renovar",
    "external.setupPalette.changeLevel": "Cambiar Debug Level",
    "external.setupPalette.deactivate": "Desactivar",
    "external.setupPalette.openLogs": "Abrir Debug Logs",
    "external.setupPalette.trace_none": "Logs no configurados",
    "external.setupPalette.trace_active": "Logs activos",
    "external.setupPalette.trace_soon": "Los logs caducan pronto",
    "external.setupPalette.trace_expired": "Logs caducados",
    "external.setupPalette.unavailable": "No disponible",
    "external.setupPalette.error": "No se pudo completar la operaci\xF3n.",
    "external.setupPalette.incognitoAuth": "Si Salesforce solicita autenticaci\xF3n en inc\xF3gnito, inicia sesi\xF3n como administrador y Login As continuar\xE1 autom\xE1ticamente.",
    "external.setupPalette.INCOGNITO_NOT_ENABLED": "Activa \xABPermitir en inc\xF3gnito\xBB en la configuraci\xF3n de la extensi\xF3n.",
    "external.setupPalette.USER_INACTIVE": "Login As no est\xE1 disponible para un usuario inactivo.",
    "external.setupPalette.quickLinks": "Quick links del entorno",
    "external.setupPalette.tools": "Herramientas SFOC",
    "external.setupPalette.scripts": "Scripts",
    "external.setupPalette.savedScripts": "Scripts Apex guardados",
    "external.setupPalette.savedFiles": "Ficheros del entorno",
    "external.setupPalette.openInNewTab": "Abrir en una nueva pesta\xF1a",
    "external.setupPalette.anonymousApex": "Abrir Anonymous Apex en SFOC",
    "external.setupPalette.openError": "No se pudo abrir el elemento seleccionado en SFOC.",
    "external.userManagement.summary": "Resumen",
    "external.userManagement.permissionSets": "Permission Sets",
    "external.userManagement.permissionGroups": "Permission Set Groups",
    "external.userManagement.publicGroups": "Grupos p\xFAblicos",
    "external.userManagement.logs": "Logs",
    "external.userManagement.identity": "Identidad",
    "external.userManagement.organization": "Organizaci\xF3n",
    "external.userManagement.preferences": "Preferencias",
    "external.userManagement.inactive": "Inactivo",
    "external.userManagement.name": "Nombre",
    "external.userManagement.username": "Username",
    "external.userManagement.userId": "User ID",
    "external.userManagement.email": "Email",
    "external.userManagement.alias": "Alias",
    "external.userManagement.federation": "Federation Identifier",
    "external.userManagement.profile": "Perfil",
    "external.userManagement.role": "Rol",
    "external.userManagement.userType": "Tipo de usuario",
    "external.userManagement.language": "Idioma",
    "external.userManagement.locale": "Configuraci\xF3n regional",
    "external.userManagement.timeZone": "Zona horaria",
    "external.userManagement.lastLogin": "\xDAltimo acceso",
    "external.userManagement.created": "Creado",
    "external.userManagement.copy": "Copiar",
    "external.userManagement.copied": "Copiado al portapapeles.",
    "external.userManagement.open": "Abrir en Salesforce",
    "external.userManagement.close": "Cerrar",
    "external.userManagement.refresh": "Actualizar",
    "external.userManagement.retry": "Reintentar",
    "external.userManagement.cancel": "Cancelar",
    "external.userManagement.save": "Guardar",
    "external.userManagement.administration": "Administraci\xF3n",
    "external.userManagement.editUser": "Editar usuario",
    "external.userManagement.setPassword": "Establecer contrase\xF1a",
    "external.userManagement.password": "Contrase\xF1a nueva",
    "external.userManagement.passwordConfirm": "Confirmar contrase\xF1a",
    "external.userManagement.passwordHint": "La contrase\xF1a se transmite solo para esta acci\xF3n y no se guarda en SFOC.",
    "external.userManagement.passwordMismatch": "Las contrase\xF1as no coinciden o tienen menos de 8 caracteres.",
    "external.userManagement.passwordChanged": "Contrase\xF1a actualizada. Salesforce regenera el security token y lo env\xEDa al email del usuario.",
    "external.userManagement.analyzePermissions": "Ver permisos efectivos",
    "external.userManagement.securityToken": "Security token",
    "external.userManagement.securityTokenHint": "Al cambiar la contrase\xF1a, Salesforce regenera el token y lo env\xEDa al email del usuario.",
    "external.userManagement.securityTokenUnavailable": "El security token no se puede consultar ni reenviar desde la API. Cambia la contrase\xF1a para que Salesforce genere y env\xEDe uno nuevo; los usuarios API Only son una excepci\xF3n de Salesforce.",
    "external.userManagement.permissionPresets": "Plantillas de permisos",
    "external.userManagement.permissionPresetsHint": "Guarda los Permission Sets y Permission Set Groups directos del usuario actual para aplicarlos en lote a otros usuarios de este entorno.",
    "external.userManagement.noPermissionPresets": "No hay plantillas guardadas.",
    "external.userManagement.savePreset": "Guardar asignaciones como plantilla",
    "external.userManagement.applyPreset": "Aplicar plantilla",
    "external.userManagement.permissionPresetName": "Nombre de la plantilla de permisos:",
    "external.userManagement.permissionPresetEmpty": "El usuario no tiene asignaciones directas que guardar como plantilla.",
    "external.userManagement.permissionPresetSaved": "Plantilla de permisos guardada.",
    "external.userManagement.permissionPresetApplied": "Plantilla de permisos aplicada.",
    "external.userManagement.applyPresetConfirm": "\xBFAplicar la plantilla \xAB{name}\xBB al usuario? Se a\xF1adir\xE1n sus Permission Sets y Permission Set Groups.",
    "external.userManagement.assigned": "Asignados",
    "external.userManagement.add": "A\xF1adir",
    "external.userManagement.available": "Disponibles",
    "external.userManagement.assign": "Asignar",
    "external.userManagement.remove": "Retirar",
    "external.userManagement.search": "Buscar por nombre o API Name",
    "external.userManagement.selected": "seleccionados",
    "external.userManagement.direct": "Directo",
    "external.userManagement.viaGroup": "Mediante grupo",
    "external.userManagement.viaProfile": "Mediante perfil",
    "external.userManagement.inheritedHint": "Se gestiona desde el grupo o el perfil de origen.",
    "external.userManagement.removalHint": "S\xF3lo se retirar\xE1 la asignaci\xF3n directa. El acceso procedente de grupos o del perfil puede seguir vigente.",
    "external.userManagement.effectiveHint": "Los componentes indican el origen de la asignaci\xF3n. El acceso efectivo tambi\xE9n depende de muting, activaci\xF3n de sesi\xF3n y licencias.",
    "external.userManagement.emptyAssigned": "No hay asignaciones.",
    "external.userManagement.emptyAvailable": "No hay resultados disponibles.",
    "external.userManagement.emptyGroups": "No se encontraron grupos p\xFAblicos en las relaciones consultadas.",
    "external.userManagement.confirmRemove": "\xBFRetirar las asignaciones directas seleccionadas?",
    "external.userManagement.confirmDisable": "\xBFDesactivar los logs de este usuario?",
    "external.userManagement.loadMore": "Cargar m\xE1s",
    "external.userManagement.loading": "Cargando\u2026",
    "external.userManagement.saving": "Aplicando cambios\u2026",
    "external.userManagement.done": "Cambios aplicados.",
    "external.userManagement.partial": "Algunos elementos no se pudieron actualizar. Puedes reintentarlos.",
    "external.userManagement.partialData": "La informaci\xF3n es parcial. No se han podido consultar todas las relaciones.",
    "external.userManagement.apiName": "API Name",
    "external.userManagement.origin": "Origen",
    "external.userManagement.status": "Estado",
    "external.userManagement.license": "Licencia",
    "external.userManagement.alreadyAssigned": "Ya asignado",
    "external.userManagement.noRole": "Sin rol",
    "external.userManagement.unavailable": "No disponible",
    "external.userManagement.groupsIntro": "Grupos p\xFAblicos y motivo de pertenencia",
    "external.userManagement.membership": "Ver motivos",
    "external.userManagement.directMember": "Pertenencia directa",
    "external.userManagement.nestedMember": "Por grupo anidado",
    "external.userManagement.roleMember": "Por rol",
    "external.userManagement.user": "Usuario",
    "external.userManagement.groupsScope": "Incluye asignaciones directas, grupos anidados y roles. No es una evaluaci\xF3n completa de acceso: territorios, reglas din\xE1micas y acceso por jerarqu\xEDa pueden requerir revisi\xF3n en Salesforce.",
    "external.userManagement.trace_none": "Logs no configurados",
    "external.userManagement.trace_active": "Logs activos",
    "external.userManagement.trace_soon": "Los logs caducan pronto",
    "external.userManagement.trace_expired": "Logs caducados",
    "external.userManagement.trace_scheduled": "Logs programados",
    "external.userManagement.debugLevel": "Debug Level",
    "external.userManagement.duration": "Duraci\xF3n",
    "external.userManagement.minutes": "minutos",
    "external.userManagement.start": "Inicio",
    "external.userManagement.expires": "Expiraci\xF3n",
    "external.userManagement.remaining": "Tiempo restante",
    "external.userManagement.traceId": "Trace Flag ID",
    "external.userManagement.activate": "Activar logs",
    "external.userManagement.renew": "Renovar",
    "external.userManagement.changeLevel": "Guardar Debug Level",
    "external.userManagement.deactivate": "Desactivar",
    "external.userManagement.openLogs": "Abrir Debug Logs",
    "external.userManagement.openTrace": "Abrir Trace Flag",
    "external.userManagement.expired": "Caducado",
    "external.userManagement.notStarted": "Pendiente de inicio",
    "external.userManagement.noLevels": "No hay Debug Levels disponibles. Configura uno en Salesforce y actualiza.",
    "external.userManagement.loginAs": "Login As",
    "external.userManagement.loginCurrent": "En esta pesta\xF1a",
    "external.userManagement.loginNew": "En nueva pesta\xF1a",
    "external.userManagement.loginIncognito": "En inc\xF3gnito",
    "external.userManagement.incognitoAuth": "Se ha abierto una ventana de inc\xF3gnito independiente. Si Salesforce solicita autenticaci\xF3n, inicia sesi\xF3n como administrador y el flujo Login As continuar\xE1 autom\xE1ticamente.",
    "external.userManagement.loginOpened": "Se ha abierto el flujo Login As; Salesforce comprobar\xE1 si est\xE1 permitido.",
    "external.userManagement.updated": "Actualizado",
    "external.userManagement.groupUpdating": "En rec\xE1lculo",
    "external.userManagement.groupOutdated": "Pendiente de rec\xE1lculo",
    "external.userManagement.groupFailed": "Error de rec\xE1lculo",
    "external.userManagement.errors.API_ERROR": "Salesforce no pudo completar la operaci\xF3n. Reintenta o revisa el usuario en Salesforce.",
    "external.userManagement.errors.ORG_READ_ONLY": "La organizaci\xF3n est\xE1 protegida en modo s\xF3lo lectura.",
    "external.userManagement.errors.WRITE_NOT_ALLOWED": "La organizaci\xF3n no permite esta escritura.",
    "external.userManagement.errors.FORBIDDEN": "La pesta\xF1a no corresponde a esta organizaci\xF3n.",
    "external.userManagement.errors.DISABLED": "La integraci\xF3n est\xE1 desactivada.",
    "external.userManagement.errors.NO_SID": "La sesi\xF3n ha caducado o no est\xE1 disponible. Inicia sesi\xF3n en Salesforce y actualiza.",
    "external.userManagement.errors.ORG_NOT_SAVED": "Guarda primero esta organizaci\xF3n en SFOC.",
    "external.userManagement.errors.INVALID_REQUEST": "La solicitud contiene un identificador o un valor no v\xE1lido.",
    "external.userManagement.errors.USER_NOT_FOUND": "No se encontr\xF3 el usuario.",
    "external.userManagement.errors.USER_INACTIVE": "Esta acci\xF3n no est\xE1 disponible para un usuario inactivo.",
    "external.userManagement.errors.NOT_OWNER": "La asignaci\xF3n no pertenece a este usuario o a este tipo de permiso.",
    "external.userManagement.errors.INHERITED": "Esta asignaci\xF3n se administra desde su grupo o perfil.",
    "external.userManagement.errors.GROUP_NOT_READY": "El grupo no est\xE1 listo para asignarse. Espera a que termine el rec\xE1lculo y actualiza.",
    "external.userManagement.errors.DUPLICATE": "El permiso ya est\xE1 asignado.",
    "external.userManagement.errors.LICENSE": "La licencia del usuario no permite esta asignaci\xF3n.",
    "external.userManagement.errors.DEPENDENCY": "Salesforce ha detectado una dependencia. Rev\xEDsala antes de reintentar.",
    "external.userManagement.errors.MANAGED_PACKAGE": "Un paquete gestionado restringe esta operaci\xF3n.",
    "external.userManagement.errors.INSUFFICIENT_ACCESS": "No tienes permisos administrativos suficientes para esta operaci\xF3n.",
    "external.userManagement.errors.MAX_WINDOW": "La traza ha alcanzado el l\xEDmite de 24 horas.",
    "external.userManagement.errors.TRACE_NOT_FOUND": "La traza ya no existe o no pertenece a este usuario.",
    "external.userManagement.errors.NO_DEBUG_LEVEL": "Selecciona un Debug Level disponible.",
    "external.userManagement.errors.INCOGNITO_NOT_ENABLED": "Activa \xABPermitir en inc\xF3gnito\xBB en la configuraci\xF3n de la extensi\xF3n.",
    "external.userManagement.errors.INCOGNITO_AUTH_REQUIRED": "Inicia sesi\xF3n como administrador dentro de inc\xF3gnito.",
    "external.userManagement.errors.LOGIN_AS_NOT_AVAILABLE": "Salesforce no permite iniciar este flujo Login As en el contexto actual.",
    "external.userManagement.errors.EXTENSION_CONTEXT_INVALIDATED": "La extensi\xF3n se ha actualizado. Recarga esta p\xE1gina de Salesforce.",
    "external.health_summaryDetailText.details": "Ver diagn\xF3stico",
    "external.health_summaryDetailText.closeDetails": "Ocultar diagn\xF3stico",
    "external.health_summaryDetailText.actionDetail": "Prioridades detectadas durante el an\xE1lisis.",
    "external.health_summaryDetailText.accessDetail": "Consultas que no se han podido completar por disponibilidad o permisos.",
    "external.health_summaryDetailText.limitsDetail": "L\xEDmites que requieren revisi\xF3n antes de que alcancen el umbral cr\xEDtico.",
    "external.health_summaryDetailText.coverageDetail": "Cobertura y estado de la \xFAltima ejecuci\xF3n de pruebas Apex.",
    "external.health_summaryDetailText.clean": "No se han detectado acciones pendientes.",
    "external.health_summaryDetailText.noAccess": "No hay \xE1reas con acceso limitado.",
    "external.health_summaryDetailText.noCritical": "No hay l\xEDmites cr\xEDticos detectados.",
    "external.health_summaryDetailText.coverageOk": "La cobertura no requiere una acci\xF3n prioritaria.",
    "external.health_summaryDetailText.review": "Revisar detalle",
    "external.health_pdfText.title": "Documento de an\xE1lisis del entorno",
    "external.health_pdfText.generated": "Generado el",
    "external.health_pdfText.environment": "Informaci\xF3n del entorno",
    "external.health_pdfText.name": "Nombre",
    "external.health_pdfText.instance": "Instancia",
    "external.health_pdfText.api": "Versi\xF3n API",
    "external.health_pdfText.summary": "Resumen ejecutivo",
    "external.health_pdfText.detail": "Detalle del an\xE1lisis",
    "external.health_pdfText.metrics": "Indicadores",
    "external.health_pdfText.chart": "Distribuci\xF3n",
    "external.health_pdfText.data": "Datos detallados",
    "external.health_pdfText.note": "Nota",
    "external.health_pdfText.noData": "Sin datos disponibles",
    "external.health_pdfText.export": "Generar documento PDF",
    "external.health_pdfText.exporting": "Generando PDF\u2026",
    "external.health_pdfText.error": "No se ha podido generar el PDF.",
    "external.health_pdfReportText.title": "Documento de an\xE1lisis del entorno",
    "external.health_pdfReportText.generated": "Generado el",
    "external.health_pdfReportText.environment": "Informaci\xF3n del entorno",
    "external.health_pdfReportText.name": "Nombre",
    "external.health_pdfReportText.instance": "Instancia",
    "external.health_pdfReportText.api": "Versi\xF3n API",
    "external.health_pdfReportText.orgId": "ID de organizaci\xF3n",
    "external.health_pdfReportText.summary": "Resumen ejecutivo",
    "external.health_pdfReportText.detail": "Detalle del an\xE1lisis",
    "external.health_pdfReportText.metrics": "Indicadores",
    "external.health_pdfReportText.chart": "Distribuci\xF3n",
    "external.health_pdfReportText.data": "Datos detallados",
    "external.health_pdfReportText.note": "Nota",
    "external.health_pdfReportText.noData": "Sin datos disponibles",
    "external.health_pdfReportText.value": "Valor",
    "external.health_pdfReportText.export": "Generar documento PDF",
    "external.health_pdfReportText.exporting": "Generando PDF\u2026",
    "external.health_pdfReportText.error": "No se ha podido generar el PDF.",
    "external.health_pdfReportText.condensed": "El detalle se ha resumido para mantener el informe en un m\xE1ximo de 15 p\xE1ginas.",
    "external.health_pdfReportText.showing": "Se muestran {shown} de {total} filas.",
    "external.logiGuide.text0": "Preguntar y adjuntar archivos",
    "external.logiGuide.text1": "Abre Ask Logi desde el panel en el que trabajas. Logi usa la org y la herramienta activas como contexto. Tambi\xE9n puedes abrirlo con Ctrl+May\xFAs+L (Cmd+May\xFAs+L en macOS).",
    "external.logiGuide.text2": "Escribir",
    "external.logiGuide.text3": "Indica qu\xE9 quieres averiguar y qu\xE9 componente o resultado quieres revisar. Pulsa Intro para enviar o May\xFAs+Intro para a\xF1adir una l\xEDnea.",
    "external.logiGuide.text4": "Adjuntar",
    "external.logiGuide.text5": "Usa el icono del clip o arrastra im\xE1genes, logs, CSV o texto al chat. Revisa y, si hace falta, recorta el extracto antes de enviarlo.",
    "external.logiGuide.text6": "Acciones r\xE1pidas y workflows",
    "external.logiGuide.text7": "Abre el men\xFA de la llave junto al cuadro de mensaje. Acciones r\xE1pidas muestra sugerencias para el panel activo. En Workflows, elige una tarjeta y responde en el chat o con los selectores de Salesforce.",
    "external.logiGuide.text8": "Investigar un error",
    "external.logiGuide.text9": "Pega un mensaje de error, adjunta un log o elige un log de la org. Abre las referencias para comprobar la evidencia.",
    "external.logiGuide.text10": "Comparar orgs",
    "external.logiGuide.text11": "Elige origen, destino y tipo de metadatos. Puedes acotar las diferencias por objeto, equipo o despliegue.",
    "external.logiGuide.text12": "Analizar impacto",
    "external.logiGuide.text13": "Selecciona un campo, clase, Flow o permission set. Revisa las referencias encontradas y las comprobaciones pendientes.",
    "external.logiGuide.text14": "Preparar un despliegue",
    "external.logiGuide.text15": "Selecciona los miembros y revisa el manifiesto y las pruebas. Confirma la validaci\xF3n para consultar despu\xE9s su estado.",
    "external.logiGuide.text16": "Diagnosticar permisos",
    "external.logiGuide.text17": "Elige usuario, objeto y acci\xF3n. A\xF1ade un campo o registro si el diagn\xF3stico lo requiere.",
    "external.logiGuide.text18": "Generar una prueba Apex",
    "external.logiGuide.text19": "Elige la clase y revisa el c\xF3digo generado. Puedes abrir el borrador en una pesta\xF1a aparte del editor.",
    "external.logiGuide.text20": "Revisar el env\xEDo",
    "external.logiGuide.text21": "Pulsa Reunir evidencias y abre Qu\xE9 se enviar\xE1 para revisar el contenido antes de mandarlo al proveedor.",
    "external.logiGuide.text22": "Detener un workflow",
    "external.logiGuide.text23": "Pulsa el bot\xF3n cuadrado junto al cuadro de mensaje para volver al chat normal. Si Salesforce ya recibi\xF3 una validaci\xF3n, puedes seguir consultando su estado.",
    "external.logiGuide.text24": "Revisar mensajes y respuestas",
    "external.logiGuide.text25": "Editar y reenviar",
    "external.logiGuide.text26": "Pulsa el l\xE1piz bajo tu mensaje. Edita el texto y env\xEDalo para abrir una revisi\xF3n de la conversaci\xF3n.",
    "external.logiGuide.text27": "Regenerar y comparar",
    "external.logiGuide.text28": "Regenera una respuesta para obtener otra versi\xF3n. Usa Comparar respuestas para revisar las versiones y elegir cu\xE1l mostrar en el chat.",
    "external.logiGuide.text29": "Detener y continuar",
    "external.logiGuide.text30": "Pulsa Detener mientras Logi responde. Si qued\xF3 un fragmento, usa Continuar para retomar la respuesta desde ese punto.",
    "external.logiGuide.text31": "Acceso, confirmaciones y modelos",
    "external.logiGuide.text32": "Acceso por org",
    "external.logiGuide.text33": "Abre los ajustes de acceso junto al cuadro de mensaje para decidir si Logi puede consultar Salesforce, editar en local o solicitar una ejecuci\xF3n en la org seleccionada.",
    "external.logiGuide.text34": "Antes de ejecutar",
    "external.logiGuide.text35": "Comprueba la org de destino, la acci\xF3n y su vista previa en la confirmaci\xF3n. La opci\xF3n de autonom\xEDa se aplica seg\xFAn los permisos y el entorno. Validar un paquete desde Workflows requiere confirmaci\xF3n y usa checkOnly.",
    "external.logiGuide.text36": "Modelo y datos",
    "external.logiGuide.text37": "Usa el selector para elegir proveedor y modelo. Abre Contexto en la cabecera para ver la herramienta, las orgs y los datos preparados. Si Acceso permite compartir registros, puedes revisar una muestra enmascarada y revocar su permiso desde Contexto.",
    "external.logiGuide.text38": "Historial y exportaci\xF3n",
    "external.logiGuide.text39": "Gestionar conversaciones",
    "external.logiGuide.text40": "Abre el historial para volver a un chat, fijarlo, renombrarlo o archivarlo. Puedes restaurar los chats desde Archivados.",
    "external.logiGuide.text41": "Guardar material",
    "external.logiGuide.text42": "Usa Crear documento en una respuesta. Revisa la vista previa y elige un formato de descarga.",
    "external.quickAction.success": "La Record Quick Action \u201C{name}\u201D se ha ejecutado correctamente.",
    "external.quickAction.running": "Ejecutando\u2026",
    "external.quickAction.runningAction": "Ejecutando Record Quick Action\u2026",
    "external.quickAction.failed": "No se ha podido ejecutar la Record Quick Action.",
    "external.quickAction.configure": "Configurar Record Quick Action",
    "external.quickAction.configureFailed": "No se ha podido abrir la configuraci\xF3n de la Record Quick Action.",
    "external.healthResult.Dato": "Dato",
    "external.healthResult.Valor": "Valor",
    "external.healthResult.Organizaci\xF3n": "Organizaci\xF3n",
    "external.healthResult.Instancia": "Instancia",
    "external.healthResult.Tipo": "Tipo",
    "external.healthResult.L\xEDmite": "L\xEDmite",
    "external.healthResult.Usado": "Usado",
    "external.healthResult.Restante": "Restante",
    "external.healthResult.M\xE1ximo": "M\xE1ximo",
    "external.healthResult.% uso": "% uso",
    "external.healthResult.M\xE9trica": "M\xE9trica",
    "external.healthResult.Inicio": "Inicio",
    "external.healthResult.Fin": "Fin",
    "external.healthResult.Grupo": "Grupo",
    "external.healthResult.Ajuste": "Ajuste",
    "external.healthResult.Nivel": "Nivel",
    "external.healthResult.Valor org.": "Valor org.",
    "external.healthResult.Est\xE1ndar": "Est\xE1ndar",
    "external.healthResult.Estado": "Estado",
    "external.healthResult.Cantidad": "Cantidad",
    "external.healthResult.Clase / trigger": "Clase / trigger",
    "external.healthResult.Cubiertas": "Cubiertas",
    "external.healthResult.No cubiertas": "No cubiertas",
    "external.healthResult.Cobertura": "Cobertura",
    "external.healthResult.Versi\xF3n API": "Versi\xF3n API",
    "external.healthResult.Componentes": "Componentes",
    "external.healthResult.Licencia": "Licencia",
    "external.healthResult.Usadas": "Usadas",
    "external.healthResult.Total": "Total",
    "external.healthResult.Paquete": "Paquete",
    "external.healthResult.Namespace": "Namespace",
    "external.healthResult.Versi\xF3n": "Versi\xF3n",
    "external.healthResult.Beta": "Beta",
    "external.healthResult.Automatizaci\xF3n": "Automatizaci\xF3n",
    "external.healthResult.API name": "API name",
    "external.healthResult.Etiqueta": "Etiqueta",
    "external.healthResult.Personalizable": "Personalizable",
    "external.healthResult.Modelo de compartici\xF3n": "Modelo de compartici\xF3n",
    "external.healthResult.Fecha": "Fecha",
    "external.healthResult.Usuario": "Usuario",
    "external.healthResult.Acci\xF3n": "Acci\xF3n",
    "external.healthResult.Secci\xF3n": "Secci\xF3n",
    "external.healthResult.Detalle": "Detalle",
    "external.healthResult.Se\xF1al": "Se\xF1al",
    "external.healthResult.Indicador": "Indicador",
    "external.healthResult.S\xED": "S\xED",
    "external.healthResult.No": "No",
    "external.healthResult.Activo": "Activo",
    "external.healthResult.Inactivo": "Inactivo",
    "external.healthResult.V\xE1lidas": "V\xE1lidas",
    "external.healthResult.No v\xE1lidas": "No v\xE1lidas",
    "external.healthResult.Configuradas": "Configuradas",
    "external.healthResult.No disponible": "No disponible",
    "external.healthResult.Consultas correctas": "Consultas correctas",
    "external.healthResult.L\xEDmites medidos": "L\xEDmites medidos",
    "external.healthResult.Cr\xEDticos \u2265 90%": "Cr\xEDticos \u2265 90%",
    "external.healthResult.Avisos \u2265 75%": "Avisos \u2265 75%",
    "external.healthResult.M\xE9tricas disponibles": "M\xE9tricas disponibles",
    "external.healthResult.Puntuaci\xF3n": "Puntuaci\xF3n",
    "external.healthResult.Riesgos": "Riesgos",
    "external.healthResult.Estados": "Estados",
    "external.healthResult.Fallidos / abortados": "Fallidos / abortados",
    "external.healthResult.Fallidos / abortados (7 d\xEDas)": "Fallidos / abortados (7 d\xEDas)",
    "external.healthResult.Jobs": "Jobs",
    "external.healthResult.Con error": "Con error",
    "external.healthResult.Cobertura global": "Cobertura global",
    "external.healthResult.\xDAltimo run": "\xDAltimo run",
    "external.healthResult.Fallos \xFAltimo run": "Fallos \xFAltimo run",
    "external.healthResult.API m\xE1s reciente usada": "API m\xE1s reciente usada",
    "external.healthResult.Tipos": "Tipos",
    "external.healthResult.Licencias usadas": "Licencias usadas",
    "external.healthResult.Paquetes": "Paquetes",
    "external.healthResult.Licencias de paquete/PSL": "Licencias de paquete/PSL",
    "external.healthResult.Licencias \u2265 90%": "Licencias \u2265 90%",
    "external.healthResult.Flows": "Flows",
    "external.healthResult.Triggers": "Triggers",
    "external.healthResult.Workflow rules": "Workflow rules",
    "external.healthResult.Objetos": "Objetos",
    "external.healthResult.Custom objects": "Custom objects",
    "external.healthResult.Eventos mostrados": "Eventos mostrados",
    "external.healthResult.Estados de login": "Estados de login",
    "external.healthResult.Connected apps": "Connected apps",
    "external.healthResult.Clases no v\xE1lidas": "Clases no v\xE1lidas",
    "external.healthResult.Trace flags activos": "Trace flags activos",
    "external.healthResult.L\xEDneas": "L\xEDneas",
    "external.healthResult.Nombre": "Nombre",
    "external.healthResult.Permiso": "Permiso",
    "external.healthResult.Asignaciones": "Asignaciones",
    "external.healthResult.Apertura": "Apertura",
    "external.healthResult.Endpoint": "Endpoint",
    "external.healthResult.Abierto": "Abierto",
    "external.healthResult.Restringido": "Restringido",
    "external.healthResult.Inseguro": "Inseguro",
    "external.healthResult.HTTPS": "HTTPS",
    "external.healthResult.Metadatos personalizados": "Metadatos personalizados",
    "external.healthResult.Eventos de plataforma": "Eventos de plataforma",
    "external.healthResult.Objetos externos": "Objetos externos",
    "external.healthResult.Big objects": "Big objects",
    "external.healthResult.Personalizados": "Personalizados",
    "external.healthResult.Campos personalizados": "Campos personalizados",
    "external.healthResult.Objetos con \u2265 400 campos": "Objetos con \u2265 400 campos",
    "external.healthResult.Modelos abiertos": "Modelos abiertos",
    "external.healthResult.Logins (30 d\xEDas)": "Logins (30 d\xEDas)",
    "external.healthResult.Logins fallidos (30 d\xEDas)": "Logins fallidos (30 d\xEDas)",
    "external.healthResult.Usuarios": "Usuarios",
    "external.healthResult.Activos": "Activos",
    "external.healthResult.Inactivos": "Inactivos",
    "external.healthResult.Sin acceso en 90 d\xEDas": "Sin acceso en 90 d\xEDas",
    "external.healthResult.Usuarios activos": "Usuarios activos",
    "external.healthResult.Usuarios inactivos": "Usuarios inactivos",
    "external.healthResult.Licencia recuperable": "Licencia recuperable",
    "external.healthResult.Perfil": "Perfil",
    "external.healthResult.Permission set": "Permission set",
    "external.healthResult.Modify All Data": "Modify All Data",
    "external.healthResult.View All Data": "View All Data",
    "external.healthResult.Con Modify All Data": "Con Modify All Data",
    "external.healthResult.Con View All Data": "Con View All Data",
    "external.healthResult.Asignaciones activas": "Asignaciones activas",
    "external.healthResult.Named Credential": "Named Credential",
    "external.healthResult.Remote Site": "Remote Site",
    "external.healthResult.Named Credentials": "Named Credentials",
    "external.healthResult.Remote Sites": "Remote Sites",
    "external.healthResult.Endpoints sin HTTPS": "Endpoints sin HTTPS",
    "external.healthResult.Process Builder": "Process Builder",
    "external.healthResult.Pendiente de migrar a Flow": "Pendiente de migrar a Flow",
    "external.healthResult.Process Builder activos": "Process Builder activos",
    "external.healthResult.Flows inactivos": "Flows inactivos",
    "external.healthResult.API configurada": "API configurada",
    "external.healthResult.API m\xE1xima": "API m\xE1xima",
    "external.healthResult. l\xEDneas": " l\xEDneas",
    "external.healthResult.Recuento de campos sobre una muestra de 2000 campos personalizados.": "Recuento de campos sobre una muestra de 2000 campos personalizados."
  };
  var external_en = {
    "external.flowReview.elements": "Elements",
    "external.flowReview.resources": "Resources",
    "external.flowReview.changes": "Changes",
    "external.flowReview.findings": "Findings",
    "external.flowReview.fit": "Fit to view",
    "external.flowReview.goToStart": "Go to start",
    "external.flowReview.focus": "Isolate connections",
    "external.flowReview.vertical": "Vertical",
    "external.flowReview.horizontal": "Horizontal",
    "external.flowReview.arrange": "Auto arrange",
    "external.flowReview.diagram": "Flow diagram",
    "external.flowReview.noNodes": "This version has no nodes to draw.",
    "external.flowReview.graphError": "The diagram could not open. You can review this flow in Text.",
    "external.flowReview.clear": "Clear selection",
    "external.flowReview.selectElement": "Select a node or resource to inspect it.",
    "external.flowReview.incoming": "Incoming",
    "external.flowReview.outgoing": "Outgoing",
    "external.flowReview.references": "References",
    "external.flowReview.usedBy": "Used by",
    "external.flowReview.configuration": "Configuration",
    "external.flowReview.identity": "Element information",
    "external.flowReview.label": "Label",
    "external.flowReview.apiName": "API name",
    "external.flowReview.description": "Description",
    "external.flowReview.collapseAll": "Collapse all",
    "external.flowReview.showValue": "Show value",
    "external.flowReview.raw": "Element JSON",
    "external.flowReview.outcomes": "Decision outcomes",
    "external.flowReview.outcomeLabel": "Outcome label",
    "external.flowReview.outcomeApiName": "Outcome API name",
    "external.flowReview.outcomeInstructions": "Outcome instructions",
    "external.flowReview.onlyNewlyMet": "Only when the record changes to meet the criteria",
    "external.flowReview.decisionLogic": "Decision logic",
    "external.flowReview.conditions": "Conditions",
    "external.flowReview.entryConditions": "Entry conditions",
    "external.flowReview.entryFormula": "Entry condition formula",
    "external.flowReview.formula": "Formula",
    "external.flowReview.filters": "Filter records",
    "external.flowReview.logic": "Condition requirements",
    "external.flowReview.logicAnd": "All conditions are met (AND)",
    "external.flowReview.logicOr": "Any condition is met (OR)",
    "external.flowReview.field": "Field",
    "external.flowReview.resource": "Resource",
    "external.flowReview.variable": "Variable",
    "external.flowReview.parameter": "Parameter",
    "external.flowReview.value": "Value",
    "external.flowReview.object": "Object",
    "external.flowReview.trigger": "Trigger",
    "external.flowReview.recordTrigger": "Record trigger",
    "external.flowReview.record": "Record or record collection",
    "external.flowReview.updateExisting": "Update existing records",
    "external.flowReview.fieldValues": "Set field values",
    "external.flowReview.action": "Action",
    "external.flowReview.actionType": "Action type",
    "external.flowReview.calledFlow": "Called flow",
    "external.flowReview.collection": "Collection variable",
    "external.flowReview.iteration": "Direction",
    "external.flowReview.iterationAsc": "First item to last item",
    "external.flowReview.iterationDesc": "Last item to first item",
    "external.flowReview.dataType": "Data type",
    "external.flowReview.scale": "Decimal places",
    "external.flowReview.isCollection": "Is a collection",
    "external.flowReview.input": "Available for input",
    "external.flowReview.output": "Available for output",
    "external.flowReview.initialValue": "Initial value",
    "external.flowReview.expression": "Expression",
    "external.flowReview.sort": "Sort records",
    "external.flowReview.sortOrder": "Sort order",
    "external.flowReview.sortField": "Sort field",
    "external.flowReview.recordStorage": "Store records",
    "external.flowReview.recordCount": "How many records to store",
    "external.flowReview.countFirst": "Only the first record",
    "external.flowReview.countAll": "All records",
    "external.flowReview.countLimited": "Up to the specified limit",
    "external.flowReview.recordLimit": "Limit",
    "external.flowReview.automaticStorage": "Store automatically",
    "external.flowReview.outputVariable": "Output variable",
    "external.flowReview.recordIdVariable": "Variable for the record ID",
    "external.flowReview.storedFields": "Stored fields",
    "external.flowReview.assignNull": "Assign nulls when no records are found",
    "external.flowReview.storedFieldMappings": "Assign fields to variables",
    "external.flowReview.inputs": "Set input values",
    "external.flowReview.outputs": "Store output values",
    "external.flowReview.assignmentValues": "Set variable values",
    "external.flowReview.EqualTo": "Equals",
    "external.flowReview.NotEqualTo": "Does not equal",
    "external.flowReview.GreaterThan": "Greater than",
    "external.flowReview.GreaterThanOrEqualTo": "Greater than or equal to",
    "external.flowReview.LessThan": "Less than",
    "external.flowReview.LessThanOrEqualTo": "Less than or equal to",
    "external.flowReview.IsNull": "Is null",
    "external.flowReview.Contains": "Contains",
    "external.flowReview.StartsWith": "Starts with",
    "external.flowReview.EndsWith": "Ends with",
    "external.flowReview.Assign": "Equals",
    "external.flowReview.Add": "Add",
    "external.flowReview.Subtract": "Subtract",
    "external.flowReview.endPath": "Ends the path",
    "external.flowReview.yes": "Yes",
    "external.flowReview.no": "No",
    "external.flowReview.salesforce": "Salesforce layout",
    "external.flowReview.overview": "Flow overview",
    "external.flowReview.fault": "Fault path",
    "external.flowReview.next": "Next",
    "external.flowReview.otherwise": "Default outcome",
    "external.flowReview.nextValue": "Next item",
    "external.flowReview.noMoreValues": "After last item",
    "external.flowReview.start": "Start",
    "external.flowReview.actionCalls": "Actions",
    "external.flowReview.apexPluginCalls": "Apex plugins",
    "external.flowReview.assignments": "Assignments",
    "external.flowReview.collectionProcessors": "Collection processors",
    "external.flowReview.decisions": "Decisions",
    "external.flowReview.loops": "Loops",
    "external.flowReview.recordCreates": "Create records",
    "external.flowReview.recordDeletes": "Delete records",
    "external.flowReview.recordLookups": "Get records",
    "external.flowReview.recordRollbacks": "Roll back records",
    "external.flowReview.recordUpdates": "Update records",
    "external.flowReview.screens": "Screens",
    "external.flowReview.subflows": "Subflows",
    "external.flowReview.waits": "Waits",
    "external.flowReview.transforms": "Transforms",
    "external.flowReview.steps": "Steps",
    "external.flowReview.orchestratedStages": "Orchestration stages",
    "external.flowReview.customErrors": "Custom errors",
    "external.flowReview.dataLookups": "Data lookups",
    "external.flowReview.ends": "End nodes",
    "external.flowReview.groups": "Groups",
    "external.flowReview.experiments": "Experiments",
    "external.flowReview.variables": "Variables",
    "external.flowReview.constants": "Constants",
    "external.flowReview.formulas": "Formulas",
    "external.flowReview.textTemplates": "Text templates",
    "external.flowReview.choices": "Choices",
    "external.flowReview.dynamicChoiceSets": "Choice sets",
    "external.flowReview.stages": "Stages",
    "external.flowReview.customProperties": "Custom properties",
    "external.flowReview.exitRules": "Exit rules",
    "external.flowReview.collectionFilterCriteria": "Collection filters",
    "external.flowReview.processMetadataValues": "Process metadata",
    "external.flowPanel.title": "Flow Analyzer",
    "external.flowPanel.intro": "Review behavior and findings in one or two versions.",
    "external.flowPanel.mode": "Review",
    "external.flowPanel.single": "One version",
    "external.flowPanel.same": "Two versions in one org",
    "external.flowPanel.cross": "Across environments",
    "external.flowPanel.search": "Search by label or API name",
    "external.flowPanel.flow": "Flow",
    "external.flowPanel.choose": "Select a flow",
    "external.flowPanel.source": "Source",
    "external.flowPanel.target": "Target",
    "external.flowPanel.version": "Version",
    "external.flowPanel.view": "View",
    "external.flowPanel.visual": "Visual",
    "external.flowPanel.text": "Text",
    "external.flowPanel.elements": "Elements and resources",
    "external.flowPanel.changes": "Functional changes",
    "external.flowPanel.findings": "Analysis",
    "external.flowPanel.empty": "Select a flow to begin.",
    "external.flowPanel.emptyHint": "Pick a flow and version above to see its elements, connectors and findings as a diagram.",
    "external.flowPanel.noChanges": "No functional changes detected.",
    "external.flowPanel.noFindings": "No findings detected by the available rules.",
    "external.flowPanel.loading": "Loading\u2026",
    "external.flowPanel.selectOrg": "Select the source environment.",
    "external.flowPanel.selectRight": "Select the target environment as well.",
    "external.flowPanel.absent": "The flow does not exist in the target environment.",
    "external.flowPanel.NO_SID": "The session has expired or is unavailable. Reconnect the environment.",
    "external.flowPanel.FORBIDDEN": "Access to Flow metadata was denied.",
    "external.flowPanel.PROTECTED": "This version\u2019s metadata is protected.",
    "external.flowPanel.NOT_FOUND": "The selected version no longer exists.",
    "external.flowPanel.REQUEST_FAILED": "The flow could not be read. Check permissions and connection.",
    "external.flowPanel.ORG_MISSING": "The environment could not be found.",
    "external.flowPanel.fallback": "No active version: the latest version was selected.",
    "external.flowPanel.noVersions": "No versions available.",
    "external.flowPanel.added": "Added",
    "external.flowPanel.removed": "Removed",
    "external.flowPanel.modified": "Modified",
    "external.flowPanel.route": "Route changed",
    "external.flowPanel.new": "New",
    "external.flowPanel.resolved": "Resolved",
    "external.flowPanel.present": "In both",
    "external.flowPanel.recordInLoop": "Record read or write inside a loop",
    "external.flowPanel.missingTarget": "Connector with missing destination",
    "external.flowPanel.unreachable": "Unreachable element",
    "external.flowPanel.missingFault": "Operation without a fault path",
    "external.flowPanel.partial": "Partial interpretation",
    "external.flowPanel.partialWarning": "Some element types are only partially interpreted:",
    "external.flowPanel.details": "Details",
    "external.flowPanel.zoomIn": "Zoom in",
    "external.flowPanel.zoomOut": "Zoom out",
    "external.flowPanel.filter": "Search elements or resources",
    "external.flowPanel.noResults": "No results",
    "external.flowPanel.json": "View in text",
    "external.flowPanel.connections": "Connections",
    "external.flowPanel.evidence": "Evidence",
    "external.flowPanel.original": "Source",
    "external.flowPanel.modifiedSide": "Target",
    "external.flowPanel.reload": "Reload",
    "external.health.title": "Environment analysis",
    "external.health.back": "Back",
    "external.health.rerun": "Run analysis again",
    "external.health.loadingOrg": "Loading environment\u2026",
    "external.health.all": "All areas",
    "external.health.startKicker": "On-demand diagnostic",
    "external.health.startTitle": "Review your environment as it is now",
    "external.health.startText": "Run a structured review of capacity, configuration, automation, and security. Information is read directly from Salesforce and no record is changed.",
    "external.health.startAction": "Run diagnostic",
    "external.health.startNote": "No call is made until you confirm this action.",
    "external.health.readOnly": "Read only",
    "external.health.readOnlyDetail": "No change is made to the organization",
    "external.health.live": "Current data",
    "external.health.liveDetail": "No cache or yesterday\u2019s result",
    "external.health.selective": "Granular control",
    "external.health.selectiveDetail": "Each area can be rerun independently",
    "external.health.scopeTitle": "Included areas",
    "external.health.scopeText": "The run only reads areas available to your edition and permissions. Queries Salesforce does not allow are reported without stopping the rest of the diagnostic.",
    "external.health.infrastructure": "Infrastructure",
    "external.health.security": "Security",
    "external.health.operations": "Operations",
    "external.health.quality": "Code quality",
    "external.health.licensing": "Licensing",
    "external.health.automation": "Automation",
    "external.health.metadata": "Metadata",
    "external.health.instance": "Instance status",
    "external.health.limits": "Limits and storage",
    "external.health.healthCheck": "Security Health Check",
    "external.health.async": "Async jobs",
    "external.health.scheduled": "Scheduled Apex",
    "external.health.tests": "Apex coverage",
    "external.health.apiVersions": "API versions",
    "external.health.licenses": "License usage",
    "external.health.packages": "Installed packages",
    "external.health.automations": "Automations",
    "external.health.objects": "Objects overview",
    "external.health.sharing": "Sharing settings",
    "external.health.audit": "Setup Audit Trail",
    "external.health.signals": "Access activity",
    "external.health.hygiene": "Organization hygiene",
    "external.health.users": "Users and access",
    "external.health.highRisk": "High-risk permissions",
    "external.health.integrations": "Integrations and endpoints",
    "external.health.automationDebt": "Automation debt",
    "external.health.monitor": "Health Monitor",
    "external.health.analysing": "Analysing {done} of {total} areas\u2026",
    "external.health.complete": "Analysis complete: {done} areas queried.",
    "external.health.score": "Health score",
    "external.health.filter": "Filter areas",
    "external.health.filterRisks": "Filter risks, settings, or values\u2026",
    "external.health.moreRows": "{count} more in the table",
    "external.health.showAllRows": "Show {count} remaining",
    "external.health.showFewerRows": "Show fewer",
    "external.health.showSummary": "Open summary",
    "external.health.hideSummary": "Close summary",
    "external.health.pending": "Waiting to run.",
    "external.health.querying": "Querying\u2026",
    "external.health.retry": "Run again",
    "external.health.noData": "There is no data to show.",
    "external.health.noSession": "There is no active Salesforce session for this environment.",
    "external.health.requestFailed": "The query could not be completed.",
    "external.health.noOrg": "No environment was provided for analysis.",
    "external.health.contextFailed": "The environment could not be loaded.",
    "external.health.summary": "Executive summary",
    "external.health.actionItems": "signals to review",
    "external.health.unavailable": "areas with limited access",
    "external.health.criticalLimits": "critical limits",
    "external.health.coverage": "Apex coverage",
    "external.health.recentFailures": "async failures (7 days)",
    "external.health.scheduledErrors": "scheduled jobs with errors",
    "external.health.recommendation": "Priorities",
    "external.health.summaryClean": "There are no critical signals in the areas queried so far.",
    "external.health.summaryIncomplete": "The summary will complete once the queries finish.",
    "external.health.scoreNone": "Not calculated",
    "external.health.scoreNoneDetail": "Limits and coverage data are missing, so the score cannot be calculated.",
    "external.health.summaryUnmeasured": "No area could be queried: there is no data to assess the environment.",
    "external.health.summaryPartial": "{count} areas could not be queried. The assessment only covers the rest.",
    "external.health.areasMeasured": "areas measured",
    "external.health.areasUnavailable": "without data",
    "external.health.unauthorizedTitle": "Org not authorized",
    "external.health.unauthorizedText": "There is no active session for this org. Open Salesforce in a tab, sign in and run the diagnostic again.",
    "external.health.contextTitle": "Could not open the environment",
    "external.health.orgNotSavedTitle": "Org not saved",
    "external.health.orgNotSavedText": "This org is no longer saved in the extension. Add it again and open the analysis again.",
    "external.health.noOrgTitle": "No environment given",
    "external.health.contextText": "The environment information could not be retrieved. Check the connection and try again.",
    "external.health.sectionFailedTitle": "This area could not be queried",
    "external.health.sectionNoAccess": "No permission, or not available in this org.",
    "external.health.retryAll": "Retry",
    "external.health.emptyTitle": "No data in this area",
    "external.health.emptyText": "The query returned no results for this org.",
    "external.health_pdfReportText.cover": "Environment health report",
    "external.health_pdfReportText.coverSub": "Capacity, configuration, automation and security diagnostic",
    "external.health_pdfReportText.score": "Health score",
    "external.health_pdfReportText.scoreNone": "Not calculated",
    "external.health_pdfReportText.findings": "Priority findings",
    "external.health_pdfReportText.noFindings": "No priority findings were detected in the areas measured.",
    "external.health_pdfReportText.unmeasured": "Areas without data",
    "external.health_pdfReportText.contents": "Contents",
    "external.health_pdfReportText.areas": "Areas",
    "external.health_pdfReportText.measured": "measured",
    "external.health_pdfReportText.unavailable": "without data",
    "external.health_pdfReportText.rowsOf": "{shown} of {total} rows",
    "external.health_pdfReportText.page": "Page {page} of {pages}",
    "external.health_pdfReportText.footer": "Salesforce Org Compare \xB7 Report built from read-only queries; nothing was changed in the org.",
    "external.health_pdfReportText.severityBad": "Critical",
    "external.health_pdfReportText.severityWarn": "Attention",
    "external.health_pdfReportText.severityGood": "OK",
    "external.health_pdfReportText.environmentCol": "Environment",
    "external.health_pdfReportText.noDataArea": "This area returned no data.",
    "external.logiConversation.archived": "Archived",
    "external.logiConversation.archive": "Archive",
    "external.logiConversation.restore": "Restore",
    "external.logiConversation.edit": "Edit and resend",
    "external.logiConversation.revisedChat": "Revision",
    "external.logiConversation.compare": "Compare answers",
    "external.logiConversation.use": "Use this answer",
    "external.logiConversation.answer": "Answer",
    "external.logiConversation.stopped": "Response stopped",
    "external.logiConversation.resume": "Continue",
    "external.logiConversation.attach": "Attach files",
    "external.logiConversation.drop": "Drop files to preview",
    "external.logiConversation.filesHelp": "Review the excerpt that will be sent. You can edit it before attaching.",
    "external.logiConversation.someSkipped": "Unsupported files or files beyond the limit were skipped.",
    "external.logiConversation.previousExcerpt": "Previous excerpt",
    "external.logiConversation.nextExcerpt": "Next excerpt",
    "external.logiConversation.remove": "Remove",
    "external.logiConversation.close": "Close",
    "external.logiConversation.guide": "Logi guide",
    "external.logiConversation.context": "Context",
    "external.logiConversation.contextCurrent": "Current context",
    "external.logiConversation.contextPartial": "Partial context",
    "external.logiConversation.contextHistorical": "Historical context",
    "external.logiConversation.contextUnavailable": "The tool has no data for this question yet.",
    "external.logiConversation.contextPending": "Tool context is prepared when you send a message.",
    "external.logiConversation.contextOmitted": "Record values were omitted or part of the context was shortened.",
    "external.logiConversation.recordPolicy": "Record values for the provider",
    "external.logiConversation.recordOff": "Schema and counts only",
    "external.logiConversation.recordAsk": "Ask before sharing a sample",
    "external.logiConversation.recordShare": "Share masked sample",
    "external.logiConversation.recordRevoke": "Revoke consent for this conversation",
    "external.logiConversation.recordChanged": "Record sharing permission changed. You can resend your question with the current context.",
    "external.logiConversation.recordHistory": "Review sharing permission in the original tool to use this answer as context.",
    "external.logiConversation.quickWorkflow": "Opens a workflow",
    "external.logiConversation.quickDraft": "Prepares a draft",
    "external.logiConversation.quickEdit": "Edit quick action",
    "external.logiConversation.tooLarge": "The file exceeds the limit.",
    "external.logiConversation.editDraft": "Sending will open a revised conversation.",
    "external.inject.sfInject.debugLogOpenViewer.button": "Open in SFOC",
    "external.inject.sfInject.cacheReload.button": "Clear cache and reload",
    "external.inject.sfInject.cacheReload.error": "Could not clear the cache and reload this tab. Try again.",
    "external.inject.sfInject.cacheReload.permissionRequired": "Grant Chrome permission in Settings \u2192 Salesforce UI to clear the cache.",
    "external.inject.sfInject.cacheReload.pageChanged": "The Salesforce page changed. Select Clear cache and reload on the current page.",
    "external.inject.sfInject.cacheReload.reloadFailed": "Salesforce cache was cleared, but Chrome could not reload the tab.",
    "external.inject.sfInject.objectPermissionAnalysis.button": "Analyze permissions",
    "external.inject.sfInject.objectPermissionAnalysis.pageChanged": "The Setup page changed. Select Analyze permissions on the current object or field.",
    "external.inject.sfInject.objectPermissionAnalysis.noSession": "The organization has no active Salesforce session in this Chrome profile.",
    "external.inject.sfInject.objectPermissionAnalysis.orgNotSaved": "Save this organization in Salesforce Org Compare to analyze its permissions.",
    "external.inject.sfInject.objectPermissionAnalysis.resourceNotFound": "The object or field could not be found in this organization.",
    "external.inject.sfInject.objectPermissionAnalysis.openError": "Could not open permission analysis. Try again.",
    "external.inject.sfInject.debugLogOpenViewer.ariaOpen": "Open debug log in Salesforce Org Compare",
    "external.inject.sfInject.debugLogOpenViewer.errorNoSession": "Session unavailable. Sign in to Salesforce.",
    "external.inject.sfInject.debugLogOpenViewer.errorOpen": "Could not open log in SFOC.",
    "external.inject.sfInject.debugLogOpenViewer.errorOrgNotSaved": "Org not saved in SFOC.",
    "external.inject.sfInject.common.openToolError": "Could not open the tool in SFOC.",
    "external.inject.sfInject.common.quickLinksSettingsError": "Could not open the Quick Links settings.",
    "external.inject.sfInject.recordViewer.noRecord": "Open a Salesforce record to use View All Data & Editor.",
    "external.inject.sfInject.recordViewer.openError": "Could not open View All Data & Editor.",
    "external.inject.sfInject.common.extensionReloaded": "The extension was updated or restarted. Reload the Salesforce page and try again.",
    "external.inject.sfInject.userTraceFlags.filterLabel": "Only active or expired within the last 30 min",
    "external.inject.sfInject.userTraceFlags.badgeExpired": "Expired",
    "external.inject.sfInject.userTraceFlags.extend": "Extend 15 min",
    "external.inject.sfInject.userTraceFlags.reactivate": "Reactivate 15 min",
    "external.inject.sfInject.userTraceFlags.ariaExtend": "Extend the trace by 15 minutes",
    "external.inject.sfInject.userTraceFlags.ariaReactivate": "Reactivate the trace for 15 minutes",
    "external.inject.sfInject.userTraceFlags.extending": "Extending trace\u2026",
    "external.inject.sfInject.userTraceFlags.extendOk": "Trace extended by 15 minutes.",
    "external.inject.sfInject.userTraceFlags.reactivateOk": "Trace reactivated for 15 minutes.",
    "external.inject.sfInject.userTraceFlags.extendError": "Could not extend the trace.",
    "external.inject.sfInject.userTraceFlags.extendMaxWindow": "The trace already reaches the 24-hour maximum.",
    "external.inject.sfInject.userTraceFlags.errorNoSession": "Session unavailable. Sign in to Salesforce.",
    "external.inject.sfInject.userTraceFlags.errorOrgNotSaved": "Org not saved in SFOC.",
    "external.inject.sfInject.userTraceFlags.emptyFiltered": "No traces match the current filter.",
    "external.inject.sfInject.deployStatus.toggleOpen": "Show failed deployment details",
    "external.inject.sfInject.deployStatus.toggleClose": "Hide failed deployment details",
    "external.inject.sfInject.deployStatus.loading": "Loading deployment details\u2026",
    "external.inject.sfInject.deployStatus.retry": "Retry",
    "external.inject.sfInject.deployStatus.empty": "Salesforce returned no details for this deployment.",
    "external.inject.sfInject.deployStatus.components": "Component failures",
    "external.inject.sfInject.deployStatus.tests": "Test failures",
    "external.inject.sfInject.deployStatus.globalError": "General error",
    "external.inject.sfInject.deployStatus.coverageWarnings": "Coverage warnings",
    "external.inject.sfInject.deployStatus.apiName": "API Name",
    "external.inject.sfInject.deployStatus.type": "Type",
    "external.inject.sfInject.deployStatus.line": "Line",
    "external.inject.sfInject.deployStatus.column": "Column",
    "external.inject.sfInject.deployStatus.errorMessage": "Error Message",
    "external.inject.sfInject.deployStatus.apexClass": "Apex Class",
    "external.inject.sfInject.deployStatus.testMethod": "Test Method",
    "external.inject.sfInject.deployStatus.stackTrace": "Stack Trace",
    "external.inject.sfInject.deployStatus.time": "Time",
    "external.inject.sfInject.deployStatus.openApex": "Ctrl+click to open in SFOC",
    "external.inject.sfInject.deployStatus.errorNoSession": "Session unavailable. Sign in to Salesforce.",
    "external.inject.sfInject.deployStatus.errorOrgNotSaved": "Org not saved in SFOC.",
    "external.inject.sfInject.deployStatus.errorOpenApex": "Could not open the Apex class in SFOC.",
    "external.inject.sfInject.deployStatus.errorLoad": "Could not load deployment details.",
    "external.inject.sfInject.deployDetailSource.orgLabel": "Org used to open source",
    "external.inject.sfInject.deployDetailSource.noOrgs": "No connected organizations",
    "external.inject.sfInject.deployDetailSource.chooseOrg": "Select an organization",
    "external.inject.sfInject.deployDetailSource.selectOrg": "Select an organization to open source.",
    "external.inject.sfInject.deployDetailSource.openHint": "Ctrl/Cmd+click to open in SFOC",
    "external.inject.sfInject.deployDetailSource.noSession": "The selected organization has no active session.",
    "external.inject.sfInject.deployDetailSource.orgNotSaved": "The selected organization is no longer saved in SFOC.",
    "external.inject.sfInject.deployDetailSource.classNotFound": "The Apex class does not exist in the selected organization.",
    "external.inject.sfInject.deployDetailSource.openError": "Could not open the Apex class in SFOC.",
    "external.setupPalette.title": "Salesforce Setup palette",
    "external.setupPalette.search": "Search Setup, Quick links, tools, scripts, or files\u2026",
    "external.setupPalette.searchLabel": "Search Salesforce Setup palette",
    "external.setupPalette.hint": "\u2191\u2193 navigate \xB7 Enter open \xB7 Esc close",
    "external.setupPalette.noResults": "No results.",
    "external.setupPalette.loadingFiles": "Searching environment files\u2026",
    "external.setupPalette.setup": "Salesforce Setup",
    "external.setupPalette.users": "Users",
    "external.setupPalette.active": "Active",
    "external.setupPalette.inactive": "Inactive",
    "external.setupPalette.openUser": "Open user",
    "external.setupPalette.loginAs": "Login As",
    "external.setupPalette.viewUser": "View user",
    "external.setupPalette.loginCurrent": "Login As in this tab",
    "external.setupPalette.loginNew": "Login As in a new tab",
    "external.setupPalette.loginIncognito": "Login As in incognito",
    "external.setupPalette.summary": "Summary",
    "external.setupPalette.permissionSets": "Permission Sets",
    "external.setupPalette.permissionGroups": "Permission Set Groups",
    "external.setupPalette.logs": "Logs",
    "external.setupPalette.close": "Close",
    "external.setupPalette.copyId": "Copy ID",
    "external.setupPalette.copied": "Copied.",
    "external.setupPalette.name": "Name",
    "external.setupPalette.username": "Username",
    "external.setupPalette.email": "Email",
    "external.setupPalette.alias": "Alias",
    "external.setupPalette.federation": "Federation Identifier",
    "external.setupPalette.profile": "Profile",
    "external.setupPalette.role": "Role",
    "external.setupPalette.userType": "User type",
    "external.setupPalette.language": "Language",
    "external.setupPalette.locale": "Locale",
    "external.setupPalette.timeZone": "Time zone",
    "external.setupPalette.lastLogin": "Last login",
    "external.setupPalette.created": "Created",
    "external.setupPalette.userId": "User ID",
    "external.setupPalette.available": "Available",
    "external.setupPalette.assigned": "Assigned",
    "external.setupPalette.filter": "Filter",
    "external.setupPalette.assign": "Assign \u2192",
    "external.setupPalette.remove": "\u2190 Remove",
    "external.setupPalette.direct": "Direct",
    "external.setupPalette.inherited": "Inherited from group",
    "external.setupPalette.empty": "No items.",
    "external.setupPalette.loading": "Loading\u2026",
    "external.setupPalette.done": "Updated.",
    "external.setupPalette.partial": "Partial update; review the items.",
    "external.setupPalette.confirmRemove": "Remove the selected assignments?",
    "external.setupPalette.debugLevel": "Debug Level",
    "external.setupPalette.expires": "Expires",
    "external.setupPalette.activate": "Enable logs",
    "external.setupPalette.renew": "Renew",
    "external.setupPalette.changeLevel": "Change Debug Level",
    "external.setupPalette.deactivate": "Disable",
    "external.setupPalette.openLogs": "Open Debug Logs",
    "external.setupPalette.trace_none": "Logs not configured",
    "external.setupPalette.trace_active": "Logs active",
    "external.setupPalette.trace_soon": "Logs expire soon",
    "external.setupPalette.trace_expired": "Logs expired",
    "external.setupPalette.unavailable": "Unavailable",
    "external.setupPalette.error": "The operation could not be completed.",
    "external.setupPalette.incognitoAuth": "If Salesforce requests authentication in incognito, sign in as an administrator and Login As will continue automatically.",
    "external.setupPalette.INCOGNITO_NOT_ENABLED": "Enable \u201CAllow in incognito\u201D in the extension settings.",
    "external.setupPalette.USER_INACTIVE": "Login As is unavailable for an inactive user.",
    "external.setupPalette.quickLinks": "Environment Quick links",
    "external.setupPalette.tools": "SFOC tools",
    "external.setupPalette.scripts": "Scripts",
    "external.setupPalette.savedScripts": "Saved Apex scripts",
    "external.setupPalette.savedFiles": "Environment files",
    "external.setupPalette.openInNewTab": "Open in a new tab",
    "external.setupPalette.anonymousApex": "Open Anonymous Apex in SFOC",
    "external.setupPalette.openError": "The selected item could not be opened in SFOC.",
    "external.userManagement.summary": "Summary",
    "external.userManagement.permissionSets": "Permission Sets",
    "external.userManagement.permissionGroups": "Permission Set Groups",
    "external.userManagement.publicGroups": "Public groups",
    "external.userManagement.logs": "Logs",
    "external.userManagement.identity": "Identity",
    "external.userManagement.organization": "Organization",
    "external.userManagement.preferences": "Preferences",
    "external.userManagement.inactive": "Inactive",
    "external.userManagement.name": "Name",
    "external.userManagement.username": "Username",
    "external.userManagement.userId": "User ID",
    "external.userManagement.email": "Email",
    "external.userManagement.alias": "Alias",
    "external.userManagement.federation": "Federation Identifier",
    "external.userManagement.profile": "Profile",
    "external.userManagement.role": "Role",
    "external.userManagement.userType": "User type",
    "external.userManagement.language": "Language",
    "external.userManagement.locale": "Locale",
    "external.userManagement.timeZone": "Time zone",
    "external.userManagement.lastLogin": "Last login",
    "external.userManagement.created": "Created",
    "external.userManagement.copy": "Copy",
    "external.userManagement.copied": "Copied to clipboard.",
    "external.userManagement.open": "Open in Salesforce",
    "external.userManagement.close": "Close",
    "external.userManagement.refresh": "Refresh",
    "external.userManagement.retry": "Retry",
    "external.userManagement.cancel": "Cancel",
    "external.userManagement.save": "Save",
    "external.userManagement.administration": "Administration",
    "external.userManagement.editUser": "Edit user",
    "external.userManagement.setPassword": "Set password",
    "external.userManagement.password": "New password",
    "external.userManagement.passwordConfirm": "Confirm password",
    "external.userManagement.passwordHint": "The password is sent only for this action and is never stored in SFOC.",
    "external.userManagement.passwordMismatch": "Passwords do not match or are shorter than 8 characters.",
    "external.userManagement.passwordChanged": "Password updated. Salesforce regenerates the security token and emails it to the user.",
    "external.userManagement.analyzePermissions": "View effective permissions",
    "external.userManagement.securityToken": "Security token",
    "external.userManagement.securityTokenHint": "When the password changes, Salesforce regenerates the token and emails it to the user.",
    "external.userManagement.securityTokenUnavailable": "The security token cannot be queried or resent through the API. Change the password so Salesforce generates and emails a new one; API Only users are a Salesforce exception.",
    "external.userManagement.permissionPresets": "Permission presets",
    "external.userManagement.permissionPresetsHint": "Save this user's direct Permission Sets and Permission Set Groups to apply them in bulk to other users in this environment.",
    "external.userManagement.noPermissionPresets": "No saved presets.",
    "external.userManagement.savePreset": "Save assignments as preset",
    "external.userManagement.applyPreset": "Apply preset",
    "external.userManagement.permissionPresetName": "Permission preset name:",
    "external.userManagement.permissionPresetEmpty": "This user has no direct assignments to save as a preset.",
    "external.userManagement.permissionPresetSaved": "Permission preset saved.",
    "external.userManagement.permissionPresetApplied": "Permission preset applied.",
    "external.userManagement.applyPresetConfirm": "Apply preset \xAB{name}\xBB to this user? Its Permission Sets and Permission Set Groups will be added.",
    "external.userManagement.assigned": "Assigned",
    "external.userManagement.add": "Add",
    "external.userManagement.available": "Available",
    "external.userManagement.assign": "Assign",
    "external.userManagement.remove": "Remove",
    "external.userManagement.search": "Search by name or API Name",
    "external.userManagement.selected": "selected",
    "external.userManagement.direct": "Direct",
    "external.userManagement.viaGroup": "Via group",
    "external.userManagement.viaProfile": "Via profile",
    "external.userManagement.inheritedHint": "Managed from its source group or profile.",
    "external.userManagement.removalHint": "Only the direct assignment will be removed. Access through groups or the profile can remain.",
    "external.userManagement.effectiveHint": "Components show the assignment source. Effective access also depends on muting, session activation and licenses.",
    "external.userManagement.emptyAssigned": "No assignments.",
    "external.userManagement.emptyAvailable": "No available results.",
    "external.userManagement.emptyGroups": "No public groups found in the relationships examined.",
    "external.userManagement.confirmRemove": "Remove the selected direct assignments?",
    "external.userManagement.confirmDisable": "Disable logs for this user?",
    "external.userManagement.loadMore": "Load more",
    "external.userManagement.loading": "Loading\u2026",
    "external.userManagement.saving": "Applying changes\u2026",
    "external.userManagement.done": "Changes applied.",
    "external.userManagement.partial": "Some items could not be updated. You can retry them.",
    "external.userManagement.partialData": "This information is partial. Some relationships could not be inspected.",
    "external.userManagement.apiName": "API Name",
    "external.userManagement.origin": "Source",
    "external.userManagement.status": "Status",
    "external.userManagement.license": "License",
    "external.userManagement.alreadyAssigned": "Already assigned",
    "external.userManagement.noRole": "No role",
    "external.userManagement.unavailable": "Unavailable",
    "external.userManagement.groupsIntro": "Public groups and membership reasons",
    "external.userManagement.membership": "View reasons",
    "external.userManagement.directMember": "Direct membership",
    "external.userManagement.nestedMember": "Through a nested group",
    "external.userManagement.roleMember": "Through a role",
    "external.userManagement.user": "User",
    "external.userManagement.groupsScope": "Includes direct membership, nested groups and roles. This is not a complete access evaluation: territories, dynamic rules and hierarchy access may require review in Salesforce.",
    "external.userManagement.trace_none": "Logs not configured",
    "external.userManagement.trace_active": "Logs active",
    "external.userManagement.trace_soon": "Logs expire soon",
    "external.userManagement.trace_expired": "Logs expired",
    "external.userManagement.trace_scheduled": "Logs scheduled",
    "external.userManagement.debugLevel": "Debug Level",
    "external.userManagement.duration": "Duration",
    "external.userManagement.minutes": "minutes",
    "external.userManagement.start": "Start",
    "external.userManagement.expires": "Expiration",
    "external.userManagement.remaining": "Time remaining",
    "external.userManagement.traceId": "Trace Flag ID",
    "external.userManagement.activate": "Enable logs",
    "external.userManagement.renew": "Renew",
    "external.userManagement.changeLevel": "Save Debug Level",
    "external.userManagement.deactivate": "Disable",
    "external.userManagement.openLogs": "Open Debug Logs",
    "external.userManagement.openTrace": "Open Trace Flag",
    "external.userManagement.expired": "Expired",
    "external.userManagement.notStarted": "Not started",
    "external.userManagement.noLevels": "No Debug Levels available. Configure one in Salesforce, then refresh.",
    "external.userManagement.loginAs": "Login As",
    "external.userManagement.loginCurrent": "In this tab",
    "external.userManagement.loginNew": "In a new tab",
    "external.userManagement.loginIncognito": "In incognito",
    "external.userManagement.incognitoAuth": "A separate incognito window has opened. If Salesforce requests authentication, sign in as an administrator and the Login As flow will continue automatically.",
    "external.userManagement.loginOpened": "The Login As flow has opened; Salesforce will check whether login is allowed.",
    "external.userManagement.updated": "Updated",
    "external.userManagement.groupUpdating": "Recalculating",
    "external.userManagement.groupOutdated": "Recalculation required",
    "external.userManagement.groupFailed": "Recalculation failed",
    "external.userManagement.errors.API_ERROR": "Salesforce could not complete the operation. Retry or review the user in Salesforce.",
    "external.userManagement.errors.ORG_READ_ONLY": "This organization is protected as read-only.",
    "external.userManagement.errors.WRITE_NOT_ALLOWED": "This organization does not allow this write.",
    "external.userManagement.errors.FORBIDDEN": "This tab does not belong to the requested organization.",
    "external.userManagement.errors.DISABLED": "The integration is disabled.",
    "external.userManagement.errors.NO_SID": "The session expired or is unavailable. Sign in to Salesforce, then refresh.",
    "external.userManagement.errors.ORG_NOT_SAVED": "Save this organization in SFOC first.",
    "external.userManagement.errors.INVALID_REQUEST": "The request contains an invalid identifier or value.",
    "external.userManagement.errors.USER_NOT_FOUND": "User not found.",
    "external.userManagement.errors.USER_INACTIVE": "This action is unavailable for an inactive user.",
    "external.userManagement.errors.NOT_OWNER": "The assignment does not belong to this user or permission type.",
    "external.userManagement.errors.INHERITED": "This assignment is managed through its group or profile.",
    "external.userManagement.errors.GROUP_NOT_READY": "This group is not ready for assignment. Wait for recalculation and refresh.",
    "external.userManagement.errors.DUPLICATE": "The permission is already assigned.",
    "external.userManagement.errors.LICENSE": "The user license does not allow this assignment.",
    "external.userManagement.errors.DEPENDENCY": "Salesforce detected a dependency. Review it before retrying.",
    "external.userManagement.errors.MANAGED_PACKAGE": "A managed package restricts this operation.",
    "external.userManagement.errors.INSUFFICIENT_ACCESS": "You do not have sufficient administrative permissions.",
    "external.userManagement.errors.MAX_WINDOW": "The trace has reached the 24-hour limit.",
    "external.userManagement.errors.TRACE_NOT_FOUND": "The trace no longer exists or belongs to another user.",
    "external.userManagement.errors.NO_DEBUG_LEVEL": "Select an available Debug Level.",
    "external.userManagement.errors.INCOGNITO_NOT_ENABLED": "Enable \u201CAllow in incognito\u201D in the extension settings.",
    "external.userManagement.errors.INCOGNITO_AUTH_REQUIRED": "Sign in as an administrator inside incognito.",
    "external.userManagement.errors.LOGIN_AS_NOT_AVAILABLE": "Salesforce does not allow this Login As flow in the current context.",
    "external.userManagement.errors.EXTENSION_CONTEXT_INVALIDATED": "The extension was updated. Reload this Salesforce page.",
    "external.health_summaryDetailText.details": "View diagnosis",
    "external.health_summaryDetailText.closeDetails": "Hide diagnosis",
    "external.health_summaryDetailText.actionDetail": "Priorities detected during the analysis.",
    "external.health_summaryDetailText.accessDetail": "Queries that could not complete because of availability or permissions.",
    "external.health_summaryDetailText.limitsDetail": "Limits to review before they reach the critical threshold.",
    "external.health_summaryDetailText.coverageDetail": "Coverage and the latest Apex test run status.",
    "external.health_summaryDetailText.clean": "No pending actions were detected.",
    "external.health_summaryDetailText.noAccess": "There are no areas with limited access.",
    "external.health_summaryDetailText.noCritical": "No critical limits were detected.",
    "external.health_summaryDetailText.coverageOk": "Coverage does not require a priority action.",
    "external.health_summaryDetailText.review": "Review detail",
    "external.health_pdfText.title": "Environment analysis document",
    "external.health_pdfText.generated": "Generated on",
    "external.health_pdfText.environment": "Environment information",
    "external.health_pdfText.name": "Name",
    "external.health_pdfText.instance": "Instance",
    "external.health_pdfText.api": "API version",
    "external.health_pdfText.summary": "Executive summary",
    "external.health_pdfText.detail": "Analysis detail",
    "external.health_pdfText.metrics": "Metrics",
    "external.health_pdfText.chart": "Distribution",
    "external.health_pdfText.data": "Detailed data",
    "external.health_pdfText.note": "Note",
    "external.health_pdfText.noData": "No data available",
    "external.health_pdfText.export": "Generate PDF document",
    "external.health_pdfText.exporting": "Generating PDF\u2026",
    "external.health_pdfText.error": "The PDF could not be generated.",
    "external.health_pdfReportText.title": "Environment analysis document",
    "external.health_pdfReportText.generated": "Generated on",
    "external.health_pdfReportText.environment": "Environment information",
    "external.health_pdfReportText.name": "Name",
    "external.health_pdfReportText.instance": "Instance",
    "external.health_pdfReportText.api": "API version",
    "external.health_pdfReportText.orgId": "Organization ID",
    "external.health_pdfReportText.summary": "Executive summary",
    "external.health_pdfReportText.detail": "Analysis detail",
    "external.health_pdfReportText.metrics": "Metrics",
    "external.health_pdfReportText.chart": "Distribution",
    "external.health_pdfReportText.data": "Detailed data",
    "external.health_pdfReportText.note": "Note",
    "external.health_pdfReportText.noData": "No data available",
    "external.health_pdfReportText.value": "Value",
    "external.health_pdfReportText.export": "Generate PDF document",
    "external.health_pdfReportText.exporting": "Generating PDF\u2026",
    "external.health_pdfReportText.error": "The PDF could not be generated.",
    "external.health_pdfReportText.condensed": "The detail has been condensed to keep the report within 15 pages.",
    "external.health_pdfReportText.showing": "Showing {shown} of {total} rows.",
    "external.logiGuide.text0": "Ask and attach files",
    "external.logiGuide.text1": "Open Ask Logi from the panel you are working in. Logi uses the active org and tool as context. You can also open it with Ctrl+Shift+L (Cmd+Shift+L on macOS).",
    "external.logiGuide.text2": "Write",
    "external.logiGuide.text3": "Say what you want to find out and which component or result you want to review. Press Enter to send or Shift+Enter for a new line.",
    "external.logiGuide.text4": "Attach",
    "external.logiGuide.text5": "Use the paperclip or drop images, logs, CSV or text into the chat. Review and, if needed, trim the excerpt before sending.",
    "external.logiGuide.text6": "Quick actions and workflows",
    "external.logiGuide.text7": "Open the wrench menu next to the message box. Quick actions shows suggestions for the active panel. In Workflows, choose a card and answer in chat or use the Salesforce selectors.",
    "external.logiGuide.text8": "Investigate an error",
    "external.logiGuide.text9": "Paste an error, attach a log or pick a log from the org. Open the references to check the evidence.",
    "external.logiGuide.text10": "Compare orgs",
    "external.logiGuide.text11": "Choose the source org, target org and metadata type. You can filter the differences by object, team or deployment.",
    "external.logiGuide.text12": "Analyze impact",
    "external.logiGuide.text13": "Select a field, class, Flow or permission set. Review the references found and the checks still outstanding.",
    "external.logiGuide.text14": "Prepare a deployment",
    "external.logiGuide.text15": "Select the members and review the manifest and tests. Confirm validation to check its status later.",
    "external.logiGuide.text16": "Diagnose permissions",
    "external.logiGuide.text17": "Choose a user, object and action. Add a field or record if the diagnosis calls for it.",
    "external.logiGuide.text18": "Draft an Apex test",
    "external.logiGuide.text19": "Choose the class and review the generated code. You can open the draft in a separate editor tab.",
    "external.logiGuide.text20": "Review what is sent",
    "external.logiGuide.text21": "Choose Gather evidence and open What will be sent to review the payload before sending it to the provider.",
    "external.logiGuide.text22": "Stop a workflow",
    "external.logiGuide.text23": "Press the square button next to the message box to return to regular chat. If Salesforce already received a validation, you can still check its status.",
    "external.logiGuide.text24": "Review messages and answers",
    "external.logiGuide.text25": "Edit and resend",
    "external.logiGuide.text26": "Press the pencil below your message. Edit the text and send it to open a revised conversation.",
    "external.logiGuide.text27": "Regenerate and compare",
    "external.logiGuide.text28": "Regenerate an answer to get another version. Use Compare answers to review the versions and choose which one to show in chat.",
    "external.logiGuide.text29": "Stop and resume",
    "external.logiGuide.text30": "Press Stop while Logi is responding. If a partial answer was saved, use Continue to resume from that point.",
    "external.logiGuide.text31": "Access, approvals and models",
    "external.logiGuide.text32": "Org access",
    "external.logiGuide.text33": "Open the access settings beside the message box to control whether Logi can read Salesforce, edit locally or request execution in the selected org.",
    "external.logiGuide.text34": "Before execution",
    "external.logiGuide.text35": "Check the target org, action and preview in the approval. Autonomy follows the permissions and environment. Validating a package from Workflows requires confirmation and uses checkOnly.",
    "external.logiGuide.text36": "Model and data",
    "external.logiGuide.text37": "Use the picker to choose a provider and model. Open Context in the header to see the tool, orgs and prepared data. If Access permits sharing records, you can preview a masked sample and revoke consent from Context.",
    "external.logiGuide.text38": "History and export",
    "external.logiGuide.text39": "Manage conversations",
    "external.logiGuide.text40": "Open chat history to reopen, pin, rename or archive a conversation. You can restore chats from Archived.",
    "external.logiGuide.text41": "Save material",
    "external.logiGuide.text42": "Use Create document on an answer. Review the preview and choose a download format.",
    "external.quickAction.success": "Record Quick Action \u201C{name}\u201D completed successfully.",
    "external.quickAction.running": "Running\u2026",
    "external.quickAction.runningAction": "Running Record Quick Action\u2026",
    "external.quickAction.failed": "The Record Quick Action could not be completed.",
    "external.quickAction.configure": "Configure Record Quick Action",
    "external.quickAction.configureFailed": "The Record Quick Action configuration could not be opened.",
    "external.healthResult.Dato": "Data",
    "external.healthResult.Valor": "Value",
    "external.healthResult.Organizaci\xF3n": "Organization",
    "external.healthResult.Instancia": "Instance",
    "external.healthResult.Tipo": "Type",
    "external.healthResult.L\xEDmite": "Limit",
    "external.healthResult.Usado": "Used",
    "external.healthResult.Restante": "Remaining",
    "external.healthResult.M\xE1ximo": "Maximum",
    "external.healthResult.% uso": "% used",
    "external.healthResult.M\xE9trica": "Metric",
    "external.healthResult.Inicio": "Start",
    "external.healthResult.Fin": "End",
    "external.healthResult.Grupo": "Group",
    "external.healthResult.Ajuste": "Setting",
    "external.healthResult.Nivel": "Level",
    "external.healthResult.Valor org.": "Org value",
    "external.healthResult.Est\xE1ndar": "Standard",
    "external.healthResult.Estado": "Status",
    "external.healthResult.Cantidad": "Count",
    "external.healthResult.Clase / trigger": "Class / trigger",
    "external.healthResult.Cubiertas": "Covered",
    "external.healthResult.No cubiertas": "Uncovered",
    "external.healthResult.Cobertura": "Coverage",
    "external.healthResult.Versi\xF3n API": "API version",
    "external.healthResult.Componentes": "Components",
    "external.healthResult.Licencia": "License",
    "external.healthResult.Usadas": "Used",
    "external.healthResult.Total": "Total",
    "external.healthResult.Paquete": "Package",
    "external.healthResult.Namespace": "Namespace",
    "external.healthResult.Versi\xF3n": "Version",
    "external.healthResult.Beta": "Beta",
    "external.healthResult.Automatizaci\xF3n": "Automation",
    "external.healthResult.API name": "API name",
    "external.healthResult.Etiqueta": "Label",
    "external.healthResult.Personalizable": "Customizable",
    "external.healthResult.Modelo de compartici\xF3n": "Sharing model",
    "external.healthResult.Fecha": "Date",
    "external.healthResult.Usuario": "User",
    "external.healthResult.Acci\xF3n": "Action",
    "external.healthResult.Secci\xF3n": "Section",
    "external.healthResult.Detalle": "Detail",
    "external.healthResult.Se\xF1al": "Signal",
    "external.healthResult.Indicador": "Indicator",
    "external.healthResult.S\xED": "Yes",
    "external.healthResult.No": "No",
    "external.healthResult.Activo": "Active",
    "external.healthResult.Inactivo": "Inactive",
    "external.healthResult.V\xE1lidas": "Valid",
    "external.healthResult.No v\xE1lidas": "Invalid",
    "external.healthResult.Configuradas": "Configured",
    "external.healthResult.No disponible": "Not available",
    "external.healthResult.Consultas correctas": "Successful queries",
    "external.healthResult.L\xEDmites medidos": "Limits measured",
    "external.healthResult.Cr\xEDticos \u2265 90%": "Critical \u2265 90%",
    "external.healthResult.Avisos \u2265 75%": "Warnings \u2265 75%",
    "external.healthResult.M\xE9tricas disponibles": "Available metrics",
    "external.healthResult.Puntuaci\xF3n": "Score",
    "external.healthResult.Riesgos": "Risks",
    "external.healthResult.Estados": "Statuses",
    "external.healthResult.Fallidos / abortados": "Failed / aborted",
    "external.healthResult.Fallidos / abortados (7 d\xEDas)": "Failed / aborted (7 days)",
    "external.healthResult.Jobs": "Jobs",
    "external.healthResult.Con error": "With errors",
    "external.healthResult.Cobertura global": "Overall coverage",
    "external.healthResult.\xDAltimo run": "Latest run",
    "external.healthResult.Fallos \xFAltimo run": "Latest run failures",
    "external.healthResult.API m\xE1s reciente usada": "Latest API version used",
    "external.healthResult.Tipos": "Types",
    "external.healthResult.Licencias usadas": "Licenses used",
    "external.healthResult.Paquetes": "Packages",
    "external.healthResult.Licencias de paquete/PSL": "Package / PSL licenses",
    "external.healthResult.Licencias \u2265 90%": "Licenses \u2265 90%",
    "external.healthResult.Flows": "Flows",
    "external.healthResult.Triggers": "Triggers",
    "external.healthResult.Workflow rules": "Workflow rules",
    "external.healthResult.Objetos": "Objects",
    "external.healthResult.Custom objects": "Custom objects",
    "external.healthResult.Eventos mostrados": "Events shown",
    "external.healthResult.Estados de login": "Login statuses",
    "external.healthResult.Connected apps": "Connected apps",
    "external.healthResult.Clases no v\xE1lidas": "Invalid classes",
    "external.healthResult.Trace flags activos": "Active trace flags",
    "external.healthResult.L\xEDneas": "Lines",
    "external.healthResult.Nombre": "Name",
    "external.healthResult.Permiso": "Permission",
    "external.healthResult.Asignaciones": "Assignments",
    "external.healthResult.Apertura": "Exposure",
    "external.healthResult.Endpoint": "Endpoint",
    "external.healthResult.Abierto": "Open",
    "external.healthResult.Restringido": "Restricted",
    "external.healthResult.Inseguro": "Insecure",
    "external.healthResult.HTTPS": "HTTPS",
    "external.healthResult.Metadatos personalizados": "Custom metadata",
    "external.healthResult.Eventos de plataforma": "Platform events",
    "external.healthResult.Objetos externos": "External objects",
    "external.healthResult.Big objects": "Big objects",
    "external.healthResult.Personalizados": "Custom",
    "external.healthResult.Campos personalizados": "Custom fields",
    "external.healthResult.Objetos con \u2265 400 campos": "Objects with \u2265 400 fields",
    "external.healthResult.Modelos abiertos": "Open models",
    "external.healthResult.Logins (30 d\xEDas)": "Logins (30 days)",
    "external.healthResult.Logins fallidos (30 d\xEDas)": "Failed logins (30 days)",
    "external.healthResult.Usuarios": "Users",
    "external.healthResult.Activos": "Active",
    "external.healthResult.Inactivos": "Inactive",
    "external.healthResult.Sin acceso en 90 d\xEDas": "No login in 90 days",
    "external.healthResult.Usuarios activos": "Active users",
    "external.healthResult.Usuarios inactivos": "Inactive users",
    "external.healthResult.Licencia recuperable": "Reclaimable license",
    "external.healthResult.Perfil": "Profile",
    "external.healthResult.Permission set": "Permission set",
    "external.healthResult.Modify All Data": "Modify All Data",
    "external.healthResult.View All Data": "View All Data",
    "external.healthResult.Con Modify All Data": "With Modify All Data",
    "external.healthResult.Con View All Data": "With View All Data",
    "external.healthResult.Asignaciones activas": "Active assignments",
    "external.healthResult.Named Credential": "Named Credential",
    "external.healthResult.Remote Site": "Remote Site",
    "external.healthResult.Named Credentials": "Named Credentials",
    "external.healthResult.Remote Sites": "Remote Sites",
    "external.healthResult.Endpoints sin HTTPS": "Endpoints without HTTPS",
    "external.healthResult.Process Builder": "Process Builder",
    "external.healthResult.Pendiente de migrar a Flow": "Pending migration to Flow",
    "external.healthResult.Process Builder activos": "Active Process Builders",
    "external.healthResult.Flows inactivos": "Inactive flows",
    "external.healthResult.API configurada": "Configured API",
    "external.healthResult.API m\xE1xima": "Latest API",
    "external.healthResult. l\xEDneas": " lines",
    "external.healthResult.Recuento de campos sobre una muestra de 2000 campos personalizados.": "Field counts come from a sample of 2000 custom fields."
  };
  var external_fr = {
    "external.flowReview.identity": "Informations sur l'\xE9l\xE9ment",
    "external.flowReview.label": "\xC9tiquette",
    "external.flowReview.apiName": "Nom de l'API",
    "external.flowReview.description": "Descriptif",
    "external.flowReview.collapseAll": "Tout r\xE9duire",
    "external.flowReview.showValue": "Afficher la valeur",
    "external.flowReview.raw": "\xC9l\xE9ment JSON",
    "external.flowReview.outcomes": "R\xE9sultats des d\xE9cisions",
    "external.flowReview.outcomeLabel": "\xC9tiquette de r\xE9sultat",
    "external.flowReview.outcomeApiName": "Nom de l'API de r\xE9sultat",
    "external.flowReview.elements": "\xC9l\xE9ments",
    "external.flowReview.resources": "Ressources",
    "external.flowReview.changes": "Changements",
    "external.flowReview.findings": "R\xE9sultats",
    "external.flowReview.fit": "Ajuster \xE0 la vue",
    "external.flowReview.goToStart": "Allez pour commencer",
    "external.flowReview.focus": "Isoler les connexions",
    "external.flowReview.vertical": "Verticale",
    "external.flowReview.horizontal": "Horizontale",
    "external.flowReview.arrange": "Organiser automatiquement",
    "external.flowReview.updateExisting": "Mettre \xE0 jour les enregistrements existants",
    "external.flowReview.fieldValues": "D\xE9finir les valeurs des champs",
    "external.flowReview.action": "Action",
    "external.flowReview.actionType": "Type d'action",
    "external.flowReview.calledFlow": "Flux appel\xE9",
    "external.flowReview.collection": "Variable de collecte",
    "external.flowReview.iteration": "Direction",
    "external.flowReview.iterationAsc": "Du premier \xE9l\xE9ment au dernier \xE9l\xE9ment",
    "external.flowReview.iterationDesc": "Du dernier \xE9l\xE9ment au premier \xE9l\xE9ment",
    "external.flowReview.dataType": "Type de donn\xE9es",
    "external.flowReview.logicOr": "Toute condition est remplie (OU)",
    "external.flowReview.field": "Champ",
    "external.flowReview.resource": "Ressource",
    "external.flowReview.variable": "Variable",
    "external.flowReview.parameter": "Param\xE8tre",
    "external.flowReview.value": "Valeur",
    "external.flowReview.object": "Objet",
    "external.flowReview.trigger": "D\xE9clencheur",
    "external.flowReview.recordTrigger": "D\xE9clencheur d'enregistrement",
    "external.flowReview.record": "Disque ou collection de disques",
    "external.flowReview.diagram": "Diagramme de flux",
    "external.flowReview.noNodes": "Cette version n'a aucun n\u0153ud \xE0 dessiner.",
    "external.flowReview.graphError": "Le diagramme n'a pas pu s'ouvrir. Vous pouvez consulter ce flux dans Text.",
    "external.flowReview.clear": "Effacer la s\xE9lection",
    "external.flowReview.selectElement": "S\xE9lectionnez un n\u0153ud ou une ressource pour l'inspecter.",
    "external.flowReview.incoming": "Entrant",
    "external.flowReview.outgoing": "Sortant",
    "external.flowReview.references": "R\xE9f\xE9rences",
    "external.flowReview.usedBy": "Utilis\xE9 par",
    "external.flowReview.configuration": "Configuration",
    "external.flowReview.scale": "D\xE9cimales",
    "external.flowReview.isCollection": "Est une collection",
    "external.flowReview.input": "Disponible pour saisie",
    "external.flowReview.output": "Disponible pour la sortie",
    "external.flowReview.initialValue": "Valeur initiale",
    "external.flowReview.expression": "Expression",
    "external.flowReview.sort": "Trier les enregistrements",
    "external.flowReview.sortOrder": "Ordre de tri",
    "external.flowReview.sortField": "Champ de tri",
    "external.flowReview.recordStorage": "Stocker les enregistrements",
    "external.flowReview.outcomeInstructions": "Consignes de r\xE9sultat",
    "external.flowReview.onlyNewlyMet": "Uniquement lorsque l'enregistrement change pour r\xE9pondre aux crit\xE8res",
    "external.flowReview.decisionLogic": "Logique de d\xE9cision",
    "external.flowReview.conditions": "Conditions",
    "external.flowReview.entryConditions": "Conditions d'entr\xE9e",
    "external.flowReview.entryFormula": "Formule de condition d'entr\xE9e",
    "external.flowReview.formula": "Formule",
    "external.flowReview.filters": "Filtrer les enregistrements",
    "external.flowReview.logic": "Conditions requises",
    "external.flowReview.logicAnd": "Toutes les conditions sont remplies (ET)",
    "external.flowReview.IsNull": "Est nul",
    "external.flowReview.Contains": "Contient",
    "external.flowReview.StartsWith": "Commence par",
    "external.flowReview.EndsWith": "Se termine par",
    "external.flowReview.Assign": "\xC9gal",
    "external.flowReview.Add": "Ajouter",
    "external.flowReview.Subtract": "Soustraire",
    "external.flowReview.endPath": "Termine le chemin",
    "external.flowReview.yes": "Oui",
    "external.flowReview.no": "Non",
    "external.flowReview.storedFieldMappings": "Attribuer des champs \xE0 des variables",
    "external.flowReview.inputs": "D\xE9finir les valeurs d'entr\xE9e",
    "external.flowReview.outputs": "Stocker les valeurs de sortie",
    "external.flowReview.assignmentValues": "D\xE9finir les valeurs des variables",
    "external.flowReview.EqualTo": "\xC9gal",
    "external.flowReview.NotEqualTo": "N'est pas \xE9gal",
    "external.flowReview.GreaterThan": "Plus grand que",
    "external.flowReview.GreaterThanOrEqualTo": "Sup\xE9rieur ou \xE9gal \xE0",
    "external.flowReview.LessThan": "Moins de",
    "external.flowReview.LessThanOrEqualTo": "Inf\xE9rieur ou \xE9gal \xE0",
    "external.flowReview.recordCount": "Combien d'enregistrements stocker",
    "external.flowReview.countFirst": "Seulement le premier enregistrement",
    "external.flowReview.countAll": "Tous les enregistrements",
    "external.flowReview.countLimited": "Jusqu'\xE0 la limite sp\xE9cifi\xE9e",
    "external.flowReview.recordLimit": "Limite",
    "external.flowReview.automaticStorage": "Stocker automatiquement",
    "external.flowReview.outputVariable": "Variable de sortie",
    "external.flowReview.recordIdVariable": "Variable pour l'ID d'enregistrement",
    "external.flowReview.storedFields": "Champs stock\xE9s",
    "external.flowReview.assignNull": "Attribuer des valeurs nulles lorsqu'aucun enregistrement n'est trouv\xE9",
    "external.flowReview.salesforce": "Disposition de Salesforce",
    "external.flowReview.overview": "Aper\xE7u du flux",
    "external.flowReview.fault": "Chemin de d\xE9faut",
    "external.flowReview.next": "Suivant",
    "external.flowReview.otherwise": "R\xE9sultat par d\xE9faut",
    "external.flowReview.nextValue": "Article suivant",
    "external.flowReview.noMoreValues": "Apr\xE8s le dernier \xE9l\xE9ment",
    "external.flowReview.start": "Commencer",
    "external.flowReview.actionCalls": "Actions",
    "external.flowReview.apexPluginCalls": "Plugins Apex",
    "external.flowReview.assignments": "Missions",
    "external.flowReview.collectionProcessors": "Processeurs de collecte",
    "external.flowReview.decisions": "D\xE9cisions",
    "external.flowReview.loops": "Boucles",
    "external.flowReview.recordCreates": "Cr\xE9er des enregistrements",
    "external.flowReview.recordDeletes": "Supprimer des enregistrements",
    "external.flowReview.recordLookups": "Obtenir des enregistrements",
    "external.flowReview.recordRollbacks": "Annuler les enregistrements",
    "external.flowReview.recordUpdates": "Mettre \xE0 jour les enregistrements",
    "external.flowReview.screens": "\xC9crans",
    "external.flowReview.subflows": "Flux secondaires",
    "external.flowReview.waits": "Attend",
    "external.flowReview.transforms": "Transformations",
    "external.flowReview.steps": "\xC9tapes",
    "external.flowReview.orchestratedStages": "\xC9tapes d'orchestration",
    "external.flowReview.customErrors": "Erreurs personnalis\xE9es",
    "external.flowReview.dataLookups": "Recherches de donn\xE9es",
    "external.flowReview.ends": "N\u0153uds de fin",
    "external.flowReview.groups": "Groupes",
    "external.flowReview.experiments": "Exp\xE9riences",
    "external.flowReview.variables": "Variables",
    "external.flowReview.constants": "Constantes",
    "external.flowReview.formulas": "Formules",
    "external.flowReview.textTemplates": "Mod\xE8les de texte",
    "external.flowReview.choices": "Choix",
    "external.flowReview.dynamicChoiceSets": "Ensembles de choix",
    "external.flowReview.stages": "\xC9tapes",
    "external.flowReview.customProperties": "Propri\xE9t\xE9s personnalis\xE9es",
    "external.flowReview.exitRules": "R\xE8gles de sortie",
    "external.flowReview.collectionFilterCriteria": "Filtres de collecte",
    "external.flowReview.processMetadataValues": "M\xE9tadonn\xE9es du processus",
    "external.flowPanel.title": "Analyseur de d\xE9bit",
    "external.flowPanel.intro": "Examinez le comportement et les r\xE9sultats dans une ou deux versions.",
    "external.flowPanel.mode": "Examen",
    "external.flowPanel.single": "Une version",
    "external.flowPanel.same": "Deux versions dans une organisation",
    "external.flowPanel.cross": "Dans tous les environnements",
    "external.flowPanel.search": "Rechercher par \xE9tiquette ou nom d'API",
    "external.flowPanel.flow": "Flux",
    "external.flowPanel.choose": "S\xE9lectionnez un flux",
    "external.flowPanel.source": "Source",
    "external.flowPanel.target": "Cible",
    "external.flowPanel.version": "Version",
    "external.flowPanel.view": "Voir",
    "external.flowPanel.visual": "Visuel",
    "external.flowPanel.text": "Texte",
    "external.flowPanel.elements": "\xC9l\xE9ments et ressources",
    "external.flowPanel.changes": "Modifications fonctionnelles",
    "external.flowPanel.findings": "Analyse",
    "external.flowPanel.empty": "S\xE9lectionnez un flux pour commencer.",
    "external.flowPanel.emptyHint": "Choisissez un flux et une version ci-dessus pour afficher ses \xE9l\xE9ments, connecteurs et constats sous forme de diagramme.",
    "external.flowPanel.noChanges": "Aucun changement fonctionnel d\xE9tect\xE9.",
    "external.flowPanel.noFindings": "Aucun r\xE9sultat d\xE9tect\xE9 par les r\xE8gles disponibles.",
    "external.flowPanel.loading": "Chargement\u2026",
    "external.flowPanel.selectOrg": "S\xE9lectionnez l'environnement source.",
    "external.flowPanel.selectRight": "S\xE9lectionnez \xE9galement l'environnement cible.",
    "external.flowPanel.absent": "Le flux n'existe pas dans l'environnement cible.",
    "external.flowPanel.NO_SID": "La session a expir\xE9 ou n'est pas disponible. Reconnectez l\u2019environnement.",
    "external.flowPanel.FORBIDDEN": "L'acc\xE8s aux m\xE9tadonn\xE9es Flow a \xE9t\xE9 refus\xE9.",
    "external.flowPanel.PROTECTED": "Les m\xE9tadonn\xE9es de cette version sont prot\xE9g\xE9es.",
    "external.flowPanel.NOT_FOUND": "La version s\xE9lectionn\xE9e n'existe plus.",
    "external.flowPanel.REQUEST_FAILED": "Le flux n'a pas pu \xEAtre lu. V\xE9rifiez les autorisations et la connexion.",
    "external.flowPanel.ORG_MISSING": "L'environnement n'a pas pu \xEAtre trouv\xE9.",
    "external.flowPanel.fallback": "Aucune version active : la derni\xE8re version a \xE9t\xE9 s\xE9lectionn\xE9e.",
    "external.flowPanel.noVersions": "Aucune version disponible.",
    "external.flowPanel.added": "Ajout\xE9",
    "external.flowPanel.removed": "Supprim\xE9",
    "external.flowPanel.modified": "Modifi\xE9",
    "external.flowPanel.route": "Itin\xE9raire modifi\xE9",
    "external.flowPanel.new": "Nouveau",
    "external.flowPanel.resolved": "R\xE9solu",
    "external.flowPanel.present": "Dans les deux",
    "external.flowPanel.recordInLoop": "Enregistrer, lire ou \xE9crire dans une boucle",
    "external.flowPanel.missingTarget": "Connecteur avec destination manquante",
    "external.flowPanel.unreachable": "\xC9l\xE9ment inaccessible",
    "external.flowPanel.missingFault": "Fonctionnement sans chemin de d\xE9faut",
    "external.flowPanel.partial": "Interpr\xE9tation partielle",
    "external.flowPanel.partialWarning": "Certains types d'\xE9l\xE9ments ne sont que partiellement interpr\xE9t\xE9s\xA0:",
    "external.flowPanel.details": "D\xE9tails",
    "external.flowPanel.zoomIn": "Zoomer",
    "external.flowPanel.zoomOut": "Zoom arri\xE8re",
    "external.flowPanel.filter": "Rechercher des \xE9l\xE9ments ou des ressources",
    "external.flowPanel.noResults": "Aucun r\xE9sultat",
    "external.flowPanel.json": "Afficher dans le texte",
    "external.flowPanel.connections": "Connexions",
    "external.flowPanel.evidence": "Preuve",
    "external.flowPanel.original": "Source",
    "external.flowPanel.modifiedSide": "Cible",
    "external.flowPanel.reload": "Recharger",
    "external.health.automation": "Automatisation",
    "external.health.metadata": "M\xE9tadonn\xE9es",
    "external.health.instance": "Statut de l'instance",
    "external.health.limits": "Limites et stockage",
    "external.health.healthCheck": "Bilan de sant\xE9 de s\xE9curit\xE9",
    "external.health.async": "Travaux asynchrones",
    "external.health.scheduled": "Apex planifi\xE9",
    "external.health.tests": "Couverture Apex",
    "external.health.apiVersions": "Versions des API",
    "external.health.licenses": "Utilisation de la licence",
    "external.health.title": "Analyse de l'environnement",
    "external.health.back": "Retour",
    "external.health.rerun": "Ex\xE9cutez \xE0 nouveau l'analyse",
    "external.health.loadingOrg": "Environnement de chargement\u2026",
    "external.health.all": "Tous les domaines",
    "external.health.startKicker": "Diagnostic \xE0 la demande",
    "external.health.startTitle": "Revoyez votre environnement tel qu'il est actuellement",
    "external.health.startText": "Ex\xE9cutez un examen structur\xE9 de la capacit\xE9, de la configuration, de l\u2019automatisation et de la s\xE9curit\xE9. Les informations sont lues directement depuis Salesforce et aucun enregistrement n'est modifi\xE9.",
    "external.health.startAction": "Ex\xE9cuter un diagnostic",
    "external.health.startNote": "Aucun appel n'est effectu\xE9 tant que vous n'avez pas confirm\xE9 cette action.",
    "external.health.readOnly": "Lecture seule",
    "external.health.readOnlyDetail": "Aucun changement n'est apport\xE9 \xE0 l'organisation",
    "external.health.live": "Donn\xE9es actuelles",
    "external.health.liveDetail": "Pas de cache ni le r\xE9sultat d'hier",
    "external.health.selective": "Contr\xF4le granulaire",
    "external.health.selectiveDetail": "Chaque zone peut \xEAtre r\xE9ex\xE9cut\xE9e ind\xE9pendamment",
    "external.health.scopeTitle": "Zones incluses",
    "external.health.scopeText": "L'ex\xE9cution lit uniquement les zones disponibles pour votre \xE9dition et vos autorisations. Les requ\xEAtes que Salesforce n'autorise pas sont signal\xE9es sans arr\xEAter le reste du diagnostic.",
    "external.health.infrastructure": "Infrastructures",
    "external.health.security": "S\xE9curit\xE9",
    "external.health.operations": "Op\xE9rations",
    "external.health.quality": "Qualit\xE9 du code",
    "external.health.licensing": "Licence",
    "external.health.packages": "Paquets install\xE9s",
    "external.health.automations": "Automatisations",
    "external.health.objects": "Aper\xE7u des objets",
    "external.health.sharing": "Param\xE8tres de partage",
    "external.health.audit": "Configurer la piste d'audit",
    "external.health.signals": "Activit\xE9 d'acc\xE8s",
    "external.health.hygiene": "Hygi\xE8ne de l'organisation",
    "external.health.users": "Utilisateurs et acc\xE8s",
    "external.health.highRisk": "Permissions \xE0 haut risque",
    "external.health.integrations": "Int\xE9grations et endpoints",
    "external.health.automationDebt": "Dette d'automatisation",
    "external.health.monitor": "Moniteur de sant\xE9",
    "external.health.analysing": "Analyse de {done} des zones {total}\u2026",
    "external.health.complete": "Analyse termin\xE9e\xA0: zones {done} interrog\xE9es.",
    "external.health.score": "Bilan de sant\xE9",
    "external.health.filter": "Zones de filtrage",
    "external.health.filterRisks": "Filtrer les risques, les param\xE8tres ou les valeurs\u2026",
    "external.health.moreRows": "{count} plus dans le tableau",
    "external.health.showAllRows": "Afficher {count} restant",
    "external.health.showFewerRows": "Afficher moins",
    "external.health.showSummary": "Ouvrir le r\xE9sum\xE9",
    "external.health.hideSummary": "Fermer le r\xE9sum\xE9",
    "external.health.pending": "En attendant de courir.",
    "external.health.querying": "Interrogation\u2026",
    "external.health.coverage": "Couverture Apex",
    "external.health.recentFailures": "\xE9checs asynchrones (7 jours)",
    "external.health.scheduledErrors": "t\xE2ches planifi\xE9es avec des erreurs",
    "external.health.recommendation": "Priorit\xE9s",
    "external.health.summaryClean": "Il n\u2019y a jusqu\u2019\xE0 pr\xE9sent aucun signal critique dans les domaines interrog\xE9s.",
    "external.health.summaryIncomplete": "Le r\xE9sum\xE9 se terminera une fois les requ\xEAtes termin\xE9es.",
    "external.health.scoreNone": "Non calcul\xE9",
    "external.health.scoreNoneDetail": "Les donn\xE9es de limites et de couverture manquent : la note ne peut pas \xEAtre calcul\xE9e.",
    "external.health.summaryUnmeasured": "Aucun domaine n'a pu \xEAtre interrog\xE9 : il n'y a pas de donn\xE9es pour \xE9valuer l'environnement.",
    "external.health.summaryPartial": "{count} domaines n'ont pas pu \xEAtre interrog\xE9s. L'\xE9valuation ne couvre que les autres.",
    "external.health.areasMeasured": "domaines mesur\xE9s",
    "external.health.areasUnavailable": "sans donn\xE9es",
    "external.health.unauthorizedTitle": "Organisation non autoris\xE9e",
    "external.health.unauthorizedText": "Aucune session active pour cet environnement. Ouvrez Salesforce dans un onglet, connectez-vous et relancez le diagnostic.",
    "external.health.contextTitle": "Impossible d'ouvrir l'environnement",
    "external.health.orgNotSavedTitle": "Environnement non enregistr\xE9",
    "external.health.orgNotSavedText": "Cet environnement n'est plus enregistr\xE9 dans l'extension. Ajoutez-le \xE0 nouveau et rouvrez l'analyse.",
    "external.health.noOrgTitle": "Environnement manquant",
    "external.health.contextText": "Les informations de l'environnement n'ont pas pu \xEAtre r\xE9cup\xE9r\xE9es. V\xE9rifiez la connexion et r\xE9essayez.",
    "external.health.sectionFailedTitle": "Ce domaine n'a pas pu \xEAtre interrog\xE9",
    "external.health.sectionNoAccess": "Pas de droits, ou indisponible dans cette organisation.",
    "external.health.retryAll": "R\xE9essayer",
    "external.health.emptyTitle": "Aucune donn\xE9e dans ce domaine",
    "external.health.emptyText": "La requ\xEAte n'a renvoy\xE9 aucun r\xE9sultat pour cette organisation.",
    "external.health_pdfReportText.cover": "Rapport de sant\xE9 de l'environnement",
    "external.health_pdfReportText.coverSub": "Diagnostic de capacit\xE9, de configuration, d'automatisation et de s\xE9curit\xE9",
    "external.health_pdfReportText.score": "Indice de sant\xE9",
    "external.health_pdfReportText.scoreNone": "Non calcul\xE9",
    "external.health_pdfReportText.findings": "Constats prioritaires",
    "external.health_pdfReportText.noFindings": "Aucun constat prioritaire dans les domaines mesur\xE9s.",
    "external.health_pdfReportText.unmeasured": "Domaines sans donn\xE9es",
    "external.health_pdfReportText.contents": "Sommaire",
    "external.health_pdfReportText.areas": "Domaines",
    "external.health_pdfReportText.measured": "mesur\xE9s",
    "external.health_pdfReportText.unavailable": "sans donn\xE9es",
    "external.health_pdfReportText.rowsOf": "{shown} sur {total} lignes",
    "external.health_pdfReportText.page": "Page {page} sur {pages}",
    "external.health_pdfReportText.footer": "Salesforce Org Compare \xB7 Rapport \xE9tabli \xE0 partir de lectures seules ; rien n'a \xE9t\xE9 modifi\xE9 dans l'organisation.",
    "external.health_pdfReportText.severityBad": "Critique",
    "external.health_pdfReportText.severityWarn": "Attention",
    "external.health_pdfReportText.severityGood": "OK",
    "external.health_pdfReportText.environmentCol": "Environnement",
    "external.health_pdfReportText.noDataArea": "Ce domaine n'a renvoy\xE9 aucune donn\xE9e.",
    "external.health.retry": "Courez \xE0 nouveau",
    "external.health.noData": "Il n'y a aucune donn\xE9e \xE0 afficher.",
    "external.health.noSession": "Il n'existe aucune session Salesforce active pour cet environnement.",
    "external.health.requestFailed": "La requ\xEAte n'a pas pu \xEAtre compl\xE9t\xE9e.",
    "external.health.noOrg": "Aucun environnement n\u2019a \xE9t\xE9 fourni pour l\u2019analyse.",
    "external.health.contextFailed": "L'environnement n'a pas pu \xEAtre charg\xE9.",
    "external.health.summary": "R\xE9sum\xE9 ex\xE9cutif",
    "external.health.actionItems": "signaux \xE0 revoir",
    "external.health.unavailable": "zones \xE0 acc\xE8s limit\xE9",
    "external.health.criticalLimits": "limites critiques",
    "external.logiConversation.revisedChat": "R\xE9vision",
    "external.logiConversation.compare": "Comparez les r\xE9ponses",
    "external.logiConversation.use": "Utilisez cette r\xE9ponse",
    "external.logiConversation.answer": "R\xE9ponse",
    "external.logiConversation.stopped": "R\xE9ponse arr\xEAt\xE9e",
    "external.logiConversation.resume": "Continuer",
    "external.logiConversation.attach": "Joindre des fichiers",
    "external.logiConversation.drop": "D\xE9poser les fichiers pour pr\xE9visualiser",
    "external.logiConversation.filesHelp": "Relisez l\u2019extrait qui sera envoy\xE9. Vous pouvez le modifier avant de le joindre.",
    "external.logiConversation.someSkipped": "Les fichiers non pris en charge ou les fichiers au-del\xE0 de la limite ont \xE9t\xE9 ignor\xE9s.",
    "external.logiConversation.archived": "Archiv\xE9",
    "external.logiConversation.archive": "Archiver",
    "external.logiConversation.restore": "Restaurer",
    "external.logiConversation.edit": "Modifier et renvoyer",
    "external.logiConversation.previousExcerpt": "Extrait pr\xE9c\xE9dent",
    "external.logiConversation.nextExcerpt": "Extrait suivant",
    "external.logiConversation.remove": "Supprimer",
    "external.logiConversation.close": "Fermer",
    "external.logiConversation.guide": "Guide logique",
    "external.logiConversation.context": "Contexte",
    "external.logiConversation.contextCurrent": "Contexte actuel",
    "external.logiConversation.contextPartial": "Contexte partiel",
    "external.logiConversation.contextHistorical": "Contexte historique",
    "external.logiConversation.contextUnavailable": "L'outil ne dispose pas encore de donn\xE9es pour cette question.",
    "external.logiConversation.contextPending": "Le contexte de l'outil est pr\xE9par\xE9 lorsque vous envoyez un message.",
    "external.logiConversation.contextOmitted": "Les valeurs d'enregistrement ont \xE9t\xE9 omises ou une partie du contexte a \xE9t\xE9 raccourcie.",
    "external.logiConversation.recordPolicy": "Enregistrer les valeurs pour le fournisseur",
    "external.logiConversation.recordOff": "Sch\xE9ma et compte uniquement",
    "external.logiConversation.recordAsk": "Demandez avant de partager un \xE9chantillon",
    "external.logiConversation.recordShare": "Partager un \xE9chantillon masqu\xE9",
    "external.logiConversation.recordRevoke": "R\xE9voquer le consentement pour cette conversation",
    "external.logiConversation.recordChanged": "L'autorisation de partage d'enregistrement a \xE9t\xE9 modifi\xE9e. Vous pouvez renvoyer votre question avec le contexte actuel.",
    "external.logiConversation.recordHistory": "V\xE9rifiez l'autorisation de partage dans l'outil d'origine pour utiliser cette r\xE9ponse comme contexte.",
    "external.logiConversation.quickWorkflow": "Ouvre un flux de travail",
    "external.logiConversation.quickDraft": "Pr\xE9pare un brouillon",
    "external.logiConversation.quickEdit": "Modifier une action rapide",
    "external.logiConversation.tooLarge": "Le fichier d\xE9passe la limite.",
    "external.logiConversation.editDraft": "L\u2019envoi ouvrira une conversation r\xE9vis\xE9e.",
    "external.inject.sfInject.userTraceFlags.badgeExpired": "Expir\xE9",
    "external.inject.sfInject.userTraceFlags.extend": "Prolonger 15 min",
    "external.inject.sfInject.userTraceFlags.reactivate": "R\xE9activer 15 min",
    "external.inject.sfInject.userTraceFlags.ariaExtend": "Prolongez la trace de 15 minutes",
    "external.inject.sfInject.userTraceFlags.ariaReactivate": "R\xE9activez la trace pendant 15 minutes",
    "external.inject.sfInject.userTraceFlags.extending": "Extension de la trace\u2026",
    "external.inject.sfInject.userTraceFlags.extendOk": "Trace prolong\xE9e de 15 minutes.",
    "external.inject.sfInject.userTraceFlags.reactivateOk": "Trace r\xE9activ\xE9e pendant 15 minutes.",
    "external.inject.sfInject.userTraceFlags.extendError": "Impossible d'\xE9tendre la trace.",
    "external.inject.sfInject.userTraceFlags.extendMaxWindow": "La trace atteint d\xE9j\xE0 le maximum de 24 heures.",
    "external.inject.sfInject.debugLogOpenViewer.button": "Ouvert en SFOC",
    "external.inject.sfInject.cacheReload.button": "Vider le cache et recharger",
    "external.inject.sfInject.cacheReload.pageChanged": "La page Salesforce a chang\xE9. S\xE9lectionnez Vider le cache et recharger sur la page actuelle.",
    "external.inject.sfInject.cacheReload.reloadFailed": "Le cache Salesforce a \xE9t\xE9 vid\xE9, mais Chrome n\u2019a pas pu recharger l\u2019onglet.",
    "external.inject.sfInject.objectPermissionAnalysis.button": "Analyser les autorisations",
    "external.inject.sfInject.objectPermissionAnalysis.pageChanged": "La page de configuration a chang\xE9. S\xE9lectionnez Analyser les autorisations sur l\u2019objet ou le champ actuel.",
    "external.inject.sfInject.objectPermissionAnalysis.noSession": "L\u2019organisation n\u2019a aucune session Salesforce active dans ce profil Chrome.",
    "external.inject.sfInject.objectPermissionAnalysis.orgNotSaved": "Enregistrez cette organisation dans Salesforce Org Compare pour analyser ses autorisations.",
    "external.inject.sfInject.objectPermissionAnalysis.resourceNotFound": "L\u2019objet ou le champ est introuvable dans cette organisation.",
    "external.inject.sfInject.objectPermissionAnalysis.openError": "Impossible d\u2019ouvrir l\u2019analyse des autorisations. R\xE9essayez.",
    "external.inject.sfInject.cacheReload.error": "Impossible de vider le cache et de recharger cet onglet. R\xE9essayez.",
    "external.inject.sfInject.cacheReload.permissionRequired": "Accordez l\u2019autorisation Chrome dans Param\xE8tres \u2192 Int\xE9gration Salesforce pour vider le cache.",
    "external.inject.sfInject.debugLogOpenViewer.ariaOpen": "Ouvrir le journal de d\xE9bogage dans Salesforce Org Comparer",
    "external.inject.sfInject.debugLogOpenViewer.errorNoSession": "S\xE9ance indisponible. Connectez-vous \xE0 Salesforce.",
    "external.inject.sfInject.debugLogOpenViewer.errorOpen": "Impossible d'ouvrir le journal dans SFOC.",
    "external.inject.sfInject.debugLogOpenViewer.errorOrgNotSaved": "Organisation non enregistr\xE9e dans SFOC.",
    "external.inject.sfInject.common.openToolError": "Impossible d\u2019ouvrir l\u2019outil dans SFOC.",
    "external.inject.sfInject.common.quickLinksSettingsError": "Impossible d\u2019ouvrir la configuration des Quick Links.",
    "external.inject.sfInject.recordViewer.noRecord": "Ouvrez un enregistrement Salesforce pour utiliser View All Data & Editor.",
    "external.inject.sfInject.recordViewer.openError": "Impossible d\u2019ouvrir View All Data & Editor.",
    "external.inject.sfInject.common.extensionReloaded": "L\u2019extension a \xE9t\xE9 mise \xE0 jour ou red\xE9marr\xE9e. Rechargez la page Salesforce et r\xE9essayez.",
    "external.inject.sfInject.userTraceFlags.filterLabel": "Uniquement actif ou expir\xE9 au cours des 30 derni\xE8res minutes",
    "external.inject.sfInject.deployStatus.time": "Temps",
    "external.inject.sfInject.deployStatus.openApex": "Ctrl+clic pour ouvrir dans SFOC",
    "external.inject.sfInject.deployStatus.errorNoSession": "S\xE9ance indisponible. Connectez-vous \xE0 Salesforce.",
    "external.inject.sfInject.deployStatus.errorOrgNotSaved": "Organisation non enregistr\xE9e dans SFOC.",
    "external.inject.sfInject.deployStatus.errorOpenApex": "Impossible d'ouvrir la classe Apex dans SFOC.",
    "external.inject.sfInject.deployStatus.errorLoad": "Impossible de charger les d\xE9tails du d\xE9ploiement.",
    "external.inject.sfInject.deployDetailSource.orgLabel": "Organisation utilis\xE9e pour l'Open Source",
    "external.inject.sfInject.deployDetailSource.noOrgs": "Aucune organisation connect\xE9e",
    "external.inject.sfInject.deployDetailSource.chooseOrg": "S\xE9lectionnez une organisation",
    "external.inject.sfInject.deployDetailSource.selectOrg": "S\xE9lectionnez une organisation \xE0 ouvrir source.",
    "external.inject.sfInject.deployStatus.globalError": "Erreur g\xE9n\xE9rale",
    "external.inject.sfInject.deployStatus.coverageWarnings": "Avertissements de couverture",
    "external.inject.sfInject.deployStatus.apiName": "Nom de l'API",
    "external.inject.sfInject.deployStatus.type": "Tapez",
    "external.inject.sfInject.deployStatus.line": "Ligne",
    "external.inject.sfInject.deployStatus.column": "Colonne",
    "external.inject.sfInject.deployStatus.errorMessage": "Message d'erreur",
    "external.inject.sfInject.deployStatus.apexClass": "Classe Apex",
    "external.inject.sfInject.deployStatus.testMethod": "M\xE9thode d'essai",
    "external.inject.sfInject.deployStatus.stackTrace": "Trace de pile",
    "external.inject.sfInject.userTraceFlags.errorNoSession": "S\xE9ance indisponible. Connectez-vous \xE0 Salesforce.",
    "external.inject.sfInject.userTraceFlags.errorOrgNotSaved": "Organisation non enregistr\xE9e dans SFOC.",
    "external.inject.sfInject.userTraceFlags.emptyFiltered": "Aucune trace ne correspond au filtre actuel.",
    "external.inject.sfInject.deployStatus.toggleOpen": "Afficher les d\xE9tails du d\xE9ploiement ayant \xE9chou\xE9",
    "external.inject.sfInject.deployStatus.toggleClose": "Masquer les d\xE9tails du d\xE9ploiement ayant \xE9chou\xE9",
    "external.inject.sfInject.deployStatus.loading": "Chargement des d\xE9tails du d\xE9ploiement\u2026",
    "external.inject.sfInject.deployStatus.retry": "R\xE9essayer",
    "external.inject.sfInject.deployStatus.empty": "Salesforce n'a renvoy\xE9 aucun d\xE9tail sur ce d\xE9ploiement.",
    "external.inject.sfInject.deployStatus.components": "Pannes de composants",
    "external.inject.sfInject.deployStatus.tests": "\xC9checs des tests",
    "external.inject.sfInject.deployDetailSource.openHint": "Ctrl/Cmd+clic pour ouvrir dans SFOC",
    "external.inject.sfInject.deployDetailSource.noSession": "L'organisation s\xE9lectionn\xE9e n'a aucune session active.",
    "external.inject.sfInject.deployDetailSource.orgNotSaved": "L'organisation s\xE9lectionn\xE9e n'est plus enregistr\xE9e dans SFOC.",
    "external.inject.sfInject.deployDetailSource.classNotFound": "La classe Apex n'existe pas dans l'organisation s\xE9lectionn\xE9e.",
    "external.inject.sfInject.deployDetailSource.openError": "Impossible d'ouvrir la classe Apex dans SFOC.",
    "external.setupPalette.title": "Palette Configuration de Salesforce",
    "external.setupPalette.search": "Recherchez la configuration, les liens rapides, les outils, les scripts ou les fichiers\u2026",
    "external.setupPalette.searchLabel": "Rechercher dans la palette Configuration de Salesforce",
    "external.setupPalette.hint": "\u2191\u2193 naviguer \xB7 Entrer ouvrir \xB7 Esc fermer",
    "external.setupPalette.noResults": "Aucun r\xE9sultat.",
    "external.setupPalette.loginIncognito": "Connexion Comme en mode incognito",
    "external.setupPalette.summary": "R\xE9sum\xE9",
    "external.setupPalette.permissionSets": "Ensembles d'autorisations",
    "external.setupPalette.permissionGroups": "Groupes d'ensembles d'autorisations",
    "external.setupPalette.logs": "Journaux",
    "external.setupPalette.close": "Fermer",
    "external.setupPalette.copyId": "Copier l'identifiant",
    "external.setupPalette.copied": "Copi\xE9.",
    "external.setupPalette.name": "Nom",
    "external.setupPalette.username": "Nom d'utilisateur",
    "external.setupPalette.email": "Courriel",
    "external.setupPalette.alias": "Alias",
    "external.setupPalette.federation": "Identifiant de la F\xE9d\xE9ration",
    "external.setupPalette.profile": "Profil",
    "external.setupPalette.role": "R\xF4le",
    "external.setupPalette.userType": "Type d'utilisateur",
    "external.setupPalette.language": "Langue",
    "external.setupPalette.locale": "Param\xE8tres r\xE9gionaux",
    "external.setupPalette.timeZone": "Fuseau horaire",
    "external.setupPalette.lastLogin": "Derni\xE8re connexion",
    "external.setupPalette.loadingFiles": "Recherche de fichiers d'environnement\u2026",
    "external.setupPalette.setup": "Configuration de Salesforce",
    "external.setupPalette.users": "Utilisateurs",
    "external.setupPalette.active": "Actif",
    "external.setupPalette.inactive": "Inactif",
    "external.setupPalette.openUser": "Ouvrir l'utilisateur",
    "external.setupPalette.loginAs": "Connectez-vous en tant que",
    "external.setupPalette.viewUser": "Afficher l'utilisateur",
    "external.setupPalette.loginCurrent": "Connectez-vous Comme dans cet onglet",
    "external.setupPalette.loginNew": "Connectez-vous Comme dans un nouvel onglet",
    "external.setupPalette.loading": "Chargement\u2026",
    "external.setupPalette.done": "Mis \xE0 jour.",
    "external.setupPalette.partial": "Mise \xE0 jour partielle\xA0; examiner les \xE9l\xE9ments.",
    "external.setupPalette.confirmRemove": "Supprimer les attributions s\xE9lectionn\xE9es\xA0?",
    "external.setupPalette.debugLevel": "Niveau de d\xE9bogage",
    "external.setupPalette.expires": "Expire",
    "external.setupPalette.activate": "Activer les journaux",
    "external.setupPalette.renew": "Renouveler",
    "external.setupPalette.changeLevel": "Changer le niveau de d\xE9bogage",
    "external.setupPalette.deactivate": "D\xE9sactiver",
    "external.setupPalette.created": "Cr\xE9\xE9",
    "external.setupPalette.userId": "Identifiant utilisateur",
    "external.setupPalette.available": "Disponible",
    "external.setupPalette.assigned": "Attribu\xE9",
    "external.setupPalette.filter": "Filtrer",
    "external.setupPalette.assign": "Attribuer \u2192",
    "external.setupPalette.remove": "\u2190 Supprimer",
    "external.setupPalette.direct": "Direct",
    "external.setupPalette.inherited": "H\xE9rit\xE9 du groupe",
    "external.setupPalette.empty": "Aucun article.",
    "external.setupPalette.quickLinks": "Environnement Liens rapides",
    "external.setupPalette.tools": "Outils COAS",
    "external.setupPalette.scripts": "Scripts",
    "external.setupPalette.savedScripts": "Scripts Apex enregistr\xE9s",
    "external.setupPalette.savedFiles": "Fichiers d'environnement",
    "external.setupPalette.openInNewTab": "Ouvrir dans un nouvel onglet",
    "external.setupPalette.anonymousApex": "Ouvrir Apex anonyme dans SFOC",
    "external.setupPalette.openLogs": "Ouvrir les journaux de d\xE9bogage",
    "external.setupPalette.trace_none": "Journaux non configur\xE9s",
    "external.setupPalette.trace_active": "Journaux actifs",
    "external.setupPalette.trace_soon": "Les journaux expirent bient\xF4t",
    "external.setupPalette.trace_expired": "Journaux expir\xE9s",
    "external.setupPalette.unavailable": "Indisponible",
    "external.setupPalette.error": "L'op\xE9ration n'a pas pu \xEAtre compl\xE9t\xE9e.",
    "external.setupPalette.incognitoAuth": "Si Salesforce demande une authentification en mode navigation priv\xE9e, connectez-vous en tant qu'administrateur et la connexion en tant que se poursuivra automatiquement.",
    "external.setupPalette.INCOGNITO_NOT_ENABLED": "Activez \xAB\xA0Autoriser en mode navigation priv\xE9e\xA0\xBB dans les param\xE8tres de l'extension.",
    "external.setupPalette.USER_INACTIVE": "La connexion en tant que n'est pas disponible pour un utilisateur inactif.",
    "external.setupPalette.openError": "Impossible d\u2019ouvrir l\u2019\xE9l\xE9ment s\xE9lectionn\xE9 dans SFOC.",
    "external.userManagement.alias": "Alias",
    "external.userManagement.federation": "Identifiant de la F\xE9d\xE9ration",
    "external.userManagement.profile": "Profil",
    "external.userManagement.role": "R\xF4le",
    "external.userManagement.userType": "Type d'utilisateur",
    "external.userManagement.language": "Langue",
    "external.userManagement.locale": "Param\xE8tres r\xE9gionaux",
    "external.userManagement.timeZone": "Fuseau horaire",
    "external.userManagement.lastLogin": "Derni\xE8re connexion",
    "external.userManagement.created": "Cr\xE9\xE9",
    "external.userManagement.copy": "Copier",
    "external.userManagement.copied": "Copi\xE9 dans le presse-papiers.",
    "external.userManagement.open": "Ouvrir dans Salesforce",
    "external.userManagement.close": "Fermer",
    "external.userManagement.refresh": "Actualiser",
    "external.userManagement.retry": "R\xE9essayer",
    "external.userManagement.cancel": "Annuler",
    "external.userManagement.save": "Enregistrer",
    "external.userManagement.administration": "Administration",
    "external.userManagement.editUser": "Modifier l'utilisateur",
    "external.userManagement.publicGroups": "Groupes publics",
    "external.userManagement.logs": "Journaux",
    "external.userManagement.identity": "Identit\xE9",
    "external.userManagement.organization": "Organisation",
    "external.userManagement.preferences": "Pr\xE9f\xE9rences",
    "external.userManagement.inactive": "Inactif",
    "external.userManagement.name": "Nom",
    "external.userManagement.username": "Nom d'utilisateur",
    "external.userManagement.userId": "Identifiant utilisateur",
    "external.userManagement.email": "Courriel",
    "external.userManagement.summary": "R\xE9sum\xE9",
    "external.userManagement.permissionSets": "Ensembles d'autorisations",
    "external.userManagement.permissionGroups": "Groupes d'ensembles d'autorisations",
    "external.userManagement.assigned": "Attribu\xE9",
    "external.userManagement.add": "Ajouter",
    "external.userManagement.available": "Disponible",
    "external.userManagement.assign": "Attribuer",
    "external.userManagement.remove": "Supprimer",
    "external.userManagement.search": "Rechercher par nom ou nom d'API",
    "external.userManagement.selected": "s\xE9lectionn\xE9",
    "external.userManagement.direct": "Direct",
    "external.userManagement.viaGroup": "Par groupe",
    "external.userManagement.viaProfile": "Via profil",
    "external.userManagement.permissionPresets": "Pr\xE9r\xE9glages d'autorisation",
    "external.userManagement.permissionPresetsHint": "Enregistrez les ensembles d'autorisations et les groupes d'ensembles d'autorisations directs de cet utilisateur pour les appliquer en masse \xE0 d'autres utilisateurs de cet environnement.",
    "external.userManagement.noPermissionPresets": "Aucun pr\xE9r\xE9glage enregistr\xE9.",
    "external.userManagement.savePreset": "Enregistrer les affectations comme pr\xE9r\xE9glages",
    "external.userManagement.applyPreset": "Appliquer le pr\xE9r\xE9glage",
    "external.userManagement.permissionPresetName": "Nom du pr\xE9r\xE9glage d'autorisation\xA0:",
    "external.userManagement.permissionPresetEmpty": "Cet utilisateur n'a aucune affectation directe \xE0 enregistrer en tant que pr\xE9r\xE9glage.",
    "external.userManagement.permissionPresetSaved": "Pr\xE9r\xE9glage d'autorisation enregistr\xE9.",
    "external.userManagement.permissionPresetApplied": "Pr\xE9r\xE9glage d\u2019autorisation appliqu\xE9.",
    "external.userManagement.applyPresetConfirm": "Appliquer le pr\xE9r\xE9glage \xAB\xA0{name}\xA0\xBB \xE0 cet utilisateur\xA0? Ses ensembles d'autorisations et ses groupes d'ensembles d'autorisations seront ajout\xE9s.",
    "external.userManagement.setPassword": "D\xE9finir le mot de passe",
    "external.userManagement.password": "Nouveau mot de passe",
    "external.userManagement.passwordConfirm": "Confirmer le mot de passe",
    "external.userManagement.passwordHint": "Le mot de passe est envoy\xE9 uniquement pour cette action et n'est jamais stock\xE9 dans SFOC.",
    "external.userManagement.passwordMismatch": "Les mots de passe ne correspondent pas ou comportent moins de 8 caract\xE8res.",
    "external.userManagement.passwordChanged": "Mot de passe mis \xE0 jour. Salesforce r\xE9g\xE9n\xE8re le jeton de s\xE9curit\xE9 et l'envoie par e-mail \xE0 l'utilisateur.",
    "external.userManagement.analyzePermissions": "Afficher les autorisations effectives",
    "external.userManagement.securityToken": "Jeton de s\xE9curit\xE9",
    "external.userManagement.securityTokenHint": "Lorsque le mot de passe change, Salesforce r\xE9g\xE9n\xE8re le jeton et l'envoie par e-mail \xE0 l'utilisateur.",
    "external.userManagement.securityTokenUnavailable": "Le jeton de s\xE9curit\xE9 ne peut pas \xEAtre interrog\xE9 ou renvoy\xE9 via l'API. Modifiez le mot de passe pour que Salesforce en g\xE9n\xE8re et en envoie un nouveau par e-mail\xA0; Les utilisateurs API uniquement constituent une exception Salesforce.",
    "external.userManagement.inheritedHint": "G\xE9r\xE9 \xE0 partir de son groupe ou profil source.",
    "external.userManagement.removalHint": "Seule l'affectation directe sera supprim\xE9e. L'acc\xE8s via des groupes ou le profil peut rester.",
    "external.userManagement.effectiveHint": "Les composants affichent la source d'affectation. L'acc\xE8s efficace d\xE9pend \xE9galement de la mise en sourdine, de l'activation de session et des licences.",
    "external.userManagement.emptyAssigned": "Aucune mission.",
    "external.userManagement.emptyAvailable": "Aucun r\xE9sultat disponible.",
    "external.userManagement.emptyGroups": "Aucun groupe public trouv\xE9 dans les relations examin\xE9es.",
    "external.userManagement.confirmRemove": "Supprimer les attributions directes s\xE9lectionn\xE9es\xA0?",
    "external.userManagement.confirmDisable": "D\xE9sactiver les journaux pour cet utilisateur\xA0?",
    "external.userManagement.loadMore": "Charger plus",
    "external.userManagement.loading": "Chargement\u2026",
    "external.userManagement.trace_soon": "Les journaux expirent bient\xF4t",
    "external.userManagement.trace_expired": "Journaux expir\xE9s",
    "external.userManagement.trace_scheduled": "Journaux planifi\xE9s",
    "external.userManagement.debugLevel": "Niveau de d\xE9bogage",
    "external.userManagement.duration": "Dur\xE9e",
    "external.userManagement.minutes": "minutes",
    "external.userManagement.start": "Commencer",
    "external.userManagement.expires": "Expiration",
    "external.userManagement.remaining": "Temps restant",
    "external.userManagement.traceId": "ID de l'indicateur de suivi",
    "external.userManagement.saving": "Application des modifications\u2026",
    "external.userManagement.done": "Modifications appliqu\xE9es.",
    "external.userManagement.partial": "Certains \xE9l\xE9ments n'ont pas pu \xEAtre mis \xE0 jour. Vous pouvez les r\xE9essayer.",
    "external.userManagement.partialData": "Ces informations sont partielles. Certaines relations n'ont pas pu \xEAtre inspect\xE9es.",
    "external.userManagement.apiName": "Nom de l'API",
    "external.userManagement.origin": "Source",
    "external.userManagement.status": "Statut",
    "external.userManagement.license": "Licence",
    "external.userManagement.alreadyAssigned": "D\xE9j\xE0 attribu\xE9",
    "external.userManagement.noRole": "Aucun r\xF4le",
    "external.userManagement.unavailable": "Indisponible",
    "external.userManagement.groupsIntro": "Groupes publics et raisons d'adh\xE9sion",
    "external.userManagement.membership": "Afficher les raisons",
    "external.userManagement.directMember": "Adh\xE9sion directe",
    "external.userManagement.nestedMember": "Via un groupe imbriqu\xE9",
    "external.userManagement.roleMember": "Gr\xE2ce \xE0 un r\xF4le",
    "external.userManagement.user": "Utilisateur",
    "external.userManagement.groupsScope": "Inclut l\u2019adh\xE9sion directe, les groupes imbriqu\xE9s et les r\xF4les. Il ne s'agit pas d'une \xE9valuation compl\xE8te des acc\xE8s\xA0: les territoires, les r\xE8gles dynamiques et l'acc\xE8s hi\xE9rarchique peuvent n\xE9cessiter une r\xE9vision dans Salesforce.",
    "external.userManagement.trace_none": "Journaux non configur\xE9s",
    "external.userManagement.trace_active": "Journaux actifs",
    "external.userManagement.loginCurrent": "Dans cet onglet",
    "external.userManagement.loginNew": "Dans un nouvel onglet",
    "external.userManagement.loginIncognito": "En mode incognito",
    "external.userManagement.incognitoAuth": "Une fen\xEAtre de navigation priv\xE9e distincte s'est ouverte. Si Salesforce demande une authentification, connectez-vous en tant qu'administrateur et le flux de connexion en tant que se poursuivra automatiquement.",
    "external.userManagement.loginOpened": "Le flux de connexion en tant que s'est ouvert\xA0; Salesforce v\xE9rifiera si la connexion est autoris\xE9e.",
    "external.userManagement.updated": "Mis \xE0 jour",
    "external.userManagement.groupUpdating": "Recalculer",
    "external.userManagement.groupOutdated": "Recalcul requis",
    "external.userManagement.groupFailed": "Le recalcul a \xE9chou\xE9",
    "external.userManagement.errors.API_ERROR": "Salesforce n'a pas pu terminer l'op\xE9ration. R\xE9essayez ou examinez l'utilisateur dans Salesforce.",
    "external.userManagement.activate": "Activer les journaux",
    "external.userManagement.renew": "Renouveler",
    "external.userManagement.changeLevel": "Enregistrer le niveau de d\xE9bogage",
    "external.userManagement.deactivate": "D\xE9sactiver",
    "external.userManagement.openLogs": "Ouvrir les journaux de d\xE9bogage",
    "external.userManagement.openTrace": "Indicateur de trace ouvert",
    "external.userManagement.expired": "Expir\xE9",
    "external.userManagement.notStarted": "Pas commenc\xE9",
    "external.userManagement.noLevels": "Aucun niveau de d\xE9bogage disponible. Configurez-en un dans Salesforce, puis actualisez-le.",
    "external.userManagement.loginAs": "Connectez-vous en tant que",
    "external.userManagement.errors.INCOGNITO_NOT_ENABLED": "Activez \xAB\xA0Autoriser en mode navigation priv\xE9e\xA0\xBB dans les param\xE8tres de l'extension.",
    "external.userManagement.errors.INCOGNITO_AUTH_REQUIRED": "Connectez-vous en tant qu\u2019administrateur en mode navigation priv\xE9e.",
    "external.userManagement.errors.LOGIN_AS_NOT_AVAILABLE": "Salesforce n'autorise pas ce flux de connexion en tant que dans le contexte actuel.",
    "external.userManagement.errors.EXTENSION_CONTEXT_INVALIDATED": "L'extension a \xE9t\xE9 mise \xE0 jour. Rechargez cette page Salesforce.",
    "external.userManagement.errors.INHERITED": "Cette affectation est g\xE9r\xE9e via son groupe ou son profil.",
    "external.userManagement.errors.GROUP_NOT_READY": "Ce groupe n'est pas pr\xEAt pour l'affectation. Attendez le recalcul et l'actualisation.",
    "external.userManagement.errors.DUPLICATE": "L'autorisation est d\xE9j\xE0 attribu\xE9e.",
    "external.userManagement.errors.LICENSE": "La licence utilisateur ne permet pas cette affectation.",
    "external.userManagement.errors.DEPENDENCY": "Salesforce a d\xE9tect\xE9 une d\xE9pendance. V\xE9rifiez-le avant de r\xE9essayer.",
    "external.userManagement.errors.MANAGED_PACKAGE": "Un package g\xE9r\xE9 restreint cette op\xE9ration.",
    "external.userManagement.errors.INSUFFICIENT_ACCESS": "Vous ne disposez pas des autorisations administratives suffisantes.",
    "external.userManagement.errors.MAX_WINDOW": "La trace a atteint la limite de 24 heures.",
    "external.userManagement.errors.TRACE_NOT_FOUND": "La trace n'existe plus ou appartient \xE0 un autre utilisateur.",
    "external.userManagement.errors.NO_DEBUG_LEVEL": "S\xE9lectionnez un niveau de d\xE9bogage disponible.",
    "external.userManagement.errors.ORG_READ_ONLY": "Cette organisation est prot\xE9g\xE9e en lecture seule.",
    "external.userManagement.errors.WRITE_NOT_ALLOWED": "Cette organisation ne permet pas cette \xE9criture.",
    "external.userManagement.errors.FORBIDDEN": "Cet onglet n'appartient pas \xE0 l'organisation demand\xE9e.",
    "external.userManagement.errors.DISABLED": "L'int\xE9gration est d\xE9sactiv\xE9e.",
    "external.userManagement.errors.NO_SID": "La session a expir\xE9 ou n'est pas disponible. Connectez-vous \xE0 Salesforce, puis actualisez.",
    "external.userManagement.errors.ORG_NOT_SAVED": "Enregistrez d'abord cette organisation dans SFOC.",
    "external.userManagement.errors.INVALID_REQUEST": "La demande contient un identifiant ou une valeur non valide.",
    "external.userManagement.errors.USER_NOT_FOUND": "Utilisateur introuvable.",
    "external.userManagement.errors.USER_INACTIVE": "Cette action n'est pas disponible pour un utilisateur inactif.",
    "external.userManagement.errors.NOT_OWNER": "L'attribution n'appartient pas \xE0 cet utilisateur ou \xE0 ce type d'autorisation.",
    "external.health_summaryDetailText.review": "D\xE9tails de l'examen",
    "external.health_summaryDetailText.details": "Voir le diagnostic",
    "external.health_summaryDetailText.closeDetails": "Masquer le diagnostic",
    "external.health_summaryDetailText.actionDetail": "Priorit\xE9s d\xE9tect\xE9es lors de l'analyse.",
    "external.health_summaryDetailText.accessDetail": "Requ\xEAtes qui n'ont pas pu aboutir en raison de la disponibilit\xE9 ou des autorisations.",
    "external.health_summaryDetailText.limitsDetail": "Limites \xE0 revoir avant qu\u2019elles n\u2019atteignent le seuil critique.",
    "external.health_summaryDetailText.coverageDetail": "Couverture et dernier \xE9tat des tests Apex.",
    "external.health_summaryDetailText.clean": "Aucune action en attente n'a \xE9t\xE9 d\xE9tect\xE9e.",
    "external.health_summaryDetailText.noAccess": "Il n'y a aucune zone avec un acc\xE8s limit\xE9.",
    "external.health_summaryDetailText.noCritical": "Aucune limite critique n\u2019a \xE9t\xE9 d\xE9tect\xE9e.",
    "external.health_summaryDetailText.coverageOk": "La couverture ne n\xE9cessite pas d\u2019action prioritaire.",
    "external.health_pdfText.chart": "Distribution",
    "external.health_pdfText.data": "Donn\xE9es d\xE9taill\xE9es",
    "external.health_pdfText.note": "Remarque",
    "external.health_pdfText.noData": "Aucune donn\xE9e disponible",
    "external.health_pdfText.export": "G\xE9n\xE9rer un document PDF",
    "external.health_pdfText.exporting": "G\xE9n\xE9ration de PDF\u2026",
    "external.health_pdfText.error": "Le PDF n'a pas pu \xEAtre g\xE9n\xE9r\xE9.",
    "external.health_pdfText.title": "Document d'analyse de l'environnement",
    "external.health_pdfText.generated": "G\xE9n\xE9r\xE9 le",
    "external.health_pdfText.environment": "Informations sur l'environnement",
    "external.health_pdfText.name": "Nom",
    "external.health_pdfText.instance": "Instance",
    "external.health_pdfText.api": "Version API",
    "external.health_pdfText.summary": "R\xE9sum\xE9 ex\xE9cutif",
    "external.health_pdfText.detail": "D\xE9tail de l'analyse",
    "external.health_pdfText.metrics": "M\xE9triques",
    "external.health_pdfReportText.name": "Nom",
    "external.health_pdfReportText.instance": "Instance",
    "external.health_pdfReportText.api": "Version API",
    "external.health_pdfReportText.orgId": "ID de l'organisation",
    "external.health_pdfReportText.summary": "R\xE9sum\xE9 ex\xE9cutif",
    "external.health_pdfReportText.detail": "D\xE9tail de l'analyse",
    "external.health_pdfReportText.metrics": "M\xE9triques",
    "external.health_pdfReportText.chart": "Distribution",
    "external.health_pdfReportText.data": "Donn\xE9es d\xE9taill\xE9es",
    "external.health_pdfReportText.note": "Remarque",
    "external.health_pdfReportText.title": "Document d'analyse de l'environnement",
    "external.health_pdfReportText.generated": "G\xE9n\xE9r\xE9 le",
    "external.health_pdfReportText.environment": "Informations sur l'environnement",
    "external.health_pdfReportText.noData": "Aucune donn\xE9e disponible",
    "external.health_pdfReportText.value": "Valeur",
    "external.health_pdfReportText.export": "G\xE9n\xE9rer un document PDF",
    "external.health_pdfReportText.exporting": "G\xE9n\xE9ration de PDF\u2026",
    "external.health_pdfReportText.error": "Le PDF n'a pas pu \xEAtre g\xE9n\xE9r\xE9.",
    "external.health_pdfReportText.condensed": "Les d\xE9tails ont \xE9t\xE9 condens\xE9s pour limiter le rapport \xE0 15 pages.",
    "external.health_pdfReportText.showing": "Affichage de {shown} sur les lignes {total}.",
    "external.logiGuide.text0": "Demander et joindre des fichiers",
    "external.logiGuide.text1": "Ouvrez Ask Logi \xE0 partir du panneau dans lequel vous travaillez. Logi utilise l'organisation et l'outil actifs comme contexte. Vous pouvez \xE9galement l'ouvrir avec Ctrl+Shift+L (Cmd+Shift+L sur macOS).",
    "external.logiGuide.text2": "\xC9crire",
    "external.logiGuide.text3": "Dites ce que vous voulez d\xE9couvrir et quel composant ou r\xE9sultat vous souhaitez examiner. Appuyez sur Entr\xE9e pour envoyer ou sur Maj+Entr\xE9e pour une nouvelle ligne.",
    "external.logiGuide.text4": "Joindre",
    "external.logiGuide.text5": "Utilisez le trombone ou d\xE9posez des images, des journaux, du CSV ou du texte dans le chat. R\xE9visez et, si n\xE9cessaire, coupez l\u2019extrait avant de l\u2019envoyer.",
    "external.logiGuide.text6": "Actions et flux de travail rapides",
    "external.logiGuide.text7": "Ouvrez le menu de la cl\xE9 \xE0 c\xF4t\xE9 de la bo\xEEte de message. Les actions rapides affichent des suggestions pour le panneau actif. Dans Workflows, choisissez une carte et r\xE9pondez dans le chat ou utilisez les s\xE9lecteurs Salesforce.",
    "external.logiGuide.text8": "Rechercher une erreur",
    "external.logiGuide.text9": "Collez une erreur, joignez un journal ou choisissez un journal dans l'organisation. Ouvrez les r\xE9f\xE9rences pour v\xE9rifier les preuves.",
    "external.logiGuide.text30": "Appuyez sur Stop pendant que Logi r\xE9pond. Si une r\xE9ponse partielle a \xE9t\xE9 enregistr\xE9e, utilisez Continuer pour reprendre \xE0 partir de ce point.",
    "external.logiGuide.text31": "Acc\xE8s, approbations et mod\xE8les",
    "external.logiGuide.text32": "Acc\xE8s \xE0 l'organisation",
    "external.logiGuide.text33": "Ouvrez les param\xE8tres d'acc\xE8s \xE0 c\xF4t\xE9 de la bo\xEEte de message pour contr\xF4ler si Logi peut lire Salesforce, modifier localement ou demander une ex\xE9cution dans l'organisation s\xE9lectionn\xE9e.",
    "external.logiGuide.text34": "Avant l'ex\xE9cution",
    "external.logiGuide.text35": "V\xE9rifiez l'organisation cible, l'action et l'aper\xE7u dans l'approbation. L'autonomie suit les autorisations et l'environnement. La validation d'un package \xE0 partir de Workflows n\xE9cessite une confirmation et utilise checkOnly.",
    "external.logiGuide.text36": "Mod\xE8le et donn\xE9es",
    "external.logiGuide.text37": "Utilisez le s\xE9lecteur pour choisir un fournisseur et un mod\xE8le. Ouvrez Contexte dans l'en-t\xEAte pour voir l'outil, les organisations et les donn\xE9es pr\xE9par\xE9es. Si Access autorise le partage d\u2019enregistrements, vous pouvez pr\xE9visualiser un \xE9chantillon masqu\xE9 et r\xE9voquer le consentement de Context.",
    "external.logiGuide.text38": "Histoire et exportation",
    "external.logiGuide.text39": "G\xE9rer les conversations",
    "external.logiGuide.text40": "Ouvrez l'historique des discussions pour rouvrir, \xE9pingler, renommer ou archiver une conversation. Vous pouvez restaurer les discussions \xE0 partir d'Archiv\xE9.",
    "external.logiGuide.text41": "Enregistrer le mat\xE9riel",
    "external.logiGuide.text42": "Utilisez Cr\xE9er un document sur une r\xE9ponse. Consultez l'aper\xE7u et choisissez un format de t\xE9l\xE9chargement.",
    "external.logiGuide.text10": "Comparer les organisations",
    "external.logiGuide.text11": "Choisissez l\u2019organisation source, l\u2019organisation cible et le type de m\xE9tadonn\xE9es. Vous pouvez filtrer les diff\xE9rences par objet, \xE9quipe ou d\xE9ploiement.",
    "external.logiGuide.text12": "Analyser l'impact",
    "external.logiGuide.text13": "S\xE9lectionnez un champ, une classe, un flux ou un ensemble d'autorisations. Passez en revue les r\xE9f\xE9rences trouv\xE9es et les ch\xE8ques encore en suspens.",
    "external.logiGuide.text14": "Pr\xE9parer un d\xE9ploiement",
    "external.logiGuide.text15": "S\xE9lectionnez les membres et examinez le manifeste et les tests. Confirmez la validation pour v\xE9rifier son statut ult\xE9rieurement.",
    "external.logiGuide.text16": "Diagnostiquer les autorisations",
    "external.logiGuide.text17": "Choisissez un utilisateur, un objet et une action. Ajoutez un champ ou un enregistrement si le diagnostic l\u2019exige.",
    "external.logiGuide.text18": "R\xE9diger un test Apex",
    "external.logiGuide.text19": "Choisissez la classe et examinez le code g\xE9n\xE9r\xE9. Vous pouvez ouvrir le brouillon dans un onglet d'\xE9diteur s\xE9par\xE9.",
    "external.logiGuide.text20": "V\xE9rifier ce qui est envoy\xE9",
    "external.logiGuide.text21": "Choisissez Rassembler des preuves et ouvrez Ce qui sera envoy\xE9 pour examiner la charge utile avant de l'envoyer au fournisseur.",
    "external.logiGuide.text22": "Arr\xEAter un flux de travail",
    "external.logiGuide.text23": "Appuyez sur le bouton carr\xE9 \xE0 c\xF4t\xE9 de la bo\xEEte de message pour revenir au chat normal. Si Salesforce a d\xE9j\xE0 re\xE7u une validation, vous pouvez toujours v\xE9rifier son statut.",
    "external.logiGuide.text24": "Examiner les messages et les r\xE9ponses",
    "external.logiGuide.text25": "Modifier et renvoyer",
    "external.logiGuide.text26": "Appuyez sur le crayon sous votre message. Modifiez le texte et envoyez-le pour ouvrir une conversation r\xE9vis\xE9e.",
    "external.logiGuide.text27": "R\xE9g\xE9n\xE9rer et comparer",
    "external.logiGuide.text28": "R\xE9g\xE9n\xE9rez une r\xE9ponse pour obtenir une autre version. Utilisez Comparer les r\xE9ponses pour examiner les versions et choisir celle \xE0 afficher dans le chat.",
    "external.logiGuide.text29": "Arr\xEAter et reprendre",
    "external.quickAction.success": "La Record Quick Action \xAB {name} \xBB a \xE9t\xE9 ex\xE9cut\xE9e.",
    "external.quickAction.running": "Ex\xE9cution\u2026",
    "external.quickAction.runningAction": "Ex\xE9cution de la Record Quick Action\u2026",
    "external.quickAction.failed": "Impossible d\u2019ex\xE9cuter la Record Quick Action.",
    "external.quickAction.configure": "Configurer la Record Quick Action",
    "external.quickAction.configureFailed": "Impossible d\u2019ouvrir la configuration de la Record Quick Action.",
    "external.healthResult.Clase / trigger": "Classe / d\xE9clencheur",
    "external.healthResult.Cubiertas": "Couvert",
    "external.healthResult.No cubiertas": "D\xE9couvert",
    "external.healthResult.Cobertura": "Couverture",
    "external.healthResult.Versi\xF3n API": "Version API",
    "external.healthResult.Componentes": "Composants",
    "external.healthResult.Licencia": "Licence",
    "external.healthResult.Usadas": "Utilis\xE9",
    "external.healthResult.Total": "Total",
    "external.healthResult.Paquete": "Forfait",
    "external.healthResult.Acci\xF3n": "Action",
    "external.healthResult.Secci\xF3n": "Section",
    "external.healthResult.Detalle": "D\xE9tail",
    "external.healthResult.Se\xF1al": "Signal",
    "external.healthResult.Indicador": "Indicateur",
    "external.healthResult.S\xED": "Oui",
    "external.healthResult.No": "Non",
    "external.healthResult.Activo": "Actif",
    "external.healthResult.Inactivo": "Inactif",
    "external.healthResult.V\xE1lidas": "Valide",
    "external.healthResult.No v\xE1lidas": "Invalide",
    "external.healthResult.Configuradas": "Configur\xE9",
    "external.healthResult.No disponible": "Non disponible",
    "external.healthResult.Consultas correctas": "Requ\xEAtes r\xE9ussies",
    "external.healthResult.L\xEDmites medidos": "Limites mesur\xE9es",
    "external.healthResult.Cr\xEDticos \u2265 90%": "Critique \u2265 90\xA0%",
    "external.healthResult.Avisos \u2265 75%": "Avertissements \u2265 75\xA0%",
    "external.healthResult.M\xE9tricas disponibles": "M\xE9triques disponibles",
    "external.healthResult.Puntuaci\xF3n": "Score",
    "external.healthResult.Riesgos": "Risques",
    "external.healthResult.Dato": "Donn\xE9es",
    "external.healthResult.Valor": "Valeur",
    "external.healthResult.Organizaci\xF3n": "Organisation",
    "external.healthResult.Instancia": "Instance",
    "external.healthResult.Tipo": "Tapez",
    "external.healthResult.L\xEDmite": "Limite",
    "external.healthResult.Usado": "Utilis\xE9",
    "external.healthResult.Restante": "Restant",
    "external.healthResult.M\xE1ximo": "Maximale",
    "external.healthResult.% uso": "% utilis\xE9",
    "external.healthResult.M\xE9trica": "M\xE9trique",
    "external.healthResult.Inicio": "Commencer",
    "external.healthResult.Fin": "Fin",
    "external.healthResult.Grupo": "Groupe",
    "external.healthResult.Ajuste": "Param\xE8tre",
    "external.healthResult.Nivel": "Niveau",
    "external.healthResult.Valor org.": "Valeur de l'organisation",
    "external.healthResult.Est\xE1ndar": "Norme",
    "external.healthResult.Estado": "Statut",
    "external.healthResult.Cantidad": "Compter",
    "external.healthResult.Namespace": "Espace de noms",
    "external.healthResult.Versi\xF3n": "Version",
    "external.healthResult.Beta": "B\xEAta",
    "external.healthResult.Automatizaci\xF3n": "Automatisation",
    "external.healthResult.API name": "Nom de l'API",
    "external.healthResult.Etiqueta": "\xC9tiquette",
    "external.healthResult.Personalizable": "Personnalisable",
    "external.healthResult.Modelo de compartici\xF3n": "Mod\xE8le de partage",
    "external.healthResult.Fecha": "Date",
    "external.healthResult.Usuario": "Utilisateur",
    "external.healthResult.Estados": "Statuts",
    "external.healthResult.Fallidos / abortados": "\xC9chec/abandonn\xE9",
    "external.healthResult.Fallidos / abortados (7 d\xEDas)": "\xC9chec/abandonn\xE9 (7\xA0jours)",
    "external.healthResult.Jobs": "Emplois",
    "external.healthResult.Con error": "Avec des erreurs",
    "external.healthResult.Cobertura global": "Couverture globale",
    "external.healthResult.\xDAltimo run": "Derni\xE8re course",
    "external.healthResult.Fallos \xFAltimo run": "Derniers \xE9checs d'ex\xE9cution",
    "external.healthResult.API m\xE1s reciente usada": "Derni\xE8re version de l'API utilis\xE9e",
    "external.healthResult.Tipos": "Esp\xE8ces",
    "external.healthResult.Licencias usadas": "Licences utilis\xE9es",
    "external.healthResult.Paquetes": "Forfaits",
    "external.healthResult.Licencias de paquete/PSL": "Forfait / Licences PSL",
    "external.healthResult.Licencias \u2265 90%": "Licences \u2265 90%",
    "external.healthResult.Flows": "Flux",
    "external.healthResult.Triggers": "D\xE9clencheurs",
    "external.healthResult.Workflow rules": "R\xE8gles de flux de travail",
    "external.healthResult.Objetos": "Objets",
    "external.healthResult.Custom objects": "Objets personnalis\xE9s",
    "external.healthResult.Eventos mostrados": "\xC9v\xE9nements affich\xE9s",
    "external.healthResult.Estados de login": "Statuts de connexion",
    "external.healthResult.Connected apps": "Applications connect\xE9es",
    "external.healthResult.Clases no v\xE1lidas": "Cours invalides",
    "external.healthResult.Trace flags activos": "Indicateurs de trace actifs",
    "external.healthResult.L\xEDneas": "Lignes",
    "external.healthResult.Nombre": "Nom",
    "external.healthResult.Permiso": "Permission",
    "external.healthResult.Asignaciones": "Affectations",
    "external.healthResult.Apertura": "Exposition",
    "external.healthResult.Endpoint": "Endpoint",
    "external.healthResult.Abierto": "Ouvert",
    "external.healthResult.Restringido": "Restreint",
    "external.healthResult.Inseguro": "Non s\xE9curis\xE9",
    "external.healthResult.HTTPS": "HTTPS",
    "external.healthResult.Metadatos personalizados": "M\xE9tadonn\xE9es personnalis\xE9es",
    "external.healthResult.Eventos de plataforma": "\xC9v\xE9nements de plateforme",
    "external.healthResult.Objetos externos": "Objets externes",
    "external.healthResult.Big objects": "Big objects",
    "external.healthResult.Personalizados": "Personnalis\xE9s",
    "external.healthResult.Campos personalizados": "Champs personnalis\xE9s",
    "external.healthResult.Objetos con \u2265 400 campos": "Objets avec \u2265 400 champs",
    "external.healthResult.Modelos abiertos": "Mod\xE8les ouverts",
    "external.healthResult.Logins (30 d\xEDas)": "Connexions (30 jours)",
    "external.healthResult.Logins fallidos (30 d\xEDas)": "Connexions \xE9chou\xE9es (30 jours)",
    "external.healthResult.Usuarios": "Utilisateurs",
    "external.healthResult.Activos": "Actifs",
    "external.healthResult.Inactivos": "Inactifs",
    "external.healthResult.Sin acceso en 90 d\xEDas": "Sans connexion depuis 90 jours",
    "external.healthResult.Usuarios activos": "Utilisateurs actifs",
    "external.healthResult.Usuarios inactivos": "Utilisateurs inactifs",
    "external.healthResult.Licencia recuperable": "Licence r\xE9cup\xE9rable",
    "external.healthResult.Perfil": "Profil",
    "external.healthResult.Permission set": "Permission set",
    "external.healthResult.Modify All Data": "Modify All Data",
    "external.healthResult.View All Data": "View All Data",
    "external.healthResult.Con Modify All Data": "Avec Modify All Data",
    "external.healthResult.Con View All Data": "Avec View All Data",
    "external.healthResult.Asignaciones activas": "Affectations actives",
    "external.healthResult.Named Credential": "Named Credential",
    "external.healthResult.Remote Site": "Remote Site",
    "external.healthResult.Named Credentials": "Named Credentials",
    "external.healthResult.Remote Sites": "Remote Sites",
    "external.healthResult.Endpoints sin HTTPS": "Endpoints sans HTTPS",
    "external.healthResult.Process Builder": "Process Builder",
    "external.healthResult.Pendiente de migrar a Flow": "\xC0 migrer vers Flow",
    "external.healthResult.Process Builder activos": "Process Builder actifs",
    "external.healthResult.Flows inactivos": "Flows inactifs",
    "external.healthResult.API configurada": "API configur\xE9e",
    "external.healthResult.API m\xE1xima": "API la plus r\xE9cente",
    "external.healthResult. l\xEDneas": " lignes",
    "external.healthResult.Recuento de campos sobre una muestra de 2000 campos personalizados.": "Les comptes de champs proviennent d'un \xE9chantillon de 2000 champs personnalis\xE9s."
  };
  var dictionaries = { es: external_es, en: external_en, fr: external_fr };
  var groupCache = /* @__PURE__ */ new Map();
  function externalGroup(lang, group, nested = false) {
    const selected = dictionaries[lang] ? lang : "es";
    const cacheKey = `${selected}:${group}:${nested}`;
    if (groupCache.has(cacheKey)) return groupCache.get(cacheKey);
    const prefix = `external.${group}.`;
    const result = {};
    for (const [key2, value] of Object.entries(dictionaries[selected])) {
      if (!key2.startsWith(prefix)) continue;
      const path = nested ? key2.slice(prefix.length).split(".") : [key2.slice(prefix.length)];
      let target = result;
      for (const segment of path.slice(0, -1)) target = target[segment] ||= {};
      target[path.at(-1)] = localizeShortcutText(value);
    }
    groupCache.set(cacheKey, result);
    return result;
  }

  // sfInject/lib/strings.js
  function sfInjectT(lang, key2) {
    return externalGroup(lang, "inject")[key2] || key2;
  }
  function sfInjectCommonError(res, lang) {
    return res?.reason === "EXTENSION_CONTEXT_INVALIDATED" ? sfInjectT(lang, "sfInject.common.extensionReloaded") : "";
  }

  // sfInject/content/matchers/debugLogPages.js
  var APEX_DEBUG_LOGS_SETUP_RE = /\/lightning\/setup\/ApexDebugLogs(?:\/(?:home|page)?)?\/?$/i;
  var APEX_DEBUG_LOGS_CLASSIC_FRAME_RE = /\/setup\/ui\/listApexTraces\.apexp$/i;
  function toUrl(url) {
    if (!url) return null;
    try {
      return typeof url === "string" ? new URL(url, "https://example.com") : url;
    } catch {
      return null;
    }
  }
  function isApexDebugLogsSetupPage(url) {
    const u = toUrl(url);
    return !!(u && APEX_DEBUG_LOGS_SETUP_RE.test(u.pathname));
  }
  function isApexDebugLogsClassicFrame(url) {
    const u = toUrl(url);
    return !!(u && APEX_DEBUG_LOGS_CLASSIC_FRAME_RE.test(u.pathname));
  }
  function isApexDebugLogsInjectPage(url) {
    return isApexDebugLogsSetupPage(url) || isApexDebugLogsClassicFrame(url);
  }
  function extractApexLogId(text) {
    const s = String(text || "");
    const q = s.match(/[?&](?:apexLogId|id|file)=(07L[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?)/i);
    if (q) return q[1];
    const m = s.match(/\b(07L[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?)\b/);
    return m ? m[1] : null;
  }

  // sfInject/content/bridge.js
  function sfInjectSend(message2) {
    const unavailable = { ok: false, reason: "EXTENSION_CONTEXT_INVALIDATED" };
    try {
      if (typeof chrome === "undefined" || !chrome.runtime?.id) return Promise.resolve(unavailable);
      return Promise.resolve(chrome.runtime.sendMessage(message2)).catch(() => unavailable);
    } catch {
      return Promise.resolve(unavailable);
    }
  }
  async function fetchSfInjectBootstrap() {
    try {
      return await sfInjectSend({ type: "sfInject:getSettings" });
    } catch {
      return { ok: false, reason: "MESSAGE_FAILED" };
    }
  }
  async function resolveActiveSavedOrg(instanceUrl) {
    try {
      return await sfInjectSend({ type: "sfInject:resolveActiveOrg", instanceUrl });
    } catch {
      return { ok: false, reason: "MESSAGE_FAILED" };
    }
  }
  async function fetchDebugLogCatalog(orgId) {
    try {
      return await sfInjectSend({ type: "sfInject:listDebugLogs", orgId, hours: 48, limit: 200 });
    } catch {
      return { ok: false, reason: "MESSAGE_FAILED" };
    }
  }
  async function openApexLogInViewer(orgId, logId) {
    try {
      return await sfInjectSend({ type: "sfInject:openApexLog", orgId, logId });
    } catch {
      return { ok: false, reason: "MESSAGE_FAILED" };
    }
  }
  async function saveSfInjectPrefsRemote(prefs) {
    try {
      return await sfInjectSend({ type: "sfInject:savePrefs", prefs });
    } catch {
      return { ok: false, reason: "MESSAGE_FAILED" };
    }
  }
  async function fetchUserTraceFlags(orgId) {
    try {
      return await sfInjectSend({ type: "sfInject:listTraceFlags", orgId });
    } catch {
      return { ok: false, reason: "MESSAGE_FAILED" };
    }
  }
  async function fetchDeployStatusInlineDetail(orgId, asyncId) {
    try {
      return await sfInjectSend({ type: "sfInject:getDeployStatusDetail", orgId, asyncId });
    } catch {
      return { ok: false, reason: "MESSAGE_FAILED" };
    }
  }
  async function openDeployStatusApexSource(opts) {
    try {
      return await sfInjectSend({
        type: "sfInject:openApexSource",
        orgId: opts.orgId,
        classId: opts.classId,
        className: opts.className,
        initialLine: opts.initialLine
      });
    } catch {
      return { ok: false, reason: "MESSAGE_FAILED" };
    }
  }
  async function fetchActiveSavedOrgsForDeployDetail() {
    try {
      return await sfInjectSend({ type: "sfInject:listActiveSavedOrgsForDeployDetail" });
    } catch {
      return { ok: false, reason: "MESSAGE_FAILED" };
    }
  }
  async function extendUserTraceFlag(opts) {
    try {
      return await sfInjectSend({
        type: "sfInject:extendTraceFlag",
        orgId: opts.orgId,
        traceFlagId: opts.traceFlagId,
        allowReactivate: opts.allowReactivate,
        startIso: opts.startIso,
        expirationIso: opts.expirationIso
      });
    } catch {
      return { ok: false, reason: "MESSAGE_FAILED" };
    }
  }
  var setupPaletteUsersBridge = Object.freeze({
    search: (orgId, query) => sfInjectSend({ type: "sfInject:searchSetupUsers", orgId, query }),
    details: (orgId, userId) => sfInjectSend({ type: "sfInject:getSetupUserDetails", orgId, userId }),
    permissionSets: (orgId, userId) => sfInjectSend({ type: "sfInject:getUserPermissionAssignments", orgId, userId }),
    permissionSetGroups: (orgId, userId) => sfInjectSend({ type: "sfInject:getUserPermissionGroupAssignments", orgId, userId }),
    availablePermissions: (orgId, userId, kind, query, cursor = null) => sfInjectSend({ type: "sfInject:searchUserAvailablePermissions", orgId, userId, kind, query, cursor }),
    publicGroups: (orgId, userId) => sfInjectSend({ type: "sfInject:getUserPublicGroups", orgId, userId }),
    loginAvailability: (orgId, userId) => sfInjectSend({ type: "sfInject:getUserLoginAsAvailability", orgId, userId }),
    assignPermissionSets: (orgId, userId, ids) => sfInjectSend({ type: "sfInject:assignUserPermissionSets", orgId, userId, ids }),
    removePermissionSets: (orgId, userId, assignmentIds) => sfInjectSend({ type: "sfInject:removeUserPermissionSets", orgId, userId, assignmentIds }),
    assignGroups: (orgId, userId, ids) => sfInjectSend({ type: "sfInject:assignUserPermissionSetGroups", orgId, userId, ids }),
    removeGroups: (orgId, userId, assignmentIds) => sfInjectSend({ type: "sfInject:removeUserPermissionSetGroups", orgId, userId, assignmentIds }),
    traces: (orgId, userId) => sfInjectSend({ type: "sfInject:getUserTraceConfiguration", orgId, userId }),
    createTrace: (orgId, userId, options) => sfInjectSend({ type: "sfInject:createUserTraceFlag", orgId, userId, ...options }),
    updateTrace: (orgId, userId, options) => sfInjectSend({ type: "sfInject:updateUserTraceFlag", orgId, userId, ...options }),
    extendTrace: (orgId, userId, traceFlagId, minutes = 30) => sfInjectSend({ type: "sfInject:extendUserTraceFlag", orgId, userId, traceFlagId, minutes }),
    deleteTrace: (orgId, userId, traceFlagId) => sfInjectSend({ type: "sfInject:deleteUserTraceFlag", orgId, userId, traceFlagId }),
    setPassword: (orgId, userId, password) => sfInjectSend({ type: "sfInject:setUserPassword", orgId, userId, password }),
    preferenceOptions: (orgId) => sfInjectSend({ type: "sfInject:getUserPreferenceOptions", orgId }),
    updateUser: (orgId, userId, fields) => sfInjectSend({ type: "sfInject:updateSetupUser", orgId, userId, fields }),
    openPermissionAnalysis: (orgId, userId) => sfInjectSend({ type: "sfInject:openUserPermissionAnalysis", orgId, userId }),
    loginAs: (orgId, userId, target) => sfInjectSend({ type: "sfInject:openUserLoginAs", orgId, userId, target })
  });

  // sfInject/content/injectors/dom.js
  function findInjectedForLog(doc, integrationId, subKey, logId) {
    return doc.querySelector(
      `[data-sfoc-inject="${integrationId}"][data-sfoc-key="${subKey}"][data-sfoc-log-id="${logId}"]`
    );
  }
  function createSfocActionLink(opts) {
    const doc = opts.ownerDoc || document;
    const a = doc.createElement("a");
    a.href = "#";
    const templateClass = opts.templateLink?.className?.trim();
    a.className = templateClass ? `${templateClass} sfoc-inject-link` : "link-button slds-text-link sfoc-inject-link";
    a.setAttribute("data-sfoc-inject", opts.integrationId);
    a.setAttribute("data-sfoc-key", opts.subKey);
    a.setAttribute("data-sfoc-log-id", opts.logId);
    a.setAttribute("aria-label", opts.ariaLabel);
    a.title = opts.ariaLabel;
    a.textContent = opts.label;
    a.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      opts.onClick();
    });
    return a;
  }

  // sfInject/content/domUtils.js
  function queryAllDeep(root, selector) {
    const out = [];
    const seen = /* @__PURE__ */ new Set();
    function walk(node) {
      if (!node || typeof node.querySelectorAll !== "function") return;
      try {
        for (const el2 of node.querySelectorAll(selector)) {
          if (seen.has(el2)) continue;
          seen.add(el2);
          out.push(el2);
        }
      } catch {
      }
      try {
        if (node instanceof Element && node.shadowRoot) walk(node.shadowRoot);
        for (const el2 of node.querySelectorAll("*")) {
          if (el2.shadowRoot) walk(el2.shadowRoot);
        }
      } catch {
      }
    }
    walk(root);
    return out;
  }

  // sfInject/content/injectors/debugLogOpenViewerDom.js
  var INTEGRATION_ID = "debugLogOpenViewer";
  var NATIVE_ACTION_LINK_SELECTOR = "a.link-button, a.slds-text-link, a.actionLink, button.link-button, button.slds-text-link";
  var VIEW_LABELS = /* @__PURE__ */ new Set(["view", "ver"]);
  var SECONDARY_ACTION_LABELS = /* @__PURE__ */ new Set([
    "delete",
    "analyze",
    "analyse",
    "download",
    "descargar",
    "eliminar",
    "analizar",
    "borrar"
  ]);
  function actionLinkLabel(el2) {
    const text = (el2.textContent || "").trim().toLowerCase();
    if (text) return text;
    const aria = (el2.getAttribute("aria-label") || el2.getAttribute("title") || "").trim().toLowerCase();
    return aria;
  }
  function isNativeDebugLogActionLink(link2) {
    const label = actionLinkLabel(link2);
    return VIEW_LABELS.has(label) || SECONDARY_ACTION_LABELS.has(label);
  }
  function findNativeActionLinksInRow(row) {
    try {
      return [...row.querySelectorAll(NATIVE_ACTION_LINK_SELECTOR)].filter(isNativeDebugLogActionLink);
    } catch {
      return queryAllDeep(row, NATIVE_ACTION_LINK_SELECTOR).filter(isNativeDebugLogActionLink);
    }
  }
  function isDebugLogActionRow(row) {
    const links = findNativeActionLinksInRow(row);
    const labels = new Set(links.map((a) => actionLinkLabel(a)));
    const hasView = [...labels].some((l) => VIEW_LABELS.has(l));
    const hasOther = [...labels].some((l) => SECONDARY_ACTION_LABELS.has(l));
    return hasView && hasOther;
  }
  function isDebugLogsTableDocument(doc) {
    if (!doc) return false;
    const title = (doc.querySelector("h1.pageType, h2.mainTitle, .pageType, .mainTitle")?.textContent || "").toLowerCase();
    if (title.includes("debug log")) return true;
    return findDebugLogActionRows(doc).length > 0;
  }
  function extractLogIdFromRow(row) {
    if (!row) return null;
    const attrCandidates = [
      row.getAttribute("data-row-key-value"),
      row.getAttribute("data-record-id"),
      row.getAttribute("data-key"),
      row.getAttribute("data-id")
    ];
    for (const raw of attrCandidates) {
      const id = extractApexLogId(String(raw || ""));
      if (id) return id.slice(0, 15);
    }
    for (const el2 of queryAllDeep(row, "a[href], button[onclick], [data-href], [onclick]")) {
      const href = el2.getAttribute("href") || el2.getAttribute("data-href") || "";
      const fromHref = extractApexLogId(href);
      if (fromHref) return fromHref.slice(0, 15);
      const onclick = el2.getAttribute("onclick") || "";
      const fromOnclick = extractApexLogId(onclick);
      if (fromOnclick) return fromOnclick.slice(0, 15);
    }
    const text = row.textContent || "";
    const m = text.match(/\b(07L[a-zA-Z0-9]{12})\b/);
    return m ? m[1] : null;
  }
  function findDebugLogActionsHost(row) {
    const actionLinks = findNativeActionLinksInRow(row);
    if (!actionLinks.length) return null;
    const parent = actionLinks[0].parentElement;
    if (!parent) return null;
    if (parent.matches('td, th, [role="gridcell"], div, span')) return parent;
    return actionLinks[actionLinks.length - 1].parentElement;
  }
  function getDebugLogsScanRoot(doc) {
    const table = doc.getElementById("Apex_Trace_List:traceForm:traceTable");
    if (table) return table;
    return doc;
  }
  function findDebugLogActionRows(doc) {
    const rows = [];
    const seen = /* @__PURE__ */ new Set();
    const root = getDebugLogsScanRoot(doc);
    let candidates;
    try {
      candidates = root.querySelectorAll('tbody tr, tr.dataRow, tr[class*="dataRow"], [role="row"]');
    } catch {
      candidates = queryAllDeep(root, 'tr, [role="row"]');
    }
    for (const row of candidates) {
      if (!(row instanceof Element) || seen.has(row)) continue;
      if (row.closest('thead, [role="columnheader"]')) continue;
      if (!isDebugLogActionRow(row)) continue;
      seen.add(row);
      rows.push(row);
    }
    return rows;
  }

  // sfInject/content/injectors/debugLogRowResolver.js
  async function resolveDebugLogRowsWithIds(doc, orgId, fetchCatalog) {
    const listRows = findDebugLogActionRows(doc);
    if (!listRows.length) return [];
    const pairs = listRows.map((row) => ({
      row,
      logId: extractLogIdFromRow(row)
    }));
    const needsCatalog = pairs.some((p) => !p.logId);
    let catalog = [];
    if (needsCatalog) {
      try {
        const res = await fetchCatalog(orgId);
        if (res?.ok && Array.isArray(res.logs)) catalog = res.logs;
      } catch {
      }
    }
    return listRows.map((row, index) => {
      const fromDom = extractLogIdFromRow(row);
      const fromApi = catalog[index]?.id ? String(catalog[index].id).slice(0, 15) : null;
      const logId = fromDom || fromApi;
      return logId ? { row, logId } : null;
    }).filter(Boolean);
  }

  // sfInject/content/injectors/observer.js
  function mountDebouncedDomObserver(doc, run, opts = {}) {
    const debounceMs = opts.debounceMs ?? 300;
    const cooldownMs = opts.cooldownMs ?? 0;
    let timer = null;
    let cooldownTimer = null;
    let suspended = false;
    const release = () => {
      if (cooldownTimer != null) clearTimeout(cooldownTimer);
      if (cooldownMs > 0) {
        cooldownTimer = setTimeout(() => {
          cooldownTimer = null;
          suspended = false;
        }, cooldownMs);
        return;
      }
      queueMicrotask(() => {
        suspended = false;
      });
    };
    const schedule = () => {
      if (suspended) return;
      if (timer != null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        if (suspended || !doc.body) return;
        suspended = true;
        try {
          const result = run();
          if (result && typeof /** @type {Promise<void>} */
          result.then === "function") {
            result.then(release, release);
          } else {
            release();
          }
        } catch {
          suspended = false;
        }
      }, debounceMs);
    };
    const observer = new MutationObserver(() => schedule());
    const start = () => {
      if (!doc.body) return;
      run();
      observer.observe(doc.body, { childList: true, subtree: true });
    };
    if (doc.body) {
      start();
    } else {
      doc.addEventListener("DOMContentLoaded", start, { once: true });
    }
    return () => {
      if (timer != null) clearTimeout(timer);
      if (cooldownTimer != null) clearTimeout(cooldownTimer);
      observer.disconnect();
    };
  }

  // sfInject/content/injectors/debugLogOpenViewer.js
  var opening = false;
  var injectInFlight = false;
  var catalogPromise = null;
  async function handleOpenLog(ctx, logId) {
    if (opening || !ctx.orgId || !logId) return;
    opening = true;
    try {
      const res = await openApexLogInViewer(ctx.orgId, logId);
      if (!res?.ok) {
        const msg = sfInjectCommonError(res, ctx.lang) || (res?.reason === "NO_SID" ? sfInjectT(ctx.lang, "sfInject.debugLogOpenViewer.errorNoSession") : res?.reason === "ORG_NOT_SAVED" ? sfInjectT(ctx.lang, "sfInject.debugLogOpenViewer.errorOrgNotSaved") : res?.error || sfInjectT(ctx.lang, "sfInject.debugLogOpenViewer.errorOpen"));
        ctx.onError?.(msg);
      }
    } finally {
      opening = false;
    }
  }
  function fetchCatalogCached(orgId) {
    if (!catalogPromise) {
      catalogPromise = fetchDebugLogCatalog(orgId).then((res) => res?.ok && Array.isArray(res.logs) ? res.logs : []).catch(() => []);
    }
    return catalogPromise.then((logs) => ({ ok: true, logs: logs || [] }));
  }
  function injectRowActionLink(row, ctx, logId) {
    const subKey = "row-link";
    const ownerDoc = row.ownerDocument || document;
    if (findInjectedForLog(ownerDoc, INTEGRATION_ID, subKey, logId)) return;
    const host = findDebugLogActionsHost(row);
    if (!host) return;
    const templateLink = host.querySelector("a.actionLink, a.link-button, a.slds-text-link");
    const link2 = createSfocActionLink({
      ownerDoc,
      label: sfInjectT(ctx.lang, "sfInject.debugLogOpenViewer.button"),
      ariaLabel: sfInjectT(ctx.lang, "sfInject.debugLogOpenViewer.ariaOpen"),
      onClick: () => void handleOpenLog(ctx, logId),
      integrationId: INTEGRATION_ID,
      subKey,
      logId,
      templateLink: templateLink || void 0
    });
    host.appendChild(ownerDoc.createTextNode(" | "));
    host.appendChild(link2);
  }
  async function injectDebugLogOpenViewer(doc, ctx) {
    if (injectInFlight) return;
    injectInFlight = true;
    try {
      const rows = await resolveDebugLogRowsWithIds(doc, ctx.orgId, fetchCatalogCached);
      for (const { row, logId } of rows) {
        injectRowActionLink(row, ctx, logId);
      }
      if (rows.length && doc.documentElement) {
        doc.documentElement.setAttribute("data-sfoc-inject-status", "active");
      }
    } finally {
      injectInFlight = false;
    }
  }
  function mountDebugLogOpenViewer(doc, ctx) {
    catalogPromise = null;
    return mountDebouncedDomObserver(
      doc,
      () => {
        void injectDebugLogOpenViewer(doc, ctx).catch(() => {
        });
      },
      { debounceMs: 400 }
    );
  }
  function isParentDebugLogsHomePage() {
    try {
      return isApexDebugLogsInjectPage(window.top.location.href);
    } catch {
      return isApexDebugLogsInjectPage(location.href);
    }
  }
  var debugLogOpenViewerIntegration = {
    id: INTEGRATION_ID,
    isParentPageActive: isParentDebugLogsHomePage,
    isFrameRelevant: isDebugLogsTableDocument,
    mount(doc, ctx) {
      return mountDebugLogOpenViewer(doc, ctx);
    },
    retryInject(doc, ctx) {
      if (findDebugLogActionRows(doc).length > 0) {
        void injectDebugLogOpenViewer(doc, ctx);
      }
    }
  };

  // sfInject/content/injectors/debugLogsTableOrderDom.js
  var INTEGRATION_ID2 = "debugLogsTableOrder";
  var TRACE_FORM_ID = "Apex_Trace_List:traceForm";
  var MONITORED_FORM_ID = "Apex_Trace_List:monitoredUsersForm";
  var ORDER_APPLIED_ATTR = "data-sfoc-debug-logs-order";
  function containsUserTraceFlags(el2) {
    if (!el2 || typeof el2.querySelector !== "function") return false;
    if (el2.querySelector(`[id="${MONITORED_FORM_ID}"]`)) return true;
    for (const h2 of el2.querySelectorAll("h2.mainTitle")) {
      if (/user trace flags/i.test((h2.textContent || "").trim())) return true;
    }
    return false;
  }
  function findOuterTbodyRow(el2, excludeTr = null) {
    let node = el2;
    while (node) {
      if (node.tagName === "TR" && node.parentElement?.tagName === "TBODY" && node !== excludeTr && containsUserTraceFlags(node)) {
        return (
          /** @type {HTMLTableRowElement} */
          node
        );
      }
      node = node.parentElement;
    }
    return null;
  }
  function isApexDebugLogsSetupDocument(doc) {
    if (!doc) return false;
    return !!(doc.getElementById(TRACE_FORM_ID) || doc.getElementById(MONITORED_FORM_ID));
  }
  function findDebugLogsSectionRow(doc) {
    const form = doc.getElementById(TRACE_FORM_ID);
    if (!form) return null;
    const tr = form.closest?.("tr") ?? null;
    if (!tr || tr.tagName !== "TR") return null;
    if (!tr.querySelector(`[id="${TRACE_FORM_ID}"]`)) return null;
    return (
      /** @type {HTMLTableRowElement} */
      tr
    );
  }
  function findUserTraceFlagsSectionRow(doc, debugTr = null) {
    const debugRow = debugTr || findDebugLogsSectionRow(doc);
    if (debugRow?.parentElement) {
      let prev = debugRow.previousElementSibling;
      while (prev) {
        if (prev.tagName === "TR" && containsUserTraceFlags(prev)) {
          return (
            /** @type {HTMLTableRowElement} */
            prev
          );
        }
        prev = prev.previousElementSibling;
      }
    }
    const form = doc.getElementById(MONITORED_FORM_ID);
    if (!form) return null;
    return findOuterTbodyRow(form, debugRow);
  }
  function isDebugLogsAboveUserTraceFlags(doc) {
    const debugTr = findDebugLogsSectionRow(doc);
    const userTr = findUserTraceFlagsSectionRow(doc, debugTr);
    if (!debugTr || !userTr || debugTr === userTr) return false;
    if (debugTr.parentElement !== userTr.parentElement) return false;
    const parent = debugTr.parentElement;
    const rows = [...parent.children].filter((child) => child.tagName === "TR");
    const debugIdx = rows.indexOf(debugTr);
    const userIdx = rows.indexOf(userTr);
    return debugIdx !== -1 && userIdx !== -1 && debugIdx < userIdx;
  }
  function reorderDebugLogsAboveUserTraceFlags(doc) {
    const debugTr = findDebugLogsSectionRow(doc);
    const userTr = findUserTraceFlagsSectionRow(doc, debugTr);
    if (!debugTr || !userTr) return { ok: false, reason: "not-found" };
    if (debugTr === userTr) return { ok: false, reason: "same-row" };
    const parent = debugTr.parentElement;
    if (!parent || parent !== userTr.parentElement) {
      return { ok: false, reason: "different-parent" };
    }
    if (isDebugLogsAboveUserTraceFlags(doc)) {
      doc.documentElement?.setAttribute(ORDER_APPLIED_ATTR, "applied");
      return { ok: true, reason: "already-ordered" };
    }
    parent.insertBefore(debugTr, userTr);
    doc.documentElement?.setAttribute(ORDER_APPLIED_ATTR, "applied");
    return { ok: true, reason: "reordered" };
  }

  // sfInject/content/injectors/debugLogsTableOrder.js
  function applyDebugLogsTableOrder(doc) {
    if (!isApexDebugLogsSetupDocument(doc)) return;
    if (isDebugLogsAboveUserTraceFlags(doc)) return;
    const result = reorderDebugLogsAboveUserTraceFlags(doc);
    if (result.ok && doc.documentElement) {
      doc.documentElement.setAttribute("data-sfoc-inject-status", "active");
    }
  }
  function mountDebugLogsTableOrder(doc) {
    applyDebugLogsTableOrder(doc);
    return () => {
    };
  }
  function isParentDebugLogsHomePage2() {
    try {
      return isApexDebugLogsInjectPage(window.top.location.href);
    } catch {
      return isApexDebugLogsInjectPage(location.href);
    }
  }
  var debugLogsTableOrderIntegration = {
    id: INTEGRATION_ID2,
    isParentPageActive: isParentDebugLogsHomePage2,
    isFrameRelevant: isApexDebugLogsSetupDocument,
    mount(doc) {
      return mountDebugLogsTableOrder(doc);
    },
    retryInject(doc) {
      if (isApexDebugLogsSetupDocument(doc) && !isDebugLogsAboveUserTraceFlags(doc)) {
        applyDebugLogsTableOrder(doc);
      }
    }
  };

  // sfInject/content/matchers/classicDateTime.js
  var DATE_TIME_RE = /(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])\.?\s?m\.?/i;
  var DATE_TIME_RE_24H = /(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?/;
  function detectClassicDateOrder(samples) {
    for (const text of samples) {
      const raw = String(text || "").trim();
      const m = raw.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})/);
      if (!m) continue;
      const a = Number(m[1]);
      const b = Number(m[2]);
      if (a > 12 && b <= 12) return "dmy";
      if (b > 12 && a <= 12) return "mdy";
    }
    return "dmy";
  }
  function resolveDayMonth(a, b, order) {
    if (a > 12 && b <= 12) return { day: a, month: b };
    if (b > 12 && a <= 12) return { day: b, month: a };
    return order === "mdy" ? { day: b, month: a } : { day: a, month: b };
  }
  function parseClassicDateTimeMs(text, orderOrLang = "dmy") {
    const raw = String(text || "").trim();
    if (!raw) return NaN;
    const order = orderOrLang === "mdy" || orderOrLang === "en" ? "mdy" : orderOrLang === "dmy" || orderOrLang === "es" ? "dmy" : "dmy";
    const ampm = raw.match(DATE_TIME_RE);
    const m = ampm || raw.match(DATE_TIME_RE_24H);
    if (!m) return NaN;
    const { day, month } = resolveDayMonth(Number(m[1]), Number(m[2]), order);
    let year = Number(m[3]);
    if (year < 100) year += 2e3;
    let hours = Number(m[4]);
    const minutes = Number(m[5]);
    const seconds = m[6] ? Number(m[6]) : 0;
    if (ampm) {
      const meridiem = String(m[7] || "").toLowerCase();
      if (meridiem === "p" && hours < 12) hours += 12;
      if (meridiem === "a" && hours === 12) hours = 0;
    }
    if (month < 1 || month > 12 || day < 1 || day > 31 || hours > 23 || minutes > 59) return NaN;
    const ms = new Date(year, month - 1, day, hours, minutes, seconds, 0).getTime();
    return Number.isFinite(ms) ? ms : NaN;
  }
  function formatClassicDateTime(iso, orderOrLang = "dmy") {
    const ms = Date.parse(String(iso || ""));
    if (!Number.isFinite(ms)) return "";
    const d = new Date(ms);
    const pad = (n) => String(n).padStart(2, "0");
    const day = d.getDate();
    const month = d.getMonth() + 1;
    const year = d.getFullYear();
    const hh = pad(d.getHours());
    const mm = pad(d.getMinutes());
    const mdy = orderOrLang === "mdy" || orderOrLang === "en";
    if (mdy) {
      return `${month}/${day}/${year}, ${hh}:${mm}`;
    }
    return `${day}/${month}/${year}, ${hh}:${mm}`;
  }

  // sfInject/content/ui.js
  var TOAST_APP_NAME = "Salesforce Org Compare";
  var SVG_NS = "http://www.w3.org/2000/svg";
  var TOAST_ICON_PATHS = {
    error: ["M12 8v5", "M12 16.5h.01", "M10.3 3.9 2.6 17.2A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0z"],
    success: ["M20 6 9 17l-5-5"],
    info: ["M12 11v5", "M12 7.5h.01", "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"]
  };
  function setInjectStatus(status) {
    try {
      document.documentElement?.setAttribute("data-sfoc-inject-status", status);
    } catch {
    }
  }
  function createToastIcon(doc, kind) {
    const svg = doc.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "sfoc-inject-toast-icon");
    svg.setAttribute("aria-hidden", "true");
    for (const d of TOAST_ICON_PATHS[kind] || TOAST_ICON_PATHS.info) {
      const path = doc.createElementNS(SVG_NS, "path");
      path.setAttribute("d", d);
      svg.appendChild(path);
    }
    return svg;
  }
  function createToastBrand(doc) {
    const brand = doc.createElement("div");
    brand.className = "sfoc-inject-toast-brand";
    const logo = doc.createElement("img");
    logo.className = "sfoc-inject-toast-logo";
    logo.alt = "";
    logo.setAttribute("aria-hidden", "true");
    try {
      logo.src = chrome.runtime.getURL("icons/icon-32.png");
    } catch {
    }
    const title = doc.createElement("span");
    title.className = "sfoc-inject-toast-title";
    title.textContent = TOAST_APP_NAME;
    brand.append(logo, title);
    return brand;
  }
  function buildToast(doc, kind, message2, leading) {
    const el2 = doc.createElement("div");
    el2.className = `sfoc-inject-toast sfoc-inject-toast--${kind}`;
    el2.setAttribute("role", kind === "error" ? "alert" : "status");
    const body = doc.createElement("div");
    body.className = "sfoc-inject-toast-body";
    const text = doc.createElement("span");
    text.className = "sfoc-inject-toast-message";
    text.textContent = message2;
    body.append(leading, text);
    el2.append(createToastBrand(doc), body);
    return el2;
  }
  function toastHost(doc) {
    let host = doc.querySelector(".sfoc-inject-toast-stack");
    if (!host) {
      host = doc.createElement("div");
      host.className = "sfoc-inject-toast-stack";
      doc.body.appendChild(host);
    }
    return host;
  }
  function removeToast(el2) {
    const host = el2.parentElement;
    el2.remove();
    if (host?.classList.contains("sfoc-inject-toast-stack") && !host.childElementCount) host.remove();
  }
  function showInjectToast(message2, isError = false) {
    try {
      const doc = document;
      if (!doc.body) return;
      const kind = isError ? "error" : "success";
      const el2 = buildToast(doc, kind, message2, createToastIcon(doc, kind));
      toastHost(doc).appendChild(el2);
      setTimeout(() => removeToast(el2), isError ? 6e3 : 4e3);
    } catch {
    }
  }
  function showInjectLoadingToast(message2) {
    try {
      const doc = document;
      if (!doc.body) return () => {
      };
      const spinner = doc.createElement("span");
      spinner.className = "sfoc-inject-toast-spinner";
      spinner.setAttribute("aria-hidden", "true");
      const el2 = buildToast(doc, "loading", message2, spinner);
      toastHost(doc).appendChild(el2);
      return () => removeToast(el2);
    } catch {
      return () => {
      };
    }
  }

  // sfInject/content/matchers/traceFlagIds.js
  var TRACE_FLAG_ID_RE = /7tf[a-zA-Z0-9]{12,15}/i;
  function decodeSalesforceHref(raw) {
    let s = String(raw || "");
    if (!s) return "";
    for (let i = 0; i < 4; i += 1) {
      if (!/%[0-9a-fA-F]{2}/.test(s)) break;
      try {
        const next = decodeURIComponent(s.replace(/\+/g, " "));
        if (next === s) break;
        s = next;
      } catch {
        break;
      }
    }
    const entities = { amp: "&", "#39": "'", quot: '"', lt: "<", gt: ">" };
    return s.replace(/&(amp|#39|quot|lt|gt);/gi, (match, name) => {
      return entities[String(name).toLowerCase()] ?? match;
    });
  }
  function normalizeTraceFlagId(raw) {
    const decoded = decodeSalesforceHref(raw);
    const m = decoded.match(TRACE_FLAG_ID_RE) || String(raw || "").match(TRACE_FLAG_ID_RE);
    if (!m) return null;
    return m[0].slice(0, 15);
  }

  // sfInject/content/injectors/userTraceFlagsEnhanceDom.js
  var INTEGRATION_ID3 = "userTraceFlagsEnhance";
  var MONITORED_FORM_ID2 = "Apex_Trace_List:monitoredUsersForm";
  var DEL_TRACE_FLAG_SELECTOR = 'a[href*="delTraceFlag"], a[onclick*="delTraceFlag"]';
  var FILTER_WRAP_ATTR = "data-sfoc-utf-filter";
  var BADGE_ATTR = "data-sfoc-utf-badge";
  var ROW_HIDDEN_ATTR = "data-sfoc-utf-hidden";
  var ROW_TRACE_ATTR = "data-sfoc-utf-trace-id";
  var SYNTHETIC_ROW_ATTR = "data-sfoc-utf-synthetic";
  var NATIVE_PAGER_HIDDEN_ATTR = "data-sfoc-utf-pager-hidden";
  var TRACE_ACTION_LABELS = /* @__PURE__ */ new Set([
    "del",
    "delete",
    "eliminar",
    "borrar",
    "edit",
    "editar",
    "modify",
    "modificar",
    "filters",
    "filter",
    "filtros",
    "filtro"
  ]);
  var USER_ID_RE = /005[a-zA-Z0-9]{12,15}/i;
  function findDelTraceFlagLink(root) {
    if (!root || typeof root.querySelector !== "function") return null;
    try {
      return root.querySelector(DEL_TRACE_FLAG_SELECTOR);
    } catch {
      return null;
    }
  }
  function actionLinkLabel2(el2) {
    const text = (el2.textContent || "").trim().toLowerCase().replace(/\s+/g, " ");
    if (text && text.length < 40) return text;
    return (el2.getAttribute("aria-label") || el2.getAttribute("title") || "").trim().toLowerCase().split(/[\s—–-]+/)[0];
  }
  function normalizeUserId(raw) {
    const decoded = decodeSalesforceHref(raw);
    const m = decoded.match(USER_ID_RE) || String(raw || "").match(USER_ID_RE);
    if (!m) return null;
    return m[0].slice(0, 15);
  }
  function isUserTraceFlagsDocument(doc) {
    if (!doc) return false;
    if (doc.getElementById?.(MONITORED_FORM_ID2)) return true;
    return !!findDelTraceFlagLink(doc);
  }
  function findMonitoredUsersForm(doc) {
    return doc?.getElementById?.(MONITORED_FORM_ID2) || null;
  }
  function findTraceActionLinksInRow(row) {
    let links;
    try {
      links = [...row.querySelectorAll("a")];
    } catch {
      links = queryAllDeep(row, "a");
    }
    return links.filter((a) => {
      const label = actionLinkLabel2(a);
      if (TRACE_ACTION_LABELS.has(label)) return true;
      const title = (a.getAttribute("title") || "").trim().toLowerCase();
      return /^(del|delete|eliminar|edit|editar|modify|modificar|filter)\b/.test(title);
    });
  }
  function extractTraceFlagIdFromRow(row) {
    if (!row) return null;
    const cached = normalizeTraceFlagId(row.getAttribute(ROW_TRACE_ATTR) || "");
    if (cached) return cached;
    const delLink = findDelTraceFlagLink(row);
    if (delLink) {
      const fromDel = normalizeTraceFlagId(
        `${delLink.getAttribute("href") || ""} ${delLink.getAttribute("onclick") || ""}`
      );
      if (fromDel) return fromDel;
    }
    const attrCandidates = [
      row.getAttribute("data-row-key-value"),
      row.getAttribute("data-record-id"),
      row.getAttribute("data-key"),
      row.getAttribute("data-id")
    ];
    for (const raw of attrCandidates) {
      const id = normalizeTraceFlagId(String(raw || ""));
      if (id) return id;
    }
    let els;
    try {
      els = row.querySelectorAll("a[href], [onclick], input[value], input[name]");
    } catch {
      els = queryAllDeep(row, "a[href], [onclick], input[value], input[name]");
    }
    for (const el2 of els) {
      for (const chunk of [
        el2.getAttribute("href") || "",
        el2.getAttribute("onclick") || "",
        el2.getAttribute("value") || "",
        el2.getAttribute("name") || "",
        el2.getAttribute("title") || ""
      ]) {
        const id = normalizeTraceFlagId(chunk);
        if (id) return id;
      }
    }
    return normalizeTraceFlagId(row.textContent || "");
  }
  function extractUserIdFromRow(row) {
    if (!row) return null;
    let els;
    try {
      els = row.querySelectorAll("a[href], [onclick], input[value]");
    } catch {
      els = queryAllDeep(row, "a[href], [onclick], input[value]");
    }
    for (const el2 of els) {
      for (const chunk of [
        el2.getAttribute("href") || "",
        el2.getAttribute("onclick") || "",
        el2.getAttribute("value") || ""
      ]) {
        const id = normalizeUserId(chunk);
        if (id) return id;
      }
    }
    return null;
  }
  function isUserTraceFlagRow(row) {
    if (!row) return false;
    if (!findDelTraceFlagLink(row)) return false;
    try {
      if (row.querySelector("table")) return false;
    } catch {
    }
    return !!extractTraceFlagIdFromRow(row);
  }
  function findTraceActionsHost(row) {
    const actionCol = row.querySelector?.("td.actionColumn, th.actionColumn");
    if (actionCol) return actionCol;
    const actionLinks = findTraceActionLinksInRow(row);
    if (actionLinks.length && actionLinks[0].parentElement) {
      return actionLinks[0].parentElement;
    }
    return row.querySelector?.("td:first-child") || null;
  }
  function findUserTraceFlagsTable(root) {
    const doc = root?.ownerDocument || root;
    const link2 = findDelTraceFlagLink(root) || findDelTraceFlagLink(doc);
    if (!link2) return null;
    const table = link2.closest?.("table") || null;
    return (
      /** @type {HTMLTableElement | null} */
      table
    );
  }
  function findExpirationColumnIndex(table) {
    const headerRow = table.querySelector("thead tr") || table.querySelector("tr.headerRow") || table.querySelector("tr");
    if (!headerRow) return -1;
    const cells = [...headerRow.querySelectorAll("th, td")];
    for (let i = 0; i < cells.length; i += 1) {
      const text = (cells[i].textContent || "").trim().toLowerCase();
      if (/expiration|caducidad|expiraci|fecha de caducidad/.test(text)) return i;
    }
    return -1;
  }
  function readRowCellText(row, index) {
    if (!row || index < 0) return "";
    let cells;
    try {
      cells = row.querySelectorAll("td, th");
    } catch {
      return "";
    }
    const cell2 = cells[index];
    return cell2 ? (cell2.textContent || "").trim() : "";
  }
  function findUserTraceFlagRows(doc) {
    const table = findUserTraceFlagsTable(doc);
    if (!table) return [];
    const rows = [];
    const seen = /* @__PURE__ */ new Set();
    let candidates;
    try {
      candidates = table.querySelectorAll("tr");
    } catch {
      candidates = queryAllDeep(table, "tr");
    }
    for (const row of candidates) {
      if (seen.has(row)) continue;
      if (row.classList?.contains("headerRow")) continue;
      if (!isUserTraceFlagRow(row)) continue;
      seen.add(row);
      rows.push(row);
    }
    return rows;
  }
  function findFilterInsertPoint(doc) {
    const form = findMonitoredUsersForm(doc);
    if (form?.parentElement) {
      return { parent: form.parentElement, before: form.nextElementSibling };
    }
    const dataTable = findUserTraceFlagsTable(doc);
    if (dataTable?.parentElement) {
      return { parent: dataTable.parentElement, before: dataTable };
    }
    return null;
  }
  function findExistingFilterWrap(doc) {
    return doc.querySelector(`[${FILTER_WRAP_ATTR}]`);
  }
  function ensureFilterCheckbox(doc, labelText, checked, onChange) {
    let wrap = findExistingFilterWrap(doc);
    if (wrap) {
      wrap._sfocOnChange = onChange;
      const input2 = (
        /** @type {HTMLInputElement | null} */
        wrap.querySelector('input[type="checkbox"]')
      );
      const span2 = wrap.querySelector(".sfoc-utf-filter-text");
      if (span2 && span2.textContent !== labelText) span2.textContent = labelText;
      if (input2 && input2.checked !== checked) input2.checked = checked;
      return wrap;
    }
    const insert = findFilterInsertPoint(doc);
    if (!insert) {
      return doc.createElement("div");
    }
    wrap = doc.createElement("div");
    wrap.className = "sfoc-utf-filter";
    wrap.setAttribute(FILTER_WRAP_ATTR, "1");
    wrap.setAttribute("data-sfoc-inject", INTEGRATION_ID3);
    wrap._sfocOnChange = onChange;
    const label = doc.createElement("label");
    label.className = "sfoc-utf-filter-label";
    const input = doc.createElement("input");
    input.type = "checkbox";
    input.className = "sfoc-utf-filter-input";
    input.checked = checked;
    input.addEventListener("change", () => {
      wrap._sfocOnChange?.(!!input.checked);
    });
    const span = doc.createElement("span");
    span.className = "sfoc-utf-filter-text";
    span.textContent = labelText;
    label.append(input, span);
    wrap.appendChild(label);
    insert.parent.insertBefore(wrap, insert.before);
    return wrap;
  }
  function setRowFilteredHidden(row, hidden) {
    if (hidden) {
      row.setAttribute(ROW_HIDDEN_ATTR, "1");
      row.style.display = "none";
    } else {
      row.removeAttribute(ROW_HIDDEN_ATTR);
      row.style.display = "";
    }
  }
  function restoreAllUserTraceFlagRows(doc) {
    let nodes;
    try {
      nodes = doc.querySelectorAll(`[${ROW_HIDDEN_ATTR}], [data-sfoc-utf-dim]`);
    } catch {
      return;
    }
    for (const row of nodes) {
      row.removeAttribute(ROW_HIDDEN_ATTR);
      row.removeAttribute("data-sfoc-utf-dim");
      row.style.opacity = "";
      row.style.display = "";
    }
  }
  function stampRowTraceId(row, traceId) {
    if (traceId) row.setAttribute(ROW_TRACE_ATTR, traceId);
  }
  function ensureExpiredBadge(row, badgeText, expirationColIndex = -1) {
    if (row.querySelector(`[${BADGE_ATTR}]`)) return;
    const ownerDoc = row.ownerDocument || document;
    const badge = ownerDoc.createElement("span");
    badge.className = "sfoc-utf-badge slds-badge";
    badge.setAttribute(BADGE_ATTR, "1");
    badge.setAttribute("data-sfoc-inject", INTEGRATION_ID3);
    badge.textContent = badgeText;
    if (expirationColIndex >= 0) {
      const cells = row.querySelectorAll("td, th");
      const cell2 = cells[expirationColIndex];
      if (cell2) {
        cell2.appendChild(ownerDoc.createTextNode(" "));
        cell2.appendChild(badge);
        return;
      }
    }
    const host = findTraceActionsHost(row);
    if (host) {
      host.appendChild(ownerDoc.createTextNode(" "));
      host.appendChild(badge);
    }
  }
  function removeExpiredBadge(row) {
    row.querySelectorAll(`[${BADGE_ATTR}]`).forEach((el2) => el2.remove());
  }
  function clearSyntheticTraceRows(doc) {
    const table = findUserTraceFlagsTable(doc);
    if (!table) return;
    table.querySelectorAll(`tr[${SYNTHETIC_ROW_ATTR}]`).forEach((el2) => el2.remove());
  }
  function setUserTraceFlagsPagerHidden(doc, hide) {
    if (!hide) {
      let marked;
      try {
        marked = doc.querySelectorAll(`[${NATIVE_PAGER_HIDDEN_ATTR}]`);
      } catch {
        return;
      }
      for (const el2 of marked) {
        if (el2.closest?.('[id="Apex_Trace_List:traceForm"]')) continue;
        const prev = el2.getAttribute(NATIVE_PAGER_HIDDEN_ATTR);
        const htmlEl = (
          /** @type {HTMLElement} */
          el2
        );
        if (prev) htmlEl.style.display = prev;
        else htmlEl.style.removeProperty("display");
        el2.removeAttribute(NATIVE_PAGER_HIDDEN_ATTR);
      }
      return;
    }
    const form = findMonitoredUsersForm(doc);
    const related = form?.closest?.(".listRelatedObject") || null;
    const sectionCell = related?.parentElement || form?.closest?.("td") || form?.parentElement;
    const root = sectionCell || doc;
    const nodes = [];
    try {
      for (const el2 of root.querySelectorAll(
        ".bNext, .fewerMore, .listElementBottomNav, .withFilter, .bFilterView, form#filter_element"
      )) {
        if (el2.closest?.('[id="Apex_Trace_List:traceForm"]')) continue;
        nodes.push(el2);
      }
    } catch {
      return;
    }
    for (const el2 of nodes) {
      const htmlEl = (
        /** @type {HTMLElement} */
        el2
      );
      if (!el2.hasAttribute(NATIVE_PAGER_HIDDEN_ATTR)) {
        el2.setAttribute(NATIVE_PAGER_HIDDEN_ATTR, htmlEl.style.display || "");
      }
      htmlEl.style.display = "none";
    }
  }
  function createSyntheticTraceRow(doc, opts) {
    const tr = doc.createElement("tr");
    tr.className = opts.even ? "dataRow even" : "dataRow odd";
    tr.setAttribute(SYNTHETIC_ROW_ATTR, "1");
    tr.setAttribute(ROW_TRACE_ATTR, opts.id);
    tr.setAttribute("data-sfoc-inject", INTEGRATION_ID3);
    const encId = encodeURIComponent(opts.id);
    const editHref = `javascript:srcUp(${JSON.stringify(`/udd/TraceFlag/editTraceFlag.apexp?Id=${opts.id}&isdtp=p1`)});`;
    const filtersHref = `javascript:srcUp(${JSON.stringify(`/udd/DebugLevel/editDebugLevel.apexp?traceflag_id=${opts.id}&isdtp=p1`)});`;
    const actionTd = doc.createElement("td");
    actionTd.className = "actionColumn";
    const edit = doc.createElement("a");
    edit.className = "actionLink";
    edit.href = editHref;
    edit.textContent = "Edit";
    const filters = doc.createElement("a");
    filters.className = "actionLink";
    filters.href = filtersHref;
    filters.textContent = "Filters";
    actionTd.append(edit, doc.createTextNode(" | "), filters);
    const idTh = doc.createElement("th");
    idTh.scope = "row";
    idTh.className = " dataCell  ";
    const idLink = doc.createElement("a");
    idLink.href = editHref;
    idLink.textContent = opts.id;
    idTh.appendChild(idLink);
    const mkTextTd = (text) => {
      const td = doc.createElement("td");
      td.className = " dataCell  ";
      td.textContent = text;
      return td;
    };
    const nameTd = doc.createElement("td");
    nameTd.className = " dataCell  ";
    nameTd.textContent = opts.name;
    const levelTd = doc.createElement("td");
    levelTd.className = " dataCell  ";
    const levelLink = doc.createElement("a");
    levelLink.href = filtersHref;
    levelLink.textContent = opts.debugLevel || "";
    levelTd.appendChild(levelLink);
    tr.append(
      actionTd,
      idTh,
      nameTd,
      mkTextTd(opts.startText),
      mkTextTd(opts.expirationText),
      mkTextTd(opts.logType || "USER_DEBUG"),
      levelTd
    );
    const ghost = doc.createElement("a");
    ghost.href = `javascript:srcSelf(%27delTraceFlag%3D${encId}%27)`;
    ghost.style.display = "none";
    ghost.setAttribute("aria-hidden", "true");
    actionTd.appendChild(ghost);
    return (
      /** @type {HTMLTableRowElement} */
      tr
    );
  }
  function appendSyntheticTraceRows(table, rows) {
    const tbody = table.tBodies?.[0] || table.querySelector("tbody") || table;
    for (const row of rows) tbody.appendChild(row);
  }

  // shared/userDebugTraceFlagStatus.js
  var USER_DEBUG_TRACE_MAX_WINDOW_MS = 24 * 60 * 60 * 1e3;
  var USER_DEBUG_TRACE_RECENTLY_INACTIVE_MS = 30 * 60 * 1e3;
  function parseSalesforceDateTimeMs(value) {
    if (value == null || value === "") return NaN;
    if (value instanceof Date) return value.getTime();
    const raw = String(value).trim();
    if (!raw) return NaN;
    const normalized = raw.replace(/(\.\d{3})\+(\d{2})(\d{2})$/, "$1+$2:$3");
    const ms = Date.parse(normalized);
    return Number.isFinite(ms) ? ms : NaN;
  }
  function resolveUserDebugTraceDates(row) {
    const startMs = parseSalesforceDateTimeMs(row?.startIso ?? row?.StartDate);
    const expMs = parseSalesforceDateTimeMs(row?.expirationIso ?? row?.ExpirationDate);
    return {
      startMs,
      expMs,
      startIso: Number.isFinite(startMs) ? new Date(startMs).toISOString() : "",
      expirationIso: Number.isFinite(expMs) ? new Date(expMs).toISOString() : ""
    };
  }
  function isUserDebugTraceActive(row, nowMs = Date.now()) {
    const { startMs, expMs } = resolveUserDebugTraceDates(row);
    if (!Number.isFinite(startMs) || !Number.isFinite(expMs)) return false;
    return startMs <= nowMs && nowMs < expMs;
  }
  function isUserDebugTraceRecentlyInactive(row, nowMs = Date.now()) {
    if (isUserDebugTraceActive(row, nowMs)) return false;
    const { startMs, expMs } = resolveUserDebugTraceDates(row);
    if (!Number.isFinite(startMs) || !Number.isFinite(expMs)) return false;
    if (startMs > nowMs) return false;
    if (expMs > nowMs) return false;
    return nowMs - expMs <= USER_DEBUG_TRACE_RECENTLY_INACTIVE_MS;
  }
  function isUserDebugTraceVisibleByDefault(row, nowMs = Date.now()) {
    return isUserDebugTraceActive(row, nowMs) || isUserDebugTraceRecentlyInactive(row, nowMs);
  }
  function computeTraceExtension({ startIso, expirationIso, addMs, nowMs = Date.now() }) {
    const startMs = parseSalesforceDateTimeMs(startIso);
    const expMs = parseSalesforceDateTimeMs(expirationIso);
    const add = Math.max(0, Number(addMs) || 0);
    if (!Number.isFinite(startMs) || !Number.isFinite(expMs)) {
      throw new Error("Invalid date range");
    }
    const maxExpMs = startMs + USER_DEBUG_TRACE_MAX_WINDOW_MS;
    const active = startMs <= nowMs && nowMs < expMs;
    const requestedMs = active ? expMs + add : nowMs + add;
    const nextMs = Math.min(requestedMs, maxExpMs);
    if (active && nextMs <= expMs) {
      throw new Error("Trace window cannot exceed 24 hours");
    }
    if (!active && nextMs <= nowMs) {
      throw new Error("Cannot reactivate trace");
    }
    return {
      expirationIso: new Date(nextMs).toISOString(),
      cappedAtMax: requestedMs > maxExpMs
    };
  }
  function buildTraceExtensionPlan(row, addMs = 15 * 60 * 1e3, nowMs = Date.now()) {
    const { startIso, expirationIso } = resolveUserDebugTraceDates(row);
    if (!startIso || !expirationIso) {
      throw new Error("Invalid trace dates");
    }
    const active = isUserDebugTraceActive(row, nowMs);
    const recentlyInactive = isUserDebugTraceRecentlyInactive(row, nowMs);
    if (!active && !recentlyInactive) {
      throw new Error("Trace is not active");
    }
    if (active) {
      const result2 = computeTraceExtension({ startIso, expirationIso, addMs, nowMs });
      return { ...result2, startIso: null, reactivated: false };
    }
    const nowIso = new Date(nowMs).toISOString();
    const result = computeTraceExtension({
      startIso: nowIso,
      expirationIso: nowIso,
      addMs,
      nowMs
    });
    return { ...result, startIso: nowIso, reactivated: true };
  }
  function canExtendOrReactivateUserDebugTrace(row, nowMs = Date.now()) {
    if (!isUserDebugTraceActive(row, nowMs) && !isUserDebugTraceRecentlyInactive(row, nowMs)) {
      return false;
    }
    const { startMs, expMs } = resolveUserDebugTraceDates(row);
    if (!Number.isFinite(startMs) || !Number.isFinite(expMs)) return false;
    if (isUserDebugTraceActive(row, nowMs) && expMs >= startMs + USER_DEBUG_TRACE_MAX_WINDOW_MS) {
      return false;
    }
    try {
      buildTraceExtensionPlan(row, 15 * 60 * 1e3, nowMs);
      return true;
    } catch {
      return false;
    }
  }

  // sfInject/content/injectors/userTraceFlagsEnhance.js
  var extending = false;
  var injectInFlight2 = false;
  var tracesCatalogPromise = null;
  var activeOnlyFilter = false;
  var catalogErrorToasted = false;
  function readActiveOnlyPref(ctx) {
    if (ctx.prefs && typeof ctx.prefs.userTraceFlagsActiveOnly === "boolean") {
      return ctx.prefs.userTraceFlagsActiveOnly;
    }
    return false;
  }
  function fetchTracesCached(orgId) {
    if (!tracesCatalogPromise) {
      tracesCatalogPromise = fetchUserTraceFlags(orgId).then((res) => {
        const byId = /* @__PURE__ */ new Map();
        const byEntity = /* @__PURE__ */ new Map();
        const list = [];
        if (!res?.ok) {
          return { byId, byEntity, list, ok: false, error: res?.error || res?.reason || "error" };
        }
        if (Array.isArray(res.traces)) {
          for (const t of res.traces) {
            const id = normalizeTraceFlagId(String(t?.id || "")) || String(t?.id || "").slice(0, 15);
            const entity = String(t?.tracedEntityId || "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 15);
            if (id) {
              byId.set(id, t);
              list.push(t);
            }
            if (entity) byEntity.set(entity, t);
          }
        }
        return { byId, byEntity, list, ok: true };
      }).catch((e) => ({
        byId: /* @__PURE__ */ new Map(),
        byEntity: /* @__PURE__ */ new Map(),
        list: [],
        ok: false,
        error: e?.message || String(e)
      }));
    }
    return tracesCatalogPromise;
  }
  function matchTraceForRow(row, catalog) {
    const traceId = extractTraceFlagIdFromRow(row);
    if (traceId && catalog.byId.has(traceId)) {
      const t = catalog.byId.get(traceId) || null;
      if (t) stampRowTraceId(row, String(t.id || traceId).slice(0, 15));
      return t;
    }
    const userId = extractUserIdFromRow(row);
    if (userId && catalog.byEntity.has(userId)) {
      const t = catalog.byEntity.get(userId) || null;
      if (t?.id) stampRowTraceId(row, String(t.id).slice(0, 15));
      return t;
    }
    return null;
  }
  function detectDateOrderFromRows(rows, expCol) {
    return detectClassicDateOrder(rows.map((row) => readRowCellText(row, expCol)));
  }
  function resolveRowFilterState(row, expCol, dateOrder, nowMs, trace = null) {
    if (trace) {
      const visible = isUserDebugTraceVisibleByDefault(trace, nowMs);
      const recentlyExpired2 = isUserDebugTraceRecentlyInactive(trace, nowMs) && !isUserDebugTraceActive(trace, nowMs);
      return { known: true, visible, recentlyExpired: recentlyExpired2 };
    }
    const expMs = parseClassicDateTimeMs(readRowCellText(row, expCol), dateOrder);
    if (!Number.isFinite(expMs)) {
      return { known: false, visible: true, recentlyExpired: false };
    }
    const expired = expMs <= nowMs;
    const recentlyExpired = expired && nowMs - expMs <= USER_DEBUG_TRACE_RECENTLY_INACTIVE_MS;
    return { known: true, visible: !expired || recentlyExpired, recentlyExpired };
  }
  async function handleExtend(ctx, trace) {
    if (extending || !ctx.orgId || !trace?.id) return;
    if (!canExtendOrReactivateUserDebugTrace(trace)) {
      showInjectToast(sfInjectT(ctx.lang, "sfInject.userTraceFlags.extendMaxWindow"), true);
      return;
    }
    extending = true;
    const recentlyInactive = isUserDebugTraceRecentlyInactive(trace);
    showInjectToast(sfInjectT(ctx.lang, "sfInject.userTraceFlags.extending"));
    try {
      const res = await extendUserTraceFlag({
        orgId: ctx.orgId,
        traceFlagId: String(trace.id),
        allowReactivate: recentlyInactive,
        startIso: String(trace.startIso || ""),
        expirationIso: String(trace.expirationIso || "")
      });
      if (!res?.ok) {
        const msg = sfInjectCommonError(res, ctx.lang) || (res?.reason === "NO_SID" ? sfInjectT(ctx.lang, "sfInject.userTraceFlags.errorNoSession") : res?.reason === "ORG_NOT_SAVED" ? sfInjectT(ctx.lang, "sfInject.userTraceFlags.errorOrgNotSaved") : res?.error?.includes("24 hour") || res?.error?.includes("24 hours") ? sfInjectT(ctx.lang, "sfInject.userTraceFlags.extendMaxWindow") : res?.error || sfInjectT(ctx.lang, "sfInject.userTraceFlags.extendError"));
        showInjectToast(msg, true);
        return;
      }
      showInjectToast(
        sfInjectT(
          ctx.lang,
          res.reactivated ? "sfInject.userTraceFlags.reactivateOk" : "sfInject.userTraceFlags.extendOk"
        )
      );
      try {
        location.reload();
      } catch {
      }
    } finally {
      extending = false;
    }
  }
  function injectExtendLink(row, ctx, trace) {
    const subKey = "extend-link";
    const traceId = normalizeTraceFlagId(String(trace.id || "")) || String(trace.id || "").slice(0, 15);
    if (!traceId) return;
    const ownerDoc = row.ownerDocument || document;
    if (findInjectedForLog(ownerDoc, INTEGRATION_ID3, subKey, traceId)) return;
    if (!canExtendOrReactivateUserDebugTrace(trace)) return;
    const host = findTraceActionsHost(row);
    if (!host) return;
    const recentlyInactive = isUserDebugTraceRecentlyInactive(trace);
    const labelKey = recentlyInactive ? "sfInject.userTraceFlags.reactivate" : "sfInject.userTraceFlags.extend";
    const ariaKey = recentlyInactive ? "sfInject.userTraceFlags.ariaReactivate" : "sfInject.userTraceFlags.ariaExtend";
    const templateLink = host.querySelector("a.actionLink, a.link-button, a.slds-text-link, a");
    const link2 = createSfocActionLink({
      ownerDoc,
      label: sfInjectT(ctx.lang, labelKey),
      ariaLabel: sfInjectT(ctx.lang, ariaKey),
      onClick: () => void handleExtend(ctx, trace),
      integrationId: INTEGRATION_ID3,
      subKey,
      logId: traceId,
      templateLink: templateLink || void 0
    });
    host.appendChild(ownerDoc.createTextNode(" | "));
    host.appendChild(link2);
  }
  function renderApiFilteredView(doc, ctx, catalog, nowMs) {
    const table = findUserTraceFlagsTable(doc);
    if (!table) return;
    const expCol = findExpirationColumnIndex(table);
    const nativeRows = findUserTraceFlagRows(doc).filter(
      (r) => !r.hasAttribute?.("data-sfoc-utf-synthetic")
    );
    const dateOrder = detectDateOrderFromRows(nativeRows, expCol);
    const visible = catalog.list.filter((t) => isUserDebugTraceVisibleByDefault(t, nowMs)).sort((a, b) => String(a.tracedEntityName || "").localeCompare(String(b.tracedEntityName || "")));
    for (const row of nativeRows) {
      setRowFilteredHidden(row, true);
      removeExpiredBadge(row);
    }
    clearSyntheticTraceRows(doc);
    setUserTraceFlagsPagerHidden(doc, true);
    const synthRows = visible.map((trace, index) => {
      const id = normalizeTraceFlagId(String(trace.id || "")) || String(trace.id || "").slice(0, 15);
      const row = createSyntheticTraceRow(doc, {
        id,
        name: String(trace.tracedEntityName || trace.tracedEntityId || id),
        startText: formatClassicDateTime(String(trace.startIso || ""), dateOrder),
        expirationText: formatClassicDateTime(String(trace.expirationIso || ""), dateOrder),
        logType: String(trace.logType || "USER_DEBUG"),
        debugLevel: String(trace.debugLevelLabel || trace.debugLevelDeveloperName || ""),
        even: index % 2 === 0
      });
      return { row, trace };
    });
    appendSyntheticTraceRows(
      table,
      synthRows.map((x) => x.row)
    );
    for (const { row, trace } of synthRows) {
      if (isUserDebugTraceRecentlyInactive(trace, nowMs) && !isUserDebugTraceActive(trace, nowMs)) {
        ensureExpiredBadge(row, sfInjectT(ctx.lang, "sfInject.userTraceFlags.badgeExpired"), expCol);
      }
      injectExtendLink(row, ctx, trace);
    }
  }
  function applyDomOnlyFilter(doc, ctx, nowMs) {
    const table = findUserTraceFlagsTable(doc);
    if (!table) return;
    const expCol = findExpirationColumnIndex(table);
    const rows = findUserTraceFlagRows(doc).filter((r) => !r.hasAttribute?.("data-sfoc-utf-synthetic"));
    const dateOrder = detectDateOrderFromRows(rows, expCol);
    const filterOn = activeOnlyFilter;
    clearSyntheticTraceRows(doc);
    setUserTraceFlagsPagerHidden(doc, filterOn);
    for (const row of rows) {
      const state = resolveRowFilterState(row, expCol, dateOrder, nowMs, null);
      const hide = filterOn && state.known && !state.visible;
      setRowFilteredHidden(row, hide);
      if (!hide && state.recentlyExpired) {
        ensureExpiredBadge(row, sfInjectT(ctx.lang, "sfInject.userTraceFlags.badgeExpired"), expCol);
      } else {
        removeExpiredBadge(row);
      }
    }
  }
  function applyFilterAndBadges(doc, ctx, catalog) {
    const nowMs = Date.now();
    if (!activeOnlyFilter) {
      clearSyntheticTraceRows(doc);
      setUserTraceFlagsPagerHidden(doc, false);
      restoreAllUserTraceFlagRows(doc);
      const table = findUserTraceFlagsTable(doc);
      if (!table || !catalog) return;
      const expCol = findExpirationColumnIndex(table);
      const rows = findUserTraceFlagRows(doc);
      const dateOrder = detectDateOrderFromRows(rows, expCol);
      for (const row of rows) {
        const trace = matchTraceForRow(row, catalog);
        const state = resolveRowFilterState(row, expCol, dateOrder, nowMs, trace);
        if (state.recentlyExpired) {
          ensureExpiredBadge(row, sfInjectT(ctx.lang, "sfInject.userTraceFlags.badgeExpired"), expCol);
        } else {
          removeExpiredBadge(row);
        }
        if (trace) injectExtendLink(row, ctx, trace);
      }
      return;
    }
    if (catalog?.ok && Array.isArray(catalog.list)) {
      renderApiFilteredView(doc, ctx, { list: catalog.list }, nowMs);
      return;
    }
    applyDomOnlyFilter(doc, ctx, nowMs);
  }
  async function injectUserTraceFlagsEnhance(doc, ctx) {
    if (injectInFlight2) return;
    injectInFlight2 = true;
    try {
      if (!isUserTraceFlagsDocument(doc)) return;
      restoreAllUserTraceFlagRows(doc);
      ensureFilterCheckbox(
        doc,
        sfInjectT(ctx.lang, "sfInject.userTraceFlags.filterLabel"),
        activeOnlyFilter,
        (next) => {
          activeOnlyFilter = next;
          if (!next) {
            clearSyntheticTraceRows(doc);
            setUserTraceFlagsPagerHidden(doc, false);
            restoreAllUserTraceFlagRows(doc);
          }
          void saveSfInjectPrefsRemote({ userTraceFlagsActiveOnly: next }).then((res) => {
            if (!res?.ok) {
              ctx.onError?.(sfInjectT(ctx.lang, "sfInject.userTraceFlags.extendError"));
            }
          });
          void fetchTracesCached(ctx.orgId).then((catalog2) => {
            applyFilterAndBadges(doc, ctx, catalog2);
          });
        }
      );
      if (!activeOnlyFilter) {
        applyFilterAndBadges(doc, ctx, null);
      }
      const catalog = await fetchTracesCached(ctx.orgId);
      if (catalog && !catalog.ok && !catalogErrorToasted) {
        catalogErrorToasted = true;
        const msg = catalog.error === "NO_SID" ? sfInjectT(ctx.lang, "sfInject.userTraceFlags.errorNoSession") : catalog.error === "ORG_NOT_SAVED" ? sfInjectT(ctx.lang, "sfInject.userTraceFlags.errorOrgNotSaved") : sfInjectT(ctx.lang, "sfInject.userTraceFlags.extendError");
        showInjectToast(msg, true);
      }
      applyFilterAndBadges(doc, ctx, catalog);
      if (doc.documentElement) {
        doc.documentElement.setAttribute("data-sfoc-inject-status", "active");
      }
    } finally {
      injectInFlight2 = false;
    }
  }
  function mountUserTraceFlagsEnhance(doc, ctx) {
    tracesCatalogPromise = null;
    catalogErrorToasted = false;
    activeOnlyFilter = readActiveOnlyPref(ctx);
    void injectUserTraceFlagsEnhance(doc, ctx).catch(() => {
    });
    return () => {
    };
  }
  function isParentDebugLogsHomePage3() {
    try {
      return isApexDebugLogsInjectPage(window.top.location.href);
    } catch {
      return isApexDebugLogsInjectPage(location.href);
    }
  }
  var userTraceFlagsEnhanceIntegration = {
    id: INTEGRATION_ID3,
    isParentPageActive: isParentDebugLogsHomePage3,
    isFrameRelevant: isUserTraceFlagsDocument,
    mount(doc, ctx) {
      return mountUserTraceFlagsEnhance(doc, ctx);
    },
    retryInject(doc, ctx) {
      if (isUserTraceFlagsDocument(doc)) {
        void injectUserTraceFlagsEnhance(doc, ctx);
      }
    }
  };

  // sfInject/content/matchers/deployStatusPages.js
  var DEPLOY_STATUS_SETUP_RE = /^\/lightning\/setup\/DeployStatus\/(?:page|home)\/?$/i;
  var DEPLOY_STATUS_CLASSIC_FRAME_RE = /^\/changemgmt\/monitorDeployment\.apexp$/i;
  var DEPLOY_STATUS_DETAIL_CLASSIC_FRAME_RE = /^\/changemgmt\/monitorDeploymentsDetails\.apexp$/i;
  function toUrl2(value) {
    if (!value) return null;
    try {
      return value instanceof URL ? value : new URL(String(value), "https://example.invalid");
    } catch {
      return null;
    }
  }
  function isSalesforceHost(hostname) {
    const host = String(hostname || "").toLowerCase();
    return [
      ".lightning.force.com",
      ".salesforce-setup.com",
      ".my.salesforce-setup.com",
      ".my.salesforce.com",
      ".salesforce.com"
    ].some((suffix) => host.endsWith(suffix));
  }
  function isDeployStatusSetupPage(value) {
    const url = toUrl2(value);
    return !!(url && isSalesforceHost(url.hostname) && DEPLOY_STATUS_SETUP_RE.test(url.pathname));
  }
  function isDeployStatusClassicFrame(value) {
    const url = toUrl2(value);
    return !!(url && isSalesforceHost(url.hostname) && DEPLOY_STATUS_CLASSIC_FRAME_RE.test(url.pathname));
  }
  function isDeployStatusInjectPage(value) {
    return isDeployStatusSetupPage(value) || isDeployStatusClassicFrame(value);
  }
  function isDeployStatusDetailSetupPage(value) {
    const url = toUrl2(value);
    if (!url || !isSalesforceHost(url.hostname) || !DEPLOY_STATUS_SETUP_RE.test(url.pathname)) return false;
    let address = url.searchParams.get("address") || "";
    try {
      address = decodeURIComponent(address);
    } catch {
    }
    return /^\/changemgmt\/monitorDeploymentsDetails\.apexp(?:[?&]|$)/i.test(address);
  }
  function isDeployStatusDetailClassicFrame(value) {
    const url = toUrl2(value);
    return !!(url && isSalesforceHost(url.hostname) && DEPLOY_STATUS_DETAIL_CLASSIC_FRAME_RE.test(url.pathname));
  }
  function isDeployStatusDetailInjectPage(value) {
    return isDeployStatusDetailSetupPage(value) || isDeployStatusDetailClassicFrame(value);
  }

  // shared/htmlEntities.js
  function decodeHtmlEntities(value) {
    const named = { amp: "&", apos: "'", quot: '"', lt: "<", gt: ">", nbsp: "\xA0" };
    let text = String(value ?? "");
    for (let pass = 0; pass < 3; pass += 1) {
      const decoded = text.replace(/&(#x[\da-f]+|#\d+|amp|apos|quot|lt|gt|nbsp);/gi, (entity, token) => {
        const lower = token.toLowerCase();
        if (lower in named) return named[lower];
        const radix = lower.startsWith("#x") ? 16 : 10;
        const codePoint = Number.parseInt(lower.slice(radix === 16 ? 2 : 1), radix);
        if (!Number.isSafeInteger(codePoint) || codePoint < 0 || codePoint > 1114111) return entity;
        try {
          return String.fromCodePoint(codePoint);
        } catch {
          return entity;
        }
      });
      if (decoded === text) break;
      text = decoded;
    }
    return text;
  }

  // sfInject/content/injectors/deployStatusInlineDetailsDom.js
  var INTEGRATION_ID4 = "deployStatusInlineDetails";
  var FAILED_TABLE_SELECTOR = 'table[id$=":FailedDeploymentsList"]';
  var FAILED_TBODY_SELECTOR = 'tbody[id$=":FailedDeploymentsList:tb"]';
  var ASYNC_ID_RE = /\b(0Af[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?)\b/;
  function normalizeDeployAsyncId(value) {
    const match = String(value || "").match(ASYNC_ID_RE);
    return match ? match[1] : null;
  }
  function extractDeployAsyncIdFromRow(row) {
    if (!row) return null;
    const cell2 = row.querySelector('td[id$=":name"]');
    const fromCell = normalizeDeployAsyncId(cell2?.textContent || "");
    if (fromCell) return fromCell;
    for (const link2 of row.querySelectorAll("a[href]")) {
      const fromHref = normalizeDeployAsyncId(link2.getAttribute("href") || "");
      if (fromHref) return fromHref;
    }
    return null;
  }
  function findFailedDeploymentsTable(doc) {
    return doc?.querySelector(FAILED_TABLE_SELECTOR) || null;
  }
  function findFailedDeploymentRows(doc) {
    const table = findFailedDeploymentsTable(doc);
    if (!table) return [];
    const tbody = table.querySelector(FAILED_TBODY_SELECTOR) || table.tBodies?.[0];
    if (!tbody) return [];
    return [...tbody.querySelectorAll(":scope > tr.dataRow")];
  }
  function isDeployStatusTableDocument(doc) {
    return !!findFailedDeploymentsTable(doc);
  }
  function findDeployActionCell(row) {
    return row?.querySelector("td.actionColumn") || null;
  }
  function deployRowColspan(row) {
    return Math.max(1, row?.querySelectorAll(":scope > td, :scope > th").length || 1);
  }
  function normalizeComponentType(value) {
    return String(value || "").replace(/[\s_\-]/g, "").toLowerCase();
  }
  function isApexClassComponent(value) {
    return normalizeComponentType(value) === "apexclass";
  }
  function extractApexClassAndLineFromStackTrace(stackTrace) {
    const text = String(stackTrace || "");
    const match = /Class\.([A-Za-z_][A-Za-z0-9_]*)\.[A-Za-z_][A-Za-z0-9_]*:\s*line\s+(\d+)/i.exec(text);
    if (!match) return { className: "", initialLine: void 0 };
    const initialLine = Number(match[2]);
    return { className: match[1], initialLine: Number.isSafeInteger(initialLine) && initialLine > 0 ? initialLine : void 0 };
  }
  function decodeDeployHtmlEntities(value) {
    return decodeHtmlEntities(value);
  }
  function parseApexStackTraceFrames(value) {
    const text = String(value || "");
    const frames = [];
    const re = /Class\.([A-Za-z_][A-Za-z0-9_]*)\.[A-Za-z_][A-Za-z0-9_]*:\s*line\s+(\d+)(?:,\s*column\s+\d+)?/gi;
    let match;
    while (match = re.exec(text)) {
      const initialLine = Number(match[2]);
      if (!Number.isSafeInteger(initialLine) || initialLine <= 0) continue;
      frames.push({ className: match[1], initialLine, start: match.index, end: match.index + match[0].length });
    }
    return frames;
  }
  function asRows(value) {
    return Array.isArray(value) ? value : [];
  }
  function buildDeployDetailModel(detail) {
    const soap = detail?.soap || detail || {};
    const componentFailures = asRows(soap.componentFailures).map((item) => ({
      fullName: decodeDeployHtmlEntities(item?.fullName),
      componentType: decodeDeployHtmlEntities(item?.componentType),
      lineNumber: Number.isFinite(Number(item?.lineNumber)) ? Number(item.lineNumber) : null,
      columnNumber: Number.isFinite(Number(item?.columnNumber)) ? Number(item.columnNumber) : null,
      problem: decodeDeployHtmlEntities(item?.problem),
      problemType: decodeDeployHtmlEntities(item?.problemType),
      fileName: decodeDeployHtmlEntities(item?.fileName)
    }));
    const testFailures = asRows(soap.runTestResult?.failures).map((item) => ({
      className: decodeDeployHtmlEntities(item?.className),
      methodName: decodeDeployHtmlEntities(item?.methodName),
      message: decodeDeployHtmlEntities(item?.message),
      stackTrace: decodeDeployHtmlEntities(item?.stackTrace),
      time: decodeDeployHtmlEntities(item?.time)
    }));
    return {
      componentFailures,
      testFailures,
      errorMessage: decodeDeployHtmlEntities(soap.errorMessage || detail?.row?.errorMessage),
      coverageWarnings: asRows(soap.runTestResult?.codeCoverageWarnings).map((item) => decodeDeployHtmlEntities(item?.message || item)).filter(Boolean)
    };
  }

  // sfInject/content/injectors/deployStatusInlineDetails.js
  function el(doc, tag, className, text) {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = String(text);
    return node;
  }
  function sectionTitle(doc, text) {
    return el(doc, "h3", "sfoc-deploy-inline-title", text);
  }
  function appendCell(row, value, className = "") {
    row.appendChild(el(row.ownerDocument, "td", className, value == null || value === "" ? "\u2014" : value));
  }
  function appendTable(doc, headers, rows) {
    const table = el(doc, "table", "sfoc-deploy-inline-table");
    const thead = doc.createElement("thead");
    const hr = doc.createElement("tr");
    headers.forEach((header) => hr.appendChild(el(doc, "th", "", header)));
    thead.appendChild(hr);
    const tbody = doc.createElement("tbody");
    rows.forEach((row) => tbody.appendChild(row));
    table.append(thead, tbody);
    return table;
  }
  function errorText(res, lang) {
    if (res?.reason === "NO_SID") return sfInjectT(lang, "sfInject.deployStatus.errorNoSession");
    if (res?.reason === "ORG_NOT_SAVED") return sfInjectT(lang, "sfInject.deployStatus.errorOrgNotSaved");
    return res?.error || sfInjectT(lang, "sfInject.deployStatus.errorLoad");
  }
  function sourceError(res, lang) {
    const common = sfInjectCommonError(res, lang);
    if (common) return common;
    if (res?.reason === "NO_SID") return sfInjectT(lang, "sfInject.deployDetailSource.noSession");
    if (res?.reason === "ORG_NOT_SAVED") return sfInjectT(lang, "sfInject.deployDetailSource.orgNotSaved");
    if (res?.reason === "NOT_FOUND") return sfInjectT(lang, "sfInject.deployDetailSource.classNotFound");
    return res?.error || sfInjectT(lang, "sfInject.deployDetailSource.openError");
  }
  function validLine(value) {
    const n = Number(value);
    return Number.isSafeInteger(n) && n > 0 ? n : void 0;
  }
  function createRenderer(doc, ctx, sourceState) {
    const apexHint = sfInjectT(ctx.lang, "sfInject.deployDetailSource.openHint");
    const apexLink = (className, initialLine, label = className) => {
      const link2 = el(doc, "a", "sfoc-deploy-inline-apex", label);
      link2.href = "#";
      link2.title = apexHint;
      link2.setAttribute("aria-label", `${className}. ${apexHint}`);
      link2.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!event.ctrlKey && !event.metaKey) return;
        if (!sourceState.selectedOrgId) {
          ctx.onError?.(sfInjectT(ctx.lang, "sfInject.deployDetailSource.selectOrg"));
          return;
        }
        void openDeployStatusApexSource({ orgId: sourceState.selectedOrgId, className, initialLine }).then((res) => {
          if (!res?.ok) ctx.onError?.(sourceError(res, ctx.lang));
        });
      });
      return link2;
    };
    const createOrgSelect = () => {
      const select = el(doc, "select", "sfoc-deploy-inline-org-select");
      select.setAttribute("aria-label", sfInjectT(ctx.lang, "sfInject.deployDetailSource.orgLabel"));
      select.title = sfInjectT(ctx.lang, "sfInject.deployDetailSource.orgLabel");
      if (!sourceState.orgs.length) {
        select.appendChild(new Option(sfInjectT(ctx.lang, "sfInject.deployDetailSource.noOrgs"), ""));
        select.disabled = true;
        return select;
      }
      if (!sourceState.selectedOrgId) select.appendChild(new Option(sfInjectT(ctx.lang, "sfInject.deployDetailSource.chooseOrg"), ""));
      for (const org of sourceState.orgs) select.appendChild(new Option(org.label, org.id));
      select.value = sourceState.selectedOrgId;
      select.addEventListener("change", () => {
        sourceState.selectedOrgId = select.value || "";
        sourceState.syncSelects();
      });
      return select;
    };
    const appendStackTraceCell = (row, value, fallbackClassName) => {
      const cell2 = el(doc, "td", "sfoc-deploy-inline-stack");
      const trace = String(value || "");
      const frames = parseApexStackTraceFrames(trace);
      if (!frames.length) {
        if (fallbackClassName && trace) cell2.appendChild(apexLink(fallbackClassName, void 0, trace));
        else cell2.textContent = trace || "\u2014";
        row.appendChild(cell2);
        return;
      }
      let cursor = 0;
      for (const frame of frames) {
        cell2.append(trace.slice(cursor, frame.start));
        cell2.appendChild(apexLink(frame.className, frame.initialLine, trace.slice(frame.start, frame.end)));
        cursor = frame.end;
      }
      cell2.append(trace.slice(cursor));
      row.appendChild(cell2);
    };
    return (panel, model) => {
      panel.replaceChildren();
      const sourcePicker = el(doc, "div", "sfoc-deploy-inline-org-picker");
      sourcePicker.appendChild(el(doc, "span", "sfoc-deploy-inline-org-label", sfInjectT(ctx.lang, "sfInject.deployDetailSource.orgLabel")));
      sourcePicker.appendChild(createOrgSelect());
      panel.appendChild(sourcePicker);
      const hasComponents = model.componentFailures.length > 0;
      const hasTests = model.testFailures.length > 0;
      if (hasComponents) {
        panel.appendChild(sectionTitle(doc, sfInjectT(ctx.lang, "sfInject.deployStatus.components")));
        const rows = model.componentFailures.map((failure) => {
          const row = doc.createElement("tr");
          if (isApexClassComponent(failure.componentType) && failure.fullName) {
            const cell2 = doc.createElement("td");
            cell2.appendChild(apexLink(failure.fullName, validLine(failure.lineNumber)));
            row.appendChild(cell2);
          } else appendCell(row, failure.fullName);
          appendCell(row, failure.componentType);
          appendCell(row, failure.lineNumber);
          appendCell(row, failure.columnNumber);
          const secondary = [failure.problemType, failure.fileName].filter(Boolean).join(" \xB7 ");
          const messageCell = el(doc, "td", "", failure.problem || "\u2014");
          if (secondary) messageCell.appendChild(el(doc, "div", "sfoc-deploy-inline-secondary", secondary));
          row.appendChild(messageCell);
          return row;
        });
        panel.appendChild(appendTable(doc, [
          sfInjectT(ctx.lang, "sfInject.deployStatus.apiName"),
          sfInjectT(ctx.lang, "sfInject.deployStatus.type"),
          sfInjectT(ctx.lang, "sfInject.deployStatus.line"),
          sfInjectT(ctx.lang, "sfInject.deployStatus.column"),
          sfInjectT(ctx.lang, "sfInject.deployStatus.errorMessage")
        ], rows));
      }
      if (hasTests) {
        panel.appendChild(sectionTitle(doc, sfInjectT(ctx.lang, "sfInject.deployStatus.tests")));
        const rows = model.testFailures.map((failure) => {
          const row = doc.createElement("tr");
          const pos = extractApexClassAndLineFromStackTrace(failure.stackTrace);
          const className = failure.className || pos.className;
          const classFrame = parseApexStackTraceFrames(failure.stackTrace).find((frame) => frame.className === className);
          const initialLine = classFrame?.initialLine || pos.initialLine;
          if (className) {
            const cell2 = doc.createElement("td");
            cell2.appendChild(apexLink(className, initialLine));
            row.appendChild(cell2);
          } else appendCell(row, "");
          if (className && failure.methodName) {
            const cell2 = doc.createElement("td");
            cell2.appendChild(apexLink(className, initialLine, failure.methodName));
            row.appendChild(cell2);
          } else appendCell(row, failure.methodName);
          appendCell(row, failure.message);
          appendStackTraceCell(row, failure.stackTrace, className);
          appendCell(row, failure.time);
          return row;
        });
        panel.appendChild(appendTable(doc, [
          sfInjectT(ctx.lang, "sfInject.deployStatus.apexClass"),
          sfInjectT(ctx.lang, "sfInject.deployStatus.testMethod"),
          sfInjectT(ctx.lang, "sfInject.deployStatus.errorMessage"),
          sfInjectT(ctx.lang, "sfInject.deployStatus.stackTrace"),
          sfInjectT(ctx.lang, "sfInject.deployStatus.time")
        ], rows));
      }
      if (model.errorMessage) panel.append(sectionTitle(doc, sfInjectT(ctx.lang, "sfInject.deployStatus.globalError")), el(doc, "div", "sfoc-deploy-inline-message", model.errorMessage));
      if (model.coverageWarnings.length) panel.append(sectionTitle(doc, sfInjectT(ctx.lang, "sfInject.deployStatus.coverageWarnings")), el(doc, "div", "sfoc-deploy-inline-message", model.coverageWarnings.join(" \xB7 ")));
      if (!hasComponents && !hasTests && !model.errorMessage && !model.coverageWarnings.length) panel.appendChild(el(doc, "div", "sfoc-deploy-inline-empty", sfInjectT(ctx.lang, "sfInject.deployStatus.empty")));
    };
  }
  function mountDeployStatusInlineDetails(doc, ctx) {
    const openIds = /* @__PURE__ */ new Set();
    const detailCache = /* @__PURE__ */ new Map();
    const renderedDetails = /* @__PURE__ */ new Map();
    const sourceState = {
      selectedOrgId: ctx.orgId || "",
      orgs: [],
      syncSelects() {
        for (const select of doc.querySelectorAll("select.sfoc-deploy-inline-org-select")) select.value = sourceState.selectedOrgId;
      }
    };
    const renderDetail = createRenderer(doc, ctx, sourceState);
    let mounted = true;
    const detailIdFor = (asyncId) => `sfoc-deploy-inline-detail-${asyncId}`;
    const removeDetail = (asyncId) => {
      renderedDetails.delete(asyncId);
      doc.getElementById(detailIdFor(asyncId))?.remove();
    };
    const showDetail = async (row, asyncId) => {
      removeDetail(asyncId);
      const detailRow = doc.createElement("tr");
      detailRow.id = detailIdFor(asyncId);
      detailRow.className = "sfoc-deploy-inline-detail-row";
      detailRow.setAttribute("data-sfoc-inject", INTEGRATION_ID4);
      detailRow.setAttribute("data-sfoc-async-id", asyncId);
      const cell2 = doc.createElement("td");
      cell2.colSpan = deployRowColspan(row);
      const panel = el(doc, "div", "sfoc-deploy-inline-panel");
      panel.setAttribute("role", "region");
      panel.setAttribute("aria-live", "polite");
      panel.appendChild(el(doc, "div", "sfoc-deploy-inline-loading", sfInjectT(ctx.lang, "sfInject.deployStatus.loading")));
      cell2.appendChild(panel);
      detailRow.appendChild(cell2);
      row.after(detailRow);
      let response = detailCache.get(asyncId);
      if (!response) {
        const request = fetchDeployStatusInlineDetail(ctx.orgId, asyncId);
        detailCache.set(asyncId, request);
        response = request;
      }
      const res = await response;
      if (!res?.ok) {
        detailCache.delete(asyncId);
        if (!mounted || !openIds.has(asyncId) || !detailRow.isConnected) return;
        panel.replaceChildren();
        panel.appendChild(el(doc, "div", "sfoc-deploy-inline-error", errorText(res, ctx.lang)));
        const retry = el(doc, "button", "sfoc-deploy-inline-retry", sfInjectT(ctx.lang, "sfInject.deployStatus.retry"));
        retry.type = "button";
        retry.addEventListener("click", () => void showDetail(row, asyncId));
        panel.appendChild(retry);
        return;
      }
      detailCache.set(asyncId, res);
      if (!mounted || !openIds.has(asyncId) || !detailRow.isConnected) return;
      const model = buildDeployDetailModel(res.detail);
      renderedDetails.set(asyncId, { panel, model });
      renderDetail(panel, model);
    };
    const loadSourceOrgs = async () => {
      const response = await fetchActiveSavedOrgsForDeployDetail();
      sourceState.orgs = response?.ok && Array.isArray(response.orgs) ? response.orgs : [];
      if (!sourceState.orgs.some((org) => org.id === sourceState.selectedOrgId)) sourceState.selectedOrgId = "";
      if (!mounted) return;
      for (const { panel, model } of renderedDetails.values()) {
        if (panel.isConnected) renderDetail(panel, model);
      }
    };
    const onStorageChanged = (changes, area) => {
      if (area === "sync" && (changes.savedOrgs || changes.savedOrgOrder || changes.orgAliases || changes.orgGroups)) void loadSourceOrgs();
    };
    chrome.storage.onChanged.addListener(onStorageChanged);
    void loadSourceOrgs();
    const inject = () => {
      for (const row of findFailedDeploymentRows(doc)) {
        const asyncId = extractDeployAsyncIdFromRow(row);
        const cell2 = findDeployActionCell(row);
        if (!asyncId || !cell2 || cell2.querySelector(`[data-sfoc-inject="${INTEGRATION_ID4}"]`)) continue;
        const button2 = el(doc, "button", "sfoc-deploy-inline-toggle");
        button2.type = "button";
        button2.setAttribute("data-sfoc-inject", INTEGRATION_ID4);
        button2.setAttribute("data-sfoc-async-id", asyncId);
        button2.setAttribute("aria-controls", detailIdFor(asyncId));
        button2.setAttribute("aria-expanded", openIds.has(asyncId) ? "true" : "false");
        button2.setAttribute("aria-label", sfInjectT(ctx.lang, openIds.has(asyncId) ? "sfInject.deployStatus.toggleClose" : "sfInject.deployStatus.toggleOpen"));
        button2.title = button2.getAttribute("aria-label") || "";
        button2.addEventListener("click", () => {
          if (openIds.has(asyncId)) {
            openIds.delete(asyncId);
            removeDetail(asyncId);
            button2.setAttribute("aria-expanded", "false");
            button2.setAttribute("aria-label", sfInjectT(ctx.lang, "sfInject.deployStatus.toggleOpen"));
            button2.title = button2.getAttribute("aria-label") || "";
          } else {
            openIds.add(asyncId);
            button2.setAttribute("aria-expanded", "true");
            button2.setAttribute("aria-label", sfInjectT(ctx.lang, "sfInject.deployStatus.toggleClose"));
            button2.title = button2.getAttribute("aria-label") || "";
            void showDetail(row, asyncId);
          }
        });
        cell2.prepend(button2);
        if (openIds.has(asyncId)) void showDetail(row, asyncId);
      }
    };
    const stopObserver = mountDebouncedDomObserver(doc, inject, { debounceMs: 250, cooldownMs: 30 });
    return () => {
      mounted = false;
      stopObserver();
      chrome.storage.onChanged.removeListener(onStorageChanged);
      renderedDetails.clear();
      doc.querySelectorAll(`[data-sfoc-inject="${INTEGRATION_ID4}"]`).forEach((node) => node.remove());
    };
  }
  function isParentDeployStatusPage() {
    try {
      return isDeployStatusInjectPage(window.top.location.href);
    } catch {
      return isDeployStatusInjectPage(location.href);
    }
  }
  var deployStatusInlineDetailsIntegration = {
    id: INTEGRATION_ID4,
    isParentPageActive: isParentDeployStatusPage,
    isFrameRelevant: isDeployStatusTableDocument,
    mount: mountDeployStatusInlineDetails,
    retryInject(doc) {
      return isDeployStatusTableDocument(doc);
    }
  };

  // sfInject/content/injectors/deployStatusDetailSourceLinksDom.js
  var INTEGRATION_ID5 = "deployStatusDetailSourceLinks";
  var COMPONENT_ERRORS_SELECTOR = 'table[id$=":componentErrorsTable"], table.componentErrorsTable';
  var TEST_ERRORS_SELECTOR = 'table[id$=":testErrorsTable"], table.testErrorsTable, table[id$=":apexTestFailuresTable"], table.apexTestFailuresTable';
  function fallbackTableByHeading(doc, labels) {
    for (const block of doc?.querySelectorAll?.(".bPageBlock, .apexDefaultPageBlock") || []) {
      const heading = String(block.querySelector(".pbHeader .pbTitle, .pbHeader h1, .pbHeader h2, .pbHeader h3, .mainTitle")?.textContent || "").trim().toLowerCase();
      if (!labels.some((label) => heading === label)) continue;
      const table = block.querySelector("table.list");
      if (table) return table;
    }
    return null;
  }
  function findComponentErrorsTable(doc) {
    return doc?.querySelector(COMPONENT_ERRORS_SELECTOR) || fallbackTableByHeading(doc, ["component errors", "errores de componentes"]);
  }
  function findTestErrorsTable(doc) {
    return doc?.querySelector(TEST_ERRORS_SELECTOR) || fallbackTableByHeading(doc, ["test errors", "errores de prueba", "errores de tests", "apex test failures", "fallos de pruebas apex"]);
  }
  function isDeployStatusDetailDocument(doc) {
    return !!(findComponentErrorsTable(doc) || findTestErrorsTable(doc));
  }
  function findDetailRows(table) {
    const tbody = table?.querySelector('tbody[id$=":tb"]') || table?.tBodies?.[0];
    return tbody ? [...tbody.querySelectorAll(":scope > tr.dataRow")] : [];
  }
  function cell(row, suffix) {
    return row?.querySelector(`td[id$=":${suffix}"]`) || null;
  }
  function cellByHeader(row, labels) {
    const table = row?.closest?.("table");
    const headers = table ? [...table.querySelectorAll("thead th, tr.headerRow th, tr.headerRow td")] : [];
    const index = headers.findIndex((header) => {
      const value = String(header.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
      return labels.some((label) => value === label || value.includes(label));
    });
    if (index < 0) return null;
    return row.querySelectorAll(":scope > td")[index] || null;
  }
  function extractComponentErrorRow(row) {
    const type = cell(row, "type")?.textContent?.trim() || "";
    const className = cell(row, "apiName")?.textContent?.trim() || "";
    const line = Number(cell(row, "line")?.textContent?.trim());
    return {
      className: /^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(className) ? className : "",
      isApexClass: isApexClassComponent(type),
      initialLine: Number.isSafeInteger(line) && line > 0 ? line : void 0,
      classCell: cell(row, "apiName")
    };
  }
  function extractTestErrorRow(row) {
    const classCell = cell(row, "className") || cell(row, "class") || cell(row, "name") || row?.querySelector('td[id$=":testClass"]') || cellByHeader(row, ["class name", "test class", "clase"]);
    const stackCell = cell(row, "stackTrace") || row?.querySelector('td[id$=":stacktrace"]') || cell(row, "errorMessage") || cellByHeader(row, ["stack trace", "error message", "mensaje de error"]);
    const className = classCell?.textContent?.trim() || "";
    const frames = parseApexStackTraceFrames2(stackCell?.textContent || "");
    return {
      className: /^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(className) ? className : "",
      classCell,
      stackCell,
      initialLine: frames.find((frame) => frame.className === className)?.initialLine
    };
  }
  function parseApexStackTraceFrames2(value) {
    const text = String(value || "");
    const frames = [];
    const re = /Class\.([A-Za-z_][A-Za-z0-9_]*)\.[A-Za-z_][A-Za-z0-9_]*:\s*line\s+(\d+)(?:,\s*column\s+\d+)?/gi;
    let match;
    while (match = re.exec(text)) {
      const initialLine = Number(match[2]);
      if (!Number.isSafeInteger(initialLine) || initialLine <= 0) continue;
      frames.push({ className: match[1], initialLine, start: match.index, end: match.index + match[0].length });
    }
    return frames;
  }
  function splitTestErrorMessage(value, frames = parseApexStackTraceFrames2(value)) {
    const text = String(value || "");
    const stackLabel = /stack\s*trace\s*:/i.exec(text);
    const traceStart = stackLabel ? stackLabel.index : frames[0]?.start ?? text.length;
    return {
      message: text.slice(0, traceStart).trim(),
      trace: text.slice(traceStart),
      frames
    };
  }
  function findDetailSectionHeaderHost(table) {
    const block = table?.closest(".bPageBlock, .apexDefaultPageBlock") || table?.parentElement;
    return block?.querySelector(".pbHeader td:last-child") || null;
  }

  // sfInject/content/injectors/deployStatusDetailSourceLinks.js
  function sourceError2(res, lang) {
    const common = sfInjectCommonError(res, lang);
    if (common) return common;
    if (res?.reason === "NO_SID") return sfInjectT(lang, "sfInject.deployDetailSource.noSession");
    if (res?.reason === "ORG_NOT_SAVED") return sfInjectT(lang, "sfInject.deployDetailSource.orgNotSaved");
    if (res?.reason === "NOT_FOUND") return sfInjectT(lang, "sfInject.deployDetailSource.classNotFound");
    return res?.error || sfInjectT(lang, "sfInject.deployDetailSource.openError");
  }
  function mountDeployStatusDetailSourceLinks(doc, ctx) {
    let selectedOrgId = ctx.orgId || "";
    let orgs = [];
    let active = true;
    const selectorClass = "sfoc-deploy-detail-org-select";
    const openSource = (className, initialLine) => {
      if (!selectedOrgId) {
        ctx.onError?.(sfInjectT(ctx.lang, "sfInject.deployDetailSource.selectOrg"));
        return;
      }
      void openDeployStatusApexSource({ orgId: selectedOrgId, className, initialLine }).then((res) => {
        if (!res?.ok) ctx.onError?.(sourceError2(res, ctx.lang));
      });
    };
    const createLink = (className, initialLine, label = className) => {
      const link2 = doc.createElement("a");
      link2.className = "sfoc-deploy-detail-source-link";
      link2.setAttribute("role", "link");
      link2.tabIndex = 0;
      link2.textContent = label;
      const hint = sfInjectT(ctx.lang, "sfInject.deployDetailSource.openHint");
      link2.title = hint;
      link2.setAttribute("aria-label", `${className}. ${hint}`);
      const activate = (event) => {
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        event.stopPropagation();
        openSource(className, initialLine);
      };
      link2.addEventListener("click", activate);
      link2.addEventListener("keydown", (event) => {
        if ((event.key === "Enter" || event.key === " ") && (event.ctrlKey || event.metaKey)) activate(event);
      });
      return link2;
    };
    const restoreCell = (cell2) => {
      const original = cell2.getAttribute("data-sfoc-detail-original");
      if (original == null) return;
      cell2.textContent = original;
      cell2.removeAttribute("data-sfoc-detail-original");
    };
    const injectComponentLinks = (table) => {
      for (const row of findDetailRows(table)) {
        const item = extractComponentErrorRow(row);
        if (!item.isApexClass || !item.className || !item.classCell || item.classCell.hasAttribute("data-sfoc-detail-original")) continue;
        item.classCell.setAttribute("data-sfoc-detail-original", item.classCell.textContent || "");
        item.classCell.replaceChildren(createLink(item.className, item.initialLine));
      }
    };
    const injectTestLinks = (table) => {
      for (const row of findDetailRows(table)) {
        const item = extractTestErrorRow(row);
        if (item.className && item.classCell && !item.classCell.hasAttribute("data-sfoc-detail-original")) {
          item.classCell.setAttribute("data-sfoc-detail-original", item.classCell.textContent || "");
          item.classCell.replaceChildren(createLink(item.className, item.initialLine));
        }
        if (!item.stackCell || item.stackCell.hasAttribute("data-sfoc-detail-original")) continue;
        const original = item.stackCell.textContent || "";
        const frames = parseApexStackTraceFrames2(original);
        if (!frames.length) continue;
        item.stackCell.setAttribute("data-sfoc-detail-original", original);
        item.stackCell.classList.add("sfoc-deploy-detail-stack");
        const detail = splitTestErrorMessage(original, frames);
        const fragment = doc.createDocumentFragment();
        if (detail.message) {
          const message2 = doc.createElement("div");
          message2.className = "sfoc-deploy-detail-error-message";
          message2.textContent = detail.message;
          fragment.appendChild(message2);
        }
        const stack = doc.createDocumentFragment();
        const traceOffset = original.length - detail.trace.length;
        let cursor = 0;
        for (const frame of frames) {
          const frameStart = frame.start - traceOffset;
          const frameEnd = frame.end - traceOffset;
          const between = detail.trace.slice(cursor, frameStart).replace(/stack\s*trace\s*:/ig, "").trim();
          if (between) {
            const note = doc.createElement("div");
            note.className = "sfoc-deploy-detail-stack-note";
            note.textContent = between;
            stack.appendChild(note);
          }
          const frameRow = doc.createElement("div");
          frameRow.className = "sfoc-deploy-detail-stack-frame";
          frameRow.appendChild(createLink(frame.className, frame.initialLine, original.slice(frame.start, frame.end)));
          stack.appendChild(frameRow);
          cursor = frameEnd;
        }
        const tail = detail.trace.slice(cursor).replace(/stack\s*trace\s*:/ig, "").trim();
        if (tail) {
          const note = doc.createElement("div");
          note.className = "sfoc-deploy-detail-stack-note";
          note.textContent = tail;
          stack.appendChild(note);
        }
        fragment.appendChild(stack);
        item.stackCell.replaceChildren(fragment);
      }
    };
    const syncSelects = () => {
      for (const select of doc.querySelectorAll(`select.${selectorClass}`)) select.value = selectedOrgId;
    };
    const createSelect = () => {
      const select = doc.createElement("select");
      select.className = selectorClass;
      select.setAttribute("data-sfoc-inject", INTEGRATION_ID5);
      select.setAttribute("aria-label", sfInjectT(ctx.lang, "sfInject.deployDetailSource.orgLabel"));
      select.title = sfInjectT(ctx.lang, "sfInject.deployDetailSource.orgLabel");
      if (!orgs.length) {
        const option = new Option(sfInjectT(ctx.lang, "sfInject.deployDetailSource.noOrgs"), "");
        select.appendChild(option);
        select.disabled = true;
        return select;
      }
      if (!selectedOrgId) select.appendChild(new Option(sfInjectT(ctx.lang, "sfInject.deployDetailSource.chooseOrg"), ""));
      for (const org of orgs) select.appendChild(new Option(org.label, org.id));
      select.value = selectedOrgId;
      select.addEventListener("change", () => {
        selectedOrgId = select.value || "";
        syncSelects();
      });
      return select;
    };
    const injectSelectors = () => {
      for (const table of [findComponentErrorsTable(doc), findTestErrorsTable(doc)].filter(Boolean)) {
        const host = findDetailSectionHeaderHost(table);
        if (!host || host.querySelector(`[data-sfoc-inject="${INTEGRATION_ID5}"]`)) continue;
        const wrap = doc.createElement("span");
        wrap.className = "sfoc-deploy-detail-org-picker";
        wrap.setAttribute("data-sfoc-inject", INTEGRATION_ID5);
        wrap.appendChild(createSelect());
        host.replaceChildren(wrap);
      }
    };
    const inject = () => {
      const components = findComponentErrorsTable(doc);
      const tests = findTestErrorsTable(doc);
      injectSelectors();
      if (components) injectComponentLinks(components);
      if (tests) injectTestLinks(tests);
    };
    const loadOrgs = async () => {
      const response = await fetchActiveSavedOrgsForDeployDetail();
      orgs = response?.ok && Array.isArray(response.orgs) ? response.orgs : [];
      if (!orgs.some((org) => org.id === selectedOrgId)) selectedOrgId = orgs.some((org) => org.id === ctx.orgId) ? ctx.orgId : "";
      doc.querySelectorAll(`[data-sfoc-inject="${INTEGRATION_ID5}"]`).forEach((node) => node.remove());
      if (active) inject();
    };
    const onStorageChanged = (changes, area) => {
      if (area === "sync" && (changes.savedOrgs || changes.savedOrgOrder || changes.orgAliases || changes.orgGroups)) void loadOrgs();
    };
    chrome.storage.onChanged.addListener(onStorageChanged);
    void loadOrgs();
    const stopObserver = mountDebouncedDomObserver(doc, inject, { debounceMs: 250, cooldownMs: 30 });
    return () => {
      active = false;
      stopObserver();
      chrome.storage.onChanged.removeListener(onStorageChanged);
      doc.querySelectorAll("[data-sfoc-detail-original]").forEach(restoreCell);
      doc.querySelectorAll(`[data-sfoc-inject="${INTEGRATION_ID5}"]`).forEach((node) => node.remove());
    };
  }
  function isParentDeployStatusDetailPage() {
    try {
      return isDeployStatusDetailInjectPage(window.top.location.href);
    } catch {
      return isDeployStatusDetailInjectPage(location.href);
    }
  }
  var deployStatusDetailSourceLinksIntegration = {
    id: INTEGRATION_ID5,
    requiresSavedOrg: false,
    isParentPageActive: isParentDeployStatusDetailPage,
    isFrameRelevant: isDeployStatusDetailDocument,
    mount: mountDeployStatusDetailSourceLinks,
    retryInject(doc) {
      return isDeployStatusDetailDocument(doc);
    }
  };

  // sfInject/content/matchers/quickLinksPages.js
  var QUICK_LINKS_SALESFORCE_HOST_SUFFIXES = [
    ".salesforce.com",
    ".force.com",
    ".lightning.force.com",
    ".visual.force.com",
    ".vf.force.com",
    ".visualforce.com",
    ".cloudforce.com",
    ".salesforce-setup.com",
    ".my.salesforce-setup.com"
  ];
  function toUrl3(value) {
    if (!value) return null;
    try {
      return value instanceof URL ? value : new URL(String(value), "https://example.invalid");
    } catch {
      return null;
    }
  }
  function isSalesforceHost2(hostname) {
    const host = String(hostname || "").toLowerCase();
    return QUICK_LINKS_SALESFORCE_HOST_SUFFIXES.some(
      (suffix) => host.endsWith(suffix)
    );
  }
  function isQuickLinksSalesforcePage(value) {
    const url = toUrl3(value);
    return !!(url && isSalesforceHost2(url.hostname));
  }

  // sfInject/lib/quickLinkNavigation.js
  var RELATIVE_SALESFORCE_PATH = /^\/(?!\/)/;
  var SFOC_TOOL_MODES = Object.freeze({
    Comparator: "comparator",
    ApexTests: "development",
    ApexCoverageCompare: "development",
    QuickEdit: "development",
    LightningQuickEdit: "development",
    AnonymousApex: "development",
    QueryExplorer: "development",
    RestExplorer: "development",
    DebugLogBrowser: "development",
    EventMonitor: "development",
    FieldDependency: "analysis",
    DependencyExplorer: "analysis",
    PermissionDiff: "analysis",
    CustomSettingsCompare: "analysis",
    CustomMetadataCompare: "analysis",
    RecordCompare: "analysis",
    ObjectDescribe: "analysis",
    DataWorkbench: "analysis",
    EnvironmentStatus: "monitoring",
    OrgLimits: "monitoring",
    DeployStatus: "monitoring",
    BulkJobMonitor: "monitoring",
    SetupAuditTrail: "monitoring",
    FieldHistory: "monitoring",
    GeneratePackageXml: "manifests",
    MetadataTypeCompare: "manifests",
    PackageXml: "comparator"
  });
  function buildSfocQuickLinkUrl(toolId, orgId) {
    const mode = SFOC_TOOL_MODES[String(toolId || "")];
    if (!mode || !orgId) return "";
    const url = new URL(chrome.runtime.getURL("code/code.html"));
    url.searchParams.set("nav", mode);
    url.searchParams.set("op", String(toolId));
    url.searchParams.set("left", String(orgId));
    return url.href;
  }
  function buildCustomQuickLinkUrl(path, origin = globalThis.location?.origin) {
    const relativePath = String(path || "").trim();
    if (!origin || !RELATIVE_SALESFORCE_PATH.test(relativePath)) return "";
    try {
      return new URL(relativePath, origin).href;
    } catch {
      return "";
    }
  }

  // sfInject/lib/quickLinkIcons.js
  var SFOC_TOOL_ICONS = Object.freeze({
    Comparator: "arrows-diff",
    ApexTests: "test-pipe",
    ApexCoverageCompare: "chart-donut",
    QuickEdit: "file-code",
    LightningQuickEdit: "components",
    AnonymousApex: "terminal-2",
    QueryExplorer: "database-search",
    RestExplorer: "api",
    ObjectDescribe: "schema",
    DataWorkbench: "database-cog",
    DebugLogBrowser: "file-search",
    EventMonitor: "activity",
    FieldDependency: "list-tree",
    DependencyExplorer: "hierarchy-3",
    CustomSettingsCompare: "settings",
    CustomMetadataCompare: "brackets-contain",
    RecordCompare: "table-options",
    EnvironmentStatus: "heartbeat",
    OrgLimits: "gauge",
    DeployStatus: "rocket",
    BulkJobMonitor: "stack-forward",
    SetupAuditTrail: "history",
    FieldHistory: "timeline-event",
    GeneratePackageXml: "file-code-2",
    MetadataTypeCompare: "package-export",
    PermissionDiff: "shield-check",
    Apex: "arrows-diff",
    LWC: "arrows-diff",
    Aura: "arrows-diff",
    VF: "arrows-diff",
    PermissionSet: "arrows-diff",
    Profile: "arrows-diff",
    FlexiPage: "arrows-diff",
    PackageXml: "arrows-diff"
  });
  var SFOC_QUICK_LINK_ICON_PATHS = Object.freeze({
    "test-pipe": ["M20 8.04l-12.122 12.124a2.857 2.857 0 1 1 -4.041 -4.04l12.122 -12.124", "M7 13h8", "M19 15l1.5 1.6a2 2 0 1 1 -3 0l1.5 -1.6", "M15 3l6 6"],
    "chart-donut": ["M10 3.2a9 9 0 1 0 10.8 10.8a1 1 0 0 0 -1 -1h-3.8a4.1 4.1 0 1 1 -5 -5v-4a.9 .9 0 0 0 -1 -.8", "M15 3.5a9 9 0 0 1 5.5 5.5h-4.5a9 9 0 0 0 -1 -1v-4.5"],
    components: ["M3 12l3 3l3 -3l-3 -3l-3 3", "M15 12l3 3l3 -3l-3 -3l-3 3", "M9 6l3 3l3 -3l-3 -3l-3 3", "M9 18l3 3l3 -3l-3 -3l-3 3"],
    api: ["M4 13h5", "M12 16v-8h3a2 2 0 0 1 2 2v1a2 2 0 0 1 -2 2h-3", "M20 8v8", "M9 16v-5.5a2.5 2.5 0 0 0 -5 0v5.5"],
    schema: ["M5 2h5v4h-5l0 -4", "M15 10h5v4h-5l0 -4", "M5 18h5v4h-5l0 -4", "M5 10h5v4h-5l0 -4", "M10 12h5", "M7.5 6v4", "M7.5 14v4"],
    "database-cog": ["M4 6c0 1.657 3.582 3 8 3s8 -1.343 8 -3s-3.582 -3 -8 -3s-8 1.343 -8 3", "M4 6v6c0 1.657 3.582 3 8 3c.21 0 .42 -.003 .626 -.01", "M20 11.5v-5.5", "M4 12v6c0 1.657 3.582 3 8 3", "M17.001 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0", "M19.001 15.5v1.5", "M19.001 21v1.5", "M22.032 17.25l-1.299 .75", "M17.27 20l-1.3 .75", "M15.97 17.25l1.3 .75", "M20.733 20l1.3 .75"],
    "file-search": ["M14 3v4a1 1 0 0 0 1 1h4", "M12 21h-5a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v4.5", "M14 17.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0", "M18.5 19.5l2.5 2.5"],
    "list-tree": ["M9 6h11", "M12 12h8", "M15 18h5", "M5 6v.01", "M8 12v.01", "M11 18v.01"],
    "hierarchy-3": ["M10 5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0", "M6 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0", "M10 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0", "M18 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0", "M2 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0", "M14 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0", "M5 17l2 -3", "M9 10l2 -3", "M13 7l2 3", "M17 14l2 3", "M15 14l-2 3", "M9 14l2 3"],
    "brackets-contain": ["M7 4h-4v16h4", "M17 4h4v16h-4", "M8 16h.01", "M12 16h.01", "M16 16h.01"],
    "table-options": ["M12 21h-7a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v7", "M3 10h18", "M10 3v18", "M17.001 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0", "M19.001 15.5v1.5", "M19.001 21v1.5", "M22.032 17.25l-1.299 .75", "M17.27 20l-1.3 .75", "M15.97 17.25l1.3 .75", "M20.733 20l1.3 .75"],
    heartbeat: ["M19.5 13.572l-7.5 7.428l-2.896 -2.868m-6.117 -8.104a5 5 0 0 1 9.013 -3.022a5 5 0 1 1 7.5 6.572", "M3 13h2l2 3l2 -6l1 3h3"],
    gauge: ["M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0", "M11 12a1 1 0 1 0 2 0a1 1 0 0 0 -2 0", "M13.41 10.59l2.59 -2.59", "M7 12a5 5 0 0 1 5 -5"],
    "stack-forward": ["M12 5l-8 4l8 4l8 -4l-8 -4", "M10 12l-6 3l8 4l8 -4l-6 -3"],
    history: ["M12 8l0 4l2 2", "M3.05 11a9 9 0 1 1 .5 4m-.5 5v-5h5"],
    "timeline-event": ["M10 20a2 2 0 1 0 4 0a2 2 0 1 0 -4 0", "M10 20h-6", "M14 20h6", "M12 15l-2 -2h-3a1 1 0 0 1 -1 -1v-8a1 1 0 0 1 1 -1h10a1 1 0 0 1 1 1v8a1 1 0 0 1 -1 1h-3l-2 2"],
    "file-code-2": ["M10 12h-1v5h1", "M14 12h1v5h-1", "M14 3v4a1 1 0 0 0 1 1h4", "M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2"],
    "package-export": ["M12 21l-8 -4.5v-9l8 -4.5l8 4.5v4.5", "M12 12l8 -4.5", "M12 12v9", "M12 12l-8 -4.5", "M15 18h7", "M19 15l3 3l-3 3"],
    "shield-check": ["M11.46 20.846a12 12 0 0 1 -7.96 -14.846a12 12 0 0 0 8.5 -3a12 12 0 0 0 8.5 3a12 12 0 0 1 -.09 7.06", "M15 19l2 2l4 -4"]
  });
  function resolveQuickLinkIcon(link2) {
    return link2?.type === "sfoc" ? SFOC_TOOL_ICONS[String(link2.toolId || "")] || "link" : String(link2?.icon || "link");
  }

  // shared/recordViewerCore.js
  var RECORD_VIEWER_SHORTCUT = "Ctrl+Shift+E";
  var RECORD_ID_RE = /^[A-Za-z0-9]{15}(?:[A-Za-z0-9]{3})?$/;
  function recordIdFromSalesforceUrl(value) {
    let url;
    try {
      url = value instanceof URL ? value : new URL(String(value));
    } catch {
      return null;
    }
    const candidates = [url.pathname, url.hash, url.searchParams.get("id") || "", url.searchParams.get("recordId") || ""];
    for (const source of candidates) {
      const match = String(source).match(/(?:^|[/?#=&])([A-Za-z0-9]{15}(?:[A-Za-z0-9]{3})?)(?=$|[/?#&])/);
      if (match && RECORD_ID_RE.test(match[1])) return match[1];
    }
    return null;
  }
  function isRecordViewerShortcut(event, shortcut = RECORD_VIEWER_SHORTCUT) {
    if (!event || event.isComposing || !(event.ctrlKey || event.metaKey)) return false;
    const parts = String(shortcut || "").toUpperCase().replace(/\s/g, "").split("+");
    const key2 = parts.pop();
    const required = new Set(parts);
    return key2 === String(event.key || "").toUpperCase() && required.has("CTRL") && required.has("SHIFT") === !!event.shiftKey && required.has("ALT") === !!event.altKey;
  }
  function isTextEntryTarget(target) {
    const el2 = typeof Element !== "undefined" && target instanceof Element ? target : null;
    if (!el2) return false;
    if (el2.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""], .monaco-editor, .CodeMirror, [role="dialog"]')) return true;
    return !!el2.closest('[data-keyboard-capture="true"]');
  }

  // sfInject/content/injectors/quickLinksTestButton.js
  var INTEGRATION_ID6 = "quickLinks";
  var INJECT_SELECTOR = `[data-sfoc-inject="${INTEGRATION_ID6}"]`;
  var RECORD_QUICK_ACTION_NOTICE_KEY = "sfoc-record-quick-action-notice";
  var QUICK_LINKS_LOCATION_CHANGE_EVENT = "sfoc:quick-links-location-change";
  var INLINE_ICON_PATHS = Object.freeze({
    link: ["M10 13a5 5 0 0 0 7.07 0l2-2a5 5 0 0 0-7.07-7.07l-1.15 1.15", "M14 11a5 5 0 0 0-7.07 0l-2 2a5 5 0 0 0 7.07 7.07l1.15-1.15"],
    "arrows-diff": ["M7 3v11", "M7 3l-3 3", "M7 3l3 3", "M17 21V10", "M17 21l-3-3", "M17 21l3-3"],
    star: ["M12 3l2.8 5.7 6.2 .9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z"],
    home: ["M3 11.5L12 4l9 7.5", "M5 10v10h14V10", "M9 20v-6h6v6"],
    settings: ["M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z", "M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.1 2.1-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.04 1.56v.08h-3v-.08a1.7 1.7 0 0 0-1.04-1.56 1.7 1.7 0 0 0-1.88.34l-.06.06-2.1-2.1.06-.06A1.7 1.7 0 0 0 7.08 15a1.7 1.7 0 0 0-1.56-1.04h-.08v-3h.08A1.7 1.7 0 0 0 7.08 9.92a1.7 1.7 0 0 0-.34-1.88l-.06-.06 2.1-2.1.06.06a1.7 1.7 0 0 0 1.88.34 1.7 1.7 0 0 0 1.04-1.56v-.08h3v.08a1.7 1.7 0 0 0 1.04 1.56 1.7 1.7 0 0 0 1.88-.34l.06-.06 2.1 2.1-.06.06a1.7 1.7 0 0 0-.34 1.88 1.7 1.7 0 0 0 1.56 1.04h.08v3h-.08A1.7 1.7 0 0 0 19.4 15z"],
    "terminal-2": ["M4 5h16v14H4z", "M7 9l3 3-3 3", "M13 15h4"],
    database: ["M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3z", "M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6", "M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"],
    package: ["M4 7l8-4 8 4-8 4z", "M4 7v10l8 4 8-4V7", "M12 11v10"],
    activity: ["M3 12h4l2-7 4 14 2-7h6"],
    "shield-lock": ["M12 3l7 3v5c0 4.7-3 8-7 10-4-2-7-5.3-7-10V6z", "M9.5 12.5a2.5 2.5 0 1 1 5 0V15h-5z", "M12 10v1"],
    "help-circle": ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M9.5 9a2.5 2.5 0 1 1 4 2c-.8.6-1.5 1-1.5 2.5", "M12 17h.01"],
    "file-code": ["M6 3h8l4 4v14H6z", "M14 3v5h5", "M9 13l-2 2 2 2", "M15 13l2 2-2 2"],
    "external-link": ["M14 5h5v5", "M19 5l-8 8", "M18 14v5H5V6h5"],
    rocket: ["M5 16l-2 4 4-2 2-2", "M9 15l-3-3c2-4 5-7 10-8 1 5-4 9-7 11z", "M14 9h.01"],
    "database-search": ["M5 5c0-1.1 3.1-2 7-2s7 .9 7 2-3.1 2-7 2-7-.9-7-2z", "M5 5v6c0 1.1 3.1 2 7 2", "M5 11v6c0 1.1 3.1 2 7 2", "M18 18l3 3", "M17 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"]
  });
  function validQuickLinkColor(value) {
    const color = String(value || "").trim();
    return /^#[0-9a-f]{6}$/i.test(color) ? color : "#0b5cab";
  }
  function humanizeToolId(value) {
    return String(value || "SFOC").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2");
  }
  function quickLinkLabel(link2) {
    const label = String(link2?.label || "").trim();
    return label || humanizeToolId(link2?.toolId);
  }
  function quickLinksMenuFingerprint(links, ctx) {
    const recordActions = Array.isArray(ctx?.recordQuickActions) ? ctx.recordQuickActions : [];
    const configured = (Array.isArray(links) ? links : []).map((link2) => `${link2?.id || ""}:${link2?.label || ""}:${link2?.toolId || ""}:${link2?.url || ""}`);
    const actions = recordActions.map((action) => `${action?.id || ""}:${action?.name || ""}`);
    return `${ctx?.recordId || ""}|${configured.join("|")}|${actions.join("|")}`;
  }
  function createQuickLinkIcon(doc, iconName, color) {
    const icon2 = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon2.classList.add("sfoc-quick-links-menu-icon");
    icon2.setAttribute("viewBox", "0 0 24 24");
    icon2.setAttribute("aria-hidden", "true");
    icon2.style.setProperty("--quick-link-color", validQuickLinkColor(color));
    const safeIcon = String(iconName || "link").replace(/[^a-z0-9-]/gi, "") || "link";
    const paths = SFOC_QUICK_LINK_ICON_PATHS[safeIcon] || INLINE_ICON_PATHS[safeIcon] || INLINE_ICON_PATHS.link;
    for (const pathData of paths) {
      const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", pathData);
      icon2.appendChild(path);
    }
    return icon2;
  }
  function openSfocQuickLink(link2, ctx, openInNewTab) {
    return sfInjectSend({
      type: "sfInject:openQuickLink",
      orgId: ctx.orgId,
      linkId: link2.id,
      toolId: link2.toolId,
      openInNewTab
    }).then((result) => {
      if (!result?.ok) ctx.onError?.(sfInjectCommonError(result, ctx.lang) || sfInjectT(ctx.lang, "sfInject.common.openToolError"));
    }).catch(() => ctx.onError?.(sfInjectT(ctx.lang, "sfInject.common.openToolError")));
  }
  function appendQuickLinksSectionTitle(doc, menu, title) {
    const heading = doc.createElement("div");
    heading.className = "sfoc-quick-links-menu-section-title";
    heading.textContent = title;
    menu.appendChild(heading);
  }
  function recordQuickActionSuccessMessage(name, lang) {
    return externalGroup(lang, "quickAction").success.replace("{name}", name);
  }
  function queueRecordQuickActionNotice(message2) {
    try {
      sessionStorage.setItem(RECORD_QUICK_ACTION_NOTICE_KEY, JSON.stringify({ message: message2, expiresAt: Date.now() + 15e3 }));
    } catch {
    }
  }
  function consumeRecordQuickActionNotice(ctx) {
    try {
      const raw = sessionStorage.getItem(RECORD_QUICK_ACTION_NOTICE_KEY);
      if (!raw) return;
      sessionStorage.removeItem(RECORD_QUICK_ACTION_NOTICE_KEY);
      const notice = JSON.parse(raw);
      if (notice?.message && Number(notice.expiresAt) > Date.now()) ctx.onSuccess?.(notice.message);
    } catch {
    }
  }
  function createRecordQuickActionRow(doc, action, ctx) {
    const row = doc.createElement("div");
    row.className = "sfoc-quick-links-menu-row sfoc-quick-links-menu-row--record-action";
    const option = doc.createElement("button");
    option.type = "button";
    option.className = "sfoc-quick-links-menu-option sfoc-quick-links-menu-option--record-action";
    option.setAttribute("role", "menuitem");
    option.appendChild(createQuickLinkIcon(doc, "rocket", "#0f9d72"));
    const text = doc.createElement("span");
    text.className = "sfoc-quick-links-menu-text";
    const label = doc.createElement("strong");
    label.textContent = action.name;
    text.appendChild(label);
    option.appendChild(text);
    option.addEventListener("click", () => {
      if (option.disabled) return;
      option.disabled = true;
      const originalLabel = label.textContent;
      label.textContent = externalGroup(ctx.lang, "quickAction").running;
      const dismissLoading = ctx.onLoading?.(externalGroup(ctx.lang, "quickAction").runningAction) || (() => {
      });
      void sfInjectSend({
        type: "sfInject:executeRecordQuickAction",
        orgId: ctx.orgId,
        recordId: ctx.recordId,
        actionId: action.id
      }).then((result) => {
        dismissLoading();
        if (!result?.ok) {
          ctx.onError?.(externalGroup(ctx.lang, "quickAction").failed);
          option.disabled = false;
          label.textContent = originalLabel;
          return;
        }
        queueRecordQuickActionNotice(recordQuickActionSuccessMessage(action.name, ctx.lang));
        window.location.reload();
      }).catch(() => {
        dismissLoading();
        ctx.onError?.(externalGroup(ctx.lang, "quickAction").failed);
        option.disabled = false;
        label.textContent = originalLabel;
      });
    });
    const configure = doc.createElement("button");
    configure.type = "button";
    configure.className = "sfoc-quick-links-menu-record-action-configure";
    const configureLabel = externalGroup(ctx.lang, "quickAction").configure;
    configure.title = configureLabel;
    configure.setAttribute("aria-label", configureLabel);
    configure.appendChild(createQuickLinkIcon(doc, "settings", "#0f9d72"));
    configure.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      void sfInjectSend({
        type: "sfInject:openRecordQuickActionConfig",
        orgId: ctx.orgId,
        recordId: ctx.recordId,
        actionId: action.id
      }).then((result) => {
        if (!result?.ok) ctx.onError?.(externalGroup(ctx.lang, "quickAction").configureFailed);
      }).catch(() => ctx.onError?.(externalGroup(ctx.lang, "quickAction").configureFailed));
    });
    row.append(option, configure);
    return row;
  }
  function createQuickLinksMenu(doc, links, ctx) {
    const menu = doc.createElement("div");
    menu.className = "sfoc-quick-links-menu";
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", "Quick Links");
    const heading = doc.createElement("div");
    heading.className = "sfoc-quick-links-menu-heading";
    const headingTitle = doc.createElement("strong");
    headingTitle.textContent = "Quick Links";
    const orgName = String(ctx.orgLabel || "").trim();
    const headingOrg = doc.createElement("span");
    headingOrg.className = "sfoc-quick-links-menu-heading-org";
    headingOrg.textContent = orgName;
    const headingActions = doc.createElement("div");
    headingActions.className = "sfoc-quick-links-menu-heading-actions";
    headingActions.appendChild(headingOrg);
    const configure = doc.createElement("button");
    configure.type = "button";
    configure.className = "sfoc-quick-links-menu-configure";
    configure.title = "Configurar Quick Links";
    configure.setAttribute("aria-label", "Configurar Quick Links");
    configure.appendChild(createQuickLinkIcon(doc, "settings", "#0b5cab"));
    configure.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      void sfInjectSend({ type: "sfInject:openQuickLinksSettings", orgId: ctx.orgId }).then((result) => {
        if (!result?.ok) ctx.onError?.(sfInjectCommonError(result, ctx.lang) || sfInjectT(ctx.lang, "sfInject.common.quickLinksSettingsError"));
      }).catch(() => ctx.onError?.(sfInjectT(ctx.lang, "sfInject.common.quickLinksSettingsError")));
    });
    headingActions.appendChild(configure);
    heading.append(headingTitle, headingActions);
    menu.appendChild(heading);
    const recordQuickActions = Array.isArray(ctx.recordQuickActions) ? ctx.recordQuickActions : [];
    let count = 0;
    if (recordQuickActions.length) {
      appendQuickLinksSectionTitle(doc, menu, "Record Quick Actions");
      for (const action of recordQuickActions) {
        if (!action?.id || !action?.name) continue;
        menu.appendChild(createRecordQuickActionRow(doc, action, ctx));
        count += 1;
      }
    }
    if (links.length && count) appendQuickLinksSectionTitle(doc, menu, "Quick Links");
    for (const link2 of links) {
      if (!link2 || typeof link2 !== "object") continue;
      const href = link2.type === "sfoc" ? "#" : buildCustomQuickLinkUrl(link2.url);
      if (!href) continue;
      const row = doc.createElement("div");
      row.className = "sfoc-quick-links-menu-row";
      const option = doc.createElement("a");
      option.className = "sfoc-quick-links-menu-option";
      option.href = href;
      if (link2.type === "sfoc") {
        option.addEventListener("click", (event) => {
          event.preventDefault();
          void openSfocQuickLink(link2, ctx, false);
        });
      }
      option.setAttribute("role", "menuitem");
      option.appendChild(createQuickLinkIcon(doc, resolveQuickLinkIcon(link2), link2.color));
      const text = doc.createElement("span");
      text.className = "sfoc-quick-links-menu-text";
      const label = doc.createElement("strong");
      label.textContent = quickLinkLabel(link2);
      text.appendChild(label);
      option.appendChild(text);
      const openNewTab = doc.createElement("button");
      openNewTab.type = "button";
      openNewTab.className = "sfoc-quick-links-menu-open-new-tab";
      openNewTab.title = "Abrir en una nueva pesta\xF1a";
      openNewTab.setAttribute("aria-label", "Abrir en una nueva pesta\xF1a");
      openNewTab.appendChild(createQuickLinkIcon(doc, "external-link", "#9dceff"));
      openNewTab.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (link2.type === "sfoc") {
          void openSfocQuickLink(link2, ctx, true);
        } else {
          window.open(href, "_blank", "noopener,noreferrer");
        }
      });
      row.append(option, openNewTab);
      menu.appendChild(row);
      count += 1;
    }
    return count ? menu : null;
  }
  function hasConfiguredQuickLinks(ctx) {
    return Array.isArray(ctx?.quickLinks) && ctx.quickLinks.length > 0;
  }
  function findQuickLinksActionsHost(doc) {
    const favoriteButton = doc.querySelector(
      "button.slds-global-actions__favorites-action, button.branding-favorites-star-button"
    );
    return favoriteButton?.closest("ul.slds-global-actions") || doc.querySelector("ul.slds-global-actions");
  }
  function removeQuickLinksTestButton(doc) {
    doc.querySelectorAll(INJECT_SELECTOR).forEach((node) => node.remove());
  }
  function injectQuickLinksTestButton(doc, ctx = {}) {
    const existing = doc.querySelector(INJECT_SELECTOR);
    if (existing) {
      const links = Array.isArray(ctx.quickLinks) ? ctx.quickLinks : [];
      const fingerprint = quickLinksMenuFingerprint(links, ctx);
      if (existing.dataset.sfocQuickLinksFingerprint === fingerprint) return;
      const nextMenu = createQuickLinksMenu(doc, links, ctx);
      const currentMenu = existing.querySelector(".sfoc-quick-links-menu");
      if (nextMenu) {
        if (currentMenu) currentMenu.replaceWith(nextMenu);
        else existing.append(nextMenu);
        existing.querySelector(".sfoc-quick-links-button")?.setAttribute("aria-haspopup", "menu");
      } else if (currentMenu) {
        currentMenu.remove();
        existing.querySelector(".sfoc-quick-links-button")?.removeAttribute("aria-haspopup");
      }
      existing.dataset.sfocQuickLinksFingerprint = fingerprint;
      return;
    }
    const actionsHost = findQuickLinksActionsHost(doc);
    if (!actionsHost) return;
    const item = doc.createElement("li");
    item.className = "slds-global-actions__item sfoc-quick-links-test-item";
    item.setAttribute("data-sfoc-inject", INTEGRATION_ID6);
    item.dataset.sfocQuickLinksFingerprint = quickLinksMenuFingerprint(Array.isArray(ctx.quickLinks) ? ctx.quickLinks : [], ctx);
    const button2 = doc.createElement("button");
    button2.type = "button";
    button2.className = "slds-button sfoc-quick-links-button";
    button2.setAttribute("aria-label", "Quick Links");
    const logo = doc.createElement("img");
    logo.className = "sfoc-quick-links-button-logo";
    logo.src = chrome.runtime.getURL("icons/icon-32.png");
    logo.alt = "";
    logo.setAttribute("aria-hidden", "true");
    const label = doc.createElement("span");
    label.className = "sfoc-quick-links-button-label";
    label.textContent = "Quick Links";
    button2.append(logo, label);
    const menu = createQuickLinksMenu(doc, Array.isArray(ctx.quickLinks) ? ctx.quickLinks : [], ctx);
    if (menu) {
      button2.setAttribute("aria-haspopup", "menu");
      button2.setAttribute("aria-expanded", "false");
      const setMenuOpen = (open) => {
        item.classList.toggle("is-open", open);
        button2.setAttribute("aria-expanded", String(open));
      };
      item.addEventListener("pointerenter", () => setMenuOpen(true));
      item.addEventListener("pointerleave", () => setMenuOpen(false));
      item.addEventListener("focusin", () => setMenuOpen(true));
      item.addEventListener("focusout", (event) => {
        if (!item.contains(event.relatedTarget)) setMenuOpen(false);
      });
      button2.addEventListener("click", () => setMenuOpen(!item.classList.contains("is-open")));
      item.append(button2, menu);
    } else {
      item.appendChild(button2);
    }
    const firstAction = actionsHost.querySelector(":scope > li.slds-global-actions__item");
    if (firstAction) actionsHost.insertBefore(item, firstAction);
    else actionsHost.appendChild(item);
  }
  function mountQuickLinksTestButton(doc, ctx) {
    let stopped = false;
    let recordQuickActions = [];
    let actionsLoaded = false;
    let recordId = "";
    const inject = () => {
      if (!actionsLoaded || stopped) return;
      const menuContext = { ...ctx, recordId, recordQuickActions };
      if (!hasConfiguredQuickLinks(menuContext) && !recordQuickActions.length) {
        removeQuickLinksTestButton(doc);
        return;
      }
      injectQuickLinksTestButton(doc, menuContext);
    };
    const refreshRecordQuickActions = () => {
      recordId = recordIdFromSalesforceUrl(location.href);
      recordQuickActions = [];
      actionsLoaded = false;
      if (!recordId) {
        actionsLoaded = true;
        inject();
        return;
      }
      void sfInjectSend({ type: "sfInject:listRecordQuickActions", orgId: ctx.orgId, recordId }).then((result) => {
        if (result?.ok) recordQuickActions = Array.isArray(result.actions) ? result.actions : [];
      }).catch(() => {
      }).finally(() => {
        actionsLoaded = true;
        inject();
      });
    };
    consumeRecordQuickActionNotice(ctx);
    refreshRecordQuickActions();
    window.addEventListener(QUICK_LINKS_LOCATION_CHANGE_EVENT, refreshRecordQuickActions);
    const stopObserver = mountDebouncedDomObserver(doc, inject, { debounceMs: 200, cooldownMs: 30 });
    return () => {
      stopped = true;
      window.removeEventListener(QUICK_LINKS_LOCATION_CHANGE_EVENT, refreshRecordQuickActions);
      stopObserver();
      removeQuickLinksTestButton(doc);
    };
  }
  function isParentQuickLinksPage() {
    try {
      return isQuickLinksSalesforcePage(window.top.location.href);
    } catch {
      return isQuickLinksSalesforcePage(location.href);
    }
  }
  var quickLinksIntegration = {
    id: INTEGRATION_ID6,
    requiresQuickLinks: false,
    isParentPageActive: isParentQuickLinksPage,
    isFrameRelevant: () => window.top === window,
    mount(doc, ctx) {
      return mountQuickLinksTestButton(doc, ctx);
    },
    retryInject(doc, ctx) {
      if (!doc.querySelector(INJECT_SELECTOR) && hasConfiguredQuickLinks(ctx)) injectQuickLinksTestButton(doc, ctx);
    }
  };

  // sfInject/lib/cacheReload.js
  var CACHE_RELOAD_INTEGRATION = "clearCacheAndReload";

  // sfInject/content/injectors/cacheReload.js
  var ERROR_KEYS = {
    PERMISSION_REQUIRED: "permissionRequired",
    TAB_CHANGED: "pageChanged",
    RELOAD_FAILED: "reloadFailed"
  };
  function createReloadIcon(doc) {
    const ns = "http://www.w3.org/2000/svg";
    const icon2 = doc.createElementNS(ns, "svg");
    icon2.setAttribute("viewBox", "0 0 24 24");
    icon2.setAttribute("aria-hidden", "true");
    const path = doc.createElementNS(ns, "path");
    path.setAttribute("d", "M20 5v5h-5M20 10a8 8 0 1 0 0 5");
    icon2.append(path);
    return icon2;
  }
  var cacheReloadIntegration = {
    id: CACHE_RELOAD_INTEGRATION,
    requiresMatchingSavedOrg: true,
    isParentPageActive: () => location.protocol === "https:" && isQuickLinksSalesforcePage(location.href),
    isFrameRelevant: () => window.top === window,
    mount(doc, ctx) {
      const label = sfInjectT(ctx.lang, "sfInject.cacheReload.button");
      const item = doc.createElement("li");
      item.className = "slds-global-actions__item sfoc-cache-reload-item";
      item.dataset.sfocInject = CACHE_RELOAD_INTEGRATION;
      const button2 = doc.createElement("button");
      button2.type = "button";
      button2.className = "sfoc-cache-reload-button";
      button2.title = label;
      button2.setAttribute("aria-label", label);
      button2.append(createReloadIcon(doc));
      item.append(button2);
      button2.addEventListener("click", async (event) => {
        if (!event.isTrusted || button2.disabled) return;
        button2.disabled = true;
        button2.setAttribute("aria-busy", "true");
        const result = await sfInjectSend({ type: "sfInject:clearCacheAndReload", orgId: ctx.orgId, pageHref: doc.location.href });
        button2.disabled = false;
        button2.removeAttribute("aria-busy");
        if (!result?.ok && button2.isConnected && result?.reason !== "IN_PROGRESS") {
          const key2 = ERROR_KEYS[result?.reason] || "error";
          ctx.onError?.(sfInjectT(ctx.lang, `sfInject.cacheReload.${key2}`));
        }
      });
      const stop = mountDebouncedDomObserver(doc, () => {
        const host = findQuickLinksActionsHost(doc);
        if (!host) return;
        const quickLinks = host.querySelector(':scope > [data-sfoc-inject="quickLinks"]');
        if (quickLinks) {
          if (quickLinks.nextElementSibling !== item) quickLinks.after(item);
        } else {
          const firstAction = host.querySelector(":scope > li.slds-global-actions__item");
          if (firstAction !== item) host.insertBefore(item, firstAction);
        }
      }, { debounceMs: 200 });
      return () => {
        stop();
        item.remove();
      };
    }
  };

  // shared/permissionsDiffCore.js
  function isPermissionResourceApiName(value) {
    return typeof value === "string" && /^[A-Za-z][A-Za-z0-9_]{0,127}$/.test(value);
  }

  // sfInject/lib/objectPermissionAnalysis.js
  var OBJECT_PERMISSION_ANALYSIS_INTEGRATION = "objectPermissionAnalysis";
  var OBJECT_PERMISSION_ANALYSIS_MESSAGE = "sfInject:openObjectPermissionAnalysis";
  var SETUP_OBJECT_ID_RE = /^01I[A-Za-z0-9]{12}(?:[A-Za-z0-9]{3})?$/;
  var SETUP_HOST_RE = /\.(?:salesforce-setup\.com|salesforce\.com|lightning\.force\.com)$/;
  var OBJECT_MANAGER_PATH_RE = /^\/lightning\/setup\/ObjectManager\/([^/]+)\/(Details|FieldsAndRelationships)\/view\/?$/i;
  function parseObjectPermissionSetupPage(href) {
    try {
      const url = new URL(href);
      if (url.protocol !== "https:" || url.username || url.password || url.port || !SETUP_HOST_RE.test(url.hostname)) return null;
      const match = url.pathname.match(OBJECT_MANAGER_PATH_RE);
      if (!match) return null;
      const objectKey = decodeURIComponent(match[1]);
      if (!SETUP_OBJECT_ID_RE.test(objectKey) && !isPermissionResourceApiName(objectKey)) return null;
      return {
        origin: url.origin,
        objectKey,
        view: match[2].toLowerCase() === "details" ? "object" : "field"
      };
    } catch {
      return null;
    }
  }

  // sfInject/content/injectors/objectPermissionAnalysis.js
  var ACTION_SELECTOR = 'button, input[type="button"], input[type="submit"], lightning-button, lightning-menu-item, a, [role="button"], [role="menuitem"]';
  var ROW_SELECTOR = 'tr, [role="row"]';
  var MENU_SELECTOR = '[role="menu"], .slds-dropdown__list, .uiMenuList';
  var MENU_LIST_SELECTOR = "ul, ol";
  var EDIT_LABELS = /* @__PURE__ */ new Set(["edit", "editar", "modifier"]);
  var DETAILS_LABELS = /* @__PURE__ */ new Set(["details", "detalles", "d\xE9tails"]);
  var FIELD_NAME_LABELS = /* @__PURE__ */ new Set([
    "field name",
    "nombre del campo",
    "nombre de campo",
    "nom du champ",
    "nom de champ",
    "api name",
    "nombre de api",
    "nombre de la api",
    "nom d\u2019api",
    "nom d'api",
    "nom api"
  ]);
  var ERROR_KEYS2 = {
    NO_SID: "noSession",
    TAB_CHANGED: "pageChanged",
    ORG_NOT_SAVED: "orgNotSaved",
    RESOURCE_NOT_FOUND: "resourceNotFound"
  };
  var objectRefreshers = /* @__PURE__ */ new WeakMap();
  function closestInPage(element2, selector) {
    for (let node = element2; node; node = node.parentElement || node.getRootNode()?.host) {
      if (node.matches(selector)) return node;
    }
    return null;
  }
  function isEditAction(node) {
    return ["data-action-name", "name", "value", "label", "aria-label", "title"].map((attr) => node.getAttribute(attr)).concat(node.textContent).some((value) => EDIT_LABELS.has(value?.replace(/\s+/g, " ").trim().toLowerCase()));
  }
  function findObjectActionAnchor(doc) {
    const edit = queryAllDeep(doc, ACTION_SELECTOR).find((node) => isEditAction(node) && node.getClientRects().length && !closestInPage(node, `${MENU_SELECTOR}, [role="dialog"]`));
    if (edit) {
      const nativeButton = closestInPage(edit, "lightning-button, li") || edit;
      return { anchor: closestInPage(nativeButton, "li") || nativeButton, edit };
    }
    const anchor = queryAllDeep(doc, 'h1, h2, h3, [role="heading"]').find((node) => node.getClientRects().length && DETAILS_LABELS.has(node.textContent.trim().toLowerCase()));
    return { anchor, edit: null };
  }
  function getFieldColumn(table) {
    const isFieldColumn = (node) => {
      const caption = node.querySelector(".slds-truncate, [data-label], a");
      return [node.getAttribute("aria-label"), node.title, caption?.title, caption?.textContent, node.textContent].some((value) => FIELD_NAME_LABELS.has(value?.replace(/\s+/g, " ").trim().toLowerCase()));
    };
    const headers = queryAllDeep(table, 'thead th, th[scope="col"], [role="columnheader"]');
    const firstRow = table.rows?.[0] || table.querySelector(ROW_SELECTOR);
    const column = headers.find(isFieldColumn) || [...firstRow?.children || []].find((cell2) => cell2.matches('th, [role="columnheader"]') && isFieldColumn(cell2));
    if (!column) return -1;
    const index = Number(column.getAttribute("aria-colindex"));
    if (index > 0) return index - 1;
    return column.cellIndex ?? [...column.parentElement?.children || []].indexOf(column);
  }
  function fieldNameInRow(row, column) {
    const cells = row.cells || [...row.children].filter((cell2) => cell2.matches('td, th, [role="cell"], [role="gridcell"], [role="rowheader"]'));
    const value = cells[column]?.textContent.trim();
    return isPermissionResourceApiName(value) ? value : "";
  }
  function findFieldMenus(table, column) {
    const menus = /* @__PURE__ */ new Map();
    for (const candidate of queryAllDeep(table, MENU_SELECTOR)) {
      if (!candidate.getClientRects().length) continue;
      const row = closestInPage(candidate, ROW_SELECTOR);
      if (!row || !fieldNameInRow(row, column)) continue;
      const menu = candidate.matches(MENU_LIST_SELECTOR) ? candidate : candidate.querySelector(".slds-dropdown__list, ul, ol") || candidate;
      const previous = menus.get(row);
      if (!previous || previous.contains(menu)) menus.set(row, menu);
    }
    return menus;
  }
  function findMenuEdit(menu) {
    const edit = queryAllDeep(menu, ACTION_SELECTOR).find(isEditAction);
    if (!edit) return null;
    return [...menu.children].find((child) => child === edit || child.contains(edit) || child === closestInPage(edit, "lightning-menu-item")) || null;
  }
  function makeAction(doc, menu, label) {
    const button2 = doc.createElement(menu ? "a" : "button");
    button2.textContent = label;
    if (menu) {
      button2.href = "#";
      button2.setAttribute("role", "menuitem");
      button2.className = "sfoc-object-permissions-menu-action";
    } else {
      button2.type = "button";
      button2.className = "slds-button sfoc-object-permissions-button";
    }
    return button2;
  }
  function wrapAction(doc, button2, anchor, menu) {
    if (menu || anchor?.tagName === "LI") {
      const item = doc.createElement(menu && !anchor.matches(MENU_LIST_SELECTOR) ? "div" : "li");
      if (menu) {
        item.className = "slds-dropdown__item";
        item.setAttribute("role", "presentation");
      }
      item.append(button2);
      return item;
    }
    return button2;
  }
  var objectPermissionAnalysisIntegration = {
    id: OBJECT_PERMISSION_ANALYSIS_INTEGRATION,
    requiresMatchingSavedOrg: true,
    isParentPageActive: () => !!parseObjectPermissionSetupPage(location.href),
    isFrameRelevant: () => window.top === window,
    retryInject(doc) {
      objectRefreshers.get(doc)?.();
    },
    mount(doc, ctx) {
      const href = doc.location.href;
      const page = parseObjectPermissionSetupPage(href);
      if (!page) return () => {
      };
      const label = sfInjectT(ctx.lang, "sfInject.objectPermissionAnalysis.button");
      const actions = /* @__PURE__ */ new Map();
      let objectAction;
      let active = true;
      let opening2 = false;
      let interactionTimer;
      function makeOpenAction(host, field) {
        const menu = !!field;
        const button2 = makeAction(doc, menu, label);
        const item = wrapAction(doc, button2, host, menu);
        item.dataset.sfocInject = OBJECT_PERMISSION_ANALYSIS_INTEGRATION;
        const open = async (event) => {
          event.preventDefault();
          if (!event.isTrusted || !active || opening2 || doc.location.href !== href) return;
          const fieldApiName = field?.();
          if (menu && !fieldApiName) return;
          opening2 = true;
          button2.setAttribute("aria-busy", "true");
          const dismissLoading = ctx.onLoading?.(label);
          const result = await sfInjectSend({
            type: OBJECT_PERMISSION_ANALYSIS_MESSAGE,
            pageHref: href,
            orgId: ctx.orgId,
            objectKey: page.objectKey,
            ...fieldApiName && { fieldApiName }
          });
          dismissLoading?.();
          opening2 = false;
          button2.removeAttribute("aria-busy");
          if (active && doc.location.href === href && !result?.ok) {
            const key2 = ERROR_KEYS2[result?.reason] || "openError";
            ctx.onError?.(sfInjectT(ctx.lang, `sfInject.objectPermissionAnalysis.${key2}`));
          }
        };
        button2.addEventListener("click", (event) => {
          event.stopPropagation();
          void open(event);
        });
        if (menu) button2.addEventListener("keydown", (event) => {
          if (event.key === " ") void open(event);
        });
        return { item, button: button2 };
      }
      function inject() {
        if (doc.location.href !== href) return;
        if (page.view === "object") {
          const { anchor, edit } = findObjectActionAnchor(doc);
          if (objectAction && anchor === objectAction.anchor && objectAction.item.isConnected) return;
          objectAction?.item.remove();
          if (!anchor) return;
          const { item, button: button2 } = makeOpenAction(anchor);
          if (edit) {
            const height = edit.getBoundingClientRect().height;
            if (height) button2.style.minHeight = `${height}px`;
            const fontSize = doc.defaultView.getComputedStyle(edit).fontSize;
            if (fontSize) button2.style.fontSize = fontSize;
            const floated = doc.defaultView.getComputedStyle(anchor).float === "right";
            if (floated) {
              button2.classList.add("sfoc-object-permissions-float");
              anchor.after(item);
            } else {
              anchor.before(item);
            }
          } else {
            button2.classList.add("sfoc-object-permissions-fallback");
            anchor.before(item);
          }
          objectAction = { anchor, edit, item };
          return;
        }
        const currentMenus = /* @__PURE__ */ new Map();
        for (const table of queryAllDeep(doc, 'table, [role="grid"], [role="table"]')) {
          const column = getFieldColumn(table);
          if (column < 0) continue;
          for (const [row, menu] of findFieldMenus(table, column)) currentMenus.set(row, { table, menu });
        }
        for (const [row, { item, menu, popup }] of actions) {
          if (item.isConnected && currentMenus.get(row)?.menu === menu) continue;
          item.remove();
          popup.classList.remove("sfoc-object-permissions-menu");
          actions.delete(row);
        }
        for (const [row, { table, menu }] of currentMenus) {
          if (actions.has(row)) continue;
          const { item } = makeOpenAction(menu, () => fieldNameInRow(row, getFieldColumn(table)));
          const edit = findMenuEdit(menu);
          if (edit) edit.after(item);
          else menu.append(item);
          const popup = closestInPage(menu, ".slds-dropdown, .uiMenuList") || menu;
          popup.classList.add("sfoc-object-permissions-menu");
          actions.set(row, { item, menu, popup });
        }
      }
      function afterInteraction(event) {
        if (!event.composedPath().some((node) => node.matches?.(ROW_SELECTOR))) return;
        clearTimeout(interactionTimer);
        interactionTimer = setTimeout(inject, 50);
      }
      function onKeydown(event) {
        if (event.key === "Enter" || event.key === " " || event.key === "ArrowDown") afterInteraction(event);
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        const target = event.composedPath().find((node) => node.matches?.(ACTION_SELECTOR));
        const row = target && closestInPage(target, ROW_SELECTOR);
        const action = actions.get(row);
        if (!action) return;
        const { item, menu } = action;
        const options = queryAllDeep(menu, 'a, button, [role="menuitem"]').filter((node) => node.getClientRects().length && !node.disabled && node.getAttribute("aria-disabled") !== "true");
        const index = options.indexOf(target);
        const next = options[index + (event.key === "ArrowUp" ? -1 : 1)];
        if (index < 0 || !next || !item.contains(target) && !item.contains(next)) return;
        event.preventDefault();
        event.stopPropagation();
        next.focus();
      }
      const stop = mountDebouncedDomObserver(doc, inject, { debounceMs: 120 });
      if (page.view === "field") {
        doc.addEventListener("click", afterInteraction, true);
        doc.addEventListener("keydown", onKeydown, true);
      } else {
        objectRefreshers.set(doc, () => {
          if (!objectAction?.edit?.isConnected || !objectAction.item.isConnected) inject();
        });
      }
      return () => {
        active = false;
        stop();
        objectRefreshers.delete(doc);
        clearTimeout(interactionTimer);
        doc.removeEventListener("click", afterInteraction, true);
        doc.removeEventListener("keydown", onKeydown, true);
        objectAction?.item.remove();
        for (const { item, popup } of actions.values()) {
          item.remove();
          popup.classList.remove("sfoc-object-permissions-menu");
        }
        actions.clear();
      };
    }
  };

  // sfInject/content/setupPaletteCatalog.js
  var SETUP_PALETTE_PAGES = Object.freeze([{ "label": "Account Engagement > Analytics > B2B Marketing Analytics > Getting Started", "path": "/lightning/setup/B2BMAGettingStartedSetup/home" }, { "label": "Account Engagement > Analytics > B2B Marketing Analytics > Optional Features", "path": "/lightning/setup/B2BMAOptionalFeaturesSetup/home" }, { "label": "Account Engagement > Analytics > Object Sync", "path": "/lightning/setup/ObjectSyncForPardot/home" }, { "label": "Account Engagement > Business Unit Setup", "path": "/lightning/setup/PardotAccountSetup/home" }, { "label": "Account Engagement > Content Setup", "path": "/lightning/setup/MarketingEmailSetup/home" }, { "label": "Account Engagement > Copy to CMS", "path": "/lightning/setup/PardotContentConvergenceSetup/home" }, { "label": "Account Engagement > Engagement History", "path": "/lightning/setup/EngagementHistorySetup/home" }, { "label": "Account Engagement > Marketing App Extensions", "path": "/lightning/setup/MarketingAppExtension/home" }, { "label": "Account Engagement > Marketing Setup Home", "path": "/lightning/setup/PardotSetup/home" }, { "label": "Account Engagement > Setup Assistant", "path": "/lightning/setup/PardotSetupAssistant/home" }, { "label": "AgentExchange Offers", "path": "/lightning/setup/IsvTmOffersMarketplace/home" }, { "label": "Agentforce Coworker > Get Started with Agentforce Coworker", "path": "/lightning/setup/SentOs/home" }, { "label": "Agentforce for Sales > Agentforce Account Management", "path": "/lightning/setup/AgentforceAccountManagementGo/home" }, { "label": "Agentforce for Sales > Agentforce Pipeline Management", "path": "/lightning/setup/AgentforcePipelineManagementGo/home" }, { "label": "Agentforce for Sales > Agentforce Sales Coach", "path": "/lightning/setup/AgentforceSalesCoach/home" }, { "label": "Agentforce for Sales > Engagement", "path": "/lightning/setup/EinsteinSdr/home" }, { "label": "Apps > AgentExchange > Marketplace", "path": "/lightning/setup/AppExchangeMarketplace/home" }, { "label": "Apps > App Manager", "path": "/lightning/setup/NavigationMenus/home" }, { "label": "Apps > Builder Central (Beta)", "path": "/lightning/setup/BuilderCentralSetup/home" }, { "label": "Apps > Connected Apps > Connected Apps OAuth Usage", "path": "/lightning/setup/ConnectedAppsUsage/home" }, { "label": "Apps > Connected Apps > Manage Connected Apps", "path": "/lightning/setup/ConnectedApplication/home" }, { "label": "Apps > External Client Apps > External Client App Manager", "path": "/lightning/setup/ManageExternalClientApplication/home" }, { "label": "Apps > External Client Apps > OAuth Usage", "path": "/lightning/setup/ExternalClientApplicationOauthUsage/home" }, { "label": "Apps > External Client Apps > Settings", "path": "/lightning/setup/ExternalClientApplicationSettings/home" }, { "label": "Apps > Lightning Bolt > Flow Category", "path": "/lightning/setup/FlowCategory/home" }, { "label": "Apps > Lightning Bolt > Lightning Bolt Solutions", "path": "/lightning/setup/LightningBolt/home" }, { "label": "Apps > Lightning Out 2.0 Apps > Lightning Out 2.0 App Manager", "path": "/lightning/setup/LightningOut/home" }, { "label": "Apps > Mobile Apps > Mobile Publisher", "path": "/lightning/setup/mySalesforce/home" }, { "label": "Apps > Mobile Apps > Mobile Security", "path": "/lightning/setup/MobileSecurity/home" }, { "label": "Apps > Mobile Apps > Salesforce > Mobile Builder for Salesforce Mobile App Plus", "path": "/lightning/setup/MobileBuilderSapp/home" }, { "label": "Apps > Mobile Apps > Salesforce > Mobile Builder for the Seller-Focused Experience", "path": "/lightning/setup/SalesCloudMab/home" }, { "label": "Apps > Mobile Apps > Salesforce > Salesforce Branding", "path": "/lightning/setup/Salesforce1Branding/home" }, { "label": "Apps > Mobile Apps > Salesforce > Salesforce Navigation", "path": "/lightning/setup/ProjectOneAppMenu/home" }, { "label": "Apps > Mobile Apps > Salesforce > Salesforce Notifications", "path": "/lightning/setup/NotificationsSettings/home" }, { "label": "Apps > Mobile Apps > Salesforce > Salesforce Offline", "path": "/lightning/setup/MobileOfflineStorageAdmin/home" }, { "label": "Apps > Mobile Apps > Salesforce > Salesforce Settings", "path": "/lightning/setup/Salesforce1Settings/home" }, { "label": "Apps > Packaging > Installed Packages", "path": "/lightning/setup/ImportedPackage/home" }, { "label": "Apps > Packaging > Package Manager", "path": "/lightning/setup/Package/home" }, { "label": "Apps > Packaging > Package Usage", "path": "/lightning/setup/PackageUsageSummary/home" }, { "label": "Apps > React Development with Salesforce Multi-Framework", "path": "/lightning/setup/AgentforceVibesInReact/home" }, { "label": "Apps > Templated Apps > App Hub", "path": "/lightning/setup/AppHub/home" }, { "label": "Apps > Templated Apps > Templates", "path": "/lightning/setup/TemplateStudio/home" }, { "label": "Commerce Setup Assistant", "path": "/lightning/setup/CommerceSetupAssistant/home" }, { "label": "Company Settings > Business Hours", "path": "/lightning/setup/BusinessHours/home" }, { "label": "Company Settings > Calendar Settings > Public Calendars and Resources", "path": "/lightning/setup/Calendars/home" }, { "label": "Company Settings > Company Information", "path": "/lightning/setup/CompanyProfileInfo/home" }, { "label": "Company Settings > Data Protection and Privacy", "path": "/lightning/setup/ConsentManagement/home" }, { "label": "Company Settings > Fiscal Year", "path": "/lightning/setup/ForecastFiscalYear/home" }, { "label": "Company Settings > Holidays", "path": "/lightning/setup/Holiday/home" }, { "label": "Company Settings > Language Settings", "path": "/lightning/setup/LanguageSettings/home" }, { "label": "Company Settings > Manage Currencies", "path": "/lightning/setup/CompanyCurrency/home" }, { "label": "Company Settings > Maps and Location Settings", "path": "/lightning/setup/MapsAndLocationServicesSettings/home" }, { "label": "Company Settings > My Domain", "path": "/lightning/setup/OrgDomain/home" }, { "label": "Custom Code > Apex Classes", "path": "/lightning/setup/ApexClasses/home" }, { "label": "Custom Code > Apex Settings", "path": "/lightning/setup/ApexSettings/home" }, { "label": "Custom Code > Apex Triggers", "path": "/lightning/setup/ApexTriggers/home" }, { "label": "Custom Code > Application Test Execution", "path": "/lightning/setup/ApexTestQueue/home" }, { "label": "Custom Code > Application Test History", "path": "/lightning/setup/ApexTestHistory/home" }, { "label": "Custom Code > Canvas App Previewer", "path": "/lightning/setup/CanvasPreviewerUi/home" }, { "label": "Custom Code > Custom Metadata Types", "path": "/lightning/setup/CustomMetadata/home" }, { "label": "Custom Code > Custom Permissions", "path": "/lightning/setup/CustomPermissions/home" }, { "label": "Custom Code > Custom Settings", "path": "/lightning/setup/CustomSettings/home" }, { "label": "Custom Code > DataWeave Resources", "path": "/lightning/setup/DataWeaveResources/home" }, { "label": "Custom Code > Email Services", "path": "/lightning/setup/EmailToApexFunction/home" }, { "label": "Custom Code > Lightning Components > Debug Mode", "path": "/lightning/setup/UserDebugModeSetup/home" }, { "label": "Custom Code > Lightning Components > Lightning Components", "path": "/lightning/setup/LightningComponentBundles/home" }, { "label": "Custom Code > Lightning Components > Live Preview", "path": "/lightning/setup/LightningPreview/home" }, { "label": "Custom Code > Lightning Types", "path": "/lightning/setup/LightningTypes/home" }, { "label": "Custom Code > Platform Cache", "path": "/lightning/setup/PlatformCache/home" }, { "label": "Custom Code > Remote Access", "path": "/lightning/setup/RemoteAccess/home" }, { "label": "Custom Code > Static Resources", "path": "/lightning/setup/StaticResources/home" }, { "label": "Custom Code > Tools", "path": "/lightning/setup/ClientDevTools/home" }, { "label": "Custom Code > Visualforce Components", "path": "/lightning/setup/ApexComponents/home" }, { "label": "Custom Code > Visualforce Pages", "path": "/lightning/setup/ApexPages/home" }, { "label": "Data > Big Objects", "path": "/lightning/setup/BigObjects/home" }, { "label": "Data > Conversation Transcript Export", "path": "/lightning/setup/CssDataExport/home" }, { "label": "Data > Data Export", "path": "/lightning/setup/DataManagementExport/home" }, { "label": "Data > Data Integration Metrics", "path": "/lightning/setup/XCleanVitalsUi/home" }, { "label": "Data > Data Integration Rules", "path": "/lightning/setup/CleanRules/home" }, { "label": "Data > Duplicate Management > Duplicate Error Logs", "path": "/lightning/setup/DuplicateErrorLog/home" }, { "label": "Data > Duplicate Management > Duplicate Rules", "path": "/lightning/setup/DuplicateRules/home" }, { "label": "Data > Duplicate Management > Matching Rules", "path": "/lightning/setup/MatchingRules/home" }, { "label": "Data > Export Articles for Translation", "path": "/lightning/setup/ArticleExportForTranslation/home" }, { "label": "Data > Import Article Translations", "path": "/lightning/setup/ArticleImportTranslation/home" }, { "label": "Data > Import Articles", "path": "/lightning/setup/ArticleImport/home" }, { "label": "Data > Mass Delete Records", "path": "/lightning/setup/DataManagementDelete/home" }, { "label": "Data > Mass Reassign Account Teams", "path": "/lightning/setup/DataManagementMassAcctTeamReassign/home" }, { "label": "Data > Mass Reassign Opportunity Teams", "path": "/lightning/setup/DataManagementMassOppTeamReassign/home" }, { "label": "Data > Mass Transfer Approval Requests", "path": "/lightning/setup/DataManagementManageApprovals/home" }, { "label": "Data > Mass Transfer Records", "path": "/lightning/setup/DataManagementTransfer/home" }, { "label": "Data > Mass Update Addresses", "path": "/lightning/setup/DataManagementMassUpdateAddresses/home" }, { "label": "Data > Picklist Settings", "path": "/lightning/setup/PicklistSettings/home" }, { "label": "Data > Schema Settings", "path": "/lightning/setup/SchemaSettings/home" }, { "label": "Data > State and Country/Territory Picklists", "path": "/lightning/setup/AddressCleanerOverview/home" }, { "label": "Data > Storage Usage", "path": "/lightning/setup/CompanyResourceDisk/home" }, { "label": "Data Classification > Data Classification Download", "path": "/lightning/setup/DataClassificationDownload/home" }, { "label": "Data Classification > Data Classification Settings", "path": "/lightning/setup/DataClassificationSettings/home" }, { "label": "Data Classification > Data Classification Upload", "path": "/lightning/setup/DataClassificationUpload/home" }, { "label": "Data Cloud > Data Cloud Setup Home", "path": "/lightning/setup/CDPSetupHome/home" }, { "label": "Data Mask > Create with Einstein", "path": "/lightning/setup/DataMaskGptSetup/home" }, { "label": "Development > Agentforce Vibes Extension", "path": "/lightning/setup/EinsteinForDevelopers/home" }, { "label": "Development > Agentforce Vibes IDE", "path": "/lightning/setup/CodeBuilderSetup/home" }, { "label": "Development > Dev Hub", "path": "/lightning/setup/DevHub/home" }, { "label": "Development > DevOps Center", "path": "/lightning/setup/DevOpsCenterSetup/home" }, { "label": "Development > Scratch Orgs", "path": "/lightning/setup/ShapeGrantAccess/home" }, { "label": "Development > Web Console (Beta)", "path": "/lightning/setup/PlatformWebIdeSetup/home" }, { "label": "Einstein > Agentforce Data Library", "path": "/lightning/setup/EinsteinDataLibrary/home" }, { "label": "Einstein > Agentforce Gateway > Policies", "path": "/lightning/setup/AgentforceProtectionPolicies/home" }, { "label": "Einstein > Agentforce Registry > Registered APIs", "path": "/lightning/setup/ApiRegistry/home" }, { "label": "Einstein > Agentforce Registry > Registered MCP Servers", "path": "/lightning/setup/AgentforceRegistry/home" }, { "label": "Einstein > Einstein Account Engagement > Einstein Attribution", "path": "/lightning/setup/EinsteinAttribution/home" }, { "label": "Einstein > Einstein Account Engagement > Einstein Behavior Scoring", "path": "/lightning/setup/BehaviorScore/home" }, { "label": "Einstein > Einstein Account Engagement > Einstein Campaign Insights", "path": "/lightning/setup/CampaignInsights/home" }, { "label": "Einstein > Einstein Account Engagement > Einstein Engagement Frequency", "path": "/lightning/setup/PardotEngagementFrequency/home" }, { "label": "Einstein > Einstein Account Engagement > Einstein Key Accounts Identification", "path": "/lightning/setup/EKAI/home" }, { "label": "Einstein > Einstein Account Engagement > Einstein Lead Scoring", "path": "/lightning/setup/PardotEinsteinLeadIQ/home" }, { "label": "Einstein > Einstein Account Engagement > Send Time Optimization", "path": "/lightning/setup/SendTimeOptimization/home" }, { "label": "Einstein > Einstein for Marketing > Einstein Engagement Frequency", "path": "/lightning/setup/UmaEef/home" }, { "label": "Einstein > Einstein for Marketing > Einstein Engagement Scoring", "path": "/lightning/setup/UmaEes/home" }, { "label": "Einstein > Einstein for Marketing > Einstein Send Time Optimization (STO)", "path": "/lightning/setup/UmaSto/home" }, { "label": "Einstein > Einstein Generative AI > Einstein Autofill Setup", "path": "/lightning/setup/AIAutofillSettings/home" }, { "label": "Einstein > Einstein Generative AI > Einstein Setup", "path": "/lightning/setup/EinsteinGPTSetup/home" }, { "label": "Einstein > Einstein Generative AI > Flow Creation with Einstein", "path": "/lightning/setup/EinsteinForFlow/home" }, { "label": "Einstein > Einstein Generative AI > Setup with Agentforce", "path": "/lightning/setup/AgentforceSetup/home" }, { "label": "Einstein > Einstein Platform > Einstein Bots", "path": "/lightning/setup/EinsteinBots/home" }, { "label": "Einstein > Einstein Platform > Einstein Recommendation Builder", "path": "/lightning/setup/EinsteinRecommendation/home" }, { "label": "Einstein > Einstein Platform > Einstein.ai", "path": "/lightning/setup/EinsteinKeyManagement/home" }, { "label": "Einstein > Einstein Sales > Assisted Setup", "path": "/lightning/setup/SalesInsightsSetupAssistant/home" }, { "label": "Einstein > Einstein Sales > Einstein Activity Capture > Settings", "path": "/lightning/setup/ActivitySyncEngineSettingsMain/home" }, { "label": "Einstein > Einstein Sales > Einstein Conversation Insights > Delete Video Calls", "path": "/lightning/setup/VideoCallDelete/home" }, { "label": "Einstein > Einstein Sales > Einstein Conversation Insights > General Settings", "path": "/lightning/setup/CallCoachingSettings/home" }, { "label": "Einstein > Einstein Sales > Einstein for Sales", "path": "/lightning/setup/GPTEmailGeneration/home" }, { "label": "Einstein > Einstein Sales > Einstein Forecasting", "path": "/lightning/setup/ForecastingPrediction/home" }, { "label": "Einstein > Einstein Sales > Einstein Lead Scoring", "path": "/lightning/setup/LeadIQ/home" }, { "label": "Einstein > Einstein Sales > Einstein Opportunity Scoring", "path": "/lightning/setup/OpportunityIQSetupHome/home" }, { "label": "Einstein > Einstein Search > Promoted Search Terms", "path": "/lightning/setup/SearchPromotionRulesManagementPage/home" }, { "label": "Einstein > Einstein Search > Search Layouts", "path": "/lightning/setup/EinsteinSearchLayouts/home" }, { "label": "Einstein > Einstein Search > Search Manager > Analytics", "path": "/lightning/setup/SearchAnalytics/home" }, { "label": "Einstein > Einstein Search > Search Manager > Query Configurations", "path": "/lightning/setup/SearchConfiguration/home" }, { "label": "Einstein > Einstein Search > Search Manager > Search Setup", "path": "/lightning/setup/SearchIndex/home" }, { "label": "Einstein > Einstein Search > Settings", "path": "/lightning/setup/EinsteinSearchSettings/home" }, { "label": "Einstein > Einstein Search > Synonyms", "path": "/lightning/setup/ManageSynonyms/home" }, { "label": "Einstein > Industries Cloud Einstein > AI Accelerator", "path": "/lightning/setup/AIAccelerator/home" }, { "label": "Einstein > Industries Cloud Einstein > Einstein Relationship Insights", "path": "/lightning/setup/EinsteinSmartTags/home" }, { "label": "Einstein > Industries Cloud Einstein > Einstein Visit Recommendations", "path": "/lightning/setup/EinsteinVisits/home" }, { "label": "Einstein > Industries Cloud Einstein > Industries AI Setup", "path": "/lightning/setup/GenerativeAISetup/home" }, { "label": "Einstein > Industries Cloud Einstein > Scoring Framework", "path": "/lightning/setup/ScoringFramework/home" }, { "label": "Einstein > Opt Out of Customer Data Access", "path": "/lightning/setup/EinsteinOptOut/home" }, { "label": "Email > Apex Exception Email", "path": "/lightning/setup/ApexExceptionEmail/home" }, { "label": "Email > Authorized Email Domains", "path": "/lightning/setup/AuthorizedEmailDomains/home" }, { "label": "Email > Classic Email Templates", "path": "/lightning/setup/CommunicationTemplatesEmail/home" }, { "label": "Email > Classic Letterheads", "path": "/lightning/setup/CommunicationTemplatesLetterheads/home" }, { "label": "Email > Compliance BCC Email", "path": "/lightning/setup/SecurityComplianceBcc/home" }, { "label": "Email > Delete Attachments Sent as Links", "path": "/lightning/setup/EmailAttachmentManagement/home" }, { "label": "Email > Deliverability", "path": "/lightning/setup/OrgEmailSettings/home" }, { "label": "Email > DKIM Keys", "path": "/lightning/setup/EmailDKIMList/home" }, { "label": "Email > Email Address Internationalization", "path": "/lightning/setup/InternationalEmailAddresses/home" }, { "label": "Email > Email Attachments", "path": "/lightning/setup/EmailAttachmentSettings/home" }, { "label": "Email > Email Delivery Settings > Email Domain Filters", "path": "/lightning/setup/EmailDomainFilter/home" }, { "label": "Email > Email Delivery Settings > Email Relays", "path": "/lightning/setup/EmailRelay/home" }, { "label": "Email > Email Footers", "path": "/lightning/setup/EmailDisclaimers/home" }, { "label": "Email > Email to Salesforce", "path": "/lightning/setup/EmailToSalesforce/home" }, { "label": "Email > Enhanced Email", "path": "/lightning/setup/EnhancedEmail/home" }, { "label": "Email > Filter Email Tracking", "path": "/lightning/setup/FilterEmailTracking/home" }, { "label": "Email > Gmail Integration and Sync", "path": "/lightning/setup/LightningForGmailAndSyncSettings/home" }, { "label": "Email > Lightning Email Templates", "path": "/lightning/setup/LightningEmailTemplateSetup/home" }, { "label": "Email > Mail Merge Templates", "path": "/lightning/setup/CommunicationTemplatesWord/home" }, { "label": "Email > Organization-Wide Addresses", "path": "/lightning/setup/OrgWideEmailAddresses/home" }, { "label": "Email > Outlook Integration and Sync", "path": "/lightning/setup/LightningForOutlookAndSyncSettings/home" }, { "label": "Email > Send through External Email Services", "path": "/lightning/setup/EmailTransportServiceSetupPage/home" }, { "label": "Email > Test Deliverability", "path": "/lightning/setup/TestEmailDeliverability/home" }, { "label": "Enablement > Enablement Settings", "path": "/lightning/setup/EnablementPrograms/home" }, { "label": "Enablement > Partner Enablement Settings", "path": "/lightning/setup/ExternalEnablementPrograms/home" }, { "label": "Enablement Sites (myTrailhead) > Content Permissions Assistant", "path": "/lightning/setup/ContentPermissions/home" }, { "label": "Environments > Change Sets > Inbound Change Sets", "path": "/lightning/setup/InboundChangeSet/home" }, { "label": "Environments > Change Sets > Outbound Change Sets", "path": "/lightning/setup/OutboundChangeSet/home" }, { "label": "Environments > Deploy > Deployment Settings", "path": "/lightning/setup/DeploymentSettings/home" }, { "label": "Environments > Deploy > Deployment Status", "path": "/lightning/setup/DeployStatus/home" }, { "label": "Environments > Jobs > Apex Flex Queue", "path": "/lightning/setup/ApexFlexQueue/home" }, { "label": "Environments > Jobs > Apex Jobs", "path": "/lightning/setup/AsyncApexJobs/home" }, { "label": "Environments > Jobs > Background Jobs", "path": "/lightning/setup/ParallelJobsStatus/home" }, { "label": "Environments > Jobs > Bulk Data Load Jobs", "path": "/lightning/setup/AsyncApiJobStatus/home" }, { "label": "Environments > Jobs > Scheduled Jobs", "path": "/lightning/setup/ScheduledJobs/home" }, { "label": "Environments > Logs > Debug Logs", "path": "/lightning/setup/ApexDebugLogs/home" }, { "label": "Environments > Logs > Email Log Files", "path": "/lightning/setup/EmailLogFiles/home" }, { "label": "Environments > Monitoring > API Usage Notifications", "path": "/lightning/setup/MonitoringRateLimitingNotification/home" }, { "label": "Environments > Monitoring > Article Imports and Exports", "path": "/lightning/setup/DataManagementImportArticlesMonitoring/home" }, { "label": "Environments > Monitoring > Case Escalations", "path": "/lightning/setup/DataManagementManageCaseEscalation/home" }, { "label": "Environments > Monitoring > Email Snapshots", "path": "/lightning/setup/EmailCapture/home" }, { "label": "Environments > Monitoring > Entitlement Processes", "path": "/lightning/setup/DataManagementManageSlaProcess/home" }, { "label": "Environments > Monitoring > Outbound Messages", "path": "/lightning/setup/WorkflowOmStatus/home" }, { "label": "Environments > Monitoring > Time-Based Automations", "path": "/lightning/setup/DataManagementManageWorkflowQueue/home" }, { "label": "Environments > Sandboxes", "path": "/lightning/setup/DataManagementCreateTestInstance/home" }, { "label": "Environments > System Overview", "path": "/lightning/setup/SystemOverview/home" }, { "label": "Events > Event Manager", "path": "/lightning/setup/EventManager/home" }, { "label": "Events > Event Relays", "path": "/lightning/setup/EventRelay/home" }, { "label": "Events > Event Studio", "path": "/lightning/setup/EventHome/home" }, { "label": "Feature Settings > Account Relationship Data Sharing Rule > Account Relationship Data Sharing Rule Settings", "path": "/lightning/setup/ARSSettings/home" }, { "label": "Feature Settings > Action Plan Template Settings", "path": "/lightning/setup/APTSetupPage/home" }, { "label": "Feature Settings > Actionable Event Orchestration > Actionable Event Orchestration Settings", "path": "/lightning/setup/EventOrchestrationSettings/home" }, { "label": "Feature Settings > Actionable Relationship Center", "path": "/lightning/setup/ActionableRelationshipCenter/home" }, { "label": "Feature Settings > Analytics > Analytics > Allowlist", "path": "/lightning/setup/CSPFrameAncestors/home" }, { "label": "Feature Settings > Analytics > Analytics > Data Prep Settings", "path": "/lightning/setup/InsightsRecipeConfigurationSettings/home" }, { "label": "Feature Settings > Analytics > Analytics > Getting Started", "path": "/lightning/setup/InsightsSetupGettingStarted/home" }, { "label": "Feature Settings > Analytics > Analytics > Settings", "path": "/lightning/setup/InsightsSetupSettings/home" }, { "label": "Feature Settings > Analytics > Analytics > Sharing Inheritance Coverage Assessment", "path": "/lightning/setup/InsightsSetupSharingInheritanceCoverage/home" }, { "label": "Feature Settings > Analytics > Apps > App Install History", "path": "/lightning/setup/InsightsSetupAppHistoryControlPanel/home" }, { "label": "Feature Settings > Analytics > Apps > Auto-Installed Apps", "path": "/lightning/setup/InsightsSetupAutoInstalledApps/home" }, { "label": "Feature Settings > Analytics > Data Pipeline > Getting Started", "path": "/lightning/setup/SonicGettingStarted/home" }, { "label": "Feature Settings > Analytics > Einstein Discovery > Usage", "path": "/lightning/setup/EinsteinDiscoveryUsage/home" }, { "label": "Feature Settings > Analytics > Reports & Dashboards > Access Policies", "path": "/lightning/setup/SessionLevelPolicyUI/home" }, { "label": "Feature Settings > Analytics > Reports & Dashboards > Historical Trending", "path": "/lightning/setup/HistoricalTrendingUI/home" }, { "label": "Feature Settings > Analytics > Reports & Dashboards > Report Types", "path": "/lightning/setup/CustomReportTypeLightning/home" }, { "label": "Feature Settings > Analytics > Reports & Dashboards > Reporting Snapshots", "path": "/lightning/setup/AnalyticSnapshots/home" }, { "label": "Feature Settings > Analytics > Reports & Dashboards > Reports and Dashboards Settings", "path": "/lightning/setup/ReportUI/home" }, { "label": "Feature Settings > Analytics > Tableau > Tableau Embedding", "path": "/lightning/setup/TableauEmbeddingSettings/home" }, { "label": "Feature Settings > Analytics > Tableau > Tableau UAF Claims Definition", "path": "/lightning/setup/TableauUafClaimDefnSettings/home" }, { "label": "Feature Settings > Appraisal Management Settings", "path": "/lightning/setup/AppraisalManagementSettings/home" }, { "label": "Feature Settings > Approval Settings", "path": "/lightning/setup/ApprovalSetup/home" }, { "label": "Feature Settings > Automotive > Automotive Generative AI", "path": "/lightning/setup/AutomotiveGenerativeAISettings/home" }, { "label": "Feature Settings > Automotive > Automotive Settings", "path": "/lightning/setup/AutomotiveFoundationSettings/home" }, { "label": "Feature Settings > Benefit Actions", "path": "/lightning/setup/BenefitActionMapping/home" }, { "label": "Feature Settings > Billing > Billing Settings", "path": "/lightning/setup/BillingSettings/home" }, { "label": "Feature Settings > Business Rules Engine > Business Rules Engine Settings", "path": "/lightning/setup/BREDecisionTableAccess/home" }, { "label": "Feature Settings > Business Rules Engine > Object and Field Aliases", "path": "/lightning/setup/ExpressionSetObjectAlias/home" }, { "label": "Feature Settings > Channel Partner Inventory Tracking > Channel Partner Inventory Tracking Settings", "path": "/lightning/setup/ChannelInventory/home" }, { "label": "Feature Settings > Chatter > Chatter Settings", "path": "/lightning/setup/CollaborationSettings/home" }, { "label": "Feature Settings > Chatter > Email Settings", "path": "/lightning/setup/ChatterEmailSettings/home" }, { "label": "Feature Settings > Chatter > Feed Item > Feed Item Actions", "path": "/lightning/setup/FeedItemActions/home" }, { "label": "Feature Settings > Chatter > Feed Item > Feed Item Layouts", "path": "/lightning/setup/FeedItemLayouts/home" }, { "label": "Feature Settings > Chatter > Feed Tracking", "path": "/lightning/setup/FeedTracking/home" }, { "label": "Feature Settings > Chatter > Groups > Group Layouts", "path": "/lightning/setup/CollaborationGroupLayouts/home" }, { "label": "Feature Settings > Chatter > Groups > Group Member Triggers", "path": "/lightning/setup/CollaborationGroupMemberTriggers/home" }, { "label": "Feature Settings > Chatter > Groups > Group Record Triggers", "path": "/lightning/setup/CollaborationGroupRecordTriggers/home" }, { "label": "Feature Settings > Chatter > Groups > Group Triggers", "path": "/lightning/setup/CollaborationGroupTriggers/home" }, { "label": "Feature Settings > Chatter > Groups > Record Types", "path": "/lightning/setup/CollaborationGroupRecordTypes/home" }, { "label": "Feature Settings > Chatter > Influence", "path": "/lightning/setup/InfluenceSettings/home" }, { "label": "Feature Settings > Chatter > Triggers > FeedComment Triggers", "path": "/lightning/setup/FeedCommentTriggers/home" }, { "label": "Feature Settings > Chatter > Triggers > FeedItem Triggers", "path": "/lightning/setup/FeedItemTriggers/home" }, { "label": "Feature Settings > Clause Management > Clause Category Configuration", "path": "/lightning/setup/ClauseCatgConfiguration/home" }, { "label": "Feature Settings > CMDB and Service Graph > Asset Discovery", "path": "/lightning/setup/AssetDiscovery/home" }, { "label": "Feature Settings > CMDB and Service Graph > Configuration Management Database (CMDB)", "path": "/lightning/setup/ConfigurationMgmtDatabase/home" }, { "label": "Feature Settings > CMDB and Service Graph > Provisioning Settings", "path": "/lightning/setup/CMDBProvisionalSettings/home" }, { "label": "Feature Settings > Collections > Collections and Recovery Settings", "path": "/lightning/setup/CollectionPlanSettings/home" }, { "label": "Feature Settings > Collections > Guided Setup > Collections", "path": "/lightning/setup/CollectionsSetup/home" }, { "label": "Feature Settings > Commerce > Commerce Agentforce Settings", "path": "/lightning/setup/CommerceAgentSettings/home" }, { "label": "Feature Settings > Commerce > Settings", "path": "/lightning/setup/CommerceStoreEnable/home" }, { "label": "Feature Settings > Commerce > Store Configurations", "path": "/lightning/setup/CommerceStoreConfiguration/home" }, { "label": "Feature Settings > Commerce > Stores", "path": "/lightning/setup/CommerceStore/home" }, { "label": "Feature Settings > Communications Cloud > Services Setup", "path": "/lightning/setup/CommsServiceConsoleSettings/home" }, { "label": "Feature Settings > Connect to B2C Commerce > B2C Commerce Connections", "path": "/lightning/setup/ManageC2CSelfProvisioningConnections/home" }, { "label": "Feature Settings > Connected Services > Connected Asset Services", "path": "/lightning/setup/ConnectedAssetServices/home" }, { "label": "Feature Settings > Connected Services > Telemetry Definition and Action Management", "path": "/lightning/setup/TelemetryDefinitionAndActionManagement/home" }, { "label": "Feature Settings > Consumer Goods Cloud > Retail Execution Settings", "path": "/lightning/setup/RetailExecutionSettings/home" }, { "label": "Feature Settings > Context Service > Context Definitions", "path": "/lightning/setup/ContextManagementSetupNode/home" }, { "label": "Feature Settings > Context Service > Context Service Settings", "path": "/lightning/setup/ContextManagementAccess/home" }, { "label": "Feature Settings > Contract Lifecycle Management > General Settings", "path": "/lightning/setup/ClmGeneralSettings/home" }, { "label": "Feature Settings > Criteria-Based Search and Filter Settings > Criteria-Based Search and Filter", "path": "/lightning/setup/CriteriaBasedSearchAndFilter/home" }, { "label": "Feature Settings > Cross-Object Field History > Cross-Object Field History Settings", "path": "/lightning/setup/CrossObjectFieldHistorySettings/home" }, { "label": "Feature Settings > Data.com > Licenses & Limits", "path": "/lightning/setup/ViewLicensesAndLimits/home" }, { "label": "Feature Settings > Data.com > Prospector Preferences", "path": "/lightning/setup/DataDotComPreferences/home" }, { "label": "Feature Settings > Data.com > Prospector Users", "path": "/lightning/setup/ProspectingUsers/home" }, { "label": "Feature Settings > Decision Explainer > Application Subtype Definition", "path": "/lightning/setup/ApplicationSubtypeDefinition/home" }, { "label": "Feature Settings > Decision Explainer > Business Process Type Definition", "path": "/lightning/setup/BusinessProcessTypeDef/home" }, { "label": "Feature Settings > Decision Explainer > Explainability Action Definition", "path": "/lightning/setup/ExplainabilityActionDef/home" }, { "label": "Feature Settings > Decision Explainer > Explainability Action Version", "path": "/lightning/setup/ExplainabilityActionVersion/home" }, { "label": "Feature Settings > Decision Explainer > Explainability Message Template", "path": "/lightning/setup/ExplainabilityMsgTemplate/home" }, { "label": "Feature Settings > Decision Explainer > Expression Set Message Token", "path": "/lightning/setup/ExpressionSetMessageToken/home" }, { "label": "Feature Settings > Decision Tables", "path": "/lightning/setup/DecisionTables/home" }, { "label": "Feature Settings > Dialer > Dialer Settings", "path": "/lightning/setup/TalkSettings/home" }, { "label": "Feature Settings > Digital Experiences > All Sites", "path": "/lightning/setup/SetupNetworks/home" }, { "label": "Feature Settings > Digital Experiences > Pages", "path": "/lightning/setup/CommunityFlexiPageList/home" }, { "label": "Feature Settings > Digital Experiences > Salesforce CMS", "path": "/lightning/setup/SalesforceCMSSettings/home" }, { "label": "Feature Settings > Digital Experiences > Settings", "path": "/lightning/setup/NetworkSettings/home" }, { "label": "Feature Settings > Digital Experiences > Templates", "path": "/lightning/setup/CommunityTemplateDefinitionList/home" }, { "label": "Feature Settings > Digital Experiences > Themes", "path": "/lightning/setup/CommunityThemeDefinitionList/home" }, { "label": "Feature Settings > Digital Verification > Digital Verification Settings", "path": "/lightning/setup/HCDigitalVerificationSetup/home" }, { "label": "Feature Settings > Disclosure and Compliance Hub > Disclosure and Compliance Hub Settings", "path": "/lightning/setup/GdfPrefs/home" }, { "label": "Feature Settings > Disclosure and Compliance Hub > Disclosure Definition", "path": "/lightning/setup/DisclosureDefinition/home" }, { "label": "Feature Settings > Disclosure and Compliance Hub > Disclosure Definition Version", "path": "/lightning/setup/DisclosureDefinitionVersion/home" }, { "label": "Feature Settings > Disclosure and Compliance Hub > Disclosure Report Builder Settings", "path": "/lightning/setup/NetZeroDCHConfigurationSetup/home" }, { "label": "Feature Settings > Disclosure and Compliance Hub > Disclosure Type", "path": "/lightning/setup/DisclosureType/home" }, { "label": "Feature Settings > Discovery Framework > Assessments > Assessment Settings", "path": "/lightning/setup/EmailAssessmentSettings/home" }, { "label": "Feature Settings > Discovery Framework > Assessments > Prefill Assessment Question Settings", "path": "/lightning/setup/PrefillQuestionsSettings/home" }, { "label": "Feature Settings > Discovery Framework > General Settings", "path": "/lightning/setup/KycSettings/home" }, { "label": "Feature Settings > Document Checklist > Document Category", "path": "/lightning/setup/DocumentCategory/home" }, { "label": "Feature Settings > Document Checklist > Document Category Document Type", "path": "/lightning/setup/DocumentCategoryDocumentType/home" }, { "label": "Feature Settings > Document Checklist > Document Checklist Settings", "path": "/lightning/setup/DocumentChecklistSettings/home" }, { "label": "Feature Settings > Document Generation > Custom Fonts Configuration", "path": "/lightning/setup/CustomFontsSetup/home" }, { "label": "Feature Settings > Document Generation > Document Generation Settings", "path": "/lightning/setup/DocumentGenerationSetting/home" }, { "label": "Feature Settings > Document Generation > Electronic Signature Configuration", "path": "/lightning/setup/ESignatureConfig/home" }, { "label": "Feature Settings > Document Generation > Electronic Signature Envelope Config", "path": "/lightning/setup/ESignatureEnvelopeConfig/home" }, { "label": "Feature Settings > Document Generation > General Settings", "path": "/lightning/setup/GeneralSettings/home" }, { "label": "Feature Settings > Dynamic Revenue Orchestrator > Dynamic Common Orchestrator Advanced Settings", "path": "/lightning/setup/DynamicCommonOrchestratorSetupNode/home" }, { "label": "Feature Settings > Dynamic Revenue Orchestrator > Dynamic Revenue Orchestrator Settings", "path": "/lightning/setup/DynamicFulfillmentOrchestratorSetupNode/home" }, { "label": "Feature Settings > Education Cloud > Set Up Education Cloud", "path": "/lightning/setup/EducationCloudSettings/home" }, { "label": "Feature Settings > Field History Tracking", "path": "/lightning/setup/FieldHistoryTracking/home" }, { "label": "Feature Settings > Financial Services > Agentforce for Financial Services > Collections and Recovery Employee Assistance", "path": "/lightning/setup/CollectionAgentSettingsWrapper/home" }, { "label": "Feature Settings > Financial Services > Agentic Advisor", "path": "/lightning/setup/WealthAppSetup/home" }, { "label": "Feature Settings > Financial Services > Financial Account Settings", "path": "/lightning/setup/FscServiceExcellenceSettings/home" }, { "label": "Feature Settings > Financial Services > Financial Services Data Model Preference", "path": "/lightning/setup/FinancialServicesDatamodelPreference/home" }, { "label": "Feature Settings > Financial Services > General Settings", "path": "/lightning/setup/FscWealthSettings/home" }, { "label": "Feature Settings > Financial Services > Guided Setup > Action Plans", "path": "/lightning/setup/IndustriesActionPlanSetup/home" }, { "label": "Feature Settings > Financial Services > Guided Setup > Actionable Relationship Center", "path": "/lightning/setup/ActionableRelationshipCenterSetup/home" }, { "label": "Feature Settings > Financial Services > Guided Setup > Branch Management", "path": "/lightning/setup/BranchManagementSetup/home" }, { "label": "Feature Settings > Financial Services > Guided Setup > Complaint Management", "path": "/lightning/setup/FscComplaintAnalytics/home" }, { "label": "Feature Settings > Financial Services > Guided Setup > Compliant Data Sharing", "path": "/lightning/setup/CompliantDataSharingSetup/home" }, { "label": "Feature Settings > Financial Services > Guided Setup > Contextual Alerts", "path": "/lightning/setup/ContextualAlertSetup/home" }, { "label": "Feature Settings > Financial Services > Guided Setup > Data Consumption Framework", "path": "/lightning/setup/DcfSetup/home" }, { "label": "Feature Settings > Financial Services > Guided Setup > Document Checklist Items", "path": "/lightning/setup/DocumentChecklistItemSetup/home" }, { "label": "Feature Settings > Financial Services > Guided Setup > Financial Account Management", "path": "/lightning/setup/ServiceExcellenceSetup/home" }, { "label": "Feature Settings > Financial Services > Guided Setup > Group Membership and Households", "path": "/lightning/setup/HouseholdSetup/home" }, { "label": "Feature Settings > Financial Services > Guided Setup > Intelligent Document Automation", "path": "/lightning/setup/IntelligentDocumentAutomationSetup/home" }, { "label": "Feature Settings > Financial Services > Guided Setup > Interaction Summaries", "path": "/lightning/setup/InteractionSummariesSetup/home" }, { "label": "Feature Settings > Financial Services > Guided Setup > Interest Tags", "path": "/lightning/setup/InterestTagsSetup/home" }, { "label": "Feature Settings > Financial Services > Guided Setup > Life Events", "path": "/lightning/setup/LifeEventsSetup/home" }, { "label": "Feature Settings > Financial Services > Guided Setup > Record Alert Access", "path": "/lightning/setup/CustomSharingRecordAlertSetup/home" }, { "label": "Feature Settings > Financial Services > Guided Setup > Record Alerts", "path": "/lightning/setup/RecordAlertSetup/home" }, { "label": "Feature Settings > Financial Services > Guided Setup > Record Alerts Using Business Rules Engine", "path": "/lightning/setup/BreRecordAlertSetup/home" }, { "label": "Feature Settings > Financial Services > Guided Setup > Record Alerts Using Data Consumption Framework", "path": "/lightning/setup/DcfRecordAlertSetup/home" }, { "label": "Feature Settings > Financial Services > Guided Setup > Record Association Builder", "path": "/lightning/setup/RecordAssociationBuilderSetup/home" }, { "label": "Feature Settings > Financial Services > Interaction Summary Settings", "path": "/lightning/setup/InteractionSummarySettings/home" }, { "label": "Feature Settings > Functions", "path": "/lightning/setup/Functions/home" }, { "label": "Feature Settings > Fundraising > Fundraising Settings", "path": "/lightning/setup/FundraisingSettings/home" }, { "label": "Feature Settings > Global Promotions Management > Global Promotions Management Analytics", "path": "/lightning/setup/UnifiedPromotionsAnalyticsSetup/home" }, { "label": "Feature Settings > Global Promotions Management > Global Promotions Management Settings", "path": "/lightning/setup/UnifiedPromotionsSetupNode/home" }, { "label": "Feature Settings > Global Promotions Management > Marketing Cloud Integration", "path": "/lightning/setup/UnifiedPromotionMrktCloudSetupNode/home" }, { "label": "Feature Settings > Grantmaking > Grantmaking Settings", "path": "/lightning/setup/GrantmakingSettings/home" }, { "label": "Feature Settings > Group Membership > Group Membership Settings", "path": "/lightning/setup/GroupMembershipSettings/home" }, { "label": "Feature Settings > Headless Experience Layer Settings", "path": "/lightning/setup/HxlWidgetSettings/home" }, { "label": "Feature Settings > Health Cloud > Advanced Therapy Management Settings", "path": "/lightning/setup/AdvancedTherapyManagementSettings/home" }, { "label": "Feature Settings > Health Cloud > Care System Field Mapping", "path": "/lightning/setup/CareSystemFieldMapping/home" }, { "label": "Feature Settings > Health Cloud > FHIR R4 Support Settings", "path": "/lightning/setup/ClinicalDataModelSettings/home" }, { "label": "Feature Settings > Health Cloud > Health Cloud", "path": "/lightning/setup/PackageToCoreSettings/home" }, { "label": "Feature Settings > Health Cloud > Health Cloud CRM Analytics Settings", "path": "/lightning/setup/HealthCloudConfigurations/home" }, { "label": "Feature Settings > Health Cloud > Health Cloud Setup", "path": "/lightning/setup/HealthCloudAdminFeatureSetup/home" }, { "label": "Feature Settings > Health Cloud > Health Engagement Settings", "path": "/lightning/setup/HealthEngagementSettings/home" }, { "label": "Feature Settings > Health Cloud > Home Health Settings", "path": "/lightning/setup/HomeHealthSettings/home" }, { "label": "Feature Settings > Health Cloud > Industries Licensing, Permitting, and Inspections (LPI) Settings", "path": "/lightning/setup/IndustriesLPISettings/home" }, { "label": "Feature Settings > Health Cloud > Integrated Care Management Settings", "path": "/lightning/setup/IntegratedCareManagementSettings/home" }, { "label": "Feature Settings > Health Cloud > Intelligent Appointment Management Settings", "path": "/lightning/setup/PatientAppointmentSchedulingSettings/home" }, { "label": "Feature Settings > Health Cloud > Intelligent Sales Settings", "path": "/lightning/setup/MedicalDevices/home" }, { "label": "Feature Settings > Health Cloud > Medication Management and Medication Review Settings", "path": "/lightning/setup/MedicationManagementSettings/home" }, { "label": "Feature Settings > Health Cloud > Participant Management Settings", "path": "/lightning/setup/ParticipantManagementSettingsHC/home" }, { "label": "Feature Settings > Health Cloud > Program Enrollee Settings", "path": "/lightning/setup/ProgramEnrolleeSettings/home" }, { "label": "Feature Settings > Health Cloud > Public Health > Public Health Settings", "path": "/lightning/setup/PublicHealthSettings/home" }, { "label": "Feature Settings > Health Cloud > Score Category Settings", "path": "/lightning/setup/HCScoreCategorySettings/home" }, { "label": "Feature Settings > Health Cloud > Troubleshooter", "path": "/lightning/setup/HealthCloudInvestigationApp/home" }, { "label": "Feature Settings > Health Cloud > Waitlist Management", "path": "/lightning/setup/WaitlistManagementSettings/home" }, { "label": "Feature Settings > Home", "path": "/lightning/setup/Home/home" }, { "label": "Feature Settings > Identity Verification > Identity Verification Process Definition", "path": "/lightning/setup/IdentityVerificationProcDef/home" }, { "label": "Feature Settings > Identity Verification > Identity Verification Process Details", "path": "/lightning/setup/IdentityVerificationProcDtl/home" }, { "label": "Feature Settings > Identity Verification > Identity Verification Process Field", "path": "/lightning/setup/IdentityVerificationProcFld/home" }, { "label": "Feature Settings > Identity Verification > Identity Verification Settings", "path": "/lightning/setup/IdentityVerificationSetup/home" }, { "label": "Feature Settings > Industry Sales Excellence > Actionable List Data Sources", "path": "/lightning/setup/ActionableListDataSources/home" }, { "label": "Feature Settings > Industry Sales Excellence > Actionable Segmentation Settings", "path": "/lightning/setup/ActionableSegmentationSettings/home" }, { "label": "Feature Settings > Industry Sales Excellence > Bulk Action Configurations", "path": "/lightning/setup/BulkActionsConfiguration/home" }, { "label": "Feature Settings > Industry Sales Excellence > Custom Key Performance Indicators", "path": "/lightning/setup/MetricDefinition/home" }, { "label": "Feature Settings > Industry Sales Excellence > Guided Setup > Actionable Segmentation", "path": "/lightning/setup/ActionableSegmentationSetup/home" }, { "label": "Feature Settings > Intelligent Document Automation > Intelligent Document Automation Settings", "path": "/lightning/setup/IntelligentDocumentAutomationSettings/home" }, { "label": "Feature Settings > Intelligent Document Automation > Intelligent Document Workspace Settings", "path": "/lightning/setup/IntelligentDocumentWorkspaceSettings/home" }, { "label": "Feature Settings > Interest Tags", "path": "/lightning/setup/InterestTaggingSettings/home" }, { "label": "Feature Settings > Inventory Management > Inventory Allocation Settings", "path": "/lightning/setup/InventoryAllocationSetup/home" }, { "label": "Feature Settings > Inventory Management > Inventory Batch Management Settings", "path": "/lightning/setup/InventoryBatchManagementSetup/home" }, { "label": "Feature Settings > Inventory Management > Inventory Count Settings", "path": "/lightning/setup/InventoryCountSetup/home" }, { "label": "Feature Settings > Inventory Management > Inventory Replenishment Settings", "path": "/lightning/setup/InventoryReplenishmentSettings/home" }, { "label": "Feature Settings > Inventory Management > Inventory Search Settings", "path": "/lightning/setup/InventorySearchSetup/home" }, { "label": "Feature Settings > IT Asset Management > Hardware Asset Management", "path": "/lightning/setup/ItsmAssetMgmt/home" }, { "label": "Feature Settings > IT Compliance Setup > Evidence Management", "path": "/lightning/setup/EvidenceMgmt/home" }, { "label": "Feature Settings > IT Compliance Setup > Risk Management", "path": "/lightning/setup/RiskMgmt/home" }, { "label": "Feature Settings > IT Service Management > Assignment Rules", "path": "/lightning/setup/AssignmentRule/home" }, { "label": "Feature Settings > IT Service Management > Change Management", "path": "/lightning/setup/ChangeMgmt/home" }, { "label": "Feature Settings > IT Service Management > Email-to-Incident", "path": "/lightning/setup/EmailToIncident/home" }, { "label": "Feature Settings > IT Service Management > Guided Omni Channel Setup", "path": "/lightning/setup/ITSMRoutingConfig/home" }, { "label": "Feature Settings > IT Service Management > Incident Management", "path": "/lightning/setup/IncidentMgmt/home" }, { "label": "Feature Settings > IT Service Management > IT Service Calendar", "path": "/lightning/setup/ITSMEventType/home" }, { "label": "Feature Settings > IT Service Management > Major Incident Management", "path": "/lightning/setup/MIM/home" }, { "label": "Feature Settings > IT Service Management > Problem Management", "path": "/lightning/setup/ProblemMgmt/home" }, { "label": "Feature Settings > IT Service Management > Quick Setup", "path": "/lightning/setup/ITSMSetup/home" }, { "label": "Feature Settings > IT Service Management > Release Management", "path": "/lightning/setup/ReleaseMgmt/home" }, { "label": "Feature Settings > IT Service Management > Service Management Privileges", "path": "/lightning/setup/ServiceMgmtPrivilegeSetup/home" }, { "label": "Feature Settings > IT Service Management > Service Request Picklist Values Mapping", "path": "/lightning/setup/ServiceAutomationSetup/home" }, { "label": "Feature Settings > IT Service Management > SLA Management > Settings", "path": "/lightning/setup/SLASettings/home" }, { "label": "Feature Settings > Life Sciences > Advanced Therapy Management Settings", "path": "/lightning/setup/AdvancedTherapyManagementSettingsStarter/home" }, { "label": "Feature Settings > Life Sciences > Care Benefit Verification Settings", "path": "/lightning/setup/CareBenefitVerifySettingsLS/home" }, { "label": "Feature Settings > Life Sciences > Care System Field Mapping", "path": "/lightning/setup/CareSystemFieldMappingInStarter/home" }, { "label": "Feature Settings > Life Sciences > FHIR R4 Support Settings", "path": "/lightning/setup/ClinicalDataModelSettingsStarter/home" }, { "label": "Feature Settings > Life Sciences > Home Health Settings", "path": "/lightning/setup/HomeHealthSettingsLSC/home" }, { "label": "Feature Settings > Life Sciences > Intelligent Sales Settings", "path": "/lightning/setup/MedicalDevicesHCStarter/home" }, { "label": "Feature Settings > Life Sciences > Life Events", "path": "/lightning/setup/LifeEventsSetupLS/home" }, { "label": "Feature Settings > Life Sciences > Participant Management Settings", "path": "/lightning/setup/ParticipantManagementSettings/home" }, { "label": "Feature Settings > Life Sciences > Program Enrollee Settings", "path": "/lightning/setup/ProgramEnrolleeSettingsInStarter/home" }, { "label": "Feature Settings > Life Sciences > Provider Search Settings", "path": "/lightning/setup/ProviderSearchSettingsLS/home" }, { "label": "Feature Settings > Loyalty Management > Loyalty Management Settings", "path": "/lightning/setup/LoyaltySettings/home" }, { "label": "Feature Settings > Manufacturing > Account Forecasting", "path": "/lightning/setup/AccountForecastSettings/home" }, { "label": "Feature Settings > Manufacturing > Account Manager Targets", "path": "/lightning/setup/AcctMgrTargetSettings/home" }, { "label": "Feature Settings > Manufacturing > Advanced Account Forecasting", "path": "/lightning/setup/AdvancedAccountForecastSettings/home" }, { "label": "Feature Settings > Manufacturing > Fleet Management", "path": "/lightning/setup/FleetManagementSettings/home" }, { "label": "Feature Settings > Manufacturing > Manufacturing Generative AI", "path": "/lightning/setup/ManufacturingGenAIPrefSettings/home" }, { "label": "Feature Settings > Manufacturing > Partner Lead Management", "path": "/lightning/setup/MfgPartnerLeadMgmtSettings/home" }, { "label": "Feature Settings > Manufacturing > Partner Performance Management", "path": "/lightning/setup/MfgPartnerPerfMgmtSettings/home" }, { "label": "Feature Settings > Manufacturing > Partner Visit Management", "path": "/lightning/setup/MfgPartnerVisitMgmtSettings/home" }, { "label": "Feature Settings > Manufacturing > Program Based Business", "path": "/lightning/setup/MfgProgramTemplates/home" }, { "label": "Feature Settings > Manufacturing > Sales Agreements", "path": "/lightning/setup/SalesAgreementSettings/home" }, { "label": "Feature Settings > Manufacturing > Sample Management", "path": "/lightning/setup/SampleManagementPrefSettings/home" }, { "label": "Feature Settings > Manufacturing > Service Console for Manufacturing", "path": "/lightning/setup/MfgServiceExcellenceSettings/home" }, { "label": "Feature Settings > Manufacturing > Set Up CRM Analytics for Manufacturing", "path": "/lightning/setup/ManufacturingAnalytics/home" }, { "label": "Feature Settings > Manufacturing > Set Up CRM Analytics for Warranty Lifecycle Management", "path": "/lightning/setup/WarrantyAnalytics/home" }, { "label": "Feature Settings > Manufacturing > Vehicle and Asset Finance", "path": "/lightning/setup/VehicleAndAssetFinanceSettings/home" }, { "label": "Feature Settings > Manufacturing > Warranty Lifecycle Management", "path": "/lightning/setup/MfgServiceSettings/home" }, { "label": "Feature Settings > Marketing > Accounts As Campaign Members", "path": "/lightning/setup/AccountAsCM/home" }, { "label": "Feature Settings > Marketing > Campaign Influence > Auto-Association Settings", "path": "/lightning/setup/AutoAssociationSettings/home" }, { "label": "Feature Settings > Marketing > Campaign Influence > Campaign Influence Settings", "path": "/lightning/setup/CampaignInfluenceSettings/home" }, { "label": "Feature Settings > Marketing > Campaign Influence > Model Settings", "path": "/lightning/setup/CampaignInfluenceModel/home" }, { "label": "Feature Settings > Marketing > Lead Assignment Rules", "path": "/lightning/setup/LeadRules/home" }, { "label": "Feature Settings > Marketing > Lead Auto-Response Rules", "path": "/lightning/setup/LeadResponses/home" }, { "label": "Feature Settings > Marketing > Lead Processes", "path": "/lightning/setup/LeadProcess/home" }, { "label": "Feature Settings > Marketing > Lead Settings", "path": "/lightning/setup/LeadSettings/home" }, { "label": "Feature Settings > Marketing > LinkedIn Lead Gen > Lead Gen Fields", "path": "/lightning/setup/LinkedInLeadGenFields/home" }, { "label": "Feature Settings > Marketing > LinkedIn Lead Gen > LinkedIn Accounts", "path": "/lightning/setup/LinkedInLeadGenAccounts/home" }, { "label": "Feature Settings > Marketing > Marketing Intelligence", "path": "/lightning/setup/MCISetup/home" }, { "label": "Feature Settings > Marketing > Web-to-Lead", "path": "/lightning/setup/LeadWebtoleads/home" }, { "label": "Feature Settings > Net Zero > Building Energy Intensity Record Type Config", "path": "/lightning/setup/BldgEnrgyIntensityCnfg/home" }, { "label": "Feature Settings > Net Zero > Load Reference Data", "path": "/lightning/setup/SetupReferenceDataLoad/home" }, { "label": "Feature Settings > Net Zero > Net Zero Configurations", "path": "/lightning/setup/NetZeroConfigurationsSettings/home" }, { "label": "Feature Settings > Net Zero > Net Zero Settings", "path": "/lightning/setup/NetZeroPrefs/home" }, { "label": "Feature Settings > Net Zero > Stationary Asset Environmental Source Record Type Config", "path": "/lightning/setup/StnryAssetEnvSrcCnfg/home" }, { "label": "Feature Settings > Net Zero > Vehicle Asset Emission Source Record Type Config", "path": "/lightning/setup/VehicleAssetEmssnSrcCnfg/home" }, { "label": "Feature Settings > Nonprofit Cloud > Nonprofit Cloud Generative AI Settings", "path": "/lightning/setup/NonprofitGenAiSettings/home" }, { "label": "Feature Settings > Omni Interaction > Omni Interaction Access Configuration", "path": "/lightning/setup/OmniInteractionAccessConfig/home" }, { "label": "Feature Settings > Omni Interaction > Omni Interaction Configuration", "path": "/lightning/setup/OmniInteractionConfig/home" }, { "label": "Feature Settings > Omni Interaction > OmniAnalytics > Settings", "path": "/lightning/setup/OmniAnalyticsSettings/home" }, { "label": "Feature Settings > Omni Interaction > Omnistudio Settings", "path": "/lightning/setup/OmniStudioSettings/home" }, { "label": "Feature Settings > Omnichannel Inventory", "path": "/lightning/setup/OmniChannelInventory/home" }, { "label": "Feature Settings > Order Management > Setup", "path": "/lightning/setup/OrderManagementSetup/home" }, { "label": "Feature Settings > Outcome Management > Outcome Management Settings", "path": "/lightning/setup/OutcomesSettings/home" }, { "label": "Feature Settings > Payments", "path": "/lightning/setup/PaymentsSettings/home" }, { "label": "Feature Settings > Procedure Plan > Procedure Plan Definition Templates", "path": "/lightning/setup/ProcedurePlanDefinitionTemplates/home" }, { "label": "Feature Settings > Procedure Plan > Procedure Plan Definitions", "path": "/lightning/setup/ProcedurePlanDefinitions/home" }, { "label": "Feature Settings > Product Catalog Management > General Settings > Deep Clone Product Settings", "path": "/lightning/setup/ProductDeepCloneSettings/home" }, { "label": "Feature Settings > Product Catalog Management > Product Discovery > Product Discovery Settings", "path": "/lightning/setup/ProductDiscoverySettings/home" }, { "label": "Feature Settings > Product Catalog Management > Product Specification Record Type", "path": "/lightning/setup/ProductSpecificationRecType/home" }, { "label": "Feature Settings > Product Catalog Management > Product Specification Type", "path": "/lightning/setup/ProductSpecificationType/home" }, { "label": "Feature Settings > Program and Case Management > Care Plan Settings", "path": "/lightning/setup/CarePlanSettings/home" }, { "label": "Feature Settings > Program and Case Management > Case Proceedings Settings", "path": "/lightning/setup/CaseProceedingSettings/home" }, { "label": "Feature Settings > Program and Case Management > Case Referrals Settings", "path": "/lightning/setup/CaseReferralSettings/home" }, { "label": "Feature Settings > Program and Case Management > Interaction Summary Settings", "path": "/lightning/setup/IndustriesInteractionSummarySettings/home" }, { "label": "Feature Settings > Program and Case Management > Program and Benefit Management Settings", "path": "/lightning/setup/BenefitManagementSettings/home" }, { "label": "Feature Settings > Program and Case Management > Set Up Caseworker Productivity Analytics", "path": "/lightning/setup/WorkloadManagementAnalyticsSetup/home" }, { "label": "Feature Settings > Provider Search > Care Provider Affiliation Role Config", "path": "/lightning/setup/CareProviderAfflRoleConfig/home" }, { "label": "Feature Settings > Provider Search > Care Provider Search Config", "path": "/lightning/setup/CareProviderSearchConfig/home" }, { "label": "Feature Settings > Provider Search > Provider Search Settings", "path": "/lightning/setup/ProviderSearchSettings/home" }, { "label": "Feature Settings > Public Sector Solutions > Benefit Disbursement Settings", "path": "/lightning/setup/DisbursementSettings/home" }, { "label": "Feature Settings > Public Sector Solutions > Guided Setup > Assistant 5: Set Up Business Rules Engine and Decision Explainer", "path": "/lightning/setup/PSSBusinessRulesEngineSetupAssistant/home" }, { "label": "Feature Settings > Purchase Order Management > Purchase Order Management Settings", "path": "/lightning/setup/PurchaseOrderMgmtSetup/home" }, { "label": "Feature Settings > Quip (Salesforce Anywhere)", "path": "/lightning/setup/SalesforceAnywhereSetupPage/home" }, { "label": "Feature Settings > Rebate Management > Price Protection", "path": "/lightning/setup/PriceProtection/home" }, { "label": "Feature Settings > Rebate Management > Rebates > Rebate and Accrual Management Advanced", "path": "/lightning/setup/RebateAndAccrualMgmtAdvncd/home" }, { "label": "Feature Settings > Rebate Management > Rebates > Rebates", "path": "/lightning/setup/RebatesSettings/home" }, { "label": "Feature Settings > Rebate Management > Ship and Debit", "path": "/lightning/setup/ShipAndDebitSettings/home" }, { "label": "Feature Settings > Rebate Management > Stock Rotation Incentive", "path": "/lightning/setup/StockRotation/home" }, { "label": "Feature Settings > Record Alert Settings > Record Alert Access", "path": "/lightning/setup/RecordAlertOrgSettings/home" }, { "label": "Feature Settings > Record Alert Settings > Record Alert Category", "path": "/lightning/setup/RecordAlertCategory/home" }, { "label": "Feature Settings > Record Alert Settings > Record Alert Data Source", "path": "/lightning/setup/RecordAlertDataSource/home" }, { "label": "Feature Settings > Record Alert Settings > Record Alert Data Source Expression Set Definition", "path": "/lightning/setup/RecAlrtDataSrcExpSetDef/home" }, { "label": "Feature Settings > Record Alert Settings > Record Alert Template", "path": "/lightning/setup/RecordAlertTemplate/home" }, { "label": "Feature Settings > Referral Management > Referral Management Settings", "path": "/lightning/setup/ReferralManagementSettings/home" }, { "label": "Feature Settings > Referral Marketing > Referral Marketing Analytics", "path": "/lightning/setup/ReferralManagementAnalyticsSetup/home" }, { "label": "Feature Settings > Relationship Card Types > Relationship Card Type Manager", "path": "/lightning/setup/RelationshipCardTypeManager/home" }, { "label": "Feature Settings > Revenue Cloud > Revenue Settings", "path": "/lightning/setup/RevenueSettings/home" }, { "label": "Feature Settings > Revenue Management Intelligence > Revenue Management Intelligence Setup", "path": "/lightning/setup/RevenueLifecycleIntelligence/home" }, { "label": "Feature Settings > Sales > Accounts > Account Intelligence View Setup", "path": "/lightning/setup/AccountInspectionSettings/home" }, { "label": "Feature Settings > Sales > Accounts > Account Plans > Sales Account Plans", "path": "/lightning/setup/SalesAccountPlans/home" }, { "label": "Feature Settings > Sales > Accounts > Account Plans > Sales Action Plans", "path": "/lightning/setup/SalesActionPlans/home" }, { "label": "Feature Settings > Sales > Accounts > Account Settings", "path": "/lightning/setup/AccountSettings/home" }, { "label": "Feature Settings > Sales > Accounts > Account Teams", "path": "/lightning/setup/AccountTeamSelling/home" }, { "label": "Feature Settings > Sales > Accounts > Person Accounts", "path": "/lightning/setup/PersonAccountSettings/home" }, { "label": "Feature Settings > Sales > Activity Settings", "path": "/lightning/setup/HomeActivitiesSetupPage/home" }, { "label": "Feature Settings > Sales > Contact Intelligence View Setup", "path": "/lightning/setup/ContactInspectionSettings/home" }, { "label": "Feature Settings > Sales > Contact Roles on Contracts", "path": "/lightning/setup/ContractContactRoles/home" }, { "label": "Feature Settings > Sales > Contact Roles on Opportunities", "path": "/lightning/setup/OpportunityRoles/home" }, { "label": "Feature Settings > Sales > Contacts > Buyer Relationship Map", "path": "/lightning/setup/BuyerRelationshipMap/home" }, { "label": "Feature Settings > Sales > Contract Settings", "path": "/lightning/setup/ContractSettings/home" }, { "label": "Feature Settings > Sales > Forecasts > Forecasts Hierarchy", "path": "/lightning/setup/Forecasting3Role/home" }, { "label": "Feature Settings > Sales > Forecasts > Forecasts Quotas", "path": "/lightning/setup/Forecasting3Quota/home" }, { "label": "Feature Settings > Sales > Forecasts > Forecasts Settings", "path": "/lightning/setup/Forecasting3Settings/home" }, { "label": "Feature Settings > Sales > Individual Settings", "path": "/lightning/setup/IndividualSettings/home" }, { "label": "Feature Settings > Sales > Lead Intelligence View Setup", "path": "/lightning/setup/LeadInspectionSettings/home" }, { "label": "Feature Settings > Sales > LinkedIn Sales Navigator", "path": "/lightning/setup/LinkedInSalesNavigatorPage/home" }, { "label": "Feature Settings > Sales > Meetings > Settings", "path": "/lightning/setup/SalesforceMeetingsSettings/home" }, { "label": "Feature Settings > Sales > Notes Settings", "path": "/lightning/setup/NotesSetupPage/home" }, { "label": "Feature Settings > Sales > Opportunities > Big Deal Alert", "path": "/lightning/setup/OpportunityAlerts/home" }, { "label": "Feature Settings > Sales > Opportunities > Opportunity Settings", "path": "/lightning/setup/OpportunitySettings/home" }, { "label": "Feature Settings > Sales > Opportunities > Opportunity Splits Settings", "path": "/lightning/setup/OpportunitySplitSetup/home" }, { "label": "Feature Settings > Sales > Opportunities > Opportunity Team Settings", "path": "/lightning/setup/OpportunityTeamMemberSettings/home" }, { "label": "Feature Settings > Sales > Opportunities > Pipeline Inspection Setup", "path": "/lightning/setup/PipelineInspectionSettings/home" }, { "label": "Feature Settings > Sales > Order Settings", "path": "/lightning/setup/OrderSettings/home" }, { "label": "Feature Settings > Sales > Partner Relationship Management > An Overview of PRM", "path": "/lightning/setup/PrmUnifiedSetupSettings/home" }, { "label": "Feature Settings > Sales > Partner Relationship Management > Channel Management", "path": "/lightning/setup/ChannelManagement/home" }, { "label": "Feature Settings > Sales > Partner Relationship Management > Partner Connect for Vendors", "path": "/lightning/setup/PrmExtIntegVendor/home" }, { "label": "Feature Settings > Sales > Partner Relationship Management > Partner Experience", "path": "/lightning/setup/PartnerExperience/home" }, { "label": "Feature Settings > Sales > Partner Relationship Management > Partner Productivity", "path": "/lightning/setup/ChannelProductivity/home" }, { "label": "Feature Settings > Sales > Products > Asset Settings", "path": "/lightning/setup/AssetSettings/home" }, { "label": "Feature Settings > Sales > Products > Product Schedules Settings", "path": "/lightning/setup/Product2ScheduleSetup/home" }, { "label": "Feature Settings > Sales > Products > Product Settings", "path": "/lightning/setup/Product2Settings/home" }, { "label": "Feature Settings > Sales > Quotes > Quote Templates", "path": "/lightning/setup/QuoteTemplateEditor/home" }, { "label": "Feature Settings > Sales > Quotes > Quotes Settings", "path": "/lightning/setup/QuoteSettings/home" }, { "label": "Feature Settings > Sales > Replace Team Roles", "path": "/lightning/setup/OpportunityTeamMemberRolesReplace/home" }, { "label": "Feature Settings > Sales > Revenue Insights > Einstein Account Management Setup", "path": "/lightning/setup/EinsteinAccountManagementAppSettings/home" }, { "label": "Feature Settings > Sales > Revenue Insights > Revenue Insights Setup", "path": "/lightning/setup/RevenueInsightsSetup/home" }, { "label": "Feature Settings > Sales > Sales Engagement > Buyer Assistant", "path": "/lightning/setup/BuyerAssistant/home" }, { "label": "Feature Settings > Sales > Sales Engagement > Dialer > Dialer Settings", "path": "/lightning/setup/DialerSetupPage/home" }, { "label": "Feature Settings > Sales > Sales Engagement > Inbox > Setup Assistant", "path": "/lightning/setup/EmailIqSetupPage/home" }, { "label": "Feature Settings > Sales > Sales Engagement > Log a Call", "path": "/lightning/setup/DialerLogACallSetup/home" }, { "label": "Feature Settings > Sales > Sales Engagement > Sales Engagement Settings", "path": "/lightning/setup/SalesEngagement/home" }, { "label": "Feature Settings > Sales > Sales Processes", "path": "/lightning/setup/OpportunityProcess/home" }, { "label": "Feature Settings > Sales > Sales Workspace Signals", "path": "/lightning/setup/SalesWorkspace/home" }, { "label": "Feature Settings > Sales > Team Roles", "path": "/lightning/setup/OpportunityTeamMemberRoles/home" }, { "label": "Feature Settings > Sales > Territories > Territory Models", "path": "/lightning/setup/Territory2Models/home" }, { "label": "Feature Settings > Sales > Territories > Territory Settings", "path": "/lightning/setup/Territory2Settings/home" }, { "label": "Feature Settings > Sales > Territories > Territory Types", "path": "/lightning/setup/Territory2Types/home" }, { "label": "Feature Settings > Sales > Update Reminders", "path": "/lightning/setup/OpportunityUpdateReminders/home" }, { "label": "Feature Settings > Sales > Video Settings > Zoom Video Setup", "path": "/lightning/setup/ZoomVideoSetup/home" }, { "label": "Feature Settings > Salesforce Files > Asset Files", "path": "/lightning/setup/ContentAssets/home" }, { "label": "Feature Settings > Salesforce Files > Content Deliveries and Public Links", "path": "/lightning/setup/ContentDistribution/home" }, { "label": "Feature Settings > Salesforce Files > Files Connect", "path": "/lightning/setup/ContentHub/home" }, { "label": "Feature Settings > Salesforce Files > General Settings", "path": "/lightning/setup/FilesGeneralSettings/home" }, { "label": "Feature Settings > Salesforce Files > Malware Scanning", "path": "/lightning/setup/MalwareScanSettings/home" }, { "label": "Feature Settings > Salesforce Files > Regenerate Previews", "path": "/lightning/setup/RegeneratePreviews/home" }, { "label": "Feature Settings > Salesforce Files > Salesforce CRM Content", "path": "/lightning/setup/SalesforceCRMContent/home" }, { "label": "Feature Settings > Salesforce Pricing > Advanced Logging", "path": "/lightning/setup/AdvancedLogging/home" }, { "label": "Feature Settings > Salesforce Pricing > Pricing Action Parameters", "path": "/lightning/setup/PricingActionParameters/home" }, { "label": "Feature Settings > Salesforce Pricing > Pricing Recipes", "path": "/lightning/setup/PricingRecipeListAura/home" }, { "label": "Feature Settings > Salesforce Pricing > Salesforce Pricing Settings", "path": "/lightning/setup/CorePricingSetting/home" }, { "label": "Feature Settings > Salesforce Pricing > Salesforce Pricing Setup", "path": "/lightning/setup/CorePricingSetup/home" }, { "label": "Feature Settings > Salesforce Scheduler > Assignment Policies", "path": "/lightning/setup/AppointmentAssignmentPolicy/home" }, { "label": "Feature Settings > Salesforce Scheduler > Salesforce Scheduler Settings", "path": "/lightning/setup/LightningSchedulerSettings/home" }, { "label": "Feature Settings > Salesforce Scheduler > Scheduling Policies", "path": "/lightning/setup/AppointmentSchedulingPolicy/home" }, { "label": "Feature Settings > Salesforce Scheduler > Skills", "path": "/lightning/setup/Skills/home" }, { "label": "Feature Settings > Salesforce Scheduler > Troubleshooter", "path": "/lightning/setup/SalesforceSchedulerTroubleshooting/home" }, { "label": "Feature Settings > Scheduled Reminders > Scheduled Reminder Settings", "path": "/lightning/setup/ReminderSettings/home" }, { "label": "Feature Settings > Scoring Models", "path": "/lightning/setup/ScoreRuleConfigurationSetup/home" }, { "label": "Feature Settings > Service > Advanced Timesheets and Labor Cost Optimization > Advanced Timesheets and Labor Cost Optimization Settings", "path": "/lightning/setup/LaborCostOptimizationSettings/home" }, { "label": "Feature Settings > Service > Agentforce Orchestrator", "path": "/lightning/setup/AgentforceOrchestrator/home" }, { "label": "Feature Settings > Service > Analytics > Service Insights", "path": "/lightning/setup/ServiceIncludedAppSetup/home" }, { "label": "Feature Settings > Service > Analytics > Service Intelligence", "path": "/lightning/setup/ServiceIntelSetup/home" }, { "label": "Feature Settings > Service > Asset Service Lifecycle Management > Asset Service Lifecycle Management Settings", "path": "/lightning/setup/IndustriesFieldServiceSettings/home" }, { "label": "Feature Settings > Service > Call Center > Call Centers", "path": "/lightning/setup/CallCenters/home" }, { "label": "Feature Settings > Service > Call Center > Directory Numbers", "path": "/lightning/setup/AdditionalDirectoryNumbers/home" }, { "label": "Feature Settings > Service > Call Center > Softphone Layouts", "path": "/lightning/setup/SoftphoneLayouts/home" }, { "label": "Feature Settings > Service > Case Assignment Rules", "path": "/lightning/setup/CaseRules/home" }, { "label": "Feature Settings > Service > Case Auto-Response Rules", "path": "/lightning/setup/CaseResponses/home" }, { "label": "Feature Settings > Service > Case Comment Triggers", "path": "/lightning/setup/CaseCommentTriggers/home" }, { "label": "Feature Settings > Service > Case Merge", "path": "/lightning/setup/CaseMerge/home" }, { "label": "Feature Settings > Service > Case Teams > Case Team Roles", "path": "/lightning/setup/CaseTeamRoles/home" }, { "label": "Feature Settings > Service > Case Teams > Predefined Case Teams", "path": "/lightning/setup/CaseTeamTemplates/home" }, { "label": "Feature Settings > Service > Channel-Object Linking (Beta)", "path": "/lightning/setup/ChannelObjectLinkingSetup/home" }, { "label": "Feature Settings > Service > Chat > Block Visitors", "path": "/lightning/setup/LiveChatBlockingRuleSettings/home" }, { "label": "Feature Settings > Service > Chat > Chat Agent Configurations", "path": "/lightning/setup/LiveChatUserConfigSettings/home" }, { "label": "Feature Settings > Service > Chat > Chat Buttons & Invitations", "path": "/lightning/setup/LiveChatButtonSettings/home" }, { "label": "Feature Settings > Service > Chat > Chat Settings", "path": "/lightning/setup/LiveAgentSettings/home" }, { "label": "Feature Settings > Service > Chat > Deployments", "path": "/lightning/setup/LiveChatDeploymentSettings/home" }, { "label": "Feature Settings > Service > Chat > Sensitive Data Rules", "path": "/lightning/setup/LiveChatSensitiveDataRuleSettings/home" }, { "label": "Feature Settings > Service > Chat > Skills", "path": "/lightning/setup/SkillSettings/home" }, { "label": "Feature Settings > Service > Communication Channels", "path": "/lightning/setup/ChannelManagementSetup/home" }, { "label": "Feature Settings > Service > Contact Roles on Cases", "path": "/lightning/setup/CaseContactRoles/home" }, { "label": "Feature Settings > Service > Conversation Intelligence Rules", "path": "/lightning/setup/CiSignals/home" }, { "label": "Feature Settings > Service > Conversation Service APIs", "path": "/lightning/setup/ConversationServiceAPI/home" }, { "label": "Feature Settings > Service > Conversation Transcripts on Data Cloud", "path": "/lightning/setup/AccessConversationTranscriptsOnDataCloud/home" }, { "label": "Feature Settings > Service > Customer Contact Requests", "path": "/lightning/setup/ContactRequestFlows/home" }, { "label": "Feature Settings > Service > Customer Service Incident Management", "path": "/lightning/setup/IncidentManagement/home" }, { "label": "Feature Settings > Service > Data Categories > Data Category Setup", "path": "/lightning/setup/DataCategorySetup/home" }, { "label": "Feature Settings > Service > Data Categories > Default Data Category Visibility", "path": "/lightning/setup/DataCategoryDefaultVisibilitySettings/home" }, { "label": "Feature Settings > Service > Email-to-Case", "path": "/lightning/setup/EmailToCase/home" }, { "label": "Feature Settings > Service > Embedded Service > Channel Menu", "path": "/lightning/setup/ChannelMenuDeployments/home" }, { "label": "Feature Settings > Service > Embedded Service > Embedded Service Deployments", "path": "/lightning/setup/EmbeddedServiceDeployments/home" }, { "label": "Feature Settings > Service > Embedded Service > Enhanced Chat User Verification", "path": "/lightning/setup/Authorization/home" }, { "label": "Feature Settings > Service > Embedded Service > Legacy Web Chat Migration (Beta)", "path": "/lightning/setup/MigrateChatDeployments/home" }, { "label": "Feature Settings > Service > Entitlement Management > Entitlement Processes", "path": "/lightning/setup/SlaProcess/home" }, { "label": "Feature Settings > Service > Entitlement Management > Entitlement Settings", "path": "/lightning/setup/EntitlementSettings/home" }, { "label": "Feature Settings > Service > Entitlement Management > Entitlement Templates", "path": "/lightning/setup/EntitlementTemplates/home" }, { "label": "Feature Settings > Service > Entitlement Management > Milestones", "path": "/lightning/setup/MilestoneTypes/home" }, { "label": "Feature Settings > Service > Escalation Rules", "path": "/lightning/setup/CaseEscRules/home" }, { "label": "Feature Settings > Service > Feed Filters", "path": "/lightning/setup/FeedFilterDefinitions/home" }, { "label": "Feature Settings > Service > Field Service > Document Builder", "path": "/lightning/setup/DocumentBuilder/home" }, { "label": "Feature Settings > Service > Field Service > Field Maps Settings", "path": "/lightning/setup/FieldMapsSettings/home" }, { "label": "Feature Settings > Service > Field Service > Field Service Mobile > Field Service Mobile App Builder", "path": "/lightning/setup/FieldServiceAppBuilder/home" }, { "label": "Feature Settings > Service > Field Service > Field Service Mobile > Field Service Mobile Settings", "path": "/lightning/setup/FieldServiceMobileSettings/home" }, { "label": "Feature Settings > Service > Field Service > Field Service Settings", "path": "/lightning/setup/FieldServiceSettings/home" }, { "label": "Feature Settings > Service > Field Service > Scheduling Console Settings", "path": "/lightning/setup/SchedulingConsoleSettingsSetup/home" }, { "label": "Feature Settings > Service > Field Service > Service Report Templates", "path": "/lightning/setup/ServiceReportEditor/home" }, { "label": "Feature Settings > Service > Field Service > Time Sheet Settings", "path": "/lightning/setup/TimeSheetSettings/home" }, { "label": "Feature Settings > Service > Field Service > Work Plans", "path": "/lightning/setup/WorkPlanSettings/home" }, { "label": "Feature Settings > Service > Industry Service Excellence > Action Launcher > Deployments", "path": "/lightning/setup/ActionLauncherDeployment/home" }, { "label": "Feature Settings > Service > Industry Service Excellence > Attendee Settings", "path": "/lightning/setup/AttendeeSettings/home" }, { "label": "Feature Settings > Service > Industry Service Excellence > Bot Template Settings", "path": "/lightning/setup/BotTemplateSettings/home" }, { "label": "Feature Settings > Service > Knowledge > Data Category Assignments", "path": "/lightning/setup/KnowledgeDataCategorySetup/home" }, { "label": "Feature Settings > Service > Knowledge > Data Category Mappings", "path": "/lightning/setup/ArticleFilterRules/home" }, { "label": "Feature Settings > Service > Knowledge > Enhanced Knowledge Settings", "path": "/lightning/setup/EnhancedKnowledgeSettings/home" }, { "label": "Feature Settings > Service > Knowledge > Knowledge Settings", "path": "/lightning/setup/KnowledgeSettings/home" }, { "label": "Feature Settings > Service > Knowledge > Validation Statuses", "path": "/lightning/setup/ValidationStatuses/home" }, { "label": "Feature Settings > Service > Macro Settings", "path": "/lightning/setup/MacroSettings/home" }, { "label": "Feature Settings > Service > Messaging > Enhanced Messaging Log", "path": "/lightning/setup/ConvMessageSendRequests/home" }, { "label": "Feature Settings > Service > Messaging > Messaging Components", "path": "/lightning/setup/ConversationMessageDefinitions/home" }, { "label": "Feature Settings > Service > Messaging > Messaging Settings", "path": "/lightning/setup/LiveMessageSetup/home" }, { "label": "Feature Settings > Service > Messaging > Messaging Templates", "path": "/lightning/setup/MessagingTemplates/home" }, { "label": "Feature Settings > Service > Messaging > Regulatory Compliance", "path": "/lightning/setup/SmsRegulatoryCompliance/home" }, { "label": "Feature Settings > Service > Messaging > Sensitive Data Rules > Sensitive Data Rules for Standard Channels", "path": "/lightning/setup/MessagingSensitiveDataRulesStandard/home" }, { "label": "Feature Settings > Service > Messaging > Standard Messaging Error Log", "path": "/lightning/setup/MessagingDeliveryErrors/home" }, { "label": "Feature Settings > Service > Omni-Channel > Limits", "path": "/lightning/setup/OmniChannelLimits/home" }, { "label": "Feature Settings > Service > Omni-Channel > Omni-Channel Home", "path": "/lightning/setup/OmniChannelHome/home" }, { "label": "Feature Settings > Service > Omni-Channel > Omni-Channel Settings", "path": "/lightning/setup/OmniChannelSettings/home" }, { "label": "Feature Settings > Service > Omni-Channel > Presence Configurations", "path": "/lightning/setup/ServicePresenceUserConfigSettings/home" }, { "label": "Feature Settings > Service > Omni-Channel > Presence Decline Reasons", "path": "/lightning/setup/ServicePresenceDeclineReasonSettings/home" }, { "label": "Feature Settings > Service > Omni-Channel > Presence Statuses", "path": "/lightning/setup/ServicePresenceStatusSettings/home" }, { "label": "Feature Settings > Service > Omni-Channel > Routing Configurations", "path": "/lightning/setup/QueueRoutingConfigSettings/home" }, { "label": "Feature Settings > Service > Omni-Channel > Service Channels", "path": "/lightning/setup/ServiceChannelSettings/home" }, { "label": "Feature Settings > Service > Omni-Channel > Skills", "path": "/lightning/setup/OmniChannelSkillSettings/home" }, { "label": "Feature Settings > Service > Omni-Channel > Skills-Based Routing Rules", "path": "/lightning/setup/OmniChannelAttributeBasedRouting/home" }, { "label": "Feature Settings > Service > Omni-Channel > Supervisor > Supervisor Configurations", "path": "/lightning/setup/OmniSupervisorConfigSettings/home" }, { "label": "Feature Settings > Service > Omni-Channel > Supervisor > Supervisor Settings", "path": "/lightning/setup/OmniSupervisorSettings/home" }, { "label": "Feature Settings > Service > Partner Contact Centers", "path": "/lightning/setup/PartnerContactCenters/home" }, { "label": "Feature Settings > Service > Proactive Services", "path": "/lightning/setup/ProactiveServices/home" }, { "label": "Feature Settings > Service > Sensitive Data Rules for Enhanced Channels", "path": "/lightning/setup/MessagingSensitiveDataRulesEnhanced/home" }, { "label": "Feature Settings > Service > Service Cloud Einstein > Article Recommendations", "path": "/lightning/setup/EinsteinArticleRecommendations/home" }, { "label": "Feature Settings > Service > Service Cloud Einstein > Einstein Classification", "path": "/lightning/setup/EinsteinCaseClassification/home" }, { "label": "Feature Settings > Service > Service Cloud Einstein > Einstein Conversation Mining", "path": "/lightning/setup/EinsteinConversationMining/home" }, { "label": "Feature Settings > Service > Service Cloud Einstein > Einstein Reply Recommendations", "path": "/lightning/setup/EinsteinReplyRecommendation/home" }, { "label": "Feature Settings > Service > Service Cloud Einstein > Einstein Service Replies for Email", "path": "/lightning/setup/EinsteinGPTEmailGenSetting/home" }, { "label": "Feature Settings > Service > Service Cloud Einstein > Einstein Work Summaries", "path": "/lightning/setup/EinsteinWorkSummaries/home" }, { "label": "Feature Settings > Service > Service Cloud Einstein > Real-Time Translations", "path": "/lightning/setup/EinsteinConversationTranslate/home" }, { "label": "Feature Settings > Service > Service Cloud Einstein > Service AI Grounding", "path": "/lightning/setup/EinsteinGPTGrounding/home" }, { "label": "Feature Settings > Service > Service Cloud Einstein > Write with AI", "path": "/lightning/setup/EinsteinConversationWriteWithAi/home" }, { "label": "Feature Settings > Service > Shift Scheduling > Objectives", "path": "/lightning/setup/FslSchedulingObjective/home" }, { "label": "Feature Settings > Service > Shift Scheduling > Rules", "path": "/lightning/setup/FslSchedulingRule/home" }, { "label": "Feature Settings > Service > Support Processes", "path": "/lightning/setup/CaseProcess/home" }, { "label": "Feature Settings > Service > Support Settings", "path": "/lightning/setup/CaseSettings/home" }, { "label": "Feature Settings > Service > Swarming", "path": "/lightning/setup/CaseSwarming/home" }, { "label": "Feature Settings > Service > Voice > Agentforce Voice Setup", "path": "/lightning/setup/ServiceCloudVoiceAgentforce/home" }, { "label": "Feature Settings > Service > Voice > Amazon Setup", "path": "/lightning/setup/ServiceCloudVoice/home" }, { "label": "Feature Settings > Service > Voice > Call Recording and Transcription", "path": "/lightning/setup/callRecordingTranscription/home" }, { "label": "Feature Settings > Service > Voice > Emergency Calling Services", "path": "/lightning/setup/E911/home" }, { "label": "Feature Settings > Service > Voice > Media Management", "path": "/lightning/setup/MediaManagement/home" }, { "label": "Feature Settings > Service > Voice > Partner Telephony Setup", "path": "/lightning/setup/ServiceCloudVoicePartnerTelephony/home" }, { "label": "Feature Settings > Service > Voice > Quality Management", "path": "/lightning/setup/qualityManagement/home" }, { "label": "Feature Settings > Service > Web-to-Case", "path": "/lightning/setup/CaseWebtocase/home" }, { "label": "Feature Settings > Service > Web-to-Case HTML Generator", "path": "/lightning/setup/CaseWebToCaseHtmlGenerator/home" }, { "label": "Feature Settings > Service > Workforce Engagement Management > Getting Started", "path": "/lightning/setup/WEMGettingStarted/home" }, { "label": "Feature Settings > Skill Settings > Skill Types", "path": "/lightning/setup/SkillType/home" }, { "label": "Feature Settings > Skill Settings > Skills", "path": "/lightning/setup/SkillPage/home" }, { "label": "Feature Settings > Stage Management > Stage Definitions", "path": "/lightning/setup/IndustriesStageDefinitions/home" }, { "label": "Feature Settings > Supplier Management > Supplier Management Settings", "path": "/lightning/setup/SupplierManagementPrefs/home" }, { "label": "Feature Settings > Survey > Customer Lifecycle Maps", "path": "/lightning/setup/CustomerLifecycleMaps/home" }, { "label": "Feature Settings > Survey > Survey Invitation Rules", "path": "/lightning/setup/SurveyInvitationRules/home" }, { "label": "Feature Settings > Survey > Survey Settings", "path": "/lightning/setup/SurveySettings/home" }, { "label": "Feature Settings > Teams Configurations", "path": "/lightning/setup/TeamsConfigurations/home" }, { "label": "Feature Settings > Timeline Settings > Summary", "path": "/lightning/setup/TimelineSummarisationSettings/home" }, { "label": "Feature Settings > Timeline Settings > Timeline", "path": "/lightning/setup/Timeline/home" }, { "label": "Feature Settings > Topics > Topic Assignment Triggers", "path": "/lightning/setup/TopicAssigmentTriggers/home" }, { "label": "Feature Settings > Topics > Topic Triggers", "path": "/lightning/setup/TopicTriggers/home" }, { "label": "Feature Settings > Topics > Topics for Objects", "path": "/lightning/setup/TopicRecords/home" }, { "label": "Feature Settings > Unified Employee License Migration", "path": "/lightning/setup/UnifiedEmployeeMigration/home" }, { "label": "Feature Settings > Usage Management > Usage Management Settings", "path": "/lightning/setup/CoreUsageSetting/home" }, { "label": "Feature Settings > Video Calls > Video Call Configuration", "path": "/lightning/setup/VirtualVisitConfig/home" }, { "label": "Feature Settings > Video Calls > Video Call Settings", "path": "/lightning/setup/VideoVisits/home" }, { "label": "Feature Settings > Visit Settings > Inventory Settings", "path": "/lightning/setup/InventorySettings/home" }, { "label": "Feature Settings > Visit Settings > Visit Calendar Settings", "path": "/lightning/setup/CalendarSyncSettings/home" }, { "label": "Global Consent Manager > Consent Export Settings", "path": "/lightning/setup/GlobalConsentExportStore/home" }, { "label": "Global Consent Manager > Data 360 Stream Settings", "path": "/lightning/setup/GlobalConsentDataCloudStream/home" }, { "label": "Go Accelerate > Solution Deployment Monitoring", "path": "/lightning/setup/SolutionMonitoring/home" }, { "label": "Heroku > About Heroku", "path": "/lightning/setup/AboutHeroku/home" }, { "label": "Heroku > Apps", "path": "/lightning/setup/HerokuApps/home" }, { "label": "Hyperforce Assistant", "path": "/lightning/setup/HyperforceAssistant/home" }, { "label": "Identity > Auth Providers", "path": "/lightning/setup/AuthProviders/home" }, { "label": "Identity > Identity Provider", "path": "/lightning/setup/IdpPage/home" }, { "label": "Identity > Identity Provider Event Log", "path": "/lightning/setup/IdpErrorLog/home" }, { "label": "Identity > Identity Verification", "path": "/lightning/setup/IdentityVerification/home" }, { "label": "Identity > Identity Verification History", "path": "/lightning/setup/VerificationHistory/home" }, { "label": "Identity > Login Flows", "path": "/lightning/setup/LoginFlow/home" }, { "label": "Identity > Login History", "path": "/lightning/setup/OrgLoginHistory/home" }, { "label": "Identity > OAuth and OpenID Connect Settings", "path": "/lightning/setup/OauthOidcSettings/home" }, { "label": "Identity > OAuth Custom Scopes", "path": "/lightning/setup/OauthCustomScope/home" }, { "label": "Identity > Single Sign-On Settings", "path": "/lightning/setup/SingleSignOn/home" }, { "label": "Identity > Token Exchange Handlers", "path": "/lightning/setup/OauthTokenExchangeHandlers/home" }, { "label": "Integration Definitions", "path": "/lightning/setup/IntegrationConfiguration/home" }, { "label": "Integrations > API", "path": "/lightning/setup/WebServices/home" }, { "label": "Integrations > API Catalog > API Catalog", "path": "/lightning/setup/ApiCatalog/home" }, { "label": "Integrations > API Catalog > MCP Servers", "path": "/lightning/setup/McpServer/home" }, { "label": "Integrations > Basic Data Import", "path": "/lightning/setup/BasicDataImport/home" }, { "label": "Integrations > Change Data Capture", "path": "/lightning/setup/CdcObjectEnablement/home" }, { "label": "Integrations > Data Import Wizard", "path": "/lightning/setup/DataManagementDataImporter/home" }, { "label": "Integrations > Data Loader", "path": "/lightning/setup/DataLoader/home" }, { "label": "Integrations > Dataloader.io", "path": "/lightning/setup/DataLoaderIo/home" }, { "label": "Integrations > External Data Sources", "path": "/lightning/setup/ExternalDataSource/home" }, { "label": "Integrations > External Objects", "path": "/lightning/setup/ExternalObjects/home" }, { "label": "Integrations > External Services", "path": "/lightning/setup/ExternalServices/home" }, { "label": "Integrations > MuleSoft > Industry APIs", "path": "/lightning/setup/IndustryAPISetup/home" }, { "label": "Integrations > Named Query API", "path": "/lightning/setup/ApiNamedQuery/home" }, { "label": "Integrations > Platform Events", "path": "/lightning/setup/EventObjects/home" }, { "label": "Integrations > Teams Integration", "path": "/lightning/setup/MicrosoftTeamsIntegration/home" }, { "label": "Lightning Usage", "path": "/lightning/setup/LightningUsageSetup/home" }, { "label": "Marketing Cloud > Assisted Setup > Assistant Home", "path": "/lightning/setup/UnifiedMarketingAssistantHome/home" }, { "label": "Marketing Cloud > Assisted Setup > Basic Settings", "path": "/lightning/setup/UnifiedMarketingBasicSettings/home" }, { "label": "Marketing Cloud > Assisted Setup > Einstein & Agentforce > Agentforce & Gen AI", "path": "/lightning/setup/UnifiedMarketingAgentforceAndGenAi/home" }, { "label": "Marketing Cloud > Assisted Setup > Marketing Cloud Engagement > Connect Data", "path": "/lightning/setup/UmaMarketingCloudEngagement/home" }, { "label": "Marketing Cloud > Assisted Setup > User Access", "path": "/lightning/setup/UnifiedMarketingUserAccess/home" }, { "label": "Marketing Cloud > Marketing Features > Business Units > Business Units", "path": "/lightning/setup/BusinessUnits/home" }, { "label": "Marketing Cloud > Marketing Features > Distributed Marketing and Alerts", "path": "/lightning/setup/DMAlerts/home" }, { "label": "Marketing Cloud > Marketing Features > Unified Engagement History Dashboards", "path": "/lightning/setup/UnifiedEngagementHistoryDashboard/home" }, { "label": "MuleSoft > Anypoint Platform Setup", "path": "/lightning/setup/MulesoftSetup/home" }, { "label": "MuleSoft > Integration Intelligence Setup Assistant", "path": "/lightning/setup/IntegrationIntelligence/home" }, { "label": "MuleSoft > MuleSoft Direct", "path": "/lightning/setup/IntegrationsSetup/home" }, { "label": "MuleSoft > MuleSoft Observability", "path": "/lightning/setup/MulesoftObservability/home" }, { "label": "Notification Builder > Custom Notifications", "path": "/lightning/setup/CustomNotifications/home" }, { "label": "Notification Builder > Notification Delivery Settings", "path": "/lightning/setup/NotificationTypesManager/home" }, { "label": "Objects and Fields > Object Manager", "path": "/lightning/setup/ObjectManager/home" }, { "label": "Objects and Fields > Picklist Value Sets", "path": "/lightning/setup/Picklists/home" }, { "label": "Objects and Fields > Schema Builder", "path": "/lightning/setup/SchemaBuilder/home" }, { "label": "Offline > Briefcase Builder", "path": "/lightning/setup/Briefcase/home" }, { "label": "Privacy Agent > Privacy Agent Settings", "path": "/lightning/setup/PrivacyAgentSettings/home" }, { "label": "Privacy Center > Consent Event Stream", "path": "/lightning/setup/ConsentEventStream/home" }, { "label": "Privacy Center > Portability Log", "path": "/lightning/setup/DsarPolicyLog/home" }, { "label": "Privacy Center > Portability Policy", "path": "/lightning/setup/DsarPolicyManager/home" }, { "label": "Privacy Center > Privacy Policy Settings", "path": "/lightning/setup/DataManagementPolicySettings/home" }, { "label": "Privacy Center > Privacy Request Settings", "path": "/lightning/setup/PrivacyRequestSettings/home" }, { "label": "Process Automation > Approval Processes", "path": "/lightning/setup/ApprovalProcesses/home" }, { "label": "Process Automation > Automation App", "path": "/lightning/setup/ProcessHome/home" }, { "label": "Process Automation > Flow Performance", "path": "/lightning/setup/FlowPerformance/home" }, { "label": "Process Automation > Flows", "path": "/lightning/setup/Flows/home" }, { "label": "Process Automation > Migrate to Flow", "path": "/lightning/setup/MigrateToFlowTool/home" }, { "label": "Process Automation > MuleSoft Composer", "path": "/lightning/setup/MuleSoftComposer/home" }, { "label": "Process Automation > Next Best Action", "path": "/lightning/setup/NextBestAction/home" }, { "label": "Process Automation > Paused And Failed Flow Interviews", "path": "/lightning/setup/Pausedflows/home" }, { "label": "Process Automation > Post Templates", "path": "/lightning/setup/FeedTemplates/home" }, { "label": "Process Automation > Process Automation Settings", "path": "/lightning/setup/WorkflowSettings/home" }, { "label": "Process Automation > Process Builder", "path": "/lightning/setup/ProcessAutomation/home" }, { "label": "Process Automation > Service Catalog > Catalog Eligibility", "path": "/lightning/setup/ServiceCatalogEligibilityRules/home" }, { "label": "Process Automation > Service Catalog > Catalog Fulfillments", "path": "/lightning/setup/Fulfillments/home" }, { "label": "Process Automation > Service Catalog > Catalog Management", "path": "/lightning/setup/ServiceCatalogHome/home" }, { "label": "Process Automation > Service Catalog > Catalog Settings", "path": "/lightning/setup/ServiceCatalogSettings/home" }, { "label": "Process Automation > Service Process Automation > Service Process Definition Settings", "path": "/lightning/setup/ServiceProcessPrefSettings/home" }, { "label": "Process Automation > Service Process Automation > Service Process Studio", "path": "/lightning/setup/ServiceProcessWizardSetup/home" }, { "label": "Process Automation > Workflow Actions > Email Alerts", "path": "/lightning/setup/WorkflowEmails/home" }, { "label": "Process Automation > Workflow Actions > Field Updates", "path": "/lightning/setup/WorkflowFieldUpdates/home" }, { "label": "Process Automation > Workflow Actions > Knowledge Action", "path": "/lightning/setup/WorkflowKnowledgeSubmit/home" }, { "label": "Process Automation > Workflow Actions > Outbound Messages", "path": "/lightning/setup/WorkflowOutboundMessaging/home" }, { "label": "Process Automation > Workflow Actions > Send Actions", "path": "/lightning/setup/SendAction/home" }, { "label": "Process Automation > Workflow Actions > Tasks", "path": "/lightning/setup/WorkflowTasks/home" }, { "label": "Process Automation > Workflow Rules", "path": "/lightning/setup/WorkflowRules/home" }, { "label": "Release Updates", "path": "/lightning/setup/ReleaseUpdates/home" }, { "label": "Sales Cloud Everywhere", "path": "/lightning/setup/SalesCloudEverywhereSettings/home" }, { "label": "Salesforce Foundations", "path": "/lightning/setup/C360ProvisioningSetup/home" }, { "label": "Salesforce Go", "path": "/lightning/setup/SalesforceGo/home" }, { "label": "Salesforce Mobile App", "path": "/lightning/setup/SalesforceMobileAppQuickStart/home" }, { "label": "Scale > Scale Center > Alerts", "path": "/lightning/setup/ScaleCenterAlerts/home" }, { "label": "Scale > Scale Center > Org Overview", "path": "/lightning/setup/ScaleCenterOrgOverview/home" }, { "label": "Scale > Scale Center > Org Performance", "path": "/lightning/setup/Metrics/home" }, { "label": "Scale > Scale Center > Performance Analysis", "path": "/lightning/setup/PerformanceAnalysis/home" }, { "label": "Scale > Scale Center > Scale Insights > ApexGuru Insights", "path": "/lightning/setup/ApexGuruInsights/home" }, { "label": "Scale > Scale Center > Scale Insights > Database Insights", "path": "/lightning/setup/DatabaseInsights/home" }, { "label": "Scale > Scale Center > Scale Insights > Deployment Insights", "path": "/lightning/setup/DeploymentInsights/home" }, { "label": "Scale > Scale Center > Scale Insights > Governor Limit Insights", "path": "/lightning/setup/GovernorLimitsInsights/home" }, { "label": "Scale > Scale Center > Scale Insights > Lightning Experience Insights", "path": "/lightning/setup/LexInsights/home" }, { "label": "Scale > Scale Center > Scale Insights > Report Insights", "path": "/lightning/setup/ReportInsights/home" }, { "label": "Scale > Scale Center > Scale Insights > Search Insights", "path": "/lightning/setup/SearchInsights/home" }, { "label": "Scale > Scale Test > Overview", "path": "/lightning/setup/ScaleTestOverview/home" }, { "label": "Security > Activations", "path": "/lightning/setup/ActivatedIpAddressAndClientBrowsersPage/home" }, { "label": "Security > Audit Trail > Audit Trail Export Dashboard", "path": "/lightning/setup/ExportDashboard/home" }, { "label": "Security > Certificate and Key Management", "path": "/lightning/setup/CertificatesAndKeysManagement/home" }, { "label": "Security > Compliant Data Sharing > Custom Object Settings", "path": "/lightning/setup/CustomObjectSettings/home" }, { "label": "Security > Compliant Data Sharing > General Settings", "path": "/lightning/setup/CDSGeneralSettings/home" }, { "label": "Security > Compliant Data Sharing > Object Enablement Settings", "path": "/lightning/setup/ObjectEnablementSettings/home" }, { "label": "Security > Compliant Data Sharing > Participant Roles", "path": "/lightning/setup/ParticipantRoles/home" }, { "label": "Security > CORS", "path": "/lightning/setup/CorsWhitelistEntries/home" }, { "label": "Security > Delegated Administration", "path": "/lightning/setup/DelegateGroups/home" }, { "label": "Security > Event Monitoring > Event Log File Browser", "path": "/lightning/setup/ElfBrowser/home" }, { "label": "Security > Event Monitoring > Event Monitoring Settings", "path": "/lightning/setup/EventMonitoringSetup/home" }, { "label": "Security > Event Monitoring > Transaction Security Policies", "path": "/lightning/setup/TransactionSecurityNew/home" }, { "label": "Security > Expire All Passwords", "path": "/lightning/setup/SecurityExpirePasswords/home" }, { "label": "Security > Field Accessibility", "path": "/lightning/setup/FieldAccessibility/home" }, { "label": "Security > File Upload and Download Security", "path": "/lightning/setup/FileTypeSetting/home" }, { "label": "Security > Guest User Sharing Rule Access Report", "path": "/lightning/setup/GuestUserAccessVerification/home" }, { "label": "Security > Health Check", "path": "/lightning/setup/HealthCheck/home" }, { "label": "Security > Login Access Policies", "path": "/lightning/setup/LoginAccessPolicies/home" }, { "label": "Security > Named Credentials", "path": "/lightning/setup/NamedCredential/home" }, { "label": "Security > Password Policies", "path": "/lightning/setup/SecurityPolicies/home" }, { "label": "Security > Platform Encryption > Encryption Settings", "path": "/lightning/setup/EncryptionAdvancedSettings/home" }, { "label": "Security > Platform Encryption > Key Management", "path": "/lightning/setup/PlatformEncryptionKeyManagement/home" }, { "label": "Security > Portal Health Check", "path": "/lightning/setup/PortalSecurityReport/home" }, { "label": "Security > Private Connect", "path": "/lightning/setup/PrivateConnect/home" }, { "label": "Security > Remote Site Settings", "path": "/lightning/setup/SecurityRemoteProxy/home" }, { "label": "Security > Session Management", "path": "/lightning/setup/SessionManagementPage/home" }, { "label": "Security > Session Settings", "path": "/lightning/setup/SecuritySession/home" }, { "label": "Security > Sharing Settings", "path": "/lightning/setup/SecuritySharing/home" }, { "label": "Security > Trusted URL and Browser Policy Violations", "path": "/lightning/setup/BrowserPolicyViolations/home" }, { "label": "Security > Trusted URLs", "path": "/lightning/setup/SecurityCspTrustedSite/home" }, { "label": "Security > Trusted URLs for Redirects", "path": "/lightning/setup/SecurityRedirectWhitelistUrl/home" }, { "label": "Security > View Setup Audit Trail", "path": "/lightning/setup/SecurityEvents/home" }, { "label": "Service Cloud Reports", "path": "/lightning/setup/ServiceCloudReportsSetupAssistant/home" }, { "label": "Setup Home", "path": "/lightning/setup/SetupOneHome/home" }, { "label": "Slack > Guided Slack Setup", "path": "/lightning/setup/AutoSlack/home" }, { "label": "Slack > Manage Slack Connection", "path": "/lightning/setup/SlackWorkspaces/home" }, { "label": "Slack > Slack Apps Setup", "path": "/lightning/setup/SlackSetupAssistant/home" }, { "label": "Slack > Slack Channels for Records", "path": "/lightning/setup/SlackRecordChannels/home" }, { "label": "Slack > Specialized Slack Apps > Care Coordination for Slack Settings", "path": "/lightning/setup/CareMgmtSlack/home" }, { "label": "Slack > Specialized Slack Apps > CRM Analytics for Slack", "path": "/lightning/setup/SlackAnalyticsApp/home" }, { "label": "Slack > Specialized Slack Apps > PRM for Slack", "path": "/lightning/setup/SlackSetupForPRM/home" }, { "label": "Slack > Specialized Slack Apps > Sales Cloud For Slack", "path": "/lightning/setup/SlackSetupForSales/home" }, { "label": "Slack > Specialized Slack Apps > Service Cloud for Slack", "path": "/lightning/setup/SlackServiceApp/home" }, { "label": "Slack > Specialized Slack Apps > Slack App Builder", "path": "/lightning/setup/SlackApexCustomApps/home" }, { "label": "Slack > Specialized Slack Apps > System Users Setup", "path": "/lightning/setup/SlackIntegrationUserSetup/home" }, { "label": "Subscription Management > General Settings", "path": "/lightning/setup/SubMgmtGettingStarted/home" }, { "label": "Tableau Next > CRM Analytics Metadata Bridge", "path": "/lightning/setup/AnalyticsMetadataBridgeV2/home" }, { "label": "Tableau Next > Reports Metadata Bridge", "path": "/lightning/setup/OperationalAnalyticsMetadataBridge/home" }, { "label": "Tableau Next > Tableau Next Setup", "path": "/lightning/setup/EasySetup/home" }, { "label": "Unified Messaging > Microsoft Copilot", "path": "/lightning/setup/MSCopilotSetup/home" }, { "label": "Unified Messaging > RCS Messaging > RCS Sender Agents", "path": "/lightning/setup/RcsAgents/home" }, { "label": "Unified Messaging > WhatsApp > Your Numbers", "path": "/lightning/setup/WhatsappPhoneNumbers/home" }, { "label": "User Engagement > Adoption Assistance", "path": "/lightning/setup/AdoptionAssistance/home" }, { "label": "User Engagement > Guidance Center", "path": "/lightning/setup/LearningSetup/home" }, { "label": "User Engagement > Help Menu", "path": "/lightning/setup/HelpMenu/home" }, { "label": "User Engagement > In-App Guidance", "path": "/lightning/setup/Prompts/home" }, { "label": "User Engagement > Motivation", "path": "/lightning/setup/MotivationSetup/home" }, { "label": "User Engagement > Personalized Suggestions", "path": "/lightning/setup/PersonalizedSuggestionsSetup/home" }, { "label": "User Interface > Action Link Templates", "path": "/lightning/setup/ActionLinkGroupTemplates/home" }, { "label": "User Interface > Actions & Recommendations", "path": "/lightning/setup/GuidedActions/home" }, { "label": "User Interface > App Menu", "path": "/lightning/setup/AppMenu/home" }, { "label": "User Interface > Console Settings > Console Workspace Page Loading Preference", "path": "/lightning/setup/DeferRenderingWorkspacePageSetupPage/home" }, { "label": "User Interface > Console Settings > Loaded Console Tab Limit", "path": "/lightning/setup/ConsoleMaxTabCacheSetup/home" }, { "label": "User Interface > Custom Labels", "path": "/lightning/setup/ExternalStrings/home" }, { "label": "User Interface > Density Settings", "path": "/lightning/setup/DensitySetup/home" }, { "label": "User Interface > Global Actions > Global Actions", "path": "/lightning/setup/GlobalActions/home" }, { "label": "User Interface > Global Actions > Publisher Layouts", "path": "/lightning/setup/GlobalPublisherLayouts/home" }, { "label": "User Interface > Icons > Events and Milestones", "path": "/lightning/setup/MilestoneIcons/home" }, { "label": "User Interface > Lightning App Builder", "path": "/lightning/setup/FlexiPageList/home" }, { "label": "User Interface > Lightning Extension", "path": "/lightning/setup/LightningExtension/home" }, { "label": "User Interface > Path Settings", "path": "/lightning/setup/PathAssistantSetupHome/home" }, { "label": "User Interface > Quick Text Settings", "path": "/lightning/setup/LightningQuickTextSettings/home" }, { "label": "User Interface > Record Page Settings", "path": "/lightning/setup/SimpleRecordHome/home" }, { "label": "User Interface > Rename Tabs and Labels", "path": "/lightning/setup/RenameTab/home" }, { "label": "User Interface > Sites and Domains > Custom URLs", "path": "/lightning/setup/DomainSites/home" }, { "label": "User Interface > Sites and Domains > Domains", "path": "/lightning/setup/DomainNames/home" }, { "label": "User Interface > Sites and Domains > Sites", "path": "/lightning/setup/CustomDomain/home" }, { "label": "User Interface > Tabs", "path": "/lightning/setup/CustomTabs/home" }, { "label": "User Interface > Themes and Branding", "path": "/lightning/setup/ThemingAndBranding/home" }, { "label": "User Interface > Translation Workbench > Data Translation Settings", "path": "/lightning/setup/LabelWorkbenchDataTranslationSetup/home" }, { "label": "User Interface > Translation Workbench > Export", "path": "/lightning/setup/LabelWorkbenchExport/home" }, { "label": "User Interface > Translation Workbench > Import", "path": "/lightning/setup/LabelWorkbenchImport/home" }, { "label": "User Interface > Translation Workbench > Override", "path": "/lightning/setup/LabelWorkbenchOverride/home" }, { "label": "User Interface > Translation Workbench > Translate", "path": "/lightning/setup/LabelWorkbenchTranslate/home" }, { "label": "User Interface > Translation Workbench > Translation Language Settings", "path": "/lightning/setup/LabelWorkbenchSetup/home" }, { "label": "User Interface > User Interface", "path": "/lightning/setup/UserInterfaceUI/home" }, { "label": "Users > Analytics Groups", "path": "/lightning/setup/DataAnalyticsGroups/home" }, { "label": "Users > Permission Set Groups", "path": "/lightning/setup/PermSetGroups/home" }, { "label": "Users > Permission Sets", "path": "/lightning/setup/PermSets/home" }, { "label": "Users > Profiles", "path": "/lightning/setup/EnhancedProfiles/home" }, { "label": "Users > Public Groups", "path": "/lightning/setup/PublicGroups/home" }, { "label": "Users > Queues", "path": "/lightning/setup/Queues/home" }, { "label": "Users > Roles", "path": "/lightning/setup/Roles/home" }, { "label": "Users > User Management Settings", "path": "/lightning/setup/UserManagementSettings/home" }, { "label": "Users > User Mappings", "path": "/lightning/setup/UserMapping/home" }, { "label": "Users > Users", "path": "/lightning/setup/ManageUsersLightning/home" }, { "label": "Workflow Services > Batch Management", "path": "/lightning/setup/BatchProcessJobDefinition/home" }, { "label": "Workflow Services > Data Processing Engine", "path": "/lightning/setup/DataProcessingEngine/home" }, { "label": "Workflow Services > Monitor Workflow Services", "path": "/lightning/setup/MonitorWorkflowServices/home" }]);

  // sfInject/content/userManagementUi.js
  function element(doc, tag, className = "", text = null) {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = String(text);
    return node;
  }
  function applySfocTheme(node, theme) {
    if (node) node.setAttribute("data-sfoc-theme", theme === "light" ? "light" : "dark");
    return node;
  }
  var PATHS = {
    user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
    shield: "M12 3l8 3v6c0 5-8 9-8 9S4 17 4 12V6l8-3zM8 12l3 3 5-6",
    group: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6M21 20v-2a6 6 0 0 0-4-5",
    globe: "M21 12a9 9 0 1 0-18 0 9 9 0 0 0 18 0zM3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18z",
    logs: "M4 4h16v16H4zM7 9l3 3-3 3M13 15h4",
    copy: "M9 8h11v13H9zM15 8V3H4v13h5",
    open: "M14 5h5v5M19 5l-8 8M18 14v5H5V6h5",
    key: "M14 8a5 5 0 1 0-10 0 5 5 0 0 0 10 0zM14 8h7M18 8v4M21 8v3",
    close: "M6 6l12 12M6 18L18 6",
    plus: "M12 5v14M5 12h14",
    minus: "M5 12h14",
    refresh: "M20 7v5h-5M20 12a8 8 0 1 0-2 5",
    chevron: "M8 5l7 7-7 7",
    clock: "M21 12a9 9 0 1 0-18 0 9 9 0 0 0 18 0zM12 7v5l3 2",
    check: "M5 12l4 4L19 6",
    warning: "M12 3L2 21h20L12 3zM12 9v5M12 17v1",
    search: "M16 10a6 6 0 1 0-12 0 6 6 0 0 0 12 0zM15 15l6 6",
    mail: "M3 5h18v14H3zM3 5l9 8 9-8"
  };
  function icon(doc, name) {
    const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("sfoc-um-icon");
    const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", PATHS[name] || PATHS.user);
    svg.append(path);
    return svg;
  }
  function button(doc, text, glyph, action, { iconOnly = false, variant = "" } = {}) {
    const b = element(doc, "button", "sfoc-um-button" + (iconOnly ? " sfoc-um-icon-button" : "") + (variant ? " sfoc-um-button--" + variant : ""));
    b.type = "button";
    b.title = text;
    b.setAttribute("aria-label", text);
    if (glyph) b.append(icon(doc, glyph));
    if (!iconOnly) b.append(element(doc, "span", "", text));
    b.addEventListener("click", action);
    return b;
  }
  function link(doc, text, path, glyph = "open") {
    const a = element(doc, "a", "sfoc-um-link");
    a.href = path;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.title = text;
    a.setAttribute("aria-label", text);
    a.append(icon(doc, glyph));
    return a;
  }
  function loading(doc, copy) {
    const box = element(doc, "div", "sfoc-um-loading");
    box.setAttribute("role", "status");
    const spinner = element(doc, "span", "sfoc-setup-palette-spinner");
    spinner.setAttribute("aria-hidden", "true");
    box.append(spinner, element(doc, "span", "", copy.loading));
    return box;
  }
  function errorPanel(doc, copy, reason, retry) {
    const panel = element(doc, "div", "sfoc-um-notice sfoc-um-notice--error");
    panel.setAttribute("role", "alert");
    panel.append(icon(doc, "warning"), element(doc, "span", "", copy.errors[reason] || copy.errors.API_ERROR));
    if (retry) panel.append(button(doc, copy.retry, "refresh", retry));
    return panel;
  }
  function message(doc, text, kind = "info") {
    const node = element(doc, "div", "sfoc-um-notice sfoc-um-notice--" + kind);
    node.setAttribute("role", kind === "error" ? "alert" : "status");
    node.append(icon(doc, kind === "success" ? "check" : "warning"), element(doc, "span", "", text));
    return node;
  }
  function formatUserDate(date, lang, fallback) {
    const ms = Date.parse(date || "");
    return Number.isFinite(ms) ? new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : lang === "en" ? "en-GB" : "es-ES", { dateStyle: "medium", timeStyle: "short" }).format(ms) : fallback;
  }

  // sfInject/content/userPermissionSelector.js
  var key = (id) => String(id || "").slice(0, 15);
  var searchText = (item) => [item.label, item.developerName, item.namespace, ...(item.sources || []).map((s) => s.label)].join(" ").toLocaleLowerCase();
  function createUserPermissionSelector(opts) {
    const { document: doc, copy } = opts;
    const root = element(doc, "section", "sfoc-um-permissions");
    const toolbar = element(doc, "div", "sfoc-um-toolbar");
    const filter = element(doc, "input", "sfoc-um-input");
    filter.type = "search";
    filter.placeholder = copy.search;
    filter.setAttribute("aria-label", copy.assigned + ": " + copy.search);
    const count = element(doc, "span", "sfoc-um-count");
    const assignedList = element(doc, "div", "sfoc-um-permission-list");
    const availableHost = element(doc, "section", "sfoc-um-add-panel");
    availableHost.hidden = true;
    const notice = element(doc, "div");
    const confirmation = element(doc, "div");
    let data = opts.assigned || [];
    let available = [];
    let nextCursor = null;
    const chosen = /* @__PURE__ */ new Map();
    const removals = /* @__PURE__ */ new Set();
    let busy = false;
    let destroyed = false;
    let timer;
    let generation = 0;
    let query = "";
    let addOpen = false;
    const selectedCount = element(doc, "span", "sfoc-um-count");
    const removeButton = button(doc, copy.remove, "minus", () => confirmRemoval(), { variant: "danger" });
    const addButton = button(doc, copy.add, "plus", () => openAdd(), { variant: "primary" });
    const refreshButton = button(doc, copy.refresh, "refresh", () => opts.onRefresh(), { iconOnly: true });
    toolbar.append(filter, count, removeButton, addButton, refreshButton);
    const availableToolbar = element(doc, "div", "sfoc-um-toolbar");
    const availableFilter = element(doc, "input", "sfoc-um-input");
    availableFilter.type = "search";
    availableFilter.maxLength = 100;
    availableFilter.placeholder = copy.search;
    availableFilter.setAttribute("aria-label", copy.available + ": " + copy.search);
    const assignButton = button(doc, copy.assign, "plus", () => mutate(false), { variant: "success" });
    const closeAdd = button(doc, copy.close, "close", () => closeAddPanel(), { iconOnly: true });
    const availableList = element(doc, "div", "sfoc-um-permission-list");
    const more = button(doc, copy.loadMore, "plus", () => searchAvailable(true));
    const availableStatus = element(doc, "div");
    availableToolbar.append(availableFilter, selectedCount, assignButton, closeAdd);
    availableHost.append(element(doc, "h3", "sfoc-um-section-title", copy.available), availableToolbar, availableStatus, availableList, more);
    root.append(toolbar, notice, confirmation, assignedList, availableHost, element(doc, "p", "sfoc-um-hint", copy.effectiveHint));
    const statusLabel = (item) => ({ Updated: copy.updated, Updating: copy.groupUpdating, Outdated: copy.groupOutdated, Failed: copy.groupFailed })[item.status] || item.status;
    function updateActions() {
      removeButton.disabled = busy || !removals.size;
      assignButton.disabled = busy || !chosen.size;
      assignButton.querySelector("span").textContent = copy.assign + (chosen.size ? " " + chosen.size : "");
      assignButton.setAttribute("aria-label", assignButton.textContent);
      assignButton.title = assignButton.textContent;
      selectedCount.textContent = chosen.size ? chosen.size + " " + copy.selected : "";
      removeButton.querySelector("span").textContent = copy.remove + (removals.size ? " " + removals.size : "");
      removeButton.setAttribute("aria-label", removeButton.textContent);
      removeButton.title = removeButton.textContent;
      addButton.disabled = busy;
      refreshButton.disabled = busy;
      more.disabled = busy;
    }
    function itemRow(item, availableSide) {
      const row = element(doc, "div", "sfoc-um-permission-row");
      const checkbox = element(doc, "input");
      checkbox.type = "checkbox";
      const isAlreadyAssigned = availableSide && data.some((a) => a.direct && key(a.id) === key(item.id));
      const blocked = item.blockedReason || (isAlreadyAssigned ? "DUPLICATE" : "");
      const canSelect = availableSide ? !blocked : item.direct && !item.profile;
      checkbox.disabled = busy || !canSelect;
      checkbox.checked = availableSide ? chosen.has(key(item.id)) : removals.has(key(item.id));
      checkbox.setAttribute("aria-label", (availableSide ? copy.assign : copy.remove) + ": " + item.label);
      checkbox.title = canSelect ? item.label : copy.errors[blocked] || copy.inheritedHint;
      checkbox.addEventListener("change", () => {
        if (availableSide) checkbox.checked ? chosen.set(key(item.id), item) : chosen.delete(key(item.id));
        else checkbox.checked ? removals.add(key(item.id)) : removals.delete(key(item.id));
        confirmation.replaceChildren();
        updateActions();
      });
      const text = element(doc, "div", "sfoc-um-permission-text");
      text.append(element(doc, "strong", "", item.label));
      const sources = element(doc, "div", "sfoc-um-tags");
      if (availableSide) {
        if (item.status) sources.append(element(doc, "span", "sfoc-um-tag", statusLabel(item)));
        if (blocked) sources.append(element(doc, "span", "sfoc-um-tag sfoc-um-tag--warning", copy.errors[blocked] || copy.unavailable));
      } else for (const source of item.sources || []) {
        const tag = element(doc, "span", "sfoc-um-tag" + (source.type === "direct" ? " sfoc-um-tag--direct" : ""));
        tag.append(icon(doc, source.type === "group" ? "group" : "shield"), doc.createTextNode(source.type === "direct" ? copy.direct : source.type === "profile" ? copy.viaProfile : copy.viaGroup + ": " + source.label));
        sources.append(tag);
      }
      if (!availableSide && item.status) sources.append(element(doc, "span", "sfoc-um-tag", statusLabel(item)));
      text.append(sources);
      row.append(checkbox, text, link(doc, copy.open + ": " + item.label, opts.openPath(item.id)));
      return row;
    }
    function renderAssigned() {
      const filtered = data.filter((item) => searchText(item).includes(filter.value.toLocaleLowerCase().trim()));
      count.textContent = filtered.length + " / " + data.length;
      assignedList.replaceChildren(...filtered.map((item) => itemRow(item, false)));
      if (!filtered.length) assignedList.append(element(doc, "p", "sfoc-um-empty", copy.emptyAssigned));
      updateActions();
    }
    function renderAvailable() {
      availableList.replaceChildren(...available.map((item) => itemRow(item, true)));
      if (!available.length) availableList.append(element(doc, "p", "sfoc-um-empty", copy.emptyAvailable));
      more.hidden = !nextCursor;
      updateActions();
    }
    async function searchAvailable(append = false) {
      const token = ++generation;
      const cursor = append ? nextCursor : null;
      if (!append) {
        available = [];
        availableList.replaceChildren();
        nextCursor = null;
      }
      availableStatus.replaceChildren(loading(doc, copy));
      more.disabled = true;
      const response = await opts.search({ query, cursor });
      if (destroyed || token !== generation) return;
      availableStatus.replaceChildren();
      if (!response?.ok) {
        availableStatus.append(errorPanel(doc, copy, response?.reason, () => searchAvailable(append)));
        return;
      }
      available = append ? [...available, ...response.items] : response.items;
      nextCursor = response.nextCursor;
      renderAvailable();
    }
    function closeAddPanel() {
      addOpen = false;
      availableHost.hidden = true;
      ++generation;
      clearTimeout(timer);
      addButton.focus();
    }
    function openAdd() {
      addOpen = true;
      availableHost.hidden = false;
      availableFilter.focus();
      if (!available.length) void searchAvailable();
    }
    function confirmRemoval() {
      confirmation.replaceChildren();
      const panel = message(doc, copy.confirmRemove, "warning");
      panel.append(
        element(doc, "p", "sfoc-um-hint", copy.removalHint),
        button(doc, copy.cancel, "close", () => confirmation.replaceChildren()),
        button(doc, copy.remove + " " + removals.size, "minus", () => mutate(true), { variant: "danger" })
      );
      confirmation.append(panel);
      panel.querySelector("button").focus();
    }
    async function mutate(remove) {
      if (busy) return;
      busy = true;
      confirmation.replaceChildren();
      notice.replaceChildren(loading(doc, { ...copy, loading: copy.saving }));
      const selected = remove ? data.filter((i) => removals.has(key(i.id))) : [...chosen.values()];
      const ids = remove ? selected.flatMap((i) => i.assignmentIds) : selected.map((i) => i.id);
      renderAssigned();
      renderAvailable();
      let result;
      try {
        result = await (remove ? opts.remove(ids) : opts.assign(ids));
      } catch {
        result = { ok: false, reason: "API_ERROR" };
      }
      if (destroyed) return;
      busy = false;
      notice.replaceChildren();
      if (!result?.ok) notice.append(errorPanel(doc, copy, result?.reason));
      else {
        notice.append(message(doc, result.partial ? copy.partial : copy.done, result.partial ? "warning" : "success"));
        for (const item of selected) {
          const succeeded = remove ? item.assignmentIds.every((id) => result.results.some((r) => key(r.id) === key(id) && r.ok)) : result.results.some((r) => key(r.id) === key(item.id) && r.ok);
          if (succeeded) {
            chosen.delete(key(item.id));
            removals.delete(key(item.id));
          }
        }
        for (const failure of result.results.filter((r) => !r.ok)) {
          const item = selected.find((i) => key(i.id) === key(failure.id) || i.assignmentIds.some((a) => key(a) === key(failure.id)));
          notice.append(message(doc, (item?.label || failure.id) + ": " + (copy.errors[failure.reason] || copy.errors.API_ERROR), "error"));
        }
      }
      renderAssigned();
      renderAvailable();
    }
    filter.addEventListener("input", renderAssigned);
    availableFilter.addEventListener("input", () => {
      query = availableFilter.value;
      ++generation;
      clearTimeout(timer);
      timer = setTimeout(() => searchAvailable(), 250);
    });
    renderAssigned();
    return {
      element: root,
      update(next, partial = false) {
        data = next;
        renderAssigned();
        if (addOpen) renderAvailable();
        if (partial) notice.replaceChildren(message(doc, copy.partialData, "warning"));
      },
      escape() {
        if (confirmation.childElementCount) {
          confirmation.replaceChildren();
          removeButton.focus();
          return true;
        }
        if (addOpen) {
          closeAddPanel();
          return true;
        }
        return false;
      },
      destroy() {
        destroyed = true;
        ++generation;
        clearTimeout(timer);
      }
    };
  }

  // sfInject/content/userLogsPanel.js
  function userTraceState(trace, now = Date.now()) {
    if (!trace) return "none";
    if (Date.parse(trace.startIso) > now) return "scheduled";
    if (!isUserDebugTraceActive(trace, now)) return "expired";
    return Date.parse(trace.expirationIso) - now < 5 * 6e4 ? "soon" : "active";
  }
  function createUserLogsPanel(doc, initial, copy, handlers, lang) {
    let state = initial;
    let busy = false;
    let destroyed = false;
    const root = element(doc, "section", "sfoc-um-logs");
    const notice = element(doc, "div");
    const confirmation = element(doc, "div");
    const status = element(doc, "div", "sfoc-um-trace-status");
    const details = element(doc, "dl", "sfoc-um-trace-details");
    const form = element(doc, "div", "sfoc-um-log-form");
    const levelLabel = element(doc, "label", "sfoc-um-field", copy.debugLevel);
    const level = element(doc, "select", "sfoc-um-input");
    level.setAttribute("aria-label", copy.debugLevel);
    levelLabel.append(level);
    const durationLabel = element(doc, "label", "sfoc-um-field", copy.duration);
    const duration = element(doc, "select", "sfoc-um-input");
    duration.setAttribute("aria-label", copy.duration);
    for (const n of [15, 30, 60]) {
      const option = element(doc, "option", "", n + " " + copy.minutes);
      option.value = String(n);
      duration.append(option);
    }
    duration.value = "30";
    durationLabel.append(duration);
    const actions = element(doc, "div", "sfoc-um-toolbar");
    const activate = button(doc, copy.activate, "logs", () => run("activate", () => handlers.activate(level.value, +duration.value)), { variant: "success" });
    const renew = button(doc, copy.renew, "refresh", () => run("renew", () => handlers.renew(+duration.value)), { variant: "success" });
    const saveLevel = button(doc, copy.changeLevel, "check", () => run("level", () => handlers.changeLevel(level.value)));
    const disable = button(doc, copy.deactivate, "minus", () => {
      confirmation.replaceChildren();
      const panel = message(doc, copy.confirmDisable, "warning");
      panel.append(button(doc, copy.cancel, "close", () => confirmation.replaceChildren()), button(doc, copy.deactivate, "minus", () => run("delete", handlers.remove), { variant: "danger" }));
      confirmation.append(panel);
      panel.querySelector("button").focus();
    }, { variant: "danger" });
    const openLogs = link(doc, copy.openLogs, handlers.openLogsPath);
    openLogs.append(doc.createTextNode(copy.openLogs));
    const refresh = button(doc, copy.refresh, "refresh", () => handlers.refresh(), { iconOnly: true });
    actions.append(activate, renew, saveLevel, disable, openLogs, refresh);
    form.append(levelLabel, durationLabel);
    root.append(status, details, form, actions, confirmation, notice);
    function render() {
      const flag = state.trace;
      const condition = userTraceState(flag);
      status.className = "sfoc-um-trace-status sfoc-um-trace-status--" + condition;
      status.replaceChildren(icon(doc, condition === "active" ? "check" : condition === "none" ? "logs" : "clock"), element(doc, "strong", "", copy["trace_" + condition]));
      const remaining = !flag ? copy.unavailable : condition === "expired" ? copy.expired : condition === "scheduled" ? copy.notStarted : Math.max(1, Math.ceil((Date.parse(flag.expirationIso) - Date.now()) / 6e4)) + " " + copy.minutes;
      const values = [[copy.start, formatUserDate(flag?.startIso, lang, copy.unavailable)], [copy.expires, formatUserDate(flag?.expirationIso, lang, copy.unavailable)], [copy.remaining, remaining], [copy.traceId, flag?.id || copy.unavailable]];
      details.replaceChildren(...values.map(([label, value]) => {
        const field = element(doc, "div", "sfoc-um-field");
        field.append(element(doc, "dt", "", label), element(doc, "dd", "", value));
        return field;
      }));
      const old = level.value;
      level.replaceChildren(...(state.debugLevels || []).map((l) => {
        const option = element(doc, "option", "", l.label || l.developerName);
        option.value = l.id;
        return option;
      }));
      level.value = (state.debugLevels || []).some((l) => l.id === old) ? old : flag?.debugLevelId || state.debugLevels?.find((l) => l.developerName === state.preferredDebugLevel)?.id || state.debugLevels?.[0]?.id || "";
      activate.hidden = !!flag && ["active", "soon", "scheduled"].includes(condition);
      renew.hidden = !flag;
      saveLevel.hidden = !flag;
      disable.hidden = !flag;
      const maxed = flag && Date.parse(flag.expirationIso) >= Date.parse(flag.startIso) + USER_DEBUG_TRACE_MAX_WINDOW_MS && ["active", "soon"].includes(condition);
      for (const control of [level, duration, activate, renew, saveLevel, disable, refresh]) control.disabled = busy;
      if (!level.value) {
        activate.disabled = true;
        saveLevel.disabled = true;
      }
      renew.disabled ||= !!maxed;
      renew.title = maxed ? copy.errors.MAX_WINDOW : copy.renew;
      root.querySelector("[data-no-levels]")?.remove();
      if (!state.debugLevels?.length) {
        const note = message(doc, copy.noLevels, "warning");
        note.dataset.noLevels = "";
        root.append(note);
      }
      root.querySelector("[data-trace-link]")?.remove();
      if (flag) {
        const a = link(doc, copy.openTrace, "/lightning/setup/ApexDebugLogs/page?address=" + encodeURIComponent("/udd/TraceFlag/editTraceFlag.apexp?Id=" + flag.id));
        a.dataset.traceLink = "";
        a.append(doc.createTextNode(copy.openTrace));
        actions.append(a);
      }
    }
    async function run(name, action) {
      if (busy) return;
      busy = true;
      confirmation.replaceChildren();
      notice.replaceChildren(message(doc, copy.saving));
      render();
      let response;
      try {
        response = await action();
      } catch {
        response = { ok: false, reason: "API_ERROR" };
      }
      if (destroyed) return;
      busy = false;
      notice.replaceChildren(response?.ok ? message(doc, copy.done, "success") : errorPanel(doc, copy, response?.reason));
      render();
    }
    render();
    const timer = setInterval(() => {
      if (!destroyed && !root.hidden && !busy) render();
    }, 15e3);
    return {
      element: root,
      update(data) {
        state = data;
        if (!destroyed) render();
      },
      escape() {
        if (confirmation.childElementCount) {
          confirmation.replaceChildren();
          disable.focus();
          return true;
        }
        return false;
      },
      destroy() {
        destroyed = true;
        clearInterval(timer);
      }
    };
  }

  // sfInject/content/userPublicGroupsPanel.js
  function createUserPublicGroupsPanel(doc, data, copy) {
    const root = element(doc, "section", "sfoc-um-public-groups");
    root.append(element(doc, "h3", "sfoc-um-section-title", copy.groupsIntro));
    const toolbar = element(doc, "div", "sfoc-um-toolbar");
    const filter = element(doc, "input", "sfoc-um-input");
    filter.type = "search";
    filter.placeholder = copy.search;
    filter.setAttribute("aria-label", copy.publicGroups + ": " + copy.search);
    const count = element(doc, "span", "sfoc-um-count");
    const list = element(doc, "div", "sfoc-um-public-list");
    toolbar.append(filter, count);
    root.append(toolbar);
    if (data.partial) root.append(message(doc, copy.partialData, "warning"));
    root.append(list, element(doc, "p", "sfoc-um-hint", copy.groupsScope));
    const render = () => {
      const groups = data.groups.filter((g) => (g.label + " " + g.developerName).toLocaleLowerCase().includes(filter.value.toLocaleLowerCase()));
      count.textContent = groups.length + " / " + data.groups.length;
      list.replaceChildren();
      for (const group of groups) {
        const details = element(doc, "details", "sfoc-um-public-row");
        const summary = element(doc, "summary");
        const title = element(doc, "span", "sfoc-um-permission-text");
        title.append(element(doc, "strong", "", group.label), element(doc, "small", "sfoc-um-muted", group.developerName));
        summary.append(icon(doc, "group"), title, element(doc, "span", "sfoc-um-count", String(group.reasons.length)), icon(doc, "chevron"));
        const paths = element(doc, "div", "sfoc-um-paths");
        for (const reason of group.reasons) {
          const line = element(doc, "div", "sfoc-um-membership");
          line.append(
            element(doc, "strong", "", reason.kind === "direct" ? copy.directMember : reason.kind === "role" ? copy.roleMember : copy.nestedMember),
            element(doc, "p", "", reason.path.map((p) => p.type === "User" ? copy.user : p.label || p.id).join(" \u2192 "))
          );
          paths.append(line);
        }
        const a = link(doc, copy.open + ": " + group.label, "/lightning/setup/PublicGroups/page?address=" + encodeURIComponent("/" + group.id));
        a.append(doc.createTextNode(copy.open));
        paths.append(a);
        details.append(summary, paths);
        list.append(details);
      }
      if (!groups.length) list.append(element(doc, "p", "sfoc-um-empty", copy.emptyGroups));
    };
    filter.addEventListener("input", render);
    render();
    return { element: root };
  }

  // sfInject/content/userManagementCache.js
  function createUserManagementCache() {
    const entries = /* @__PURE__ */ new Map();
    return {
      get(key2, loader) {
        if (entries.has(key2)) return entries.get(key2);
        const promise = Promise.resolve().then(loader).catch((error) => {
          if (entries.get(key2) === promise) entries.delete(key2);
          throw error;
        });
        entries.set(key2, promise);
        return promise;
      },
      invalidate(prefix) {
        for (const key2 of entries.keys()) if (key2.startsWith(prefix)) entries.delete(key2);
      },
      clear() {
        entries.clear();
      }
    };
  }

  // sfInject/content/userManagementStrings.js
  function userManagementCopy(lang) {
    return externalGroup(lang, "userManagement", true);
  }

  // sfInject/content/userLoginMenu.js
  function openUserLoginMenu(doc, { trigger, user, orgId, bridge, copy, onMessage, theme }) {
    const menu = applySfocTheme(element(doc, "div", "sfoc-um-login-menu"), theme);
    menu.dataset.sfocUserOverlay = "login";
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", copy.loginAs);
    menu.tabIndex = -1;
    let closed = false;
    let busy = false;
    trigger.setAttribute("aria-expanded", "true");
    const close = (restore = true) => {
      if (closed) return;
      closed = true;
      doc.removeEventListener("keydown", onKey, true);
      doc.removeEventListener("pointerdown", outside, true);
      menu.remove();
      trigger.setAttribute("aria-expanded", "false");
      if (restore && trigger.isConnected) trigger.focus();
    };
    const outside = (e) => {
      if (!menu.contains(e.target) && !trigger.contains(e.target)) close(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
        return;
      }
      if (e.key === "Tab") {
        close(false);
        return;
      }
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      const buttons = [...menu.querySelectorAll("button:not(:disabled)")];
      const n = buttons.indexOf(doc.activeElement);
      const index = e.key === "Home" ? 0 : e.key === "End" ? buttons.length - 1 : (n + (e.key === "ArrowDown" ? 1 : buttons.length - 1)) % buttons.length;
      buttons[index]?.focus();
    };
    const targets = [["currentTab", copy.loginCurrent], ["newTab", copy.loginNew], ["incognito", copy.loginIncognito]];
    menu.append(loading(doc, copy));
    doc.body.append(menu);
    const rect = trigger.getBoundingClientRect();
    const width = 290;
    const gap = 5;
    menu.style.left = Math.max(8, Math.min(rect.left, doc.documentElement.clientWidth - width - 8)) + "px";
    menu.style.top = Math.max(8, Math.min(rect.bottom + gap, doc.documentElement.clientHeight - 180)) + "px";
    doc.addEventListener("keydown", onKey, true);
    doc.addEventListener("pointerdown", outside, true);
    menu.focus();
    void bridge.loginAvailability(orgId, user.id).then((availability) => {
      if (closed) return;
      menu.replaceChildren();
      for (const [target, label] of targets) {
        const b = button(doc, label, target === "incognito" ? "shield" : "key", async () => {
          if (busy) return;
          busy = true;
          menu.querySelectorAll("button").forEach((node) => {
            node.disabled = true;
          });
          const res = await bridge.loginAs(orgId, user.id, target);
          if (closed) return;
          onMessage?.(res?.ok ? res.authenticationMayBeRequired ? copy.incognitoAuth : copy.loginOpened : copy.errors[res?.reason] || copy.errors.API_ERROR, res?.ok ? "info" : "error");
          close();
        });
        b.setAttribute("role", "menuitem");
        const reason = !user.isActive ? "USER_INACTIVE" : !availability?.ok ? availability?.reason || "API_ERROR" : target === "incognito" && !availability.incognito ? "INCOGNITO_NOT_ENABLED" : "";
        b.disabled = !!reason;
        b.title = reason ? copy.errors[reason] || copy.errors.API_ERROR : target === "incognito" ? copy.incognitoAuth : label;
        menu.append(b);
      }
      menu.querySelector("button:not(:disabled)")?.focus();
    });
    return { close };
  }

  // sfInject/content/userManagementUrls.js
  var USER_ID_RE2 = /^[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?$/;
  function isUserManagementId(value) {
    return USER_ID_RE2.test(String(value || "").trim());
  }
  function salesforceSetupUserPath(userId) {
    return isUserManagementId(userId) ? `/lightning/setup/ManageUsers/page?address=%2F${encodeURIComponent(userId)}` : "";
  }
  function salesforcePermissionSetPath(id) {
    return isUserManagementId(id) ? `/lightning/setup/PermSets/page?address=%2F${encodeURIComponent(id)}` : "";
  }
  function salesforcePermissionSetGroupPath(id) {
    return isUserManagementId(id) ? `/lightning/setup/PermSetGroups/page?address=%2F${encodeURIComponent(id)}` : "";
  }

  // sfInject/content/userManagementModal.js
  var sequence = 0;
  var USER_PERMISSION_PRESETS_KEY = "sfocUserPermissionPresetsV1";
  var permissionPresetIds = (ids, prefix) => [...new Set((Array.isArray(ids) ? ids : []).map((id) => String(id || "").trim()).filter((id) => new RegExp(`^${prefix}[A-Za-z0-9]{12}(?:[A-Za-z0-9]{3})?$`).test(id)))];
  async function loadPermissionPresets(orgId) {
    try {
      const stored = await chrome.storage.local.get(USER_PERMISSION_PRESETS_KEY);
      const raw = stored?.[USER_PERMISSION_PRESETS_KEY]?.[String(orgId)];
      return (Array.isArray(raw) ? raw : []).map((preset) => ({
        name: String(preset?.name || "").trim().slice(0, 60),
        setIds: permissionPresetIds(preset?.setIds, "0PS"),
        groupIds: permissionPresetIds(preset?.groupIds, "0PG")
      })).filter((preset) => preset.name && (preset.setIds.length || preset.groupIds.length));
    } catch {
      return [];
    }
  }
  async function savePermissionPresets(orgId, presets) {
    try {
      const stored = await chrome.storage.local.get(USER_PERMISSION_PRESETS_KEY);
      const all = stored?.[USER_PERMISSION_PRESETS_KEY] && typeof stored[USER_PERMISSION_PRESETS_KEY] === "object" ? { ...stored[USER_PERMISSION_PRESETS_KEY] } : {};
      all[String(orgId)] = presets;
      await chrome.storage.local.set({ [USER_PERMISSION_PRESETS_KEY]: all });
      return true;
    } catch {
      return false;
    }
  }
  function openUserManagementModal(doc, options) {
    const { bridge, orgId, lang } = options;
    const theme = options.theme;
    const copy = userManagementCopy(lang);
    const cache2 = options.cache || createUserManagementCache();
    const cachePrefix = orgId + ":" + options.user.id.slice(0, 15) + ":";
    let user = options.user;
    let activeTab = "summary";
    let closed = false;
    let menu = null;
    const originFocus = doc.activeElement;
    const uid = "sfoc-um-" + ++sequence;
    const resources = /* @__PURE__ */ new Map();
    const views = /* @__PURE__ */ new Map();
    const generations = /* @__PURE__ */ new Map();
    const palette = options.paletteRoot;
    const oldInert = palette?.inert;
    const oldHidden = palette?.getAttribute("aria-hidden");
    if (palette) {
      palette.inert = true;
      palette.setAttribute("aria-hidden", "true");
    }
    const root = applySfocTheme(element(doc, "section", "sfoc-user-modal-layer"), theme);
    const backdrop = element(doc, "div", "sfoc-user-modal-backdrop");
    const dialog = element(doc, "div", "sfoc-user-modal");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", uid + "-title");
    const header = element(doc, "header", "sfoc-um-header");
    const avatar = element(doc, "span", "sfoc-um-avatar");
    avatar.setAttribute("aria-hidden", "true");
    const title = element(doc, "div", "sfoc-um-title");
    const nameRow = element(doc, "div", "sfoc-um-name-row");
    const name = element(doc, "h2");
    name.id = uid + "-title";
    const badge = element(doc, "span", "sfoc-user-badge is-inactive", copy.inactive);
    nameRow.append(name, badge);
    const username = element(doc, "p", "sfoc-um-muted");
    const context = element(doc, "p", "sfoc-um-header-context");
    title.append(nameRow, username, context);
    const actions = element(doc, "div", "sfoc-um-header-actions");
    const noticeHost = element(doc, "div", "sfoc-um-messages");
    const announce = (text, kind = "info") => {
      if (!closed) noticeHost.replaceChildren(message(doc, text, kind));
    };
    const copyValue = async (text) => {
      try {
        await navigator.clipboard.writeText(text);
        announce(copy.copied, "success");
      } catch {
        announce(copy.errors.API_ERROR, "error");
      }
    };
    const copyId = button(doc, copy.copy + " " + copy.userId, "copy", () => copyValue(user.id), { iconOnly: true });
    const openUser = button(doc, copy.open, "open", () => {
      const path = salesforceSetupUserPath(user.id);
      if (path) doc.defaultView.open(path, "_blank", "noopener,noreferrer");
    }, { iconOnly: true });
    const login = button(doc, copy.loginAs, "key", () => {
      if (menu && doc.querySelector('[data-sfoc-user-overlay="login"]')) {
        menu.close();
        menu = null;
        return;
      }
      menu = openUserLoginMenu(doc, { trigger: login, user, orgId, bridge, copy, theme, onMessage: announce });
    });
    login.setAttribute("aria-haspopup", "menu");
    login.setAttribute("aria-expanded", "false");
    const closeButton = button(doc, copy.close, "close", () => close(), { iconOnly: true });
    actions.append(copyId, openUser, login, closeButton);
    header.append(avatar, title, actions);
    const tabs = element(doc, "div", "sfoc-um-tabs");
    tabs.setAttribute("role", "tablist");
    tabs.setAttribute("aria-label", copy.user);
    const body = element(doc, "div", "sfoc-um-body");
    const panels = /* @__PURE__ */ new Map();
    const definitions = [["summary", copy.summary, "user"], ["sets", copy.permissionSets, "shield"], ["groups", copy.permissionGroups, "group"], ["public", copy.publicGroups, "globe"], ["logs", copy.logs, "logs"]];
    for (const [key2, label, glyph] of definitions) {
      const tab = button(doc, label, glyph, () => selectTab(key2));
      tab.className = "sfoc-um-tab";
      tab.id = uid + "-tab-" + key2;
      tab.dataset.tab = key2;
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-controls", uid + "-panel-" + key2);
      const panel = element(doc, "section", "sfoc-um-tabpanel");
      panel.id = uid + "-panel-" + key2;
      panel.tabIndex = 0;
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", tab.id);
      tabs.append(tab);
      panels.set(key2, panel);
      body.append(panel);
    }
    const loaders = {
      summary: () => bridge.details(orgId, user.id),
      sets: () => bridge.permissionSets(orgId, user.id),
      groups: () => bridge.permissionSetGroups(orgId, user.id),
      public: () => bridge.publicGroups(orgId, user.id),
      logs: () => bridge.traces(orgId, user.id)
    };
    function openUserEditDialog() {
      const dialog2 = applySfocTheme(element(doc, "dialog", "sfoc-um-edit-dialog"), theme);
      const form = element(doc, "form", "sfoc-um-edit-form");
      const title2 = element(doc, "h3", "", copy.editUser);
      const fields = [
        ["Email", copy.email, user.email],
        ["Alias", copy.alias, user.alias],
        ["FederationIdentifier", copy.federation, user.federationIdentifier],
        ["LanguageLocaleKey", copy.language, user.language],
        ["LocaleSidKey", copy.locale, user.locale],
        ["TimeZoneSidKey", copy.timeZone, user.timeZone]
      ];
      form.appendChild(title2);
      const PICKLIST_FIELDS = { LanguageLocaleKey: "language", LocaleSidKey: "locale", TimeZoneSidKey: "timeZone" };
      const pickers = /* @__PURE__ */ new Map();
      for (const [name2, label, value] of fields) {
        const field = element(doc, "label", "sfoc-um-field", label);
        const input = element(doc, PICKLIST_FIELDS[name2] ? "select" : "input", "sfoc-um-input");
        input.name = name2;
        if (PICKLIST_FIELDS[name2]) {
          const current = element(doc, "option", "", value || "");
          current.value = value || "";
          input.appendChild(current);
          input.value = value || "";
          pickers.set(name2, { input, value: value || "" });
        } else {
          input.value = value || "";
          input.maxLength = name2 === "Alias" ? 8 : name2 === "Email" ? 80 : 512;
        }
        field.appendChild(input);
        form.appendChild(field);
      }
      void (async () => {
        let result = null;
        try {
          result = await bridge.preferenceOptions(orgId);
        } catch {
          result = null;
        }
        if (!result?.ok || !dialog2.isConnected) return;
        for (const [name2, { input, value }] of pickers) {
          const list = result.options?.[PICKLIST_FIELDS[name2]];
          if (!Array.isArray(list) || !list.length) continue;
          input.replaceChildren();
          const known = /* @__PURE__ */ new Set();
          for (const entry of list) {
            const option = element(doc, "option", "", entry.label || entry.value);
            option.value = entry.value;
            input.appendChild(option);
            known.add(entry.value);
          }
          if (value && !known.has(value)) {
            const keep = element(doc, "option", "", value);
            keep.value = value;
            input.prepend(keep);
          }
          input.value = value || (list[0]?.value ?? "");
        }
      })();
      const actions2 = element(doc, "div", "sfoc-um-toolbar");
      const cancel = button(doc, copy.cancel, "close", () => dialog2.close());
      const save = button(doc, copy.save, "check", () => {
      }, { variant: "primary" });
      save.type = "submit";
      actions2.append(cancel, save);
      form.append(actions2);
      dialog2.append(form);
      doc.body.append(dialog2);
      dialog2.addEventListener("close", () => dialog2.remove());
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const next = Object.fromEntries(fields.map(([name2]) => [name2, String(form.elements[name2]?.value || "").trim()]));
        const changed = Object.fromEntries(Object.entries(next).filter(([name2, value]) => value !== String(user[{ Email: "email", Alias: "alias", FederationIdentifier: "federationIdentifier", LanguageLocaleKey: "language", LocaleSidKey: "locale", TimeZoneSidKey: "timeZone" }[name2]] || "")));
        if (!Object.keys(changed).length) {
          dialog2.close();
          return;
        }
        save.disabled = true;
        const result = await bridge.updateUser(orgId, user.id, changed);
        if (!result?.ok) {
          save.disabled = false;
          announce(copy.errors[result?.reason] || copy.errors.API_ERROR, "error");
          return;
        }
        user = result.user || user;
        renderHeader();
        resources.delete("summary");
        render("summary");
        dialog2.close();
        announce(copy.done, "success");
      });
      dialog2.showModal();
      form.querySelector("input")?.focus();
    }
    function openPasswordDialog() {
      const dialog2 = applySfocTheme(element(doc, "dialog", "sfoc-um-edit-dialog"), theme);
      const form = element(doc, "form", "sfoc-um-edit-form");
      const title2 = element(doc, "h3", "", copy.setPassword);
      const hint = element(doc, "p", "sfoc-um-hint", copy.passwordHint);
      const password = element(doc, "input", "sfoc-um-input");
      password.type = "password";
      password.name = "password";
      password.autocomplete = "new-password";
      password.minLength = 8;
      const confirmation = element(doc, "input", "sfoc-um-input");
      confirmation.type = "password";
      confirmation.name = "confirmation";
      confirmation.autocomplete = "new-password";
      confirmation.minLength = 8;
      const passField = element(doc, "label", "sfoc-um-field", copy.password);
      passField.appendChild(password);
      const confirmField = element(doc, "label", "sfoc-um-field", copy.passwordConfirm);
      confirmField.appendChild(confirmation);
      const actions2 = element(doc, "div", "sfoc-um-toolbar");
      const cancel = button(doc, copy.cancel, "close", () => dialog2.close());
      const save = button(doc, copy.save, "check", () => {
      }, { variant: "danger" });
      save.type = "submit";
      actions2.append(cancel, save);
      form.append(title2, hint, passField, confirmField, actions2);
      dialog2.append(form);
      doc.body.append(dialog2);
      dialog2.addEventListener("close", () => dialog2.remove());
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (password.value.length < 8 || password.value !== confirmation.value) {
          announce(copy.passwordMismatch, "error");
          return;
        }
        save.disabled = true;
        const result = await bridge.setPassword(orgId, user.id, password.value);
        password.value = "";
        confirmation.value = "";
        if (!result?.ok) {
          save.disabled = false;
          announce(copy.errors[result?.reason] || copy.errors.API_ERROR, "error");
          return;
        }
        dialog2.close();
        announce(copy.passwordChanged, "success");
      });
      dialog2.showModal();
      password.focus();
    }
    function createPermissionPresetControls() {
      const card = element(doc, "section", "sfoc-um-card");
      const title2 = element(doc, "h3", "sfoc-um-section-title");
      title2.append(icon(doc, "shield"), doc.createTextNode(copy.permissionPresets));
      const select = element(doc, "select", "sfoc-um-input");
      select.setAttribute("aria-label", copy.permissionPresets);
      const actions2 = element(doc, "div", "sfoc-um-toolbar");
      const save = button(doc, copy.savePreset, "plus", () => void saveCurrent());
      const apply = button(doc, copy.applyPreset, "check", () => void applyCurrent(), { variant: "primary" });
      actions2.append(save, apply);
      card.append(title2, select, actions2, element(doc, "p", "sfoc-um-hint", copy.permissionPresetsHint));
      let presets = [];
      const renderPresets = () => {
        select.replaceChildren();
        if (!presets.length) select.appendChild(element(doc, "option", "", copy.noPermissionPresets));
        else for (const preset of presets) {
          const option = element(doc, "option", "", `${preset.name} (${preset.setIds.length + preset.groupIds.length})`);
          option.value = preset.name;
          select.appendChild(option);
        }
        apply.disabled = !presets.length;
      };
      const refreshPresets = async () => {
        presets = await loadPermissionPresets(orgId);
        renderPresets();
      };
      const saveCurrent = async () => {
        const name2 = String(doc.defaultView?.prompt(copy.permissionPresetName) || "").trim().slice(0, 60);
        if (!name2) return;
        save.disabled = true;
        const [sets, groups] = await Promise.all([bridge.permissionSets(orgId, user.id), bridge.permissionSetGroups(orgId, user.id)]);
        save.disabled = false;
        if (!sets?.ok || !groups?.ok) {
          announce(copy.errors.API_ERROR, "error");
          return;
        }
        const preset = {
          name: name2,
          setIds: permissionPresetIds((sets.assigned || []).filter((item) => item.direct && !item.profile).map((item) => item.id), "0PS"),
          groupIds: permissionPresetIds((groups.assigned || []).filter((item) => item.direct).map((item) => item.id), "0PG")
        };
        if (!preset.setIds.length && !preset.groupIds.length) {
          announce(copy.permissionPresetEmpty, "warning");
          return;
        }
        presets = [...presets.filter((item) => item.name !== name2), preset];
        if (!await savePermissionPresets(orgId, presets)) {
          announce(copy.errors.API_ERROR, "error");
          return;
        }
        renderPresets();
        select.value = name2;
        announce(copy.permissionPresetSaved, "success");
      };
      const applyCurrent = async () => {
        const preset = presets.find((item) => item.name === select.value);
        if (!preset) return;
        if (!doc.defaultView?.confirm(copy.applyPresetConfirm.replace("{name}", preset.name))) return;
        apply.disabled = true;
        const responses = await Promise.all([
          preset.setIds.length ? bridge.assignPermissionSets(orgId, user.id, preset.setIds) : { ok: true, results: [] },
          preset.groupIds.length ? bridge.assignGroups(orgId, user.id, preset.groupIds) : { ok: true, results: [] }
        ]);
        apply.disabled = false;
        for (const key2 of ["sets", "groups"]) {
          cache2.invalidate(cachePrefix + key2);
          generations.set(key2, (generations.get(key2) || 0) + 1);
          resources.delete(key2);
        }
        if (activeTab === "sets" || activeTab === "groups") await load(activeTab);
        const partial = responses.some((response) => !response?.ok || response.partial);
        announce(partial ? copy.partial : copy.permissionPresetApplied, partial ? "warning" : "success");
      };
      void refreshPresets();
      return card;
    }
    function renderHeader() {
      avatar.textContent = (user.name || user.username || "?").slice(0, 1).toUpperCase();
      name.textContent = user.name || user.username || user.id;
      username.textContent = user.username || copy.unavailable;
      badge.hidden = user.isActive;
      login.disabled = !user.isActive;
      login.title = user.isActive ? copy.loginAs : copy.errors.USER_INACTIVE;
      context.replaceChildren(icon(doc, "shield"), element(doc, "span", "", user.profileName || copy.unavailable), icon(doc, "group"), element(doc, "span", "", user.roleName || copy.noRole));
    }
    function renderSummary() {
      const grid = element(doc, "div", "sfoc-um-summary");
      const date = (value) => formatUserDate(value, lang, copy.unavailable);
      const sections = [
        [copy.identity, "user", [[copy.name, user.name], [copy.username, user.username, true], [copy.email, user.email, true], [copy.alias, user.alias], [copy.federation, user.federationIdentifier], [copy.userId, user.id, true]]],
        [copy.organization, "shield", [[copy.profile, user.profileName], [copy.role, user.roleName], [copy.userType, user.userType], [copy.lastLogin, date(user.lastLoginDate)], [copy.created, date(user.createdDate)]]],
        [copy.preferences, "globe", [[copy.language, user.language], [copy.locale, user.locale], [copy.timeZone, user.timeZone]]]
      ];
      for (const [heading, glyph, fields] of sections) {
        const card = element(doc, "section", "sfoc-um-card");
        const h = element(doc, "h3", "sfoc-um-section-title");
        h.append(icon(doc, glyph), doc.createTextNode(heading));
        const dl = element(doc, "dl", "sfoc-um-fields");
        for (const [label, value, canCopy] of fields) {
          const field = element(doc, "div", "sfoc-um-field");
          const row = element(doc, "dd", "sfoc-um-value");
          row.append(element(doc, "span", "", value || copy.unavailable));
          if (canCopy && value) row.append(button(doc, copy.copy + ": " + label, "copy", () => copyValue(value), { iconOnly: true }));
          field.append(element(doc, "dt", "", label), row);
          dl.append(field);
        }
        card.append(h, dl);
        grid.append(card);
      }
      const admin = element(doc, "section", "sfoc-um-card");
      const adminTitle = element(doc, "h3", "sfoc-um-section-title");
      adminTitle.append(icon(doc, "shield"), doc.createTextNode(copy.administration));
      const adminActions = element(doc, "div", "sfoc-um-toolbar sfoc-um-admin-actions");
      adminActions.append(
        button(doc, copy.editUser, "user", openUserEditDialog),
        button(doc, copy.setPassword, "key", openPasswordDialog, { variant: "danger" }),
        button(doc, copy.analyzePermissions, "shield", async () => {
          const result = await bridge.openPermissionAnalysis(orgId, user.id);
          if (!result?.ok) announce(copy.errors[result?.reason] || copy.errors.API_ERROR, "error");
        }, { variant: "primary" })
      );
      admin.append(adminTitle, adminActions, element(doc, "p", "sfoc-um-hint", copy.securityTokenHint));
      grid.append(admin, createPermissionPresetControls());
      return grid;
    }
    async function load(key2, force = false) {
      if (closed) return;
      const state = resources.get(key2);
      if (!force && (state?.status === "loading" || state?.status === "ready")) return;
      if (force) cache2.invalidate(cachePrefix + key2);
      const generation = (generations.get(key2) || 0) + 1;
      generations.set(key2, generation);
      resources.set(key2, { status: "loading", data: state?.data });
      render(key2);
      try {
        const data = await cache2.get(cachePrefix + key2, async () => {
          const res = await loaders[key2]();
          if (!res?.ok) throw Object.assign(new Error(), { reason: res?.reason || "API_ERROR" });
          return res;
        });
        if (closed || generations.get(key2) !== generation) return;
        resources.set(key2, { status: "ready", data });
        if (key2 === "summary") {
          user = data.user;
          renderHeader();
        }
      } catch (error) {
        if (closed || generations.get(key2) !== generation) return;
        resources.set(key2, { status: "error", reason: error.reason || "API_ERROR" });
      }
      render(key2);
    }
    async function permissionMutation(key2, remove, ids) {
      const fn = key2 === "groups" ? remove ? bridge.removeGroups : bridge.assignGroups : remove ? bridge.removePermissionSets : bridge.assignPermissionSets;
      const result = await fn(orgId, user.id, ids);
      if (closed) return result;
      if (result?.ok) {
        for (const related of ["sets", "groups"]) {
          cache2.invalidate(cachePrefix + related);
          generations.set(related, (generations.get(related) || 0) + 1);
          resources.delete(related);
        }
        await load(key2);
        if (activeTab !== key2 && ["sets", "groups"].includes(activeTab)) await load(activeTab);
      }
      return result;
    }
    async function traceMutation(fn) {
      const result = await fn();
      if (result?.ok && !closed) await load("logs", true);
      return result;
    }
    function render(key2) {
      if (closed) return;
      const panel = panels.get(key2);
      const state = resources.get(key2);
      if (key2 === "summary") {
        panel.replaceChildren(renderSummary());
        if (state?.status === "error") panel.prepend(errorPanel(doc, copy, state.reason, () => load(key2, true)));
        return;
      }
      if (!state || state.status === "loading") {
        if (!views.has(key2)) panel.replaceChildren(loading(doc, copy));
        return;
      }
      if (state.status === "error") {
        panel.replaceChildren(errorPanel(doc, copy, state.reason, () => load(key2, true)));
        return;
      }
      const data = state.data;
      if (key2 === "sets" || key2 === "groups") {
        if (!views.has(key2)) views.set(key2, createUserPermissionSelector({
          document: doc,
          copy,
          assigned: data.assigned,
          openPath: key2 === "groups" ? salesforcePermissionSetGroupPath : salesforcePermissionSetPath,
          search: ({ query, cursor }) => bridge.availablePermissions(orgId, user.id, key2, query, cursor),
          onRefresh: () => load(key2, true),
          assign: (ids) => permissionMutation(key2, false, ids),
          remove: (ids) => permissionMutation(key2, true, ids)
        }));
        else views.get(key2).update(data.assigned, data.partial);
        if (data.partial) announce(copy.partialData, "warning");
      }
      if (key2 === "public") views.set(key2, createUserPublicGroupsPanel(doc, data, copy));
      if (key2 === "logs") {
        if (!views.has(key2)) views.set(key2, createUserLogsPanel(doc, data, copy, {
          activate: (debugLevelId, minutes) => traceMutation(() => bridge.createTrace(orgId, user.id, { debugLevelId, minutes })),
          renew: (minutes) => traceMutation(() => bridge.extendTrace(orgId, user.id, resources.get("logs").data.trace.id, minutes)),
          changeLevel: (debugLevelId) => traceMutation(() => bridge.updateTrace(orgId, user.id, { traceFlagId: resources.get("logs").data.trace.id, debugLevelId })),
          remove: () => traceMutation(() => bridge.deleteTrace(orgId, user.id, resources.get("logs").data.trace.id)),
          refresh: () => load(key2, true),
          openLogsPath: buildSfocQuickLinkUrl("DebugLogBrowser", orgId)
        }, lang));
        else views.get(key2).update(data);
      }
      const view = views.get(key2);
      if (panel.firstChild !== view.element) panel.replaceChildren(view.element);
    }
    function selectTab(key2) {
      activeTab = key2;
      for (const tab of tabs.children) {
        const selected = tab.dataset.tab === key2;
        tab.setAttribute("aria-selected", String(selected));
        tab.tabIndex = selected ? 0 : -1;
      }
      for (const [name2, panel] of panels) panel.hidden = name2 !== key2;
      void load(key2);
    }
    function close() {
      if (closed) return;
      closed = true;
      menu?.close(false);
      for (const view of views.values()) view.destroy?.();
      doc.removeEventListener("keydown", onKey, true);
      root.remove();
      if (palette) {
        palette.inert = !!oldInert;
        if (oldHidden == null) palette.removeAttribute("aria-hidden");
        else palette.setAttribute("aria-hidden", oldHidden);
      }
      options.onClose?.();
      if (originFocus?.isConnected) originFocus.focus();
    }
    function onKey(e) {
      if (doc.querySelector('[data-sfoc-user-overlay="login"]')) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!views.get(activeTab)?.escape?.()) close();
        return;
      }
      if (e.target.closest?.('[role="tablist"]') === tabs && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        const keys = definitions.map(([key2]) => key2);
        const index = e.key === "Home" ? 0 : e.key === "End" ? keys.length - 1 : (keys.indexOf(activeTab) + (e.key === "ArrowRight" ? 1 : keys.length - 1)) % keys.length;
        selectTab(keys[index]);
        tabs.querySelector('[data-tab="' + keys[index] + '"]').focus();
      }
      if (e.key === "Tab") {
        const nodes = [...dialog.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href], summary, [tabindex="0"]')].filter((n) => !n.closest("[hidden]") && n.getClientRects().length);
        const first = nodes[0];
        const last = nodes.at(-1);
        if (e.shiftKey && (doc.activeElement === first || !dialog.contains(doc.activeElement))) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && (doc.activeElement === last || !dialog.contains(doc.activeElement))) {
          e.preventDefault();
          first?.focus();
        }
      }
    }
    const refresh = button(doc, copy.refresh, "refresh", () => load(activeTab, true), { iconOnly: true });
    actions.insertBefore(refresh, closeButton);
    backdrop.addEventListener("click", close);
    dialog.append(header, tabs, noticeHost, body);
    root.append(backdrop, dialog);
    doc.body.append(root);
    doc.addEventListener("keydown", onKey, true);
    renderHeader();
    selectTab("summary");
    render("summary");
    requestAnimationFrame(() => {
      if (!closed) closeButton.focus();
    });
    return { close };
  }

  // shared/versionTarget.js
  var VERSION_TARGET_KEYS = Object.freeze([
    "minVersion",
    "minExtensionVersion",
    "maxVersion",
    "maxExtensionVersion",
    "versions",
    "excludeVersions"
  ]);
  function parseVersionParts(raw) {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return [];
    return trimmed.split(".").map((part) => {
      const match = /^(\d+)/.exec(part);
      return match ? Number(match[1]) : 0;
    });
  }
  function compareExtensionVersions(a, b) {
    const partsA = parseVersionParts(a);
    const partsB = parseVersionParts(b);
    if (!partsA.length && !partsB.length) return 0;
    if (!partsA.length) return -1;
    if (!partsB.length) return 1;
    const len = Math.max(partsA.length, partsB.length);
    for (let i = 0; i < len; i++) {
      const va = partsA[i] ?? 0;
      const vb = partsB[i] ?? 0;
      if (va < vb) return -1;
      if (va > vb) return 1;
    }
    return 0;
  }
  function getExtensionVersion() {
    try {
      if (typeof chrome !== "undefined" && typeof chrome.runtime?.getManifest === "function") {
        return String(chrome.runtime.getManifest().version || "").trim();
      }
    } catch {
    }
    return "";
  }
  function parseVersionList(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (const item of raw) {
      if (typeof item !== "string") continue;
      const v = item.trim();
      if (v) out.push(v);
    }
    return out;
  }
  function parseVersionTarget(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const o = (
      /** @type {Record<string, unknown>} */
      raw
    );
    const minRaw = typeof o.minVersion === "string" ? o.minVersion : typeof o.minExtensionVersion === "string" ? o.minExtensionVersion : "";
    const maxRaw = typeof o.maxVersion === "string" ? o.maxVersion : typeof o.maxExtensionVersion === "string" ? o.maxExtensionVersion : "";
    const minVersion = minRaw.trim();
    const maxVersion = maxRaw.trim();
    const versions = parseVersionList(o.versions);
    const excludeVersions = parseVersionList(o.excludeVersions);
    if (!minVersion && !maxVersion && !versions.length && !excludeVersions.length) return null;
    return {
      ...minVersion ? { minVersion } : {},
      ...maxVersion ? { maxVersion } : {},
      ...versions.length ? { versions } : {},
      ...excludeVersions.length ? { excludeVersions } : {}
    };
  }
  function matchesVersionTarget(target, extensionVersion) {
    if (!target) return true;
    const current = String(extensionVersion || "").trim();
    if (!current) return true;
    if (target.excludeVersions?.length) {
      for (const excluded of target.excludeVersions) {
        if (compareExtensionVersions(current, excluded) === 0) return false;
      }
    }
    if (target.versions?.length) {
      let found = false;
      for (const allowed of target.versions) {
        if (compareExtensionVersions(current, allowed) === 0) {
          found = true;
          break;
        }
      }
      if (!found) return false;
    }
    if (target.minVersion && compareExtensionVersions(current, target.minVersion) < 0) {
      return false;
    }
    if (target.maxVersion && compareExtensionVersions(current, target.maxVersion) > 0) {
      return false;
    }
    return true;
  }

  // shared/featureControls.js
  var FEATURE_CONTROL_MODES = Object.freeze([
    "comparator",
    "development",
    "analysis",
    "monitoring",
    "manifests"
  ]);
  var FEATURE_CONTROL_ACTIONS = Object.freeze([
    "deploy",
    "retrieve",
    "compare_run",
    "apex_test_run",
    "anonymous_apex_execute",
    "quick_edit_save",
    "dml_execute",
    "rest_write",
    "bulk_job_create",
    "bulk_import",
    "streaming_subscribe",
    "event_monitor_subscribe",
    "ai_org_query"
  ]);
  var DEFAULT_FEATURE_CONTROLS = Object.freeze({
    version: 1,
    rootVersionTarget: null,
    global: null,
    modes: {},
    tools: {},
    metadataTypes: {},
    actions: {}
  });
  var VALID_SEVERITIES = /* @__PURE__ */ new Set(["info", "warn", "error"]);
  function parseFeatureControlMessage(raw) {
    let value = raw;
    if (typeof value === "string") {
      try {
        value = JSON.parse(value);
      } catch {
        return null;
      }
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const o = (
      /** @type {Record<string, unknown>} */
      value
    );
    const es = typeof o.es === "string" ? o.es.trim() : "";
    const en = typeof o.en === "string" ? o.en.trim() : "";
    if (!es && !en) return null;
    const severityRaw = typeof o.severity === "string" ? o.severity : "warn";
    const severity = VALID_SEVERITIES.has(severityRaw) ? (
      /** @type {FeatureControlSeverity} */
      severityRaw
    ) : "warn";
    const url = typeof o.url === "string" && o.url.trim() ? o.url.trim() : void 0;
    return {
      es: es || en,
      en: en || es,
      severity,
      blocking: o.blocking === true,
      ...url ? { url } : {}
    };
  }
  function configAppliesToVersion(config, extensionVersion) {
    if (!config) return false;
    const version = extensionVersion ?? getExtensionVersion();
    return matchesVersionTarget(config.rootVersionTarget ?? null, version);
  }
  function entryAppliesToVersion(entry, extensionVersion) {
    if (!entry) return false;
    const version = extensionVersion ?? getExtensionVersion();
    return matchesVersionTarget(entry.versionTarget, version);
  }
  function parseFeatureControlEntry(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const o = (
      /** @type {Record<string, unknown>} */
      raw
    );
    const message2 = parseFeatureControlMessage(o.message);
    const versionTarget = parseVersionTarget(o);
    return {
      ...o.hidden === true ? { hidden: true } : {},
      ...message2 ? { message: message2 } : {},
      ...versionTarget ? { versionTarget } : {}
    };
  }
  function parseFeatureControlActionEntry(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const o = (
      /** @type {Record<string, unknown>} */
      raw
    );
    const message2 = parseFeatureControlMessage(o.message);
    const versionTarget = parseVersionTarget(o);
    return {
      ...o.disabled === true ? { disabled: true } : {},
      ...message2 ? { message: message2 } : {},
      ...versionTarget ? { versionTarget } : {}
    };
  }
  function parseEntryMap(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out = (
      /** @type {Record<string, FeatureControlEntry>} */
      {}
    );
    for (const [key2, value] of Object.entries(raw)) {
      if (!key2) continue;
      const entry = parseFeatureControlEntry(value);
      if (entry.hidden || entry.message) out[key2] = entry;
    }
    return out;
  }
  function parseActionMap(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out = (
      /** @type {Record<string, FeatureControlActionEntry>} */
      {}
    );
    for (const [key2, value] of Object.entries(raw)) {
      if (!key2) continue;
      const entry = parseFeatureControlActionEntry(value);
      if (entry.disabled || entry.message) out[key2] = entry;
    }
    return out;
  }
  function parseFeatureControlsPayload(raw, _opts = {}) {
    let value = raw;
    if (typeof value === "string") {
      try {
        value = JSON.parse(value);
      } catch {
        return { ...DEFAULT_FEATURE_CONTROLS, modes: {}, tools: {}, metadataTypes: {}, actions: {} };
      }
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return { ...DEFAULT_FEATURE_CONTROLS, modes: {}, tools: {}, metadataTypes: {}, actions: {} };
    }
    const o = (
      /** @type {Record<string, unknown>} */
      value
    );
    const rootVersionTarget = parseVersionTarget(o);
    let global = null;
    if (o.global && typeof o.global === "object" && !Array.isArray(o.global)) {
      const g = (
        /** @type {Record<string, unknown>} */
        o.global
      );
      const globalEntry = parseFeatureControlEntry(g);
      if (globalEntry.message) {
        global = {
          message: globalEntry.message,
          ...globalEntry.versionTarget ? { versionTarget: globalEntry.versionTarget } : {}
        };
      }
    }
    return {
      version: typeof o.version === "number" ? o.version : 1,
      ...rootVersionTarget ? { rootVersionTarget } : {},
      global,
      modes: parseEntryMap(o.modes),
      tools: parseEntryMap(o.tools),
      metadataTypes: parseEntryMap(o.metadataTypes),
      actions: parseActionMap(o.actions)
    };
  }
  function isModeVisible(config, mode, extensionVersion) {
    if (!config || !mode || !configAppliesToVersion(config, extensionVersion)) return true;
    const entry = config.modes[mode];
    if (!entryAppliesToVersion(entry, extensionVersion)) return true;
    return entry.hidden !== true;
  }
  function isToolVisible(config, tool, extensionVersion) {
    if (!config || !tool || !configAppliesToVersion(config, extensionVersion)) return true;
    const entry = config.tools[tool];
    if (!entryAppliesToVersion(entry, extensionVersion)) return true;
    return entry.hidden !== true;
  }

  // shared/featureControlsCache.js
  var FEATURE_CONTROLS_STORAGE_KEY = "sfocFeatureControlsCache";
  var memoryCache = null;
  async function readFeatureControlsCache() {
    if (memoryCache) return memoryCache;
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        const result = await chrome.storage.local.get(FEATURE_CONTROLS_STORAGE_KEY);
        const raw = result[FEATURE_CONTROLS_STORAGE_KEY];
        if (raw) {
          memoryCache = parseFeatureControlsPayload(raw);
          return memoryCache;
        }
      }
    } catch {
    }
    return { ...DEFAULT_FEATURE_CONTROLS, modes: {}, tools: {}, metadataTypes: {}, actions: {} };
  }

  // sfInject/content/setupCommandPaletteUtils.js
  var DEFAULT_SETUP_COMMAND_PALETTE_SHORTCUT = "Ctrl+K";
  var MODIFIER_ORDER = ["Ctrl", "Alt", "Shift"];
  function normalizeSetupCommandPaletteShortcut(value) {
    const raw = String(value || "").trim();
    const parts = raw.split("+").map((part) => part.trim()).filter(Boolean);
    if (parts.length < 2 || parts.length > 4) return DEFAULT_SETUP_COMMAND_PALETTE_SHORTCUT;
    const key2 = parts.pop();
    const modifiers = new Set(parts.map((part) => part.toLowerCase()));
    if (!/^[a-z0-9]$/i.test(key2) || !modifiers.has("ctrl") || modifiers.size !== parts.length) {
      return DEFAULT_SETUP_COMMAND_PALETTE_SHORTCUT;
    }
    const normalized = MODIFIER_ORDER.filter((modifier) => modifiers.has(modifier.toLowerCase()));
    return [...normalized, key2.toUpperCase()].join("+");
  }
  function shortcutFromKeyboardEvent(event) {
    const key2 = String(event?.key || "").toUpperCase();
    if (!/^[A-Z0-9]$/.test(key2)) return "";
    const modifiers = [];
    if (event.ctrlKey || event.metaKey) modifiers.push("Ctrl");
    if (event.altKey) modifiers.push("Alt");
    if (event.shiftKey) modifiers.push("Shift");
    return modifiers.length ? [...modifiers, key2].join("+") : "";
  }
  function isSetupCommandPaletteShortcut(event, shortcut) {
    if (!event || event.isComposing) return false;
    const target = normalizeSetupCommandPaletteShortcut(shortcut);
    const actual = shortcutFromKeyboardEvent(event);
    return actual === target;
  }
  function normalizePaletteSearch(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().trim();
  }
  function filterSetupCommandPaletteEntries(entries, query, limit = 60) {
    const terms = normalizePaletteSearch(query).split(/\s+/).filter(Boolean);
    return (Array.isArray(entries) ? entries : []).map((entry) => ({
      ...entry,
      searchText: normalizePaletteSearch(`${entry.label || ""} ${entry.detail || ""}`),
      rankingText: normalizePaletteSearch(entry.searchLabel || entry.label || "")
    })).filter((entry) => terms.every((term) => entry.searchText.includes(term))).sort((a, b) => {
      const aOrder = Number.isFinite(a.order) ? a.order : Number.MAX_SAFE_INTEGER;
      const bOrder = Number.isFinite(b.order) ? b.order : Number.MAX_SAFE_INTEGER;
      const aStarts = terms.length && a.rankingText.startsWith(terms[0]) ? 0 : 1;
      const bStarts = terms.length && b.rankingText.startsWith(terms[0]) ? 0 : 1;
      return aOrder - bOrder || aStarts - bStarts || String(a.label).localeCompare(String(b.label), "es");
    }).slice(0, limit);
  }

  // sfInject/content/setupCommandPalette.js
  var INTEGRATION_ID7 = "setupCommandPalette";
  var ROOT_ID = "sfoc-setup-command-palette";
  var MAX_RESULTS = 60;
  function copyFor(lang) {
    return externalGroup(lang, "setupPalette");
  }
  function humanize(value) {
    return String(value || "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2");
  }
  function setupEntries(copy) {
    return SETUP_PALETTE_PAGES.flatMap((item) => {
      const path = String(item?.path || "");
      const label = String(item?.label || "").trim();
      if (!path || !label) return [];
      return [{
        kind: "setup",
        order: 3,
        group: copy.setup,
        label,
        detail: path,
        path
      }];
    });
  }
  function getVisibleSetupPaletteToolIds(config) {
    if (!config) return [];
    return Object.keys(SFOC_TOOL_MODES).filter(
      (toolId) => isModeVisible(config, SFOC_TOOL_MODES[toolId]) && isToolVisible(config, toolId)
    );
  }
  function sfocEntries(copy, featureControls) {
    return getVisibleSetupPaletteToolIds(featureControls).map((toolId) => ({
      kind: "tool",
      order: 2,
      group: copy.tools,
      label: humanize(toolId),
      detail: toolId,
      toolId
    }));
  }
  function quickLinkEntries(copy, links) {
    return (Array.isArray(links) ? links : []).flatMap((link2) => {
      if (!link2 || typeof link2 !== "object") return [];
      if (link2.type === "sfoc") return [];
      const label = String(link2.label || "").trim();
      if (!label) return [];
      const path = String(link2.url || "");
      return buildCustomQuickLinkUrl(path) ? [{ kind: "setup", order: 0, group: copy.quickLinks, label, detail: path, path }] : [];
    });
  }
  function scriptEntries(copy, scripts = [], featureControls) {
    if (!getVisibleSetupPaletteToolIds(featureControls).includes("AnonymousApex")) return [];
    const saved = (Array.isArray(scripts) ? scripts : []).map((script) => ({
      kind: "script",
      order: 1,
      group: copy.savedScripts,
      label: script.name || "script",
      detail: "Anonymous Apex",
      scriptId: script.id
    })).filter((script) => script.scriptId);
    return saved.length ? saved : [{
      kind: "tool",
      order: 1,
      group: copy.scripts,
      label: copy.savedScripts,
      detail: copy.anonymousApex,
      toolId: "AnonymousApex"
    }];
  }
  function createResultIcon(doc, entry) {
    const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.classList.add("sfoc-setup-palette-result-icon");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
    const order = Number(entry.order);
    if (order === 0) path.setAttribute("d", "M10 13a5 5 0 0 0 7.1.1l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1M14 11a5 5 0 0 0-7.1-.1l-2 2a5 5 0 0 0 7.1 7.1l1.1-1.1");
    else if (order === 1) path.setAttribute("d", "M8 9l-3 3 3 3M16 9l3 3-3 3M14 5l-4 14");
    else if (order === 2) path.setAttribute("d", "M14.7 6.3a5 5 0 0 0-6 6L3 18l3 3 5.7-5.7a5 5 0 0 0 6-6L14 13l-3-3z");
    else if (order === 3) path.setAttribute("d", "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5");
    else if (order === 9) path.setAttribute("d", "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 21a7.5 7.5 0 0 1 15 0");
    else path.setAttribute("d", "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.2 2.2-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5v.2h-3.2v-.2a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1L6.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H5v-3.2h.2a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1 2.2-2.2.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.5V4h3.2v.2a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1 2.2 2.2-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.5 1h.2V14h-.2a1.7 1.7 0 0 0-1.5 1z");
    svg.appendChild(path);
    return svg;
  }
  function resultCategory(entry) {
    const order = Number(entry.order);
    if (order === 0) return "quick-links";
    if (order === 1) return "saved-scripts";
    if (order === 2) return "tools";
    if (order === 4) return "files";
    return "setup";
  }
  function createOption(doc, entry, active, onSelect, copy) {
    const row = doc.createElement("div");
    row.className = "sfoc-setup-palette-option";
    row.classList.add(`sfoc-setup-palette-option--${resultCategory(entry)}`);
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", active ? "true" : "false");
    if (active) row.classList.add("is-active");
    const option = doc.createElement("button");
    option.type = "button";
    option.className = "sfoc-setup-palette-option-main";
    const iconBox = doc.createElement("span");
    iconBox.className = "sfoc-setup-palette-icon-box";
    iconBox.appendChild(createResultIcon(doc, entry));
    const label = doc.createElement("strong");
    label.textContent = entry.label;
    const content = doc.createElement("span");
    content.className = "sfoc-setup-palette-option-content";
    content.append(label);
    option.append(iconBox, content);
    option.addEventListener("click", () => onSelect(entry));
    const openNewTab = doc.createElement("button");
    openNewTab.type = "button";
    openNewTab.className = "sfoc-setup-palette-open-new-tab";
    openNewTab.title = copy.openInNewTab;
    openNewTab.setAttribute("aria-label", `${copy.openInNewTab}: ${entry.label}`);
    openNewTab.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5h5v5M19 5l-8 8M18 14v5H5V6h5"/></svg>';
    openNewTab.addEventListener("click", () => onSelect(entry, true));
    row.append(option, openNewTab);
    return row;
  }
  function userEntry(user, copy) {
    return { kind: "user", order: -1, group: copy.users, label: user.name || user.username, detail: `${user.username || ""} ${user.email || ""} ${user.profileName || ""} ${user.roleName || ""}`, searchLabel: user.name || user.username, user };
  }
  function createUserOption(doc, entry, active, handlers, copy) {
    const user = entry.user;
    const row = doc.createElement("div");
    row.className = `sfoc-setup-palette-option sfoc-setup-palette-user${user.isActive ? "" : " is-inactive"}${active ? " is-active" : ""}`;
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", active ? "true" : "false");
    const info = doc.createElement("div");
    info.className = "sfoc-setup-palette-user-info";
    const userIconBox = doc.createElement("span");
    userIconBox.className = "sfoc-setup-palette-icon-box";
    userIconBox.appendChild(createResultIcon(doc, { order: 9 }));
    info.append(userIconBox);
    const text = doc.createElement("span");
    text.className = "sfoc-setup-palette-option-content";
    const nameRow = doc.createElement("span");
    nameRow.className = "sfoc-setup-palette-user-name-row";
    const label = doc.createElement("strong");
    label.textContent = user.name || user.username || user.id;
    nameRow.append(label);
    if (!user.isActive) {
      const status = doc.createElement("span");
      status.className = "sfoc-user-badge is-inactive";
      status.textContent = copy.inactive;
      nameRow.appendChild(status);
    }
    text.append(nameRow);
    info.append(text);
    const actions = doc.createElement("div");
    actions.className = "sfoc-setup-palette-user-actions";
    const icon2 = (type) => {
      const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", type === "open" ? "M14 5h5v5M19 5l-8 8M18 14v5H5V6h5" : type === "login" ? "M13 5l5 7-5 7M18 12H7M4 5v14" : "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 21a7.5 7.5 0 0 1 15 0");
      svg.appendChild(path);
      return svg;
    };
    const button2 = (label2, type, action) => {
      const b = doc.createElement("button");
      b.type = "button";
      b.className = "sfoc-setup-palette-user-action";
      b.appendChild(icon2(type));
      b.title = `${label2}: ${user.name || user.username}`;
      b.setAttribute("aria-label", b.title);
      b.addEventListener("click", (event) => {
        event.stopPropagation();
        action();
      });
      return b;
    };
    const open = button2(copy.openUser, "open", () => handlers.open(user));
    const login = button2(copy.loginAs, "login", () => handlers.toggleLogin(user, login));
    login.setAttribute("aria-haspopup", "menu");
    login.setAttribute("aria-expanded", "false");
    const view = button2(copy.viewUser, "view", () => handlers.view(user, view));
    actions.append(open, login, view);
    row.append(info, actions);
    return row;
  }
  async function loadExtraEntries(ctx, copy) {
    try {
      const result = await sfInjectSend({ type: "sfInject:getSetupCommandPaletteFiles", orgId: ctx.orgId });
      return {
        files: (Array.isArray(result?.files) ? result.files : []).map((file) => ({
          kind: "file",
          order: 4,
          group: copy.savedFiles,
          label: `${file.typeLabel || file.type} > ${file.label}`,
          detail: file.type,
          searchLabel: file.label,
          type: file.type,
          key: file.key,
          bundleId: file.bundleId
        })),
        scripts: Array.isArray(result?.scripts) ? result.scripts : []
      };
    } catch {
      return { files: [], scripts: [] };
    }
  }
  function createPalette(doc, ctx) {
    const copy = copyFor(ctx.lang);
    const root = doc.createElement("section");
    root.id = ROOT_ID;
    root.className = "sfoc-setup-palette";
    applySfocTheme(root, ctx.uiTheme);
    root.setAttribute("aria-hidden", "true");
    const backdrop = doc.createElement("div");
    backdrop.className = "sfoc-setup-palette-backdrop";
    const dialog = doc.createElement("div");
    dialog.className = "sfoc-setup-palette-dialog";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", copy.title);
    const searchRow = doc.createElement("div");
    searchRow.className = "sfoc-setup-palette-search-row";
    const appIcon = doc.createElement("img");
    appIcon.className = "sfoc-setup-palette-app-icon";
    appIcon.src = chrome.runtime.getURL("icons/icon-512.png");
    appIcon.alt = "";
    appIcon.setAttribute("aria-hidden", "true");
    const input = doc.createElement("input");
    input.type = "search";
    input.className = "sfoc-setup-palette-input";
    input.placeholder = copy.search;
    input.setAttribute("aria-label", copy.searchLabel);
    input.setAttribute("autocomplete", "off");
    const hint = doc.createElement("p");
    hint.className = "sfoc-setup-palette-hint";
    hint.textContent = `${copy.hint} \xB7 ${formatShortcut(ctx.shortcut || DEFAULT_SETUP_COMMAND_PALETTE_SHORTCUT)}`;
    const results = doc.createElement("div");
    results.className = "sfoc-setup-palette-results";
    results.setAttribute("role", "listbox");
    results.setAttribute("aria-live", "polite");
    searchRow.append(appIcon, input);
    dialog.append(searchRow, results, hint);
    root.append(backdrop, dialog);
    doc.body.appendChild(root);
    let featureControls = null;
    let destroyed = false;
    let entries = [...quickLinkEntries(copy, ctx.quickLinks), ...scriptEntries(copy, [], featureControls), ...sfocEntries(copy, featureControls), ...setupEntries(copy)];
    let matches = [];
    let activeIndex = 0;
    let previousFocus = null;
    let open = false;
    let fileEntries = [];
    let savedScripts = [];
    let fileSearchTimer = null;
    let fileSearchGeneration = 0;
    let filesLoading = false;
    let userSearchTimer = null;
    let userSearchGeneration = 0;
    let userEntries = [];
    let usersLoading = false;
    let loginMenu = null;
    let userModal = null;
    const userCache = createUserManagementCache();
    const rebuildEntries = () => {
      entries = [
        ...quickLinkEntries(copy, ctx.quickLinks),
        ...scriptEntries(copy, savedScripts, featureControls),
        ...sfocEntries(copy, featureControls),
        ...setupEntries(copy),
        ...fileEntries
      ];
    };
    const close = () => {
      if (!open) return;
      open = false;
      root.classList.remove("is-open");
      loginMenu?.close(false);
      loginMenu = null;
      userModal?.close();
      userModal = null;
      userCache.clear();
      ++userSearchGeneration;
      ++fileSearchGeneration;
      clearTimeout(userSearchTimer);
      clearTimeout(fileSearchTimer);
      root.setAttribute("aria-hidden", "true");
      if (previousFocus?.isConnected) previousFocus.focus();
      previousFocus = null;
    };
    const select = async (entry, openInNewTab = false) => {
      if (entry.kind === "user") {
        const path = salesforceSetupUserPath(entry.user?.id);
        if (path) window.open(path, "_blank", "noopener,noreferrer");
        return;
      }
      close();
      if (entry.kind === "setup") {
        const url = buildCustomQuickLinkUrl(entry.path);
        if (openInNewTab) window.open(url, "_blank", "noopener,noreferrer");
        else location.assign(url);
        return;
      }
      try {
        await sfInjectSend({
          type: "sfInject:openSetupCommandPaletteTarget",
          orgId: ctx.orgId,
          target: entry.kind,
          toolId: entry.toolId,
          itemType: entry.type,
          itemKey: entry.key,
          scriptId: entry.scriptId,
          bundleId: entry.bundleId,
          openInNewTab
        });
      } catch {
        ctx.onError?.(externalGroup(ctx.lang, "setupPalette").openError);
      }
    };
    const render = () => {
      if (userModal) return;
      if (!input.value.trim()) {
        matches = [];
        activeIndex = 0;
        results.replaceChildren();
        return;
      }
      const generic = filterSetupCommandPaletteEntries(entries, input.value, MAX_RESULTS);
      matches = [...generic, ...userEntries].slice(0, MAX_RESULTS);
      activeIndex = Math.min(activeIndex, Math.max(0, matches.length - 1));
      results.replaceChildren();
      const appendLoading = () => {
        const loading2 = doc.createElement("p");
        loading2.className = "sfoc-setup-palette-loading";
        const spinner = doc.createElement("span");
        spinner.className = "sfoc-setup-palette-spinner";
        spinner.setAttribute("aria-hidden", "true");
        loading2.append(spinner, doc.createTextNode(copy.loadingFiles));
        results.appendChild(loading2);
      };
      if (!matches.length) {
        if (filesLoading || usersLoading) {
          appendLoading();
          return;
        }
        const empty = doc.createElement("p");
        empty.className = "sfoc-setup-palette-empty";
        empty.textContent = copy.noResults;
        results.appendChild(empty);
        return;
      }
      const userHandlers = {
        open: (user) => {
          const path = salesforceSetupUserPath(user.id);
          if (path) window.open(path, "_blank", "noopener,noreferrer");
        },
        view: (user) => {
          loginMenu?.close(false);
          loginMenu = null;
          if (userModal) return;
          userModal = openUserManagementModal(doc, {
            user,
            bridge: setupPaletteUsersBridge,
            orgId: ctx.orgId,
            lang: ctx.lang,
            theme: ctx.uiTheme,
            cache: userCache,
            paletteRoot: root,
            onClose: () => {
              userModal = null;
            }
          });
        },
        toggleLogin: (user, trigger) => {
          loginMenu?.close(false);
          loginMenu = openUserLoginMenu(doc, {
            trigger,
            user,
            orgId: ctx.orgId,
            bridge: setupPaletteUsersBridge,
            copy: userManagementCopy(ctx.lang),
            theme: ctx.uiTheme,
            onMessage: (text, kind) => kind === "error" ? ctx.onError?.(text) : ctx.onSuccess?.(text)
          });
        }
      };
      let lastGroup = null;
      matches.forEach((entry, index) => {
        if (entry.group && entry.group !== lastGroup) {
          lastGroup = entry.group;
          const heading = doc.createElement("div");
          heading.className = "sfoc-setup-palette-group-heading";
          heading.setAttribute("role", "presentation");
          heading.textContent = entry.group;
          results.appendChild(heading);
        }
        results.appendChild(entry.kind === "user" ? createUserOption(doc, entry, index === activeIndex, userHandlers, copy) : createOption(doc, entry, index === activeIndex, select, copy));
      });
      if (filesLoading || usersLoading) appendLoading();
    };
    const show = () => {
      if (open) return close();
      previousFocus = doc.activeElement instanceof HTMLElement ? doc.activeElement : null;
      open = true;
      if (fileSearchTimer) clearTimeout(fileSearchTimer);
      if (userSearchTimer) clearTimeout(userSearchTimer);
      fileSearchGeneration++;
      userSearchGeneration++;
      userEntries = [];
      usersLoading = false;
      filesLoading = false;
      fileEntries = [];
      rebuildEntries();
      activeIndex = 0;
      input.value = "";
      root.classList.add("is-open");
      root.setAttribute("aria-hidden", "false");
      render();
      requestAnimationFrame(() => input.focus());
    };
    const searchFiles = () => {
      const query = input.value.trim();
      const generation = ++fileSearchGeneration;
      if (fileSearchTimer) clearTimeout(fileSearchTimer);
      if (userSearchTimer) clearTimeout(userSearchTimer);
      if (!query) {
        filesLoading = false;
        fileEntries = [];
        rebuildEntries();
        return;
      }
      filesLoading = true;
      fileSearchTimer = setTimeout(async () => {
        const result = await sfInjectSend({
          type: "sfInject:searchSetupCommandPaletteFiles",
          orgId: ctx.orgId,
          query
        }).catch(() => null);
        if (generation !== fileSearchGeneration) return;
        filesLoading = false;
        fileEntries = (Array.isArray(result?.files) ? result.files : []).map((file) => ({
          kind: "file",
          order: 4,
          group: copy.savedFiles,
          label: `${file.typeLabel || file.type} > ${file.label}`,
          detail: file.type,
          searchLabel: file.label,
          type: file.type,
          key: file.key,
          bundleId: file.bundleId
        }));
        rebuildEntries();
        if (open) render();
      }, 220);
    };
    const searchUsers = () => {
      const query = input.value.trim().slice(0, 100);
      const generation = ++userSearchGeneration;
      if (userSearchTimer) clearTimeout(userSearchTimer);
      userEntries = [];
      if (query.length < 2 && !/^[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?$/.test(query)) {
        usersLoading = false;
        return;
      }
      usersLoading = true;
      userSearchTimer = setTimeout(async () => {
        const result = await setupPaletteUsersBridge.search(ctx.orgId, query);
        if (generation !== userSearchGeneration || !open) return;
        usersLoading = false;
        userEntries = Array.isArray(result?.users) ? result.users.map((user) => userEntry(user, copy)) : [];
        render();
      }, 250);
    };
    input.addEventListener("input", () => {
      activeIndex = 0;
      searchFiles();
      searchUsers();
      render();
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key === "ArrowDown" && matches.length) {
        event.preventDefault();
        activeIndex = Math.min(activeIndex + 1, matches.length - 1);
        render();
      }
      if (event.key === "ArrowUp" && matches.length) {
        event.preventDefault();
        activeIndex = Math.max(activeIndex - 1, 0);
        render();
      }
      if (event.key === "Enter" && matches[activeIndex]) {
        event.preventDefault();
        void select(matches[activeIndex]);
      }
    });
    backdrop.addEventListener("click", close);
    const onKeyDown = (event) => {
      if (userModal || doc.querySelector('[data-sfoc-user-overlay="login"]')) return;
      if (open && event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        close();
        return;
      }
      if (!isSetupCommandPaletteShortcut(event, ctx.shortcut)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      show();
    };
    doc.addEventListener("keydown", onKeyDown, true);
    void loadExtraEntries(ctx, copy).then(({ scripts }) => {
      savedScripts = scripts;
      rebuildEntries();
      if (open) render();
    });
    void readFeatureControlsCache().then((config) => {
      if (destroyed) return;
      featureControls = config;
      rebuildEntries();
      if (open) render();
    });
    const onFeatureControlsStorageChange = (changes, areaName) => {
      if (destroyed || areaName !== "local" || !changes[FEATURE_CONTROLS_STORAGE_KEY]) return;
      featureControls = parseFeatureControlsPayload(changes[FEATURE_CONTROLS_STORAGE_KEY].newValue);
      rebuildEntries();
      if (open) render();
    };
    chrome.storage?.onChanged?.addListener(onFeatureControlsStorageChange);
    return () => {
      close();
      destroyed = true;
      if (fileSearchTimer) clearTimeout(fileSearchTimer);
      if (userSearchTimer) clearTimeout(userSearchTimer);
      doc.removeEventListener("keydown", onKeyDown, true);
      chrome.storage?.onChanged?.removeListener(onFeatureControlsStorageChange);
      root.remove();
    };
  }
  function isParentPageActive() {
    try {
      return isQuickLinksSalesforcePage(window.top.location.href);
    } catch {
      return isQuickLinksSalesforcePage(location.href);
    }
  }
  var setupCommandPaletteIntegration = {
    id: INTEGRATION_ID7,
    isParentPageActive,
    isFrameRelevant: () => window.top === window,
    mount(doc, ctx) {
      return createPalette(doc, {
        ...ctx,
        shortcut: ctx.prefs?.setupCommandPaletteShortcut || DEFAULT_SETUP_COMMAND_PALETTE_SHORTCUT
      });
    }
  };

  // sfInject/content/injectors/registry.js
  var SF_INJECT_CONTENT_INTEGRATIONS = [
    debugLogOpenViewerIntegration,
    debugLogsTableOrderIntegration,
    userTraceFlagsEnhanceIntegration,
    deployStatusInlineDetailsIntegration,
    deployStatusDetailSourceLinksIntegration,
    quickLinksIntegration,
    cacheReloadIntegration,
    objectPermissionAnalysisIntegration,
    setupCommandPaletteIntegration
  ];

  // sfInject/lib/instanceUrl.js
  function instanceUrlFromHostname(hostname) {
    const host = String(hostname || "").trim();
    if (!host) return "";
    if (host.endsWith(".lightning.force.com")) {
      const prefix = host.replace(".lightning.force.com", "");
      return `https://${prefix}.my.salesforce.com`;
    }
    if (host.endsWith(".salesforce-setup.com")) {
      const prefix = host.replace(".salesforce-setup.com", "");
      if (prefix.endsWith(".my")) return `https://${prefix}.salesforce.com`;
      return `https://${prefix}.my.salesforce.com`;
    }
    if (host.endsWith(".my.salesforce.com") || host.endsWith(".salesforce.com")) {
      return `https://${host}`;
    }
    return `https://${host}`;
  }
  function instanceUrlFromLocation() {
    try {
      return instanceUrlFromHostname(location.hostname);
    } catch {
      return "";
    }
  }

  // sfInject/lib/registry.js
  var SF_INJECT_SHIPPED = (
    /** @type {const} */
    [
      {
        id: "debugLogOpenViewer",
        settingsLabelKey: "settings.sfInjectDebugLogOpenViewer",
        settingsHintKey: "settings.sfInjectDebugLogOpenViewerHint"
      },
      {
        id: "debugLogsTableOrder",
        settingsLabelKey: "settings.sfInjectDebugLogsTableOrder",
        settingsHintKey: "settings.sfInjectDebugLogsTableOrderHint"
      },
      {
        id: "userTraceFlagsEnhance",
        settingsLabelKey: "settings.sfInjectUserTraceFlagsEnhance",
        settingsHintKey: "settings.sfInjectUserTraceFlagsEnhanceHint"
      },
      {
        id: "deployStatusInlineDetails",
        settingsLabelKey: "settings.sfInjectDeployStatusInlineDetails",
        settingsHintKey: "settings.sfInjectDeployStatusInlineDetailsHint"
      },
      {
        id: "deployStatusDetailSourceLinks",
        settingsLabelKey: "settings.sfInjectDeployStatusDetailSourceLinks",
        settingsHintKey: "settings.sfInjectDeployStatusDetailSourceLinksHint"
      },
      {
        id: "quickLinks",
        settingsLabelKey: "settings.sfInjectQuickLinks",
        settingsHintKey: "settings.sfInjectQuickLinksHint",
        settingsConfigureLabelKey: "settings.sfInjectQuickLinksConfigure",
        settingsConfigureModalTitleKey: "settings.sfInjectQuickLinksConfigureTitle"
      },
      {
        id: CACHE_RELOAD_INTEGRATION,
        settingsLabelKey: "settings.sfInjectClearCacheAndReload",
        settingsHintKey: "settings.sfInjectClearCacheAndReloadHint"
      },
      {
        id: OBJECT_PERMISSION_ANALYSIS_INTEGRATION,
        settingsLabelKey: "settings.sfInjectObjectPermissionAnalysis",
        settingsHintKey: "settings.sfInjectObjectPermissionAnalysisHint"
      },
      {
        id: "setupCommandPalette",
        settingsLabelKey: "settings.sfInjectSetupCommandPalette",
        settingsHintKey: "settings.sfInjectSetupCommandPaletteHint",
        settingsConfigureLabelKey: "settings.sfInjectSetupCommandPaletteConfigure",
        settingsConfigureModalTitleKey: "settings.sfInjectSetupCommandPaletteConfigureTitle"
      },
      {
        id: "recordViewer",
        settingsLabelKey: "settings.sfInjectRecordViewer",
        settingsHintKey: "settings.sfInjectRecordViewerHint",
        settingsConfigureLabelKey: "settings.sfInjectRecordViewerConfigure",
        settingsConfigureModalTitleKey: "settings.sfInjectRecordViewerConfigureTitle"
      }
    ]
  );
  var SF_INJECT_INTEGRATION_IDS = SF_INJECT_SHIPPED.map((item) => item.id);

  // sfInject/content/recordViewerShortcutUtils.js
  var DEFAULT_RECORD_VIEWER_SHORTCUT = "Ctrl+Shift+E";
  var MODIFIER_ORDER2 = ["Ctrl", "Alt", "Shift"];
  function normalizeRecordViewerShortcut(value) {
    const parts = String(value || "").trim().split("+").map((part) => part.trim()).filter(Boolean);
    if (parts.length < 2 || parts.length > 4) return DEFAULT_RECORD_VIEWER_SHORTCUT;
    const key2 = String(parts.pop() || "").toUpperCase();
    const modifiers = new Set(parts.map((part) => part.toLowerCase()));
    if (!/^[A-Z0-9]$/.test(key2) || !modifiers.has("ctrl") || modifiers.size !== parts.length) return DEFAULT_RECORD_VIEWER_SHORTCUT;
    return [...MODIFIER_ORDER2.filter((modifier) => modifiers.has(modifier.toLowerCase())), key2].join("+");
  }

  // sfInject/lib/settings.js
  var DEFAULT_INTEGRATIONS = Object.fromEntries(
    SF_INJECT_INTEGRATION_IDS.map((id) => [id, false])
  );
  var DEFAULT_SF_INJECT_PREFS = {
    /** Filtro User Trace Flags: solo activas + caducadas ≤30 min. Default inactivo. */
    userTraceFlagsActiveOnly: false,
    /** Atajo configurable para abrir la paleta de Setup en Salesforce. */
    setupCommandPaletteShortcut: "Ctrl+K",
    /** Atajo configurable para View All Data & Editor. */
    recordViewerShortcut: "Ctrl+Shift+E"
  };
  var DEFAULTS = {
    /** Master toggle: opt-in; sin activación explícita no hay inyección. */
    enabled: false,
    /** Toggles por integración; opt-in (`true` solo si el usuario las activa). */
    integrations: { ...DEFAULT_INTEGRATIONS },
    /** Preferencias de comportamiento (no son toggles de integración). */
    prefs: { ...DEFAULT_SF_INJECT_PREFS },
    quickLinks: {}
  };
  var cache = structuredClone(DEFAULTS);
  function isSfInjectIntegrationEnabled(settings, integrationId) {
    const cfg = settings || cache;
    if (!cfg.enabled) return false;
    if (!SF_INJECT_INTEGRATION_IDS.includes(integrationId)) return false;
    return cfg.integrations?.[integrationId] === true;
  }

  // sfInject/content/recordViewerShortcut.js
  var lastOpenKey = "";
  function installRecordViewerShortcut(shortcut, lang = "es") {
    const configuredShortcut = normalizeRecordViewerShortcut(shortcut);
    const onKeyDown = (event) => {
      if (!isRecordViewerShortcut(event, configuredShortcut) || isTextEntryTarget(event.target)) return;
      const recordId = recordIdFromSalesforceUrl(location.href);
      if (!recordId) {
        showInjectToast(sfInjectT(lang, "sfInject.recordViewer.noRecord"));
        return;
      }
      const dedupeKey = `${recordId}:${Math.floor(Date.now() / 750)}`;
      if (dedupeKey === lastOpenKey) return;
      lastOpenKey = dedupeKey;
      event.preventDefault();
      event.stopImmediatePropagation();
      void sfInjectSend({ type: "sfInject:openRecordViewer", recordId, instanceUrl: location.origin }).then((result) => {
        if (!result?.ok) showInjectToast(sfInjectCommonError(result, lang) || sfInjectT(lang, "sfInject.recordViewer.openError"), true);
      });
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }

  // sfInject/content/host.js
  var teardownById = /* @__PURE__ */ new Map();
  var retryTimer = null;
  var bootstrapTimer = null;
  var bootstrapRunning = false;
  var bootstrapQueued = false;
  var navigationPollTimer = null;
  var teardownRecordViewerShortcut = null;
  var activeRecordViewerShortcut = "";
  var lastHref = location.href;
  function syncRecordViewerShortcut(settings, lang) {
    const enabled = isSfInjectIntegrationEnabled(settings, "recordViewer");
    const shortcut = String(settings?.prefs?.recordViewerShortcut || "");
    if (enabled && (!teardownRecordViewerShortcut || activeRecordViewerShortcut !== `${lang}:${shortcut}`)) {
      teardownRecordViewerShortcut?.();
      teardownRecordViewerShortcut = installRecordViewerShortcut(shortcut, lang);
      activeRecordViewerShortcut = `${lang}:${shortcut}`;
    } else if (!enabled && teardownRecordViewerShortcut) {
      teardownRecordViewerShortcut();
      teardownRecordViewerShortcut = null;
      activeRecordViewerShortcut = "";
    }
  }
  function clearRetryTimer() {
    if (retryTimer != null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  }
  function teardownAll() {
    for (const teardown of teardownById.values()) teardown();
    teardownById.clear();
    clearRetryTimer();
  }
  function teardownForNavigation() {
    for (const [id, teardown] of teardownById.entries()) {
      if (id === "quickLinks") continue;
      teardown();
      teardownById.delete(id);
    }
    clearRetryTimer();
  }
  function teardownIntegration(id) {
    const teardown = teardownById.get(id);
    if (teardown) {
      teardown();
      teardownById.delete(id);
    }
  }
  function anyParentPageActive() {
    return SF_INJECT_CONTENT_INTEGRATIONS.some((item) => item.isParentPageActive());
  }
  function scheduleBootstrap(delayMs = 0) {
    if (bootstrapTimer != null) clearTimeout(bootstrapTimer);
    bootstrapTimer = setTimeout(() => {
      bootstrapTimer = null;
      void runBootstrap();
    }, delayMs);
  }
  async function runBootstrap() {
    if (bootstrapRunning) {
      bootstrapQueued = true;
      return;
    }
    bootstrapRunning = true;
    bootstrapQueued = false;
    try {
      await bootstrap();
    } finally {
      bootstrapRunning = false;
      if (bootstrapQueued) {
        bootstrapQueued = false;
        scheduleBootstrap(50);
      }
    }
  }
  async function bootstrap() {
    if (!anyParentPageActive()) {
      setInjectStatus("off-page");
      teardownAll();
      return;
    }
    const relevantIntegrations = SF_INJECT_CONTENT_INTEGRATIONS.filter(
      (item) => item.isParentPageActive() && item.isFrameRelevant(document)
    );
    if (!relevantIntegrations.length) {
      setInjectStatus(window.top === window ? "shell" : "off-page");
      teardownAll();
      return;
    }
    const bootstrapRes = await fetchSfInjectBootstrap();
    if (!bootstrapRes?.ok || !bootstrapRes.settings) {
      setInjectStatus("bootstrap-failed");
      teardownAll();
      return;
    }
    const settings = bootstrapRes.settings;
    syncRecordViewerShortcut(settings, ["en", "es", "fr"].includes(bootstrapRes.lang) ? bootstrapRes.lang : "es");
    if (!settings.enabled) {
      setInjectStatus("disabled");
      teardownAll();
      return;
    }
    const enabledRelevantIntegrations = relevantIntegrations.filter(
      (item) => isSfInjectIntegrationEnabled(settings, item.id)
    );
    const allowsNoSavedOrg = enabledRelevantIntegrations.some((item) => item.requiresSavedOrg === false);
    const instanceUrl = instanceUrlFromLocation();
    const orgRes = await resolveActiveSavedOrg(instanceUrl);
    if ((!orgRes?.ok || !orgRes.orgId) && !allowsNoSavedOrg) {
      setInjectStatus("org-not-saved");
      teardownAll();
      return;
    }
    const lang = ["en", "es", "fr"].includes(bootstrapRes.lang) ? bootstrapRes.lang : "es";
    const uiTheme = bootstrapRes.uiTheme === "light" ? "light" : "dark";
    const ctx = {
      orgId: orgRes?.ok && orgRes.orgId ? orgRes.orgId : "",
      orgMatchesSenderTab: orgRes?.matchesSenderTab === true,
      orgLabel: String(orgRes?.org?.label || orgRes?.org?.displayName || orgRes?.org?.instanceUrl || ""),
      lang,
      uiTheme,
      prefs: settings.prefs || {},
      quickLinks: Array.isArray(settings.quickLinks?.[orgRes?.orgId]) ? settings.quickLinks[orgRes.orgId] : [],
      onError: (msg) => showInjectToast(msg, true),
      onSuccess: (msg) => showInjectToast(msg),
      onLoading: (msg) => showInjectLoadingToast(msg)
    };
    let mountedAny = false;
    const relevantIds = new Set(relevantIntegrations.map((item) => item.id));
    for (const integration of SF_INJECT_CONTENT_INTEGRATIONS) {
      if (!relevantIds.has(integration.id)) {
        teardownIntegration(integration.id);
        continue;
      }
      if (!isSfInjectIntegrationEnabled(settings, integration.id)) {
        teardownIntegration(integration.id);
        continue;
      }
      if (!ctx.orgId && integration.requiresSavedOrg !== false) {
        teardownIntegration(integration.id);
        continue;
      }
      if (integration.requiresMatchingSavedOrg && !ctx.orgMatchesSenderTab) {
        teardownIntegration(integration.id);
        continue;
      }
      if (integration.requiresQuickLinks && !ctx.quickLinks.length) {
        teardownIntegration(integration.id);
        continue;
      }
      if (!teardownById.has(integration.id)) {
        teardownById.set(integration.id, integration.mount(document, ctx));
      }
      mountedAny = true;
    }
    if (!mountedAny) {
      setInjectStatus(window.top === window ? "shell" : "off-page");
      clearRetryTimer();
      return;
    }
    setInjectStatus("mounting");
    if (retryTimer == null) {
      let attempts = 0;
      const retry = () => {
        retryTimer = null;
        if (!document.hidden) attempts += 1;
        if (attempts > 40) return;
        for (const integration of SF_INJECT_CONTENT_INTEGRATIONS) {
          if (!relevantIds.has(integration.id)) continue;
          if (!isSfInjectIntegrationEnabled(settings, integration.id)) continue;
          integration.retryInject?.(document, ctx);
        }
        retryTimer = setTimeout(retry, document.hidden ? 5e3 : 1500);
      };
      retryTimer = setTimeout(retry, document.hidden ? 5e3 : 1500);
    }
  }
  function startInitialBootstrap() {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => scheduleBootstrap(0), { once: true });
    } else {
      scheduleBootstrap(0);
    }
  }
  startInitialBootstrap();
  function checkHrefChanged() {
    if (location.href === lastHref) return;
    lastHref = location.href;
    window.dispatchEvent(new Event("sfoc:quick-links-location-change"));
    teardownForNavigation();
    scheduleBootstrap(100);
  }
  window.addEventListener("popstate", checkHrefChanged);
  window.addEventListener("hashchange", checkHrefChanged);
  function shouldPollNavigation() {
    return window.top === window || anyParentPageActive();
  }
  function scheduleNavigationPoll() {
    if (navigationPollTimer != null) clearTimeout(navigationPollTimer);
    navigationPollTimer = null;
    if (!shouldPollNavigation()) return;
    navigationPollTimer = setTimeout(() => {
      navigationPollTimer = null;
      checkHrefChanged();
      scheduleNavigationPoll();
    }, document.hidden ? 5e3 : 1e3);
  }
  function onVisibilityChange() {
    if (!document.hidden) checkHrefChanged();
    scheduleNavigationPoll();
  }
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("pagehide", () => {
    if (navigationPollTimer != null) clearTimeout(navigationPollTimer);
    navigationPollTimer = null;
    clearRetryTimer();
  }, { once: true });
  scheduleNavigationPoll();
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.sfoc_sf_inject) {
        teardownAll();
        scheduleBootstrap(50);
      }
    });
  } catch {
  }
})();
