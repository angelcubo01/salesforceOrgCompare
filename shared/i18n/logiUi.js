/**
 * Logi i18n fragment owned by one workstream ("ui").
 * Keys MUST exist in both es and en (enforced by tests/i18nParity.test.js).
 *
 * Namespaces:
 *  - logi.ui.*          chat panel + markdown renderer (code/lib/logi, shared/logi/logiMarkdown.js)
 *  - settings.logi.*    NEW Settings > Logi keys only (the older ones live in shared/i18n.js; where an
 *                       old text is outdated a NEW key replaces it, e.g. leadAll / byokModelsHintAll).
 */
export const logiUiEs = {
  // ── Chat panel / renderer ──
  'logi.ui.md.openInSalesforce': 'Abrir en Salesforce',
  'logi.ui.close': 'Cerrar',
  'logi.ui.closeEdit': 'Cerrar el editor de la acción',
  'logi.ui.toolsUnsupported.title': 'Este modelo no usa herramientas del log',
  'logi.ui.toolsUnsupported.body':
    'Logi responde solo con el contexto que ya tiene: no puede leer más líneas del log ni consultar la org. Elige otro modelo en Ajustes > Logi si necesitas que investigue más a fondo.',
  'logi.ui.contextHeader.resume': 'Resumen previo de Logi (el usuario abrió el chat desde el resumen):',
  'logi.ui.unavailable': 'Logi no está disponible en este momento.',
  'logi.ui.surfaceChat': 'Chat de Logi',
  'logi.ui.images.item': 'Imagen adjunta {number}',
  'logi.ui.images.remove': 'Quitar imagen {number}',
  'logi.ui.images.count': 'Imágenes adjuntas ({count})',
  'logi.ui.images.limit': 'Puedes adjuntar hasta {max} imágenes por mensaje.',
  'logi.ui.images.readError': 'No se pudieron leer todas las imágenes pegadas.',

  // ── Settings > Logi: texts that replace outdated OpenRouter-only copy ──
  'settings.logi.leadAll':
    'Elige cómo alimentar Logi: los modelos gratuitos de la plataforma o tu propia clave de OpenAI, Anthropic, Google Gemini, OpenRouter o un servidor compatible con OpenAI (incluido Ollama local).',
  'settings.logi.byokModelsHintAll':
    'Elige el modelo que usará Logi en cada proveedor. Carga la lista desde el proveedor o escribe el identificador a mano.',
  'settings.logi.modeByokAll': 'Tu propia clave de IA',
  'settings.logi.modeByokAllDesc':
    'Usa tu cuenta de OpenAI, Anthropic, Gemini, OpenRouter o un servidor compatible. La facturación corre de tu cuenta.',

  // ── Settings > Logi: provider card ──
  'settings.logi.statusConfiguredKeyless': 'Configurada · sin clave de API',
  'settings.logi.statusDirty': 'Hay cambios sin guardar. Guarda para poder probar la conexión.',
  'settings.logi.statusActive': 'En uso en Logi.',
  'settings.logi.statusNeedsModel': 'Guardada. Elige un modelo para poder probarla.',
  'settings.logi.statusSavePending': 'Sin guardar: añade la clave, guarda y prueba la conexión para activarla.',
  'settings.logi.statusNeedsTest': 'Guardada. Prueba la conexión para poder usarla en Logi.',
  'settings.logi.statusTestPassed': 'Conexión verificada. Ya puedes usarla en Logi.',
  'settings.logi.baseUrlLabel': 'URL base de {provider}',
  'settings.logi.apiKeyLabel': 'Clave de API de {provider}',
  'settings.logi.apiKeyPlaceholder.openai': 'sk-…',
  'settings.logi.apiKeyPlaceholder.anthropic': 'sk-ant-…',
  'settings.logi.apiKeyPlaceholder.gemini': 'AIza…',
  'settings.logi.apiKeyPlaceholder.openrouter': 'sk-or-…',
  'settings.logi.apiKeyPlaceholder.openai-compatible': 'Clave o token (opcional con «Sin autenticación»)',
  'settings.logi.help.openai': 'Crea una clave en platform.openai.com. Se factura en tu cuenta de OpenAI.',
  'settings.logi.help.anthropic': 'Crea una clave en la consola de Anthropic. Se factura en tu cuenta de Anthropic.',
  'settings.logi.help.gemini': 'Crea una clave en Google AI Studio. Logi usa Gemini sin herramientas del log.',
  'settings.logi.help.openrouter': 'Crea una clave en openrouter.ai. Puedes elegir cualquier modelo de su catálogo.',
  'settings.logi.help.openai-compatible':
    'Cualquier servidor con la API de OpenAI (Ollama, LM Studio, vLLM, un gateway propio). Indica su URL base; para servidores locales elige «Sin autenticación».',
  'settings.logi.authType': 'Autenticación',
  'settings.logi.authType.bearer': 'Bearer (Authorization)',
  'settings.logi.authType.x-api-key': 'Cabecera x-api-key',
  'settings.logi.authType.api-key': 'Cabecera x-goog-api-key',
  'settings.logi.authType.custom': 'Cabecera personalizada',
  'settings.logi.authType.none': 'Sin autenticación (servidor local)',
  'settings.logi.customHeaderName': 'Nombre de la cabecera',
  'settings.logi.customHeaderPlaceholder': 'x-mi-clave',
  'settings.logi.modelsEndpoint': 'Endpoint de modelos (opcional)',
  'settings.logi.modelsEndpointHint':
    'Solo si tu servidor lista los modelos en una ruta distinta de /models. Debe estar en el mismo dominio que la URL base.',
  'settings.logi.modelManual': 'Escribe el identificador del modelo',
  'settings.logi.modelManualHint': 'Si no puedes cargar la lista, escribe el identificador exacto del modelo.',
  'settings.logi.deleteKey': 'Eliminar clave',
  'settings.logi.deleteKeyConfirmTitle': 'Eliminar la configuración de {provider}',
  'settings.logi.deleteKeyConfirm':
    'Se borrarán la clave y los ajustes de {provider} de este navegador. Si estaba en uso, Logi volverá al modo gratuito.',
  'settings.logi.deleted': 'Configuración eliminada.',
  'settings.logi.originNotice':
    'Al guardar, Chrome pedirá permiso solo para {origin}. Logi no accederá a ningún otro sitio.',
  'settings.logi.originGranted': 'Este dominio ya está autorizado: {origin}',
  'settings.logi.originInvalid': 'Introduce una URL válida (HTTPS, o http://localhost para servidores locales).',
  'settings.logi.originDenied': 'Debes autorizar el dominio del proveedor para poder guardarlo.',
  'settings.logi.saving': 'Guardando…',
  'settings.logi.saveSelectionFailed': 'No se pudo guardar la selección.',
  'settings.logi.saveSelection': 'Guardando la selección…',
  'settings.logi.testing': 'Probando la conexión…',
  'settings.logi.testOk': 'Conexión correcta con {model} ({latency} ms).',
  'settings.logi.testOkNoUsage': 'Conexión correcta con {model}. El proveedor no informa del uso de tokens.',
  'settings.logi.testFailed': 'La prueba falló: {detail}',
  'settings.logi.testNeedsModel': 'Elige o escribe un modelo antes de probar la conexión.',
  'settings.logi.activating': 'Activando el proveedor…',
  'settings.logi.activateFailed': 'No se pudo activar el proveedor: {detail}',
  'settings.logi.saveProviderFailed': 'No se pudo guardar: {detail}',
  'settings.logi.pickProvider': 'Elige un proveedor para configurarlo. Hasta que tenga clave y la prueba pase, Logi sigue en el modo actual.',
  'settings.logi.useNeedsTest': 'Prueba la conexión antes de usarlo en Logi.',
  'settings.logi.languageEs': 'Español',
  'settings.logi.languageEn': 'Inglés',
  'settings.logi.unavailable': 'Los ajustes de Logi no están disponibles para esta instalación.'
};

