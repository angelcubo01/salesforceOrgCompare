/** Textos de ayuda (help.tool.*) y onboarding (onboarding.tool.*) — ES y EN. */

export const helpOnboardingEs = {
  'help.tool.FlowAnalyzer.title': 'Ayuda de Flow Analyzer',
  'help.tool.FlowAnalyzer.lead': 'Busca un flow por etiqueta o nombre API. Elige una o dos versiones del entorno de origen, o activa Comparar entornos en la cabecera y elige el destino.',
  'help.tool.FlowAnalyzer.body1': 'En Visual puedes mover el lienzo y arrastrar nodos. Usa Ajustar vista para ver el conjunto o elige un elemento para centrarlo. Aislar conexiones muestra sus vecinos directos.',
  'help.tool.FlowAnalyzer.body2': 'El inspector muestra condiciones, configuración, conexiones y referencias. Los cambios llevan a la propiedad correspondiente en Texto, donde puedes consultar el JSON original.',
  'help.tool.FlowAnalyzer.body3': 'Los hallazgos son comprobaciones estáticas. Logi puede ayudarte a interpretarlos a partir de un resumen de recuentos y tipos. Los valores y el JSON permanecen en el visor.',
  'onboarding.tool.FlowAnalyzer.title': 'Guía de Flow Analyzer',
  'onboarding.tool.FlowAnalyzer.lead': 'Revisa el comportamiento de un flow en el diagrama o en sus metadatos.',
  'onboarding.tool.FlowAnalyzer.step1': 'Elige el entorno origen. Para comparar con otro, activa Comparar entornos en la cabecera y elige un destino.',
  'onboarding.tool.FlowAnalyzer.step2': 'Busca un flow por etiqueta o API name y elige las versiones a revisar.',
  'onboarding.tool.FlowAnalyzer.step3': 'Comparar entornos analiza el mismo flow en ambos entornos. Desactívalo para revisar solo el origen.',
  'onboarding.tool.FlowAnalyzer.step4': 'Alterna entre el diagrama visual y la vista de metadata. Los hallazgos son comprobaciones estáticas.',
  'help.open': 'Ayuda',
  'help.openTitle': 'Guía de la herramienta actual',
  'help.close': 'Cerrar',
  'help.title': 'Ayuda',

  'help.tool.home.title': 'Primeros pasos',
  'help.tool.home.lead':
    'Salesforce Org Compare te permite trabajar con varios entornos Salesforce desde el navegador.',
  'help.tool.home.body1':
    'Conecta tus entornos desde el icono de la extensión. Allí puedes añadir el entorno de la pestaña actual, poner alias y agruparlos (por ejemplo PRO, UAT).',
  'help.tool.home.body2':
    'En la barra superior elige un área: Comparador, Desarrollo, Análisis, Monitorización o Manifiestos. Cada área agrupa herramientas en un submenú.',
  'help.tool.home.body3':
    'La primera vez que abras una herramienta verás un resumen breve. Usa Ctrl+K (⌘K en Mac) para saltar a metadatos, herramientas o scripts guardados. Ctrl+Shift+P también seguirá funcionando temporalmente.',
  'help.tool.home.body4':
    'Atajos útiles: Ctrl+Enter (⌘↵) ejecutar consultas o Apex anónimo; Ctrl+S (⌘S) guardar en editores; F2 renombrar scripts; Escape cerrar modales; ? o Ayuda para esta ventana.',

  'help.tool.Comparator.title': 'Comparador de metadatos',
  'help.tool.Comparator.lead':
    'Revisa si un metadato es idéntico o ha cambiado entre dos entornos antes de desplegar.',
  'help.tool.Comparator.body1':
    'El panel izquierdo lista clases Apex, LWC, Aura, Visualforce, perfiles, permission sets y más. Los indicadores marcan igual o distinto antes de abrir el fichero.',
  'help.tool.Comparator.body2':
    'Puedes comparar un package.xml de tu equipo con un entorno, o dos manifiestos entre sí.',
  'help.tool.Comparator.body3':
    'Desde la barra del visor copia el diff, ignora espacios en blanco, exporta HTML o descarga el componente con Retrieve. Activa Vista única para abrir un componente solo en el entorno izquierdo, sin comparar.',

  'help.tool.ApexTests.title': 'Hub de tests Apex',
  'help.tool.ApexTests.lead':
    'Ejecuta tests automatizados en un entorno y revisa resultados, fallos y cobertura sin salir de la aplicación.',
  'help.tool.ApexTests.body1':
    'Elige clases, métodos o suites de test y lanza la ejecución. El progreso y el resumen aparecen en pantalla.',
  'help.tool.ApexTests.body2':
    'Cuando termine, abre el detalle de cada test, la cobertura por línea o exporta el informe.',
  'help.tool.ApexTests.body3':
    'Útil antes de un deploy para comprobar que los tests pasan y que la cobertura no ha bajado.',

  'help.tool.QuickEdit.title': 'Editor Apex',
  'help.tool.QuickEdit.lead':
    'Busca una clase o trigger, edítala y publícala en el entorno seleccionado.',
  'help.tool.QuickEdit.body1':
    'Escribe el nombre en el buscador y abre el fichero en el panel con resaltado de sintaxis.',
  'help.tool.QuickEdit.body2':
    'Validate comprueba el código sin guardarlo; Deploy lo publica en el entorno.',
  'help.tool.QuickEdit.body3':
    'Sigue el estado del deploy en Deploy Status si has lanzado una publicación.',

  'help.tool.LightningQuickEdit.title': 'Editor Lightning',
  'help.tool.LightningQuickEdit.lead':
    'Edita componentes LWC y Aura y despliégalos en el entorno seleccionado.',
  'help.tool.LightningQuickEdit.body1':
    'Busca el bundle por nombre y edita HTML, JavaScript o markup en el panel.',
  'help.tool.LightningQuickEdit.body2':
    'Validate y Deploy funcionan igual que en el editor Apex.',
  'help.tool.LightningQuickEdit.body3':
    'Compara el mismo componente en el comparador si quieres ver diferencias con otro entorno.',

  'help.tool.AnonymousApex.title': 'Anonymous Apex',
  'help.tool.AnonymousApex.lead':
    'Ejecuta un fragmento de Apex puntual para probar lógica o consultar datos sin crear una clase.',
  'help.tool.AnonymousApex.body1':
    'Selecciona el entorno, escribe el código y pulsa Ejecutar.',
  'help.tool.AnonymousApex.body2':
    'Revisa la salida, los errores o abre el log generado en el visor de logs.',
  'help.tool.AnonymousApex.body3':
    'Guarda scripts que uses a menudo en la biblioteca para reutilizarlos.',

  'help.tool.QueryExplorer.title': 'Data export',
  'help.tool.QueryExplorer.lead':
    'Consulta registros del entorno, guarda consultas útiles y compara resultados entre entornos.',
  'help.tool.QueryExplorer.body1':
    'Escribe una consulta de datos (por ejemplo registros de Account) y pulsa Ejecutar.',
  'help.tool.QueryExplorer.body2':
    'Guarda consultas con nombre y exporta resultados a CSV o JSON si lo necesitas.',
  'help.tool.QueryExplorer.body3':
    'Activa Modo comparación para ejecutar la misma consulta en dos entornos y ver diferencias alineadas.',

  'help.tool.DebugLogBrowser.title': 'Debug Log Browser',
  'help.tool.DebugLogBrowser.lead':
    'Lista y filtra los logs de depuración del entorno para investigar errores o comportamiento inesperado.',
  'help.tool.DebugLogBrowser.body1':
    'Selecciona el entorno y actualiza la lista. Filtra por usuario, aplicación o fechas.',
  'help.tool.DebugLogBrowser.body2':
    'Abre un log en el visor estructurado para ver consultas, errores, límites y mensajes de depuración sin leer el archivo línea a línea.',
  'help.tool.DebugLogBrowser.body3':
    'Elimina logs antiguos en bloque si necesitas liberar espacio en el entorno.',

  'help.tool.ApexCoverageCompare.title': 'Comparar cobertura Apex',
  'help.tool.ApexCoverageCompare.lead':
    'Comprueba si las clases Apex tienen la misma cobertura de tests en dos entornos.',
  'help.tool.ApexCoverageCompare.body1':
    'Selecciona ambos entornos y carga la cobertura para obtener el porcentaje de cada clase.',
  'help.tool.ApexCoverageCompare.body2':
    'La tabla muestra el delta entre entornos. Ordena por diferencia para ver lo más desalineado.',
  'help.tool.ApexCoverageCompare.body3':
    'Abre el detalle por línea si una clase tiene cobertura distinta y quieres ver qué líneas faltan.',

  'help.tool.FieldDependency.title': 'Dependencias de picklist',
  'help.tool.FieldDependency.lead':
    'Compara cómo se relacionan los valores de listas desplegables dependientes entre entornos.',
  'help.tool.FieldDependency.body1':
    'Elige un objeto del entorno de referencia y obtén sus metadatos.',
  'help.tool.FieldDependency.body2':
    'Revisa el diff de dependencias entre el entorno izquierdo y el derecho.',
  'help.tool.FieldDependency.body3':
    'Útil cuando un campo dependiente se comporta distinto tras un deploy o una migración de datos.',

  'help.tool.DependencyExplorer.title': 'Explorador de dependencias',
  'help.tool.DependencyExplorer.lead':
    'Descubre qué metadatos usa un componente — o qué lo referencia — antes de cambiarlo o desplegarlo.',
  'help.tool.DependencyExplorer.body1':
    'Elige el tipo de metadato y busca el componente por nombre.',
  'help.tool.DependencyExplorer.body2':
    'Pulsa Analizar. Puedes ampliar el análisis a dependencias indirectas o comparar dos entornos.',
  'help.tool.DependencyExplorer.body3':
    'Exporta un resumen, CSV o package.xml desde el menú ⋯ para documentar el impacto.',

  'help.tool.PermissionDiff.title': 'Analizador de permisos',
  'help.tool.PermissionDiff.lead':
    'Consulta qué puede hacer un perfil o permission set, o quién tiene acceso a un objeto o campo.',
  'help.tool.PermissionDiff.body1':
    'Elige la pestaña que quieras analizar: perfil/permission set, objeto/campo, custom permission o usuario.',
  'help.tool.PermissionDiff.body2':
    'Escribe el nombre y elige una sugerencia. Los resultados se obtienen en vivo del entorno.',
  'help.tool.PermissionDiff.body3':
    'Activa Modo comparación para ver qué permisos difieren entre los dos entornos seleccionados.',

  'help.tool.CustomSettingsCompare.title': 'Comparar Custom Settings',
  'help.tool.CustomSettingsCompare.lead':
    'Revisa si los valores de tus Custom Settings coinciden entre entornos, registro a registro.',
  'help.tool.CustomSettingsCompare.body1':
    'Selecciona ambos entornos. Los tipos disponibles se cargan desde el de referencia.',
  'help.tool.CustomSettingsCompare.body2':
    'Elige un tipo y revisa la tabla con los valores de cada registro en ambos lados.',
  'help.tool.CustomSettingsCompare.body3':
    'Activa «solo diferencias» para centrarte en registros que no coinciden antes de un deploy.',

  'help.tool.CustomMetadataCompare.title': 'Comparar Custom Metadata',
  'help.tool.CustomMetadataCompare.lead':
    'Contrasta registros de Custom Metadata entre dos entornos campo a campo.',
  'help.tool.CustomMetadataCompare.body1':
    'Selecciona ambos entornos y espera a que carguen los tipos de metadata disponibles.',
  'help.tool.CustomMetadataCompare.body2':
    'Elige un tipo y revisa cada registro con sus campos alineados entre entornos.',
  'help.tool.CustomMetadataCompare.body3':
    'Filtra por diferencias para localizar registros desalineados que puedan afectar al comportamiento.',

  'help.tool.RecordCompare.title': 'Comparar registros',
  'help.tool.RecordCompare.lead':
    'Compara los campos de un registro entre dos entornos o de dos registros distintos.',
  'help.tool.RecordCompare.body1':
    'Selecciona los entornos y el objeto, o introduce directamente el Id del registro.',
  'help.tool.RecordCompare.body2':
    'Busca el registro o pega su Id en cada lado según el modo que elijas.',
  'help.tool.RecordCompare.body3':
    'La tabla resalta campos iguales y distintos — útil para validar datos tras una migración o un deploy.',

  'help.tool.EnvironmentStatus.title': 'Estado entornos Salesforce',
  'help.tool.EnvironmentStatus.lead':
    'Vista general de todos tus entornos guardados: versión, instancia, estado de Trust y sesión.',
  'help.tool.EnvironmentStatus.body1':
    'La tabla lista cada entorno sin tener que seleccionarlo en el desplegable superior.',
  'help.tool.EnvironmentStatus.body2':
    'Revisa si la sesión sigue activa, la versión de API y el estado de Trust de Salesforce.',
  'help.tool.EnvironmentStatus.body3':
    'Usa los enlaces a Trust o Company Info si sospechas una incidencia en la instancia.',

  'help.tool.OrgLimits.title': 'Límites del entorno',
  'help.tool.OrgLimits.lead':
    'Consulta cuánto has consumido de cada límite operativo del entorno (consultas, almacenamiento, etc.).',
  'help.tool.OrgLimits.body1':
    'Elige el entorno y los límites se cargan solos. Las barras muestran el uso respecto al máximo.',
  'help.tool.OrgLimits.body2':
    'Pasa el cursor sobre una barra para ver cifras concretas.',
  'help.tool.OrgLimits.body3':
    'Activa comparación para ver dos entornos en paralelo y detectar desequilibrios.',

  'help.tool.DeployStatus.title': 'Deploy Status',
  'help.tool.DeployStatus.lead':
    'Sigue en tiempo real los deploy en curso y consulta el historial reciente del entorno.',
  'help.tool.DeployStatus.body1':
    'Las ruedas de progreso muestran componentes desplegados y tests en ejecución.',
  'help.tool.DeployStatus.body2':
    'Explora el historial paginado y abre el detalle de cada deploy.',
  'help.tool.DeployStatus.body3':
    'Útil después de un Validate o Deploy desde los editores para confirmar que terminó bien.',

  'help.tool.SetupAuditTrail.title': 'Historial de cambios en setup',
  'help.tool.SetupAuditTrail.lead':
    'Audita quién cambió qué en la configuración del entorno y cuándo.',
  'help.tool.SetupAuditTrail.body1':
    'Filtra por usuario, tipo de acción o rango de fechas según tu revisión.',
  'help.tool.SetupAuditTrail.body2':
    'La tabla muestra cada cambio con fecha, usuario y descripción.',
  'help.tool.SetupAuditTrail.body3':
    'Consulta el historial antes de un deploy para saber qué se ha modificado recientemente.',

  'help.tool.FieldHistory.title': 'Historial de campos',
  'help.tool.FieldHistory.lead':
    'Consulta quién cambió el valor de un campo en un registro cuando el objeto tiene track history activado.',
  'help.tool.FieldHistory.body1':
    'Elige el entorno, escribe el nombre del objeto y pulsa Cargar objeto.',
  'help.tool.FieldHistory.body2':
    'Introduce el Id del registro y ajusta fechas o filtros de usuario.',
  'help.tool.FieldHistory.body3':
    'Pulsa Cargar historial para ver el valor anterior y el nuevo de cada cambio.',

  'help.tool.GeneratePackageXml.title': 'Generar package.xml',
  'help.tool.GeneratePackageXml.lead':
    'Arma un package.xml eligiendo tipos de metadatos y miembros para tu próximo retrieve o deploy.',
  'help.tool.GeneratePackageXml.body1':
    'Selecciona el entorno de referencia y marca los tipos y miembros que quieres incluir. El XML se genera a la derecha.',
  'help.tool.GeneratePackageXml.body2':
    'Descarga el archivo o lanza Retrieve ZIP para obtener el contenido desde el entorno.',
  'help.tool.GeneratePackageXml.body3':
    'Activa Modo comparación para alinear la selección con otro entorno y ver qué falta o sobra.',

  'help.tool.MetadataTypeCompare.title': 'Comparar tipo de metadatos',
  'help.tool.MetadataTypeCompare.lead':
    'Compara de un vistazo qué miembros de un tipo de metadatos existen en cada entorno y cuáles difieren.',
  'help.tool.MetadataTypeCompare.body1':
    'Selecciona ambos entornos, elige un tipo en el desplegable y pulsa Comparar.',
  'help.tool.MetadataTypeCompare.body2':
    'La tabla muestra el estado de cada miembro: igual, distinto, solo en un entorno, etc.',
  'help.tool.MetadataTypeCompare.body3':
    'Si el tipo tiene muchos miembros, usa «solo diferencias» antes de revisar fila a fila. Abre un miembro en el comparador para ver el detalle.',

  'help.tool.ObjectDescribe.title': 'Describe de objeto',
  'help.tool.ObjectDescribe.lead':
    'Explora el esquema de un objeto Salesforce: campos, tipos, relaciones y permisos de lectura/escritura.',
  'help.tool.ObjectDescribe.body1':
    'Selecciona el entorno: los objetos se cargan solos en el desplegable.',
  'help.tool.ObjectDescribe.body2':
    'Elige un objeto y revisa la tabla de campos con API name, tipo y flags updateable/createable.',
  'help.tool.ObjectDescribe.body3':
    'Útil antes de montar consultas SOQL, imports CSV o comparar estructuras entre entornos.',

  'help.tool.DataWorkbench.title': 'Data import',
  'help.tool.DataWorkbench.lead':
    'Importa datos masivos (CSV, Excel o JSON) mediante SOAP.',
  'help.tool.DataWorkbench.body1':
    'Elige el objeto y la operación que quieres ejecutar sobre los datos.',
  'help.tool.DataWorkbench.body2':
    'Pega o carga un fichero, revisa el mapeo de columnas y ejecuta insert, update, upsert o delete.',
  'help.tool.DataWorkbench.body3':
    'Las operaciones de escritura respetan el control de org de solo lectura y la política de DML de la extensión.',

  'help.tool.PermissionAccess.title': 'Acceso a objetos y campos',
  'help.tool.PermissionAccess.lead':
    'Concede o retira permisos de objeto y campo en varios perfiles y permission sets sin entrar en Setup.',
  'help.tool.PermissionAccess.body1':
    'Busca un objeto por etiqueta o API name para cargar automáticamente una única matriz de perfiles y permission sets. Después puedes buscar uno de sus campos con el mismo patrón de autocompletado.',
  'help.tool.PermissionAccess.body2':
    'Cada checkbox representa el estado final de un permiso y añade su cambio a la cola. Al elegir un campo, la matriz se reduce a Ver y Editar.',
  'help.tool.PermissionAccess.body3':
    'Cada cambio se procesa de forma aislada: los válidos continúan aunque otro falle, y Reintentar fallidos no repite los ya aplicados.',

  'help.tool.RestExplorer.title': 'REST Explorer',
  'help.tool.RestExplorer.lead':
    'Llama a la REST API de Salesforce con la sesión del entorno seleccionado y revisa la respuesta JSON.',
  'help.tool.RestExplorer.body1':
    'Elige método HTTP, escribe la ruta (por ejemplo /services/data/vXX.X/sobjects/Account/describe) y pulsa Enviar.',
  'help.tool.RestExplorer.body2':
    'La URL base y la versión de API se rellenan según el entorno conectado.',
  'help.tool.RestExplorer.body3':
    'Ideal para probar endpoints antes de integrarlos en Apex o herramientas externas.',

  'help.tool.EventMonitor.title': 'Event Monitor',
  'help.tool.EventMonitor.lead':
    'Suscríbete a Platform Events, Change Events y canales en tiempo real con replay configurable.',
  'help.tool.EventMonitor.body1':
    'Selecciona el tipo de canal, carga la lista disponible y elige el canal al que suscribirte.',
  'help.tool.EventMonitor.body2':
    'Los eventos recibidos aparecen en la tabla con hora, replay Id y payload. Filtra por texto en el payload.',
  'help.tool.EventMonitor.body3':
    'Replay Id -1 recibe solo eventos nuevos; -2 recupera eventos almacenados (pide confirmación).',

  'help.tool.BulkJobMonitor.title': 'Monitor Bulk API',
  'help.tool.BulkJobMonitor.lead':
    'Consulta el estado de un trabajo Bulk API (v1 o v2) y descarga resultados de batches o ingest.',
  'help.tool.BulkJobMonitor.body1':
    'Introduce el Job Id (750…) del entorno seleccionado y pulsa Cargar job.',
  'help.tool.BulkJobMonitor.body2':
    'Se detecta automáticamente Bulk 2.0 ingest/query o Bulk 1.0 async según la respuesta de la org.',
  'help.tool.BulkJobMonitor.body3':
    'Descarga CSV de resultados correctos, fallidos o de query desde la tabla de batches.',

  'help.tool.ApexCoverageViewer.title': 'Visor de cobertura Apex',
  'help.tool.ApexCoverageViewer.lead':
    'Muestra qué líneas de una clase Apex están cubiertas por tests y cuáles no.',
  'help.tool.ApexCoverageViewer.body1':
    'Las líneas verdes están cubiertas; las rojas no lo están. Se abre desde el hub de tests o el comparador de cobertura.',
  'help.tool.ApexCoverageViewer.body2':
    'En modo comparación ves dos entornos lado a lado para la misma clase.',
  'help.tool.ApexCoverageViewer.body3':
    'Útil para entender por qué la cobertura de una clase bajó o qué líneas faltan por testear.',

  'onboarding.gotIt': 'Entendido',
  'onboarding.common.previous': 'Anterior',
  'onboarding.common.next': 'Siguiente',
  'onboarding.common.finish': 'Finalizar',
  'onboarding.common.skip': 'Saltar tour',
  'onboarding.common.progress': 'Paso {{current}} de {{total}}',
  'onboarding.common.startTour': 'Iniciar tour',
  'onboarding.common.repeatTour': 'Repetir tour',
  'onboarding.common.contextTitle': 'Empieza aquí',
  'onboarding.common.prepareTitle': 'Configura la herramienta',
  'onboarding.common.actionTitle': 'Completa el flujo',
  'onboarding.common.resultTitle': 'Resultado y siguientes pasos',
  'onboarding.common.viewsTitle': 'Vistas de la herramienta',
  'onboarding.common.overviewLabel': 'QUÉ VAS A CONSEGUIR',
  'onboarding.common.contextLabel': 'PUNTO DE PARTIDA',
  'onboarding.common.prepareLabel': 'PREPARA EL FLUJO',
  'onboarding.common.actionLabel': 'ACCIÓN PRINCIPAL',
  'onboarding.common.resultLabel': 'REVISA EL RESULTADO',
  'onboarding.common.stepFocus': 'En este paso',
  'onboarding.common.overviewNote': 'Tour breve de {count} pasos. Puedes salir cuando quieras.',
  'onboarding.common.actionNote': 'No se ejecutará nada durante el tour; vuelve aquí cuando estés listo.',
  'onboarding.common.resultNote': 'Listo: al finalizar puedes continuar desde este punto.',

  'onboarding.tool.Comparator.title': 'Comparador de metadatos',
  'onboarding.tool.Comparator.lead':
    'Compara el mismo componente entre dos entornos y ves las diferencias resaltadas.',
  'onboarding.tool.Comparator.step1': 'Elige a la izquierda el entorno de referencia y a la derecha el que quieres comparar.',
  'onboarding.tool.Comparator.step2': 'Busca un componente por nombre y ábrelo para ver las diferencias resaltadas.',
  'onboarding.tool.Comparator.step3': 'También puedes cargar un package.xml local desde la barra superior para comparar sus componentes.',

  'onboarding.tool.ApexTests.title': 'Hub de tests Apex',
  'onboarding.tool.ApexTests.lead':
    'Ejecuta tests automatizados y revisa resultados sin salir de la aplicación.',
  'onboarding.tool.ApexTests.step1': 'Elige el entorno donde se ejecutarán los tests.',
  'onboarding.tool.ApexTests.step2': 'Abre el selector para elegir clases, métodos o suites y lanzar la ejecución.',
  'onboarding.tool.ApexTests.step3': 'Cada ejecución aparece aquí con su estado. Abre sus resultados, la cobertura o la exportación desde la fila.',

  'onboarding.tool.QuickEdit.title': 'Editor Apex',
  'onboarding.tool.QuickEdit.lead':
    'Busca, edita y publica clases y triggers en el entorno seleccionado.',
  'onboarding.tool.QuickEdit.step1': 'Busca la clase o el trigger Apex que quieres editar.',
  'onboarding.tool.QuickEdit.step2': 'Edita el código aquí. Tus cambios se quedan en local hasta que hagas deploy.',
  'onboarding.tool.QuickEdit.step3': 'Validate comprueba el cambio sin guardarlo en el entorno; Deploy lo publica.',
  'onboarding.tool.QuickEdit.step4': 'Aquí aparecen los mensajes de compilación y de tests del último Validate o Deploy.',

  'onboarding.tool.LightningQuickEdit.title': 'Editor Lightning',
  'onboarding.tool.LightningQuickEdit.lead':
    'Busca componentes LWC y Aura, edítalos y despliégalos en el entorno seleccionado.',
  'onboarding.tool.LightningQuickEdit.step1': 'Busca el bundle LWC o Aura que quieres editar.',
  'onboarding.tool.LightningQuickEdit.step2': 'Edita los archivos del bundle aquí. Tus cambios se quedan en local hasta que hagas deploy.',
  'onboarding.tool.LightningQuickEdit.step3': 'Validate comprueba el cambio sin guardarlo en el entorno; Deploy lo publica.',
  'onboarding.tool.LightningQuickEdit.step4': 'Aquí aparecen los mensajes de compilación del último Validate o Deploy.',

  'onboarding.tool.AnonymousApex.title': 'Anonymous Apex',
  'onboarding.tool.AnonymousApex.lead':
    'Ejecuta fragmentos de Apex puntuales para probar lógica sin crear una clase.',
  'onboarding.tool.AnonymousApex.step1': 'Elige el entorno donde se ejecutará el script.',
  'onboarding.tool.AnonymousApex.step2': 'Ejecutar lanza el script en ese entorno. Comprueba el destino antes de ejecutar.',
  'onboarding.tool.AnonymousApex.step3': 'Scripts guardados conserva los que reutilizas, para no reescribirlos.',
  'onboarding.tool.AnonymousApex.step4': 'Escribe tu Apex aquí. El resultado y los errores aparecen debajo del editor.',

  'onboarding.tool.QueryExplorer.title': 'Data export',
  'onboarding.tool.QueryExplorer.lead':
    'Consulta registros del entorno, guarda consultas útiles y compara resultados entre entornos.',
  'onboarding.tool.QueryExplorer.step1': 'Escribe aquí tu SOQL o SOSL, por ejemplo una consulta sobre registros de Account.',
  'onboarding.tool.QueryExplorer.step2': 'Consultas guardadas te deja reabrir las que usas a menudo.',
  'onboarding.tool.QueryExplorer.step3': 'Ejecutar lanza la consulta en el entorno elegido. El modo comparación la lanza en los dos entornos.',
  'onboarding.tool.QueryExplorer.step4': 'Los resultados aparecen aquí. Expórtalos a CSV o JSON, o prepáralos para importar.',

  'onboarding.tool.DebugLogBrowser.title': 'Debug Log Browser',
  'onboarding.tool.DebugLogBrowser.lead':
    'Lista, filtra y abre logs de depuración del entorno.',
  'onboarding.tool.DebugLogBrowser.step1': 'Elige el entorno cuyos logs quieres ver.',
  'onboarding.tool.DebugLogBrowser.step2': 'Filtra por usuario, operación, estado, texto o rango de fechas.',
  'onboarding.tool.DebugLogBrowser.step3': 'Abre un log en el visor para ver consultas, errores y límites sin leer el archivo entero.',

  'onboarding.tool.ApexCoverageCompare.title': 'Comparar cobertura Apex',
  'onboarding.tool.ApexCoverageCompare.lead':
    'Comprueba si las clases tienen la misma cobertura de tests en dos entornos.',
  'onboarding.tool.ApexCoverageCompare.step1': 'Elige los dos entornos cuya cobertura quieres comparar.',
  'onboarding.tool.ApexCoverageCompare.step2': 'Cargar cobertura lee la cobertura de tests de cada entorno.',
  'onboarding.tool.ApexCoverageCompare.step3': 'La tabla muestra cada clase en paralelo con la diferencia. Abre una fila para ver el detalle por línea.',

  'onboarding.tool.FieldDependency.title': 'Dependencias de picklist',
  'onboarding.tool.FieldDependency.lead':
    'Compara cómo se relacionan los valores de listas desplegables dependientes entre entornos.',
  'onboarding.tool.FieldDependency.step1': 'Busca el objeto cuyas picklists dependientes quieres revisar.',
  'onboarding.tool.FieldDependency.step2': 'Obtener dependencias lee los campos controladores y dependientes de ese objeto.',
  'onboarding.tool.FieldDependency.step3': 'La tabla lista cada dependencia. Con un segundo entorno elegido, se resaltan las diferencias entre ambos.',

  'onboarding.tool.DependencyExplorer.title': 'Explorador de dependencias',
  'onboarding.tool.DependencyExplorer.lead':
    'Descubre qué metadatos usa un componente antes de cambiarlo o desplegarlo.',
  'onboarding.tool.DependencyExplorer.step1': 'Elige el tipo de metadata y busca el componente por nombre (mínimo 2 caracteres).',
  'onboarding.tool.DependencyExplorer.step2': 'Analizar encuentra lo que usa ese componente y lo que lo usa a él.',
  'onboarding.tool.DependencyExplorer.step3': 'Abre el menú ⋯ para exportar un resumen, un CSV o un package.xml del resultado.',
  'onboarding.tool.DependencyExplorer.step4': 'Las dependencias se agrupan aquí por categoría.',

  'onboarding.tool.PermissionDiff.title': 'Analizador de permisos',
  'onboarding.tool.PermissionDiff.lead':
    'Consulta qué puede hacer un perfil o permission set, o quién tiene acceso a un objeto.',
  'onboarding.tool.PermissionDiff.step1': 'Elige qué analizar: un perfil o permission set, un objeto o campo, un permiso personalizado o un usuario.',
  'onboarding.tool.PermissionDiff.step2': 'Escribe el nombre a consultar. El resultado muestra lo que permite ese acceso.',
  'onboarding.tool.PermissionDiff.step3': 'Activa el modo comparación para ver cómo difiere el mismo acceso entre dos entornos.',
  'onboarding.tool.PermissionDiff.step4': 'Aquí aparecen los permisos en detalle.',

  'onboarding.tool.CustomSettingsCompare.title': 'Comparar Custom Settings',
  'onboarding.tool.CustomSettingsCompare.lead':
    'Revisa si los valores de Custom Settings coinciden entre entornos registro a registro.',
  'onboarding.tool.CustomSettingsCompare.step1': 'Elige los dos entornos a comparar. Los tipos se leen del entorno de referencia.',
  'onboarding.tool.CustomSettingsCompare.step2': 'Elige un tipo de Custom Settings para compararlo registro a registro.',
  'onboarding.tool.CustomSettingsCompare.step3': 'Solo diferencias oculta los registros que ya coinciden.',
  'onboarding.tool.CustomSettingsCompare.step4': 'Los registros aparecen aquí, con cada valor distinto resaltado.',

  'onboarding.tool.CustomMetadataCompare.title': 'Comparar Custom Metadata',
  'onboarding.tool.CustomMetadataCompare.lead':
    'Contrasta registros de Custom Metadata entre dos entornos.',
  'onboarding.tool.CustomMetadataCompare.step1': 'Elige los dos entornos a comparar y espera a que carguen los tipos.',
  'onboarding.tool.CustomMetadataCompare.step2': 'Elige un tipo de Custom Metadata para compararlo campo a campo.',
  'onboarding.tool.CustomMetadataCompare.step3': 'Solo diferencias oculta los registros que ya coinciden.',
  'onboarding.tool.CustomMetadataCompare.step4': 'Los registros aparecen aquí, con cada valor distinto resaltado.',

  'onboarding.tool.RecordCompare.title': 'Comparar registros',
  'onboarding.tool.RecordCompare.lead':
    'Compara los campos de un registro entre dos entornos o de dos registros distintos.',
  'onboarding.tool.RecordCompare.step1': 'Elige los entornos y después el objeto o los Ids de los registros a comparar.',
  'onboarding.tool.RecordCompare.step2': 'Comparar lee ambos registros y alinea sus campos.',
  'onboarding.tool.RecordCompare.step3': 'La tabla resalta qué campos coinciden y cuáles difieren.',

  'onboarding.tool.EnvironmentStatus.title': 'Estado entornos Salesforce',
  'onboarding.tool.EnvironmentStatus.lead':
    'Vista general de todos tus entornos guardados: versión, instancia, Trust y sesión.',
  'onboarding.tool.EnvironmentStatus.step1': 'Cada fila es un entorno guardado con su versión, instancia y estado de sesión.',
  'onboarding.tool.EnvironmentStatus.step2': 'Actualizar vuelve a comprobar el estado. Usa los enlaces a Trust o Company Info para ver el detalle de incidencias.',
  'onboarding.tool.EnvironmentStatus.step3':
    'Usa los enlaces a Trust o Company Info para más detalle.',

  'onboarding.tool.OrgLimits.title': 'Límites del entorno',
  'onboarding.tool.OrgLimits.lead':
    'Consulta cuánto has consumido de cada límite operativo del entorno.',
  'onboarding.tool.OrgLimits.step1': 'Elige el entorno: sus límites se cargan solos.',
  'onboarding.tool.OrgLimits.step2': 'Cada anillo muestra cuánto se ha usado de un límite. Los que superan tu umbral de aviso van primero, en rojo.',
  'onboarding.tool.OrgLimits.step3': 'Activa el modo comparación para ver dos entornos en paralelo.',

  'onboarding.tool.DeployStatus.title': 'Deploy Status',
  'onboarding.tool.DeployStatus.lead':
    'Monitoriza en vivo qué deploy está en curso en el entorno seleccionado.',
  'onboarding.tool.DeployStatus.step1': 'Elige el entorno cuyos despliegues quieres seguir.',
  'onboarding.tool.DeployStatus.step2': 'Los despliegues en curso muestran el progreso de componentes y tests. Los terminados se listan debajo.',
  'onboarding.tool.DeployStatus.step3': 'Abre un despliegue del historial para ver sus errores, tests y componentes.',
  'onboarding.tool.DeployStatus.step4': 'Úsalo tras un Validate o Deploy desde los editores para confirmar que terminó.',

  'onboarding.tool.SetupAuditTrail.title': 'Historial de cambios en setup',
  'onboarding.tool.SetupAuditTrail.lead':
    'Audita quién cambió qué en la configuración del entorno.',
  'onboarding.tool.SetupAuditTrail.step1': 'Filtra los cambios por usuario o acción.',
  'onboarding.tool.SetupAuditTrail.step2': 'Ajusta el rango de fechas que quieres revisar.',
  'onboarding.tool.SetupAuditTrail.step3': 'Cada fila es un cambio de Setup: quién lo hizo, cuándo y qué cambió. Revísalo antes de un despliegue.',

  'onboarding.tool.FieldHistory.title': 'Historial de campos',
  'onboarding.tool.FieldHistory.lead':
    'Consulta quién cambió qué valor en un registro cuando el objeto tiene track history.',
  'onboarding.tool.FieldHistory.step1': 'Escribe el objeto. Se cargan los campos con seguimiento de historial.',
  'onboarding.tool.FieldHistory.step2': 'Escribe el Id del registro cuyo historial quieres.',
  'onboarding.tool.FieldHistory.step3': 'Cargar historial lee los cambios, con fecha, usuario y valor anterior y nuevo.',
  'onboarding.tool.FieldHistory.step4': 'Cada cambio aparece aquí con su valor anterior y nuevo.',

  'onboarding.tool.GeneratePackageXml.title': 'Generar package.xml',
  'onboarding.tool.GeneratePackageXml.lead':
    'Arma un package.xml a medida para tu próximo retrieve o deploy.',
  'onboarding.tool.GeneratePackageXml.step1': 'Busca el tipo de metadata que quieres incluir.',
  'onboarding.tool.GeneratePackageXml.step2': 'Marca los miembros a incluir. El XML se genera a la derecha según eliges.',
  'onboarding.tool.GeneratePackageXml.step3': 'Descarga el package.xml, o recupera un ZIP con los componentes elegidos.',
  'onboarding.tool.GeneratePackageXml.step4': 'Este es el XML generado. Activa la comparación para alinear tu selección con otro entorno.',

  'onboarding.tool.MetadataTypeCompare.title': 'Comparar tipo de metadatos',
  'onboarding.tool.MetadataTypeCompare.lead':
    'Mira de un vistazo qué miembros de un tipo existen en cada entorno y cuáles difieren.',
  'onboarding.tool.MetadataTypeCompare.step1': 'Elige los dos entornos y un tipo de metadata.',
  'onboarding.tool.MetadataTypeCompare.step2': 'Comparar lista los miembros de ese tipo en cada entorno con su estado.',
  'onboarding.tool.MetadataTypeCompare.step3': 'La tabla muestra qué existe en cada entorno y qué difiere. Abre un miembro en el comparador para ver el detalle.',

  'onboarding.tool.ObjectDescribe.title': 'Describe de objeto',
  'onboarding.tool.ObjectDescribe.lead':
    'Consulta campos y metadatos de un objeto sin ir a Setup.',
  'onboarding.tool.ObjectDescribe.step1': 'Busca el objeto por nombre, o pega el Id de un registro para encontrar su objeto.',
  'onboarding.tool.ObjectDescribe.step2': 'Elige el objeto de la lista. Sus campos se cargan solos.',
  'onboarding.tool.ObjectDescribe.step3': 'Revisa campos, relaciones y tipos de registro. Usa los API names y los flags para preparar consultas o imports.',

  'onboarding.tool.DataWorkbench.title': 'Data import',
  'onboarding.tool.DataWorkbench.lead':
    'Importa datos masivos desde CSV, Excel o JSON.',
  'onboarding.tool.DataWorkbench.step1': 'Elige el objeto y la operación: insertar, actualizar, upsert o eliminar.',
  'onboarding.tool.DataWorkbench.step2': 'Pega tus datos (CSV, Excel o JSON), revisa las columnas y asigna cada una a un campo de Salesforce.',
  'onboarding.tool.DataWorkbench.step3': 'Run aplica la operación en el entorno elegido. Se respetan los entornos de solo lectura y la política de escritura.',
  'onboarding.tool.DataWorkbench.step4': 'La vista previa muestra cada fila antes y después de ejecutar.',

  'onboarding.tool.PermissionAccess.title': 'Acceso a objetos y campos',
  'onboarding.tool.PermissionAccess.lead':
    'Actualiza rápidamente permisos en una única organización.',
  'onboarding.tool.PermissionAccess.step1': 'Elige un objeto y, si quieres, un campo. Todos los perfiles y permission sets editables se cargan solos.',
  'onboarding.tool.PermissionAccess.step2': 'Marca en la matriz los permisos a cambiar. Cada cambio entra en la cola según lo haces.',
  'onboarding.tool.PermissionAccess.step3': 'Revisa el estado actual y final en la cola, confirma el entorno y aplica los cambios.',
  'onboarding.tool.PermissionAccess.step4': 'La cola aísla cada cambio: un fallo no detiene los válidos y reintentar nunca repite lo ya aplicado.',

  'onboarding.tool.RestExplorer.title': 'REST Explorer',
  'onboarding.tool.RestExplorer.lead':
    'Prueba llamadas REST con la sesión del entorno activo.',
  'onboarding.tool.RestExplorer.step1': 'Elige el método y escribe la ruta del recurso REST.',
  'onboarding.tool.RestExplorer.step2': 'Añade un cuerpo JSON si el método lo necesita (POST, PATCH o PUT).',
  'onboarding.tool.RestExplorer.step3': 'Enviar hace la llamada con la sesión del entorno activo.',
  'onboarding.tool.RestExplorer.step4': 'El estado y la respuesta aparecen aquí.',

  'onboarding.tool.EventMonitor.title': 'Event Monitor',
  'onboarding.tool.EventMonitor.lead':
    'Escucha eventos de plataforma y CDC en tiempo real.',
  'onboarding.tool.EventMonitor.step1': 'Elige el tipo de canal y carga los canales disponibles.',
  'onboarding.tool.EventMonitor.step2': 'Elige un canal y un replay Id, y suscríbete.',
  'onboarding.tool.EventMonitor.step3': 'Los eventos aparecen aquí según llegan. Fíltralos, copia un payload o cancela la suscripción al terminar. Replay Id -1 recibe solo eventos nuevos; -2 reproduce los guardados.',

  'onboarding.tool.BulkJobMonitor.title': 'Monitor Bulk API',
  'onboarding.tool.BulkJobMonitor.lead':
    'Sigue un job Bulk por Id y descarga sus resultados.',
  'onboarding.tool.BulkJobMonitor.step1': 'Pega el Id del job Bulk que quieres seguir.',
  'onboarding.tool.BulkJobMonitor.step2': 'Cargar job lee el estado del job y sus batches.',
  'onboarding.tool.BulkJobMonitor.step3': 'Cada batch muestra su estado y progreso. Descarga el CSV de los resultados correctos, fallidos o de la consulta.',
};

