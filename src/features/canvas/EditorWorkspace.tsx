import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Check,
  Copy,
  Eraser,
  Grid,
  Hand,
  HelpCircle,
  Highlighter,
  Home,
  Keyboard,
  Lock,
  Maximize2,
  Minus,
  Moon,
  MousePointer2,
  PenTool,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Undo2,
  Unlock,
  X,
} from 'lucide-react';
import {
  DEFAULT_INK_SWATCHES,
  INK_PRESETS,
  computeFitViewport,
  getStrokeSvgPath,
  unionBoxes,
} from '@/core/geometry';
import type { InkToolPreset, StrokePoint } from '@/core/model';
import { useThemeStore } from '@/app/themeStore';
import { DEFAULT_SCRATCHPAD_FILE_ID } from '@/storage/local/fileRepository';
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

export function EditorWorkspace() {
  const { fileId } = useParams();
  const resolvedFileId = fileId || DEFAULT_SCRATCHPAD_FILE_ID;

  const { theme, toggleTheme } = useThemeStore();
  const [showStylePopover, setShowStylePopover] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);

  const loading = useCanvasStore((s) => s.loading);
  const file = useCanvasStore((s) => s.file);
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
  const setCamera = useCanvasStore((s) => s.setCamera);
  const undo = useCanvasStore((s) => s.undo);
  const redo = useCanvasStore((s) => s.redo);
  const recolorSelected = useCanvasStore((s) => s.recolorSelected);
  const transformSelected = useCanvasStore((s) => s.transformSelected);
  const duplicateSelected = useCanvasStore((s) => s.duplicateSelected);
  const toggleLockSelected = useCanvasStore((s) => s.toggleLockSelected);
  const deleteSelected = useCanvasStore((s) => s.deleteSelected);
  const showToast = useCanvasStore((s) => s.showToast);

  // Load scene and flush on safe boundaries
  useEffect(() => {
    void loadFile(resolvedFileId);

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void flushSave();
      }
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
  }, [resolvedFileId, loadFile, flushSave]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }
      if ((mod && e.key.toLowerCase() === 'y') || (mod && e.shiftKey && e.key.toLowerCase() === 'z')) {
        e.preventDefault();
        redo();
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
          case 'v':
            setActiveTool('select');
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
          case '?':
            setShowShortcutsModal((prev) => !prev);
            break;
          case 'escape':
            setShowStylePopover(false);
            setShowShortcutsModal(false);
            break;
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleteSelected, duplicateSelected, redo, selectedIds.length, setActiveTool, undo]);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => showToast(null), 2600);
    return () => clearTimeout(t);
  }, [toastMessage, showToast]);

  const pageElements = useMemo(
    () => elements.filter((el) => el.pageId === activePageId),
    [elements, activePageId],
  );

  const selectedElements = useMemo(() => {
    const set = new Set(selectedIds);
    return pageElements.filter((el) => set.has(el.id));
  }, [pageElements, selectedIds]);

  const isSelectedLocked = selectedElements.some((el) => el.locked);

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
    const boxes = pageElements
      .filter((el) => el.type === 'stroke')
      .map((el) => el.bbox);
    const merged = unionBoxes(boxes);
    if (!merged) {
      setCamera({ x: 0, y: 0, zoom: 1 });
      return;
    }
    setCamera(computeFitViewport(merged, window.innerWidth, window.innerHeight - 96));
  };

  const isFavorite = favoriteColors.some((c) => c.toLowerCase() === inkColor.toLowerCase());

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[var(--bg-app)]">
      {/* Goodnotes-inspired Blue Accent Top Bar */}
      <header
        className="flex h-12 shrink-0 items-center justify-between gap-2 border-b px-3"
        style={{
          backgroundColor: 'var(--accent-bar-bg)',
          borderColor: 'var(--accent-bar-border)',
          color: 'var(--accent-bar-text)',
        }}
      >
        {/* Left: Home, Title, Undo/Redo, Save status */}
        <div className="flex min-w-0 items-center gap-1.5">
          <Link
            to="/"
            aria-label="Back to Dashboard"
            title="Back to Dashboard"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-white/90 hover:bg-white/15 hover:text-white"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
          </Link>

          <input
            aria-label="Document title"
            value={file?.title ?? 'Loading...'}
            onChange={(e) => setFileTitle(e.target.value)}
            className="w-36 truncate rounded-md bg-white/10 px-2 py-1 text-xs font-semibold text-white placeholder-white/60 hover:bg-white/15 focus:bg-white/20 sm:w-48"
          />

          <div className="mx-1 h-5 w-px bg-white/20" aria-hidden="true" />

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

        {/* Center: Primary Tools (White active pill inspired by reference-notebook.jpg) */}
        <div
          role="toolbar"
          aria-label="Primary drawing tools"
          className="flex items-center gap-1 rounded-lg bg-black/15 p-1"
        >
          {(
            [
              { id: 'select', label: 'Select (V)', icon: MousePointer2 },
              { id: 'hand', label: 'Pan / Hand (H)', icon: Hand },
              { id: 'pen', label: 'Pen (P)', icon: PenTool },
              { id: 'highlighter', label: 'Highlighter (M)', icon: Highlighter },
              { id: 'eraser', label: 'Eraser (E)', icon: Eraser },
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
                className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-white text-[#1d4ed8] shadow-sm'
                    : 'text-white/90 hover:bg-white/15 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span className="hidden md:inline">{tool.label.split(' ')[0]}</span>
              </button>
            );
          })}
        </div>

        {/* Right: Save Status, Finger Drawing Toggle, Grid, Shortcuts, Theme */}
        <div className="flex items-center gap-1.5">
          <span
            data-testid="save-status"
            role="status"
            aria-live="polite"
            title={saveError ?? 'Local IndexedDB autosave status'}
            className="hidden items-center gap-1 rounded-full bg-black/20 px-2.5 py-1 text-[11px] font-medium text-white sm:inline-flex"
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor:
                  saveStatus === 'error'
                    ? 'var(--status-error)'
                    : saveStatus === 'saving'
                      ? 'var(--status-saving)'
                      : 'var(--status-saved)',
              }}
            />
            {saveStatus === 'saving'
              ? 'Saving...'
              : saveStatus === 'error'
                ? 'Save Error'
                : 'Saved'}
          </span>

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
            className={`hidden h-8 items-center rounded-md px-2 text-[11px] font-medium sm:inline-flex ${
              fingerDrawingEnabled ? 'bg-white/20 text-white' : 'bg-black/20 text-white/75'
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
            className={`inline-flex h-8 w-8 items-center justify-center rounded-md text-white hover:bg-white/15 ${
              showGrid ? 'bg-white/20' : ''
            }`}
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

      {/* Main Canvas Stage Container */}
      <div className="relative flex-1 overflow-hidden">
        {loading ? (
          <div className="flex h-full items-center justify-center text-sm text-[var(--text-secondary)]">
            Loading local canvas...
          </div>
        ) : (
          <InkCanvas />
        )}

        {/* Goodnotes-inspired Floating Sub-Toolbar Pill (Ink Presets, Thickness, Color Swatches) */}
        {(activeTool === 'pen' || activeTool === 'highlighter') && (
          <div
            role="region"
            aria-label="Ink tool properties"
            className="pointer-events-auto absolute left-1/2 top-3 z-20 flex max-w-[96vw] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 shadow-[var(--shadow-float)] xl:flex-nowrap xl:rounded-full"
          >
            {/* 5 Deterministic Ink Presets */}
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

            {/* 3 Quick Thickness Dots */}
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

            {/* Quick Swatches (Lime, Amber, Warm Cream, Sky, Coral, White) + Custom Picker */}
            <div className="flex items-center gap-1.5" role="group" aria-label="Ink colors">
              {DEFAULT_INK_SWATCHES.map((swatch) => {
                const active = inkColor.toLowerCase() === swatch.color.toLowerCase();
                return (
                  <button
                    key={swatch.color}
                    type="button"
                    onClick={() => setInkColor(swatch.color)}
                    aria-label={`Color ${swatch.name}`}
                    aria-pressed={active}
                    title={swatch.name}
                    className={`h-6 w-6 rounded-full border transition-transform ${
                      active
                        ? 'scale-110 border-white ring-2 ring-[var(--accent-primary)]'
                        : 'border-white/25 hover:scale-105'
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
              <span className="text-[11px] font-medium text-[var(--text-muted)]">Recent Colors</span>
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
        {activeTool === 'eraser' && (
          <div
            role="region"
            aria-label="Eraser controls"
            className="absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-3 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-1.5 shadow-[var(--shadow-float)]"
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

        {/* Selection Action Bar */}
        {selectedIds.length > 0 && (
          <div
            role="region"
            aria-label="Selection actions"
            className="absolute left-1/2 top-3 z-20 flex -translate-x-1/2 flex-wrap items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 shadow-[var(--shadow-float)]"
          >
            <span className="px-1 text-xs font-medium text-[var(--text-secondary)]">
              {selectedIds.length} selected
            </span>
            <div className="flex items-center gap-1">
              {DEFAULT_INK_SWATCHES.slice(0, 4).map((sw) => (
                <button
                  key={`recolor-${sw.color}`}
                  type="button"
                  onClick={() => recolorSelected(sw.color)}
                  aria-label={`Recolor selection to ${sw.name}`}
                  className="h-5 w-5 rounded-full border border-white/25"
                  style={{ backgroundColor: sw.color }}
                />
              ))}
            </div>
            <div className="h-4 w-px bg-[var(--border-subtle)]" />
            <button
              type="button"
              onClick={() => transformSelected(0.9, 0.9, 0)}
              aria-label="Scale down selection"
              title="Scale down 10%"
              className="rounded px-1.5 py-1 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            >
              -10%
            </button>
            <button
              type="button"
              onClick={() => transformSelected(1.1, 1.1, 0)}
              aria-label="Scale up selection"
              title="Scale up 10%"
              className="rounded px-1.5 py-1 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            >
              +10%
            </button>
            <button
              type="button"
              onClick={() => transformSelected(1, 1, -15)}
              aria-label="Rotate left 15 degrees"
              title="Rotate -15°"
              className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-[var(--bg-surface-hover)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => transformSelected(1, 1, 15)}
              aria-label="Rotate right 15 degrees"
              title="Rotate +15°"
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
              title={isSelectedLocked ? 'Unlock' : 'Lock'}
              className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-[var(--bg-surface-hover)]"
            >
              {isSelectedLocked ? <Lock className="h-3.5 w-3.5 text-amber-400" /> : <Unlock className="h-3.5 w-3.5" />}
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

        {/* Save Error Banner */}
        {saveError && (
          <div
            role="alert"
            className="absolute bottom-14 left-1/2 z-30 -translate-x-1/2 rounded-lg border border-red-500/40 bg-red-950/90 px-4 py-2 text-xs text-red-100 shadow-lg"
          >
            {saveError}
          </div>
        )}

        {/* Toast Feedback */}
        {toastMessage && (
          <div
            role="status"
            className="absolute bottom-14 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs text-[var(--text-primary)] shadow-lg"
          >
            <Sparkles className="h-3.5 w-3.5 text-[var(--ink-amber)]" aria-hidden="true" />
            {toastMessage}
          </div>
        )}
      </div>

      {/* Bottom Viewport & Persistence Bar */}
      <footer className="flex h-10 shrink-0 items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-secondary)]">
        <div className="flex items-center gap-3">
          <span data-testid="element-count">{pageElements.length} strokes</span>
          <span className="hidden items-center gap-1 sm:inline-flex" title="Browser storage persistence is requested automatically; export backups periodically.">
            <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            {storagePersisted
              ? 'Persistent local storage'
              : 'Local IndexedDB (best-effort browser storage)'}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCamera({ ...camera, zoom: Math.max(0.1, camera.zoom / 1.2) })}
            aria-label="Zoom out"
            className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-[var(--bg-surface-hover)]"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            data-testid="zoom-readout"
            onClick={() => setCamera({ x: 0, y: 0, zoom: 1 })}
            title="Reset zoom to 100%"
            className="min-w-[3.5rem] rounded px-1.5 py-1 text-center font-mono text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            {Math.round(camera.zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setCamera({ ...camera, zoom: Math.min(8, camera.zoom * 1.2) })}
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
              <dt className="font-mono text-[var(--text-primary)]">V</dt>
              <dd className="text-[var(--text-secondary)]">Select &amp; Move</dd>
              <dt className="font-mono text-[var(--text-primary)]">H / Space (hold)</dt>
              <dd className="text-[var(--text-secondary)]">Pan canvas</dd>
              <dt className="font-mono text-[var(--text-primary)]">Shift (while drawing)</dt>
              <dd className="text-[var(--text-secondary)]">Straight line constraint</dd>
              <dt className="font-mono text-[var(--text-primary)]">Ctrl+Z / Ctrl+Y</dt>
              <dd className="text-[var(--text-secondary)]">Undo / Redo</dd>
              <dt className="font-mono text-[var(--text-primary)]">Ctrl+D / Delete</dt>
              <dd className="text-[var(--text-secondary)]">Duplicate / Delete selection</dd>
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}