export const logiUiEn = {
  // ── Chat panel / renderer ──
  'logi.ui.md.openInSalesforce': 'Open in Salesforce',
  'logi.ui.close': 'Close',
  'logi.ui.closeEdit': 'Close the action editor',
  'logi.ui.toolsUnsupported.title': 'This model does not use log tools',
  'logi.ui.toolsUnsupported.body':
    'Logi answers only from the context it already has: it cannot read more log lines or query the org. Pick another model in Settings > Logi if you need a deeper investigation.',
  'logi.ui.contextHeader.resume': 'Prior Logi summary (user opened chat from resume):',
  'logi.ui.unavailable': 'Logi is not available right now.',
  'logi.ui.surfaceChat': 'Logi chat',
  'logi.ui.images.item': 'Attached image {number}',
  'logi.ui.images.remove': 'Remove image {number}',
  'logi.ui.images.count': 'Attached images ({count})',
  'logi.ui.images.limit': 'You can attach up to {max} images per message.',
  'logi.ui.images.readError': 'Some pasted images could not be read.',

  // ── Settings > Logi: texts that replace outdated OpenRouter-only copy ──
  'settings.logi.leadAll':
    'Choose how to power Logi: the platform free models, or your own key for OpenAI, Anthropic, Google Gemini, OpenRouter or an OpenAI-compatible server (including local Ollama).',
  'settings.logi.byokModelsHintAll':
    'Pick the model Logi uses with each provider. Load the list from the provider or type the identifier by hand.',
  'settings.logi.modeByokAll': 'Your own AI key',
  'settings.logi.modeByokAllDesc':
    'Use your OpenAI, Anthropic, Gemini or OpenRouter account, or a compatible server. Billing goes to your account.',

  // ── Settings > Logi: provider card ──
  'settings.logi.statusConfiguredKeyless': 'Configured · no API key',
  'settings.logi.statusDirty': 'There are unsaved changes. Save to be able to test the connection.',
  'settings.logi.statusActive': 'In use in Logi.',
  'settings.logi.statusNeedsModel': 'Saved. Choose a model to be able to test it.',
  'settings.logi.statusSavePending': 'Not saved: add the key, save and test the connection to turn it on.',
  'settings.logi.statusNeedsTest': 'Saved. Test the connection to be able to use it in Logi.',
  'settings.logi.statusTestPassed': 'Connection verified. You can use it in Logi now.',
  'settings.logi.baseUrlLabel': '{provider} base URL',
  'settings.logi.apiKeyLabel': '{provider} API key',
  'settings.logi.apiKeyPlaceholder.openai': 'sk-…',
  'settings.logi.apiKeyPlaceholder.anthropic': 'sk-ant-…',
  'settings.logi.apiKeyPlaceholder.gemini': 'AIza…',
  'settings.logi.apiKeyPlaceholder.openrouter': 'sk-or-…',
  'settings.logi.apiKeyPlaceholder.openai-compatible': 'Key or token (optional with "No authentication")',
  'settings.logi.help.openai': 'Create a key at platform.openai.com. It is billed to your OpenAI account.',
  'settings.logi.help.anthropic': 'Create a key in the Anthropic console. It is billed to your Anthropic account.',
  'settings.logi.help.gemini': 'Create a key in Google AI Studio. Logi uses Gemini without the log tools.',
  'settings.logi.help.openrouter': 'Create a key at openrouter.ai. You can pick any model from its catalog.',
  'settings.logi.help.openai-compatible':
    'Any server with the OpenAI API (Ollama, LM Studio, vLLM, your own gateway). Enter its base URL; for local servers choose "No authentication".',
  'settings.logi.authType': 'Authentication',
  'settings.logi.authType.bearer': 'Bearer (Authorization)',
  'settings.logi.authType.x-api-key': 'x-api-key header',
  'settings.logi.authType.api-key': 'x-goog-api-key header',
  'settings.logi.authType.custom': 'Custom header',
  'settings.logi.authType.none': 'No authentication (local server)',
  'settings.logi.customHeaderName': 'Header name',
  'settings.logi.customHeaderPlaceholder': 'x-my-key',
  'settings.logi.modelsEndpoint': 'Models endpoint (optional)',
  'settings.logi.modelsEndpointHint':
    'Only if your server lists models on a path other than /models. It must be on the same domain as the base URL.',
  'settings.logi.modelManual': 'Type the model identifier',
  'settings.logi.modelManualHint': 'If the list cannot be loaded, type the exact model identifier.',
  'settings.logi.deleteKey': 'Delete key',
  'settings.logi.deleteKeyConfirmTitle': 'Delete the {provider} configuration',
  'settings.logi.deleteKeyConfirm':
    'The {provider} key and settings will be removed from this browser. If it was in use, Logi goes back to free mode.',
  'settings.logi.deleted': 'Configuration deleted.',
  'settings.logi.originNotice':
    'When you save, Chrome will ask for permission for {origin} only. Logi will not access any other site.',
  'settings.logi.originGranted': 'This domain is already allowed: {origin}',
  'settings.logi.originInvalid': 'Enter a valid URL (HTTPS, or http://localhost for local servers).',
  'settings.logi.originDenied': 'You must allow the provider domain before it can be saved.',
  'settings.logi.saving': 'Saving…',
  'settings.logi.saveSelectionFailed': 'The selection could not be saved.',
  'settings.logi.saveSelection': 'Saving the selection…',
  'settings.logi.testing': 'Testing the connection…',
  'settings.logi.testOk': 'Connection OK with {model} ({latency} ms).',
  'settings.logi.testOkNoUsage': 'Connection OK with {model}. The provider does not report token usage.',
  'settings.logi.testFailed': 'The test failed: {detail}',
  'settings.logi.testNeedsModel': 'Choose or type a model before testing the connection.',
  'settings.logi.activating': 'Turning the provider on…',
  'settings.logi.activateFailed': 'The provider could not be turned on: {detail}',
  'settings.logi.saveProviderFailed': 'Could not save: {detail}',
  'settings.logi.pickProvider': 'Pick a provider to set it up. Until it has a key and the test passes, Logi keeps the current mode.',
  'settings.logi.useNeedsTest': 'Test the connection before using it in Logi.',
  'settings.logi.languageEs': 'Spanish',
  'settings.logi.languageEn': 'English',
  'settings.logi.unavailable': 'Logi settings are not available for this installation.'
};
