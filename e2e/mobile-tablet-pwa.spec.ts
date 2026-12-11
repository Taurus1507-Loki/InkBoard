import { expect, test } from '@playwright/test';

test.describe('Mobile & Tablet Personal PWA Ergonomics', () => {
  test('renders cleanly on phone (390x844) and tablet (820x1180) with touch draw/pan toggle and valid PWA PNG icons', async ({
    browser,
  }) => {
    // 1. Phone viewport check (390x844)
    const phoneCtx = await browser.newContext({
      baseURL: 'http://127.0.0.1:4173',
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const phonePage = await phoneCtx.newPage();
    const errors: string[] = [];
    phonePage.on('pageerror', (err) => errors.push(err.message));

    await phonePage.goto('/');
    await expect(phonePage.getByRole('button', { name: 'New File' })).toBeVisible();

    // Verify PWA PNG icons & manifest are served properly
    const icon192 = await phonePage.request.get('/icons/icon-192.png');
    expect(icon192.status()).toBe(200);
    const icon512 = await phonePage.request.get('/icons/icon-512.png');
    expect(icon512.status()).toBe(200);
    const appleIcon = await phonePage.request.get('/icons/apple-touch-icon.png');
    expect(appleIcon.status()).toBe(200);

    // Open mobile folders drawer & close cleanly
    await phonePage.getByRole('button', { name: 'Toggle workspace folders menu' }).click();
    const drawerAllFiles = phonePage
      .getByRole('navigation', { name: 'Workspace views' })
      .getByRole('button', { name: 'All Files' });
    await expect(drawerAllFiles).toBeVisible();
    await drawerAllFiles.click();

    // Open canvas on phone
    await phonePage.getByRole('link', { name: 'Open Canvas' }).click();
    const surface = phonePage.getByTestId('ink-canvas-surface');
    await expect(surface).toBeVisible();

    // Touch Draw / Pan toggle must be reachable on mobile/tablet (no longer hidden below xl!)
    const touchToggle = phonePage.getByRole('button', { name: 'Toggle finger drawing' });
    await expect(touchToggle).toBeVisible();
    await expect(touchToggle).toContainText('Touch: Draw');
    await touchToggle.click();
    await expect(touchToggle).toContainText('Touch: Pan');
    await touchToggle.click();
    await expect(touchToggle).toContainText('Touch: Draw');

    await phoneCtx.close();

    // 2. Tablet viewport check (820x1180 iPad Air portrait)
    const tabletCtx = await browser.newContext({
      baseURL: 'http://127.0.0.1:4173',
      viewport: { width: 820, height: 1180 },
      hasTouch: true,
    });
    const tabletPage = await tabletCtx.newPage();
    tabletPage.on('pageerror', (err) => errors.push(err.message));

    await tabletPage.goto('/editor/scratchpad');
    await expect(tabletPage.getByTestId('ink-canvas-surface')).toBeVisible();
    await expect(tabletPage.getByRole('button', { name: 'Toggle finger drawing' })).toBeVisible();

    // On tablet (>=768px), notebook pages sidebar opens automatically with live thumbnail & layout toggle
    await expect(tabletPage.getByTestId('page-thumb-1')).toBeVisible();
    await expect(tabletPage.getByTestId('page-mode-continuous')).toBeVisible();
    await expect(tabletPage.getByTestId('page-mode-single')).toBeVisible();

    await tabletCtx.close();
    expect(errors).toEqual([]);
  });
});
