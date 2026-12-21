"use client";

import { DetailList, PhoneRow, SORT_WORTH_IT, metaLine, shortDate } from "../components/phone-row";
import { confirmAction } from "../components/confirm-dialog";
import { CompanyMark } from "../components/company-mark";

import { PagedList } from "../components/paged-list";
import { EditActions, TransactionEditDialog, EditField } from "../components/transaction-edit-dialog";
import { AmountField, DateField } from "../components/form-fields";

import { useState, useEffect, useMemo, useCallback, type ReactNode } from "react";
import { useMoneyData } from "../hooks/use-money-data";
import { useMoneyFx } from "../hooks/use-money-fx";
import { useBalanceVisibility } from "../balance-visibility-provider";
import { GainChart } from "./gain-chart";
import { ReturnReview } from "./return-review";
import { allocation, symbolGains } from "@/lib/money/portfolio-analysis";
import { convertCurrency, plausibleFx } from "@/lib/money/fx";
import { holdingsPerformance } from "@/lib/money/investment-comparison";
import { computeInvestmentsBase, CASH_SYMBOL_CURRENCY, isCashSymbol, quoteCurrency as currencyOf } from "@/lib/money/net-worth";
import { BrokerageSummary } from "./brokerage-summary";
import {
  useIsPhone,
  PageHeader,
  Modal,
  formatMoney,
  HIDDEN_BALANCE,
  EmptyState,
  StatCard,
  todayEST,
  PageSkeleton,
  PageLoadError, Skeleton,
} from "../components/money-ui";
import { Button, IconButton, Notice, SegmentedControl, chartColor } from "../components/ds";
import {
  TrendingUp,
  TrendingDown,
  Loader2,
  Plus,
  Trash2,
  Pencil,
  BarChart3,
  RefreshCw,
  DollarSign,
  ArrowUp,
  ArrowDown,
  ChevronRight,
  Check,
  X,
} from "lucide-react";
import {
  createHolding,
  updateHolding,
  deleteHolding as deleteHoldingApi,
  createDividend,
  updateDividend,
  deleteDividend,
} from "@/lib/money/queries";
import type { CurrencyCode, Holding, Dividend } from "@/lib/money/database.types";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
} from "recharts";

/* ------------------------------------------------------------------ */
/*  Types for stock quotes                                            */
/* ------------------------------------------------------------------ */
interface Quote {
  price: number;
  previousClose: number;
  change: number;
  changePercent: number;
  name: string;
  currency: string;
  asOf?: string | null;
  source?: string;
}

const COLORS = Array.from({ length: 8 }, (_, i) => chartColor(i));
const MAX_ALLOCATION_SLICES = 7;
const OTHER_HOLDINGS_COLOR = "var(--text-secondary)";

function formatAllocationShare(value: number, total: number) {
  const percent = (value / total) * 100;
  return percent < 0.1 ? "<0.1%" : `${percent.toFixed(1)}%`;
}

const CHART_TOOLTIP_BG = "var(--bg-secondary)";
const CHART_TOOLTIP_BORDER = "1px solid var(--border-subtle)";
const CHART_TOOLTIP_TEXT = "var(--text-primary)";
const CHART_TOOLTIP_LABEL = "var(--text-secondary)";

