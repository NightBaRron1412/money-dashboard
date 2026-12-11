"use client";

import type { ReactNode } from "react";
import { Toaster } from "./components/ds/toaster";
import { ThemeProvider } from "next-themes";
import { MotionProvider } from "./motion-provider";

type ProvidersProps = {
  children: ReactNode;
};

export function Providers({ children }: ProvidersProps) {
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
      <MotionProvider>{children}</MotionProvider>
      <Toaster />
    </ThemeProvider>
  );
}
