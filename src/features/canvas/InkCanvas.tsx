import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Konva from 'konva';
import {
  Arrow,
  Circle,
  Ellipse,
  Group,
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
  SceneSpatialIndex,
  applyStraightLineConstraint,
  buildTextDecoration,
  clampDpr,
  computeConnectorPoints,
  computeContinuousPageLayout,
  computeSmartSnap,
  findNearestPort,
  findSheetAtWorldPoint,
  getElementBBox,
  getStrokeSvgPath,
  hitTestBoxElement,
  hitTestConnector,
  hitTestPdfTextBlocks,
  hitTestStroke,
  isCanvasLight,
  measureFreeFlowText,
  resolveAdaptiveColor,
  resolveConnectorEndpoints,
  screenToWorld,
  snapValueToGrid,
  worldToScreen,
  worldToSheetLocal,
  zoomToPoint,
  type PageSheetRect,
  type PdfTextBlock,
  type SnapGuide,
} from '@/core/geometry';
import type {
  CanvasElement,
  CodeDiagramElement,
  ConnectorBinding,
  ConnectorElement,
  FrameElement,
  ImageElement,
  Page,
  Point2D,
  ShapeElement,
  ShapeKind,
  StrokeElement,
  StrokePoint,
  TextElement,
} from '@/core/model';
import { useThemeStore } from '@/app/themeStore';
import { getAssetBlob } from '@/storage/local/assetRepository';
import {
  extractPdfPageTextBlocks,
  renderPdfPageToDataUrl,
} from '@/features/notebooks/pdfService';
import { useCanvasStore } from './canvasStore';
import { registerActiveTextDraftBridge } from './textEditorBridge';
import { RadialToolMeter } from './RadialToolMeter';
import {
  RADIAL_DEAD_ZONE,
  RADIAL_FIGURE_SUBS,
  RADIAL_OUTER_R,
  RADIAL_SLICES,
  computeColorSubIndex,
  computeFigureSubIndex,
  computeRadialSliceIndex,
  getRadialColorSubs,
  isPenSideButtonHeld,
  isRadialTriggerPointerDown,
} from './radialMenuConfig';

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
  const x = el.transform.x + dx;
  const y = el.transform.y + dy;
  const { width, height, rotation } = el.transform;

  return (
    <Group
      x={x + width / 2}
      y={y + height / 2}
      offsetX={width / 2}
      offsetY={height / 2}
      rotation={rotation}
      listening={false}
    >
      {img && (
        <KonvaImage
          image={img}
          x={0}
          y={0}
          width={width}
          height={height}
          opacity={el.style.opacity}
          listening={false}
        />
      )}
      {selected && (
        <Rect
          x={-3}
          y={-3}
          width={width + 6}
          height={height + 6}
          stroke="#3b82f6"
          strokeWidth={1.5}
          dash={[5, 4]}
          listening={false}
        />
      )}
    </Group>
  );
});

const CommittedStrokeNode = React.memo(function CommittedStrokeNode({
  stroke,
  selected,
  dragOffset,
  lightCanvas,
}: {
  stroke: StrokeElement;
  selected: boolean;
  dragOffset: Point2D | null;
  lightCanvas: boolean;
}) {
  const pathData = useMemo(
    () => getStrokeSvgPath(stroke.points, stroke.strokeOptions),
    [stroke.points, stroke.strokeOptions],
  );
  const dx = selected && dragOffset ? dragOffset.x : 0;
  const dy = selected && dragOffset ? dragOffset.y : 0;
  const effectiveColor = resolveAdaptiveColor(stroke.style.strokeColor, lightCanvas);

  return (
    <>
      <Path
        data={pathData}
        x={dx}
        y={dy}
        fill={effectiveColor}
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
  lightCanvas,
  maxPageWidth,
}: {
  el: TextElement;
  selected: boolean;
  hiddenForEdit: boolean;
  dragOffset: Point2D | null;
  lightCanvas: boolean;
  maxPageWidth?: number;
}) {
  if (hiddenForEdit) return null;
  const dx = selected && dragOffset ? dragOffset.x : 0;
  const dy = selected && dragOffset ? dragOffset.y : 0;
  const effectiveColor = resolveAdaptiveColor(el.style.strokeColor, lightCanvas);
  const x = el.transform.x + dx;
  const y = el.transform.y + dy;
  const rawWidth = Math.max(40, el.transform.width);
  const width = maxPageWidth !== undefined ? Math.min(rawWidth, maxPageWidth) : rawWidth;
  const height = Math.max(28, el.transform.height);
  const isBold = el.fontWeight >= 600;
  const isItalic = Boolean(el.italic);
  const konvaFontStyle =
    isBold && isItalic ? 'bold italic' : isBold ? 'bold' : isItalic ? 'italic' : 'normal';
  const hasHighlight = Boolean(el.style.fillColor && el.style.fillColor !== 'transparent');

  return (
    <Group
      x={x + width / 2}
      y={y + height / 2}
      offsetX={width / 2}
      offsetY={height / 2}
      rotation={el.transform.rotation}
      listening={false}
    >
      {hasHighlight && (
        <Rect
          x={0}
          y={0}
          width={width}
          height={height}
          fill={el.style.fillColor}
          cornerRadius={6}
          opacity={el.style.opacity}
          listening={false}
        />
      )}
      <KonvaText
        x={0}
        y={0}
        width={width}
        padding={6}
        wrap="word"
        text={el.content}
        fontFamily={el.fontFamily}
        fontSize={el.fontSize}
        fontStyle={konvaFontStyle}
        textDecoration={buildTextDecoration(el.underline, el.strikethrough)}
        letterSpacing={el.letterSpacing ?? 0}
        lineHeight={el.lineHeight}
        align={el.align}
        fill={effectiveColor}
        opacity={el.style.opacity}
        listening={false}
      />
      {selected && (
        <Rect
          x={-4}
          y={-4}
          width={width + 8}
          height={height + 8}
          stroke={el.locked ? '#f59e0b' : '#3b82f6'}
          strokeWidth={1.5}
          dash={[5, 4]}
          cornerRadius={4}
          listening={false}
        />
      )}
    </Group>
  );
});

const CodeDiagramElementNode = React.memo(function CodeDiagramElementNode({
  el,
  selected,
  dragOffset,
}: {
  el: CodeDiagramElement;
  selected: boolean;
  dragOffset: Point2D | null;
}) {
  const svgUrl = useMemo(() => {
    if (!el.lastValidSvg) return null;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(el.lastValidSvg)}`;
  }, [el.lastValidSvg]);
  const svgImg = useHtmlImage(svgUrl);

  const dx = selected && dragOffset ? dragOffset.x : 0;
  const dy = selected && dragOffset ? dragOffset.y : 0;
  const x = el.transform.x + dx;
  const y = el.transform.y + dy;

  return (
    <>
      <Rect
        x={x}
        y={y}
        width={el.transform.width}
        height={el.transform.height}
        fill={el.style.fillColor || '#16181d'}
        stroke={selected ? '#60a5fa' : el.style.strokeColor}
        strokeWidth={selected ? 2 : 1.5}
        cornerRadius={10}
        listening={false}
      />
      <KonvaText
        x={x + 12}
        y={y + 8}
        text={`Mermaid (${el.theme}) · Double-click to edit`}
        fontSize={11}
        fill="#94a3b8"
        listening={false}
      />
      <Rect
        x={x + 8}
        y={y + 26}
        width={Math.max(40, el.transform.width - 16)}
        height={Math.max(40, el.transform.height - 34)}
        fill="#f8fafc"
        cornerRadius={6}
        listening={false}
      />
      {svgImg && (
        <KonvaImage
          image={svgImg}
          x={x + 14}
          y={y + 30}
          width={Math.max(32, el.transform.width - 28)}
          height={Math.max(32, el.transform.height - 42)}
          listening={false}
        />
      )}
    </>
  );
});

const FrameElementNode = React.memo(function FrameElementNode({
  el,
  selected,
  dragOffset,
}: {
  el: FrameElement;
  selected: boolean;
  dragOffset: Point2D | null;
}) {
  const dx = selected && dragOffset ? dragOffset.x : 0;
  const dy = selected && dragOffset ? dragOffset.y : 0;
  const x = el.transform.x + dx;
  const y = el.transform.y + dy;
  return (
    <>
      <Rect
        x={x}
        y={y}
        width={el.transform.width}
        height={el.transform.height}
        fill={el.style.fillColor}
        stroke={selected ? '#3b82f6' : el.style.strokeColor}
        strokeWidth={selected ? 2 : el.style.strokeWidth}
        dash={el.style.dash ?? [6, 4]}
        cornerRadius={el.style.cornerRadius ?? 12}
        listening={false}
      />
      <KonvaText
        x={x + 12}
        y={y + 8}
        text={el.title}
        fontSize={12}
        fontStyle="bold"
        fill="#94a3b8"
        listening={false}
      />
    </>
  );
});

const ShapeElementNode = React.memo(function ShapeElementNode({
  el,
  selected,
  hiddenLabelForEdit,
  dragOffset,
  showPorts,
  lightCanvas,
}: {
  el: ShapeElement;
  selected: boolean;
  hiddenLabelForEdit?: boolean;
  dragOffset: Point2D | null;
  showPorts: boolean;
  lightCanvas: boolean;
}) {
  const svgUrl = useMemo(() => {
    if (!el.customSvg) return null;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(el.customSvg)}`;
  }, [el.customSvg]);
  const svgImg = useHtmlImage(svgUrl);

  const dx = selected && dragOffset ? dragOffset.x : 0;
  const dy = selected && dragOffset ? dragOffset.y : 0;
  const x = el.transform.x + dx;
  const y = el.transform.y + dy;
  const { width, height, rotation } = el.transform;

  const effectiveStroke = resolveAdaptiveColor(el.style.strokeColor, lightCanvas);
  const rawLabelColor = el.textColor ?? (el.shapeKind === 'sticky' ? '#1e293b' : '#f8fafc');
  const effectiveLabelColor =
    el.shapeKind === 'sticky'
      ? '#1e293b'
      : resolveAdaptiveColor(rawLabelColor, lightCanvas);

  const commonProps = {
    fill: el.style.fillColor,
    stroke: effectiveStroke,
    strokeWidth: el.style.strokeWidth,
    dash: el.style.dash,
    opacity: el.style.opacity,
    shadowBlur: el.style.shadowBlur ?? 0,
    shadowColor: el.style.shadowColor ?? 'rgba(0,0,0,0.45)',
    listening: false,
  };

  let shapeBody: React.ReactNode;
  if (el.shapeKind === 'ellipse') {
    shapeBody = (
      <Ellipse
        x={width / 2}
        y={height / 2}
        radiusX={width / 2}
        radiusY={height / 2}
        {...commonProps}
      />
    );
  } else if (el.shapeKind === 'diamond') {
    shapeBody = (
      <Line
        points={[width / 2, 0, width, height / 2, width / 2, height, 0, height / 2]}
        closed
        {...commonProps}
      />
    );
  } else if (el.shapeKind === 'triangle') {
    shapeBody = <Line points={[width / 2, 0, width, height, 0, height]} closed {...commonProps} />;
  } else if (el.shapeKind === 'cylinder') {
    const ry = Math.min(12, height * 0.2);
    shapeBody = (
      <>
        <Rect x={0} y={ry} width={width} height={Math.max(10, height - ry * 2)} {...commonProps} />
        <Ellipse x={width / 2} y={height - ry} radiusX={width / 2} radiusY={ry} {...commonProps} />
        <Ellipse x={width / 2} y={ry} radiusX={width / 2} radiusY={ry} {...commonProps} />
      </>
    );
  } else if (el.shapeKind === 'cloud') {
    const d = `M ${width * 0.25} ${height * 0.78} C ${width * 0.05} ${height * 0.78}, ${width * 0.05} ${height * 0.38}, ${width * 0.25} ${height * 0.36} C ${width * 0.3} ${height * 0.1}, ${width * 0.65} ${height * 0.08}, ${width * 0.72} ${height * 0.32} C ${width * 0.94} ${height * 0.32}, ${width * 0.96} ${height * 0.78}, ${width * 0.75} ${height * 0.78} Z`;
    shapeBody = <Path data={d} {...commonProps} />;
  } else if (el.shapeKind === 'line') {
    shapeBody = <Line points={[0, height / 2, width, height / 2]} {...commonProps} />;
  } else if (el.shapeKind === 'arrow') {
    shapeBody = (
      <Arrow
        points={[0, height / 2, width, height / 2]}
        stroke={effectiveStroke}
        fill={effectiveStroke}
        strokeWidth={Math.max(2, el.style.strokeWidth)}
        pointerLength={10}
        pointerWidth={10}
        opacity={el.style.opacity}
        listening={false}
      />
    );
  } else if (el.shapeKind === 'swimlane') {
    shapeBody = (
      <>
        <Rect x={0} y={0} width={width} height={height} cornerRadius={8} {...commonProps} />
        <Line points={[0, 32, width, 32]} stroke={effectiveStroke} strokeWidth={1} listening={false} />
      </>
    );
  } else {
    shapeBody = (
      <Rect
        x={0}
        y={0}
        width={width}
        height={height}
        cornerRadius={el.style.cornerRadius ?? (el.shapeKind === 'rectangle' ? 2 : 10)}
        {...commonProps}
      />
    );
  }

  return (
    <Group
      x={x + width / 2}
      y={y + height / 2}
      offsetX={width / 2}
      offsetY={height / 2}
      rotation={rotation}
      listening={false}
    >
      {shapeBody}
      {svgImg && (
        <KonvaImage
          image={svgImg}
          x={width / 2 - 20}
          y={8}
          width={40}
          height={40}
          listening={false}
        />
      )}
      {!hiddenLabelForEdit && el.shapeKind === 'sticky' ? (
        <KonvaText
          x={12}
          y={12}
          width={Math.max(24, width - 24)}
          height={Math.max(20, height - 24)}
          text={el.label || 'Click to write...'}
          fontSize={el.fontSize ?? 16}
          fontFamily="'Excalifont', 'Segoe Print', cursive"
          lineHeight={1.4}
          wrap="word"
          align="left"
          fill={el.label ? effectiveLabelColor : 'rgba(30, 41, 59, 0.38)'}
          listening={false}
        />
      ) : (
        !hiddenLabelForEdit &&
        el.label && (
          <KonvaText
            x={8}
            y={el.shapeKind === 'swimlane' ? 8 : svgImg ? 52 : height / 2 - 14}
            width={Math.max(20, width - 16)}
            text={el.label}
            fontSize={el.fontSize ?? 13}
            fontFamily="Inter, system-ui, sans-serif"
            fontStyle="500"
            wrap="word"
            align={el.shapeKind === 'swimlane' ? 'left' : 'center'}
            fill={effectiveLabelColor}
            listening={false}
          />
        )
      )}
      {showPorts && (
        <>
          <Circle x={width / 2} y={0} radius={4} fill="#38bdf8" listening={false} />
          <Circle x={width} y={height / 2} radius={4} fill="#38bdf8" listening={false} />
          <Circle x={width / 2} y={height} radius={4} fill="#38bdf8" listening={false} />
          <Circle x={0} y={height / 2} radius={4} fill="#38bdf8" listening={false} />
        </>
      )}
      {selected && (
        <Rect
          x={-4}
          y={-4}
          width={width + 8}
          height={height + 8}
          stroke={el.locked ? '#f59e0b' : '#3b82f6'}
          strokeWidth={1.5}
          dash={[5, 4]}
          listening={false}
        />
      )}
    </Group>
  );
});

