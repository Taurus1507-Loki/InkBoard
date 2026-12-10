import type { BoundingBox, Point2D } from '@/core/model';
import type { ContinuousPageLayout, PageSheetRect } from './pageLayout';

export interface ViewportTransform {
  x: number;
  y: number;
  zoom: number;
}

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 8;

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function clampDpr(rawDpr: number): number {
  if (!Number.isFinite(rawDpr) || rawDpr <= 0) return 1;
  return Math.min(2, Math.max(1, rawDpr));
}

export function screenToWorld(screen: Point2D, viewport: ViewportTransform): Point2D {
  return {
    x: (screen.x - viewport.x) / viewport.zoom,
    y: (screen.y - viewport.y) / viewport.zoom,
  };
}

export function worldToScreen(world: Point2D, viewport: ViewportTransform): Point2D {
  return {
    x: world.x * viewport.zoom + viewport.x,
    y: world.y * viewport.zoom + viewport.y,
  };
}

export function zoomToPoint(
  viewport: ViewportTransform,
  screenAnchor: Point2D,
  nextZoomRaw: number,
): ViewportTransform {
  const nextZoom = clampZoom(nextZoomRaw);
  const worldBefore = screenToWorld(screenAnchor, viewport);
  return {
    zoom: nextZoom,
    x: screenAnchor.x - worldBefore.x * nextZoom,
    y: screenAnchor.y - worldBefore.y * nextZoom,
  };
}

export function computeFitViewport(
  contentBox: BoundingBox,
  viewportWidth: number,
  viewportHeight: number,
  padding = 48,
): ViewportTransform {
  const contentW = Math.max(1, contentBox[2] - contentBox[0]);
  const contentH = Math.max(1, contentBox[3] - contentBox[1]);
  const availW = Math.max(40, viewportWidth - padding * 2);
  const availH = Math.max(40, viewportHeight - padding * 2);
  const zoom = clampZoom(Math.min(availW / contentW, availH / contentH, 2));
  const centerX = (contentBox[0] + contentBox[2]) / 2;
  const centerY = (contentBox[1] + contentBox[3]) / 2;
  return {
    zoom,
    x: viewportWidth / 2 - centerX * zoom,
    y: viewportHeight / 2 - centerY * zoom,
  };
}

