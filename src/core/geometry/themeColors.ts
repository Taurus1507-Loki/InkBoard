import type { ThemeMode } from '@/core/model';

export const ADAPTIVE_LIGHT_INK = '#0f172a'; // Black on white canvas
export const ADAPTIVE_DARK_INK = '#f8fafc'; // White on dark canvas

const NEAR_WHITE_HEX = new Set(['#ffffff', '#fff', '#f8fafc', '#f3f4f6', '#e2e8f0']);
const NEAR_BLACK_HEX = new Set(['#000000', '#000', '#0f172a', '#111827', '#1e293b']);

export function isLightSurfaceColor(bgHex: string): boolean {
  const c = bgHex.trim().toLowerCase();
  if (c === '#1b1c1e' || c === '#121316' || c === '#1e2025') return false;
  if (c === '#ffffff' || c === '#fff' || c === '#f8fafc' || c === '#f1f5f9') return true;
  const cleaned = c.replace('#', '');
  if (cleaned.length === 6) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance > 0.55;
  }
  return false;
}

/**
 * Automatically flips default Black <-> White colors so text, figures, and strokes
 * always remain high-contrast when switching between white (light) and dark canvases.
 */
export function resolveAdaptiveColor(color: string, isLightCanvas: boolean): string {
  const normalized = color.trim().toLowerCase();
  if (isLightCanvas && NEAR_WHITE_HEX.has(normalized)) {
    return ADAPTIVE_LIGHT_INK;
  }
  if (!isLightCanvas && NEAR_BLACK_HEX.has(normalized)) {
    return ADAPTIVE_DARK_INK;
  }
  return color;
}

export interface PaletteSwatch {
  name: string;
  ariaName: string;
  color: string;
}

export function getDefaultPaletteSwatches(isLightCanvas: boolean): PaletteSwatch[] {
  return [
    {
      name: isLightCanvas ? 'Black' : 'White',
      ariaName: isLightCanvas ? 'Color Black' : 'Color White',
      color: isLightCanvas ? ADAPTIVE_LIGHT_INK : ADAPTIVE_DARK_INK,
    },
    { name: 'Red', ariaName: 'Color Red', color: '#ef4444' },
    { name: 'Green', ariaName: 'Color Lime', color: isLightCanvas ? '#16a34a' : '#84cc16' },
    { name: 'Yellow', ariaName: 'Color Yellow', color: isLightCanvas ? '#eab308' : '#facc15' },
    { name: 'Pink', ariaName: 'Color Pink', color: '#ec4899' },
    { name: 'Amber', ariaName: 'Color Amber', color: '#f59e0b' },
  ];
}

export function isCanvasLight(
  theme: ThemeMode,
  activePage?: { kind: 'fixed' | 'infinite'; backgroundColor: string } | null,
): boolean {
  if (activePage && activePage.kind === 'fixed') {
    return isLightSurfaceColor(activePage.backgroundColor);
  }
  return theme === 'light';
}
