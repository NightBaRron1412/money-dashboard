"use client";

import * as React from "react";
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
  color = "var(--accent)",
  onScrub,
  label,
  formatValue,
  className,
}: {
  data: TrendPoint[];
  height?: number;
  color?: string;
  onScrub?: (index: number | null) => void;
  /** When given, the range's high and low are marked with faint guides and labels. */
  formatValue?: (value: number) => string;
  /** Accessible summary, for example "Net worth, September to today, up 22%". */
  label: string;
  className?: string;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [width, setWidth] = React.useState(0);
  const [active, setActive] = React.useState<number | null>(null);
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
    const pad = (max - min) * 0.12 || 1;
    const top = formatValue ? 22 : 8;
    const usable = height - top - (formatValue ? 22 : 4);
    const y = (v: number) => top + usable - ((v - (min - pad)) / (max + pad - (min - pad))) * usable;
    return { min, max, y };
  }, [data, width, height, formatValue]);

  const points = React.useMemo(() => {
    if (!scale) return [];
    // Inset the ends so the marker dot is never clipped by the edge.
    const inset = 7;
    return data.map((d, i) => ({
      x: inset + (i / (data.length - 1)) * (width - inset * 2),
      y: scale.y(d.value),
    }));
  }, [data, width, scale]);

  const path = React.useMemo(() => {
    if (!points.length) return "";
    let d = `M${points[0].x},${points[0].y}`;
    for (let i = 1; i < points.length; i++) {
      const p0 = points[i - 1];
      const p1 = points[i];
      const cx = (p0.x + p1.x) / 2;
      d += ` C${cx},${p0.y} ${cx},${p1.y} ${p1.x},${p1.y}`;
    }
    return d;
  }, [points]);

  const set = (index: number | null) => {
    setActive(index);
    onScrub?.(index);
  };

  // A new series can be shorter than the old one: drop a selection that no
  // longer exists so the marker never reads past the end.
  const length0 = data.length;
  React.useEffect(() => {
    if (active != null && active >= length0) {
      setActive(null);
      onScrub?.(null);
    }
  }, [active, length0, onScrub]);

  // A finger only scrubs once it moves sideways, so a vertical swipe that
  // starts on the chart still scrolls the page without the number jumping.
  const touch = React.useRef<{ x: number; y: number; on: boolean } | null>(null);
  const onDown = (event: React.PointerEvent) => {
    if (event.pointerType === "mouse") fromPointer(event);
    else touch.current = { x: event.clientX, y: event.clientY, on: false };
  };
  const onMove = (event: React.PointerEvent) => {
    const t = touch.current;
    if (event.pointerType === "mouse" || !t) return fromPointer(event);
    if (!t.on) {
      const dx = Math.abs(event.clientX - t.x);
      const dy = Math.abs(event.clientY - t.y);
      if (dx < 6 || dx < dy) return;
      t.on = true;
    }
    fromPointer(event);
  };
  const onEnd = () => {
    touch.current = null;
    set(null);
  };

  const fromPointer = (event: React.PointerEvent) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box || data.length < 2) return;
    const inset = 7;
    const x = Math.min(Math.max(event.clientX - box.left - inset, 0), box.width - inset * 2);
    set(Math.round((x / (box.width - inset * 2)) * (data.length - 1)));
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const last = data.length - 1;
    const current = active ?? last;
    if (event.key === "ArrowLeft") set(Math.max(0, current - 1));
    else if (event.key === "ArrowRight") set(Math.min(last, current + 1));
    else if (event.key === "Home") set(0);
    else if (event.key === "End") set(last);
    else if (event.key === "Escape") set(null);
    else return;
    event.preventDefault();
  };

  const marker = points[active != null && active < points.length ? active : points.length - 1];
  const length = Math.ceil(width * 2.2);

  return (
    <div
      ref={ref}
      role="img"
      aria-label={label}
      tabIndex={onScrub ? 0 : -1}
      onKeyDown={onScrub ? onKeyDown : undefined}
      onPointerMove={onScrub ? onMove : undefined}
      onPointerDown={onScrub ? onDown : undefined}
      onPointerLeave={onScrub ? (e) => e.pointerType === "mouse" && set(null) : undefined}
      onPointerUp={onScrub ? (e) => e.pointerType !== "mouse" && onEnd() : undefined}
      onPointerCancel={onScrub ? onEnd : undefined}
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
          {formatValue && scale ? (
            <g className="text-caption" fill="var(--text-tertiary)">
              {[
                { v: scale.max, y: scale.y(scale.max), dy: -6 },
                { v: scale.min, y: scale.y(scale.min), dy: 15 },
              ].map((g, i) => (
                <g key={i}>
                  <line x1={0} x2={width} y1={g.y} y2={g.y} stroke="var(--border-strong)" strokeWidth={1} strokeDasharray="2 4" />
                  <text x={width - 8} y={g.y + g.dy} textAnchor="end" fontSize={11} className="tabular-nums">
                    {i === 0 ? "High " : "Low "}
                    {formatValue(g.v)}
                  </text>
                </g>
              ))}
            </g>
          ) : null}
          <path className="ds-trend-area" d={`${path} L${points[points.length - 1].x},${height} L${points[0].x},${height} Z`} fill={`url(#${gradientId})`} />
          <path
            className="ds-trend-line"
            style={{ ["--len" as string]: length }}
            d={path}
            fill="none"
            stroke={color}
            strokeWidth={2.25}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {active != null ? (
            <line x1={marker.x} x2={marker.x} y1={0} y2={height} stroke="var(--text-tertiary)" strokeWidth={1} strokeDasharray="3 4" />
          ) : null}
          <circle cx={marker.x} cy={marker.y} r={5} fill={color} stroke="var(--bg-secondary)" strokeWidth={2.5} />
        </svg>
      ) : null}
    </div>
  );
}
