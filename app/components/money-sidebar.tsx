"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { Eye, EyeOff, Home, LogOut, Moon, PanelLeftClose, PanelLeftOpen, Sun } from "lucide-react";
import type { ReactNode } from "react";
import { useTheme } from "next-themes";
import { useAuth } from "../auth-provider";
import { useBalanceVisibility } from "../balance-visibility-provider";
import { cn } from "@/lib/utils";
import { spring } from "@/lib/design/motion";
import { BrandMark } from "./brand-mark";
import { isActiveHref, navSections, remapHref } from "./shell/nav";

/**
 * Desktop sidebar. Icons sit at a fixed x position so collapsing only clips
 * the labels: nothing jumps. The selection is one pill that slides between
 * rows on a spring.
 */
export function MoneySidebar({
  collapsed,
  setCollapsed,
  animate,
  demoMode = false,
  routeBase = "",
}: {
  collapsed: boolean;
  setCollapsed: (v: boolean) => void;
  /** False until the saved width is restored, so the first paint does not animate. */
  animate: boolean;
  demoMode?: boolean;
  routeBase?: string;
}) {
  const pathname = usePathname();
  const { signOut } = useAuth();
  const { showBalances, toggleBalances } = useBalanceVisibility();
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <aside
      data-tour="sidebar"
      data-collapsed={collapsed || undefined}
      className={cn(
        "money-sidebar fixed inset-y-0 left-0 z-40 hidden h-screen flex-col overflow-hidden border-r border-border-subtle md:flex",
        animate && "transition-[width] duration-[420ms] ease-sheet",
        collapsed ? "w-[76px]" : "w-64"
      )}
    >
      <Link
        href={remapHref("/", routeBase) as never}
        className="flex h-[76px] shrink-0 items-center gap-3 px-5"
        title="Money"
      >
        <BrandMark className="h-9 w-9 shrink-0 rounded-[10px] shadow-e1 ring-1 ring-black/5 dark:ring-white/15" />
        <span className="money-sidebar-label min-w-0 whitespace-nowrap">
          <span className="block font-display text-headline text-text-primary">Money</span>
          <span className="block text-caption text-text-tertiary">Personal finance</span>
        </span>
      </Link>

      <nav aria-label="Main" className="flex flex-1 flex-col gap-5 overflow-y-auto overflow-x-hidden px-3 pb-3 pt-1">
        {navSections.map((section) => (
          <div key={section.label} className="flex flex-col gap-0.5">
            <p aria-hidden={collapsed} className="money-sidebar-label whitespace-nowrap px-[17px] pb-1 text-caption font-semibold text-text-tertiary">
              {section.label}
            </p>
            {section.items.map((item) => {
              const href = remapHref(item.href, routeBase);
              const active = isActiveHref(pathname, href, routeBase);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  prefetch={["/expenses","/accounts","/inbox","/"].includes(item.href) ? null : false}
                  href={href as never}
                  aria-current={active ? "page" : undefined}
                  aria-label={collapsed ? item.label : undefined}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "group relative flex h-9 items-center gap-3 rounded-[10px] px-[17px] text-subhead outline-none transition-colors duration-150",
                    active ? "font-semibold text-text-primary" : "text-text-secondary hover:bg-text-primary/[0.05] hover:text-text-primary"
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="sidebar-selection"
                      transition={spring.default}
                      className="absolute inset-0 rounded-[10px] bg-text-primary/[0.08] dark:bg-white/[0.11]"
                      aria-hidden
                    />
                  )}
                  <Icon className={cn("relative h-[18px] w-[18px] shrink-0", active && "text-accent")} strokeWidth={active ? 2.2 : 1.9} />
                  <span className="money-sidebar-label relative whitespace-nowrap">{item.label}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="flex shrink-0 flex-col gap-0.5 border-t border-border-subtle px-3 py-3">
        <FooterRow
          label="Toggle appearance"
          collapsed={collapsed}
          onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
          icon={<><Sun className="hidden h-[18px] w-[18px] dark:block" /><Moon className="h-[18px] w-[18px] dark:hidden" /></>}
        />
        <FooterRow
          tour="balance-toggle"
          label={showBalances ? "Hide balances" : "Show balances"}
          collapsed={collapsed}
          onClick={toggleBalances}
          icon={showBalances ? <Eye className="h-[18px] w-[18px]" /> : <EyeOff className="h-[18px] w-[18px]" />}
        />
        {demoMode ? (
          <FooterRow label="Exit demo" collapsed={collapsed} href="/" icon={<LogOut className="h-[18px] w-[18px]" />} />
        ) : (
          <>
            <FooterRow label="Back to site" collapsed={collapsed} href="/" icon={<Home className="h-[18px] w-[18px]" />} />
            <FooterRow label="Sign out" collapsed={collapsed} onClick={() => signOut()} destructive icon={<LogOut className="h-[18px] w-[18px]" />} />
          </>
        )}
        <FooterRow
          label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          collapsed={collapsed}
          onClick={() => setCollapsed(!collapsed)}
          icon={collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" /> : <PanelLeftClose className="h-[18px] w-[18px]" />}
          ariaExpanded={!collapsed}
        />
      </div>
    </aside>
  );
}

function FooterRow({
  label,
  icon,
  collapsed,
  onClick,
  href,
  destructive,
  tour,
  ariaExpanded,
}: {
  label: string;
  icon: ReactNode;
  collapsed: boolean;
  onClick?: () => void;
  href?: string;
  destructive?: boolean;
  tour?: string;
  ariaExpanded?: boolean;
}) {
  const className = cn(
    "flex h-9 w-full items-center gap-3 rounded-[10px] px-[17px] text-subhead outline-none transition-colors duration-150 [&_svg]:shrink-0",
    destructive ? "text-text-secondary hover:bg-negative/10 hover:text-negative" : "text-text-secondary hover:bg-text-primary/[0.05] hover:text-text-primary"
  );
  const content = (
    <>
      {icon}
      <span className="money-sidebar-label whitespace-nowrap">{label}</span>
    </>
  );
  const common = { "aria-label": label, title: collapsed ? label : undefined, className, "data-tour": tour };
  if (href) return <Link href={href as never} {...common}>{content}</Link>;
  return <button type="button" onClick={onClick} aria-expanded={ariaExpanded} {...common}>{content}</button>;
}
