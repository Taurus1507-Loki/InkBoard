import { expect, test } from '@playwright/test';

test.describe('Phase 0 Foundation Smoke', () => {
  test('renders dashboard, toggles dark/light theme with persistence, and navigates without errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Local Workspace' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.getByRole('button', { name: /Switch to light theme/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    await page.getByRole('link', { name: 'Open Canvas' }).click();
    await expect(page.getByRole('heading', { name: /Editor Workspace/i })).toBeVisible();

    expect(errors).toEqual([]);
  });
});
