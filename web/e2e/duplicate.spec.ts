import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { test } from './fixtures';
import { fillRegistration, letters, openArchive, uniqueEmail } from './helpers';

/*
 * Хакатон 04.12.2026: «Такое письмо уже в деле». Тот же файл второй раз: предупреждение, «Не добавлять»
 * (по умолчанию) ничего не сохраняет, «Всё равно добавить» добавляет. Письмо 02 (новый срок) добавляется
 * без предупреждения. JASNO_SHOTS=1: скриншоты 390 и 1440 px в docs/screenshots/duplicate.
 */
const dir = (name: string) => resolve(import.meta.dirname, '..', '..', 'fixtures', 'letters', name);

/** Загрузить письмо через сайт, подтвердить все факты и сохранить: страница проверки со списком дел. */
async function readLetter(page: Page, file: string) {
  // в кабинете с делами ссылка называется «Новое письмо» (в пустом — «Сфотографировать письмо»): ищем по адресу
  await page.locator('a[href="/app/scan"]:visible').first().click();
  await page.getByTestId('file-input').setInputFiles(dir(file));
  await page.getByRole('button', { name: 'Готово, читать письмо' }).click();
  await expect(page).toHaveURL(/\/check$/, { timeout: 30_000 });
  await expect(page.getByTestId('claim').first()).toBeVisible();
  for (const b of await page.getByRole('button', { name: 'Верно', exact: true }).all()) await b.click();
  await page.getByRole('button', { name: /Сохранить проверку/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Проверка сохранена' })).toBeVisible();
}

test('то же письмо второй раз: предупреждение, «Не добавлять» и «Всё равно добавить»; письмо 02 без предупреждения', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/register');
  await fillRegistration(page, { email: uniqueEmail('dup'), firstName: `Anna${letters()}`, lastName: 'Muster' });
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click();
  await expect(page).toHaveURL(/\/app$/, { timeout: 15_000 });
  await openArchive(page);

  // первое письмо в новое дело; согласие на анализ ИИ при первой загрузке
  await page.getByRole('link', { name: 'Сфотографировать письмо' }).click();
  await page.getByRole('checkbox', { name: /внешней модели ИИ/ }).check();
  await page.getByRole('button', { name: 'Дать согласие' }).click();
  await page.getByTestId('file-input').setInputFiles(dir('01_jobcenter_request.pdf'));
  await page.getByRole('button', { name: 'Готово, читать письмо' }).click();
  await expect(page).toHaveURL(/\/check$/, { timeout: 30_000 });
  await expect(page.getByTestId('claim').first()).toBeVisible();
  for (const b of await page.getByRole('button', { name: 'Верно', exact: true }).all()) await b.click();
  await page.getByRole('button', { name: /Сохранить проверку/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Проверка сохранена' })).toBeVisible();
  await page.getByRole('radio', { name: 'Новое дело' }).check();
  await page.getByRole('button', { name: 'В дело', exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);

  // тот же файл второй раз: выбираем дело, добавление даёт предупреждение
  await readLetter(page, '01_jobcenter_request.pdf');
  const checkUrl = page.url();
  await page.locator('input[name="case"]').first().check(); // первое дело в списке: то, куда лёг файл 01
  await page.getByRole('button', { name: 'В дело', exact: true }).click();
  const warning = page.getByRole('alertdialog', { name: 'Такое письмо уже в деле' });
  await expect(warning).toBeVisible({ timeout: 30_000 });
  await expect(warning.getByRole('button', { name: 'Не добавлять' })).toBeFocused();
  if (process.env.JASNO_SHOTS) {
    const out = resolve(import.meta.dirname, '..', '..', 'docs', 'screenshots', 'duplicate');
    mkdirSync(out, { recursive: true });
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await warning.scrollIntoViewIfNeeded();
      await page.screenshot({ path: resolve(out, `duplicate-warning-${width}.png`) });
    }
    await page.setViewportSize({ width: 1280, height: 720 });
  }

  // «Не добавлять»: остаёмся на странице, письмо не в деле
  await warning.getByRole('button', { name: 'Не добавлять' }).click();
  await expect(warning).toHaveCount(0);
  expect(page.url()).toBe(checkUrl);

  // «Всё равно добавить»: письмо добавлено, переход к списку дел
  await page.getByRole('button', { name: 'В дело', exact: true }).click();
  await expect(warning).toBeVisible();
  await warning.getByRole('button', { name: 'Всё равно добавить' }).click();
  await expect(page).toHaveURL(/\/app$/, { timeout: 30_000 });

  // письмо 02: тот же номер, новый срок: без предупреждения
  await readLetter(page, '02_jobcenter_repeat.pdf');
  await page.locator('input[name="case"]').first().check();
  await page.getByRole('button', { name: 'В дело', exact: true }).click();
  await expect(page).toHaveURL(/\/app$/, { timeout: 30_000 });
});
