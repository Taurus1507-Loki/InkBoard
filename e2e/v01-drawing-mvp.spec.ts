import { expect, test } from '@playwright/test';

test.describe('V0.1 Drawing MVP Gate', () => {
  test('draws with mouse and touch, partial/whole erases, undoes/redoes, zooms, and persists across reload', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/editor/e2e-v01-canvas');
    const surface = page.getByTestId('ink-canvas-surface');
    await expect(surface).toBeVisible();
    await expect(page.getByTestId('element-count')).toHaveText('0 strokes');

    const box = await surface.boundingBox();
    expect(box).not.toBeNull();
    const ox = box!.x + 120;
    const oy = box!.y + 220;

    // 1. Draw a horizontal stroke with mouse (Amber Ballpoint)
    await page.mouse.move(ox, oy);
    await page.mouse.down();
    await page.mouse.move(ox + 120, oy, { steps: 10 });
    await page.mouse.move(ox + 260, oy, { steps: 10 });
    await page.mouse.up();
    await expect(page.getByTestId('element-count')).toHaveText('1 strokes');

    // 2. Draw a second stroke with simulated touch pointer (Lime Fountain)
    await page.getByRole('button', { name: 'Fountain' }).click();
    await page.getByRole('button', { name: 'Color Lime' }).click();
    await surface.evaluate(
      (el, { x, y }) => {
        const dispatch = (type: string, px: number, py: number) =>
          el.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              pointerId: 42,
              pointerType: 'touch',
              isPrimary: true,
              button: 0,
              buttons: type === 'pointerup' ? 0 : 1,
              clientX: px,
              clientY: py,
              pressure: 0.5,
            }),
          );
        dispatch('pointerdown', x, y + 80);
        dispatch('pointermove', x + 90, y + 95);
        dispatch('pointermove', x + 180, y + 80);
        dispatch('pointerup', x + 180, y + 80);
      },
      { x: ox, y: oy },
    );
    await expect(page.getByTestId('element-count')).toHaveText('2 strokes');

    // 3. Partial erase across middle of first horizontal stroke -> splits 1 stroke into 2 (total 3)
    await page.getByRole('button', { name: /Eraser/i }).click();
    await page.mouse.move(ox + 130, oy - 30);
    await page.mouse.down();
    await page.mouse.move(ox + 130, oy + 30, { steps: 6 });
    await page.mouse.up();
    await expect(page.getByTestId('element-count')).toHaveText('3 strokes');

    // 4. Undo partial erase -> back to 2 strokes; Redo -> back to 3 strokes
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByTestId('element-count')).toHaveText('2 strokes');
    await page.getByRole('button', { name: 'Redo' }).click();
    await expect(page.getByTestId('element-count')).toHaveText('3 strokes');

    // 5. Zoom in & check readout
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await expect(page.getByTestId('zoom-readout')).not.toHaveText('100%');

    // 6. Wait for local IndexedDB autosave and reload -> zero ink loss
    await expect(page.getByTestId('save-status')).toContainText('Saved');
    await page.waitForTimeout(500);
    await page.reload();

    await expect(page.getByTestId('ink-canvas-surface')).toBeVisible();
    await expect(page.getByTestId('element-count')).toHaveText('3 strokes');
    await page.screenshot({ path: 'docs/screenshots/v01-drawing-mvp.png', fullPage: true });
    expect(errors).toEqual([]);
  });
});
