"use client";

import { useMotionPreference } from "../../motion-provider";
import * as React from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { ease } from "@/lib/design/motion";

/**
 * Activity-style progress ring. Fills from empty on mount and eases between
 * values; reduced motion shows the value at once. Color is a CSS color so it can
 * follow status tokens (var(--status-positive)) or the accent.
 */
export function ProgressRing({
  value,
  size = 64,
  stroke = 7,
  color = "var(--accent)",
  label,
  className,
  children,
}: {
  /** 0 to 1; clamped. */
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  /** Accessible name, such as "46% of target". */
  label: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const { motionEnabled } = useMotionPreference();
  const clamped = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
  const r = (size - stroke) / 2;
  return (
    <div
      role="img"
      aria-label={label}
      className={cn("relative inline-grid shrink-0 place-items-center", className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth={stroke} className="text-text-primary/[0.08]" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          initial={{ pathLength: !motionEnabled ? clamped : 0 }}
          animate={{ pathLength: clamped }}
          transition={{ duration: !motionEnabled ? 0 : 0.9, ease: ease.out }}
          style={{ opacity: clamped === 0 ? 0 : 1 }}
        />
      </svg>
      {children ? <div className="absolute inset-0 grid place-items-center">{children}</div> : null}
    </div>
  );
}

/** Thin linear meter for limits and utilization. */
export function Meter({ value, tone = "accent", label, className }: { value: number; tone?: "accent" | "positive" | "caution" | "negative"; label: string; className?: string }) {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(clamped * 100)} className={cn("h-1.5 overflow-hidden rounded-full bg-text-primary/[0.08]", className)}>
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-page ease-out",
          tone === "accent" && "bg-accent",
          tone === "positive" && "bg-positive",
          tone === "caution" && "bg-caution",
          tone === "negative" && "bg-negative"
        )}
        style={{ width: `${clamped * 100}%` }}
      />
    </div>
  );
}
