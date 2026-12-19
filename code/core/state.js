/** Estado global de la UI del comparador (code.html). */
export const state = {
  /** Pestaña de modo: `home` o clave de `MODE_TOOLS` en appModeNav. */
  appNavMode: 'home',
  /** Valor actual de `#typeSelect` (vacío = placeholder «elige operación»). */
  selectedArtifactType: '',
  monaco: null,
  editor: null,
  diffEditor: null,
  leftOrgId: null,
  rightOrgId: null,
  selectedItem: null,
  savedItems: [],
  authStatuses: {},
  lastToastAt: 0,
  modifierKeyPressed: false,
  scrollPositions: {},
  diffChanges: [],
  currentDiffIndex: -1,
  diffListenerDisposable: null,
  updateDiffNavButtons: null,
  lastLeftContent: '',
  lastRightContent: '',
  renderedComparison: null,
  diffDecorationsOriginal: [],
  diffDecorationsModified: [],
  bundleCollapsed: {},
  cachedLeft: null,
  cachedRight: null,
  packageXmlLocalContent: {},
  packageRetrieveZipCache: {},
  fileViewerLoadingDepth: 0,
  spinnerToast: null,
  spinnerSurface: null,
  /** Navegación por fragmentos del visor (ver `viewerLimits.js` / `viewerChunkUi.js`). */
  viewerChunk: null,
  /** Items fijados en la lista (máximo 5). Almacena claves `type:key`. */
  pinnedKeys: [],
  ignoreTrimWhitespace: false,
  wordWrapEnabled: false,
  anonymousApexCompareMode: false,
  orgLimitsCompareMode: false,
  permissionDiffCompareMode: false,
  generatePackageXmlCompareMode: false,
  queryExplorerCompareMode: false,
  dependencyExplorerCompareMode: false,
  recordCompareCompareMode: false,
  /** Comparar metadata en «vista única»: abre el componente solo en la org izquierda, sin diff. */
  comparatorSingleView: false,
  orgsList: [],
  /** Contexto de retorno desde Deploy Status a Quick Edit / Lightning Quick Edit. */
  quickEditDeployReturn: null
};
