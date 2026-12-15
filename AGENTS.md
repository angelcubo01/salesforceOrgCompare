# Salesforce Org Compare

Salesforce Org Compare is a Chrome Manifest V3 extension for comparing Salesforce organizations and working with metadata, records, Apex, and logs. It uses JavaScript ES modules and the current Salesforce browser session. See the [README](README.md) for development and architecture, and the [security policy](SECURITY.md) for disclosure and security expectations.

## Code Review Rules

### Keep the Salesforce org and browser context bound to the operation

- Flag changes that can read or mutate the wrong org, reuse a session from the wrong Chrome cookie store, or surface one org's data in another org's workspace, cache, comparison, or export. Check org switches, late responses, and split incognito when the change touches session or state handling. Comparison requests may intentionally target two orgs when each side has its own explicit context.
- For deploys, DML, REST writes, bulk imports, Anonymous Apex, and user or permission changes, follow the path to the API call. Preserve the write policy, the distinction between validation and execution, and the applicable confirmation and local audit behavior. A disabled button or a previous preview cannot authorize a different org, action, or payload at execution time.

### Enforce permission checks at the extension boundary

- For privileged messages from Salesforce content scripts, verify that the service worker checks the sender tab, saved org, and enabled integration capability before acting. Flag changes that let page-controlled URLs, DOM content, or message fields establish authorization or choose where a credential is sent.
- Review additions to `manifest.json` for host and permission scope, content-script matches, frame behavior, and extension resource exposure. Tie each expansion to the feature that requires it and preserve the existing opt-in behavior of optional integrations.

### Preserve user control over sensitive data

- Treat Salesforce responses, logs, imported files, and AI output as untrusted when rendering them or turning them into actions. Keep the existing escaping or sanitization in viewers, Markdown, and exported reports. A request to an AI provider requires the appropriate user action and data scope. A model response alone cannot authorize a Salesforce write.
- Flag Salesforce session credentials, API keys, passwords, raw org data, or private Logi content reaching an unintended destination. Trace changes through error handling, telemetry, support, storage, and exports as well as the main path. Apply the data-handling expectations in [PRIVACY.md](PRIVACY.md).

### Preserve saved state and callers across changes

- Changes to storage keys, saved settings, backups, message shapes, or shared helpers must account for existing data and callers. Check defaults when fields are absent and prevent silent loss of saved work. For service-worker changes, verify that flows relying on in-memory state handle restart or interruption when applicable.
- For long-running retrieves, comparisons, and writes, check timeout, cancellation, failure, and retry behavior where the diff affects them. Late responses must stay tied to their originating operation, and retrying an ambiguous write must account for a first attempt that may have succeeded.

## Review feedback

- Lead with actionable findings introduced by the diff. Follow changed contracts into their callers and cite the smallest relevant changed location. State the triggering conditions and observable impact, with a concrete correction when clear.
- Prioritize credential exposure, unauthorized or wrong-org actions, data loss, and broken core workflows. Skip formatting preferences, speculative scenarios, and missing-test comments that cannot identify a consequential regression risk.
- Keep vulnerability details and sensitive samples out of public review comments. Use the reporting route in [SECURITY.md](SECURITY.md) for details that need private triage. Use synthetic fixtures for validation.
- State which checks actually ran when reporting validation. When there are no actionable findings, say so and mention any material verification gap.

## Repository map

| Area | Where to start |
| --- | --- |
| Manifest, service worker, and privileged actions | `manifest.json`, `background.js`, `background/messageHandlers.js`, `background/orgWriteGuard.js` |
| Salesforce API calls and shared behavior | `shared/salesforceApi.js`, `shared/orgWritePolicy.js`, `shared/` |
| Workbench, comparison, editor, and viewers | `code/`, `code/flows/`, `code/ui/`, `code/workbench/workspaceRegistry.js` |
| Popup and settings | `popup/` |
| Salesforce page integration | `sfInject/content/`, `sfInject/background/`, `sfInject/lib/` |
| Logi UI, permissions, and provider transport | `code/lib/logi/`, `background/logi/`, `shared/logi/`, `shared/aiTransport.js` |
| Translations and help | `shared/i18n.js`, `shared/i18n/`, `shared/i18nHelpOnboarding.js` |
| Automated validation | `tests/`, `e2e/`, `.github/workflows/test.yml`, `.github/workflows/codeql.yml` |

## Development and validation

Use Node.js 22 to match CI. From a clean checkout, `npm ci` installs the locked dependencies and runs `prepare`, which synchronizes browser dependencies and builds the Salesforce integration bundle.

| Check | Command |
| --- | --- |
| Unit suite | `npm test` |
| Focused unit test | `npm test -- tests/orgWritePolicy.test.js` |
| Unit coverage | `npm run test:coverage` |
| Install the browser used by Playwright | `npx playwright install chromium` |
| Extension end-to-end suite | `npm run test:e2e` |
| Focused extension test | `npm run test:e2e -- e2e/workbench.spec.js` |
| Rebuild the Salesforce integration after changing its source | `npm run build:sf-inject` |

- `npm test` creates the local telemetry stub from the tracked example if it is missing. Run `node tests/ensureTelemetryConfig.mjs` first if starting with coverage or a browser check in a clean checkout. Use the stub and mocked services for validation.
- Use `tests/` for shared logic and background behavior. Use `e2e/` when behavior depends on extension messaging, navigation, permissions, or browser storage. Include a relevant denied or interrupted case when changing a safety control.
- For Workbench changes, follow its workspace registry and existing tool patterns. When changing user-facing text, update the English and Spanish translations. For visual or interaction changes, check the affected light and dark states and keyboard behavior.
- Change the source under `sfInject/` and regenerate `sfInject/content/bundle.js` when its inputs change. Use the existing sync scripts for vendored assets and update [third-party notices](THIRD_PARTY_NOTICES.md) when the shipped dependencies or license notices change.
- For a manual browser check, load the repository as an unpacked extension in a separate Chrome profile. Use mocked data or an authorized sandbox with synthetic records. Keep real credentials, org data, local configuration, and browser profiles out of the repository and review output.
