import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Konva from 'konva';
import {
  Arrow,
  Circle,
  Ellipse,
  Image as KonvaImage,
  Layer,
  Line,
  Path,
  Rect,
  Stage,
  Text as KonvaText,
} from 'react-konva';
import {
  INK_PRESETS,
  applyStraightLineConstraint,
  clampDpr,
  getElementBBox,
  getStrokeSvgPath,
  hitTestBoxElement,
  hitTestStroke,
  screenToWorld,
  worldToScreen,
  zoomToPoint,
} from '@/core/geometry';
import type {
  CanvasElement,
  ImageElement,
  Page,
  Point2D,
  ShapeElement,
  StrokeElement,
  StrokePoint,
  TextElement,
} from '@/core/model';
import { useThemeStore } from '@/app/themeStore';
import { getAssetBlob } from '@/storage/local/assetRepository';
import { renderPdfPageToDataUrl } from '@/features/notebooks/pdfService';
import { useCanvasStore } from './canvasStore';

function useHtmlImage(src: string | null): HTMLImageElement | null {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!src) {
      setImage(null);
      return;
    }
    let cancelled = false;
    const img = new window.Image();
    img.onload = () => {
      if (!cancelled) setImage(img);
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [src]);
  return image;
}

const AssetImageNode = React.memo(function AssetImageNode({
  el,
  selected,
  dragOffset,
}: {
  el: ImageElement;
  selected: boolean;
  dragOffset: Point2D | null;
}) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    void getAssetBlob(el.assetId).then((blob) => {
      if (!active || !blob) return;
      createdUrl = URL.createObjectURL(blob);
      setObjectUrl(createdUrl);
    });
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [el.assetId]);

  const img = useHtmlImage(objectUrl);
  const dx = selected && dragOffset ? dragOffset.x : 0;
  const dy = selected && dragOffset ? dragOffset.y : 0;

  return (
    <>
      {img && (
        <KonvaImage
          image={img}
          x={el.transform.x + dx}
          y={el.transform.y + dy}
          width={el.transform.width}
          height={el.transform.height}
          opacity={el.style.opacity}
          listening={false}
        />
      )}
      {selected && (
        <Rect
          x={el.transform.x + dx - 3}
          y={el.transform.y + dy - 3}
          width={el.transform.width + 6}
          height={el.transform.height + 6}
          stroke="#3b82f6"
          strokeWidth={1.5}
          dash={[5, 4]}
          listening={false}
        />
      )}
    </>
  );
});

const CommittedStrokeNode = React.memo(function CommittedStrokeNode({
  stroke,
  selected,
  dragOffset,
}: {
  stroke: StrokeElement;
  selected: boolean;
  dragOffset: Point2D | null;
}) {
  const pathData = useMemo(
    () => getStrokeSvgPath(stroke.points, stroke.strokeOptions),
    [stroke.points, stroke.strokeOptions],
  );

  const dx = selected && dragOffset ? dragOffset.x : 0;
  const dy = selected && dragOffset ? dragOffset.y : 0;

  return (
    <>
      <Path
        data={pathData}
        x={dx}
        y={dy}
        fill={stroke.style.strokeColor}
        opacity={stroke.style.opacity}
        listening={false}
        perfectDrawEnabled={false}
      />
      {selected && (
        <Rect
          x={stroke.bbox[0] + dx - 4}
          y={stroke.bbox[1] + dy - 4}
          width={Math.max(8, stroke.bbox[2] - stroke.bbox[0] + 8)}
          height={Math.max(8, stroke.bbox[3] - stroke.bbox[1] + 8)}
          stroke={stroke.locked ? '#f59e0b' : '#3b82f6'}
          strokeWidth={1.5}
          dash={[5, 4]}
          cornerRadius={4}
          listening={false}
        />
      )}
    </>
  );
});

