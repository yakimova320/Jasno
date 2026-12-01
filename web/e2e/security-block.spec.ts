import { expect } from '@playwright/test';
import { test } from './fixtures';

/*
 * UX 01.12 (#195): блок «Ваши данные под защитой» на главной сразу после трёх шагов.
 * Персиковый фон, акцент в заголовке (вариант B). Картинка загружается, заголовок и текст
 * с контрастом ≥ 4.5:1, без горизонтальной прокрутки.
 */
for (const width of [390, 1440]) {
  test(`блок защиты данных после шагов, ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const block = page.getByTestId('security');
    await expect(block.getByRole('heading', { name: 'Ваши письма видите только вы' })).toBeVisible();
    await expect(block.locator('li')).toHaveCount(3);

    // сразу после раздела «Как это работает в 3 шага?»
    const prevId = await block.evaluate((el) => el.previousElementSibling?.id);
    expect(prevId).toBe('how');

    const img = block.locator('img');
    await expect(img).toHaveAttribute('src', '/illustrations/Dataprotection.webp');
    expect(await img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);

    for (const selector of ['.security__title', '.security__lead']) {
      const contrast = await block.evaluate((el, sel) => {
        const rgb = (c: string) => c.match(/\d+/g)!.slice(0, 3).map(Number);
        const lum = (c: number[]) => {
          const [r, g, b] = c.map((v) => {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const bg = lum(rgb(getComputedStyle(el).backgroundColor));
        const fg = lum(rgb(getComputedStyle(el.querySelector(sel)!).color));
        return (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05);
      }, selector);
      expect(contrast, selector).toBeGreaterThanOrEqual(4.5);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test('блок защиты данных переведён на немецкий', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('jasno.lang', 'de'));
  await page.goto('/');
  await expect(page.getByTestId('security').getByRole('heading', { name: 'Ihre Briefe sehen nur Sie' })).toBeVisible();
});
