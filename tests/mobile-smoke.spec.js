// @ts-check
const { test, expect } = require('@playwright/test');

test('mobile smoke test', async ({ page }) => {
  /** @type {string[]} */
  const consoleErrors = [];
  /** @type {string[]} */
  const pageErrors = [];

  page.on('console', msg => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  page.on('pageerror', err => {
    pageErrors.push(err.message);
  });

  // 1. Opens home (/)
  await page.goto('/');
  await page.waitForLoadState('domcontentloaded');

  // 2. Verifies no console errors or page errors
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);

  // 3. Verifies no horizontal overflow
  const hasHorizontalOverflow = await page.evaluate(() => {
    return document.documentElement.scrollWidth > window.innerWidth;
  });
  expect(hasHorizontalOverflow).toBe(false);

  // 4. Verifies a visible navigation element / header is visible
  const headerElem = page.locator('header').first();
  await expect(headerElem).toBeVisible();
});
