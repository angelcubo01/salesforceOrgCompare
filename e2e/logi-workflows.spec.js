import { expect, openExtensionPage, test, waitForCodeBoot } from './extension.fixture.js';

const sourceOrg = 'guided-sandbox';
const targetOrg = 'guided-production';
const validationId = '0Af000000000001AAA';

async function setup({ extensionContext, extensionId }, tool = '') {
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  await page.evaluate(async ({ sourceOrg, targetOrg }) => {
    const orgs = [
      { id: sourceOrg, label: 'Guided sandbox', apiVersion: '63.0', isSandbox: true, instanceUrl: 'https://guided.sandbox.my.salesforce.com' },
      { id: targetOrg, label: 'Guided production', apiVersion: '63.0', isSandbox: false, instanceUrl: 'https://guided.my.salesforce.com' }
    ];
    await chrome.storage.sync.set({ savedOrgs: Object.fromEntries(orgs.map((org) => [org.id, org])), savedOrgOrder: orgs.map((org) => org.id) });
    await chrome.storage.local.set({ sfocUiMode: 'v2', sfocOnboardingSeen: {
      tools: { Comparator: true, QuickEdit: true, GeneratePackageXml: true },
      firstInstallWelcomeDismissed: true, telemetryNoticeDismissed: true, helpOpened: true
    } });
  }, { sourceOrg, targetOrg });
  const suffix = tool === 'QuickEdit' ? '&nav=development&op=QuickEdit' : '&nav=comparator&op=Comparator';
  await page.goto(`chrome-extension://${extensionId}/code/code.html?left=${sourceOrg}&right=${targetOrg}${suffix}`, { waitUntil: 'domcontentloaded' });
  await waitForCodeBoot(page);
  await page.evaluate(async ({ sourceOrg, targetOrg, validationId }) => {
    const history = await import('../shared/logi/logiAdvisorSession.js');
    await history.deleteAllLogiConversations();
    const access = await import('./lib/logi/logiAccessSettings.js');
    await access.saveLogiAccessPreset({ orgId: sourceOrg, preset: 'confirm' });
    await access.saveLogiAccessPreset({ orgId: targetOrg, preset: 'confirm' });
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.connect = () => { throw new Error('test fallback'); };
    window.workflowRequests = [];
    window.guidedTurns = [];
    window.workflowInputs = [];
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message.type === 'aiAdvisor:getConfig') return { ok: true, config: { enabled: true, operational: true, showButton: true } };
      if (['aiAdvisor:getSessionIteration', 'aiAdvisor:checkUsageLimits'].includes(message.type)) return { ok: true };
      if (message.type === 'aiAdvisor:chatTitle') return { ok: false };
      if (message.type === 'aiAdvisor:chat') {
        if (message.inputKind === 'workflow_input') {
          window.workflowInputs.push(message);
          const text = message.messages.at(-1)?.content || '';
          const picked = text.includes('quiero comprobar la edición de Discount')
            ? { object: 'Opportunity', field: 'Discount__c', action: 'Edit' } : {};
          return { ok: true, toolsSupported: false, content: JSON.stringify(picked) };
        }
        window.guidedTurns.push(message);
        const content = /test class/.test(message.messages.at(-1)?.content || '')
          ? 'Success path [E1].\n\n```apex\n@IsTest private class OpportunityServiceDraftTest { @IsTest static void saves() { System.assert(true); } }\n```'
          : 'Finding from [E1].';
        return { ok: true, toolsSupported: false, content };
      }
      if (message.type === 'logi:workflow') {
        window.workflowRequests.push(message);
        const common = { ok: true, checkedAt: Date.now() };
        if (message.operation === 'lookup') {
          if (message.kind === 'users' && message.orgId === sourceOrg && message.query === 'An') {
            return new Promise((resolve) => {
              window.releaseStaleLookup = () => resolve({ ...common, choices: [{ id: '005000000000003AAA', label: 'Stale sandbox user', name: 'Ana' }] });
            });
          }
          const choices = {
            metadataTypes: [{ id: 'ValidationRule', label: 'Validation Rule' }],
            members: [{ id: 'ValidationRule:Opportunity.Rule', label: 'Opportunity.Rule' }],
            objects: [{ id: 'Opportunity', label: 'Opportunity' }],
            fields: [{ id: 'Discount__c', label: 'Discount__c' }],
            users: [{ id: '005000000000001AAA', name: 'Ana', label: 'Ana · ana@example.test' },
              { id: '005000000000002AAA', name: 'Ana', label: 'Ana · other@example.test' }],
            components: [{ id: '01p000000000001AAA', name: 'OpportunityService', label: 'OpportunityService' }]
          };
          return { ...common, choices: choices[message.kind] || [] };
        }
        if (message.operation === 'compare') return {
          ...common, metadataType: 'ValidationRule', rows: [{ type: 'ValidationRule', name: 'Opportunity.Rule', status: 'rightOnly' }],
          common: ['Opportunity.Shared']
        };
        if (message.operation === 'compareBatch') return { ...common, rows: [{ type: 'ValidationRule', name: 'Opportunity.Shared', status: 'diff' }] };
        if (message.workflow === 'investigate') return { ...common, validationRules: [{ name: 'Require_Reason', active: true }], limitations: ['testCoverage'] };
        if (message.workflow === 'impact') return { ...common, component: { id: '00N000000000001AAA', name: 'Opportunity.Discount__c', type: 'CustomField' },
          incoming: [{ name: 'DiscountCalculation', type: 'Flow' }], limitations: ['dynamicReferences'], partial: true };
        if (message.workflow === 'permissions') return message.user === 'Ana'
          ? { ok: false, reason: 'USER_AMBIGUOUS', choices: [{ id: '005000000000001AAA', label: 'ana@example.test' }] }
          : { ...common, subject: 'Ana', active: true, action: 'Edit', object: 'Opportunity', field: 'Discount__c',
            decision: { object: 'granted', field: 'unknown', record: 'notApplicable' }, objectRows: [],
            fieldRows: [{ name: 'Sales group', kind: 'PermissionSetGroup', verified: false, PermissionsEdit: true }],
            limitations: ['permissionSetGroup'] };
        if (message.workflow === 'compare') return { ...common, jobId: validationId, components: [{ name: 'Opportunity.Rule', type: 'ValidationRule' }] };
        if (message.workflow === 'test' && message.operation === 'checkDraftName') return common;
        if (message.workflow === 'test') return { ...common, component: { name: 'OpportunityService', type: 'ApexClass', id: '01p000000000001AAA' },
          body: 'public class OpportunityService {}', dependencies: { outgoing: [] }, relatedSources: [], coverage: { tests: [] } };
        if (message.operation === 'validation') return { ...common, status: 'queued', orgId: message.targetOrgId, jobKind: 'deployment', jobId: validationId };
        if (message.operation === 'status') return { ...common, status: 'failed', salesforceStatus: 'Failed', orgId: message.orgId, jobId: validationId,
          componentFailures: [{ fullName: 'Opportunity.Rule', problem: 'Missing field' }], testFailures: [] };
        return { ...common, checks: [{ line: 'ValidationRule:Opportunity.Rule' }], dependencies: [], tests: ['OpportunityServiceTest'] };
      }
      return send(message, ...rest);
    };
    await (await import('../shared/logi/logiGate.js')).isLogiAvailable({ force: true });
  }, { sourceOrg, targetOrg, validationId });
  return page;
}

