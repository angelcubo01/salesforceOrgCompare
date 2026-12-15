/**
 * Logi i18n fragment owned by one workstream ("core").
 * Keys MUST exist in both es and en (enforced by tests/i18nParity.test.js).
 * Key namespace convention: logi.<area>.* (see plan section 3.6).
 *
 * Namespaces owned here: logi.error.* (one text per `mapLogiErrorToI18nKey` result),
 * logi.core.* (provider / capability notices and test results).
 * Texts never include secrets or user content; `{detail}` is the provider's own
 * (already scrubbed, max 300 chars) message and is only used where it helps.
 */
export const logiCoreEs = {
  // ---- Access / gating ------------------------------------------------------
  'logi.error.notEntitled': 'Logi no está disponible para esta instalación. Si participas en la beta, solicita acceso desde Ajustes.',
  'logi.error.entitlementUnavailable': 'No se pudo comprobar tu acceso a Logi ahora mismo. Inténtalo de nuevo en unos segundos.',
  'logi.error.telemetryRequired': 'Activa la telemetría en Ajustes para usar Logi durante la beta.',
  'logi.error.disabled': 'Logi no está disponible en este momento.',
  'logi.error.settingsDisabled': 'Los ajustes de Logi no están disponibles en este momento.',
  'logi.error.surfaceDisabled': 'Logi está desactivado temporalmente para esta herramienta.',
  'logi.error.byokDisabled': 'Usar tu propia clave de IA no está disponible en este momento.',

  // ---- Provider configuration ----------------------------------------------
  'logi.error.providerNotConfigured': 'El proveedor de IA seleccionado no está configurado. Añade su clave en Ajustes > Logi.',
  'logi.error.providerMissing': 'No se encontró el proveedor de IA. Vuelve a configurarlo en Ajustes > Logi.',
  'logi.error.modelRequired': 'Elige un modelo para este proveedor en Ajustes > Logi.',
  'logi.error.imagesInvalid': 'No se pudieron enviar las imágenes. Vuelve a pegarlas y prueba de nuevo.',
  'logi.error.imagesNotForwarded': 'El servidor no pudo reenviar todas las imágenes adjuntas. Vuelve a intentar el mensaje.',
  'logi.error.imagesExtensionReload': 'Recarga Salesforce Org Compare y vuelve a abrir Logi para enviar imágenes.',
  'logi.error.proxyImagesUnavailable': 'El servidor de Logi en modo gratuito aún no admite imágenes. Puedes usar un proveedor con visión en Ajustes > Logi.',
  'logi.error.imagesUnsupported': 'El modelo no admite estas imágenes. Elige un modelo con visión en Ajustes > Logi.',
  'logi.error.providerInvalid': 'La configuración del proveedor no es válida. Revisa la URL, el modelo y la clave.',
  'logi.error.providerUrlInvalid': 'La URL del proveedor no es válida. Usa HTTPS (o localhost para servidores locales).',
  'logi.error.providerHostDenied': 'Debes autorizar el dominio del proveedor para poder usarlo.',
  'logi.error.providerLimit': 'Has alcanzado el máximo de proveedores configurados. Elimina alguno para añadir otro.',
  'logi.error.providerKeyRequired': 'Introduce de nuevo la clave de API: cambió la dirección del proveedor y no se reutiliza la anterior.',
  'logi.error.noKey': 'Falta la clave de API. Añádela en Ajustes > Logi.',

  // ---- Provider responses ---------------------------------------------------
  'logi.error.providerAuth': 'El proveedor rechazó la clave de API. Comprueba que es correcta, que no ha caducado y que tiene permisos.',
  'logi.error.providerModelNotFound': 'El proveedor no encontró ese modelo o endpoint. Elige otro modelo en Ajustes > Logi.',
  'logi.error.providerRateLimit': 'El proveedor limita las peticiones por ahora. Espera unos segundos e inténtalo de nuevo.',
  'logi.error.providerQuota': 'Tu cuenta del proveedor no tiene saldo o cuota disponible. Revisa su facturación y límites.',
  'logi.error.providerServer': 'El proveedor de IA tiene un problema temporal. Inténtalo de nuevo en unos minutos.',
  'logi.error.providerBadRequest': 'El proveedor rechazó la petición (por ejemplo, un modelo no compatible). Prueba con otro modelo.',
  'logi.error.providerHttp': 'El proveedor de IA devolvió un error. Prueba con otro modelo o revisa la configuración.',
  'logi.error.providerModelsFailed': 'No se pudo cargar la lista de modelos del proveedor. Comprueba la clave y la URL.',
  'logi.error.streamError': 'El proveedor interrumpió la respuesta. Inténtalo de nuevo.',
  'logi.error.streamUnsupported': 'Este proveedor no admite respuestas en streaming desde la extensión.',

  // ---- Network / proxy ------------------------------------------------------
  'logi.error.timeout': 'La IA tardó demasiado en responder. Inténtalo de nuevo en unos segundos.',
  'logi.error.network': 'No se pudo conectar con la IA. Comprueba tu conexión o VPN e inténtalo de nuevo.',
  'logi.error.proxyBlocked': 'Tu red corporativa bloquea la conexión con la IA. Pide a IT que permita el acceso o usa tu propio proveedor.',
  'logi.error.proxy': 'El servicio gratuito de Logi devolvió un error. Inténtalo de nuevo más tarde.',
  'logi.error.proxyUnavailable': 'El servicio gratuito de Logi no está disponible ahora mismo. Inténtalo de nuevo más tarde.',
  'logi.error.proxySession': 'No se pudo iniciar la sesión con el servicio gratuito de Logi. Inténtalo de nuevo.',
  'logi.error.proxySessionLimit': 'Se alcanzó el límite de sesiones del servicio gratuito. Vuelve a intentarlo en unos minutos.',
  'logi.error.proxyRateLimit': 'El servicio gratuito de Logi recibe demasiadas peticiones. Espera un momento e inténtalo de nuevo.',
  'logi.error.proxyDailyQuota': 'Has agotado la cuota diaria del servicio gratuito de Logi. Vuelve mañana o configura tu propio proveedor en Ajustes > Logi.',

  // ---- Usage limits ---------------------------------------------------------
  'logi.error.maxIterations': 'Has alcanzado el máximo de iteraciones de este chat.',
  'logi.error.maxChatsUser': 'Has alcanzado el límite total de chats con Logi. Revisa los límites en Ajustes.',
  'logi.error.maxChatsDay': 'Has alcanzado el límite diario de chats con Logi. Revisa los límites en Ajustes.',
  'logi.error.maxChatsMonth': 'Has alcanzado el límite mensual de chats con Logi. Revisa los límites en Ajustes.',

  // ---- One-shot actions -----------------------------------------------------
  'logi.error.actionUnknown': 'Esta acción de Logi no existe o ya no está disponible.',
  'logi.error.actionNoContext': 'Todavía no hay datos que analizar. Ejecuta primero la herramienta y vuelve a intentarlo.',
  'logi.error.recordAccessChanged': 'Cambió el permiso para compartir registros. Puedes enviar la consulta de nuevo con el contexto actual.',
  'logi.error.actionEmpty': 'Logi no devolvió ninguna respuesta. Inténtalo de nuevo o prueba con otro modelo.',
  'logi.error.actionFailed': 'Logi no pudo completar esta acción. Inténtalo de nuevo.',

  // ---- Misc -----------------------------------------------------------------
  'logi.error.cancelled': 'Se canceló la petición.',
  'logi.error.generic': 'Ha ocurrido un error con Logi.',

  // ---- Capability / provider notices ---------------------------------------
  'logi.core.toolsUnsupported.title': 'Este modelo no usa herramientas del log',
  'logi.core.toolsUnsupported.body': 'Logi responderá solo con el contexto que ya tiene (sin leer más líneas del log ni consultar la org). Elige otro modelo si necesitas que investigue más a fondo.',
  'logi.core.toolsDowngraded': 'El modelo rechazó las herramientas, así que Logi respondió solo con el contexto disponible.',
  'logi.core.test.ok': 'Conexión correcta con {model} ({latency} ms).',
  'logi.core.test.okNoUsage': 'Conexión correcta con {model}. El proveedor no informa del uso de tokens.',
  'logi.core.test.failed': 'La prueba falló: {detail}',
  'logi.core.provider.keyless': 'Sin clave de API (servidores locales como Ollama).',
  'logi.core.usageMissing': 'Este proveedor no informa del uso de tokens.'
};

