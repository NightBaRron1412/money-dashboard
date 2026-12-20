"use client";

import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type {
  Account,
  Transaction,
  Goal,
  GoalAccount,
  AllocationPlan,
  Settings,
  Holding,
  Subscription,
  Dividend,
  CreditCard,
  CreditCardCharge,
  CreditCardPayment,
  NetWorthSnapshot,
} from "@/lib/money/database.types";
import {
  getAccounts,
  getTransactions,
  getRecentExpenses,
  getGoals,
  getGoalAccounts,
  getAllocationPlans,
  getSettings,
  getHoldings,
  getSubscriptions,
  getDividends,
  getNetWorthSnapshots,
  getCreditCards,
  getCreditCardCharges,
  getCreditCardPayments,
  computeAccountBalance,
} from "@/lib/money/queries";
import { getDemoStore } from "@/lib/money/demo-store";

export interface MoneyData {
  recentExpenses: Awaited<ReturnType<typeof getRecentExpenses>>;
  expenseHistory: Transaction[];
  accounts: Account[];
  transactions: Transaction[];
  goals: Goal[];
  goalAccounts: GoalAccount[];
  plans: AllocationPlan[];
  settings: Settings | null;
  holdings: Holding[];
  subscriptions: Subscription[];
  dividends: Dividend[];
  creditCards: CreditCard[];
  creditCardCharges: CreditCardCharge[];
  creditCardPayments: CreditCardPayment[];
  netWorthSnapshots: NetWorthSnapshot[];
  balances: Record<string, number>;
  loading: boolean;
  error: string | null;
  refresh: (changed?: readonly Resource[]) => Promise<void>;
}

const loaders = {
  recentExpenses: getRecentExpenses,
  expenseHistory: () => getTransactions({ type: "expense" }),
  accounts: getAccounts,
  transactions: getTransactions,
  goals: getGoals,
  goalAccounts: getGoalAccounts,
  plans: getAllocationPlans,
  settings: getSettings,
  holdings: getHoldings,
  subscriptions: getSubscriptions,
  dividends: getDividends,
  creditCards: getCreditCards,
  creditCardCharges: getCreditCardCharges,
  creditCardPayments: getCreditCardPayments,
  netWorthSnapshots: getNetWorthSnapshots,
};

type Resource = keyof typeof loaders;
type Records = Pick<MoneyData, Resource>;
const empty: Records = {
  recentExpenses: [],
  expenseHistory: [],
  accounts: [],
  transactions: [],
  goals: [],
  goalAccounts: [],
  plans: [],
  settings: null,
  holdings: [],
  subscriptions: [],
  dividends: [],
  creditCards: [],
  creditCardCharges: [],
  creditCardPayments: [],
  netWorthSnapshots: [],
};
const scopes = {
  overview: ["accounts", "transactions", "goals", "goalAccounts", "settings", "holdings", "subscriptions", "dividends", "creditCards", "creditCardCharges", "creditCardPayments"],
  voice: ["accounts", "creditCards", "settings"],
  preview: ["recentExpenses"],
  history: ["netWorthSnapshots"],
  expenses: ["accounts", "expenseHistory", "creditCards", "creditCardCharges", "settings", "goals"],
  income: ["accounts", "transactions", "creditCardPayments", "plans", "settings"],
  stocks: ["accounts", "transactions", "creditCardPayments", "holdings", "dividends"],
  reports: ["transactions", "settings"],
  settings: ["settings", "plans", "accounts", "goals", "holdings"],
  subscriptions: ["subscriptions", "accounts", "creditCards", "transactions", "creditCardCharges", "settings"],
  accounts: ["accounts", "transactions", "holdings", "creditCards", "creditCardCharges", "creditCardPayments", "settings"],
  goals: ["accounts", "goals", "goalAccounts", "plans", "holdings", "transactions", "creditCardPayments", "settings"],
  inbox: ["accounts", "creditCards", "transactions", "creditCardCharges", "creditCardPayments", "settings", "goals"],
  reconcile: ["accounts", "transactions", "creditCardPayments"],
  cards: ["transactions", "goals", "accounts", "creditCards", "creditCardCharges", "creditCardPayments", "settings"],
} as const satisfies Record<string, readonly Resource[]>;
type Scope = keyof typeof scopes;

