"use client";

import type { ReactNode } from "react";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { MotionConfig } from "motion/react";

/**
 * "system" follows the operating system's reduce-motion setting (the default).
 * "on" forces full motion, "off" reduces it everywhere.
 */
export type MotionSetting = "system" | "on" | "off";

type MotionPreference = {
  hydrated: boolean;
  setting: MotionSetting;
  setSetting: (value: MotionSetting) => void;
  /** True when animations should run after applying the setting and the OS preference. */
  motionEnabled: boolean;
};

const STORAGE_KEY = "motion-preference";
const LEGACY_KEY = "motion-enabled";

const MotionPreferenceContext = createContext<MotionPreference | null>(null);

function readSetting(): MotionSetting {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "system" || stored === "on" || stored === "off") return stored;
    // Older builds stored "true" by default, so only an explicit "false" carries over.
    if (localStorage.getItem(LEGACY_KEY) === "false") return "off";
  } catch {
    // ignore storage errors
  }
  return "system";
}

export function MotionProvider({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [setting, setSetting] = useState<MotionSetting>("system");
  const [systemReduced, setSystemReduced] = useState(false);

  useEffect(() => {
    setSetting(readSetting());
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setSystemReduced(query.matches);
    sync();
    query.addEventListener("change", sync);
    setHydrated(true);
    return () => query.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, setting);
      localStorage.removeItem(LEGACY_KEY);
    } catch {
      // ignore storage errors
    }
    const root = document.documentElement;
    // CSS reads this: "full" overrides the OS setting, "reduce" forces it, none follows the OS.
    if (setting === "on") root.setAttribute("data-motion", "full");
    else if (setting === "off") root.setAttribute("data-motion", "reduce");
    else root.removeAttribute("data-motion");
  }, [hydrated, setting]);

  const motionEnabled = setting === "on" || (setting === "system" && !systemReduced);

  const value = useMemo<MotionPreference>(
    () => ({ hydrated, setting, setSetting, motionEnabled }),
    [hydrated, setting, motionEnabled]
  );

  return (
    <MotionPreferenceContext.Provider value={value}>
      <MotionConfig reducedMotion={setting === "on" ? "never" : setting === "off" ? "always" : "user"}>
        {children}
      </MotionConfig>
    </MotionPreferenceContext.Provider>
  );
}

export function useMotionPreference(): MotionPreference {
  const ctx = useContext(MotionPreferenceContext);
  if (!ctx) {
    throw new Error("useMotionPreference must be used within <MotionProvider />");
  }
  return ctx;
}
