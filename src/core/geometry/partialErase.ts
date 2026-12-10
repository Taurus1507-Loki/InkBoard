import { createId, type Point2D, type StrokeElement, type StrokePoint } from '@/core/model';
import { computePointsBBox } from './strokeEngine';
import { boxesIntersect, expandBox } from './viewport';

export function distanceToSegmentSquared(p: Point2D, a: Point2D, b: Point2D): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq === 0) {
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    return dx * dx + dy * dy;
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq));
  const projX = a.x + t * abx;
  const projY = a.y + t * aby;
  const dx = p.x - projX;
  const dy = p.y - projY;
  return dx * dx + dy * dy;
}

export function hitTestStroke(stroke: StrokeElement, point: Point2D, radius: number): boolean {
  const hitRadius = radius + stroke.strokeOptions.size / 2;
  const queryBox = expandBox([point.x, point.y, point.x, point.y], hitRadius);
  if (!boxesIntersect(stroke.bbox, queryBox)) return false;

  const rSq = hitRadius * hitRadius;
  const pts = stroke.points;
  if (pts.length === 1) {
    const p0 = pts[0]!;
    return (p0[0] - point.x) ** 2 + (p0[1] - point.y) ** 2 <= rSq;
  }

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    if (distanceToSegmentSquared(point, { x: a[0], y: a[1] }, { x: b[0], y: b[1] }) <= rSq) {
      return true;
    }
  }
  return false;
}

function isPointErased(pt: StrokePoint, eraserPath: Point2D[], radiusSq: number): boolean {
  const target: Point2D = { x: pt[0], y: pt[1] };
  if (eraserPath.length === 1) {
    const e0 = eraserPath[0]!;
    return (e0.x - target.x) ** 2 + (e0.y - target.y) ** 2 <= radiusSq;
  }
  for (let i = 0; i < eraserPath.length - 1; i++) {
    if (distanceToSegmentSquared(target, eraserPath[i]!, eraserPath[i + 1]!) <= radiusSq) {
      return true;
    }
  }
  return false;
}

/**
 * Splits a stroke's geometry against an eraser path, returning surviving sub-strokes
 * that preserve all original styling, tool preset, zIndex, and parentId.
 */
export function splitStrokeByEraser(
  stroke: StrokeElement,
  eraserPath: Point2D[],
  eraserRadius: number,
): { modified: boolean; replacements: StrokeElement[] } {
  if (stroke.locked || eraserPath.length === 0 || stroke.points.length === 0) {
    return { modified: false, replacements: [stroke] };
  }

  const effectiveRadius = eraserRadius + stroke.strokeOptions.size * 0.35;
  const radiusSq = effectiveRadius * effectiveRadius;

  // Quick AABB rejection
  let eMinX = Infinity;
  let eMinY = Infinity;
  let eMaxX = -Infinity;
  let eMaxY = -Infinity;
  for (const e of eraserPath) {
    if (e.x < eMinX) eMinX = e.x;
    if (e.y < eMinY) eMinY = e.y;
    if (e.x > eMaxX) eMaxX = e.x;
    if (e.y > eMaxY) eMaxY = e.y;
  }
  if (!boxesIntersect(stroke.bbox, expandBox([eMinX, eMinY, eMaxX, eMaxY], effectiveRadius))) {
    return { modified: false, replacements: [stroke] };
  }

  // Densify long segments slightly so partial erase cuts cleanly even across straight lines
  const dense: StrokePoint[] = [];
  const stepDist = Math.max(3, effectiveRadius * 0.45);
  for (let i = 0; i < stroke.points.length; i++) {
    const curr = stroke.points[i]!;
    dense.push(curr);
    if (i < stroke.points.length - 1) {
      const next = stroke.points[i + 1]!;
      const dist = Math.hypot(next[0] - curr[0], next[1] - curr[1]);
      if (dist > stepDist) {
        const subSteps = Math.min(64, Math.ceil(dist / stepDist));
        for (let s = 1; s < subSteps; s++) {
          const t = s / subSteps;
          dense.push([
            curr[0] + (next[0] - curr[0]) * t,
            curr[1] + (next[1] - curr[1]) * t,
            curr[2] + (next[2] - curr[2]) * t,
            curr[3],
          ]);
        }
      }
    }
  }

  let erasedCount = 0;
  const chunks: StrokePoint[][] = [];
  let current: StrokePoint[] = [];

  for (const pt of dense) {
    if (isPointErased(pt, eraserPath, radiusSq)) {
      erasedCount++;
      if (current.length >= 2) {
        chunks.push(current);
      }
      current = [];
    } else {
      current.push(pt);
    }
  }
  if (current.length >= 2) {
    chunks.push(current);
  }

  if (erasedCount === 0) {
    return { modified: false, replacements: [stroke] };
  }

  const now = Date.now();
  const replacements: StrokeElement[] = chunks.map((pts) => {
    const bbox = computePointsBBox(pts, stroke.strokeOptions.size / 2);
    return {
      ...stroke,
      id: createId(),
      points: pts,
      bbox,
      transform: {
        x: bbox[0],
        y: bbox[1],
        width: Math.max(1, bbox[2] - bbox[0]),
        height: Math.max(1, bbox[3] - bbox[1]),
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
      updatedAt: now,
    };
  });

  return { modified: true, replacements };
}