/* ------------------------------------------------------------------ */
/*  Component                                                         */
/* ------------------------------------------------------------------ */
export function StocksContent() {
  const { accounts, balances, holdings, dividends, loading, error: loadError, refresh } = useMoneyData({ scope: "stocks" });
  const { fx, ready: fxReady } = useMoneyFx();
  const { showBalances } = useBalanceVisibility();

  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [quotesLoading, setQuotesLoading] = useState(false);
  const [quotesError, setQuotesError] = useState("");
  const [lastFetched, setLastFetched] = useState<Date | null>(null);

  // Currency toggle (display currency)
  const [currency, setCurrency] = useState<CurrencyCode>("CAD");
  const m = (v: number) => (showBalances ? formatMoney(v, currency) : HIDDEN_BALANCE);

  // Modal state
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<Holding | null>(null);
  const [symbol, setSymbol] = useState("");
  const [shares, setShares] = useState("");
  const [costBasis, setCostBasis] = useState("");
  const [costCurrency, setCostCurrency] = useState<CurrencyCode>("CAD");
  const [accountId, setAccountId] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const investingAccounts = accounts.filter((a) => a.type === "investing");

  // Inline holding edit state
  const [inlineHoldingId, setInlineHoldingId] = useState<string | null>(null);
  const [editHShares, setEditHShares] = useState("");
  const [editHCostBasis, setEditHCostBasis] = useState("");

  const startInlineHolding = (h: Holding) => {
    setInlineHoldingId(h.id);
    setEditHShares(h.shares.toString());
    setEditHCostBasis(h.cost_basis.toString());
  };

  const handleInlineHoldingSave = async (id: string) => {
    const sh = parseFloat(editHShares);
    const cb = parseFloat(editHCostBasis) || 0;
    if (isNaN(sh) || sh <= 0) return;
    setSaving(true);
    try {
      await updateHolding(id, { shares: sh, cost_basis: cb });
      await refresh();
      setInlineHoldingId(null);
    } finally { setSaving(false); }
  };

  // Holdings sorting
  const [hSortKey, setHSortKey] = useState<"symbol" | "shares" | "value" | "gain">("value");
  const [hSortDir, setHSortDir] = useState<"asc" | "desc">("desc");
  const toggleHSort = (key: typeof hSortKey) => {
    if (hSortKey === key) setHSortDir(d => d === "asc" ? "desc" : "asc");
    else { setHSortKey(key); setHSortDir("desc"); }
  };
  const HSortIcon = ({ col }: { col: typeof hSortKey }) =>
    hSortKey === col ? (hSortDir === "asc" ? <ArrowUp className="ml-1 inline h-3 w-3" /> : <ArrowDown className="ml-1 inline h-3 w-3" />) : null;

  // Dividends sorting
  const [dSortKey, setDSortKey] = useState<"date" | "symbol" | "amount">("date");
  const [dSortDir, setDSortDir] = useState<"asc" | "desc">("desc");
  const toggleDSort = (key: typeof dSortKey) => {
    if (dSortKey === key) setDSortDir(d => d === "asc" ? "desc" : "asc");
    else { setDSortKey(key); setDSortDir(key === "date" ? "desc" : "asc"); }
  };
  const DSortIcon = ({ col }: { col: typeof dSortKey }) =>
    dSortKey === col ? (dSortDir === "asc" ? <ArrowUp className="ml-1 inline h-3 w-3" /> : <ArrowDown className="ml-1 inline h-3 w-3" />) : null;

  // Inline dividend edit state
  const [inlineDivId, setInlineDivId] = useState<string | null>(null);
  const [openHoldingId, setOpenHoldingId] = useState<string | null>(null);
  const [editDivAmount, setEditDivAmount] = useState("");
  const [editDivDate, setEditDivDate] = useState("");
  const [editDivNotes, setEditDivNotes] = useState("");
  const [editDivReinvested, setEditDivReinvested] = useState(false);

  const startInlineDividend = (d: Dividend) => {
    setInlineDivId(d.id);
    setEditDivAmount(d.amount.toString());
    setEditDivDate(d.date);
    setEditDivNotes(d.notes || "");
    setEditDivReinvested(d.reinvested);
  };

  const handleInlineDividendSave = async (id: string) => {
    const amt = parseFloat(editDivAmount);
    if (isNaN(amt) || amt <= 0) return;
    setSaving(true);
    try {
      await updateDividend(id, { amount: amt, date: editDivDate, reinvested: editDivReinvested, notes: editDivNotes.trim() || null });
      await refresh();
      setInlineDivId(null);
    } finally { setSaving(false); }
  };

  // Dividend modal state
  const [showDividend, setShowDividend] = useState(false);
  const [divSymbol, setDivSymbol] = useState("");
  const [divHoldingId, setDivHoldingId] = useState("");
  const [divAmount, setDivAmount] = useState("");
  const [divDate, setDivDate] = useState(() => todayEST());
  const [divNotes, setDivNotes] = useState("");
  const [divReinvested, setDivReinvested] = useState(false);
  const [divError, setDivError] = useState("");
  const [divSaving, setDivSaving] = useState(false);

  // Fetch quotes for all unique symbols
  const uniqueSymbols = useMemo(
    () => [...new Set(holdings.map((h) => h.symbol.toUpperCase()))],
    [holdings]
  );

  const fetchQuotes = useCallback(async () => {
    if (uniqueSymbols.length === 0) {
      setQuotes({});
      return;
    }
    setQuotesLoading(true);
    setQuotesError("");
    try {
      const quotesRes = await fetch(`/api/stocks?symbols=${uniqueSymbols.join(",")}`, { signal: AbortSignal.timeout(12000) });
      const data = await quotesRes.json();
      if (data.results) {
        setQuotes(data.results);
        setLastFetched(new Date());
      } else {
        setQuotesError("Failed to fetch prices");
      }
    } catch {
      setQuotesError("Network error fetching prices");
    } finally {
      setQuotesLoading(false);
    }
  }, [uniqueSymbols]);

  useEffect(() => {
    if (uniqueSymbols.length > 0) {
      fetchQuotes();
    }
  }, [fetchQuotes, uniqueSymbols]);

  // Auto-refresh every 5 minutes
  useEffect(() => {
    if (uniqueSymbols.length === 0) return;
    const interval = setInterval(fetchQuotes, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [fetchQuotes, uniqueSymbols]);

  /* ---------- Computed data ---------- */

  const holdingsWithPrices = useMemo(() => {
    return holdings.map((h) => {
      const sym = h.symbol.toUpperCase();
      const quote = quotes[sym];
      // CASH = 1 USD, CASHCAD = 1 CAD (convert to USD equiv so fx works)
      const isCadCash = sym === "CASHCAD";
      const isUsdCash = sym === "CASH";
      const isCash = isCadCash || isUsdCash;
      const quotedCurrency = quote?.currency;
      const quoteCurrency: CurrencyCode = isUsdCash ? "USD" : isCadCash ? "CAD"
        : quotedCurrency === "CAD" || quotedCurrency === "USD" || quotedCurrency === "EGP"
          ? quotedCurrency
          : currencyOf(quotedCurrency);
      const priceQuote = isCash ? 1 : (quote?.price ?? 0);
      const price = convertCurrency(priceQuote, quoteCurrency, currency, fx);
      const marketValue = h.shares * price;
      // Cash never has gains — cost basis is in native currency
      const costInCurrency = isCash
        ? marketValue
        : convertCurrency(h.cost_basis, h.cost_currency, currency, fx);
      const gain = isCash ? 0 : marketValue - costInCurrency;
      const gainPercent = isCash ? 0 : (costInCurrency > 0 ? (gain / costInCurrency) * 100 : 0);
      const dayChange = isCash ? 0 : h.shares * convertCurrency(quote?.change ?? 0, quoteCurrency, currency, fx);
      const dayChangePercent = isCash ? 0 : (quote?.changePercent ?? 0);
      return {
        ...h,
        sym,
        quote,
        hasPrice: (quoteCurrency === currency || plausibleFx(fx)) && (isCash || !!(quote && quote.price > 0)),
        price,
        costInCurrency,
        marketValue,
        gain,
        gainPercent,
        dayChange,
        dayChangePercent,
      };
    });
  }, [holdings, quotes, currency, fx]);

  // Same rule as net worth: securities plus each broker's uninvested cash, once.
  const totalMarketValue = computeInvestmentsBase({
    accounts,
    balances,
    holdings,
    quotes,
    toBase: (amount, from) => convertCurrency(amount, from, currency, fx),
  }).totalBase;
  const { cost: totalCostBasis, gain: totalGain } = holdingsPerformance(holdingsWithPrices);
  const ratesMissing = !plausibleFx(fx) && (
    holdingsWithPrices.some(h => !h.hasPrice || (!isCashSymbol(h.sym) && h.cost_currency !== currency)) ||
    investingAccounts.some(a => a.currency !== currency || (a.balance_details?.contributions && a.balance_details.contributions.currency !== currency) ||
      (a.balance_details?.broker_value && a.balance_details.broker_value.currency !== currency))
  );
  const missingPrices = ratesMissing || holdingsWithPrices.some(h => h.shares > 0 && !h.hasPrice);
  const dayMissing = holdingsWithPrices.some(h => h.shares > 0 && !["CASH","CASHCAD"].includes(h.sym) && !Number.isFinite(h.quote?.change));
  const totalGainPercent =
    totalCostBasis > 0 ? (totalGain / totalCostBasis) * 100 : 0;
  const totalDayChange = holdingsWithPrices.reduce(
    (s, h) => s + h.dayChange, 0
  );

  // Group by account for per-account summaries
  const byAccount = useMemo(() => {
    const map: Record<string, typeof holdingsWithPrices> = {};
    for (const h of holdingsWithPrices) {
      if (!map[h.account_id]) map[h.account_id] = [];
      map[h.account_id].push(h);
    }
    return map;
  }, [holdingsWithPrices]);

  // Allocation pie: filter by account or show all
  const [allocationOpen, setAllocationOpen] = useState(false);
  const [pieAccountFilter, setPieAccountFilter] = useState<string>("");

  const mix = useMemo(() => allocation(holdingsWithPrices, accounts, holdings, balances,
    (amount, from) => convertCurrency(amount, from, currency, fx), pieAccountFilter),
    [holdingsWithPrices, accounts, holdings, balances, currency, fx, pieAccountFilter]);
  const pieData = mix ?? [];
  const allocationTotal = pieData.reduce((sum, holding) => sum + holding.value, 0);
  const hasOtherHoldings = pieData.length > MAX_ALLOCATION_SLICES;
  const largestHoldings = hasOtherHoldings ? pieData.slice(0, MAX_ALLOCATION_SLICES - 1) : pieData;
  const smallerHoldings = pieData.slice(largestHoldings.length);
  const otherHoldings = {
    name: "Other holdings",
    value: smallerHoldings.reduce((sum, holding) => sum + holding.value, 0),
    color: OTHER_HOLDINGS_COLOR,
  };
  const allocationSlices = largestHoldings.map((holding, index) => ({
    ...holding,
    color: COLORS[index % COLORS.length],
  }));
  if (hasOtherHoldings) allocationSlices.push(otherHoldings);

  // Performance bar: separate account filter
  const [perfAccountFilter, setPerfAccountFilter] = useState<string>("");

  const perfData = useMemo(() => symbolGains(holdingsWithPrices, perfAccountFilter),
    [holdingsWithPrices, perfAccountFilter]);

  // On a phone each brokerage's figures sit on top of its own holdings, so it is named once.
  const phone = useIsPhone();
  const merged = phone && fxReady && holdings.length > 0;
  const openHolding = openHoldingId ? holdingsWithPrices.find((h) => h.id === openHoldingId) : undefined;
  // Still on the way, as opposed to tried and unavailable.
  const valuesPending = !fxReady || (missingPrices && !lastFetched && !quotesError);

  const brokerage = {
    onSaved: () => refresh(["accounts"]), accounts, balances, holdings, quotes, fx, showBalances,
    ratesPending: !fxReady || ratesMissing,
  };

  /* ---------- Form handlers ---------- */

  const resetForm = () => {
    setSymbol("");
    setShares("");
    setCostBasis("");
    setCostCurrency(currency);
    setAccountId("");
    setFormError("");
  };

  const openAdd = () => {
    resetForm();
    setAccountId(investingAccounts[0]?.id ?? "");
    setShowAdd(true);
  };

  const openEdit = (h: Holding) => {
    setEditing(h);
    setSymbol(h.symbol);
    setShares(h.shares.toString());
    setCostBasis(h.cost_basis.toString());
    setCostCurrency(h.cost_currency ?? "USD");
    setAccountId(h.account_id);
    setFormError("");
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    const sym = symbol.toUpperCase().trim();
    if (!sym) { setFormError("Symbol is required"); return; }
    if (!accountId) { setFormError("Select an account"); return; }
    const sh = parseFloat(shares);
    if (isNaN(sh) || sh <= 0) { setFormError("Enter valid shares"); return; }
    const cb = parseFloat(costBasis) || 0;

    setSaving(true);
    try {
      await createHolding({
        account_id: accountId,
        symbol: sym,
        shares: sh,
        cost_basis: cb,
        cost_currency: costCurrency,
      });
      await refresh();
      setShowAdd(false);
      resetForm();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Failed to create");
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setFormError("");
    const sym = symbol.toUpperCase().trim();
    if (!sym) { setFormError("Symbol is required"); return; }
    const sh = parseFloat(shares);
    if (isNaN(sh) || sh <= 0) { setFormError("Enter valid shares"); return; }
    const cb = parseFloat(costBasis) || 0;

    setSaving(true);
    try {
      await updateHolding(editing.id, {
        symbol: sym,
        shares: sh,
        cost_basis: cb,
        cost_currency: costCurrency,
        account_id: accountId,
      });
      await refresh();
      setEditing(null);
      resetForm();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Failed to update");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (h: Holding) => {
    await confirmAction({
      title: `Delete ${h.symbol}?`,
      description: "This removes the holding from your portfolio. It does not sell anything.",
      confirmLabel: "Delete holding",
      run: async () => {
        await deleteHoldingApi(h.id);
        await refresh();
        setOpenHoldingId(null);
      },
    });
  };

  /* ---------- Dividend helpers ---------- */

  const dividendFxMissing = !plausibleFx(fx) && dividends.some(d => d.currency !== currency);
  const totalDividends = useMemo(
    () => dividends.reduce((s, d) => s + convertCurrency(d.amount, d.currency, currency, fx), 0),
    [dividends, currency, fx]
  );

  const dividendsBySymbol = useMemo(() => {
    const map: Record<string, number> = {};
    for (const d of dividends) {
      map[d.symbol] = (map[d.symbol] || 0) + convertCurrency(d.amount, d.currency, currency, fx);
    }
    return map;
  }, [dividends, currency, fx]);

  const ytdDividends = useMemo(() => {
    const today = todayEST();
    return dividends
      .filter((d) => d.date >= today.slice(0,4) + "-01-01" && d.date <= today)
      .reduce((s, d) => s + convertCurrency(d.amount, d.currency, currency, fx), 0);
  }, [dividends, currency, fx]);

  const openDividendModal = (h?: typeof holdingsWithPrices[0]) => {
    setDivSymbol(h?.sym ?? "");
    setDivHoldingId(h?.id ?? "");
    setDivAmount("");
    setDivDate(todayEST());
    setDivNotes("");
    setDivError("");
    setShowDividend(true);
  };

  const handleAddDividend = async (e: React.FormEvent) => {
    e.preventDefault();
    setDivError("");
    if (!divHoldingId) { setDivError("Select a holding"); return; }
    const amt = parseFloat(divAmount);
    if (isNaN(amt) || amt <= 0) { setDivError("Enter a valid amount"); return; }

    const holding = holdings.find((h) => h.id === divHoldingId);
    setDivSaving(true);
    try {
      await createDividend({
        holding_id: divHoldingId,
        symbol: holding?.symbol.toUpperCase() ?? divSymbol,
        amount: amt,
        currency: holding?.cost_currency ?? "USD",
        date: divDate,
        notes: divNotes.trim() || null,
        reinvested: divReinvested,
      });
      await refresh();
      setShowDividend(false);
    } catch (err: unknown) {
      setDivError(err instanceof Error ? err.message : "Failed to add dividend");
    } finally {
      setDivSaving(false);
    }
  };

  const handleDeleteDividend = async (d: Dividend) => {
    await confirmAction({
      title: "Delete this dividend?",
      description: `${d.symbol}, ${formatMoney(d.amount, d.currency)}`,
      run: async () => {
        await deleteDividend(d.id);
        await refresh();
        setInlineDivId(null);
      },
    });
  };

  /* ---------- Render ---------- */

  // Contributions and account cash are available before market quotes arrive.
  if (loadError) return <PageLoadError retry={refresh} />;
  if (loading) {
    return (
      <PageSkeleton />
    );
  }

  const holdingForm = (
    onSubmit: (e: React.FormEvent) => void,
    submitLabel: string
  ) => (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="money-label" htmlFor="stocks-field-1">
            Symbol
          </label>
          <input
            type="text"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value.toUpperCase())}
            placeholder="AAPL, VOO, GOLD, CASH, CASHCAD..."
            className="money-input font-mono" id="stocks-field-1"
          />
        </div>
        <div>
          <label className="money-label" htmlFor="stocks-field-2">
            Account
          </label>
          <select
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className="money-input" id="stocks-field-2"
          >
            <option value="">Select account…</option>
            {investingAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="money-label" htmlFor="stocks-field-3">
            Shares
          </label>
          <input
            type="number"
            step="0.000001"
            value={shares}
            onChange={(e) => setShares(e.target.value)}
            placeholder="10"
            className="money-input" id="stocks-field-3"
          />
        </div>
        <div>
          <label className="money-label">
            Cost Basis ({costCurrency})
          </label>
          <div className="flex gap-2">
            <input
              type="number"
              step="0.01"
              value={costBasis}
              onChange={(e) => setCostBasis(e.target.value)}
              placeholder="Total amount paid"
              className="w-full flex-1 rounded-xl border border-border-subtle bg-bg-elevated px-4 py-2.5 text-sm text-text-primary outline-none focus:border-accent-purple"
            />
            <select
              value={costCurrency}
              onChange={(e) => setCostCurrency(e.target.value as CurrencyCode)}
              className="w-24 rounded-xl border border-border-subtle bg-bg-elevated px-3 py-2.5 text-sm text-text-primary outline-none focus:border-accent-purple"
            >
              <option value="USD">USD</option>
              <option value="CAD">CAD</option>
              <option value="EGP">EGP</option>
            </select>
          </div>
        </div>
      </div>
      {formError && (
        <p className="rounded-lg bg-negative/10 px-3 py-2 text-xs text-negative">
          {formError}
        </p>
      )}
      <div className="flex gap-3 pt-2">
        <button
          type="button"
          onClick={() => {
            setShowAdd(false);
            setEditing(null);
            resetForm();
          }}
          className="money-secondary-action flex-1 min-h-11 rounded-[10px] px-4 text-sm font-medium"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="money-primary-action flex flex-1 min-h-11 items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-medium disabled:opacity-60"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {submitLabel}
        </button>
      </div>
    </form>
  );

  return (
    <>
      <div data-tour="stocks-header">
      <PageHeader
        title="Investments" quiet
        description="Each brokerage in its own currency; totals in the currency you pick"
        action={
          <div className="flex items-center gap-2">
            <SegmentedControl<"USD" | "CAD" | "EGP">
              label="Total currency"
              size="sm"
              value={currency}
              onChange={setCurrency}
              options={(["USD", "CAD", "EGP"] as const).map((code) => ({ value: code, label: code }))}
            />
            <IconButton label="Refresh prices" variant="secondary" onClick={fetchQuotes} disabled={quotesLoading}>
              <RefreshCw className={quotesLoading ? "animate-spin" : undefined} />
            </IconButton>
            <Button onClick={openAdd} disabled={investingAccounts.length === 0}>
              <Plus /> Add holding
            </Button>
          </div>
        }
      />
      </div>

      {investingAccounts.length === 0 && (
        <Notice tone="caution" className="mb-6">
          Create an investing account first in the Accounts page.
        </Notice>
      )}

      {missingPrices && !valuesPending && !quotesLoading && !quotesError && <Notice className="mb-4">Some market prices are unavailable. Portfolio totals will appear when all prices are available.</Notice>}
      {quotesError && (
        <Notice tone="negative" className="mb-4">
          {quotesError}
        </Notice>
      )}

      {/* Totals first; the space is held while prices and rates load. */}
      <div data-tour="stocks-holdings" className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <StatCard
          className="col-span-2 lg:col-span-1"
          title={`Portfolio incl. cash (${currency})`}
          value={valuesPending ? <Skeleton className="h-[1.2em] w-40" /> : missingPrices || ratesMissing ? "Unavailable" : m(totalMarketValue)}
          subtitle={[
            lastFetched && `Updated ${lastFetched.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`,
            currency === "CAD" && fx.USDCAD !== 1 && `1 USD = ${fx.USDCAD.toFixed(4)} CAD`,
          ].filter(Boolean).join(" · ") || "Checking prices"}
        />
        <StatCard
          title="Unrealized gain/loss"
          value={valuesPending ? <Skeleton className="h-[1.2em] w-28" /> : missingPrices || ratesMissing ? "Unavailable" : showBalances ? <span className={totalGain < 0 ? "text-negative" : totalGain > 0 ? "text-positive" : undefined}>{totalGain > 0 ? "+" : ""}{formatMoney(totalGain, currency)}</span> : HIDDEN_BALANCE}
          subtitle={
            !valuesPending && !missingPrices && !ratesMissing && showBalances && totalCostBasis > 0
              ? `${totalGainPercent >= 0 ? "+" : ""}${totalGainPercent.toFixed(2)}% on cost`
              : "On cost"
          }
        />
        <StatCard
          title="Today’s change"
          value={valuesPending ? <Skeleton className="h-[1.2em] w-28" /> : missingPrices || dayMissing || ratesMissing ? "Unavailable" : showBalances
            ? <span className={totalDayChange < 0 ? "text-negative" : totalDayChange > 0 ? "text-positive" : undefined}>{totalDayChange > 0 ? "+" : ""}{formatMoney(totalDayChange, currency)}</span>
            : HIDDEN_BALANCE}
          subtitle="Since the last close"
        />
      </div>

      {fxReady && ratesMissing && <Notice tone="caution" className="mb-6">Portfolio totals will appear when exchange rates are available.</Notice>}
      {!merged && <BrokerageSummary {...brokerage} />}


      {fxReady && <>
      {holdings.length === 0 ? (
        <EmptyState
          icon={<TrendingUp className="h-6 w-6" />}
          title="No holdings yet"
          description="Add your stock and ETF holdings to track your investment portfolio"
          action={
            investingAccounts.length > 0 ? (
              <button
                onClick={openAdd}
                className="rounded-xl bg-accent-purple px-4 py-2 text-sm font-medium text-white shadow-glow transition"
              >
                Add holding
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Holdings table per account */}
          {investingAccounts.map((acct) => {
            const acctHoldings = byAccount[acct.id];
            const summary = merged && !acct.archived;
            if (!acctHoldings || acctHoldings.length === 0) {
              return summary ? <div key={acct.id} className="brokerage-list mb-4"><BrokerageSummary {...brokerage} only={acct.id} /></div> : null;
            }
            const tableCurrency = acct.currency;
            const tableMoney = (value: number) =>
              currency !== tableCurrency && !plausibleFx(fx) ? "—" : formatMoney(convertCurrency(value, currency, tableCurrency, fx), tableCurrency);
            const sortedHoldings = [...acctHoldings].sort((a, b) => {
              let cmp = 0;
              switch (hSortKey) {
                case "symbol": cmp = a.sym.localeCompare(b.sym); break;
                case "shares": cmp = a.shares - b.shares; break;
                case "value": cmp = a.marketValue - b.marketValue; break;
                case "gain": cmp = a.gainPercent - b.gainPercent; break;
              }
              return hSortDir === "asc" ? cmp : -cmp;
            });
            const acctTotal = computeInvestmentsBase({
              accounts: [acct], balances, holdings: acctHoldings, quotes,
              toBase: (amount, from) => convertCurrency(amount, from, currency, fx),
            }).totalBase;

            return (
              <div key={acct.id} className={summary ? "brokerage-list mb-4" : "mb-6"}>
                {summary ? <BrokerageSummary {...brokerage} only={acct.id} /> : <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-text-primary">
                    {acct.name}
                  </h2>
                  <span className="text-sm font-medium text-text-secondary max-sm:hidden">
                    {showBalances ? ratesMissing || acctHoldings.some(h => !h.hasPrice) ? "Awaiting prices" : tableMoney(acctTotal) + " incl. cash" : HIDDEN_BALANCE}
                  </span>
                </div>}
                <div className="ledger-frame overflow-x-auto rounded-2xl border border-border-subtle">
                  <div className="ledger-order" hidden={sortedHoldings.length < SORT_WORTH_IT}>
                    <label htmlFor={`holdings-order-${acct.id}`}>Sort by</label>
                    <select id={`holdings-order-${acct.id}`} value={hSortKey} onChange={e => toggleHSort(e.target.value as typeof hSortKey)}>
                      {["symbol", "shares", "value", "gain"].map(key => <option key={key} value={key}>{key.charAt(0).toUpperCase() + key.slice(1)}</option>)}
                    </select>
                    <button type="button" aria-label={`Sort holdings ${hSortDir === "asc" ? "descending" : "ascending"}`}
                      onClick={() => toggleHSort(hSortKey)}>
                      {hSortDir === "asc" ? <ArrowUp size={16} /> : <ArrowDown size={16} />}
                    </button>
                  </div>
                  <PagedList key={JSON.stringify(["holdings", hSortKey, hSortDir])} count={sortedHoldings.length} label="holdings">{limit => (
          <table className="compact-table holdings-table w-full min-w-[700px] text-sm [&_th]:whitespace-nowrap [&_td]:whitespace-nowrap">
                    <thead>
                      <tr className="border-b border-border-subtle bg-bg-secondary">
                        <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleHSort("symbol")}>
                          Symbol<HSortIcon col="symbol" />
                        </th>
                        <th className="px-4 py-3 text-right text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleHSort("shares")}>
                          Shares<HSortIcon col="shares" />
                        </th>
                        <th className="px-4 py-3 text-right text-xs font-medium text-text-secondary">
                          Price
                        </th>
                        <th className="px-4 py-3 text-right text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleHSort("value")}>
                          Value<HSortIcon col="value" />
                        </th>
                        <th className="hidden md:table-cell px-4 py-3 text-right text-xs font-medium text-text-secondary">
                          Day Change
                        </th>
                        <th className="px-4 py-3 text-right text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleHSort("gain")}>
                          Unrealized gain/loss<HSortIcon col="gain" />
                        </th>
                        <th className="px-4 py-3 text-right text-xs font-medium text-text-secondary">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedHoldings.slice(0, limit).map((h) => {
                        const cash = CASH_SYMBOL_CURRENCY[h.sym];
                        const gainKnown = h.hasPrice && (plausibleFx(fx) || h.cost_currency === currency);

                        return (
                        <tr
                          key={h.id}
                          className="border-b border-border-subtle last:border-0 hover:bg-bg-elevated/50"
                        >
                          <PhoneRow
                            onOpen={() => setOpenHoldingId(h.id)}
                            mark={<CompanyMark name={h.sym} kind="stock" size={36} initial />}
                            title={cash ? `${cash} cash` : h.sym}
                            meta={cash ? "Uninvested" : h.quote?.name && h.quote.name !== h.sym ? h.quote.name : showBalances ? `${formatShares(h.shares)} shares` : `${HIDDEN_BALANCE} shares`}
                            amount={!h.hasPrice ? "—" : showBalances ? tableMoney(h.marketValue) : HIDDEN_BALANCE}
                            detail={!cash && gainKnown && showBalances && <Change value={h.gain}>{tableMoney(Math.abs(h.gain))}{h.costInCurrency > 0 && ` (${Math.abs(h.gainPercent).toFixed(1)}%)`}</Change>}
                          />
                          <td data-label="Symbol" className="px-4 py-3">
                            <div>
                              <span className="inline-flex items-center gap-2 font-mono font-semibold text-text-primary">
                                <CompanyMark name={h.sym} kind="stock" />{cash ? `${cash} cash` : h.sym}
                              </span>
                              {!cash && h.quote && (
                                <p className="text-xs text-text-secondary truncate max-w-[120px]">
                                  {h.quote.name}
                                </p>
                              )}
                            </div>
                          </td>
                          <td data-label="Shares" className="px-4 py-3 text-right text-text-primary">
                            {(
                              showBalances
                                ? h.shares % 1 === 0
                                  ? h.shares.toString()
                                  : h.shares.toFixed(4)
                                : "••••"
                            )}
                          </td>
                          <td data-label="Price" className="px-4 py-3 text-right text-text-secondary">
                            {(
                              cash ? "—" : showBalances
                                ? !h.hasPrice ? "—" : tableMoney(h.price)
                                : HIDDEN_BALANCE
                            )}
                          </td>
                          <td data-label="Value" className="px-4 py-3 text-right font-semibold text-text-primary">
                            {h.hasPrice ? showBalances ? tableMoney(h.marketValue) : HIDDEN_BALANCE : "—"}
                          </td>
                          <td data-label="Day change" className="hidden md:table-cell px-4 py-3 text-right">
                            {cash || !h.hasPrice || ((!Number.isFinite(h.quote?.change) || !Number.isFinite(h.quote?.changePercent))) ? "—" : showBalances ? (
                              <span
                                className={
                                  h.dayChange >= 0
                                    ? "text-positive"
                                    : "text-negative"
                                }
                              >
                                {h.dayChange >= 0 ? "+" : ""}
                                {tableMoney(h.dayChange)}{" "}
                                <span className="text-xs">
                                  ({h.dayChangePercent >= 0 ? "+" : ""}
                                  {h.dayChangePercent.toFixed(2)}%)
                                </span>
                              </span>
                            ) : (
                              HIDDEN_BALANCE
                            )}
                          </td>
                          <td data-label="Unrealized gain/loss" className="px-4 py-3 text-right">
                            {cash ? "—" : !gainKnown ? <span className="text-xs text-text-secondary">Awaiting data</span> : showBalances ? (
                              <span
                                className={
                                  h.gain >= 0
                                    ? "text-positive"
                                    : "text-negative"
                                }
                              >
                                {h.gain >= 0 ? "+" : ""}
                                {tableMoney(h.gain)}{" "}
                                {h.costInCurrency > 0 && <span className="text-xs">
                                  ({h.gainPercent >= 0 ? "+" : ""}
                                  {h.gainPercent.toFixed(2)}%)
                                </span>}
                              </span>
                            ) : (
                              HIDDEN_BALANCE
                            )}
                          </td>
                          <td data-label="Actions" className="px-4 py-3 text-right">
                            {(
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  onClick={() => openEdit(h)}
                                  className="rounded-lg p-1 text-text-secondary hover:bg-accent-blue/10 hover:text-accent-blue"
                                 aria-label="Edit" title="Edit">
                                  <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                  onClick={() => handleDelete(h)}
                                  className="rounded-lg p-1 text-text-secondary hover:bg-negative/10 hover:text-negative"
                                 aria-label="Delete" title="Delete">
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
          )}</PagedList>
                </div>
              </div>
            );
          })}
          {!ratesMissing && <>
          {/* Charts */}
          <div className="portfolio-pair mb-6">
            {/* Allocation pie */}
              <section aria-labelledby="portfolio-allocation-heading" className="portfolio-chart">
                <div className="portfolio-head">
                  <h3 id="portfolio-allocation-heading" className="font-display text-headline text-text-primary">
                    Portfolio allocation
                  </h3>
                  <select
                    aria-label="Portfolio allocation account"
                    value={pieAccountFilter}
                    onChange={(e) => setPieAccountFilter(e.target.value)}
                    className="h-11 min-w-0 max-w-full rounded-full bg-bg-elevated px-3.5 text-footnote font-medium text-text-primary outline-none focus-visible:ring-4 focus-visible:ring-accent/20"
                  >
                    <option value="">All accounts</option>
                    {investingAccounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>
                {allocationSlices.length > 0 ? (
                  <div className="mix-content">
                    <div aria-hidden="true" className="mix-ring">
                      <div className="mix-count"><strong>{pieData.length}</strong>{pieData.length === 1 ? "position" : "positions"}</div>
                      <ResponsiveContainer width="100%" height={208}>
                        <PieChart accessibilityLayer={false}>
                          <Pie
                            data={allocationSlices}
                            innerRadius="68%"
                            outerRadius="92%"
                            paddingAngle={2}
                            dataKey="value"
                            stroke="none"
                          >
                            {allocationSlices.map(({ name, color }) => (
                              <Cell key={name} fill={color} />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={{
                              background: CHART_TOOLTIP_BG,
                              border: CHART_TOOLTIP_BORDER,
                              borderRadius: 12,
                              fontSize: 12,
                            }}
                            itemStyle={{ color: CHART_TOOLTIP_TEXT }}
                            labelStyle={{ color: CHART_TOOLTIP_LABEL }}
                            formatter={(value) => [
                              showBalances ? formatMoney(Number(value ?? 0), currency) : HIDDEN_BALANCE,
                              "",
                            ]}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="mix-key">
                      <ul aria-label="Allocation by holding" className="mix-legend">
                        {allocationSlices.slice(0, largestHoldings.length).map(({ name, value, color }) => (
                          <li key={name} className="flex items-center justify-between gap-3">
                            <span className="flex min-w-0 items-center gap-2">
                              <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                              <span className="break-all font-medium text-text-primary">{name}</span>
                            </span>
                            <span className="shrink-0 tabular-nums text-text-secondary">
                              {showBalances ? formatAllocationShare(value, allocationTotal) : HIDDEN_BALANCE}
                            </span>
                          </li>
                        ))}
                      </ul>
                      {hasOtherHoldings && (
                        <button type="button" aria-haspopup="dialog" onClick={()=>setAllocationOpen(true)} className="mix-other">
                          <span className="flex items-center gap-2"><span className="size-2 shrink-0 rounded-full" style={{backgroundColor:otherHoldings.color}}/>Other ({smallerHoldings.length})</span>
                          <span className="flex items-center tabular-nums">{showBalances ? formatAllocationShare(otherHoldings.value,allocationTotal) : HIDDEN_BALANCE}<ChevronRight size={14}/></span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="py-8 text-center text-sm text-text-secondary">
                    {quotesLoading ? "Loading allocation…" : !mix ? "Allocation requires all prices and a non-negative cash balance." : "No priced holdings for this selection."}
                  </p>
                )}
                {pieData.length > 0 && (
                  <button className="portfolio-details" type="button" aria-haspopup="dialog" onClick={()=>setAllocationOpen(true)}>
                    <span>By market value</span>
                    <strong>View allocation <ChevronRight size={16}/></strong>
                  </button>
                )}
                <Modal title="Portfolio allocation" open={allocationOpen} onClose={()=>setAllocationOpen(false)}>
                  <ul className="divide-y divide-border-subtle text-sm">
                    {pieData.map(({name,value})=>(
                      <li key={name} className="flex flex-wrap items-center justify-between gap-2 py-3">
                        <span className="flex items-center gap-2 font-medium"><CompanyMark name={name} kind="stock" size={26} initial/>{name}</span>
                        <span className="ml-auto text-right tabular-nums">{showBalances ? formatMoney(value,currency) : HIDDEN_BALANCE}
                          <span className="block text-xs text-text-secondary">{showBalances ? formatAllocationShare(value,allocationTotal) : HIDDEN_BALANCE}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </Modal>
              </section>

            {/* Performance bar */}
              <section className="portfolio-chart" aria-label="Unrealized gain or loss by holding">
                <div className="portfolio-head">
                  <h3 className="font-display text-headline text-text-primary">
                    Unrealized gain/loss
                  </h3>
                  <select
                    aria-label="Gain by holding account" value={perfAccountFilter}
                    onChange={(e) => setPerfAccountFilter(e.target.value)}
                    className="h-11 min-w-0 max-w-full rounded-full bg-bg-elevated px-3.5 text-footnote font-medium text-text-primary outline-none focus-visible:ring-4 focus-visible:ring-accent/20"
                  >
                    <option value="">All accounts</option>
                    {investingAccounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>
                <GainChart key={perfAccountFilter} rows={perfData} visible={showBalances}/>
              </section>
          </div>

          </>}
          {showBalances && !missingPrices && totalMarketValue > 0 && (
            <ReturnReview key={currency} total={totalMarketValue} currency={currency} />
          )}
        </>
      )}

      </>}

      {/* Add Modal */}
<TransactionEditDialog open={!!inlineDivId} title="Edit dividend" saving={saving} onClose={()=>setInlineDivId(null)} onSave={async()=>{if(inlineDivId) await handleInlineDividendSave(inlineDivId);}}
        deleteLabel="Delete dividend" onDelete={async()=>{const record=dividends.find(d=>d.id===inlineDivId); if(record) await handleDeleteDividend(record);}}>
<div className="grid gap-5 sm:grid-cols-2"><DateField value={editDivDate} onChange={setEditDivDate} /><AmountField value={editDivAmount} onChange={setEditDivAmount} /></div>
<label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={editDivReinvested} onChange={event=>setEditDivReinvested(event.target.checked)} />Reinvested</label>
<EditField label="Notes"><textarea aria-label="Notes" value={editDivNotes} onChange={event=>setEditDivNotes(event.target.value)} /></EditField></TransactionEditDialog>
      <Modal
        open={showAdd}
        onClose={() => {
          setShowAdd(false);
          resetForm();
        }}
        title="Add holding"
      >
        {holdingForm(handleAdd, "Add holding")}
      </Modal>

      {/* Holding details: one line in the list, everything here */}
      <Modal
        open={!!openHolding && !editing}
        onClose={() => setOpenHoldingId(null)}
        title={openHolding ? CASH_SYMBOL_CURRENCY[openHolding.sym] ? `${CASH_SYMBOL_CURRENCY[openHolding.sym]} cash` : openHolding.sym : "Holding"}
      >
        {openHolding && <HoldingDetails
          holding={openHolding}
          account={accounts.find((a) => a.id === openHolding.account_id)}
          money={(value) => {
            const native = accounts.find((a) => a.id === openHolding.account_id)?.currency ?? currency;
            if (!showBalances) return HIDDEN_BALANCE;
            return currency !== native && !plausibleFx(fx) ? "—" : formatMoney(convertCurrency(value, currency, native, fx), native);
          }}
          visible={showBalances}
          gainKnown={openHolding.hasPrice && (plausibleFx(fx) || openHolding.cost_currency === currency)}
          onEdit={() => { setOpenHoldingId(null); openEdit(openHolding); }}
          onDividend={() => { setOpenHoldingId(null); openDividendModal(openHolding); }}
          onDelete={() => handleDelete(openHolding)}
        />}
      </Modal>

      {/* Edit Modal */}
      <Modal
        open={editing !== null}
        onClose={() => {
          setEditing(null);
          resetForm();
        }}
        title="Edit holding"
      >
        {holdingForm(handleEdit, "Save changes")}
      </Modal>

      {/* Dividends Section */}
      <div className="mt-8">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-title-2 text-text-primary">
            Dividends
          </h2>
          <Button variant="secondary" size="sm" onClick={() => openDividendModal()} disabled={holdings.length === 0}>
            <DollarSign /> Log dividend
          </Button>
        </div>

        {dividends.length > 0 && (
          <dl className="mb-4 rounded-card bg-bg-secondary px-5 py-2 shadow-e1 max-sm:divide-y max-sm:divide-border-subtle sm:grid sm:grid-cols-3 sm:gap-6 sm:py-5">
            {[
              ["All time", dividendFxMissing ? "—" : m(totalDividends)],
              ["This year", dividendFxMissing ? "—" : m(ytdDividends)],
              ["This year, as a share of cost", !showBalances ? HIDDEN_BALANCE : !missingPrices && !dividendFxMissing && totalCostBasis > 0 ? `${((ytdDividends / totalCostBasis) * 100).toFixed(2)}%` : "—"],
            ].map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-4 py-3 sm:block sm:py-0">
                <dt className="text-footnote text-text-secondary">{label}</dt>
                <dd className="text-headline tabular-nums text-text-primary sm:mt-1">{value}</dd>
              </div>
            ))}
          </dl>
        )}

        {/* Per-symbol dividend totals */}
        {!dividendFxMissing && Object.keys(dividendsBySymbol).length > 1 && showBalances && (
          <div className="mb-4 flex flex-wrap gap-2">
            {Object.entries(dividendsBySymbol)
              .sort((a, b) => b[1] - a[1])
              .map(([sym, total]) => (
                <span key={sym} className="rounded-full bg-bg-elevated px-3 py-1.5 text-footnote">
                  <span className="font-semibold text-text-primary">{sym}</span>
                  <span className="ml-2 tabular-nums text-text-secondary">{formatMoney(total, currency)}</span>
                </span>
              ))}
          </div>
        )}

        {/* Dividend history table */}
        {dividends.length > 0 ? (
          <div className="ledger-frame overflow-x-auto rounded-2xl border border-border-subtle">
            <div className="ledger-order" hidden={dividends.length < SORT_WORTH_IT}>
              <label htmlFor="dividends-order">Sort by</label>
              <select id="dividends-order" value={dSortKey} onChange={e => toggleDSort(e.target.value as typeof dSortKey)}>
                {["date", "symbol", "amount"].map(key => <option key={key} value={key}>{key.charAt(0).toUpperCase() + key.slice(1)}</option>)}
              </select>
              <button type="button" aria-label={`Sort dividends ${dSortDir === "asc" ? "descending" : "ascending"}`}
                onClick={() => toggleDSort(dSortKey)}>
                {dSortDir === "asc" ? <ArrowUp size={16} /> : <ArrowDown size={16} />}
              </button>
            </div>
            <PagedList key={JSON.stringify(["dividends", dSortKey, dSortDir])} count={dividends.length} label="dividends">{limit => (
          <table className="compact-table dividends-table w-full min-w-[560px] text-sm [&_th]:whitespace-nowrap [&_td]:whitespace-nowrap">
              <thead>
                <tr className="border-b border-border-subtle bg-bg-secondary">
                  <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleDSort("date")}>
                    Date<DSortIcon col="date" />
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleDSort("symbol")}>
                    Symbol<DSortIcon col="symbol" />
                  </th>
                  <th className="px-4 py-3 text-center text-xs font-medium text-text-secondary">
                    Currency
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleDSort("amount")}>
                    Amount<DSortIcon col="amount" />
                  </th>
                  <th className="hidden sm:table-cell px-4 py-3 text-left text-xs font-medium text-text-secondary">
                    Notes
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-text-secondary">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {[...dividends].sort((a, b) => {
                  let cmp = 0;
                  switch (dSortKey) {
                    case "date": cmp = a.date.localeCompare(b.date); break;
                    case "symbol": cmp = a.symbol.localeCompare(b.symbol); break;
                    case "amount": cmp = a.amount - b.amount; break;
                  }
                  return dSortDir === "asc" ? cmp : -cmp;
                }).slice(0, limit).map((d) => {

                  return (
                  <tr
                    key={d.id}
                    className="border-b border-border-subtle last:border-0 hover:bg-bg-elevated/50"
                  >
                    <PhoneRow
                      action="Edit dividend"
                      onOpen={() => startInlineDividend(d)}
                      mark={<CompanyMark name={d.symbol} kind="stock" size={36} initial />}
                      title={d.symbol}
                      meta={metaLine(shortDate(d.date), d.reinvested && "Reinvested", d.notes)}
                      amount={<span className="text-positive">{showBalances ? `+${formatMoney(d.amount, d.currency)}` : HIDDEN_BALANCE}</span>}
                    />
                    <td data-label="Date" className="px-4 py-3 text-text-secondary">
                      {(
                        new Date(d.date + "T00:00:00").toLocaleDateString(
                          "en-US",
                          { month: "short", day: "numeric", year: "numeric" }
                        )
                      )}
                    </td>
                    <td data-label="Symbol" className="px-4 py-3 font-mono font-semibold text-text-primary">
                      {d.symbol}
                      {d.reinvested ? (
                        <span className="ml-1.5 rounded bg-bg-elevated px-1.5 py-0.5 text-xs font-semibold text-text-secondary">
                          DRIP
                        </span>
                      ) : null}
                    </td>
                    <td data-label="Currency" className="px-4 py-3 text-center">
                      <span className="rounded-md bg-bg-elevated px-2 py-0.5 text-xs font-medium text-text-secondary">
                        {d.currency}
                      </span>
                    </td>
                    <td data-label="Amount" className="px-4 py-3 text-right font-semibold text-positive">
                      {(
                        showBalances ? `+${formatMoney(d.amount, d.currency)}` : HIDDEN_BALANCE
                      )}
                    </td>
                    <td data-label="Notes" className="hidden sm:table-cell px-4 py-3 text-text-secondary text-xs truncate max-w-[200px]">
                      {d.notes || null}
                    </td>
                    <td data-label="Actions" className="px-4 py-3 text-right">
                      {(
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => startInlineDividend(d)}
                            className="rounded-lg p-1 text-text-secondary hover:bg-accent-blue/10 hover:text-accent-blue"
                           aria-label="Edit" title="Edit">
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteDividend(d)}
                            className="rounded-lg p-1 text-text-secondary hover:bg-negative/10 hover:text-negative"
                           aria-label="Delete" title="Delete">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          )}</PagedList>
          </div>
        ) : (
          <div className="rounded-2xl border border-border-subtle bg-bg-secondary p-6 text-center text-sm text-text-secondary">
            No dividends recorded yet.
          </div>
        )}
      </div>

      {/* Dividend Modal */}
      <Modal
        open={showDividend}
        onClose={() => setShowDividend(false)}
        title="Log dividend"
      >
        <form onSubmit={handleAddDividend} className="space-y-4">
          <div>
            <label className="money-label" htmlFor="stocks-field-4">
              Holding
            </label>
            <select
              value={divHoldingId}
              onChange={(e) => {
                setDivHoldingId(e.target.value);
                const h = holdings.find((h) => h.id === e.target.value);
                if (h) setDivSymbol(h.symbol.toUpperCase());
              }}
              className="money-input" id="stocks-field-4"
            >
              <option value="">Select holding…</option>
              {holdings
                .filter((h) => h.symbol.toUpperCase() !== "CASH" && h.symbol.toUpperCase() !== "CASHCAD")
                .map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.symbol.toUpperCase()} — {showBalances ? h.shares : HIDDEN_BALANCE} shares ({h.cost_currency ?? "USD"})
                  </option>
                ))}
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="money-label" htmlFor="stocks-field-5">
                Amount ({(() => { const h = holdings.find((h) => h.id === divHoldingId); return h?.cost_currency ?? "USD"; })()})
              </label>
              <input
                type="number"
                step="0.01"
                value={divAmount}
                onChange={(e) => setDivAmount(e.target.value)}
                placeholder="25.00"
                className="money-input" id="stocks-field-5"
              />
            </div>
            <div>
              <label className="money-label" htmlFor="stocks-field-6">
                Date
              </label>
              <input
                type="date"
                value={divDate}
                onChange={(e) => setDivDate(e.target.value)}
                className="money-input" id="stocks-field-6"
              />
            </div>
          </div>
          <div>
            <label className="money-label" htmlFor="stocks-field-7">
              Notes (optional)
            </label>
            <input
              type="text"
              value={divNotes}
              onChange={(e) => setDivNotes(e.target.value)}
              placeholder="Q2 dividend, special dividend…"
              className="money-input" id="stocks-field-7"
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-text-primary">
            <input
              type="checkbox"
              checked={divReinvested}
              onChange={(e) => setDivReinvested(e.target.checked)}
              className="h-4 w-4 rounded border-border-subtle accent-accent-purple"
            />
            Reinvested into more shares
          </label>
          <p className="text-xs text-text-secondary">
            This is a record of what you were paid. It reaches your net worth when you update the account’s cash.
          </p>
          {divError && (
            <p className="rounded-lg bg-negative/10 px-3 py-2 text-xs text-negative">
              {divError}
            </p>
          )}
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowDividend(false)}
              className="money-secondary-action flex-1 min-h-11 rounded-[10px] px-4 text-sm font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={divSaving}
              className="money-primary-action flex flex-1 min-h-11 items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-medium disabled:opacity-60"
            >
              {divSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              Log dividend
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}

type PricedHolding = Holding & {
  sym: string; quote?: { name: string; change: number; changePercent: number }; hasPrice: boolean; price: number;
  marketValue: number; costInCurrency: number; gain: number; gainPercent: number; dayChange: number; dayChangePercent: number;
};

const formatShares = (shares: number) => shares.toLocaleString("en-US", { maximumFractionDigits: 6 });

/** A signed, colored amount. Pass the absolute figure as children; the sign comes from `value`. */
function Change({ value, children }: { value: number; children: ReactNode }) {
  const flat = Math.abs(value) < 0.005;
  return <span className={flat ? undefined : value > 0 ? "text-positive" : "text-negative"}>{flat ? "" : value > 0 ? "+" : "-"}{children}</span>;
}

function HoldingDetails({ holding: h, account, money, visible, gainKnown, onEdit, onDividend, onDelete }: {
  holding: PricedHolding;
  account?: { name: string };
  money: (value: number) => string;
  visible: boolean;
  gainKnown: boolean;
  onEdit: () => void;
  onDividend: () => void;
  onDelete: () => Promise<unknown>;
}) {
  const cash = isCashSymbol(h.sym);
  const dayKnown = h.hasPrice && Number.isFinite(h.quote?.change) && Number.isFinite(h.quote?.changePercent);
  const rows: [string, ReactNode][] = cash
    ? [["Account", account?.name ?? "—"], ["Value", h.hasPrice ? money(h.marketValue) : "—"]]
    : [
        ["Account", account?.name ?? "—"],
        ["Value", h.hasPrice ? money(h.marketValue) : "—"],
        ["Shares", visible ? formatShares(h.shares) : HIDDEN_BALANCE],
        ["Price", h.hasPrice ? money(h.price) : "—"],
        ["Today", !dayKnown ? "—" : !visible ? HIDDEN_BALANCE : <Change value={h.dayChange}>{money(Math.abs(h.dayChange))} ({Math.abs(h.dayChangePercent).toFixed(2)}%)</Change>],
        ["Cost", gainKnown ? money(h.costInCurrency) : "—"],
        ["Unrealized gain/loss", !gainKnown ? "—" : !visible ? HIDDEN_BALANCE : <Change value={h.gain}>{money(Math.abs(h.gain))}{h.costInCurrency > 0 && ` (${Math.abs(h.gainPercent).toFixed(2)}%)`}</Change>],
      ];
  return (
    <div className="space-y-5">
      {!cash && h.quote?.name && h.quote.name !== h.sym && <p className="-mt-4 text-subhead text-text-secondary">{h.quote.name}</p>}
      <DetailList rows={rows} />
      <EditActions actions={[
        { label: cash ? "Edit cash" : "Edit holding", icon: <Pencil aria-hidden />, onSelect: onEdit },
        ...(cash ? [] : [{ label: "Log dividend", icon: <DollarSign aria-hidden />, onSelect: onDividend }]),
        { label: "Delete holding", icon: <Trash2 aria-hidden />, destructive: true, onSelect: onDelete },
      ]} />
    </div>
  );
}