const TextElementNode = React.memo(function TextElementNode({
  el,
  selected,
  hiddenForEdit,
  dragOffset,
}: {
  el: TextElement;
  selected: boolean;
  hiddenForEdit: boolean;
  dragOffset: Point2D | null;
}) {
  if (hiddenForEdit) return null;
  const dx = selected && dragOffset ? dragOffset.x : 0;
  const dy = selected && dragOffset ? dragOffset.y : 0;

  return (
    <>
      <KonvaText
        x={el.transform.x + dx}
        y={el.transform.y + dy}
        width={el.transform.width}
        text={el.content}
        fontFamily={el.fontFamily}
        fontSize={el.fontSize}
        fontStyle={el.fontWeight >= 600 ? 'bold' : 'normal'}
        lineHeight={el.lineHeight}
        align={el.align}
        fill={el.style.strokeColor}
        opacity={el.style.opacity}
        listening={false}
      />
      {selected && (
        <Rect
          x={el.transform.x + dx - 4}
          y={el.transform.y + dy - 4}
          width={Math.max(40, el.transform.width + 8)}
          height={Math.max(28, el.transform.height + 8)}
          stroke={el.locked ? '#f59e0b' : '#3b82f6'}
          strokeWidth={1.5}
          dash={[5, 4]}
          cornerRadius={4}
          listening={false}
        />
      )}
    </>
  );
});

const ShapeElementNode = React.memo(function ShapeElementNode({
  el,
  selected,
  dragOffset,
}: {
  el: ShapeElement;
  selected: boolean;
  dragOffset: Point2D | null;
}) {
  const dx = selected && dragOffset ? dragOffset.x : 0;
  const dy = selected && dragOffset ? dragOffset.y : 0;
  const x = el.transform.x + dx;
  const y = el.transform.y + dy;
  const { width, height } = el.transform;

  return (
    <>
      {el.shapeKind === 'ellipse' ? (
        <Ellipse
          x={x + width / 2}
          y={y + height / 2}
          radiusX={width / 2}
          radiusY={height / 2}
          fill={el.style.fillColor}
          stroke={el.style.strokeColor}
          strokeWidth={el.style.strokeWidth}
          opacity={el.style.opacity}
          listening={false}
        />
      ) : el.shapeKind === 'arrow' ? (
        <Arrow
          points={[x, y + height / 2, x + width, y + height / 2]}
          stroke={el.style.strokeColor}
          fill={el.style.strokeColor}
          strokeWidth={Math.max(2, el.style.strokeWidth)}
          pointerLength={10}
          pointerWidth={10}
          opacity={el.style.opacity}
          listening={false}
        />
      ) : (
        <Rect
          x={x}
          y={y}
          width={width}
          height={height}
          fill={el.style.fillColor}
          stroke={el.style.strokeColor}
          strokeWidth={el.style.strokeWidth}
          cornerRadius={el.style.cornerRadius ?? 4}
          opacity={el.style.opacity}
          listening={false}
        />
      )}
      {selected && (
        <Rect
          x={x - 4}
          y={y - 4}
          width={width + 8}
          height={height + 8}
          stroke={el.locked ? '#f59e0b' : '#3b82f6'}
          strokeWidth={1.5}
          dash={[5, 4]}
          listening={false}
        />
      )}
    </>
  );
});

function PaperBackgroundLayer({
  page,
  pdfDataUrl,
}: {
  page: Page;
  pdfDataUrl: string | null;
}) {
  const pdfImg = useHtmlImage(pdfDataUrl);
  const isDark = page.backgroundColor === '#1b1c1e';
  const lineColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.12)';
  const accentMargin = isDark ? 'rgba(245,158,11,0.35)' : 'rgba(239,68,68,0.35)';

  const patternElements = useMemo(() => {
    if (page.pdfAssetId) return null;
    const spacing = 32;
    const nodes: React.ReactNode[] = [];
    if (page.template === 'ruled') {
      for (let y = 72; y < page.height - 24; y += spacing) {
        nodes.push(
          <Line key={`r-${y}`} points={[0, y, page.width, y]} stroke={lineColor} strokeWidth={1} />,
        );
      }
      nodes.push(
        <Line key="margin" points={[88, 0, 88, page.height]} stroke={accentMargin} strokeWidth={1.2} />,
      );
    } else if (page.template === 'grid') {
      for (let x = spacing; x < page.width; x += spacing) {
        nodes.push(
          <Line key={`gx-${x}`} points={[x, 0, x, page.height]} stroke={lineColor} strokeWidth={1} />,
        );
      }
      for (let y = spacing; y < page.height; y += spacing) {
        nodes.push(
          <Line key={`gy-${y}`} points={[0, y, page.width, y]} stroke={lineColor} strokeWidth={1} />,
        );
      }
    } else if (page.template === 'dotted') {
      for (let x = spacing; x < page.width; x += spacing) {
        for (let y = spacing; y < page.height; y += spacing) {
          nodes.push(<Circle key={`d-${x}-${y}`} x={x} y={y} radius={1.2} fill={lineColor} />);
        }
      }
    } else if (page.template === 'cornell') {
      const cueX = Math.round(page.width * 0.28);
      const headerY = 96;
      const summaryY = Math.round(page.height * 0.82);
      nodes.push(
        <Line key="c-head" points={[0, headerY, page.width, headerY]} stroke={accentMargin} strokeWidth={1.5} />,
        <Line key="c-cue" points={[cueX, headerY, cueX, summaryY]} stroke={accentMargin} strokeWidth={1.5} />,
        <Line key="c-sum" points={[0, summaryY, page.width, summaryY]} stroke={accentMargin} strokeWidth={1.5} />,
      );
      for (let y = headerY + spacing; y < summaryY; y += spacing) {
        nodes.push(
          <Line key={`cl-${y}`} points={[cueX, y, page.width, y]} stroke={lineColor} strokeWidth={1} />,
        );
      }
    }
    return nodes;
  }, [accentMargin, lineColor, page.height, page.pdfAssetId, page.template, page.width]);

  return (
    <>
      <Rect
        x={0}
        y={0}
        width={page.width}
        height={page.height}
        fill={page.backgroundColor}
        shadowColor="rgba(0,0,0,0.4)"
        shadowBlur={18}
        shadowOffsetY={4}
        listening={false}
      />
      {pdfImg && (
        <KonvaImage
          image={pdfImg}
          x={0}
          y={0}
          width={page.width}
          height={page.height}
          listening={false}
        />
      )}
      {patternElements}
    </>
  );
}

