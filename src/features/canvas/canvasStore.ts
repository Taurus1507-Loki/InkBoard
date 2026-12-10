import { create } from 'zustand';
import {
  CURRENT_SCHEMA_VERSION,
  createId,
  type CanvasElement,
  type FileRecord,
  type ImageElement,
  type InkToolPreset,
  type Page,
  type PageOrientation,
  type PageSizePreset,
  type PaperTemplate,
  type Point2D,
  type ShapeElement,
  type ShapeKind,
  type StrokeElement,
  type StrokePoint,
  type TextElement,
} from '@/core/model';
import {
  DEFAULT_INK_SWATCHES,
  INK_PRESETS,
  computePointsBBox,
  isElementInsideLasso,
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
  DEFAULT_WORKSPACE_ID,
  ensureFileScene,
  persistCameraState,
  persistFileElements,
  requestPersistentStorage,
} from '@/storage/local/fileRepository';
import {
  defaultBgForTemplate,
  persistPagesOrder,
  resolvePageDimensions,
  updateFileMetadata,
} from '@/storage/local/workspaceRepository';
import { storeAssetBlob } from '@/storage/local/assetRepository';
import { importPdfToNotebook } from '@/features/notebooks/pdfService';

export type ActiveCanvasTool =
  | 'select'
  | 'lasso'
  | 'hand'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'text'
  | 'rect'
  | 'ellipse'
  | 'arrow'
  | 'laser';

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
  clipboard: CanvasElement[];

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

  // UI & Teaching mode
  leftSidebarOpen: boolean;
  presentationMode: boolean;
  spotlightEnabled: boolean;
  editingTextId: string | null;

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
  setLeftSidebarOpen: (open: boolean) => void;
  setPresentationMode: (enabled: boolean) => void;
  setSpotlightEnabled: (enabled: boolean) => void;
  setEditingTextId: (id: string | null) => void;
  setCamera: (next: ViewportTransform) => void;
  setSelectedIds: (ids: string[]) => void;

  // Page operations
  setActivePage: (pageId: string) => void;
  addPage: (afterPageId?: string) => Promise<void>;
  duplicatePage: (pageId: string) => Promise<void>;
  deletePage: (pageId: string) => Promise<void>;
  reorderPages: (fromIndex: number, toIndex: number) => Promise<void>;
  updatePageProps: (
    pageId: string,
    patch: Partial<Pick<Page, 'title' | 'bookmarked' | 'template' | 'backgroundColor' | 'sizePreset' | 'orientation' | 'kind' | 'width' | 'height'>>,
  ) => Promise<void>;
  importPdfFile: (pdfBlob: Blob) => Promise<number>;

  // Element operations
  commitStroke: (points: StrokePoint[], usedPressure: boolean) => void;
  addTextAt: (x: number, y: number, initialText?: string) => string | null;
  updateTextContent: (elementId: string, content: string) => void;
  addImageFile: (file: File, worldPos?: Point2D) => Promise<void>;
  addBasicShape: (kind: ShapeKind, x: number, y: number, width: number, height: number) => void;
  selectByLasso: (polygon: Point2D[]) => void;
  applyErasePath: (worldPath: Point2D[]) => void;
  moveSelected: (dx: number, dy: number) => void;
  transformSelected: (
    scaleX: number,
    scaleY: number,
    rotationDeg: number,
    dx?: number,
    dy?: number,
  ) => void;
  recolorSelected: (color: string) => void;
  copySelected: () => void;
  pasteClipboard: () => void;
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

