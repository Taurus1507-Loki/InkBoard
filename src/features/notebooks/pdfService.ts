import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { CURRENT_SCHEMA_VERSION, createId, type Page } from '@/core/model';
import {
  groupPdfTextRunsIntoLines,
  type PdfTextBlock,
  type RawPdfTextRun,
} from '@/core/geometry';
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

const pdfTextBlocksCache = new Map<string, PdfTextBlock[]>();

/**
 * Extracts typed (non-scanned) text lines and exact page-local bounding boxes from a PDF page
 * using PDF.js getTextContent() — 100% deterministic, offline, zero AI/OCR.
 */
export async function extractPdfPageTextBlocks(
  assetId: string,
  pageIndex: number,
  pageWidth: number,
  pageHeight: number,
  database: InkBoardDatabase = db,
): Promise<PdfTextBlock[]> {
  const cacheKey = `${assetId}:${pageIndex}:${Math.round(pageWidth)}x${Math.round(pageHeight)}`;
  const cached = pdfTextBlocksCache.get(cacheKey);
  if (cached) return cached;

  const blob = await getAssetBlob(assetId, database);
  if (!blob) return [];

  const bytes = new Uint8Array(await blob.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data: bytes });
  const pdfDoc = await loadingTask.promise;
  try {
    const pdfPage = await pdfDoc.getPage(pageIndex + 1);
    const baseViewport = pdfPage.getViewport({ scale: 1 });
    const scaleX = baseViewport.width > 0 ? pageWidth / baseViewport.width : 1.5;
    const scaleY = baseViewport.height > 0 ? pageHeight / baseViewport.height : 1.5;
    const viewport = pdfPage.getViewport({ scale: scaleX });

    const textContent = await pdfPage.getTextContent();
    const styles = (textContent.styles ?? {}) as Record<
      string,
      { fontFamily?: string; ascent?: number; descent?: number }
    >;

    const runs: RawPdfTextRun[] = [];
    for (const rawItem of textContent.items) {
      if (!('str' in rawItem) || typeof rawItem.str !== 'string' || rawItem.str.trim().length === 0) {
        continue;
      }
      const tx = pdfjsLib.Util.transform(viewport.transform, rawItem.transform);
      const fontSize = Math.max(8, Math.hypot(tx[2] ?? 0, tx[3] ?? 0) || Math.hypot(tx[0] ?? 0, tx[1] ?? 0) || 14);
      const x = tx[4] ?? 0;
      const baselineY = tx[5] ?? 0;
      const y = baselineY - fontSize * 0.85;
      const width = Math.max(6, (rawItem.width || 0) * scaleX);
      const height = Math.max(fontSize * 1.2, (rawItem.height || 0) * scaleY);
      const styleEntry = rawItem.fontName ? styles[rawItem.fontName] : undefined;

      runs.push({
        str: rawItem.str,
        x,
        y,
        width,
        height,
        fontSize,
        fontName: rawItem.fontName,
        fontFamilyHint: styleEntry?.fontFamily,
      });
    }

    const blocks = groupPdfTextRunsIntoLines(runs);
    if (pdfTextBlocksCache.size > 48) {
      const oldest = pdfTextBlocksCache.keys().next().value;
      if (oldest) pdfTextBlocksCache.delete(oldest);
    }
    pdfTextBlocksCache.set(cacheKey, blocks);
    return blocks;
  } catch {
    return [];
  } finally {
    await loadingTask.destroy();
  }
}

/**
 * Samples the 4 outer corners around a PDF text block from the rendered PDF page image
 * so the background mask matches colored banners/tables as well as white paper.
 */
export async function samplePdfBlockBackgroundColor(
  pdfDataUrl: string | null,
  block: { x: number; y: number; width: number; height: number },
  pageWidth: number,
  pageHeight: number,
  fallbackColor = '#ffffff',
): Promise<{ maskColor: string; inkColor: string }> {
  const defaultResult = { maskColor: fallbackColor, inkColor: '#0f172a' };
  if (!pdfDataUrl || typeof document === 'undefined') return defaultResult;
  try {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const i = new window.Image();
      i.onload = () => resolve(i);
      i.onerror = () => resolve(null);
      i.src = pdfDataUrl;
    });
    if (!img || img.naturalWidth === 0 || img.naturalHeight === 0) return defaultResult;
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return defaultResult;
    ctx.drawImage(img, 0, 0);

    const sx = img.naturalWidth / Math.max(1, pageWidth);
    const sy = img.naturalHeight / Math.max(1, pageHeight);
    const samplePts = [
      { x: Math.max(0, Math.min(img.naturalWidth - 1, Math.round((block.x - 2) * sx))), y: Math.max(0, Math.min(img.naturalHeight - 1, Math.round((block.y - 2) * sy))) },
      { x: Math.max(0, Math.min(img.naturalWidth - 1, Math.round((block.x + block.width + 2) * sx))), y: Math.max(0, Math.min(img.naturalHeight - 1, Math.round((block.y - 2) * sy))) },
      { x: Math.max(0, Math.min(img.naturalWidth - 1, Math.round((block.x - 2) * sx))), y: Math.max(0, Math.min(img.naturalHeight - 1, Math.round((block.y + block.height + 2) * sy))) },
      { x: Math.max(0, Math.min(img.naturalWidth - 1, Math.round((block.x + block.width + 2) * sx))), y: Math.max(0, Math.min(img.naturalHeight - 1, Math.round((block.y + block.height + 2) * sy))) },
    ];

    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    for (const pt of samplePts) {
      const data = ctx.getImageData(pt.x, pt.y, 1, 1).data;
      rSum += data[0] ?? 255;
      gSum += data[1] ?? 255;
      bSum += data[2] ?? 255;
    }
    const r = Math.round(rSum / samplePts.length);
    const g = Math.round(gSum / samplePts.length);
    const b = Math.round(bSum / samplePts.length);
    const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return {
      maskColor: hex,
      inkColor: luminance < 0.45 ? '#f8fafc' : '#0f172a',
    };
  } catch {
    return defaultResult;
  }
}
