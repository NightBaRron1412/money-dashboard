"use client";

import { motion } from "motion/react";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { duration, ease } from "@/lib/design/motion";

/**
 * Each page arrives with a short rise and fade. There is no exit animation:
 * navigation never waits on the old page. With reduced motion, Motion drops
 * the movement and keeps the fade.
 */
export function RouteTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <motion.div
      key={pathname}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: duration.page, ease: ease.out }}
    >
      {children}
    </motion.div>
  );
}