export interface SafePadding {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export const DEFAULT_FIXED_PAGE_PADDING: SafePadding = {
  left: 76,
  right: 24,
  top: 60,
  bottom: 24,
};

export function computeFixedPageFitViewport(
  pageWidth: number,
  pageHeight: number,
  stageWidth: number,
  stageHeight: number,
  pad: SafePadding = DEFAULT_FIXED_PAGE_PADDING,
): ViewportTransform {
  const availW = Math.max(80, stageWidth - pad.left - pad.right);
  const availH = Math.max(80, stageHeight - pad.top - pad.bottom);
  const zoom = clampZoom(
    Math.min(availW / Math.max(1, pageWidth), availH / Math.max(1, pageHeight), 1.5),
  );
  const scaledW = pageWidth * zoom;
  const scaledH = pageHeight * zoom;
  return {
    zoom,
    x: pad.left + (availW - scaledW) / 2,
    y: pad.top + (availH - scaledH) / 2,
  };
}

export function clampFixedPageCamera(
  camera: ViewportTransform,
  pageWidth: number,
  pageHeight: number,
  stageWidth: number,
  stageHeight: number,
  pad: SafePadding = DEFAULT_FIXED_PAGE_PADDING,
): ViewportTransform {
  const availW = Math.max(80, stageWidth - pad.left - pad.right);
  const availH = Math.max(80, stageHeight - pad.top - pad.bottom);
  const fitZoom = clampZoom(
    Math.min(availW / Math.max(1, pageWidth), availH / Math.max(1, pageHeight), 1.5),
  );
  // Prevent fixed notebook pages from shrinking smaller than full-page Fit when zooming out
  const zoom = Math.min(MAX_ZOOM, Math.max(fitZoom, clampZoom(camera.zoom)));
  const scaledW = pageWidth * zoom;
  const scaledH = pageHeight * zoom;

  let x: number;
  if (scaledW <= availW) {
    // Draggable smoothly left/right strictly inside the visible safe frame (never truncates off-screen)
    const minX = pad.left;
    const maxX = stageWidth - pad.right - scaledW;
    x = Math.min(maxX, Math.max(minX, camera.x));
  } else {
    const minX = stageWidth - pad.right - scaledW;
    const maxX = pad.left;
    x = Math.min(maxX, Math.max(minX, camera.x));
  }

  let y: number;
  if (scaledH <= availH) {
    // Draggable smoothly up/down strictly inside the visible safe frame (never truncates off-screen)
    const minY = pad.top;
    const maxY = stageHeight - pad.bottom - scaledH;
    y = Math.min(maxY, Math.max(minY, camera.y));
  } else {
    const minY = stageHeight - pad.bottom - scaledH;
    const maxY = pad.top;
    y = Math.min(maxY, Math.max(minY, camera.y));
  }

  return { x, y, zoom };
}

export function computeSheetFitViewport(
  sheet: Pick<PageSheetRect, 'x' | 'y' | 'width' | 'height'>,
  stageWidth: number,
  stageHeight: number,
  pad: SafePadding = DEFAULT_FIXED_PAGE_PADDING,
  preserveZoom?: number,
): ViewportTransform {
  const availW = Math.max(80, stageWidth - pad.left - pad.right);
  const availH = Math.max(80, stageHeight - pad.top - pad.bottom);
  const fitZoom = clampZoom(
    Math.min(availW / Math.max(1, sheet.width), availH / Math.max(1, sheet.height), 1.5),
  );
  const zoom =
    typeof preserveZoom === 'number' && Number.isFinite(preserveZoom)
      ? Math.min(MAX_ZOOM, Math.max(fitZoom, clampZoom(preserveZoom)))
      : fitZoom;
  const scaledW = sheet.width * zoom;
  const scaledH = sheet.height * zoom;
  return {
    zoom,
    x: pad.left + (availW - scaledW) / 2 - sheet.x * zoom,
    y: pad.top + (availH - scaledH) / 2 - sheet.y * zoom,
  };
}

export function clampContinuousPagesCamera(
  camera: ViewportTransform,
  layout: ContinuousPageLayout,
  stageWidth: number,
  stageHeight: number,
  pad: SafePadding = DEFAULT_FIXED_PAGE_PADDING,
): ViewportTransform {
  const availW = Math.max(80, stageWidth - pad.left - pad.right);
  const availH = Math.max(80, stageHeight - pad.top - pad.bottom);
  const active = layout.activeSheet;
  const fitZoom = clampZoom(
    Math.min(availW / Math.max(1, active.width), availH / Math.max(1, active.height), 1.5),
  );
  const zoom = Math.min(MAX_ZOOM, Math.max(fitZoom, clampZoom(camera.zoom)));
  const scaledW = layout.totalWidth * zoom;
  const scaledH = layout.totalHeight * zoom;

  let x: number;
  if (scaledW <= availW) {
    const minX = pad.left;
    const maxX = stageWidth - pad.right - scaledW;
    x = Math.min(maxX, Math.max(minX, camera.x));
  } else {
    const minX = stageWidth - pad.right - scaledW;
    const maxX = pad.left;
    x = Math.min(maxX, Math.max(minX, camera.x));
  }

  let y: number;
  if (scaledH <= availH) {
    const minY = pad.top;
    const maxY = stageHeight - pad.bottom - scaledH;
    y = Math.min(maxY, Math.max(minY, camera.y));
  } else {
    const minY = stageHeight - pad.bottom - scaledH;
    const maxY = pad.top;
    y = Math.min(maxY, Math.max(minY, camera.y));
  }

  return { x, y, zoom };
}

export function boxesIntersect(a: BoundingBox, b: BoundingBox): boolean {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

export function expandBox(box: BoundingBox, pad: number): BoundingBox {
  return [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad];
}

export function unionBoxes(boxes: BoundingBox[]): BoundingBox | null {
  if (boxes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const box of boxes) {
    if (box[0] < minX) minX = box[0];
    if (box[1] < minY) minY = box[1];
    if (box[2] > maxX) maxX = box[2];
    if (box[3] > maxY) maxY = box[3];
  }
  return [minX, minY, maxX, maxY];
}
