import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { test } from './fixtures';
import { API_URL, chooseLang, createUser, letters, signedIn } from './helpers';

/*
 * KORR 30.11, второй раунд (#182): язык в боковом меню открывается вверх, картинка в «Крайне важно!»,
 * «Добавить к существующему делу» для своего письма. Тексты карточек о детях — storage-notice.spec.ts.
 * Настоящий API (demo).
 */

const noHScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const IBAN = 'DE89 3704 0044 0532 0130 00';

/** Письмо 01 из fixtures: факты подтверждены, письмо в новом деле. */
async function incomingCase(request: APIRequestContext, token: string, file = '01_jobcenter_request.pdf') {
  const h = { Authorization: `Bearer ${token}` };
  const pdf = readFileSync(resolve(import.meta.dirname, `../../fixtures/letters/${file}`));
  const up = await (
    await request.post(`${API_URL}/letters`, {
      headers: h,
      multipart: { files: { name: file, mimeType: 'application/pdf', buffer: pdf } },
    })
  ).json();
  await request.post(`${API_URL}/letters/${up.letter.id}/claims/confirm`, {
    headers: h,
    data: { confirm: (up.claims as { id: string }[]).map((c) => c.id) },
  });
  const { caseId } = await (
    await request.post(`${API_URL}/letters/${up.letter.id}/assign`, { headers: h, data: { newCase: {} } })
  ).json();
  return caseId as string;
}

/** Своё письмо «Новый счёт» через API: дело OUTGOING с проверенным черновиком. */
async function ownCase(request: APIRequestContext, token: string) {
  const res = await request.post(`${API_URL}/outgoing`, {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      templateId: 'NEUES_KONTO',
      recipient: { name: 'Jobcenter Berlin Mitte', address: 'Postfach 1234\n10115 Berlin' },
      fields: { reference: '123A456789', iban: IBAN },
    },
  });
  expect(res.status()).toBe(201);
  return ((await res.json()) as { caseId: string }).caseId;
}

