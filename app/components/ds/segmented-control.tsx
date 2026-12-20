"use client";

import { useMotionPreference } from "../../motion-provider";
import * as React from "react";
import { LayoutGroup, motion } from "motion/react";
import { cn } from "@/lib/utils";
import { spring } from "@/lib/design/motion";

export type SegmentOption<T extends string> = { value: T; label: React.ReactNode; disabled?: boolean };

/**
 * iOS-style segmented control: a single choice from two to five options.
 * The thumb slides between segments with a critically damped spring and can be
 * caught mid-flight. Arrow keys move the selection, like a radio group.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  size = "md",
  block,
  className,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name for the group. */
  label: string;
  size?: "sm" | "md";
  block?: boolean;
  className?: string;
}) {
  const { motionEnabled } = useMotionPreference();
  const id = React.useId();
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const enabled = options.filter((o) => !o.disabled);

  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const at = enabled.findIndex((o) => o.value === value);
    const next = enabled[(at + step + enabled.length) % enabled.length];
    onChange(next.value);
    refs.current[options.indexOf(next)]?.focus();
  };

  return (
    <LayoutGroup id={id}>
      <div
        role="radiogroup"
        aria-label={label}
        onKeyDown={onKeyDown}
        className={cn(
          "relative inline-grid auto-cols-fr grid-flow-col rounded-[11px] bg-text-primary/[0.07] p-[3px] dark:bg-white/[0.09]",
          block && "grid w-full",
          className
        )}
      >
        {options.map((option, index) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              ref={(el) => {
                refs.current[index] = el;
              }}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={selected ? 0 : -1}
              disabled={option.disabled}
              onClick={() => onChange(option.value)}
              className={cn(
                "relative z-0 whitespace-nowrap rounded-[9px] font-medium text-text-secondary transition-colors duration-pop ease-out disabled:opacity-40",
                size === "md" ? "h-9 px-4 text-footnote" : "h-8 px-3 text-caption",
                selected ? "text-text-primary" : "hover:text-text-primary"
              )}
            >
              {selected ? (
                <motion.span
                  layoutId="thumb"
                  transition={motionEnabled ? spring.default : { duration: 0 }}
                  className="absolute inset-0 -z-10 rounded-[9px] bg-bg-secondary shadow-[0_1px_3px_rgba(0,0,0,0.12),0_0_0_0.5px_rgba(0,0,0,0.04)] dark:bg-[#636366]"
                />
              ) : null}
              {option.label}
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}
