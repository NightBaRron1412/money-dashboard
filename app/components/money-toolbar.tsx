"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Command } from "cmdk";
import { Search, Eye, EyeOff, Sun, Moon, ArrowUpRight, LayoutDashboard, Wallet, ArrowDownUp, PiggyBank, CreditCard, TrendingUp, Target, Receipt, BarChart3, Scale, MessageSquare, Settings, Inbox, Plus, ArrowLeftRight } from "lucide-react";
import { requestAdd, type AddKind } from "../hooks/use-add-intent";
import { useBalanceVisibility } from "../balance-visibility-provider";
import { BrandMark } from "./brand-mark";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "./ui/dialog";

const addActions: { kind: AddKind; path: string; title: string; detail: string; icon: typeof Plus }[] = [
  { kind: "expense", path: "/expenses", title: "Expense", detail: "Bank or card purchase", icon: ArrowDownUp },
  { kind: "income", path: "/income", title: "Income", detail: "Paycheck, deposit or refund", icon: Wallet },
  { kind: "transfer", path: "/accounts", title: "Transfer", detail: "Between your accounts, any currency", icon: ArrowLeftRight },
  { kind: "alert", path: "/inbox", title: "Paste an alert", detail: "SMS, email or receipt text", icon: Inbox },
];

const destinations = [
  { path: "", title: "Overview", detail: "Your financial picture", icon: LayoutDashboard },
  { path: "/inbox", title: "Inbox", detail: "Review captured alerts and receipts", icon: Inbox },
  { path: "/income", title: "Income", detail: "Paychecks, deposits and earnings", icon: Wallet },
  { path: "/expenses", title: "Expenses", detail: "Spending and transactions", icon: ArrowDownUp },
  { path: "/accounts", title: "Accounts", detail: "Balances and transfers", icon: PiggyBank },
  { path: "/credit-cards", title: "Credit cards", detail: "Charges and payments", icon: CreditCard },
  { path: "/stocks", title: "Investments", detail: "Stocks, holdings and dividends", icon: TrendingUp },
  { path: "/goals", title: "Goals", detail: "Save for what matters", icon: Target },
  { path: "/subscriptions", title: "Subscriptions", detail: "Recurring bills and renewals", icon: Receipt },
  { path: "/reports", title: "Reports", detail: "Trends and cash flow", icon: BarChart3 },
  { path: "/reconcile", title: "Reconcile", detail: "Check your bank balances", icon: Scale },
  { path: "/chat", title: "AI Assistant", detail: "Ask about your finances", icon: MessageSquare },
  { path: "/settings", title: "Settings", detail: "Preferences and categories", icon: Settings },
];

