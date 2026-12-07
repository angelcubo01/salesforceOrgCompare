import AxeBuilder from '@axe-core/playwright';
import { expect, setLocalStorage, test } from './extension.fixture.js';

/**
 * Visor de logs Apex: todas las pestañas, en tema claro y oscuro y en anchos de móvil a pantalla
 * ancha. Comprueba que nada desborda la página, que ningún contenido queda cortado dentro de un
 * panel sin scroll propio y que axe (WCAG A/AA, incluye contraste real) no encuentra violaciones.
 */

const SAMPLE_LOG = `65.0 APEX_CODE,FINEST;APEX_PROFILING,INFO;CALLOUT,INFO;DATA_ACCESS,INFO;DB,INFO;SYSTEM,DEBUG;VALIDATION,INFO;WORKFLOW,INFO
10:26:03.0 (14406125)|USER_INFO|[EXTERNAL]|005xx|Test User|GMT+01:00
10:26:03.0 (14450000)|EXECUTION_STARTED
10:26:03.0 (15000000)|CODE_UNIT_STARTED|[EXTERNAL]|01pxx|ContactCenterTest.shouldCompareRouting
10:26:03.0 (16000000)|METHOD_ENTRY|[5]|01pxx|ContactCenterService.compareRouting()
10:26:03.0 (17000000)|USER_DEBUG|[7]|DEBUG|Comparando configuración de Contact Center
10:26:03.0 (18000000)|SOQL_EXECUTE_BEGIN|[10]|Aggregations:0|SELECT Id, Name FROM Account LIMIT 10
10:26:03.0 (25000000)|SOQL_EXECUTE_END|[10]|Rows:10
10:26:03.0 (26000000)|DML_BEGIN|[12]|Op:Update|Account|Rows:1
10:26:03.0 (30000000)|DML_END|[12]
10:26:03.0 (31000000)|CALLOUT_REQUEST|[15]|System.HttpRequest[Endpoint=callout:GenesysCloud/events, Method=POST]
10:26:03.0 (35000000)|CALLOUT_RESPONSE|[15]|System.HttpResponse[Status=OK, StatusCode=200]
10:26:03.0 (35500000)|VALIDATION_RULE|03dxx|AV_RuleOk
10:26:03.0 (35600000)|VALIDATION_PASS
10:26:03.0 (36000000)|EXCEPTION_THROWN|[18]|System.AssertException: Routing mismatch
10:26:03.0 (37000000)|FATAL_ERROR|System.AssertException: Routing mismatch
Class.ContactCenterTest.shouldCompareRouting: line 18, column 1
10:26:03.0 (40000000)|CODE_UNIT_FINISHED|ContactCenterTest.shouldCompareRouting
10:26:03.0 (41000000)|EXECUTION_FINISHED`;

const TABS = ['summary', 'errors', 'timeline', 'analysis', 'text', 'database', 'network', 'platform'];
const WIDTHS = [1920, 1280, 768, 390];

async function openViewer(context, extensionId, worker, theme) {
  await setLocalStorage(worker, {
    soc_language: 'es',
    sfocOnboardingSeen: { tools: { Comparator: true }, helpOpened: true, telemetryNoticeDismissed: true, firstInstallWelcomeDismissed: true }
  });
  await worker.evaluate(async (nextTheme) => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const stored = await chrome.storage.local.get('soc_extension_config');
      await chrome.storage.local.set({
        soc_extension_config: { ...(stored.soc_extension_config || {}), uiTheme: nextTheme, theme: nextTheme }
      });
      await new Promise((resolve) => setTimeout(resolve, 75));
    }
  }, theme);
  const key = `sfoc_e2e_resp_${theme}_${Date.now()}`;
  await setLocalStorage(worker, { [key]: { title: 'ContactCenterTest.shouldCompareRouting', content: SAMPLE_LOG, defaultTab: 'summary' } });
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/code/apex-log-viewer.html?k=${encodeURIComponent(key)}`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#apexLogSummaryMount .apex-log-summary-hero')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#apexLogViewerLoading')).toBeHidden();
  return page;
}

/** Elementos visibles cuyo borde derecho sobrepasa el del panel sin un ancestro con scroll propio. */
async function clippedElements(page, tab) {
  return page.evaluate((id) => {
    const panel = document.querySelector(`#apexLogPanel-${id}`);
    const limit = panel.getBoundingClientRect().right + 2;
    const out = [];
    for (const el of panel.querySelectorAll('*')) {
      if (!(el.offsetWidth || el.offsetHeight) || el.closest('.monaco-editor')) continue;
      if (el.getBoundingClientRect().right <= limit) continue;
      let parent = el.parentElement;
      let scrolls = false;
      while (parent && parent !== panel) {
        if (['auto', 'scroll', 'hidden'].includes(getComputedStyle(parent).overflowX)) { scrolls = true; break; }
        parent = parent.parentElement;
      }
      if (!scrolls) out.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`);
    }
    return [...new Set(out)].slice(0, 5);
  }, tab);
}

test.describe.configure({ mode: 'serial' });

// Una prueba por tema y ancho: duran poco y un fallo señala el caso exacto.
// Cada una recorre las 8 pestañas y pasa axe (WCAG A/AA, con contraste real) en cada una.
for (const theme of ['dark', 'light']) {
  for (const width of WIDTHS) {
    test(`visor de logs Apex: ${theme} · ${width}px`, async ({ extensionContext: context, extensionId, extensionWorker }) => {
      test.setTimeout(120_000);
      const page = await openViewer(context, extensionId, extensionWorker, theme);
      await page.setViewportSize({ width, height: 860 });
      const summaryWidth = await page.locator('.apex-log-summary-layout').evaluate((layout) => {
        const mount = layout.parentElement;
        const style = getComputedStyle(mount);
        return {
          actual: layout.getBoundingClientRect().width,
          available: mount.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
        };
      });
      expect(summaryWidth.actual).toBeGreaterThanOrEqual(summaryWidth.available - 1);

      for (const tab of TABS) {
        await page.locator(`.apex-log-tab[data-tab="${tab}"]`).click();
        await page.waitForTimeout(tab === 'text' || tab === 'analysis' ? 700 : 200);
        const where = `${theme} · ${width}px · ${tab}`;

        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `desborda la página: ${where}`).toBe(true);
        expect(await clippedElements(page, tab), `contenido cortado: ${where}`).toEqual([]);

        const result = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa'])
          .exclude('.monaco-editor')
          .analyze();
        const violations = result.violations.map(({ id, impact, nodes }) => ({ id, impact, targets: nodes.map((n) => n.target).slice(0, 3) }));
        expect(violations, `axe: ${where}`).toEqual([]);
      }
      await page.close();
    });
  }
}
