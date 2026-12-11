"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

type Tone = "neutral" | "accent" | "positive" | "caution" | "negative";

const tones: Record<Tone, string> = {
  neutral: "bg-bg-elevated text-text-secondary",
  accent: "bg-accent/10 text-accent",
  positive: "bg-positive/10 text-positive",
  caution: "bg-caution/[0.12] text-caution",
  negative: "bg-negative/10 text-negative",
};

/** Small status label. Color only when it carries news; neutral otherwise. */
export function Badge({ tone = "neutral", dot, className, children }: { tone?: Tone; dot?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-caption font-medium", tones[tone], className)}>
      {dot ? <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}

/** A filter or choice chip. Selected chips turn ink; press scales slightly. */
export const Chip = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean; icon?: React.ReactNode }
>(({ selected, icon, className, children, ...props }, ref) => (
  <button
    ref={ref}
    type="button"
    aria-pressed={selected}
    className={cn(
      "inline-flex h-9 select-none items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-footnote font-medium transition-[transform,background-color,color] duration-press ease-out active:scale-[0.97] [&_svg]:h-4 [&_svg]:w-4",
      selected ? "bg-text-primary text-bg-main" : "bg-bg-elevated text-text-primary hover:bg-text-primary/[0.09]",
      className
    )}
    {...props}
  >
    {icon}
    {children}
  </button>
));
Chip.displayName = "Chip";
