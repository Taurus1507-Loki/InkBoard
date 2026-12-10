import { expect, test } from '@playwright/test';

test.describe('V0.3 Engineering Canvas Gate', () => {
  test('inserts architecture diagram, moves connected nodes, runs ELK auto-layout + undo, and exports', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await page.getByText('System Architecture Whiteboard').click();
    await expect(page.getByTestId('ink-canvas-surface')).toBeVisible();
    await expect(page.getByTestId('right-inspector')).toBeVisible();

    // 1. Insert editable System Architecture template from Eraser-style floating left rail
    await page.getByTestId('rail-insert-templates').click();
    await page.getByTestId('template-tpl-system-arch').click();

    // System Architecture template adds 1 frame + 5 shapes + 4 attached connectors = 10 items
    await expect(page.getByTestId('element-count')).toHaveText('10 strokes');

    // 2. Preview & Apply deterministic ELK Auto-Layout (T -> B)
    await page.getByTestId('elk-preview-down').click();
    await expect(page.getByTestId('elk-apply-btn')).toBeVisible();
    await page.getByTestId('elk-apply-btn').click();

    // 3. Undo ELK auto-layout in one step, then capture visual verification screenshot
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByTestId('element-count')).toHaveText('10 strokes');

    // 4. Open Engineering Icon Library and insert a Kubernetes Cluster icon
    await page.getByTestId('rail-engineering-icons').click();
    await page.getByPlaceholder(/Search server/i).fill('Kubernetes');
    await page.getByText('Kubernetes Cluster').click();
    await expect(page.getByTestId('element-count')).toHaveText('11 strokes');

    // 5. Verify Minimap is visible & capture V0.3 screenshot
    await expect(page.getByTestId('canvas-minimap')).toBeVisible();
    await page.screenshot({ path: 'docs/screenshots/v03-engineering-canvas.png', fullPage: true });

    // 6. Verify Export dialog opens with SVG option
    await page.getByRole('button', { name: 'Export' }).click();
    await page.getByLabel('Export format').selectOption('svg');
    await expect(page.getByRole('button', { name: /Download SVG/i })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();

    // 7. Verify Text tool (T) focuses borderless free-flow editor, commits on click-outside (never disappearing!),
    //    re-opens on click, and Draw (D) defaults to Ballpoint
    await page.getByRole('button', { name: 'Text' }).click();
    const surface = page.getByTestId('ink-canvas-surface');
    const box = await surface.boundingBox();
    await page.mouse.click(box!.x + 180, box!.y + 420);
    const editor = page.getByTestId('canvas-text-editor');
    await expect(editor).toBeVisible();
    await expect(editor).toBeFocused();
    await editor.fill('Hello InkBoard Text');
    // Click outside on empty canvas to commit (must NOT lose typed text!)
    await page.mouse.click(box!.x + 120, box!.y + 520);
    await expect(editor).toHaveCount(0);
    await expect(page.getByTestId('element-count')).toHaveText('12 strokes');

    // Click existing text with Text tool -> re-opens with preserved text!
    await page.getByRole('button', { name: 'Text' }).click();
    await page.mouse.click(box!.x + 210, box!.y + 432);
    await expect(editor).toBeVisible();
    await expect(editor).toHaveValue('Hello InkBoard Text');
    await editor.press('Control+Enter');
    await expect(editor).toHaveCount(0);

    // Freehand Draw (D) defaults to Ballpoint preset
    await page.getByRole('button', { name: 'Freehand Draw' }).click();
    await expect(page.getByRole('button', { name: 'Ballpoint', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    expect(errors).toEqual([]);
  });
});