async function openChat(page) {
  await page.evaluate(async () => {
    const { getActiveLogiSurface } = await import('./ui/logiSurfaceEntrypoints.js');
    const { getLogiSurface } = await import('../shared/logi/logiSurfaces.js');
    const { buildLogiChatContext } = await import('./ui/logiSurfaceRuntime.js');
    const { openLogiAdvisor } = await import('./lib/logi/logiAdvisorModal.js');
    await openLogiAdvisor(buildLogiChatContext(getActiveLogiSurface() || getLogiSurface('logi.comparator'), '', {}));
  });
  return page.locator('.logi-advisor-modal:not([hidden])');
}

async function ask(modal, text, flow) {
  await modal.locator('#logiAdvisorInput').fill(text);
  await modal.locator('#logiAdvisorSend').click();
  const panel = modal.locator(`[data-workflow=${flow}]`);
  await expect(panel).toBeVisible();
  return panel;
}

const gather = async (panel) => {
  const submit = panel.locator('[type=submit]');
  await expect(submit).toBeVisible();
  await submit.click();
  await expect(panel.locator('.logi-workflow-send-preview')).toBeVisible();
  await panel.locator('[data-logi-send-evidence]').click();
};
const send = async (modal, value) => {
  await modal.locator('#logiAdvisorInput').fill(value);
  await modal.locator('#logiAdvisorSend').click();
};

