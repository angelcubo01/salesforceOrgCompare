# Logi capability audit

Availability depends on entitlement, feature flags, the active surface, model support, access settings and the selected organization. The inventory describes the registered extension paths. Browser tests exercise these paths with simulated Salesforce and provider responses.

| Capability | Status and scope |
| --- | --- |
| Shared conversation and structured context | Home, Workbench, Health Monitor, Apex Log Viewer and Apex Source Viewer share one active conversation. Quick actions and live context follow the active tool. Users can create, rename or pin a conversation from its history. |
| Cross-tool diagnosis | Logi can inspect existing same-organization Apex Tests and Org Limits snapshots. To run a command in another Workbench panel, the user must name it and request the command. Logi checks navigation access, the target organization and the prepared selection. |
| Navigation and viewers | Explicit request and navigation permission are required. Logi can open Workbench tools and supported internal tabs, resolve an exact Apex class, open a listed debug log, show active traces, and open test or deployment details from their panels. Salesforce-backed viewers also require the applicable read permission. |
| Local editor/form changes | Only surfaces with a registered `onApply` capability and edit permission; user intent and payload validation are checked. Anonymous Apex, Query Explorer, supported editors, REST, Data Import, Package XML and Debug Log Browser have registered handlers, with differing supported operations. |
| Salesforce operations | The read-only grant covers registered queries, comparison and diagnostic refresh operations. Warning covers selected Apex tests and deployment validations. Red covers Anonymous Apex, REST writes, deployments, configured imports, prepared record actions, queued permission changes, deployment cancellation and debug trace creation. Operations reuse the tool's validations and Salesforce permissions. The command inventory is in `shared/logi/logiOperations.js`. |
| Apex Log Viewer inspection | Local log sections, lines, search, stack and hotspots; approved read-only Salesforce queries and metadata inspection are available when configured. |
| Clarifying questions | Tool-capable models can request structured questions; an answer does not authorize actions. |
| Guided error investigation | Uses a pasted error, a pasted log or the selected Apex log execution. Cites the trace, source lines, automation candidates, recorded transaction limits and available Apex test coverage. Missing sources and partial results are visible. |
| Explained comparisons | Explains completed Comparator and Metadata Type Compare results. Filters by object, an explicit team component list for the current comparison, or a Salesforce deployment component list. |
| Change impact | Checks incoming and outgoing dependencies for a selected field, Apex class or Flow. For permission sets it checks declared grants, group membership and direct assignments. Dynamic references and gaps in Tooling API coverage remain visible. |
| Package preparation | Builds an explicit manifest for review, inspects known dependencies, and suggests tests from available coverage. After approval, Salesforce receives a check-only request for the verified package. The resulting job ID can be used to review status and explain returned component and test failures. |
| User permission diagnosis | Explains object, field and record access using profile permissions, assigned permission sets, calculated groups and UserRecordAccess. Uncalculated groups, session activation, restriction rules and sharing provenance can require further checks. |
| Contextual Apex test drafts | Uses source, known dependencies and recorded coverage. Opens the reviewed test in a new local Apex editor tab, or validates it as a check-only package. The Apex Tests panel remains available for running existing tests and inspecting failures. |
| Documents | Tool-capable models can prepare a local preview on explicit request. Any model can turn a completed response into a local document through **Create document**. The default formats are Markdown, text and PDF. Structured tables add CSV and JSON. Explicit requests can also select HTML or JSON. PDF uses the bundled jsPDF standard fonts and supports their available glyphs. |
| Charts and diagrams | Bounded local bar charts and relationship diagrams are available when a tool-capable model requests them. Each chart pair must occur in a supplied context item or user-provided line; each diagram edge requires an explicit directional source/target pair. SVG, PNG, CSV and JSON exports are local and require a click. These checks do **not** prove causality, source reliability, freshness or correctness. Other chart types, automatic historical trends and unrestricted image generation are not implemented. |
| Providers | Free retains its usage quotas. An effective BYOK provider has no Logi quota for turns or tool calls. Both use the same permission checks. Without native tools, an unambiguous supported command can run through those checks. |

## Context and actions by surface

The middle column describes the prepared context that quick actions explain or use for drafts. The last column lists registered direct operations. **Local** means editing the current buffer or form. **Read**, **Warning** and **Red** refer to the organization permissions in Logi Access.