export function InkCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const liveStrokePathRef = useRef<Konva.Path | null>(null);
  const liveLayerRef = useRef<Konva.Layer | null>(null);

  const [stageSize, setStageSize] = useState({ width: 1024, height: 700 });
  const [spacePressed, setSpacePressed] = useState(false);
  const [shiftPressed, setShiftPressed] = useState(false);
  const [eraserCursor, setEraserCursor] = useState<Point2D | null>(null);
  const [dragOffset, setDragOffset] = useState<Point2D | null>(null);
  const [lassoPreview, setLassoPreview] = useState<Point2D[]>([]);
  const [shapeDraft, setShapeDraft] = useState<{ start: Point2D; end: Point2D } | null>(null);
  const [laserTrail, setLaserTrail] = useState<Point2D[]>([]);
  const [spotlightPos, setSpotlightPos] = useState<Point2D | null>(null);
  const [pdfDataUrl, setPdfDataUrl] = useState<string | null>(null);

  const theme = useThemeStore((s) => s.theme);
  const pages = useCanvasStore((s) => s.pages);
  const activePageId = useCanvasStore((s) => s.activePageId);
  const elements = useCanvasStore((s) => s.elements);
  const selectedIds = useCanvasStore((s) => s.selectedIds);
  const activeTool = useCanvasStore((s) => s.activeTool);
  const inkPreset = useCanvasStore((s) => s.inkPreset);
  const inkColor = useCanvasStore((s) => s.inkColor);
  const inkSize = useCanvasStore((s) => s.inkSize);
  const inkOpacity = useCanvasStore((s) => s.inkOpacity);
  const inkSmoothing = useCanvasStore((s) => s.inkSmoothing);
  const simulatePressure = useCanvasStore((s) => s.simulatePressure);
  const straightLineLock = useCanvasStore((s) => s.straightLineLock);
  const eraserRadius = useCanvasStore((s) => s.eraserRadius);
  const fingerDrawingEnabled = useCanvasStore((s) => s.fingerDrawingEnabled);
  const showGrid = useCanvasStore((s) => s.showGrid);
  const spotlightEnabled = useCanvasStore((s) => s.spotlightEnabled);
  const editingTextId = useCanvasStore((s) => s.editingTextId);
  const camera = useCanvasStore((s) => s.camera);

  const setCamera = useCanvasStore((s) => s.setCamera);
  const setSelectedIds = useCanvasStore((s) => s.setSelectedIds);
  const setEditingTextId = useCanvasStore((s) => s.setEditingTextId);
  const commitStroke = useCanvasStore((s) => s.commitStroke);
  const addTextAt = useCanvasStore((s) => s.addTextAt);
  const updateTextContent = useCanvasStore((s) => s.updateTextContent);
  const addBasicShape = useCanvasStore((s) => s.addBasicShape);
  const selectByLasso = useCanvasStore((s) => s.selectByLasso);
  const applyErasePath = useCanvasStore((s) => s.applyErasePath);
  const moveSelected = useCanvasStore((s) => s.moveSelected);

  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) ?? null,
    [pages, activePageId],
  );

  // Hydrate PDF.js background for PDF-backed pages
  useEffect(() => {
    if (!activePage?.pdfAssetId || typeof activePage.pdfPageIndex !== 'number') {
      setPdfDataUrl(null);
      return;
    }
    let cancelled = false;
    void renderPdfPageToDataUrl(activePage.pdfAssetId, activePage.pdfPageIndex, 1.5).then(
      (url) => {
        if (!cancelled) setPdfDataUrl(url);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [activePage?.pdfAssetId, activePage?.pdfPageIndex]);

  // Fade laser trail automatically (never persisted!)
  useEffect(() => {
    if (laserTrail.length === 0) return;
    const t = setTimeout(() => {
      setLaserTrail((prev) => prev.slice(Math.max(1, Math.floor(prev.length / 2))));
    }, 180);
    return () => clearTimeout(t);
  }, [laserTrail]);

  const activePointersRef = useRef<Map<number, { x: number; y: number; type: string }>>(new Map());
  const activeDrawPointerIdRef = useRef<number | null>(null);
  const drawPointsRef = useRef<StrokePoint[]>([]);
  const drawUsedRealPressureRef = useRef(false);
  const erasePathRef = useRef<Point2D[]>([]);
  const lassoRef = useRef<Point2D[]>([]);
  const panStartRef = useRef<{ screen: Point2D; camera: { x: number; y: number } } | null>(null);
  const pinchStartRef = useRef<{
    dist: number;
    mid: Point2D;
    camera: { x: number; y: number; zoom: number };
  } | null>(null);
  const dragSelectStartRef = useRef<Point2D | null>(null);
  const lastPenTimeRef = useRef<number>(0);
  const rafIdRef = useRef<number | null>(null);

  const visibleElements = useMemo(
    () =>
      elements
        .filter((el) => el.pageId === activePageId && el.visible)
        .sort((a, b) => a.zIndex - b.zIndex),
    [elements, activePageId],
  );

  const editingTextEl = useMemo(
    () =>
      (visibleElements.find((el) => el.id === editingTextId && el.type === 'text') as
        | TextElement
        | undefined) ?? null,
    [visibleElements, editingTextId],
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const dpr = useMemo(
    () => clampDpr(typeof window !== 'undefined' ? window.devicePixelRatio : 1),
    [],
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space') setSpacePressed(true);
      if (e.key === 'Shift') setShiftPressed(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
      if (e.key === 'Shift') setShiftPressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  const clearTransientPreview = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (liveStrokePathRef.current) {
      liveStrokePathRef.current.data('');
      liveLayerRef.current?.batchDraw();
    }
  }, []);

  const scheduleLiveStrokeRender = useCallback(() => {
    if (rafIdRef.current !== null) return;
    rafIdRef.current = requestAnimationFrame(() => {
      rafIdRef.current = null;
      const node = liveStrokePathRef.current;
      if (!node) return;
      const rawPts = drawPointsRef.current;
      if (rawPts.length === 0) {
        node.data('');
        liveLayerRef.current?.batchDraw();
        return;
      }
      const pts =
        straightLineLock || shiftPressed ? applyStraightLineConstraint(rawPts) : rawPts;
      const cfg = INK_PRESETS[inkPreset];
      const svgPath = getStrokeSvgPath(pts, {
        size: inkSize,
        thinning: cfg.thinning,
        smoothing: inkSmoothing,
        streamline: cfg.streamline,
        simulatePressure: drawUsedRealPressureRef.current ? false : simulatePressure,
      });
      node.data(svgPath);
      node.fill(inkColor);
      node.opacity(inkOpacity);
      liveLayerRef.current?.batchDraw();
    });
  }, [
    inkColor,
    inkOpacity,
    inkPreset,
    inkSize,
    inkSmoothing,
    shiftPressed,
    simulatePressure,
    straightLineLock,
  ]);

  const getLocalScreenPoint = (clientX: number, clientY: number): Point2D => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: clientX, y: clientY };
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  const hitTestTopElement = (worldPt: Point2D): CanvasElement | null => {
    for (let i = visibleElements.length - 1; i >= 0; i--) {
      const el = visibleElements[i]!;
      if (el.type === 'stroke') {
        if (hitTestStroke(el, worldPt, 10 / camera.zoom)) return el;
      } else if (hitTestBoxElement(el, worldPt, 6 / camera.zoom)) {
        return el;
      }
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).tagName === 'TEXTAREA') return;
    const screenPt = getLocalScreenPoint(e.clientX, e.clientY);
    activePointersRef.current.set(e.pointerId, {
      x: screenPt.x,
      y: screenPt.y,
      type: e.pointerType,
    });

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events
    }

    if (e.pointerType === 'pen') {
      lastPenTimeRef.current = Date.now();
    }

    const touchPointers = Array.from(activePointersRef.current.values()).filter(
      (p) => p.type === 'touch',
    );
    if (touchPointers.length === 2) {
      activeDrawPointerIdRef.current = null;
      drawPointsRef.current = [];
      erasePathRef.current = [];
      lassoRef.current = [];
      setLassoPreview([]);
      clearTransientPreview();

      const p1 = touchPointers[0]!;
      const p2 = touchPointers[1]!;
      pinchStartRef.current = {
        dist: Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
        mid: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 },
        camera: { ...camera },
      };
      return;
    }

    if (e.pointerType === 'touch') {
      const penActive =
        Array.from(activePointersRef.current.values()).some((p) => p.type === 'pen') ||
        Date.now() - lastPenTimeRef.current < 350;
      if (penActive) return;
      if (
        !fingerDrawingEnabled &&
        (activeTool === 'pen' || activeTool === 'highlighter' || activeTool === 'eraser')
      ) {
        panStartRef.current = { screen: screenPt, camera: { x: camera.x, y: camera.y } };
        return;
      }
    }

    if (e.button === 1 || spacePressed || activeTool === 'hand') {
      panStartRef.current = { screen: screenPt, camera: { x: camera.x, y: camera.y } };
      return;
    }

    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const worldPt = screenToWorld(screenPt, camera);

    if (activeTool === 'laser') {
      activeDrawPointerIdRef.current = e.pointerId;
      setLaserTrail([worldPt]);
      return;
    }

    if (activeTool === 'text') {
      addTextAt(worldPt.x, worldPt.y, '');
      return;
    }

    if (activeTool === 'rect' || activeTool === 'ellipse' || activeTool === 'arrow') {
      activeDrawPointerIdRef.current = e.pointerId;
      setShapeDraft({ start: worldPt, end: worldPt });
      return;
    }

    if (activeTool === 'lasso') {
      activeDrawPointerIdRef.current = e.pointerId;
      lassoRef.current = [worldPt];
      setLassoPreview([worldPt]);
      return;
    }

    if (activeTool === 'pen' || activeTool === 'highlighter') {
      activeDrawPointerIdRef.current = e.pointerId;
      const hasRealPressure =
        e.pointerType === 'pen' &&
        Number.isFinite(e.pressure) &&
        e.pressure > 0 &&
        e.pressure !== 0.5;
      drawUsedRealPressureRef.current = hasRealPressure;
      const pressure = hasRealPressure ? e.pressure : 0.5;
      drawPointsRef.current = [[worldPt.x, worldPt.y, pressure, e.timeStamp]];
      scheduleLiveStrokeRender();
      return;
    }

    if (activeTool === 'eraser') {
      activeDrawPointerIdRef.current = e.pointerId;
      erasePathRef.current = [worldPt];
      setEraserCursor(worldPt);
      return;
    }

    if (activeTool === 'select') {
      const hit = hitTestTopElement(worldPt);
      if (hit) {
        if (e.detail >= 2 && hit.type === 'text' && !hit.locked) {
          setEditingTextId(hit.id);
          return;
        }
        if (e.shiftKey) {
          const next = selectedSet.has(hit.id)
            ? selectedIds.filter((id) => id !== hit.id)
            : [...selectedIds, hit.id];
          setSelectedIds(next);
        } else if (!selectedSet.has(hit.id)) {
          setSelectedIds([hit.id]);
        }
        if (!hit.locked) {
          dragSelectStartRef.current = worldPt;
          setDragOffset({ x: 0, y: 0 });
        }
      } else {
        setSelectedIds([]);
        setEditingTextId(null);
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const screenPt = getLocalScreenPoint(e.clientX, e.clientY);
    if (spotlightEnabled) {
      setSpotlightPos(screenPt);
    }

    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, {
        x: screenPt.x,
        y: screenPt.y,
        type: e.pointerType,
      });
    }

    if (pinchStartRef.current) {
      const touchPointers = Array.from(activePointersRef.current.values()).filter(
        (p) => p.type === 'touch',
      );
      if (touchPointers.length === 2) {
        const p1 = touchPointers[0]!;
        const p2 = touchPointers[1]!;
        const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
        const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
        const scaleRatio = dist / pinchStartRef.current.dist;
        const zoomed = zoomToPoint(
          pinchStartRef.current.camera,
          pinchStartRef.current.mid,
          pinchStartRef.current.camera.zoom * scaleRatio,
        );
        setCamera({
          zoom: zoomed.zoom,
          x: zoomed.x + (mid.x - pinchStartRef.current.mid.x),
          y: zoomed.y + (mid.y - pinchStartRef.current.mid.y),
        });
      }
      return;
    }

    if (panStartRef.current) {
      setCamera({
        ...camera,
        x: panStartRef.current.camera.x + (screenPt.x - panStartRef.current.screen.x),
        y: panStartRef.current.camera.y + (screenPt.y - panStartRef.current.screen.y),
      });
      return;
    }

    const worldPt = screenToWorld(screenPt, camera);

    if (activeTool === 'laser' && activeDrawPointerIdRef.current === e.pointerId) {
      setLaserTrail((prev) => [...prev.slice(-28), worldPt]);
      return;
    }

    if (
      (activeTool === 'rect' || activeTool === 'ellipse' || activeTool === 'arrow') &&
      activeDrawPointerIdRef.current === e.pointerId &&
      shapeDraft
    ) {
      setShapeDraft({ ...shapeDraft, end: worldPt });
      return;
    }

    if (activeTool === 'lasso' && activeDrawPointerIdRef.current === e.pointerId) {
      lassoRef.current.push(worldPt);
      setLassoPreview([...lassoRef.current]);
      return;
    }

    if (activeTool === 'eraser') {
      setEraserCursor(worldPt);
      if (activeDrawPointerIdRef.current === e.pointerId) {
        erasePathRef.current.push(worldPt);
      }
      return;
    }

    if (
      activeDrawPointerIdRef.current === e.pointerId &&
      (activeTool === 'pen' || activeTool === 'highlighter')
    ) {
      const nativeEvent = e.nativeEvent as PointerEvent;
      const coalesced =
        typeof nativeEvent.getCoalescedEvents === 'function'
          ? nativeEvent.getCoalescedEvents()
          : [nativeEvent];
      const samples = coalesced.length > 0 ? coalesced : [nativeEvent];

      for (const sample of samples) {
        const sp = getLocalScreenPoint(sample.clientX, sample.clientY);
        const wp = screenToWorld(sp, camera);
        const pressure =
          drawUsedRealPressureRef.current && Number.isFinite(sample.pressure)
            ? Math.max(0.05, Math.min(1, sample.pressure))
            : 0.5;
        drawPointsRef.current.push([wp.x, wp.y, pressure, sample.timeStamp]);
      }
      scheduleLiveStrokeRender();
      return;
    }

    if (activeTool === 'select' && dragSelectStartRef.current) {
      setDragOffset({
        x: worldPt.x - dragSelectStartRef.current.x,
        y: worldPt.y - dragSelectStartRef.current.y,
      });
    }
  };

  const finishPointerInteraction = (pointerId: number, cancelled: boolean) => {
    activePointersRef.current.delete(pointerId);

    if (activePointersRef.current.size < 2) pinchStartRef.current = null;
    if (panStartRef.current && activePointersRef.current.size === 0) panStartRef.current = null;

    if (activeDrawPointerIdRef.current === pointerId) {
      activeDrawPointerIdRef.current = null;
      if (activeTool === 'pen' || activeTool === 'highlighter') {
        const rawPoints = drawPointsRef.current;
        drawPointsRef.current = [];
        clearTransientPreview();
        if (!cancelled && rawPoints.length > 0) {
          const finalPoints =
            straightLineLock || shiftPressed
              ? applyStraightLineConstraint(rawPoints)
              : rawPoints;
          commitStroke(finalPoints, drawUsedRealPressureRef.current);
        }
      } else if (activeTool === 'eraser') {
        const path = erasePathRef.current;
        erasePathRef.current = [];
        if (!cancelled && path.length > 0) applyErasePath(path);
      } else if (activeTool === 'lasso') {
        const poly = lassoRef.current;
        lassoRef.current = [];
        setLassoPreview([]);
        if (!cancelled && poly.length >= 3) selectByLasso(poly);
      } else if (
        (activeTool === 'rect' || activeTool === 'ellipse' || activeTool === 'arrow') &&
        shapeDraft
      ) {
        const draft = shapeDraft;
        setShapeDraft(null);
        if (!cancelled) {
          const x = Math.min(draft.start.x, draft.end.x);
          const y = Math.min(draft.start.y, draft.end.y);
          const w = Math.max(80, Math.abs(draft.end.x - draft.start.x));
          const h = Math.max(48, Math.abs(draft.end.y - draft.start.y));
          addBasicShape(
            activeTool === 'rect' ? 'rounded-rect' : activeTool,
            x,
            y,
            w,
            h,
          );
        }
      }
    }

    if (dragSelectStartRef.current) {
      const offset = dragOffset;
      dragSelectStartRef.current = null;
      setDragOffset(null);
      if (!cancelled && offset && (Math.abs(offset.x) > 0.5 || Math.abs(offset.y) > 0.5)) {
        moveSelected(offset.x, offset.y);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const screenPt = getLocalScreenPoint(e.clientX, e.clientY);
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    setCamera(zoomToPoint(camera, screenPt, camera.zoom * factor));
  };

  const gridLines = useMemo(() => {
    if (!showGrid || activePage?.kind === 'fixed') return [];
    const spacing = 32;
    const topLeft = screenToWorld({ x: 0, y: 0 }, camera);
    const bottomRight = screenToWorld({ x: stageSize.width, y: stageSize.height }, camera);
    const startX = Math.floor(topLeft.x / spacing) * spacing;
    const endX = Math.ceil(bottomRight.x / spacing) * spacing;
    const startY = Math.floor(topLeft.y / spacing) * spacing;
    const endY = Math.ceil(bottomRight.y / spacing) * spacing;

    const lines: number[][] = [];
    let count = 0;
    for (let x = startX; x <= endX && count < 140; x += spacing, count++) {
      lines.push([x, startY, x, endY]);
    }
    for (let y = startY; y <= endY && count < 280; y += spacing, count++) {
      lines.push([startX, y, endX, y]);
    }
    return lines;
  }, [activePage?.kind, camera, showGrid, stageSize.height, stageSize.width]);

  const outerBg =
    activePage?.kind === 'fixed'
      ? theme === 'dark'
        ? '#121316'
        : '#e2e8f0'
      : theme === 'dark'
        ? '#1b1c1e'
        : '#ffffff';

  const gridColor = theme === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.08)';

  const cursorClass =
    spacePressed || activeTool === 'hand'
      ? 'cursor-grab active:cursor-grabbing'
      : activeTool === 'eraser'
        ? 'cursor-none'
        : activeTool === 'text'
          ? 'cursor-text'
          : activeTool === 'select'
            ? 'cursor-default'
            : 'cursor-crosshair';

  const textEditorScreenPos = editingTextEl
    ? worldToScreen({ x: editingTextEl.transform.x, y: editingTextEl.transform.y }, camera)
    : null;

  // Suppress unused import warning check
  void getElementBBox;

  return (
    <div
      ref={containerRef}
      data-testid="ink-canvas-surface"
      role="application"
      aria-label="Interactive drawing canvas"
      className={`relative h-full w-full select-none overflow-hidden ${cursorClass}`}
      style={{ touchAction: 'none', backgroundColor: outerBg }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPointerInteraction(e.pointerId, false)}
      onPointerCancel={(e) => finishPointerInteraction(e.pointerId, true)}
      onLostPointerCapture={(e) => finishPointerInteraction(e.pointerId, false)}
      onPointerLeave={() => {
        setEraserCursor(null);
        setSpotlightPos(null);
      }}
      onWheel={handleWheel}
    >
      <Stage
        width={stageSize.width}
        height={stageSize.height}
        x={camera.x}
        y={camera.y}
        scaleX={camera.zoom}
        scaleY={camera.zoom}
        pixelRatio={dpr}
      >
        {/* Layer 0: Paper Sheet / PDF Background / Infinite Grid */}
        <Layer listening={false}>
          {activePage?.kind === 'fixed' && (
            <PaperBackgroundLayer page={activePage} pdfDataUrl={pdfDataUrl} />
          )}
          {gridLines.map((pts, idx) => (
            <Line
              key={idx}
              points={pts}
              stroke={gridColor}
              strokeWidth={1 / camera.zoom}
              listening={false}
              perfectDrawEnabled={false}
            />
          ))}
        </Layer>

        {/* Layer 1: Committed Vector Ink, Text, Images & Shapes */}
        <Layer listening={false}>
          {visibleElements.map((el) => {
            const isSel = selectedSet.has(el.id);
            if (el.type === 'stroke') {
              return (
                <CommittedStrokeNode
                  key={el.id}
                  stroke={el}
                  selected={isSel}
                  dragOffset={dragOffset}
                />
              );
            }
            if (el.type === 'text') {
              return (
                <TextElementNode
                  key={el.id}
                  el={el}
                  selected={isSel}
                  hiddenForEdit={el.id === editingTextId}
                  dragOffset={dragOffset}
                />
              );
            }
            if (el.type === 'image') {
              return (
                <AssetImageNode
                  key={el.id}
                  el={el}
                  selected={isSel}
                  dragOffset={dragOffset}
                />
              );
            }
            if (el.type === 'shape') {
              return (
                <ShapeElementNode
                  key={el.id}
                  el={el}
                  selected={isSel}
                  dragOffset={dragOffset}
                />
              );
            }
            return null;
          })}
        </Layer>

        {/* Layer 2: Transient Live Ink, Lasso, Shape Draft, Laser Trail & Eraser Cursor */}
        <Layer ref={liveLayerRef} listening={false}>
          <Path
            ref={liveStrokePathRef}
            data=""
            fill={inkColor}
            opacity={inkOpacity}
            listening={false}
            perfectDrawEnabled={false}
          />
          {lassoPreview.length >= 2 && (
            <Line
              points={lassoPreview.flatMap((p) => [p.x, p.y])}
              stroke="#60a5fa"
              strokeWidth={1.5 / camera.zoom}
              dash={[6 / camera.zoom, 4 / camera.zoom]}
              fill="rgba(59, 130, 246, 0.1)"
              closed
              listening={false}
            />
          )}
          {shapeDraft && (
            <Rect
              x={Math.min(shapeDraft.start.x, shapeDraft.end.x)}
              y={Math.min(shapeDraft.start.y, shapeDraft.end.y)}
              width={Math.abs(shapeDraft.end.x - shapeDraft.start.x)}
              height={Math.abs(shapeDraft.end.y - shapeDraft.start.y)}
              stroke={inkColor}
              strokeWidth={2 / camera.zoom}
              dash={[6 / camera.zoom, 4 / camera.zoom]}
              fill="rgba(37, 99, 235, 0.1)"
              listening={false}
            />
          )}
          {laserTrail.length >= 2 && (
            <Line
              points={laserTrail.flatMap((p) => [p.x, p.y])}
              stroke="#ef4444"
              strokeWidth={5 / camera.zoom}
              lineCap="round"
              lineJoin="round"
              shadowColor="#f97316"
              shadowBlur={14}
              opacity={0.9}
              listening={false}
            />
          )}
          {activeTool === 'eraser' && eraserCursor && (
            <Circle
              x={eraserCursor.x}
              y={eraserCursor.y}
              radius={eraserRadius}
              stroke={theme === 'dark' ? '#f8fafc' : '#0f172a'}
              strokeWidth={1.5 / camera.zoom}
              fill="rgba(239, 68, 68, 0.14)"
              listening={false}
            />
          )}
        </Layer>
      </Stage>

      {/* Inline Text Editor Overlay */}
      {editingTextEl && textEditorScreenPos && (
        <textarea
          autoFocus
          aria-label="Edit canvas text"
          data-testid="canvas-text-editor"
          defaultValue={editingTextEl.content}
          onBlur={(e) => {
            const val = e.target.value.trim();
            if (val) updateTextContent(editingTextEl.id, e.target.value);
            setEditingTextId(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setEditingTextId(null);
            }
          }}
          style={{
            position: 'absolute',
            left: textEditorScreenPos.x,
            top: textEditorScreenPos.y,
            width: Math.max(180, editingTextEl.transform.width * camera.zoom),
            minHeight: Math.max(40, editingTextEl.transform.height * camera.zoom),
            fontSize: `${editingTextEl.fontSize * camera.zoom}px`,
            color: editingTextEl.style.strokeColor,
            lineHeight: editingTextEl.lineHeight,
          }}
          className="z-30 resize rounded border border-[var(--accent-primary)] bg-black/70 p-1.5 font-sans outline-none"
        />
      )}

      {/* Teaching Mode Spotlight Overlay */}
      {spotlightEnabled && spotlightPos && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-20"
          style={{
            background: `radial-gradient(circle 130px at ${spotlightPos.x}px ${spotlightPos.y}px, transparent 0%, rgba(0, 0, 0, 0.72) 100%)`,
          }}
        />
      )}
    </div>
  );
}
