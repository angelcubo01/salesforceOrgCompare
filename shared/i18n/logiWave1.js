/**
 * Logi i18n fragment owned by one workstream ("wave1").
 * Keys MUST exist in both es and en (enforced by tests/i18nParity.test.js).
 * Key namespace convention: logi.<area>.* (see plan section 3.6).
 *
 * Namespace owned here: logi.wave1.*
 *   logi.wave1.<area>.<action>.label        button label
 *   logi.wave1.<area>.<action>.description  one-line explanation shown before sending
 *   logi.wave1.<area>.<action>.noContext    what to do first when there is nothing to analyse yet
 *   logi.wave1.<area>.*                     small surface-specific UI strings (apply feedback, ...)
 */
export const logiWave1Es = {
  // ── Query Explorer ───────────────────────────────────────────────────────────────────
  'logi.wave1.queryExplorer.nlToSoql.label': 'Escribir la consulta',
  'logi.wave1.queryExplorer.nlToSoql.description': 'Convierte en SOQL lo que has escrito en el editor (por ejemplo, "cuentas de España sin contactos"), usando los objetos y campos de tu org. Solo rellena el editor: no ejecuta nada.',
  'logi.wave1.queryExplorer.nlToSoql.noContext': 'Escribe en el editor lo que quieres consultar (por ejemplo, "oportunidades abiertas de este mes") y vuelve a pulsar.',
  'logi.wave1.queryExplorer.explainError.label': 'Explicar y arreglar el error',
  'logi.wave1.queryExplorer.explainError.description': 'Explica por qué ha fallado la última consulta y propone la versión corregida, comprobándola con el esquema de tu org. No se envían registros.',
  'logi.wave1.queryExplorer.explainError.noContext': 'La última consulta no ha dado ningún error. Ejecuta una consulta que falle para poder explicarla.',
  'logi.wave1.queryExplorer.interpretResults.label': 'Interpretar resultados',
  'logi.wave1.queryExplorer.interpretResults.description': 'Resume el volumen, los patrones y los problemas de calidad del resultado. Si confirmas, envía una muestra de filas con emails, teléfonos e IBAN enmascarados.',
  'logi.wave1.queryExplorer.interpretResults.noContext': 'Todavía no hay resultados. Ejecuta primero la consulta.',
  'logi.wave1.queryExplorer.explainDiff.label': 'Explicar diferencias entre orgs',
  'logi.wave1.queryExplorer.explainDiff.description': 'Compara el resultado de la misma consulta en las dos orgs y explica qué cambia y por qué podría pasar. Si confirmas, envía una muestra de filas enmascaradas.',
  'logi.wave1.queryExplorer.explainDiff.noContext': 'Activa el modo comparación y ejecuta la consulta en las dos orgs para poder explicar las diferencias.',
  'logi.wave1.queryExplorer.applied': 'Consulta puesta en el editor. Revísala y ejecútala tú.',
  'logi.wave1.queryExplorer.applyError': 'No se ha podido escribir la consulta en el editor.',

  // ── Anonymous Apex ───────────────────────────────────────────────────────────────────
  'logi.wave1.anonymousApex.explainError.label': 'Explicar el error',
  'logi.wave1.anonymousApex.explainError.description': 'Explica el error de compilación o de ejecución de la última ejecución, con la línea afectada y cómo resolverlo. Envía tu script y el mensaje de error, no el log.',
  'logi.wave1.anonymousApex.explainError.noContext': 'La última ejecución no ha dado errores. Ejecuta el script y, si falla, vuelve a pulsar.',
  'logi.wave1.anonymousApex.suggestFix.label': 'Proponer corrección',
  'logi.wave1.anonymousApex.suggestFix.description': 'Propone el script corregido y lo coloca en el editor al aplicarlo. No se ejecuta ni se guarda: revísalo y ejecútalo tú.',
  'logi.wave1.anonymousApex.suggestFix.noContext': 'La última ejecución no ha dado errores. Ejecuta el script y, si falla, vuelve a pulsar.',
  'logi.wave1.anonymousApex.draftScript.label': 'Generar un script',
  'logi.wave1.anonymousApex.draftScript.description': 'Escribe un script a partir de lo que has descrito en el editor. Atención: el script puede escribir datos en la org cuando lo ejecutes; revísalo antes de ejecutarlo.',
  'logi.wave1.anonymousApex.draftScript.noContext': 'Describe en el editor lo que quieres que haga el script y vuelve a pulsar.',
  'logi.wave1.anonymousApex.applied': 'Script puesto en el editor. No se ha ejecutado: revísalo antes de ejecutarlo.',
  'logi.wave1.anonymousApex.applyError': 'No se ha podido escribir el script en el editor.',

  // ── Deployments ──────────────────────────────────────────────────────────────────────
  'logi.wave1.deployStatus.explainFailure.label': 'Explicar el fallo y el orden de arreglo',
  'logi.wave1.deployStatus.explainFailure.description': 'Explica por qué ha fallado el despliegue (componentes, tests y cobertura) y en qué orden conviene arreglarlo.',
  'logi.wave1.deployStatus.explainFailure.noContext': 'Abre el detalle de un despliegue fallido (o expándelo en la lista de fallidos) para analizarlo.',
  'logi.wave1.deployStatus.teamSummary.label': 'Resumen para el equipo',
  'logi.wave1.deployStatus.teamSummary.description': 'Redacta un resumen breve del despliegue para pegarlo en un canal o en un ticket.',
  'logi.wave1.deployStatus.teamSummary.noContext': 'Abre el detalle de un despliegue para poder resumirlo.',

  // ── Apex tests hub ───────────────────────────────────────────────────────────────────
  'logi.wave1.apexTests.explainFailure.label': 'Explicar el fallo del test',
  'logi.wave1.apexTests.explainFailure.description': 'Explica por qué fallan los tests con su mensaje, la traza y el código de la clase de test, y cómo arreglarlos.',
  'logi.wave1.apexTests.explainFailure.noContext': 'Expande una ejecución con tests fallidos en el hub para analizarla.',
  'logi.wave1.apexTests.groupFailures.label': 'Agrupar fallos por causa',
  'logi.wave1.apexTests.groupFailures.description': 'Agrupa los tests fallidos que comparten la misma causa y sugiere por cuál empezar.',
  'logi.wave1.apexTests.groupFailures.noContext': 'Expande una ejecución con tests fallidos en el hub para agruparlos.',
  'logi.wave1.apexTests.suggestTests.label': 'Sugerir tests para líneas sin cobertura',
  'logi.wave1.apexTests.suggestTests.description': 'Propone métodos de test para las líneas sin cobertura de la clase menos cubierta de la ejecución. Son sugerencias: no se crea ni se despliega nada.',
  'logi.wave1.apexTests.suggestTests.noContext': 'Expande una ejecución terminada con datos de cobertura para poder sugerir tests.',

  // ── Limits ───────────────────────────────────────────────────────────────────────────
  'logi.wave1.orgLimits.interpret.label': 'Interpretar límites',
  'logi.wave1.orgLimits.interpret.description': 'Ordena los límites por gravedad según tu umbral de aviso y explica qué vigilar primero.',
  'logi.wave1.orgLimits.interpret.noContext': 'Pulsa "Actualizar límites" para cargar los datos y vuelve a intentarlo.',

  // ── Environment status ───────────────────────────────────────────────────────────────
  'logi.wave1.environmentStatus.explainImpact.label': 'Explicar el impacto de incidentes',
  'logi.wave1.environmentStatus.explainImpact.description': 'Explica cómo afectan los incidentes y mantenimientos de Salesforce Trust a tus entornos.',
  'logi.wave1.environmentStatus.explainImpact.noContext': 'Pulsa "Actualizar" para cargar el estado de los entornos y vuelve a intentarlo.',

  // ── Logs list ────────────────────────────────────────────────────────────────────────
  'logi.wave1.debugLog.triage.label': 'Triaje de logs',
  'logi.wave1.debugLog.triage.description': 'Revisa la lista (estado, duración, operación y usuario) y te dice cuáles fallaron y cuáles abrir primero. No lee el contenido de los logs.',
  'logi.wave1.debugLog.triage.noContext': 'Carga la lista de logs (elige entorno y rango de fechas) y vuelve a intentarlo.',
  'logi.wave1.debugLog.opened': 'Log abierto en el visor.',
  'logi.wave1.debugLog.openError': 'No se ha podido abrir ese log. Comprueba que sigue en la lista.'
};

