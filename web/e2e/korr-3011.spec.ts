import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { test } from './fixtures';
import { API_URL, chooseLang, createUser, letters, signedIn } from './helpers';

/*
 * UX 30.11 (#179): выбор языка без флагов, бургер справа, меню кабинета по левому краю,
 * адреса в черновике, карточка «Крайне важно!» и золотые правила.
 * Напоминания в профиле проверяет calendar.spec.ts, тарифы — korr-2711.spec.ts. Настоящий API (demo).
 */

const WIDTHS = [390, 768, 1280, 1440] as const;
const noHScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

/**
 * Письмо 01 из fixtures (настоящий PDF): факты подтверждены, письмо в новом деле.
 * Срок в письме — 30.11.2026: он исправляется на дату через 30 дней, чтобы «Следующий шаг» не зависел от сегодняшней даты.
 */
async function caseFromFixture(request: APIRequestContext, token: string) {
  const h = { Authorization: `Bearer ${token}` };
  const pdf = readFileSync(resolve(import.meta.dirname, '../../fixtures/letters/01_jobcenter_request.pdf'));
  const up = await (
    await request.post(`${API_URL}/letters`, {
      headers: h,
      multipart: { files: { name: '01.pdf', mimeType: 'application/pdf', buffer: pdf } },
    })
  ).json();
  const deadline = (up.claims as { id: string; kind: string }[]).find((c) => c.kind === 'DEADLINE')!;
  const future = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  const corrected = await (
    await request.post(`${API_URL}/letters/${up.letter.id}/claims/${deadline.id}/correct`, {
      headers: h,
      data: { value: future },
    })
  ).json();
  await request.post(`${API_URL}/letters/${up.letter.id}/claims/confirm`, {
    headers: h,
    data: {
      confirm: (corrected.claims as { id: string; status: string }[])
        .filter((c) => c.status === 'UNCONFIRMED')
        .map((c) => c.id),
    },
  });
  const { caseId } = await (
    await request.post(`${API_URL}/letters/${up.letter.id}/assign`, { headers: h, data: { newCase: {} } })
  ).json();
  return { h, caseId: caseId as string };
}

test('выбор языка: только код и название, без флагов', async ({ page }) => {
  await page.goto('/');
  const sw = page.getByTestId('lang-switcher');
  await expect(sw).toContainText('RU');
  await expect(sw.locator('svg')).toHaveCount(1); // только стрелка
  await sw.click();
  const list = page.getByTestId('lang-list');
  await expect(list.locator('[data-lang="uk"]')).toContainText('UA');
  await expect(list.locator('[data-lang="uk"]')).toContainText('Українська');
  await expect(list.locator('svg')).toHaveCount(0);
});

test('шапка: логотип слева; язык, «Войти», бургер справа; меню не выходит за экран', async ({ page }) => {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/faq');
    const header = page.locator('header.topbar');
    const logo = (await header.getByRole('link', { name: 'Ja!sno, на главную' }).boundingBox())!;
    const lang = (await page.getByTestId('lang-switcher').boundingBox())!;
    const login = (await header.getByRole('link', { name: 'Войти' }).boundingBox())!;
    const burger = (await page.getByTestId('public-menu-button').boundingBox())!;
    expect(lang.x, `${width}`).toBeGreaterThan(logo.x + logo.width + 8); // логотип не прижат к языку
    expect(login.x).toBeGreaterThan(lang.x + lang.width - 1);
    expect(burger.x).toBeGreaterThan(login.x + login.width - 1);
    expect(burger.width).toBeGreaterThanOrEqual(44);
    expect(burger.height).toBeGreaterThanOrEqual(44);

    // плашка режима разработки не закрывает кнопки шапки
    const badge = await page.locator('.mode-badge').boundingBox();
    if (badge)
      for (const b of [lang, login, burger])
        expect(badge.y > b.y + b.height || badge.x > b.x + b.width || badge.x + badge.width < b.x).toBe(true);

    await page.getByTestId('public-menu-button').click();
    const panel = (await page.getByTestId('public-menu').boundingBox())!;
    expect(panel.x).toBeGreaterThanOrEqual(0);
    expect(panel.x + panel.width).toBeLessThanOrEqual(width);
    expect(Math.abs(panel.x + panel.width - (burger.x + burger.width))).toBeLessThan(2); // от правого края
    expect(await noHScroll(page)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('public-menu')).toHaveCount(0);
    await expect(page.getByTestId('public-menu-button')).toBeFocused();
  }
});

