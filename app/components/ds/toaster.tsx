"use client";

import { Toaster as Sonner } from "sonner";
import { useTheme } from "next-themes";

/**
 * Toasts stack, expand on hover, and swipe away. Use `toast` from "sonner";
 * pass `action: { label: "Undo", onClick }` after anything destructive.
 */
export function Toaster() {
  const { resolvedTheme } = useTheme();
  return (
    <Sonner
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      position="bottom-center"
      // Clear of the phone tab bar and the toolbar's Add button.
      offset={{ bottom: "calc(24px + env(safe-area-inset-bottom))" }}
      mobileOffset={{ bottom: "calc(96px + env(safe-area-inset-bottom))" }}
      gap={10}
      toastOptions={{
        classNames: {
          toast:
            "!rounded-[16px] !border-0 !bg-[var(--material-thick)] ![backdrop-filter:var(--material-blur)] !text-text-primary !shadow-e2 !font-sans !text-subhead",
          description: "!text-text-secondary",
          actionButton: "!rounded-full !bg-text-primary !text-bg-main !font-semibold",
          cancelButton: "!rounded-full !bg-bg-elevated !text-text-primary",
          success: "[&_[data-icon]]:!text-positive",
          error: "[&_[data-icon]]:!text-negative",
        },
      }}
    />
  );
}
