import { expect, type Page } from '@playwright/test';
import { test } from './fixtures';
import { API_URL, createUser, letters, signedIn } from './helpers';

/*
 * K12, поправка 26.11: блок «Календарь и напоминания» в кабинете. Настоящий API (demo).
 * Подписки .ics на сайте нет. Старую ссылку (создана раньше) можно отключить.
 * REM-3011: один способ напоминания — письмо Ja!sno (по умолчанию), Google Календарь или никак.
 * Сроки с кнопкой «В Google Календарь» проверяет send.spec.ts.
 */


test('календарь: без сроков, отключить старую ссылку, выбрать способ напоминания', async ({ page, request }) => {
  const u = await createUser(request, 'calendar', `Anna${letters()}`);
  const h = { Authorization: `Bearer ${u.token}` };
  // ссылка-подписка, созданная до поправки 26.11
  const created = await (await request.post(`${API_URL}/cabinet/calendar/token`, { headers: h })).json();
  expect(created.feedPath).toMatch(/^\/calendar\/[A-Za-z0-9_-]{43}\.ics$/);

  await signedIn(page, u.token);
  await page.goto('/app');
  const block = page.getByTestId('calendar-profile');
  await expect(block.getByRole('heading', { name: 'Календарь и напоминания' })).toBeVisible();
  await expect(block.getByText('Ближайших сроков пока нет.')).toBeVisible();
  await expect(block.getByRole('link', { name: 'Календарь iPhone или Mac' })).toHaveCount(0);
  await expect(block.getByLabel('Ваша ссылка на календарь')).toHaveCount(0);

  await block.getByRole('button', { name: 'Отключить старую ссылку' }).click();
  await expect(block.getByRole('button', { name: 'Отключить старую ссылку' })).toHaveCount(0);
  expect((await request.get(`${API_URL}${created.feedPath}`)).status()).toBe(404);

  const email = block.getByLabel('Письмом от Ja!sno за 3 дня до срока');
  const none = block.getByLabel('Не напоминать');
  await expect(email).toBeChecked();
  await expect(block.getByTestId('reminder-channel-hint')).toContainText('Письмо придёт на адрес вашего аккаунта');
  await none.check();
  await expect(none).toBeChecked();
  await expect(email).not.toBeChecked();
  await expect(block.getByTestId('reminder-channel-hint')).toContainText('Напоминаний не будет');
  await page.reload();
  await expect(page.getByTestId('calendar-profile').getByLabel('Не напоминать')).toBeChecked();
  const saved = await (await request.get(`${API_URL}/cabinet/calendar`, { headers: h })).json();
  expect(saved.reminderChannel).toBe('NONE');
});
