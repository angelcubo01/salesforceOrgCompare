/**
 * Frozen contract between the Logi framework and every tool (wave) workstream.
 * Wave authors code against these shapes; the framework implements them.
 * Changing a shape here requires updating docs/logi-contract.md and all waves.
 *
 * @typedef {'metadata' | 'record-data'} LogiDataClass
 *   `record-data` = rows of Salesforce records (needs per-session user confirmation,
 *   row cap and masking). `metadata` = names, config, limits, errors, schema.
 *
 * @typedef {'insight' | 'assist' | 'chat'} LogiActionMode
 *
 * @typedef {object} LogiPromptDefinition
 * @property {string} id            Stable action id, e.g. 'explain_soql_error'. Unique per surface.
 * @property {string} surfaceId     e.g. 'logi.query-explorer'.
 * @property {LogiActionMode} mode
 * @property {LogiDataClass} dataClass
 * @property {number} promptVersion Bump on any prompt change (goes to telemetry).
 * @property {string} labelKey      i18n key of the user-visible button label (es+en required).
 * @property {string} descriptionKey i18n key of the one-line explanation shown before sending.
 * @property {(ctx: { lang: string, persona: string, hasOrg: boolean }) => string} buildSystemPrompt
 *           MUST instruct the model to reply in `lang` and never invent org data.
 * @property {(context: object) => string} buildUserMessage  Receives the redacted, budgeted context.
 * @property {'json' | 'markdown'} outputFormat 'json' = LogiInsight (see below), with Markdown fallback.
 *
 * @typedef {object} LogiInsight
 * @property {string} headline
 * @property {'ok' | 'info' | 'warn' | 'critical'} severity
 * @property {{ title: string, detail: string, evidence?: string }[]} findings
 * @property {{ label: string, kind: 'copy' | 'apply' | 'open' | 'ask', payload?: string }[]} nextSteps
 *
 * @typedef {object} LogiSurfaceDefinition
 * @property {string[]} [navigationLabels] Localized names shown in the tool menu.
 * @property {string} id            e.g. 'logi.query-explorer' (kept stable: used for flags and telemetry).
 * @property {string} toolId        Existing tool id from code/core/constants.js (e.g. 'QueryExplorer').
 * @property {string} panelId       DOM id of the tool panel (e.g. 'queryExplorerPanel').
 * @property {LogiDataClass} dataClass  Highest sensitivity the surface can send.
 * @property {string[]} actionIds   Ids of LogiPromptDefinition registered for this surface.
 * @property {() => HTMLElement | null} getMount  Where the Logi entry (button/card) is placed. Called on panel show.
 * @property {(opts: { actionId: string }) => Promise<object> | object} getContext
 *           Returns STRUCTURED API data (never innerText). The framework budgets, redacts and masks it.
 *           Throw `new Error('LOGI_NO_CONTEXT')` when there is nothing to analyse yet.
 * @property {(result: LogiInsight | { markdown: string }, ctx: { actionId: string }) => void} [onApply]
 *           Handles `kind:'apply'` next steps (e.g. fill the editor). MUST NOT write to the org.
 * @property {() => boolean | Promise<boolean>} [onUndo] Reverts the last local editor apply.
 * @property {() => string | null} [getOrgId] Primary org for permissions and current context.
 * @property {() => Array<string | null>} [getScopeOrgIds] Organizations represented in the active tool's context.
 *
 * Runtime API handed to wave registration code (code/ui/logiSurfaces/waveN.js):
 *   registerLogiSurface(def: LogiSurfaceDefinition): void
 * Prompt registration is static: export LogiPromptDefinition[] from shared/logi/prompts/waveN.js.
 *
 * Message `logi:runAction` request  : { surfaceId, actionId, context, recordShare?, orgId?: string, requestId?: string }
 * Message `logi:runAction` response : { ok: true, result: LogiInsight | { markdown: string }, outputMode: 'json'|'markdown'|'fallback',
 *                                       usage?: object, provider: string, model: string }
 *                                   | { ok: false, reason: string }   // reason is an error code mapped by logiErrors.js
 */
export const LOGI_CONTRACT_VERSION = 1;

export const LOGI_DATA_CLASSES = Object.freeze(['metadata', 'record-data']);
export const LOGI_ACTION_MODES = Object.freeze(['insight', 'assist', 'chat']);
export const LOGI_SEVERITIES = Object.freeze(['ok', 'info', 'warn', 'critical']);
export const LOGI_NEXT_STEP_KINDS = Object.freeze(['copy', 'apply', 'open', 'ask']);
