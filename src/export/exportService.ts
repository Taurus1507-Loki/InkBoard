import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { CanvasElement, Page } from '@/core/model';
import { getStrokeSvgPath, unionBoxes } from '@/core/geometry';
import { getElementBBox } from '@/core/geometry/lasso';
import { readBlobAsArrayBuffer } from '@/storage/local/assetRepository';

export interface ExportOptions {
  background: 'solid' | 'transparent';
  backgroundColor: string;
  scale?: number;
  title?: string;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function hexToRgbUnit(hex: string): { r: number; g: number; b: number } {
  const cleaned = hex.replace('#', '').trim();
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0]! + cleaned[0]!, 16) / 255;
    const g = parseInt(cleaned[1]! + cleaned[1]!, 16) / 255;
    const b = parseInt(cleaned[2]! + cleaned[2]!, 16) / 255;
    return { r, g, b };
  }
  if (cleaned.length >= 6) {
    const r = parseInt(cleaned.slice(0, 2), 16) / 255;
    const g = parseInt(cleaned.slice(2, 4), 16) / 255;
    const b = parseInt(cleaned.slice(4, 6), 16) / 255;
    return { r, g, b };
  }
  return { r: 0.96, g: 0.62, b: 0.04 };
}

export function computeExportBounds(
  elements: CanvasElement[],
  page?: Page | null,
): { x: number; y: number; width: number; height: number } {
  if (page && page.kind === 'fixed') {
    return { x: 0, y: 0, width: page.width, height: page.height };
  }
  const boxes = elements.map(getElementBBox);
  const merged = unionBoxes(boxes);
  if (!merged) {
    return { x: 0, y: 0, width: page?.width ?? 1000, height: page?.height ?? 700 };
  }
  const pad = 32;
  return {
    x: merged[0] - pad,
    y: merged[1] - pad,
    width: Math.max(100, merged[2] - merged[0] + pad * 2),
    height: Math.max(100, merged[3] - merged[1] + pad * 2),
  };
}

export function exportElementsToSvg(
  elements: CanvasElement[],
  page: Page | null,
  options: ExportOptions,
): string {
  const bounds = computeExportBounds(elements, page);
  const sorted = [...elements].filter((e) => e.visible).sort((a, b) => a.zIndex - b.zIndex);
  const parts: string[] = [];

  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(bounds.width)}" height="${Math.round(bounds.height)}" viewBox="${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}">`,
  );

  if (page?.pdfAssetId) {
    parts.push(
      `<!-- Note: Base PDF background layer is omitted in pure vector SVG export; use Annotated PDF export to retain original PDF pages. -->`,
    );
  }

  if (options.background === 'solid') {
    parts.push(
      `<rect x="${bounds.x}" y="${bounds.y}" width="${bounds.width}" height="${bounds.height}" fill="${escapeXml(options.backgroundColor)}" />`,
    );
  }

  for (const el of sorted) {
    if (el.type === 'stroke') {
      const d = getStrokeSvgPath(el.points, el.strokeOptions);
      parts.push(
        `<path d="${d}" fill="${escapeXml(el.style.strokeColor)}" fill-opacity="${el.style.opacity}" />`,
      );
    } else if (el.type === 'text') {
      const { x, y, width, height, rotation } = el.transform;
      const rotAttr = rotation
        ? ` transform="rotate(${rotation} ${x + width / 2} ${y + height / 2})"`
        : '';
      if (rotAttr) parts.push(`<g${rotAttr}>`);
      if (el.style.fillColor && el.style.fillColor !== 'transparent') {
        parts.push(
          `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="4" fill="${escapeXml(el.style.fillColor)}" opacity="${el.style.opacity}" />`,
        );
      }
      const lines = el.content.split('\n');
      const lineStep = el.fontSize * el.lineHeight;
      const tspans = lines
        .map(
          (line, idx) =>
            `<tspan x="${x}" dy="${idx === 0 ? el.fontSize : lineStep}">${escapeXml(line)}</tspan>`,
        )
        .join('');
      const fontStyleAttr = el.italic ? ' font-style="italic"' : '';
      const decoParts = [el.underline ? 'underline' : '', el.strikethrough ? 'line-through' : '']
        .filter(Boolean)
        .join(' ');
      const decoAttr = decoParts ? ` text-decoration="${decoParts}"` : '';
      const lsAttr = el.letterSpacing ? ` letter-spacing="${el.letterSpacing}px"` : '';
      parts.push(
        `<text x="${x}" y="${y}" fill="${escapeXml(el.style.strokeColor)}" font-size="${el.fontSize}" font-weight="${el.fontWeight}"${fontStyleAttr}${decoAttr}${lsAttr} font-family="${escapeXml(el.fontFamily)}" opacity="${el.style.opacity}">${tspans}</text>`,
      );
      if (rotAttr) parts.push('</g>');
    } else if (el.type === 'shape') {
      const { x, y, width, height, rotation } = el.transform;
      const fill = el.style.fillColor || 'none';
      const stroke = el.style.strokeColor;
      const sw = el.style.strokeWidth;
      const rotAttr = rotation
        ? ` transform="rotate(${rotation} ${x + width / 2} ${y + height / 2})"`
        : '';
      if (rotAttr) parts.push(`<g${rotAttr}>`);
      if (el.shapeKind === 'ellipse') {
        parts.push(
          `<ellipse cx="${x + width / 2}" cy="${y + height / 2}" rx="${width / 2}" ry="${height / 2}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="${sw}" opacity="${el.style.opacity}" />`,
        );
      } else if (el.shapeKind === 'diamond') {
        const pts = `${x + width / 2},${y} ${x + width},${y + height / 2} ${x + width / 2},${y + height} ${x},${y + height / 2}`;
        parts.push(
          `<polygon points="${pts}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="${sw}" opacity="${el.style.opacity}" />`,
        );
      } else {
        const rx = el.style.cornerRadius ?? (el.shapeKind === 'rounded-rect' ? 10 : 0);
        parts.push(
          `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${rx}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="${sw}" opacity="${el.style.opacity}" />`,
        );
      }
      if (el.label) {
        parts.push(
          `<text x="${x + width / 2}" y="${y + height / 2 + 5}" text-anchor="middle" fill="${escapeXml(el.textColor ?? '#f8fafc')}" font-size="${el.fontSize ?? 14}" font-family="Inter, sans-serif">${escapeXml(el.label)}</text>`,
        );
      }
      if (rotAttr) parts.push('</g>');
    } else if (el.type === 'connector') {
      const pts = [el.startBinding.fallbackPoint, ...el.waypoints, el.endBinding.fallbackPoint];
      const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ');
      parts.push(
        `<path d="${d}" fill="none" stroke="${escapeXml(el.style.strokeColor)}" stroke-width="${el.style.strokeWidth}" opacity="${el.style.opacity}" />`,
      );
    }
  }

  parts.push('</svg>');
  return parts.join('\n');
}

