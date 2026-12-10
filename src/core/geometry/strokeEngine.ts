import { getStroke } from 'perfect-freehand';
import type {
  BoundingBox,
  InkToolPreset,
  Point2D,
  StrokeOptions,
  StrokePoint,
} from '@/core/model';

export interface InkPresetConfig {
  id: InkToolPreset;
  label: string;
  defaultSize: number;
  defaultOpacity: number;
  thinning: number;
  smoothing: number;
  streamline: number;
  simulatePressure: boolean;
  compositeOperation: GlobalCompositeOperation;
}

export const INK_PRESETS: Record<InkToolPreset, InkPresetConfig> = {
  ballpoint: {
    id: 'ballpoint',
    label: 'Ballpoint',
    defaultSize: 4,
    defaultOpacity: 1,
    thinning: 0.15,
    smoothing: 0.5,
    streamline: 0.5,
    simulatePressure: true,
    compositeOperation: 'source-over',
  },
  fountain: {
    id: 'fountain',
    label: 'Fountain',
    defaultSize: 5.5,
    defaultOpacity: 1,
    thinning: 0.65,
    smoothing: 0.65,
    streamline: 0.55,
    simulatePressure: true,
    compositeOperation: 'source-over',
  },
  pencil: {
    id: 'pencil',
    label: 'Pencil',
    defaultSize: 3.5,
    defaultOpacity: 0.72,
    thinning: 0.35,
    smoothing: 0.35,
    streamline: 0.3,
    simulatePressure: true,
    compositeOperation: 'source-over',
  },
  marker: {
    id: 'marker',
    label: 'Marker',
    defaultSize: 10,
    defaultOpacity: 0.9,
    thinning: 0.08,
    smoothing: 0.6,
    streamline: 0.6,
    simulatePressure: false,
    compositeOperation: 'source-over',
  },
  highlighter: {
    id: 'highlighter',
    label: 'Highlighter',
    defaultSize: 22,
    defaultOpacity: 0.34,
    thinning: 0,
    smoothing: 0.5,
    streamline: 0.5,
    simulatePressure: false,
    compositeOperation: 'source-over',
  },
};

export const DEFAULT_INK_SWATCHES = [
  { name: 'Lime', color: '#c6f043' },
  { name: 'Amber', color: '#f59e0b' },
  { name: 'Warm Cream', color: '#fef08a' },
  { name: 'Sky Blue', color: '#38bdf8' },
  { name: 'Coral', color: '#fb7185' },
  { name: 'Ink White', color: '#f8fafc' },
] as const;

export function buildStrokeOutline(points: StrokePoint[], options: StrokeOptions): number[][] {
  if (points.length === 0) return [];
  const input = points.map((p) => [p[0], p[1], p[2]]);
  return getStroke(input, {
    size: options.size,
    thinning: options.thinning,
    smoothing: options.smoothing,
    streamline: options.streamline,
    simulatePressure: options.simulatePressure,
    easing: (t) => t,
    start: { taper: 0, cap: true },
    end: { taper: 0, cap: true },
  });
}

function average(a: number, b: number): number {
  return (a + b) / 2;
}

export function getSvgPathFromStroke(outline: number[][]): string {
  const len = outline.length;
  if (len < 2) return '';

  const first = outline[0];
  const second = outline[1];
  if (!first || !second) return '';

  let a = first;
  let b = second;
  const c = outline[2] ?? second;

  let result = `M${a[0]!.toFixed(2)},${a[1]!.toFixed(2)} Q${b[0]!.toFixed(2)},${b[1]!.toFixed(2)} ${average(b[0]!, c[0]!).toFixed(2)},${average(b[1]!, c[1]!).toFixed(2)} T`;

  for (let i = 2, max = len - 1; i < max; i++) {
    a = outline[i]!;
    b = outline[i + 1]!;
    result += `${average(a[0]!, b[0]!).toFixed(2)},${average(a[1]!, b[1]!).toFixed(2)} `;
  }

  result += 'Z';
  return result;
}

export function getStrokeSvgPath(points: StrokePoint[], options: StrokeOptions): string {
  if (points.length === 1) {
    const pt = points[0]!;
    const r = Math.max(1, options.size / 2);
    return `M${(pt[0] - r).toFixed(2)},${pt[1].toFixed(2)} a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 ${(r * 2).toFixed(2)},0 a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 -${(r * 2).toFixed(2)},0 Z`;
  }
  return getSvgPathFromStroke(buildStrokeOutline(points, options));
}

export function computePointsBBox(points: StrokePoint[], pad = 0): BoundingBox {
  if (points.length === 0) return [0, 0, 0, 0];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of points) {
    if (pt[0] < minX) minX = pt[0];
    if (pt[1] < minY) minY = pt[1];
    if (pt[0] > maxX) maxX = pt[0];
    if (pt[1] > maxY) maxY = pt[1];
  }
  return [minX - pad, minY - pad, maxX + pad, maxY + pad];
}

export function applyStraightLineConstraint(points: StrokePoint[]): StrokePoint[] {
  if (points.length < 2) return points;
  const start = points[0]!;
  const end = points[points.length - 1]!;
  const steps = Math.max(4, Math.min(32, Math.ceil(Math.hypot(end[0] - start[0], end[1] - start[1]) / 12)));
  const result: StrokePoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    result.push([
      start[0] + (end[0] - start[0]) * t,
      start[1] + (end[1] - start[1]) * t,
      start[2] + (end[2] - start[2]) * t,
      end[3],
    ]);
  }
  return result;
}

export function translateStrokePoints(points: StrokePoint[], dx: number, dy: number): StrokePoint[] {
  return points.map((p) => [p[0] + dx, p[1] + dy, p[2], p[3]]);
}

export function transformStrokePoints(
  points: StrokePoint[],
  pivot: Point2D,
  scaleX: number,
  scaleY: number,
  rotationRad: number,
  dx = 0,
  dy = 0,
): StrokePoint[] {
  const cos = Math.cos(rotationRad);
  const sin = Math.sin(rotationRad);
  return points.map((p) => {
    const lx = (p[0] - pivot.x) * scaleX;
    const ly = (p[1] - pivot.y) * scaleY;
    const rx = lx * cos - ly * sin + pivot.x + dx;
    const ry = lx * sin + ly * cos + pivot.y + dy;
    return [rx, ry, p[2], p[3]];
  });
}