| Surface | Prepared context and quick actions | Direct operations |
| --- | --- | --- |
| Home | Product catalogue, comparisons, debugging and permissions guides | Navigate to a named tool |
| Query Explorer | Query, schema, errors, aggregate results and optional masked rows | Local query edit, Read query execution |
| Anonymous Apex | Current script and execution diagnostics | Local script edit, Red execution |
| Deployment Status | Selected deployment, status and recorded failures | Read refresh, Red cancellation |
| Apex Tests | Selected tests, run failures and coverage | Warning selected or explicitly named tests |
| Org Limits | Retrieved capacity and limits | Read refresh |
| Environment Status | Incidents and available impact data | Read refresh |
| Debug Log Browser | Listed logs and triage context | Read refresh, Local filters, Red trace creation |
| Comparator | Selected metadata diff, access changes and release notes | Read comparison |
| Permission Diff | Compared grants, access sources and risk indicators | Read load or compare |
| Object & Field Access | Selected resource, grants and queued changes | Read load, Red apply queue |
| Metadata Type Compare | Inventory drift for the selected type and organizations | Read comparison |
| Custom Settings Compare | Selected settings drift and bounded configuration details | Read comparison |
| Custom Metadata Compare | Selected metadata record drift and bounded configuration details | Read comparison |
| Record Compare | Difference summary and optional masked field values | Read comparison |
| Apex Coverage Compare | Selected organizations and coverage differences | Read comparison |
| Field Dependency Compare | Controlling and dependent picklist mappings | Read comparison |
| Flow Analyzer | Element counts, route categories, change totals and static findings | Use the selected flow as the impact workflow target |
| Setup Audit Trail | Filtered changes and aggregate counts | Read load |
| Dependency Explorer | Selected dependency graph, found references and gaps | Read analysis |
| Object Describe | Object and field schema, documentation and query drafts | Read schema load, Local fill in Query Explorer when available |
| REST Explorer | Request shape, HTTP status, errors and response structure | Local request edit, Read send or Red write |
| Data Import | Mapping, aggregates and optional masked error samples | Local form edit, Red import or prepared record action |
| Bulk Job Monitor | Job status and optional masked failed rows | Read load |
| Event Monitor | Stream metadata and optional masked payload samples | Read load channels |
| Field History | Selected record and field history summary, with optional masked values | Read load history |
| Package XML | Current manifest and selection | Local manifest edit, guided check-only validation with Warning permission |
| Apex & Visualforce Editor | Active source excerpt, compile errors and Apex test drafts | Local editor edit, Warning validation, Red deployment |
| Lightning Editor | Active LWC or Aura files, compile errors and Jest drafts for LWC | Local editor edit, Warning validation, Red deployment |
| Health Monitor | Completed sections, measurements and warnings | Read health analysis |
| Apex Log Viewer | Selected execution, parsed sections, local log excerpts, stack and hotspots | Approved Read queries and metadata lookup when enabled, navigate to supported viewers |
| Apex Source Viewer | Current Apex class or trigger and line references | Open a guided impact review or draft a test for a selected class |

**Context** shows the scope of the prepared request. Ask and Edit default to schema and counts. Confirm actions and Sandbox autonomy allow Logi to request consent for a masked sample. The detailed setting applies per organization, and every selected organization must allow a sample. Consent is tied to the chat, tool, organization selection and provider for the browser session. **Context** can revoke it. Explicitly attached material is shared through the attachment preview. Review log excerpts, source and configuration context for sensitive material.

Guided workflows gather evidence before sending it. The review shows organizations, sources, gaps and the prepared provider payload. Quick actions can analyze, draft or open a workflow. Personal prompts can be created, edited, imported and exported in the quick actions menu.

The full transcript stays visible across organizations. Provider history uses the exact organization selection for each turn, including explicitly selected comparison organizations. Record-derived turns additionally require a matching active grant, and compacted summaries use turns without authorized sample data. Older chats without scope are available in local history. **Settings → Logi → Clear chat history** also clears saved titles, pins and summaries and cancels in-progress responses.

Access settings are refreshed per turn and rechecked before submitting an operation. A single explicit request can create, insert and execute an Anonymous Apex script. A vague “do it” may apply a previously proposed block locally and never authorizes execution. A changed selection or revoked permission blocks execution. A positively identified single sandbox can skip confirmation only when its matching autonomy grant is set. Salesforce read-only protection and any tool-specific production restrictions continue to apply.

Execution receipts distinguish blocked, queued, completed and failed actions. They can include compilation or runtime errors, records subject to data consent, and asynchronous job references. Logi can query the status of an earlier queued test or deployment in the same conversation without submitting it again. Apex debug output comes from the current execution's inline log, with consent and size limits. A candidate log found by timestamp is not used as evidence in the chat.

Results are limited to five per conversation and 16,000 serialized characters each (document body: 12,000 characters; structured table: 100 rows; chart: 40 points; diagram: 12 nodes and 20 edges). They are stored locally with their conversation, shown with a review notice and never automatically downloaded. Inputs and outputs are not added to Logi telemetry. The tool schema is registered in `shared/logi/logiArtifacts.js`, the local renderer/exporter is `code/lib/logi/logiArtifactsUi.js`, and session scope is handled by `shared/logi/logiAdvisorSession.js`.

Future options requiring separate assessment include richer chart types, user-selectable data sources, full Unicode PDF fonts, Word/Excel export and opt-in external generative images with provider, cost and privacy controls.
