import { create } from 'zustand';
import {
  CURRENT_SCHEMA_VERSION,
  createId,
  type CanvasElement,
  type CodeDiagramElement,
  type ConnectorBinding,
  type ConnectorElement,
  type ConnectorRouting,
  type ElementStyle,
  type FileRecord,
  type FrameElement,
  type GroupElement,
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
  type ViewMode,
} from '@/core/model';
import {
  DEFAULT_FIXED_PAGE_PADDING,
  DEFAULT_INK_SWATCHES,
  DEFAULT_SHAPE_PORTS,
  INK_PRESETS,
  applyTextContentTransform,
  clampContinuousPagesCamera,
  clampZoom,
  computeAlignedDeltas,
  computeContinuousPageLayout,
  computeDistributedDeltas,
  computePointsBBox,
  computeSheetFitViewport,
  doesConnectorIntersectBox,
  getElementBBox,
  isElementInsideLasso,
  measureFreeFlowText,
  resolveAdaptiveColor,
  resolveConnectorEndpoints,
  sanitizeSvgMarkup,
  splitStrokeByEraser,
  transformStrokePoints,
  translateStrokePoints,
  type AlignMode,
  type DistributeAxis,
  type PageLayoutMode,
  type PdfTextBlock,
  type SafePadding,
  type TextTransformMode,
  type ViewportTransform,
} from '@/core/geometry';
import { getActiveTextDraftBridge } from './textEditorBridge';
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
import { computeDeterministicElkLayout, type ElkDirection } from '@/workers/elkLayout';
import {
  convertMermaidFlowchartToFreeform,
  type MermaidTheme,
} from '@/features/diagrams/mermaidService';
import { MANUAL_DIAGRAM_TEMPLATES } from './diagramTemplates';
import type { EngineeringIconDef } from './engineeringIcons';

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
  | 'diamond'
  | 'triangle'
  | 'cylinder'
  | 'cloud'
  | 'sticky'
  | 'swimlane'
  | 'line'
  | 'arrow'
  | 'connector'
  | 'frame'
  | 'laser';

export type EraserMode = 'partial' | 'whole';

export interface SavedInkPresetSettings {
  size: number;
  opacity: number;
  smoothing: number;
  simulatePressure: boolean;
}

type InkPresetSettingsMap = Record<InkToolPreset, SavedInkPresetSettings>;
type PenPreset = Exclude<InkToolPreset, 'highlighter'>;

const DEFAULT_TEXT_FONT = "'Excalifont', 'Segoe Print', cursive";

const TOOL_PREFS_STORAGE_KEY = 'inkboard:tool-prefs:v1';
const PAGE_LAYOUT_MODE_KEY = 'inkboard:page-layout-mode:v1';

function loadPageLayoutMode(): PageLayoutMode {
  if (typeof window === 'undefined' || !window.localStorage) return 'continuous';
  try {
    return window.localStorage.getItem(PAGE_LAYOUT_MODE_KEY) === 'single' ? 'single' : 'continuous';
  } catch {
    return 'continuous';
  }
}

function buildDefaultInkPresetSettings(): InkPresetSettingsMap {
  return {
    ballpoint: {
      size: INK_PRESETS.ballpoint.defaultSize,
      opacity: INK_PRESETS.ballpoint.defaultOpacity,
      smoothing: INK_PRESETS.ballpoint.smoothing,
      simulatePressure: INK_PRESETS.ballpoint.simulatePressure,
    },
    fountain: {
      size: INK_PRESETS.fountain.defaultSize,
      opacity: INK_PRESETS.fountain.defaultOpacity,
      smoothing: INK_PRESETS.fountain.smoothing,
      simulatePressure: INK_PRESETS.fountain.simulatePressure,
    },
    pencil: {
      size: INK_PRESETS.pencil.defaultSize,
      opacity: INK_PRESETS.pencil.defaultOpacity,
      smoothing: INK_PRESETS.pencil.smoothing,
      simulatePressure: INK_PRESETS.pencil.simulatePressure,
    },
    marker: {
      size: INK_PRESETS.marker.defaultSize,
      opacity: INK_PRESETS.marker.defaultOpacity,
      smoothing: INK_PRESETS.marker.smoothing,
      simulatePressure: INK_PRESETS.marker.simulatePressure,
    },
    highlighter: {
      size: INK_PRESETS.highlighter.defaultSize,
      opacity: INK_PRESETS.highlighter.defaultOpacity,
      smoothing: INK_PRESETS.highlighter.smoothing,
      simulatePressure: INK_PRESETS.highlighter.simulatePressure,
    },
  };
}

interface PersistedToolPrefs {
  inkPresetSettings: InkPresetSettingsMap;
  eraserMode: EraserMode;
  eraserRadius: number;
}

