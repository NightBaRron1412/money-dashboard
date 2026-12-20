"use client";

import * as React from "react";
import { trendPath } from "@/lib/money/trend-line";
import { cn } from "@/lib/utils";

/** Eight chart hues at matched lightness; they adapt to the theme. */
export const chartColor = (index: number) => `var(--chart-${(index % 8) + 1})`;

/** Shared Recharts axis and grid styling. Spread onto <XAxis>, <YAxis>, <CartesianGrid>. */
export const chartAxis = {
  tick: { fontSize: 12, fill: "var(--text-tertiary)" },
  tickLine: false,
  axisLine: false,
  tickMargin: 8,
} as const;
export const chartGrid = { stroke: "var(--border-subtle)", strokeDasharray: "0", vertical: false } as const;
export const chartCursor = { stroke: "var(--text-tertiary)", strokeWidth: 1, strokeDasharray: "3 4" } as const;

type TooltipEntry = { name?: string | number; value?: number | string; color?: string; dataKey?: string | number };

/** A glass tooltip for Recharts: <Tooltip content={<ChartTooltip format={...} />} /> */
export function ChartTooltip({
  active,
  payload,
  label,
  format = (v) => String(v),
}: {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: React.ReactNode;
  format?: (value: number, name?: string) => React.ReactNode;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="ds-material min-w-[160px] rounded-[14px] px-3.5 py-2.5 text-footnote shadow-e2">
      {label != null ? <p className="mb-1.5 text-caption text-text-secondary">{label}</p> : null}
      <div className="space-y-1">
        {payload.map((entry, i) => (
          <div key={String(entry.dataKey ?? i)} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-2 text-text-secondary">
              <span className="h-2 w-2 rounded-full" style={{ background: entry.color }} />
              {entry.name}
            </span>
            <span className="font-semibold tabular-nums text-text-primary">{format(Number(entry.value ?? 0), String(entry.name ?? ""))}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export type TrendPoint = { label: string; value: number };

/**
 * A smooth area line you can scrub with a finger, cursor, or arrow keys.
 * The line draws once on first view. `onScrub` reports the index under the
 * pointer (or null when released) so a headline number can follow it.
 */
export function TrendChart({
  data,
  height = 140,
  smoothing = 0,
  bars = false,
  tooltip,
  color = "var(--accent)",
  onScrub,
  pinned = null,
  onPin,
  label,
  formatValue,
  className,
}: {
  data: TrendPoint[];
  /** Maximum visual adjustment in pixels. Scrubbing always uses the original data. */
  smoothing?: number;
  bars?: boolean;
  tooltip?: (point: TrendPoint) => string;
  height?: number;
  color?: string;
  onScrub?: (index: number | null) => void;
  pinned?: number | null;
  onPin?: (index: number | null) => void;
  /** When given, the range's high and low are marked with faint guides and labels. */
  formatValue?: (value: number) => string;
  /** Accessible summary, for example "Net worth, September to today, up 22%". */
  label: string;
  className?: string;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [width, setWidth] = React.useState(0);
  const [hover, setActive] = React.useState<number | null>(null);
  const active = pinned ?? hover;
  const gradientId = React.useId().replace(/:/g, "");

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const scale = React.useMemo(() => {
    if (!width || data.length < 2) return null;
    const values = data.map((d) => d.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    // Zoom balance bars to the selected period. Leave a quarter of the
    // range below the shortest bar and avoid exaggerating tiny fluctuations.
    // Keep zero as the baseline whenever the balance crosses zero.
    const margin = Math.max((max - min) / 4, Math.max(Math.abs(min), Math.abs(max)) * 0.01, 0.01);
    const base = max === min ? 0 : min > 0 ? Math.max(0, min - margin) : Math.min(0, max + margin);
    const floor = bars ? Math.min(base, min) : min;
    const ceiling = bars ? Math.max(base, max) : max;
    const pad = (ceiling - floor) * (bars ? 0.025 : 0.12) || 1;
    const top = formatValue ? 22 : 8;
    const usable = height - top - (formatValue ? 22 : 4);
    const y = (v: number) => top + usable - ((v - (floor - pad)) / (ceiling + pad - (floor - pad))) * usable;
    return { base, floor, ceiling, y };
  }, [data, width, height, formatValue, bars]);

  const points = React.useMemo(() => {
    if (!scale) return [];
    // Inset the ends so the marker dot is never clipped by the edge.
    const inset = 7;
    return data.map((d, i) => ({
      x: inset + (i / (data.length - 1)) * (width - inset * 2),
      y: scale.y(d.value),
    }));
  }, [data, width, scale]);

  const path = React.useMemo(() => trendPath(points, smoothing), [points, smoothing]);

  const set = (index: number | null) => {
    if (pinned != null && index != null) {
      onPin?.(index);
      return;
    }
    setActive(index);
    onScrub?.(index);
  };

  // A new series can be shorter than the old one: drop a selection that no
  // longer exists so the marker never reads past the end.
  const length0 = data.length;
  React.useEffect(() => {
    if (active != null && active >= length0) {
      onPin?.(null);
      setActive(null);
      onScrub?.(null);
    }
  }, [active, length0, onScrub, onPin]);

  // A finger only scrubs once it moves sideways, so a vertical swipe that
  // starts on the chart still scrolls the page without the number jumping.
  const touch = React.useRef<{ x: number; y: number; on: boolean } | null>(null);
  const onDown = (event: React.PointerEvent) => {
    if (!event.isPrimary || event.button !== 0) return;
    touch.current = { x: event.clientX, y: event.clientY, on: event.pointerType === "mouse" };
    if (event.pointerType === "mouse") fromPointer(event);
  };
  const onMove = (event: React.PointerEvent) => {
    const t = touch.current;
    if (!event.isPrimary) return;
    if (!t) {
      if (event.pointerType === "mouse" && pinned == null) fromPointer(event);
      return;
    }
    if (!t.on) {
      const dx = Math.abs(event.clientX - t.x);
      const dy = Math.abs(event.clientY - t.y);
      if (dx < 6 || dx < dy) return;
      t.on = true;
    }
    fromPointer(event);
  };
  const onEnd = (event: React.PointerEvent) => {
    const t = touch.current;
    touch.current = null;
    if (t && onPin && (t.on || Math.hypot(event.clientX - t.x, event.clientY - t.y) < 6)) {
      fromPointer(event, true);
    }
    if (onPin || event.pointerType !== "mouse") set(null);
  };

  const fromPointer = (event: React.PointerEvent, pin = false) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box || data.length < 2) return;
    const inset = 7;
    const x = Math.min(Math.max(event.clientX - box.left - inset, 0), box.width - inset * 2);
    const index = Math.round((x / (box.width - inset * 2)) * (data.length - 1));
    if (pin) onPin?.(index);
    else set(index);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const last = data.length - 1;
    const current = active ?? last;
    if (event.key === "ArrowLeft") set(Math.max(0, current - 1));
    else if (event.key === "ArrowRight") set(Math.min(last, current + 1));
    else if (event.key === "Home") set(0);
    else if (event.key === "End") set(last);
    else if (event.key === "Enter" && onPin) { onPin(current); set(null); }
    else if (event.key === "Escape") { onPin?.(null); set(null); }
    else return;
    event.preventDefault();
  };

  const marker = points[active != null && active < points.length ? active : points.length - 1];

  const stride = Math.max(1, Math.ceil(points.length * 4 / Math.max(width, 1)));
  const barWidth = Math.max(1, (width - 14) * stride / Math.max(1, points.length - 1) * 0.68);
  const baseline = scale ? scale.y(scale.base) : 0;

  return (
    <div
      ref={ref}
      role="img"
      aria-label={label}
      tabIndex={onScrub ? 0 : -1}
      onKeyDown={onScrub ? onKeyDown : undefined}
      onPointerMove={onScrub ? onMove : undefined}
      onPointerDown={onScrub ? onDown : undefined}
      onPointerLeave={onScrub ? (e) => { if (e.pointerType === "mouse") { touch.current = null; set(null); } } : undefined}
      onPointerUp={onScrub ? onEnd : undefined}
      onPointerCancel={onScrub ? () => { touch.current = null; set(null); } : undefined}
      onBlur={onScrub ? () => set(null) : undefined}
      className={cn("relative w-full select-none rounded-tile outline-offset-4", onScrub && "cursor-crosshair touch-pan-y", className)}
      style={{ height }}
    >
      {points.length ? (
        <svg width={width} height={height} className="block overflow-visible" aria-hidden>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={color} stopOpacity="0.2" />
              <stop offset="1" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          {formatValue && scale && scale.floor !== scale.ceiling ? (
            <g className="text-caption" fill="var(--text-tertiary)">
              {[
                { v: scale.ceiling, y: scale.y(scale.ceiling), dy: -6 },
                { v: scale.floor, y: scale.y(scale.floor), dy: 15 },
              ].map((g, i) => (
                <g key={i}>
                  <line x1={0} x2={width} y1={g.y} y2={g.y} stroke="var(--border-strong)" strokeWidth={1} strokeDasharray="2 4" />
                  <text x={width - 8} y={g.y + g.dy} textAnchor="end" fontSize={11} className="tabular-nums">
                    {bars && g.v === scale.base ? "Base " : i === 0 ? "High " : "Low "}
                    {formatValue(g.v)}
                  </text>
                </g>
              ))}
            </g>
          ) : null}
          {bars ? (
            <g fill={color}>
              <line x1={0} x2={width} y1={baseline} y2={baseline} stroke="currentColor" opacity=".25" />
              {points.map(({ x, y }, i) => {
                // Sample from the latest day backwards on narrow screens. Scrubbing retains every day.
                if ((points.length - 1 - i) % stride !== 0) return null;
                return (
                  <rect key={i} className="worth-bar" x={x - barWidth / 2} y={Math.min(y, baseline)}
                    width={barWidth} height={Math.abs(y - baseline)} rx={Math.min(3, barWidth / 2)}
                    opacity={active == null ? 0.48 + 0.52 * i / points.length : 0.48}
                    style={{ transformOrigin: `0 ${baseline}px`, animationDelay: `${260 * i / points.length}ms` }} />
                );
              })}
              {active != null && <rect x={marker.x - barWidth / 2} y={Math.min(marker.y, baseline)}
                width={barWidth} height={Math.abs(marker.y - baseline)} rx={2} fill="white" />}
            </g>
          ) : (
            <>
              <path className="ds-trend-area" d={`${path} L${points[points.length - 1].x},${height} L${points[0].x},${height} Z`} fill={`url(#${gradientId})`} />
              <path
                className="ds-trend-line"
                pathLength={1}
                d={path}
                fill="none"
                stroke={color}
                strokeWidth={2.25}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}
          {active != null ? (
            <line x1={marker.x} x2={marker.x} y1={0} y2={height} stroke="var(--text-tertiary)" strokeWidth={1} strokeDasharray="3 4" />
          ) : null}
          <circle cx={marker.x} cy={marker.y} r={5} fill={color} stroke="var(--bg-secondary)" strokeWidth={2.5} />
        </svg>
      ) : null}
      {tooltip && active != null && data[active] && marker && (
        <span aria-hidden className="worth-tip" style={{
          left: Math.max(0, Math.min(width - 148, marker.x - 74)),
          top: marker.y > 52 ? marker.y - 46 : marker.y + 14,
        }}>{tooltip(data[active])}</span>
      )}
    </div>
  );
}
