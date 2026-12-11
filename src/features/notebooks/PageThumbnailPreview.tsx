import React, { useEffect, useRef } from 'react';
import type { CanvasElement, Page } from '@/core/model';
import {
  computeConnectorPoints,
  getStrokeSvgPath,
  isCanvasLight,
  resolveAdaptiveColor,
  resolveConnectorEndpoints,
} from '@/core/geometry';
import { useThemeStore } from '@/app/themeStore';
import { renderPdfPageToDataUrl } from './pdfService';

interface PageThumbnailPreviewProps {
  page: Page;
  pageElements: CanvasElement[];
  itemCount: number;
}

const pdfThumbCache = new Map<string, HTMLImageElement>();

function drawMiniTemplate(
  ctx: CanvasRenderingContext2D,
  page: Page,
  w: number,
  h: number,
): void {
  if (page.pdfAssetId || page.kind === 'infinite') return;
  const isDark = page.backgroundColor === '#1b1c1e';
  const lineColor = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.13)';
  const dotColor = isDark ? 'rgba(255,255,255,0.28)' : 'rgba(15,23,42,0.22)';
  const marginColor = isDark ? 'rgba(245,158,11,0.45)' : 'rgba(239,68,68,0.4)';
  const spacing = 48;

  ctx.save();
  ctx.lineWidth = Math.max(1, w / 220);
  if (page.template === 'ruled' || page.template === 'dark-ruled') {
    ctx.strokeStyle = lineColor;
    for (let y = 72; y < h - 24; y += spacing) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.strokeStyle = marginColor;
    ctx.beginPath();
    ctx.moveTo(88, 0);
    ctx.lineTo(88, h);
    ctx.stroke();
  } else if (page.template === 'grid' || page.template === 'dark-grid') {
    ctx.strokeStyle = lineColor;
    for (let x = spacing; x < w; x += spacing) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = spacing; y < h; y += spacing) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  } else if (page.template === 'dotted' || page.template === 'dark-dotted') {
    ctx.fillStyle = dotColor;
    const r = Math.max(2, w / 280);
    for (let x = spacing; x < w; x += spacing) {
      for (let y = spacing; y < h; y += spacing) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (page.template === 'cornell') {
    const cueX = Math.round(w * 0.28);
    const headerY = 96;
    const summaryY = Math.round(h * 0.82);
    ctx.strokeStyle = marginColor;
    ctx.beginPath();
    ctx.moveTo(0, headerY);
    ctx.lineTo(w, headerY);
    ctx.moveTo(cueX, headerY);
    ctx.lineTo(cueX, summaryY);
    ctx.moveTo(0, summaryY);
    ctx.lineTo(w, summaryY);
    ctx.stroke();
  }
  ctx.restore();
}

export const PageThumbnailPreview = React.memo(function PageThumbnailPreview({
  page,
  pageElements,
  itemCount,
}: PageThumbnailPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const theme = useThemeStore((s) => s.theme);

  const pageW = Math.max(200, page.width || 794);
  const pageH = Math.max(200, page.height || 1123);
  const ratio = pageW / pageH;
  const maxW = 196;
  const maxH = ratio >= 1 ? 104 : 132;
  let cssW = maxW;
  let cssH = Math.round(maxW / ratio);
  if (cssH > maxH) {
    cssH = maxH;
    cssW = Math.round(maxH * ratio);
  }

  useEffect(() => {
    if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      const render = async () => {
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.max(1, Math.round(cssW * dpr));
        canvas.height = Math.max(1, Math.round(cssH * dpr));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const scaleX = canvas.width / pageW;
        const scaleY = canvas.height / pageH;
        const lightCanvas = isCanvasLight(theme, page);

        ctx.save();
        ctx.fillStyle = page.backgroundColor || (theme === 'dark' ? '#1b1c1e' : '#ffffff');
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.scale(scaleX, scaleY);

        if (page.pdfAssetId && typeof page.pdfPageIndex === 'number') {
          const key = `${page.pdfAssetId}:${page.pdfPageIndex}`;
          let pdfImg = pdfThumbCache.get(key) ?? null;
          if (!pdfImg) {
            const url = await renderPdfPageToDataUrl(page.pdfAssetId, page.pdfPageIndex, 0.5);
            if (url && !cancelled) {
              pdfImg = await new Promise<HTMLImageElement | null>((resolve) => {
                const img = new window.Image();
                img.onload = () => resolve(img);
                img.onerror = () => resolve(null);
                img.src = url;
              });
              if (pdfImg) {
                if (pdfThumbCache.size > 32) {
                  const firstKey = pdfThumbCache.keys().next().value;
                  if (firstKey) pdfThumbCache.delete(firstKey);
                }
                pdfThumbCache.set(key, pdfImg);
              }
            }
          }
          if (pdfImg && !cancelled) {
            ctx.drawImage(pdfImg, 0, 0, pageW, pageH);
          }
        } else {
          drawMiniTemplate(ctx, page, pageW, pageH);
        }

        if (cancelled) {
          ctx.restore();
          return;
        }

        const sorted = [...pageElements]
          .filter((e) => e.visible)
          .sort((a, b) => a.zIndex - b.zIndex);
        const byId = new Map(sorted.map((e) => [e.id, e]));

        // Draw opaque PDF text masks first
        for (const el of sorted) {
          if (el.type === 'text' && el.pdfMaskRect) {
            ctx.fillStyle = el.pdfMaskRect.color || '#ffffff';
            ctx.fillRect(
              el.pdfMaskRect.x,
              el.pdfMaskRect.y,
              el.pdfMaskRect.width,
              el.pdfMaskRect.height,
            );
          }
        }

        for (const el of sorted) {
          ctx.save();
          ctx.globalAlpha = el.style.opacity;

          if (el.type === 'stroke') {
            const color = resolveAdaptiveColor(el.style.strokeColor, lightCanvas);
            if (typeof Path2D !== 'undefined' && el.points.length <= 2000) {
              ctx.fillStyle = color;
              ctx.fill(new Path2D(getStrokeSvgPath(el.points, el.strokeOptions)));
            } else if (el.points.length >= 2) {
              ctx.strokeStyle = color;
              ctx.lineWidth = Math.max(3, el.strokeOptions.size);
              ctx.lineCap = 'round';
              ctx.lineJoin = 'round';
              ctx.beginPath();
              ctx.moveTo(el.points[0]![0], el.points[0]![1]);
              for (let i = 1; i < el.points.length; i += 2) {
                ctx.lineTo(el.points[i]![0], el.points[i]![1]);
              }
              ctx.stroke();
            }
          } else if (el.type === 'shape') {
            const { x, y, width, height, rotation } = el.transform;
            const stroke = resolveAdaptiveColor(el.style.strokeColor, lightCanvas);
            const hasFill = Boolean(el.style.fillColor && el.style.fillColor !== 'transparent');
            ctx.translate(x + width / 2, y + height / 2);
            if (rotation) ctx.rotate((rotation * Math.PI) / 180);
            ctx.translate(-width / 2, -height / 2);
            ctx.strokeStyle = stroke;
            ctx.lineWidth = Math.max(3, el.style.strokeWidth);
            if (hasFill) ctx.fillStyle = el.style.fillColor;
            ctx.beginPath();
            if (el.shapeKind === 'ellipse') {
              ctx.ellipse(width / 2, height / 2, Math.max(1, width / 2), Math.max(1, height / 2), 0, 0, Math.PI * 2);
            } else if (el.shapeKind === 'diamond') {
              ctx.moveTo(width / 2, 0);
              ctx.lineTo(width, height / 2);
              ctx.lineTo(width / 2, height);
              ctx.lineTo(0, height / 2);
              ctx.closePath();
            } else if (el.shapeKind === 'triangle') {
              ctx.moveTo(width / 2, 0);
              ctx.lineTo(width, height);
              ctx.lineTo(0, height);
              ctx.closePath();
            } else {
              ctx.rect(0, 0, width, height);
            }
            if (hasFill) ctx.fill();
            ctx.stroke();
          } else if (el.type === 'connector') {
            const { start, end } = resolveConnectorEndpoints(el, byId);
            const pts = computeConnectorPoints(start, end, el.routing, el.waypoints);
            if (pts.length >= 2) {
              ctx.strokeStyle = resolveAdaptiveColor(el.style.strokeColor, lightCanvas);
              ctx.lineWidth = Math.max(3, el.style.strokeWidth);
              ctx.beginPath();
              ctx.moveTo(pts[0]!.x, pts[0]!.y);
              for (let i = 1; i < pts.length; i++) {
                ctx.lineTo(pts[i]!.x, pts[i]!.y);
              }
              ctx.stroke();
            }
          } else if (el.type === 'text') {
            const { x, y, width, height, rotation } = el.transform;
            ctx.translate(x + width / 2, y + height / 2);
            if (rotation) ctx.rotate((rotation * Math.PI) / 180);
            ctx.translate(-width / 2, -height / 2);
            if (el.style.fillColor && el.style.fillColor !== 'transparent') {
              ctx.fillStyle = el.style.fillColor;
              ctx.fillRect(0, 0, width, height);
            }
            ctx.fillStyle = resolveAdaptiveColor(el.style.strokeColor, lightCanvas);
            ctx.font = `${el.fontWeight} ${Math.max(14, el.fontSize)}px ${el.fontFamily}`;
            ctx.textBaseline = 'top';
            const lines = el.content.split('\n').slice(0, 8);
            lines.forEach((line, idx) => {
              ctx.fillText(line.slice(0, 80), 6, 6 + idx * el.fontSize * el.lineHeight, Math.max(20, width - 12));
            });
          } else if (el.type === 'frame' || el.type === 'code-diagram' || el.type === 'image') {
            const { x, y, width, height } = el.transform;
            ctx.strokeStyle = el.type === 'frame' ? '#3b82f6' : '#64748b';
            ctx.fillStyle = el.type === 'code-diagram' ? 'rgba(59,130,246,0.16)' : 'rgba(148,163,184,0.16)';
            ctx.lineWidth = 3;
            ctx.fillRect(x, y, width, height);
            ctx.strokeRect(x, y, width, height);
          }

          ctx.restore();
        }
        ctx.restore();
      };
      void render();
    }, 160);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [cssH, cssW, page, pageElements, pageH, pageW, theme]);

  const isDarkBg = page.backgroundColor === '#1b1c1e';

  return (
    <div className="relative flex items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-app)]/60 p-1.5">
      <canvas
        ref={canvasRef}
        data-testid={`page-thumb-canvas-${page.id}`}
        style={{ width: `${cssW}px`, height: `${cssH}px`, backgroundColor: page.backgroundColor }}
        className="block rounded-sm shadow-sm"
      />
      <span
        className={`pointer-events-none absolute bottom-2 right-2 rounded px-1.5 py-0.5 text-[9px] font-medium backdrop-blur-sm ${
          isDarkBg ? 'bg-black/60 text-white/85' : 'bg-slate-900/70 text-white'
        }`}
      >
        {page.pdfAssetId ? `PDF #${(page.pdfPageIndex ?? 0) + 1} · ` : ''}
        {itemCount} {itemCount === 1 ? 'item' : 'items'}
      </span>
    </div>
  );
});
