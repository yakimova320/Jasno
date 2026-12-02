import { expect, type Page } from '@playwright/test';
import { test } from './fixtures';
import { API_URL, fillRegistration, openArchive, uniqueEmail } from './helpers';

/*
 * KORR 02.12 (#202): примеры «Было → Стало» на главной и регистрация без адреса.
 */

const noHScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test('«Было → Стало»: три карточки, объяснение до 4 строк, срок; пример — оригинал рядом с разбором', async ({ page }) => {
  await page.goto('/');
  const block = page.getByTestId('examples');
  await expect(block.getByRole('heading', { name: 'Сложное письмо — понятный следующий шаг' })).toBeVisible();
  const cards = block.locator('.example');
  await expect(cards).toHaveCount(3);
  for (const id of ['jobcenter', 'familienkasse', 'termin']) {
    const card = block.locator(`[data-example="${id}"]`);
    await expect(card).toContainText('Было:');
    await expect(card).toContainText('Стало:');
    expect(await card.getByTestId('example-lines').locator('li').count()).toBeLessThanOrEqual(4);
    await expect(card.locator('.example__deadline')).not.toBeEmpty();
  }
  // блок «после» стоит выше «Как это работает»
  expect((await block.boundingBox())!.y).toBeLessThan((await page.locator('#how').boundingBox())!.y);

  // 1440: три в ряд; оригинал и разбор рядом
  const [a, b, c] = await Promise.all([0, 1, 2].map(async (i) => (await cards.nth(i).boundingBox())!));
  expect(Math.abs(a.y - b.y)).toBeLessThan(2);
  expect(Math.abs(b.y - c.y)).toBeLessThan(2);

  await block.locator('[data-example="familienkasse"]').getByRole('button', { name: 'Посмотреть пример' }).click();
  const dialog = page.getByTestId('example-dialog');
  await expect(dialog).toBeVisible();
  const original = dialog.getByTestId('example-original');
  await expect(original).toHaveAttribute('lang', 'de');
  await expect(original).toContainText('Schulbescheinigung');
  await expect(original).toContainText('Alex Beispiel'); // синтетическое имя, не настоящий человек
  const analysis = dialog.getByTestId('example-analysis');
  await expect(analysis).toContainText('Что сделать');
  await expect(analysis).toContainText('14 дней после получения');
  const o = (await original.boundingBox())!;
  const r = (await analysis.boundingBox())!;
  expect(r.x).toBeGreaterThan(o.x + o.width - 1);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // 390: друг под другом, оригинал над разбором, без горизонтальной прокрутки
  await page.setViewportSize({ width: 390, height: 844 });
  const [m1, m2] = await Promise.all([0, 1].map(async (i) => (await cards.nth(i).boundingBox())!));
  expect(m2.y).toBeGreaterThan(m1.y + m1.height - 1);
  await block.locator('[data-example="termin"]').getByRole('button', { name: 'Посмотреть пример' }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('example-original')).toContainText('Wohnungsgeberbestätigung');
  const mo = (await dialog.getByTestId('example-original').boundingBox())!;
  const ma = (await dialog.getByTestId('example-analysis').boundingBox())!;
  expect(ma.y).toBeGreaterThan(mo.y + mo.height - 1);
  await dialog.getByRole('button', { name: 'Закрыть' }).click();
  await expect(dialog).toBeHidden();
  expect(await noHScroll(page)).toBe(true);
});

test('регистрация без адреса: поля нет, в профиле адрес пустой, имя сохраняется', async ({ page, request }) => {
  await page.goto('/register');
  await expect(page.getByLabel('Адрес проживания')).toHaveCount(0);
  await expect(page.getByText('Адрес спросим позже')).toBeVisible();
  const email = uniqueEmail('noaddr');
  await fillRegistration(page, { email, firstName: 'Lena', lastName: 'Ohneadresse' });
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click();
  await expect(page).toHaveURL(/\/app$/, { timeout: 15_000 });
  await openArchive(page);
  const token = (await page.evaluate(() => localStorage.getItem('jasno.session')))!;

  await page.goto('/app/profile');
  await expect(page.getByLabel('Улица и номер дома')).toHaveValue('');
  await page.getByLabel('Имя', { exact: true }).fill('Lina');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.getByText('Сохранено')).toBeVisible();
  const cabinet = await request.get(`${API_URL}/cabinet`, { headers: { Authorization: `Bearer ${token}` } });
  expect((await cabinet.json()).profile).toEqual({ firstName: 'Lina', lastName: 'Ohneadresse' });

  // начали заполнять адрес — нужны все три части
  await page.getByLabel('Улица и номер дома').fill('Musterstr. 1');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.locator('#p-zip-error')).toBeVisible();
});
