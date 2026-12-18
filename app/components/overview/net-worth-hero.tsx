"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Money, SegmentedControl, Skeleton, Surface, TrendChart, type TrendPoint } from "../ds";
import { useBalanceVisibility } from "../../balance-visibility-provider";
import { convertCurrency } from "@/lib/money/fx";
import { formatMoneyCompact } from "@/lib/money/format";
import type {
  Account,
  CreditCard,
  CreditCardCharge,
  CreditCardPayment,
  CurrencyCode,
  Dividend,
  Holding,
  NetWorthSnapshot,
  Transaction,
} from "@/lib/money/database.types";
import { buildNetWorthHistory, explainChange, type PriceHistory } from "@/lib/money/net-worth-history";
import { isCashSymbol } from "@/lib/money/net-worth";
import type { FxRates } from "@/lib/money/fx";

type Range = "1M" | "3M" | "6M" | "1Y";
const RANGE_DAYS: Record<Range, number> = { "1M": 30, "3M": 91, "6M": 182, "1Y": 365 };
const RANGE_WORDS: Record<Range, string> = { "1M": "the past month", "3M": "the past 3 months", "6M": "the past 6 months", "1Y": "the past year" };

const shortDate = (key: string) =>
  new Date(`${key}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

const axisDate = (key: string, range: Range) =>
  new Date(`${key}T00:00:00Z`).toLocaleDateString("en-US", range === "1Y" ? { month: "short", year: "numeric", timeZone: "UTC" } : { month: "short", day: "numeric", timeZone: "UTC" });
const EMPTY_HISTORY: Record<string, PriceHistory> = {};
const FULL_DAYS = RANGE_DAYS["1Y"];

/** Daily closes for the held symbols, a year back; empty until they load or if the provider fails. */
function usePriceHistory(holdings: Holding[], enabled: boolean) {
  const symbols = React.useMemo(
    () => [...new Set(holdings.filter((h) => h.shares > 0 && !isCashSymbol(h.symbol)).map((h) => h.symbol.toUpperCase()))].sort().join(","),
    [holdings]
  );
  const [history, setHistory] = React.useState<{ for: string; data: Record<string, PriceHistory> }>({ for: "", data: {} });
  React.useEffect(() => {
    if (!enabled || !symbols) return;
    let cancelled = false;
    fetch(`/api/stocks/history?symbols=${encodeURIComponent(symbols)}&range=1y`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled && json?.results) setHistory({ for: symbols, data: json.results });
      })
      .catch(() => { /* hold prices flat */ });
    return () => { cancelled = true; };
  }, [symbols, enabled]);
  return history.for === symbols ? history.data : EMPTY_HISTORY;
}

export type NetWorthLedger = {
  accounts: Account[];
  transactions: Transaction[];
  holdings: Holding[];
  dividends: Dividend[];
  creditCards: CreditCard[];
  creditCardCharges: CreditCardCharge[];
  creditCardPayments: CreditCardPayment[];
  quotes: Record<string, { price: number; currency?: string } | undefined>;
};

export function NetWorthHero({
  netWorth,
  baseCurrency,
  approximate,
  pending,
  historyPending,
  missingNote,
  snapshots,
  ledger,
  fx,
  today,
  reportsHref,
  saleSummary,
}: {
  saleSummary?: {
    totals: { afterTax: number | null; spendable: number; tax: number } | null;
    setup: boolean;
    settingsHref: string;
    stocksHref: string;
  };
  netWorth: number;
  baseCurrency: CurrencyCode;
  approximate: boolean;
  pending: boolean;
  historyPending: boolean;
  missingNote?: string;
  snapshots: NetWorthSnapshot[];
  ledger: NetWorthLedger;
  fx: FxRates;
  today: string;
  reportsHref: string;
}) {
  const { showBalances } = useBalanceVisibility();
  const [range, setRange] = React.useState<Range>("3M");
  const [scrub, setScrub] = React.useState<number | null>(null);
  const priceHistory = usePriceHistory(ledger.holdings, !pending);

  // One year of back-calculated daily values; each range is a slice of it.
  const full = React.useMemo(() => {
    if (pending || historyPending) return null;
    const end = today;
    const startMs = Date.parse(`${today}T00:00:00Z`) - FULL_DAYS * 86_400_000;
    return buildNetWorthHistory({
      start: new Date(startMs).toISOString().slice(0, 10),
      end,
      current: netWorth,
      baseCurrency,
      toBase: (amount, from) => convertCurrency(amount, from, baseCurrency, fx),
      convertSnapshot: (amount, from) => convertCurrency(amount, from, baseCurrency, fx),
      snapshots,
      priceHistory,
      ...ledger,
    });
  }, [pending, historyPending, today, netWorth, baseCurrency, fx, snapshots, priceHistory, ledger]);

  const points = React.useMemo<TrendPoint[]>(() => {
    if (!full) return [];
    const slice = full.points.slice(-(RANGE_DAYS[range] + 1));
    // Keep the line readable: about 120 points at most, always ending today.
    const step = Math.ceil(slice.length / 120);
    const thinned = step > 1 ? slice.filter((_, i) => (slice.length - 1 - i) % step === 0) : slice;
    return thinned.map((p) => ({ label: p.date, value: p.value }));
  }, [full, range]);
  const anchored = (full?.anchors ?? 0) > 0;
  const fullDays = React.useMemo(() => (full ? full.points.map((p) => p.date) : []), [full]);

  const hasChart = !pending && points.length >= 2;
  const hasHistory = ledger.accounts.length > 0 || snapshots.length > 0;
  const showRanges = !pending && hasHistory;
  const shown = hasChart && scrub != null ? points[scrub] : null;
  const prev = shown && scrub != null && scrub > 0 ? points[scrub - 1] : null;
  // While scrubbing, say what moved the line since the previous point.
  const why = React.useMemo(() => {
    if (!shown || !prev) return null;
    const change = shown.value - prev.value;
    const { drivers, other } = explainChange({
      from: prev.label,
      to: shown.label,
      change,
      toBase: (amount, from) => convertCurrency(amount, from, baseCurrency, fx),
      transactions: ledger.transactions,
      creditCardCharges: ledger.creditCardCharges,
      creditCards: ledger.creditCards,
      investingAccountIds: new Set(ledger.accounts.filter((a) => a.type === "investing").map((a) => a.id)),
      holdings: full ? { days: fullDays, bySymbol: full.bySymbol } : undefined,
    });
    const items = drivers.slice(0, 2);
    const rest = drivers.slice(2).reduce((s, d) => s + d.amount, 0) + other;
    const gap = (Date.parse(`${shown.label}T00:00:00Z`) - Date.parse(`${prev.label}T00:00:00Z`)) / 86_400_000;
    const when = gap <= 1 ? "that day" : `since ${shortDate(prev.label).replace(/, \d{4}$/, "")}`;
    const priced = drivers.some((d) => d.kind === "price");
    return { change, items, rest, when, priced };
  }, [shown, prev, baseCurrency, fx, ledger, full, fullDays]);
  const value = shown ? shown.value : netWorth;
  const first = hasChart ? points[0].value : 0;
  const change = hasChart ? value - first : 0;
  const pct = hasChart && Math.abs(first) > 0.005 ? (change / Math.abs(first)) * 100 : null;
  const up = change >= 0;

  const chartLabel = hasChart
    ? `Net worth over ${RANGE_WORDS[range]}, ${up ? "up" : "down"} ${pct != null ? `${Math.abs(pct).toFixed(1)}%` : ""}. Use arrow keys to read each day.`
    : "Net worth";

  return (
    <Surface padding="none" className="money-worth-surface flex h-full flex-col overflow-hidden">
      <div className="px-5 pt-5 sm:px-7 sm:pt-7">
        <p className="text-subhead font-medium text-text-secondary">Total net worth</p>
        <div className="mt-1.5 font-display text-[clamp(2.5rem,6vw,4rem)] font-semibold leading-[1.05] tracking-[-0.035em] text-text-primary">
          {pending ? (
            <Skeleton className="h-[1em] w-64 max-w-full rounded-tile" />
          ) : (
            <Money value={value} currency={baseCurrency} approximate={approximate && !shown} />
          )}
        </div>
        <div className="mt-2 flex min-h-[22px] flex-wrap items-center gap-x-2 gap-y-1 text-subhead">
          {hasChart && showBalances ? (
            <span className={cn("inline-flex items-center gap-1 font-semibold tabular-nums", up ? "text-positive" : "text-negative")}>
              {up ? <ArrowUpRight className="h-4 w-4" aria-hidden /> : <ArrowDownRight className="h-4 w-4" aria-hidden />}
              <Money value={change} currency={baseCurrency} signed animate={false} />
              {pct != null ? <span>({up ? "+" : ""}{pct.toFixed(1)}%)</span> : null}
            </span>
          ) : null}
          <span className="text-text-tertiary">
            {shown ? shortDate(shown.label) : hasChart ? RANGE_WORDS[range] : "Cash + investments − credit cards"}
          </span>
        </div>
        {saleSummary && (
          <div className="mt-4 border-t border-border-subtle pt-3">
            <dl className="grid grid-cols-2 gap-2">
              {([["After-tax net worth", saleSummary.totals?.afterTax],
                ["Spendable cash", saleSummary.totals?.spendable]] as const).map(([label, amount]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-caption text-text-secondary">{label}</dt>
                  <dd className="mt-1 font-semibold tracking-tight text-text-primary" style={{ fontSize: "clamp(0.85rem, 4.3cqi, 1.45rem)" }}>
                    {!showBalances ? "••••••" : amount == null ? "—" : <Money value={amount} currency={baseCurrency} />}
                  </dd>
                </div>
              ))}
            </dl>
            <Link className="mt-2 flex min-h-9 items-center text-caption text-accent hover:underline"
              href={(saleSummary.setup ? saleSummary.settingsHref : saleSummary.stocksHref) as never}>
              {saleSummary.setup ? "Review ESP tax settings" : !saleSummary.totals ? "Waiting for ESP prices or exchange rates" :
                "Today’s estimate · Cash accounts + ESP after tax"} →
            </Link>
          </div>
        )}
        {/* Fixed height, so the chart never moves under a finger while scrubbing. */}
        {hasChart ? (
          <div className="mt-1.5 h-10 overflow-hidden text-footnote text-text-secondary sm:h-5" aria-live="polite">
            {why && showBalances && Math.abs(why.change) >= 0.5 ? (
              <p className="flex flex-wrap gap-x-3 gap-y-0.5">
            <span className="font-medium text-text-primary">
              {why.change >= 0 ? "Up" : "Down"} <Money value={Math.abs(why.change)} currency={baseCurrency} animate={false} /> {why.when}
            </span>
            {why.items.map((d, i) => (
              <span key={i} className="max-w-[16rem] truncate">
                {d.label} <Money value={d.amount} currency={baseCurrency} signed animate={false} />
              </span>
            ))}
            {Math.abs(why.rest) >= 0.5 ? (
              <span>
                {why.priced ? "Other" : why.items.length ? "Prices and other" : "Prices and snapshots"} <Money value={why.rest} currency={baseCurrency} signed animate={false} />
              </span>
            ) : null}
              </p>
            ) : (
              <p className="text-text-tertiary">
                {shown ? (prev ? "No change that day" : "Start of the range") : anchored ? "Snapshots + ledger · Drag to explore" : "Ledger estimate · Drag to explore"}
              </p>
            )}
          </div>
        ) : null}
        {missingNote ? <p className="mt-2 text-footnote text-caution">{missingNote}</p> : null}
      </div>

      {hasChart ? (
        <div className="mt-auto pt-2 sm:pt-5">
          <TrendChart
            key={range}
            data={points}
            height={160}
            onScrub={setScrub}
            label={chartLabel}
            formatValue={showBalances ? (v) => formatMoneyCompact(v, baseCurrency) : undefined}
            color={up ? "var(--status-positive)" : "var(--status-negative)"}
            className="rounded-none"
          />
          <div className="flex justify-between px-[7px] pb-1 pt-1.5 text-caption tabular-nums text-text-tertiary" aria-hidden>
            <span>{axisDate(points[0].label, range)}</span>
            <span>{axisDate(points[Math.floor((points.length - 1) / 2)].label, range)}</span>
            <span>Today</span>
          </div>
        </div>
      ) : showRanges ? (
        <div className="mt-auto flex h-[160px] items-center justify-center pt-5 text-subhead text-text-tertiary">
          No history for {RANGE_WORDS[range]}
        </div>
      ) : (
        <div className="mt-auto" />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle px-5 py-3 sm:px-7">
        {showRanges ? (
          <SegmentedControl<Range>
            label="Chart range"
            size="sm"
            value={range}
            onChange={(next) => { setRange(next); setScrub(null); }}
            options={(Object.keys(RANGE_DAYS) as Range[]).map((r) => ({ value: r, label: r }))}
          />
        ) : (
          <span className="text-footnote text-text-tertiary">Cash + investments − credit cards</span>
        )}
        <div className="flex items-center gap-3">
          <Link href={reportsHref as never} className="text-footnote font-semibold text-accent hover:underline">
            View reports
          </Link>
        </div>
      </div>
    </Surface>
  );
}
