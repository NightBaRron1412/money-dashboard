"use client";

import { RatesNotice } from "../components/rates-notice";
import { useEffect, useState, useMemo } from "react";
import { useSharedMonth } from "../hooks/use-shared-month";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMoneyData } from "../hooks/use-money-data";
import { useMoneyFx } from "../hooks/use-money-fx";
import {
  PageHeader,
  formatMoney,
  formatMoneyCompact,
  HIDDEN_BALANCE,
  EmptyState,
  nowEST,
  PageSkeleton,
  PageLoadError,
} from "../components/money-ui";
import { BarChart3, ChevronRight } from "lucide-react";
import { useBalanceVisibility } from "../balance-visibility-provider";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  AreaChart,
  Area,
} from "recharts";
import { ChartTooltip, Meter, Money, SegmentedControl, Select, StatTile, Stagger, Surface, chartAxis, chartCursor, chartGrid } from "../components/ds";
import { cn } from "@/lib/utils";
import type { CurrencyCode } from "@/lib/money/database.types";
import { convertCurrency } from "@/lib/money/fx";
import { isIncludedInMonthlyTotals, monthlyAmount } from "@/lib/money/transaction-filters";

const HIDDEN = "••••••";

const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

type View = "month" | "year" | "all";

export function ReportsContent() {
  const { transactions, settings, loading, error: loadError, refresh } = useMoneyData({ scope: "reports" });
  const { fx, ready: fxReady } = useMoneyFx();
  const { showBalances } = useBalanceVisibility();
  const baseCurrency: CurrencyCode = settings?.base_currency ?? "CAD";
  const m = (v: number) => (showBalances ? formatMoney(v, baseCurrency) : HIDDEN_BALANCE);

  const base = usePathname().startsWith("/demo") ? "/demo" : "";
  const today = nowEST();
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth(); // 0-indexed

  const [view, setView] = useState<View>("year");
  const [selectedYear, setSelectedYear] = useState(currentYear.toString());
  const thisMonth = `${currentYear}-${String(currentMonth + 1).padStart(2, "0")}`;
  const [sharedMonth, setSharedMonth] = useSharedMonth();
  const selectedMonth = sharedMonth || thisMonth;
  const setSelectedMonth = setSharedMonth;
  // Arriving with a month chosen elsewhere (Expenses, Credit cards) opens the month view.
  useEffect(() => {
    if (sharedMonth) setView("month");
  }, [sharedMonth]);

  /* ---------------------------------------------------------------- */
  /*  Available years & months                                        */
  /* ---------------------------------------------------------------- */
  const years = useMemo(() => {
    const set = new Set<string>();
    for (const tx of transactions) set.add(tx.date.slice(0, 4));
    if (!set.has(currentYear.toString())) set.add(currentYear.toString());
    return Array.from(set).sort().reverse();
  }, [transactions, currentYear]);

  const months = useMemo(() => {
    const set = new Set<string>();
    for (const tx of transactions) set.add(tx.date.slice(0, 7));
    if (!set.has(selectedMonth)) set.add(selectedMonth);
    return Array.from(set).sort().reverse();
  }, [transactions, selectedMonth]);

  /* ---------------------------------------------------------------- */
  /*  Filtered transactions                                           */
  /* ---------------------------------------------------------------- */
  const filteredTxs = useMemo(() => {
    return transactions.filter((tx) => {
      if (tx.type === "transfer" || !isIncludedInMonthlyTotals(tx)) return false;
      if (view === "month") return tx.date.startsWith(selectedMonth);
      if (view === "year") return tx.date.startsWith(selectedYear);
      return true; // all time
    });
  }, [transactions, view, selectedYear, selectedMonth]);

  /* ---------------------------------------------------------------- */
  /*  Chart data                                                      */
  /* ---------------------------------------------------------------- */
  const chartData = useMemo(() => {
    const map: Record<string, { income: number; expenses: number }> = {};

    if (view === "month") {
      // Daily breakdown for selected month
      for (const tx of filteredTxs) {
        const day = tx.date.slice(8, 10); // DD
        if (!map[day]) map[day] = { income: 0, expenses: 0 };
        const amt = convertCurrency(monthlyAmount(tx), tx.currency, baseCurrency, fx);
        if (tx.type === "income") map[day].income += amt;
        if (tx.type === "expense") map[day].expenses += amt;
      }
    } else if (view === "year") {
      // Months from the first with data up to today (never future months), so
      // empty history and the rest of this year don't read as 0% savings.
      const dataMonths = filteredTxs.map((tx) => parseInt(tx.date.slice(5, 7), 10) - 1);
      const last = selectedYear === String(currentYear) ? currentMonth : 11;
      const first = dataMonths.length ? Math.min(...dataMonths) : last;
      for (let i = first; i <= last; i++) {
        map[String(i).padStart(2, "0")] = { income: 0, expenses: 0 };
      }
      for (const tx of filteredTxs) {
        const monthIdx = String(parseInt(tx.date.slice(5, 7), 10) - 1).padStart(2, "0");
        if (!map[monthIdx]) map[monthIdx] = { income: 0, expenses: 0 };
        const amt = convertCurrency(monthlyAmount(tx), tx.currency, baseCurrency, fx);
        if (tx.type === "income") map[monthIdx].income += amt;
        if (tx.type === "expense") map[monthIdx].expenses += amt;
      }
    } else {
      // Year-by-year for all time
      for (const tx of filteredTxs) {
        const yr = tx.date.slice(0, 4);
        if (!map[yr]) map[yr] = { income: 0, expenses: 0 };
        const amt = convertCurrency(monthlyAmount(tx), tx.currency, baseCurrency, fx);
        if (tx.type === "income") map[yr].income += amt;
        if (tx.type === "expense") map[yr].expenses += amt;
      }
    }

    return Object.entries(map)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, values]) => {
        const savings = values.income - values.expenses;
        // No income means no rate, not 0%: the chart leaves a gap.
        const savingsRate =
          values.income > 0 ? Math.round((savings / values.income) * 100) : null;
        let label: string;
        if (view === "month") {
          label = key; // day number
        } else if (view === "year") {
          label = MONTH_NAMES[parseInt(key, 10)] ?? key;
        } else {
          label = key; // year
        }
        return { period: label, ...values, savings, savingsRate };
      });
  }, [filteredTxs, view, baseCurrency, fx, selectedYear, currentYear, currentMonth]);

  /* ---------------------------------------------------------------- */
  /*  Top spending categories                                         */
  /* ---------------------------------------------------------------- */
  const topCategories = useMemo(() => {
    const map: Record<string, number> = {};
    for (const tx of filteredTxs) {
      if (tx.type !== "expense") continue;
      const cat = tx.category || "Other";
      map[cat] = (map[cat] || 0) + convertCurrency(monthlyAmount(tx), tx.currency, baseCurrency, fx);
    }
    return Object.entries(map)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 8)
      .map(([name, amount]) => ({ name, amount }));
  }, [filteredTxs, baseCurrency, fx]);

  /* ---------------------------------------------------------------- */
  /*  Summary stats                                                   */
  /* ---------------------------------------------------------------- */
  const totalIncome = chartData.reduce((s, d) => s + d.income, 0);
  const totalExpenses = chartData.reduce((s, d) => s + d.expenses, 0);
  const totalSavings = totalIncome - totalExpenses;
  const avgSavingsRate =
    totalIncome > 0 ? Math.round((totalSavings / totalIncome) * 100) : 0;

  const periodLabel =
    view === "month"
      ? MONTH_NAMES[parseInt(selectedMonth.slice(5, 7), 10) - 1] +
        " " +
        selectedMonth.slice(0, 4)
      : view === "year"
        ? selectedYear
        : "All time";

  /* ---------------------------------------------------------------- */
  /*  Render                                                          */
  /* ---------------------------------------------------------------- */
  if (loadError) return <PageLoadError retry={refresh} />;
  if (loading || !fxReady) {
    return (
      <PageSkeleton />
    );
  }

  if (transactions.length === 0) {
    return (
      <>
        <PageHeader title="Reports" quiet description="How income, spending and savings changed. Tap a category to see its expenses." />
        <EmptyState
          icon={<BarChart3 className="h-6 w-6" />}
          title="No data yet"
          description="Add some transactions to see your financial reports"
        />
      </>
    );
  }

  const tooltipFormat = (v: number) => (showBalances ? formatMoney(v, baseCurrency) : HIDDEN);
  const picker =
    view === "month" ? (
      <Select aria-label="Month" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)} className="h-9 w-auto min-w-[7.5rem] text-footnote">
        {months.map((mo) => {
          const [yr, mm] = mo.split("-");
          return (
            <option key={mo} value={mo}>
              {MONTH_NAMES[parseInt(mm, 10) - 1]} {yr}
            </option>
          );
        })}
      </Select>
    ) : view === "year" ? (
      <Select aria-label="Year" value={selectedYear} onChange={(e) => setSelectedYear(e.target.value)} className="h-9 w-auto min-w-[5.5rem] text-footnote">
        {years.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </Select>
    ) : null;

  return (
    <>
      <div data-tour="reports-header">
        <PageHeader
          title="Reports" quiet
          description="How income, spending and savings changed. Tap a category to see its expenses."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <SegmentedControl
                label="Report period"
                size="sm"
                value={view}
                onChange={setView}
                options={[
                  { value: "month", label: "Monthly" },
                  { value: "year", label: "Yearly" },
                  { value: "all", label: "All time" },
                ]}
              />
              {picker}
            </div>
          }
        />
        <RatesNotice fx={fx} base={baseCurrency} currencies={transactions.map((x) => x.currency)} />
      </div>

      <Stagger className="report-totals grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatTile label={`Income, ${periodLabel}`} value={<Money value={totalIncome} currency={baseCurrency} />} />
        <StatTile label={`Spending, ${periodLabel}`} value={<Money value={totalExpenses} currency={baseCurrency} />} />
        <StatTile
          label="Net savings"
          value={<Money value={totalSavings} currency={baseCurrency} />}
          tone={totalSavings < 0 ? "negative" : undefined}
        />
        <StatTile label="Savings rate" value={showBalances ? `${avgSavingsRate}%` : HIDDEN_BALANCE} detail={totalIncome > 0 ? "of income kept" : "No income yet"} />
      </Stagger>

      {chartData.length > 0 && (
        <Surface className="mt-4 sm:mt-6">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <h2 className="font-display text-headline text-text-primary">Income and spending</h2>
            <div className="flex items-center gap-4 text-footnote text-text-secondary">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-positive" aria-hidden />Income</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-text-primary/25" aria-hidden />Spending</span>
            </div>
          </div>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={chartData} barGap={4} barCategoryGap="28%" margin={{ left: 0, right: 0, top: 4, bottom: 0 }}>
              <CartesianGrid {...chartGrid} />
              <XAxis dataKey="period" {...chartAxis} />
              <YAxis
                {...chartAxis}
                width={76}
                tickFormatter={(v) => (showBalances ? formatMoneyCompact(Number(v ?? 0), baseCurrency) : HIDDEN)}
              />
              <Tooltip cursor={{ fill: "var(--bg-elevated)", radius: 8 } as never} content={<ChartTooltip format={tooltipFormat} />} />
              <Bar dataKey="income" name="Income" fill="var(--status-positive)" radius={[6, 6, 6, 6]} maxBarSize={36} />
              <Bar dataKey="expenses" name="Spending" fill="color-mix(in srgb, var(--text-primary) 25%, transparent)" radius={[6, 6, 6, 6]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        </Surface>
      )}

      {chartData.length > 1 && view !== "month" && (
        <Surface className="mt-4 sm:mt-6">
          <h2 className="mb-4 font-display text-headline text-text-primary">Savings rate</h2>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={chartData} margin={{ left: 0, right: 8, top: 4, bottom: 0 }}>
              <defs>
                <linearGradient id="reports-rate-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.18} />
                  <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid {...chartGrid} />
              <XAxis dataKey="period" {...chartAxis} />
              <YAxis {...chartAxis} width={52} domain={[0, 100]} ticks={[0, 50, 100]} tickFormatter={(v) => (showBalances ? `${v}%` : HIDDEN)} />
              <Tooltip cursor={chartCursor} content={<ChartTooltip format={(v) => (showBalances ? `${v}%` : HIDDEN)} />} />
              <Area
                type="monotone"
                dataKey="savingsRate"
                name="Savings rate"
                stroke="var(--accent)"
                strokeWidth={2.25}
                fill="url(#reports-rate-fill)"
                dot={false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--bg-secondary)", fill: "var(--accent)" }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </Surface>
      )}

      <Surface className="mt-4 sm:mt-6" padding="none">
        <div className="px-5 pt-5 sm:px-6 sm:pt-6">
          <h2 className="font-display text-headline text-text-primary">Where it went</h2>
          <p className="mt-0.5 text-footnote text-text-secondary">Top categories, {periodLabel}</p>
        </div>
        {topCategories.length === 0 ? (
          <p className="px-5 pb-5 pt-3 text-subhead text-text-secondary sm:px-6">No spending in this period.</p>
        ) : (
          <ul className="px-2 pb-2 pt-2 sm:px-3 sm:pb-3">
            {topCategories.map(({ name, amount }) => {
              const maxAmt = topCategories[0]?.amount || 1;
              const share = totalExpenses > 0 ? Math.round((amount / totalExpenses) * 100) : 0;
              return (
                <li key={name}>
                  <Link
                    href={`${base}/expenses?${new URLSearchParams({ category: name, month: view === "month" ? selectedMonth : "" })}` as never}
                    className="group flex items-center gap-3 rounded-tile px-3 py-2.5 transition-colors duration-pop hover:bg-bg-elevated focus-visible:bg-bg-elevated"
                    aria-label={`See ${name} expenses for ${periodLabel}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="mb-1.5 flex items-baseline justify-between gap-3">
                        <span className="truncate text-subhead font-medium text-text-primary">{name}</span>
                        <span className="shrink-0 text-subhead tabular-nums text-text-primary">
                          <Money value={amount} currency={baseCurrency} animate={false} />
                          <span className="ml-2 text-footnote text-text-tertiary">{showBalances ? (share < 1 && amount > 0 ? "<1%" : `${share}%`) : ""}</span>
                        </span>
                      </div>
                      <Meter value={amount / maxAmt} label={`${name}, ${share}% of spending`} />
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-text-tertiary transition-transform duration-pop group-hover:translate-x-0.5" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Surface>

      <Surface className="mt-4 overflow-hidden sm:mt-6" padding="none">
        <div className="period-breakdown overflow-x-auto">
          <table className="w-full min-w-[520px] text-subhead [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap">
            <thead>
              <tr className="border-b border-border-subtle">
                <th scope="col" className="px-5 py-3 text-left text-footnote font-medium text-text-secondary">Period</th>
                <th scope="col" className="px-4 py-3 text-right text-footnote font-medium text-text-secondary">Income</th>
                <th scope="col" className="px-4 py-3 text-right text-footnote font-medium text-text-secondary">Spending</th>
                <th scope="col" className="px-4 py-3 text-right text-footnote font-medium text-text-secondary">Saved</th>
                <th scope="col" className="px-5 py-3 text-right text-footnote font-medium text-text-secondary">Rate</th>
              </tr>
            </thead>
            <tbody>
              {chartData.map((row) => (
                <tr key={row.period} className="border-b border-border-subtle last:border-0">
                  <td data-label="Period" className="px-5 py-3 font-medium text-text-primary">{row.period}</td>
                  <td data-label="Income" className="px-4 py-3 text-right tabular-nums text-text-primary">{m(row.income)}</td>
                  <td data-label="Spending" className="px-4 py-3 text-right tabular-nums text-text-secondary">{m(row.expenses)}</td>
                  <td data-label="Saved" className={cn("px-4 py-3 text-right font-semibold tabular-nums", row.savings >= 0 ? "text-positive" : "text-negative")}>{m(row.savings)}</td>
                  <td data-label="Rate" className="px-5 py-3 text-right tabular-nums text-text-secondary">
                    {row.savingsRate === null ? "None" : showBalances ? `${row.savingsRate}%` : HIDDEN_BALANCE}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Surface>
    </>
  );
}