export const logiWave1En = {
  // ── Query Explorer ───────────────────────────────────────────────────────────────────
  'logi.wave1.queryExplorer.nlToSoql.label': 'Write the query',
  'logi.wave1.queryExplorer.nlToSoql.description': 'Turns what you typed in the editor (for example, "accounts in Spain without contacts") into SOQL, using the objects and fields of your org. It only fills the editor: nothing is run.',
  'logi.wave1.queryExplorer.nlToSoql.noContext': 'Type in the editor what you want to query (for example, "open opportunities this month") and press again.',
  'logi.wave1.queryExplorer.explainError.label': 'Explain and fix the error',
  'logi.wave1.queryExplorer.explainError.description': 'Explains why the last query failed and proposes the corrected version, checking it against your org schema. No records are sent.',
  'logi.wave1.queryExplorer.explainError.noContext': 'The last query did not return an error. Run a query that fails to get it explained.',
  'logi.wave1.queryExplorer.interpretResults.label': 'Interpret results',
  'logi.wave1.queryExplorer.interpretResults.description': 'Summarises the volume, patterns and data-quality issues of the result. If you confirm, it sends a sample of rows with emails, phone numbers and IBANs masked.',
  'logi.wave1.queryExplorer.interpretResults.noContext': 'There are no results yet. Run the query first.',
  'logi.wave1.queryExplorer.explainDiff.label': 'Explain differences between orgs',
  'logi.wave1.queryExplorer.explainDiff.description': 'Compares the result of the same query in both orgs and explains what differs and why it might happen. If you confirm, it sends a sample of masked rows.',
  'logi.wave1.queryExplorer.explainDiff.noContext': 'Turn on compare mode and run the query in both orgs to get the differences explained.',
  'logi.wave1.queryExplorer.applied': 'Query placed in the editor. Review it and run it yourself.',
  'logi.wave1.queryExplorer.applyError': 'The query could not be written to the editor.',

  // ── Anonymous Apex ───────────────────────────────────────────────────────────────────
  'logi.wave1.anonymousApex.explainError.label': 'Explain the error',
  'logi.wave1.anonymousApex.explainError.description': 'Explains the compile or runtime error of the last run, with the affected line and how to resolve it. It sends your script and the error message, not the log.',
  'logi.wave1.anonymousApex.explainError.noContext': 'The last run had no errors. Run the script and, if it fails, press again.',
  'logi.wave1.anonymousApex.suggestFix.label': 'Suggest a fix',
  'logi.wave1.anonymousApex.suggestFix.description': 'Proposes the corrected script and puts it in the editor when you apply it. It is not executed or saved: review it and run it yourself.',
  'logi.wave1.anonymousApex.suggestFix.noContext': 'The last run had no errors. Run the script and, if it fails, press again.',
  'logi.wave1.anonymousApex.draftScript.label': 'Generate a script',
  'logi.wave1.anonymousApex.draftScript.description': 'Writes a script from what you described in the editor. Warning: the script may write data to the org when you run it; review it before running.',
  'logi.wave1.anonymousApex.draftScript.noContext': 'Describe in the editor what the script should do and press again.',
  'logi.wave1.anonymousApex.applied': 'Script placed in the editor. It has not been run: review it before running.',
  'logi.wave1.anonymousApex.applyError': 'The script could not be written to the editor.',

  // ── Deployments ──────────────────────────────────────────────────────────────────────
  'logi.wave1.deployStatus.explainFailure.label': 'Explain the failure and the fix order',
  'logi.wave1.deployStatus.explainFailure.description': 'Explains why the deployment failed (components, tests and coverage) and in which order to fix it.',
  'logi.wave1.deployStatus.explainFailure.noContext': 'Open the detail of a failed deployment (or expand it in the failed list) to analyse it.',
  'logi.wave1.deployStatus.teamSummary.label': 'Team summary',
  'logi.wave1.deployStatus.teamSummary.description': 'Writes a short deployment summary you can paste into a channel or a ticket.',
  'logi.wave1.deployStatus.teamSummary.noContext': 'Open the detail of a deployment to summarise it.',

  // ── Apex tests hub ───────────────────────────────────────────────────────────────────
  'logi.wave1.apexTests.explainFailure.label': 'Explain the test failure',
  'logi.wave1.apexTests.explainFailure.description': 'Explains why tests fail using their message, stack trace and the test class code, and how to fix them.',
  'logi.wave1.apexTests.explainFailure.noContext': 'Expand a run with failing tests in the hub to analyse it.',
  'logi.wave1.apexTests.groupFailures.label': 'Group failures by cause',
  'logi.wave1.apexTests.groupFailures.description': 'Groups the failing tests that share the same cause and suggests where to start.',
  'logi.wave1.apexTests.groupFailures.noContext': 'Expand a run with failing tests in the hub to group them.',
  'logi.wave1.apexTests.suggestTests.label': 'Suggest tests for uncovered lines',
  'logi.wave1.apexTests.suggestTests.description': 'Proposes test methods for the uncovered lines of the least-covered class in the run. These are suggestions: nothing is created or deployed.',
  'logi.wave1.apexTests.suggestTests.noContext': 'Expand a finished run with coverage data to get test suggestions.',

  // ── Limits ───────────────────────────────────────────────────────────────────────────
  'logi.wave1.orgLimits.interpret.label': 'Interpret limits',
  'logi.wave1.orgLimits.interpret.description': 'Ranks the limits by severity using your warning threshold and explains what to watch first.',
  'logi.wave1.orgLimits.interpret.noContext': 'Press "Refresh limits" to load the data and try again.',

  // ── Environment status ───────────────────────────────────────────────────────────────
  'logi.wave1.environmentStatus.explainImpact.label': 'Explain incident impact',
  'logi.wave1.environmentStatus.explainImpact.description': 'Explains how Salesforce Trust incidents and maintenances affect your environments.',
  'logi.wave1.environmentStatus.explainImpact.noContext': 'Press "Refresh" to load the environment status and try again.',

  // ── Logs list ────────────────────────────────────────────────────────────────────────
  'logi.wave1.debugLog.triage.label': 'Triage logs',
  'logi.wave1.debugLog.triage.description': 'Reviews the list (status, duration, operation and user) and tells you which logs failed and which to open first. It does not read the log contents.',
  'logi.wave1.debugLog.triage.noContext': 'Load the log list (choose an environment and a date range) and try again.',
  'logi.wave1.debugLog.opened': 'Log opened in the viewer.',
  'logi.wave1.debugLog.openError': 'That log could not be opened. Check that it is still in the list.'
};
