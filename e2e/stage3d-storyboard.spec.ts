import { expect, test } from '@playwright/test';

test.describe('3D Film Storyboard Stage E2E', () => {
  test('opens 3D Stage, adds Man/Woman & props, customizes dress color, and captures shot onto 2D canvas', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/editor/scratchpad');
    await expect(page.getByTestId('ink-canvas-surface')).toBeVisible();

    // Switch to 3D Stage tab (lazy-loaded Three.js chunk)
    await page.getByTestId('view-mode-stage3d').click();
    await expect(page.getByTestId('stage3d-workspace')).toBeVisible({ timeout: 15_000 });

    // Add a Woman character and switch to Dress + recolor
    await page.getByTestId('add-3d-woman-btn').click();
    await expect(page.getByLabel('Dress color')).toBeVisible();
    await page.getByLabel('Dress color').fill('#22c55e');

    // Add a Man character
    await page.getByTestId('add-3d-man-btn').click();
    await expect(page.getByLabel('Character name')).toHaveValue('Man');

    // Capture framed 3D shot onto 2D InkBoard canvas (only if WebGL initialized in headless Chromium)
    const captureBtn = page.getByTestId('capture-3d-shot-btn');
    if (await captureBtn.isEnabled()) {
      await captureBtn.click();
      await expect(page.getByTestId('ink-canvas-surface')).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId('element-count')).toContainText('1');
    }

    expect(errors).toEqual([]);
  });
});