async function openWorkflow(modal, id) {
  const suggestions = modal.locator('#logiAdvisorSuggestions');
  if (await suggestions.getAttribute('aria-expanded') !== 'true') await suggestions.click();
  await modal.getByRole('tab', { name: 'Workflows' }).click();
  await modal.locator(`[data-logi-workflow=${id}]`).click();
  const flow = modal.locator(`[data-workflow=${id}]`);
  await expect(flow).toBeVisible();
  return flow;
}

async function selectOrg(flow, field, orgId) {
  const trigger = flow.locator(`[name=${field}]`).locator('..').locator('.org-cd-trigger');
  await trigger.click();
  await flow.getByRole('option').and(flow.locator(`.org-cd-row[data-value=${orgId}]`)).click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
}

test('queues new messages while a workflow is processing an answer', async ({ extensionContext, extensionId }) => {
  const page = await setup({ extensionContext, extensionId });
  const modal = await openChat(page);
  await openWorkflow(modal, 'permissions');
  await send(modal, 'An');
  await expect.poll(() => page.evaluate(() => Boolean(window.releaseStaleLookup))).toBe(true);
  await expect(modal.locator('#logiAdvisorStop')).toBeVisible();
  await modal.locator('#logiAdvisorInput').fill('A separate follow-up');
  await expect(modal.locator('#logiAdvisorSend')).toBeVisible();
  await expect(modal.locator('#logiAdvisorStop')).toBeHidden();
  await modal.locator('#logiAdvisorSend').click();
  await expect(modal.locator('#logiAdvisorQueue')).toContainText('A separate follow-up');
  expect(await page.evaluate(() => window.guidedTurns.length)).toBe(0);
  await page.evaluate(() => window.releaseStaleLookup());
  await expect(modal.locator('#logiAdvisorQueue')).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.guidedTurns.length)).toBe(1);
});

test('a selected workflow or quick action replaces the active workflow', async ({ extensionContext, extensionId }) => {
  const page = await setup({ extensionContext, extensionId });
  const modal = await openChat(page);
  await openWorkflow(modal, 'permissions');
  await send(modal, 'An');
  await expect.poll(() => page.evaluate(() => Boolean(window.releaseStaleLookup))).toBe(true);
  await openWorkflow(modal, 'compare');
  await expect(modal.locator('[data-workflow=permissions]')).toHaveCount(0);
  await page.evaluate(() => window.releaseStaleLookup());
  await expect(modal.locator('[data-workflow=compare]')).toBeVisible();
  await modal.locator('#logiAdvisorSuggestions').click();
  await modal.getByRole('tab', { name: /Quick actions|Acciones rápidas/ }).click();
  await modal.locator('[data-surface-action=access_delta]').click();
  await expect(modal.locator('[data-workflow=compare]')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.guidedTurns.length)).toBe(1);
});

test('selecting a workflow cancels an active Logi response', async ({ extensionContext, extensionId }) => {
  const page = await setup({ extensionContext, extensionId });
  await page.evaluate(() => {
    const send = chrome.runtime.sendMessage;
    window.cancelledRequests = [];
    chrome.runtime.sendMessage = async (message, ...rest) => {
      if (message.type === 'aiAdvisor:chat') return new Promise((resolve) => { window.finishOldChat = resolve; });
      if (message.type === 'aiAdvisor:cancel') {
        window.cancelledRequests.push(message.requestId);
        window.finishOldChat?.({ ok: false, reason: 'CANCELLED' });
        return { ok: true };
      }
      return send(message, ...rest);
    };
  });
  const modal = await openChat(page);
  await send(modal, 'Explain this');
  await expect.poll(() => page.evaluate(() => Boolean(window.finishOldChat))).toBe(true);
  await openWorkflow(modal, 'compare');
  await expect.poll(() => page.evaluate(() => window.cancelledRequests.length)).toBe(1);
  await expect(modal.locator('[data-workflow=compare]')).toBeVisible();
});

