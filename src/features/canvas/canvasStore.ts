import { create } from 'zustand';
import {
  CURRENT_SCHEMA_VERSION,
  createId,
  type CanvasElement,
  type FileRecord,
  type InkToolPreset,
  type Page,
  type StrokeElement,
  type StrokePoint,
} from '@/core/model';
import {
  DEFAULT_INK_SWATCHES,
  INK_PRESETS,
  computePointsBBox,
  splitStrokeByEraser,
  transformStrokePoints,
  translateStrokePoints,
  type ViewportTransform,
} from '@/core/geometry';
import {
  CommandHistory,
  createAddElementsCommand,
  createRemoveElementsCommand,
  createReplaceElementsCommand,
  type SceneCommand,
} from '@/core/history/CommandHistory';
import {
  AutosaveCoordinator,
  ensureFileScene,
  persistCameraState,
  persistFileElements,
  requestPersistentStorage,
} from '@/storage/local/fileRepository';

export type ActiveCanvasTool = 'select' | 'hand' | 'pen' | 'highlighter' | 'eraser';
export type EraserMode = 'partial' | 'whole';

const history = new CommandHistory(100);
let autosave: AutosaveCoordinator | null = null;
let cameraTimer: ReturnType<typeof setTimeout> | null = null;

interface CanvasEditorState {
  loading: boolean;
  file: FileRecord | null;
  pages: Page[];
  activePageId: string | null;
  elements: CanvasElement[];
  selectedIds: string[];

  // Tools & ink styling
  activeTool: ActiveCanvasTool;
  inkPreset: InkToolPreset;
  inkColor: string;
  inkSize: number;
  inkOpacity: number;
  inkSmoothing: number;
  simulatePressure: boolean;
  straightLineLock: boolean;
  recentColors: string[];
  favoriteColors: string[];

  // Eraser & input
  eraserMode: EraserMode;
  eraserRadius: number;
  fingerDrawingEnabled: boolean;
  showGrid: boolean;

  // Viewport
  camera: ViewportTransform;

  // Status
  canUndo: boolean;
  canRedo: boolean;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  saveError: string | null;
  storagePersisted: boolean | null;
  toastMessage: string | null;

  // Actions
  loadFile: (fileId: string) => Promise<void>;
  flushSave: () => Promise<void>;
  setFileTitle: (title: string) => void;
  setActiveTool: (tool: ActiveCanvasTool) => void;
  setInkPreset: (preset: InkToolPreset) => void;
  setInkColor: (color: string) => void;
  toggleFavoriteColor: (color: string) => void;
  setInkSize: (size: number) => void;
  setInkOpacity: (opacity: number) => void;
  setInkSmoothing: (smoothing: number) => void;
  setSimulatePressure: (enabled: boolean) => void;
  setStraightLineLock: (locked: boolean) => void;
  setEraserMode: (mode: EraserMode) => void;
  setEraserRadius: (radius: number) => void;
  setFingerDrawingEnabled: (enabled: boolean) => void;
  setShowGrid: (show: boolean) => void;
  setCamera: (next: ViewportTransform) => void;
  setSelectedIds: (ids: string[]) => void;

  commitStroke: (points: StrokePoint[], usedPressure: boolean) => void;
  applyErasePath: (worldPath: Array<{ x: number; y: number }>) => void;
  moveSelected: (dx: number, dy: number) => void;
  transformSelected: (
    scaleX: number,
    scaleY: number,
    rotationDeg: number,
    dx?: number,
    dy?: number,
  ) => void;
  recolorSelected: (color: string) => void;
  duplicateSelected: () => void;
  toggleLockSelected: () => void;
  deleteSelected: () => void;
  undo: () => void;
  redo: () => void;
  showToast: (msg: string | null) => void;
}

function getAutosave(set: (partial: Partial<CanvasEditorState>) => void): AutosaveCoordinator {
  if (!autosave) {
    autosave = new AutosaveCoordinator((status, error) => {
      set({ saveStatus: status, saveError: error ?? null });
    }, 350);
  }
  return autosave;
}