test('меню кабинета на телефоне: значок и подпись в одной строке, всё по левому краю', async ({ page, request }) => {
  const u = await createUser(request, 'k3011m', `Anna${letters()}`);
  await signedIn(page, u.token);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/app');
  await page.getByTestId('cabinet-menu-button').click();
  // лист раскрывается с анимацией (scale 0.98): мерить после неё
  await page.getByTestId('cabinet-menu').evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
  const m = await page.getByTestId('cabinet-menu').evaluate((menu) =>
    [...menu.querySelectorAll('nav a')].map((a) => {
      const r = a.getBoundingClientRect();
      const icon = a.querySelector('svg')!.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(a);
      const text = [...range.getClientRects()].pop()!;
      return { left: r.left, height: r.height, iconLeft: icon.left, iconMid: icon.top + icon.height / 2, textLeft: text.left, textMid: text.top + text.height / 2 };
    }),
  );
  expect(m.length).toBeGreaterThan(5);
  for (const a of m) {
    expect(a.iconLeft - a.left).toBeLessThan(20); // значок у левого края
    expect(a.textLeft).toBeGreaterThan(a.iconLeft); // подпись справа от значка
    expect(Math.abs(a.textMid - a.iconMid)).toBeLessThan(6); // в той же строке
    expect(a.height).toBeGreaterThanOrEqual(44);
    expect(Math.abs(a.iconLeft - m[0].iconLeft)).toBeLessThan(1);
  }
  expect(await noHScroll(page)).toBe(true);
});

test('черновик: адрес отправителя в три строки, адрес ведомства из письма, название жирным', async ({ page, request }) => {
  const u = await createUser(request, 'k3011d', `Anna${letters()}`);
  const { h, caseId } = await caseFromFixture(request, u.token);
  await signedIn(page, u.token);
  await page.goto(`/app/cases/${caseId}/answer`);
  await page.getByTestId('kind-STATUS_REQUEST').click();
  await page.getByRole('button', { name: 'Собрать черновик' }).click();
  await expect(page).toHaveURL(/\/answer\/draft\?/, { timeout: 30_000 });

  const german = page.getByTestId('german-text');
  const text = (await german.textContent())!;
  const lines = text.split('\n');
  expect(lines.slice(1, 3)).toEqual(['Musterstr. 1', '10115 Berlin']);
  expect(text).toContain('\nJobcenter Musterstadt\nMusterweg 10\n00000 Musterstadt\n\nDatum:');
  expect(text).not.toContain('Beispielallee'); // получатель письма в черновик не попадает
  const name = german.getByTestId('recipient-name');
  await expect(name).toHaveText('Jobcenter Musterstadt');
  expect(Number(await name.evaluate((e) => getComputedStyle(e).fontWeight))).toBeGreaterThanOrEqual(700);

  // PDF собирается
  const draftId = new URL(page.url()).searchParams.get('draft');
  const pdf = await request.get(`${API_URL}/drafts/${draftId}/pdf`, { headers: h });
  expect(pdf.status()).toBe(200);
  expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');
});

test('«Написать письмо»: предпросмотр — отправитель в три строки, название адресата жирным', async ({ page, request }) => {
  const u = await createUser(request, 'k3011w', `Anna${letters()}`);
  await signedIn(page, u.token);
  await page.goto('/app/write/KUENDIGUNG');
  await expect(page.getByLabel('Адрес')).toHaveAttribute('placeholder', 'Musterweg 10\n12345 Musterstadt');
  await page.getByLabel('Ведомство или организация').fill('Jobcenter Berlin Mitte');
  await page.getByLabel('Адрес').fill('Postfach 1234\n10115 Berlin');
  await page.getByRole('button', { name: 'Дальше' }).click();
  await page.locator('#w-subject').fill('Mobilfunkvertrag');
  await page.getByRole('button', { name: 'Дальше' }).click();
  await expect(page.getByTestId('write-sender')).toHaveText(/^Anna\S* \S+\nMusterstr\. 1\n10115 Berlin$/);
  await expect(page.getByTestId('write-recipient').locator('strong')).toHaveText('Jobcenter Berlin Mitte');
  await page.getByRole('button', { name: 'Всё верно, собрать письмо' }).click();
  await expect(page.getByTestId('german-text').getByTestId('recipient-name')).toHaveText('Jobcenter Berlin Mitte');
  await expect(page.getByTestId('german-text')).toContainText('Jobcenter Berlin Mitte\nPostfach 1234\n10115 Berlin\n\nDatum:');
});

