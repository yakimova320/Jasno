import { expect, type Page } from '@playwright/test';
import { test } from './fixtures';
import { createUser, letters } from './helpers';

/*
 * KORR 02.12 (#200): правки после аудита UI/UX — главная, навигация, техника.
 */

const noHScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test('главная 390 px: новый заголовок, одна кнопка и бейджи в первом экране, порядок блоков', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 812 });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Объясним по-русски за 1 минуту');
  await expect(page.getByText('С помощью ИИ объясним')).toContainText('Бесплатно в тестовой версии');
  await expect(page.getByRole('link', { name: 'Сфотографировать письмо' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Загрузить PDF' })).toHaveCount(0);

  const cta = page.getByTestId('start-now').first();
  await expect(cta).toHaveAttribute('href', '/register');
  await expect(cta).toBeInViewport();
  // бейджи раньше уходили под картинку; теперь видны без прокрутки (подсказка о cookies внизу не мешает)
  await page.getByRole('button', { name: 'Понятно' }).click();
  await expect(page.getByTestId('hero-badges')).toBeInViewport();

  // KORR 02.12 (#202): первый экран → примеры → 3 шага → безопасность → тарифы → «Начать сейчас» → блог → сложный случай
  const y = async (sel: string) => (await page.locator(sel).boundingBox())!.y;
  const order = [
    '[data-testid="examples"]',
    '#how',
    '[data-testid="security"]',
    '[data-testid="prices"]',
    '[data-testid="start-cta"]',
    '[data-testid="consult"]',
  ];
  for (let i = 1; i < order.length; i++) expect(await y(order[i]), order[i]).toBeGreaterThan(await y(order[i - 1]));
  const startCta = page.getByTestId('start-cta');
  await expect(startCta.getByRole('heading', { name: 'У большинства писем срок 14 дней или 1 месяц.', exact: true })).toBeVisible();
  // KORR 02.12-3: «Узнайте свой сейчас» — текст кнопки, у кнопки мягкое коралловое кольцо, у кнопки в первом экране — бегущая линия
  await expect(startCta.getByRole('link', { name: 'Узнайте свой сейчас' })).toHaveClass(/btn--pulse/);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.getByTestId('start-now').first()).toHaveClass(/btn--shine.*is-visible/);
  // кнопка посередине блока
  const box = (await startCta.boundingBox())!;
  const btn = (await startCta.getByTestId('start-now').boundingBox())!;
  expect(Math.abs(btn.x + btn.width / 2 - (box.x + box.width / 2))).toBeLessThan(3);
  expect(btn.height).toBeGreaterThanOrEqual(64); // крупнее обычной кнопки (52 px)
  await expect(page.getByTestId('start-now')).toHaveCount(2);

  await expect(page.getByRole('heading', { name: 'Прочитайте объяснение на русском' })).toBeVisible();
  await expect(page.getByText('Ja!sno объяснит, о чём письмо, что сделать и до какого числа.')).toBeVisible();
  await expect(page.getByTestId('security')).toContainText('ИИ — только с вашего согласия');
  await expect(page.getByTestId('consult-soon')).toContainText('Помощь адвоката на вашем языке');
  await expect(page.getByRole('heading', { name: 'Получите готовый ответ на немецком' })).toBeVisible();
  await expect(page.getByText('Черновик ответа готов, срок сохранён в календаре.')).toBeVisible();
  await expect(page.getByTestId('security')).toContainText('Письма зашифрованы: без вашего ключа их никто не прочитает.');
  expect(await noHScroll(page)).toBe(true);
});

test('картинки: alt у шагов, первая сразу, остальные лениво', async ({ page }) => {
  await page.goto('/');
  for (const name of ['scan', 'talk', 'relief']) {
    const alt = await page.locator(`#how img[src$="/${name}.webp"]`).getAttribute('alt');
    expect(alt, name).toBeTruthy();
  }
  await expect(page.locator('img[src$="/worried.webp"]')).toHaveAttribute('loading', 'eager');
  const lazy = await page.locator('main img[loading="lazy"]').count();
  expect(lazy).toBeGreaterThanOrEqual(9);
});

test('подсказка о cookies: одна строка внизу, шапку не сдвигает', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 812 });
  await page.goto('/');
  const notice = (await page.getByTestId('storage-notice').boundingBox())!;
  expect(notice.height).toBeLessThanOrEqual(80);
  expect(notice.y + notice.height).toBeGreaterThan(812 - 40);
  expect((await page.getByTestId('topbar').boundingBox())!.y).toBe(0);
});

test('меню: тарифы, глоссарий, консультация; на 1440 разделы открыто в шапке', async ({ page }) => {
  await page.goto('/faq');
  const links = page.getByTestId('header-links');
  await expect(links).toBeVisible();
  for (const name of ['Как это работает', 'Тарифы', 'Блог', 'FAQ']) await expect(links.getByRole('link', { name })).toBeVisible();
  await links.getByRole('link', { name: 'Тарифы' }).click();
  await expect(page).toHaveURL(/\/#preise$/);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/faq');
  await expect(links).toBeHidden();
  await page.getByTestId('public-menu-button').click();
  const menu = page.getByTestId('public-menu');
  for (const name of ['Тарифы', 'Глоссарий', 'Консультация']) await expect(menu.getByRole('link', { name })).toBeVisible();
  await menu.getByRole('link', { name: 'Консультация' }).click();
  await expect(page).toHaveURL(/\/beratung$/);
});

test('у каждой страницы свой title, Open Graph есть, шрифты без Google, бейджа «сервер» нет', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (r) => {
    if (/fonts\.(googleapis|gstatic)\.com/.test(r.url())) external.push(r.url());
  });
  const titles = new Set<string>();
  for (const path of ['/', '/impressum', '/datenschutz', '/blog', '/register']) {
    await page.goto(path);
    await expect(page).not.toHaveTitle('');
    titles.add(await page.title());
  }
  expect(titles.size).toBe(5);
  await expect(page).toHaveTitle('Регистрация · Ja!sno');
  expect(external).toEqual([]);

  await page.goto('/');
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /Ja!sno/);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\/og-image\.png$/);
  const og = await page.request.get('/og-image.png');
  expect(og.ok()).toBe(true);
  await expect(page.locator('.mode-badge')).toHaveCount(0);
  await expect(page.getByText('сервер', { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.fonts.check('600 16px Inter'))).toBe(true);
});

test('блог: из статьи можно перейти к разбору письма', async ({ page }) => {
  await page.goto('/blog?topic=hot');
  await expect(page.getByTestId('card-cta').first()).toHaveAttribute('href', '/register');
  const cta = page.getByTestId('blog-cta');
  await expect(cta.getByRole('link', { name: 'Начать сейчас' })).toHaveAttribute('href', '/register');
});

test('сбой API в кабинете: понятный текст, повтор и путь на главную', async ({ page, request }) => {
  const u = await createUser(request, 'k0212', `Anna${letters()}`);
  await page.goto('/');
  await page.evaluate((t) => localStorage.setItem('jasno.session', t), u.token);
  await page.route('**/crypto/vault', (route) => route.abort('connectionrefused'));
  await page.goto('/app/scan');
  const error = page.getByTestId('vault-error');
  await expect(error).toBeVisible();
  await expect(error).toContainText('Сервер Ja!sno сейчас недоступен');
  await expect(error).not.toContainText('Проверьте интернет');
  await expect(error.getByRole('button', { name: 'Попробовать ещё раз' })).toBeVisible();
  await error.getByRole('link', { name: 'На главную' }).click();
  await expect(page).toHaveURL(/\/$/);
});
