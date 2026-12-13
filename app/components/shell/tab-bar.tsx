"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { ChevronRight, Eye, EyeOff, LogOut, Moon, MoreHorizontal, Sun } from "lucide-react";
import { useAuth } from "../../auth-provider";
import { useBalanceVisibility } from "../../balance-visibility-provider";
import { cn } from "@/lib/utils";
import { spring } from "@/lib/design/motion";
import { Sheet } from "../ds/overlays";
import { allNavItems, isActiveHref, remapHref, tabHrefs, tabLabels } from "./nav";

const tabs = tabHrefs.map((href) => allNavItems.find((item) => item.href === href)!);
const overflow = allNavItems.filter((item) => !tabHrefs.includes(item.href));

/**
 * Phone navigation: a floating glass capsule with four tabs and More.
 * The selection slides between tabs; More opens a draggable sheet.
 */
export function MoneyTabBar({ demoMode = false, routeBase = "" }: { demoMode?: boolean; routeBase?: string }) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const overflowActive = overflow.some((item) => isActiveHref(pathname, remapHref(item.href, routeBase), routeBase));

  useEffect(() => setMoreOpen(false), [pathname]);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 768px)");
    const close = () => { if (desktop.matches) setMoreOpen(false); };
    desktop.addEventListener("change", close);
    return () => desktop.removeEventListener("change", close);
  }, []);

  return (
    <>
      <nav aria-label="Main" className="money-tab-bar md:hidden">
        <div className="grid grid-cols-5 items-stretch p-1">
          {tabs.map((item) => {
            const href = remapHref(item.href, routeBase);
            const active = isActiveHref(pathname, href, routeBase);
            return (
              <TabCell key={item.href} active={active} label={tabLabels[item.href] ?? item.label} icon={item.icon} href={href} />
            );
          })}
          <TabCell
            active={overflowActive || moreOpen}
            label="More"
            icon={MoreHorizontal}
            onClick={() => setMoreOpen(true)}
            ariaLabel="More navigation"
            expanded={moreOpen}
          />
        </div>
      </nav>
      <MoreSheet open={moreOpen} onOpenChange={setMoreOpen} demoMode={demoMode} routeBase={routeBase} pathname={pathname} />
    </>
  );
}

function PendingTab() {
  const { pending } = useLinkStatus();
  return pending ? <span aria-hidden className="money-tab-pending" /> : null;
}

function TabCell({
  active,
  label,
  icon: Icon,
  href,
  onClick,
  ariaLabel,
  expanded,
}: {
  active: boolean;
  label: string;
  icon: typeof MoreHorizontal;
  href?: string;
  onClick?: () => void;
  ariaLabel?: string;
  expanded?: boolean;
}) {
  const className = cn(
    "relative flex h-[54px] flex-col items-center justify-center gap-0.5 rounded-full text-[10px] font-semibold outline-none transition-colors duration-150 [-webkit-tap-highlight-color:transparent]",
    active ? "text-accent" : "text-text-secondary"
  );
  const content = (
    <>
      {active && (
        <motion.span
          layoutId="tab-selection"
          transition={spring.default}
          className="absolute inset-0.5 rounded-full bg-text-primary/[0.07] dark:bg-white/[0.12]"
          aria-hidden
        />
      )}
      <Icon className="relative h-[22px] w-[22px]" strokeWidth={active ? 2.2 : 1.9} />
      <span className="relative">{label}</span>
    </>
  );
  if (href) {
    return <Link href={href as never} aria-current={active ? "page" : undefined} className={className}>{content}<PendingTab /></Link>;
  }
  return (
    <button type="button" onClick={onClick} aria-label={ariaLabel} aria-haspopup="dialog" aria-expanded={expanded} className={className}>
      {content}
    </button>
  );
}

function MoreSheet({
  open,
  onOpenChange,
  demoMode,
  routeBase,
  pathname,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  demoMode: boolean;
  routeBase: string;
  pathname: string;
}) {
  const { signOut } = useAuth();
  const { showBalances, toggleBalances } = useBalanceVisibility();
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  const close = () => onOpenChange(false);

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Explore Money">
      <div className="grid grid-cols-3 gap-2">
        {overflow.map((item) => {
          const href = remapHref(item.href, routeBase);
          const active = isActiveHref(pathname, href, routeBase);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={href as never}
              onClick={close}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-tile px-2 text-center text-footnote font-medium transition-[background-color,transform] duration-150 active:scale-[0.97]",
                active ? "bg-accent/10 text-accent" : "bg-bg-elevated text-text-primary"
              )}
            >
              <Icon className={cn("h-6 w-6", active ? "text-accent" : "text-text-secondary")} strokeWidth={1.9} />
              <span className="leading-tight">{item.label}</span>
            </Link>
          );
        })}
      </div>
      <div className="mt-4 overflow-hidden rounded-tile bg-bg-elevated">
        <SheetRow
          icon={dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          label={dark ? "Light appearance" : "Dark appearance"}
          onClick={() => { setTheme(dark ? "light" : "dark"); close(); }}
        />
        <SheetRow
          icon={showBalances ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
          label={showBalances ? "Hide balances" : "Show balances"}
          onClick={() => { toggleBalances(); close(); }}
        />
        {demoMode ? (
          <SheetRow icon={<LogOut className="h-5 w-5" />} label="Exit demo" href="/" onClick={close} />
        ) : (
          <SheetRow icon={<LogOut className="h-5 w-5" />} label="Sign out" destructive onClick={() => { close(); signOut(); }} />
        )}
      </div>
    </Sheet>
  );
}

function SheetRow({ icon, label, onClick, href, destructive }: { icon: React.ReactNode; label: string; onClick: () => void; href?: string; destructive?: boolean }) {
  const className = cn(
    "flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-body transition-colors duration-150 active:bg-text-primary/[0.06] [&+*]:border-t [&+*]:border-border-subtle",
    destructive ? "text-negative" : "text-text-primary"
  );
  const content = (
    <>
      <span className={cn("shrink-0", destructive ? "text-negative" : "text-text-secondary")}>{icon}</span>
      <span className="flex-1">{label}</span>
      {!destructive && href ? <ChevronRight className="h-4 w-4 text-text-tertiary" /> : null}
    </>
  );
  if (href) return <Link href={href as never} onClick={onClick} className={className}>{content}<PendingTab /></Link>;
  return <button type="button" onClick={onClick} className={className}>{content}</button>;
}
