import type { ActiveCanvasTool } from './canvasStore';

export type RadialActionId =
  | 'pen'
  | 'text'
  | 'eraser'
  | 'highlighter'
  | 'paste'
  | 'lasso'
  | 'select'
  | 'figures'
  | 'undo';

export interface RadialSliceMeta {
  id: RadialActionId;
  label: string;
  shortLabel: string;
  accent: string;
}

export interface RadialFigureSubMeta {
  tool: ActiveCanvasTool;
  label: string;
  shortLabel: string;
}

export const RADIAL_SLICES: RadialSliceMeta[] = [
  { id: 'pen', label: 'Handwriting', shortLabel: 'Write', accent: '#f59e0b' },
  { id: 'text', label: 'Text Mode', shortLabel: 'Text', accent: '#38bdf8' },
  { id: 'eraser', label: 'Eraser', shortLabel: 'Erase', accent: '#f43f5e' },
  { id: 'highlighter', label: 'Highlighter', shortLabel: 'Mark', accent: '#c6f043' },
  { id: 'paste', label: 'Paste Text', shortLabel: 'Paste', accent: '#a855f7' },
  { id: 'lasso', label: 'Square Lasso', shortLabel: 'Lasso', accent: '#14b8a6' },
  { id: 'select', label: 'Select', shortLabel: 'Select', accent: '#3b82f6' },
  { id: 'figures', label: 'Figures', shortLabel: 'Shapes', accent: '#22c55e' },
  { id: 'undo', label: 'Undo', shortLabel: 'Undo', accent: '#94a3b8' },
];

export const RADIAL_FIGURE_SUBS: RadialFigureSubMeta[] = [
  { tool: 'rect', label: 'Rectangle', shortLabel: 'Rect' },
  { tool: 'ellipse', label: 'Circle', shortLabel: 'Circle' },
  { tool: 'connector', label: 'Arrow', shortLabel: 'Arrow' },
  { tool: 'line', label: 'Line', shortLabel: 'Line' },
  { tool: 'diamond', label: 'Diamond', shortLabel: 'Diamond' },
  { tool: 'triangle', label: 'Triangle', shortLabel: 'Triangle' },
];

export const RADIAL_DEAD_ZONE = 26;
export const RADIAL_OUTER_R = 114;
export const FIGURE_ARC_START_DEG = 200;
export const FIGURE_ARC_END_DEG = 356;

/**
 * Maps a cursor offset (dx, dy) from the radial meter center to a slice index [0..sliceCount-1],
 * with slice 0 centered straight UP (12 o'clock / -90 deg) going clockwise.
 * Returns null inside the center dead zone.
 */
export function computeRadialSliceIndex(
  dx: number,
  dy: number,
  sliceCount = RADIAL_SLICES.length,
  deadZone = RADIAL_DEAD_ZONE,
): number | null {
  const dist = Math.hypot(dx, dy);
  if (dist < deadZone || sliceCount <= 0) return null;
  const rad = Math.atan2(dy, dx);
  const degFromTop = ((rad * 180) / Math.PI + 90 + 360) % 360;
  const step = 360 / sliceCount;
  return Math.floor(((degFromTop + step / 2) % 360) / step) % sliceCount;
}

/**
 * Maps a cursor offset (dx, dy) on the outer Figures sub-arc (dist >= RADIAL_OUTER_R)
 * to one of the 6 figure tools (Rect, Circle, Arrow, Line, Diamond, Triangle).
 */
export function computeFigureSubIndex(dx: number, dy: number): number | null {
  const dist = Math.hypot(dx, dy);
  if (dist < RADIAL_OUTER_R) return null;
  const rad = Math.atan2(dy, dx);
  const degFromTop = ((rad * 180) / Math.PI + 90 + 360) % 360;
  const count = RADIAL_FIGURE_SUBS.length;
  const span = FIGURE_ARC_END_DEG - FIGURE_ARC_START_DEG;
  // Clamp slightly beyond arc ends so gliding smoothly to top/bottom figure never drops selection
  if (degFromTop >= FIGURE_ARC_START_DEG - 14 && degFromTop <= FIGURE_ARC_END_DEG + 14) {
    const clamped = Math.max(FIGURE_ARC_START_DEG, Math.min(FIGURE_ARC_END_DEG - 0.01, degFromTop));
    const idx = Math.floor(((clamped - FIGURE_ARC_START_DEG) / span) * count);
    return Math.max(0, Math.min(count - 1, idx));
  }
  return null;
}
