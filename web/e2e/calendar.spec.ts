import { expect, type Page } from '@playwright/test';
import { test } from './fixtures';
import { API_URL, createUser, letters, signedIn } from './helpers';

/*
 * K12, поправка 26.11: блок «Календарь и напоминания» в кабинете. Настоящий API (demo).
 * UX 30.11 (#179): выбор способа напоминания в профиле, сохраняется кнопкой.
 * Подписки .ics на сайте нет. Старую ссылку (создана раньше) можно отключить.
 * REM-3011: один способ напоминания — письмо Ja!sno (по умолчанию), Google Календарь или никак.
 * Сроки с кнопкой «В Google Календарь» проверяет send.spec.ts.
 */


test('календарь: в кабинете сроки и ссылка, в профиле выбор с кнопкой «Сохранить выбор» (UX 30.11)', async ({ page, request }) => {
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
  await expect(block.getByTestId('reminder-channel')).toHaveCount(0);
  await expect(block.getByRole('button', { name: 'Отключить старую ссылку' })).toHaveCount(0);
  await block.getByRole('link', { name: 'Настроить напоминания' }).click();
  await expect(page).toHaveURL(/\/app\/profile#reminders$/);

  const settings = page.getByTestId('reminder-settings');
  await expect(settings).toBeInViewport();
  await settings.getByRole('button', { name: 'Отключить старую ссылку' }).click();
  await expect(settings.getByRole('button', { name: 'Отключить старую ссылку' })).toHaveCount(0);
  expect((await request.get(`${API_URL}${created.feedPath}`)).status()).toBe(404);

  const email = settings.getByLabel('Письмом от Ja!sno за 3 дня до срока');
  const none = settings.getByLabel('Не напоминать');
  const save = settings.getByRole('button', { name: 'Сохранить выбор' });
  const savedMsg = settings.getByTestId('reminder-saved');
  await expect(email).toBeChecked();
  await expect(save).toBeDisabled();
  await expect(settings.getByTestId('reminder-channel-hint')).toContainText('Письмо придёт на адрес вашего аккаунта');

  // выбор без сохранения ничего не отправляет
  await none.check();
  await expect(settings.getByTestId('reminder-channel-hint')).toContainText('Напоминаний не будет');
  await expect(save).toBeEnabled();
  expect((await (await request.get(`${API_URL}/cabinet/calendar`, { headers: h })).json()).reminderChannel).toBe('EMAIL');
  await email.check();
  await expect(save).toBeDisabled(); // снова как сохранено

  await none.check();
  await save.click();
  await expect(savedMsg).toHaveText('Выбор сохранён ✓');
  await expect(savedMsg).toHaveAttribute('aria-live', 'polite');
  await expect(save).toBeDisabled();
  expect((await (await request.get(`${API_URL}/cabinet/calendar`, { headers: h })).json()).reminderChannel).toBe('NONE');
  // новая смена выбора убирает сообщение
  await email.check();
  await expect(savedMsg).toHaveText('');
  await none.check();

  await page.reload();
  await expect(page.getByTestId('reminder-settings').getByLabel('Не напоминать')).toBeChecked();
});

test('напоминания: ошибка сервера показывается, выбор не теряется', async ({ page, request }) => {
  const u = await createUser(request, 'calerr', `Anna${letters()}`);
  await signedIn(page, u.token);
  await page.goto('/app/profile#reminders');
  const settings = page.getByTestId('reminder-settings');
  await page.route('**/cabinet/calendar', (route) =>
    route.request().method() === 'PATCH' ? route.fulfill({ status: 500, body: '{}' }) : route.fallback(),
  );
  await settings.getByLabel('Событием в Google Календаре').check();
  await settings.getByRole('button', { name: 'Сохранить выбор' }).click();
  await expect(settings.getByRole('alert')).toBeVisible();
  await expect(settings.getByLabel('Событием в Google Календаре')).toBeChecked();
  await expect(settings.getByRole('button', { name: 'Сохранить выбор' })).toBeEnabled();
  await expect(settings.getByTestId('reminder-saved')).toHaveText('');
});
