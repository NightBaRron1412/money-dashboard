"use client";

import { usePathname } from "next/navigation";
import { MoneyShell } from "./components/money-shell";
import { allNavItems } from "./components/shell/nav";
import type { ReactNode } from "react";
import { Toaster } from "./components/ds/toaster";
import { ConfirmHost } from "./components/confirm-dialog";
import { ThemeProvider } from "next-themes";
import { MotionProvider } from "./motion-provider";

type ProvidersProps = {
  children: ReactNode;
};

export function Providers({ children }: ProvidersProps) {
  const pathname = usePathname();
  const workspace = allNavItems.some(item => item.href === pathname);
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
      <MotionProvider>{workspace ? <MoneyShell>{children}</MoneyShell> : children}</MotionProvider>
      <Toaster />
      <ConfirmHost />
    </ThemeProvider>
  );
}
