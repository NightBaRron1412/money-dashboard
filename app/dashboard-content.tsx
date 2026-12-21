"use client";

import { shortDate } from "./components/phone-row";
import { CompanyMark } from "./components/company-mark";

import { useState, useEffect, useCallback, useMemo } from "react";
import { DateField, FormFooter } from "./components/form-fields";
import { format, parseISO } from "date-fns";
import { useMoneyData } from "./hooks/use-money-data";
import { useMoneyFx } from "./hooks/use-money-fx";
import {
  PageHeader,
  Modal,
  formatMoney,
  HIDDEN_BALANCE,
  getCategoryColorHex,
  EmptyState,
  nowEST,
  todayEST,
  PhoneCollapse,
} from "./components/money-ui";
import {
  Badge,
  Button,
  IconButton,
  List,
  ListRow,
  Money,
  Notice,
  SectionHeader,
  SegmentedControl,
  Skeleton,
  StatTile,
  Surface,
  buttonStyles,
  chartColor,
} from "./components/ds";
import { SpendingAlerts } from "./components/overview/spending-alerts";
import { SpendingReview, spendingHref } from "./components/overview/spending-review";
import { ForecastPanel } from "./components/overview/forecast-panel";
import { useHomeLayout } from "./components/overview/home-layout";
import { NetWorthHero } from "./components/overview/net-worth-hero";
import { cn } from "@/lib/utils";
import {
  TrendingUp,
  Wallet,
  AlertTriangle,
  Copy,
  X,
  Inbox,
  Sparkles,
  CalendarClock,
  ChevronRight,
  Plus,
  Landmark,
} from "lucide-react";
import Link from "next/link";
import { getCaptureDrafts, getMonthRange, createTransaction, updateTransaction, createLinkedCreditCardCharge, computeCreditCardBalance } from "@/lib/money/queries";
import type { CurrencyCode } from "@/lib/money/database.types";
import { convertCurrency, plausibleFx } from "@/lib/money/fx";
import { getInvestmentCash } from "@/lib/money/account-balances";
import { toast } from "sonner";
import dynamic from "next/dynamic";
import { useBalanceVisibility } from "./balance-visibility-provider";
import { computeGoalProgress } from "@/lib/money/goal-allocation";
import { detectSpendingAnomalies, forecastCashFlow, type CashFlowForecast } from "@/lib/money/forecasting";
import { isIncludedInMonthlyTotals, monthlyAmount } from "@/lib/money/transaction-filters";
import { TakeTourButton } from "./tour/take-tour-button";
import { computeInvestmentsBase, computeNetWorthBase, isCashSymbol, valueBalances } from "@/lib/money/net-worth";
import { brokerageSale, espAccount, afterTaxNetWorth } from "@/lib/money/esp";
import { computeBudgetStatus, nextRentDue } from "@/lib/money/budget";

// Defer the full charting library until the user opens Charts and trends.
const NetWorthChart = dynamic(() => import("./components/money-charts").then(m => m.NetWorthChart), { loading: () => <Skeleton className="h-64 w-full" /> });
const ExpensesByCategoryChart = dynamic(() => import("./components/money-charts").then(m => m.ExpensesByCategoryChart), { loading: () => <Skeleton className="h-64 w-full" /> });
const IncomeVsExpensesChart = dynamic(() => import("./components/money-charts").then(m => m.IncomeVsExpensesChart), { loading: () => <Skeleton className="h-64 w-full" /> });
const GoalProgressChart = dynamic(() => import("./components/money-charts").then(m => m.GoalProgressChart), { loading: () => <Skeleton className="h-64 w-full" /> });

const AI_INSIGHTS_CACHE_KEY = "money:ai-insights:v3";

