import { expect, test } from '@playwright/test';

test.describe('V0.4 Code Diagrams & Technical Documentation Gate', () => {
  test('renders Mermaid flowchart/sequence, retains last valid preview on error, updates live doc embed, and reloads cleanly', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // 1. Open starter Technical Design Document (hybrid -> opens in split view!)
    await page.goto('/');
    await page.getByText('Technical Design Document').click();
    await expect(page.getByTestId('document-workspace')).toBeVisible();
    await expect(page.getByTestId('ink-canvas-surface')).toBeVisible();

    // 2. Open Mermaid Code Editor from Document panel
    await page.getByTestId('doc-new-mermaid-btn').click();
    await expect(page.getByTestId('mermaid-editor-modal')).toBeVisible();

    // Wait for initial Flowchart SVG to render
    await expect(page.getByTestId('mermaid-svg-preview').locator('svg')).toBeVisible({
      timeout: 15_000,
    });

    // 3. Introduce invalid syntax -> error banner appears AND last valid SVG is retained!
    await page.getByTestId('mermaid-source-textarea').fill('flowchart TD\n  A --???--> $$$ broken');
    await expect(page.getByTestId('mermaid-error-banner')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('mermaid-svg-preview').locator('svg')).toBeVisible();

    // 4. Switch to Sequence Request/Response example and save to canvas
    await page.getByLabel('Mermaid sample diagram').selectOption('sample-sequence');
    await expect(page.getByTestId('mermaid-error-banner')).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByTestId('mermaid-svg-preview').locator('svg')).toBeVisible();
    await page.getByTestId('mermaid-save-btn').click();

    // 5. Embed the newly created Mermaid diagram into the Technical Design Doc by stable ID
    const embedSelect = page.getByTestId('embed-diagram-select');
    const firstOptionVal = await embedSelect.locator('option').nth(1).getAttribute('value');
    expect(firstOptionVal).toBeTruthy();
    await embedSelect.selectOption(firstOptionVal!);

    const liveEmbed = page.getByTestId(`live-embed-${firstOptionVal}`);
    await expect(liveEmbed.locator('svg[id^="inkboard_mmd_"]')).toBeVisible();

    // 6. Edit Mermaid source via the live embed -> verify live preview updates!
    await liveEmbed.getByRole('button', { name: 'Edit Code' }).click();
    await page.getByTestId('mermaid-source-textarea').fill(`sequenceDiagram
    participant User
    participant LocalDB
    User->>LocalDB: LiveSyncUpdatedV2
    LocalDB-->>User: Confirmed`);
    await expect(page.getByTestId('mermaid-svg-preview')).toContainText('LiveSyncUpdatedV2', {
      timeout: 10_000,
    });
    await page.getByTestId('mermaid-save-btn').click();

    await expect(liveEmbed).toContainText('LiveSyncUpdatedV2');

    // 7. Capture screenshot & verify persistence across full reload
    await expect(page.getByTestId('save-status')).toContainText('Saved');
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'docs/screenshots/v04-code-diagrams-docs.png', fullPage: true });

    await page.reload();
    await expect(page.getByTestId('document-workspace')).toBeVisible();
    await expect(page.getByTestId(`live-embed-${firstOptionVal}`)).toContainText(
      'LiveSyncUpdatedV2',
    );

    expect(errors).toEqual([]);
  });
});
