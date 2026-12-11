import { createId, type CanvasElement } from '@/core/model';
import { getElementBBox } from '@/core/geometry';

export interface CustomStylePreset {
  id: string;
  name: string;
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  dash?: number[];
  cornerRadius?: number;
  shadowBlur?: number;
}

export interface SavedComponent {
  id: string;
  name: string;
  elementCount: number;
  elements: CanvasElement[];
  createdAt: number;
}

const CUSTOM_STYLES_KEY = 'inkboard:custom-style-presets:v1';
const SAVED_COMPONENTS_KEY = 'inkboard:reusable-components:v1';

export function loadCustomStylePresets(): CustomStylePreset[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_STYLES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is CustomStylePreset =>
        Boolean(p && typeof p.id === 'string' && typeof p.name === 'string' && typeof p.strokeColor === 'string'),
    );
  } catch {
    return [];
  }
}

export function persistCustomStylePresets(presets: CustomStylePreset[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(CUSTOM_STYLES_KEY, JSON.stringify(presets));
  } catch {
    // ignore storage quota errors
  }
}

export function createCustomStylePreset(
  name: string,
  style: CustomStylePreset['strokeColor'] extends string
    ? Omit<CustomStylePreset, 'id' | 'name'>
    : never,
): CustomStylePreset {
  return {
    id: createId(),
    name: name.trim().slice(0, 40) || 'Custom Style',
    ...style,
  };
}

/**
 * Normalizes a set of selected canvas elements so their top-left bounding box starts at (0, 0).
 * Keeps internal connector bindings and relative geometry intact for clean re-stamping anywhere.
 */
export function normalizeElementsForComponent(elements: CanvasElement[]): CanvasElement[] {
  if (elements.length === 0) return [];
  let minX = Infinity;
  let minY = Infinity;
  for (const el of elements) {
    const box = getElementBBox(el);
    if (box[0] < minX) minX = box[0];
    if (box[1] < minY) minY = box[1];
  }
  if (!Number.isFinite(minX)) minX = 0;
  if (!Number.isFinite(minY)) minY = 0;

  return elements.map((el) => {
    if (el.type === 'stroke') {
      const shiftedPts = el.points.map((pt) =>
        pt.length === 4
          ? ([pt[0] - minX, pt[1] - minY, pt[2], pt[3]] as [number, number, number, number?])
          : ([pt[0] - minX, pt[1] - minY, pt[2]] as [number, number, number]),
      );
      return {
        ...el,
        points: shiftedPts,
        bbox: [el.bbox[0] - minX, el.bbox[1] - minY, el.bbox[2] - minX, el.bbox[3] - minY],
        transform: {
          ...el.transform,
          x: el.transform.x - minX,
          y: el.transform.y - minY,
        },
      };
    }
    if (el.type === 'connector') {
      return {
        ...el,
        startBinding: {
          ...el.startBinding,
          fallbackPoint: {
            x: el.startBinding.fallbackPoint.x - minX,
            y: el.startBinding.fallbackPoint.y - minY,
          },
        },
        endBinding: {
          ...el.endBinding,
          fallbackPoint: {
            x: el.endBinding.fallbackPoint.x - minX,
            y: el.endBinding.fallbackPoint.y - minY,
          },
        },
        waypoints: el.waypoints.map((w) => ({ x: w.x - minX, y: w.y - minY })),
        transform: {
          ...el.transform,
          x: el.transform.x - minX,
          y: el.transform.y - minY,
        },
      };
    }
    return {
      ...el,
      transform: {
        ...el.transform,
        x: el.transform.x - minX,
        y: el.transform.y - minY,
      },
    };
  });
}

export function loadSavedComponents(): SavedComponent[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(SAVED_COMPONENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (c): c is SavedComponent =>
        Boolean(c && typeof c.id === 'string' && typeof c.name === 'string' && Array.isArray(c.elements)),
    );
  } catch {
    return [];
  }
}

export function persistSavedComponents(components: SavedComponent[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SAVED_COMPONENTS_KEY, JSON.stringify(components));
  } catch {
    // ignore storage quota errors
  }
}

export function createSavedComponent(name: string, elements: CanvasElement[]): SavedComponent {
  const normalized = normalizeElementsForComponent(elements);
  return {
    id: createId(),
    name: name.trim().slice(0, 48) || 'Saved Component',
    elementCount: normalized.length,
    elements: normalized,
    createdAt: Date.now(),
  };
}