function createCache() {
  const entries = new Map<Resource, { value: Promise<Records[Resource]>; expires: number }>();
  const latest = new Map<Resource, Records[Resource]>();
  const listeners = new Set<() => Promise<void>>();
  return {
    viewState: new Map<string, unknown>(),
    listeners,
    snapshot(keys: readonly Resource[]): Records | null {
      if (!keys.every(key => latest.has(key))) return null;
      return { ...empty, ...Object.fromEntries(keys.map(key => [key, latest.get(key)])) };
    },
    async invalidate(keys?: readonly Resource[]) {
      const dirty = new Set(keys ?? entries.keys());
      if (dirty.has("transactions") || dirty.has("expenseHistory")) {
        dirty.add("transactions");
        dirty.add("expenseHistory");
      }
      for (const key of dirty) {
        entries.delete(key);
        latest.delete(key);
      }
      await Promise.all([...listeners].map(listener => listener()));
    },
    read(key: Resource) {
      const existing = entries.get(key);
      if (existing && existing.expires > Date.now()) return existing.value;
      const value = loaders[key]();
      const entry = { value, expires: Infinity };
      entries.set(key, entry);
      value.then(result => {
        if (entries.get(key) !== entry) return;
        latest.set(key, result);
        entry.expires = Date.now() + 30_000;
        // Both queries use the same ordering. Reuse a complete ledger on a
        // subsequent visit to Expenses without extending its freshness window.
        if (key === "transactions") {
          const expenses = (result as Transaction[]).filter(tx => tx.type === "expense");
          latest.set("expenseHistory", expenses);
          entries.set("expenseHistory", { value: Promise.resolve(expenses), expires: entry.expires });
        }
      }, () => {
        if (entries.get(key) === entry) entries.delete(key);
      });
      return value;
    },
  };
}
const CacheContext = createContext<ReturnType<typeof createCache> | null>(null);

/** Route UI state lives only as long as this unlocked workspace. */
export function useWorkspaceState<T>(key: string, initial: T) {
  const cache = useContext(CacheContext);
  const [value, setValue] = useState<T>(() => cache?.viewState.has(key) ? cache.viewState.get(key) as T : initial);
  const update = useCallback((next: T) => {
    cache?.viewState.set(key, next);
    setValue(next);
  }, [cache, key]);
  return [value, update] as const;
}

export function useWorkspaceScroll(key: string, ready: boolean) {
  const cache = useContext(CacheContext);
  useEffect(() => {
    if (!ready || !cache) return;
    const memory = cache.viewState;
    const previous = memory.get(key);
    if (typeof previous === "number" && !window.location.search) {
      window.scrollTo({ top: previous, behavior: "instant" });
    }
    const remember = () => memory.set(key, window.scrollY);
    window.addEventListener("scroll", remember, { passive: true });
    return () => window.removeEventListener("scroll", remember);
  }, [cache, key, ready]);
}

export function MoneyDataProvider({ children }: { children: ReactNode }) {
  const [cache] = useState(createCache);
  return createElement(CacheContext.Provider, { value: cache }, children);
}

export function useMoneyData(options?: { demoMode?: boolean; scope?: Scope }): MoneyData {
  const pathname = usePathname();
  const demoMode = options?.demoMode ?? pathname.startsWith("/demo");
  const scope = options?.scope ?? "overview";
  const cache = useContext(CacheContext);
  if (!cache) throw new Error("MoneyDataProvider is required");
  const [records, setRecords] = useState<Records>(() => cache.snapshot(scopes[scope]) ?? empty);
  const [loading, setLoading] = useState(() => !cache.snapshot(scopes[scope]));
  const [error, setError] = useState<string | null>(null);
  const sequence = useRef<symbol | null>(null);
  const load = useCallback(async () => {
    const request = Symbol();
    sequence.current = request;
    try {
      const demo = demoMode ? getDemoStore() : null;
      const pairs = await Promise.all(scopes[scope].map(async key => {
        let value: Records[Resource];
        if (!demo) value = await cache.read(key);
        else if (key === "netWorthSnapshots") value = [];
        else if (key === "recentExpenses") value = [];
        else if (key === "expenseHistory") value = demo.transactions.filter(tx => tx.type === "expense");
        else value = demo[key];
        return [key, demo && Array.isArray(value) ? [...value] : value];
      }));
      if (request === sequence.current) {
        setRecords({ ...empty, ...Object.fromEntries(pairs) });
        setError(null);
      }
    } catch (cause) {
      if (request === sequence.current) setError(cause instanceof Error ? cause.message : "Failed to load data");
    } finally {
      if (request === sequence.current) setLoading(false);
    }
  }, [cache, demoMode, scope]);

  useEffect(() => {
    cache.listeners.add(load);
    void load();
    return () => { cache.listeners.delete(load); sequence.current = null; };
  }, [cache, load]);

  const refresh = useCallback((changed?: readonly Resource[]) => cache.invalidate(changed), [cache]);

  const balances = useMemo(() => {
    const result: Record<string, number> = {};
    if (["overview", "accounts", "reconcile", "goals", "stocks", "cards"].includes(scope)) {
      for (const account of records.accounts) {
        result[account.id] = computeAccountBalance(account.id, records.transactions, account.starting_balance ?? 0, records.creditCardPayments);
      }
    }
    return result;
  }, [scope, records.accounts, records.transactions, records.creditCardPayments]);
  return { ...records, balances, loading, error, refresh };
}
