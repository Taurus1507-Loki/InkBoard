import React from 'react';
import {
  BoxSelect,
  ClipboardPaste,
  Eraser,
  Highlighter,
  MousePointer2,
  PenTool,
  Type,
  Undo2,
} from 'lucide-react';
import type { Point2D } from '@/core/model';
import {
  RADIAL_DEAD_ZONE,
  RADIAL_SLICES,
  computeRadialSliceIndex,
  type RadialActionId,
} from './radialMenuConfig';

const RADIAL_ICONS: Record<RadialActionId, React.ComponentType<{ className?: string }>> = {
  pen: PenTool,
  text: Type,
  eraser: Eraser,
  highlighter: Highlighter,
  paste: ClipboardPaste,
  lasso: BoxSelect,
  select: MousePointer2,
  undo: Undo2,
};

const OUTER_R = 114;
const INNER_R = 36;
const LABEL_R = 76;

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
}

export function RadialToolMeter({
  center,
  cursor,
  stageWidth,
  stageHeight,
  activeTool,
}: RadialToolMeterProps) {
  const margin = OUTER_R + 14;
  const clampedCenter: Point2D = {
    x: Math.max(margin, Math.min(Math.max(margin, stageWidth - margin), center.x)),
    y: Math.max(margin, Math.min(Math.max(margin, stageHeight - margin), center.y)),
  };

  const dx = cursor.x - center.x;
  const dy = cursor.y - center.y;
  const dist = Math.hypot(dx, dy);
  const hoveredIdx = computeRadialSliceIndex(dx, dy, RADIAL_SLICES.length, RADIAL_DEAD_ZONE);
  const hoveredSlice = hoveredIdx !== null ? RADIAL_SLICES[hoveredIdx]! : null;

  const size = (OUTER_R + 12) * 2;
  const half = size / 2;
  const step = 360 / RADIAL_SLICES.length;
  const gapDeg = 2.4;

  // Meter needle angle (follows exact pointer direction smoothly)
  const pointerAngleDeg = ((Math.atan2(dy, dx) * 180) / Math.PI + 90 + 360) % 360;
  const needleTip = polarToCartesian(half, half, INNER_R + 12, pointerAngleDeg);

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
          r={OUTER_R + 4}
          fill="rgba(18, 19, 22, 0.88)"
          stroke="rgba(255, 255, 255, 0.14)"
          strokeWidth={1.5}
        />

        {/* Meter wedges */}
        {RADIAL_SLICES.map((slice, idx) => {
          const centerDeg = idx * step;
          const startDeg = centerDeg - step / 2 + gapDeg / 2;
          const endDeg = centerDeg + step / 2 - gapDeg / 2;
          const isHovered = hoveredIdx === idx;
          const isCurrent = activeTool === slice.id;
          const d = describeRingSector(half, half, INNER_R, OUTER_R, startDeg, endDeg);
          return (
            <path
              key={slice.id}
              d={d}
              fill={
                isHovered
                  ? '#2563eb'
                  : isCurrent
                    ? 'rgba(37, 99, 235, 0.28)'
                    : 'rgba(38, 41, 48, 0.92)'
              }
              stroke={
                isHovered
                  ? '#93c5fd'
                  : isCurrent
                    ? 'rgba(96, 165, 250, 0.6)'
                    : 'rgba(255, 255, 255, 0.08)'
              }
              strokeWidth={isHovered ? 2 : 1}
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
          stroke={hoveredSlice ? '#60a5fa' : 'rgba(255, 255, 255, 0.18)'}
          strokeWidth={2}
        />

        {/* Dynamic meter pointer needle toward cursor */}
        {dist >= RADIAL_DEAD_ZONE && (
          <line
            x1={half}
            y1={half}
            x2={needleTip.x}
            y2={needleTip.y}
            stroke="#60a5fa"
            strokeWidth={3}
            strokeLinecap="round"
          />
        )}
      </svg>

      {/* Crisp icons & short labels positioned on each wedge */}
      {RADIAL_SLICES.map((slice, idx) => {
        const Icon = RADIAL_ICONS[slice.id];
        const pos = polarToCartesian(half, half, LABEL_R, idx * step);
        const isHovered = hoveredIdx === idx;
        return (
          <div
            key={`lbl-${slice.id}`}
            style={{ left: pos.x, top: pos.y }}
            className={`absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center transition-transform duration-75 ${
              isHovered ? 'scale-110 text-white' : 'text-slate-300'
            }`}
          >
            <Icon className="h-4 w-4" />
            <span className="mt-0.5 text-[10px] font-semibold leading-none tracking-tight">
              {slice.shortLabel}
            </span>
          </div>
        );
      })}

      {/* Center hub readout */}
      <div
        style={{ left: half, top: half, width: INNER_R * 2 - 8 }}
        className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center text-center"
      >
        <span className="text-[10px] font-bold leading-tight text-white">
          {hoveredSlice ? hoveredSlice.shortLabel : 'Cancel'}
        </span>
      </div>
    </div>
  );
}
