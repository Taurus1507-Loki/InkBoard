import type { CanvasElement } from '@/core/model';
import { getElementBBox } from './lasso';

export type AlignMode = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';
export type DistributeAxis = 'horizontal' | 'vertical';

export function snapValueToGrid(value: number, gridSize: number): number {
  if (gridSize <= 0) return value;
  return Math.round(value / gridSize) * gridSize;
}

export function computeAlignedDeltas(
  elements: CanvasElement[],
  mode: AlignMode,
): Map<string, { dx: number; dy: number }> {
  const result = new Map<string, { dx: number; dy: number }>();
  if (elements.length < 2) return result;

  const boxes = elements.map((el) => ({ el, box: getElementBBox(el) }));
  const minX = Math.min(...boxes.map((b) => b.box[0]));
  const maxX = Math.max(...boxes.map((b) => b.box[2]));
  const minY = Math.min(...boxes.map((b) => b.box[1]));
  const maxY = Math.max(...boxes.map((b) => b.box[3]));
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  for (const { el, box } of boxes) {
    if (el.locked) continue;
    let dx = 0;
    let dy = 0;
    const w = box[2] - box[0];
    const h = box[3] - box[1];
    switch (mode) {
      case 'left':
        dx = minX - box[0];
        break;
      case 'centerX':
        dx = midX - (box[0] + w / 2);
        break;
      case 'right':
        dx = maxX - box[2];
        break;
      case 'top':
        dy = minY - box[1];
        break;
      case 'centerY':
        dy = midY - (box[1] + h / 2);
        break;
      case 'bottom':
        dy = maxY - box[3];
        break;
    }
    if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
      result.set(el.id, { dx, dy });
    }
  }
  return result;
}

export function computeDistributedDeltas(
  elements: CanvasElement[],
  axis: DistributeAxis,
): Map<string, { dx: number; dy: number }> {
  const result = new Map<string, { dx: number; dy: number }>();
  if (elements.length < 3) return result;

  const items = elements
    .filter((e) => !e.locked)
    .map((el) => ({ el, box: getElementBBox(el) }));
  if (items.length < 3) return result;

  if (axis === 'horizontal') {
    items.sort((a, b) => a.box[0] - b.box[0]);
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const totalWidths = items.reduce((sum, i) => sum + (i.box[2] - i.box[0]), 0);
    const span = last.box[2] - first.box[0];
    const gap = (span - totalWidths) / (items.length - 1);
    let cursor = first.box[0];
    for (const item of items) {
      const dx = cursor - item.box[0];
      if (Math.abs(dx) > 0.01) result.set(item.el.id, { dx, dy: 0 });
      cursor += item.box[2] - item.box[0] + gap;
    }
  } else {
    items.sort((a, b) => a.box[1] - b.box[1]);
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const totalHeights = items.reduce((sum, i) => sum + (i.box[3] - i.box[1]), 0);
    const span = last.box[3] - first.box[1];
    const gap = (span - totalHeights) / (items.length - 1);
    let cursor = first.box[1];
    for (const item of items) {
      const dy = cursor - item.box[1];
      if (Math.abs(dy) > 0.01) result.set(item.el.id, { dx: 0, dy });
      cursor += item.box[3] - item.box[1] + gap;
    }
  }

  return result;
}

export interface SnapGuide {
  orientation: 'vertical' | 'horizontal';
  position: number;
}

export function computeSmartSnap(
  movingBox: [number, number, number, number],
  otherElements: CanvasElement[],
  threshold = 6,
): { dx: number; dy: number; guides: SnapGuide[] } {
  const guides: SnapGuide[] = [];
  let bestDx = 0;
  let bestDy = 0;
  let minDistX = threshold + 1;
  let minDistY = threshold + 1;

  const mLeft = movingBox[0];
  const mRight = movingBox[2];
  const mMidX = (mLeft + mRight) / 2;
  const mTop = movingBox[1];
  const mBottom = movingBox[3];
  const mMidY = (mTop + mBottom) / 2;

  for (const el of otherElements) {
    if (!el.visible) continue;
    const b = getElementBBox(el);
    const xTargets = [b[0], (b[0] + b[2]) / 2, b[2]];
    const yTargets = [b[1], (b[1] + b[3]) / 2, b[3]];

    for (const tx of xTargets) {
      for (const mx of [mLeft, mMidX, mRight]) {
        const diff = tx - mx;
        if (Math.abs(diff) < minDistX) {
          minDistX = Math.abs(diff);
          bestDx = diff;
        }
      }
    }

    for (const ty of yTargets) {
      for (const my of [mTop, mMidY, mBottom]) {
        const diff = ty - my;
        if (Math.abs(diff) < minDistY) {
          minDistY = Math.abs(diff);
          bestDy = diff;
        }
      }
    }
  }

  if (minDistX <= threshold) {
    guides.push({ orientation: 'vertical', position: mLeft + bestDx });
  } else {
    bestDx = 0;
  }

  if (minDistY <= threshold) {
    guides.push({ orientation: 'horizontal', position: mTop + bestDy });
  } else {
    bestDy = 0;
  }

  return { dx: bestDx, dy: bestDy, guides };
}
