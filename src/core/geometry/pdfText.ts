import type { Point2D } from '@/core/model';

export interface RawPdfTextRun {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontName?: string;
  fontFamilyHint?: string;
}

export interface PdfTextBlock {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontFamily: string;
  fontWeight: number;
  italic: boolean;
}

export function inferPdfFontStyle(
  fontName = '',
  fontFamilyHint = '',
): { fontFamily: string; fontWeight: number; italic: boolean } {
  const combined = `${fontName} ${fontFamilyHint}`.toLowerCase();
  const isMono =
    combined.includes('mono') ||
    combined.includes('courier') ||
    combined.includes('consolas') ||
    combined.includes('code') ||
    combined.includes('menlo');
  const isSerif =
    !isMono &&
    (combined.includes('serif') ||
      combined.includes('times') ||
      combined.includes('georgia') ||
      combined.includes('garamond') ||
      combined.includes('cambria') ||
      combined.includes('palatino'));
  const fontFamily = isMono
    ? "'JetBrains Mono', 'Cascadia Code', monospace"
    : isSerif
      ? "Georgia, 'Times New Roman', serif"
      : "Inter, system-ui, -apple-system, sans-serif";

  const isBold =
    combined.includes('bold') ||
    combined.includes('black') ||
    combined.includes('heavy') ||
    combined.includes('semibold') ||
    combined.includes('demi') ||
    /\b[a-z0-9]+[-_]b\b/.test(combined);
  const italic = combined.includes('italic') || combined.includes('oblique');

  return {
    fontFamily,
    fontWeight: isBold ? 700 : 400,
    italic,
  };
}

/**
 * Deterministically groups adjacent PDF.js text runs on the same visual line
 * into clean editable line blocks while keeping separate columns distinct.
 */
export function groupPdfTextRunsIntoLines(runs: RawPdfTextRun[]): PdfTextBlock[] {
  const cleaned = runs
    .filter((r) => r.str.trim().length > 0 && Number.isFinite(r.x) && Number.isFinite(r.y))
    .sort((a, b) => {
      const yTolerance = Math.max(4, Math.min(a.fontSize, b.fontSize) * 0.45);
      if (Math.abs(a.y - b.y) <= yTolerance) {
        return a.x - b.x;
      }
      return a.y - b.y;
    });

  if (cleaned.length === 0) return [];

  const blocks: PdfTextBlock[] = [];
  let currentRuns: RawPdfTextRun[] = [cleaned[0]!];

  const flush = () => {
    if (currentRuns.length === 0) return;
    const first = currentRuns[0]!;
    let minX = first.x;
    let minY = first.y;
    let maxX = first.x + Math.max(4, first.width);
    let maxY = first.y + Math.max(first.fontSize * 1.15, first.height);
    let fontSizeSum = 0;
    let text = '';

    for (let i = 0; i < currentRuns.length; i++) {
      const r = currentRuns[i]!;
      minX = Math.min(minX, r.x);
      minY = Math.min(minY, r.y);
      maxX = Math.max(maxX, r.x + Math.max(4, r.width));
      maxY = Math.max(maxY, r.y + Math.max(r.fontSize * 1.15, r.height));
      fontSizeSum += r.fontSize;

      if (i > 0) {
        const prev = currentRuns[i - 1]!;
        const gap = r.x - (prev.x + prev.width);
        const needsSpace =
          gap > Math.max(1.5, r.fontSize * 0.16) &&
          !text.endsWith(' ') &&
          !r.str.startsWith(' ');
        if (needsSpace) text += ' ';
      }
      text += r.str;
    }

    const avgFontSize = Math.max(8, Math.min(120, Math.round((fontSizeSum / currentRuns.length) * 10) / 10));
    const style = inferPdfFontStyle(first.fontName, first.fontFamilyHint);
    const trimmed = text.replace(/\s+/g, ' ').trim();
    if (trimmed.length > 0) {
      blocks.push({
        id: `pdf-txt-${blocks.length}`,
        text: trimmed,
        x: Math.round(minX * 10) / 10,
        y: Math.round(minY * 10) / 10,
        width: Math.max(12, Math.round((maxX - minX) * 10) / 10),
        height: Math.max(avgFontSize * 1.2, Math.round((maxY - minY) * 10) / 10),
        fontSize: avgFontSize,
        fontFamily: style.fontFamily,
        fontWeight: style.fontWeight,
        italic: style.italic,
      });
    }
    currentRuns = [];
  };

  for (let i = 1; i < cleaned.length; i++) {
    const prev = currentRuns[currentRuns.length - 1]!;
    const cur = cleaned[i]!;
    const refSize = Math.max(8, Math.min(prev.fontSize, cur.fontSize));
    const sameLine = Math.abs(cur.y - prev.y) <= refSize * 0.45;
    const similarSize = Math.abs(cur.fontSize - prev.fontSize) <= refSize * 0.25;
    const gap = cur.x - (prev.x + prev.width);
    const closeHorizontally = gap >= -refSize * 0.6 && gap <= refSize * 1.8;

    if (sameLine && similarSize && closeHorizontally) {
      currentRuns.push(cur);
    } else {
      flush();
      currentRuns = [cur];
    }
  }
  flush();

  return blocks;
}

export function hitTestPdfTextBlocks(
  blocks: PdfTextBlock[],
  localPt: Point2D,
  pad = 4,
): PdfTextBlock | null {
  for (let i = blocks.length - 1; i >= 0; i--) {
    const b = blocks[i]!;
    if (
      localPt.x >= b.x - pad &&
      localPt.x <= b.x + b.width + pad &&
      localPt.y >= b.y - pad &&
      localPt.y <= b.y + b.height + pad
    ) {
      return b;
    }
  }
  return null;
}
