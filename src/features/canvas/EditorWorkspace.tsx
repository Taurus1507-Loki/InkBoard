import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Box,
  BoxSelect,
  Check,
  Code2,
  Columns2,
  Copy,
  Download,
  Eraser,
  FileUp,
  Grid,
  Hand,
  HelpCircle,
  Highlighter,
  History,
  Home,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Keyboard,
  List,
  ListChecks,
  ListOrdered,
  Lock,
  Maximize2,
  Minus,
  Moon,
  MousePointer2,
  PanelLeft,
  PanelRight,
  PenTool,
  Plus,
  Presentation,
  Radio,
  Redo2,
  RemoveFormatting,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Star,
  Strikethrough,
  Sun,
  Trash2,
  Underline,
  Undo2,
  Unlock,
  Video,
  X,
} from 'lucide-react';
import {
  INK_PRESETS,
  computeContinuousPageLayout,
  computeFitViewport,
  countWords,
  findSheetAtWorldPoint,
  getDefaultPaletteSwatches,
  getElementBBox,
  getStrokeSvgPath,
  isCanvasLight,
  resolveAdaptiveColor,
  worldToSheetLocal,
  screenToWorld,
  unionBoxes,
  zoomToPoint,
  type TextTransformMode,
} from '@/core/geometry';
import type { InkToolPreset, RevisionRecord, StrokePoint, TextElement } from '@/core/model';
import {
  createFileRevision,
  listFileRevisions,
  restoreFileRevisionAsNew,
} from '@/storage/local/revisionRepository';
import { useThemeStore } from '@/app/themeStore';
import { DEFAULT_SCRATCHPAD_FILE_ID } from '@/storage/local/fileRepository';
import { getAssetBlob } from '@/storage/local/assetRepository';
import {
  exportElementsToSvg,
  exportNotebookToPdfBytes,
  exportPageToPngBlob,
  triggerBrowserDownload,
} from '@/export/exportService';
import { renderPdfPageToDataUrl } from '@/features/notebooks/pdfService';
import { PageSidebar } from '@/features/notebooks/PageSidebar';
import { CodeDiagramModal } from '@/features/diagrams/CodeDiagramModal';
import { DocumentWorkspace } from '@/features/documents/DocumentWorkspace';

const Stage3DWorkspace = lazy(() => import('@/features/stage3d/Stage3DWorkspace'));
import { DiagramToolbarRail } from './DiagramToolbarRail';
import { RightInspector } from './RightInspector';
import { Minimap } from './Minimap';
import { InkCanvas } from './InkCanvas';
import { useCanvasStore } from './canvasStore';

const PREVIEW_POINTS: StrokePoint[] = [
  [8, 16, 0.3],
  [28, 10, 0.6],
  [54, 20, 0.85],
  [84, 12, 0.55],
  [110, 17, 0.25],
];

const THICKNESS_DOTS = [
  { label: 'Fine', size: 2.5 },
  { label: 'Medium', size: 5 },
  { label: 'Bold', size: 10 },
];

const DEFAULT_HAND_FONT = "'Excalifont', 'Segoe Print', cursive";

const TEXT_STYLE_PRESETS = [
  { id: 'normal', label: 'Normal', fontSize: 20, fontWeight: 500, italic: false, fontFamily: DEFAULT_HAND_FONT, backgroundColor: 'transparent' },
  { id: 'title', label: 'Title', fontSize: 38, fontWeight: 700, italic: false, fontFamily: DEFAULT_HAND_FONT, backgroundColor: 'transparent' },
  { id: 'subtitle', label: 'Subtitle', fontSize: 24, fontWeight: 500, italic: true, fontFamily: DEFAULT_HAND_FONT, backgroundColor: 'transparent' },
  { id: 'h1', label: 'Heading 1', fontSize: 30, fontWeight: 700, italic: false, fontFamily: DEFAULT_HAND_FONT, backgroundColor: 'transparent' },
  { id: 'h2', label: 'Heading 2', fontSize: 24, fontWeight: 700, italic: false, fontFamily: DEFAULT_HAND_FONT, backgroundColor: 'transparent' },
  { id: 'h3', label: 'Heading 3', fontSize: 20, fontWeight: 700, italic: false, fontFamily: DEFAULT_HAND_FONT, backgroundColor: 'transparent' },
  { id: 'callout', label: 'Callout Note', fontSize: 18, fontWeight: 500, italic: false, fontFamily: DEFAULT_HAND_FONT, backgroundColor: 'rgba(59, 130, 246, 0.22)' },
  { id: 'highlight', label: 'Highlight Box', fontSize: 18, fontWeight: 700, italic: false, fontFamily: DEFAULT_HAND_FONT, backgroundColor: 'rgba(250, 204, 21, 0.28)' },
  { id: 'code', label: 'Code Block', fontSize: 15, fontWeight: 500, italic: false, fontFamily: '"JetBrains Mono", Consolas, monospace', backgroundColor: 'rgba(59, 130, 246, 0.16)' },
  { id: 'quote', label: 'Quote', fontSize: 18, fontWeight: 500, italic: true, fontFamily: 'Georgia, Cambria, serif', backgroundColor: 'rgba(250, 204, 21, 0.14)' },
] as const;

const TEXT_FONT_OPTIONS = [
  { label: 'Sketch (Excalifont)', value: DEFAULT_HAND_FONT },
  { label: 'Virgil (Classic)', value: "'Virgil', 'Segoe Print', cursive" },
  { label: 'Ink Free', value: "'Ink Free', 'Segoe Print', cursive" },
  { label: 'Segoe Print', value: "'Segoe Print', cursive" },
  { label: 'Segoe Script', value: "'Segoe Script', 'Gabriola', cursive" },
  { label: 'Bradley Hand', value: "'Bradley Hand ITC', 'Bradley Hand', cursive" },
  { label: 'Gabriola', value: "'Gabriola', 'Lucida Calligraphy', cursive" },
  { label: 'Sans (Inter)', value: 'Inter, system-ui, sans-serif' },
  { label: 'Calibri', value: '"Segoe UI", Calibri, sans-serif' },
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Trebuchet', value: '"Trebuchet MS", sans-serif' },
  { label: 'Georgia (Serif)', value: 'Georgia, Cambria, serif' },
  { label: 'Times New Roman', value: '"Times New Roman", Times, serif' },
  { label: 'Garamond', value: 'Garamond, "Palatino Linotype", serif' },
  { label: 'Mono (Code)', value: '"JetBrains Mono", Consolas, monospace' },
];

const TEXT_SIZE_OPTIONS = [10, 12, 14, 16, 18, 22, 28, 36, 48, 64];

const TEXT_LINE_SPACING_OPTIONS = [
  { label: '1.0×', value: 1.0 },
  { label: '1.15×', value: 1.15 },
  { label: '1.4×', value: 1.4 },
  { label: '1.75×', value: 1.75 },
  { label: '2.0×', value: 2.0 },
];

const TEXT_LETTER_SPACING_OPTIONS = [
  { label: 'AV 0', value: 0 },
  { label: 'AV +1', value: 1 },
  { label: 'AV +2', value: 2 },
  { label: 'AV +4', value: 4 },
];

function getTextHighlightOptions(lightCanvas: boolean) {
  return [
    { label: 'No highlight', value: 'transparent' },
    {
      label: lightCanvas ? 'Black highlight' : 'White highlight',
      value: lightCanvas ? 'rgba(15, 23, 42, 0.16)' : 'rgba(248, 250, 252, 0.22)',
    },
    { label: 'Red highlight', value: 'rgba(239, 68, 68, 0.28)' },
    { label: 'Green highlight', value: 'rgba(132, 204, 22, 0.26)' },
    { label: 'Yellow highlight', value: 'rgba(250, 204, 21, 0.28)' },
    { label: 'Blue highlight', value: 'rgba(59, 130, 246, 0.26)' },
    { label: 'Pink highlight', value: 'rgba(236, 72, 153, 0.28)' },
  ];
}

function hexToHighlightRgba(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 'rgba(59, 130, 246, 0.28)';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return 'rgba(59, 130, 246, 0.28)';
  return `rgba(${r}, ${g}, ${b}, 0.3)`;
}

const STICKY_NOTE_SWATCHES = [
  { name: 'Yellow', color: '#fef08a' },
  { name: 'Mint', color: '#bbf7d0' },
  { name: 'Sky', color: '#bae6fd' },
  { name: 'Pink', color: '#fbcfe8' },
  { name: 'Lavender', color: '#e9d5ff' },
  { name: 'Peach', color: '#fed7aa' },
];

