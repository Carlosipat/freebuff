import { test, expect } from '@playwright/test';

test('dev server serves the app', async ({ page }) => {
  await page.goto('/');
  // The app should at least serve something
  const title = await page.title();
  console.log('Page title:', title);
  // Check that the body has content
  const bodyText = await page.textContent('body');
  expect(bodyText.length).toBeGreaterThan(0);
  console.log('Body length:', bodyText.length);
  // Check if the loading screen is visible (the triple dots animation)
  await expect(page.locator('.fixed.inset-0.bg-bg').first()).toBeVisible({ timeout: 10_000 });
});
