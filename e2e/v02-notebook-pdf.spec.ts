import { expect, test } from '@playwright/test';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

test.describe('V0.2 Notebook & Multi-Page PDF Annotation Gate', () => {
  test('imports a 2-page PDF, annotates both pages, and restores editable annotations after reload', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // 1. Build a real 2-page PDF buffer in memory
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const p1 = pdfDoc.addPage([595, 842]);
    p1.drawText('InkBoard Sample Lecture PDF - Page 1', {
      x: 50,
      y: 760,
      size: 20,
      font,
      color: rgb(0.1, 0.2, 0.4),
    });
    const p2 = pdfDoc.addPage([595, 842]);
    p2.drawText('InkBoard Sample Lecture PDF - Page 2', {
      x: 50,
      y: 760,
      size: 20,
      font,
      color: rgb(0.1, 0.35, 0.2),
    });
    const pdfBytes = Buffer.from(await pdfDoc.save());

    // 2. Open dashboard -> verify starter files -> create new notebook
    await page.goto('/');
    await expect(page.getByText('Handwritten Study Notes')).toBeVisible();
    await page.getByRole('button', { name: 'New File' }).click();
    await page.getByPlaceholder(/Lecture 04/i).fill('PDF Study Pack');
    await page.getByRole('button', { name: /Create & Open/i }).click();

    const surface = page.getByTestId('ink-canvas-surface');
    await expect(surface).toBeVisible();

    // 3. Upload the 2-page PDF into the notebook
    await page.getByTestId('pdf-upload-input').setInputFiles({
      name: 'lecture-notes.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBytes,
    });

    // Wait for 3 pages total (initial page + 2 imported PDF pages)
    await expect(page.getByTestId('page-indicator')).toContainText('/ 3');

    // 4. Annotate PDF Page 1 with ink (centered inside the fixed PDF sheet)
    const box = await surface.boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;
    await page.mouse.move(cx - 60, cy - 40);
    await page.mouse.down();
    await page.mouse.move(cx + 60, cy - 30, { steps: 8 });
    await page.mouse.up();
    await expect(page.getByTestId('element-count')).toHaveText('1 strokes');

    // 5. Navigate to PDF Page 2 and annotate with Lime ink
    await page.getByRole('button', { name: 'Next page' }).click();
    await expect(page.getByTestId('page-indicator')).toHaveText('Page 3 / 3');
    await page.getByRole('button', { name: 'Color Lime' }).click();
    await page.mouse.move(cx - 50, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 70, cy + 20, { steps: 8 });
    await page.mouse.up();
    await expect(page.getByTestId('element-count')).toHaveText('1 strokes');

    // 6. Wait for local autosave -> Reload browser -> Verify PDF page & annotations restored!
    await expect(page.getByTestId('save-status')).toContainText('Saved');
    await page.waitForTimeout(500);
    await page.reload();

    await expect(page.getByTestId('ink-canvas-surface')).toBeVisible();
    await expect(page.getByTestId('page-indicator')).toHaveText('Page 3 / 3');
    await expect(page.getByTestId('element-count')).toHaveText('1 strokes');
    await page.screenshot({ path: 'docs/screenshots/v02-notebook-pdf.png', fullPage: true });

    // Switch back to PDF Page 1 and confirm its annotation is also restored!
    await page.getByRole('button', { name: 'Previous page' }).click();
    await expect(page.getByTestId('page-indicator')).toHaveText('Page 2 / 3');
    await expect(page.getByTestId('element-count')).toHaveText('1 strokes');

    expect(errors).toEqual([]);
  });
});
