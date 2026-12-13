"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { ease } from "@/lib/design/motion";

/**
 * Children settle into place on first mount with their content immediately visible.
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
          initial={!mounted && !reduce ? { y: 3 } : false}
          animate={{ y: 0 }}
          transition={{ duration: 0.16, ease: ease.out }}
        >
          {child}
        </motion.div>
      ))}
    </div>
  );
}
