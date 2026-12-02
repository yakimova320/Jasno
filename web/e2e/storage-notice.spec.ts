import { expect } from '@playwright/test';
import { test } from './fixtures';

/*
 * K10 (#135): подсказка о хранении в браузере. Видна при каждом запуске сайта; «Понятно» скрывает до перезагрузки и ничего не сохраняет (поправка 1, 23.11).
 */

test('подсказка о хранении: видна при запуске, ссылка на Datenschutz, после перезагрузки снова видна', async ({ page }) => {
  await page.goto('/');
  const notice = page.getByTestId('storage-notice');
  await expect(notice).toBeVisible();
  await expect(notice).toContainText('Без рекламы и трекинга');
  // KORR 02.12 (#200): только язык сайта, без второй строки на немецком
  await expect(notice.locator('[lang="de"]')).toHaveCount(0);

  await notice.getByRole('link', { name: 'Datenschutz' }).click();
  await expect(page).toHaveURL(/\/datenschutz#cookies$/);
  await expect(page.getByRole('heading', { name: /Хранение в браузере/ })).toBeVisible();

  await page.getByRole('button', { name: 'Понятно' }).click();
  await expect(notice).toHaveCount(0);
  // переход внутри сайта (без перезагрузки): подсказка остаётся скрытой
  await page.getByRole('contentinfo').getByRole('link', { name: 'FAQ' }).click();
  await expect(page).toHaveURL(/\/faq$/);
  await expect(page.getByTestId('storage-notice')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('storage-notice')).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage))).not.toContain('jasno.storageNotice');
});

test('390 px: подсказка внизу, низкая, не сдвигает шапку и не даёт горизонтальной прокрутки', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const notice = page.getByTestId('storage-notice');
  await expect(notice).toBeVisible();
  // KORR 02.12 (#200): раньше ~220 px над шапкой; теперь узкая плашка у нижнего края
  const nbox = (await notice.boundingBox())!;
  expect(nbox.height).toBeLessThanOrEqual(80);
  expect(nbox.y).toBeGreaterThan(844 / 2);
  expect((await page.getByTestId('topbar').boundingBox())!.y).toBe(0);
  const button = notice.getByRole('button', { name: 'Понятно' });
  const box = await button.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(notice).toHaveCount(0);
});

test('поправки 2–5: Impressum в подвале, раздел «Блог», темы о детях (KORR 30.11: тексты с пометкой «черновик»)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Impressum' }).click();
  await expect(page).toHaveURL(/\/impressum$/);
  await expect(page.getByText('Сведения по § 5 DDG')).toBeVisible();
  await expect(page.getByText('Maßgeblich ist die deutsche Fassung.')).toBeVisible();
  await page.getByRole('button', { name: 'Deutsch (maßgeblich)' }).click();
  await expect(page.getByText('Angaben gemäß § 5 DDG')).toBeVisible();
  await page.goto('/blog?topic=children');
  await expect(page.getByRole('heading', { name: 'Блог', level: 1 })).toBeVisible();
  await expect(page.getByTestId('card-draft')).toHaveCount(0);
  const kita = page.locator('#children-kita');
  await expect(kita).toContainText('§ 24 SGB VIII');
  // пометка читается после ссылок на источники: «…Hamburg: заявление на уход за ребёнком. Черновик, команда ещё не проверила. · проверено 30.11.2026»
  await expect(kita).toContainText('Hamburg: заявление на уход за ребёнком. Черновик, команда ещё не проверила. · проверено 30.11.2026');
  await page.goto('/wissen');
  await expect(page.getByRole('heading', { name: 'Блог', level: 1 })).toBeVisible();
});
