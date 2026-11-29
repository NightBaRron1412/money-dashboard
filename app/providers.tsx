"use client";

import type { ReactNode } from "react";
import { Toaster } from "react-hot-toast";
import { ThemeProvider } from "next-themes";
import { MotionProvider } from "./motion-provider";

type ProvidersProps = {
  children: ReactNode;
};

export function Providers({ children }: ProvidersProps) {
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
      <MotionProvider>{children}</MotionProvider>
      <Toaster
        position="bottom-center"
        // Clear of the phone tab bar and never over the toolbar's Add button.
        containerStyle={{ bottom: "calc(92px + env(safe-area-inset-bottom))" }}
        toastOptions={{
          style: {
            background: "var(--bg-secondary)",
            color: "var(--text-primary)",
            border: "1px solid var(--border-subtle)",
            borderRadius: "14px",
            boxShadow: "var(--card-shadow-hover)",
            fontSize: "14px"
          }
        }}
      />
    </ThemeProvider>
  );
}