const ConnectorElementNode = React.memo(function ConnectorElementNode({
  el,
  elementsById,
  selected,
  dragOffset,
  lightCanvas,
}: {
  el: ConnectorElement;
  elementsById: Map<string, CanvasElement>;
  selected: boolean;
  dragOffset: Point2D | null;
  lightCanvas: boolean;
}) {
  const resolved = resolveConnectorEndpoints(el, elementsById);
  const dx = selected && !el.locked && dragOffset ? dragOffset.x : 0;
  const dy = selected && !el.locked && dragOffset ? dragOffset.y : 0;
  const start = el.startBinding.elementId
    ? resolved.start
    : { x: resolved.start.x + dx, y: resolved.start.y + dy };
  const end = el.endBinding.elementId
    ? resolved.end
    : { x: resolved.end.x + dx, y: resolved.end.y + dy };
  const waypoints =
    dx || dy ? el.waypoints.map((pt) => ({ x: pt.x + dx, y: pt.y + dy })) : el.waypoints;
  const pts = computeConnectorPoints(start, end, el.routing, waypoints);
  const flatPts = pts.flatMap((p) => [p.x, p.y]);
  const mid = pts[Math.floor(pts.length / 2)] ?? {
    x: (start.x + end.x) / 2,
    y: (start.y + end.y) / 2,
  };
  const strokeColor = selected
    ? '#60a5fa'
    : resolveAdaptiveColor(el.style.strokeColor, lightCanvas);

  return (
    <>
      {el.endArrow !== 'none' ? (
        <Arrow
          points={flatPts}
          stroke={strokeColor}
          fill={strokeColor}
          strokeWidth={selected ? el.style.strokeWidth + 1 : el.style.strokeWidth}
          dash={el.style.dash}
          pointerLength={10}
          pointerWidth={8}
          opacity={el.style.opacity}
          listening={false}
        />
      ) : (
        <Line
          points={flatPts}
          stroke={strokeColor}
          strokeWidth={selected ? el.style.strokeWidth + 1 : el.style.strokeWidth}
          dash={el.style.dash}
          opacity={el.style.opacity}
          listening={false}
        />
      )}
      {el.label && (
        <>
          <Rect
            x={mid.x - 36}
            y={mid.y - 11}
            width={72}
            height={20}
            fill="#1e2025"
            cornerRadius={4}
            opacity={0.85}
            listening={false}
          />
          <KonvaText
            x={mid.x - 36}
            y={mid.y - 7}
            width={72}
            text={el.label}
            align="center"
            fontSize={11}
            fill="#e2e8f0"
            listening={false}
          />
        </>
      )}
    </>
  );
});

const pdfPageUrlCache = new Map<string, string>();
const pdfHtmlImageCache = new Map<string, HTMLImageElement>();

