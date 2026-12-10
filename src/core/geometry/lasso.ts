import type { BoundingBox, CanvasElement, ConnectorElement, Point2D } from '@/core/model';
import { computeConnectorPoints, resolveConnectorEndpoints } from './connectors';

export function isPointInPolygon(point: Point2D, polygon: Point2D[]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const pi = polygon[i]!;
    const pj = polygon[j]!;
    const intersect =
      pi.y > point.y !== pj.y > point.y &&
      point.x < ((pj.x - pi.x) * (point.y - pi.y)) / (pj.y - pi.y + 1e-12) + pi.x;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function doesSegmentIntersectBox(a: Point2D, b: Point2D, box: BoundingBox): boolean {
  const [minX, minY, maxX, maxY] = box;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;

  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-12) {
      return q >= 0;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };

  if (
    clip(-dx, a.x - minX) &&
    clip(dx, maxX - a.x) &&
    clip(-dy, a.y - minY) &&
    clip(dy, maxY - a.y)
  ) {
    return t0 <= t1;
  }
  return false;
}

export function getConnectorPolyline(
  connector: ConnectorElement,
  elementsById?: Map<string, CanvasElement>,
): Point2D[] {
  const { start, end } = elementsById
    ? resolveConnectorEndpoints(connector, elementsById)
    : {
        start: connector.startBinding.fallbackPoint,
        end: connector.endBinding.fallbackPoint,
      };
  return computeConnectorPoints(start, end, connector.routing, connector.waypoints);
}

export function doesConnectorIntersectBox(
  connector: ConnectorElement,
  box: BoundingBox,
  elementsById?: Map<string, CanvasElement>,
): boolean {
  const pts = getConnectorPolyline(connector, elementsById);
  if (pts.length === 0) return false;
  if (pts.length === 1) {
    const p = pts[0]!;
    return p.x >= box[0] && p.x <= box[2] && p.y >= box[1] && p.y <= box[3];
  }
  for (let i = 0; i < pts.length - 1; i++) {
    if (doesSegmentIntersectBox(pts[i]!, pts[i + 1]!, box)) {
      return true;
    }
  }
  return false;
}

export function getElementBBox(el: CanvasElement): BoundingBox {
  if (el.type === 'stroke') {
    return el.bbox;
  }
  if (el.type === 'connector') {
    const pts = getConnectorPolyline(el);
    if (pts.length === 0) return [0, 0, 1, 1];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return [minX, minY, Math.max(minX + 1, maxX), Math.max(minY + 1, maxY)];
  }
  return [
    el.transform.x,
    el.transform.y,
    el.transform.x + Math.max(1, el.transform.width),
    el.transform.y + Math.max(1, el.transform.height),
  ];
}

export function isElementInsideLasso(
  el: CanvasElement,
  polygon: Point2D[],
  elementsById?: Map<string, CanvasElement>,
): boolean {
  if (polygon.length < 3) return false;
  if (el.type === 'stroke') {
    let insideCount = 0;
    const step = Math.max(1, Math.floor(el.points.length / 20));
    let sampled = 0;
    for (let i = 0; i < el.points.length; i += step) {
      const pt = el.points[i]!;
      sampled++;
      if (isPointInPolygon({ x: pt[0], y: pt[1] }, polygon)) {
        insideCount++;
      }
    }
    return sampled > 0 && insideCount / sampled >= 0.4;
  }
  if (el.type === 'connector') {
    const pts = getConnectorPolyline(el, elementsById);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!;
      if (isPointInPolygon(p, polygon)) return true;
      if (i + 1 < pts.length) {
        const next = pts[i + 1]!;
        const mid: Point2D = { x: (p.x + next.x) / 2, y: (p.y + next.y) / 2 };
        if (isPointInPolygon(mid, polygon)) return true;
      }
    }
    return false;
  }
  const box = getElementBBox(el);
  const center: Point2D = {
    x: (box[0] + box[2]) / 2,
    y: (box[1] + box[3]) / 2,
  };
  return isPointInPolygon(center, polygon);
}

export function hitTestBoxElement(el: CanvasElement, point: Point2D, pad = 6): boolean {
  const box = getElementBBox(el);
  return (
    point.x >= box[0] - pad &&
    point.x <= box[2] + pad &&
    point.y >= box[1] - pad &&
    point.y <= box[3] + pad
  );
}
