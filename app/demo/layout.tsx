"use client";

import { MoneyShell } from "../components/money-shell";
import type { ReactNode } from "react";
import { TourProvider } from "../tour/tour-provider";

export default function DemoLayout({ children }: { children: ReactNode }) {
  return <TourProvider><MoneyShell demoMode routeBase="/demo">{children}</MoneyShell></TourProvider>;
}