function cloneElementsWithOffset(
  originals: CanvasElement[],
  targetPageId: string,
  baseZ: number,
  offset = 24,
): CanvasElement[] {
  let maxZ = baseZ;
  const now = Date.now();
  return originals.map((el) => {
    maxZ += 1;
    const newId = createId();
    if (el.type === 'stroke') {
      const nextPoints = translateStrokePoints(el.points, offset, offset);
      const bbox = computePointsBBox(nextPoints, el.strokeOptions.size / 2);
      return {
        ...el,
        id: newId,
        pageId: targetPageId,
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
      pageId: targetPageId,
      locked: false,
      zIndex: maxZ,
      transform: { ...el.transform, x: el.transform.x + offset, y: el.transform.y + offset },
      createdAt: now,
      updatedAt: now,
    };
  });
}

export const useCanvasStore = create<CanvasEditorState>((set, get) => ({
  loading: true,
  file: null,
  pages: [],
  activePageId: null,
  elements: [],
  selectedIds: [],
  clipboard: [],

  activeTool: 'pen',
  inkPreset: 'ballpoint',
  inkColor: DEFAULT_INK_SWATCHES[1].color,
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

  leftSidebarOpen: false,
  presentationMode: false,
  spotlightEnabled: false,
  editingTextId: null,

  camera: { x: 0, y: 0, zoom: 1 },

  canUndo: false,
  canRedo: false,
  saveStatus: 'idle',
  saveError: null,
  storagePersisted: null,
  toastMessage: null,

  loadFile: async (fileId: string) => {
    set({ loading: true, selectedIds: [], editingTextId: null });
    history.clear();
    const scene = await ensureFileScene(fileId);
    const activePageId =
      scene.pages.find((p) => p.id === scene.file.activePageId)?.id ?? scene.pages[0]?.id ?? null;
    const activePage = scene.pages.find((p) => p.id === activePageId);
    const defaultCamera: ViewportTransform =
      activePage?.kind === 'fixed'
        ? { x: 48, y: 36, zoom: 0.9 }
        : { x: 0, y: 0, zoom: 1 };
    const camera: ViewportTransform = scene.camera
      ? { x: scene.camera.x, y: scene.camera.y, zoom: scene.camera.zoom }
      : defaultCamera;

    set({
      loading: false,
      file: scene.file,
      pages: scene.pages,
      activePageId,
      elements: scene.elements,
      camera,
      leftSidebarOpen: scene.pages.length > 1 || scene.file.mode === 'notebook',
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
        editingTextId: null,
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
        editingTextId: null,
      });
      return;
    }
    set({
      activeTool: tool,
      selectedIds: tool === 'select' || tool === 'lasso' ? get().selectedIds : [],
      editingTextId: null,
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
  setLeftSidebarOpen: (leftSidebarOpen) => set({ leftSidebarOpen }),
  setPresentationMode: (presentationMode) =>
    set({
      presentationMode,
      leftSidebarOpen: presentationMode ? false : get().leftSidebarOpen,
      spotlightEnabled: presentationMode ? get().spotlightEnabled : false,
    }),
  setSpotlightEnabled: (spotlightEnabled) => set({ spotlightEnabled }),
  setEditingTextId: (editingTextId) => set({ editingTextId }),

  setCamera: (camera) => {
    set({ camera });
    scheduleCameraPersist(get);
  },

  setSelectedIds: (selectedIds) => set({ selectedIds }),

  // --- Page Operations ---
  setActivePage: (pageId) => {
    const { file } = get();
    set({ activePageId: pageId, selectedIds: [], editingTextId: null });
    if (file) {
      void updateFileMetadata(file.id, { activePageId: pageId });
    }
  },

  addPage: async (afterPageId) => {
    const { file, pages, activePageId } = get();
    if (!file) return;
    const refId = afterPageId ?? activePageId;
    const refIndex = pages.findIndex((p) => p.id === refId);
    const refPage = pages[refIndex] ?? pages[pages.length - 1];
    const now = Date.now();
    const newPage: Page = {
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: file.id,
      order: pages.length,
      title: `Page ${pages.length + 1}`,
      bookmarked: false,
      kind: refPage?.kind ?? 'fixed',
      sizePreset: refPage?.sizePreset ?? 'A4',
      width: refPage?.width ?? 794,
      height: refPage?.height ?? 1123,
      orientation: refPage?.orientation ?? 'portrait',
      template: refPage?.pdfAssetId ? 'dark' : (refPage?.template ?? 'dark'),
      backgroundColor: refPage?.pdfAssetId ? '#1b1c1e' : (refPage?.backgroundColor ?? '#1b1c1e'),
      createdAt: now,
      updatedAt: now,
    };

    const insertAt = refIndex >= 0 ? refIndex + 1 : pages.length;
    const nextPages = [...pages.slice(0, insertAt), newPage, ...pages.slice(insertAt)].map(
      (p, idx) => ({ ...p, order: idx }),
    );
    set({ pages: nextPages, activePageId: newPage.id, selectedIds: [] });
    await persistPagesOrder(file.id, nextPages);
    await updateFileMetadata(file.id, { activePageId: newPage.id });
  },

  duplicatePage: async (pageId) => {
    const { file, pages, elements } = get();
    if (!file) return;
    const srcIdx = pages.findIndex((p) => p.id === pageId);
    if (srcIdx < 0) return;
    const srcPage = pages[srcIdx]!;
    const now = Date.now();
    const newPageId = createId();
    const copyPage: Page = {
      ...srcPage,
      id: newPageId,
      title: `${srcPage.title ?? `Page ${srcIdx + 1}`} (Copy)`,
      createdAt: now,
      updatedAt: now,
    };
    const pageEls = elements.filter((el) => el.pageId === pageId);
    const maxZ = elements.reduce((acc, el) => Math.max(acc, el.zIndex), 0);
    const clonedEls = cloneElementsWithOffset(pageEls, newPageId, maxZ, 0);

    const nextPages = [...pages.slice(0, srcIdx + 1), copyPage, ...pages.slice(srcIdx + 1)].map(
      (p, idx) => ({ ...p, order: idx }),
    );
    const nextElements = [...elements, ...clonedEls];
    set({ pages: nextPages, elements: nextElements, activePageId: newPageId });
    await persistPagesOrder(file.id, nextPages);
    await persistFileElements(file.id, nextElements, file.title);
  },

  deletePage: async (pageId) => {
    const { file, pages, elements, activePageId } = get();
    if (!file || pages.length <= 1) {
      set({ toastMessage: 'Cannot delete the only remaining page.' });
      return;
    }
    const nextPages = pages
      .filter((p) => p.id !== pageId)
      .map((p, idx) => ({ ...p, order: idx }));
    const nextElements = elements.filter((el) => el.pageId !== pageId);
    const nextActiveId =
      activePageId === pageId ? (nextPages[0]?.id ?? null) : activePageId;

    set({ pages: nextPages, elements: nextElements, activePageId: nextActiveId, selectedIds: [] });
    await persistPagesOrder(file.id, nextPages);
    await persistFileElements(file.id, nextElements, file.title);
    if (nextActiveId) {
      await updateFileMetadata(file.id, { activePageId: nextActiveId });
    }
  },

  reorderPages: async (fromIndex, toIndex) => {
    const { file, pages } = get();
    if (!file || fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || toIndex >= pages.length) {
      return;
    }
    const copy = [...pages];
    const [moved] = copy.splice(fromIndex, 1);
    if (!moved) return;
    copy.splice(toIndex, 0, moved);
    const normalized = copy.map((p, idx) => ({ ...p, order: idx }));
    set({ pages: normalized });
    await persistPagesOrder(file.id, normalized);
  },

  updatePageProps: async (pageId, patch) => {
    const { file, pages } = get();
    if (!file) return;
    const nextPages = pages.map((p) => {
      if (p.id !== pageId) return p;
      const nextPreset: PageSizePreset = patch.sizePreset ?? p.sizePreset;
      const nextOrient: PageOrientation = patch.orientation ?? p.orientation;
      const nextTemplate: PaperTemplate = patch.template ?? p.template;
      let width = patch.width ?? p.width;
      let height = patch.height ?? p.height;
      if (patch.sizePreset || patch.orientation) {
        const dims = resolvePageDimensions(nextPreset, nextOrient, { width, height });
        width = dims.width;
        height = dims.height;
      }
      const backgroundColor =
        patch.backgroundColor ??
        (patch.template ? defaultBgForTemplate(nextTemplate) : p.backgroundColor);
      return {
        ...p,
        ...patch,
        sizePreset: nextPreset,
        orientation: nextOrient,
        template: nextTemplate,
        width,
        height,
        backgroundColor,
        updatedAt: Date.now(),
      };
    });
    set({ pages: nextPages });
    await persistPagesOrder(file.id, nextPages);
  },

  importPdfFile: async (pdfBlob) => {
    const { file, pages } = get();
    if (!file) return 0;
    const result = await importPdfToNotebook(
      file.workspaceId || DEFAULT_WORKSPACE_ID,
      file.id,
      pdfBlob,
      pages.length,
    );
    const nextPages = [...pages, ...result.pages].map((p, idx) => ({ ...p, order: idx }));
    const firstNewPageId = result.pages[0]?.id ?? get().activePageId;
    set({
      pages: nextPages,
      activePageId: firstNewPageId,
      leftSidebarOpen: true,
      camera: { x: 48, y: 24, zoom: 0.85 },
      toastMessage: `Imported ${result.pages.length} PDF page${result.pages.length === 1 ? '' : 's'} with editable annotation layer`,
    });
    await persistPagesOrder(file.id, nextPages);
    if (firstNewPageId) {
      await updateFileMetadata(file.id, { activePageId: firstNewPageId });
    }
    return result.pages.length;
  },

  // --- Element Operations ---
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

  addTextAt: (x, y, initialText = 'Type note...') => {
    const { file, activePageId, elements, inkColor } = get();
    if (!file || !activePageId) return null;
    const maxZ = elements.reduce((acc, el) => Math.max(acc, el.zIndex), 0);
    const now = Date.now();
    const id = createId();
    const textEl: TextElement = {
      id,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: file.id,
      pageId: activePageId,
      parentId: null,
      type: 'text',
      zIndex: maxZ + 1,
      locked: false,
      visible: true,
      content: initialText,
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSize: 18,
      fontWeight: 500,
      align: 'left',
      lineHeight: 1.4,
      transform: { x, y, width: 240, height: 42, rotation: 0, scaleX: 1, scaleY: 1 },
      style: { strokeColor: inkColor, fillColor: 'transparent', strokeWidth: 0, opacity: 1 },
      createdAt: now,
      updatedAt: now,
    };
    const cmd = createAddElementsCommand(createId(), activePageId, [textEl], 'Add text');
    executeSceneCommand(cmd, get, set);
    set({ selectedIds: [id], editingTextId: id, activeTool: 'select' });
    return id;
  },

  updateTextContent: (elementId, content) => {
    const { activePageId, elements } = get();
    if (!activePageId) return;
    const target = elements.find((el) => el.id === elementId && el.type === 'text') as
      | TextElement
      | undefined;
    if (!target || target.content === content) return;
    const lines = content.split('\n');
    const estimatedHeight = Math.max(32, lines.length * target.fontSize * target.lineHeight + 12);
    const updated: TextElement = {
      ...target,
      content,
      transform: { ...target.transform, height: estimatedHeight },
      updatedAt: Date.now(),
    };
    const cmd = createReplaceElementsCommand(
      createId(),
      activePageId,
      [target],
      [updated],
      'Edit text',
    );
    executeSceneCommand(cmd, get, set);
  },

  addImageFile: async (imageFile, worldPos) => {
    const { file, activePageId, elements } = get();
    if (!file || !activePageId) return;
    const asset = await storeAssetBlob(
      file.workspaceId || DEFAULT_WORKSPACE_ID,
      imageFile,
      imageFile.type || 'image/png',
    );

    const dims = await new Promise<{ width: number; height: number }>((resolve) => {
      const url = URL.createObjectURL(imageFile);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve({ width: img.naturalWidth || 320, height: img.naturalHeight || 240 });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve({ width: 320, height: 240 });
      };
      img.src = url;
    });

    const maxWidth = 360;
    const scale = dims.width > maxWidth ? maxWidth / dims.width : 1;
    const maxZ = elements.reduce((acc, el) => Math.max(acc, el.zIndex), 0);
    const now = Date.now();
    const imgEl: ImageElement = {
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: file.id,
      pageId: activePageId,
      parentId: null,
      type: 'image',
      zIndex: maxZ + 1,
      locked: false,
      visible: true,
      assetId: asset.id,
      naturalWidth: dims.width,
      naturalHeight: dims.height,
      alt: imageFile.name,
      transform: {
        x: worldPos?.x ?? 100,
        y: worldPos?.y ?? 120,
        width: Math.round(dims.width * scale),
        height: Math.round(dims.height * scale),
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
      style: { strokeColor: 'transparent', fillColor: 'transparent', strokeWidth: 0, opacity: 1 },
      createdAt: now,
      updatedAt: now,
    };

    const cmd = createAddElementsCommand(createId(), activePageId, [imgEl], 'Insert image');
    executeSceneCommand(cmd, get, set);
    set({ selectedIds: [imgEl.id], activeTool: 'select' });
  },

  addBasicShape: (kind, x, y, width, height) => {
    const { file, activePageId, elements, inkColor } = get();
    if (!file || !activePageId) return;
    const maxZ = elements.reduce((acc, el) => Math.max(acc, el.zIndex), 0);
    const now = Date.now();
    const shape: ShapeElement = {
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: file.id,
      pageId: activePageId,
      parentId: null,
      type: 'shape',
      shapeKind: kind,
      label: '',
      ports: [
        { id: 'top', side: 'top', offset: 0.5 },
        { id: 'right', side: 'right', offset: 0.5 },
        { id: 'bottom', side: 'bottom', offset: 0.5 },
        { id: 'left', side: 'left', offset: 0.5 },
      ],
      zIndex: maxZ + 1,
      locked: false,
      visible: true,
      transform: {
        x,
        y,
        width: Math.max(24, width),
        height: Math.max(24, height),
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
      style: {
        strokeColor: inkColor,
        fillColor: 'rgba(37, 99, 235, 0.12)',
        strokeWidth: 2.5,
        opacity: 1,
        cornerRadius: kind === 'rounded-rect' ? 10 : 4,
      },
      createdAt: now,
      updatedAt: now,
    };
    const cmd = createAddElementsCommand(createId(), activePageId, [shape], `Add ${kind}`);
    executeSceneCommand(cmd, get, set);
    set({ selectedIds: [shape.id] });
  },

  selectByLasso: (polygon) => {
    const { activePageId, elements } = get();
    if (!activePageId || polygon.length < 3) return;
    const hitIds = elements
      .filter((el) => el.pageId === activePageId && el.visible && isElementInsideLasso(el, polygon))
      .map((el) => el.id);
    set({ selectedIds: hitIds, activeTool: hitIds.length > 0 ? 'select' : 'lasso' });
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
        const nextSize = Math.max(
          1,
          el.strokeOptions.size * ((Math.abs(scaleX) + Math.abs(scaleY)) / 2),
        );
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
          width: Math.max(16, el.transform.width * scaleX),
          height: Math.max(16, el.transform.height * scaleY),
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

  copySelected: () => {
    const { elements, selectedIds } = get();
    if (selectedIds.length === 0) return;
    const setIds = new Set(selectedIds);
    const copied = elements.filter((e) => setIds.has(e.id));
    set({ clipboard: copied, toastMessage: `Copied ${copied.length} item${copied.length === 1 ? '' : 's'}` });
  },

  pasteClipboard: () => {
    const { activePageId, elements, clipboard } = get();
    if (!activePageId || clipboard.length === 0) return;
    const maxZ = elements.reduce((acc, el) => Math.max(acc, el.zIndex), 0);
    const clones = cloneElementsWithOffset(clipboard, activePageId, maxZ, 28);
    const cmd = createAddElementsCommand(createId(), activePageId, clones, 'Paste selection');
    executeSceneCommand(cmd, get, set);
    set({ selectedIds: clones.map((c) => c.id), activeTool: 'select' });
  },

  duplicateSelected: () => {
    const { activePageId, elements, selectedIds } = get();
    if (!activePageId || selectedIds.length === 0) return;
    const selectedSet = new Set(selectedIds);
    const originals = elements.filter((el) => selectedSet.has(el.id));
    if (originals.length === 0) return;

    const maxZ = elements.reduce((acc, el) => Math.max(acc, el.zIndex), 0);
    const clones = cloneElementsWithOffset(originals, activePageId, maxZ, 24);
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
    set({ selectedIds: [], editingTextId: null });
  },

  undo: () => {
    const { elements, activePageId, pages } = get();
    const { elements: nextElements, command } = history.undo(elements);
    if (!command) return;
    const changedPage = command.pageId !== activePageId;
    const pageIdx = pages.findIndex((p) => p.id === command.pageId);
    set({
      elements: nextElements,
      activePageId: changedPage ? command.pageId : activePageId,
      selectedIds: [],
      editingTextId: null,
      canUndo: history.canUndo(),
      canRedo: history.canRedo(),
      toastMessage: changedPage
        ? `Undid "${command.label}" on Page ${pageIdx >= 0 ? pageIdx + 1 : ''}`
        : null,
    });
    schedulePersist(get, set);
  },

  redo: () => {
    const { elements, activePageId, pages } = get();
    const { elements: nextElements, command } = history.redo(elements);
    if (!command) return;
    const changedPage = command.pageId !== activePageId;
    const pageIdx = pages.findIndex((p) => p.id === command.pageId);
    set({
      elements: nextElements,
      activePageId: changedPage ? command.pageId : activePageId,
      selectedIds: [],
      editingTextId: null,
      canUndo: history.canUndo(),
      canRedo: history.canRedo(),
      toastMessage: changedPage
        ? `Redid "${command.label}" on Page ${pageIdx >= 0 ? pageIdx + 1 : ''}`
        : null,
    });
    schedulePersist(get, set);
  },

  showToast: (toastMessage) => set({ toastMessage }),
}));
