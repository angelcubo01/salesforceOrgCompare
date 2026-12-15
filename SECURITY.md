# Security Policy

## Supported versions

Security fixes are focused on the latest version of Salesforce Org Compare published on the [Chrome Web Store](https://chromewebstore.google.com/detail/salesforce-org-compare/mpocihehhnklfhplkdlmahmopinjnpcg) and the code on `main`. Reports about older releases are welcome. Include the affected version and mention whether you also observed the issue on the latest version, if you can check safely.

## Reporting a vulnerability

1. Open the repository's [Security Advisories](https://github.com/angelcubo01/salesforceOrgCompare/security/advisories) page and select **Report a vulnerability** if the option is available. The form sends the report privately to the maintainers.
2. If the form is unavailable, use a private message through a maintainer contact listed in the [project FAQ](https://salesforceorgcompare.com/es/preguntas-frecuentes/). Ask for a private channel for the full report and share only a short, sanitized summary in the initial message.
3. Keep suspected vulnerabilities and supporting details out of public GitHub issues, pull requests, comments, and extension reviews while disclosure is being coordinated.

Reports are welcome in English or Spanish. A useful report includes the following details.

- The extension version or commit, Chrome version, and affected feature. Note sandbox, incognito, provider mode, or required permissions when relevant.
- A description of the expected and observed behavior, the starting conditions, and the practical impact on users, orgs, or data.
- Minimal steps using synthetic data, or a sanitized code reference or recording. Explain who can trigger the behavior and any user interaction required.
- Whether you believe credentials or data may already have been exposed, without including the credentials or data themselves.

Before sharing, remove session cookies, API keys, passwords, org identifiers, internal URLs, customer data, and raw Salesforce logs or backups. Use environments and accounts you are authorized to test. Prefer a local fixture or a sandbox with synthetic records, and avoid changing production data, accessing other users' data, or disrupting a service.

## Scope and trust boundaries

The project is a Chrome extension that calls Salesforce with the logged-in user's existing permissions. It has local extension pages and storage, optional controls inside Salesforce pages, and optional AI features. The [privacy documentation](PRIVACY.md) describes data handling and external services.

| Boundary | Security expectation |
| --- | --- |
| Salesforce page to extension service worker | Page content and requests remain untrusted. Privileged actions require validation of their sender, org, and enabled capability. |
| Salesforce org and Chrome context | Requests, sessions, and saved results stay tied to the intended org and browser context, including split incognito mode. |
| User approval to Salesforce write | The execution path enforces the applicable read-only and production policies, confirmation, and audit behavior. Approval applies to the operation the user reviewed. |
| External content to UI or export | Salesforce fields, logs, imported files, and AI output remain data and must be handled safely when parsed, displayed, or exported. |
| Extension to AI, telemetry, or support | Each destination receives only the data allowed for its purpose and user action. Keep credentials and unrelated Salesforce content out of logs, telemetry, errors, and exports. |
| Source to distributed extension | Permissions, third-party code, and build inputs must preserve the trust boundaries of the shipped extension. |

### Reportable findings

- Exposure of Salesforce sessions, credentials, private records, metadata, logs, or protected conversation data.
- Cross-org or cross-profile access, use of the wrong Salesforce session, or actions targeting an unintended org.
- Bypass of extension authorization, org write protections, confirmation, or Logi controls that permits a sensitive action or unintended disclosure.
- Unsafe handling of pages, messages, files, or model output with a demonstrated effect on the extension's privileges, data, or availability.
- Dependency, packaging, or build issues with a credible path to compromising the published extension or its users.

Triage considers the starting privileges and user interaction required, the scope of access or mutation, and the sensitivity of the affected data. Session theft, unauthorized production writes, and cross-org disclosure warrant prompt attention. A permission declaration or dependency advisory is most useful when the report explains how the extension is affected.

### Expected behavior and third-party issues

The extension's documented use of the active Salesforce session, an authorized action the user intentionally requests, and an export the user chooses to download are expected behavior when the applicable controls hold. A report is relevant if the extension changes the target, authorization, destination, or data scope the user agreed to.

For issues confined to Salesforce, Chrome, an AI provider, or another dependency, use that vendor's reporting channel. Report the issue here when this extension's integration creates an additional risk or ships an affected dependency with an impact on users. Use the project's regular support channels for feature requests and bugs without a security impact.

## Triage and coordinated disclosure

Maintainers use the private report to assess impact, request any missing information, and coordinate a fix and disclosure when appropriate. Please coordinate publication of technical details with maintainers so users have time to update. Public notices may be posted in [GitHub Security Advisories](https://github.com/angelcubo01/salesforceOrgCompare/security/advisories).