export function EditorWorkspace() {
  const { fileId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const resolvedFileId = fileId || DEFAULT_SCRATCHPAD_FILE_ID;
  const requestedViewParam = searchParams.get('view');

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);

  const { theme, toggleTheme } = useThemeStore();
  const [showStylePopover, setShowStylePopover] = useState(false);
  const [textPopover, setTextPopover] = useState<'color' | 'highlight' | null>(null);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [revisions, setRevisions] = useState<RevisionRecord[]>([]);
  const [snapshotName, setSnapshotName] = useState('');
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportFormat, setExportFormat] = useState<'png' | 'svg' | 'pdf'>('pdf');
  const [exportScope, setExportScope] = useState<'page' | 'all' | 'selection'>('all');
  const [exportBg, setExportBg] = useState<'solid' | 'transparent'>('solid');
  const [exportBusy, setExportBusy] = useState(false);
  const [recording, setRecording] = useState(false);

  const loading = useCanvasStore((s) => s.loading);
  const file = useCanvasStore((s) => s.file);
  const pages = useCanvasStore((s) => s.pages);
  const elements = useCanvasStore((s) => s.elements);
  const activePageId = useCanvasStore((s) => s.activePageId);
  const selectedIds = useCanvasStore((s) => s.selectedIds);
  const activeTool = useCanvasStore((s) => s.activeTool);
  const inkPreset = useCanvasStore((s) => s.inkPreset);
  const inkColor = useCanvasStore((s) => s.inkColor);
  const inkSize = useCanvasStore((s) => s.inkSize);
  const inkOpacity = useCanvasStore((s) => s.inkOpacity);
  const inkSmoothing = useCanvasStore((s) => s.inkSmoothing);
  const simulatePressure = useCanvasStore((s) => s.simulatePressure);
  const straightLineLock = useCanvasStore((s) => s.straightLineLock);
  const recentColors = useCanvasStore((s) => s.recentColors);
  const favoriteColors = useCanvasStore((s) => s.favoriteColors);
  const eraserMode = useCanvasStore((s) => s.eraserMode);
  const eraserRadius = useCanvasStore((s) => s.eraserRadius);
  const fingerDrawingEnabled = useCanvasStore((s) => s.fingerDrawingEnabled);
  const showGrid = useCanvasStore((s) => s.showGrid);
  const leftSidebarOpen = useCanvasStore((s) => s.leftSidebarOpen);
  const rightInspectorOpen = useCanvasStore((s) => s.rightInspectorOpen);
  const viewMode = useCanvasStore((s) => s.viewMode);
  const splitRatio = useCanvasStore((s) => s.splitRatio);
  const codeModalOpen = useCanvasStore((s) => s.codeModalOpen);
  const editingCodeDiagramId = useCanvasStore((s) => s.editingCodeDiagramId);
  const editingTextId = useCanvasStore((s) => s.editingTextId);
  const textFontFamily = useCanvasStore((s) => s.textFontFamily);
  const textFontSize = useCanvasStore((s) => s.textFontSize);
  const textFontWeight = useCanvasStore((s) => s.textFontWeight);
  const textItalic = useCanvasStore((s) => s.textItalic);
  const textUnderline = useCanvasStore((s) => s.textUnderline);
  const textStrikethrough = useCanvasStore((s) => s.textStrikethrough);
  const textLineHeight = useCanvasStore((s) => s.textLineHeight);
  const textLetterSpacing = useCanvasStore((s) => s.textLetterSpacing);
  const textAlign = useCanvasStore((s) => s.textAlign);
  const textHighlightColor = useCanvasStore((s) => s.textHighlightColor);
  const showMinimap = useCanvasStore((s) => s.showMinimap);
  const presentationMode = useCanvasStore((s) => s.presentationMode);
  const spotlightEnabled = useCanvasStore((s) => s.spotlightEnabled);
  const camera = useCanvasStore((s) => s.camera);
  const canUndo = useCanvasStore((s) => s.canUndo);
  const canRedo = useCanvasStore((s) => s.canRedo);
  const saveStatus = useCanvasStore((s) => s.saveStatus);
  const saveError = useCanvasStore((s) => s.saveError);
  const storagePersisted = useCanvasStore((s) => s.storagePersisted);
  const toastMessage = useCanvasStore((s) => s.toastMessage);

  const loadFile = useCanvasStore((s) => s.loadFile);
  const flushSave = useCanvasStore((s) => s.flushSave);
  const setFileTitle = useCanvasStore((s) => s.setFileTitle);
  const setActiveTool = useCanvasStore((s) => s.setActiveTool);
  const setInkPreset = useCanvasStore((s) => s.setInkPreset);
  const setInkColor = useCanvasStore((s) => s.setInkColor);
  const syncAdaptiveInkColor = useCanvasStore((s) => s.syncAdaptiveInkColor);
  const toggleFavoriteColor = useCanvasStore((s) => s.toggleFavoriteColor);
  const setInkSize = useCanvasStore((s) => s.setInkSize);
  const setInkOpacity = useCanvasStore((s) => s.setInkOpacity);
  const setInkSmoothing = useCanvasStore((s) => s.setInkSmoothing);
  const setSimulatePressure = useCanvasStore((s) => s.setSimulatePressure);
  const setStraightLineLock = useCanvasStore((s) => s.setStraightLineLock);
  const setEraserMode = useCanvasStore((s) => s.setEraserMode);
  const setEraserRadius = useCanvasStore((s) => s.setEraserRadius);
  const setFingerDrawingEnabled = useCanvasStore((s) => s.setFingerDrawingEnabled);
  const setShowGrid = useCanvasStore((s) => s.setShowGrid);
  const setLeftSidebarOpen = useCanvasStore((s) => s.setLeftSidebarOpen);
  const setRightInspectorOpen = useCanvasStore((s) => s.setRightInspectorOpen);
  const setViewMode = useCanvasStore((s) => s.setViewMode);
  const setSplitRatio = useCanvasStore((s) => s.setSplitRatio);
  const openCodeDiagramModal = useCanvasStore((s) => s.openCodeDiagramModal);
  const closeCodeDiagramModal = useCanvasStore((s) => s.closeCodeDiagramModal);
  const upsertCodeDiagram = useCanvasStore((s) => s.upsertCodeDiagram);
  const convertMermaidToFreeform = useCanvasStore((s) => s.convertMermaidToFreeform);
  const jumpToElement = useCanvasStore((s) => s.jumpToElement);
  const setPresentationMode = useCanvasStore((s) => s.setPresentationMode);
  const setSpotlightEnabled = useCanvasStore((s) => s.setSpotlightEnabled);
  const setCamera = useCanvasStore((s) => s.setCamera);
  const fitFixedPage = useCanvasStore((s) => s.fitFixedPage);
  const setActivePage = useCanvasStore((s) => s.setActivePage);
  const addTextAt = useCanvasStore((s) => s.addTextAt);
  const updateTextFormatting = useCanvasStore((s) => s.updateTextFormatting);
  const transformTextContent = useCanvasStore((s) => s.transformTextContent);
  const addImageFile = useCanvasStore((s) => s.addImageFile);
  const importPdfFile = useCanvasStore((s) => s.importPdfFile);
  const undo = useCanvasStore((s) => s.undo);
  const redo = useCanvasStore((s) => s.redo);
  const recolorSelected = useCanvasStore((s) => s.recolorSelected);
  const transformSelected = useCanvasStore((s) => s.transformSelected);
  const copySelected = useCanvasStore((s) => s.copySelected);
  const pasteClipboard = useCanvasStore((s) => s.pasteClipboard);
  const duplicateSelected = useCanvasStore((s) => s.duplicateSelected);
  const toggleLockSelected = useCanvasStore((s) => s.toggleLockSelected);
  const deleteSelected = useCanvasStore((s) => s.deleteSelected);
  const showToast = useCanvasStore((s) => s.showToast);

  useEffect(() => {
    void loadFile(resolvedFileId).then(() => {
      if (
        requestedViewParam === 'stage3d' ||
        requestedViewParam === 'canvas' ||
        requestedViewParam === 'split' ||
        requestedViewParam === 'document'
      ) {
        setViewMode(requestedViewParam);
      }
    });

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') void flushSave();
    };
    const onPageHide = () => {
      void flushSave();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      void flushSave();
    };
  }, [resolvedFileId, loadFile, flushSave, requestedViewParam, setViewMode]);

  const zoomCanvasAtCenter = useCallback(
    (nextZoom: number) => {
      const cur = useCanvasStore.getState().camera;
      const surface = document.querySelector('[data-testid="ink-canvas-surface"]');
      const rect = surface?.getBoundingClientRect();
      const center = rect
        ? { x: rect.width / 2, y: rect.height / 2 }
        : { x: window.innerWidth / 2, y: (window.innerHeight - 96) / 2 };
      setCamera(zoomToPoint(cur, center, nextZoom));
    },
    [setCamera],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;

      // Intercept browser zoom shortcuts so ONLY the canvas/page zooms, never the app UI chrome
      if (mod && viewMode !== 'document') {
        if (e.key === '+' || e.key === '=' || e.code === 'Equal' || e.code === 'NumpadAdd') {
          e.preventDefault();
          const cur = useCanvasStore.getState().camera;
          zoomCanvasAtCenter(cur.zoom * 1.15);
          return;
        }
        if (e.key === '-' || e.key === '_' || e.code === 'Minus' || e.code === 'NumpadSubtract') {
          e.preventDefault();
          const cur = useCanvasStore.getState().camera;
          zoomCanvasAtCenter(cur.zoom / 1.15);
          return;
        }
        if (e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0') {
          e.preventDefault();
          zoomCanvasAtCenter(1);
          return;
        }
      }

      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        return;
      }

      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }
      if (
        (mod && e.key.toLowerCase() === 'y') ||
        (mod && e.shiftKey && e.key.toLowerCase() === 'z')
      ) {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        copySelected();
        return;
      }
      if (mod && e.key.toLowerCase() === 'v') {
        // If internal canvas clipboard has copied elements, paste those; otherwise let OS clipboard paste event fire!
        if (useCanvasStore.getState().clipboard.length > 0) {
          e.preventDefault();
          pasteClipboard();
        }
        return;
      }
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicateSelected();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.length > 0) {
          e.preventDefault();
          deleteSelected();
        }
        return;
      }
      if (!mod) {
        switch (e.key.toLowerCase()) {
          case '+':
          case '=':
            if (viewMode !== 'document') {
              e.preventDefault();
              zoomCanvasAtCenter(useCanvasStore.getState().camera.zoom * 1.15);
            }
            break;
          case '-':
            if (viewMode !== 'document') {
              e.preventDefault();
              zoomCanvasAtCenter(useCanvasStore.getState().camera.zoom / 1.15);
            }
            break;
          case 'v':
            setActiveTool('select');
            break;
          case 'b':
            setActiveTool('lasso');
            break;
          case 'l':
            setActiveTool('line');
            break;
          case 'h':
            setActiveTool('hand');
            break;
          case 'p':
          case 'd':
            setActiveTool('pen');
            break;
          case 'm':
            setActiveTool('highlighter');
            break;
          case 'e':
            setActiveTool('eraser');
            break;
          case 't':
            setActiveTool('text');
            break;
          case 'r':
            setActiveTool('rect');
            break;
          case 'o':
            setActiveTool('ellipse');
            break;
          case 'a':
            setActiveTool('connector');
            break;
          case 'f':
            setActiveTool('frame');
            break;
          case '?':
            setShowShortcutsModal((prev) => !prev);
            break;
          case 'escape':
            setShowStylePopover(false);
            setTextPopover(null);
            setShowShortcutsModal(false);
            setShowExportModal(false);
            if (presentationMode) setPresentationMode(false);
            break;
        }
      }
    };
    const onGlobalWheel = (e: WheelEvent) => {
      if ((e.ctrlKey || e.metaKey) && viewMode !== 'document') {
        e.preventDefault();
        const target = e.target as HTMLElement | null;
        if (!target?.closest('[data-testid="ink-canvas-surface"]')) {
          const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
          zoomCanvasAtCenter(useCanvasStore.getState().camera.zoom * factor);
        }
      }
    };
    const onGlobalPaste = (e: ClipboardEvent) => {
      if (viewMode === 'document') return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        return;
      }
      const cd = e.clipboardData;
      if (!cd) return;
      const surface = document.querySelector('[data-testid="ink-canvas-surface"]');
      const rect = surface?.getBoundingClientRect();
      const centerScreen = rect
        ? { x: rect.width / 2, y: rect.height / 2 }
        : { x: window.innerWidth / 2, y: (window.innerHeight - 96) / 2 };
      const storeState = useCanvasStore.getState();
      const worldCenter = screenToWorld(centerScreen, storeState.camera);
      const layout = computeContinuousPageLayout(
        storeState.pages,
        storeState.activePageId,
        undefined,
        storeState.pageLayoutMode,
      );
      let pasteCenter = worldCenter;
      if (layout) {
        const targetSheet =
          findSheetAtWorldPoint(layout, worldCenter) ?? layout.activeSheet;
        if (targetSheet.pageId !== storeState.activePageId) {
          storeState.setActivePage(targetSheet.pageId, { scrollIntoView: false });
        }
        const local = worldToSheetLocal(worldCenter, targetSheet);
        pasteCenter = {
          x: Math.max(24, Math.min(targetSheet.width - 80, local.x)),
          y: Math.max(24, Math.min(targetSheet.height - 60, local.y)),
        };
      }

      // Check for pasted image first
      for (const item of Array.from(cd.items)) {
        if (item.type.startsWith('image/')) {
          const imgFile = item.getAsFile();
          if (imgFile) {
            e.preventDefault();
            void addImageFile(imgFile, {
              x: Math.max(12, pasteCenter.x - 140),
              y: Math.max(12, pasteCenter.y - 100),
            });
            return;
          }
        }
      }

      // Otherwise paste plain text onto the canvas and select it so text formatting controls appear immediately
      const pastedText = cd.getData('text/plain');
      if (pastedText && pastedText.trim().length > 0) {
        e.preventDefault();
        addTextAt(
          Math.max(16, pasteCenter.x - 180),
          Math.max(16, pasteCenter.y - 60),
          pastedText,
          { openEditor: false },
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('wheel', onGlobalWheel, { passive: false });
    window.addEventListener('paste', onGlobalPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('wheel', onGlobalWheel);
      window.removeEventListener('paste', onGlobalPaste);
    };
  }, [
    addImageFile,
    addTextAt,
    copySelected,
    deleteSelected,
    duplicateSelected,
    pasteClipboard,
    presentationMode,
    redo,
    selectedIds.length,
    setActiveTool,
    setPresentationMode,
    undo,
    viewMode,
    zoomCanvasAtCenter,
  ]);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => showToast(null), 2800);
    return () => clearTimeout(t);
  }, [toastMessage, showToast]);

  const activePageIndex = pages.findIndex((p) => p.id === activePageId);
  const activePage = pages[activePageIndex] ?? null;
  const lightCanvas = useMemo(() => isCanvasLight(theme, activePage), [theme, activePage]);
  const paletteSwatches = useMemo(() => getDefaultPaletteSwatches(lightCanvas), [lightCanvas]);

  // Automatically flip active Black <-> White drawing color when switching between dark & white screens
  useEffect(() => {
    syncAdaptiveInkColor(lightCanvas);
  }, [lightCanvas, syncAdaptiveInkColor]);

  const pageElements = useMemo(
    () => elements.filter((el) => el.pageId === activePageId),
    [elements, activePageId],
  );

  const selectedElements = useMemo(() => {
    const set = new Set(selectedIds);
    return pageElements.filter((el) => set.has(el.id));
  }, [pageElements, selectedIds]);

  const isSelectedLocked = selectedElements.some((el) => el.locked);

  const activeTextTarget = useMemo<TextElement | null>(() => {
    if (editingTextId) {
      const found = pageElements.find(
        (el): el is TextElement => el.id === editingTextId && el.type === 'text',
      );
      if (found) return found;
    }
    const selText = selectedElements.find((el): el is TextElement => el.type === 'text');
    return selText ?? null;
  }, [editingTextId, pageElements, selectedElements]);

  const showTextBar =
    !presentationMode &&
    viewMode !== 'document' &&
    (activeTool === 'text' || Boolean(activeTextTarget));

  const currentTextFont = activeTextTarget?.fontFamily ?? textFontFamily;
  const currentTextSize = activeTextTarget?.fontSize ?? textFontSize;
  const currentTextBold = (activeTextTarget?.fontWeight ?? textFontWeight) >= 600;
  const currentTextItalic = activeTextTarget?.italic ?? textItalic;
  const currentTextUnderline = activeTextTarget?.underline ?? textUnderline;
  const currentTextStrikethrough = activeTextTarget?.strikethrough ?? textStrikethrough;
  const currentTextLineHeight = activeTextTarget?.lineHeight ?? textLineHeight;
  const currentTextLetterSpacing = activeTextTarget?.letterSpacing ?? textLetterSpacing;
  const currentTextAlign = activeTextTarget?.align ?? textAlign;
  const currentTextColor = resolveAdaptiveColor(
    activeTextTarget?.style.strokeColor ?? inkColor,
    lightCanvas,
  );
  const currentTextHighlight = activeTextTarget?.style.fillColor ?? textHighlightColor;
  const activeTextWordCount = activeTextTarget ? countWords(activeTextTarget.content) : 0;

  const refocusTextEditorIfEditing = () => {
    if (editingTextId) {
      requestAnimationFrame(() => {
        (document.querySelector('[data-testid="canvas-text-editor"]') as HTMLTextAreaElement | null)?.focus();
      });
    }
  };

  const previewSvgPath = useMemo(() => {
    const cfg = INK_PRESETS[inkPreset];
    return getStrokeSvgPath(PREVIEW_POINTS, {
      size: Math.min(18, inkSize),
      thinning: cfg.thinning,
      smoothing: inkSmoothing,
      streamline: cfg.streamline,
      simulatePressure,
    });
  }, [inkPreset, inkSize, inkSmoothing, simulatePressure]);

  const handleFitContent = () => {
    if (activePage?.kind === 'fixed') {
      fitFixedPage();
      return;
    }
    const boxes = pageElements.map(getElementBBox);
    const merged = unionBoxes(boxes);
    if (!merged) {
      setCamera({ x: 0, y: 0, zoom: 1 });
      return;
    }
    setCamera(computeFitViewport(merged, window.innerWidth, window.innerHeight - 96));
  };

  const handleRunExport = async () => {
    if (!file) return;
    setExportBusy(true);
    try {
      const safeName = (file.title || 'inkboard').replace(/[^a-z0-9-_]+/gi, '_').toLowerCase();
      if (exportFormat === 'pdf') {
        const targetPages =
          exportScope === 'page' && activePage ? [activePage] : pages;
        const pdfBytes = await exportNotebookToPdfBytes(targetPages, elements, getAssetBlob, theme);
        const ab = new ArrayBuffer(pdfBytes.byteLength);
        new Uint8Array(ab).set(pdfBytes);
        triggerBrowserDownload(new Blob([ab], { type: 'application/pdf' }), `${safeName}.pdf`);
      } else {
        const targetEls =
          exportScope === 'selection' && selectedElements.length > 0
            ? selectedElements
            : pageElements;
        const bgColor = activePage?.backgroundColor ?? (theme === 'dark' ? '#1b1c1e' : '#ffffff');
        if (exportFormat === 'svg') {
          const svg = exportElementsToSvg(targetEls, activePage, {
            background: exportBg,
            backgroundColor: bgColor,
            theme,
          });
          triggerBrowserDownload(
            new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
            `${safeName}.svg`,
          );
        } else {
          let pdfUrl: string | null = null;
          if (activePage?.pdfAssetId && typeof activePage.pdfPageIndex === 'number') {
            pdfUrl = await renderPdfPageToDataUrl(activePage.pdfAssetId, activePage.pdfPageIndex, 2);
          }
          const pngBlob = await exportPageToPngBlob(
            targetEls,
            activePage,
            { background: exportBg, backgroundColor: bgColor, scale: 2, theme },
            pdfUrl,
            getAssetBlob,
          );
          triggerBrowserDownload(pngBlob, `${safeName}.png`);
        }
      }
      setShowExportModal(false);
      showToast(`Exported ${exportFormat.toUpperCase()} successfully`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setExportBusy(false);
    }
  };

  const handleToggleScreenRecord = async () => {
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      return;
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getDisplayMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      showToast('Screen recording is not supported by this browser/device.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const chunks: BlobPart[] = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: 'video/webm' });
        triggerBrowserDownload(blob, `inkboard-session-${Date.now()}.webm`);
        setRecording(false);
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
      showToast('Screen recording started (click Stop to download .webm)');
    } catch {
      showToast('Screen recording cancelled or permission denied.');
    }
  };

  const isFavorite = favoriteColors.some((c) => c.toLowerCase() === inkColor.toLowerCase());

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[var(--bg-app)]">
      {/* Hidden file inputs for Image & PDF */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) await addImageFile(f);
        }}
        className="hidden"
      />
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) await importPdfFile(f);
        }}
        className="hidden"
      />

      {/* Top Blue Accent Bar (hidden in Teaching Presentation Mode; smooth horizontal scroll on small phones) */}
      {!presentationMode && (
        <header
          className="no-scrollbar flex h-12 shrink-0 items-center justify-between gap-2 overflow-x-auto border-b px-2.5 sm:px-3"
          style={{
            backgroundColor: 'var(--accent-bar-bg)',
            borderColor: 'var(--accent-bar-border)',
            color: 'var(--accent-bar-text)',
          }}
        >
          {/* Left: Home, Sidebar toggle, Title, Undo/Redo */}
          <div className="flex shrink-0 items-center gap-1">
            <Link
              to="/"
              aria-label="Back to Dashboard"
              title="Back to Dashboard"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-white/90 hover:bg-white/15 hover:text-white"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={() => setLeftSidebarOpen(!leftSidebarOpen)}
              aria-pressed={leftSidebarOpen}
              aria-label="Toggle pages panel"
              title="Pages & Paper Templates"
              className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-white hover:bg-white/15 ${leftSidebarOpen ? 'bg-white/20' : ''}`}
            >
              <PanelLeft className="h-4 w-4" aria-hidden="true" />
            </button>

            <input
              aria-label="Document title"
              value={file?.title ?? 'Loading...'}
              onChange={(e) => setFileTitle(e.target.value)}
              className="w-32 truncate rounded-md bg-white/10 px-2 py-1 text-xs font-semibold text-white placeholder-white/60 hover:bg-white/15 focus:bg-white/20 sm:w-44"
            />

            <div className="mx-0.5 h-5 w-px bg-white/20" aria-hidden="true" />

            <button
              type="button"
              onClick={undo}
              disabled={!canUndo}
              aria-label="Undo"
              title="Undo (Ctrl+Z)"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-white hover:bg-white/15 disabled:opacity-40"
            >
              <Undo2 className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={redo}
              disabled={!canRedo}
              aria-label="Redo"
              title="Redo (Ctrl+Y)"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-white hover:bg-white/15 disabled:opacity-40"
            >
              <Redo2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* View Mode Switcher: placed prominently near the left so Canvas | Split | Doc | 3D Stage is ALWAYS visible on tablets/phones */}
          <div
            role="group"
            aria-label="View mode"
            className="flex shrink-0 items-center rounded-lg bg-black/25 p-0.5 text-[11px] font-medium"
          >
            {(
              [
                { id: 'canvas', label: 'Canvas' },
                { id: 'split', label: 'Split' },
                { id: 'document', label: 'Doc' },
                { id: 'stage3d', label: '3D Stage' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                data-testid={`view-mode-${m.id}`}
                aria-pressed={viewMode === m.id}
                onClick={() => setViewMode(m.id)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 whitespace-nowrap ${
                  viewMode === m.id
                    ? 'bg-white text-[#1d4ed8] shadow-sm'
                    : m.id === 'stage3d'
                      ? 'bg-amber-400/20 text-amber-200 hover:bg-amber-400/30 hover:text-white'
                      : 'text-white/85 hover:bg-white/10'
                }`}
              >
                {m.id === 'stage3d' && <Box className="h-3 w-3 shrink-0" aria-hidden="true" />}
                <span>{m.label}</span>
              </button>
            ))}
          </div>

          {/* Center: Notebook & Ink Tools (Deduplicated from left Diagram Rail; zero overflow) */}
          <div
            role="toolbar"
            aria-label="Primary drawing tools"
            className="flex items-center gap-0.5 rounded-lg bg-black/15 p-1"
          >
            {(
              [
                { id: 'select', label: 'Select (V)', icon: MousePointer2 },
                { id: 'lasso', label: 'Square Selection / Lasso (B)', icon: BoxSelect },
                { id: 'hand', label: 'Pan (H)', icon: Hand },
                { id: 'pen', label: 'Pen · Ballpoint (P/D)', icon: PenTool },
                { id: 'highlighter', label: 'Highlighter (M)', icon: Highlighter },
                { id: 'eraser', label: 'Eraser (E)', icon: Eraser },
                { id: 'laser', label: 'Laser Pointer', icon: Radio },
              ] as const
            ).map((tool) => {
              const Icon = tool.icon;
              const active = activeTool === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  aria-label={tool.label}
                  aria-pressed={active}
                  title={tool.label}
                  onClick={() => setActiveTool(tool.id)}
                  className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-xs font-medium transition-colors ${
                    active
                      ? 'bg-white text-[#1d4ed8] shadow-sm'
                      : 'text-white/90 hover:bg-white/15 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </button>
              );
            })}

            <div className="mx-0.5 h-5 w-px bg-white/20" aria-hidden="true" />

            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              aria-label="Insert image"
              title="Insert image"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-white/90 hover:bg-white/15"
            >
              <ImageIcon className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => pdfInputRef.current?.click()}
              aria-label="Import PDF"
              title="Import PDF to annotate"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-white/90 hover:bg-white/15"
            >
              <FileUp className="h-4 w-4 text-[var(--ink-amber)]" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => openCodeDiagramModal(null)}
              data-testid="open-mermaid-editor-btn"
              aria-label="Diagram as Code (Mermaid)"
              title="Insert or edit Mermaid Diagram-as-Code"
              className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-white/95 hover:bg-white/15"
            >
              <Code2 className="h-4 w-4 text-[var(--ink-lime)]" aria-hidden="true" />
              <span className="hidden lg:inline">Code</span>
            </button>
          </div>

          {/* Right: History, Export, Present, Touch, Grid, Theme */}
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={async () => {
                await flushSave();
                const list = await listFileRevisions(resolvedFileId);
                setRevisions(list);
                setShowHistoryModal(true);
              }}
              aria-label="Version history and snapshots"
              title="Local Version History & Named Snapshots"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-white hover:bg-white/15"
            >
              <History className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setShowExportModal(true)}
              aria-label="Export"
              title="Export PNG, SVG, or Annotated PDF"
              className="inline-flex h-8 items-center gap-1 rounded-md bg-white/15 px-2 text-xs font-medium text-white hover:bg-white/25"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Export</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPresentationMode(true);
                setActiveTool('laser');
              }}
              aria-label="Teaching and presentation mode"
              title="Teaching / Presentation Mode"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-white hover:bg-white/15"
            >
              <Presentation className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setFingerDrawingEnabled(!fingerDrawingEnabled)}
              aria-pressed={fingerDrawingEnabled}
              aria-label="Toggle finger drawing"
              title={
                fingerDrawingEnabled
                  ? 'Finger Drawing ON (best-effort palm rejection pauses touch while stylus is active)'
                  : 'Finger Drawing OFF (touch pans canvas; stylus draws)'
              }
              className={`inline-flex h-8 shrink-0 items-center rounded-md px-2 text-[11px] font-medium ${
                fingerDrawingEnabled ? 'bg-white/20 text-white' : 'bg-black/25 text-white/85'
              }`}
            >
              {fingerDrawingEnabled ? 'Touch: Draw' : 'Touch: Pan'}
            </button>

            <button
              type="button"
              onClick={() => setShowGrid(!showGrid)}
              aria-pressed={showGrid}
              aria-label="Toggle canvas grid"
              title="Toggle background grid"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-md text-white hover:bg-white/15 ${showGrid ? 'bg-white/20' : ''}`}
            >
              <Grid className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setShowShortcutsModal(true)}
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts (?)"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-white hover:bg-white/15"
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setRightInspectorOpen(!rightInspectorOpen)}
              aria-pressed={rightInspectorOpen}
              aria-label="Toggle right inspector"
              title="Properties, Layers, Alignment & ELK Auto-Layout"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-md text-white hover:bg-white/15 ${rightInspectorOpen ? 'bg-white/20' : ''}`}
            >
              <PanelRight className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-white hover:bg-white/15"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </header>
      )}

      {/* Body: Collapsible Page Sidebar (overlay drawer on mobile/portrait tablet) + Document/Split/Canvas/3D Stage */}
      <div className="relative flex flex-1 overflow-hidden">
        {!presentationMode && leftSidebarOpen && viewMode !== 'document' && viewMode !== 'stage3d' && (
          <>
            <div
              aria-hidden="true"
              onClick={() => setLeftSidebarOpen(false)}
              className="fixed inset-0 top-12 z-30 bg-black/45 md:hidden"
            />
            <div className="fixed inset-y-0 left-0 top-12 z-40 flex shadow-2xl md:static md:inset-auto md:z-auto md:shadow-none">
              <PageSidebar />
            </div>
          </>
        )}

        {viewMode === 'stage3d' && (
          <Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center bg-[var(--bg-app)] text-sm text-[var(--text-secondary)]">
                Loading 3D Film Storyboard Stage...
              </div>
            }
          >
            <Stage3DWorkspace
              fileId={resolvedFileId}
              workspaceId={file?.workspaceId}
              onCaptureShotToCanvas={async (shotFile) => {
                await addImageFile(shotFile);
                setViewMode('canvas');
                showToast('Captured 3D shot onto your canvas page — sketch over it with your pen!');
              }}
            />
          </Suspense>
        )}

        {(viewMode === 'document' || viewMode === 'split') && (
          <div
            style={{ width: viewMode === 'split' ? `${splitRatio * 100}%` : '100%' }}
            className="h-full shrink-0 overflow-hidden border-r border-[var(--border-subtle)]"
          >
            <DocumentWorkspace
              fileId={resolvedFileId}
              onOpenDiagramInCanvas={(elId) => {
                if (viewMode === 'document') setViewMode('split');
                jumpToElement(elId);
              }}
              onEditCodeDiagram={(diag) => openCodeDiagramModal(diag.id)}
              onCreateCodeDiagram={() => openCodeDiagramModal(null)}
              onNavigateToFile={(targetFileId) => {
                void flushSave().then(() => navigate(`/editor/${targetFileId}`));
              }}
              onNavigateToPage={(targetPageId) => {
                setActivePage(targetPageId);
                if (viewMode === 'document') setViewMode('split');
              }}
            />
          </div>
        )}

        {viewMode === 'split' && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize document and canvas split"
            title="Drag to resize split"
            onPointerDown={(e) => {
              const startX = e.clientX;
              const startRatio = splitRatio;
              const onMove = (ev: PointerEvent) => {
                const delta = (ev.clientX - startX) / Math.max(400, window.innerWidth);
                setSplitRatio(startRatio + delta);
              };
              const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
              };
              window.addEventListener('pointermove', onMove);
              window.addEventListener('pointerup', onUp);
            }}
            className="flex w-2 shrink-0 cursor-col-resize items-center justify-center bg-[var(--bg-surface)] hover:bg-[var(--accent-primary)]/40"
          >
            <Columns2 className="h-3 w-3 text-[var(--text-muted)]" />
          </div>
        )}

        <div
          className={`relative flex-1 overflow-hidden ${viewMode === 'document' || viewMode === 'stage3d' ? 'hidden' : ''}`}
        >
          {loading ? (
            <div className="flex h-full items-center justify-center text-sm text-[var(--text-secondary)]">
              Loading local workspace...
            </div>
          ) : (
            <InkCanvas />
          )}

          {/* Eraser-Style Floating Left Diagramming Rail */}
          {!presentationMode && <DiagramToolbarRail />}

          {/* Toggleable Canvas Minimap */}
          {!presentationMode && showMinimap && <Minimap />}

          {/* Teaching / Presentation Floating Controls */}
          {presentationMode && (
            <div
              role="region"
              aria-label="Teaching mode controls"
              className="absolute left-1/2 top-3 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-1.5 shadow-[var(--shadow-float)]"
            >
              <button
                type="button"
                onClick={() => setActiveTool('laser')}
                aria-pressed={activeTool === 'laser'}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${activeTool === 'laser' ? 'bg-red-600 text-white' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'}`}
              >
                <Radio className="h-3.5 w-3.5" />
                Laser
              </button>
              <button
                type="button"
                onClick={() => setActiveTool('pen')}
                aria-pressed={activeTool === 'pen'}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${activeTool === 'pen' ? 'bg-[var(--accent-primary)] text-white' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'}`}
              >
                <PenTool className="h-3.5 w-3.5" />
                Annotate
              </button>
              <button
                type="button"
                onClick={() => setSpotlightEnabled(!spotlightEnabled)}
                aria-pressed={spotlightEnabled}
                className={`rounded-full px-2.5 py-1 text-xs font-medium ${spotlightEnabled ? 'bg-amber-500 text-black' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'}`}
              >
                Spotlight
              </button>
              <button
                type="button"
                onClick={() => void handleToggleScreenRecord()}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${recording ? 'bg-red-600 text-white' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'}`}
              >
                <Video className="h-3.5 w-3.5" />
                {recording ? 'Stop Rec' : 'Record'}
              </button>
              <div className="h-4 w-px bg-[var(--border-subtle)]" />
              <button
                type="button"
                onClick={() => setPresentationMode(false)}
                className="rounded-full bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
              >
                Exit Present
              </button>
            </div>
          )}

          {/* Floating Charcoal Ink Sub-Toolbar Pill */}
          {!presentationMode && (activeTool === 'pen' || activeTool === 'highlighter') && (
            <div
              role="region"
              aria-label="Ink tool properties"
              className="pointer-events-auto absolute left-1/2 top-3 z-20 flex max-w-[96vw] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 shadow-[var(--shadow-float)] xl:flex-nowrap xl:rounded-full"
            >
              <div className="flex items-center gap-1" role="group" aria-label="Ink presets">
                {(Object.keys(INK_PRESETS) as InkToolPreset[]).map((presetKey) => {
                  const preset = INK_PRESETS[presetKey];
                  const isSelected = inkPreset === presetKey;
                  return (
                    <button
                      key={presetKey}
                      type="button"
                      onClick={() => setInkPreset(presetKey)}
                      aria-pressed={isSelected}
                      title={preset.label}
                      className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                        isSelected
                          ? 'bg-[var(--accent-primary)] text-white'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="h-5 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

              <div className="flex items-center gap-1" role="group" aria-label="Stroke thickness">
                {THICKNESS_DOTS.map((dot) => {
                  const active = Math.abs(inkSize - dot.size) < 1.2;
                  return (
                    <button
                      key={dot.label}
                      type="button"
                      onClick={() => setInkSize(dot.size)}
                      aria-label={`${dot.label} stroke (${dot.size}px)`}
                      aria-pressed={active}
                      title={`${dot.label} (${dot.size}px)`}
                      className={`flex h-7 w-7 items-center justify-center rounded-full ${
                        active
                          ? 'bg-[var(--bg-surface-hover)] ring-1 ring-[var(--accent-primary)]'
                          : 'hover:bg-[var(--bg-surface-hover)]'
                      }`}
                    >
                      <span
                        className="rounded-full bg-[var(--text-primary)]"
                        style={{
                          width: Math.max(4, Math.min(14, dot.size + 2)),
                          height: Math.max(4, Math.min(14, dot.size + 2)),
                        }}
                      />
                    </button>
                  );
                })}
              </div>

              <div className="h-5 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

              <div className="flex items-center gap-1.5" role="group" aria-label="Ink colors">
                {paletteSwatches.map((swatch) => {
                  const active = inkColor.toLowerCase() === swatch.color.toLowerCase();
                  return (
                    <button
                      key={swatch.ariaName}
                      type="button"
                      onClick={() => setInkColor(swatch.color)}
                      aria-label={swatch.ariaName}
                      aria-pressed={active}
                      title={swatch.name}
                      className={`h-6 w-6 rounded-full border transition-transform ${
                        active
                          ? 'scale-110 border-[var(--text-primary)] ring-2 ring-[var(--accent-primary)]'
                          : 'border-[var(--border-strong)] hover:scale-105'
                      }`}
                      style={{ backgroundColor: swatch.color }}
                    />
                  );
                })}

                <label
                  title="Custom ink color"
                  className="relative flex h-6 w-6 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-[var(--border-strong)]"
                  style={{
                    background:
                      'conic-gradient(from 0deg, #f59e0b, #c6f043, #38bdf8, #a855f7, #fb7185, #f59e0b)',
                  }}
                >
                  <input
                    type="color"
                    aria-label="Custom ink color picker"
                    value={inkColor}
                    onChange={(e) => setInkColor(e.target.value)}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setStraightLineLock(!straightLineLock)}
                  aria-pressed={straightLineLock}
                  aria-label="Straight line constraint"
                  title="Straight line constraint (or hold Shift while drawing)"
                  className={`rounded-full px-2 py-1 text-[11px] font-medium ${
                    straightLineLock
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                  }`}
                >
                  Line
                </button>

                <button
                  type="button"
                  onClick={() => setShowStylePopover((p) => !p)}
                  aria-expanded={showStylePopover}
                  aria-label="Advanced ink settings"
                  title="Width, opacity, smoothing, pressure & favorites"
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-full ${
                    showStylePopover
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* Advanced Ink Settings Popover */}
          {showStylePopover && (activeTool === 'pen' || activeTool === 'highlighter') && (
            <div
              role="dialog"
              aria-label="Ink fine-tuning"
              className="absolute left-1/2 top-16 z-30 w-72 -translate-x-1/2 space-y-3 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-float)]"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Stroke Preview &amp; Settings
                </span>
                <button
                  type="button"
                  onClick={() => toggleFavoriteColor(inkColor)}
                  aria-label={isFavorite ? 'Remove favorite color' : 'Save favorite color'}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
                >
                  <Star
                    className={`h-3.5 w-3.5 ${isFavorite ? 'fill-amber-400 text-amber-400' : ''}`}
                  />
                  {isFavorite ? 'Favorited' : 'Favorite'}
                </button>
              </div>

              <div className="flex h-10 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                <svg width="120" height="30" viewBox="0 0 120 30" aria-hidden="true">
                  <path d={previewSvgPath} fill={inkColor} opacity={inkOpacity} />
                </svg>
              </div>

              <label className="block space-y-1 text-xs">
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>Width</span>
                  <span>{inkSize.toFixed(1)} px</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={48}
                  step={0.5}
                  value={inkSize}
                  onChange={(e) => setInkSize(Number(e.target.value))}
                  className="w-full accent-[var(--accent-primary)]"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>Opacity</span>
                  <span>{Math.round(inkOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={inkOpacity}
                  onChange={(e) => setInkOpacity(Number(e.target.value))}
                  className="w-full accent-[var(--accent-primary)]"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>Smoothing</span>
                  <span>{Math.round(inkSmoothing * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={inkSmoothing}
                  onChange={(e) => setInkSmoothing(Number(e.target.value))}
                  className="w-full accent-[var(--accent-primary)]"
                />
              </label>

              <label className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Mouse velocity pressure</span>
                <input
                  type="checkbox"
                  checked={simulatePressure}
                  onChange={(e) => setSimulatePressure(e.target.checked)}
                  className="accent-[var(--accent-primary)]"
                />
              </label>

              {favoriteColors.length > 0 && (
                <div className="space-y-1">
                  <span className="text-[11px] font-medium text-[var(--text-muted)]">Favorites</span>
                  <div className="flex flex-wrap gap-1.5">
                    {favoriteColors.map((c) => (
                      <button
                        key={`fav-${c}`}
                        type="button"
                        onClick={() => setInkColor(c)}
                        aria-label={`Favorite color ${c}`}
                        className="h-5 w-5 rounded-full border border-white/25"
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <span className="text-[11px] font-medium text-[var(--text-muted)]">
                  Recent Colors
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {recentColors.map((c) => (
                    <button
                      key={`rec-${c}`}
                      type="button"
                      onClick={() => setInkColor(c)}
                      aria-label={`Recent color ${c}`}
                      className="h-5 w-5 rounded-full border border-white/25"
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Eraser Sub-Toolbar */}
          {!presentationMode && activeTool === 'eraser' && (
            <div
              role="region"
              aria-label="Eraser controls"
              className="no-scrollbar absolute left-1/2 top-3 z-20 flex max-w-[calc(100vw-16px)] -translate-x-1/2 items-center gap-3 overflow-x-auto rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-1.5 shadow-[var(--shadow-float)]"
            >
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setEraserMode('partial')}
                  aria-pressed={eraserMode === 'partial'}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                    eraserMode === 'partial'
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                  }`}
                >
                  Partial Erase
                </button>
                <button
                  type="button"
                  onClick={() => setEraserMode('whole')}
                  aria-pressed={eraserMode === 'whole'}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                    eraserMode === 'whole'
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                  }`}
                >
                  Whole Stroke
                </button>
              </div>
              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span>Size</span>
                <input
                  type="range"
                  aria-label="Eraser size"
                  min={6}
                  max={48}
                  value={eraserRadius}
                  onChange={(e) => setEraserRadius(Number(e.target.value))}
                  className="w-24 accent-[var(--accent-primary)]"
                />
                <span className="w-8 text-right">{eraserRadius}px</span>
              </label>
            </div>
          )}

          {/* Word / Docs-Style Single-Line Text Formatting Bar */}
          {showTextBar && (
            <div
              data-testid="text-formatting-bar"
              role="region"
              aria-label="Text formatting controls"
              onMouseDown={(e) => {
                // Keep inline textarea focus when clicking toolbar buttons (allow native <select>/<input>)
                const tag = (e.target as HTMLElement).tagName;
                if (tag !== 'SELECT' && tag !== 'OPTION' && tag !== 'INPUT') {
                  e.preventDefault();
                }
              }}
              className="pointer-events-auto absolute left-1/2 top-2.5 z-30 flex max-w-[calc(100%-24px)] -translate-x-1/2 flex-nowrap items-center gap-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1 shadow-[var(--shadow-float)]"
            >
              {/* Word Quick Style */}
              <select
                aria-label="Text style preset"
                title="Text style preset"
                value=""
                onChange={(e) => {
                  const preset = TEXT_STYLE_PRESETS.find((p) => p.id === e.target.value);
                  if (preset) {
                    updateTextFormatting({
                      fontSize: preset.fontSize,
                      fontWeight: preset.fontWeight,
                      italic: preset.italic,
                      fontFamily: preset.fontFamily,
                      backgroundColor: preset.backgroundColor,
                    });
                  }
                  refocusTextEditorIfEditing();
                }}
                className="h-7 w-[68px] shrink-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-1.5 text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
              >
                <option value="" disabled>
                  Style
                </option>
                {TEXT_STYLE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>

              {/* Font family */}
              <select
                aria-label="Font family"
                title="Font family"
                value={
                  TEXT_FONT_OPTIONS.some((o) => o.value === currentTextFont)
                    ? currentTextFont
                    : TEXT_FONT_OPTIONS[0]!.value
                }
                onChange={(e) => {
                  updateTextFormatting({ fontFamily: e.target.value });
                  refocusTextEditorIfEditing();
                }}
                className="h-7 w-[112px] shrink-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-1.5 text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
              >
                {TEXT_FONT_OPTIONS.map((opt) => (
                  <option key={opt.label} value={opt.value} style={{ fontFamily: opt.value }}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {/* Font size stepper + selector */}
              <div className="flex shrink-0 items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-0.5">
                <button
                  type="button"
                  onClick={() => updateTextFormatting({ fontSize: Math.max(8, currentTextSize - 2) })}
                  aria-label="Decrease text size"
                  title="Decrease text size"
                  className="inline-flex h-6 w-5 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <select
                  aria-label="Text size"
                  title="Text size"
                  value={String(currentTextSize)}
                  onChange={(e) => {
                    updateTextFormatting({ fontSize: Number(e.target.value) });
                    refocusTextEditorIfEditing();
                  }}
                  className="h-6 bg-transparent px-0.5 font-mono text-[11px] text-[var(--text-primary)] outline-none"
                >
                  {!TEXT_SIZE_OPTIONS.includes(currentTextSize) && (
                    <option value={String(currentTextSize)}>{currentTextSize}</option>
                  )}
                  {TEXT_SIZE_OPTIONS.map((sz) => (
                    <option key={sz} value={String(sz)}>
                      {sz}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => updateTextFormatting({ fontSize: Math.min(144, currentTextSize + 2) })}
                  aria-label="Increase text size"
                  title="Increase text size"
                  className="inline-flex h-6 w-5 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>

              <div className="h-4 w-px shrink-0 bg-[var(--border-subtle)]" aria-hidden="true" />

              {/* Bold / Italic / Underline / Strikethrough */}
              <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label="Text style">
                <button
                  type="button"
                  onClick={() => updateTextFormatting({ fontWeight: currentTextBold ? 500 : 700 })}
                  aria-pressed={currentTextBold}
                  aria-label="Bold"
                  title="Bold (Ctrl+B)"
                  className={`inline-flex h-6 w-6 items-center justify-center rounded ${
                    currentTextBold
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Bold className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => updateTextFormatting({ italic: !currentTextItalic })}
                  aria-pressed={currentTextItalic}
                  aria-label="Italic"
                  title="Italic (Ctrl+I)"
                  className={`inline-flex h-6 w-6 items-center justify-center rounded ${
                    currentTextItalic
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Italic className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => updateTextFormatting({ underline: !currentTextUnderline })}
                  aria-pressed={currentTextUnderline}
                  aria-label="Underline"
                  title="Underline (Ctrl+U)"
                  className={`inline-flex h-6 w-6 items-center justify-center rounded ${
                    currentTextUnderline
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Underline className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => updateTextFormatting({ strikethrough: !currentTextStrikethrough })}
                  aria-pressed={currentTextStrikethrough}
                  aria-label="Strikethrough"
                  title="Strikethrough (Ctrl+Shift+X)"
                  className={`inline-flex h-6 w-6 items-center justify-center rounded ${
                    currentTextStrikethrough
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Strikethrough className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Word-style Text Color (A) & Highlight Color popovers */}
              <div className="relative flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => setTextPopover((p) => (p === 'color' ? null : 'color'))}
                  aria-expanded={textPopover === 'color'}
                  aria-label="Text color"
                  title="Text color"
                  className={`inline-flex h-6 w-7 flex-col items-center justify-center rounded ${
                    textPopover === 'color'
                      ? 'bg-[var(--bg-surface-hover)] ring-1 ring-[var(--accent-primary)]'
                      : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'
                  }`}
                >
                  <span className="text-[11px] font-bold leading-none">A</span>
                  <span
                    className="mt-0.5 h-1 w-4 rounded-sm border border-black/20"
                    style={{ backgroundColor: currentTextColor }}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => setTextPopover((p) => (p === 'highlight' ? null : 'highlight'))}
                  aria-expanded={textPopover === 'highlight'}
                  aria-label="Text highlight"
                  title="Text highlight color"
                  className={`inline-flex h-6 w-7 flex-col items-center justify-center rounded ${
                    textPopover === 'highlight'
                      ? 'bg-[var(--bg-surface-hover)] ring-1 ring-[var(--accent-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Highlighter className="h-3 w-3" />
                  <span
                    className="mt-0.5 h-1 w-4 rounded-sm border border-[var(--border-strong)]"
                    style={{
                      backgroundColor:
                        currentTextHighlight === 'transparent' ? 'transparent' : currentTextHighlight,
                    }}
                  />
                </button>

                {textPopover === 'color' && (
                  <div
                    role="group"
                    aria-label="Text color palette"
                    className="absolute left-0 top-9 z-40 flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2 shadow-[var(--shadow-float)]"
                  >
                    {paletteSwatches.map((swatch) => {
                      const active = currentTextColor.toLowerCase() === swatch.color.toLowerCase();
                      return (
                        <button
                          key={`txt-${swatch.ariaName}`}
                          type="button"
                          onClick={() => {
                            updateTextFormatting({ color: swatch.color });
                            setTextPopover(null);
                          }}
                          aria-label={`Text color ${swatch.name}`}
                          aria-pressed={active}
                          title={`Text: ${swatch.name}`}
                          className={`h-5 w-5 rounded-full border transition-transform ${
                            active
                              ? 'scale-110 border-[var(--text-primary)] ring-2 ring-[var(--accent-primary)]'
                              : 'border-[var(--border-strong)] hover:scale-105'
                          }`}
                          style={{ backgroundColor: swatch.color }}
                        />
                      );
                    })}
                    <label
                      title="Custom text color"
                      className="relative flex h-5 w-5 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-[var(--border-strong)]"
                      style={{
                        background:
                          'conic-gradient(from 0deg, #ef4444, #84cc16, #facc15, #ec4899, #3b82f6, #ef4444)',
                      }}
                    >
                      <input
                        type="color"
                        aria-label="Custom text color picker"
                        value={currentTextColor}
                        onChange={(e) => updateTextFormatting({ color: e.target.value })}
                        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      />
                    </label>
                  </div>
                )}

                {textPopover === 'highlight' && (
                  <div
                    role="group"
                    aria-label="Text highlight palette"
                    className="absolute left-0 top-9 z-40 flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2 shadow-[var(--shadow-float)]"
                  >
                    {getTextHighlightOptions(lightCanvas).map((hl) => {
                      const active = currentTextHighlight === hl.value;
                      return (
                        <button
                          key={hl.label}
                          type="button"
                          onClick={() => {
                            updateTextFormatting({ backgroundColor: hl.value });
                            setTextPopover(null);
                          }}
                          aria-label={hl.label}
                          aria-pressed={active}
                          title={hl.label}
                          className={`flex h-5 w-5 items-center justify-center rounded border text-[9px] font-bold transition-transform ${
                            active
                              ? 'scale-110 border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]'
                              : 'border-[var(--border-strong)] hover:scale-105'
                          }`}
                          style={{
                            backgroundColor: hl.value === 'transparent' ? 'transparent' : hl.value,
                          }}
                        >
                          {hl.value === 'transparent' ? '∅' : ''}
                        </button>
                      );
                    })}
                    <label
                      title="Custom highlight color"
                      className="relative flex h-5 w-5 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-[var(--border-strong)]"
                      style={{
                        background:
                          'conic-gradient(from 0deg, #ef4444, #84cc16, #facc15, #ec4899, #3b82f6, #ef4444)',
                      }}
                    >
                      <input
                        type="color"
                        aria-label="Custom highlight color picker"
                        defaultValue="#facc15"
                        onChange={(e) =>
                          updateTextFormatting({ backgroundColor: hexToHighlightRgba(e.target.value) })
                        }
                        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      />
                    </label>
                  </div>
                )}
              </div>

              <div className="h-4 w-px shrink-0 bg-[var(--border-subtle)]" aria-hidden="true" />

              {/* Alignment */}
              <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label="Text alignment">
                <button
                  type="button"
                  onClick={() => updateTextFormatting({ align: 'left' })}
                  aria-pressed={currentTextAlign === 'left'}
                  aria-label="Align left"
                  title="Align left"
                  className={`inline-flex h-6 w-6 items-center justify-center rounded ${
                    currentTextAlign === 'left'
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <AlignLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => updateTextFormatting({ align: 'center' })}
                  aria-pressed={currentTextAlign === 'center'}
                  aria-label="Align center"
                  title="Align center"
                  className={`inline-flex h-6 w-6 items-center justify-center rounded ${
                    currentTextAlign === 'center'
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <AlignCenter className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => updateTextFormatting({ align: 'right' })}
                  aria-pressed={currentTextAlign === 'right'}
                  aria-label="Align right"
                  title="Align right"
                  className={`inline-flex h-6 w-6 items-center justify-center rounded ${
                    currentTextAlign === 'right'
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <AlignRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="h-4 w-px shrink-0 bg-[var(--border-subtle)]" aria-hidden="true" />

              {/* Lists & Indent */}
              <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label="Lists and indentation">
                <button
                  type="button"
                  onClick={() => transformTextContent('bullets')}
                  aria-label="Bulleted list"
                  title="Toggle bulleted list"
                  className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <List className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => transformTextContent('numbered')}
                  aria-label="Numbered list"
                  title="Toggle numbered list"
                  className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <ListOrdered className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => transformTextContent('checklist')}
                  aria-label="Checklist"
                  title="Toggle checklist"
                  className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <ListChecks className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => transformTextContent('outdent')}
                  aria-label="Decrease indent"
                  title="Decrease indent (Shift+Tab)"
                  className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <IndentDecrease className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => transformTextContent('indent')}
                  aria-label="Increase indent"
                  title="Increase indent (Tab)"
                  className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <IndentIncrease className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="h-4 w-px shrink-0 bg-[var(--border-subtle)]" aria-hidden="true" />

              {/* Line spacing, Letter spacing, Case & Clear */}
              <select
                aria-label="Line spacing"
                title="Line spacing"
                value={String(currentTextLineHeight)}
                onChange={(e) => {
                  updateTextFormatting({ lineHeight: Number(e.target.value) });
                  refocusTextEditorIfEditing();
                }}
                className="h-7 shrink-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-1 font-mono text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
              >
                {!TEXT_LINE_SPACING_OPTIONS.some((o) => o.value === currentTextLineHeight) && (
                  <option value={String(currentTextLineHeight)}>{currentTextLineHeight}×</option>
                )}
                {TEXT_LINE_SPACING_OPTIONS.map((opt) => (
                  <option key={opt.label} value={String(opt.value)}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Letter spacing"
                title="Letter spacing"
                value={String(currentTextLetterSpacing)}
                onChange={(e) => {
                  updateTextFormatting({ letterSpacing: Number(e.target.value) });
                  refocusTextEditorIfEditing();
                }}
                className="hidden h-7 shrink-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-1 font-mono text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)] xl:block"
              >
                {TEXT_LETTER_SPACING_OPTIONS.map((opt) => (
                  <option key={opt.label} value={String(opt.value)}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Change text case"
                title="Change case"
                value=""
                onChange={(e) => {
                  const mode = e.target.value as TextTransformMode;
                  if (mode) transformTextContent(mode);
                  refocusTextEditorIfEditing();
                }}
                className="h-7 shrink-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-1 text-[11px] font-medium text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
              >
                <option value="" disabled>
                  Aa
                </option>
                <option value="sentence">Sentence case</option>
                <option value="lower">lowercase</option>
                <option value="upper">UPPERCASE</option>
                <option value="title">Title Case</option>
              </select>
              <button
                type="button"
                onClick={() =>
                  updateTextFormatting({
                    clearFormatting: true,
                    color: lightCanvas ? '#0f172a' : '#f8fafc',
                  })
                }
                aria-label="Clear text formatting"
                title="Clear all formatting"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
              >
                <RemoveFormatting className="h-3.5 w-3.5" />
              </button>

              {/* Selection actions when text element is selected */}
              {activeTextTarget && !editingTextId && (
                <>
                  <div className="h-4 w-px shrink-0 bg-[var(--border-subtle)]" aria-hidden="true" />
                  <span
                    title={`${activeTextWordCount} words`}
                    className="hidden shrink-0 px-0.5 font-mono text-[10px] text-[var(--text-muted)] 2xl:inline"
                  >
                    {activeTextWordCount}w
                  </span>
                  <button
                    type="button"
                    onClick={duplicateSelected}
                    aria-label="Duplicate selection"
                    title="Duplicate (Ctrl+D)"
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-[var(--bg-surface-hover)]"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleLockSelected}
                    aria-label={isSelectedLocked ? 'Unlock selection' : 'Lock selection'}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-[var(--bg-surface-hover)]"
                  >
                    {isSelectedLocked ? (
                      <Lock className="h-3.5 w-3.5 text-amber-400" />
                    ) : (
                      <Unlock className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={deleteSelected}
                    aria-label="Delete selection"
                    title="Delete (Del)"
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-red-400 hover:bg-red-500/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          )}

          {/* Compact Color Picker Pill while drawing Figures (Black/White, Red, Green, Yellow, Pink, Amber) */}
          {!presentationMode &&
            !showTextBar &&
            selectedIds.length === 0 &&
            (activeTool === 'rect' ||
              activeTool === 'ellipse' ||
              activeTool === 'diamond' ||
              activeTool === 'triangle' ||
              activeTool === 'cylinder' ||
              activeTool === 'cloud' ||
              activeTool === 'line' ||
              activeTool === 'arrow' ||
              activeTool === 'connector') && (
              <div
                role="region"
                aria-label="Figure and text color palette"
                className="no-scrollbar pointer-events-auto absolute left-1/2 top-3 z-20 flex max-w-[calc(100vw-16px)] -translate-x-1/2 items-center gap-1.5 overflow-x-auto rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 shadow-[var(--shadow-float)]"
              >
                <span className="pr-1 text-[11px] font-medium capitalize text-[var(--text-secondary)]">
                  {activeTool}
                </span>
                {paletteSwatches.map((swatch) => {
                  const active = inkColor.toLowerCase() === swatch.color.toLowerCase();
                  return (
                    <button
                      key={`fig-${swatch.ariaName}`}
                      type="button"
                      onClick={() => setInkColor(swatch.color)}
                      aria-label={swatch.ariaName}
                      aria-pressed={active}
                      title={swatch.name}
                      className={`h-6 w-6 rounded-full border transition-transform ${
                        active
                          ? 'scale-110 border-[var(--text-primary)] ring-2 ring-[var(--accent-primary)]'
                          : 'border-[var(--border-strong)] hover:scale-105'
                      }`}
                      style={{ backgroundColor: swatch.color }}
                    />
                  );
                })}
                <label
                  title="Custom color"
                  className="relative flex h-6 w-6 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-[var(--border-strong)]"
                  style={{
                    background:
                      'conic-gradient(from 0deg, #ef4444, #84cc16, #facc15, #ec4899, #3b82f6, #ef4444)',
                  }}
                >
                  <input
                    type="color"
                    aria-label="Custom figure color picker"
                    value={inkColor}
                    onChange={(e) => setInkColor(e.target.value)}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </label>
              </div>
            )}

          {/* Selection Action Bar (for non-text selections) */}
          {!presentationMode && !showTextBar && selectedIds.length > 0 && (
            <div
              role="region"
              aria-label="Selection actions"
              className="no-scrollbar absolute left-1/2 top-3 z-20 flex max-w-[calc(100vw-16px)] -translate-x-1/2 flex-nowrap items-center gap-2 overflow-x-auto rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 shadow-[var(--shadow-float)] sm:flex-wrap"
            >
              <span className="px-1 text-xs font-medium text-[var(--text-secondary)]">
                {selectedIds.length} selected
              </span>
              <div className="flex items-center gap-1.5">
                {(selectedElements.length > 0 &&
                selectedElements.every((el) => el.type === 'shape' && el.shapeKind === 'sticky')
                  ? STICKY_NOTE_SWATCHES.map((s) => ({ ...s, ariaName: `Sticky ${s.name}` }))
                  : paletteSwatches
                ).map((sw) => (
                  <button
                    key={`recolor-${sw.ariaName}`}
                    type="button"
                    onClick={() => recolorSelected(sw.color)}
                    aria-label={`Recolor selection to ${sw.name}`}
                    title={sw.name}
                    className="h-5 w-5 rounded-full border border-[var(--border-strong)] transition-transform hover:scale-110"
                    style={{ backgroundColor: sw.color }}
                  />
                ))}
              </div>
              <div className="h-4 w-px bg-[var(--border-subtle)]" />
              <button
                type="button"
                onClick={() => transformSelected(1, 1, -15)}
                aria-label="Rotate left 15 degrees"
                className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-[var(--bg-surface-hover)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => transformSelected(1, 1, 15)}
                aria-label="Rotate right 15 degrees"
                className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-[var(--bg-surface-hover)]"
              >
                <RotateCw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={duplicateSelected}
                aria-label="Duplicate selection"
                title="Duplicate (Ctrl+D)"
                className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-[var(--bg-surface-hover)]"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={toggleLockSelected}
                aria-label={isSelectedLocked ? 'Unlock selection' : 'Lock selection'}
                className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-[var(--bg-surface-hover)]"
              >
                {isSelectedLocked ? (
                  <Lock className="h-3.5 w-3.5 text-amber-400" />
                ) : (
                  <Unlock className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={deleteSelected}
                aria-label="Delete selection"
                title="Delete (Del)"
                className="inline-flex h-7 w-7 items-center justify-center rounded text-red-400 hover:bg-red-500/15"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {saveError && (
            <div
              role="alert"
              className="absolute bottom-4 left-1/2 z-30 -translate-x-1/2 rounded-lg border border-red-500/40 bg-red-950/90 px-4 py-2 text-xs text-red-100 shadow-lg"
            >
              {saveError}
            </div>
          )}

          {toastMessage && (
            <div
              role="status"
              className="absolute bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs text-[var(--text-primary)] shadow-lg"
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--ink-amber)]" aria-hidden="true" />
              {toastMessage}
            </div>
          )}
        </div>

        {/* Right Properties, Layers & Auto-Layout Inspector (overlay drawer on mobile/portrait tablet) */}
        {!presentationMode && viewMode !== 'document' && viewMode !== 'stage3d' && rightInspectorOpen && (
          <>
            <div
              aria-hidden="true"
              onClick={() => setRightInspectorOpen(false)}
              className="fixed inset-0 top-12 z-30 bg-black/45 md:hidden"
            />
            <div className="fixed inset-y-0 right-0 top-12 z-40 flex shadow-2xl md:static md:inset-auto md:z-auto md:shadow-none">
              <RightInspector />
            </div>
          </>
        )}
      </div>

      {/* Mermaid Diagram-as-Code Modal */}
      {codeModalOpen && (
        <CodeDiagramModal
          initialDiagram={
            editingCodeDiagramId
              ? ((elements.find(
                  (e) => e.id === editingCodeDiagramId && e.type === 'code-diagram',
                ) as import('@/core/model').CodeDiagramElement | undefined) ?? null)
              : null
          }
          onClose={closeCodeDiagramModal}
          onSave={(payload) => {
            upsertCodeDiagram(payload);
          }}
          onConvertToFreeform={(src) => convertMermaidToFreeform(src)}
        />
      )}

      {/* Bottom Navigation, Page Switcher & Zoom Bar */}
      {!presentationMode && (
        <footer
          style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
          className="no-scrollbar flex min-h-[2.5rem] shrink-0 items-center justify-between gap-2 overflow-x-auto border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-secondary)] sm:px-3"
        >
          <div className="flex items-center gap-3">
            <span
              data-testid="save-status"
              role="status"
              aria-live="polite"
              title={saveError ?? 'Local IndexedDB autosave status'}
              className="inline-flex w-20 shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)]"
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{
                  backgroundColor:
                    saveStatus === 'error'
                      ? 'var(--status-error)'
                      : saveStatus === 'saving'
                        ? 'var(--status-saving)'
                        : 'var(--status-saved)',
                }}
              />
              <span>
                {saveStatus === 'saving'
                  ? 'Saving...'
                  : saveStatus === 'error'
                    ? 'Error'
                    : 'Saved'}
              </span>
            </span>
            <span data-testid="element-count">{pageElements.length} strokes</span>
            <span className="rounded bg-[var(--bg-surface-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
              v0.6.1
            </span>
            {pages.length > 1 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={activePageIndex <= 0}
                  onClick={() => {
                    const prev = pages[activePageIndex - 1];
                    if (prev) setActivePage(prev.id);
                  }}
                  aria-label="Previous page"
                  className="rounded px-1.5 py-0.5 hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
                >
                  Prev
                </button>
                <span data-testid="page-indicator" className="font-mono text-[var(--text-primary)]">
                  Page {activePageIndex + 1} / {pages.length}
                </span>
                <button
                  type="button"
                  disabled={activePageIndex >= pages.length - 1}
                  onClick={() => {
                    const next = pages[activePageIndex + 1];
                    if (next) setActivePage(next.id);
                  }}
                  aria-label="Next page"
                  className="rounded px-1.5 py-0.5 hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
            <span
              className="hidden items-center gap-1 md:inline-flex"
              title="Browser storage persistence is requested automatically; export backups periodically."
            >
              <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              {storagePersisted
                ? 'Persistent local storage'
                : 'Local IndexedDB (best-effort browser storage)'}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => zoomCanvasAtCenter(camera.zoom / 1.2)}
              aria-label="Zoom out"
              className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-[var(--bg-surface-hover)]"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              data-testid="zoom-readout"
              onClick={() => zoomCanvasAtCenter(1)}
              title="Reset zoom to 100% (Ctrl+0)"
              className="min-w-[3.5rem] rounded px-1.5 py-1 text-center font-mono text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            >
              {Math.round(camera.zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => zoomCanvasAtCenter(camera.zoom * 1.2)}
              aria-label="Zoom in"
              className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-[var(--bg-surface-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleFitContent}
              aria-label="Fit content to screen"
              title="Fit content"
              className="inline-flex h-7 items-center gap-1 rounded px-2 hover:bg-[var(--bg-surface-hover)]"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Fit</span>
            </button>
          </div>
        </footer>
      )}

      {/* Local Version History & Named Snapshots Modal */}
      {showHistoryModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Version history"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div className="w-full max-w-md space-y-4 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[var(--ink-amber)]" />
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Version History &amp; Snapshots
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                aria-label="Close history modal"
                className="rounded p-1 hover:bg-[var(--bg-surface-hover)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex gap-2">
              <input
                value={snapshotName}
                onChange={(e) => setSnapshotName(e.target.value)}
                placeholder="Snapshot name (e.g. Before refactor)"
                className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={async () => {
                  await flushSave();
                  await createFileRevision(resolvedFileId, snapshotName, 'named');
                  setSnapshotName('');
                  setRevisions(await listFileRevisions(resolvedFileId));
                  showToast('Saved named snapshot');
                }}
                className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-primary-hover)]"
              >
                Save Snapshot
              </button>
            </div>

            <div className="max-h-64 space-y-1.5 overflow-y-auto">
              {revisions.length === 0 && (
                <p className="py-4 text-center text-xs text-[var(--text-muted)]">
                  No snapshots saved yet. Create one above to preserve a restore point.
                </p>
              )}
              {revisions.map((rev) => (
                <div
                  key={rev.id}
                  className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-[var(--text-primary)]">
                      {rev.name || 'Revision'}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {new Date(rev.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await restoreFileRevisionAsNew(rev.id);
                      await loadFile(resolvedFileId);
                      setShowHistoryModal(false);
                      showToast(`Restored "${rev.name}" as a new revision`);
                    }}
                    className="rounded border border-[var(--border-strong)] px-2 py-1 text-[11px] hover:bg-[var(--bg-surface-hover)]"
                  >
                    Restore
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Export Dialog */}
      {showExportModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Export notebook"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div className="w-full max-w-md space-y-4 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Export File</h2>
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                aria-label="Close export modal"
                className="rounded p-1 hover:bg-[var(--bg-surface-hover)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="text-[var(--text-secondary)]">Format</span>
                <select
                  aria-label="Export format"
                  value={exportFormat}
                  onChange={(e) => setExportFormat(e.target.value as 'png' | 'svg' | 'pdf')}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 py-2 text-[var(--text-primary)]"
                >
                  <option value="pdf">Annotated PDF (preserves imported PDF pages)</option>
                  <option value="png">PNG Raster Image (2x resolution)</option>
                  <option value="svg">SVG Vector Graphics</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[var(--text-secondary)]">Scope</span>
                <select
                  aria-label="Export scope"
                  value={exportScope}
                  onChange={(e) => setExportScope(e.target.value as 'page' | 'all' | 'selection')}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 py-2 text-[var(--text-primary)]"
                >
                  <option value="all">All Pages</option>
                  <option value="page">Current Page</option>
                  {selectedElements.length > 0 && <option value="selection">Selected Elements</option>}
                </select>
              </label>

              {exportFormat !== 'pdf' && (
                <label className="block space-y-1">
                  <span className="text-[var(--text-secondary)]">Background</span>
                  <select
                    aria-label="Export background"
                    value={exportBg}
                    onChange={(e) => setExportBg(e.target.value as 'solid' | 'transparent')}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 py-2 text-[var(--text-primary)]"
                  >
                    <option value="solid">Solid Page Background</option>
                    <option value="transparent">Transparent Background</option>
                  </select>
                </label>
              )}

              {exportFormat === 'svg' && activePage?.pdfAssetId && (
                <p className="rounded bg-amber-500/10 p-2 text-[11px] text-amber-300">
                  Note: Pure SVG retains vector annotations; use Annotated PDF or PNG to include the
                  imported PDF page background.
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs hover:bg-[var(--bg-surface-hover)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={exportBusy}
                onClick={() => void handleRunExport()}
                className="rounded-lg bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
              >
                {exportBusy ? 'Exporting...' : `Download ${exportFormat.toUpperCase()}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Keyboard Shortcuts Help Modal */}
      {showShortcutsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Keyboard shortcuts"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Keyboard className="h-4 w-4 text-[var(--accent-primary)]" />
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Keyboard Shortcuts
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowShortcutsModal(false)}
                aria-label="Close shortcuts dialog"
                className="rounded p-1 hover:bg-[var(--bg-surface-hover)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-y-2 text-xs">
              <dt className="font-mono text-[var(--text-primary)]">P / D</dt>
              <dd className="text-[var(--text-secondary)]">Pen tool</dd>
              <dt className="font-mono text-[var(--text-primary)]">M</dt>
              <dd className="text-[var(--text-secondary)]">Highlighter</dd>
              <dt className="font-mono text-[var(--text-primary)]">E</dt>
              <dd className="text-[var(--text-secondary)]">Eraser (Partial / Whole)</dd>
              <dt className="font-mono text-[var(--text-primary)]">V / B</dt>
              <dd className="text-[var(--text-secondary)]">Select / Square Lasso</dd>
              <dt className="font-mono text-[var(--text-primary)]">T / R / O / A / L / F</dt>
              <dd className="text-[var(--text-secondary)]">Text / Shapes / Ellipse / Arrow / Line / Frame</dd>
              <dt className="font-mono text-[var(--text-primary)]">H / Space (hold)</dt>
              <dd className="text-[var(--text-secondary)]">Pan canvas</dd>
              <dt className="font-mono text-[var(--text-primary)]">Shift (while drawing)</dt>
              <dd className="text-[var(--text-secondary)]">Straight line constraint</dd>
              <dt className="font-mono text-[var(--text-primary)]">Ctrl+Z / Ctrl+Y</dt>
              <dd className="text-[var(--text-secondary)]">Undo / Redo</dd>
              <dt className="font-mono text-[var(--text-primary)]">Ctrl+C / Ctrl+V / Ctrl+D</dt>
              <dd className="text-[var(--text-secondary)]">Copy / Paste / Duplicate</dd>
              <dt className="font-mono text-[var(--text-primary)]">Ctrl++ / Ctrl+- / Ctrl+0</dt>
              <dd className="text-[var(--text-secondary)]">Zoom page in / out / 100%</dd>
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}