export function DashboardContent({
  demoMode = false,
  routeBase = "",
}: {
  demoMode?: boolean;
  routeBase?: string;
}) {
  const { accounts, transactions, goals, goalAccounts, holdings, subscriptions, creditCards, creditCardCharges, creditCardPayments, balances, settings, loading, error, refresh } =
    useMoneyData({ demoMode });
  const { netWorthSnapshots, loading: historyPending } = useMoneyData({ demoMode, scope: "history" });
  const { fx, ready: fxReady, refresh: refreshFx, loading: refreshingFx } = useMoneyFx();
  const { showBalances } = useBalanceVisibility();
  const home = useHomeLayout(demoMode);
  const [period, setPeriod] = useState<"current" | "previous">("current");
  const [chartsOpen, setChartsOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // AI insights state (start loading so card + skeleton show immediately, not empty)
  const [aiInsights, setAiInsights] = useState<string | null>(null);
  const [insightsTime, setInsightsTime] = useState<number | null>(null);
  const [aiInsightsLoading, setAiInsightsLoading] = useState(true);

  const [insightsFailed, setInsightsFailed] = useState(false);
  const fetchAiInsights = useCallback(async () => {
    setAiInsightsLoading(true);
    setInsightsFailed(false);
    try {
      const res = await fetch("/api/ai/insights", { signal: AbortSignal.timeout(20000) });
      const text = res.ok ? (await res.json()).insights : null;
      if (typeof text !== "string" || !text.trim()) {
        setInsightsFailed(true);
        return;
      }
      const ts = Date.now();
      setAiInsights(text);
      setInsightsTime(ts);
      try { localStorage.setItem(AI_INSIGHTS_CACHE_KEY, JSON.stringify({ text, ts })); } catch {}
    } catch {
      setInsightsFailed(true);
    } finally {
      setAiInsightsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (demoMode) {
      setAiInsights(
        "Your savings rate jumped to 42% this month — nicely above your 3-month average of 35%. Food spending is well controlled at $134. Consider bumping your Emergency Fund transfer from $750 to $900/paycheck — at that pace you'd hit the $20K target by September instead of December. Your Condo Down Payment still needs attention — the $300/month broker top-ups alone won't close the $77K gap fast enough."
      );
      setAiInsightsLoading(false);
      return;
    }
    try {
      const cached = localStorage.getItem(AI_INSIGHTS_CACHE_KEY);
      if (cached) {
        const { text, ts } = JSON.parse(cached);
        if (typeof text === "string" && text.trim() && Date.now() - ts < 6 * 60 * 60 * 1000) {
          setAiInsights(text);
          setInsightsTime(ts);
          setAiInsightsLoading(false);
          return;
        }
      }
    } catch {}
    setAiInsightsLoading(true);
    const delay = setTimeout(() => fetchAiInsights(), 900);
    return () => clearTimeout(delay);
  }, [demoMode, fetchAiInsights]);

  // AI greeting state
  const [aiGreeting, setAiGreeting] = useState<string | null>(null);

  useEffect(() => {
    if (demoMode) {
      setAiGreeting(null);
      return;
    }
    try {
      const cached = localStorage.getItem("money:ai-greeting:v3");
      if (cached) {
        const { text, ts } = JSON.parse(cached);
        if (typeof text === "string" && text.trim() && Date.now() - ts < 60 * 60 * 1000) { setAiGreeting(text); return; }
      }
    } catch {}
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    async function loadGreeting() {
      try {
        const res = await fetch("/api/ai/greeting", { signal: controller.signal });
        if (!res.ok) return;
        const text = (await res.json()).greeting;
        if (controller.signal.aborted || typeof text !== "string" || !text.trim()) return;
        setAiGreeting(text);
        localStorage.setItem("money:ai-greeting:v3", JSON.stringify({ text, ts: Date.now() }));
      } catch {
        // The local summary stays visible when the request or cache is unavailable.
      } finally {
        clearTimeout(timeout);
      }
    }
    void loadGreeting();
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [demoMode]);
  const appBase = routeBase;
  const baseCurrency: CurrencyCode = settings?.base_currency ?? "CAD";
  const m = (v: number) => showBalances ? formatMoney(v, baseCurrency) : HIDDEN_BALANCE;
  const savingsRate = (income: number, expenses: number) => {
    if (income <= 0) return null;
    return ((income - expenses) / income) * 100;
  };

  // Fetch stock quotes for portfolio summary
  const [stockQuotes, setStockQuotes] = useState<Record<string, { price: number; change: number; changePercent: number; name: string; currency: string }>>({});
  const goalProgress = useMemo(() => computeGoalProgress(goals, goalAccounts, valueBalances({ accounts, balances, holdings, quotes: stockQuotes, convert: (n, from, to) => convertCurrency(n, from, to, fx) }), accounts, baseCurrency, fx),
    [goals, goalAccounts, accounts, balances, holdings, stockQuotes, fx, baseCurrency]);
  // Already in the base currency.
  const getGoalCurrentInBase = (goalId: string) => goalProgress.goalCurrentById[goalId] ?? 0;

  const uniqueSymbols = useMemo(
    () => [...new Set(holdings.filter(h => !isCashSymbol(h.symbol)).map((h) => h.symbol.toUpperCase()))],
    [holdings]
  );
  const symbolsQuery = useMemo(() => uniqueSymbols.join(","), [uniqueSymbols]);

  // Which symbol set the current quotes belong to: price-based figures wait for it
  // instead of rendering a partial value that changes a second later.
  const [quotesFor, setQuotesFor] = useState<string | null>(null);
  const fetchQuotes = useCallback(async () => {
    if (!symbolsQuery) return;
    try {
      const quotesRes = await fetch(`/api/stocks?symbols=${symbolsQuery}`, { signal: AbortSignal.timeout(12000) });
      const data = await quotesRes.json();
      if (data.results) setStockQuotes(data.results);
    } catch { /* silent */ } finally {
      setQuotesFor(symbolsQuery);
    }
  }, [symbolsQuery]);
  const pricesPending = !!symbolsQuery && quotesFor !== symbolsQuery;

  useEffect(() => {
    void fetchQuotes();
    if (!symbolsQuery) return;
    const timer = window.setInterval(fetchQuotes, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [fetchQuotes, symbolsQuery]);

  // Capture today's net worth snapshot once per day (fire-and-forget). Gated by
  // localStorage so it runs at most once per browser/day, but the flag is only
  // set when the server confirms it actually wrote a row — if the capture was
  // skipped (e.g. stock quotes unavailable) we leave the flag unset so the next
  // load retries instead of locking in a missing/garbage day. Cron handles the
  // server-side schedule; this covers active users on days the cron might miss.
  useEffect(() => {
    if (demoMode || loading || !fxReady) return;
    if (typeof window === "undefined") return;
    const today = todayEST();
    const key = "money-snapshot-captured-v2";
    try { if (window.localStorage.getItem(key) === today) return; } catch { return; }
    fetch("/api/snapshots/capture", { method: "POST" })
      .then((res) => res.ok ? res.json() : null)
      .then((data) => {
        // Only mark done on a confirmed write; skipped/failed → retry next load.
        if (data && data.ok) window.localStorage.setItem(key, today);
      })
      .catch(() => { /* silent — cron will catch up */ });
  }, [demoMode, loading, fxReady]);

  useEffect(() => {
    if (loading || error) return;
    if (typeof window === "undefined") return;

    const todayReminder = nowEST();
    const rentDayReminder = settings?.rent_day ?? 28;
    const rentReminderDays = Math.min(30, Math.max(0, settings?.rent_reminder_days ?? 7));
    const billReminderDays = Math.min(30, Math.max(0, settings?.bill_reminder_days ?? 3));
    const nextRentDateReminder = nextRentDue(todayReminder, rentDayReminder);
    const daysUntilRentReminder = Math.max(
      0,
      Math.ceil(
        (nextRentDateReminder.getTime() - todayReminder.getTime()) /
          (1000 * 60 * 60 * 24)
      )
    );
    const nextRentDateKeyReminder = nextRentDateReminder.toISOString().slice(0, 10);

    const notify = async (key: string, title: string, body: string) => {
      const storageKey = `money:notify:${key}`;
      try {
        if (window.localStorage.getItem(storageKey) === "1") return;
        window.localStorage.setItem(storageKey, "1");
      } catch { return; }
      // The page itself already lists what is due; this only reaches people outside it.
      if (!("Notification" in window)) return;
      try {
        if (Notification.permission === "granted") {
          new Notification(title, { body });
          return;
        }
        if (Notification.permission === "default") {
          const permission = await Notification.requestPermission();
          if (permission === "granted") {
            new Notification(title, { body });
          }
        }
      } catch {
        // ignore notification errors
      }
    };

    const rentRecorded = transactions.some(tx =>
      tx.type === "expense" && tx.category?.toLowerCase() === "rent" &&
      tx.date.slice(0, 7) === getMonthRange(nextRentDateReminder).from.slice(0, 7)
    );
    if (!rentRecorded && daysUntilRentReminder <= rentReminderDays) {
      const rentBody = daysUntilRentReminder === 0
        ? `Rent is due today (${shortDate(nextRentDateKeyReminder)}).`
        : `Rent is due in ${daysUntilRentReminder} day${daysUntilRentReminder !== 1 ? "s" : ""} (${shortDate(nextRentDateKeyReminder)}).`;
      notify(`rent:${nextRentDateKeyReminder}`, "Rent Reminder", rentBody);
    }

    const dueSubs = subscriptions
      .filter((sub) => sub.is_active)
      .map((sub) => {
        const dueDate = new Date(sub.next_billing + "T00:00:00");
        const dueDays = Math.ceil(
          (dueDate.getTime() - todayReminder.getTime()) / (1000 * 60 * 60 * 24)
        );
        return { sub, dueDate, dueDays };
      })
      .filter(({ dueDays }) => dueDays >= 0 && dueDays <= billReminderDays)
      .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());

    for (const { sub, dueDate, dueDays } of dueSubs.slice(0, 3)) {
      const dueLabel = dueDays === 0 ? "today" : `in ${dueDays} day${dueDays !== 1 ? "s" : ""}`;
      const body = `${sub.name} bill is due ${dueLabel} (${shortDate(sub.next_billing)}).`;
      notify(`sub:${sub.id}:${sub.next_billing}`, "Bill Reminder", body);
    }
  }, [loading, error, settings?.rent_day, settings?.rent_reminder_days, settings?.bill_reminder_days, subscriptions, transactions]);

  const netWorthLedger = useMemo(
    () => ({ accounts, transactions, holdings, creditCards, creditCardCharges, creditCardPayments, quotes: stockQuotes }),
    [accounts, transactions, holdings, creditCards, creditCardCharges, creditCardPayments, stockQuotes]
  );

  const investments = useMemo(() => computeInvestmentsBase({
    accounts,
    balances,
    holdings,
    quotes: stockQuotes,
    toBase: (amount, from) => convertCurrency(amount, from, baseCurrency, fx),
  }), [accounts, balances, holdings, stockQuotes, baseCurrency, fx]);
  const portfolioPricesMissing = investments.missingSymbols.length > 0;
  const portfolioMarketValueBase = investments.totalBase;

  // Gains compare securities with their own cost; uninvested cash has no gain.
  const portfolioCostBase = holdings
    .filter((h) => !isCashSymbol(h.symbol))
    .reduce((s, h) => s + convertCurrency(h.cost_basis, h.cost_currency, baseCurrency, fx), 0);

  const portfolioGainBase = investments.securitiesBase - portfolioCostBase;

  const dayChangeMissing = holdings.some(h => h.shares > 0 && !isCashSymbol(h.symbol) && !Number.isFinite(stockQuotes[h.symbol.toUpperCase()]?.change));
  const portfolioDayChangeBase = holdings.reduce((sum, h) => {
    const sym = h.symbol.toUpperCase();
    if (sym === "CASH" || sym === "CASHCAD") return sum;
    const quote = stockQuotes[sym];
    const rawCur = quote?.currency ?? "USD";
    const quoteCurrency: CurrencyCode =
      rawCur === "CAD" || rawCur === "USD" || rawCur === "EGP" ? rawCur : "USD";
    const dayChange = h.shares * (quote?.change ?? 0);
    return sum + convertCurrency(dayChange, quoteCurrency, baseCurrency, fx);
  }, 0);

  const topHoldings = useMemo(() => {
    const grouped: Record<string, { sym: string; value: number; quote: (typeof stockQuotes)[string] | undefined }> = {};
    for (const h of holdings) {
      const sym = h.symbol.toUpperCase();
      const quote = stockQuotes[sym];
      const rawCur = sym === "CASH" ? "USD" : sym === "CASHCAD" ? "CAD" : (quote?.currency ?? "USD");
      const quoteCurrency: CurrencyCode =
        rawCur === "CAD" || rawCur === "USD" || rawCur === "EGP" ? rawCur : "USD";
      const price = sym === "CASH" || sym === "CASHCAD" ? 1 : (quote?.price ?? 0);
      const valueBase = h.shares * convertCurrency(price, quoteCurrency, baseCurrency, fx);
      if (grouped[sym]) {
        grouped[sym].value += valueBase;
      } else {
        grouped[sym] = { sym, value: valueBase, quote };
      }
    }
    return Object.values(grouped)
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);
  }, [holdings, stockQuotes, baseCurrency, fx]);


  const today = nowEST();
  const balanceDate = todayEST();
  const [inboxCount, setInboxCount] = useState(0);
  useEffect(() => {
    getCaptureDrafts().then((d) => setInboxCount(d.length)).catch(() => setInboxCount(0));
  }, []);
  const { from } = getMonthRange(today);
  const monthlyTransactions = useMemo(
    () => transactions.filter(isIncludedInMonthlyTotals),
    [transactions]
  );

  const previousMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const { from: previousFrom, to: previousTo } = getMonthRange(previousMonth);
  const { monthTxs, previousMonthTxs } = useMemo(() => {
    const current: typeof monthlyTransactions = [];
    const prior: typeof monthlyTransactions = [];
    for (const t of monthlyTransactions) {
      if (t.date >= from && t.date <= balanceDate) current.push(t);
      else if (t.date >= previousFrom && t.date <= previousTo) prior.push(t);
    }
    return { monthTxs: current, previousMonthTxs: prior };
  }, [monthlyTransactions, from, balanceDate, previousFrom, previousTo]);

  // Recurring transactions (deduplicated) — exclude anything managed by the subscriptions feature
  const recurringItems = useMemo(() => {
    const recurring = transactions.filter(t =>
      t.is_recurring
      && (t.type === "expense" || t.type === "income")
      && !(t.notes && t.notes.includes("Subscription payment"))
    );
    const groups = new Map<string, typeof recurring>();
    for (const tx of recurring) {
      const key = `${tx.type}|${tx.category || ""}|${tx.merchant || ""}|${tx.account_id || ""}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(tx);
    }

    const todayStr = todayEST();
    const getPeriodStart = (freq: string | null): string => {
      const d = new Date(todayStr + "T00:00:00");
      if (freq === "weekly") {
        d.setDate(d.getDate() - d.getDay());
      } else if (freq === "bi-weekly") {
        d.setDate(d.getDate() - 13);
      } else if (freq === "yearly") {
        d.setMonth(0, 1);
      } else {
        // monthly default
        d.setDate(1);
      }
      return format(d, "yyyy-MM-dd");
    };

    return Array.from(groups.values()).map(txs => {
      txs.sort((a, b) => b.date.localeCompare(a.date));
      const latest = txs[0];
      const periodStart = getPeriodStart(latest.recurrence);
      const loggedThisPeriod = txs.some(t => t.date >= periodStart && t.date <= todayStr);
      return { ...latest, loggedThisPeriod, occurrences: txs.length };
    }).sort((a, b) => a.type.localeCompare(b.type) || b.amount - a.amount);
  }, [transactions]);

  const [pendingItem, setPendingItem] = useState<(typeof recurringItems)[number] | null>(null);
  const [loggedOn, setLoggedOn] = useState("");
  const [logError, setLogError] = useState("");

  async function logRecurring(event: React.FormEvent) {
    event.preventDefault();
    if (!pendingItem || saving) return;
    if (!loggedOn || loggedOn > todayEST()) {
      setLogError("Choose today or an earlier date.");
      return;
    }
    const item = pendingItem;
    const recurring = {
      personal_share_percent: item.personal_share_percent ?? 100,
      shared_with: item.shared_with ?? null,
      exclude_from_monthly: item.exclude_from_monthly,
      is_recurring: true,
      recurrence: item.recurrence,
    };
    setSaving(true);
    setLogError("");
    try {
      if (item.linked_charge_id) {
        const charge = creditCardCharges.find(c => c.id === item.linked_charge_id);
        const card = creditCards.find(c => c.id === charge?.card_id);
        if (!charge || !card) {
          setLogError("Couldn’t find the original card charge. Check the card before logging this payment.");
          return;
        }
        await createLinkedCreditCardCharge(
          { card_id: card.id, date: loggedOn, amount: charge.amount, merchant: charge.merchant, category: charge.category, notes: charge.notes },
          { currency: card.currency, cardName: card.name, ...recurring }
        );
      } else {
        await createTransaction({
          type: item.type as "income" | "expense",
          date: loggedOn,
          amount: item.amount,
          currency: item.currency,
          category: item.category,
          account_id: item.account_id,
          merchant: item.merchant,
          notes: null,
          from_account_id: null,
          to_account_id: null,
          ...recurring,
        });
      }
      await refresh();
      setPendingItem(null);
      toast.success(`Transaction logged for ${format(parseISO(loggedOn), "MMM d, yyyy")}`);
    } catch {
      setLogError("Couldn’t log the transaction. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const spendingAnomalies = useMemo(
    () => detectSpendingAnomalies(
      monthlyTransactions,
      (amount, currency) => convertCurrency(amount, currency as CurrencyCode, baseCurrency, fx),
      balanceDate
    ),
    [monthlyTransactions, baseCurrency, fx, balanceDate]
  );

  // Project checking balances separately from investments.
  const cashForecastInput = useMemo(() => {
    if (!settings || transactions.length === 0) return null;
    const cashTotal = accounts
      .filter((a) => a.type === "checking" && !a.archived)
      .reduce((sum, a) => sum + convertCurrency(balances[a.id] || 0, a.currency, baseCurrency, fx), 0);
    return { transactions: monthlyTransactions, subscriptions, settings, cashTotal };
  }, [transactions.length, monthlyTransactions, subscriptions, settings, accounts, balances, baseCurrency, fx]);

  const cashForecast = useMemo<CashFlowForecast | null>(() => {
    if (!cashForecastInput) return null;
    return forecastCashFlow(
      cashForecastInput.transactions,
      cashForecastInput.subscriptions,
      cashForecastInput.settings,
      cashForecastInput.cashTotal,
      90,
      fx,
      baseCurrency
    );
  }, [cashForecastInput, fx, baseCurrency]);

  if (loading || !fxReady) {
    return (
      <div role="status" aria-label="Loading overview">
        <Skeleton className="mb-3 h-10 w-48" />
        <Skeleton className="mb-6 h-5 w-40" />
        <div className="grid gap-3 sm:gap-4 lg:grid-cols-[minmax(0,1.38fr)_minmax(345px,1fr)]">
          <Skeleton className="h-[568px] rounded-card" />
          <div className="grid grid-cols-2 grid-rows-[120px_1fr] gap-3 sm:gap-4">
            <Skeleton className="rounded-card" />
            <Skeleton className="rounded-card" />
            <Skeleton className="col-span-2 min-h-64 rounded-card" />
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <p className="text-negative">{error}</p>
      </div>
    );
  }

  // Compute summary values
  const cashTotalBase = accounts
    .filter((a) => a.type === "checking")
    .reduce((sum, a) => sum + convertCurrency(balances[a.id] || 0, a.currency, baseCurrency, fx), 0);

  // Credit card debt is a liability — subtract it from net worth.
  const ccDebtBase = creditCards.reduce(
    (sum, c) => sum + convertCurrency(computeCreditCardBalance(c.id, creditCardCharges, creditCardPayments), c.currency, baseCurrency, fx),
    0
  );

  const netWorthBase = computeNetWorthBase({
    cashBase: cashTotalBase,
    holdingsBase: portfolioMarketValueBase,
    creditCardDebtBase: ccDebtBase,
  });

  const esp = espAccount(accounts);
  const sale = esp && brokerageSale(esp, holdings, balances[esp.id] ?? 0, stockQuotes, fx);
  const fxMissing = !plausibleFx(fx) && (accounts.some(a => a.currency !== baseCurrency) || holdings.length > 0 || creditCards.some(c => c.currency !== baseCurrency) || transactions.some(t => t.currency !== baseCurrency));
  const portfolioUnavailable = portfolioPricesMissing || fxMissing;
  const afterTax = sale && !pricesPending && !fxMissing
    ? afterTaxNetWorth(sale, portfolioPricesMissing ? null : netWorthBase, baseCurrency, fx)
    : null;

  // This month
  const monthIncomeBase = monthTxs
    .filter((t) => t.type === "income")
    .reduce((s, t) => s + convertCurrency(monthlyAmount(t), t.currency, baseCurrency, fx), 0);
  const monthExpensesBase = monthTxs
    .filter((t) => t.type === "expense")
    .reduce((s, t) => s + convertCurrency(monthlyAmount(t), t.currency, baseCurrency, fx), 0);
  const monthSavingsRate = savingsRate(monthIncomeBase, monthExpensesBase);
  const previousMonthIncomeBase = previousMonthTxs
    .filter((t) => t.type === "income")
    .reduce((s, t) => s + convertCurrency(monthlyAmount(t), t.currency, baseCurrency, fx), 0);
  const previousMonthExpensesBase = previousMonthTxs
    .filter((t) => t.type === "expense")
    .reduce((s, t) => s + convertCurrency(monthlyAmount(t), t.currency, baseCurrency, fx), 0);
  const previousMonthSavingsRate = savingsRate(previousMonthIncomeBase, previousMonthExpensesBase);
  const savingsRateDelta =
    monthSavingsRate !== null && previousMonthSavingsRate !== null
      ? monthSavingsRate - previousMonthSavingsRate
      : null;

  const todayLabel = today.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const rentReminderDays = Math.min(30, Math.max(0, settings?.rent_reminder_days ?? 7));
  const billReminderDays = Math.min(30, Math.max(0, settings?.bill_reminder_days ?? 3));
  const dueSoonSubscriptions = subscriptions
    .filter((sub) => sub.is_active)
    .map((sub) => {
      const dueDate = new Date(sub.next_billing + "T00:00:00");
      const dueDays = Math.ceil((dueDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      return { sub, dueDate, dueDays };
    })
    .filter(({ dueDays }) => dueDays >= 0 && dueDays <= billReminderDays)
    .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
  const dueSoonBillsCount = dueSoonSubscriptions.length;

  // Rent reminder
  const rentDay = settings?.rent_day ?? 28;
  const rentAmount = settings?.rent_amount ?? 2100;
  const nextRentDate = nextRentDue(today, rentDay);
  const daysUntilRent = Math.max(
    0,
    Math.ceil((nextRentDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
  );
  const rentPaidThisMonth = monthTxs.some(
    (t) => t.type === "expense" && t.category?.toLowerCase() === "rent"
  );
  const isRentDueSoon = daysUntilRent <= rentReminderDays && (!rentPaidThisMonth || nextRentDate.getMonth() !== today.getMonth());
  const budgetAmount = settings?.monthly_essentials_budget ?? 0;
  // Separate rent from budget tracking so the bar reflects day-to-day spending
  const monthRentBase = monthTxs
    .filter((t) => t.type === "expense" && t.category?.toLowerCase() === "rent")
    .reduce((s, t) => s + convertCurrency(monthlyAmount(t), t.currency, baseCurrency, fx), 0);
  const { spentExRent: monthExpensesExRent, budgetExRent, isOverBudget } = computeBudgetStatus({
    budget: budgetAmount,
    rent: rentAmount,
    expenses: monthExpensesBase,
    rentExpenses: monthRentBase,
  });

  const hasBillsDueSoon = isRentDueSoon || dueSoonBillsCount > 0;
  const greetingMode = isOverBudget ? "over_budget" : hasBillsDueSoon ? "bills_due" : "stable";

  const statusTone = greetingMode === "over_budget" ? "negative" : greetingMode === "bills_due" ? "caution" : "positive";

  const formatRelativeDay = (days: number) => {
    if (days <= 0) return "today";
    if (days === 1) return "in 1 day";
    return `in ${days} days`;
  };

  const fallbackToneLine = () => {
    if (isOverBudget) {
      return `You're ${m(monthExpensesExRent - budgetExRent)} over your day-to-day budget this month, excluding rent.`;
    }
    if (monthSavingsRate === null) {
      return "Add income this month so we can track your savings momentum.";
    }
    if (savingsRateDelta === null) {
      return `You're saving ${monthSavingsRate.toFixed(0)}% this month.`;
    }
    if (Math.abs(savingsRateDelta) < 0.5) return `Your savings rate is steady at ${monthSavingsRate.toFixed(0)}%.`;
    const direction = savingsRateDelta >= 0 ? "up" : "down";
    const absDelta = Math.abs(savingsRateDelta).toFixed(0);
    return `You're saving ${monthSavingsRate.toFixed(0)}% this month, ${direction} ${absDelta} percentage point${absDelta === "1" ? "" : "s"} from last month.`;
  };

  const getNextPaycheckDate = () => {
    const freq = settings?.paycheck_frequency ?? "bi-weekly";
    const paycheckTxs = transactions
      .filter((tx) => tx.type === "income" && (tx.category || "") === "Paycheck")
      .sort((a, b) => b.date.localeCompare(a.date));
    if (paycheckTxs.length === 0) return null;

    const next = new Date(paycheckTxs[0].date + "T00:00:00");
    const addStep = () => {
      if (freq === "weekly") next.setDate(next.getDate() + 7);
      else if (freq === "bi-weekly") next.setDate(next.getDate() + 14);
      else next.setMonth(next.getMonth() + 1);
    };

    while (next < today) addStep();
    return next;
  };

  const nextPaycheckDate = getNextPaycheckDate();
  const daysUntilPaycheck = nextPaycheckDate
    ? Math.ceil((nextPaycheckDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
    : null;

  const timelineChips: string[] = [];
  for (const { sub, dueDays } of dueSoonSubscriptions.slice(0, 3)) {
    timelineChips.push(`${sub.name} ${formatRelativeDay(dueDays)}`);
  }
  if (daysUntilPaycheck !== null && daysUntilPaycheck >= 0 && daysUntilPaycheck <= 3) {
    timelineChips.push(`Paycheck ${formatRelativeDay(daysUntilPaycheck)}`);
  }

  if (accounts.length === 0) {
    return (
      <>
        <PageHeader title="Overview" description="Add your first account to see where your money is" />
        <EmptyState
          icon={<Wallet className="h-6 w-6" />}
          title="Welcome to Money"
          description="Add your first account to start tracking balances, spending, and the things you’re saving for"
          action={
            <Link href={`${appBase}/accounts` as any} className={buttonStyles({ variant: "accent" })}>Set up an account</Link>
          }
        />
      </>
    );
  }

  const [income, spending, rate] = period === "current"
    ? [monthIncomeBase, monthExpensesBase, monthSavingsRate] as const
    : [previousMonthIncomeBase, previousMonthExpensesBase, previousMonthSavingsRate] as const;
  const flows = [
    { label: "Income", route: "income", amount: income, color: "bg-text-primary" },
    { label: "Spending", route: "expenses", amount: spending, color: "bg-text-secondary" },
    { label: "Saved", route: "reports", amount: income - spending, color: income >= spending ? "bg-positive" : "bg-negative" },
  ];
  const scale = Math.max(0.01, ...flows.map(({ amount }) => Math.abs(amount)));

  const expenses = (period === "current" ? monthTxs : previousMonthTxs)
    .filter((tx) => tx.type === "expense" && monthlyAmount(tx) > 0)
    .map((tx) => ({
      id: tx.id, date: tx.date, merchant: tx.merchant, category: tx.category || "Other",
      amount: convertCurrency(monthlyAmount(tx), tx.currency, baseCurrency, fx),
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
  const categories = new Map<string, number>();
  for (const { category, amount } of expenses) {
    categories.set(category, (categories.get(category) ?? 0) + amount);
  }
  const selectedMonth = (period === "current" ? from : previousFrom).slice(0, 7);
  const topCategories = [...categories].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const monthName = (period === "current" ? today : previousMonth).toLocaleDateString("en-US", { month: "long" });

  const statusLabel = greetingMode === "stable" ? "On track" : greetingMode === "bills_due" ? "Payment due" : "Over budget";
  const activeAccounts = accounts.filter((acct) => !acct.archived);
  const accountGroups = [
    { label: "Cash", items: activeAccounts.filter((a) => a.type !== "investing") },
    { label: "Investing", items: activeAccounts.filter((a) => a.type === "investing") },
  ].filter((group) => group.items.length > 0);

  return (
    <>
      <PageHeader
        title="Overview"
        description={todayLabel}
        action={<div className="overview-tools">{demoMode && <TakeTourButton />}{home.editor}</div>}
      />

      {fxMissing && (
        <Notice tone="caution" icon={<AlertTriangle />} className="mb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>Exchange rates are unavailable. Totals that combine currencies may be inaccurate.</span>
            <Button size="sm" variant="secondary" onClick={refreshFx} disabled={refreshingFx}>
              {refreshingFx ? "Checking…" : "Retry rates"}
            </Button>
          </div>
        </Notice>
      )}

      <div className="overview-grid grid gap-3 sm:gap-4 lg:grid-cols-[minmax(0,1.38fr)_minmax(345px,1fr)]">
        <div data-tour="summary-stats" className="h-full min-w-0">
          <NetWorthHero
            saleSummary={esp?.balance_details?.ontario_sale_2026 && sale && sale.securities.length ? {
              afterTax,
              setup: sale.changed,
              settingsHref: `${appBase}/settings#settings-esp`,
              stocksHref: `${appBase}/stocks#esp-sale`,
            } : undefined}
            netWorth={netWorthBase}
            baseCurrency={baseCurrency}
            approximate={portfolioPricesMissing || fxMissing}
            pending={pricesPending}
            historyPending={historyPending}
            missingNote={!pricesPending && portfolioPricesMissing ? `Excludes ${investments.missingSymbols.join(", ")} until a price is available.` : undefined}
            snapshots={netWorthSnapshots}
            ledger={netWorthLedger}
            fx={fx}
            today={balanceDate}
            reportsHref={`${appBase}/reports`}
          />
        </div>

        <div className="overview-summary grid h-full min-w-0 grid-cols-2 grid-rows-[auto_1fr] gap-3 sm:gap-4">
          <OverviewTile
            href={`${appBase}/accounts`}
            label="Cash"
            icon={<Wallet className="h-[18px] w-[18px]" />}
            value={<Money value={cashTotalBase} currency={baseCurrency} />}
            detail="Cash accounts"
          />
          <OverviewTile
            href={`${appBase}/stocks`}
            label="Investments"
            icon={<TrendingUp className="h-[18px] w-[18px]" />}
            value={pricesPending ? <Skeleton className="h-7 w-32" /> : portfolioUnavailable ? "Awaiting prices" : <Money value={portfolioMarketValueBase} currency={baseCurrency} />}
            detail="Holdings + cash"
          />
          <Surface padding="none" className="overview-cashflow col-span-2 flex flex-col justify-between overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
              <h2 className="font-display text-body font-semibold">Cash flow</h2>
              <SegmentedControl<"current" | "previous">
                label="Cash flow period"
                size="sm"
                value={period}
                onChange={setPeriod}
                options={[{ value: "current", label: "This month" }, { value: "previous", label: "Last month" }]}
              />
            </div>
            {flows.map(({ label, route, amount, color }) => (
              <Link prefetch={route === "expenses" ? null : false} key={route} href={route === "expenses" ? spendingHref(appBase, selectedMonth) : `${appBase}/${route}` as never}
                className="overview-flow flex flex-1 flex-col justify-center gap-2 px-4 py-3 hover:bg-bg-elevated">
                <span className="flex flex-wrap items-center justify-between gap-1 text-subhead">
                  <span className="flex items-center gap-2 text-text-secondary">
                    {label}
                    {route === "reports" && showBalances && rate !== null &&
                      <Badge tone={rate >= 0 ? "neutral" : "negative"}>{rate.toFixed(0)}%</Badge>}
                  </span>
                  <Money className="font-semibold" value={amount} currency={baseCurrency} />
                </span>
                {showBalances && (
                  <span aria-hidden className="flow-track h-2 overflow-hidden rounded-full bg-bg-elevated">
                    <span className={cn("block h-full rounded-full motion-safe:transition-[width] motion-safe:duration-500", color)}
                      style={{ width: `${100 * Math.abs(amount) / scale}%` }} />
                  </span>
                )}
              </Link>
            ))}
            {showBalances && !fxMissing && (
              <SpendingReview entries={monthlyTransactions} today={balanceDate} period={period} currency={baseCurrency} fx={fx} base={appBase} />
            )}
          </Surface>
        </div>
      </div>

      {/* The day and a one-line read on it. The AI note keeps the personal tone. */}
      <section data-tour="greeting" className="overview-note money-surface mt-4 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={statusTone} dot>{statusLabel}</Badge>
        </div>
        <p className="text-body text-text-secondary">
          {!showBalances ? "Balances hidden" : (aiGreeting ?? fallbackToneLine())}
        </p>

        <nav aria-label="Needs attention" className="flex flex-wrap gap-2 empty:hidden">
          {inboxCount > 0 && (
            <Link href={`${appBase}/inbox` as any} className="inline-flex h-9 items-center gap-2 rounded-full bg-accent-fill px-3.5 text-footnote font-semibold text-white transition-transform duration-press active:scale-[0.97]">
              <Inbox className="h-4 w-4" aria-hidden /> {inboxCount} to review in Inbox
            </Link>
          )}
          {!pricesPending && portfolioPricesMissing && (
            <Link prefetch={false} href={`${appBase}/stocks` as any} className="inline-flex h-9 items-center gap-2 rounded-full bg-caution/[0.12] px-3.5 text-footnote font-semibold text-caution transition-transform duration-press active:scale-[0.97]">
              <AlertTriangle className="h-4 w-4" aria-hidden /> Missing price: {investments.missingSymbols.join(", ")}
            </Link>
          )}
          {timelineChips.map((chip, index) => (
            <span key={`${chip}-${index}`} className="inline-flex h-9 items-center gap-2 rounded-full bg-bg-secondary px-3.5 text-footnote font-medium text-text-secondary shadow-e1">
              <CalendarClock className="h-4 w-4 text-text-tertiary" aria-hidden /> {chip}
            </span>
          ))}
        </nav>
      </section>

      {!fxMissing && (
        <SpendingAlerts key={balanceDate.slice(0, 7)} alerts={spendingAnomalies} currency={baseCurrency}
          month={balanceDate.slice(0, 7)} visible={showBalances} base={appBase} />
      )}

      {/* Rent reminder */}
      {isRentDueSoon && (
        <Notice tone="caution" icon={<CalendarClock />} className="mt-6">
          <p className="font-semibold">Rent due {formatRelativeDay(daysUntilRent)}</p>
          <p className="text-footnote text-text-secondary">
            {m(rentAmount)} due on {nextRentDate.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
          </p>
        </Notice>
      )}

      {home.render({
        activity: () => (
          expenses.length > 0 && (
            <div key={period} className="overview-activity mt-4 grid gap-3 sm:gap-4 lg:grid-cols-[minmax(0,1.38fr)_minmax(345px,1fr)]">
              <Surface className="flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-headline">Latest expenses</h2>
                  <Link className="py-2 text-footnote font-semibold text-accent" href={spendingHref(appBase, selectedMonth)}>View all →</Link>
                </div>
                <ul className="flex flex-1 flex-col divide-y divide-border-subtle">
                  {expenses.slice(0, 4).map((item) => (
                    <li key={item.id} className="flex flex-1 items-center gap-3 py-2">
                      <CompanyMark name={item.merchant} size={36}><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-bg-elevated text-subhead font-semibold" aria-hidden>
                        {Array.from(item.merchant || item.category)[0]?.toUpperCase()}
                      </span></CompanyMark>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-subhead font-medium">{item.merchant || item.category}</p>
                        <p className="truncate text-footnote text-text-secondary">
                          {new Date(item.date + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                          {item.merchant ? ` · ${item.category}` : ""}
                        </p>
                      </div>
                      <Money value={item.amount} currency={baseCurrency} animate={false} className="text-subhead font-semibold" />
                    </li>
                  ))}
                </ul>
                <Link href={`${appBase}/expenses?add=expense` as never} className="quick-expense">
                  <Plus size={16} aria-hidden /> Add expense
                </Link>
              </Surface>
              <PhoneCollapse title={`Top categories in ${monthName}`} summary={topCategories[0]?.[0]}>
              <Surface className="flex flex-col max-sm:mt-2">
                <h2 className="mb-3 py-1 font-display text-headline max-sm:hidden">Top categories in {monthName}</h2>
                <ul className="grid flex-1 grid-cols-2 gap-2">
                  {topCategories.map(([category, amount]) => (
                    <li key={category} className="min-w-0">
                      <Link href={spendingHref(appBase, selectedMonth, category)} className="category-tile h-full" style={{ "--category-color": getCategoryColorHex(category) } as React.CSSProperties}>
                      <p className="flex items-center justify-between gap-1 text-footnote text-text-secondary">{category}<ChevronRight size={14} className="shrink-0" aria-hidden /></p>
                      <Money value={amount} currency={baseCurrency} animate={false} className="font-display font-semibold tracking-tight" />
                      {showBalances && spending > 0 && (
                        <div className="mt-2 flex items-center gap-2 text-caption tabular-nums text-text-secondary">
                          <span className="flow-track h-1.5 flex-1 overflow-hidden rounded-full bg-black/10">
                            <span className="block h-full rounded-full bg-[var(--category-color)]" style={{ width: `${100 * amount / spending}%` }} />
                          </span>
                          {Math.round(100 * amount / spending)}%
                        </div>
                      )}
                      </Link>
                    </li>
                  ))}
                </ul>
              </Surface>
              </PhoneCollapse>
            </div>
          )
        ),
        insights: () => (
          showBalances && (aiInsights || aiInsightsLoading || insightsFailed) && (
            <PhoneCollapse title="Insights" summary={aiInsightsLoading && !aiInsights ? "Analyzing" : insightsFailed && !aiInsights ? "Unavailable" : undefined} tour="ai-insights">
            <Surface data-tour="ai-insights" className="mt-4 max-sm:mt-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-bg-elevated text-text-secondary"><Sparkles className="h-[18px] w-[18px]" /></span>
                  <div>
                    <h2 className="font-display text-headline text-text-primary">Insights</h2>
                    {insightsTime && (
                      <p className="text-caption text-text-secondary">
                        Updated <time dateTime={new Date(insightsTime).toISOString()}>
                          {new Date(insightsTime).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                        </time>
                      </p>
                    )}
                  </div>
                </div>
                <Button variant="secondary" size="sm" onClick={fetchAiInsights} disabled={aiInsightsLoading}>
                  {aiInsightsLoading ? "Analyzing…" : insightsFailed ? "Retry" : "Refresh"}
                </Button>
              </div>
              {insightsFailed && (
                <p role="status" className="mt-3 text-footnote text-text-secondary">
                  {aiInsights ? "Couldn’t refresh. Showing your previous insights." : "Couldn’t load insights. Please try again."}
                </p>
              )}
              {aiInsights ? (
                <p className="mt-3 max-w-[78ch] whitespace-pre-line [overflow-wrap:anywhere] text-body leading-relaxed text-text-secondary">
                  {aiInsights.split(/(\$?\d[\d,]*\.?\d*%?|\bCA\$[\d,]+\.?\d*|\b\d+%)/g).map((part, i) =>
                    /^\$?\d[\d,]*\.?\d*%?$|^CA\$[\d,]+\.?\d*$|^\d+%$/.test(part)
                      ? <span key={i} className="font-semibold text-text-primary">{part}</span>
                      : part
                  )}
                </p>
              ) : aiInsightsLoading && (
                <div className="mt-4 space-y-2.5" aria-label="Loading insights">
                  <Skeleton className="h-3.5 w-[90%] rounded-full" />
                  <Skeleton className="h-3.5 w-[75%] rounded-full" />
                  <Skeleton className="h-3.5 w-[60%] rounded-full" />
                </div>
              )}
            </Surface>
            </PhoneCollapse>
          )
        ),
        accounts: () => (
          <PhoneCollapse title="Accounts" summary={`${activeAccounts.length} open`}>
          <section className="mt-10">
            <SectionHeader
              title="Accounts"
              action={<Link href={`${appBase}/accounts` as any} className="text-subhead font-medium text-accent hover:underline">Manage</Link>}
            />
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {accountGroups.map((group) => (
                <div key={group.label} className="min-w-0">
                  <p className="mb-2 px-1 text-footnote font-semibold text-text-tertiary">{group.label}</p>
                  <List>
                    {group.items.map((acct) => {
                      const balance = balances[acct.id] ?? 0;
                      const isInvesting = acct.type === "investing";
                      const investmentCash = isInvesting ? Object.entries(getInvestmentCash(acct, balance, holdings)) : [];
                      const investingText = investmentCash.map(([code, amount]) => formatMoney(amount, code as CurrencyCode)).join(" + ");
                      const contributions = isInvesting ? acct.balance_details?.contributions : undefined;
                      const sub = isInvesting
                        ? showBalances && contributions
                          ? `Uninvested cash · Contributions ${formatMoney(contributions.amount, contributions.currency)} as of ${shortDate(contributions.date)}`
                          : "Uninvested cash"
                        : showBalances && !fxMissing && acct.currency !== baseCurrency
                          ? `≈ ${formatMoney(convertCurrency(balance, acct.currency, baseCurrency, fx), baseCurrency)}`
                          : "Bank account";
                      return (
                        <ListRow
                          key={acct.id}
                          href={`${appBase}/accounts`}
                          leading={
                            <CompanyMark name={acct.name} kind="account" size={36}><span className={"flex h-9 w-9 items-center justify-center rounded-[10px] bg-bg-elevated text-text-secondary"}>
                              {isInvesting ? <TrendingUp className="h-[18px] w-[18px]" /> : <Landmark className="h-[18px] w-[18px]" />}
                            </span></CompanyMark>
                          }
                          title={acct.name}
                          subtitle={sub}
                          trailing={
                            isInvesting
                              ? showBalances ? investingText || "Not tracked" : HIDDEN_BALANCE
                              : <Money value={balance} currency={acct.currency} animate={false} />
                          }
                        />
                      );
                    })}
                  </List>
                </div>
              ))}
            </div>
          </section>
          </PhoneCollapse>
        ),
        budget: () => (
          (() => {
            if (budgetAmount <= 0) return null;
            const budgetPct = budgetExRent > 0 ? (monthExpensesExRent / budgetExRent) * 100 : 0;
            const isNearBudget = budgetPct >= 80 && !isOverBudget;
            const catMap: Record<string, number> = {};
            for (const tx of monthTxs.filter((t) => t.type === "expense" && t.category?.toLowerCase() !== "rent")) {
              const cat = tx.category || "Other";
              catMap[cat] = (catMap[cat] || 0) + convertCurrency(monthlyAmount(tx), tx.currency, baseCurrency, fx);
            }
            const catBreakdown = Object.entries(catMap)
              .sort(([, a], [, b]) => b - a)
              .map(([name, amount]) => ({ name, amount }));
            const barTone = isOverBudget ? "bg-negative" : isNearBudget ? "bg-caution" : "bg-text-primary";
            return (
              <PhoneCollapse title="Monthly budget" summary={<span className={isOverBudget ? "text-negative" : undefined}>{isOverBudget ? `${m(monthExpensesExRent - budgetExRent)} over` : `${m(Math.max(0, budgetExRent - monthExpensesExRent))} left`}</span>}>
              <section className="mt-10">
                <SectionHeader title="Monthly budget" description="Excluding rent" />
                <Surface>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-display text-title-2 text-text-primary">
                      <Money value={monthExpensesExRent} currency={baseCurrency} />
                      <span className="text-subhead font-normal text-text-tertiary"> of {m(budgetExRent)}</span>
                    </p>
                    {isOverBudget ? (
                      <Badge tone="negative">Over by {m(monthExpensesExRent - budgetExRent)}</Badge>
                    ) : isNearBudget ? (
                      <Badge tone="caution">{m(budgetExRent - monthExpensesExRent)} left</Badge>
                    ) : (
                      <Badge tone="positive">{m(Math.max(0, budgetExRent - monthExpensesExRent))} left</Badge>
                    )}
                  </div>
                  <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-bg-elevated" role="progressbar" aria-label="Budget used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(budgetPct, 100))}>
                    <div className={cn("h-full rounded-full transition-[width] duration-700 ease-out", barTone)} style={{ width: `${Math.min(budgetPct, 100)}%` }} />
                  </div>
                  {catBreakdown.length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-2">
                      {catBreakdown.map(({ name, amount }, i) => (
                        <span key={name} className="inline-flex items-center gap-1.5 rounded-full bg-bg-elevated px-2.5 py-1 text-footnote">
                          <span className="h-2 w-2 rounded-full" style={{ background: chartColor(i) }} />
                          <span className="text-text-secondary">{name}</span>
                          <span className="font-semibold tabular-nums text-text-primary">{m(amount)}</span>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="mt-4 flex items-center gap-2 border-t border-border-subtle pt-3 text-footnote">
                    <span className="text-text-secondary">Rent</span>
                    <span className="font-semibold tabular-nums text-text-primary">{m(rentAmount)}</span>
                    {rentPaidThisMonth ? (
                      <Badge tone="positive" className="ml-auto">Paid</Badge>
                    ) : (
                      <span className="ml-auto text-text-tertiary">Due {nextRentDate.toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                    )}
                  </div>
                </Surface>
              </section>
              </PhoneCollapse>
            );
          })()
        ),
        goals: () => (
          goals.length > 0 && (
            <PhoneCollapse title="Goals" summary={`${goals.length} active`}>
              <section className="mt-10">
                <SectionHeader
                  title="Goals"
                  action={<Link href={`${appBase}/goals` as any} className="text-subhead font-medium text-accent hover:underline">See all</Link>}
                />
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {goals.map((goal) => {
                    const currentAmt = getGoalCurrentInBase(goal.id);
                    const target = goal.target_amount;
                    const pct = target ? Math.min(100, (currentAmt / target) * 100) : 0;
                    const done = !!target && currentAmt >= target;
                    return (
                      <Surface key={goal.id} padding="sm" className="sm:p-5">
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-body font-semibold text-text-primary">{goal.name}</p>
                          {target ? <span className={cn("text-footnote font-semibold tabular-nums", done ? "text-positive" : "text-text-secondary")}>{showBalances ? `${pct.toFixed(0)}%` : ""}</span> : null}
                        </div>
                        <p className="mt-1 text-footnote tabular-nums text-text-tertiary">
                          {m(currentAmt)}{target ? ` of ${m(target)}` : " saved, no cap"}
                        </p>
                        {target ? (
                          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-bg-elevated">
                            <div className={cn("h-full rounded-full transition-[width] duration-700 ease-out", done ? "bg-positive" : "bg-accent")} style={{ width: `${pct}%` }} />
                          </div>
                        ) : null}
                      </Surface>
                    );
                  })}
                </div>
              </section>
            </PhoneCollapse>
          )
        ),
        portfolio: () => (
          holdings.length > 0 && (
            <PhoneCollapse title="Portfolio" summary={pricesPending ? <Skeleton className="h-4 w-24" /> : portfolioUnavailable ? "Awaiting prices" : m(portfolioMarketValueBase)}>
              <section className="mt-10">
                <SectionHeader
                  title="Portfolio"
                  action={<Link prefetch={false} href={`${appBase}/stocks` as any} className="text-subhead font-medium text-accent hover:underline">See all</Link>}
                />
                <div className="grid gap-4 lg:grid-cols-3">
                  <StatTile
                    label="Value"
                    value={pricesPending ? <Skeleton className="h-7 w-32" /> : portfolioUnavailable ? "Unavailable" : <Money value={portfolioMarketValueBase} currency={baseCurrency} />}
                  />
                  <StatTile
                    label="Unrealized gain or loss"
                    tone={pricesPending || portfolioUnavailable ? undefined : portfolioGainBase >= 0 ? "positive" : "negative"}
                    value={pricesPending ? <Skeleton className="h-7 w-32" /> : portfolioUnavailable ? "Unavailable" : <Money value={portfolioGainBase} currency={baseCurrency} signed />}
                    detail={!pricesPending && !portfolioUnavailable && showBalances && portfolioCostBase > 0 ? `${portfolioGainBase >= 0 ? "+" : ""}${((portfolioGainBase / portfolioCostBase) * 100).toFixed(1)}% on cost` : undefined}
                  />
                  <StatTile
                    label="Today"
                    tone={pricesPending || portfolioUnavailable || dayChangeMissing ? undefined : portfolioDayChangeBase >= 0 ? "positive" : "negative"}
                    value={pricesPending ? <Skeleton className="h-7 w-32" /> : portfolioUnavailable || dayChangeMissing ? "Unavailable" : <Money value={portfolioDayChangeBase} currency={baseCurrency} signed />}
                  />
                </div>
                {/* The full list lives on Investments; phones keep just the totals here. */}
                {!pricesPending && !fxMissing && topHoldings.length > 0 && (
                  <List className="mt-4 hidden sm:block">
                    {topHoldings.map((h) => (
                      <ListRow
                        key={h.sym}
                        leading={<CompanyMark name={h.sym} kind="stock" size={36}><span className="flex h-9 min-w-9 items-center justify-center rounded-[10px] bg-bg-elevated px-1.5 text-caption font-bold text-text-secondary">{h.sym.slice(0, 4)}</span></CompanyMark>}
                        title={h.sym}
                        subtitle={h.quote?.name && h.quote.name !== h.sym ? h.quote.name : undefined}
                        trailing={!["CASH", "CASHCAD"].includes(h.sym) && !(h.quote?.price && h.quote.price > 0) ? "Awaiting price" : <Money value={h.value} currency={baseCurrency} animate={false} />}
                        trailingSub={showBalances && h.quote && Number.isFinite(h.quote.changePercent) ? (
                          <span className={h.quote.changePercent >= 0 ? "text-positive" : "text-negative"}>
                            {h.quote.changePercent >= 0 ? "+" : ""}{h.quote.changePercent.toFixed(2)}%
                          </span>
                        ) : undefined}
                      />
                    ))}
                  </List>
                )}
              </section>
            </PhoneCollapse>
          )
        ),
        forecast: () => (
          cashForecast && (
            <PhoneCollapse title="90-day forecast" summary={showBalances && !fxMissing ? `${cashForecast.monthlyNet > 0 ? "+" : ""}${m(cashForecast.monthlyNet)}/mo` : undefined}>
              <ForecastPanel forecast={cashForecast} currency={baseCurrency} fxMissing={fxMissing} />
            </PhoneCollapse>
          )
        ),
        recurring: () => (
          recurringItems.length > 0 && (
            <details className="money-disclosure recurring-list">
              <summary>
                <span>Recurring transactions</span>
                <span className="text-footnote font-normal text-text-secondary">
                  {recurringItems.filter(i => i.loggedThisPeriod).length} of {recurringItems.length} logged
                </span>
              </summary>
              <List inset className="shadow-none ring-1 ring-border-subtle">
                {recurringItems.map((item) => (
                  <div key={item.id} className="ds-row recurring-row relative">
                    <span className="min-w-0 break-words text-body font-medium">
                      <CompanyMark name={item.merchant} size={20} /> {item.merchant || item.category || "Unknown"}
                    </span>
                    <span className={cn("text-right text-body font-medium", item.type === "income" && "text-positive")}>
                      <Money value={item.amount} currency={item.currency} animate={false} />
                    </span>
                    <div className="recurring-meta flex flex-wrap items-center gap-x-2 gap-y-1 text-footnote text-text-secondary">
                      <span>{item.type === "income" ? "Income" : "Expense"}{item.recurrence && ` · ${item.recurrence}`}</span>
                      {item.loggedThisPeriod && <Badge tone="positive">Logged</Badge>}
                    </div>
                    <div className="recurring-actions flex items-center justify-end gap-1">
                        <IconButton
                          size="sm"
                          label={`Log ${item.merchant || item.category || "this"}`}
                          title="Choose date and log"
                          disabled={saving}
                          onClick={() => {
                            setLogError("");
                            setLoggedOn(todayEST());
                            setPendingItem(item);
                          }}
                        >
                          <Copy />
                        </IconButton>
                        <IconButton
                          size="sm"
                          label={`Stop treating ${item.merchant || item.category || "this"} as recurring`}
                          title="Remove recurring flag"
                          disabled={saving}
                          onClick={async () => {
                            setSaving(true);
                            try {
                              await updateTransaction(item.id, { is_recurring: false, recurrence: null });
                              await refresh();
                              toast.success("Removed from recurring");
                            } catch {
                              toast.error("Couldn’t update it");
                            } finally {
                              setSaving(false);
                            }
                          }}
                        >
                          <X />
                        </IconButton>
                    </div>
                  </div>
                ))}
              </List>
            </details>
          )
        ),
        charts: () => (
          <details className="money-disclosure" data-tour="charts" onToggle={event => setChartsOpen(event.currentTarget.open)}>
            <summary>
              Charts and trends
              <span className="ml-auto text-footnote font-normal text-text-secondary">Your money over time</span>
            </summary>
            <div className="mb-4 flex justify-end">
              <Link href={`${appBase}/reports` as any} className="text-subhead font-medium text-accent hover:underline">Open reports</Link>
            </div>
            {chartsOpen && <div className="grid gap-6 lg:grid-cols-2">
              <NetWorthChart baseCurrency={baseCurrency} netWorthSnapshots={netWorthSnapshots} />
              <ExpensesByCategoryChart transactions={transactions} baseCurrency={baseCurrency} fx={fx} />
              <IncomeVsExpensesChart transactions={monthlyTransactions} baseCurrency={baseCurrency} fx={fx} />
              <GoalProgressChart
                goals={goals.map((g) => ({
                  name: g.name,
                  current: getGoalCurrentInBase(g.id),
                  target: g.target_amount,
                }))}
                baseCurrency={baseCurrency}
              />
            </div>}
          </details>
        ),
      })}

      <Modal open={!!pendingItem} onClose={() => { if (!saving) setPendingItem(null); }}
        title={pendingItem?.type === "income" ? "Log income" : "Log payment"}>
        {pendingItem && (
          <form onSubmit={logRecurring} className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-bg-elevated p-4">
              <span className="min-w-0 break-words">{pendingItem.merchant || pendingItem.category || "Recurring transaction"}</span>
              <Money value={pendingItem.amount} currency={pendingItem.currency} animate={false} className="font-semibold" />
            </div>
            <DateField label={pendingItem.type === "income" ? "Date received" : "Payment date"}
              value={loggedOn} onChange={setLoggedOn} pastOnly />
            {pendingItem.loggedThisPeriod && (
              <p className="text-footnote text-text-secondary">Already logged this period. Saving adds another entry.</p>
            )}
            {logError && <p role="alert" className="text-sm text-negative">{logError}</p>}
            <FormFooter saving={saving} disabled={!loggedOn} onCancel={() => { if (!saving) setPendingItem(null); }}
              submitLabel={pendingItem.type === "income" ? "Log income" : "Log payment"} />
          </form>
        )}
      </Modal>
    </>
  );
}

function OverviewTile({ href, label, icon, value, detail }: { href: string; label: string; icon: React.ReactNode; value: React.ReactNode; detail?: React.ReactNode }) {
  return (
    <Link
      prefetch={href.endsWith("/stocks") ? false : null}
      href={href as never}
      className="overview-tile group flex min-w-0 flex-col justify-between gap-3 rounded-card bg-bg-secondary p-3 sm:p-4 shadow-e1 transition-shadow duration-pop ease-out ds-hover-lift"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-subhead font-medium text-text-secondary">{label}</p>
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-bg-elevated text-text-secondary transition-colors group-hover:text-accent">{icon}</span>
      </div>
      <div className="min-w-0">
        <p className="truncate font-display text-title-1 font-semibold tracking-[-0.02em] text-text-primary">{value}</p>
        {detail ? <p className="mt-1 truncate text-footnote text-text-tertiary">{detail}</p> : null}
      </div>
    </Link>
  );
}
