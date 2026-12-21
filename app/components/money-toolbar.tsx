"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Command } from "cmdk";
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { ArrowLeftRight, ArrowDownUp, ArrowUpRight, Eye, EyeOff, Inbox, Moon, Plus, Search, Sun, Wallet } from "lucide-react";
import { requestAdd, type AddKind } from "../hooks/use-add-intent";
import { useBalanceVisibility } from "../balance-visibility-provider";
import { cn } from "@/lib/utils";
import { BrandMark } from "./brand-mark";
import { AdaptiveDialog } from "./ds/overlays";
import { allNavItems, isActiveHref, remapHref } from "./shell/nav";

const addActions: { kind: AddKind; path: string; title: string; detail: string; icon: typeof Plus; tint: string }[] = [
  { kind: "expense", path: "/expenses", title: "Expense", detail: "Bank or card purchase", icon: ArrowDownUp, tint: "bg-negative/10 text-negative" },
  { kind: "income", path: "/income", title: "Income", detail: "Paycheck, deposit or refund", icon: Wallet, tint: "bg-positive/10 text-positive" },
  { kind: "transfer", path: "/accounts", title: "Transfer", detail: "Between your accounts, any currency", icon: ArrowLeftRight, tint: "bg-accent/10 text-accent" },
  { kind: "alert", path: "/inbox", title: "Paste an alert", detail: "SMS, email or receipt text", icon: Inbox, tint: "bg-caution/10 text-caution" },
];

/** Glass once the page scrolls under it, invisible at the top. */
function useScrolled(threshold = 8) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    let frame = 0;
    const sync = () => { frame = 0; setScrolled(window.scrollY > threshold); };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(sync); };
    sync();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); cancelAnimationFrame(frame); };
  }, [threshold]);
  return scrolled;
}

