import React from 'react';
import {
  ArrowUpRight,
  BoxSelect,
  Circle,
  ClipboardPaste,
  Diamond,
  Eraser,
  Hand,
  Highlighter,
  Minus,
  MousePointer2,
  Palette,
  PenTool,
  Shapes,
  Square,
  Trash2,
  Triangle,
  Type,
  Undo2,
} from 'lucide-react';
import type { Point2D } from '@/core/model';
import type { ActiveCanvasTool } from './canvasStore';
import {
  COLOR_ARC_END_DEG,
  COLOR_ARC_START_DEG,
  FIGURE_ARC_END_DEG,
  FIGURE_ARC_START_DEG,
  RADIAL_DEAD_ZONE,
  RADIAL_FIGURE_SUBS,
  RADIAL_OUTER_R,
  RADIAL_SLICES,
  computeColorSubIndex,
  computeFigureSubIndex,
  computeRadialSliceIndex,
  getRadialColorSubs,
  type RadialActionId,
} from './radialMenuConfig';

const RADIAL_ICONS: Record<RadialActionId, React.ComponentType<{ className?: string }>> = {
  pen: PenTool,
  text: Type,
  eraser: Eraser,
  colors: Palette,
  highlighter: Highlighter,
  paste: ClipboardPaste,
  lasso: BoxSelect,
  select: MousePointer2,
  hand: Hand,
  figures: Shapes,
  'delete-or-undo': Trash2,
};

const FIGURE_ICONS: Partial<Record<ActiveCanvasTool, React.ComponentType<{ className?: string }>>> = {
  rect: Square,
  ellipse: Circle,
  connector: ArrowUpRight,
  line: Minus,
  diamond: Diamond,
  triangle: Triangle,
};

const INNER_R = 38;
const LABEL_R = 85;
const SUB_INNER_R = RADIAL_OUTER_R + 6;
const SUB_OUTER_R = RADIAL_OUTER_R + 66;
const SUB_LABEL_R = (SUB_INNER_R + SUB_OUTER_R) / 2;