test('workflows use the quick action tabs, live org suggestions and conversational answers', async ({ extensionContext, extensionId }, testInfo) => {
  const page = await setup({ extensionContext, extensionId });
  const modal = await openChat(page);
  await expect(page.locator('[data-logi-workflow-surface], .logi-workflow-panel-menu')).toHaveCount(0);
  const button = modal.getByRole('button', { name: /Acciones rápidas y workflows|Quick actions and workflows/ });
  if (await button.getAttribute('aria-expanded') !== 'true') await button.click();
  const quick = modal.getByRole('tab', { name: /^(Quick actions|Acciones rápidas)$/ });
  const workflows = modal.getByRole('tab', { name: 'Workflows' });
  await expect(quick).toHaveAttribute('aria-selected', 'true');
  await quick.focus();
  await quick.press('ArrowRight');
  await expect(workflows).toBeFocused();
  await expect(modal.locator('.logi-workflow-card')).toHaveCount(6);
  expect(await modal.locator('.logi-workflow-card .logi-advisor-context-card-icon').evaluateAll((icons) =>
    new Set(icons.map((icon) => `${getComputedStyle(icon).color}:${icon.innerHTML}`)).size)).toBe(1);
  await page.evaluate(() => { document.documentElement.dataset.uiTheme = 'light'; });
  const dialog = modal.locator('.logi-advisor-dialog');
  await dialog.screenshot({ path: testInfo.outputPath('workflow-cards-light.png'), animations: 'disabled' });
  await page.setViewportSize({ width: 360, height: 900 });
  await page.evaluate(() => { document.documentElement.dataset.uiTheme = 'dark'; });
  const narrowCards = modal.locator('#logiWorkflowCards');
  expect(await narrowCards.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(1);
  await dialog.screenshot({ path: testInfo.outputPath('workflow-cards-dark-narrow.png'), animations: 'disabled' });
  const lastCard = narrowCards.locator('.logi-workflow-card').last();
  await lastCard.scrollIntoViewIfNeeded();
  await expect(lastCard).toBeInViewport({ ratio: 0.9 });
  await page.setViewportSize({ width: 1280, height: 900 });
  await modal.locator('[data-logi-workflow=permissions]').click();
  await expect(modal.locator('#logiAdvisorQuickSection')).toBeHidden();
  const permissions = modal.locator('[data-workflow=permissions]');
  const start = modal.locator('.logi-guided-chat-step[data-guided-role=user] .logi-advisor-contextual-turn').last();
  await expect(start.locator('.logi-advisor-contextual-prefix')).toHaveText('Workflow');
  await expect(start.locator('strong')).not.toBeEmpty();
  await expect(modal.locator('#logiAdvisorInput')).toHaveAttribute('placeholder', /Reply to Logi|Responde a Logi/);
  const orgTrigger = permissions.locator('.org-cd-trigger');
  await expect(orgTrigger).toContainText('Guided sandbox');
  await expect(permissions.locator('[name=orgId]')).toBeHidden();
  await page.setViewportSize({ width: 360, height: 900 });
  await orgTrigger.press('ArrowDown');
  await expect(permissions.getByRole('listbox', { name: /Organization|Organización/ })).toBeVisible();
  await dialog.screenshot({ path: testInfo.outputPath('workflow-org-picker-dark-narrow.png'), animations: 'disabled' });
  await orgTrigger.press('Escape');
  await expect(orgTrigger).toHaveAttribute('aria-expanded', 'false');
  await page.setViewportSize({ width: 1280, height: 900 });
  await permissions.locator('[name=user]').fill('An');
  await expect.poll(() => page.evaluate(() => Boolean(window.releaseStaleLookup))).toBe(true);
  await selectOrg(permissions, 'orgId', targetOrg);
  await expect(orgTrigger).toContainText('Guided production');
  await expect(page.locator('#leftOrg')).toHaveValue(sourceOrg);
  await page.evaluate(() => window.releaseStaleLookup());
  await expect(permissions.getByText('Stale sandbox user')).toHaveCount(0);
  await send(modal, 'Ana');
  await expect(permissions.getByRole('option', { name: 'Ana · ana@example.test' })).toBeVisible();
  const userSearch = permissions.getByRole('combobox');
  await expect(userSearch).toHaveClass(/sfoc-query-input/);
  await userSearch.focus();
  await userSearch.press('Escape');
  await expect(modal).toBeVisible();
  await expect(userSearch).toHaveAttribute('aria-expanded', 'false');
  await userSearch.press('ArrowDown');
  await expect(userSearch).toHaveAttribute('aria-activedescendant', /logi-workflow-picklist/);
  await userSearch.press('Enter');
  await send(modal, 'En el objeto Opportunity quiero comprobar la edición de Discount');
  await expect(permissions.locator('.logi-workflow-review')).toContainText('Discount__c');
  await expect(permissions.locator('.logi-workflow-optional')).not.toHaveAttribute('open', '');
  const steps = modal.locator('#logiAdvisorMessageList .logi-guided-chat-step');
  await expect(steps.filter({ hasText: 'En el objeto Opportunity' })).toHaveCount(1);
  await expect(steps.filter({ hasText: /Whose access|De qué usuario/ }).last()).toBeVisible();
  await dialog.screenshot({ path: testInfo.outputPath('workflow-review-dark.png'), animations: 'disabled' });
  await permissions.locator('[type=submit]').click();
  const preview = permissions.locator('.logi-workflow-send-preview');
  await expect(preview).toBeVisible();
  await preview.locator('summary').click();
  await expect(preview).toContainText('Guided production');
  expect(await page.evaluate(() => window.guidedTurns.length)).toBe(0);
  await permissions.locator('[data-logi-send-evidence]').click();
  await expect(permissions.locator('[data-workflow-evidence], .logi-workflow-consent')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.guidedTurns.length)).toBe(1);
  expect(await page.evaluate(() => window.workflowInputs.length)).toBe(1);
  await expect(permissions).toBeHidden();
  const citation = modal.locator('.logi-workflow-citation');
  await expect(citation).toHaveText('[E1]');
  await citation.click();
  await expect(modal.locator('[data-workflow-evidence=E1]')).toHaveAttribute('open', '');
  expect(JSON.stringify(await page.evaluate(() => window.guidedTurns[0]))).not.toContain('005000000000001AAA');

  const impact = await ask(modal, '¿Qué podría romper si cambio el campo Opportunity.Discount__c?', 'impact');
  await gather(impact);
  await expect(impact.locator('[data-workflow-evidence]')).toHaveCount(0);
  await expect(impact).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.guidedTurns.length)).toBe(2);

  const investigation = await ask(modal, 'Investiga por qué falla la creación de oportunidades', 'investigate');
  await gather(investigation);
  await expect(investigation.locator('[data-workflow-evidence]')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.guidedTurns.length)).toBe(3);

  const toStop = await openWorkflow(modal, 'permissions');
  await page.evaluate(() => { window.releaseStaleLookup = null; });
  await toStop.locator('[name=user]').fill('An');
  await expect.poll(() => page.evaluate(() => Boolean(window.releaseStaleLookup))).toBe(true);
  await modal.getByRole('button', { name: /Stop workflow|Detener workflow/ }).click();
  await expect(toStop).toHaveCount(0);
  await expect(modal.locator('#logiAdvisorInput')).not.toHaveAttribute('placeholder', /Reply to Logi|Responde a Logi/);
  await page.evaluate(() => window.releaseStaleLookup());
  await expect(steps.last()).toContainText(/Workflow stopped|Workflow detenido/);
  await send(modal, 'Hola Logi');
  await expect.poll(() => page.evaluate(() => window.guidedTurns.at(-1)?.inputKind)).toBe('free_text');
});

