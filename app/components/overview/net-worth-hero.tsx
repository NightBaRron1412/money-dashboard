"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, BarChart3, LineChart, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { WorthBreakdown } from "./worth-breakdown";
import { CompanyMark } from "../company-mark";
import { Money, SegmentedControl, Skeleton, Surface, TrendChart, type TrendPoint } from "../ds";
import { useBalanceVisibility } from "../../balance-visibility-provider";
import { convertCurrency } from "@/lib/money/fx";
import { formatMoneyCompact, formatMoney } from "@/lib/money/format";
import type {
  Account,
  CreditCard,
  CreditCardCharge,
  CreditCardPayment,
  CurrencyCode,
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
    fetch(`/api/stocks/history?symbols=${encodeURIComponent(symbols)}&range=1y`, { signal: AbortSignal.timeout(15000) })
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
    afterTax: number | null;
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
  // Hold the chart's space until its data is here, so nothing below it moves.
  const waiting = pending || historyPending;
  const [details, setDetails] = React.useState<React.ComponentProps<typeof WorthBreakdown>["data"] | null>(null);
  const [bars, setBars] = React.useState(false);
  const [range, setRange] = React.useState<Range>("3M");
  const [pinned, setPinned] = React.useState<number | null>(null);
  const [hover, setScrub] = React.useState<number | null>(null);
  const scrub = pinned ?? hover;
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
    return slice.map((p) => ({ label: p.date, value: p.value }));
  }, [full, range]);
  const anchored = (full?.anchors ?? 0) > 0;
  const fullDays = React.useMemo(() => (full ? full.points.map((p) => p.date) : []), [full]);

  const hasChart = !pending && points.length >= 2;
  const hasHistory = ledger.accounts.length > 0 || snapshots.length > 0;
  const showRanges = !pending && hasHistory;
  const shown = hasChart && scrub != null ? points[scrub] : null;
  const prev = shown && scrub != null && scrub > 0 ? points[scrub - 1] : null;
  const explain = React.useCallback((from: string, to: string, change: number) => {
    return explainChange({
      from: from,
      to: to,
      change,
      toBase: (amount, from) => convertCurrency(amount, from, baseCurrency, fx),
      transactions: ledger.transactions,
      creditCardCharges: ledger.creditCardCharges,
      creditCards: ledger.creditCards,
      investingAccountIds: new Set(ledger.accounts.filter((a) => a.type === "investing").map((a) => a.id)),
      holdings: full ? { days: fullDays, bySymbol: full.bySymbol } : undefined,
    });
  }, [baseCurrency, fx, ledger, full, fullDays]);

  // While scrubbing, say what moved the line since the previous point.
  const why = React.useMemo(() => {
    if (!shown || !prev) return null;
    const change = shown.value - prev.value;
    const { drivers, other } = explain(prev.label, shown.label, change);
    const items = drivers.slice(0, 2);
    const rest = drivers.slice(2).reduce((s, d) => s + d.amount, 0) + other;
    const gap = (Date.parse(`${shown.label}T00:00:00Z`) - Date.parse(`${prev.label}T00:00:00Z`)) / 86_400_000;
    const when = gap <= 1 ? "that day" : `since ${shortDate(prev.label).replace(/, \d{4}$/, "")}`;
    const priced = drivers.some((d) => d.kind === "price");
    return { change, items, rest, when, priced };
  }, [shown, prev, explain]);
  const value = shown ? shown.value : netWorth;
  const first = hasChart ? points[0].value : 0;
  const change = hasChart ? value - first : 0;
  const pct = hasChart && Math.abs(first) > 0.005 ? (change / Math.abs(first)) * 100 : null;
  const up = change >= 0;

  const chartLabel = hasChart && showBalances
    ? `Net worth over ${RANGE_WORDS[range]}, ${up ? "up" : "down"} ${pct != null ? `${Math.abs(pct).toFixed(1)}%` : ""}. Use arrow keys to read each day, Enter to pin and Escape to clear.`
    : "Net worth";

  return (
    <Surface padding="none" className="money-worth-surface flex h-full flex-col overflow-hidden">
      <div className="px-5 pt-5 sm:px-7 sm:pt-7">
        <div className="flex items-center justify-between gap-2">
          <p className="text-subhead font-medium text-text-secondary">{shown ? <><span className="worth-date-prefix">Net worth on </span>{shortDate(shown.label)}</> : "Total net worth"}</p>
          {waiting ? <div aria-hidden className="worth-modes invisible"><span className="block h-10 w-[84px]" /></div> : hasChart && (
            <div className="worth-modes" role="group" aria-label="Net worth chart style">
              {[false, true].map((mode) => {
                const Icon = mode ? BarChart3 : LineChart;
                return (
                  <button key={String(mode)} type="button" aria-pressed={bars === mode}
                    aria-label={mode ? "Bar chart" : "Line chart"}
                    onClick={() => { setBars(mode); setScrub(null); setPinned(null); }}>
                    <Icon size={18} aria-hidden />
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div className="mt-1.5 font-display text-[clamp(2.5rem,6vw,4rem)] font-semibold leading-[1.05] tracking-[-0.035em] text-text-primary">
          {pending ? (
            <span className="flex h-[1.52em] items-center"><Skeleton className="h-[0.8em] w-64 max-w-full rounded-tile" /></span>
          ) : (
            <Money value={value} currency={baseCurrency} animate={shown ? "instant" : true} approximate={approximate && !shown} />
          )}
        </div>
        <div className="worth-change mt-2 flex min-h-[22px] flex-wrap items-center gap-x-2 gap-y-1 text-subhead">
          {hasChart && showBalances ? (
            <button type="button" aria-label="Explain net worth change" aria-haspopup="dialog"
              onClick={() => {
                const from = points[0].label;
                const to = (shown ?? points[points.length - 1]).label;
                setDetails({ start: shortDate(from), end: shortDate(to), change, ...explain(from, to, change) });
              }}
              className={cn("worth-explain inline-flex items-center gap-1 font-semibold tabular-nums", up ? "text-positive" : "text-negative")}>
              {up ? <ArrowUpRight className="h-4 w-4" aria-hidden /> : <ArrowDownRight className="h-4 w-4" aria-hidden />}
              <Money value={change} currency={baseCurrency} signed animate={false} />
              {pct != null ? <span>({up ? "+" : ""}{pct.toFixed(1)}%)</span> : null}
              <ChevronRight size={14} aria-hidden />
            </button>
          ) : waiting && showBalances ? <Skeleton className="h-10 w-48 !rounded-full" /> : null}
          <span className="text-text-tertiary">
            {shown ? "Since " + shortDate(points[0].label).replace(/, \d{4}$/, "") : hasChart || waiting ? RANGE_WORDS[range].replace("the past ", "Past ") : "Cash + investments − credit cards"}
          </span>
        </div>
        {(hasChart || waiting || saleSummary) && (
          <div className="worth-context mt-3 grid min-w-0 border-t border-border-subtle pt-2">
            <div className={cn("col-start-1 row-start-1 flex min-w-0 flex-col justify-center gap-2", shown && "invisible")}>
              {saleSummary ? (
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <dl>
                    <dt className="text-caption text-text-secondary">After-tax net worth</dt>
                    <dd className="mt-1 text-headline font-semibold tracking-tight text-text-primary">
                      {!showBalances ? "••••••" : saleSummary.afterTax == null ? "—" :
                        <Money value={saleSummary.afterTax} currency={baseCurrency} />}
                    </dd>
                  </dl>
                  <Link prefetch={false} className="flex min-h-11 items-center text-footnote text-accent hover:underline"
                    href={(saleSummary.setup ? saleSummary.settingsHref : saleSummary.stocksHref) as never}>
                    {saleSummary.setup ? "Set up estimate" : saleSummary.afterTax == null
                      ? "Waiting for prices or exchange rates" : "Sale estimate"} →
                  </Link>
                </div>
              ) : waiting ? <Skeleton className="h-5 w-48 max-w-full" /> : hasChart && (
                <div className="flex flex-wrap justify-between gap-1 text-subhead">
                  <span className="text-text-secondary">Range start · {shortDate(points[0].label)}</span>
                  <Money value={first} currency={baseCurrency} animate={false} />
                </div>
              )}
              {(hasChart || waiting) && <p className="text-footnote text-text-tertiary">
                {waiting ? "Loading history" : anchored ? "Snapshots + ledger" : "Ledger estimate"}{waiting ? "" : " · Tap or drag to explore"}
              </p>}
            </div>
            {/* Share the same space so selecting a day never moves the chart. */}
            {shown && (
              <div className="worth-day col-start-1 row-start-1 self-center text-footnote text-text-secondary" aria-live="polite">
                {why && showBalances && Math.abs(why.change) >= 0.5 ? (
                  <dl>
                    <div className="font-semibold text-text-primary">
                      <dt>Change {why.when}</dt>
                      <dd><Money value={why.change} currency={baseCurrency} signed animate={false} /></dd>
                    </div>
                    {why.items.map((d, i) => (
                      <div key={i}>
                        <dt title={d.label}>
                          <CompanyMark name={d.kind === "price" ? d.label.replace(/ shares$/, "") : d.label}
                            kind={d.kind === "price" ? "stock" : "merchant"} size={16} />
                          <span className="truncate">{d.label}</span>
                        </dt>
                        <dd><Money value={d.amount} currency={baseCurrency} signed animate={false} /></dd>
                      </div>
                    ))}
                    {Math.abs(why.rest) >= 0.5 && (
                      <div>
                        <dt>{why.priced ? "Other" : why.items.length ? "Prices and other" : "Prices and snapshots"}</dt>
                        <dd><Money value={why.rest} currency={baseCurrency} signed animate={false} /></dd>
                      </div>
                    )}
                  </dl>
                ) : <p>{!showBalances ? "Balances hidden" : prev ? "No significant change that day" : "Start of the range"}</p>}
              </div>
            )}
          </div>
        )}
        {full?.heldFlat.length ? (
          <p className="mt-2 text-caption text-text-secondary [overflow-wrap:anywhere]">
            Price history unavailable for {full.heldFlat.join(", ")}. The chart uses today’s price throughout for these holdings.
          </p>
        ) : null}
        {missingNote ? <p className="mt-2 text-footnote text-caution">{missingNote}</p> : null}
      </div>

      {waiting ? (
        <div className="mt-auto px-3 pt-3 sm:px-5" aria-hidden>
          <Skeleton className="h-[150px] w-full rounded-tile" />
          <div className="h-11" />
        </div>
      ) : hasChart ? (
        <div className="mt-auto px-3 pt-3 sm:px-5">
          <TrendChart
            key={range + bars}
            bars={bars}
            tooltip={showBalances ? (point) => formatMoney(point.value, baseCurrency) : undefined}
            smoothing={range === "1M" ? 0 : range === "3M" ? 2 : 3}
            data={points}
            height={150}
            onScrub={setScrub}
            onPin={setPinned}
            pinned={pinned}
            label={chartLabel}
            formatValue={showBalances ? (v) => (bars ? formatMoney : formatMoneyCompact)(v, baseCurrency) : undefined}
            color={points[points.length - 1].value >= first ? "var(--status-positive)" : "var(--status-negative)"}
            className="rounded-none"
          />
          {pinned != null && shown ? (
            <div className="worth-navigation" role="group" aria-label="Selected day"
              onKeyDown={e => { if (e.key === "Escape") setPinned(null); }}>
              <button type="button" aria-label="Previous day" disabled={pinned === 0} onClick={() => setPinned(pinned - 1)}><ChevronLeft size={18} /></button>
              <time dateTime={shown.label} aria-live="polite">{shortDate(shown.label)}</time>
              <button type="button" aria-label="Next day" disabled={pinned === points.length - 1} onClick={() => setPinned(pinned + 1)}><ChevronRight size={18} /></button>
              <button type="button" onClick={() => setPinned(null)}>Done</button>
            </div>
          ) : (
            <div className="flex h-11 items-center justify-between px-[7px] text-caption tabular-nums text-text-tertiary" aria-hidden>
              <span>{axisDate(points[0].label, range)}</span>
              <span>{axisDate(points[Math.floor((points.length - 1) / 2)].label, range)}</span>
              <span>Today</span>
            </div>
          )}
        </div>
      ) : showRanges ? (
        <div className="mt-auto flex h-[160px] items-center justify-center pt-5 text-subhead text-text-tertiary">
          No history for {RANGE_WORDS[range]}
        </div>
      ) : (
        <div className="mt-auto" />
      )}

      <div className="worth-footer flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-7">
        {showRanges || waiting ? (
          <SegmentedControl<Range>
            label="Chart range"
            size="sm"
            value={range}
            onChange={(next) => { setRange(next); setScrub(null); setPinned(null); }}
            options={(Object.keys(RANGE_DAYS) as Range[]).map((r) => ({ value: r, label: r }))}
          />
        ) : (
          <span className="text-footnote text-text-tertiary">Cash + investments − credit cards</span>
        )}
        <div className="flex items-center gap-3">
          <Link prefetch={false} href={reportsHref as never} className="inline-flex min-h-11 items-center text-footnote font-semibold text-accent hover:underline">
            Reports →
          </Link>
        </div>
      </div>
      {details && showBalances && <WorthBreakdown data={details} close={() => setDetails(null)} currency={baseCurrency} />}
    </Surface>
  );
}
