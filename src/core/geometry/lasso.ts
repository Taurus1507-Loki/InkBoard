import type { BoundingBox, CanvasElement, Point2D } from '@/core/model';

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

export function getElementBBox(el: CanvasElement): BoundingBox {
  if (el.type === 'stroke') {
    return el.bbox;
  }
  return [
    el.transform.x,
    el.transform.y,
    el.transform.x + Math.max(1, el.transform.width),
    el.transform.y + Math.max(1, el.transform.height),
  ];
}

export function isElementInsideLasso(el: CanvasElement, polygon: Point2D[]): boolean {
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
