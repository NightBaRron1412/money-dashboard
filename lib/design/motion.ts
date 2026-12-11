/**
 * Motion tokens. One source for every animation in the app, matching the CSS
 * variables in app/globals.css (--ease-*, --dur-*). See DESIGN.md, "Motion".
 *
 * Springs use Motion's bounce + duration form, which maps to Apple's
 * damping ratio + response. Bounce stays 0 unless a gesture threw something.
 */
import type { Transition } from "motion/react";

export const spring = {
  /** Layout, sliding pills and thumbs, cards. */
  default: { type: "spring", bounce: 0, duration: 0.35 },
  /** Toggles, checkboxes, chips. */
  snappy: { type: "spring", bounce: 0, duration: 0.22 },
  /** Only after a drag or swipe release, when the gesture carried momentum. */
  flick: { type: "spring", bounce: 0.18, duration: 0.4 },
} as const satisfies Record<string, Transition>;

/** Cubic beziers as Motion arrays, same values as the CSS tokens. */
export const ease = {
  out: [0.23, 1, 0.32, 1],
  inOut: [0.77, 0, 0.175, 1],
  sheet: [0.32, 0.72, 0, 1],
} as const;

/** Durations in seconds. Exits run at about 70% of the matching enter. */
export const duration = {
  press: 0.14,
  pop: 0.22,
  popExit: 0.15,
  page: 0.28,
  sheet: 0.5,
} as const;

/** Lists stagger on first load only, and only the first few items. */
export const stagger = { step: 0.035, maxItems: 8 } as const;

/** Enters start close to full size: arrival, not explosion. */
export const enter = {
  pop: { opacity: 0, scale: 0.94, filter: "blur(4px)" },
  rise: { opacity: 0, y: 8 },
} as const;