export const helpOnboardingEn = {
  'help.tool.FlowAnalyzer.title': 'Flow Analyzer help',
  'help.tool.FlowAnalyzer.lead': 'Find a flow by label or API name. Choose one or two versions from the source org, or turn on Compare orgs in the header and choose a target.',
  'help.tool.FlowAnalyzer.body1': 'In Visual, pan the canvas and drag nodes. Fit to view shows the whole graph. Select an element to center it, or isolate connections to see its immediate neighbors.',
  'help.tool.FlowAnalyzer.body2': 'The inspector shows conditions, configuration, connections and references. A changed property links to its location in Text, where you can read the original JSON.',
  'help.tool.FlowAnalyzer.body3': 'Findings are static checks. Logi can help interpret them from a summary of counts and types. Values and raw JSON stay in the viewer.',
  'onboarding.tool.FlowAnalyzer.title': 'Flow Analyzer guide',
  'onboarding.tool.FlowAnalyzer.lead': 'Review a flow in the diagram or inspect its metadata.',
  'onboarding.tool.FlowAnalyzer.step1': 'Choose the source org. To compare with another org, turn on Compare orgs in the header and pick a target.',
  'onboarding.tool.FlowAnalyzer.step2': 'Search a flow by label or API name and choose the versions to review.',
  'onboarding.tool.FlowAnalyzer.step3': 'Compare orgs analyzes the same flow in both orgs. Turn it off to review only the source org.',
  'onboarding.tool.FlowAnalyzer.step4': 'Switch between the visual diagram and the metadata view. Findings are static checks.',
  'help.open': 'Help',
  'help.openTitle': 'Guide for the current tool',
  'help.close': 'Close',
  'help.title': 'Help',

  'help.tool.home.title': 'Getting started',
  'help.tool.home.lead':
    'Salesforce Org Compare lets you work with multiple Salesforce organizations from your browser.',
  'help.tool.home.body1':
    'Connect your orgs from the extension icon. There you can add the org from the current tab, set aliases, and group them (for example PRO, UAT).',
  'help.tool.home.body2':
    'In the top bar pick an area: Comparator, Development, Analysis, Monitoring, or Manifests. Each area groups tools in a submenu.',
  'help.tool.home.body3':
    'The first time you open a tool you will see a short summary. Use Ctrl+K (⌘K on Mac) to jump to metadata, tools, or saved scripts. Ctrl+Shift+P will also keep working temporarily.',
  'help.tool.home.body4':
    'Useful shortcuts: Ctrl+Enter (⌘↵) run queries or anonymous Apex; Ctrl+S (⌘S) save in editors; F2 rename scripts; Escape close modals; ? or Help for this panel.',

  'help.tool.Comparator.title': 'Metadata comparator',
  'help.tool.Comparator.lead':
    'Check whether a metadata item is identical or has changed between two orgs before you deploy.',
  'help.tool.Comparator.body1':
    'The left panel lists Apex classes, LWC, Aura, Visualforce, profiles, permission sets, and more. Indicators show equal or different before you open a file.',
  'help.tool.Comparator.body2':
    'You can compare a package.xml from your computer with an org, or two manifests with each other.',
  'help.tool.Comparator.body3':
    'From the viewer toolbar copy the diff, ignore whitespace, export HTML, or download the component with Retrieve. Turn on Single view to open a component in the left org only, with no comparison.',

  'help.tool.ApexTests.title': 'Apex tests Hub',
  'help.tool.ApexTests.lead':
    'Run automated tests in an org and review results, failures, and coverage without leaving the app.',
  'help.tool.ApexTests.body1':
    'Pick classes, methods, or test suites and start a run. Progress and summary appear on screen.',
  'help.tool.ApexTests.body2':
    'When finished, open each test detail, line coverage, or export the report.',
  'help.tool.ApexTests.body3':
    'Useful before a deploy to confirm tests pass and coverage has not dropped.',

  'help.tool.QuickEdit.title': 'Apex Editor',
  'help.tool.QuickEdit.lead':
    'Search for a class or trigger, edit it, and publish to the selected org.',
  'help.tool.QuickEdit.body1':
    'Type the name in the search box and open the file in the panel with syntax highlighting.',
  'help.tool.QuickEdit.body2':
    'Validate checks the code without saving; Deploy publishes it to the org.',
  'help.tool.QuickEdit.body3':
    'Follow deploy status in Deploy Status if you started a publication.',

  'help.tool.LightningQuickEdit.title': 'Lightning Editor',
  'help.tool.LightningQuickEdit.lead':
    'Edit LWC and Aura components and deploy them to the selected org.',
  'help.tool.LightningQuickEdit.body1':
    'Search for the bundle by name and edit HTML, JavaScript, or markup in the panel.',
  'help.tool.LightningQuickEdit.body2':
    'Validate and Deploy work the same as in the Apex editor.',
  'help.tool.LightningQuickEdit.body3':
    'Compare the same component in the comparator if you want to see differences with another org.',

  'help.tool.AnonymousApex.title': 'Anonymous Apex',
  'help.tool.AnonymousApex.lead':
    'Run a one-off Apex snippet to test logic or query data without creating a class.',
  'help.tool.AnonymousApex.body1':
    'Select the org, write the code, and press Run.',
  'help.tool.AnonymousApex.body2':
    'Review output, errors, or open the generated log in the log viewer.',
  'help.tool.AnonymousApex.body3':
    'Save scripts you use often in the library for reuse.',

  'help.tool.QueryExplorer.title': 'Data export',
  'help.tool.QueryExplorer.lead':
    'Query org records, save useful queries, and compare results across orgs.',
  'help.tool.QueryExplorer.body1':
    'Write a data query (for example Account records) and press Run.',
  'help.tool.QueryExplorer.body2':
    'Save named queries and export results to CSV or JSON if needed.',
  'help.tool.QueryExplorer.body3':
    'Enable comparison mode to run the same query in two orgs and see aligned differences.',

  'help.tool.DebugLogBrowser.title': 'Debug log browser',
  'help.tool.DebugLogBrowser.lead':
    'List and filter debug logs for the org to investigate errors or unexpected behavior.',
  'help.tool.DebugLogBrowser.body1':
    'Select the org and refresh the list. Filter by user, application, or dates.',
  'help.tool.DebugLogBrowser.body2':
    'Open a log in the structured viewer to see queries, errors, limits, and debug messages without reading the file line by line.',
  'help.tool.DebugLogBrowser.body3':
    'Delete old logs in bulk if you need to free space in the org.',

  'help.tool.ApexCoverageCompare.title': 'Compare Apex coverage',
  'help.tool.ApexCoverageCompare.lead':
    'Check whether Apex classes have the same test coverage in two orgs.',
  'help.tool.ApexCoverageCompare.body1':
    'Select both orgs and load the coverage to get each class percentage.',
  'help.tool.ApexCoverageCompare.body2':
    'The table shows the delta between orgs. Sort by difference to see the biggest gaps.',
  'help.tool.ApexCoverageCompare.body3':
    'Open line detail if a class has different coverage and you want to see which lines are missing.',

  'help.tool.FieldDependency.title': 'Picklist dependencies',
  'help.tool.FieldDependency.lead':
    'Compare how dependent picklist values relate to each other across orgs.',
  'help.tool.FieldDependency.body1':
    'Pick an object from the reference org and retrieve its metadata.',
  'help.tool.FieldDependency.body2':
    'Review the dependency diff between the left and right org.',
  'help.tool.FieldDependency.body3':
    'Useful when a dependent field behaves differently after a deploy or data migration.',

  'help.tool.DependencyExplorer.title': 'Dependency explorer',
  'help.tool.DependencyExplorer.lead':
    'Discover which metadata a component uses — or what references it — before you change or deploy it.',
  'help.tool.DependencyExplorer.body1':
    'Choose the metadata type and search for the component by name.',
  'help.tool.DependencyExplorer.body2':
    'Press Analyze. You can extend to indirect dependencies or compare two orgs.',
  'help.tool.DependencyExplorer.body3':
    'Export a summary, CSV, or package.xml from the ⋯ menu to document impact.',

  'help.tool.PermissionDiff.title': 'Permission analyzer',
  'help.tool.PermissionDiff.lead':
    'See what a profile or permission set can do, or who has access to an object or field.',
  'help.tool.PermissionDiff.body1':
    'Choose the analysis tab: profile/permission set, object/field, custom permission, or user.',
  'help.tool.PermissionDiff.body2':
    'Type the name and pick a suggestion. Results are fetched live from the org.',
  'help.tool.PermissionDiff.body3':
    'Enable comparison mode to see which permissions differ between the two selected orgs.',

  'help.tool.CustomSettingsCompare.title': 'Compare Custom Settings',
  'help.tool.CustomSettingsCompare.lead':
    'Check whether Custom Settings values match across orgs, record by record.',
  'help.tool.CustomSettingsCompare.body1':
    'Select both orgs. Available types load from the reference org.',
  'help.tool.CustomSettingsCompare.body2':
    'Pick a type and review the table with each record’s values on both sides.',
  'help.tool.CustomSettingsCompare.body3':
    'Enable “differences only” to focus on records that do not match before a deploy.',

  'help.tool.CustomMetadataCompare.title': 'Compare Custom Metadata',
  'help.tool.CustomMetadataCompare.lead':
    'Contrast Custom Metadata records between two orgs field by field.',
  'help.tool.CustomMetadataCompare.body1':
    'Select both orgs and wait for available metadata types to load.',
  'help.tool.CustomMetadataCompare.body2':
    'Pick a type and review each record with fields aligned across orgs.',
  'help.tool.CustomMetadataCompare.body3':
    'Filter by differences to find misaligned records that may affect behavior.',

  'help.tool.RecordCompare.title': 'Compare records',
  'help.tool.RecordCompare.lead':
    'Compare a record’s fields across two orgs or between two different records.',
  'help.tool.RecordCompare.body1':
    'Select orgs and object, or enter the record Id directly.',
  'help.tool.RecordCompare.body2':
    'Search for the record or paste its Id on each side depending on the mode you choose.',
  'help.tool.RecordCompare.body3':
    'The table highlights matching and differing fields — useful to validate data after a migration or deploy.',

  'help.tool.EnvironmentStatus.title': 'Salesforce org status',
  'help.tool.EnvironmentStatus.lead':
    'Overview of all saved orgs: version, instance, Trust status, and session.',
  'help.tool.EnvironmentStatus.body1':
    'The table lists each org without selecting it in the top dropdown.',
  'help.tool.EnvironmentStatus.body2':
    'Check whether the session is still active, API version, and Salesforce Trust status.',
  'help.tool.EnvironmentStatus.body3':
    'Use Trust or Company Info links if you suspect an instance incident.',

  'help.tool.OrgLimits.title': 'Org limits',
  'help.tool.OrgLimits.lead':
    'See how much of each operational limit the org has consumed (queries, storage, etc.).',
  'help.tool.OrgLimits.body1':
    'Pick the org and the limits load on their own. Bars show usage against the maximum.',
  'help.tool.OrgLimits.body2':
    'Hover over a bar for exact figures.',
  'help.tool.OrgLimits.body3':
    'Enable comparison to view two orgs side by side and spot imbalances.',

  'help.tool.DeployStatus.title': 'Deploy Status',
  'help.tool.DeployStatus.lead':
    'Follow in-progress deploys in real time and browse recent history for the org.',
  'help.tool.DeployStatus.body1':
    'Progress wheels show deployed components and tests running.',
  'help.tool.DeployStatus.body2':
    'Browse paginated history and open each deploy’s detail.',
  'help.tool.DeployStatus.body3':
    'Useful after Validate or Deploy from the editors to confirm completion.',

  'help.tool.SetupAuditTrail.title': 'Setup change history',
  'help.tool.SetupAuditTrail.lead':
    'Audit who changed what in org setup and when.',
  'help.tool.SetupAuditTrail.body1':
    'Filter by user, action type, or date range for your review.',
  'help.tool.SetupAuditTrail.body2':
    'The table shows each change with date, user, and description.',
  'help.tool.SetupAuditTrail.body3':
    'Check history before a deploy to see what was modified recently.',

  'help.tool.FieldHistory.title': 'Field history',
  'help.tool.FieldHistory.lead':
    'See who changed a field value on a record when the object has track history enabled.',
  'help.tool.FieldHistory.body1':
    'Pick the org, enter the object name, and press Load object.',
  'help.tool.FieldHistory.body2':
    'Enter the record Id and adjust dates or user filters.',
  'help.tool.FieldHistory.body3':
    'Press Load history to see old and new values for each change.',

  'help.tool.GeneratePackageXml.title': 'Generate package.xml',
  'help.tool.GeneratePackageXml.lead':
    'Build a package.xml by choosing metadata types and members for your next retrieve or deploy.',
  'help.tool.GeneratePackageXml.body1':
    'Select the reference org and check types and members to include. XML is generated on the right.',
  'help.tool.GeneratePackageXml.body2':
    'Download the file or run Retrieve ZIP to get content from the org.',
  'help.tool.GeneratePackageXml.body3':
    'Enable comparison mode to align selection with another org and see what is missing or extra.',

  'help.tool.MetadataTypeCompare.title': 'Compare metadata type',
  'help.tool.MetadataTypeCompare.lead':
    'See at a glance which members of a metadata type exist in each org and which differ.',
  'help.tool.MetadataTypeCompare.body1':
    'Select both orgs, pick a type in the dropdown, and press Compare.',
  'help.tool.MetadataTypeCompare.body2':
    'The table shows each member’s status: equal, different, only in one org, etc.',
  'help.tool.MetadataTypeCompare.body3':
    'If the type has many members, use “differences only” before reviewing row by row. Open a member in the comparator for detail.',

  'help.tool.ObjectDescribe.title': 'Object describe',
  'help.tool.ObjectDescribe.lead':
    'Explore a Salesforce object schema: fields, types, relationships, and read/write permissions.',
  'help.tool.ObjectDescribe.body1':
    'Select the org: the objects load on their own into the dropdown.',
  'help.tool.ObjectDescribe.body2':
    'Pick an object and review the field table with API name, type, and updateable/createable flags.',
  'help.tool.ObjectDescribe.body3':
    'Useful before building SOQL queries, CSV imports, or comparing structures across orgs.',

  'help.tool.DataWorkbench.title': 'Data import',
  'help.tool.DataWorkbench.lead':
    'Bulk-import data (CSV, Excel, or JSON) through SOAP.',
  'help.tool.DataWorkbench.body1':
    'Pick the object and operation to apply to the imported data.',
  'help.tool.DataWorkbench.body2':
    'Paste or load a file, review column mapping, then run insert, update, upsert, or delete.',
  'help.tool.DataWorkbench.body3':
    'Write operations respect read-only org controls and the extension DML policy.',

  'help.tool.PermissionAccess.title': 'Object & Field Access',
  'help.tool.PermissionAccess.lead':
    'Grant or revoke object and field permissions across profiles and permission sets without opening Setup.',
  'help.tool.PermissionAccess.body1':
    'Search for an object by label or API name to load one unified profile and permission set matrix. You can then find one of its fields with the same autocomplete pattern.',
  'help.tool.PermissionAccess.body2':
    'Each checkbox represents a permission’s final state and queues its change. Selecting a field reduces the matrix to View and Edit.',
  'help.tool.PermissionAccess.body3':
    'Each change is isolated: valid operations continue after a failure, and Retry failed never repeats applied operations.',

  'help.tool.RestExplorer.title': 'REST Explorer',
  'help.tool.RestExplorer.lead':
    'Call the Salesforce REST API with the selected org session and inspect the JSON response.',
  'help.tool.RestExplorer.body1':
    'Choose HTTP method, enter the path (e.g. /services/data/vXX.X/sobjects/Account/describe), and press Send.',
  'help.tool.RestExplorer.body2':
    'Base URL and API version are filled from the connected org.',
  'help.tool.RestExplorer.body3':
    'Handy to try endpoints before wiring them in Apex or external tools.',

  'help.tool.EventMonitor.title': 'Event Monitor',
  'help.tool.EventMonitor.lead':
    'Subscribe to Platform Events, Change Events, and real-time channels with configurable replay.',
  'help.tool.EventMonitor.body1':
    'Select channel type, load the available list, and pick the channel to subscribe.',
  'help.tool.EventMonitor.body2':
    'Received events appear in the table with time, replay Id, and payload. Filter by payload text.',
  'help.tool.EventMonitor.body3':
    'Replay Id -1 receives new events only; -2 replays stored events (asks for confirmation).',

  'help.tool.BulkJobMonitor.title': 'Bulk API monitor',
  'help.tool.BulkJobMonitor.lead':
    'Check a Bulk API job status (v1 or v2) and download batch or ingest results.',
  'help.tool.BulkJobMonitor.body1':
    'Enter the Job Id (750…) for the selected org and press Load job.',
  'help.tool.BulkJobMonitor.body2':
    'Bulk 2.0 ingest/query or Bulk 1.0 async is detected automatically from the org response.',
  'help.tool.BulkJobMonitor.body3':
    'Download CSV for successful, failed, or query results from the batches table.',

  'help.tool.ApexCoverageViewer.title': 'Apex coverage viewer',
  'help.tool.ApexCoverageViewer.lead':
    'Shows which lines of an Apex class are covered by tests and which are not.',
  'help.tool.ApexCoverageViewer.body1':
    'Green lines are covered; red lines are not. Opens from the tests hub or coverage compare.',
  'help.tool.ApexCoverageViewer.body2':
    'In comparison mode you see two orgs side by side for the same class.',
  'help.tool.ApexCoverageViewer.body3':
    'Useful to understand why a class’s coverage dropped or which lines still need tests.',

  'onboarding.gotIt': 'Got it',
  'onboarding.common.previous': 'Previous',
  'onboarding.common.next': 'Next',
  'onboarding.common.finish': 'Finish',
  'onboarding.common.skip': 'Skip tour',
  'onboarding.common.progress': 'Step {{current}} of {{total}}',
  'onboarding.common.startTour': 'Start tour',
  'onboarding.common.repeatTour': 'Repeat tour',
  'onboarding.common.contextTitle': 'Start here',
  'onboarding.common.prepareTitle': 'Configure the tool',
  'onboarding.common.actionTitle': 'Complete the flow',
  'onboarding.common.resultTitle': 'Result and next steps',
  'onboarding.common.viewsTitle': 'Tool views',
  'onboarding.common.overviewLabel': 'WHAT YOU WILL ACHIEVE',
  'onboarding.common.contextLabel': 'STARTING POINT',
  'onboarding.common.prepareLabel': 'SET UP THE FLOW',
  'onboarding.common.actionLabel': 'PRIMARY ACTION',
  'onboarding.common.resultLabel': 'REVIEW THE RESULT',
  'onboarding.common.stepFocus': 'In this step',
  'onboarding.common.overviewNote': 'A short {count}-step tour. You can leave whenever you want.',
  'onboarding.common.actionNote': 'Nothing runs during the tour; come back here when you are ready.',
  'onboarding.common.resultNote': 'All set: when you finish, continue from this point.',

  'onboarding.tool.Comparator.title': 'Metadata comparator',
  'onboarding.tool.Comparator.lead':
    'Compare the same component across two orgs with a highlighted diff.',
  'onboarding.tool.Comparator.step1': 'Choose the reference org on the left and the org to compare on the right.',
  'onboarding.tool.Comparator.step2': 'Search a component by name, then open it to see the highlighted differences.',
  'onboarding.tool.Comparator.step3': 'You can also load a local package.xml from the toolbar to compare its components.',

  'onboarding.tool.ApexTests.title': 'Apex tests Hub',
  'onboarding.tool.ApexTests.lead':
    'Run automated tests and review results without leaving the app.',
  'onboarding.tool.ApexTests.step1': 'Choose the org where the tests will run.',
  'onboarding.tool.ApexTests.step2': 'Open the runner to pick classes, methods or suites and start the run.',
  'onboarding.tool.ApexTests.step3': 'Each run appears here with its status. Open its results, coverage or export from the row.',

  'onboarding.tool.QuickEdit.title': 'Apex Editor',
  'onboarding.tool.QuickEdit.lead':
    'Search, edit, and publish classes and triggers to the selected org.',
  'onboarding.tool.QuickEdit.step1': 'Search the Apex class or trigger you want to edit.',
  'onboarding.tool.QuickEdit.step2': 'Edit the code here. Your changes stay local until you deploy.',
  'onboarding.tool.QuickEdit.step3': 'Validate checks the change without saving it in the org; Deploy publishes it.',
  'onboarding.tool.QuickEdit.step4': 'Compile and test messages for the last Validate or Deploy appear here.',

  'onboarding.tool.LightningQuickEdit.title': 'Lightning Editor',
  'onboarding.tool.LightningQuickEdit.lead':
    'Search LWC and Aura bundles, edit them, and deploy to the selected org.',
  'onboarding.tool.LightningQuickEdit.step1': 'Search the LWC or Aura bundle you want to edit.',
  'onboarding.tool.LightningQuickEdit.step2': 'Edit the bundle files here. Your changes stay local until you deploy.',
  'onboarding.tool.LightningQuickEdit.step3': 'Validate checks the change without saving it in the org; Deploy publishes it.',
  'onboarding.tool.LightningQuickEdit.step4': 'Compile messages for the last Validate or Deploy appear here.',

  'onboarding.tool.AnonymousApex.title': 'Anonymous Apex',
  'onboarding.tool.AnonymousApex.lead':
    'Run one-off Apex snippets to test logic without creating a class.',
  'onboarding.tool.AnonymousApex.step1': 'Choose the org where the script will run.',
  'onboarding.tool.AnonymousApex.step2': 'Run executes the script in that org. Check the target before you run it.',
  'onboarding.tool.AnonymousApex.step3': 'Saved scripts keeps the ones you reuse, so you do not rewrite them.',
  'onboarding.tool.AnonymousApex.step4': 'Write your Apex here. The result and any errors appear below the editor.',

  'onboarding.tool.QueryExplorer.title': 'Data export',
  'onboarding.tool.QueryExplorer.lead':
    'Query org records, save useful queries, and compare results across orgs.',
  'onboarding.tool.QueryExplorer.step1': 'Write your SOQL or SOSL here, for example a query over Account records.',
  'onboarding.tool.QueryExplorer.step2': 'Saved queries lets you reopen the ones you use often.',
  'onboarding.tool.QueryExplorer.step3': 'Run executes the query in the selected org. Comparison mode runs it in both orgs.',
  'onboarding.tool.QueryExplorer.step4': 'Results appear here. Export them as CSV or JSON, or prepare them for import.',

  'onboarding.tool.DebugLogBrowser.title': 'Debug log browser',
  'onboarding.tool.DebugLogBrowser.lead':
    'List, filter, and open debug logs for the org.',
  'onboarding.tool.DebugLogBrowser.step1': 'Choose the org whose logs you want to see.',
  'onboarding.tool.DebugLogBrowser.step2': 'Filter by user, operation, status, text or date range.',
  'onboarding.tool.DebugLogBrowser.step3': 'Open a log in the viewer to see queries, errors and limits without reading the whole file.',

  'onboarding.tool.ApexCoverageCompare.title': 'Compare Apex coverage',
  'onboarding.tool.ApexCoverageCompare.lead':
    'Check whether classes have the same test coverage in two orgs.',
  'onboarding.tool.ApexCoverageCompare.step1': 'Choose the two orgs whose coverage you want to compare.',
  'onboarding.tool.ApexCoverageCompare.step2': 'Load coverage reads each org’s test coverage.',
  'onboarding.tool.ApexCoverageCompare.step3': 'The table shows each class side by side with the difference. Open a row for line detail.',

  'onboarding.tool.FieldDependency.title': 'Picklist dependencies',
  'onboarding.tool.FieldDependency.lead':
    'Compare how dependent picklist values relate across orgs.',
  'onboarding.tool.FieldDependency.step1': 'Search the object whose dependent picklists you want to review.',
  'onboarding.tool.FieldDependency.step2': 'Get dependencies reads the controlling and dependent fields of that object.',
  'onboarding.tool.FieldDependency.step3': 'The table lists each dependency. With a second org selected, differences between them are highlighted.',

  'onboarding.tool.DependencyExplorer.title': 'Dependency explorer',
  'onboarding.tool.DependencyExplorer.lead':
    'Discover which metadata a component uses before you change or deploy it.',
  'onboarding.tool.DependencyExplorer.step1': 'Choose the metadata type, then search the component by name (at least 2 characters).',
  'onboarding.tool.DependencyExplorer.step2': 'Analyze finds what that component uses and what uses it.',
  'onboarding.tool.DependencyExplorer.step3': 'Open the ⋯ menu to export a summary, a CSV or a package.xml of the result.',
  'onboarding.tool.DependencyExplorer.step4': 'Dependencies are grouped by category here.',

  'onboarding.tool.PermissionDiff.title': 'Permission analyzer',
  'onboarding.tool.PermissionDiff.lead':
    'See what a profile or permission set can do, or who has access to an object.',
  'onboarding.tool.PermissionDiff.step1': 'Choose what to analyze: a profile or permission set, an object or field, a custom permission, or a user.',
  'onboarding.tool.PermissionDiff.step2': 'Type the name to query. The result shows what that access allows.',
  'onboarding.tool.PermissionDiff.step3': 'Turn on comparison mode to see how the same access differs between two orgs.',
  'onboarding.tool.PermissionDiff.step4': 'The detailed permissions appear here.',

  'onboarding.tool.CustomSettingsCompare.title': 'Compare Custom Settings',
  'onboarding.tool.CustomSettingsCompare.lead':
    'Check whether Custom Settings values match across orgs record by record.',
  'onboarding.tool.CustomSettingsCompare.step1': 'Choose the two orgs to compare. The types are read from the reference org.',
  'onboarding.tool.CustomSettingsCompare.step2': 'Pick a Custom Settings type to compare record by record.',
  'onboarding.tool.CustomSettingsCompare.step3': 'Show only differences hides the records that already match.',
  'onboarding.tool.CustomSettingsCompare.step4': 'Records appear here, with each differing value highlighted.',

  'onboarding.tool.CustomMetadataCompare.title': 'Compare Custom Metadata',
  'onboarding.tool.CustomMetadataCompare.lead':
    'Contrast Custom Metadata records between two orgs.',
  'onboarding.tool.CustomMetadataCompare.step1': 'Choose the two orgs to compare and wait for the types to load.',
  'onboarding.tool.CustomMetadataCompare.step2': 'Pick a Custom Metadata type to compare field by field.',
  'onboarding.tool.CustomMetadataCompare.step3': 'Show only differences hides the records that already match.',
  'onboarding.tool.CustomMetadataCompare.step4': 'Records appear here, with each differing value highlighted.',

  'onboarding.tool.RecordCompare.title': 'Compare records',
  'onboarding.tool.RecordCompare.lead':
    'Compare a record’s fields across two orgs or between two different records.',
  'onboarding.tool.RecordCompare.step1': 'Choose the orgs, then the object or the record Ids to compare.',
  'onboarding.tool.RecordCompare.step2': 'Compare reads both records and lines their fields up.',
  'onboarding.tool.RecordCompare.step3': 'The table highlights which fields match and which differ.',

  'onboarding.tool.EnvironmentStatus.title': 'Salesforce org status',
  'onboarding.tool.EnvironmentStatus.lead':
    'Overview of all saved orgs: version, instance, Trust, and session.',
  'onboarding.tool.EnvironmentStatus.step1': 'Each row is one saved org with its version, instance and session state.',
  'onboarding.tool.EnvironmentStatus.step2': 'Refresh checks the status again. Use the links to Trust or Company Info for incident details.',
  'onboarding.tool.EnvironmentStatus.step3':
    'Use Trust or Company Info links for more detail.',

  'onboarding.tool.OrgLimits.title': 'Org limits',
  'onboarding.tool.OrgLimits.lead':
    'See how much of each operational limit the org has consumed.',
  'onboarding.tool.OrgLimits.step1': 'Choose the org: its limits load on their own.',
  'onboarding.tool.OrgLimits.step2': 'Each ring shows how much of a limit is used. Limits above your warning threshold come first, in red.',
  'onboarding.tool.OrgLimits.step3': 'Turn on comparison mode to see two orgs side by side.',

  'onboarding.tool.DeployStatus.title': 'Deploy Status',
  'onboarding.tool.DeployStatus.lead':
    'Monitor live deploys in progress for the selected org.',
  'onboarding.tool.DeployStatus.step1': 'Choose the org whose deployments you want to follow.',
  'onboarding.tool.DeployStatus.step2': 'Deployments in progress show component and test progress. Finished ones are listed below.',
  'onboarding.tool.DeployStatus.step3': 'Open a deployment from the history to see its errors, tests and components.',
  'onboarding.tool.DeployStatus.step4': 'Use this after a Validate or Deploy from the editors to confirm it finished.',

  'onboarding.tool.SetupAuditTrail.title': 'Setup change history',
  'onboarding.tool.SetupAuditTrail.lead':
    'Audit who changed what in org setup.',
  'onboarding.tool.SetupAuditTrail.step1': 'Filter the changes by user or action.',
  'onboarding.tool.SetupAuditTrail.step2': 'Set the date range you want to review.',
  'onboarding.tool.SetupAuditTrail.step3': 'Each row is a Setup change: who made it, when, and what changed. Review it before a deployment.',

  'onboarding.tool.FieldHistory.title': 'Field history',
  'onboarding.tool.FieldHistory.lead':
    'See who changed which value on a record when the object has track history.',
  'onboarding.tool.FieldHistory.step1': 'Enter the object. The fields with history tracking are loaded.',
  'onboarding.tool.FieldHistory.step2': 'Enter the Id of the record whose history you want.',
  'onboarding.tool.FieldHistory.step3': 'Load history reads the changes, with date, user, and old and new value.',
  'onboarding.tool.FieldHistory.step4': 'Each change appears here with its old and new value.',

  'onboarding.tool.GeneratePackageXml.title': 'Generate package.xml',
  'onboarding.tool.GeneratePackageXml.lead':
    'Build a custom package.xml for your next retrieve or deploy.',
  'onboarding.tool.GeneratePackageXml.step1': 'Search the metadata type you want to include.',
  'onboarding.tool.GeneratePackageXml.step2': 'Check the members to include. The XML is generated on the right as you choose.',
  'onboarding.tool.GeneratePackageXml.step3': 'Download the package.xml, or retrieve a ZIP with the selected components.',
  'onboarding.tool.GeneratePackageXml.step4': 'This is the generated XML. Turn on comparison to align your selection with another org.',

  'onboarding.tool.MetadataTypeCompare.title': 'Compare metadata type',
  'onboarding.tool.MetadataTypeCompare.lead':
    'See at a glance which members of a type exist in each org and which differ.',
  'onboarding.tool.MetadataTypeCompare.step1': 'Choose the two orgs and a metadata type.',
  'onboarding.tool.MetadataTypeCompare.step2': 'Compare lists the members of that type in each org with their status.',
  'onboarding.tool.MetadataTypeCompare.step3': 'The table shows what exists in each org and what differs. Open a member in the comparator for detail.',

  'onboarding.tool.ObjectDescribe.title': 'Object describe',
  'onboarding.tool.ObjectDescribe.lead':
    'Inspect object fields and metadata without opening Setup.',
  'onboarding.tool.ObjectDescribe.step1': 'Search the object by name, or paste a record Id to find its object.',
  'onboarding.tool.ObjectDescribe.step2': 'Pick the object from the list. Its fields load automatically.',
  'onboarding.tool.ObjectDescribe.step3': 'Review fields, relationships and record types. Use API names and flags to prepare queries or imports.',

  'onboarding.tool.DataWorkbench.title': 'Data import',
  'onboarding.tool.DataWorkbench.lead':
    'Bulk-import data from CSV, Excel, or JSON.',
  'onboarding.tool.DataWorkbench.step1': 'Choose the object and the operation: insert, update, upsert or delete.',
  'onboarding.tool.DataWorkbench.step2': 'Paste your data (CSV, Excel or JSON), review the columns and map each one to a Salesforce field.',
  'onboarding.tool.DataWorkbench.step3': 'Run applies the operation in the selected org. Read-only orgs and the write policy are respected.',
  'onboarding.tool.DataWorkbench.step4': 'The preview shows each row before and after the run.',

  'onboarding.tool.PermissionAccess.title': 'Object & Field Access',
  'onboarding.tool.PermissionAccess.lead':
    'Update permissions quickly in one org.',
  'onboarding.tool.PermissionAccess.step1': 'Choose an object and, if you want, a field. Every editable profile and permission set loads automatically.',
  'onboarding.tool.PermissionAccess.step2': 'Check the permissions to change in the matrix. Each change is queued as you make it.',
  'onboarding.tool.PermissionAccess.step3': 'Review current and final state in the queue, confirm the org, then apply the changes.',
  'onboarding.tool.PermissionAccess.step4': 'The queue keeps every change isolated: a failure does not stop the valid ones, and retrying never repeats what was already applied.',

  'onboarding.tool.RestExplorer.title': 'REST Explorer',
  'onboarding.tool.RestExplorer.lead':
    'Try REST calls with the active org session.',
  'onboarding.tool.RestExplorer.step1': 'Choose the method and write the REST resource path.',
  'onboarding.tool.RestExplorer.step2': 'Add a JSON body if the method needs one (POST, PATCH or PUT).',
  'onboarding.tool.RestExplorer.step3': 'Send makes the call with the active org session.',
  'onboarding.tool.RestExplorer.step4': 'The status and response appear here.',

  'onboarding.tool.EventMonitor.title': 'Event Monitor',
  'onboarding.tool.EventMonitor.lead':
    'Listen to platform and CDC events in real time.',
  'onboarding.tool.EventMonitor.step1': 'Choose the channel type and load the available channels.',
  'onboarding.tool.EventMonitor.step2': 'Choose a channel and a replay Id, then subscribe.',
  'onboarding.tool.EventMonitor.step3': 'Events appear here as they arrive. Filter them, copy a payload, or unsubscribe when you are done. Replay Id -1 receives only new events; -2 replays stored ones.',

  'onboarding.tool.BulkJobMonitor.title': 'Bulk API monitor',
  'onboarding.tool.BulkJobMonitor.lead':
    'Track a Bulk job by Id and download its results.',
  'onboarding.tool.BulkJobMonitor.step1': 'Paste the Id of the Bulk job you want to follow.',
  'onboarding.tool.BulkJobMonitor.step2': 'Load job reads the job status and its batches.',
  'onboarding.tool.BulkJobMonitor.step3': 'Each batch shows its state and progress. Download the CSV for the successful, failed or query results.',
};
