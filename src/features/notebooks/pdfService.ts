import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { CURRENT_SCHEMA_VERSION, createId, type Page } from '@/core/model';
import { db, type InkBoardDatabase } from '@/storage/local/db';
import { getAssetBlob, storeAssetBlob } from '@/storage/local/assetRepository';

// Configure local bundled PDF.js worker (zero external CDN requests, offline-safe)
if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

export interface ImportedPdfResult {
  assetId: string;
  pages: Page[];
}

export async function importPdfToNotebook(
  workspaceId: string,
  fileId: string,
  pdfBlob: Blob,
  existingPageCount: number,
  database: InkBoardDatabase = db,
): Promise<ImportedPdfResult> {
  const asset = await storeAssetBlob(workspaceId, pdfBlob, 'application/pdf', undefined, database);
  const bytes = new Uint8Array(await pdfBlob.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data: bytes });
  const pdfDoc = await loadingTask.promise;
  const now = Date.now();

  const pages: Page[] = [];
  for (let i = 0; i < pdfDoc.numPages; i++) {
    const pdfPage = await pdfDoc.getPage(i + 1);
    const viewport = pdfPage.getViewport({ scale: 1.5 });
    pages.push({
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId,
      order: existingPageCount + i,
      title: `PDF Page ${i + 1}`,
      bookmarked: false,
      kind: 'fixed',
      sizePreset: 'custom',
      width: Math.round(viewport.width),
      height: Math.round(viewport.height),
      orientation: viewport.width > viewport.height ? 'landscape' : 'portrait',
      template: 'blank',
      backgroundColor: '#ffffff',
      pdfAssetId: asset.id,
      pdfPageIndex: i,
      createdAt: now,
      updatedAt: now,
    });
  }

  await loadingTask.destroy();
  await database.pages.bulkPut(pages);
  return { assetId: asset.id, pages };
}

const pdfRenderCache = new Map<string, string>();

export async function renderPdfPageToDataUrl(
  assetId: string,
  pageIndex: number,
  renderScale = 1.5,
  database: InkBoardDatabase = db,
): Promise<string | null> {
  const cacheKey = `${assetId}:${pageIndex}:${renderScale}`;
  const cached = pdfRenderCache.get(cacheKey);
  if (cached) return cached;

  const blob = await getAssetBlob(assetId, database);
  if (!blob) return null;

  const bytes = new Uint8Array(await blob.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data: bytes });
  const pdfDoc = await loadingTask.promise;
  try {
    const pdfPage = await pdfDoc.getPage(pageIndex + 1);
    const viewport = pdfPage.getViewport({ scale: renderScale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    await pdfPage.render({ canvasContext: ctx, viewport, canvas }).promise;
    const dataUrl = canvas.toDataURL('image/png');
    if (pdfRenderCache.size > 24) {
      const oldestKey = pdfRenderCache.keys().next().value;
      if (oldestKey) pdfRenderCache.delete(oldestKey);
    }
    pdfRenderCache.set(cacheKey, dataUrl);
    return dataUrl;
  } finally {
    await loadingTask.destroy();
  }
}
