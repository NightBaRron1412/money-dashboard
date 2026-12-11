import {
  ArrowDownUp,
  BarChart3,
  CreditCard,
  Inbox,
  LayoutDashboard,
  MessageSquare,
  PiggyBank,
  Receipt,
  Scale,
  Settings,
  Target,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from "lucide-react";

/** One place for every destination, shared by the sidebar, tab bar, More sheet and command palette. */
export type NavItem = { href: string; label: string; detail: string; icon: LucideIcon };

const item = (href: string, label: string, detail: string, icon: LucideIcon): NavItem => ({ href, label, detail, icon });

export const navSections: { label: string; items: NavItem[] }[] = [
  {
    label: "Overview",
    items: [
      item("/", "Overview", "Your financial picture", LayoutDashboard),
      item("/inbox", "Inbox", "Review captured alerts and receipts", Inbox),
    ],
  },
  {
    label: "Everyday money",
    items: [
      item("/income", "Income", "Paychecks, deposits and earnings", Wallet),
      item("/expenses", "Expenses", "Spending and transactions", ArrowDownUp),
      item("/accounts", "Accounts", "Balances and transfers", PiggyBank),
      item("/credit-cards", "Credit cards", "Charges and payments", CreditCard),
      item("/subscriptions", "Subscriptions", "Recurring bills and renewals", Receipt),
    ],
  },
  {
    label: "Plan and grow",
    items: [
      item("/stocks", "Investments", "Stocks, holdings and dividends", TrendingUp),
      item("/goals", "Goals", "Save for what matters", Target),
      item("/reports", "Reports", "Trends and cash flow", BarChart3),
    ],
  },
  {
    label: "Tools",
    items: [
      item("/reconcile", "Reconcile", "Check your bank balances", Scale),
      item("/chat", "AI Assistant", "Ask about your finances", MessageSquare),
      item("/settings", "Settings", "Preferences and categories", Settings),
    ],
  },
];

export const allNavItems = navSections.flatMap((section) => section.items);

/** The four tabs on phones. Everything else lives in the More sheet. */
export const tabHrefs = ["/", "/inbox", "/expenses", "/accounts"];
export const tabLabels: Record<string, string> = { "/": "Home" };

export function remapHref(href: string, routeBase: string) {
  return routeBase ? `${routeBase}${href === "/" ? "" : href}` : href;
}

export function isActiveHref(pathname: string, href: string, routeBase: string) {
  const root = routeBase || "/";
  if (href === root) return pathname === root || pathname === `${root}/`;
  return pathname === href || pathname.startsWith(`${href}/`);
}
