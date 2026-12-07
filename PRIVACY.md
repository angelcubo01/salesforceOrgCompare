# Privacy

Salesforce Org Compare is a browser extension that helps you compare and work with Salesforce org metadata. This document summarizes how the extension handles your data. It does not replace the full legal privacy policy.

**Full privacy policy:** [salesforceorgcompare.com/privacy-policy](https://salesforceorgcompare.com/privacy-policy)

## Direct communication with Salesforce

The extension communicates **only between your browser and Salesforce** for org operations (metadata retrieve, SOQL, DML, deploy, permission changes, user management, etc.). Salesforce org data is not routed through our servers for processing.

**Exception — Logi AI assistant (optional, Beta, opt-in):** Logi never sends anything until you press one of its actions or send a chat message. Beta access may require membership in a PostHog cohort identified by your installation ID (Settings → About); you can request access from [salesforceorgcompare.com/solicitar-acceso-logi](https://salesforceorgcompare.com/solicitar-acceso-logi/). When you use Logi, the data described below is transmitted to **one** AI provider of your choice:

- **Free mode:** through our Cloudflare Worker proxy (`sfoc-logi-proxy.angelpicadocuadrado.workers.dev`) to **OpenRouter**. The proxy does not store the content of your requests.
- **Your own key (BYOK):** directly from your browser to **OpenAI** (`api.openai.com`), **Anthropic** (`api.anthropic.com`), **Google Gemini** (`generativelanguage.googleapis.com`), **OpenRouter** (`openrouter.ai`), or a **custom OpenAI-compatible endpoint that you enter yourself** (for example a company gateway or a local server such as Ollama on `localhost`). In this mode your data goes to that provider under its own terms and privacy policy; it does not pass through our servers.

**What Logi sends, and only when you trigger it:** the action you chose (for example "explain this error") and the data of the tool you are using, reduced to what that action needs — for example an Apex debug-log excerpt, a SOQL query and its error, org limits, a deployment error list, a metadata diff, or permission names. Secrets such as session IDs, tokens and API keys are removed before sending. **Salesforce record values** (the rows of a query result, imported data, compared records, failed bulk records, event payloads) are **not sent** unless you explicitly confirm it for that session; when you do, the number of rows is capped and emails, phone numbers and IBANs are masked. You can inspect the prepared context in Logi. Logi can also run selected Apex tests or the current Anonymous Apex script when you explicitly request it and enable the corresponding organization permission. Execution follows the organization's read-only protection and confirmation policy; Anonymous Apex can change Salesforce data.

You choose the provider and can delete your key and its permission at any time in **Settings → Logi**. The chat can request structured context from the active tool during a turn. Its context disclosure shows the prepared data, and access to record rows requires confirmation for the organization, tool and session. If Logi asks clarifying questions, your selected or typed answers are sent to the chosen provider as part of the conversation and kept with the local chat history. Logi prompts and answers are **not** included in telemetry.

When you ask Logi to prepare a document, chart or diagram, its structured contents are created locally from the selected provider's response and saved with that local conversation. They may contain information from the conversation or tool context: review them before sharing. Downloads happen only when you choose a format and are saved by your browser; the extension does not upload them to a document or image service. Logi does not use external generative-image services for these visualizations. Their contents and tool arguments are not sent to PostHog.

Logi keeps separate conversation histories for each tool and organization in this browser profile's extension storage and IndexedDB. Messages, generated artifacts and the redacted, bounded context shared with the provider are retained for 15 days after the conversation's last activity, then removed by the extension's periodic cleanup. This can include record data that you previously consented to share: it is stored locally, not in PostHog. When you continue a conversation, relevant saved context may be sent again to your currently selected AI provider. Conversations from a different artifact open with historical context only, without access to the current editor or Salesforce actions.

**Salesforce UI Integration (optional, Beta):** When you enable individual integrations in Settings, content scripts can add local SFOC controls to compatible Salesforce Setup and Lightning pages. They inspect only the URL and DOM needed to locate the supported table, row ID, Apex class reference, record ID, Setup path, or a configured Quick Link. The integration requires an opt-in master switch and individual capability toggles. Actions that access Salesforce data require a saved org and an active Salesforce session; the deployment source-link UI may be shown before a target org is selected. Page content is not sent to third parties by this feature.

**User management from the Setup Command Palette (optional):** When that capability is enabled, searching a user and managing their permission sets, groups, trace flags, profile fields, password, or Login As sends requests only to the Salesforce org of the current tab, using your session. The extension checks that the tab belongs to the saved org before every action. A password you set is sent to Salesforce for that single action and is **never stored** by the extension.

## Session authentication

- The extension reads your Salesforce session cookie (`sid`) at runtime to call Salesforce APIs on your behalf.
- Session tokens are **not** written to `chrome.storage` or sent to third parties.
- API access is limited to what your logged-in Salesforce user is allowed to do.
- The extension declares `"incognito": "split"`: an incognito window runs its own extension context. For each tab, the session is read from **that tab's own cookie store**, so the cookie of a normal window is never used from incognito, or the other way around.
- Writes are checked first: an org you marked **read-only** blocks deploys and data changes, and deploys to production are blocked.

## Local storage

The following may be stored in `chrome.storage.local` on your device:

- Saved org aliases, groups, the read-only flag per org, and display preferences
- UI settings (theme, language, layout, date format, Workbench preferences, favorites and recent tools)
- Locally cached metadata and comparison state
- Saved work: SOQL/SOSL queries, Anonymous Apex scripts, Apex test profiles, and Record Quick Actions
- Recent Apex test runs and their status
- Extension configuration (export/import supported from settings; backups use the `.sfocbackup` format, lightly obfuscated rather than encrypted)
- Salesforce UI Integration settings, including enabled capabilities, Trace Flag filter preference, Setup Command Palette and View All Data & Editor shortcuts, and optional Quick Links
- A **local audit trail** of sensitive actions (deploys, DML, REST writes, imports, Anonymous Apex, permission and user changes): action type, org Id, and identifiers/outcomes only, up to 500 entries. It never stores Salesforce error messages, record contents, or credentials.
- **Deployment package archives** for deployments you launch from the extension, kept for up to 7 days (the three most recent), so coverage and executed tests can be reviewed against the original package. They contain the metadata you deployed.
- Optional API keys and endpoint URLs for the Logi AI providers you configure (stored in plain text in this browser profile's extension storage; they are never sent to our servers; remove them in Settings → Logi)
- Logi access preferences for this browser profile, including organization IDs and the permissions you enable for each organization. They are stored locally and are not included in Logi telemetry.

Apex debug-log contents opened in the Apex Log Viewer are handed to the viewer through the browser's **IndexedDB** on your device, which avoids size limits; they are not sent anywhere.

Short-lived JWT session tokens for the Logi proxy may be stored in `chrome.storage.session` (cleared when the browser session ends). Legacy shared proxy tokens are no longer stored in the extension.

This data stays on your device unless you explicitly export it or send it through Logi to the AI provider you chose, as described above.

## Telemetry and error reporting

### Usage telemetry (opt-out)

When enabled in **Settings → Usage telemetry**, anonymous usage events are sent to **PostHog (EU)**. This includes feature usage and navigation patterns. You can disable this at any time.

Usage telemetry does **not** include Account, Contact, or other Salesforce record payloads.

When usage telemetry is enabled, PostHog also receives survey display and dismissal events. If you submit a feedback survey for the extension or Logi, PostHog receives the answers you chose to submit, including any optional comments, with your pseudonymous installation ID.

### Technical error reports (always on when PostHog is configured)

Sanitized technical error reports (`$exception`) are sent to PostHog to improve stability **even when usage telemetry is disabled**. These reports exclude credentials, session tokens, and chat/log content; only error type, message, and truncated stack traces from extension code are included.

### Logi usage telemetry

If usage telemetry is enabled, Logi reports technical usage metadata to PostHog (EU) for Free and user-configured providers. It includes the tool and action, how the turn was started, the provider and model, token counts, latency, estimated cost and error codes. These events **never include prompts, answers, tool arguments, code, log text, queries or Salesforce context**.

### Session replay

Session replay may be enabled remotely via PostHog feature flags for a subset of users. When active, it records extension UI interactions (not Salesforce page content).

## Permissions

| Permission | Why |
|------------|-----|
| `cookies` | Read Salesforce session for API calls (including the per-tab cookie store in incognito) |
| `storage` | Save org list, preferences, local cache, and optional UI-integration settings |
| `tabs` | Detect the active Salesforce org from the current tab, open SFOC viewers from optional UI integrations, and open Login As in the current, a new, or an incognito tab |
| `alarms` | Background refresh and scheduled tasks |
| `notifications` | Optional status notifications |

### Host permissions

| Host | Why |
|------|-----|
| Salesforce domains (`*.salesforce.com`, `*.force.com`, `*.salesforce-setup.com`, `*.visualforce.com`, `*.cloudforce.com`) | Call the Salesforce APIs with your own session and show the optional Salesforce UI integration |
| `api.status.salesforce.com` | Read the public Salesforce Trust status |
| `salesforceorgcompare.com` | Project website and Logi access requests |
| `eu.i.posthog.com`, `eu.posthog.com` | Anonymous telemetry and error reports (EU) |
| `sfoc-logi-proxy.angelpicadocuadrado.workers.dev` | Logi free mode proxy |
| `openrouter.ai` | Logi with an OpenRouter key and model catalogue |

### Optional host permissions (requested only when you ask for them)

These are **not** granted at install. Chrome asks you, at the moment you save a provider in Settings → Logi, and the grant is limited to **the exact host you are adding**, never "all websites".

| Host | Why |
|------|-----|
| `api.openai.com`, `api.anthropic.com`, `generativelanguage.googleapis.com` | Logi with your own OpenAI, Anthropic or Gemini key |
| `localhost`, `127.0.0.1` | Logi with a local model server such as Ollama |
| `https://*/*` (declared as optional) | Chrome only allows requesting at runtime a host that an optional pattern covers. It exists solely so you can add **your own OpenAI-compatible endpoint**; the extension requests only that endpoint's origin, and the permission is removed when you delete the provider. The extension never uses it to read other websites |

## Verification

You can verify this behavior by:

1. Inspecting the extension source code in this repository (the extension is open source under the [MIT license](LICENSE)).
2. Monitoring network requests in Chrome DevTools while using the extension.
3. Reviewing what is stored under `chrome.storage` in the extension's service worker inspector.

## Contact

For privacy questions, use the contact options on [salesforceorgcompare.com](https://salesforceorgcompare.com/).
