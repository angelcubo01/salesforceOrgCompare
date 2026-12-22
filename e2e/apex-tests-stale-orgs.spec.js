import { expect, setLocalStorage, test, waitForCodeBoot } from './extension.fixture.js';

test.describe.configure({ mode: 'serial' });

const LIVE = { id: 'org-live', label: 'LIVE', displayName: 'LIVE', instanceUrl: 'https://live.my.salesforce.com', apiVersion: '63.0', isSandbox: true };
const GONE = { id: 'org-gone', label: 'GONE', displayName: 'GONE', instanceUrl: 'https://gone.my.salesforce.com', apiVersion: '63.0', isSandbox: true };
const run = (orgId, jobId, extra = {}) => ({ orgId, jobId, startedAt: Date.now() - 60_000, envLabel: orgId.toUpperCase(), runBody: null, ...extra });

test.beforeEach(async ({ extensionWorker }) => {
  await setLocalStorage(extensionWorker, {
    sfocUiMode: 'v2',
    soc_language: 'en',
    soc_extension_config: { uiTheme: 'dark', monacoTheme: 'sfoc-editor-dark' },
    sfocFeatureControlsCache: { version: 1, rootVersionTarget: null, global: null, modes: {}, tools: {}, metadataTypes: {}, actions: {} },
    sfocOnboardingSeen: { tools: { ApexTests: true }, helpOpened: true, telemetryNoticeDismissed: true, firstInstallWelcomeDismissed: true }
  });
  await extensionWorker.evaluate(async ({ live, gone }) => chrome.storage.sync.set({
    savedOrgs: { [live.id]: live, [gone.id]: gone }, savedOrgOrder: [live.id, gone.id]
  }), { live: LIVE, gone: GONE });
});

// The pages of one test keep polling after it ends, with that test's mocked answers. They share the extension's storage, so a page left
// open by a previous test (say, one that answers NO_SID) would purge the runs of the next one. Close every page between tests.
test.afterEach(async ({ extensionContext }) => {
  const pages = extensionContext.pages().filter((page) => page.url() !== 'about:blank');
  await Promise.all(pages.map((page) => page.close({ runBeforeUnload: false }).catch(() => {})));
});

/**
 * Opens the Apex tests tool with the given stored runs. `pollOf(orgId)` decides how each org answers the poll, the way the background
 * would: a normal answer, NO_SID (no session cookie) or a plain network failure.
 */
async function openHub(context, extensionId, extensionWorker, jobs, pollMode) {
  await extensionWorker.evaluate(async (stored) => chrome.storage.local.set({ apexTestRunJobs: stored }), jobs);
  const page = await context.newPage();
  await page.addInitScript((mode) => {
    window.__flashes = [];
    window.__sawToast = false;
    const watch = () => {
      const bad = [...document.querySelectorAll('#apexTestsRunsTbody td, #apexTestsRunsPollError, .toast')].filter((e) => e.getClientRects().length && /No session|Authenticate and retry/i.test(e.textContent));
      if (bad.length) window.__flashes.push(bad.map((e) => e.className + ':' + e.textContent.trim().slice(0, 40)).join(' | '));
      if (document.querySelector('.toast, #toastContainer .toast')) window.__sawToast = true;
    };
    document.addEventListener('DOMContentLoaded', () => new MutationObserver(watch).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true }));
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (message, callback) => {
      const reply = (value) => { if (typeof callback === 'function') { callback(value); return undefined; } return Promise.resolve(value); };
      if (message?.type === 'auth:getStatuses') return reply({ ok: true, statuses: { 'org-live': 'active', 'org-gone': mode['org-gone'] === 'NO_SID' ? 'expired' : 'active' } });
      if (message?.type === 'apexTests:pollRuns') {
        const how = mode[message.orgId] || 'ok';
        if (how === 'NO_SID') return reply({ ok: false, reason: 'NO_SID' });
        if (how === 'NETWORK') return reply({ ok: false, error: 'Failed to fetch' });
        return reply({ ok: true, runs: (message.jobIds || []).map((id) => ({ jobId: id, missing: true })) });
      }
      return original(message, callback);
    };
  }, pollMode);
  await page.goto(`chrome-extension://${extensionId}/code/code.html?nav=development&op=ApexTests&left=org-live`);
  await waitForCodeBoot(page);
  return page;
}

const storedRuns = (extensionWorker) => extensionWorker.evaluate(async () => (await chrome.storage.local.get('apexTestRunJobs')).apexTestRunJobs || []);

