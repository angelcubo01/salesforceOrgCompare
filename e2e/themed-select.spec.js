import { expect, openExtensionPage, test } from './extension.fixture.js';

test.describe.configure({ mode: 'serial' });

test.afterEach(async ({ extensionContext }) => {
  const pages = extensionContext.pages().filter((page) => page.url() !== 'about:blank');
  await Promise.all(pages.map((page) => page.close({ runBeforeUnload: false }).catch(() => {})));
});

/** The settings page has plain <select> controls and no backend, so it exercises the themed list in isolation. */
async function openSettings(context, extensionId) {
  const page = await openExtensionPage(context, extensionId, 'popup/settings.html');
  await expect(page.locator('#settingsLang option')).not.toHaveCount(0);
  await page.evaluate(() => {
    window.__events = [];
    const select = document.getElementById('settingsLang');
    select.addEventListener('input', () => window.__events.push('input'));
    select.addEventListener('change', () => window.__events.push(`change:${select.value}`));
  });
  return page;
}

test('un select se abre con la lista de la app, no con la del navegador, y el select sigue siendo el único control', async ({ extensionContext: context, extensionId }) => {
  const page = await openSettings(context, extensionId);
  const select = page.locator('#settingsLang');
  const before = await select.boundingBox();
  await select.click();

  const popup = page.locator('.sfoc-select-popup');
  await expect(popup).toBeVisible();
  await expect(select).toHaveAttribute('aria-expanded', 'true');
  expect(await popup.locator('.sfoc-select-option').count()).toBe(await select.locator('option').count());
  await expect(popup.locator('.sfoc-select-option.is-selected')).toHaveCount(1);
  // the control did not move or change size, and no second control was added next to it
  expect(await select.boundingBox()).toEqual(before);
  await expect(page.locator('#settingsLang ~ .sfoc-select-trigger')).toHaveCount(0);
  // painted with the theme: the list has an opaque background of its own
  expect(await popup.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
});

test('elegir una opción escribe en el select y lanza input y change una sola vez', async ({ extensionContext: context, extensionId }) => {
  const page = await openSettings(context, extensionId);
  const select = page.locator('#settingsLang');
  const start = await select.inputValue();
  await select.click();
  const other = page.locator('.sfoc-select-option:not(.is-selected)').first();
  const label = (await other.innerText()).trim();
  await other.click();

  await expect(page.locator('.sfoc-select-popup')).toHaveCount(0);
  expect(await select.inputValue()).not.toBe(start);
  expect(await select.evaluate((el) => el.options[el.selectedIndex].textContent.trim())).toBe(label);
  const events = await page.evaluate(() => window.__events);
  expect(events.filter((event) => event === 'input')).toHaveLength(1);
  expect(events.filter((event) => event.startsWith('change:'))).toHaveLength(1);
});

test('teclado: flechas mueven el resaltado sin cambiar el valor, Enter confirma y Escape cancela', async ({ extensionContext: context, extensionId }) => {
  const page = await openSettings(context, extensionId);
  const select = page.locator('#settingsLang');
  await select.focus();
  const start = await select.inputValue();

  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.sfoc-select-popup')).toBeVisible();
  const first = await page.locator('.sfoc-select-option.is-active').innerText();
  await page.keyboard.press('ArrowDown');
  expect(await page.locator('.sfoc-select-option.is-active').innerText()).not.toBe(first);
  expect(await select.inputValue()).toBe(start); // highlight only, nothing committed yet
  await expect(select).toHaveAttribute('aria-activedescendant', /sfoc-select-opt-/);

  await page.keyboard.press('Escape');
  await expect(page.locator('.sfoc-select-popup')).toHaveCount(0);
  expect(await select.inputValue()).toBe(start);
  await expect(select).toBeFocused();
  expect(await page.evaluate(() => window.__events)).toEqual([]);

  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('.sfoc-select-popup')).toHaveCount(0);
  expect(await select.inputValue()).not.toBe(start);
  await expect(select).toBeFocused();
});

test('un segundo clic sobre el select y un clic fuera cierran la lista sin cambiar nada', async ({ extensionContext: context, extensionId }) => {
  const page = await openSettings(context, extensionId);
  const select = page.locator('#settingsLang');
  const start = await select.inputValue();
  await select.click();
  await expect(page.locator('.sfoc-select-popup')).toBeVisible();
  await select.click();
  await expect(page.locator('.sfoc-select-popup')).toHaveCount(0);
  await select.click();
  await page.mouse.click(8, 8);
  await expect(page.locator('.sfoc-select-popup')).toHaveCount(0);
  expect(await select.inputValue()).toBe(start);
  expect(await page.evaluate(() => window.__events)).toEqual([]);
});

test('las opciones añadidas después se ven, showPicker abre la misma lista y un select deshabilitado no se abre', async ({ extensionContext: context, extensionId }) => {
  const page = await openSettings(context, extensionId);
  const labels = await page.evaluate(() => {
    const select = document.getElementById('settingsLang');
    const option = document.createElement('option');
    option.value = 'zz-dynamic';
    option.textContent = 'Opción dinámica';
    select.appendChild(option);
    select.showPicker(); // callers that open a select from code must get the themed list too
    return [...document.querySelectorAll('.sfoc-select-option')].map((item) => item.textContent.trim());
  });
  expect(labels).toContain('Opción dinámica');
  await page.keyboard.press('Escape');
  await expect(page.locator('.sfoc-select-popup')).toHaveCount(0);

  await page.evaluate(() => { document.getElementById('settingsDateDisplayFormat').disabled = true; });
  await page.locator('#settingsDateDisplayFormat').click({ force: true });
  await expect(page.locator('.sfoc-select-popup')).toHaveCount(0);
});

test('en el tema claro la lista también sigue el tema', async ({ extensionContext: context, extensionId }) => {
  const page = await openSettings(context, extensionId);
  await page.evaluate(() => { document.documentElement.dataset.uiTheme = 'light'; });
  await page.locator('#settingsLang').click();
  const popup = page.locator('.sfoc-select-popup');
  await expect(popup).toBeVisible();
  // light list: a light background with dark text (the dark theme uses the opposite)
  const colours = await popup.evaluate((el) => ({
    bg: getComputedStyle(el).backgroundColor,
    text: getComputedStyle(el.querySelector('.sfoc-select-option')).color
  }));
  const lightness = (rgb) => rgb.match(/\d+/g).slice(0, 3).map(Number).reduce((sum, n) => sum + n, 0) / 3;
  expect(lightness(colours.bg)).toBeGreaterThan(200);
  expect(lightness(colours.text)).toBeLessThan(80);
});