export const logiCoreEn = {
  // ---- Access / gating ------------------------------------------------------
  'logi.error.notEntitled': 'Logi is not available for this installation. If you are in the beta, request access from Settings.',
  'logi.error.entitlementUnavailable': 'Your Logi access could not be checked right now. Try again in a few seconds.',
  'logi.error.telemetryRequired': 'Turn on telemetry in Settings to use Logi during the beta.',
  'logi.error.disabled': 'Logi is not available right now.',
  'logi.error.settingsDisabled': 'Logi settings are not available right now.',
  'logi.error.surfaceDisabled': 'Logi is temporarily turned off for this tool.',
  'logi.error.byokDisabled': 'Using your own AI key is not available right now.',

  // ---- Provider configuration ----------------------------------------------
  'logi.error.providerNotConfigured': 'The selected AI provider is not configured. Add its key in Settings > Logi.',
  'logi.error.providerMissing': 'The AI provider was not found. Set it up again in Settings > Logi.',
  'logi.error.modelRequired': 'Choose a model for this provider in Settings > Logi.',
  'logi.error.imagesInvalid': 'The images could not be sent. Paste them again and retry.',
  'logi.error.imagesNotForwarded': 'The server could not forward all the attached images. Retry the message.',
  'logi.error.imagesExtensionReload': 'Reload Salesforce Org Compare and reopen Logi to send images.',
  'logi.error.proxyImagesUnavailable': 'The Logi Free server does not support images yet. You can use a vision provider in Settings > Logi.',
  'logi.error.imagesUnsupported': 'The model does not accept these images. Choose a vision model in Settings > Logi.',
  'logi.error.providerInvalid': 'The provider configuration is not valid. Check the URL, the model and the key.',
  'logi.error.providerUrlInvalid': 'The provider URL is not valid. Use HTTPS (or localhost for local servers).',
  'logi.error.providerHostDenied': 'You must allow the provider domain before using it.',
  'logi.error.providerLimit': 'You reached the maximum number of configured providers. Remove one to add another.',
  'logi.error.providerKeyRequired': 'Enter the API key again: the provider address changed and the previous key is not reused.',
  'logi.error.noKey': 'The API key is missing. Add it in Settings > Logi.',

  // ---- Provider responses ---------------------------------------------------
  'logi.error.providerAuth': 'The provider rejected the API key. Check that it is correct, not expired, and has the right permissions.',
  'logi.error.providerModelNotFound': 'The provider could not find that model or endpoint. Choose another model in Settings > Logi.',
  'logi.error.providerRateLimit': 'The provider is rate limiting requests for now. Wait a few seconds and try again.',
  'logi.error.providerQuota': 'Your provider account has no balance or quota left. Check its billing and limits.',
  'logi.error.providerServer': 'The AI provider has a temporary problem. Try again in a few minutes.',
  'logi.error.providerBadRequest': 'The provider rejected the request (for example, an unsupported model). Try another model.',
  'logi.error.providerHttp': 'The AI provider returned an error. Try another model or check the configuration.',
  'logi.error.providerModelsFailed': 'The provider model list could not be loaded. Check the key and the URL.',
  'logi.error.streamError': 'The provider interrupted the response. Try again.',
  'logi.error.streamUnsupported': 'This provider does not support streaming responses from the extension.',

  // ---- Network / proxy ------------------------------------------------------
  'logi.error.timeout': 'The AI took too long to respond. Try again in a few seconds.',
  'logi.error.network': 'Could not reach the AI. Check your connection or VPN and try again.',
  'logi.error.proxyBlocked': 'Your corporate network is blocking the connection to the AI. Ask IT to allow it, or use your own provider.',
  'logi.error.proxy': 'The free Logi service returned an error. Try again later.',
  'logi.error.proxyUnavailable': 'The free Logi service is unavailable right now. Try again later.',
  'logi.error.proxySession': 'Could not start a session with the free Logi service. Try again.',
  'logi.error.proxySessionLimit': 'The free service session limit was reached. Try again in a few minutes.',
  'logi.error.proxyRateLimit': 'The free Logi service is receiving too many requests. Wait a moment and try again.',
  'logi.error.proxyDailyQuota': 'You used up the daily quota of the free Logi service. Come back tomorrow or set up your own provider in Settings > Logi.',

  // ---- Usage limits ---------------------------------------------------------
  'logi.error.maxIterations': 'You reached the maximum number of iterations for this chat.',
  'logi.error.maxChatsUser': 'You reached the total chat limit with Logi. Review the limits in Settings.',
  'logi.error.maxChatsDay': 'You reached the daily chat limit with Logi. Review the limits in Settings.',
  'logi.error.maxChatsMonth': 'You reached the monthly chat limit with Logi. Review the limits in Settings.',

  // ---- One-shot actions -----------------------------------------------------
  'logi.error.actionUnknown': 'This Logi action does not exist or is no longer available.',
  'logi.error.actionNoContext': 'There is no data to analyze yet. Run the tool first and try again.',
  'logi.error.recordAccessChanged': 'Record sharing permission changed. You can resend your question with the current context.',
  'logi.error.actionEmpty': 'Logi returned no answer. Try again or use another model.',
  'logi.error.actionFailed': 'Logi could not complete this action. Try again.',

  // ---- Misc -----------------------------------------------------------------
  'logi.error.cancelled': 'The request was cancelled.',
  'logi.error.generic': 'Something went wrong with Logi.',

  // ---- Capability / provider notices ---------------------------------------
  'logi.core.toolsUnsupported.title': 'This model does not use log tools',
  'logi.core.toolsUnsupported.body': 'Logi will answer only from the context it already has (it will not read more log lines or query the org). Pick another model if you need a deeper investigation.',
  'logi.core.toolsDowngraded': 'The model rejected tools, so Logi answered from the available context only.',
  'logi.core.test.ok': 'Connection OK with {model} ({latency} ms).',
  'logi.core.test.okNoUsage': 'Connection OK with {model}. The provider does not report token usage.',
  'logi.core.test.failed': 'The test failed: {detail}',
  'logi.core.provider.keyless': 'No API key (local servers such as Ollama).',
  'logi.core.usageMissing': 'This provider does not report token usage.'
};