export function MoneyToolbar({ routeBase = "", demoMode = false, children }: { routeBase?: string; demoMode?: boolean; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const { showBalances, toggleBalances } = useBalanceVisibility();
  const { resolvedTheme, setTheme } = useTheme();
  const router = useRouter();
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(value => !value);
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
  const add = (kind: AddKind, path: string) => { setAddOpen(false); setOpen(false); requestAdd(kind, `${routeBase}${path}`, (href) => router.push(href as never)); };
  return (
    <header className="money-toolbar flex items-center justify-between gap-3 py-4">
      <div className="flex items-center gap-2 text-sm font-semibold tracking-tight">
        <span className="flex items-center gap-2 md:hidden"><BrandMark className="h-7 w-7 rounded-[8px] ring-1 ring-black/5 dark:ring-white/15" />Money<span className="-ml-2 text-accent-blue">.</span></span>
        {demoMode && <span data-tour="nav-anchor" className="rounded-full bg-bg-elevated px-2.5 py-1 text-[11px] font-medium text-text-secondary">Demo</span>}
      </div>
      <div className="flex items-center gap-1.5">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <button aria-label="Search pages and actions" className="money-tool-button gap-2 sm:px-3">
              <Search className="h-[18px] w-[18px]" />
              <span className="hidden text-xs sm:inline">Search</span>
              <kbd className="ml-4 hidden rounded border border-border-subtle px-1.5 py-0.5 text-[10px] text-text-secondary lg:inline">⌘ / Ctrl K</kbd>
            </button>
          </DialogTrigger>
          <DialogContent showCloseButton={false} aria-describedby={undefined} className="money-command max-w-xl overflow-hidden p-0">
            <DialogTitle className="sr-only">Search pages and actions</DialogTitle>
            <Command label="Pages and actions" loop>
              <div className="flex items-center gap-3 border-b border-border-subtle px-5">
                <Search className="h-5 w-5 shrink-0 text-text-secondary" />
                <Command.Input placeholder="Where would you like to go?" className="h-16 w-full bg-transparent text-base outline-none placeholder:text-text-secondary" />
                <button onClick={() => setOpen(false)} className="text-xs text-text-secondary">Close</button>
              </div>
              <Command.List className="max-h-[min(440px,60dvh)] overflow-y-auto p-2">
                <Command.Empty className="px-4 py-10 text-center text-sm text-text-secondary">No matches. Try “accounts”, “spending”, or “theme”.</Command.Empty>
                <Command.Group heading="Go to">
                  {destinations.map(({ path, title, detail, icon: Icon }) => (
                    <Command.Item key={title} value={`${title} ${detail}`} onSelect={() => run(() => router.push(`${routeBase}${path}` || "/"))}>
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-bg-elevated"><Icon className="h-[18px] w-[18px]" /></span>
                      <span className="flex-1"><span className="block text-sm font-medium">{title}</span><span className="text-xs text-text-secondary">{detail}</span></span>
                      <ArrowUpRight className="h-4 w-4 text-text-secondary" />
                    </Command.Item>
                  ))}
                </Command.Group>
                <Command.Group heading="Add">
                  {addActions.map(({ kind, path, title, detail, icon: Icon }) => (
                    <Command.Item key={kind} value={`add ${title} ${detail}`} onSelect={() => add(kind, path)}>
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-bg-elevated"><Icon className="h-[18px] w-[18px]" /></span>
                      <span className="flex-1"><span className="block text-sm font-medium">Add {title.toLowerCase()}</span><span className="text-xs text-text-secondary">{detail}</span></span>
                    </Command.Item>
                  ))}
                </Command.Group>
                <Command.Group heading="Quick actions">
                  <Command.Item onSelect={() => run(toggleBalances)}><Eye className="h-4 w-4" />{showBalances ? "Hide" : "Show"} balances</Command.Item>
                  <Command.Item onSelect={() => run(() => setTheme(resolvedTheme === "dark" ? "light" : "dark"))}><Sun className="h-4 w-4" />Switch to {resolvedTheme === "dark" ? "light" : "dark"} theme</Command.Item>
                </Command.Group>
              </Command.List>
              <div className="hidden border-t border-border-subtle px-5 py-3 text-xs text-text-secondary sm:block">↑ ↓ to navigate · Enter to open · Esc to close</div>
            </Command>
          </DialogContent>
        </Dialog>
        {children}
        <Dialog open={addOpen} onOpenChange={setAddOpen}>
          <DialogTrigger asChild>
            <button aria-label="Add a transaction" title="Add (N)" className="money-primary-action inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-semibold sm:px-4">
              <Plus className="h-[18px] w-[18px]" /><span className="hidden sm:inline">Add</span>
            </button>
          </DialogTrigger>
          <DialogContent aria-describedby={undefined} className="money-add-sheet max-w-md p-5">
            <DialogTitle className="text-base font-semibold">Add</DialogTitle>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {addActions.map(({ kind, path, title, detail, icon: Icon }) => (
                <button key={kind} onClick={() => add(kind, path)} className="flex min-h-[96px] flex-col items-start justify-between rounded-2xl border border-border-subtle bg-bg-elevated p-4 text-left transition hover:border-[color:var(--text-secondary)]">
                  <Icon className="h-5 w-5 text-text-primary" aria-hidden />
                  <span><span className="block text-sm font-semibold text-text-primary">{title}</span><span className="block text-[11px] leading-snug text-text-secondary">{detail}</span></span>
                </button>
              ))}
            </div>
            <p className="mt-3 hidden text-xs text-text-secondary sm:block">Tip: press N anywhere to open this.</p>
          </DialogContent>
        </Dialog>
        <button data-tour="privacy-anchor" onClick={toggleBalances} aria-label={showBalances ? "Hide balances" : "Show balances"} title={showBalances ? "Hide balances" : "Show balances"} className="money-tool-button">
          {showBalances ? <Eye className="h-[18px] w-[18px]" /> : <EyeOff className="h-[18px] w-[18px]" />}
        </button>
        <button onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")} aria-label="Toggle theme" title="Toggle theme" className="money-tool-button max-sm:hidden">
          <Sun className="hidden h-[18px] w-[18px] dark:block" /><Moon className="h-[18px] w-[18px] dark:hidden" />
        </button>
      </div>
    </header>
  );
}