function loadPersistedToolPrefs(): PersistedToolPrefs {
  const defaults: PersistedToolPrefs = {
    inkPresetSettings: buildDefaultInkPresetSettings(),
    eraserMode: 'partial',
    eraserRadius: 14,
  };
  if (typeof window === 'undefined' || !window.localStorage) return defaults;
  try {
    const raw = window.localStorage.getItem(TOOL_PREFS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedToolPrefs>;
    const mergedPresets = buildDefaultInkPresetSettings();
    if (parsed.inkPresetSettings && typeof parsed.inkPresetSettings === 'object') {
      for (const key of Object.keys(mergedPresets) as InkToolPreset[]) {
        const entry = parsed.inkPresetSettings[key];
        if (entry && typeof entry === 'object') {
          if (typeof entry.size === 'number' && Number.isFinite(entry.size)) {
            mergedPresets[key].size = Math.max(1, Math.min(64, entry.size));
          }
          if (typeof entry.opacity === 'number' && Number.isFinite(entry.opacity)) {
            mergedPresets[key].opacity = Math.max(0.1, Math.min(1, entry.opacity));
          }
          if (typeof entry.smoothing === 'number' && Number.isFinite(entry.smoothing)) {
            mergedPresets[key].smoothing = Math.max(0, Math.min(1, entry.smoothing));
          }
          if (typeof entry.simulatePressure === 'boolean') {
            mergedPresets[key].simulatePressure = entry.simulatePressure;
          }
        }
      }
    }
    return {
      inkPresetSettings: mergedPresets,
      eraserMode: parsed.eraserMode === 'whole' ? 'whole' : 'partial',
      eraserRadius:
        typeof parsed.eraserRadius === 'number' && Number.isFinite(parsed.eraserRadius)
          ? Math.max(4, Math.min(60, parsed.eraserRadius))
          : 14,
    };
  } catch {
    return defaults;
  }
}

function savePersistedToolPrefs(prefs: PersistedToolPrefs) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(TOOL_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

const initialToolPrefs = loadPersistedToolPrefs();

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
  lastPenPreset: PenPreset;
  inkPresetSettings: InkPresetSettingsMap;
  inkColor: string;
  inkSize: number;
  inkOpacity: number;
  inkSmoothing: number;
  simulatePressure: boolean;
  straightLineLock: boolean;
  recentColors: string[];
  favoriteColors: string[];
  favoriteIconIds: string[];

  // Default text formatting preferences (applied to new text & synced when formatting active/selected text)
  textFontFamily: string;
  textFontSize: number;
  textFontWeight: number;
  textItalic: boolean;
  textUnderline: boolean;
  textStrikethrough: boolean;
  textLineHeight: number;
  textLetterSpacing: number;
  textAlign: 'left' | 'center' | 'right';
  textHighlightColor: string;

  // Eraser & input
  eraserMode: EraserMode;
  eraserRadius: number;
  fingerDrawingEnabled: boolean;
  showGrid: boolean;
  snapToGrid: boolean;
  showMinimap: boolean;

  // UI & Teaching mode
  viewMode: ViewMode;
  pageLayoutMode: PageLayoutMode;
  splitRatio: number;
  leftSidebarOpen: boolean;
  rightInspectorOpen: boolean;
  presentationMode: boolean;
  spotlightEnabled: boolean;
  editingTextId: string | null;
  editingCodeDiagramId: string | null;
  codeModalOpen: boolean;

  // ELK Auto-layout preview
  elkPreview: { direction: ElkDirection; positions: Record<string, Point2D> } | null;

  // Viewport
  camera: ViewportTransform;
  stageSize: { width: number; height: number } | null;
  needsFixedPageFit: boolean;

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
  syncAdaptiveInkColor: (isLightCanvas: boolean) => void;
  toggleFavoriteColor: (color: string) => void;
  toggleFavoriteIcon: (iconId: string) => void;
  setInkSize: (size: number) => void;
  setInkOpacity: (opacity: number) => void;
  setInkSmoothing: (smoothing: number) => void;
  setSimulatePressure: (enabled: boolean) => void;
  setStraightLineLock: (locked: boolean) => void;
  setEraserMode: (mode: EraserMode) => void;
  setEraserRadius: (radius: number) => void;
  setFingerDrawingEnabled: (enabled: boolean) => void;
  setShowGrid: (show: boolean) => void;
  setSnapToGrid: (snap: boolean) => void;
  setShowMinimap: (show: boolean) => void;
  setLeftSidebarOpen: (open: boolean) => void;
  setRightInspectorOpen: (open: boolean) => void;
  setViewMode: (mode: ViewMode) => void;
  setPageLayoutMode: (mode: PageLayoutMode) => void;
  setSplitRatio: (ratio: number) => void;
  openCodeDiagramModal: (elementId?: string | null) => void;
  closeCodeDiagramModal: () => void;
  upsertCodeDiagram: (payload: {
    id?: string;
    source: string;
    theme: MermaidTheme;
    rendererVersion: string;
    lastValidSvg?: string;
    lastError?: string | null;
  }) => string | null;
  convertMermaidToFreeform: (source: string) => void;
  setPresentationMode: (enabled: boolean) => void;
  setSpotlightEnabled: (enabled: boolean) => void;
  setEditingTextId: (id: string | null) => void;
  setCamera: (next: ViewportTransform) => void;
  setStageSize: (width: number, height: number) => void;
  fitFixedPage: () => void;
  setSelectedIds: (ids: string[]) => void;

  // Page operations
  setActivePage: (pageId: string, opts?: { scrollIntoView?: boolean }) => void;
  addPage: (afterPageId?: string) => Promise<void>;
  duplicatePage: (pageId: string) => Promise<void>;
  deletePage: (pageId: string) => Promise<void>;
  reorderPages: (fromIndex: number, toIndex: number) => Promise<void>;
  updatePageProps: (
    pageId: string,
    patch: Partial<
      Pick<
        Page,
        | 'title'
        | 'bookmarked'
        | 'template'
        | 'backgroundColor'
        | 'sizePreset'
        | 'orientation'
        | 'kind'
        | 'width'
        | 'height'
      >
    >,
  ) => Promise<void>;
  importPdfFile: (pdfBlob: Blob) => Promise<number>;

  // Element operations
  commitStroke: (points: StrokePoint[], usedPressure: boolean) => void;
  addTextAt: (
    x: number,
    y: number,
    initialText?: string,
    options?: { openEditor?: boolean },
  ) => string | null;
  addPdfTextEdit: (
    block: PdfTextBlock,
    maskColor: string,
    inkColor: string,
  ) => string | null;
  updateTextContent: (elementId: string, content: string) => void;
  updateShapeLabel: (elementId: string, label: string) => void;
  updateTextFormatting: (patch: {
    fontFamily?: string;
    fontSize?: number;
    fontWeight?: number;
    italic?: boolean;
    underline?: boolean;
    strikethrough?: boolean;
    lineHeight?: number;
    letterSpacing?: number;
    align?: 'left' | 'center' | 'right';
    color?: string;
    backgroundColor?: string;
    clearFormatting?: boolean;
  }) => void;
  transformTextContent: (mode: TextTransformMode) => void;
  discardEmptyText: (elementId: string) => void;
  resizeElement: (
    elementId: string,
    nextBox: { x: number; y: number; width: number; height: number },
  ) => void;
  setElementRotation: (elementId: string, rotationDeg: number) => void;
  updateConnectorEndpoints: (
    elementId: string,
    start: Point2D,
    end: Point2D,
    waypoints?: Point2D[],
  ) => void;
  addImageFile: (file: File, worldPos?: Point2D) => Promise<void>;
  insertReusableComponent: (componentElements: CanvasElement[], label?: string) => void;
  addBasicShape: (
    kind: ShapeKind,
    x: number,
    y: number,
    width: number,
    height: number,
    extra?: {
      label?: string;
      iconId?: string;
      customSvg?: string;
      strokeColor?: string;
      fillColor?: string;
    },
  ) => string | null;
  addConnector: (
    startBinding: ConnectorBinding,
    endBinding: ConnectorBinding,
    routing?: ConnectorRouting,
    endArrow?: 'none' | 'arrow' | 'triangle' | 'diamond',
  ) => string | null;
  addFrame: (x: number, y: number, width: number, height: number, title?: string) => string | null;
  insertManualTemplate: (templateId: string) => void;
  insertEngineeringIcon: (icon: EngineeringIconDef) => void;
  insertCustomSanitizedSvg: (name: string, rawSvg: string) => boolean;
  updateSelectedProperties: (patch: {
    label?: string;
    title?: string;
    routing?: ConnectorRouting;
    style?: Partial<ElementStyle>;
  }) => void;
  groupSelected: () => void;
  ungroupSelected: () => void;
  reorderSelectedZ: (dir: 'front' | 'back') => void;
  alignSelected: (mode: AlignMode) => void;
  distributeSelected: (axis: DistributeAxis) => void;
  previewElkLayout: (direction: ElkDirection) => Promise<void>;
  applyElkLayoutPreview: () => void;
  cancelElkLayoutPreview: () => void;
  jumpToElement: (elementId: string) => void;
  selectByLasso: (polygon: Point2D[]) => void;
  selectByMarquee: (box: [number, number, number, number]) => void;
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
    const { file, activePageId, camera, viewMode, splitRatio } = get();
    if (!file) return;
    void persistCameraState({
      fileId: file.id,
      pageId: activePageId,
      x: camera.x,
      y: camera.y,
      zoom: camera.zoom,
      splitRatio,
      viewMode,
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

function expandSelectionWithGroups(selectedIds: string[], elements: CanvasElement[]): Set<string> {
  const out = new Set(selectedIds);
  for (const el of elements) {
    if (el.type === 'group' && out.has(el.id)) {
      el.childIds.forEach((cid) => out.add(cid));
    }
    if (el.parentId && out.has(el.parentId)) {
      out.add(el.id);
    }
  }
  return out;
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
        parentId: null,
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
    if (el.type === 'connector') {
      return {
        ...el,
        id: newId,
        pageId: targetPageId,
        parentId: null,
        locked: false,
        zIndex: maxZ,
        startBinding: {
          elementId: null,
          portId: null,
          fallbackPoint: {
            x: el.startBinding.fallbackPoint.x + offset,
            y: el.startBinding.fallbackPoint.y + offset,
          },
        },
        endBinding: {
          elementId: null,
          portId: null,
          fallbackPoint: {
            x: el.endBinding.fallbackPoint.x + offset,
            y: el.endBinding.fallbackPoint.y + offset,
          },
        },
        waypoints: el.waypoints.map((pt) => ({ x: pt.x + offset, y: pt.y + offset })),
        transform: { ...el.transform, x: el.transform.x + offset, y: el.transform.y + offset },
        createdAt: now,
        updatedAt: now,
      };
    }
    return {
      ...el,
      id: newId,
      pageId: targetPageId,
      parentId: null,
      locked: false,
      zIndex: maxZ,
      transform: { ...el.transform, x: el.transform.x + offset, y: el.transform.y + offset },
      createdAt: now,
      updatedAt: now,
    };
  });
}

function getFixedPagePad(presentationMode: boolean): SafePadding {
  return {
    ...DEFAULT_FIXED_PAGE_PADDING,
    left: presentationMode ? 24 : DEFAULT_FIXED_PAGE_PADDING.left,
    top: presentationMode ? 24 : DEFAULT_FIXED_PAGE_PADDING.top,
  };
}

function clampCameraForPages(
  rawCamera: ViewportTransform,
  pages: Page[],
  activePageId: string | null,
  stageSize: { width: number; height: number } | null,
  presentationMode: boolean,
  pageLayoutMode: PageLayoutMode = 'continuous',
): ViewportTransform {
  const layout = computeContinuousPageLayout(pages, activePageId, undefined, pageLayoutMode);
  if (layout && stageSize) {
    return clampContinuousPagesCamera(
      rawCamera,
      layout,
      stageSize.width,
      stageSize.height,
      getFixedPagePad(presentationMode),
    );
  }
  return { ...rawCamera, zoom: clampZoom(rawCamera.zoom) };
}

function fitCameraToPage(
  pages: Page[],
  targetPageId: string | null,
  stageSize: { width: number; height: number } | null,
  presentationMode: boolean,
  preserveZoom?: number,
  pageLayoutMode: PageLayoutMode = 'continuous',
): ViewportTransform | null {
  const layout = computeContinuousPageLayout(pages, targetPageId, undefined, pageLayoutMode);
  if (!layout || !stageSize) return null;
  const pad = getFixedPagePad(presentationMode);
  const target = computeSheetFitViewport(
    layout.activeSheet,
    stageSize.width,
    stageSize.height,
    pad,
    preserveZoom,
  );
  return clampContinuousPagesCamera(target, layout, stageSize.width, stageSize.height, pad);
}

function computeTextMaxWidth(x: number, activePage: Page | undefined): number {
  if (activePage?.kind === 'fixed') {
    return Math.max(60, activePage.width - x - 20);
  }
  return 760;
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
  lastPenPreset: 'ballpoint',
  inkPresetSettings: initialToolPrefs.inkPresetSettings,
  inkColor: '#f8fafc', // Adaptive White on dark canvas / Black on white canvas
  inkSize: initialToolPrefs.inkPresetSettings.ballpoint.size,
  inkOpacity: initialToolPrefs.inkPresetSettings.ballpoint.opacity,
  inkSmoothing: initialToolPrefs.inkPresetSettings.ballpoint.smoothing,
  simulatePressure: initialToolPrefs.inkPresetSettings.ballpoint.simulatePressure,
  straightLineLock: false,
  recentColors: DEFAULT_INK_SWATCHES.map((s) => s.color),
  favoriteColors: ['#f8fafc', '#ef4444', '#84cc16', '#facc15', '#ec4899'],
  favoriteIconIds: ['eng-api-gateway', 'eng-postgres-db', 'eng-redis-cache'],

  textFontFamily: DEFAULT_TEXT_FONT,
  textFontSize: 20,
  textFontWeight: 500,
  textItalic: false,
  textUnderline: false,
  textStrikethrough: false,
  textLineHeight: 1.4,
  textLetterSpacing: 0,
  textAlign: 'left',
  textHighlightColor: 'transparent',

  eraserMode: initialToolPrefs.eraserMode,
  eraserRadius: initialToolPrefs.eraserRadius,
  fingerDrawingEnabled: true,
  showGrid: false,
  snapToGrid: true,
  showMinimap: false,

  viewMode: 'canvas',
  pageLayoutMode: loadPageLayoutMode(),
  splitRatio: 0.5,
  leftSidebarOpen: false,
  rightInspectorOpen: false,
  presentationMode: false,
  spotlightEnabled: false,
  editingTextId: null,
  editingCodeDiagramId: null,
  codeModalOpen: false,
  elkPreview: null,

  camera: { x: 0, y: 0, zoom: 1 },
  stageSize: null,
  needsFixedPageFit: false,

  canUndo: false,
  canRedo: false,
  saveStatus: 'idle',
  saveError: null,
  storagePersisted: null,
  toastMessage: null,

  loadFile: async (fileId: string) => {
    set({ loading: true, selectedIds: [], editingTextId: null, elkPreview: null });
    history.clear();
    const scene = await ensureFileScene(fileId);
    const activePageId =
      scene.pages.find((p) => p.id === scene.file.activePageId)?.id ?? scene.pages[0]?.id ?? null;
    const activePage = scene.pages.find((p) => p.id === activePageId);
    const curStage = get().stageSize;
    const defaultCamera: ViewportTransform =
      activePage?.kind === 'fixed'
        ? (fitCameraToPage(scene.pages, activePageId, curStage, false) ?? {
            x: 76,
            y: 60,
            zoom: 0.65,
          })
        : { x: 0, y: 0, zoom: 1 };
    let camera: ViewportTransform = scene.camera
      ? { x: scene.camera.x, y: scene.camera.y, zoom: scene.camera.zoom }
      : defaultCamera;
    if (activePage?.kind === 'fixed' && curStage) {
      camera = clampCameraForPages(camera, scene.pages, activePageId, curStage, false);
    }

    const isWhiteboard = scene.file.mode === 'whiteboard';
    const defaultViewMode: ViewMode =
      scene.camera?.viewMode ??
      (scene.file.mode === 'document'
        ? 'document'
        : scene.file.mode === 'hybrid'
          ? 'split'
          : 'canvas');

    // Clean up any stale invisible empty text ghosts left behind from aborted text edits
    // (preserve PDF text masks even if the user intentionally cleared the text to redact a PDF line)
    const cleanedElements = scene.elements.filter(
      (el) => !(el.type === 'text' && el.content.trim().length === 0 && !el.pdfMaskRect),
    );
    const removedGhosts = cleanedElements.length !== scene.elements.length;

    const isCompactScreen = typeof window !== 'undefined' && window.innerWidth < 768;

    set({
      loading: false,
      file: scene.file,
      pages: scene.pages,
      activePageId,
      elements: cleanedElements,
      camera,
      needsFixedPageFit: activePage?.kind === 'fixed' && !scene.camera && !curStage,
      viewMode: defaultViewMode,
      splitRatio: scene.camera?.splitRatio ?? 0.5,
      activeTool: isWhiteboard ? 'select' : 'pen',
      leftSidebarOpen: !isCompactScreen && (scene.pages.length > 1 || scene.file.mode === 'notebook'),
      rightInspectorOpen: !isCompactScreen && isWhiteboard,
      showMinimap: isWhiteboard,
      showGrid: isWhiteboard,
      canUndo: false,
      canRedo: false,
      saveStatus: 'saved',
      saveError: null,
    });

    if (removedGhosts) {
      void persistFileElements(scene.file.id, cleanedElements, scene.file.title);
    }

    const persistStatus = await requestPersistentStorage();
    set({ storagePersisted: persistStatus.persisted });
  },

  flushSave: async () => {
    if (autosave) await autosave.flush();
  },

  setFileTitle: (title: string) => {
    const { file } = get();
    if (!file) return;
    set({ file: { ...file, title, updatedAt: Date.now() } });
    schedulePersist(get, set);
  },

  setActiveTool: (tool) => {
    // Auto-hide right inspector when actively switching to handwriting ink tools
    const isHandwriting = tool === 'pen' || tool === 'highlighter' || tool === 'eraser';
    const { inkPresetSettings, lastPenPreset } = get();
    if (tool === 'highlighter') {
      const cfg = inkPresetSettings.highlighter;
      set({
        activeTool: 'highlighter',
        inkPreset: 'highlighter',
        inkSize: cfg.size,
        inkOpacity: cfg.opacity,
        inkSmoothing: cfg.smoothing,
        simulatePressure: cfg.simulatePressure,
        selectedIds: [],
        editingTextId: null,
        rightInspectorOpen: false,
      });
      return;
    }
    if (tool === 'pen') {
      const targetPreset = lastPenPreset;
      const cfg = inkPresetSettings[targetPreset];
      set({
        activeTool: 'pen',
        inkPreset: targetPreset,
        inkSize: cfg.size,
        inkOpacity: cfg.opacity,
        inkSmoothing: cfg.smoothing,
        simulatePressure: cfg.simulatePressure,
        selectedIds: [],
        editingTextId: null,
        rightInspectorOpen: false,
      });
      return;
    }
    set({
      activeTool: tool,
      selectedIds: tool === 'select' || tool === 'lasso' ? get().selectedIds : [],
      editingTextId: null,
      rightInspectorOpen: isHandwriting ? false : get().rightInspectorOpen,
    });
  },

  setInkPreset: (preset) => {
    const cfg = get().inkPresetSettings[preset];
    set({
      activeTool: preset === 'highlighter' ? 'highlighter' : 'pen',
      inkPreset: preset,
      lastPenPreset: preset === 'highlighter' ? get().lastPenPreset : preset,
      inkSize: cfg.size,
      inkOpacity: cfg.opacity,
      inkSmoothing: cfg.smoothing,
      simulatePressure: cfg.simulatePressure,
      selectedIds: [],
      rightInspectorOpen: false,
    });
  },

  setInkColor: (color) => {
    const prevRecent = get().recentColors.filter((c) => c.toLowerCase() !== color.toLowerCase());
    set({ inkColor: color, recentColors: [color, ...prevRecent].slice(0, 8) });
  },

  syncAdaptiveInkColor: (isLightCanvas) => {
    const current = get().inkColor;
    const adapted = resolveAdaptiveColor(current, isLightCanvas);
    if (adapted !== current) {
      set({ inkColor: adapted });
    }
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

  toggleFavoriteIcon: (iconId) => {
    const existing = get().favoriteIconIds;
    set({
      favoriteIconIds: existing.includes(iconId)
        ? existing.filter((id) => id !== iconId)
        : [iconId, ...existing],
    });
  },

  setInkSize: (rawSize) => {
    const size = Math.max(1, Math.min(64, rawSize));
    const { inkPreset, inkPresetSettings, eraserMode, eraserRadius } = get();
    const nextSettings: InkPresetSettingsMap = {
      ...inkPresetSettings,
      [inkPreset]: { ...inkPresetSettings[inkPreset], size },
    };
    set({ inkSize: size, inkPresetSettings: nextSettings });
    savePersistedToolPrefs({ inkPresetSettings: nextSettings, eraserMode, eraserRadius });
  },
  setInkOpacity: (rawOpacity) => {
    const opacity = Math.max(0.1, Math.min(1, rawOpacity));
    const { inkPreset, inkPresetSettings, eraserMode, eraserRadius } = get();
    const nextSettings: InkPresetSettingsMap = {
      ...inkPresetSettings,
      [inkPreset]: { ...inkPresetSettings[inkPreset], opacity },
    };
    set({ inkOpacity: opacity, inkPresetSettings: nextSettings });
    savePersistedToolPrefs({ inkPresetSettings: nextSettings, eraserMode, eraserRadius });
  },
  setInkSmoothing: (rawSmoothing) => {
    const smoothing = Math.max(0, Math.min(1, rawSmoothing));
    const { inkPreset, inkPresetSettings, eraserMode, eraserRadius } = get();
    const nextSettings: InkPresetSettingsMap = {
      ...inkPresetSettings,
      [inkPreset]: { ...inkPresetSettings[inkPreset], smoothing },
    };
    set({ inkSmoothing: smoothing, inkPresetSettings: nextSettings });
    savePersistedToolPrefs({ inkPresetSettings: nextSettings, eraserMode, eraserRadius });
  },
  setSimulatePressure: (simulatePressure) => {
    const { inkPreset, inkPresetSettings, eraserMode, eraserRadius } = get();
    const nextSettings: InkPresetSettingsMap = {
      ...inkPresetSettings,
      [inkPreset]: { ...inkPresetSettings[inkPreset], simulatePressure },
    };
    set({ simulatePressure, inkPresetSettings: nextSettings });
    savePersistedToolPrefs({ inkPresetSettings: nextSettings, eraserMode, eraserRadius });
  },
  setStraightLineLock: (straightLineLock) => set({ straightLineLock }),
  setEraserMode: (eraserMode) => {
    const { inkPresetSettings, eraserRadius } = get();
    set({ eraserMode });
    savePersistedToolPrefs({ inkPresetSettings, eraserMode, eraserRadius });
  },
  setEraserRadius: (rawRadius) => {
    const eraserRadius = Math.max(4, Math.min(60, rawRadius));
    const { inkPresetSettings, eraserMode } = get();
    set({ eraserRadius });
    savePersistedToolPrefs({ inkPresetSettings, eraserMode, eraserRadius });
  },
  setFingerDrawingEnabled: (fingerDrawingEnabled) => set({ fingerDrawingEnabled }),
  setShowGrid: (showGrid) => set({ showGrid }),
  setSnapToGrid: (snapToGrid) => set({ snapToGrid }),
  setShowMinimap: (showMinimap) => set({ showMinimap }),
  setLeftSidebarOpen: (leftSidebarOpen) => set({ leftSidebarOpen }),
  setRightInspectorOpen: (rightInspectorOpen) => set({ rightInspectorOpen }),
  setViewMode: (viewMode) => {
    set({ viewMode });
    scheduleCameraPersist(get);
  },
  setPageLayoutMode: (pageLayoutMode) => {
    try {
      window.localStorage.setItem(PAGE_LAYOUT_MODE_KEY, pageLayoutMode);
    } catch {
      // ignore storage errors
    }
    const { pages, activePageId, stageSize, presentationMode, camera } = get();
    const nextCamera =
      fitCameraToPage(pages, activePageId, stageSize, presentationMode, undefined, pageLayoutMode) ??
      camera;
    set({ pageLayoutMode, camera: nextCamera });
    scheduleCameraPersist(get);
  },
  setSplitRatio: (splitRatio) => {
    set({ splitRatio: Math.max(0.25, Math.min(0.75, splitRatio)) });
    scheduleCameraPersist(get);
  },
  openCodeDiagramModal: (elementId = null) =>
    set({ editingCodeDiagramId: elementId, codeModalOpen: true }),
  closeCodeDiagramModal: () => set({ codeModalOpen: false, editingCodeDiagramId: null }),

  upsertCodeDiagram: (payload) => {
    const { file, activePageId, elements } = get();
    if (!file || !activePageId) return null;
    const now = Date.now();

    if (payload.id) {
      const existing = elements.find(
        (el): el is CodeDiagramElement => el.id === payload.id && el.type === 'code-diagram',
      );
      if (existing) {
        const updated: CodeDiagramElement = {
          ...existing,
          source: payload.source,
          theme: payload.theme,
          rendererVersion: payload.rendererVersion,
          lastValidSvg: payload.lastValidSvg ?? existing.lastValidSvg,
          lastError: payload.lastError ?? null,
          updatedAt: now,
        };
        executeSceneCommand(
          createReplaceElementsCommand(
            createId(),
            activePageId,
            [existing],
            [updated],
            'Update Mermaid diagram',
          ),
          get,
          set,
        );
        return existing.id;
      }
    }

    const maxZ = elements.reduce((acc, el) => Math.max(acc, el.zIndex), 0);
    const id = createId();
    const block: CodeDiagramElement = {
      id,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: file.id,
      pageId: activePageId,
      parentId: null,
      type: 'code-diagram',
      format: 'mermaid',
      source: payload.source,
      rendererVersion: payload.rendererVersion,
      theme: payload.theme,
      lastValidSvg: payload.lastValidSvg,
      lastError: payload.lastError ?? null,
      zIndex: maxZ + 1,
      locked: false,
      visible: true,
      transform: { x: 100, y: 110, width: 460, height: 320, rotation: 0, scaleX: 1, scaleY: 1 },
      style: {
        strokeColor: '#3b82f6',
        fillColor: '#16181d',
        strokeWidth: 1.5,
        opacity: 1,
        cornerRadius: 10,
      },
      createdAt: now,
      updatedAt: now,
    };
    executeSceneCommand(
      createAddElementsCommand(createId(), activePageId, [block], 'Insert Mermaid diagram'),
      get,
      set,
    );
    set({ selectedIds: [id], activeTool: 'select' });
    return id;
  },

  convertMermaidToFreeform: (source) => {
    const { file, activePageId, elements } = get();
    if (!file || !activePageId) return;
    const maxZ = elements.reduce((acc, el) => Math.max(acc, el.zIndex), 0);
    const converted = convertMermaidFlowchartToFreeform(source, file.id, activePageId, maxZ);
    if (converted.length === 0) {
      set({
        toastMessage:
          'Convert-to-freeform supports flowchart edge syntax (e.g. A[Start] --> B[End]). Original code preserved.',
      });
      return;
    }
    executeSceneCommand(
      createAddElementsCommand(createId(), activePageId, converted, 'Convert Mermaid to freeform'),
      get,
      set,
    );
    set({
      selectedIds: converted.filter((c) => c.type === 'shape').map((c) => c.id),
      toastMessage: `Created ${converted.length} editable freeform elements (source preserved)`,
    });
  },

  setPresentationMode: (presentationMode) => {
    const { pages, activePageId, stageSize, camera, pageLayoutMode } = get();
    const nextCamera = clampCameraForPages(
      camera,
      pages,
      activePageId,
      stageSize,
      presentationMode,
      pageLayoutMode,
    );
    set({
      presentationMode,
      leftSidebarOpen: presentationMode ? false : get().leftSidebarOpen,
      rightInspectorOpen: presentationMode ? false : get().rightInspectorOpen,
      spotlightEnabled: presentationMode ? get().spotlightEnabled : false,
      camera: nextCamera,
    });
  },
  setSpotlightEnabled: (spotlightEnabled) => set({ spotlightEnabled }),
  setEditingTextId: (editingTextId) => set({ editingTextId }),

  setCamera: (rawCamera) => {
    const { pages, activePageId, stageSize, presentationMode, pageLayoutMode } = get();
    const camera = clampCameraForPages(
      rawCamera,
      pages,
      activePageId,
      stageSize,
      presentationMode,
      pageLayoutMode,
    );
    set({ camera, needsFixedPageFit: false });
    scheduleCameraPersist(get);
  },

  setStageSize: (width, height) => {
    if (width <= 0 || height <= 0) return;
    const { pages, activePageId, camera, needsFixedPageFit, presentationMode, pageLayoutMode } = get();
    const activePage = pages.find((p) => p.id === activePageId);
    const nextStage = { width, height };
    if (activePage?.kind === 'fixed') {
      const nextCamera = needsFixedPageFit
        ? (fitCameraToPage(pages, activePageId, nextStage, presentationMode, undefined, pageLayoutMode) ?? camera)
        : clampCameraForPages(camera, pages, activePageId, nextStage, presentationMode, pageLayoutMode);
      set({
        stageSize: nextStage,
        camera: nextCamera,
        needsFixedPageFit: false,
      });
    } else {
      set({ stageSize: nextStage });
    }
  },

  fitFixedPage: () => {
    const { pages, activePageId, stageSize, presentationMode, pageLayoutMode } = get();
    const nextCamera = fitCameraToPage(pages, activePageId, stageSize, presentationMode, undefined, pageLayoutMode);
    if (!nextCamera) return;
    set({ camera: nextCamera, needsFixedPageFit: false });
    scheduleCameraPersist(get);
  },

  setSelectedIds: (selectedIds) => set({ selectedIds }),

  // --- Page Operations ---
  setActivePage: (pageId, opts) => {
    const { file, pages, activePageId, stageSize, camera, presentationMode, pageLayoutMode } = get();
    const scrollIntoView = opts?.scrollIntoView !== false;
    let nextCamera = camera;
    if (stageSize) {
      if (scrollIntoView) {
        nextCamera =
          fitCameraToPage(pages, pageId, stageSize, presentationMode, camera.zoom, pageLayoutMode) ?? camera;
      } else {
        const oldLayout = computeContinuousPageLayout(pages, activePageId, undefined, pageLayoutMode);
        const newLayout = computeContinuousPageLayout(pages, pageId, undefined, pageLayoutMode);
        if (oldLayout && newLayout && oldLayout.direction !== newLayout.direction) {
          const oldSheet = oldLayout.byPageId.get(pageId);
          const newSheet = newLayout.byPageId.get(pageId);
          if (oldSheet && newSheet) {
            const shifted = {
              ...camera,
              x: camera.x - (newSheet.x - oldSheet.x) * camera.zoom,
              y: camera.y - (newSheet.y - oldSheet.y) * camera.zoom,
            };
            nextCamera = clampCameraForPages(
              shifted,
              pages,
              pageId,
              stageSize,
              presentationMode,
              pageLayoutMode,
            );
          }
        } else {
          nextCamera = clampCameraForPages(camera, pages, pageId, stageSize, presentationMode, pageLayoutMode);
        }
      }
    }
    set({
      activePageId: pageId,
      selectedIds: [],
      editingTextId: null,
      elkPreview: null,
      camera: nextCamera,
    });
    if (file) void updateFileMetadata(file.id, { activePageId: pageId });
  },

  addPage: async (afterPageId) => {
    const { file, pages, activePageId, stageSize, camera, presentationMode } = get();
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
    const nextCamera =
      fitCameraToPage(nextPages, newPage.id, stageSize, presentationMode, camera.zoom) ?? camera;
    set({ pages: nextPages, activePageId: newPage.id, selectedIds: [], camera: nextCamera });
    await persistPagesOrder(file.id, nextPages);
    await updateFileMetadata(file.id, { activePageId: newPage.id });
  },

  duplicatePage: async (pageId) => {
    const { file, pages, elements, stageSize, camera, presentationMode } = get();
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
    const nextCamera =
      fitCameraToPage(nextPages, newPageId, stageSize, presentationMode, camera.zoom) ?? camera;
    set({ pages: nextPages, elements: nextElements, activePageId: newPageId, camera: nextCamera });
    await persistPagesOrder(file.id, nextPages);
    await persistFileElements(file.id, nextElements, file.title);
  },

  deletePage: async (pageId) => {
    const { file, pages, elements, activePageId, stageSize, camera, presentationMode } = get();
    if (!file || pages.length <= 1) {
      set({ toastMessage: 'Cannot delete the only remaining page.' });
      return;
    }
    const nextPages = pages
      .filter((p) => p.id !== pageId)
      .map((p, idx) => ({ ...p, order: idx }));
    const nextElements = elements.filter((el) => el.pageId !== pageId);
    const nextActiveId = activePageId === pageId ? (nextPages[0]?.id ?? null) : activePageId;
    const nextCamera =
      activePageId === pageId
        ? (fitCameraToPage(nextPages, nextActiveId, stageSize, presentationMode, camera.zoom) ??
          camera)
        : clampCameraForPages(camera, nextPages, nextActiveId, stageSize, presentationMode);

    set({
      pages: nextPages,
      elements: nextElements,
      activePageId: nextActiveId,
      selectedIds: [],
      camera: nextCamera,
    });
    await persistPagesOrder(file.id, nextPages);
    await persistFileElements(file.id, nextElements, file.title);
    if (nextActiveId) await updateFileMetadata(file.id, { activePageId: nextActiveId });
  },

  reorderPages: async (fromIndex, toIndex) => {
    const { file, pages, activePageId, stageSize, camera, presentationMode } = get();
    if (!file || fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || toIndex >= pages.length) {
      return;
    }
    const copy = [...pages];
    const [moved] = copy.splice(fromIndex, 1);
    if (!moved) return;
    copy.splice(toIndex, 0, moved);
    const normalized = copy.map((p, idx) => ({ ...p, order: idx }));
    const nextCamera = clampCameraForPages(
      camera,
      normalized,
      activePageId,
      stageSize,
      presentationMode,
    );
    set({ pages: normalized, camera: nextCamera });
    await persistPagesOrder(file.id, normalized);
  },

  updatePageProps: async (pageId, patch) => {
    const { file, pages } = get();
    if (!file) return;
    const nextPages = pages.map((p) => {
      if (p.id !== pageId) return p;
      const nextPreset: PageSizePreset = patch.sizePreset ?? p.sizePreset;
      let nextOrient: PageOrientation = patch.orientation ?? p.orientation;
      const nextTemplate: PaperTemplate = patch.template ?? p.template;
      let width = patch.width !== undefined ? Math.max(200, Math.min(6000, Math.round(patch.width))) : p.width;
      let height = patch.height !== undefined ? Math.max(200, Math.min(6000, Math.round(patch.height))) : p.height;
      if (patch.width !== undefined || patch.height !== undefined) {
        nextOrient = width >= height ? 'landscape' : 'portrait';
      } else if (patch.sizePreset || patch.orientation) {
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
    const { activePageId, stageSize, presentationMode } = get();
    const updatedActive = nextPages.find((p) => p.id === activePageId);
    const geometryChanged = Boolean(
      patch.sizePreset || patch.orientation || patch.width || patch.height || patch.kind,
    );
    if (updatedActive?.kind === 'fixed' && stageSize && geometryChanged) {
      const nextCamera = fitCameraToPage(nextPages, activePageId, stageSize, presentationMode);
      set({
        pages: nextPages,
        ...(nextCamera ? { camera: nextCamera } : {}),
        needsFixedPageFit: false,
      });
    } else {
      set({ pages: nextPages });
    }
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
    const firstNewPage = result.pages[0];
    const firstNewPageId = firstNewPage?.id ?? get().activePageId;
    const { stageSize, presentationMode } = get();
    const pdfCamera =
      fitCameraToPage(nextPages, firstNewPageId, stageSize, presentationMode) ?? {
        x: 76,
        y: 60,
        zoom: 0.65,
      };
    set({
      pages: nextPages,
      activePageId: firstNewPageId,
      leftSidebarOpen: true,
      camera: pdfCamera,
      needsFixedPageFit: !stageSize,
      toastMessage: `Imported ${result.pages.length} PDF page${result.pages.length === 1 ? '' : 's'} with editable annotation layer`,
    });
    await persistPagesOrder(file.id, nextPages);
    if (firstNewPageId) await updateFileMetadata(file.id, { activePageId: firstNewPageId });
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

    executeSceneCommand(
      createAddElementsCommand(createId(), activePageId, [stroke], `Draw ${cfg.label}`),
      get,
      set,
    );
  },

  addTextAt: (x, y, initialText = '', options) => {
    const {
      file,
      activePageId,
      pages,
      elements,
      inkColor,
      textFontFamily,
      textFontSize,
      textFontWeight,
      textItalic,
      textUnderline,
      textStrikethrough,
      textLineHeight,
      textLetterSpacing,
      textAlign,
      textHighlightColor,
    } = get();
    if (!file || !activePageId) return null;
    const activePage = pages.find((p) => p.id === activePageId);
    const clampedX =
      activePage?.kind === 'fixed'
        ? Math.max(16, Math.min(x, Math.max(16, activePage.width - 120)))
        : x;
    const clampedY =
      activePage?.kind === 'fixed'
        ? Math.max(16, Math.min(y, Math.max(16, activePage.height - 48)))
        : y;
    const maxZ = elements.reduce((acc, el) => Math.max(acc, el.zIndex), 0);
    const now = Date.now();
    const id = createId();
    const maxWidth = computeTextMaxWidth(clampedX, activePage);
    const measured = measureFreeFlowText({
      text: initialText,
      fontFamily: textFontFamily,
      fontSize: textFontSize,
      fontWeight: textFontWeight,
      italic: textItalic,
      lineHeight: textLineHeight,
      maxWidth,
    });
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
      fontFamily: textFontFamily,
      fontSize: textFontSize,
      fontWeight: textFontWeight,
      italic: textItalic,
      underline: textUnderline,
      strikethrough: textStrikethrough,
      letterSpacing: textLetterSpacing,
      align: textAlign,
      lineHeight: textLineHeight,
      transform: {
        x: clampedX,
        y: clampedY,
        width: measured.width,
        height: measured.height,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
      style: {
        strokeColor: inkColor,
        fillColor: textHighlightColor,
        strokeWidth: 0,
        opacity: 1,
      },
      createdAt: now,
      updatedAt: now,
    };
    executeSceneCommand(
      createAddElementsCommand(createId(), activePageId, [textEl], 'Add text'),
      get,
      set,
    );
    const openEditor = options?.openEditor !== false;
    set({
      selectedIds: [id],
      editingTextId: openEditor ? id : null,
      activeTool: 'select',
    });
    return id;
  },

  addPdfTextEdit: (block, maskColor, textColor) => {
    const { file, activePageId, pages, elements } = get();
    if (!file || !activePageId) return null;
    const activePage = pages.find((p) => p.id === activePageId);
    const maxZ = elements.reduce((acc, el) => Math.max(acc, el.zIndex), 0);
    const now = Date.now();
    const id = createId();
    const pad = 6;
    const tx = Math.max(0, block.x - pad);
    const ty = Math.max(0, block.y - pad);
    const maxWidth = computeTextMaxWidth(tx, activePage);
    const measured = measureFreeFlowText({
      text: block.text,
      fontFamily: block.fontFamily,
      fontSize: block.fontSize,
      fontWeight: block.fontWeight,
      italic: block.italic,
      lineHeight: 1.25,
      maxWidth,
      padding: pad,
    });
    const width = Math.min(maxWidth, Math.max(measured.width, block.width + pad * 2));
    const height = Math.max(measured.height, block.height + pad * 2);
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
      content: block.text,
      fontFamily: block.fontFamily,
      fontSize: block.fontSize,
      fontWeight: block.fontWeight,
      italic: block.italic,
      underline: false,
      strikethrough: false,
      letterSpacing: 0,
      align: 'left',
      lineHeight: 1.25,
      pdfMaskRect: {
        x: Math.max(0, block.x - 2),
        y: Math.max(0, block.y - 2),
        width: block.width + 4,
        height: block.height + 4,
        color: maskColor || '#ffffff',
      },
      transform: {
        x: tx,
        y: ty,
        width,
        height,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
      style: {
        strokeColor: textColor,
        fillColor: 'transparent',
        strokeWidth: 0,
        opacity: 1,
      },
      createdAt: now,
      updatedAt: now,
    };
    executeSceneCommand(
      createAddElementsCommand(createId(), activePageId, [textEl], 'Edit PDF text'),
      get,
      set,
    );
    set({
      selectedIds: [id],
      editingTextId: id,
      activeTool: 'select',
    });
    return id;
  },

  updateTextFormatting: (rawPatch) => {
    const patch = rawPatch.clearFormatting
      ? {
          fontFamily: DEFAULT_TEXT_FONT,
          fontSize: 20,
          fontWeight: 500,
          italic: false,
          underline: false,
          strikethrough: false,
          lineHeight: 1.4,
          letterSpacing: 0,
          align: 'left' as const,
          backgroundColor: 'transparent',
          color: rawPatch.color,
        }
      : rawPatch;

    const { activePageId, pages, elements, selectedIds, editingTextId } = get();
    const prefUpdate: Partial<CanvasEditorState> = {};
    if (patch.fontFamily !== undefined) prefUpdate.textFontFamily = patch.fontFamily;
    if (patch.fontSize !== undefined) {
      prefUpdate.textFontSize = Math.max(8, Math.min(144, Math.round(patch.fontSize)));
    }
    if (patch.fontWeight !== undefined) prefUpdate.textFontWeight = patch.fontWeight;
    if (patch.italic !== undefined) prefUpdate.textItalic = patch.italic;
    if (patch.underline !== undefined) prefUpdate.textUnderline = patch.underline;
    if (patch.strikethrough !== undefined) prefUpdate.textStrikethrough = patch.strikethrough;
    if (patch.lineHeight !== undefined) {
      prefUpdate.textLineHeight = Math.max(1, Math.min(3, patch.lineHeight));
    }
    if (patch.letterSpacing !== undefined) {
      prefUpdate.textLetterSpacing = Math.max(-1, Math.min(12, patch.letterSpacing));
    }
    if (patch.align !== undefined) prefUpdate.textAlign = patch.align;
    if (patch.backgroundColor !== undefined) prefUpdate.textHighlightColor = patch.backgroundColor;
    if (patch.color !== undefined) prefUpdate.inkColor = patch.color;
    set(prefUpdate);

    if (!activePageId) return;
    const activePage = pages.find((p) => p.id === activePageId);
    const targetIds = new Set<string>(selectedIds);
    if (editingTextId) targetIds.add(editingTextId);
    const before = elements.filter(
      (el): el is TextElement =>
        el.type === 'text' && el.pageId === activePageId && !el.locked && targetIds.has(el.id),
    );
    if (before.length === 0) return;

    const now = Date.now();
    const after: TextElement[] = before.map((el) => {
      const nextFontFamily = patch.fontFamily ?? el.fontFamily;
      const nextFontSize =
        patch.fontSize !== undefined
          ? Math.max(8, Math.min(144, Math.round(patch.fontSize)))
          : el.fontSize;
      const nextFontWeight = patch.fontWeight ?? el.fontWeight;
      const nextItalic = patch.italic !== undefined ? patch.italic : el.italic;
      const nextLineHeight =
        patch.lineHeight !== undefined
          ? Math.max(1, Math.min(3, patch.lineHeight))
          : el.lineHeight;
      const nextLetterSpacing =
        patch.letterSpacing !== undefined
          ? Math.max(-1, Math.min(12, patch.letterSpacing))
          : (el.letterSpacing ?? 0);
      const metricsChanged =
        patch.fontFamily !== undefined ||
        patch.fontSize !== undefined ||
        patch.fontWeight !== undefined ||
        patch.italic !== undefined ||
        patch.lineHeight !== undefined ||
        patch.letterSpacing !== undefined;
      const maxWidth = computeTextMaxWidth(el.transform.x, activePage);
      const measured = metricsChanged
        ? measureFreeFlowText({
            text: el.content,
            fontFamily: nextFontFamily,
            fontSize: nextFontSize,
            fontWeight: nextFontWeight,
            italic: nextItalic,
            lineHeight: nextLineHeight,
            maxWidth,
          })
        : {
            width: Math.min(el.transform.width, maxWidth),
            height: el.transform.height,
          };
      return {
        ...el,
        fontFamily: nextFontFamily,
        fontSize: nextFontSize,
        fontWeight: nextFontWeight,
        italic: nextItalic,
        underline: patch.underline !== undefined ? patch.underline : el.underline,
        strikethrough:
          patch.strikethrough !== undefined ? patch.strikethrough : el.strikethrough,
        letterSpacing: nextLetterSpacing,
        lineHeight: nextLineHeight,
        align: patch.align ?? el.align,
        transform: { ...el.transform, width: measured.width, height: measured.height },
        style: {
          ...el.style,
          strokeColor: patch.color ?? el.style.strokeColor,
          fillColor: patch.backgroundColor ?? el.style.fillColor,
        },
        updatedAt: now,
      };
    });

    executeSceneCommand(
      createReplaceElementsCommand(
        createId(),
        activePageId,
        before,
        after,
        rawPatch.clearFormatting ? 'Clear text formatting' : 'Format text',
      ),
      get,
      set,
    );
  },

  transformTextContent: (mode) => {
    const { activePageId, pages, elements, selectedIds, editingTextId } = get();
    // If actively editing inside the borderless inline editor, transform live draft directly!
    if (editingTextId) {
      const bridge = getActiveTextDraftBridge();
      if (bridge) {
        const current = bridge.getDraft();
        const next = applyTextContentTransform(current, mode);
        bridge.setDraft(next);
        return;
      }
    }
    if (!activePageId || selectedIds.length === 0) return;
    const activePage = pages.find((p) => p.id === activePageId);
    const sel = new Set(selectedIds);
    const before = elements.filter(
      (el): el is TextElement =>
        el.type === 'text' && el.pageId === activePageId && !el.locked && sel.has(el.id),
    );
    if (before.length === 0) return;

    const now = Date.now();
    const after: TextElement[] = before.map((el) => {
      const nextContent = applyTextContentTransform(el.content, mode);
      const maxWidth = computeTextMaxWidth(el.transform.x, activePage);
      const measured = measureFreeFlowText({
        text: nextContent,
        fontFamily: el.fontFamily,
        fontSize: el.fontSize,
        fontWeight: el.fontWeight,
        italic: el.italic,
        lineHeight: el.lineHeight,
        maxWidth,
      });
      return {
        ...el,
        content: nextContent,
        transform: { ...el.transform, width: measured.width, height: measured.height },
        updatedAt: now,
      };
    });

    executeSceneCommand(
      createReplaceElementsCommand(
        createId(),
        activePageId,
        before,
        after,
        `Text ${mode}`,
      ),
      get,
      set,
    );
  },

  updateTextContent: (elementId, content) => {
    const { activePageId, pages, elements } = get();
    if (!activePageId) return;
    const target = elements.find((el) => el.id === elementId && el.type === 'text') as
      | TextElement
      | undefined;
    if (!target || target.content === content) return;
    const activePage = pages.find((p) => p.id === activePageId);
    const maxWidth = computeTextMaxWidth(target.transform.x, activePage);
    const measured = measureFreeFlowText({
      text: content,
      fontFamily: target.fontFamily,
      fontSize: target.fontSize,
      fontWeight: target.fontWeight,
      italic: target.italic,
      lineHeight: target.lineHeight,
      maxWidth,
    });
    const updated: TextElement = {
      ...target,
      content,
      transform: { ...target.transform, width: measured.width, height: measured.height },
      updatedAt: Date.now(),
    };
    executeSceneCommand(
      createReplaceElementsCommand(createId(), activePageId, [target], [updated], 'Edit text'),
      get,
      set,
    );
  },

  updateShapeLabel: (elementId, label) => {
    const { activePageId, elements } = get();
    if (!activePageId) return;
    const target = elements.find(
      (el): el is ShapeElement => el.id === elementId && el.type === 'shape' && !el.locked,
    );
    if (!target || target.label === label) return;
    const fontSize = target.fontSize ?? (target.shapeKind === 'sticky' ? 16 : 13);
    let nextHeight = target.transform.height;
    if (target.shapeKind === 'sticky' && label.trim().length > 0) {
      const measured = measureFreeFlowText({
        text: label,
        fontFamily: DEFAULT_TEXT_FONT,
        fontSize,
        fontWeight: 500,
        lineHeight: 1.4,
        maxWidth: Math.max(80, target.transform.width - 24),
        padding: 12,
      });
      nextHeight = Math.max(target.transform.height, measured.height + 16);
    }
    const updated: ShapeElement = {
      ...target,
      label,
      transform: { ...target.transform, height: nextHeight },
      updatedAt: Date.now(),
    };
    executeSceneCommand(
      createReplaceElementsCommand(
        createId(),
        activePageId,
        [target],
        [updated],
        target.shapeKind === 'sticky' ? 'Edit sticky note' : 'Edit shape label',
      ),
      get,
      set,
    );
  },

  discardEmptyText: (elementId) => {
    const { activePageId, elements } = get();
    if (!activePageId) return;
    const removable = elements.filter(
      (el) =>
        el.pageId === activePageId &&
        el.type === 'text' &&
        (el.id === elementId || el.content.trim().length === 0),
    );
    if (removable.length === 0) return;
    executeSceneCommand(
      createRemoveElementsCommand(createId(), activePageId, removable, 'Remove empty text'),
      get,
      set,
    );
    set({ selectedIds: [], editingTextId: null });
  },

  resizeElement: (elementId, nextBox) => {
    const { activePageId, elements } = get();
    if (!activePageId) return;
    const target = elements.find((el) => el.id === elementId && !el.locked);
    if (!target) return;
    const now = Date.now();
    const safeW = Math.max(8, nextBox.width);
    const safeH = Math.max(8, nextBox.height);

    let updated: CanvasElement;
    if (target.type === 'stroke') {
      const oldW = Math.max(1, target.bbox[2] - target.bbox[0]);
      const oldH = Math.max(1, target.bbox[3] - target.bbox[1]);
      const sx = safeW / oldW;
      const sy = safeH / oldH;
      const nextPoints: StrokePoint[] = target.points.map((p) => [
        nextBox.x + (p[0] - target.bbox[0]) * sx,
        nextBox.y + (p[1] - target.bbox[1]) * sy,
        p[2],
        p[3],
      ]);
      const bbox = computePointsBBox(nextPoints, target.strokeOptions.size / 2);
      updated = {
        ...target,
        points: nextPoints,
        bbox,
        transform: {
          ...target.transform,
          x: bbox[0],
          y: bbox[1],
          width: Math.max(1, bbox[2] - bbox[0]),
          height: Math.max(1, bbox[3] - bbox[1]),
        },
        updatedAt: now,
      };
    } else {
      updated = {
        ...target,
        transform: {
          ...target.transform,
          x: nextBox.x,
          y: nextBox.y,
          width: safeW,
          height: safeH,
        },
        updatedAt: now,
      };
    }

    executeSceneCommand(
      createReplaceElementsCommand(createId(), activePageId, [target], [updated], 'Resize element'),
      get,
      set,
    );
  },

  setElementRotation: (elementId, rotationDeg) => {
    const { activePageId, elements } = get();
    if (!activePageId) return;
    const target = elements.find((el) => el.id === elementId && !el.locked);
    if (!target) return;
    const normalized = ((rotationDeg % 360) + 360) % 360;
    const now = Date.now();

    let updated: CanvasElement;
    if (target.type === 'stroke') {
      const deltaDeg = normalized - target.transform.rotation;
      const rad = (deltaDeg * Math.PI) / 180;
      const pivot = {
        x: (target.bbox[0] + target.bbox[2]) / 2,
        y: (target.bbox[1] + target.bbox[3]) / 2,
      };
      const nextPoints = transformStrokePoints(target.points, pivot, 1, 1, rad, 0, 0);
      const bbox = computePointsBBox(nextPoints, target.strokeOptions.size / 2);
      updated = {
        ...target,
        points: nextPoints,
        bbox,
        transform: {
          ...target.transform,
          x: bbox[0],
          y: bbox[1],
          width: Math.max(1, bbox[2] - bbox[0]),
          height: Math.max(1, bbox[3] - bbox[1]),
          rotation: 0,
        },
        updatedAt: now,
      };
    } else {
      updated = {
        ...target,
        transform: { ...target.transform, rotation: Math.round(normalized * 10) / 10 },
        updatedAt: now,
      };
    }

    executeSceneCommand(
      createReplaceElementsCommand(createId(), activePageId, [target], [updated], 'Rotate element'),
      get,
      set,
    );
  },

  updateConnectorEndpoints: (elementId, start, end, waypoints) => {
    const { activePageId, elements } = get();
    if (!activePageId) return;
    const target = elements.find(
      (el): el is ConnectorElement => el.id === elementId && el.type === 'connector' && !el.locked,
    );
    if (!target) return;
    const nextWaypoints = waypoints ?? target.waypoints;
    const allPts = [start, ...nextWaypoints, end];
    const minX = Math.min(...allPts.map((p) => p.x));
    const minY = Math.min(...allPts.map((p) => p.y));
    const maxX = Math.max(...allPts.map((p) => p.x));
    const maxY = Math.max(...allPts.map((p) => p.y));
    const updated: ConnectorElement = {
      ...target,
      startBinding: { elementId: null, portId: null, fallbackPoint: start },
      endBinding: { elementId: null, portId: null, fallbackPoint: end },
      waypoints: nextWaypoints,
      routing: nextWaypoints.length > 0 ? target.routing : 'straight',
      transform: {
        ...target.transform,
        x: minX,
        y: minY,
        width: Math.max(1, maxX - minX),
        height: Math.max(1, maxY - minY),
      },
      updatedAt: Date.now(),
    };
    executeSceneCommand(
      createReplaceElementsCommand(createId(), activePageId, [target], [updated], 'Adjust line/arrow'),
      get,
      set,
    );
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

    executeSceneCommand(
      createAddElementsCommand(createId(), activePageId, [imgEl], 'Insert image'),
      get,
      set,
    );
    set({ selectedIds: [imgEl.id], activeTool: 'select' });
  },

  addBasicShape: (kind, x, y, width, height, extra) => {
    const { file, activePageId, elements, inkColor } = get();
    if (!file || !activePageId) return null;
    const maxZ = elements.reduce((acc, el) => Math.max(acc, el.zIndex), 0);
    const now = Date.now();
    const isSticky = kind === 'sticky';
    const shape: ShapeElement = {
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: file.id,
      pageId: activePageId,
      parentId: null,
      type: 'shape',
      shapeKind: kind,
      label: extra?.label ?? (isSticky ? '' : kind === 'swimlane' ? 'Swimlane' : ''),
      iconId: extra?.iconId,
      customSvg: extra?.customSvg,
      fontSize: isSticky ? 16 : 13,
      textColor: isSticky ? '#1e293b' : '#f8fafc',
      ports: DEFAULT_SHAPE_PORTS,
      zIndex: maxZ + 1,
      locked: false,
      visible: true,
      transform: {
        x,
        y,
        width: Math.max(isSticky ? 100 : 8, width),
        height: Math.max(isSticky ? 80 : 8, height),
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
      style: {
        strokeColor: extra?.strokeColor ?? (isSticky ? '#eab308' : inkColor),
        fillColor:
          extra?.fillColor ??
          (isSticky ? '#fef08a' : kind === 'swimlane' ? 'rgba(100,116,139,0.08)' : 'transparent'),
        strokeWidth: isSticky ? 1.5 : 2,
        opacity: 1,
        cornerRadius: kind === 'rounded-rect' || kind === 'sticky' ? 10 : 4,
        shadowBlur: isSticky ? 12 : undefined,
        shadowColor: isSticky ? 'rgba(0,0,0,0.32)' : undefined,
      },
      createdAt: now,
      updatedAt: now,
    };
    executeSceneCommand(
      createAddElementsCommand(createId(), activePageId, [shape], `Add ${kind}`),
      get,
      set,
    );
    set({
      selectedIds: [shape.id],
      editingTextId: isSticky && !extra?.label ? shape.id : null,
      activeTool: 'select',
    });
    return shape.id;
  },

  addConnector: (startBinding, endBinding, routing = 'straight', endArrow = 'arrow') => {
    const { file, activePageId, elements, inkColor } = get();
    if (!file || !activePageId) return null;
    const maxZ = elements.reduce((acc, el) => Math.max(acc, el.zIndex), 0);
    const now = Date.now();
    const minX = Math.min(startBinding.fallbackPoint.x, endBinding.fallbackPoint.x);
    const minY = Math.min(startBinding.fallbackPoint.y, endBinding.fallbackPoint.y);
    const width = Math.max(1, Math.abs(endBinding.fallbackPoint.x - startBinding.fallbackPoint.x));
    const height = Math.max(1, Math.abs(endBinding.fallbackPoint.y - startBinding.fallbackPoint.y));
    const conn: ConnectorElement = {
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: file.id,
      pageId: activePageId,
      parentId: null,
      type: 'connector',
      routing,
      startBinding,
      endBinding,
      waypoints: [],
      startArrow: 'none',
      endArrow,
      label: '',
      zIndex: maxZ + 1,
      locked: false,
      visible: true,
      transform: { x: minX, y: minY, width, height, rotation: 0, scaleX: 1, scaleY: 1 },
      style: { strokeColor: inkColor, fillColor: 'transparent', strokeWidth: 2.5, opacity: 1 },
      createdAt: now,
      updatedAt: now,
    };
    executeSceneCommand(
      createAddElementsCommand(
        createId(),
        activePageId,
        [conn],
        endArrow === 'none' ? 'Add line' : 'Add arrow',
      ),
      get,
      set,
    );
    set({ selectedIds: [conn.id], activeTool: 'select' });
    return conn.id;
  },

  addFrame: (x, y, width, height, title) => {
    const { file, activePageId, elements } = get();
    if (!file || !activePageId) return null;
    const existingFrames = elements.filter((e) => e.pageId === activePageId && e.type === 'frame');
    const minZ = elements.reduce((acc, el) => Math.min(acc, el.zIndex), 1);
    const now = Date.now();
    const frame: FrameElement = {
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: file.id,
      pageId: activePageId,
      parentId: null,
      type: 'frame',
      title: title ?? `Frame ${existingFrames.length + 1}`,
      presentationOrder: existingFrames.length + 1,
      clipContent: false,
      zIndex: minZ - 1,
      locked: false,
      visible: true,
      transform: {
        x,
        y,
        width: Math.max(40, width),
        height: Math.max(40, height),
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
      style: {
        strokeColor: '#475569',
        fillColor: 'rgba(15, 23, 42, 0.2)',
        strokeWidth: 1.5,
        opacity: 1,
        dash: [6, 4],
        cornerRadius: 12,
      },
      createdAt: now,
      updatedAt: now,
    };
    executeSceneCommand(
      createAddElementsCommand(createId(), activePageId, [frame], 'Add frame'),
      get,
      set,
    );
    set({ selectedIds: [frame.id], activeTool: 'select' });
    return frame.id;
  },

  insertManualTemplate: (templateId) => {
    const { file, activePageId, elements } = get();
    if (!file || !activePageId) return;
    const tpl = MANUAL_DIAGRAM_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const maxZ = elements.reduce((acc, el) => Math.max(acc, el.zIndex), 0);
    const built = tpl.build(file.id, activePageId, maxZ);
    executeSceneCommand(
      createAddElementsCommand(createId(), activePageId, built, `Insert ${tpl.name}`),
      get,
      set,
    );
    set({
      selectedIds: built.filter((e) => e.type === 'shape').map((e) => e.id),
      activeTool: 'select',
      rightInspectorOpen: true,
      toastMessage: `Inserted editable "${tpl.name}" template`,
    });
  },

  insertEngineeringIcon: (icon) => {
    const { camera } = get();
    const cx = (-camera.x + 360) / camera.zoom;
    const cy = (-camera.y + 240) / camera.zoom;
    get().addBasicShape(icon.defaultShapeKind, cx, cy, 156, 68, {
      label: `${icon.badge}\n${icon.label}`,
      iconId: icon.id,
      strokeColor: icon.accentColor,
      fillColor: `${icon.accentColor}24`,
    });
    set({ rightInspectorOpen: true });
  },

  insertCustomSanitizedSvg: (name, rawSvg) => {
    const sanitized = sanitizeSvgMarkup(rawSvg);
    if (!sanitized || !sanitized.includes('<svg')) {
      set({ toastMessage: 'Rejected invalid or unsafe SVG file.' });
      return false;
    }
    const { camera } = get();
    const cx = (-camera.x + 380) / camera.zoom;
    const cy = (-camera.y + 260) / camera.zoom;
    get().addBasicShape('icon', cx, cy, 128, 88, {
      label: name.replace(/\.svg$/i, ''),
      customSvg: sanitized,
      strokeColor: '#38bdf8',
      fillColor: 'rgba(56, 189, 248, 0.12)',
    });
    set({ toastMessage: 'Imported sanitized custom SVG icon' });
    return true;
  },

  insertReusableComponent: (componentElements, label = 'component') => {
    const { file, activePageId, pages, elements, camera, stageSize, pageLayoutMode } = get();
    if (!file || !activePageId || componentElements.length === 0) return;
    const activePage = pages.find((p) => p.id === activePageId);
    const maxZ = elements.reduce((acc, el) => Math.max(acc, el.zIndex), 0);

    let offsetX = 120;
    let offsetY = 120;
    if (activePage?.kind === 'fixed') {
      const layout = computeContinuousPageLayout(pages, activePageId, undefined, pageLayoutMode);
      const sheet = layout?.activeSheet;
      if (sheet && stageSize) {
        const viewCenterWorldX = (stageSize.width / 2 - camera.x) / camera.zoom;
        const viewCenterWorldY = (stageSize.height / 2 - camera.y) / camera.zoom;
        offsetX = Math.max(24, Math.min(sheet.width - 140, viewCenterWorldX - sheet.x - 60));
        offsetY = Math.max(24, Math.min(sheet.height - 100, viewCenterWorldY - sheet.y - 40));
      } else {
        offsetX = Math.max(24, Math.round(activePage.width * 0.2));
        offsetY = Math.max(24, Math.round(activePage.height * 0.2));
      }
    } else if (stageSize) {
      offsetX = Math.round((stageSize.width / 2 - camera.x) / camera.zoom - 80);
      offsetY = Math.round((stageSize.height / 2 - camera.y) / camera.zoom - 60);
    }

    const clonedBase = cloneElementsWithOffset(componentElements, activePageId, maxZ, 0);
    const placed: CanvasElement[] = clonedBase.map((el) => {
      const base = { ...el, fileId: file.id, pageId: activePageId };
      if (base.type === 'stroke') {
        const pts = translateStrokePoints(base.points, offsetX, offsetY);
        return {
          ...base,
          points: pts,
          bbox: computePointsBBox(pts),
          transform: {
            ...base.transform,
            x: base.transform.x + offsetX,
            y: base.transform.y + offsetY,
          },
        };
      }
      if (base.type === 'connector') {
        return {
          ...base,
          startBinding: {
            ...base.startBinding,
            fallbackPoint: {
              x: base.startBinding.fallbackPoint.x + offsetX,
              y: base.startBinding.fallbackPoint.y + offsetY,
            },
          },
          endBinding: {
            ...base.endBinding,
            fallbackPoint: {
              x: base.endBinding.fallbackPoint.x + offsetX,
              y: base.endBinding.fallbackPoint.y + offsetY,
            },
          },
          waypoints: base.waypoints.map((w) => ({ x: w.x + offsetX, y: w.y + offsetY })),
          transform: {
            ...base.transform,
            x: base.transform.x + offsetX,
            y: base.transform.y + offsetY,
          },
        };
      }
      return {
        ...base,
        transform: {
          ...base.transform,
          x: base.transform.x + offsetX,
          y: base.transform.y + offsetY,
        },
      };
    });

    executeSceneCommand(
      createAddElementsCommand(createId(), activePageId, placed, `Insert ${label}`),
      get,
      set,
    );
    set({
      selectedIds: placed.map((e) => e.id),
      activeTool: 'select',
      toastMessage: `Inserted "${label}"`,
    });
  },

  updateSelectedProperties: (patch) => {
    const { activePageId, elements, selectedIds } = get();
    if (!activePageId || selectedIds.length === 0) return;
    const sel = new Set(selectedIds);
    const before = elements.filter((el) => sel.has(el.id) && !el.locked);
    if (before.length === 0) return;
    const now = Date.now();
    const after: CanvasElement[] = before.map((el) => {
      const nextStyle = patch.style ? { ...el.style, ...patch.style } : el.style;
      if (el.type === 'shape') {
        return {
          ...el,
          label: patch.label !== undefined ? patch.label : el.label,
          style: nextStyle,
          updatedAt: now,
        };
      }
      if (el.type === 'connector') {
        return {
          ...el,
          label: patch.label !== undefined ? patch.label : el.label,
          routing: patch.routing ?? el.routing,
          style: nextStyle,
          updatedAt: now,
        };
      }
      if (el.type === 'frame') {
        return {
          ...el,
          title: patch.title !== undefined ? patch.title : el.title,
          style: nextStyle,
          updatedAt: now,
        };
      }
      return { ...el, style: nextStyle, updatedAt: now };
    });
    executeSceneCommand(
      createReplaceElementsCommand(createId(), activePageId, before, after, 'Update style'),
      get,
      set,
    );
  },

  groupSelected: () => {
    const { file, activePageId, elements, selectedIds } = get();
    if (!file || !activePageId || selectedIds.length < 2) return;
    const selSet = new Set(selectedIds);
    const members = elements.filter((e) => selSet.has(e.id) && !e.locked && e.type !== 'connector');
    if (members.length < 2) return;

    const boxes = members.map(getElementBBox);
    const minX = Math.min(...boxes.map((b) => b[0]));
    const minY = Math.min(...boxes.map((b) => b[1]));
    const maxX = Math.max(...boxes.map((b) => b[2]));
    const maxY = Math.max(...boxes.map((b) => b[3]));
    const maxZ = elements.reduce((acc, el) => Math.max(acc, el.zIndex), 0);
    const now = Date.now();
    const groupId = createId();

    const groupEl: GroupElement = {
      id: groupId,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: file.id,
      pageId: activePageId,
      parentId: null,
      type: 'group',
      childIds: members.map((m) => m.id),
      zIndex: maxZ + 1,
      locked: false,
      visible: true,
      transform: {
        x: minX,
        y: minY,
        width: Math.max(10, maxX - minX),
        height: Math.max(10, maxY - minY),
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
      style: { strokeColor: '#60a5fa', fillColor: 'transparent', strokeWidth: 1, opacity: 1 },
      createdAt: now,
      updatedAt: now,
    };

    const updatedMembers = members.map((m) => ({ ...m, parentId: groupId, updatedAt: now }));
    executeSceneCommand(
      createReplaceElementsCommand(
        createId(),
        activePageId,
        members,
        [...updatedMembers, groupEl],
        'Group elements',
      ),
      get,
      set,
    );
    set({ selectedIds: [groupId], toastMessage: `Grouped ${members.length} elements` });
  },

  ungroupSelected: () => {
    const { activePageId, elements, selectedIds } = get();
    if (!activePageId || selectedIds.length === 0) return;
    const selSet = new Set(selectedIds);
    const groups = elements.filter(
      (e): e is GroupElement => selSet.has(e.id) && e.type === 'group',
    );
    if (groups.length === 0) return;

    const groupIds = new Set(groups.map((g) => g.id));
    const children = elements.filter((e) => e.parentId && groupIds.has(e.parentId));
    const now = Date.now();
    const released = children.map((c) => ({ ...c, parentId: null, updatedAt: now }));

    executeSceneCommand(
      createReplaceElementsCommand(
        createId(),
        activePageId,
        [...groups, ...children],
        released,
        'Ungroup elements',
      ),
      get,
      set,
    );
    set({ selectedIds: released.map((r) => r.id), toastMessage: 'Ungrouped selection' });
  },

  reorderSelectedZ: (dir) => {
    const { activePageId, elements, selectedIds } = get();
    if (!activePageId || selectedIds.length === 0) return;
    const sel = new Set(selectedIds);
    const before = elements.filter((e) => sel.has(e.id));
    if (before.length === 0) return;
    const extreme =
      dir === 'front'
        ? elements.reduce((acc, el) => Math.max(acc, el.zIndex), 0) + 1
        : elements.reduce((acc, el) => Math.min(acc, el.zIndex), 0) - 1;
    const after = before.map((el, i) => ({
      ...el,
      zIndex: dir === 'front' ? extreme + i : extreme - i,
      updatedAt: Date.now(),
    }));
    executeSceneCommand(
      createReplaceElementsCommand(createId(), activePageId, before, after, `Bring to ${dir}`),
      get,
      set,
    );
  },

  alignSelected: (mode) => {
    const { activePageId, elements, selectedIds } = get();
    if (!activePageId || selectedIds.length < 2) return;
    const sel = new Set(selectedIds);
    const targets = elements.filter((e) => sel.has(e.id));
    const deltas = computeAlignedDeltas(targets, mode);
    if (deltas.size === 0) return;
    const before = targets.filter((t) => deltas.has(t.id));
    const now = Date.now();
    const after = before.map((el) => {
      const d = deltas.get(el.id)!;
      if (el.type === 'stroke') {
        const pts = translateStrokePoints(el.points, d.dx, d.dy);
        const bbox = computePointsBBox(pts, el.strokeOptions.size / 2);
        return { ...el, points: pts, bbox, transform: { ...el.transform, x: bbox[0], y: bbox[1] }, updatedAt: now };
      }
      return { ...el, transform: { ...el.transform, x: el.transform.x + d.dx, y: el.transform.y + d.dy }, updatedAt: now };
    });
    executeSceneCommand(
      createReplaceElementsCommand(createId(), activePageId, before, after, `Align ${mode}`),
      get,
      set,
    );
  },

  distributeSelected: (axis) => {
    const { activePageId, elements, selectedIds } = get();
    if (!activePageId || selectedIds.length < 3) return;
    const sel = new Set(selectedIds);
    const targets = elements.filter((e) => sel.has(e.id));
    const deltas = computeDistributedDeltas(targets, axis);
    if (deltas.size === 0) return;
    const before = targets.filter((t) => deltas.has(t.id));
    const now = Date.now();
    const after = before.map((el) => {
      const d = deltas.get(el.id)!;
      return { ...el, transform: { ...el.transform, x: el.transform.x + d.dx, y: el.transform.y + d.dy }, updatedAt: now };
    });
    executeSceneCommand(
      createReplaceElementsCommand(createId(), activePageId, before, after, `Distribute ${axis}`),
      get,
      set,
    );
  },

  previewElkLayout: async (direction) => {
    const { activePageId, elements } = get();
    if (!activePageId) return;
    const pageEls = elements.filter((e) => e.pageId === activePageId);
    const res = await computeDeterministicElkLayout(pageEls, direction);
    if (!res || res.positions.size === 0) {
      set({ toastMessage: 'No unlocked diagram shapes to auto-layout.' });
      return;
    }
    const positions: Record<string, Point2D> = {};
    res.positions.forEach((pt, id) => {
      positions[id] = pt;
    });
    set({
      elkPreview: { direction, positions },
      toastMessage: `Previewing ELK ${direction} layout — click Apply or Cancel`,
    });
  },

  applyElkLayoutPreview: () => {
    const { activePageId, elements, elkPreview } = get();
    if (!activePageId || !elkPreview) return;
    const before = elements.filter((e) => e.pageId === activePageId && elkPreview.positions[e.id]);
    if (before.length === 0) {
      set({ elkPreview: null });
      return;
    }
    const now = Date.now();
    const after = before.map((el) => {
      const pos = elkPreview.positions[el.id]!;
      return {
        ...el,
        transform: { ...el.transform, x: pos.x, y: pos.y },
        updatedAt: now,
      };
    });
    executeSceneCommand(
      createReplaceElementsCommand(
        createId(),
        activePageId,
        before,
        after,
        `ELK Auto-Layout (${elkPreview.direction})`,
      ),
      get,
      set,
    );
    set({ elkPreview: null, toastMessage: 'Applied deterministic ELK layout (Ctrl+Z to undo)' });
  },

  cancelElkLayoutPreview: () => set({ elkPreview: null }),

  jumpToElement: (elementId) => {
    const { elements, camera } = get();
    const el = elements.find((e) => e.id === elementId);
    if (!el) return;
    const box = getElementBBox(el);
    const cx = (box[0] + box[2]) / 2;
    const cy = (box[1] + box[3]) / 2;
    const sw = typeof window !== 'undefined' ? window.innerWidth : 1200;
    const sh = typeof window !== 'undefined' ? window.innerHeight - 96 : 700;
    set({
      selectedIds: [el.id],
      activeTool: 'select',
      camera: {
        ...camera,
        x: sw / 2 - cx * camera.zoom,
        y: sh / 2 - cy * camera.zoom,
      },
    });
  },

  selectByLasso: (polygon) => {
    const { activePageId, elements } = get();
    if (!activePageId || polygon.length < 3) return;
    const pageEls = elements.filter((el) => el.pageId === activePageId && el.visible);
    const elementsById = new Map(pageEls.map((el) => [el.id, el]));
    const hitIds = pageEls
      .filter((el) => isElementInsideLasso(el, polygon, elementsById))
      .map((el) => el.id);
    set({ selectedIds: hitIds, activeTool: hitIds.length > 0 ? 'select' : 'lasso' });
  },

  selectByMarquee: (box) => {
    const { activePageId, elements, activeTool } = get();
    if (!activePageId) return;
    const pageEls = elements.filter((el) => el.pageId === activePageId && el.visible);
    const elementsById = new Map(pageEls.map((el) => [el.id, el]));
    const hitIds = pageEls
      .filter((el) => {
        if (el.type === 'connector') {
          return doesConnectorIntersectBox(el, box, elementsById);
        }
        const b = getElementBBox(el);
        return b[0] <= box[2] && b[2] >= box[0] && b[1] <= box[3] && b[3] >= box[1];
      })
      .map((el) => el.id);
    set({
      selectedIds: hitIds,
      activeTool: activeTool === 'lasso' && hitIds.length > 0 ? 'select' : activeTool,
    });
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
        if (eraserMode === 'partial') after.push(...result.replacements);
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
    const expanded = expandSelectionWithGroups(selectedIds, elements);
    const before = elements.filter((el) => expanded.has(el.id) && !el.locked);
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
      if (el.type === 'connector') {
        return {
          ...el,
          startBinding: el.startBinding.elementId
            ? el.startBinding
            : {
                ...el.startBinding,
                fallbackPoint: {
                  x: el.startBinding.fallbackPoint.x + dx,
                  y: el.startBinding.fallbackPoint.y + dy,
                },
              },
          endBinding: el.endBinding.elementId
            ? el.endBinding
            : {
                ...el.endBinding,
                fallbackPoint: {
                  x: el.endBinding.fallbackPoint.x + dx,
                  y: el.endBinding.fallbackPoint.y + dy,
                },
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

    executeSceneCommand(
      createReplaceElementsCommand(createId(), activePageId, before, after, 'Move selection'),
      get,
      set,
    );
  },

  transformSelected: (scaleX, scaleY, rotationDeg, dx = 0, dy = 0) => {
    const { activePageId, elements, selectedIds } = get();
    if (!activePageId || selectedIds.length === 0) return;
    const expanded = expandSelectionWithGroups(selectedIds, elements);
    const before = elements.filter((el) => expanded.has(el.id) && !el.locked);
    if (before.length === 0) return;

    const rad = (rotationDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const elementsById = new Map(elements.map((e) => [e.id, e]));
    const now = Date.now();
    const after: CanvasElement[] = before.map((el) => {
      if (el.type === 'connector') {
        const { start, end } = resolveConnectorEndpoints(el, elementsById);
        const cx = (start.x + end.x) / 2;
        const cy = (start.y + end.y) / 2;
        const xform = (pt: Point2D): Point2D => {
          const rx = (pt.x - cx) * scaleX;
          const ry = (pt.y - cy) * scaleY;
          return {
            x: cx + rx * cos - ry * sin + dx,
            y: cy + rx * sin + ry * cos + dy,
          };
        };
        const nextStart = xform(start);
        const nextEnd = xform(end);
        const nextWaypoints = el.waypoints.map(xform);
        const allPts = [nextStart, ...nextWaypoints, nextEnd];
        const minX = Math.min(...allPts.map((p) => p.x));
        const minY = Math.min(...allPts.map((p) => p.y));
        const maxX = Math.max(...allPts.map((p) => p.x));
        const maxY = Math.max(...allPts.map((p) => p.y));
        return {
          ...el,
          startBinding: { elementId: null, portId: null, fallbackPoint: nextStart },
          endBinding: { elementId: null, portId: null, fallbackPoint: nextEnd },
          waypoints: nextWaypoints,
          routing: nextWaypoints.length > 0 ? el.routing : 'straight',
          transform: {
            ...el.transform,
            x: minX,
            y: minY,
            width: Math.max(1, maxX - minX),
            height: Math.max(1, maxY - minY),
          },
          updatedAt: now,
        };
      }
      if (el.type === 'stroke') {
        const pivot = { x: (el.bbox[0] + el.bbox[2]) / 2, y: (el.bbox[1] + el.bbox[3]) / 2 };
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
          width: Math.max(24, el.transform.width * scaleX),
          height: Math.max(24, el.transform.height * scaleY),
          rotation: el.transform.rotation + rotationDeg,
        },
        updatedAt: now,
      };
    });

    executeSceneCommand(
      createReplaceElementsCommand(createId(), activePageId, before, after, 'Transform selection'),
      get,
      set,
    );
  },

  recolorSelected: (color) => {
    const { activePageId, elements, selectedIds } = get();
    if (!activePageId || selectedIds.length === 0) return;
    const sel = new Set(selectedIds);
    const before = elements.filter((el) => sel.has(el.id) && !el.locked);
    if (before.length === 0) return;
    const now = Date.now();
    const after = before.map((el) => {
      if (el.type === 'shape' && el.shapeKind === 'sticky') {
        const borderByFill: Record<string, string> = {
          '#fef08a': '#eab308',
          '#bbf7d0': '#22c55e',
          '#bae6fd': '#0284c7',
          '#fbcfe8': '#ec4899',
          '#e9d5ff': '#a855f7',
          '#fed7aa': '#f97316',
        };
        return {
          ...el,
          style: {
            ...el.style,
            fillColor: color,
            strokeColor: borderByFill[color.toLowerCase()] ?? color,
          },
          updatedAt: now,
        };
      }
      return {
        ...el,
        style: { ...el.style, strokeColor: color },
        updatedAt: now,
      };
    });
    executeSceneCommand(
      createReplaceElementsCommand(createId(), activePageId, before, after, 'Recolor selection'),
      get,
      set,
    );
  },

  copySelected: () => {
    const { elements, selectedIds } = get();
    if (selectedIds.length === 0) return;
    const setIds = new Set(selectedIds);
    const copied = elements.filter((e) => setIds.has(e.id));
    set({
      clipboard: copied,
      toastMessage: `Copied ${copied.length} item${copied.length === 1 ? '' : 's'}`,
    });
  },

  pasteClipboard: () => {
    const { activePageId, elements, clipboard } = get();
    if (!activePageId || clipboard.length === 0) return;
    const maxZ = elements.reduce((acc, el) => Math.max(acc, el.zIndex), 0);
    const clones = cloneElementsWithOffset(clipboard, activePageId, maxZ, 28);
    executeSceneCommand(
      createAddElementsCommand(createId(), activePageId, clones, 'Paste selection'),
      get,
      set,
    );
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
    executeSceneCommand(
      createAddElementsCommand(createId(), activePageId, clones, 'Duplicate selection'),
      get,
      set,
    );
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
    executeSceneCommand(
      createReplaceElementsCommand(
        createId(),
        activePageId,
        before,
        after,
        shouldLock ? 'Lock selection' : 'Unlock selection',
      ),
      get,
      set,
    );
  },

  deleteSelected: () => {
    const { activePageId, elements, selectedIds } = get();
    if (!activePageId || selectedIds.length === 0) return;
    const expanded = expandSelectionWithGroups(selectedIds, elements);
    const removable = elements.filter((el) => expanded.has(el.id) && !el.locked);
    if (removable.length === 0) return;
    executeSceneCommand(
      createRemoveElementsCommand(createId(), activePageId, removable, 'Delete selection'),
      get,
      set,
    );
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
      elkPreview: null,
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
      elkPreview: null,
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
