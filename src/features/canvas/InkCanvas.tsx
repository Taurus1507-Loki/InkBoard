import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Konva from 'konva';
import { Circle, Layer, Line, Path, Rect, Stage } from 'react-konva';
import {
  INK_PRESETS,
  applyStraightLineConstraint,
  clampDpr,
  getStrokeSvgPath,
  hitTestStroke,
  screenToWorld,
  zoomToPoint,
} from '@/core/geometry';
import type { CanvasElement, Point2D, StrokeElement, StrokePoint } from '@/core/model';
import { useThemeStore } from '@/app/themeStore';
import { useCanvasStore } from './canvasStore';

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

export function InkCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const liveStrokePathRef = useRef<Konva.Path | null>(null);
  const liveLayerRef = useRef<Konva.Layer | null>(null);

  const [stageSize, setStageSize] = useState({ width: 1024, height: 700 });
  const [spacePressed, setSpacePressed] = useState(false);
  const [shiftPressed, setShiftPressed] = useState(false);
  const [eraserCursor, setEraserCursor] = useState<Point2D | null>(null);
  const [dragOffset, setDragOffset] = useState<Point2D | null>(null);
  const [lastPointerType, setLastPointerType] = useState<string>('mouse');

  const theme = useThemeStore((s) => s.theme);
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
  const camera = useCanvasStore((s) => s.camera);

  const setCamera = useCanvasStore((s) => s.setCamera);
  const setSelectedIds = useCanvasStore((s) => s.setSelectedIds);
  const commitStroke = useCanvasStore((s) => s.commitStroke);
  const applyErasePath = useCanvasStore((s) => s.applyErasePath);
  const moveSelected = useCanvasStore((s) => s.moveSelected);

  // Refs for zero-rerender 60 Hz pointer tracking
  const activePointersRef = useRef<Map<number, { x: number; y: number; type: string }>>(new Map());
  const activeDrawPointerIdRef = useRef<number | null>(null);
  const drawPointsRef = useRef<StrokePoint[]>([]);
  const drawUsedRealPressureRef = useRef(false);
  const erasePathRef = useRef<Point2D[]>([]);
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
    () => elements.filter((el) => el.pageId === activePageId && el.visible),
    [elements, activePageId],
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const dpr = useMemo(
    () => clampDpr(typeof window !== 'undefined' ? window.devicePixelRatio : 1),
    [],
  );

  // Observe container resize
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

  // Track Spacebar pan & Shift straight-line modifier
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
  }, [inkColor, inkOpacity, inkPreset, inkSize, inkSmoothing, shiftPressed, simulatePressure, straightLineLock]);

  const getLocalScreenPoint = (clientX: number, clientY: number): Point2D => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: clientX, y: clientY };
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const screenPt = getLocalScreenPoint(e.clientX, e.clientY);
    activePointersRef.current.set(e.pointerId, {
      x: screenPt.x,
      y: screenPt.y,
      type: e.pointerType,
    });
    setLastPointerType(e.pointerType || 'mouse');

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic PointerEvents without active capture support
    }

    if (e.pointerType === 'pen') {
      lastPenTimeRef.current = Date.now();
    }

    // Two-finger touch pan & pinch-zoom
    const touchPointers = Array.from(activePointersRef.current.values()).filter(
      (p) => p.type === 'touch',
    );
    if (touchPointers.length === 2) {
      // Cancel any uncommitted touch stroke immediately
      activeDrawPointerIdRef.current = null;
      drawPointsRef.current = [];
      erasePathRef.current = [];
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

    // Best-effort palm rejection: ignore touch when pen is active or within 350ms cooldown,
    // or when user turned off Finger Drawing for ink/eraser tools.
    if (e.pointerType === 'touch') {
      const penActive =
        Array.from(activePointersRef.current.values()).some((p) => p.type === 'pen') ||
        Date.now() - lastPenTimeRef.current < 350;
      if (penActive) return;
      if (
        !fingerDrawingEnabled &&
        (activeTool === 'pen' || activeTool === 'highlighter' || activeTool === 'eraser')
      ) {
        // Fallback to single-finger pan when finger drawing is disabled
        panStartRef.current = { screen: screenPt, camera: { x: camera.x, y: camera.y } };
        return;
      }
    }

    // Middle mouse button, Spacebar, or Hand tool -> Pan
    if (e.button === 1 || spacePressed || activeTool === 'hand') {
      panStartRef.current = { screen: screenPt, camera: { x: camera.x, y: camera.y } };
      return;
    }

    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const worldPt = screenToWorld(screenPt, camera);

    if (activeTool === 'pen' || activeTool === 'highlighter') {
      activeDrawPointerIdRef.current = e.pointerId;
      const hasRealPressure =
        e.pointerType === 'pen' && Number.isFinite(e.pressure) && e.pressure > 0 && e.pressure !== 0.5;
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
      // Hit-test topmost stroke
      let hit: CanvasElement | null = null;
      for (let i = visibleElements.length - 1; i >= 0; i--) {
        const el = visibleElements[i]!;
        if (el.type === 'stroke' && hitTestStroke(el, worldPt, 10 / camera.zoom)) {
          hit = el;
          break;
        }
      }

      if (hit) {
        if (e.shiftKey) {
          const next = selectedSet.has(hit.id)
            ? selectedIds.filter((id) => id !== hit!.id)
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
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const screenPt = getLocalScreenPoint(e.clientX, e.clientY);
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, {
        x: screenPt.x,
        y: screenPt.y,
        type: e.pointerType,
      });
    }

    // Two-finger pinch zoom & pan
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

    if (activeTool === 'eraser') {
      const worldPt = screenToWorld(screenPt, camera);
      setEraserCursor(worldPt);
      if (activeDrawPointerIdRef.current === e.pointerId) {
        erasePathRef.current.push(worldPt);
      }
      return;
    }

    if (activeDrawPointerIdRef.current === e.pointerId && (activeTool === 'pen' || activeTool === 'highlighter')) {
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
      const worldPt = screenToWorld(screenPt, camera);
      setDragOffset({
        x: worldPt.x - dragSelectStartRef.current.x,
        y: worldPt.y - dragSelectStartRef.current.y,
      });
    }
  };

  const finishPointerInteraction = (pointerId: number, cancelled: boolean) => {
    activePointersRef.current.delete(pointerId);

    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (panStartRef.current && activePointersRef.current.size === 0) {
      panStartRef.current = null;
    }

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
        if (!cancelled && path.length > 0) {
          applyErasePath(path);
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
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      setCamera(zoomToPoint(camera, screenPt, camera.zoom * factor));
    }
  };

  // Compute grid lines only within visible world viewport
  const gridLines = useMemo(() => {
    if (!showGrid) return [];
    const spacing = 32;
    const topLeft = screenToWorld({ x: 0, y: 0 }, camera);
    const bottomRight = screenToWorld({ x: stageSize.width, y: stageSize.height }, camera);
    const startX = Math.floor(topLeft.x / spacing) * spacing;
    const endX = Math.ceil(bottomRight.x / spacing) * spacing;
    const startY = Math.floor(topLeft.y / spacing) * spacing;
    const endY = Math.ceil(bottomRight.y / spacing) * spacing;

    const lines: number[][] = [];
    const maxLines = 160;
    let count = 0;
    for (let x = startX; x <= endX && count < maxLines; x += spacing, count++) {
      lines.push([x, startY, x, endY]);
    }
    for (let y = startY; y <= endY && count < maxLines * 2; y += spacing, count++) {
      lines.push([startX, y, endX, y]);
    }
    return lines;
  }, [camera, showGrid, stageSize.height, stageSize.width]);

  const cursorClass =
    spacePressed || activeTool === 'hand'
      ? 'cursor-grab active:cursor-grabbing'
      : activeTool === 'eraser'
        ? 'cursor-none'
        : activeTool === 'select'
          ? 'cursor-default'
          : 'cursor-crosshair';

  const bgColor = theme === 'dark' ? '#1b1c1e' : '#ffffff';
  const gridColor = theme === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.08)';

  return (
    <div
      ref={containerRef}
      data-testid="ink-canvas-surface"
      data-pointer-type={lastPointerType}
      role="application"
      aria-label="Interactive drawing canvas"
      className={`relative h-full w-full select-none overflow-hidden ${cursorClass}`}
      style={{ touchAction: 'none', backgroundColor: bgColor }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPointerInteraction(e.pointerId, false)}
      onPointerCancel={(e) => finishPointerInteraction(e.pointerId, true)}
      onLostPointerCapture={(e) => finishPointerInteraction(e.pointerId, false)}
      onPointerLeave={() => setEraserCursor(null)}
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
        {/* Layer 0: Optional Grid */}
        <Layer listening={false}>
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

        {/* Layer 1: Committed Vector Elements */}
        <Layer listening={false}>
          {visibleElements.map((el) =>
            el.type === 'stroke' ? (
              <CommittedStrokeNode
                key={el.id}
                stroke={el}
                selected={selectedSet.has(el.id)}
                dragOffset={dragOffset}
              />
            ) : null,
          )}
        </Layer>

        {/* Layer 2: Dedicated 60 Hz Transient Live Preview & Eraser Cursor */}
        <Layer ref={liveLayerRef} listening={false}>
          <Path
            ref={liveStrokePathRef}
            data=""
            fill={inkColor}
            opacity={inkOpacity}
            listening={false}
            perfectDrawEnabled={false}
          />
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
    </div>
  );
}
