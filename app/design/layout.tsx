import type { Metadata } from "next";
import type { ReactNode } from "react";

// A review page for the design system kit. Not linked from the app.
export const metadata: Metadata = {
  title: "Design system | Money",
  robots: { index: false, follow: false },
};

export default function DesignLayout({ children }: { children: ReactNode }) {
  return children;
}
