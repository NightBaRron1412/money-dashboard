"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Money, SegmentedControl, Skeleton, Surface, TrendChart, type TrendPoint } from "../ds";
import { useBalanceVisibility } from "../../balance-visibility-provider";
import { convertCurrency } from "@/lib/money/fx";
import type { CurrencyCode, NetWorthSnapshot, Transaction } from "@/lib/money/database.types";
import type { FxRates } from "@/lib/money/fx";

type Range = "1M" | "3M" | "6M" | "1Y";
const RANGE_DAYS: Record<Range, number> = { "1M": 30, "3M": 91, "6M": 182, "1Y": 365 };
const RANGE_WORDS: Record<Range, string> = { "1M": "the past month", "3M": "the past 3 months", "6M": "the past 6 months", "1Y": "the past year" };

const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const shortDate = (key: string) =>
  new Date(`${key}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/**
 * Daily net worth for the range. Uses saved snapshots when there are enough of
 * them; otherwise walks back from today's figure through income and expenses,
 * so the line shows cash flow with investments held at today's value.
 */
function useHistory({
  range,
  today,
  current,
  snapshots,
  transactions,
  baseCurrency,
  fx,
}: {
  range: Range;
  today: string;
  current: number;
  snapshots: NetWorthSnapshot[];
  transactions: Transaction[];
  baseCurrency: CurrencyCode;
  fx: FxRates;
}) {
  return React.useMemo(() => {
    const days = RANGE_DAYS[range];
    const end = new Date(`${today}T00:00:00Z`);
    const start = new Date(end);
    start.setUTCDate(start.getUTCDate() - days);
    const startKey = dayKey(start);

    const inRange = snapshots.filter((s) => s.date >= startKey && s.date < today).sort((a, b) => a.date.localeCompare(b.date));
    if (inRange.length >= 7) {
      const points: TrendPoint[] = inRange.map((s) => ({ label: s.date, value: convertCurrency(s.total_base, s.base_currency, baseCurrency, fx) }));
      points.push({ label: today, value: current });
      return { points, estimated: false };
    }

    const netByDay = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.date <= startKey || tx.date > today) continue;
      if (tx.type !== "income" && tx.type !== "expense") continue;
      const amount = convertCurrency(tx.amount, tx.currency, baseCurrency, fx);
      netByDay.set(tx.date, (netByDay.get(tx.date) ?? 0) + (tx.type === "income" ? amount : -amount));
    }
    if (netByDay.size === 0) return { points: [] as TrendPoint[], estimated: true };

    const points: TrendPoint[] = [];
    let value = current;
    const cursor = new Date(end);
    for (let i = 0; i <= days; i++) {
      const key = dayKey(cursor);
      points.push({ label: key, value });
      // Undo this day's flows to get the evening before.
      value -= netByDay.get(key) ?? 0;
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    }
    points.reverse();
    // Keep the line readable: about 120 points at most.
    const step = Math.ceil(points.length / 120);
    const thinned = step > 1 ? points.filter((_, i) => i % step === 0 || i === points.length - 1) : points;
    return { points: thinned, estimated: true };
  }, [range, today, current, snapshots, transactions, baseCurrency, fx]);
}

export function NetWorthHero({
  netWorth,
  baseCurrency,
  approximate,
  pending,
  missingNote,
  snapshots,
  transactions,
  fx,
  today,
  reportsHref,
}: {
  netWorth: number;
  baseCurrency: CurrencyCode;
  approximate: boolean;
  pending: boolean;
  missingNote?: string;
  snapshots: NetWorthSnapshot[];
  transactions: Transaction[];
  fx: FxRates;
  today: string;
  reportsHref: string;
}) {
  const { showBalances } = useBalanceVisibility();
  const [range, setRange] = React.useState<Range>("3M");
  const [scrub, setScrub] = React.useState<number | null>(null);
  const { points, estimated } = useHistory({ range, today, current: netWorth, snapshots, transactions, baseCurrency, fx });

  const hasChart = !pending && points.length >= 2;
  // The range control stays whenever there is history in any range, so picking
  // an empty range never strands the user without a way back.
  const hasHistory = React.useMemo(
    () => snapshots.length > 0 || transactions.some((tx) => tx.type === "income" || tx.type === "expense"),
    [snapshots, transactions]
  );
  const showRanges = !pending && hasHistory;
  const shown = hasChart && scrub != null ? points[scrub] : null;
  const value = shown ? shown.value : netWorth;
  const first = hasChart ? points[0].value : 0;
  const change = hasChart ? value - first : 0;
  const pct = hasChart && Math.abs(first) > 0.005 ? (change / Math.abs(first)) * 100 : null;
  const up = change >= 0;

  const chartLabel = hasChart
    ? `Net worth over ${RANGE_WORDS[range]}, ${up ? "up" : "down"} ${pct != null ? `${Math.abs(pct).toFixed(1)}%` : ""}. Use arrow keys to read each day.`
    : "Net worth";

  return (
    <Surface padding="none" className="flex h-full flex-col overflow-hidden">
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
        {missingNote ? <p className="mt-2 text-footnote text-caution">{missingNote}</p> : null}
      </div>

      {hasChart ? (
        <div className="mt-auto pt-5">
          <TrendChart
            data={points}
            height={200}
            onScrub={setScrub}
            label={chartLabel}
            color={up ? "var(--status-positive)" : "var(--status-negative)"}
            className="rounded-none"
          />
        </div>
      ) : showRanges ? (
        <div className="mt-auto flex h-[200px] items-center justify-center pt-5 text-subhead text-text-tertiary">
          No income or spending in {RANGE_WORDS[range]}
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
          {hasChart && estimated ? <span className="hidden text-footnote text-text-tertiary sm:inline">From income and expenses</span> : null}
          <Link href={reportsHref as never} className="text-footnote font-semibold text-accent hover:underline">
            View reports
          </Link>
        </div>
      </div>
    </Surface>
  );
}
