import React, { useRef, useState } from 'react';
import type { BezierCurvePoints } from '../types/editor';
import {
  BEZIER_EASING_PRESETS,
  clampBezierPoints,
  solveCubicBezier,
} from '../engine/timelineMath';

interface BezierGraphEditorProps {
  value: BezierCurvePoints;
  onChange: (next: BezierCurvePoints) => void;
  activeLabel?: string;
}

const SVG_W = 220;
const SVG_H = 148;
const PLOT_LEFT = 22;
const PLOT_WIDTH = 176;
const PLOT_BOTTOM = 118;
const PLOT_HEIGHT = 88;

function toSvgX(x: number): number {
  return PLOT_LEFT + x * PLOT_WIDTH;
}

function toSvgY(y: number): number {
  return PLOT_BOTTOM - y * PLOT_HEIGHT;
}

const PRESET_CHIPS: Array<{
  id: keyof typeof BEZIER_EASING_PRESETS;
  label: string;
}> = [
  { id: 'linear', label: 'Linear' },
  { id: 'easeIn', label: 'Ease In' },
  { id: 'easeOut', label: 'Ease Out' },
  { id: 'easeInOut', label: 'In-Out' },
  { id: 'spring', label: 'Spring' },
];

export const BezierGraphEditor: React.FC<BezierGraphEditorProps> = ({
  value,
  onChange,
  activeLabel,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [draggingHandle, setDraggingHandle] = useState<'p1' | 'p2' | null>(null);

  const [x1, y1, x2, y2] = value;

  const p0x = toSvgX(0);
  const p0y = toSvgY(0);
  const p1x = toSvgX(x1);
  const p1y = toSvgY(y1);
  const p2x = toSvgX(x2);
  const p2y = toSvgY(y2);
  const p3x = toSvgX(1);
  const p3y = toSvgY(1);

  const curvePath = `M ${p0x} ${p0y} C ${p1x} ${p1y}, ${p2x} ${p2y}, ${p3x} ${p3y}`;

  // Sample velocity cadence dots along curve so spacing visualizes acceleration
  const sampleDots: Array<{ cx: number; cy: number }> = [];
  for (let i = 1; i <= 7; i++) {
    const t = i / 8;
    const val = solveCubicBezier(t, x1, y1, x2, y2);
    sampleDots.push({ cx: toSvgX(t), cy: toSvgY(val) });
  }

  const pointerToNormalized = (clientX: number, clientY: number): [number, number] => {
    const svg = svgRef.current;
    if (!svg) return [0.5, 0.5];
    const rect = svg.getBoundingClientRect();
    const scaleX = SVG_W / Math.max(1, rect.width);
    const scaleY = SVG_H / Math.max(1, rect.height);
    const svgX = (clientX - rect.left) * scaleX;
    const svgY = (clientY - rect.top) * scaleY;
    const nx = (svgX - PLOT_LEFT) / PLOT_WIDTH;
    const ny = (PLOT_BOTTOM - svgY) / PLOT_HEIGHT;
    return [nx, ny];
  };

  const handlePointerDown = (handle: 'p1' | 'p2') => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setDraggingHandle(handle);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!draggingHandle) return;
    const [nx, ny] = pointerToNormalized(e.clientX, e.clientY);
    const next: BezierCurvePoints =
      draggingHandle === 'p1' ? [nx, ny, x2, y2] : [x1, y1, nx, ny];
    onChange(clampBezierPoints(next));
  };

  const handlePointerUp = () => {
    setDraggingHandle(null);
  };

  const handleKeyAdjust =
    (handle: 'p1' | 'p2') => (e: React.KeyboardEvent) => {
      const step = e.shiftKey ? 0.1 : 0.04;
      let dx = 0;
      let dy = 0;
      if (e.key === 'ArrowLeft') dx = -step;
      else if (e.key === 'ArrowRight') dx = step;
      else if (e.key === 'ArrowUp') dy = step;
      else if (e.key === 'ArrowDown') dy = -step;
      else return;
      e.preventDefault();
      const next: BezierCurvePoints =
        handle === 'p1'
          ? [x1 + dx, y1 + dy, x2, y2]
          : [x1, y1, x2 + dx, y2 + dy];
      onChange(clampBezierPoints(next));
    };

  const matchesPreset = (pts: BezierCurvePoints) =>
    Math.abs(pts[0] - x1) < 0.02 &&
    Math.abs(pts[1] - y1) < 0.02 &&
    Math.abs(pts[2] - x2) < 0.02 &&
    Math.abs(pts[3] - y2) < 0.02;

  return (
    <div
      data-testid="keyframe-graph-editor"
      className="rounded-lg border border-white/10 bg-[#090C12]/90 p-2 space-y-1.5"
    >
      <div className="flex items-center justify-between gap-1">
        <span className="text-[10px] font-semibold text-zinc-200">
          Bezier Curve Graph
        </span>
        {activeLabel && (
          <span
            data-testid="bezier-active-target"
            className="text-[9px] font-mono-tabular text-amber-300 truncate max-w-[130px]"
          >
            {activeLabel}
          </span>
        )}
      </div>

      {/* Quick Curve Presets */}
      <div className="grid grid-cols-5 gap-1">
        {PRESET_CHIPS.map((preset) => {
          const pts = BEZIER_EASING_PRESETS[preset.id];
          const active = matchesPreset(pts);
          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`bezier-preset-${preset.id}`}
              aria-pressed={active}
              onClick={() => onChange([...pts] as BezierCurvePoints)}
              className={`py-1 rounded text-[9px] font-medium border transition-colors ${
                active
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Interactive SVG Graph */}
      <svg
        ref={svgRef}
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        data-testid="bezier-graph-svg"
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="w-full h-[138px] rounded-md bg-[#06080D] border border-white/10 touch-none select-none overflow-visible"
        role="img"
        aria-label={`Easing curve cubic-bezier(${x1.toFixed(2)}, ${y1.toFixed(2)}, ${x2.toFixed(2)}, ${y2.toFixed(2)})`}
      >
        {/* Plot Frame (0..1 Box) */}
        <rect
          x={PLOT_LEFT}
          y={toSvgY(1)}
          width={PLOT_WIDTH}
          height={PLOT_HEIGHT}
          fill="rgba(255,255,255,0.015)"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth={1}
        />

        {/* Grid Subdivisions */}
        {[0.25, 0.5, 0.75].map((g) => (
          <React.Fragment key={g}>
            <line
              x1={toSvgX(g)}
              y1={toSvgY(1)}
              x2={toSvgX(g)}
              y2={toSvgY(0)}
              stroke="rgba(255,255,255,0.06)"
              strokeWidth={1}
            />
            <line
              x1={toSvgX(0)}
              y1={toSvgY(g)}
              x2={toSvgX(1)}
              y2={toSvgY(g)}
              stroke="rgba(255,255,255,0.06)"
              strokeWidth={1}
            />
          </React.Fragment>
        ))}

        {/* Linear Baseline Reference */}
        <line
          x1={p0x}
          y1={p0y}
          x2={p3x}
          y2={p3y}
          stroke="rgba(255,255,255,0.14)"
          strokeDasharray="3 3"
          strokeWidth={1}
        />

        {/* Tangent Control Stems */}
        <line
          x1={p0x}
          y1={p0y}
          x2={p1x}
          y2={p1y}
          stroke="#22d3ee"
          strokeWidth={1.5}
          strokeOpacity={0.85}
        />
        <line
          x1={p3x}
          y1={p3y}
          x2={p2x}
          y2={p2y}
          stroke="#f59e0b"
          strokeWidth={1.5}
          strokeOpacity={0.85}
        />

        {/* Cubic Bezier Curve */}
        <path
          d={curvePath}
          data-testid="bezier-curve-path"
          fill="none"
          stroke="#fbbf24"
          strokeWidth={2.4}
          strokeLinecap="round"
        />

        {/* Time Sample Cadence Dots */}
        {sampleDots.map((d, idx) => (
          <circle
            key={idx}
            cx={d.cx}
            cy={d.cy}
            r={2}
            fill="#fde68a"
            fillOpacity={0.75}
            pointerEvents="none"
          />
        ))}

        {/* Start & End Anchors */}
        <circle cx={p0x} cy={p0y} r={3.5} fill="#e4e4e7" />
        <circle cx={p3x} cy={p3y} r={3.5} fill="#e4e4e7" />

        {/* Draggable Handle P1 (In Tangent) */}
        <circle
          cx={p1x}
          cy={p1y}
          r={7}
          tabIndex={0}
          role="slider"
          aria-label="Bezier In Control Point P1"
          aria-valuetext={`x ${x1.toFixed(2)}, y ${y1.toFixed(2)}`}
          data-testid="bezier-handle-p1"
          onPointerDown={handlePointerDown('p1')}
          onKeyDown={handleKeyAdjust('p1')}
          fill="#06b6d4"
          stroke="#ecfeff"
          strokeWidth={2}
          className="cursor-grab active:cursor-grabbing focus:outline-none"
        />

        {/* Draggable Handle P2 (Out Tangent) */}
        <circle
          cx={p2x}
          cy={p2y}
          r={7}
          tabIndex={0}
          role="slider"
          aria-label="Bezier Out Control Point P2"
          aria-valuetext={`x ${x2.toFixed(2)}, y ${y2.toFixed(2)}`}
          data-testid="bezier-handle-p2"
          onPointerDown={handlePointerDown('p2')}
          onKeyDown={handleKeyAdjust('p2')}
          fill="#f59e0b"
          stroke="#fef3c7"
          strokeWidth={2}
          className="cursor-grab active:cursor-grabbing focus:outline-none"
        />
      </svg>

      {/* Numeric Readout */}
      <div className="flex items-center justify-between text-[9px] font-mono-tabular text-zinc-400">
        <span data-testid="bezier-values-readout" className="text-cyan-200/90">
          cubic-bezier({x1.toFixed(2)}, {y1.toFixed(2)}, {x2.toFixed(2)}, {y2.toFixed(2)})
        </span>
        <span className="text-zinc-500">Drag P1 / P2</span>
      </div>
    </div>
  );
};
