/**
 * Logi i18n fragment owned by one workstream ("wave3").
 * Keys MUST exist in both es and en (enforced by tests/i18nParity.test.js).
 * Key namespace convention: logi.<area>.* (see plan section 3.6).
 *
 * Wave 3 = Setup Audit Trail, Dependencies, Object describe, REST Explorer, Data import,
 * Bulk API monitor, Event monitor, Field history, Generate package.xml and Edit code.
 */
export const logiWave3Es = {
  // Setup Audit Trail
  'logi.wave3.setupAudit.summarizeWindow.label': 'Resumir el periodo',
  'logi.wave3.setupAudit.summarizeWindow.description':
    'Envía los cambios de Setup filtrados (fecha, usuario, sección y acción) para resumirlos.',
  'logi.wave3.setupAudit.flagRisky.label': 'Marcar cambios de riesgo',
  'logi.wave3.setupAudit.flagRisky.description':
    'Envía los cambios de Setup filtrados para detectar cambios sensibles de seguridad, acceso o integraciones.',

  // Metadata dependencies
  'logi.wave3.dependency.impactAnalysis.label': 'Analizar impacto',
  'logi.wave3.dependency.impactAnalysis.description':
    'Envía el componente analizado y sus dependencias para estimar qué se rompe si lo modificas o lo eliminas.',

  // Object describe
  'logi.wave3.objectDescribe.documentObject.label': 'Documentar objeto',
  'logi.wave3.objectDescribe.documentObject.description':
    'Envía el esquema del objeto (campos, relaciones y record types) para redactar su documentación.',
  'logi.wave3.objectDescribe.soqlFromSchema.label': 'SOQL desde el esquema',
  'logi.wave3.objectDescribe.soqlFromSchema.description':
    'Envía el esquema del objeto para proponer una consulta SOQL que podrás cargar en Query Explorer.',

  // REST Explorer
  'logi.wave3.restExplorer.explainResponse.label': 'Explicar respuesta',
  'logi.wave3.restExplorer.explainResponse.description':
    'Envía el método, la ruta, el estado HTTP y un resumen de la respuesta. Las cabeceras de autenticación y las cookies no se envían.',
  'logi.wave3.restExplorer.suggestRequest.label': 'Sugerir petición',
  'logi.wave3.restExplorer.suggestRequest.description':
    'Envía el método, la ruta y la estructura del cuerpo (sin valores) para proponer una petición. Nada se envía a la org.',

  // Data import
  'logi.wave3.dataImport.mapColumns.label': 'Sugerir mapeo de columnas',
  'logi.wave3.dataImport.mapColumns.description':
    'Envía solo los encabezados del archivo y los campos del objeto destino. No se envían valores de las filas.',
  'logi.wave3.dataImport.explainRowErrors.label': 'Explicar errores de fila',
  'logi.wave3.dataImport.explainRowErrors.description':
    'Envía los errores por fila y los valores enmascarados de las filas fallidas.',
  'logi.wave3.dataImport.dataQuality.label': 'Revisar calidad de datos',
  'logi.wave3.dataImport.dataQuality.description':
    'Envía un perfil por columna y ejemplos enmascarados de valores problemáticos antes de importar.',

  // Bulk API monitor
  'logi.wave3.bulkMonitor.explainFailedRecords.label': 'Explicar registros fallidos',
  'logi.wave3.bulkMonitor.explainFailedRecords.description':
    'Envía el resumen del job y los registros fallidos con su error, con enmascarado.',

  // Event monitor
  'logi.wave3.eventMonitor.summarizeStream.label': 'Resumir el stream',
  'logi.wave3.eventMonitor.summarizeStream.description':
    'Envía estadísticas y una muestra enmascarada de los eventos recibidos.',

  // Field history
  'logi.wave3.fieldHistory.recordStory.label': 'Contar la historia del registro',
  'logi.wave3.fieldHistory.recordStory.description':
    'Envía los cambios de campos del registro con los valores anteriores y nuevos enmascarados.',

  // Generate package.xml
  'logi.wave3.packageXml.buildManifest.label': 'Proponer manifiesto',
  'logi.wave3.packageXml.buildManifest.description':
    'Envía los tipos de metadata disponibles, tu selección actual y el package.xml para proponer un manifiesto que podrás aplicar al editor.',

  // Edit code (Apex / LWC / Aura)
  'logi.wave3.codeEdit.explainCompileError.label': 'Explicar error de compilación',
  'logi.wave3.codeEdit.explainCompileError.description':
    'Envía los problemas del último deploy o validación con línea y columna, junto a un extracto del código.',
  'logi.wave3.codeEdit.reviewCode.label': 'Revisar código',
  'logi.wave3.codeEdit.reviewCode.description':
    'Envía el código abierto en el editor para revisar errores, riesgos y mejoras.',
  'logi.wave3.codeEdit.generateTest.label': 'Borrador de prueba Apex',
  'logi.wave3.codeEdit.generateJest.label': 'Borrador de prueba Jest',
  'logi.wave3.codeEdit.generateJest.description': 'Prepara una prueba local para el LWC o identifica qué probar en un bundle Aura.',
  'logi.wave3.codeEdit.generateTest.description':
    'Envía el código abierto en el editor para proponer un test que podrás copiar. No se modifica el editor.',

  // "Nothing to analyse yet" hints (shown instead of the generic message)
  'logi.wave3.noContext.auditRows': 'No hay cambios de Setup cargados. Elige un periodo y espera a que se cargue el historial.',
  'logi.wave3.noContext.dependency': 'Analiza primero un componente para poder evaluar su impacto.',
  'logi.wave3.noContext.objectDescribe': 'Selecciona un objeto y pulsa Describe primero.',
  'logi.wave3.noContext.restResponse': 'Envía una petición primero para poder explicar su respuesta.',
  'logi.wave3.noContext.restRequest': 'Escribe una ruta en el formulario o envía una petición primero.',
  'logi.wave3.noContext.importFile': 'Carga un archivo o pega datos primero.',
  'logi.wave3.noContext.importObject': 'Elige el objeto destino y la operación para ver sus campos.',
  'logi.wave3.noContext.importMapping': 'Mapea al menos una columna a un campo antes de revisar la calidad.',
  'logi.wave3.noContext.importErrors': 'Ejecuta la importación primero: todavía no hay filas con error que explicar.',
  'logi.wave3.noContext.bulkJob': 'Carga un job de Bulk API primero.',
  'logi.wave3.noContext.bulkNoFailures': 'El job no tiene registros fallidos que explicar.',
  'logi.wave3.noContext.events': 'Todavía no se han recibido eventos. Suscríbete a un canal y espera a que lleguen.',
  'logi.wave3.noContext.fieldHistory': 'Carga primero el historial de un registro.',
  'logi.wave3.noContext.packageTypes': 'Selecciona una org para cargar primero los tipos de metadata.',
  'logi.wave3.noContext.packageSelection': 'Selecciona algún tipo o miembro (o escribe un package.xml) antes de pedir una propuesta.',
  'logi.wave3.noContext.compileProblems': 'No hay problemas de compilación que explicar. Valida o despliega el código y vuelve desde el resultado.',
  'logi.wave3.noContext.codeFile': 'Abre primero un componente en el editor.',

  // Apply feedback (toasts)
  'logi.wave3.apply.invalidPayload': 'Logi no devolvió un resultado aplicable. Inténtalo de nuevo.',
  'logi.wave3.apply.unavailable': 'No se pudo aplicar el resultado en esta herramienta.',
  'logi.wave3.apply.mapping': 'Mapeo aplicado a {count} columnas. Revísalo antes de importar.',
  'logi.wave3.apply.mappingNone': 'Ninguna columna del mapeo sugerido coincide con los campos disponibles.',
  'logi.wave3.apply.manifest': 'package.xml sugerido aplicado en el editor. Revísalo antes de descargarlo.',
  'logi.wave3.apply.manifestDropped': 'Se omitieron {count} tipos que no existen en esta org: {types}.',
  'logi.wave3.apply.request': 'Petición sugerida cargada. Revísala y pulsa Enviar cuando quieras.',
  'logi.wave3.apply.soql': 'SOQL sugerida cargada en Query Explorer.',
  'logi.wave3.apply.code': 'Código aplicado al editor local. Puedes deshacerlo con Ctrl/Cmd+Z.'
};