test('язык в боковом меню открывается вверх; на низком окне 1280×600 список виден целиком или прокручивается', async ({ page, request }) => {
  const u = await createUser(request, 'k2lang', `Anna${letters()}`);
  await page.setViewportSize({ width: 1280, height: 600 });
  await signedIn(page, u.token);
  await page.goto('/app');
  const sw = page.locator('.side-nav').getByTestId('lang-switcher');
  await sw.scrollIntoViewIfNeeded();
  await sw.click();
  const list = page.locator('.side-nav').getByTestId('lang-list');
  await expect(list).toBeVisible();
  const btn = (await sw.boundingBox())!;
  const box = (await list.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(btn.y + 1); // над кнопкой
  expect(box.y).toBeGreaterThanOrEqual(0); // не уходит за верх окна
  expect(box.x).toBeGreaterThanOrEqual(0);
  const options = list.getByRole('option');
  await expect(options).toHaveCount(7);
  const fits = await list.evaluate((e) => e.scrollHeight <= e.clientHeight + 1);
  if (!fits) expect(await list.evaluate((e) => getComputedStyle(e).overflowY)).toBe('auto');
  // последний язык достижим клавиатурой и виден
  await page.keyboard.press('End');
  await expect(options.last()).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
});

test('«Крайне важно!»: картинка справа, кнопка слева и не перекрыта; на странице правил картинки нет', async ({ page, request }) => {
  const u = await createUser(request, 'k2check', `Anna${letters()}`);
  await signedIn(page, u.token);
  for (const width of [390, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/app');
    const card = page.getByTestId('important-card');
    const img = card.locator('img[src="/illustrations/check.webp"]');
    await expect(img).toBeVisible();
    await expect(img).toHaveAttribute('alt', '');
    expect(await img.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 0)).toBe(true);
    const button = card.getByRole('link', { name: 'Золотые правила' });
    const b = (await button.boundingBox())!;
    const i = (await page.getByTestId('important-illu').boundingBox())!;
    expect(i.x).toBeGreaterThanOrEqual(b.x + b.width - 1); // картинка правее кнопки, не поверх
    expect(b.height).toBeGreaterThanOrEqual(44);
    expect(await noHScroll(page)).toBe(true);
  }
  await page.getByRole('link', { name: 'Золотые правила' }).click();
  await expect(page).toHaveURL(/\/app\/rules$/);
  await expect(page.locator('img[src="/illustrations/check.webp"]')).toHaveCount(0);
});

test('своё письмо: «Добавить к существующему делу» переносит его в выбранное дело, старое дело исчезает', async ({ page, request }) => {
  const u = await createUser(request, 'k2merge', `Anna${letters()}`);
  const h = { Authorization: `Bearer ${u.token}` };
  const target = await incomingCase(request, u.token);
  const own = await ownCase(request, u.token);
  const before = await (await request.get(`${API_URL}/cases/${target}`, { headers: h })).json();
  await page.setViewportSize({ width: 390, height: 844 });
  await signedIn(page, u.token);

  await page.goto(`/app/cases/${own}`);
  const block = page.getByTestId('own-letter');
  await expect(block.getByRole('link', { name: 'Открыть письмо' })).toBeVisible();
  await block.getByRole('button', { name: 'Добавить к существующему делу' }).click();
  const panel = page.getByTestId('merge-panel');
  await expect(panel.getByTestId('merge-option')).toHaveCount(1);
  await expect(panel.getByTestId('merge-warning')).toHaveCount(0); // в деле своего письма нет писем ведомства
  await expect(panel.getByTestId('merge-confirm')).toBeDisabled();
  await panel.getByTestId('merge-option').first().click();
  await expect(panel.getByRole('radio')).toBeChecked();
  expect((await panel.getByTestId('merge-option').first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await noHScroll(page)).toBe(true);
  await panel.getByTestId('merge-confirm').click();

  await expect(page).toHaveURL(new RegExp(`/app/cases/${target}$`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(before.title);
  await expect(page.getByText('Своё письмо перенесено из другого дела')).toBeVisible();
  const moved = page.getByTestId('own-letter');
  await expect(moved.getByTestId('own-letter-item')).toHaveCount(1);
  // письмо ведомства на месте, ответить на него по-прежнему можно
  await expect(page.getByRole('link', { name: 'Подготовить ответ' })).toBeVisible();
  expect((await request.get(`${API_URL}/cases/${own}`, { headers: h })).status()).toBe(404);

  // своё письмо открывается в новом деле
  await moved.getByRole('link', { name: 'Открыть письмо' }).click();
  await expect(page.getByTestId('german-text')).toContainText(IBAN);

  // в деле с письмами ведомства перед переносом — предупреждение; других дел нет — кнопки нет
  await page.goto(`/app/cases/${target}`);
  await expect(page.getByTestId('merge-open')).toHaveCount(0);
  await incomingCase(request, u.token, '02_jobcenter_repeat.pdf');
  await page.reload();
  await page.getByTestId('merge-open').click();
  await expect(page.getByTestId('merge-warning')).toContainText('письма ведомства');
  await page.getByTestId('merge-panel').getByRole('button', { name: 'Отмена' }).click();
  await expect(page.getByTestId('merge-panel')).toHaveCount(0);
});

test('перенос по-немецки и на широком экране: подписи переведены, в истории запись о переносе', async ({ page, request }) => {
  const u = await createUser(request, 'k2mergede', `Anna${letters()}`);
  const target = await incomingCase(request, u.token);
  const own = await ownCase(request, u.token);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signedIn(page, u.token);
  await page.goto('/app');
  // Смена языка сохраняется в кабинете и перезагружает страницу: ждём перезагрузку, иначе goto обрывается.
  await Promise.all([page.waitForEvent('load'), chooseLang(page, 'de')]);
  await page.goto(`/app/cases/${own}`);
  await page.getByRole('button', { name: 'Zu einem bestehenden Vorgang hinzufügen' }).click();
  await page.getByTestId('merge-option').first().click();
  await page.getByRole('button', { name: 'In diesen Vorgang verschieben' }).click();
  await expect(page).toHaveURL(new RegExp(`/app/cases/${target}$`));
  await expect(page.getByText('Eigener Brief aus einem anderen Vorgang verschoben')).toBeVisible();
  expect(await noHScroll(page)).toBe(true);
  await Promise.all([page.waitForEvent('load'), chooseLang(page, 'ru')]);
});

test('без других незавершённых дел кнопки «Добавить к существующему делу» нет', async ({ page, request }) => {
  const u = await createUser(request, 'k2alone', `Anna${letters()}`);
  const own = await ownCase(request, u.token);
  const other = await incomingCase(request, u.token);
  await request.patch(`${API_URL}/cases/${other}`, {
    headers: { Authorization: `Bearer ${u.token}` },
    data: { status: 'CLOSED' },
  });
  await signedIn(page, u.token);
  await page.goto(`/app/cases/${own}`);
  await expect(page.getByTestId('own-letter').getByRole('link', { name: 'Открыть письмо' })).toBeVisible();
  await expect(page.getByTestId('merge-open')).toHaveCount(0);
});