export async function exportPageToPngBlob(
  elements: CanvasElement[],
  page: Page | null,
  options: ExportOptions,
  pdfBackgroundDataUrl?: string | null,
): Promise<Blob> {
  const bounds = computeExportBounds(elements, page);
  const requestedScale = options.scale ?? 2;
  const maxDim = 4096;
  const safeScale = Math.min(
    requestedScale,
    maxDim / Math.max(1, bounds.width),
    maxDim / Math.max(1, bounds.height),
  );

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bounds.width * safeScale));
  canvas.height = Math.max(1, Math.round(bounds.height * safeScale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize 2D export canvas.');

  ctx.scale(safeScale, safeScale);
  ctx.translate(-bounds.x, -bounds.y);

  if (options.background === 'solid') {
    ctx.fillStyle = options.backgroundColor;
    ctx.fillRect(bounds.x, bounds.y, bounds.width, bounds.height);
  }

  if (pdfBackgroundDataUrl) {
    await new Promise<void>((resolve) => {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, bounds.width, bounds.height);
        resolve();
      };
      img.onerror = () => resolve();
      img.src = pdfBackgroundDataUrl;
    });
  }

  const sorted = [...elements].filter((e) => e.visible).sort((a, b) => a.zIndex - b.zIndex);
  for (const el of sorted) {
    ctx.save();
    ctx.globalAlpha = el.style.opacity;
    if (el.type === 'stroke') {
      const path2d = new Path2D(getStrokeSvgPath(el.points, el.strokeOptions));
      ctx.fillStyle = el.style.strokeColor;
      ctx.fill(path2d);
    } else if (el.type === 'text') {
      ctx.fillStyle = el.style.strokeColor;
      ctx.font = `${el.fontWeight} ${el.fontSize}px ${el.fontFamily}`;
      const lines = el.content.split('\n');
      lines.forEach((line, i) => {
        ctx.fillText(line, el.transform.x, el.transform.y + el.fontSize * (i + 1) * el.lineHeight);
      });
    } else if (el.type === 'shape') {
      const { x, y, width, height } = el.transform;
      if (el.style.fillColor && el.style.fillColor !== 'transparent') {
        ctx.fillStyle = el.style.fillColor;
        ctx.fillRect(x, y, width, height);
      }
      ctx.strokeStyle = el.style.strokeColor;
      ctx.lineWidth = el.style.strokeWidth;
      ctx.strokeRect(x, y, width, height);
      if (el.label) {
        ctx.fillStyle = el.textColor ?? '#f8fafc';
        ctx.font = `${el.fontSize ?? 14}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(el.label, x + width / 2, y + height / 2 + 5);
      }
    }
    ctx.restore();
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('PNG export failed.'));
    }, 'image/png');
  });
}

/**
 * Exports a notebook to PDF bytes using pdf-lib.
 * When pages reference an imported PDF asset, loads the original PDF bytes and overlays
 * editable vector ink, shapes, and text annotations onto the exact matching pages.
 */
export async function exportNotebookToPdfBytes(
  pages: Page[],
  allElements: CanvasElement[],
  fetchAssetBlob: (assetId: string) => Promise<Blob | null>,
): Promise<Uint8Array> {
  const outDoc = await PDFDocument.create();
  const font = await outDoc.embedFont(StandardFonts.Helvetica);

  // Cache loaded source PDFDocuments by assetId
  const sourceDocs = new Map<string, PDFDocument>();

  for (const page of pages) {
    let pdfPage;
    let scaleX = 1;
    let scaleY = 1;

    if (page.pdfAssetId && typeof page.pdfPageIndex === 'number') {
      let srcDoc = sourceDocs.get(page.pdfAssetId);
      if (!srcDoc) {
        const blob = await fetchAssetBlob(page.pdfAssetId);
        if (blob) {
          srcDoc = await PDFDocument.load(await readBlobAsArrayBuffer(blob));
          sourceDocs.set(page.pdfAssetId, srcDoc);
        }
      }
      if (srcDoc && page.pdfPageIndex < srcDoc.getPageCount()) {
        const [copied] = await outDoc.copyPages(srcDoc, [page.pdfPageIndex]);
        if (copied) {
          pdfPage = outDoc.addPage(copied);
          const { width: pdfW, height: pdfH } = pdfPage.getSize();
          scaleX = pdfW / Math.max(1, page.width);
          scaleY = pdfH / Math.max(1, page.height);
        }
      }
    }

    if (!pdfPage) {
      pdfPage = outDoc.addPage([page.width, page.height]);
      const bg = hexToRgbUnit(page.backgroundColor || '#ffffff');
      pdfPage.drawRectangle({
        x: 0,
        y: 0,
        width: page.width,
        height: page.height,
        color: rgb(bg.r, bg.g, bg.b),
      });
    }

    const { height: pageHeight } = pdfPage.getSize();
    const pageEls = allElements
      .filter((e) => e.pageId === page.id && e.visible)
      .sort((a, b) => a.zIndex - b.zIndex);

    for (const el of pageEls) {
      const c = hexToRgbUnit(el.style.strokeColor);
      if (el.type === 'stroke') {
        const pts = el.points;
        for (let i = 0; i < pts.length - 1; i++) {
          const p1 = pts[i]!;
          const p2 = pts[i + 1]!;
          pdfPage.drawLine({
            start: { x: p1[0] * scaleX, y: pageHeight - p1[1] * scaleY },
            end: { x: p2[0] * scaleX, y: pageHeight - p2[1] * scaleY },
            thickness: Math.max(0.75, el.strokeOptions.size * ((scaleX + scaleY) / 2) * 0.7),
            color: rgb(c.r, c.g, c.b),
            opacity: el.style.opacity,
          });
        }
      } else if (el.type === 'text') {
        const lines = el.content.split('\n');
        const fontSize = Math.max(6, el.fontSize * scaleY);
        lines.forEach((line, idx) => {
          pdfPage.drawText(line, {
            x: el.transform.x * scaleX,
            y: pageHeight - (el.transform.y + el.fontSize * (idx + 1)) * scaleY,
            size: fontSize,
            font,
            color: rgb(c.r, c.g, c.b),
            opacity: el.style.opacity,
          });
        });
      } else if (el.type === 'shape') {
        pdfPage.drawRectangle({
          x: el.transform.x * scaleX,
          y: pageHeight - (el.transform.y + el.transform.height) * scaleY,
          width: el.transform.width * scaleX,
          height: el.transform.height * scaleY,
          borderColor: rgb(c.r, c.g, c.b),
          borderWidth: Math.max(1, el.style.strokeWidth * scaleX),
          opacity: el.style.opacity,
        });
      }
    }
  }

  return outDoc.save();
}

export function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