test('starts a new org comparison from chat and confirms a check-only validation', async ({ extensionContext, extensionId }) => {
  const page = await setup({ extensionContext, extensionId }, 'Comparator');
  const modal = await openChat(page);
  const comparison = await openWorkflow(modal, 'compare');
  if (!await comparison.locator('[name=targetOrgId]').inputValue()) await selectOrg(comparison, 'targetOrgId', targetOrg);
  await expect(comparison.locator('.logi-workflow-environments .org-cd-trigger')).toHaveCount(2);
  await comparison.getByRole('option', { name: 'Validation Rule', exact: true }).click();
  expect(await page.evaluate(() => window.workflowRequests.some(({ operation }) => operation === 'compare'))).toBe(false);
  await gather(comparison);
  await expect(comparison.locator('[data-workflow-evidence]')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.guidedTurns.length)).toBe(1);
  expect(await page.evaluate(() => window.workflowRequests.find(({ operation }) => operation === 'compare')))
    .toMatchObject({ orgId: sourceOrg, targetOrgId: targetOrg, metadataType: 'ValidationRule' });
  expect(await page.evaluate(() => window.workflowRequests.find(({ operation }) => operation === 'compareBatch')?.memberNames))
    .toEqual(['Opportunity.Shared']);
  const deployment = await openWorkflow(modal, 'package');
  if (!await deployment.locator('[name=targetOrgId]').inputValue()) await selectOrg(deployment, 'targetOrgId', targetOrg);
  await deployment.getByRole('option', { name: 'Validation Rule', exact: true }).click();
  await deployment.getByRole('combobox').fill('Opportunity');
  await deployment.getByRole('option', { name: 'Opportunity.Rule', exact: true }).click();
  await expect(deployment.locator('[name=members]')).toHaveValue('ValidationRule:Opportunity.Rule');
  await deployment.getByRole('button', { name: /^(Continuar|Continue)$/ }).click();
  await gather(deployment);
  const packageReview = modal.locator('.logi-workflow-package-review');
  await expect(packageReview).toContainText('<members>Opportunity.Rule</members>');
  await expect.poll(() => page.evaluate(() => window.guidedTurns.length)).toBe(2);
  await packageReview.getByRole('button', { name: /Validar paquete|Validate package/ }).click();
  await expect(modal.locator('.logi-advisor-approval-approve')).toBeVisible();
  expect(await page.evaluate(() => window.workflowRequests.filter(({ operation }) => operation === 'validation').length)).toBe(0);
  await modal.locator('.logi-advisor-approval-approve').click();
  await expect(deployment.locator('[role=status]')).toContainText(validationId);
  await deployment.getByRole('button', { name: /Consultar validación|Check validation/ }).first().click();
  await deployment.locator('[data-logi-send-evidence]').click();
  await expect.poll(() => page.evaluate(() => window.guidedTurns.length)).toBe(3);
  expect(await page.evaluate(() => window.workflowRequests.filter(({ operation }) => operation === 'validation').length)).toBe(1);
});