test('las ejecuciones de una org sin sesión se borran al abrir la herramienta, sin mensajes, y las de la org activa se conservan', async ({ extensionContext: context, extensionId, extensionWorker }) => {
  const page = await openHub(context, extensionId, extensionWorker, [
    run('org-gone', 'job-gone-1'), run('org-live', 'job-live-1'), run('org-gone', 'job-gone-2', { source: 'watched' })
  ], { 'org-gone': 'NO_SID' });

  await expect.poll(async () => (await storedRuns(extensionWorker)).map((job) => job.jobId)).toEqual(['job-live-1']);
  // transparent to the user: no "No session" line, no toast, nothing about the deleted runs
  await expect(page.locator('#apexTestsRunsPollError')).toBeHidden();
  await page.waitForTimeout(800);
  // never, not even for an instant, while it was loading: no "No session" row and no toast
  expect(await page.evaluate(() => window.__flashes)).toEqual([]);
  expect(await page.evaluate(() => window.__sawToast)).toBe(false);
  // the live run is still there; the others are gone from the table
  await expect(page.locator('#apexTestsRunsTbody tr[data-org-id="org-live"]')).toHaveCount(1);
  await expect(page.locator('#apexTestsRunsTbody tr[data-org-id="org-gone"]')).toHaveCount(0);
});

test('si todas las orgs están sin sesión se vacía el historial y se ve el estado vacío, no filas con error ni avisos', async ({ extensionContext: context, extensionId, extensionWorker }) => {
  const page = await openHub(context, extensionId, extensionWorker, [run('org-gone', 'job-1'), run('org-gone', 'job-2')], { 'org-gone': 'NO_SID', 'org-live': 'NO_SID' });
  await expect.poll(async () => (await storedRuns(extensionWorker)).length).toBe(0);
  await expect(page.locator('#apexTestsRunsEmpty')).toBeVisible();
  await expect(page.locator('#apexTestsRunsTbody tr')).toHaveCount(0);
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.__flashes)).toEqual([]);
  expect(await page.evaluate(() => window.__sawToast)).toBe(false);
  // the live queue has nothing to show without a session, so the panel is hidden instead of showing a red line per org
  await expect(page.locator('#apexTestsOtherRunsDetails')).toBeHidden();
  await expect(page.locator('.apex-tests-other-runs-error:visible')).toHaveCount(0);
});

test('un fallo de red NO borra nada: el historial es el único registro y la org puede estar bien un segundo después', async ({ extensionContext: context, extensionId, extensionWorker }) => {
  const jobs = [run('org-gone', 'job-gone-1'), run('org-live', 'job-live-1')];
  await openHub(context, extensionId, extensionWorker, jobs, { 'org-gone': 'NETWORK', 'org-live': 'NETWORK' });
  await new Promise((resolve) => setTimeout(resolve, 2500));
  expect((await storedRuns(extensionWorker)).map((job) => job.jobId).sort()).toEqual(['job-gone-1', 'job-live-1']);
});

test('con todas las orgs en buen estado no se toca nada', async ({ extensionContext: context, extensionId, extensionWorker }) => {
  await openHub(context, extensionId, extensionWorker, [run('org-gone', 'job-a'), run('org-live', 'job-b')], {});
  await new Promise((resolve) => setTimeout(resolve, 2000));
  expect((await storedRuns(extensionWorker)).map((job) => job.jobId).sort()).toEqual(['job-a', 'job-b']);
});

test('con la org activa autenticada el desplegable de la cola sigue visible', async ({ extensionContext: context, extensionId, extensionWorker }) => {
  const page = await openHub(context, extensionId, extensionWorker, [run('org-gone', 'job-gone-1'), run('org-live', 'job-live-1')], { 'org-gone': 'NO_SID' });
  // the disconnected org's runs go, the connected one stays, and the panel for the live queue is still there
  await expect.poll(async () => (await storedRuns(extensionWorker)).map((job) => job.jobId)).toEqual(['job-live-1']);
  // the queue panel is filled in after the table, from its own request: wait for the table to be drawn so a slow machine cannot make
  // this check run before the panel was ever shown
  await expect(page.locator('#apexTestsRunsTbody tr[data-org-id="org-live"]')).toHaveCount(1);
  await expect(page.locator('#apexTestsOtherRunsDetails')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#apexTestsOtherRunsDetails')).toBeVisible();
});
