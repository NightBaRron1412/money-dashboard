import "./globals.css";
import { Inter } from "next/font/google";
import type { Metadata, Viewport } from "next/types";
import { ReactNode } from "react";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { isAnalyticsEnabled, isSpeedInsightsEnabled } from "@/lib/analytics";
import { Providers } from "./providers";
import { SwRegister } from "./sw-register";
import { PullToRefresh } from "./pull-to-refresh";

// Apple devices render the system font (SF Pro). Inter, with its optical size axis,
// is the fallback everywhere else. The variable sits on <html> so the :root font tokens can read it.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", axes: ["opsz"], display: "swap" });

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL("https://money.amirshetaia.com"),
  title: "Money | Personal Finance",
  description: "A clear view of accounts, spending, investments, goals, and cash flow.",
  robots: { index: false, follow: false },
  icons: {
    icon: [
      { url: "/favicon.svg?v=20261129", type: "image/svg+xml" },
      { url: "/favicon.ico?v=20261129", sizes: "32x32" },
      { url: "/favicon.png?v=20261129", type: "image/png", sizes: "192x192" },
    ],
    apple: "/apple-touch-icon.png?v=20261129",
  },
  openGraph: {
    title: "Money | Personal Finance",
    description: "A clear view of accounts, spending, investments, goals, and cash flow.",
    url: "https://money.amirshetaia.com",
    siteName: "Money",
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "Finance Dashboard Preview" }],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Money | Personal Finance",
    description: "A clear view of accounts, spending, investments, goals, and cash flow.",
    images: ["/og-image.png"],
  },
  manifest: "/manifest.json",
  appleWebApp: { capable: true, title: "Money", statusBarStyle: "black-translucent" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <body className="antialiased text-sm sm:text-base" suppressHydrationWarning>
        <Providers>{children}</Providers>
        <SwRegister />
        <PullToRefresh />
        {isAnalyticsEnabled ? <Analytics /> : null}
        {isSpeedInsightsEnabled ? <SpeedInsights /> : null}
      </body>
    </html>
  );
}