test('opens generated Apex in a new local editor tab and preserves the original tab', async ({ extensionContext, extensionId }) => {
  const page = await setup({ extensionContext, extensionId }, 'QuickEdit');
  await page.evaluate(async (orgId) => {
    const { restoreQuickEditDraft } = await import('./ui/quickEditPanel.js');
    const content = 'public class OpportunityService {}';
    await restoreQuickEditDraft({ type: 'ApexClass', name: 'OpportunityService', fileName: 'OpportunityService.cls',
      content, originalContent: content, sourceOrgId: orgId });
  }, sourceOrg);
  const modal = await openChat(page);
  const flow = await ask(modal, 'Genera una prueba Apex para la clase OpportunityService', 'test');
  await gather(flow);
  await expect(flow).toBeHidden();
  await modal.getByRole('button', { name: /Abrir borrador en el editor Apex|Open draft in Apex editor/ }).click();
  await expect.poll(() => page.evaluate(async () => (await import('./ui/quickEditPanel.js')).getQuickEditLogiState()?.name))
    .toBe('OpportunityServiceDraftTest');
  await expect(page.getByRole('tab', { name: /^OpportunityService · Guided sandbox/ })).toHaveCount(1);
  expect(await page.evaluate(() => window.workflowRequests.some(({ operation }) => operation === 'validation'))).toBe(false);
});
