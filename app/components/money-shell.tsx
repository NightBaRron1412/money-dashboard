"use client";

import { useAuth } from "../auth-provider";
import { LoginForm } from "../login-form";
import { MoneyAuthProvider } from "../auth-provider";
import { BalanceVisibilityProvider } from "../balance-visibility-provider";
import { MoneyToolbar } from "./money-toolbar";
import { MoneySidebar } from "./money-sidebar";
import { MoneyTabBar } from "./shell/tab-bar";
import { VoiceTransaction } from "./voice-transaction";
import { MoneyDataProvider, useMoneyData } from "../hooks/use-money-data";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";

function NotConfigured() {
  return (
    <div className="flex h-screen items-center justify-center overflow-hidden bg-bg-main p-4">
      <div className="w-full max-w-md rounded-2xl border border-border-subtle bg-bg-secondary p-8 shadow-soft text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-accent-purple to-accent-pink shadow-glow">
          <Loader2 className="h-6 w-6 text-white" />
        </div>
        <h1 className="text-xl font-semibold text-text-primary">Supabase not configured</h1>
        <p className="mt-2 text-sm text-text-secondary">
          Add <code className="rounded bg-bg-elevated px-1.5 py-0.5 text-xs font-mono text-accent-blue">NEXT_PUBLIC_SUPABASE_URL</code> to your{" "}
          <code className="rounded bg-bg-elevated px-1.5 py-0.5 text-xs font-mono text-accent-blue">.env.local</code> file, plus server-only{" "}
          <code className="rounded bg-bg-elevated px-1.5 py-0.5 text-xs font-mono text-accent-blue">SUPABASE_PUBLISHABLE_KEY</code> and{" "}
          <code className="rounded bg-bg-elevated px-1.5 py-0.5 text-xs font-mono text-accent-blue">MONEY_DATA_GATEWAY_SECRET</code> values, to enable the finance dashboard.
        </p>
      </div>
    </div>
  );
}

function VoiceTransactionOverlay({ demoMode }: { demoMode: boolean }) {
  const { accounts, creditCards, settings, refresh } = useMoneyData({ demoMode, scope: "voice" });
  return (
    <VoiceTransaction
      accounts={accounts}
      creditCards={creditCards}
      settings={settings}
      refresh={refresh}
      demoMode={demoMode}
    />
  );
}

function AuthGateInner({
  children,
  demoMode = false,
  routeBase = "",
}: {
  children: ReactNode;
  demoMode?: boolean;
  routeBase?: string;
}) {
  const { authenticated, loading, configured } = useAuth();
  const [sidebarCollapsed, updateSidebarCollapsed] = useState(false);
  const [sidebarReady, setSidebarReady] = useState(false);
  useEffect(() => {
    const compact = window.matchMedia("(min-width: 768px) and (max-width: 1100px)");
    const syncSidebar = () => {
      let saved = null;
      try { saved = localStorage.getItem("money-sidebar-collapsed"); } catch {}
      updateSidebarCollapsed(saved === null ? compact.matches : saved === "true");
    };
    syncSidebar();
    compact.addEventListener("change", syncSidebar);
    // Animate width changes only after the saved width has painted.
    const frame = requestAnimationFrame(() => setSidebarReady(true));
    return () => {
      compact.removeEventListener("change", syncSidebar);
      cancelAnimationFrame(frame);
    };
  }, []);
  const setSidebarCollapsed = (value: boolean) => {
    updateSidebarCollapsed(value);
    try { localStorage.setItem("money-sidebar-collapsed", String(value)); } catch {}
  };

  if (!demoMode && !configured) {
    return <NotConfigured />;
  }

  if (!demoMode && loading) {
    return (
      <div className="flex h-screen items-center justify-center overflow-hidden bg-bg-main">
        <Loader2 className="h-8 w-8 animate-spin text-accent-purple" />
      </div>
    );
  }

  if (!demoMode && !authenticated) {
    return <LoginForm />;
  }

  return (
    <MoneyDataProvider>
    <div className="min-h-screen bg-bg-main">
      <a href="#main-content" className="money-skip-link">Skip to content</a>
      <MoneySidebar
        collapsed={sidebarCollapsed}
        setCollapsed={setSidebarCollapsed}
        animate={sidebarReady}
        demoMode={demoMode}
        routeBase={routeBase}
      />
      <MoneyTabBar demoMode={demoMode} routeBase={routeBase} />
      <main
        className={cn(
          "min-h-screen",
          sidebarReady && "transition-[margin] duration-[420ms] ease-sheet",
          sidebarCollapsed ? "md:ml-[76px]" : "md:ml-64"
        )}
      >
        <MoneyToolbar routeBase={routeBase} demoMode={demoMode}><VoiceTransactionOverlay demoMode={demoMode} /></MoneyToolbar>
        <div id="main-content" tabIndex={-1} className="money-content mx-auto max-w-[1400px] px-4 pt-3 pb-32 outline-none sm:px-8 lg:px-10 lg:pt-5 xl:px-12 md:pb-12">
          {children}
        </div>
      </main>
    </div>
    </MoneyDataProvider>
  );
}

export function MoneyShell({
  children,
  demoMode = false,
  routeBase = "",
}: {
  children: ReactNode;
  demoMode?: boolean;
  routeBase?: string;
}) {
  return (
    <MoneyAuthProvider demoMode={demoMode}>
      <BalanceVisibilityProvider>
        <AuthGateInner demoMode={demoMode} routeBase={routeBase}>
          {children}
        </AuthGateInner>
      </BalanceVisibilityProvider>
    </MoneyAuthProvider>
  );
}