export const logiWave3En = {
  // Setup Audit Trail
  'logi.wave3.setupAudit.summarizeWindow.label': 'Summarize this period',
  'logi.wave3.setupAudit.summarizeWindow.description':
    'Sends the filtered Setup changes (date, user, section and action) to summarize them.',
  'logi.wave3.setupAudit.flagRisky.label': 'Flag risky changes',
  'logi.wave3.setupAudit.flagRisky.description':
    'Sends the filtered Setup changes to detect sensitive security, access or integration changes.',

  // Metadata dependencies
  'logi.wave3.dependency.impactAnalysis.label': 'Analyze impact',
  'logi.wave3.dependency.impactAnalysis.description':
    'Sends the analyzed component and its dependencies to estimate what breaks if you change or delete it.',

  // Object describe
  'logi.wave3.objectDescribe.documentObject.label': 'Document object',
  'logi.wave3.objectDescribe.documentObject.description':
    'Sends the object schema (fields, relationships and record types) to write its documentation.',
  'logi.wave3.objectDescribe.soqlFromSchema.label': 'SOQL from schema',
  'logi.wave3.objectDescribe.soqlFromSchema.description':
    'Sends the object schema to propose a SOQL query you can load into Query Explorer.',

  // REST Explorer
  'logi.wave3.restExplorer.explainResponse.label': 'Explain response',
  'logi.wave3.restExplorer.explainResponse.description':
    'Sends the method, path, HTTP status and a summary of the response. Authentication headers and cookies are not sent.',
  'logi.wave3.restExplorer.suggestRequest.label': 'Suggest request',
  'logi.wave3.restExplorer.suggestRequest.description':
    'Sends the method, path and body structure (no values) to propose a request. Nothing is sent to the org.',

  // Data import
  'logi.wave3.dataImport.mapColumns.label': 'Suggest column mapping',
  'logi.wave3.dataImport.mapColumns.description':
    'Sends only the file headers and the target object fields. No row values are sent.',
  'logi.wave3.dataImport.explainRowErrors.label': 'Explain row errors',
  'logi.wave3.dataImport.explainRowErrors.description':
    'Sends per-row errors and masked values from failed rows.',
  'logi.wave3.dataImport.dataQuality.label': 'Review data quality',
  'logi.wave3.dataImport.dataQuality.description':
    'Sends a per-column profile and masked examples of problematic values before importing.',

  // Bulk API monitor
  'logi.wave3.bulkMonitor.explainFailedRecords.label': 'Explain failed records',
  'logi.wave3.bulkMonitor.explainFailedRecords.description':
    'Sends the job summary and masked failed records with their errors.',

  // Event monitor
  'logi.wave3.eventMonitor.summarizeStream.label': 'Summarize stream',
  'logi.wave3.eventMonitor.summarizeStream.description':
    'Sends statistics and a masked sample of the received events.',

  // Field history
  'logi.wave3.fieldHistory.recordStory.label': 'Tell the record story',
  'logi.wave3.fieldHistory.recordStory.description':
    'Sends the record field changes with old and new values masked.',

  // Generate package.xml
  'logi.wave3.packageXml.buildManifest.label': 'Suggest manifest',
  'logi.wave3.packageXml.buildManifest.description':
    'Sends the available metadata types, your current selection and the package.xml to propose a manifest you can apply to the editor.',

  // Edit code (Apex / LWC / Aura)
  'logi.wave3.codeEdit.explainCompileError.label': 'Explain compile error',
  'logi.wave3.codeEdit.explainCompileError.description':
    'Sends the problems from the last deploy or validation with line and column, plus a code excerpt.',
  'logi.wave3.codeEdit.reviewCode.label': 'Review code',
  'logi.wave3.codeEdit.reviewCode.description':
    'Sends the code open in the editor to review bugs, risks and improvements.',
  'logi.wave3.codeEdit.generateTest.label': 'Draft Apex test',
  'logi.wave3.codeEdit.generateJest.label': 'Draft Jest test',
  'logi.wave3.codeEdit.generateJest.description': 'Draft a local LWC test or identify what to test for an Aura bundle.',
  'logi.wave3.codeEdit.generateTest.description':
    'Sends the code open in the editor to propose a test you can copy. The editor is not modified.',

  // "Nothing to analyse yet" hints (shown instead of the generic message)
  'logi.wave3.noContext.auditRows': 'No Setup changes are loaded. Pick a period and wait for the history to load.',
  'logi.wave3.noContext.dependency': 'Analyze a component first so its impact can be assessed.',
  'logi.wave3.noContext.objectDescribe': 'Select an object and press Describe first.',
  'logi.wave3.noContext.restResponse': 'Send a request first so its response can be explained.',
  'logi.wave3.noContext.restRequest': 'Type a path in the form or send a request first.',
  'logi.wave3.noContext.importFile': 'Load a file or paste data first.',
  'logi.wave3.noContext.importObject': 'Choose the target object and the operation to see its fields.',
  'logi.wave3.noContext.importMapping': 'Map at least one column to a field before reviewing data quality.',
  'logi.wave3.noContext.importErrors': 'Run the import first: there are no failed rows to explain yet.',
  'logi.wave3.noContext.bulkJob': 'Load a Bulk API job first.',
  'logi.wave3.noContext.bulkNoFailures': 'The job has no failed records to explain.',
  'logi.wave3.noContext.events': 'No events have been received yet. Subscribe to a channel and wait for events.',
  'logi.wave3.noContext.fieldHistory': 'Load the history of a record first.',
  'logi.wave3.noContext.packageTypes': 'Select an org to load the metadata types first.',
  'logi.wave3.noContext.packageSelection': 'Select a type or member (or write a package.xml) before asking for a proposal.',
  'logi.wave3.noContext.compileProblems': 'There are no compile problems to explain. Validate or deploy the code and come back from the result.',
  'logi.wave3.noContext.codeFile': 'Open a component in the editor first.',

  // Apply feedback (toasts)
  'logi.wave3.apply.invalidPayload': 'Logi did not return an applicable result. Try again.',
  'logi.wave3.apply.unavailable': 'The result could not be applied in this tool.',
  'logi.wave3.apply.mapping': 'Mapping applied to {count} columns. Review it before importing.',
  'logi.wave3.apply.mappingNone': 'None of the suggested mapping columns match the available fields.',
  'logi.wave3.apply.manifest': 'Suggested package.xml applied to the editor. Review it before downloading.',
  'logi.wave3.apply.manifestDropped': '{count} types that do not exist in this org were skipped: {types}.',
  'logi.wave3.apply.request': 'Suggested request loaded. Review it and press Send when you are ready.',
  'logi.wave3.apply.soql': 'Suggested SOQL loaded in Query Explorer.',
  'logi.wave3.apply.code': 'Code applied to the local editor. You can undo it with Ctrl/Cmd+Z.'
};
