import { expect, test } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

test.describe('V0.5 Offline PWA, Fresh-Browser Restore & Performance Benchmarks Gate', () => {
  test('exports full backup zip and restores cleanly in a brand-new browser context', async ({
    browser,
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // 1. Create a distinctive notebook with ink in Browser Context A
    await page.goto('/');
    await page.getByRole('button', { name: 'New File' }).click();
    await page.getByPlaceholder(/Lecture 04/i).fill('Backup Integrity Notebook');
    await page.getByRole('button', { name: /Create & Open/i }).click();

    const surface = page.getByTestId('ink-canvas-surface');
    await expect(surface).toBeVisible();
    const box = await surface.boundingBox();
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;
    await page.mouse.move(cx - 60, cy - 20);
    await page.mouse.down();
    await page.mouse.move(cx + 60, cy + 20, { steps: 8 });
    await page.mouse.up();
    await expect(page.getByTestId('element-count')).toHaveText('1 strokes');
    await expect(page.getByTestId('save-status')).toContainText('Saved');
    await page.waitForTimeout(500);

    // 2. Navigate back to Dashboard and download full workspace backup (.zip)
    await page.getByRole('link', { name: 'Back to Dashboard' }).click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('backup-export-btn').click();
    const download = await downloadPromise;
    const savedZipPath = path.join('test-results', 'v05-workspace-backup.zip');
    await fs.mkdir('test-results', { recursive: true });
    await download.saveAs(savedZipPath);

    // 3. Open a completely fresh empty Browser Context B and restore the backup
    const freshContext = await browser.newContext();
    const freshPage = await freshContext.newPage();
    await freshPage.goto('http://127.0.0.1:4173/');
    await expect(freshPage.getByTestId('backup-restore-btn')).toBeVisible();

    await freshPage.getByTestId('backup-restore-input').setInputFiles(savedZipPath);
    await expect(freshPage.getByTestId('backup-notice')).toContainText(/Restored/i);
    await expect(freshPage.getByText('Backup Integrity Notebook')).toBeVisible();

    await freshPage.getByText('Backup Integrity Notebook').click();
    await expect(freshPage.getByTestId('element-count')).toHaveText('1 strokes');

    await freshContext.close();
    expect(errors).toEqual([]);
  });

  test('boots and reopens local files cleanly while 100% offline via PWA service worker', async ({
    context,
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByText('Handwritten Study Notes')).toBeVisible();

    // Wait for PWA Service Worker to activate and cache assets
    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.ready;
      }
    });
    await page.waitForTimeout(800);

    // Switch context completely offline and reload!
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });

    await expect(page.getByTestId('network-status')).toContainText(/Offline Mode/i);
    await expect(page.getByText('Handwritten Study Notes')).toBeVisible();

    await page.getByText('Handwritten Study Notes').click();
    await expect(page.getByTestId('ink-canvas-surface')).toBeVisible();
    await page.screenshot({ path: 'docs/screenshots/v05-offline-pwa.png', fullPage: true });
    await context.setOffline(false);
  });

  test('benchmarks 2,000 objects + 10,000 stroke points pan/zoom and live ink responsiveness', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByText('Handwritten Study Notes')).toBeVisible();

    // Seed a heavy benchmark whiteboard (2,000 shapes + 100 strokes x 100 points = 10,000 stroke points)
    await page.evaluate(async () => {
      const req = indexedDB.open('InkBoardStudioDB');
      const db = await new Promise<IDBDatabase>((res, rej) => {
        req.onsuccess = () => res(req.result);
        req.onerror = () => rej(req.error);
      });
      const now = Date.now();
      const fileId = 'perf-benchmark-2k-10k';
      const pageId = 'perf-page-1';

      const tx = db.transaction(['files', 'pages', 'elements'], 'readwrite');
      tx.objectStore('files').put({
        id: fileId,
        schemaVersion: 1,
        workspaceId: 'ws-local-default',
        folderId: null,
        title: 'Perf Benchmark 2k+10k',
        mode: 'whiteboard',
        tags: ['benchmark'],
        pinned: false,
        archived: false,
        activePageId: pageId,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      });
      tx.objectStore('pages').put({
        id: pageId,
        schemaVersion: 1,
        fileId,
        order: 0,
        title: 'Perf Page',
        bookmarked: false,
        kind: 'infinite',
        sizePreset: 'A4',
        width: 1400,
        height: 900,
        orientation: 'landscape',
        template: 'dark',
        backgroundColor: '#1b1c1e',
        createdAt: now,
        updatedAt: now,
      });

      const elStore = tx.objectStore('elements');
      // 2,000 simple vector shapes arranged in a 50x40 grid
      for (let i = 0; i < 2000; i++) {
        const col = i % 50;
        const row = Math.floor(i / 50);
        elStore.put({
          id: `perf-shape-${i}`,
          schemaVersion: 1,
          fileId,
          pageId,
          parentId: null,
          type: 'shape',
          shapeKind: 'rectangle',
          label: `N${i}`,
          ports: [{ id: 'top', side: 'top', offset: 0.5 }],
          zIndex: i + 1,
          locked: false,
          visible: true,
          transform: { x: col * 140, y: row * 90, width: 100, height: 54, rotation: 0, scaleX: 1, scaleY: 1 },
          style: { strokeColor: '#3b82f6', fillColor: 'rgba(37,99,235,0.12)', strokeWidth: 1.5, opacity: 1 },
          createdAt: now,
          updatedAt: now,
        });
      }

      // 100 strokes x 100 points = 10,000 stroke points
      for (let s = 0; s < 100; s++) {
        const pts: Array<[number, number, number]> = [];
        const baseX = (s % 10) * 180;
        const baseY = Math.floor(s / 10) * 100;
        for (let p = 0; p < 100; p++) {
          pts.push([baseX + p * 1.4, baseY + Math.sin(p * 0.2) * 16, 0.5]);
        }
        elStore.put({
          id: `perf-stroke-${s}`,
          schemaVersion: 1,
          fileId,
          pageId,
          parentId: null,
          type: 'stroke',
          tool: 'ballpoint',
          zIndex: 2001 + s,
          locked: false,
          visible: true,
          points: pts,
          strokeOptions: { size: 4, thinning: 0.15, smoothing: 0.5, streamline: 0.5, simulatePressure: true },
          bbox: [baseX - 4, baseY - 20, baseX + 145, baseY + 20],
          transform: { x: baseX - 4, y: baseY - 20, width: 149, height: 40, rotation: 0, scaleX: 1, scaleY: 1 },
          style: { strokeColor: '#f59e0b', fillColor: 'transparent', strokeWidth: 4, opacity: 1 },
          createdAt: now,
          updatedAt: now,
        });
      }

      await new Promise<void>((res, rej) => {
        tx.oncomplete = () => res();
        tx.onerror = () => rej(tx.error);
      });
      db.close();
    });

    const t0 = Date.now();
    await page.goto('/editor/perf-benchmark-2k-10k');
    await expect(page.getByTestId('element-count')).toHaveText('2100 strokes', { timeout: 15_000 });
    const loadMs = Date.now() - t0;

    // Measure 20 rAF frames while zooming in/out on the 2,100-element (2k shapes + 10k stroke pts) scene
    const surface = page.getByTestId('ink-canvas-surface');
    const box = await surface.boundingBox();
    const frameMeasurePromise = page.evaluate(
      () =>
        new Promise<{ avgMs: number; maxMs: number; frames: number }>((resolve) => {
          const deltas: number[] = [];
          let last = performance.now();
          const tick = (now: number) => {
            deltas.push(now - last);
            last = now;
            if (deltas.length < 20) requestAnimationFrame(tick);
            else {
              const avgMs = deltas.reduce((a, b) => a + b, 0) / deltas.length;
              const maxMs = Math.max(...deltas);
              resolve({ avgMs: Number(avgMs.toFixed(2)), maxMs: Number(maxMs.toFixed(2)), frames: deltas.length });
            }
          };
          requestAnimationFrame(tick);
        }),
    );

    for (let i = 0; i < 6; i++) {
      await page.mouse.move(box!.x + 300 + i * 25, box!.y + 260);
      await page.mouse.wheel(0, i % 2 === 0 ? -120 : 120);
    }
    const perf = await frameMeasurePromise;
    console.log(
      `[V0.5 BENCHMARK] 2,000 shapes + 10,000 stroke pts | loadMs=${loadMs}ms | pan/zoom avgFrameMs=${perf.avgMs}ms | maxFrameMs=${perf.maxMs}ms`,
    );

    expect(loadMs).toBeLessThan(10_000);
    expect(perf.avgMs).toBeLessThan(150);
  });
});
