import type { ActiveCanvasTool } from './canvasStore';

export type RadialActionId =
  | 'pen'
  | 'text'
  | 'eraser'
  | 'colors'
  | 'highlighter'
  | 'paste'
  | 'lasso'
  | 'select'
  | 'hand'
  | 'figures'
  | 'delete-or-undo';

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

export interface RadialColorSubMeta {
  name: string;
  color: string;
}

export const RADIAL_SLICES: RadialSliceMeta[] = [
  { id: 'figures', label: 'Figures', shortLabel: 'Shapes', accent: '#22c55e' },
  { id: 'text', label: 'Text Mode', shortLabel: 'Text', accent: '#38bdf8' },
  { id: 'eraser', label: 'Eraser', shortLabel: 'Erase', accent: '#f43f5e' },
  { id: 'colors', label: 'Color Picker', shortLabel: 'Color', accent: '#ec4899' },
  { id: 'highlighter', label: 'Highlighter', shortLabel: 'Mark', accent: '#c6f043' },
  { id: 'paste', label: 'Paste Text', shortLabel: 'Paste', accent: '#a855f7' },
  { id: 'lasso', label: 'Square Lasso', shortLabel: 'Lasso', accent: '#14b8a6' },
  { id: 'select', label: 'Select', shortLabel: 'Select', accent: '#3b82f6' },
  { id: 'hand', label: 'Pan Canvas', shortLabel: 'Pan', accent: '#06b6d4' },
  { id: 'pen', label: 'Handwriting', shortLabel: 'Write', accent: '#f59e0b' },
  { id: 'delete-or-undo', label: 'Delete / Undo', shortLabel: 'Delete', accent: '#ef4444' },
];

export const RADIAL_FIGURE_SUBS: RadialFigureSubMeta[] = [
  { tool: 'rect', label: 'Rectangle', shortLabel: 'Rect' },
  { tool: 'ellipse', label: 'Circle', shortLabel: 'Circle' },
  { tool: 'connector', label: 'Arrow', shortLabel: 'Arrow' },
  { tool: 'line', label: 'Line', shortLabel: 'Line' },
  { tool: 'diamond', label: 'Diamond', shortLabel: 'Diamond' },
  { tool: 'triangle', label: 'Triangle', shortLabel: 'Triangle' },
];

export function getRadialColorSubs(lightCanvas: boolean): RadialColorSubMeta[] {
  return [
    { name: lightCanvas ? 'Black' : 'White', color: lightCanvas ? '#0f172a' : '#f8fafc' },
    { name: 'Red', color: '#ef4444' },
    { name: 'Green', color: '#84cc16' },
    { name: 'Yellow', color: '#facc15' },
    { name: 'Pink', color: '#ec4899' },
    { name: 'Blue', color: '#3b82f6' },
  ];
}

export const RADIAL_DEAD_ZONE = 26;
export const RADIAL_OUTER_R = 126;
export const COLOR_ARC_START_DEG = 36;
export const COLOR_ARC_END_DEG = 180;
export const FIGURE_ARC_START_DEG = -72;
export const FIGURE_ARC_END_DEG = 72;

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

function computeSubArcIndex(
  dx: number,
  dy: number,
  startDeg: number,
  endDeg: number,
  count: number,
): number | null {
  const dist = Math.hypot(dx, dy);
  if (dist < RADIAL_OUTER_R) return null;
  const rad = Math.atan2(dy, dx);
  let degFromTop = ((rad * 180) / Math.PI + 90 + 360) % 360;
  // Support arcs crossing 12 o'clock (e.g. -72° .. +72°)
  if (startDeg < 0 && degFromTop > 180) {
    degFromTop -= 360;
  }
  const span = endDeg - startDeg;
  if (degFromTop >= startDeg - 14 && degFromTop <= endDeg + 14) {
    const clamped = Math.max(startDeg, Math.min(endDeg - 0.01, degFromTop));
    const idx = Math.floor(((clamped - startDeg) / span) * count);
    return Math.max(0, Math.min(count - 1, idx));
  }
  return null;
}

export function computeFigureSubIndex(dx: number, dy: number): number | null {
  return computeSubArcIndex(
    dx,
    dy,
    FIGURE_ARC_START_DEG,
    FIGURE_ARC_END_DEG,
    RADIAL_FIGURE_SUBS.length,
  );
}

export function computeColorSubIndex(dx: number, dy: number): number | null {
  return computeSubArcIndex(dx, dy, COLOR_ARC_START_DEG, COLOR_ARC_END_DEG, 6);
}

/**
 * True when an active stylus (e.g. Samsung S-Pen) has its side/barrel button held.
 * Covers both W3C secondary barrel button (button 2 / bitmask 2) and
 * eraser/clear side button (button 5 / bitmask 32) reported by Samsung Galaxy Tabs.
 */
export function isPenSideButtonHeld(e: {
  pointerType: string;
  button?: number;
  buttons?: number;
}): boolean {
  if (e.pointerType !== 'pen') return false;
  const btn = e.button ?? -1;
  const mask = e.buttons ?? 0;
  return btn === 2 || btn === 5 || (mask & 2) !== 0 || (mask & 32) !== 0;
}

/**
 * True when a pointerdown event should open the Radial Tool Meter:
 * - Mouse right-click (button 2)
 * - Active stylus (Samsung S-Pen, Wacom, Surface pen) side button press
 */
export function isRadialTriggerPointerDown(e: {
  pointerType: string;
  button: number;
  buttons?: number;
}): boolean {
  if (e.pointerType === 'mouse' && e.button === 2) return true;
  return isPenSideButtonHeld(e);
}
