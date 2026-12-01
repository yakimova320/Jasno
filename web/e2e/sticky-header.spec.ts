import { expect } from '@playwright/test';
import { test } from './fixtures';

/*
 * UX 01.12 (#194): шапка главной остаётся вверху при прокрутке,
 * якорь «Как это работает» не прячется под ней. Ширина 390 и 1440 px.
 */
for (const width of [390, 1440]) {
  test(`шапка закреплена при прокрутке, ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    const bar = page.getByTestId('topbar');
    await expect(bar).toBeVisible();
    await expect(bar).not.toHaveClass(/topbar-wrap--scrolled/);

    await page.mouse.wheel(0, 2000);
    await expect(bar).toHaveClass(/topbar-wrap--scrolled/);
    const box = await bar.boundingBox();
    expect(box?.y).toBe(0);
    await expect(page.getByRole('link', { name: 'Ja!sno, на главную' })).toBeInViewport();

    // якорь: заголовок раздела ниже шапки, а не под ней
    await page.evaluate(() => document.getElementById('how')?.scrollIntoView());
    const barBottom = (await bar.boundingBox())!.height;
    const heading = await page.locator('#how-title').boundingBox();
    expect(heading!.y).toBeGreaterThanOrEqual(barBottom);
  });
}
