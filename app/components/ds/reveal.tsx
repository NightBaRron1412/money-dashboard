"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { ease, stagger as staggerToken } from "@/lib/design/motion";

/**
 * Children rise into place one after another on first mount only.
 * Only the first eight stagger; the rest arrive with the eighth.
 * Each child gets a wrapper, which becomes the grid or flex item; style it with itemClassName.
 * Never re-animates on filter, sort, or refetch: keys that persist keep their place.
 */
export function Stagger({ children, className, itemClassName }: { children: React.ReactNode; className?: string; itemClassName?: string }) {
  const reduce = useReducedMotion();
  // Children present at mount stagger in; anything added later just appears.
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  const items = React.Children.toArray(children);
  return (
    <div className={className}>
      {items.map((child, i) => (
        <motion.div
          key={(React.isValidElement(child) && child.key) || i}
          className={itemClassName}
          initial={!mounted && !reduce ? { opacity: 0, y: 8 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: ease.out, delay: Math.min(i, staggerToken.maxItems - 1) * staggerToken.step }}
        >
          {child}
        </motion.div>
      ))}
    </div>
  );
}