function samplePdfBlockBgSync(
  pdfAssetId: string | null | undefined,
  pdfPageIndex: number | null | undefined,
  block: { x: number; y: number; width: number; height: number },
  pageWidth: number,
  pageHeight: number,
  fallbackColor = '#ffffff',
): { maskColor: string; inkColor: string } {
  const defaultResult = { maskColor: fallbackColor, inkColor: '#0f172a' };
  if (!pdfAssetId || typeof pdfPageIndex !== 'number' || typeof document === 'undefined') {
    return defaultResult;
  }
  const img = pdfHtmlImageCache.get(`${pdfAssetId}:${pdfPageIndex}`);
  if (!img || !img.complete || img.naturalWidth === 0 || img.naturalHeight === 0) {
    return defaultResult;
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return defaultResult;
    ctx.drawImage(img, 0, 0);
    const sx = img.naturalWidth / Math.max(1, pageWidth);
    const sy = img.naturalHeight / Math.max(1, pageHeight);
    const pts = [
      { x: Math.max(0, Math.min(img.naturalWidth - 1, Math.round((block.x - 2) * sx))), y: Math.max(0, Math.min(img.naturalHeight - 1, Math.round((block.y - 2) * sy))) },
      { x: Math.max(0, Math.min(img.naturalWidth - 1, Math.round((block.x + block.width + 2) * sx))), y: Math.max(0, Math.min(img.naturalHeight - 1, Math.round((block.y - 2) * sy))) },
      { x: Math.max(0, Math.min(img.naturalWidth - 1, Math.round((block.x - 2) * sx))), y: Math.max(0, Math.min(img.naturalHeight - 1, Math.round((block.y + block.height + 2) * sy))) },
      { x: Math.max(0, Math.min(img.naturalWidth - 1, Math.round((block.x + block.width + 2) * sx))), y: Math.max(0, Math.min(img.naturalHeight - 1, Math.round((block.y + block.height + 2) * sy))) },
    ];
    let r = 0;
    let g = 0;
    let b = 0;
    for (const pt of pts) {
      const d = ctx.getImageData(pt.x, pt.y, 1, 1).data;
      r += d[0] ?? 255;
      g += d[1] ?? 255;
      b += d[2] ?? 255;
    }
    const rr = Math.round(r / pts.length);
    const gg = Math.round(g / pts.length);
    const bb = Math.round(b / pts.length);
    const maskColor = `#${[rr, gg, bb].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    const lum = (0.299 * rr + 0.587 * gg + 0.114 * bb) / 255;
    return { maskColor, inkColor: lum < 0.45 ? '#f8fafc' : '#0f172a' };
  } catch {
    return defaultResult;
  }
}

function usePdfPageDataUrl(
  pdfAssetId?: string | null,
  pdfPageIndex?: number | null,
): string | null {
  const cacheKey =
    pdfAssetId && typeof pdfPageIndex === 'number' ? `${pdfAssetId}:${pdfPageIndex}` : null;
  const [url, setUrl] = useState<string | null>(() =>
    cacheKey ? (pdfPageUrlCache.get(cacheKey) ?? null) : null,
  );

  useEffect(() => {
    if (!cacheKey || !pdfAssetId || typeof pdfPageIndex !== 'number') {
      setUrl(null);
      return;
    }
    const cached = pdfPageUrlCache.get(cacheKey);
    if (cached) {
      setUrl(cached);
      return;
    }
    let cancelled = false;
    void renderPdfPageToDataUrl(pdfAssetId, pdfPageIndex, 1.5).then((rendered) => {
      if (rendered) pdfPageUrlCache.set(cacheKey, rendered);
      if (!cancelled) setUrl(rendered);
    });
    return () => {
      cancelled = true;
    };
  }, [cacheKey, pdfAssetId, pdfPageIndex]);

  return url;
}

const PaperBackgroundLayer = React.memo(function PaperBackgroundLayer({
  page,
  isActive,
}: {
  page: Page;
  isActive?: boolean;
}) {
  const pdfDataUrl = usePdfPageDataUrl(page.pdfAssetId, page.pdfPageIndex);
  const pdfImg = useHtmlImage(pdfDataUrl);
  useEffect(() => {
    if (pdfImg && page.pdfAssetId && typeof page.pdfPageIndex === 'number') {
      pdfHtmlImageCache.set(`${page.pdfAssetId}:${page.pdfPageIndex}`, pdfImg);
    }
  }, [pdfImg, page.pdfAssetId, page.pdfPageIndex]);
  const isDark = page.backgroundColor === '#1b1c1e';
  const lineColor = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.12)';
  const dotColor = isDark ? 'rgba(255,255,255,0.24)' : 'rgba(15,23,42,0.20)';
  const accentMargin = isDark ? 'rgba(245,158,11,0.38)' : 'rgba(239,68,68,0.35)';

  const patternElements = useMemo(() => {
    if (page.pdfAssetId) return null;
    const spacing = 32;
    const nodes: React.ReactNode[] = [];
    if (page.template === 'ruled' || page.template === 'dark-ruled') {
      for (let y = 72; y < page.height - 24; y += spacing) {
        nodes.push(
          <Line key={`r-${y}`} points={[0, y, page.width, y]} stroke={lineColor} strokeWidth={1} />,
        );
      }
      nodes.push(
        <Line key="margin" points={[88, 0, 88, page.height]} stroke={accentMargin} strokeWidth={1.2} />,
      );
    } else if (page.template === 'grid' || page.template === 'dark-grid') {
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
    } else if (page.template === 'dotted' || page.template === 'dark-dotted') {
      for (let x = spacing; x < page.width; x += spacing) {
        for (let y = spacing; y < page.height; y += spacing) {
          nodes.push(<Circle key={`d-${x}-${y}`} x={x} y={y} radius={1.35} fill={dotColor} />);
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
  }, [accentMargin, dotColor, lineColor, page.height, page.pdfAssetId, page.template, page.width]);

  return (
    <>
      <Rect
        x={0}
        y={0}
        width={page.width}
        height={page.height}
        fill={page.backgroundColor}
        stroke={isActive ? 'rgba(59, 130, 246, 0.55)' : undefined}
        strokeWidth={isActive ? 2 : 0}
        shadowColor="rgba(0,0,0,0.4)"
        shadowBlur={18}
        shadowOffsetY={4}
        listening={false}
      />
      {pdfImg && (
        <KonvaImage image={pdfImg} x={0} y={0} width={page.width} height={page.height} listening={false} />
      )}
      {patternElements}
    </>
  );
});

const SHAPE_TOOL_MAP: Partial<Record<string, ShapeKind>> = {
  rect: 'rounded-rect',
  ellipse: 'ellipse',
  diamond: 'diamond',
  triangle: 'triangle',
  cylinder: 'cylinder',
  cloud: 'cloud',
  sticky: 'sticky',
  swimlane: 'swimlane',
};

type ResizeHandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface ResizeRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function rotatePointAround(pt: Point2D, center: Point2D, deg: number): Point2D {
  if (!deg) return pt;
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = pt.x - center.x;
  const dy = pt.y - center.y;
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  };
}

function getResizeHandles(
  box: ResizeRect,
  rotationDeg = 0,
): Array<{ id: ResizeHandleId; x: number; y: number; cursor: string }> {
  const { x, y, width, height } = box;
  const mx = x + width / 2;
  const my = y + height / 2;
  const center = { x: mx, y: my };
  const raw: Array<{ id: ResizeHandleId; x: number; y: number; cursor: string }> = [
    { id: 'nw', x, y, cursor: 'nwse-resize' },
    { id: 'n', x: mx, y, cursor: 'ns-resize' },
    { id: 'ne', x: x + width, y, cursor: 'nesw-resize' },
    { id: 'e', x: x + width, y: my, cursor: 'ew-resize' },
    { id: 'se', x: x + width, y: y + height, cursor: 'nwse-resize' },
    { id: 's', x: mx, y: y + height, cursor: 'ns-resize' },
    { id: 'sw', x, y: y + height, cursor: 'nesw-resize' },
    { id: 'w', x, y: my, cursor: 'ew-resize' },
  ];
  return raw.map((h) => {
    const r = rotatePointAround({ x: h.x, y: h.y }, center, rotationDeg);
    return { ...h, x: r.x, y: r.y };
  });
}

function computeResizedRect(
  start: ResizeRect,
  handle: ResizeHandleId,
  dx: number,
  dy: number,
  minSize = 24,
): ResizeRect {
  let { x, y, width, height } = start;
  if (handle.includes('e')) {
    width = Math.max(minSize, start.width + dx);
  }
  if (handle.includes('s')) {
    height = Math.max(minSize, start.height + dy);
  }
  if (handle.includes('w')) {
    const clampedDx = Math.min(dx, start.width - minSize);
    x = start.x + clampedDx;
    width = start.width - clampedDx;
  }
  if (handle.includes('n')) {
    const clampedDy = Math.min(dy, start.height - minSize);
    y = start.y + clampedDy;
    height = start.height - clampedDy;
  }
  return { x, y, width, height };
}

function clampPointToFixedPage(pt: Point2D, page: Page | null): Point2D {
  if (!page || page.kind !== 'fixed') return pt;
  return {
    x: Math.max(0, Math.min(page.width, pt.x)),
    y: Math.max(0, Math.min(page.height, pt.y)),
  };
}

export function InkCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const liveStrokePathRef = useRef<Konva.Path | null>(null);
  const liveLayerRef = useRef<Konva.Layer | null>(null);
  const spatialIndexRef = useRef(new SceneSpatialIndex());

  const [stageSize, setStageSize] = useState({ width: 1024, height: 700 });
  const [, setFontsReadyTick] = useState(0);
  const [spacePressed, setSpacePressed] = useState(false);
  const [shiftPressed, setShiftPressed] = useState(false);
  const [eraserCursor, setEraserCursor] = useState<Point2D | null>(null);
  const [dragOffset, setDragOffset] = useState<Point2D | null>(null);
  const [resizePreview, setResizePreview] = useState<{ elementId: string; rect: ResizeRect } | null>(null);
  const [rotatePreview, setRotatePreview] = useState<{ elementId: string; rotation: number } | null>(null);
  const [connectorEditPreview, setConnectorEditPreview] = useState<{
    elementId: string;
    start: Point2D;
    end: Point2D;
    waypoints: Point2D[];
    angleDeg?: number;
  } | null>(null);
  const [hoverResizeCursor, setHoverResizeCursor] = useState<string | null>(null);
  const [hoverOutsidePage, setHoverOutsidePage] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [textDraft, setTextDraft] = useState<string>('');
  const textDraftRef = useRef<string>('');
  const activeEditIdRef = useRef<string | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [marqueeDraft, setMarqueeDraft] = useState<{ start: Point2D; end: Point2D } | null>(null);
  const [shapeDraft, setShapeDraft] = useState<{ start: Point2D; end: Point2D } | null>(null);
  const [connectorDraft, setConnectorDraft] = useState<{
    startBinding: ConnectorBinding;
    endPoint: Point2D;
    endArrow: 'none' | 'arrow';
  } | null>(null);
  const [laserTrail, setLaserTrail] = useState<Point2D[]>([]);
  const [spotlightPos, setSpotlightPos] = useState<Point2D | null>(null);
  const [pdfTextBlocksByPageId, setPdfTextBlocksByPageId] = useState<Record<string, PdfTextBlock[]>>({});
  const [hoveredPdfBlock, setHoveredPdfBlock] = useState<{
    pageId: string;
    sheetOffset: Point2D;
    block: PdfTextBlock;
  } | null>(null);
  const [radialMenu, setRadialMenu] = useState<{
    pointerId: number;
    anchorScreen: Point2D;
    currentScreen: Point2D;
    anchorWorld: Point2D;
    expandedSub: 'figures' | 'colors' | null;
    triggerMode: 'press' | 'pen-hover' | 'tap';
  } | null>(null);
  const radialMenuRef = useRef<{
    pointerId: number;
    anchorScreen: Point2D;
    currentScreen: Point2D;
    anchorWorld: Point2D;
    expandedSub: 'figures' | 'colors' | null;
    triggerMode: 'press' | 'pen-hover' | 'tap';
  } | null>(null);
  const lastRadialCloseAtRef = useRef<number>(0);

  const theme = useThemeStore((s) => s.theme);
  const pages = useCanvasStore((s) => s.pages);
  const activePageId = useCanvasStore((s) => s.activePageId);
  const pageLayoutMode = useCanvasStore((s) => s.pageLayoutMode);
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
  const snapToGrid = useCanvasStore((s) => s.snapToGrid);
  const spotlightEnabled = useCanvasStore((s) => s.spotlightEnabled);
  const editingTextId = useCanvasStore((s) => s.editingTextId);
  const elkPreview = useCanvasStore((s) => s.elkPreview);
  const camera = useCanvasStore((s) => s.camera);

  const setCamera = useCanvasStore((s) => s.setCamera);
  const setStoreStageSize = useCanvasStore((s) => s.setStageSize);
  const setActivePage = useCanvasStore((s) => s.setActivePage);
  const setActiveTool = useCanvasStore((s) => s.setActiveTool);
  const setInkColor = useCanvasStore((s) => s.setInkColor);
  const setSelectedIds = useCanvasStore((s) => s.setSelectedIds);
  const recolorSelected = useCanvasStore((s) => s.recolorSelected);
  const deleteSelected = useCanvasStore((s) => s.deleteSelected);
  const setEditingTextId = useCanvasStore((s) => s.setEditingTextId);
  const openCodeDiagramModal = useCanvasStore((s) => s.openCodeDiagramModal);
  const commitStroke = useCanvasStore((s) => s.commitStroke);
  const addTextAt = useCanvasStore((s) => s.addTextAt);
  const addPdfTextEdit = useCanvasStore((s) => s.addPdfTextEdit);
  const updateTextContent = useCanvasStore((s) => s.updateTextContent);
  const updateShapeLabel = useCanvasStore((s) => s.updateShapeLabel);
  const updateTextFormatting = useCanvasStore((s) => s.updateTextFormatting);
  const transformTextContent = useCanvasStore((s) => s.transformTextContent);
  const discardEmptyText = useCanvasStore((s) => s.discardEmptyText);
  const resizeElement = useCanvasStore((s) => s.resizeElement);
  const setElementRotation = useCanvasStore((s) => s.setElementRotation);
  const updateConnectorEndpoints = useCanvasStore((s) => s.updateConnectorEndpoints);
  const addBasicShape = useCanvasStore((s) => s.addBasicShape);
  const addConnector = useCanvasStore((s) => s.addConnector);
  const addFrame = useCanvasStore((s) => s.addFrame);
  const selectByMarquee = useCanvasStore((s) => s.selectByMarquee);
  const applyErasePath = useCanvasStore((s) => s.applyErasePath);
  const moveSelected = useCanvasStore((s) => s.moveSelected);
  const pasteClipboard = useCanvasStore((s) => s.pasteClipboard);
  const undo = useCanvasStore((s) => s.undo);
  const showToast = useCanvasStore((s) => s.showToast);

  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) ?? null,
    [pages, activePageId],
  );
  const continuousLayout = useMemo(
    () => computeContinuousPageLayout(pages, activePageId, undefined, pageLayoutMode),
    [pages, activePageId, pageLayoutMode],
  );
  const activeSheetOffset = useMemo<Point2D>(
    () =>
      continuousLayout
        ? { x: continuousLayout.activeSheet.x, y: continuousLayout.activeSheet.y }
        : { x: 0, y: 0 },
    [continuousLayout],
  );
  const lightCanvas = useMemo(() => isCanvasLight(theme, activePage), [theme, activePage]);
  const effectiveInkColor = useMemo(
    () => resolveAdaptiveColor(inkColor, lightCanvas),
    [inkColor, lightCanvas],
  );

  useEffect(() => {
    if (typeof document === 'undefined' || !('fonts' in document)) return;
    let cancelled = false;
    void Promise.allSettled([
      document.fonts.load('20px "Excalifont"'),
      document.fonts.load('20px "Virgil"'),
    ]).then(() => {
      if (!cancelled) {
        setFontsReadyTick((t) => t + 1);
        liveLayerRef.current?.getStage()?.batchDraw();
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const pdfPages = pages.filter(
      (p) => p.pdfAssetId && typeof p.pdfPageIndex === 'number',
    );
    if (pdfPages.length === 0) return;
    let cancelled = false;
    void Promise.all(
      pdfPages.map(async (p) => {
        const blocks = await extractPdfPageTextBlocks(
          p.pdfAssetId!,
          p.pdfPageIndex!,
          p.width,
          p.height,
        );
        return [p.id, blocks] as const;
      }),
    ).then((entries) => {
      if (cancelled) return;
      setPdfTextBlocksByPageId((prev) => {
        const next = { ...prev };
        for (const [pid, blocks] of entries) {
          next[pid] = blocks;
        }
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [pages]);

  useEffect(() => {
    if (activeTool !== 'text' && hoveredPdfBlock) {
      setHoveredPdfBlock(null);
    }
  }, [activeTool, hoveredPdfBlock]);

  useEffect(() => {
    if (laserTrail.length === 0) return;
    const t = setTimeout(() => {
      setLaserTrail((prev) => prev.slice(Math.max(1, Math.floor(prev.length / 2))));
    }, 180);
    return () => clearTimeout(t);
  }, [laserTrail]);

  const interactionSheetRef = useRef<PageSheetRect | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number; type: string }>>(new Map());
  const activeDrawPointerIdRef = useRef<number | null>(null);
  const drawPointsRef = useRef<StrokePoint[]>([]);
  const drawUsedRealPressureRef = useRef(false);
  const erasePathRef = useRef<Point2D[]>([]);
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);
  const resizeDragRef = useRef<{
    elementId: string;
    handle: ResizeHandleId;
    startPointer: Point2D;
    startRect: ResizeRect;
  } | null>(null);
  const rotateDragRef = useRef<{
    elementId: string;
    center: Point2D;
  } | null>(null);
  const connectorEndpointDragRef = useRef<{
    elementId: string;
    which: 'start' | 'end';
    fixedPoint: Point2D;
    waypoints: Point2D[];
  } | null>(null);
  const connectorRotateDragRef = useRef<{
    elementId: string;
    center: Point2D;
    origStart: Point2D;
    origEnd: Point2D;
    origWaypoints: Point2D[];
    startPointerAngle: number;
    baseLineAngleDeg: number;
  } | null>(null);
  const panStartRef = useRef<{ screen: Point2D; camera: { x: number; y: number } } | null>(null);
  const pinchStartRef = useRef<{
    dist: number;
    mid: Point2D;
    camera: { x: number; y: number; zoom: number };
  } | null>(null);
  const dragSelectStartRef = useRef<Point2D | null>(null);
  const pendingTextEditIdRef = useRef<string | null>(null);
  const lastPenTimeRef = useRef<number>(0);
  const rafIdRef = useRef<number | null>(null);

  const elementsByPageId = useMemo(() => {
    const map = new Map<string, CanvasElement[]>();
    for (const el of elements) {
      if (!el.visible) continue;
      let arr = map.get(el.pageId);
      if (!arr) {
        arr = [];
        map.set(el.pageId, arr);
      }
      arr.push(el);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => a.zIndex - b.zIndex);
    }
    return map;
  }, [elements]);

  const pageElements = useMemo(() => {
    const list = activePageId ? (elementsByPageId.get(activePageId) ?? []) : [];
    spatialIndexRef.current.rebuild(list);
    return list;
  }, [elementsByPageId, activePageId]);

  const selectedSet = useMemo(() => {
    const out = new Set(selectedIds);
    for (const el of pageElements) {
      if (el.type === 'group' && out.has(el.id)) {
        el.childIds.forEach((cid) => out.add(cid));
      }
      if (el.parentId && out.has(el.parentId)) {
        out.add(el.id);
      }
    }
    return out;
  }, [pageElements, selectedIds]);

  // Live map incorporating active dragOffset AND live corner resizePreview so attached connectors track at 60 FPS!
  const liveElementsById = useMemo(() => {
    const map = new Map<string, CanvasElement>();
    for (const el of pageElements) {
      if (resizePreview && resizePreview.elementId === el.id && !el.locked) {
        map.set(el.id, {
          ...el,
          transform: {
            ...el.transform,
            x: resizePreview.rect.x,
            y: resizePreview.rect.y,
            width: resizePreview.rect.width,
            height: resizePreview.rect.height,
          },
        });
      } else if (dragOffset && selectedSet.has(el.id) && !el.locked) {
        map.set(el.id, {
          ...el,
          transform: {
            ...el.transform,
            x: el.transform.x + dragOffset.x,
            y: el.transform.y + dragOffset.y,
          },
        });
      } else {
        map.set(el.id, el);
      }
    }
    return map;
  }, [dragOffset, pageElements, resizePreview, selectedSet]);

  // Single selected resizable element + its live 8-point corner/edge handles
  // (hidden while actively typing text so free-flow typing has zero box chrome)
  const resizableElement = useMemo(() => {
    if (editingTextId || selectedIds.length !== 1) return null;
    const el = pageElements.find((e) => e.id === selectedIds[0]);
    if (!el || el.locked || el.type === 'connector' || el.type === 'group') return null;
    return el;
  }, [editingTextId, pageElements, selectedIds]);

  const resizableBox = useMemo<ResizeRect | null>(() => {
    if (!resizableElement) return null;
    if (resizePreview && resizePreview.elementId === resizableElement.id) {
      return resizePreview.rect;
    }
    const dx = dragOffset ? dragOffset.x : 0;
    const dy = dragOffset ? dragOffset.y : 0;
    if (resizableElement.type === 'stroke') {
      return {
        x: resizableElement.bbox[0] + dx,
        y: resizableElement.bbox[1] + dy,
        width: Math.max(8, resizableElement.bbox[2] - resizableElement.bbox[0]),
        height: Math.max(8, resizableElement.bbox[3] - resizableElement.bbox[1]),
      };
    }
    return {
      x: resizableElement.transform.x + dx,
      y: resizableElement.transform.y + dy,
      width: Math.max(8, resizableElement.transform.width),
      height: Math.max(8, resizableElement.transform.height),
    };
  }, [dragOffset, resizableElement, resizePreview]);

  const activeResizableRotation = useMemo(() => {
    if (!resizableElement) return 0;
    if (rotatePreview && rotatePreview.elementId === resizableElement.id) {
      return rotatePreview.rotation;
    }
    return resizableElement.transform.rotation;
  }, [resizableElement, rotatePreview]);

  const resizeHandles = useMemo(
    () => (resizableBox ? getResizeHandles(resizableBox, activeResizableRotation) : []),
    [activeResizableRotation, resizableBox],
  );

  const rotateHandlePos = useMemo<Point2D | null>(() => {
    if (!resizableBox) return null;
    const center = {
      x: resizableBox.x + resizableBox.width / 2,
      y: resizableBox.y + resizableBox.height / 2,
    };
    return rotatePointAround(
      { x: center.x, y: resizableBox.y - 26 / camera.zoom },
      center,
      activeResizableRotation,
    );
  }, [activeResizableRotation, camera.zoom, resizableBox]);

  // Single selected Line/Arrow handles: Start tip, End tip, and Midpoint Rotation Knob
  const selectedConnectorHandles = useMemo(() => {
    if (editingTextId || selectedIds.length !== 1) return null;
    const el = pageElements.find(
      (e): e is ConnectorElement => e.id === selectedIds[0] && e.type === 'connector' && !e.locked,
    );
    if (!el) return null;
    let start: Point2D;
    let end: Point2D;
    let waypoints = el.waypoints;
    if (connectorEditPreview && connectorEditPreview.elementId === el.id) {
      start = connectorEditPreview.start;
      end = connectorEditPreview.end;
      waypoints = connectorEditPreview.waypoints;
    } else {
      const resolved = resolveConnectorEndpoints(el, liveElementsById);
      const dx = dragOffset ? dragOffset.x : 0;
      const dy = dragOffset ? dragOffset.y : 0;
      start = el.startBinding.elementId
        ? resolved.start
        : { x: resolved.start.x + dx, y: resolved.start.y + dy };
      end = el.endBinding.elementId
        ? resolved.end
        : { x: resolved.end.x + dx, y: resolved.end.y + dy };
    }
    const mid: Point2D = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
    const vx = end.x - start.x;
    const vy = end.y - start.y;
    const len = Math.hypot(vx, vy) || 1;
    let nx = vy / len;
    let ny = -vx / len;
    if (ny > 0.01) {
      nx = -nx;
      ny = -ny;
    }
    const stemDist = 26 / camera.zoom;
    const rotateKnob: Point2D = { x: mid.x + nx * stemDist, y: mid.y + ny * stemDist };
    return { element: el, start, end, waypoints, mid, rotateKnob };
  }, [camera.zoom, connectorEditPreview, dragOffset, editingTextId, liveElementsById, pageElements, selectedIds]);

  // Viewport frustum culling via RBush spatial index (always keep connectors & frames visible)
  const visibleElements = useMemo(() => {
    if (pageElements.length < 120) return pageElements;
    const tl = screenToWorld({ x: -120, y: -120 }, camera);
    const br = screenToWorld({ x: stageSize.width + 120, y: stageSize.height + 120 }, camera);
    const visibleIds = spatialIndexRef.current.queryBox([tl.x, tl.y, br.x, br.y]);
    return pageElements.filter(
      (el) => el.type === 'connector' || el.type === 'frame' || visibleIds.has(el.id),
    );
  }, [camera, pageElements, stageSize.height, stageSize.width]);

  const editingTextEl = useMemo(
    () =>
      (pageElements.find((el) => el.id === editingTextId && el.type === 'text') as
        | TextElement
        | undefined) ?? null,
    [pageElements, editingTextId],
  );

  const editingShapeEl = useMemo(
    () =>
      (pageElements.find((el) => el.id === editingTextId && el.type === 'shape') as
        | ShapeElement
        | undefined) ?? null,
    [pageElements, editingTextId],
  );

  const commitActiveTextEdit = useCallback(() => {
    const id = activeEditIdRef.current;
    if (!id) return;
    activeEditIdRef.current = null;
    const draft = textDraftRef.current;
    const existing = useCanvasStore.getState().elements.find((el) => el.id === id);
    if (existing?.type === 'shape') {
      updateShapeLabel(id, draft);
    } else if (draft.trim().length > 0 || (existing?.type === 'text' && existing.pdfMaskRect)) {
      updateTextContent(id, draft);
    } else {
      discardEmptyText(id);
    }
    setEditingTextId(null);
  }, [discardEmptyText, setEditingTextId, updateShapeLabel, updateTextContent]);

  // Sync draft & reliably focus text/sticky editor ONLY when opening/switching targets
  // (never wipe unsaved textDraft when formatting Bold/Size/Color live, and always commit on close/tool switch!)
  useEffect(() => {
    if (!editingTextId) return;
    const found = useCanvasStore
      .getState()
      .elements.find(
        (el): el is TextElement | ShapeElement =>
          el.id === editingTextId && (el.type === 'text' || el.type === 'shape'),
      );
    if (!found) return;
    const initialContent = found.type === 'text' ? found.content : found.label;
    activeEditIdRef.current = editingTextId;
    textDraftRef.current = initialContent;
    setTextDraft(initialContent);
    registerActiveTextDraftBridge({
      getDraft: () => textDraftRef.current,
      setDraft: (next: string) => {
        textDraftRef.current = next;
        setTextDraft(next);
      },
    });
    const raf = requestAnimationFrame(() => {
      const ta = textAreaRef.current;
      if (ta) {
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
      }
    });
    return () => {
      cancelAnimationFrame(raf);
      registerActiveTextDraftBridge(null);
      commitActiveTextEdit();
    };
  }, [editingTextId, commitActiveTextEdit]);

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
        const w = Math.floor(rect.width);
        const h = Math.floor(rect.height);
        setStageSize({ width: w, height: h });
        setStoreStageSize(w, h);
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [setStoreStageSize]);

  // Spacebar pan, Shift straight-line, and Arrow keyboard nudging
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape' && radialMenuRef.current) {
        radialMenuRef.current = null;
        setRadialMenu(null);
        return;
      }
      if (e.code === 'Space') setSpacePressed(true);
      if (e.key === 'Shift') setShiftPressed(true);
      if (e.key === 'Enter' && selectedIds.length === 1 && !editingTextId) {
        const sel = pageElements.find((el) => el.id === selectedIds[0]);
        if (sel && (sel.type === 'text' || sel.type === 'shape') && !sel.locked) {
          e.preventDefault();
          setEditingTextId(sel.id);
          return;
        }
      }
      if (selectedIds.length > 0 && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        if (e.key === 'ArrowUp') moveSelected(0, -step);
        if (e.key === 'ArrowDown') moveSelected(0, step);
        if (e.key === 'ArrowLeft') moveSelected(-step, 0);
        if (e.key === 'ArrowRight') moveSelected(step, 0);
      }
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
  }, [editingTextId, moveSelected, pageElements, selectedIds, setEditingTextId]);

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
      node.fill(effectiveInkColor);
      node.opacity(inkOpacity);
      liveLayerRef.current?.batchDraw();
    });
  }, [effectiveInkColor, inkOpacity, inkPreset, inkSize, inkSmoothing, shiftPressed, simulatePressure, straightLineLock]);

  const getLocalScreenPoint = (clientX: number, clientY: number): Point2D => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: clientX, y: clientY };
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  const hitTestTopElement = (worldPt: Point2D, targetPageId?: string | null): CanvasElement | null => {
    const list =
      targetPageId && targetPageId !== activePageId
        ? (elementsByPageId.get(targetPageId) ?? [])
        : pageElements;
    const lookupMap =
      targetPageId && targetPageId !== activePageId
        ? new Map(list.map((e) => [e.id, e]))
        : liveElementsById;
    // Check non-frame elements top-down first so shapes inside frames select cleanly
    for (let i = list.length - 1; i >= 0; i--) {
      const el = list[i]!;
      if (el.type === 'frame' || el.type === 'group') continue;
      if (el.type === 'stroke') {
        if (hitTestStroke(el, worldPt, 10 / camera.zoom)) return el;
      } else if (el.type === 'connector') {
        if (hitTestConnector(el, lookupMap, worldPt, 10 / camera.zoom)) return el;
      } else if (hitTestBoxElement(el, worldPt, 6 / camera.zoom)) {
        return el;
      }
    }
    // Check frames last (header or border)
    for (let i = list.length - 1; i >= 0; i--) {
      const el = list[i]!;
      if (el.type === 'frame' && hitTestBoxElement(el, worldPt, 4 / camera.zoom)) {
        return el;
      }
    }
    return null;
  };

  const findTargetShapeForPort = (worldPt: Point2D, targetPageId?: string | null): ShapeElement | null => {
    const list =
      targetPageId && targetPageId !== activePageId
        ? (elementsByPageId.get(targetPageId) ?? [])
        : pageElements;
    for (let i = list.length - 1; i >= 0; i--) {
      const el = list[i]!;
      if (el.type === 'shape' && hitTestBoxElement(el, worldPt, 18 / camera.zoom)) {
        return el;
      }
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).tagName === 'TEXTAREA') return;
    const screenPt = getLocalScreenPoint(e.clientX, e.clientY);
    const canvasWorld = screenToWorld(screenPt, camera);

    // ALWAYS commit any active text edit BEFORE handling canvas pointerdown
    // (pointerdown fires before textarea onBlur, so never unmount the textarea before saving textDraft!)
    if (editingTextId) {
      commitActiveTextEdit();
      if (activeTool === 'select') {
        const clickedSheetAfterEdit = continuousLayout
          ? findSheetAtWorldPoint(continuousLayout, canvasWorld)
          : null;
        const clickLocal = clickedSheetAfterEdit
          ? worldToSheetLocal(canvasWorld, clickedSheetAfterEdit)
          : { x: canvasWorld.x - activeSheetOffset.x, y: canvasWorld.y - activeSheetOffset.y };
        const hitAfterCommit = hitTestTopElement(
          clickLocal,
          clickedSheetAfterEdit?.pageId ?? activePageId,
        );
        if (!hitAfterCommit) {
          setSelectedIds([]);
          return;
        }
      }
    }

    // If Radial Tool Meter is currently open in tap-to-pick mode (e.g. triggered via Samsung S-Pen contextmenu),
    // let the user tap any slice/sub-arc (or center/outside to cancel)!
    if (radialMenuRef.current && radialMenuRef.current.triggerMode === 'tap') {
      e.preventDefault();
      const rm = radialMenuRef.current;
      const dx = screenPt.x - rm.anchorScreen.x;
      const dy = screenPt.y - rm.anchorScreen.y;
      const subFigIdx = rm.expandedSub === 'figures' ? computeFigureSubIndex(dx, dy) : null;
      const subColIdx = rm.expandedSub === 'colors' ? computeColorSubIndex(dx, dy) : null;
      if (subFigIdx !== null) {
        radialMenuRef.current = null;
        lastRadialCloseAtRef.current = Date.now();
        setRadialMenu(null);
        setActiveTool(RADIAL_FIGURE_SUBS[subFigIdx]!.tool);
        return;
      }
      if (subColIdx !== null) {
        const picked = getRadialColorSubs(lightCanvas)[subColIdx];
        radialMenuRef.current = null;
        lastRadialCloseAtRef.current = Date.now();
        setRadialMenu(null);
        if (picked) {
          setInkColor(picked.color);
          if (useCanvasStore.getState().selectedIds.length > 0) {
            recolorSelected(picked.color);
          }
        }
        return;
      }
      const dist = Math.hypot(dx, dy);
      if (dist <= RADIAL_OUTER_R + 12) {
        const idx = computeRadialSliceIndex(dx, dy, RADIAL_SLICES.length, RADIAL_DEAD_ZONE);
        if (idx !== null) {
          const slice = RADIAL_SLICES[idx]!;
          if (slice.id === 'figures' && rm.expandedSub !== 'figures') {
            const expanded = { ...rm, currentScreen: screenPt, expandedSub: 'figures' as const };
            radialMenuRef.current = expanded;
            setRadialMenu(expanded);
            return;
          }
          if (slice.id === 'colors' && rm.expandedSub !== 'colors') {
            const expanded = { ...rm, currentScreen: screenPt, expandedSub: 'colors' as const };
            radialMenuRef.current = expanded;
            setRadialMenu(expanded);
            return;
          }
          radialMenuRef.current = null;
          lastRadialCloseAtRef.current = Date.now();
          setRadialMenu(null);
          executeRadialAction(slice.id, rm.anchorWorld);
          return;
        }
      }
      // Tapped center dead-zone or outside -> cancel cleanly
      radialMenuRef.current = null;
      lastRadialCloseAtRef.current = Date.now();
      setRadialMenu(null);
      return;
    }

    // Right-click & hold (mouse) OR Samsung S-Pen / stylus side button press opens the Radial Tool Meter!
    // If pressed directly on an unselected figure/text/line/stroke on any page, auto-select it so Delete & Color work immediately!
    if (isRadialTriggerPointerDown(e)) {
      e.preventDefault();
      if (e.pointerType === 'pen') lastPenTimeRef.current = Date.now();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointer events
      }
      // If the user started holding the S-Pen button in hover right before touching the glass,
      // seamlessly promote that hover radial menu to a press-held menu at this touch point!
      if (radialMenuRef.current && radialMenuRef.current.triggerMode === 'pen-hover') {
        const prev = radialMenuRef.current;
        const movedFromHover = Math.hypot(
          screenPt.x - prev.anchorScreen.x,
          screenPt.y - prev.anchorScreen.y,
        );
        const promoted = {
          ...prev,
          pointerId: e.pointerId,
          anchorScreen: movedFromHover < 20 ? screenPt : prev.anchorScreen,
          currentScreen: screenPt,
          triggerMode: 'press' as const,
        };
        radialMenuRef.current = promoted;
        setRadialMenu(promoted);
        return;
      }
      const rightSheet = continuousLayout
        ? findSheetAtWorldPoint(continuousLayout, canvasWorld)
        : null;
      if (rightSheet && rightSheet.pageId !== activePageId) {
        setActivePage(rightSheet.pageId, { scrollIntoView: false });
      }
      const targetSheet = rightSheet ?? continuousLayout?.activeSheet ?? null;
      const anchorLocal = targetSheet
        ? clampPointToFixedPage(worldToSheetLocal(canvasWorld, targetSheet), targetSheet.page)
        : canvasWorld;
      const hitOnRightClick = hitTestTopElement(
        anchorLocal,
        targetSheet?.pageId ?? activePageId,
      );
      if (hitOnRightClick && (rightSheet?.pageId !== activePageId || !selectedSet.has(hitOnRightClick.id))) {
        setSelectedIds([hitOnRightClick.parentId ?? hitOnRightClick.id]);
      }
      const nextRadial = {
        pointerId: e.pointerId,
        anchorScreen: screenPt,
        currentScreen: screenPt,
        anchorWorld: anchorLocal,
        expandedSub: null as 'figures' | 'colors' | null,
        triggerMode: 'press' as const,
      };
      radialMenuRef.current = nextRadial;
      setRadialMenu(nextRadial);
      return;
    }

    // Resolve which fixed page sheet (if any) the user clicked on in continuous multi-page layout
    let targetSheet: PageSheetRect | null = continuousLayout?.activeSheet ?? null;
    let targetPageId: string | null = activePageId;
    let switchedPageOnClick = false;
    if (continuousLayout && (e.button === 0 || e.pointerType !== 'mouse')) {
      const activeLocal = worldToSheetLocal(canvasWorld, continuousLayout.activeSheet);
      const handleHitR = 14 / camera.zoom;
      const onRotateKnob =
        activeTool === 'select' &&
        ((rotateHandlePos &&
          Math.hypot(rotateHandlePos.x - activeLocal.x, rotateHandlePos.y - activeLocal.y) <=
            handleHitR) ||
          (selectedConnectorHandles &&
            Math.hypot(
              selectedConnectorHandles.rotateKnob.x - activeLocal.x,
              selectedConnectorHandles.rotateKnob.y - activeLocal.y,
            ) <= handleHitR));
      if (!onRotateKnob) {
        const clickedSheet = findSheetAtWorldPoint(continuousLayout, canvasWorld);
        if (!clickedSheet) {
          // Clicking/dragging outside any fixed page (desk or gap) pans smoothly and blocks creating content outside!
          e.preventDefault();
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Synthetic pointer events
          }
          panStartRef.current = { screen: screenPt, camera: { x: camera.x, y: camera.y } };
          setIsPanning(true);
          return;
        }
        targetSheet = clickedSheet;
        targetPageId = clickedSheet.pageId;
        if (clickedSheet.pageId !== activePageId) {
          switchedPageOnClick = true;
          setActivePage(clickedSheet.pageId, { scrollIntoView: false });
        }
      }
    }

    interactionSheetRef.current = targetSheet;
    const worldPt = targetSheet ? worldToSheetLocal(canvasWorld, targetSheet) : canvasWorld;

    // Handle Text tool BEFORE setPointerCapture so clicking creates/edits & focuses the editor cleanly!
    if (activeTool === 'text' && (e.button === 0 || e.pointerType !== 'mouse')) {
      e.preventDefault();
      interactionSheetRef.current = null;
      setHoveredPdfBlock(null);
      const hit = hitTestTopElement(worldPt, targetPageId);
      if (hit && (hit.type === 'text' || (hit.type === 'shape' && hit.shapeKind === 'sticky')) && !hit.locked) {
        setSelectedIds([hit.id]);
        setEditingTextId(hit.id);
        return;
      }
      // On typed (non-scanned) PDF pages, clicking an existing PDF text line opens it directly for inline editing!
      if (targetSheet?.page.pdfAssetId && targetPageId) {
        const pdfBlocks = pdfTextBlocksByPageId[targetPageId];
        const pdfHit = pdfBlocks ? hitTestPdfTextBlocks(pdfBlocks, worldPt, 4) : null;
        if (pdfHit) {
          const sampled = samplePdfBlockBgSync(
            targetSheet.page.pdfAssetId,
            targetSheet.page.pdfPageIndex,
            pdfHit,
            targetSheet.width,
            targetSheet.height,
            targetSheet.page.backgroundColor || '#ffffff',
          );
          addPdfTextEdit(pdfHit, sampled.maskColor, sampled.inkColor);
          return;
        }
      }
      addTextAt(worldPt.x, worldPt.y, '');
      return;
    }

    // Handle double-click on existing text or sticky note/shape in Select mode BEFORE setPointerCapture so focus is never stolen
    if (activeTool === 'select' && e.detail >= 2 && (e.button === 0 || e.pointerType !== 'mouse')) {
      const hit = hitTestTopElement(worldPt, targetPageId);
      if (hit && (hit.type === 'text' || hit.type === 'shape') && !hit.locked) {
        e.preventDefault();
        interactionSheetRef.current = null;
        pendingTextEditIdRef.current = null;
        dragSelectStartRef.current = null;
        setSelectedIds([hit.id]);
        setEditingTextId(hit.id);
        return;
      }
    }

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

    if (e.pointerType === 'pen') lastPenTimeRef.current = Date.now();

    const touchPointers = Array.from(activePointersRef.current.values()).filter(
      (p) => p.type === 'touch',
    );
    if (touchPointers.length === 2) {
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

    if (activeTool === 'laser') {
      activeDrawPointerIdRef.current = e.pointerId;
      setLaserTrail([worldPt]);
      return;
    }

    if (activeTool === 'connector' || activeTool === 'arrow' || activeTool === 'line') {
      activeDrawPointerIdRef.current = e.pointerId;
      const isPlainLine = activeTool === 'line';
      const srcShape = isPlainLine ? null : findTargetShapeForPort(worldPt, targetPageId);
      if (srcShape) {
        const nearest = findNearestPort(srcShape, worldPt);
        setConnectorDraft({
          startBinding: {
            elementId: srcShape.id,
            portId: nearest.portId,
            fallbackPoint: nearest.point,
          },
          endPoint: worldPt,
          endArrow: 'arrow',
        });
      } else {
        setConnectorDraft({
          startBinding: { elementId: null, portId: null, fallbackPoint: worldPt },
          endPoint: worldPt,
          endArrow: isPlainLine ? 'none' : 'arrow',
        });
      }
      return;
    }

    if (activeTool === 'frame' || SHAPE_TOOL_MAP[activeTool]) {
      activeDrawPointerIdRef.current = e.pointerId;
      setShapeDraft({ start: worldPt, end: worldPt });
      return;
    }

    // Square/Rectangular Lasso selection box
    if (activeTool === 'lasso') {
      activeDrawPointerIdRef.current = e.pointerId;
      setMarqueeDraft({ start: worldPt, end: worldPt });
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
      // 1a. Check Line/Arrow Rotation Knob & Endpoint Handles FIRST (only if staying on active page)!
      if (!switchedPageOnClick && selectedConnectorHandles) {
        const hitR = 13 / camera.zoom;
        const { element: conn, start, end, waypoints, mid, rotateKnob } = selectedConnectorHandles;
        if (Math.hypot(rotateKnob.x - worldPt.x, rotateKnob.y - worldPt.y) <= hitR) {
          activeDrawPointerIdRef.current = e.pointerId;
          const startPointerAngle = Math.atan2(worldPt.y - mid.y, worldPt.x - mid.x);
          const baseLineAngleDeg =
            (((Math.atan2(end.y - start.y, end.x - start.x) * 180) / Math.PI) % 360 + 360) % 360;
          connectorRotateDragRef.current = {
            elementId: conn.id,
            center: mid,
            origStart: start,
            origEnd: end,
            origWaypoints: waypoints,
            startPointerAngle,
            baseLineAngleDeg,
          };
          setConnectorEditPreview({
            elementId: conn.id,
            start,
            end,
            waypoints,
            angleDeg: baseLineAngleDeg,
          });
          return;
        }
        if (Math.hypot(start.x - worldPt.x, start.y - worldPt.y) <= hitR) {
          activeDrawPointerIdRef.current = e.pointerId;
          connectorEndpointDragRef.current = {
            elementId: conn.id,
            which: 'start',
            fixedPoint: end,
            waypoints: [],
          };
          setConnectorEditPreview({ elementId: conn.id, start, end, waypoints: [] });
          return;
        }
        if (Math.hypot(end.x - worldPt.x, end.y - worldPt.y) <= hitR) {
          activeDrawPointerIdRef.current = e.pointerId;
          connectorEndpointDragRef.current = {
            elementId: conn.id,
            which: 'end',
            fixedPoint: start,
            waypoints: [],
          };
          setConnectorEditPreview({ elementId: conn.id, start, end, waypoints: [] });
          return;
        }
      }

      // 1b. Check interactive Rotation Handle for figures/text!
      if (!switchedPageOnClick && resizableElement && resizableBox && rotateHandlePos) {
        const rotHitRadius = 13 / camera.zoom;
        if (Math.hypot(rotateHandlePos.x - worldPt.x, rotateHandlePos.y - worldPt.y) <= rotHitRadius) {
          activeDrawPointerIdRef.current = e.pointerId;
          const center = {
            x: resizableBox.x + resizableBox.width / 2,
            y: resizableBox.y + resizableBox.height / 2,
          };
          rotateDragRef.current = { elementId: resizableElement.id, center };
          setRotatePreview({
            elementId: resizableElement.id,
            rotation: resizableElement.transform.rotation,
          });
          return;
        }
      }

      // 1c. Check corner/edge resize handles for direct box resizing!
      if (!switchedPageOnClick && resizableElement && resizableBox) {
        const handleHitRadius = 11 / camera.zoom;
        const hitHandle = resizeHandles.find(
          (h) => Math.hypot(h.x - worldPt.x, h.y - worldPt.y) <= handleHitRadius,
        );
        if (hitHandle) {
          activeDrawPointerIdRef.current = e.pointerId;
          resizeDragRef.current = {
            elementId: resizableElement.id,
            handle: hitHandle.id,
            startPointer: worldPt,
            startRect: resizableBox,
          };
          setResizePreview({ elementId: resizableElement.id, rect: resizableBox });
          return;
        }
      }

      // 2. Hit-test canvas elements on the clicked page
      const hit = hitTestTopElement(worldPt, targetPageId);
      if (hit) {
        if (e.detail >= 2 && hit.type === 'text' && !hit.locked) {
          setSelectedIds([hit.id]);
          setEditingTextId(hit.id);
          return;
        }
        if (e.detail >= 2 && hit.type === 'code-diagram' && !hit.locked) {
          openCodeDiagramModal(hit.id);
          return;
        }
        const effectiveId = hit.parentId ?? hit.id;
        const wasAlreadySoleSelectedEditable =
          !switchedPageOnClick &&
          !e.shiftKey &&
          !hit.locked &&
          (hit.type === 'text' || (hit.type === 'shape' && hit.shapeKind === 'sticky')) &&
          selectedIds.length === 1 &&
          selectedIds[0] === hit.id;
        pendingTextEditIdRef.current = wasAlreadySoleSelectedEditable ? hit.id : null;
        if (e.shiftKey && !switchedPageOnClick) {
          const next = selectedIds.includes(effectiveId)
            ? selectedIds.filter((id) => id !== effectiveId)
            : [...selectedIds, effectiveId];
          setSelectedIds(next);
        } else if (switchedPageOnClick || !selectedSet.has(hit.id)) {
          setSelectedIds([effectiveId]);
        }
        if (!hit.locked) {
          const canDragConnector =
            hit.type !== 'connector' ||
            (!hit.startBinding.elementId && !hit.endBinding.elementId);
          if (canDragConnector) {
            dragSelectStartRef.current = worldPt;
            setDragOffset({ x: 0, y: 0 });
          }
        }
      } else {
        pendingTextEditIdRef.current = null;
        setSelectedIds([]);
        setEditingTextId(null);
        activeDrawPointerIdRef.current = e.pointerId;
        setMarqueeDraft({ start: worldPt, end: worldPt });
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const screenPt = getLocalScreenPoint(e.clientX, e.clientY);
    if (spotlightEnabled) setSpotlightPos(screenPt);

    // Android/Samsung Chromium quirk: S-Pen ACTION_DOWN sometimes reports button=0/buttons=1
    // and only sets BUTTON_STYLUS_PRIMARY (buttons & 32 or buttons & 2) on the first pointermove!
    // Promote seamlessly into the Radial Tool Meter and discard the tiny accidental dot!
    if (
      e.pointerType === 'pen' &&
      !radialMenuRef.current &&
      activeDrawPointerIdRef.current === e.pointerId &&
      isPenSideButtonHeld({ pointerType: e.pointerType, button: e.button, buttons: e.buttons })
    ) {
      lastPenTimeRef.current = Date.now();
      activeDrawPointerIdRef.current = null;
      drawPointsRef.current = [];
      erasePathRef.current = [];
      clearTransientPreview();
      setShapeDraft(null);
      setConnectorDraft(null);
      setMarqueeDraft(null);

      const moveWorld = screenToWorld(screenPt, camera);
      const moveSheet = continuousLayout
        ? findSheetAtWorldPoint(continuousLayout, moveWorld)
        : null;
      const targetSheet = moveSheet ?? continuousLayout?.activeSheet ?? null;
      const anchorLocal = targetSheet
        ? clampPointToFixedPage(worldToSheetLocal(moveWorld, targetSheet), targetSheet.page)
        : moveWorld;
      const hitOnSideBtn = hitTestTopElement(anchorLocal, targetSheet?.pageId ?? activePageId);
      if (hitOnSideBtn && (moveSheet?.pageId !== activePageId || !selectedSet.has(hitOnSideBtn.id))) {
        if (moveSheet && moveSheet.pageId !== activePageId) {
          setActivePage(moveSheet.pageId, { scrollIntoView: false });
        }
        setSelectedIds([hitOnSideBtn.parentId ?? hitOnSideBtn.id]);
      }
      const promotedRadial = {
        pointerId: e.pointerId,
        anchorScreen: screenPt,
        currentScreen: screenPt,
        anchorWorld: anchorLocal,
        expandedSub: null as 'figures' | 'colors' | null,
        triggerMode: 'press' as const,
      };
      radialMenuRef.current = promotedRadial;
      setRadialMenu(promotedRadial);
      return;
    }

    // Samsung S-Pen hover side-button support:
    // Holding the S-Pen button while hovering opens the Radial Tool Meter;
    // moving the hovering pen steers the needle, and releasing the button (buttons === 0) commits!
    if (
      e.pointerType === 'pen' &&
      !radialMenuRef.current &&
      activeDrawPointerIdRef.current === null &&
      !panStartRef.current &&
      (e.buttons & 1) === 0 &&
      isPenSideButtonHeld({ pointerType: e.pointerType, buttons: e.buttons })
    ) {
      lastPenTimeRef.current = Date.now();
      const hoverWorld = screenToWorld(screenPt, camera);
      const hoverSheet = continuousLayout
        ? findSheetAtWorldPoint(continuousLayout, hoverWorld)
        : null;
      const targetSheet = hoverSheet ?? continuousLayout?.activeSheet ?? null;
      const anchorLocal = targetSheet
        ? clampPointToFixedPage(worldToSheetLocal(hoverWorld, targetSheet), targetSheet.page)
        : hoverWorld;
      const hitOnHover = hitTestTopElement(anchorLocal, targetSheet?.pageId ?? activePageId);
      if (hitOnHover && (hoverSheet?.pageId !== activePageId || !selectedSet.has(hitOnHover.id))) {
        if (hoverSheet && hoverSheet.pageId !== activePageId) {
          setActivePage(hoverSheet.pageId, { scrollIntoView: false });
        }
        setSelectedIds([hitOnHover.parentId ?? hitOnHover.id]);
      }
      const nextRadial = {
        pointerId: e.pointerId,
        anchorScreen: screenPt,
        currentScreen: screenPt,
        anchorWorld: anchorLocal,
        expandedSub: null as 'figures' | 'colors' | null,
        triggerMode: 'pen-hover' as const,
      };
      radialMenuRef.current = nextRadial;
      setRadialMenu(nextRadial);
      return;
    }

    if (
      radialMenuRef.current &&
      (radialMenuRef.current.pointerId === e.pointerId || radialMenuRef.current.triggerMode === 'tap')
    ) {
      const prev = radialMenuRef.current;
      // If opened via S-Pen hover side button and the side button is released while hovering, commit selection!
      if (
        prev.triggerMode === 'pen-hover' &&
        e.pointerType === 'pen' &&
        !isPenSideButtonHeld({ pointerType: e.pointerType, buttons: e.buttons }) &&
        (e.buttons & 1) === 0
      ) {
        finishPointerInteraction(e.pointerId, false);
        return;
      }
      const dx = screenPt.x - prev.anchorScreen.x;
      const dy = screenPt.y - prev.anchorScreen.y;
      const dist = Math.hypot(dx, dy);
      const innerIdx = computeRadialSliceIndex(dx, dy, RADIAL_SLICES.length, RADIAL_DEAD_ZONE);
      const innerId = innerIdx !== null ? RADIAL_SLICES[innerIdx]?.id : null;
      let nextSub: 'figures' | 'colors' | null = prev.expandedSub;
      if (innerId === 'figures') {
        nextSub = 'figures';
      } else if (innerId === 'colors') {
        nextSub = 'colors';
      } else if (dist >= RADIAL_DEAD_ZONE && dist < RADIAL_OUTER_R && innerId !== null) {
        nextSub = null;
      } else if (dist >= RADIAL_OUTER_R) {
        if (prev.expandedSub === 'figures' && computeFigureSubIndex(dx, dy) === null) {
          nextSub = null;
        } else if (prev.expandedSub === 'colors' && computeColorSubIndex(dx, dy) === null) {
          nextSub = null;
        }
      }
      const updated = {
        ...prev,
        currentScreen: screenPt,
        expandedSub: nextSub,
      };
      radialMenuRef.current = updated;
      setRadialMenu(updated);
      return;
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

    const canvasWorld = screenToWorld(screenPt, camera);
    const activeInteractionSheet = interactionSheetRef.current ?? continuousLayout?.activeSheet ?? null;
    const worldPt = activeInteractionSheet
      ? worldToSheetLocal(canvasWorld, activeInteractionSheet)
      : canvasWorld;
    const clampedWorldPt = activeInteractionSheet
      ? clampPointToFixedPage(worldPt, activeInteractionSheet.page)
      : worldPt;
    if (continuousLayout) {
      const hoveredSheet = findSheetAtWorldPoint(continuousLayout, canvasWorld);
      const outside = !hoveredSheet;
      if (outside !== hoverOutsidePage) setHoverOutsidePage(outside);

      // Show subtle hover box over editable typed PDF text lines when Text tool is active
      if (activeTool === 'text' && !editingTextId && hoveredSheet?.page.pdfAssetId) {
        const hoverLocal = worldToSheetLocal(canvasWorld, hoveredSheet);
        const existingHit = hitTestTopElement(hoverLocal, hoveredSheet.pageId);
        if (!existingHit) {
          const pdfBlocks = pdfTextBlocksByPageId[hoveredSheet.pageId];
          const pdfHit = pdfBlocks ? hitTestPdfTextBlocks(pdfBlocks, hoverLocal, 4) : null;
          if (pdfHit) {
            if (!hoveredPdfBlock || hoveredPdfBlock.block.id !== pdfHit.id || hoveredPdfBlock.pageId !== hoveredSheet.pageId) {
              setHoveredPdfBlock({
                pageId: hoveredSheet.pageId,
                sheetOffset: { x: hoveredSheet.x, y: hoveredSheet.y },
                block: pdfHit,
              });
            }
          } else if (hoveredPdfBlock) {
            setHoveredPdfBlock(null);
          }
        } else if (hoveredPdfBlock) {
          setHoveredPdfBlock(null);
        }
      } else if (hoveredPdfBlock) {
        setHoveredPdfBlock(null);
      }
    } else if (hoverOutsidePage) {
      setHoverOutsidePage(false);
    }

    // Active Line/Arrow midpoint rotation drag (hold Shift to snap 15° increments)
    if (connectorRotateDragRef.current && activeDrawPointerIdRef.current === e.pointerId) {
      const { elementId, center, origStart, origEnd, origWaypoints, startPointerAngle, baseLineAngleDeg } =
        connectorRotateDragRef.current;
      const curPointerAngle = Math.atan2(worldPt.y - center.y, worldPt.x - center.x);
      let deltaDeg = ((curPointerAngle - startPointerAngle) * 180) / Math.PI;
      if (e.shiftKey || shiftPressed) {
        const snappedTotal = Math.round((baseLineAngleDeg + deltaDeg) / 15) * 15;
        deltaDeg = snappedTotal - baseLineAngleDeg;
      }
      const nextStart = rotatePointAround(origStart, center, deltaDeg);
      const nextEnd = rotatePointAround(origEnd, center, deltaDeg);
      const nextWaypoints = origWaypoints.map((pt) => rotatePointAround(pt, center, deltaDeg));
      const angleDeg = (((baseLineAngleDeg + deltaDeg) % 360) + 360) % 360;
      setConnectorEditPreview({
        elementId,
        start: nextStart,
        end: nextEnd,
        waypoints: nextWaypoints,
        angleDeg,
      });
      return;
    }

    // Active Line/Arrow endpoint drag (rotates & resizes freely; Shift snaps 15°, gentle H/V snap)
    if (connectorEndpointDragRef.current && activeDrawPointerIdRef.current === e.pointerId) {
      const { elementId, which, fixedPoint, waypoints } = connectorEndpointDragRef.current;
      let nextPt = worldPt;
      if (e.shiftKey || shiftPressed) {
        const len = Math.hypot(worldPt.x - fixedPoint.x, worldPt.y - fixedPoint.y);
        const angleRad = Math.atan2(worldPt.y - fixedPoint.y, worldPt.x - fixedPoint.x);
        const snappedRad = (Math.round(((angleRad * 180) / Math.PI) / 15) * 15 * Math.PI) / 180;
        nextPt = {
          x: fixedPoint.x + len * Math.cos(snappedRad),
          y: fixedPoint.y + len * Math.sin(snappedRad),
        };
      } else if (Math.abs(worldPt.y - fixedPoint.y) < 6) {
        nextPt = { x: worldPt.x, y: fixedPoint.y };
      } else if (Math.abs(worldPt.x - fixedPoint.x) < 6) {
        nextPt = { x: fixedPoint.x, y: worldPt.y };
      }
      const start = which === 'start' ? nextPt : fixedPoint;
      const end = which === 'end' ? nextPt : fixedPoint;
      const angleDeg =
        (((Math.atan2(end.y - start.y, end.x - start.x) * 180) / Math.PI) % 360 + 360) % 360;
      setConnectorEditPreview({ elementId, start, end, waypoints, angleDeg });
      return;
    }

    // Active drag rotation around figure center (hold Shift to snap 15° increments)
    if (rotateDragRef.current && activeDrawPointerIdRef.current === e.pointerId) {
      const { elementId, center } = rotateDragRef.current;
      let angleDeg = (Math.atan2(worldPt.y - center.y, worldPt.x - center.x) * 180) / Math.PI + 90;
      angleDeg = ((angleDeg % 360) + 360) % 360;
      if (e.shiftKey) {
        angleDeg = Math.round(angleDeg / 15) * 15;
      }
      setRotatePreview({ elementId, rotation: Math.round(angleDeg) });
      return;
    }

    // Active corner/edge resize dragging
    if (resizeDragRef.current && activeDrawPointerIdRef.current === e.pointerId) {
      const { elementId, handle, startPointer, startRect } = resizeDragRef.current;
      let dx = worldPt.x - startPointer.x;
      let dy = worldPt.y - startPointer.y;
      if (snapToGrid) {
        dx = snapValueToGrid(dx, 8);
        dy = snapValueToGrid(dy, 8);
      }
      setResizePreview({
        elementId,
        rect: computeResizedRect(startRect, handle, dx, dy, 8),
      });
      return;
    }

    // Hover cursor feedback over Line/Arrow rotation & endpoint handles, or figure rotation/resize handles
    if (activeTool === 'select' && !dragSelectStartRef.current && !marqueeDraft) {
      const hitRadius = 12 / camera.zoom;
      if (selectedConnectorHandles) {
        const { start, end, rotateKnob } = selectedConnectorHandles;
        if (Math.hypot(rotateKnob.x - worldPt.x, rotateKnob.y - worldPt.y) <= hitRadius) {
          setHoverResizeCursor('grab');
        } else if (
          Math.hypot(start.x - worldPt.x, start.y - worldPt.y) <= hitRadius ||
          Math.hypot(end.x - worldPt.x, end.y - worldPt.y) <= hitRadius
        ) {
          setHoverResizeCursor('crosshair');
        } else {
          setHoverResizeCursor(null);
        }
      } else if (
        rotateHandlePos &&
        Math.hypot(rotateHandlePos.x - worldPt.x, rotateHandlePos.y - worldPt.y) <= hitRadius
      ) {
        setHoverResizeCursor('grab');
      } else {
        const hovered = resizeHandles.find(
          (h) => Math.hypot(h.x - worldPt.x, h.y - worldPt.y) <= hitRadius,
        );
        setHoverResizeCursor(hovered ? hovered.cursor : null);
      }
    } else if (hoverResizeCursor) {
      setHoverResizeCursor(null);
    }

    if (activeTool === 'laser' && activeDrawPointerIdRef.current === e.pointerId) {
      setLaserTrail((prev) => [...prev.slice(-28), worldPt]);
      return;
    }

    if (
      (activeTool === 'connector' || activeTool === 'arrow' || activeTool === 'line') &&
      activeDrawPointerIdRef.current === e.pointerId &&
      connectorDraft
    ) {
      const startPt = connectorDraft.startBinding.fallbackPoint;
      let nextEnd = clampedWorldPt;
      if (Math.abs(nextEnd.y - startPt.y) < 8) {
        nextEnd = { x: nextEnd.x, y: startPt.y };
      } else if (Math.abs(nextEnd.x - startPt.x) < 8) {
        nextEnd = { x: startPt.x, y: nextEnd.y };
      }
      setConnectorDraft({ ...connectorDraft, endPoint: nextEnd });
      return;
    }

    if ((activeTool === 'frame' || SHAPE_TOOL_MAP[activeTool]) && activeDrawPointerIdRef.current === e.pointerId && shapeDraft) {
      let nextEnd = clampedWorldPt;
      if (e.shiftKey || shiftPressed) {
        const dx = clampedWorldPt.x - shapeDraft.start.x;
        const dy = clampedWorldPt.y - shapeDraft.start.y;
        const side = Math.max(Math.abs(dx), Math.abs(dy));
        nextEnd = clampPointToFixedPage(
          {
            x: shapeDraft.start.x + (dx >= 0 ? side : -side),
            y: shapeDraft.start.y + (dy >= 0 ? side : -side),
          },
          activeInteractionSheet?.page ?? activePage,
        );
      }
      setShapeDraft({ ...shapeDraft, end: nextEnd });
      return;
    }

    if ((activeTool === 'select' || activeTool === 'lasso') && activeDrawPointerIdRef.current === e.pointerId && marqueeDraft) {
      setMarqueeDraft({ ...marqueeDraft, end: worldPt });
      return;
    }

    if (activeTool === 'eraser') {
      setEraserCursor(worldPt);
      if (activeDrawPointerIdRef.current === e.pointerId) erasePathRef.current.push(worldPt);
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
        const sampleCanvasWorld = screenToWorld(sp, camera);
        const sampleLocal = activeInteractionSheet
          ? worldToSheetLocal(sampleCanvasWorld, activeInteractionSheet)
          : sampleCanvasWorld;
        const wp = clampPointToFixedPage(sampleLocal, activeInteractionSheet?.page ?? activePage);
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
      let dx = worldPt.x - dragSelectStartRef.current.x;
      let dy = worldPt.y - dragSelectStartRef.current.y;

      const primary = pageElements.find((el) => selectedSet.has(el.id));
      if (primary && snapToGrid) {
        const b = getElementBBox(primary);
        const targetBox: [number, number, number, number] = [
          b[0] + dx,
          b[1] + dy,
          b[2] + dx,
          b[3] + dy,
        ];
        const others = pageElements.filter((el) => !selectedSet.has(el.id) && el.type === 'shape');
        const smart = computeSmartSnap(targetBox, others, 7);
        if (smart.guides.length > 0) {
          dx += smart.dx;
          dy += smart.dy;
          setSnapGuides(smart.guides);
        } else {
          dx = snapValueToGrid(dx, 8);
          dy = snapValueToGrid(dy, 8);
          setSnapGuides([]);
        }
      }
      setDragOffset({ x: dx, y: dy });
    }
  };

  const executeRadialAction = useCallback(
    (actionId: (typeof RADIAL_SLICES)[number]['id'], anchorWorld: Point2D) => {
      if (
        actionId === 'pen' ||
        actionId === 'text' ||
        actionId === 'eraser' ||
        actionId === 'highlighter' ||
        actionId === 'lasso' ||
        actionId === 'select' ||
        actionId === 'hand'
      ) {
        setActiveTool(actionId);
        return;
      }
      if (actionId === 'figures') {
        setActiveTool('rect');
        return;
      }
      if (actionId === 'colors') {
        const defaultColor = lightCanvas ? '#0f172a' : '#f8fafc';
        setInkColor(defaultColor);
        if (useCanvasStore.getState().selectedIds.length > 0) {
          recolorSelected(defaultColor);
        }
        return;
      }
      if (actionId === 'delete-or-undo') {
        if (useCanvasStore.getState().selectedIds.length > 0) {
          deleteSelected();
        } else {
          undo();
        }
        return;
      }
      if (actionId === 'paste') {
        if (useCanvasStore.getState().clipboard.length > 0) {
          pasteClipboard();
          return;
        }
        if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
          void navigator.clipboard
            .readText()
            .then((text) => {
              if (text && text.trim().length > 0) {
                addTextAt(anchorWorld.x, anchorWorld.y, text, { openEditor: false });
              } else {
                showToast('Clipboard is empty — copy text first or press Ctrl+V');
              }
            })
            .catch(() => {
              showToast('Clipboard access blocked — press Ctrl+V to paste directly');
            });
        } else {
          showToast('Press Ctrl+V to paste text onto the canvas');
        }
      }
    },
    [addTextAt, deleteSelected, lightCanvas, pasteClipboard, recolorSelected, setActiveTool, setInkColor, showToast, undo],
  );

  const finishPointerInteraction = (pointerId: number, cancelled: boolean) => {
    if (radialMenuRef.current && radialMenuRef.current.pointerId === pointerId) {
      const rm = radialMenuRef.current;
      if (rm.triggerMode === 'tap') return;
      radialMenuRef.current = null;
      lastRadialCloseAtRef.current = Date.now();
      setRadialMenu(null);
      if (!cancelled) {
        const dx = rm.currentScreen.x - rm.anchorScreen.x;
        const dy = rm.currentScreen.y - rm.anchorScreen.y;
        const subFigIdx = rm.expandedSub === 'figures' ? computeFigureSubIndex(dx, dy) : null;
        const subColIdx = rm.expandedSub === 'colors' ? computeColorSubIndex(dx, dy) : null;
        if (subFigIdx !== null) {
          setActiveTool(RADIAL_FIGURE_SUBS[subFigIdx]!.tool);
        } else if (subColIdx !== null) {
          const picked = getRadialColorSubs(lightCanvas)[subColIdx];
          if (picked) {
            setInkColor(picked.color);
            if (useCanvasStore.getState().selectedIds.length > 0) {
              recolorSelected(picked.color);
            }
          }
        } else {
          const idx = computeRadialSliceIndex(dx, dy, RADIAL_SLICES.length);
          if (idx !== null) {
            executeRadialAction(RADIAL_SLICES[idx]!.id, rm.anchorWorld);
          }
        }
      }
      return;
    }

    activePointersRef.current.delete(pointerId);
    if (activePointersRef.current.size < 2) pinchStartRef.current = null;
    if (panStartRef.current && activePointersRef.current.size === 0) {
      panStartRef.current = null;
      setIsPanning(false);
    }

    if (activeDrawPointerIdRef.current === pointerId) {
      activeDrawPointerIdRef.current = null;

      if (connectorRotateDragRef.current || connectorEndpointDragRef.current) {
        const preview = connectorEditPreview;
        connectorRotateDragRef.current = null;
        connectorEndpointDragRef.current = null;
        setConnectorEditPreview(null);
        if (!cancelled && preview) {
          updateConnectorEndpoints(preview.elementId, preview.start, preview.end, preview.waypoints);
        }
      } else if (rotateDragRef.current) {
        const preview = rotatePreview;
        rotateDragRef.current = null;
        setRotatePreview(null);
        if (!cancelled && preview) {
          setElementRotation(preview.elementId, preview.rotation);
        }
      } else if (resizeDragRef.current) {
        const preview = resizePreview;
        resizeDragRef.current = null;
        setResizePreview(null);
        if (!cancelled && preview) {
          resizeElement(preview.elementId, preview.rect);
        }
      } else if (activeTool === 'pen' || activeTool === 'highlighter') {
        const rawPoints = drawPointsRef.current;
        drawPointsRef.current = [];
        clearTransientPreview();
        if (!cancelled && rawPoints.length > 0) {
          const finalPoints =
            straightLineLock || shiftPressed ? applyStraightLineConstraint(rawPoints) : rawPoints;
          commitStroke(finalPoints, drawUsedRealPressureRef.current);
        }
      } else if (activeTool === 'eraser') {
        const path = erasePathRef.current;
        erasePathRef.current = [];
        if (!cancelled && path.length > 0) applyErasePath(path);
      } else if ((activeTool === 'select' || activeTool === 'lasso') && marqueeDraft) {
        const m = marqueeDraft;
        setMarqueeDraft(null);
        if (!cancelled) {
          const box: [number, number, number, number] = [
            Math.min(m.start.x, m.end.x),
            Math.min(m.start.y, m.end.y),
            Math.max(m.start.x, m.end.x),
            Math.max(m.start.y, m.end.y),
          ];
          if (box[2] - box[0] > 4 || box[3] - box[1] > 4) {
            selectByMarquee(box);
          }
        }
      } else if (
        (activeTool === 'connector' || activeTool === 'arrow' || activeTool === 'line') &&
        connectorDraft
      ) {
        const draft = connectorDraft;
        setConnectorDraft(null);
        if (!cancelled) {
          const isPlainLine = draft.endArrow === 'none';
          const targetShape = isPlainLine ? null : findTargetShapeForPort(draft.endPoint);
          const startPt = draft.startBinding.fallbackPoint;
          let snappedEnd = draft.endPoint;
          if (!targetShape) {
            if (Math.abs(snappedEnd.y - startPt.y) < 10) {
              snappedEnd = { x: snappedEnd.x, y: startPt.y };
            } else if (Math.abs(snappedEnd.x - startPt.x) < 10) {
              snappedEnd = { x: startPt.x, y: snappedEnd.y };
            }
          }
          const endBinding: ConnectorBinding = targetShape
            ? (() => {
                const nearest = findNearestPort(targetShape, draft.endPoint);
                return {
                  elementId: targetShape.id,
                  portId: nearest.portId,
                  fallbackPoint: nearest.point,
                };
              })()
            : { elementId: null, portId: null, fallbackPoint: snappedEnd };
          const routing =
            !isPlainLine && draft.startBinding.elementId && endBinding.elementId
              ? 'elbow'
              : 'straight';
          addConnector(draft.startBinding, endBinding, routing, draft.endArrow);
        }
      } else if (activeTool === 'frame' && shapeDraft) {
        const d = shapeDraft;
        setShapeDraft(null);
        const w = Math.abs(d.end.x - d.start.x);
        const h = Math.abs(d.end.y - d.start.y);
        if (!cancelled && (w >= 8 || h >= 8)) {
          addFrame(
            Math.min(d.start.x, d.end.x),
            Math.min(d.start.y, d.end.y),
            Math.max(40, w),
            Math.max(40, h),
          );
        }
      } else if (SHAPE_TOOL_MAP[activeTool] && shapeDraft) {
        const d = shapeDraft;
        setShapeDraft(null);
        const kind = SHAPE_TOOL_MAP[activeTool]!;
        const w = Math.abs(d.end.x - d.start.x);
        const h = Math.abs(d.end.y - d.start.y);
        if (!cancelled) {
          if (kind === 'sticky') {
            // Sticky note: click places a comfortable 180x150 note ready to type; drag uses exact dragged size
            const finalW = w < 12 && h < 12 ? 180 : Math.max(100, w);
            const finalH = w < 12 && h < 12 ? 150 : Math.max(80, h);
            addBasicShape(
              'sticky',
              Math.min(d.start.x, d.end.x),
              Math.min(d.start.y, d.end.y),
              finalW,
              finalH,
            );
          } else if (w >= 4 || h >= 4) {
            // Geometric figures: never spawn a default large figure on a bare click — only create at exact dragged size!
            addBasicShape(
              kind,
              Math.min(d.start.x, d.end.x),
              Math.min(d.start.y, d.end.y),
              Math.max(8, w),
              Math.max(8, h),
            );
          }
        }
      }
    }

    if (dragSelectStartRef.current) {
      const offset = dragOffset;
      const pendingTextId = pendingTextEditIdRef.current;
      dragSelectStartRef.current = null;
      pendingTextEditIdRef.current = null;
      setDragOffset(null);
      setSnapGuides([]);
      const moved = Boolean(offset && (Math.abs(offset.x) > 3 || Math.abs(offset.y) > 3));
      if (!cancelled && moved && offset) {
        moveSelected(offset.x, offset.y);
      } else if (!cancelled && !moved && pendingTextId) {
        setEditingTextId(pendingTextId);
      }
    } else {
      pendingTextEditIdRef.current = null;
    }
    if (activePointersRef.current.size === 0) {
      interactionSheetRef.current = null;
    }
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      const state = useCanvasStore.getState();
      const cur = state.camera;
      const layout = computeContinuousPageLayout(
        state.pages,
        state.activePageId,
        undefined,
        state.pageLayoutMode,
      );

      // On multi-page fixed notebooks, plain wheel glides smoothly page-by-page along the active orientation axis;
      // Ctrl+Wheel (or trackpad pinch) always zooms around cursor!
      if (layout && layout.sheets.length > 1 && !e.ctrlKey && !e.metaKey) {
        if (layout.direction === 'horizontal') {
          const primaryDelta =
            Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
          const secondaryDelta =
            Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaY : 0;
          setCamera({
            ...cur,
            x: cur.x - primaryDelta,
            y: cur.y - secondaryDelta,
          });
        } else {
          setCamera({
            ...cur,
            x: cur.x - e.deltaX,
            y: cur.y - e.deltaY,
          });
        }
        return;
      }

      const rect = el.getBoundingClientRect();
      const screenPt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      setCamera(zoomToPoint(cur, screenPt, cur.zoom * factor));
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, [setCamera]);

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
    isPanning
      ? 'cursor-grabbing'
      : spacePressed || activeTool === 'hand' || hoverOutsidePage
        ? 'cursor-grab active:cursor-grabbing'
        : activeTool === 'eraser'
          ? 'cursor-none'
          : activeTool === 'text'
            ? 'cursor-text'
            : activeTool === 'select'
              ? 'cursor-default'
              : 'cursor-crosshair';

  const textEditorScreenPos = editingTextEl
    ? worldToScreen(
        {
          x: editingTextEl.transform.x + activeSheetOffset.x,
          y: editingTextEl.transform.y + activeSheetOffset.y,
        },
        camera,
      )
    : null;

  const renderElementNode = (
    rawEl: CanvasElement,
    sheetPage: Page | null,
    sheetLightCanvas: boolean,
    sheetElementsMap: Map<string, CanvasElement>,
    isActiveSheet: boolean,
  ) => {
    let el = rawEl;
    if (isActiveSheet && resizePreview && resizePreview.elementId === rawEl.id) {
      el = {
        ...el,
        transform: {
          ...el.transform,
          x: resizePreview.rect.x,
          y: resizePreview.rect.y,
          width: resizePreview.rect.width,
          height: resizePreview.rect.height,
        },
      };
    }
    if (isActiveSheet && rotatePreview && rotatePreview.elementId === rawEl.id) {
      el = {
        ...el,
        transform: {
          ...el.transform,
          rotation: rotatePreview.rotation,
        },
      };
    }
    const isSel = isActiveSheet && selectedSet.has(el.id);
    const effectiveDrag =
      !isActiveSheet || (resizePreview && resizePreview.elementId === el.id) ? null : dragOffset;
    if (el.type === 'frame') {
      return (
        <FrameElementNode key={el.id} el={el} selected={isSel} dragOffset={effectiveDrag} />
      );
    }
    if (el.type === 'stroke') {
      return (
        <CommittedStrokeNode
          key={el.id}
          stroke={el}
          selected={isSel}
          dragOffset={effectiveDrag}
          lightCanvas={sheetLightCanvas}
        />
      );
    }
    if (el.type === 'text') {
      const maxPageWidth =
        sheetPage?.kind === 'fixed'
          ? Math.max(60, sheetPage.width - el.transform.x - 20)
          : undefined;
      return (
        <TextElementNode
          key={el.id}
          el={el}
          selected={isSel}
          hiddenForEdit={isActiveSheet && el.id === editingTextId}
          dragOffset={effectiveDrag}
          lightCanvas={sheetLightCanvas}
          maxPageWidth={maxPageWidth}
        />
      );
    }
    if (el.type === 'image') {
      return (
        <AssetImageNode key={el.id} el={el} selected={isSel} dragOffset={effectiveDrag} />
      );
    }
    if (el.type === 'shape') {
      return (
        <ShapeElementNode
          key={el.id}
          el={el}
          selected={isSel}
          hiddenLabelForEdit={isActiveSheet && el.id === editingTextId}
          dragOffset={effectiveDrag}
          showPorts={isActiveSheet && activeTool === 'connector'}
          lightCanvas={sheetLightCanvas}
        />
      );
    }
    if (el.type === 'connector') {
      const effectiveConn =
        isActiveSheet && connectorEditPreview && connectorEditPreview.elementId === el.id
          ? {
              ...el,
              startBinding: {
                elementId: null,
                portId: null,
                fallbackPoint: connectorEditPreview.start,
              },
              endBinding: {
                elementId: null,
                portId: null,
                fallbackPoint: connectorEditPreview.end,
              },
              waypoints: connectorEditPreview.waypoints,
              routing:
                connectorEditPreview.waypoints.length > 0 ? el.routing : ('straight' as const),
            }
          : el;
      return (
        <ConnectorElementNode
          key={el.id}
          el={effectiveConn}
          elementsById={sheetElementsMap}
          selected={isSel}
          dragOffset={
            !isActiveSheet || (connectorEditPreview && connectorEditPreview.elementId === el.id)
              ? null
              : effectiveDrag
          }
          lightCanvas={sheetLightCanvas}
        />
      );
    }
    if (el.type === 'code-diagram') {
      return (
        <CodeDiagramElementNode
          key={el.id}
          el={el}
          selected={isSel}
          dragOffset={effectiveDrag}
        />
      );
    }
    return null;
  };

  return (
    <div
      ref={containerRef}
      data-testid="ink-canvas-surface"
      role="application"
      aria-label="Interactive drawing canvas"
      className={`relative h-full w-full select-none overflow-hidden ${hoverResizeCursor ? '' : cursorClass}`}
      style={{
        touchAction: 'none',
        backgroundColor: outerBg,
        cursor: hoverResizeCursor ?? undefined,
      }}
      onContextMenu={(e) => {
        if ((e.target as HTMLElement).tagName === 'TEXTAREA') return;
        e.preventDefault();
        // Fallback for Samsung Galaxy Tab S-Pen & touch browsers that fire `contextmenu`
        // instead of pointerdown button=2/5 when pressing the S-Pen side button!
        if (radialMenuRef.current || Date.now() - lastRadialCloseAtRef.current < 350) return;
        const sp = getLocalScreenPoint(e.clientX, e.clientY);
        const cw = screenToWorld(sp, camera);
        const sheet = continuousLayout ? findSheetAtWorldPoint(continuousLayout, cw) : null;
        if (sheet && sheet.pageId !== activePageId) {
          setActivePage(sheet.pageId, { scrollIntoView: false });
        }
        const targetSheet = sheet ?? continuousLayout?.activeSheet ?? null;
        const anchorLocal = targetSheet
          ? clampPointToFixedPage(worldToSheetLocal(cw, targetSheet), targetSheet.page)
          : cw;
        const hit = hitTestTopElement(anchorLocal, targetSheet?.pageId ?? activePageId);
        if (hit && (sheet?.pageId !== activePageId || !selectedSet.has(hit.id))) {
          setSelectedIds([hit.parentId ?? hit.id]);
        }
        const tapRadial = {
          pointerId: -1,
          anchorScreen: sp,
          currentScreen: sp,
          anchorWorld: anchorLocal,
          expandedSub: null as 'figures' | 'colors' | null,
          triggerMode: 'tap' as const,
        };
        radialMenuRef.current = tapRadial;
        setRadialMenu(tapRadial);
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPointerInteraction(e.pointerId, false)}
      onPointerCancel={(e) => finishPointerInteraction(e.pointerId, true)}
      onLostPointerCapture={(e) => {
        // Never abort an active Radial Tool Meter on Android Chrome lostpointercapture quirks
        if (radialMenuRef.current && radialMenuRef.current.pointerId === e.pointerId) return;
        finishPointerInteraction(e.pointerId, false);
      }}
      onPointerLeave={() => {
        setEraserCursor(null);
        setSpotlightPos(null);
        setHoveredPdfBlock(null);
      }}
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
        {/* Layer 0: Paper Sheets (continuous one-by-one Portrait vertical / Landscape horizontal) or Infinite Grid */}
        <Layer listening={false}>
          {continuousLayout &&
            continuousLayout.sheets.map((sheet) => {
              const isAct = sheet.pageId === activePageId;
              const labelFontSize = Math.max(10, 12 / Math.max(0.55, Math.min(camera.zoom, 1.4)));
              return (
                <Group key={`sheet-bg-${sheet.pageId}`} x={sheet.x} y={sheet.y} listening={false}>
                  {continuousLayout.sheets.length > 1 && (
                    <KonvaText
                      x={4}
                      y={-(labelFontSize + 8)}
                      text={`${sheet.index + 1}. ${sheet.page.title ?? `Page ${sheet.index + 1}`}`}
                      fontSize={labelFontSize}
                      fontStyle={isAct ? 'bold' : 'normal'}
                      fill={
                        isAct
                          ? '#60a5fa'
                          : theme === 'dark'
                            ? 'rgba(203, 213, 225, 0.72)'
                            : 'rgba(71, 85, 105, 0.8)'
                      }
                      listening={false}
                    />
                  )}
                  <PaperBackgroundLayer
                    page={sheet.page}
                    isActive={isAct && continuousLayout.sheets.length > 1}
                  />
                </Group>
              );
            })}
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

        {/* Layer 1: Committed Frames, Shapes, Connectors, Strokes, Text, Images */}
        <Layer listening={false}>
          {continuousLayout
            ? continuousLayout.sheets.map((sheet) => {
                const isAct = sheet.pageId === activePageId;
                const sheetEls = isAct
                  ? visibleElements
                  : (elementsByPageId.get(sheet.pageId) ?? []);
                const sheetLight = isCanvasLight(theme, sheet.page);
                const sheetMap = isAct
                  ? liveElementsById
                  : new Map(sheetEls.map((item) => [item.id, item]));
                return (
                  <Group
                    key={`sheet-els-${sheet.pageId}`}
                    x={sheet.x}
                    y={sheet.y}
                    clipX={0}
                    clipY={0}
                    clipWidth={sheet.width}
                    clipHeight={sheet.height}
                    listening={false}
                  >
                    {/* Opaque masks for edited typed PDF text lines (stays visible even while actively typing!) */}
                    {sheetEls.map((rawEl) =>
                      rawEl.type === 'text' && rawEl.pdfMaskRect ? (
                        <Rect
                          key={`pdf-mask-${rawEl.id}`}
                          x={rawEl.pdfMaskRect.x}
                          y={rawEl.pdfMaskRect.y}
                          width={rawEl.pdfMaskRect.width}
                          height={rawEl.pdfMaskRect.height}
                          fill={rawEl.pdfMaskRect.color || '#ffffff'}
                          listening={false}
                        />
                      ) : null,
                    )}
                    {sheetEls.map((rawEl) =>
                      renderElementNode(rawEl, sheet.page, sheetLight, sheetMap, isAct),
                    )}
                  </Group>
                );
              })
            : visibleElements.map((rawEl) =>
                renderElementNode(rawEl, activePage, lightCanvas, liveElementsById, true),
              )}
        </Layer>

        {/* Layer 2: Transient Live Ink, Corner Resize Handles, Square Lasso/Marquee, Snap Guides */}
        <Layer ref={liveLayerRef} listening={false}>
          {hoveredPdfBlock && activeTool === 'text' && !editingTextId && (
            <Rect
              x={hoveredPdfBlock.sheetOffset.x + hoveredPdfBlock.block.x - 3}
              y={hoveredPdfBlock.sheetOffset.y + hoveredPdfBlock.block.y - 2}
              width={hoveredPdfBlock.block.width + 6}
              height={hoveredPdfBlock.block.height + 4}
              stroke="#3b82f6"
              strokeWidth={1.25 / camera.zoom}
              dash={[4 / camera.zoom, 3 / camera.zoom]}
              fill="rgba(59, 130, 246, 0.1)"
              cornerRadius={3 / camera.zoom}
              listening={false}
            />
          )}
          <Group x={activeSheetOffset.x} y={activeSheetOffset.y} listening={false}>
          <Path
            ref={liveStrokePathRef}
            data=""
            fill={effectiveInkColor}
            opacity={inkOpacity}
            listening={false}
            perfectDrawEnabled={false}
          />
          {selectedConnectorHandles && activeTool === 'select' && (
            <>
              <Line
                points={[
                  selectedConnectorHandles.mid.x,
                  selectedConnectorHandles.mid.y,
                  selectedConnectorHandles.rotateKnob.x,
                  selectedConnectorHandles.rotateKnob.y,
                ]}
                stroke="#3b82f6"
                strokeWidth={1.5 / camera.zoom}
                listening={false}
              />
              <Circle
                x={selectedConnectorHandles.rotateKnob.x}
                y={selectedConnectorHandles.rotateKnob.y}
                radius={6 / camera.zoom}
                fill="#ffffff"
                stroke="#2563eb"
                strokeWidth={1.8 / camera.zoom}
                listening={false}
              />
              <Circle
                x={selectedConnectorHandles.start.x}
                y={selectedConnectorHandles.start.y}
                radius={5.5 / camera.zoom}
                fill="#ffffff"
                stroke="#2563eb"
                strokeWidth={1.8 / camera.zoom}
                listening={false}
              />
              <Circle
                x={selectedConnectorHandles.end.x}
                y={selectedConnectorHandles.end.y}
                radius={5.5 / camera.zoom}
                fill="#ffffff"
                stroke="#2563eb"
                strokeWidth={1.8 / camera.zoom}
                listening={false}
              />
              {connectorEditPreview && typeof connectorEditPreview.angleDeg === 'number' && (
                <KonvaText
                  x={selectedConnectorHandles.rotateKnob.x + 10 / camera.zoom}
                  y={selectedConnectorHandles.rotateKnob.y - 8 / camera.zoom}
                  text={`${Math.round(connectorEditPreview.angleDeg)}°`}
                  fontSize={12 / camera.zoom}
                  fontStyle="bold"
                  fill="#60a5fa"
                  listening={false}
                />
              )}
            </>
          )}
          {resizableBox && activeTool === 'select' && (
            <>
              {rotateHandlePos && resizeHandles[1] && (
                <>
                  <Line
                    points={[
                      resizeHandles[1].x,
                      resizeHandles[1].y,
                      rotateHandlePos.x,
                      rotateHandlePos.y,
                    ]}
                    stroke="#3b82f6"
                    strokeWidth={1.5 / camera.zoom}
                    listening={false}
                  />
                  <Circle
                    x={rotateHandlePos.x}
                    y={rotateHandlePos.y}
                    radius={6 / camera.zoom}
                    fill="#ffffff"
                    stroke="#2563eb"
                    strokeWidth={1.8 / camera.zoom}
                    listening={false}
                  />
                  {rotatePreview && (
                    <KonvaText
                      x={rotateHandlePos.x + 10 / camera.zoom}
                      y={rotateHandlePos.y - 8 / camera.zoom}
                      text={`${Math.round(rotatePreview.rotation)}°`}
                      fontSize={12 / camera.zoom}
                      fontStyle="bold"
                      fill="#60a5fa"
                      listening={false}
                    />
                  )}
                </>
              )}
              {resizeHandles.map((h) => {
                const hs = 9 / camera.zoom;
                return (
                  <Rect
                    key={`rh-${h.id}`}
                    x={h.x - hs / 2}
                    y={h.y - hs / 2}
                    width={hs}
                    height={hs}
                    fill="#ffffff"
                    stroke="#2563eb"
                    strokeWidth={1.6 / camera.zoom}
                    cornerRadius={2 / camera.zoom}
                    listening={false}
                  />
                );
              })}
            </>
          )}
          {marqueeDraft && (
            <Rect
              x={Math.min(marqueeDraft.start.x, marqueeDraft.end.x)}
              y={Math.min(marqueeDraft.start.y, marqueeDraft.end.y)}
              width={Math.abs(marqueeDraft.end.x - marqueeDraft.start.x)}
              height={Math.abs(marqueeDraft.end.y - marqueeDraft.start.y)}
              stroke="#60a5fa"
              strokeWidth={1.5 / camera.zoom}
              dash={[6 / camera.zoom, 4 / camera.zoom]}
              fill="rgba(59, 130, 246, 0.14)"
              listening={false}
            />
          )}
          {shapeDraft && (() => {
            const sx = Math.min(shapeDraft.start.x, shapeDraft.end.x);
            const sy = Math.min(shapeDraft.start.y, shapeDraft.end.y);
            const sw = Math.abs(shapeDraft.end.x - shapeDraft.start.x);
            const sh = Math.abs(shapeDraft.end.y - shapeDraft.start.y);
            if (sw < 2 && sh < 2) return null;
            const kind = SHAPE_TOOL_MAP[activeTool];
            if (kind === 'ellipse') {
              return (
                <Ellipse
                  x={sx + sw / 2}
                  y={sy + sh / 2}
                  radiusX={Math.max(1, sw / 2)}
                  radiusY={Math.max(1, sh / 2)}
                  stroke={effectiveInkColor}
                  strokeWidth={2 / camera.zoom}
                  dash={[6 / camera.zoom, 4 / camera.zoom]}
                  fill="transparent"
                  listening={false}
                />
              );
            }
            if (kind === 'diamond') {
              return (
                <Line
                  points={[sx + sw / 2, sy, sx + sw, sy + sh / 2, sx + sw / 2, sy + sh, sx, sy + sh / 2]}
                  closed
                  stroke={effectiveInkColor}
                  strokeWidth={2 / camera.zoom}
                  dash={[6 / camera.zoom, 4 / camera.zoom]}
                  fill="transparent"
                  listening={false}
                />
              );
            }
            if (kind === 'triangle') {
              return (
                <Line
                  points={[sx + sw / 2, sy, sx + sw, sy + sh, sx, sy + sh]}
                  closed
                  stroke={effectiveInkColor}
                  strokeWidth={2 / camera.zoom}
                  dash={[6 / camera.zoom, 4 / camera.zoom]}
                  fill="transparent"
                  listening={false}
                />
              );
            }
            return (
              <Rect
                x={sx}
                y={sy}
                width={sw}
                height={sh}
                stroke={effectiveInkColor}
                strokeWidth={2 / camera.zoom}
                dash={[6 / camera.zoom, 4 / camera.zoom]}
                fill="transparent"
                listening={false}
              />
            );
          })()}
          {connectorDraft &&
            (connectorDraft.endArrow === 'none' ? (
              <Line
                points={[
                  connectorDraft.startBinding.fallbackPoint.x,
                  connectorDraft.startBinding.fallbackPoint.y,
                  connectorDraft.endPoint.x,
                  connectorDraft.endPoint.y,
                ]}
                stroke={effectiveInkColor}
                strokeWidth={2.5 / camera.zoom}
                lineCap="round"
                listening={false}
              />
            ) : (
              <Arrow
                points={[
                  connectorDraft.startBinding.fallbackPoint.x,
                  connectorDraft.startBinding.fallbackPoint.y,
                  connectorDraft.endPoint.x,
                  connectorDraft.endPoint.y,
                ]}
                stroke={effectiveInkColor}
                fill={effectiveInkColor}
                strokeWidth={2.5 / camera.zoom}
                pointerLength={10}
                pointerWidth={8}
                listening={false}
              />
            ))}
          {snapGuides.map((g, i) =>
            g.orientation === 'vertical' ? (
              <Line
                key={`sg-${i}`}
                points={[g.position, -10000, g.position, 10000]}
                stroke="#38bdf8"
                strokeWidth={1 / camera.zoom}
                dash={[4 / camera.zoom, 4 / camera.zoom]}
                listening={false}
              />
            ) : (
              <Line
                key={`sg-${i}`}
                points={[-10000, g.position, 10000, g.position]}
                stroke="#38bdf8"
                strokeWidth={1 / camera.zoom}
                dash={[4 / camera.zoom, 4 / camera.zoom]}
                listening={false}
              />
            ),
          )}
          {elkPreview &&
            Object.entries(elkPreview.positions).map(([id, pos]) => {
              const orig = liveElementsById.get(id);
              if (!orig) return null;
              return (
                <Rect
                  key={`elk-${id}`}
                  x={pos.x}
                  y={pos.y}
                  width={orig.transform.width}
                  height={orig.transform.height}
                  stroke="#10b981"
                  strokeWidth={2 / camera.zoom}
                  dash={[6 / camera.zoom, 4 / camera.zoom]}
                  fill="rgba(16, 185, 129, 0.14)"
                  cornerRadius={8}
                  listening={false}
                />
              );
            })}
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
          </Group>
        </Layer>
      </Stage>

      {/* Borderless Free-Flow Inline Text Editor Overlay */}
      {editingTextEl && textEditorScreenPos && (() => {
        const maxWorldW =
          activePage?.kind === 'fixed'
            ? Math.max(60, activePage.width - editingTextEl.transform.x - 20)
            : 760;
        const measured = measureFreeFlowText({
          text: textDraft,
          fontFamily: editingTextEl.fontFamily,
          fontSize: editingTextEl.fontSize,
          fontWeight: editingTextEl.fontWeight,
          italic: editingTextEl.italic,
          lineHeight: editingTextEl.lineHeight,
          maxWidth: maxWorldW,
          padding: 6,
        });
        const adaptiveColor = resolveAdaptiveColor(editingTextEl.style.strokeColor, lightCanvas);
        const hasHighlight = Boolean(
          editingTextEl.style.fillColor && editingTextEl.style.fillColor !== 'transparent',
        );
        return (
          <textarea
            ref={textAreaRef}
            aria-label="Edit canvas text"
            data-testid="canvas-text-editor"
            placeholder=""
            spellCheck={false}
            value={textDraft}
            onChange={(e) => {
              const val = e.target.value;
              textDraftRef.current = val;
              setTextDraft(val);
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onBlur={(e) => {
              if (
                e.relatedTarget instanceof HTMLElement &&
                e.relatedTarget.closest('[data-testid="text-formatting-bar"]')
              ) {
                return;
              }
              commitActiveTextEdit();
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              const mod = e.ctrlKey || e.metaKey;
              if (e.key === 'Escape' || (e.key === 'Enter' && mod)) {
                e.preventDefault();
                commitActiveTextEdit();
                return;
              }
              if (mod && e.key.toLowerCase() === 'b') {
                e.preventDefault();
                updateTextFormatting({ fontWeight: editingTextEl.fontWeight >= 600 ? 500 : 700 });
                return;
              }
              if (mod && e.key.toLowerCase() === 'i') {
                e.preventDefault();
                updateTextFormatting({ italic: !editingTextEl.italic });
                return;
              }
              if (mod && e.key.toLowerCase() === 'u') {
                e.preventDefault();
                updateTextFormatting({ underline: !editingTextEl.underline });
                return;
              }
              if (mod && e.shiftKey && e.key.toLowerCase() === 'x') {
                e.preventDefault();
                updateTextFormatting({ strikethrough: !editingTextEl.strikethrough });
                return;
              }
              if (e.key === 'Tab') {
                e.preventDefault();
                transformTextContent(e.shiftKey ? 'outdent' : 'indent');
                return;
              }
            }}
            style={{
              position: 'absolute',
              left: textEditorScreenPos.x,
              top: textEditorScreenPos.y,
              width: `${Math.max(24, measured.width * camera.zoom)}px`,
              height: `${Math.max(24, measured.height * camera.zoom)}px`,
              padding: `${6 * camera.zoom}px`,
              fontFamily: editingTextEl.fontFamily,
              fontSize: `${editingTextEl.fontSize * camera.zoom}px`,
              fontWeight: editingTextEl.fontWeight,
              fontStyle: editingTextEl.italic ? 'italic' : 'normal',
              textDecoration: buildTextDecoration(editingTextEl.underline, editingTextEl.strikethrough) || 'none',
              letterSpacing: editingTextEl.letterSpacing
                ? `${editingTextEl.letterSpacing * camera.zoom}px`
                : 'normal',
              textAlign: editingTextEl.align,
              color: adaptiveColor,
              caretColor: adaptiveColor,
              backgroundColor: hasHighlight ? editingTextEl.style.fillColor : 'transparent',
              borderRadius: hasHighlight ? `${6 * camera.zoom}px` : '0px',
              lineHeight: editingTextEl.lineHeight,
              border: 'none',
              outline: 'none',
              boxShadow: 'none',
              resize: 'none',
              overflow: 'hidden',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
            className="z-30"
          />
        );
      })()}

      {/* Inline Editor Inside Sticky Note or Shape Label */}
      {editingShapeEl && (() => {
        const shapeScreenPos = worldToScreen(
          {
            x: editingShapeEl.transform.x + activeSheetOffset.x,
            y: editingShapeEl.transform.y + activeSheetOffset.y,
          },
          camera,
        );
        const isSticky = editingShapeEl.shapeKind === 'sticky';
        const fontSize = editingShapeEl.fontSize ?? (isSticky ? 16 : 13);
        const pad = (isSticky ? 12 : 8) * camera.zoom;
        const textColor = isSticky
          ? '#1e293b'
          : resolveAdaptiveColor(editingShapeEl.textColor ?? '#f8fafc', lightCanvas);
        return (
          <textarea
            ref={textAreaRef}
            aria-label={isSticky ? 'Edit sticky note' : 'Edit shape label'}
            data-testid="canvas-shape-editor"
            placeholder={isSticky ? 'Write a note...' : 'Label...'}
            spellCheck={false}
            value={textDraft}
            onChange={(e) => {
              const val = e.target.value;
              textDraftRef.current = val;
              setTextDraft(val);
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onBlur={() => commitActiveTextEdit()}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
                e.preventDefault();
                commitActiveTextEdit();
              }
            }}
            style={{
              position: 'absolute',
              left: shapeScreenPos.x,
              top: shapeScreenPos.y,
              width: `${Math.max(40, editingShapeEl.transform.width * camera.zoom)}px`,
              height: `${Math.max(32, editingShapeEl.transform.height * camera.zoom)}px`,
              padding: `${pad}px`,
              fontFamily: isSticky
                ? "'Excalifont', 'Segoe Print', cursive"
                : 'Inter, system-ui, sans-serif',
              fontSize: `${fontSize * camera.zoom}px`,
              fontWeight: isSticky ? 500 : 600,
              textAlign: isSticky || editingShapeEl.shapeKind === 'swimlane' ? 'left' : 'center',
              color: textColor,
              caretColor: textColor,
              backgroundColor: 'transparent',
              lineHeight: 1.4,
              border: 'none',
              outline: 'none',
              boxShadow: 'none',
              resize: 'none',
              overflow: 'hidden',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
            className="z-30 placeholder-slate-700/40"
          />
        );
      })()}

      {/* Right-Click Hold Radial Tool Meter */}
      {radialMenu && (
        <RadialToolMeter
          center={radialMenu.anchorScreen}
          cursor={radialMenu.currentScreen}
          stageWidth={stageSize.width}
          stageHeight={stageSize.height}
          activeTool={activeTool}
          activeColor={effectiveInkColor}
          lightCanvas={lightCanvas}
          hasSelection={selectedIds.length > 0}
          expandedSub={radialMenu.expandedSub}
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