export function MoneyToolbar({ routeBase = "", demoMode = false, children }: { routeBase?: string; demoMode?: boolean; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const { showBalances, toggleBalances } = useBalanceVisibility();
  const { resolvedTheme, setTheme } = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const scrolled = useScrolled();
  // The page's large title hands over to the bar once it has scrolled away.
  const titled = useScrolled(48);
  const current = allNavItems.find((item) => isActiveHref(pathname, remapHref(item.href, routeBase), routeBase));

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
        return;
      }
      // "N" opens Add from anywhere, unless the user is typing.
      const target = event.target as HTMLElement | null;
      const typing = target?.closest("input, textarea, select, [contenteditable=true]");
      if (!typing && !event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === "n") {
        event.preventDefault();
        setAddOpen(true);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  const run = (action: () => void) => { setOpen(false); action(); };
  const add = (kind: AddKind, path: string) => {
    setAddOpen(false);
    setOpen(false);
    requestAdd(kind, `${routeBase}${path}`, (href) => router.push(href as never));
  };
  const toggleTheme = () => setTheme(resolvedTheme === "dark" ? "light" : "dark");

  return (
    <header data-scrolled={scrolled || undefined} data-titled={titled || undefined} className="money-toolbar sticky top-0 z-30">
      <div className="mx-auto flex h-14 max-w-[1400px] items-center justify-between gap-3 px-4 sm:h-16 sm:px-8 lg:px-10 xl:px-12">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex items-center gap-2 font-display text-headline text-text-primary md:hidden">
            <BrandMark className="h-7 w-7 rounded-[8px] ring-1 ring-black/5 dark:ring-white/15" />
          </span>
          {demoMode && (
            <span data-tour="nav-anchor" className="rounded-full bg-text-primary/[0.06] px-2.5 py-1 text-caption font-semibold text-text-secondary">
              Demo
            </span>
          )}
          {current ? (
            <span aria-hidden className="money-toolbar-title truncate font-display text-headline text-text-primary sm:hidden lg:block">
              {current.label}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Search pages and actions"
            className="money-tool-button max-sm:hidden sm:mr-1 sm:h-9 sm:min-h-0 sm:w-56 md:w-32 sm:justify-start sm:gap-2 sm:rounded-full sm:bg-text-primary/[0.05] sm:px-3 sm:hover:bg-text-primary/[0.08] lg:w-64"
          >
            <Search className="h-[18px] w-[18px] sm:h-4 sm:w-4" />
            <span className="hidden flex-1 text-left text-subhead sm:inline">Search</span>
            <kbd className="hidden rounded-[6px] bg-text-primary/[0.06] px-1.5 py-0.5 font-sans text-caption text-text-tertiary lg:inline">⌘K</kbd>
          </button>
          {children}
          <button
            data-tour="privacy-anchor"
            type="button"
            onClick={toggleBalances}
            aria-label={showBalances ? "Hide balances" : "Show balances"}
            title={showBalances ? "Hide balances" : "Show balances"}
            className="money-tool-button"
          >
            {showBalances ? <Eye className="h-[18px] w-[18px]" /> : <EyeOff className="h-[18px] w-[18px]" />}
          </button>
          <button type="button" onClick={toggleTheme} aria-label="Toggle theme" title="Toggle theme" className="money-tool-button max-sm:hidden">
            <Sun className="hidden h-[18px] w-[18px] dark:block" />
            <Moon className="h-[18px] w-[18px] dark:hidden" />
          </button>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            aria-label="Add a transaction"
            title="Add (N)"
            className="ml-1 inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-full bg-accent-fill px-2.5 text-subhead font-semibold text-white shadow-e1 transition-[transform,filter] duration-150 hover:brightness-110 active:scale-[0.96] sm:px-4 max-sm:h-10 max-sm:min-w-10"
          >
            <Plus className="h-[18px] w-[18px]" strokeWidth={2.4} />
            <span className="hidden sm:inline">Add</span>
          </button>
        </div>
      </div>

      <CommandPalette
        open={open}
        onOpenChange={setOpen}
        routeBase={routeBase}
        onNavigate={(href) => run(() => router.push(href as never))}
        onAdd={add}
        onToggleBalances={() => run(toggleBalances)}
        onToggleTheme={() => run(toggleTheme)}
        showBalances={showBalances}
        dark={resolvedTheme === "dark"}
      />

      <AdaptiveDialog open={addOpen} onOpenChange={setAddOpen} title="Add" className="money-add-dialog">
        <div className="grid grid-cols-2 gap-2.5">
          {addActions.map(({ kind, path, title, detail, icon: Icon, tint }) => (
            <button
              key={kind}
              type="button"
              onClick={() => add(kind, path)}
              className="flex min-h-[112px] flex-col items-start gap-3 rounded-tile bg-bg-elevated p-4 text-left transition-[background-color,transform] duration-150 hover:bg-text-primary/[0.07] active:scale-[0.97]"
            >
              <span className={cn("flex h-9 w-9 items-center justify-center rounded-[10px]", tint)}>
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              <span>
                <span className="block text-headline text-text-primary">{title}</span>
                <span className="block text-footnote leading-snug text-text-secondary">{detail}</span>
              </span>
            </button>
          ))}
        </div>
        <p className="mt-4 hidden text-footnote text-text-tertiary sm:block">
          Tip: press <kbd className="rounded-[5px] bg-text-primary/[0.06] px-1.5 py-0.5 font-sans text-caption">N</kbd> anywhere to open this.
        </p>
      </AdaptiveDialog>
    </header>
  );
}

function CommandPalette({
  open,
  onOpenChange,
  routeBase,
  onNavigate,
  onAdd,
  onToggleBalances,
  onToggleTheme,
  showBalances,
  dark,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  routeBase: string;
  onNavigate: (href: string) => void;
  onAdd: (kind: AddKind, path: string) => void;
  onToggleBalances: () => void;
  onToggleTheme: () => void;
  showBalances: boolean;
  dark: boolean;
}) {
  return (
    <BaseDialog.Root open={open} onOpenChange={(next) => onOpenChange(next)}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="ds-dialog-backdrop money-command-backdrop" />
        <BaseDialog.Popup className="money-command ds-material">
          <BaseDialog.Title className="sr-only">Search pages and actions</BaseDialog.Title>
          <Command label="Pages and actions" loop>
            <div className="flex items-center gap-3 border-b border-border-subtle px-5">
              <Search className="h-5 w-5 shrink-0 text-text-tertiary" />
              <Command.Input
                placeholder="Search pages and actions"
                className="money-command-input h-[60px] w-full bg-transparent text-[17px] text-text-primary outline-none placeholder:text-text-tertiary"
              />
              <BaseDialog.Close className="rounded-[6px] bg-text-primary/[0.06] px-1.5 py-0.5 text-caption font-medium text-text-tertiary">
                esc
              </BaseDialog.Close>
            </div>
            <Command.List className="max-h-[min(440px,60dvh)] overflow-y-auto overscroll-contain p-2">
              <Command.Empty className="px-4 py-10 text-center text-subhead text-text-secondary">
                No matches. Try “accounts”, “spending”, or “theme”.
              </Command.Empty>
              <Command.Group heading="Go to">
                {allNavItems.map(({ href, label, detail, icon: Icon }) => (
                  <Command.Item key={label} value={`${label} ${detail}`} onSelect={() => onNavigate(remapHref(href, routeBase))}>
                    <span className="money-command-icon"><Icon className="h-[18px] w-[18px]" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-subhead font-medium text-text-primary">{label}</span>
                      <span className="block truncate text-footnote text-text-secondary">{detail}</span>
                    </span>
                    <ArrowUpRight className="money-command-arrow h-4 w-4 text-text-tertiary" />
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group heading="Add">
                {addActions.map(({ kind, path, title, detail, icon: Icon, tint }) => (
                  <Command.Item key={kind} value={`add ${title} ${detail}`} onSelect={() => onAdd(kind, path)}>
                    <span className={cn("money-command-icon", tint)}><Icon className="h-[18px] w-[18px]" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-subhead font-medium text-text-primary">Add {title.toLowerCase()}</span>
                      <span className="block truncate text-footnote text-text-secondary">{detail}</span>
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group heading="Quick actions">
                <Command.Item onSelect={onToggleBalances}>
                  <span className="money-command-icon">{showBalances ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}</span>
                  <span className="text-subhead font-medium text-text-primary">{showBalances ? "Hide" : "Show"} balances</span>
                </Command.Item>
                <Command.Item onSelect={onToggleTheme}>
                  <span className="money-command-icon">{dark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}</span>
                  <span className="text-subhead font-medium text-text-primary">Switch to {dark ? "light" : "dark"} appearance</span>
                </Command.Item>
              </Command.Group>
            </Command.List>
            <div className="hidden items-center gap-4 border-t border-border-subtle px-5 py-2.5 text-caption text-text-tertiary sm:flex">
              <span><kbd className="money-kbd">↑</kbd> <kbd className="money-kbd">↓</kbd> to move</span>
              <span><kbd className="money-kbd">↵</kbd> to open</span>
              <span><kbd className="money-kbd">esc</kbd> to close</span>
            </div>
          </Command>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}