function schedulePersist(
  get: () => CanvasEditorState,
  set: (partial: Partial<CanvasEditorState>) => void,
) {
  const coordinator = getAutosave(set);
  coordinator.schedule(async () => {
    const { file, elements } = get();
    if (!file) return;
    await persistFileElements(file.id, elements, file.title);
  });
}

function scheduleCameraPersist(get: () => CanvasEditorState) {
  if (cameraTimer) clearTimeout(cameraTimer);
  cameraTimer = setTimeout(() => {
    const { file, activePageId, camera } = get();
    if (!file) return;
    void persistCameraState({
      fileId: file.id,
      pageId: activePageId,
      x: camera.x,
      y: camera.y,
      zoom: camera.zoom,
      splitRatio: 0.5,
      viewMode: 'canvas',
      updatedAt: Date.now(),
    });
  }, 300);
}

function executeSceneCommand(
  cmd: SceneCommand,
  get: () => CanvasEditorState,
  set: (partial: Partial<CanvasEditorState>) => void,
) {
  const nextElements = history.execute(get().elements, cmd);
  set({
    elements: nextElements,
    canUndo: history.canUndo(),
    canRedo: history.canRedo(),
  });
  schedulePersist(get, set);
}

export const useCanvasStore = create<CanvasEditorState>((set, get) => ({
  loading: true,
  file: null,
  pages: [],
  activePageId: null,
  elements: [],
  selectedIds: [],

  activeTool: 'pen',
  inkPreset: 'ballpoint',
  inkColor: DEFAULT_INK_SWATCHES[1].color, // Amber default
  inkSize: INK_PRESETS.ballpoint.defaultSize,
  inkOpacity: INK_PRESETS.ballpoint.defaultOpacity,
  inkSmoothing: INK_PRESETS.ballpoint.smoothing,
  simulatePressure: true,
  straightLineLock: false,
  recentColors: DEFAULT_INK_SWATCHES.map((s) => s.color),
  favoriteColors: ['#c6f043', '#f59e0b', '#fef08a'],

  eraserMode: 'partial',
  eraserRadius: 14,
  fingerDrawingEnabled: true,
  showGrid: false,

  camera: { x: 0, y: 0, zoom: 1 },

  canUndo: false,
  canRedo: false,
  saveStatus: 'idle',
  saveError: null,
  storagePersisted: null,
  toastMessage: null,

  loadFile: async (fileId: string) => {
    set({ loading: true, selectedIds: [] });
    history.clear();
    const scene = await ensureFileScene(fileId);
    const activePageId = scene.file.activePageId ?? scene.pages[0]?.id ?? null;
    const camera: ViewportTransform = scene.camera
      ? { x: scene.camera.x, y: scene.camera.y, zoom: scene.camera.zoom }
      : { x: 0, y: 0, zoom: 1 };

    set({
      loading: false,
      file: scene.file,
      pages: scene.pages,
      activePageId,
      elements: scene.elements,
      camera,
      canUndo: false,
      canRedo: false,
      saveStatus: 'saved',
      saveError: null,
    });

    const persistStatus = await requestPersistentStorage();
    set({ storagePersisted: persistStatus.persisted });
  },

  flushSave: async () => {
    if (autosave) {
      await autosave.flush();
    }
  },

  setFileTitle: (title: string) => {
    const { file } = get();
    if (!file) return;
    set({ file: { ...file, title, updatedAt: Date.now() } });
    schedulePersist(get, set);
  },

  setActiveTool: (tool) => {
    if (tool === 'highlighter') {
      const cfg = INK_PRESETS.highlighter;
      set({
        activeTool: 'highlighter',
        inkPreset: 'highlighter',
        inkSize: cfg.defaultSize,
        inkOpacity: cfg.defaultOpacity,
        inkSmoothing: cfg.smoothing,
        selectedIds: [],
      });
      return;
    }
    if (tool === 'pen' && get().inkPreset === 'highlighter') {
      const cfg = INK_PRESETS.ballpoint;
      set({
        activeTool: 'pen',
        inkPreset: 'ballpoint',
        inkSize: cfg.defaultSize,
        inkOpacity: cfg.defaultOpacity,
        inkSmoothing: cfg.smoothing,
        selectedIds: [],
      });
      return;
    }
    set({
      activeTool: tool,
      selectedIds: tool === 'select' ? get().selectedIds : [],
    });
  },

  setInkPreset: (preset) => {
    const cfg = INK_PRESETS[preset];
    set({
      activeTool: preset === 'highlighter' ? 'highlighter' : 'pen',
      inkPreset: preset,
      inkSize: cfg.defaultSize,
      inkOpacity: cfg.defaultOpacity,
      inkSmoothing: cfg.smoothing,
      simulatePressure: cfg.simulatePressure,
      selectedIds: [],
    });
  },

  setInkColor: (color) => {
    const prevRecent = get().recentColors.filter((c) => c.toLowerCase() !== color.toLowerCase());
    set({
      inkColor: color,
      recentColors: [color, ...prevRecent].slice(0, 8),
    });
  },

  toggleFavoriteColor: (color) => {
    const normalized = color.toLowerCase();
    const existing = get().favoriteColors;
    const has = existing.some((c) => c.toLowerCase() === normalized);
    set({
      favoriteColors: has
        ? existing.filter((c) => c.toLowerCase() !== normalized)
        : [color, ...existing].slice(0, 10),
    });
  },

  setInkSize: (inkSize) => set({ inkSize: Math.max(1, Math.min(64, inkSize)) }),
  setInkOpacity: (inkOpacity) => set({ inkOpacity: Math.max(0.1, Math.min(1, inkOpacity)) }),
  setInkSmoothing: (inkSmoothing) => set({ inkSmoothing: Math.max(0, Math.min(1, inkSmoothing)) }),
  setSimulatePressure: (simulatePressure) => set({ simulatePressure }),
  setStraightLineLock: (straightLineLock) => set({ straightLineLock }),
  setEraserMode: (eraserMode) => set({ eraserMode }),
  setEraserRadius: (eraserRadius) => set({ eraserRadius: Math.max(4, Math.min(60, eraserRadius)) }),
  setFingerDrawingEnabled: (fingerDrawingEnabled) => set({ fingerDrawingEnabled }),
  setShowGrid: (showGrid) => set({ showGrid }),

  setCamera: (camera) => {
    set({ camera });
    scheduleCameraPersist(get);
  },

  setSelectedIds: (selectedIds) => set({ selectedIds }),

  commitStroke: (points, usedPressure) => {
    const {
      file,
      activePageId,
      elements,
      inkPreset,
      inkColor,
      inkSize,
      inkOpacity,
      inkSmoothing,
      simulatePressure,
    } = get();
    if (!file || !activePageId || points.length === 0) return;

    const cfg = INK_PRESETS[inkPreset];
    const maxZ = elements.reduce((acc, el) => Math.max(acc, el.zIndex), 0);
    const bbox = computePointsBBox(points, inkSize / 2);
    const now = Date.now();

    const stroke: StrokeElement = {
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: file.id,
      pageId: activePageId,
      parentId: null,
      type: 'stroke',
      tool: inkPreset,
      zIndex: maxZ + 1,
      locked: false,
      visible: true,
      points,
      strokeOptions: {
        size: inkSize,
        thinning: cfg.thinning,
        smoothing: inkSmoothing,
        streamline: cfg.streamline,
        simulatePressure: usedPressure ? false : simulatePressure,
      },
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
      style: {
        strokeColor: inkColor,
        fillColor: 'transparent',
        strokeWidth: inkSize,
        opacity: inkOpacity,
      },
      createdAt: now,
      updatedAt: now,
    };

    const cmd = createAddElementsCommand(createId(), activePageId, [stroke], `Draw ${cfg.label}`);
    executeSceneCommand(cmd, get, set);
  },

  applyErasePath: (worldPath) => {
    const { activePageId, elements, eraserMode, eraserRadius } = get();
    if (!activePageId || worldPath.length === 0) return;

    const before: CanvasElement[] = [];
    const after: CanvasElement[] = [];

    for (const el of elements) {
      if (el.pageId !== activePageId || el.locked || el.type !== 'stroke') continue;
      const result = splitStrokeByEraser(el, worldPath, eraserRadius);
      if (result.modified) {
        before.push(el);
        if (eraserMode === 'partial') {
          after.push(...result.replacements);
        }
      }
    }

    if (before.length === 0) return;

    const cmd =
      after.length === 0
        ? createRemoveElementsCommand(createId(), activePageId, before, 'Erase stroke')
        : createReplaceElementsCommand(createId(), activePageId, before, after, 'Partial erase');

    executeSceneCommand(cmd, get, set);
  },

  moveSelected: (dx, dy) => {
    const { activePageId, elements, selectedIds } = get();
    if (!activePageId || selectedIds.length === 0 || (dx === 0 && dy === 0)) return;
    const selectedSet = new Set(selectedIds);
    const before = elements.filter((el) => selectedSet.has(el.id) && !el.locked);
    if (before.length === 0) return;

    const now = Date.now();
    const after: CanvasElement[] = before.map((el) => {
      if (el.type === 'stroke') {
        const nextPoints = translateStrokePoints(el.points, dx, dy);
        const bbox = computePointsBBox(nextPoints, el.strokeOptions.size / 2);
        return {
          ...el,
          points: nextPoints,
          bbox,
          transform: {
            ...el.transform,
            x: bbox[0],
            y: bbox[1],
            width: Math.max(1, bbox[2] - bbox[0]),
            height: Math.max(1, bbox[3] - bbox[1]),
          },
          updatedAt: now,
        };
      }
      return {
        ...el,
        transform: { ...el.transform, x: el.transform.x + dx, y: el.transform.y + dy },
        updatedAt: now,
      };
    });

    const cmd = createReplaceElementsCommand(createId(), activePageId, before, after, 'Move selection');
    executeSceneCommand(cmd, get, set);
  },

  transformSelected: (scaleX, scaleY, rotationDeg, dx = 0, dy = 0) => {
    const { activePageId, elements, selectedIds } = get();
    if (!activePageId || selectedIds.length === 0) return;
    const selectedSet = new Set(selectedIds);
    const before = elements.filter((el) => selectedSet.has(el.id) && !el.locked);
    if (before.length === 0) return;

    const rad = (rotationDeg * Math.PI) / 180;
    const now = Date.now();
    const after: CanvasElement[] = before.map((el) => {
      if (el.type === 'stroke') {
        const pivot = {
          x: (el.bbox[0] + el.bbox[2]) / 2,
          y: (el.bbox[1] + el.bbox[3]) / 2,
        };
        const nextPoints = transformStrokePoints(el.points, pivot, scaleX, scaleY, rad, dx, dy);
        const nextSize = Math.max(1, el.strokeOptions.size * ((Math.abs(scaleX) + Math.abs(scaleY)) / 2));
        const bbox = computePointsBBox(nextPoints, nextSize / 2);
        return {
          ...el,
          points: nextPoints,
          strokeOptions: { ...el.strokeOptions, size: nextSize },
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
      }
      return {
        ...el,
        transform: {
          ...el.transform,
          x: el.transform.x + dx,
          y: el.transform.y + dy,
          width: Math.max(8, el.transform.width * scaleX),
          height: Math.max(8, el.transform.height * scaleY),
          rotation: el.transform.rotation + rotationDeg,
        },
        updatedAt: now,
      };
    });

    const cmd = createReplaceElementsCommand(
      createId(),
      activePageId,
      before,
      after,
      'Transform selection',
    );
    executeSceneCommand(cmd, get, set);
  },

  recolorSelected: (color) => {
    const { activePageId, elements, selectedIds } = get();
    if (!activePageId || selectedIds.length === 0) return;
    const selectedSet = new Set(selectedIds);
    const before = elements.filter((el) => selectedSet.has(el.id) && !el.locked);
    if (before.length === 0) return;

    const now = Date.now();
    const after = before.map((el) => ({
      ...el,
      style: { ...el.style, strokeColor: color },
      updatedAt: now,
    }));

    const cmd = createReplaceElementsCommand(
      createId(),
      activePageId,
      before,
      after,
      'Recolor selection',
    );
    executeSceneCommand(cmd, get, set);
  },

  duplicateSelected: () => {
    const { activePageId, elements, selectedIds } = get();
    if (!activePageId || selectedIds.length === 0) return;
    const selectedSet = new Set(selectedIds);
    const originals = elements.filter((el) => selectedSet.has(el.id));
    if (originals.length === 0) return;

    let maxZ = elements.reduce((acc, el) => Math.max(acc, el.zIndex), 0);
    const now = Date.now();
    const clones: CanvasElement[] = originals.map((el) => {
      maxZ += 1;
      const newId = createId();
      if (el.type === 'stroke') {
        const nextPoints = translateStrokePoints(el.points, 24, 24);
        const bbox = computePointsBBox(nextPoints, el.strokeOptions.size / 2);
        return {
          ...el,
          id: newId,
          locked: false,
          zIndex: maxZ,
          points: nextPoints,
          bbox,
          transform: {
            ...el.transform,
            x: bbox[0],
            y: bbox[1],
            width: Math.max(1, bbox[2] - bbox[0]),
            height: Math.max(1, bbox[3] - bbox[1]),
          },
          createdAt: now,
          updatedAt: now,
        };
      }
      return {
        ...el,
        id: newId,
        locked: false,
        zIndex: maxZ,
        transform: { ...el.transform, x: el.transform.x + 24, y: el.transform.y + 24 },
        createdAt: now,
        updatedAt: now,
      };
    });

    const cmd = createAddElementsCommand(createId(), activePageId, clones, 'Duplicate selection');
    executeSceneCommand(cmd, get, set);
    set({ selectedIds: clones.map((c) => c.id) });
  },

  toggleLockSelected: () => {
    const { activePageId, elements, selectedIds } = get();
    if (!activePageId || selectedIds.length === 0) return;
    const selectedSet = new Set(selectedIds);
    const before = elements.filter((el) => selectedSet.has(el.id));
    if (before.length === 0) return;

    const shouldLock = before.some((el) => !el.locked);
    const now = Date.now();
    const after = before.map((el) => ({ ...el, locked: shouldLock, updatedAt: now }));
    const cmd = createReplaceElementsCommand(
      createId(),
      activePageId,
      before,
      after,
      shouldLock ? 'Lock selection' : 'Unlock selection',
    );
    executeSceneCommand(cmd, get, set);
  },

  deleteSelected: () => {
    const { activePageId, elements, selectedIds } = get();
    if (!activePageId || selectedIds.length === 0) return;
    const selectedSet = new Set(selectedIds);
    const removable = elements.filter((el) => selectedSet.has(el.id) && !el.locked);
    if (removable.length === 0) return;

    const cmd = createRemoveElementsCommand(createId(), activePageId, removable, 'Delete selection');
    executeSceneCommand(cmd, get, set);
    set({ selectedIds: [] });
  },

  undo: () => {
    const { elements, activePageId } = get();
    const { elements: nextElements, command } = history.undo(elements);
    if (!command) return;
    const changedPage = command.pageId !== activePageId;
    set({
      elements: nextElements,
      activePageId: changedPage ? command.pageId : activePageId,
      selectedIds: [],
      canUndo: history.canUndo(),
      canRedo: history.canRedo(),
      toastMessage: changedPage ? `Undid "${command.label}" on another page` : null,
    });
    schedulePersist(get, set);
  },

  redo: () => {
    const { elements, activePageId } = get();
    const { elements: nextElements, command } = history.redo(elements);
    if (!command) return;
    const changedPage = command.pageId !== activePageId;
    set({
      elements: nextElements,
      activePageId: changedPage ? command.pageId : activePageId,
      selectedIds: [],
      canUndo: history.canUndo(),
      canRedo: history.canRedo(),
      toastMessage: changedPage ? `Redid "${command.label}" on another page` : null,
    });
    schedulePersist(get, set);
  },

  showToast: (toastMessage) => set({ toastMessage }),
}));
