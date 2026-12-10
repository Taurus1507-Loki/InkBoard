import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { CanvasElement, Page, Point2D, ShapeElement, TextElement } from '@/core/model';
import {
  computeConnectorPoints,
  getStrokeSvgPath,
  isCanvasLight,
  resolveAdaptiveColor,
  resolveConnectorEndpoints,
  unionBoxes,
} from '@/core/geometry';
import { getElementBBox } from '@/core/geometry/lasso';
import { readBlobAsArrayBuffer } from '@/storage/local/assetRepository';

export interface ExportOptions {
  background: 'solid' | 'transparent';
  backgroundColor: string;
  scale?: number;
  title?: string;
  theme?: 'dark' | 'light';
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

function sanitizeWinAnsiText(text: string): string {
  // StandardFonts.Helvetica in pdf-lib only encodes WinAnsi characters (fallback path in jsdom/Node)
  return text
    .replace(/•/g, '-')
    .replace(/☐/g, '[ ]')
    .replace(/☑/g, '[x]')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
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

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawPaperTemplate2D(ctx: CanvasRenderingContext2D, page: Page): void {
  if (page.pdfAssetId || page.kind !== 'fixed') return;
  const isDark = page.backgroundColor === '#1b1c1e';
  const lineColor = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.12)';
  const dotColor = isDark ? 'rgba(255,255,255,0.24)' : 'rgba(15,23,42,0.20)';
  const accentMargin = isDark ? 'rgba(245,158,11,0.38)' : 'rgba(239,68,68,0.35)';
  const spacing = 32;

  ctx.save();
  if (page.template === 'ruled' || page.template === 'dark-ruled') {
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 1;
    for (let y = 72; y < page.height - 24; y += spacing) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(page.width, y);
      ctx.stroke();
    }
    ctx.strokeStyle = accentMargin;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(88, 0);
    ctx.lineTo(88, page.height);
    ctx.stroke();
  } else if (page.template === 'grid' || page.template === 'dark-grid') {
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 1;
    for (let x = spacing; x < page.width; x += spacing) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, page.height);
      ctx.stroke();
    }
    for (let y = spacing; y < page.height; y += spacing) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(page.width, y);
      ctx.stroke();
    }
  } else if (page.template === 'dotted' || page.template === 'dark-dotted') {
    ctx.fillStyle = dotColor;
    for (let x = spacing; x < page.width; x += spacing) {
      for (let y = spacing; y < page.height; y += spacing) {
        ctx.beginPath();
        ctx.arc(x, y, 1.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (page.template === 'cornell') {
    const cueX = Math.round(page.width * 0.28);
    const headerY = 96;
    const summaryY = Math.round(page.height * 0.82);
    ctx.strokeStyle = accentMargin;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, headerY);
    ctx.lineTo(page.width, headerY);
    ctx.moveTo(cueX, headerY);
    ctx.lineTo(cueX, summaryY);
    ctx.moveTo(0, summaryY);
    ctx.lineTo(page.width, summaryY);
    ctx.stroke();

    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 1;
    for (let y = headerY + spacing; y < summaryY; y += spacing) {
      ctx.beginPath();
      ctx.moveTo(cueX, y);
      ctx.lineTo(page.width, y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawShape2D(
  ctx: CanvasRenderingContext2D,
  el: ShapeElement,
  lightCanvas: boolean,
): void {
  const { x, y, width, height, rotation } = el.transform;
  const strokeColor = resolveAdaptiveColor(el.style.strokeColor, lightCanvas);
  const hasFill = Boolean(el.style.fillColor && el.style.fillColor !== 'transparent');
  const labelColor =
    el.shapeKind === 'sticky'
      ? '#1e293b'
      : resolveAdaptiveColor(el.textColor ?? '#f8fafc', lightCanvas);

  ctx.save();
  ctx.translate(x + width / 2, y + height / 2);
  if (rotation) ctx.rotate((rotation * Math.PI) / 180);
  ctx.translate(-width / 2, -height / 2);

  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = el.style.strokeWidth;
  if (el.style.dash && el.style.dash.length > 0) {
    ctx.setLineDash(el.style.dash);
  }
  if (hasFill) {
    ctx.fillStyle = el.style.fillColor;
  }

  if (el.shapeKind === 'ellipse') {
    ctx.beginPath();
    ctx.ellipse(width / 2, height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
    if (hasFill) ctx.fill();
    ctx.stroke();
  } else if (el.shapeKind === 'diamond') {
    ctx.beginPath();
    ctx.moveTo(width / 2, 0);
    ctx.lineTo(width, height / 2);
    ctx.lineTo(width / 2, height);
    ctx.lineTo(0, height / 2);
    ctx.closePath();
    if (hasFill) ctx.fill();
    ctx.stroke();
  } else if (el.shapeKind === 'triangle') {
    ctx.beginPath();
    ctx.moveTo(width / 2, 0);
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    if (hasFill) ctx.fill();
    ctx.stroke();
  } else if (el.shapeKind === 'cylinder') {
    const capRy = Math.min(16, height * 0.2);
    ctx.beginPath();
    ctx.rect(0, capRy, width, Math.max(4, height - capRy * 2));
    if (hasFill) ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(width / 2, height - capRy, width / 2, capRy, 0, 0, Math.PI * 2);
    if (hasFill) ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(width / 2, capRy, width / 2, capRy, 0, 0, Math.PI * 2);
    if (hasFill) ctx.fill();
    ctx.stroke();
  } else if (el.shapeKind === 'cloud') {
    const rx = width * 0.25;
    const ry = height * 0.28;
    ctx.beginPath();
    ctx.moveTo(width * 0.25, height * 0.85);
    ctx.bezierCurveTo(0, height * 0.85, 0, height * 0.4, rx, height * 0.4);
    ctx.bezierCurveTo(rx, 0, width * 0.72, 0, width * 0.74, height * 0.35);
    ctx.bezierCurveTo(width, height * 0.35, width, height * 0.85, width * 0.78, height * 0.85);
    ctx.closePath();
    if (hasFill) ctx.fill();
    ctx.stroke();
    void ry;
  } else {
    const radius =
      el.style.cornerRadius ?? (el.shapeKind === 'rounded-rect' || el.shapeKind === 'sticky' ? 10 : 4);
    traceRoundedRect(ctx, 0, 0, width, height, radius);
    if (hasFill) ctx.fill();
    ctx.stroke();
    if (el.shapeKind === 'swimlane') {
      ctx.beginPath();
      ctx.moveTo(0, 28);
      ctx.lineTo(width, 28);
      ctx.stroke();
    }
  }

  if (el.label) {
    ctx.setLineDash([]);
    ctx.fillStyle = labelColor;
    if (el.shapeKind === 'sticky') {
      const fontSize = el.fontSize ?? 16;
      ctx.font = `500 ${fontSize}px 'Excalifont', 'Segoe Print', cursive`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const pad = 12;
      const wrapped = wrapCanvasTextLines(ctx, el.label, Math.max(24, width - pad * 2));
      const lineStep = fontSize * 1.4;
      wrapped.forEach((line, idx) => {
        ctx.fillText(line, pad, pad + idx * lineStep);
      });
    } else {
      const fontSize = el.fontSize ?? 13;
      ctx.font = `600 ${fontSize}px Inter, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const labelLines = el.label.split('\n');
      const lineStep = fontSize * 1.3;
      const startY =
        el.shapeKind === 'swimlane'
          ? 14
          : height / 2 - ((labelLines.length - 1) * lineStep) / 2;
      labelLines.forEach((line, idx) => {
        ctx.fillText(line, width / 2, startY + idx * lineStep, Math.max(20, width - 16));
      });
    }
  }
  ctx.restore();
}

function drawArrowhead2D(
  ctx: CanvasRenderingContext2D,
  from: Point2D,
  to: Point2D,
  color: string,
  size = 11,
): void {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  ctx.save();
  ctx.translate(to.x, to.y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-size, -size * 0.45);
  ctx.lineTo(-size * 0.82, 0);
  ctx.lineTo(-size, size * 0.45);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function wrapCanvasTextLines(
  ctx: CanvasRenderingContext2D,
  content: string,
  maxLineWidth: number,
): string[] {
  const out: string[] = [];
  for (const para of content.split('\n')) {
    if (!para) {
      out.push('');
      continue;
    }
    if (ctx.measureText(para).width <= maxLineWidth) {
      out.push(para);
      continue;
    }
    const words = para.split(/(\s+)/);
    let current = '';
    for (const token of words) {
      const candidate = current + token;
      if (current && ctx.measureText(candidate).width > maxLineWidth) {
        out.push(current.trimEnd());
        current = token.trimStart();
      } else {
        current = candidate;
      }
    }
    if (current.length > 0) out.push(current);
  }
  return out;
}

function drawTextWithLetterSpacing(
  ctx: CanvasRenderingContext2D,
  line: string,
  x: number,
  y: number,
  letterSpacing: number,
): number {
  if (!letterSpacing) {
    ctx.fillText(line, x, y);
    return ctx.measureText(line).width;
  }
  let curX = x;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    ctx.fillText(ch, curX, y);
    curX += ctx.measureText(ch).width + letterSpacing;
  }
  return Math.max(0, curX - x - letterSpacing);
}

function drawText2D(
  ctx: CanvasRenderingContext2D,
  el: TextElement,
  page: Page | null,
  lightCanvas: boolean,
): void {
  const { x, y, width: rawW, height: rawH, rotation } = el.transform;
  const maxPageWidth =
    page?.kind === 'fixed' ? Math.max(60, page.width - x - 20) : undefined;
  const width = maxPageWidth !== undefined ? Math.min(Math.max(40, rawW), maxPageWidth) : Math.max(40, rawW);
  const height = Math.max(28, rawH);
  const pad = 6;
  const effectiveColor = resolveAdaptiveColor(el.style.strokeColor, lightCanvas);
  const hasHighlight = Boolean(el.style.fillColor && el.style.fillColor !== 'transparent');
  const letterSpacing = el.letterSpacing ?? 0;

  ctx.save();
  ctx.translate(x + width / 2, y + height / 2);
  if (rotation) ctx.rotate((rotation * Math.PI) / 180);
  ctx.translate(-width / 2, -height / 2);

  if (hasHighlight) {
    ctx.fillStyle = el.style.fillColor;
    traceRoundedRect(ctx, 0, 0, width, height, 6);
    ctx.fill();
  }

  ctx.fillStyle = effectiveColor;
  ctx.strokeStyle = effectiveColor;
  ctx.font = `${el.italic ? 'italic ' : ''}${el.fontWeight} ${el.fontSize}px ${el.fontFamily}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  const contentW = Math.max(24, width - pad * 2);
  const wrappedLines = wrapCanvasTextLines(ctx, el.content, contentW);
  const lineStep = el.fontSize * el.lineHeight;

  wrappedLines.forEach((line, idx) => {
    const lineY = pad + idx * lineStep;
    const rawLineW =
      ctx.measureText(line).width + Math.max(0, line.length - 1) * letterSpacing;
    let drawX = pad;
    if (el.align === 'center') {
      drawX = pad + Math.max(0, (contentW - rawLineW) / 2);
    } else if (el.align === 'right') {
      drawX = pad + Math.max(0, contentW - rawLineW);
    }
    const renderedW = drawTextWithLetterSpacing(ctx, line, drawX, lineY, letterSpacing);

    if (renderedW > 0 && (el.underline || el.strikethrough)) {
      ctx.lineWidth = Math.max(1, el.fontSize * 0.065);
      if (el.underline) {
        const uy = lineY + el.fontSize * 1.05;
        ctx.beginPath();
        ctx.moveTo(drawX, uy);
        ctx.lineTo(drawX + renderedW, uy);
        ctx.stroke();
      }
      if (el.strikethrough) {
        const sy = lineY + el.fontSize * 0.56;
        ctx.beginPath();
        ctx.moveTo(drawX, sy);
        ctx.lineTo(drawX + renderedW, sy);
        ctx.stroke();
      }
    }
  });

  ctx.restore();
}

async function loadImageFromUrl(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function renderSceneToCanvas2D(
  elements: CanvasElement[],
  page: Page | null,
  options: ExportOptions,
  pdfBackgroundDataUrl?: string | null,
  fetchAssetBlob?: (assetId: string) => Promise<Blob | null>,
): Promise<{ canvas: HTMLCanvasElement; bounds: { x: number; y: number; width: number; height: number } } | null> {
  if (typeof document === 'undefined') return null;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return null;

  // Ensure local bundled webfonts (Excalifont / Virgil) are loaded before rasterizing
  if ('fonts' in document) {
    try {
      await Promise.allSettled([
        document.fonts.ready,
        document.fonts.load('20px "Excalifont"'),
        document.fonts.load('20px "Virgil"'),
      ]);
    } catch {
      // Proceed even if FontFaceSet rejects
    }
  }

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
  if (!ctx) return null;

  const lightCanvas = isCanvasLight(options.theme ?? 'dark', page);

  ctx.scale(safeScale, safeScale);
  ctx.translate(-bounds.x, -bounds.y);

  if (options.background === 'solid') {
    ctx.fillStyle = options.backgroundColor;
    ctx.fillRect(bounds.x, bounds.y, bounds.width, bounds.height);
    if (page && page.kind === 'fixed' && !page.pdfAssetId) {
      drawPaperTemplate2D(ctx, page);
    }
  }

  if (pdfBackgroundDataUrl) {
    const bgImg = await loadImageFromUrl(pdfBackgroundDataUrl);
    if (bgImg) {
      ctx.drawImage(bgImg, 0, 0, bounds.width, bounds.height);
    }
  }

  const sorted = [...elements].filter((e) => e.visible).sort((a, b) => a.zIndex - b.zIndex);
  const elementsById = new Map(sorted.map((el) => [el.id, el]));

  // Draw opaque PDF text replacement masks first so original underlying PDF glyphs are cleanly hidden
  for (const el of sorted) {
    if (el.type === 'text' && el.pdfMaskRect) {
      const m = el.pdfMaskRect;
      ctx.save();
      ctx.fillStyle = m.color || '#ffffff';
      ctx.fillRect(m.x, m.y, m.width, m.height);
      ctx.restore();
    }
  }

  for (const el of sorted) {
    ctx.save();
    ctx.globalAlpha = el.style.opacity;

    if (el.type === 'frame') {
      const { x, y, width, height } = el.transform;
      if (el.style.fillColor && el.style.fillColor !== 'transparent') {
        ctx.fillStyle = el.style.fillColor;
        traceRoundedRect(ctx, x, y, width, height, el.style.cornerRadius ?? 12);
        ctx.fill();
      }
      ctx.strokeStyle = el.style.strokeColor;
      ctx.lineWidth = el.style.strokeWidth;
      ctx.setLineDash(el.style.dash ?? [6, 4]);
      traceRoundedRect(ctx, x, y, width, height, el.style.cornerRadius ?? 12);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = lightCanvas ? '#475569' : '#94a3b8';
      ctx.font = '600 12px Inter, system-ui, sans-serif';
      ctx.textBaseline = 'bottom';
      ctx.fillText(el.title, x + 6, y - 6);
    } else if (el.type === 'stroke') {
      const svgPath = getStrokeSvgPath(el.points, el.strokeOptions);
      const strokeColor = resolveAdaptiveColor(el.style.strokeColor, lightCanvas);
      if (typeof Path2D !== 'undefined') {
        const path2d = new Path2D(svgPath);
        ctx.fillStyle = strokeColor;
        ctx.fill(path2d);
      } else if (el.points.length >= 2) {
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = el.strokeOptions.size;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(el.points[0]![0], el.points[0]![1]);
        for (let i = 1; i < el.points.length; i++) {
          ctx.lineTo(el.points[i]![0], el.points[i]![1]);
        }
        ctx.stroke();
      }
    } else if (el.type === 'text') {
      drawText2D(ctx, el, page, lightCanvas);
    } else if (el.type === 'shape') {
      drawShape2D(ctx, el, lightCanvas);
    } else if (el.type === 'connector') {
      const { start, end } = resolveConnectorEndpoints(el, elementsById);
      const pts = computeConnectorPoints(start, end, el.routing, el.waypoints);
      if (pts.length >= 2) {
        const strokeColor = resolveAdaptiveColor(el.style.strokeColor, lightCanvas);
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = el.style.strokeWidth;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (el.style.dash && el.style.dash.length > 0) ctx.setLineDash(el.style.dash);
        ctx.beginPath();
        ctx.moveTo(pts[0]!.x, pts[0]!.y);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i]!.x, pts[i]!.y);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        if (el.endArrow !== 'none') {
          drawArrowhead2D(ctx, pts[pts.length - 2]!, pts[pts.length - 1]!, strokeColor, 11);
        }
        if (el.startArrow !== 'none') {
          drawArrowhead2D(ctx, pts[1]!, pts[0]!, strokeColor, 11);
        }
        if (el.label) {
          const mid = pts[Math.floor(pts.length / 2)] ?? {
            x: (start.x + end.x) / 2,
            y: (start.y + end.y) / 2,
          };
          ctx.fillStyle = '#1e2025';
          traceRoundedRect(ctx, mid.x - 38, mid.y - 11, 76, 20, 4);
          ctx.fill();
          ctx.fillStyle = '#e2e8f0';
          ctx.font = '500 11px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(el.label, mid.x, mid.y - 1);
        }
      }
    } else if (el.type === 'image' && fetchAssetBlob) {
      const blob = await fetchAssetBlob(el.assetId);
      if (blob) {
        const url = URL.createObjectURL(blob);
        try {
          const img = await loadImageFromUrl(url);
          if (img) {
            const { x, y, width, height, rotation } = el.transform;
            ctx.translate(x + width / 2, y + height / 2);
            if (rotation) ctx.rotate((rotation * Math.PI) / 180);
            ctx.drawImage(img, -width / 2, -height / 2, width, height);
          }
        } finally {
          URL.revokeObjectURL(url);
        }
      }
    } else if (el.type === 'code-diagram') {
      const { x, y, width, height } = el.transform;
      ctx.fillStyle = el.style.fillColor || '#16181d';
      ctx.strokeStyle = el.style.strokeColor;
      ctx.lineWidth = 1.5;
      traceRoundedRect(ctx, x, y, width, height, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      traceRoundedRect(ctx, x + 8, y + 26, Math.max(40, width - 16), Math.max(40, height - 34), 6);
      ctx.fill();
      if (el.lastValidSvg) {
        const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(el.lastValidSvg)}`;
        const svgImg = await loadImageFromUrl(svgUrl);
        if (svgImg) {
          ctx.drawImage(
            svgImg,
            x + 14,
            y + 30,
            Math.max(32, width - 28),
            Math.max(32, height - 42),
          );
        }
      }
    }

    ctx.restore();
  }

  return { canvas, bounds };
}

export function exportElementsToSvg(
  elements: CanvasElement[],
  page: Page | null,
  options: ExportOptions,
): string {
  const bounds = computeExportBounds(elements, page);
  const sorted = [...elements].filter((e) => e.visible).sort((a, b) => a.zIndex - b.zIndex);
  const elementsById = new Map(sorted.map((el) => [el.id, el]));
  const lightCanvas = isCanvasLight(options.theme ?? 'dark', page);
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
      const color = resolveAdaptiveColor(el.style.strokeColor, lightCanvas);
      parts.push(
        `<path d="${d}" fill="${escapeXml(color)}" fill-opacity="${el.style.opacity}" />`,
      );
    } else if (el.type === 'text') {
      const { x, y, width, height, rotation } = el.transform;
      const color = resolveAdaptiveColor(el.style.strokeColor, lightCanvas);
      const rotAttr = rotation
        ? ` transform="rotate(${rotation} ${x + width / 2} ${y + height / 2})"`
        : '';
      if (el.pdfMaskRect) {
        const m = el.pdfMaskRect;
        parts.push(
          `<rect x="${m.x}" y="${m.y}" width="${m.width}" height="${m.height}" fill="${escapeXml(m.color || '#ffffff')}" />`,
        );
      }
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
        `<text x="${x}" y="${y}" fill="${escapeXml(color)}" font-size="${el.fontSize}" font-weight="${el.fontWeight}"${fontStyleAttr}${decoAttr}${lsAttr} font-family="${escapeXml(el.fontFamily)}" opacity="${el.style.opacity}">${tspans}</text>`,
      );
      if (rotAttr) parts.push('</g>');
    } else if (el.type === 'shape') {
      const { x, y, width, height, rotation } = el.transform;
      const fill = el.style.fillColor || 'none';
      const stroke = resolveAdaptiveColor(el.style.strokeColor, lightCanvas);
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
      } else if (el.shapeKind === 'triangle') {
        const pts = `${x + width / 2},${y} ${x + width},${y + height} ${x},${y + height}`;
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
        const labelColor =
          el.shapeKind === 'sticky'
            ? '#1e293b'
            : resolveAdaptiveColor(el.textColor ?? '#f8fafc', lightCanvas);
        parts.push(
          `<text x="${x + width / 2}" y="${y + height / 2 + 5}" text-anchor="middle" fill="${escapeXml(labelColor)}" font-size="${el.fontSize ?? 14}" font-family="Inter, sans-serif">${escapeXml(el.label)}</text>`,
        );
      }
      if (rotAttr) parts.push('</g>');
    } else if (el.type === 'connector') {
      const { start, end } = resolveConnectorEndpoints(el, elementsById);
      const pts = computeConnectorPoints(start, end, el.routing, el.waypoints);
      const color = resolveAdaptiveColor(el.style.strokeColor, lightCanvas);
      const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ');
      parts.push(
        `<path d="${d}" fill="none" stroke="${escapeXml(color)}" stroke-width="${el.style.strokeWidth}" opacity="${el.style.opacity}" />`,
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
  fetchAssetBlob?: (assetId: string) => Promise<Blob | null>,
): Promise<Blob> {
  const rendered = await renderSceneToCanvas2D(
    elements,
    page,
    options,
    pdfBackgroundDataUrl,
    fetchAssetBlob,
  );
  if (!rendered) {
    throw new Error('Could not initialize 2D export canvas.');
  }
  return new Promise<Blob>((resolve, reject) => {
    rendered.canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('PNG export failed.'));
    }, 'image/png');
  });
}

async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array | null> {
  const blob = await new Promise<Blob | null>((resolve) => {
    if (typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    canvas.toBlob((b) => resolve(b), 'image/png');
  });
  if (!blob) return null;
  const ab = await readBlobAsArrayBuffer(blob);
  return new Uint8Array(ab);
}

/**
 * Exports a notebook or whiteboard to PDF bytes using pdf-lib.
 * - In browsers, renders each page (or transparent annotation overlay onto imported PDF pages)
 *   at crisp 2x DPI using the exact same paper templates, fonts (Excalifont/Virgil),
 *   perfect-freehand strokes, rotated shapes, arrows, highlights, images, and Mermaid cards
 *   shown on screen.
 * - When pages reference an imported PDF asset, preserves the original vector PDF pages and
 *   overlays annotations cleanly 1:1 on top.
 * - Falls back gracefully to pure vector pdf-lib primitives in headless jsdom/Node tests.
 */
export async function exportNotebookToPdfBytes(
  pages: Page[],
  allElements: CanvasElement[],
  fetchAssetBlob: (assetId: string) => Promise<Blob | null>,
  theme: 'dark' | 'light' = 'dark',
): Promise<Uint8Array> {
  const outDoc = await PDFDocument.create();
  const font = await outDoc.embedFont(StandardFonts.Helvetica);

  // Cache loaded source PDFDocuments by assetId
  const sourceDocs = new Map<string, PDFDocument>();

  for (const page of pages) {
    const pageEls = allElements
      .filter((e) => e.pageId === page.id && e.visible)
      .sort((a, b) => a.zIndex - b.zIndex);
    const pageBg =
      page.kind === 'fixed'
        ? page.backgroundColor || (theme === 'dark' ? '#1b1c1e' : '#ffffff')
        : theme === 'dark'
          ? '#1b1c1e'
          : '#ffffff';

    let pdfPage;
    let isImportedPdfPage = false;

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
          isImportedPdfPage = true;
        }
      }
    }

    // Try high-DPI pixel-identical browser Canvas 2D rendering first!
    const rendered = await renderSceneToCanvas2D(
      pageEls,
      page,
      {
        background: isImportedPdfPage ? 'transparent' : 'solid',
        backgroundColor: pageBg,
        scale: 2,
        theme,
      },
      null,
      fetchAssetBlob,
    );

    if (rendered) {
      const pngBytes = await canvasToPngBytes(rendered.canvas);
      if (pngBytes && pngBytes.byteLength > 0) {
        const embeddedPng = await outDoc.embedPng(pngBytes);
        if (!pdfPage) {
          pdfPage = outDoc.addPage([rendered.bounds.width, rendered.bounds.height]);
        }
        const { width: pdfW, height: pdfH } = pdfPage.getSize();
        pdfPage.drawImage(embeddedPng, {
          x: 0,
          y: 0,
          width: pdfW,
          height: pdfH,
        });
        continue;
      }
    }

    // Headless / jsdom fallback using pure pdf-lib vector primitives
    const bounds = computeExportBounds(pageEls, page);
    if (!pdfPage) {
      pdfPage = outDoc.addPage([bounds.width, bounds.height]);
      const bg = hexToRgbUnit(pageBg);
      pdfPage.drawRectangle({
        x: 0,
        y: 0,
        width: bounds.width,
        height: bounds.height,
        color: rgb(bg.r, bg.g, bg.b),
      });
    }

    const { width: pdfW, height: pdfH } = pdfPage.getSize();
    const scaleX = pdfW / Math.max(1, bounds.width);
    const scaleY = pdfH / Math.max(1, bounds.height);
    const lightCanvas = isCanvasLight(theme, page);
    const elementsById = new Map(pageEls.map((el) => [el.id, el]));

    for (const el of pageEls) {
      const c = hexToRgbUnit(resolveAdaptiveColor(el.style.strokeColor, lightCanvas));
      if (el.type === 'stroke') {
        const pts = el.points;
        for (let i = 0; i < pts.length - 1; i++) {
          const p1 = pts[i]!;
          const p2 = pts[i + 1]!;
          pdfPage.drawLine({
            start: {
              x: (p1[0] - bounds.x) * scaleX,
              y: pdfH - (p1[1] - bounds.y) * scaleY,
            },
            end: {
              x: (p2[0] - bounds.x) * scaleX,
              y: pdfH - (p2[1] - bounds.y) * scaleY,
            },
            thickness: Math.max(0.75, el.strokeOptions.size * ((scaleX + scaleY) / 2) * 0.7),
            color: rgb(c.r, c.g, c.b),
            opacity: el.style.opacity,
          });
        }
      } else if (el.type === 'text') {
        if (el.pdfMaskRect) {
          const m = el.pdfMaskRect;
          const mc = hexToRgbUnit(m.color || '#ffffff');
          pdfPage.drawRectangle({
            x: (m.x - bounds.x) * scaleX,
            y: pdfH - (m.y - bounds.y + m.height) * scaleY,
            width: m.width * scaleX,
            height: m.height * scaleY,
            color: rgb(mc.r, mc.g, mc.b),
          });
        }
        const lines = el.content.split('\n');
        const fontSize = Math.max(6, el.fontSize * scaleY);
        lines.forEach((line, idx) => {
          pdfPage.drawText(sanitizeWinAnsiText(line), {
            x: (el.transform.x - bounds.x) * scaleX,
            y: pdfH - (el.transform.y - bounds.y + el.fontSize * (idx + 1) * el.lineHeight) * scaleY,
            size: fontSize,
            font,
            color: rgb(c.r, c.g, c.b),
            opacity: el.style.opacity,
          });
        });
      } else if (el.type === 'shape') {
        pdfPage.drawRectangle({
          x: (el.transform.x - bounds.x) * scaleX,
          y: pdfH - (el.transform.y - bounds.y + el.transform.height) * scaleY,
          width: el.transform.width * scaleX,
          height: el.transform.height * scaleY,
          borderColor: rgb(c.r, c.g, c.b),
          borderWidth: Math.max(1, el.style.strokeWidth * scaleX),
          opacity: el.style.opacity,
        });
      } else if (el.type === 'connector') {
        const { start, end } = resolveConnectorEndpoints(el, elementsById);
        const pts = computeConnectorPoints(start, end, el.routing, el.waypoints);
        for (let i = 0; i < pts.length - 1; i++) {
          const p1 = pts[i]!;
          const p2 = pts[i + 1]!;
          pdfPage.drawLine({
            start: { x: (p1.x - bounds.x) * scaleX, y: pdfH - (p1.y - bounds.y) * scaleY },
            end: { x: (p2.x - bounds.x) * scaleX, y: pdfH - (p2.y - bounds.y) * scaleY },
            thickness: Math.max(1, el.style.strokeWidth * ((scaleX + scaleY) / 2)),
            color: rgb(c.r, c.g, c.b),
            opacity: el.style.opacity,
          });
        }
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