function polarToCartesian(cx: number, cy: number, r: number, angleDegFromTop: number): Point2D {
  const rad = ((angleDegFromTop - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeRingSector(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startDeg: number,
  endDeg: number,
): string {
  const p1 = polarToCartesian(cx, cy, rOuter, startDeg);
  const p2 = polarToCartesian(cx, cy, rOuter, endDeg);
  const p3 = polarToCartesian(cx, cy, rInner, endDeg);
  const p4 = polarToCartesian(cx, cy, rInner, startDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

interface RadialToolMeterProps {
  center: Point2D;
  cursor: Point2D;
  stageWidth: number;
  stageHeight: number;
  activeTool: string;
  activeColor: string;
  lightCanvas: boolean;
  hasSelection: boolean;
  expandedSub: 'figures' | 'colors' | null;
}

export function RadialToolMeter({
  center,
  cursor,
  stageWidth,
  stageHeight,
  activeTool,
  activeColor,
  lightCanvas,
  hasSelection,
  expandedSub,
}: RadialToolMeterProps) {
  const maxVisualR = SUB_OUTER_R + 10;
  const clampedCenter: Point2D = {
    x: Math.max(maxVisualR, Math.min(Math.max(maxVisualR, stageWidth - maxVisualR), center.x)),
    y: Math.max(maxVisualR, Math.min(Math.max(maxVisualR, stageHeight - maxVisualR), center.y)),
  };

  const dx = cursor.x - center.x;
  const dy = cursor.y - center.y;
  const dist = Math.hypot(dx, dy);

  const colorSubs = getRadialColorSubs(lightCanvas);
  const subFigureIdx = expandedSub === 'figures' ? computeFigureSubIndex(dx, dy) : null;
  const subColorIdx = expandedSub === 'colors' ? computeColorSubIndex(dx, dy) : null;
  const hoveredFigure = subFigureIdx !== null ? RADIAL_FIGURE_SUBS[subFigureIdx]! : null;
  const hoveredColor = subColorIdx !== null ? colorSubs[subColorIdx]! : null;

  const hoveredIdx =
    hoveredFigure !== null
      ? RADIAL_SLICES.findIndex((s) => s.id === 'figures')
      : hoveredColor !== null
        ? RADIAL_SLICES.findIndex((s) => s.id === 'colors')
        : computeRadialSliceIndex(dx, dy, RADIAL_SLICES.length, RADIAL_DEAD_ZONE);
  const hoveredSlice = hoveredIdx !== null && hoveredIdx >= 0 ? RADIAL_SLICES[hoveredIdx]! : null;

  const size = maxVisualR * 2;
  const half = size / 2;
  const step = 360 / RADIAL_SLICES.length;
  const gapDeg = 2.0;

  const figStep = (FIGURE_ARC_END_DEG - FIGURE_ARC_START_DEG) / RADIAL_FIGURE_SUBS.length;
  const colStep = (COLOR_ARC_END_DEG - COLOR_ARC_START_DEG) / colorSubs.length;
  const subGapDeg = 2;

  const pointerAngleDeg = ((Math.atan2(dy, dx) * 180) / Math.PI + 90 + 360) % 360;
  const needleLen = hoveredFigure || hoveredColor ? SUB_INNER_R + 6 : INNER_R + 12;
  const needleTip = polarToCartesian(half, half, needleLen, pointerAngleDeg);
  const needleColor = hoveredColor
    ? hoveredColor.color
    : hoveredFigure
      ? '#4ade80'
      : hoveredSlice?.id === 'delete-or-undo' && hasSelection
        ? '#f87171'
        : '#60a5fa';

  const isFigureToolActive = RADIAL_FIGURE_SUBS.some((f) => f.tool === activeTool);

  const centerReadout = hoveredColor
    ? hoveredColor.name
    : hoveredFigure
      ? hoveredFigure.shortLabel
      : hoveredSlice
        ? hoveredSlice.id === 'delete-or-undo'
          ? hasSelection
            ? 'Delete'
            : 'Undo'
          : hoveredSlice.shortLabel
        : 'Cancel';

  return (
    <div
      data-testid="radial-tool-meter"
      aria-label="Quick tool radial meter"
      className="pointer-events-none absolute z-40 select-none"
      style={{
        left: clampedCenter.x - half,
        top: clampedCenter.y - half,
        width: size,
        height: size,
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="drop-shadow-[0_14px_32px_rgba(0,0,0,0.55)]"
      >
        {/* Outer meter rim */}
        <circle
          cx={half}
          cy={half}
          r={RADIAL_OUTER_R + 4}
          fill="rgba(18, 19, 22, 0.90)"
          stroke="rgba(255, 255, 255, 0.14)"
          strokeWidth={1.5}
        />

        {/* Main 10-slice meter wedges */}
        {RADIAL_SLICES.map((slice, idx) => {
          const centerDeg = idx * step;
          const startDeg = centerDeg - step / 2 + gapDeg / 2;
          const endDeg = centerDeg + step / 2 - gapDeg / 2;
          const isHovered = hoveredIdx === idx;
          const isDeleteSlice = slice.id === 'delete-or-undo' && hasSelection;
          const isCurrent =
            activeTool === slice.id || (slice.id === 'figures' && isFigureToolActive);
          const d = describeRingSector(half, half, INNER_R, RADIAL_OUTER_R, startDeg, endDeg);
          return (
            <path
              key={slice.id}
              d={d}
              fill={
                isHovered
                  ? isDeleteSlice
                    ? '#dc2626'
                    : '#2563eb'
                  : isDeleteSlice
                    ? 'rgba(220, 38, 38, 0.24)'
                    : isCurrent
                      ? 'rgba(37, 99, 235, 0.28)'
                      : 'rgba(38, 41, 48, 0.92)'
              }
              stroke={
                isHovered
                  ? isDeleteSlice
                    ? '#fca5a5'
                    : '#93c5fd'
                  : isDeleteSlice
                    ? 'rgba(248, 113, 113, 0.55)'
                    : isCurrent
                      ? 'rgba(96, 165, 250, 0.6)'
                      : 'rgba(255, 255, 255, 0.08)'
              }
              strokeWidth={isHovered ? 2 : 1}
              className="transition-colors duration-75"
            />
          );
        })}

        {/* Expandable Left Outer Figure Sub-Arc */}
        {expandedSub === 'figures' &&
          RADIAL_FIGURE_SUBS.map((fig, idx) => {
            const startDeg = FIGURE_ARC_START_DEG + idx * figStep + subGapDeg / 2;
            const endDeg = FIGURE_ARC_START_DEG + (idx + 1) * figStep - subGapDeg / 2;
            const isHovered = subFigureIdx === idx;
            const isCurrent = activeTool === fig.tool;
            const d = describeRingSector(half, half, SUB_INNER_R, SUB_OUTER_R, startDeg, endDeg);
            return (
              <path
                key={fig.tool}
                d={d}
                fill={
                  isHovered
                    ? '#16a34a'
                    : isCurrent
                      ? 'rgba(22, 163, 74, 0.34)'
                      : 'rgba(24, 27, 34, 0.96)'
                }
                stroke={
                  isHovered
                    ? '#86efac'
                    : isCurrent
                      ? 'rgba(74, 222, 128, 0.7)'
                      : 'rgba(255, 255, 255, 0.14)'
                }
                strokeWidth={isHovered ? 2 : 1}
                className="transition-colors duration-75"
              />
            );
          })}

        {/* Expandable Right Outer Color Sub-Arc */}
        {expandedSub === 'colors' &&
          colorSubs.map((col, idx) => {
            const startDeg = COLOR_ARC_START_DEG + idx * colStep + subGapDeg / 2;
            const endDeg = COLOR_ARC_START_DEG + (idx + 1) * colStep - subGapDeg / 2;
            const isHovered = subColorIdx === idx;
            const isCurrent = activeColor.toLowerCase() === col.color.toLowerCase();
            const d = describeRingSector(half, half, SUB_INNER_R, SUB_OUTER_R, startDeg, endDeg);
            return (
              <path
                key={col.name}
                d={d}
                fill={isHovered ? '#2563eb' : 'rgba(24, 27, 34, 0.96)'}
                stroke={
                  isHovered
                    ? '#ffffff'
                    : isCurrent
                      ? '#60a5fa'
                      : 'rgba(255, 255, 255, 0.14)'
                }
                strokeWidth={isHovered || isCurrent ? 2 : 1}
                className="transition-colors duration-75"
              />
            );
          })}

        {/* Inner meter hub */}
        <circle
          cx={half}
          cy={half}
          r={INNER_R - 2}
          fill="#16181d"
          stroke={hoveredSlice || hoveredColor || hoveredFigure ? needleColor : 'rgba(255, 255, 255, 0.18)'}
          strokeWidth={2}
        />

        {/* Dynamic meter pointer needle toward cursor */}
        {dist >= RADIAL_DEAD_ZONE && (
          <line
            x1={half}
            y1={half}
            x2={needleTip.x}
            y2={needleTip.y}
            stroke={needleColor}
            strokeWidth={3}
            strokeLinecap="round"
          />
        )}
      </svg>

      {/* Main wedge icons & short labels */}
      {RADIAL_SLICES.map((slice, idx) => {
        const isDeleteMode = slice.id === 'delete-or-undo' && hasSelection;
        const Icon =
          slice.id === 'delete-or-undo'
            ? isDeleteMode
              ? Trash2
              : Undo2
            : RADIAL_ICONS[slice.id];
        const label =
          slice.id === 'delete-or-undo' ? (isDeleteMode ? 'Delete' : 'Undo') : slice.shortLabel;
        const pos = polarToCartesian(half, half, LABEL_R, idx * step);
        const isHovered = hoveredIdx === idx;
        return (
          <div
            key={`lbl-${slice.id}`}
            style={{ left: pos.x, top: pos.y }}
            className={`absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center transition-transform duration-75 ${
              isHovered
                ? 'scale-110 text-white'
                : isDeleteMode
                  ? 'text-red-300'
                  : 'text-slate-300'
            }`}
          >
            {slice.id === 'colors' ? (
              <span
                className="h-4 w-4 rounded-full border-2 border-white/80 shadow-sm"
                style={{ backgroundColor: activeColor }}
              />
            ) : (
              <Icon className="h-4 w-4" />
            )}
            <span className="mt-0.5 text-[9px] font-semibold leading-none tracking-tight">
              {label}
            </span>
          </div>
        );
      })}

      {/* Outer Figure sub-arc icons & labels */}
      {expandedSub === 'figures' &&
        RADIAL_FIGURE_SUBS.map((fig, idx) => {
          const Icon = FIGURE_ICONS[fig.tool] ?? Square;
          const midDeg = FIGURE_ARC_START_DEG + (idx + 0.5) * figStep;
          const pos = polarToCartesian(half, half, SUB_LABEL_R, midDeg);
          const isHovered = subFigureIdx === idx;
          return (
            <div
              key={`fig-lbl-${fig.tool}`}
              style={{ left: pos.x, top: pos.y }}
              className={`absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center transition-transform duration-75 ${
                isHovered ? 'scale-110 text-white' : 'text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="mt-0.5 text-[9px] font-semibold leading-none tracking-tight">
                {fig.shortLabel}
              </span>
            </div>
          );
        })}

      {/* Outer Color sub-arc swatches & labels */}
      {expandedSub === 'colors' &&
        colorSubs.map((col, idx) => {
          const midDeg = COLOR_ARC_START_DEG + (idx + 0.5) * colStep;
          const pos = polarToCartesian(half, half, SUB_LABEL_R, midDeg);
          const isHovered = subColorIdx === idx;
          return (
            <div
              key={`col-lbl-${col.name}`}
              style={{ left: pos.x, top: pos.y }}
              className={`absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center transition-transform duration-75 ${
                isHovered ? 'scale-110 text-white' : 'text-slate-200'
              }`}
            >
              <span
                className="h-4 w-4 rounded-full border border-white/75 shadow"
                style={{ backgroundColor: col.color }}
              />
              <span className="mt-0.5 text-[9px] font-semibold leading-none tracking-tight">
                {col.name}
              </span>
            </div>
          );
        })}

      {/* Center hub readout */}
      <div
        style={{ left: half, top: half, width: INNER_R * 2 - 8 }}
        className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center text-center"
      >
        <span className="text-[10px] font-bold leading-tight text-white">{centerReadout}</span>
      </div>
    </div>
  );
}
