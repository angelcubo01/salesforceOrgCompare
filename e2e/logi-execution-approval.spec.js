import { expect, openExtensionPage, test } from './extension.fixture.js';

test('Logi shows and cancels org approvals inside its panel', async ({ extensionContext, extensionId }) => {
  const page = await openExtensionPage(extensionContext, extensionId, 'code/code.html');
  await page.evaluate(async () => {
    const { showLogiExecutionApproval } = await import('./lib/logi/logiExecutionApproval.js');
    const { escapeHtml } = await import('../shared/htmlEscape.js');
    const root = document.createElement('div');
    root.id = 'approval-test-root';
    const mount = document.createElement('div');
    root.appendChild(mount);
    document.body.appendChild(root);
    const labels = {
      'modal.confirmationWord': 'CONFIRM', 'modal.typeToConfirm': 'Type CONFIRM',
      'logi.framework.execution.confirmTitle': 'Confirm the Salesforce action',
      'logi.framework.execution.action': 'Action', 'modal.targetEnvironment': 'Target',
      'modal.riskProductionNote': 'Sensitive environment', 'modal.riskStandardNote': 'Review the target',
      'logi.framework.execution.reviewDetails': 'Review content', 'common.cancel': 'Cancel'
    };
    window.startApprovalTest = (sandbox, stillValid = true) => {
      window.approvalTestResult = null;
      void showLogiExecutionApproval({
        mount, root, t: (key) => labels[key] || key, escapeHtml,
        context: { id: 'org-a', label: 'Example org', environment: { label: sandbox ? 'Sandbox' : 'Production' }, org: { isSandbox: sandbox } },
        action: { risk: 'write', description: 'Run the selected script', confirmLabel: 'Execute', preview: '<script>not executable</script>' },
        risk: 'red', isStillValid: async () => stillValid
      }).then((result) => { window.approvalTestResult = result; });
    };
  });

  await page.evaluate(() => window.startApprovalTest(false));
  const card = page.locator('#approval-test-root .logi-advisor-execution-approval');
  const approve = card.getByRole('button', { name: 'Execute' });
  await expect(card).toContainText('Example org');
  await expect(card).toContainText('Production');
  await expect(approve).toBeDisabled();
  await card.getByRole('textbox').fill('CONFIRM');
  await expect(approve).toBeEnabled();
  await card.locator('summary').click();
  await expect(card.locator('pre')).toHaveText('<script>not executable</script>');
  await expect(card.locator('script')).toHaveCount(0);
  await approve.click();
  await expect.poll(() => page.evaluate(() => window.approvalTestResult)).toBe(true);

  await page.evaluate(() => window.startApprovalTest(true));
  await expect(card.getByRole('button', { name: 'Execute' })).toBeEnabled();
  await card.getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(() => page.evaluate(() => window.approvalTestResult)).toBe(false);

  await page.evaluate(() => window.startApprovalTest(true, false));
  await card.getByRole('button', { name: 'Execute' }).click();
  await expect.poll(() => page.evaluate(() => window.approvalTestResult)).toBe(false);

  await page.evaluate(() => window.startApprovalTest(true));
  await page.evaluate(() => document.getElementById('approval-test-root').dispatchEvent(new Event('sfoc-logi-approval-cancel')));
  await expect.poll(() => page.evaluate(() => window.approvalTestResult)).toBe(false);
  await expect(card).toHaveCount(0);
});
