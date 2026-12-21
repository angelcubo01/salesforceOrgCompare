import { expect, openExtensionPage, setLocalStorage, test, waitForCodeBoot } from './extension.fixture.js';

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ extensionWorker }) => {
  await setLocalStorage(extensionWorker, {
    sfocUiMode: 'v2',
    soc_language: 'es',
    sfocAppNavPrefs: { lastMode: 'home', lastToolByMode: {} },
    sfocToolRecents: { recents: [], pins: ['QueryExplorer'] },
    sfocWorkbenchPrefs: { panelExpanded: true, panelPinned: false, lastTabByWorkspace: {} },
    sfocOnboardingSeen: { tools: {}, helpOpened: true, telemetryNoticeDismissed: true, firstInstallWelcomeDismissed: true }
  });
});

test.afterEach(async ({ extensionContext }) => {
  const pages = extensionContext.pages().filter((page) => page.url() !== 'about:blank');
  await Promise.all(pages.map((page) => page.close({ runBeforeUnload: false }).catch(() => {})));
});

async function openPalette(context, extensionId) {
  const page = await openExtensionPage(context, extensionId, 'code/code.html');
  await waitForCodeBoot(page);
  await page.keyboard.press('Control+K');
  await expect(page.locator('#quickOpenOverlay')).toHaveAttribute('aria-hidden', 'false');
  await expect(page.locator('#quickOpenInput')).toBeFocused();
  return page;
}

test('la paleta agrupa los resultados con encabezados y cada fila lleva icono y nombre alineados', async ({ extensionContext: context, extensionId }) => {
  const page = await openPalette(context, extensionId);
  const results = page.locator('#quickOpenResults');
  await expect(results.locator('.quick-open-group-heading').first()).toBeVisible();
  await expect(results).toContainText('Favoritas');

  const items = results.locator('.quick-open-item');
  expect(await items.count()).toBeGreaterThan(3);
  // every row has an icon, and icons and names start at the same x, whatever the kind of result
  const geometry = await items.evaluateAll((rows) => rows.map((row) => ({
    icon: Math.round(row.querySelector('.quick-open-row-icon')?.getBoundingClientRect().left ?? -1),
    name: Math.round(row.querySelector('.quick-open-row-name')?.getBoundingClientRect().left ?? -1)
  })));
  expect(geometry.every((row) => row.icon > 0 && row.name > row.icon)).toBe(true);
  expect(new Set(geometry.map((row) => row.icon)).size).toBe(1);
  expect(new Set(geometry.map((row) => row.name)).size).toBe(1);
  // the group is a heading, not a "Group ›" prefix repeated in each row
  await expect(results.locator('.quick-open-crumb-group')).toHaveCount(0);
});

test('los encabezados no son opciones: el teclado solo recorre filas y aria-activedescendant apunta a una fila', async ({ extensionContext: context, extensionId }) => {
  const page = await openPalette(context, extensionId);
  const input = page.locator('#quickOpenInput');
  const optionCount = await page.locator('#quickOpenResults [role="option"]').count();
  expect(optionCount).toBe(await page.locator('#quickOpenResults .quick-open-item').count());
  await expect(page.locator('#quickOpenResults .quick-open-group-heading[role="option"]')).toHaveCount(0);

  await input.press('ArrowDown');
  await expect(input).toHaveAttribute('aria-activedescendant', /quickOpenResult-1$/);
  // The shared keyboard layer marks the row with .sfoc-keyboard-active (quickOpen.js uses .is-active); what matters to the user is
  // that exactly one row LOOKS selected, so compare the painted background of the active row with an inactive one.
  const painted = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#quickOpenResults .quick-open-item')];
    const active = rows.filter((row) => row.classList.contains('is-active') || row.classList.contains('sfoc-keyboard-active'));
    const idle = rows.find((row) => !active.includes(row));
    const bg = (row) => getComputedStyle(row).backgroundColor;
    return { activeCount: active.length, activeBg: bg(active[0]), idleBg: bg(idle), bar: getComputedStyle(active[0], '::before').content };
  });
  expect(painted.activeCount).toBe(1);
  expect(painted.activeBg).not.toBe(painted.idleBg);
  expect(painted.bar).not.toBe('none');
  await input.press('End');
  await expect(input).toHaveAttribute('aria-activedescendant', new RegExp(`quickOpenResult-${optionCount}$`));
  await input.press('Home');
  await expect(input).toHaveAttribute('aria-activedescendant', /quickOpenResult-1$/);
  await input.press('Escape');
  await expect(page.locator('#quickOpenOverlay')).toHaveAttribute('aria-hidden', 'true');
});

test('Enter abre la fila activa y cierra la paleta', async ({ extensionContext: context, extensionId }) => {
  const page = await openPalette(context, extensionId);
  await page.locator('#quickOpenInput').fill('Query');
  await expect(page.locator('#quickOpenResults .quick-open-item').first()).toBeVisible();
  await page.locator('#quickOpenInput').press('Enter');
  await expect(page.locator('#quickOpenOverlay')).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('body')).toHaveAttribute('data-workbench-workspace', /query|explorer|data/i);
});

test('una búsqueda sin coincidencias muestra el estado vacío y no deja filas', async ({ extensionContext: context, extensionId }) => {
  const page = await openPalette(context, extensionId);
  await page.locator('#quickOpenInput').fill('zzzzqqqq-no-existe');
  await expect(page.locator('#quickOpenResults .quick-open-empty, #quickOpenResults .quick-open-status')).toBeVisible();
  await expect(page.locator('#quickOpenResults .quick-open-item')).toHaveCount(0);
  await expect(page.locator('#quickOpenResults .quick-open-group-heading')).toHaveCount(0);
});
