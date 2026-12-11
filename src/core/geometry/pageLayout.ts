import type { Page, Point2D } from '@/core/model';

export const CONTINUOUS_PAGE_GAP = 48;

export type PageFlowDirection = 'vertical' | 'horizontal';
export type PageLayoutMode = 'continuous' | 'single';

export interface PageSheetRect {
  page: Page;
  pageId: string;
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ContinuousPageLayout {
  direction: PageFlowDirection;
  mode: PageLayoutMode;
  gap: number;
  sheets: PageSheetRect[];
  byPageId: Map<string, PageSheetRect>;
  totalWidth: number;
  totalHeight: number;
  activeSheet: PageSheetRect;
}

/**
 * Computes a layout for fixed pages in a notebook:
 * - Continuous mode + Portrait -> stacked vertically (top to bottom, horizontally centered)
 * - Continuous mode + Landscape -> arranged horizontally (left to right, vertically centered)
 * - Single mode -> isolates only the active fixed page
 * Returns null when the active page is an unbounded infinite canvas.
 */
export function computeContinuousPageLayout(
  pages: Page[],
  activePageId: string | null,
  gap = CONTINUOUS_PAGE_GAP,
  mode: PageLayoutMode = 'continuous',
): ContinuousPageLayout | null {
  if (pages.length === 0) return null;
  const activePage = pages.find((p) => p.id === activePageId) ?? pages[0] ?? null;
  if (!activePage || activePage.kind !== 'fixed') return null;

  const allFixedPages = pages.filter((p) => p.kind === 'fixed');
  if (allFixedPages.length === 0) return null;

  const fixedPages = mode === 'single' ? [activePage] : allFixedPages;

  const direction: PageFlowDirection =
    activePage.orientation === 'landscape' ? 'horizontal' : 'vertical';

  const sheets: PageSheetRect[] = [];
  const byPageId = new Map<string, PageSheetRect>();

  if (direction === 'vertical') {
    const maxWidth = fixedPages.reduce((acc, p) => Math.max(acc, p.width), 0);
    let cursorY = 0;
    for (let i = 0; i < fixedPages.length; i++) {
      const p = fixedPages[i]!;
      const realIdx = allFixedPages.findIndex((fp) => fp.id === p.id);
      const sheet: PageSheetRect = {
        page: p,
        pageId: p.id,
        index: realIdx >= 0 ? realIdx : i,
        x: Math.round((maxWidth - p.width) / 2),
        y: cursorY,
        width: p.width,
        height: p.height,
      };
      sheets.push(sheet);
      byPageId.set(p.id, sheet);
      cursorY += p.height + gap;
    }
    const totalHeight = Math.max(1, cursorY - gap);
    const activeSheet = byPageId.get(activePage.id) ?? sheets[0]!;
    return {
      direction,
      mode,
      gap,
      sheets,
      byPageId,
      totalWidth: Math.max(1, maxWidth),
      totalHeight,
      activeSheet,
    };
  }

  // Horizontal flow for Landscape mode
  const maxHeight = fixedPages.reduce((acc, p) => Math.max(acc, p.height), 0);
  let cursorX = 0;
  for (let i = 0; i < fixedPages.length; i++) {
    const p = fixedPages[i]!;
    const realIdx = allFixedPages.findIndex((fp) => fp.id === p.id);
    const sheet: PageSheetRect = {
      page: p,
      pageId: p.id,
      index: realIdx >= 0 ? realIdx : i,
      x: cursorX,
      y: Math.round((maxHeight - p.height) / 2),
      width: p.width,
      height: p.height,
    };
    sheets.push(sheet);
    byPageId.set(p.id, sheet);
    cursorX += p.width + gap;
  }
  const totalWidth = Math.max(1, cursorX - gap);
  const activeSheet = byPageId.get(activePage.id) ?? sheets[0]!;
  return {
    direction,
    mode,
    gap,
    sheets,
    byPageId,
    totalWidth,
    totalHeight: Math.max(1, maxHeight),
    activeSheet,
  };
}

export function findSheetAtWorldPoint(
  layout: ContinuousPageLayout,
  worldPt: Point2D,
): PageSheetRect | null {
  for (const sheet of layout.sheets) {
    if (
      worldPt.x >= sheet.x &&
      worldPt.x <= sheet.x + sheet.width &&
      worldPt.y >= sheet.y &&
      worldPt.y <= sheet.y + sheet.height
    ) {
      return sheet;
    }
  }
  return null;
}

export function worldToSheetLocal(worldPt: Point2D, sheet: PageSheetRect): Point2D {
  return {
    x: worldPt.x - sheet.x,
    y: worldPt.y - sheet.y,
  };
}

export function sheetLocalToWorld(localPt: Point2D, sheet: PageSheetRect): Point2D {
  return {
    x: localPt.x + sheet.x,
    y: localPt.y + sheet.y,
  };
}