test('кабинет: «Крайне важно!» третьей карточкой, контраст ≥ 4.5:1, «Золотые правила» на /app/rules', async ({ page, request }) => {
  const u = await createUser(request, 'k3011r', `Anna${letters()}`);
  await signedIn(page, u.token);

  // пустой кабинет: карточка тоже есть
  await page.goto('/app');
  await expect(page.getByTestId('important-card')).toBeVisible();

  await caseFromFixture(request, u.token);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/app');
  const card = page.getByTestId('important-card');
  await expect(card.getByRole('heading', { name: 'Крайне важно!' })).toBeVisible();
  const cards = page.locator('.cabinet-cards > *');
  await expect(cards).toHaveCount(3);
  const boxes = await Promise.all([0, 1, 2].map(async (i) => (await cards.nth(i).boundingBox())!));
  expect(Math.abs(boxes[0].y - boxes[2].y)).toBeLessThan(2); // три в ряд
  expect(boxes[2].x).toBeGreaterThan(boxes[1].x + boxes[1].width - 1);

  const contrast = await card.evaluate((el) => {
    const rgb = (c: string) => c.match(/\d+/g)!.slice(0, 3).map(Number);
    const lum = (c: number[]) => {
      const [r, g, b] = c.map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const bg = lum(rgb(getComputedStyle(el).backgroundColor));
    const fg = lum(rgb(getComputedStyle(el.querySelector('h3')!).color));
    return (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05);
  });
  expect(contrast).toBeGreaterThanOrEqual(4.5);

  await page.setViewportSize({ width: 390, height: 844 });
  const narrow = await Promise.all([0, 1, 2].map(async (i) => (await cards.nth(i).boundingBox())!));
  expect(narrow[2].y).toBeGreaterThan(narrow[1].y + narrow[1].height - 1); // на телефоне под двумя первыми
  expect(await noHScroll(page)).toBe(true);

  await card.getByRole('link', { name: 'Золотые правила' }).click();
  await expect(page).toHaveURL(/\/app\/rules$/);
  await expect(page.getByRole('heading', { name: 'Золотые правила переписки с ведомствами', level: 1 })).toBeVisible();
  const rules = page.getByTestId('golden-rules').locator('li');
  await expect(rules).toHaveCount(5);
  await expect(rules.first().locator('strong')).toHaveText('Следите за сроком.');
  await expect(page.getByText('Это общая информация, а не юридическая консультация.', { exact: false })).toBeVisible();
  // в меню нового пункта нет
  await page.getByTestId('cabinet-menu-button').click();
  await expect(page.getByTestId('cabinet-menu').getByRole('link', { name: /Золотые правила/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByTestId('rules-back').click();
  await expect(page).toHaveURL(/\/app$/);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/app/rules');
  await chooseLang(page, 'de');
  await expect(page.getByRole('heading', { name: 'Goldene Regeln für Briefe an Behörden', level: 1 })).toBeVisible();
  await expect(rules.nth(3).locator('strong')).toHaveText('Sichern Sie einen Nachweis.');
});

test('без горизонтальной прокрутки на 390, 768, 1280, 1440 px', async ({ page, request }) => {
  test.setTimeout(90_000); // 16 страниц, на каждой архив открывается заново
  const u = await createUser(request, 'k3011s', `Anna${letters()}`);
  await signedIn(page, u.token);
  for (const width of WIDTHS)
    for (const url of ['/', '/app', '/app/rules', '/app/profile']) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(url);
      await page.getByTestId('site-footer').waitFor();
      expect(await noHScroll(page), `${url} @ ${width}`).toBe(true);
    }
});
