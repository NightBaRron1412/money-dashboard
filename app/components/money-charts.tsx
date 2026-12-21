"use client";

import { snapshotTotal } from "@/lib/money/net-worth";
import { useMemo } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  Legend,
} from "recharts";
import type { Transaction, CurrencyCode, NetWorthSnapshot } from "@/lib/money/database.types";
import type { FxRates } from "@/lib/money/fx";
import { getCategoryColorHex, HIDDEN_BALANCE, todayEST } from "./money-ui";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { convertCurrency } from "@/lib/money/fx";
import { isIncludedInMonthlyTotals, monthlyAmount } from "@/lib/money/transaction-filters";
import { format, parseISO } from "date-fns";
import { formatMoney, formatMoneyCompact } from "./money-ui";
import { useBalanceVisibility } from "../balance-visibility-provider";

const HIDDEN = "••••••";

const COLORS = [
  "#4f6edb",
  "#6581c3",
  "#d4875f",
  "#8072b2",
  "#c45f5f",
  "#789461",
  "#bc7297",
  "#478596",
  "#b66f7f",
  "#607a96",
];


const CHART_AXIS_COLOR = "var(--text-secondary)";
const CHART_GRID_COLOR = "color-mix(in srgb, var(--text-secondary) 18%, transparent)";
const CHART_TOOLTIP_BG = "var(--card-bg, var(--bg-secondary))";
const CHART_TOOLTIP_BORDER = "1px solid var(--border-subtle)";
const CHART_TOOLTIP_SHADOW = "0 16px 40px -20px rgba(0,0,0,0.38)";
const CHART_TOOLTIP_TEXT = "var(--text-primary)";
const CHART_TOOLTIP_LABEL = "var(--text-secondary)";
const CHART_CURSOR = "var(--bg-elevated)";

interface ChartsProps {
  baseCurrency: CurrencyCode;
  /** Server-captured daily snapshots — the only source the chart plots from. */
  netWorthSnapshots?: NetWorthSnapshot[];
}

/* ------------------------------------------------------------------ */
/*  Net Worth Over Time                                               */
/* ------------------------------------------------------------------ */
export function NetWorthChart({ baseCurrency, netWorthSnapshots }: ChartsProps) {
  const { showBalances } = useBalanceVisibility();
  const data = useMemo(() => {
    if (!netWorthSnapshots || netWorthSnapshots.length === 0) return [];
    const sorted = [...netWorthSnapshots].sort((a, b) => a.date.localeCompare(b.date));
    // Keep only the latest snapshot per calendar month so the chart shows
    // one point per month instead of one per daily capture.
    const latestPerMonth = new Map<string, typeof sorted[number]>();
    for (const s of sorted) {
      latestPerMonth.set(s.date.slice(0, 7), s);
    }
    return Array.from(latestPerMonth.values()).map((s) => ({
      month: format(parseISO(s.date), "MMM yyyy"),
      netWorth: Math.round(snapshotTotal(s)),
    }));
  }, [netWorthSnapshots]);

  if (data.length === 0) return <EmptyChart label="Collecting snapshots — check back tomorrow" />;

  return (
    <ChartCard title="Net worth over time">
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="2 8" stroke={CHART_GRID_COLOR} vertical={false} />
          <XAxis dataKey="month" tick={{ fontSize: 11, fill: CHART_AXIS_COLOR }} />
          <YAxis
            tick={{ fontSize: 11, fill: CHART_AXIS_COLOR }}
            tickFormatter={(v) => showBalances ? formatMoneyCompact(Number(v ?? 0), baseCurrency) : HIDDEN}
          />
          <Tooltip
            contentStyle={{
              background: CHART_TOOLTIP_BG,
              border: CHART_TOOLTIP_BORDER,
              borderRadius: 12,
              fontSize: 12,
              color: CHART_TOOLTIP_TEXT,
              boxShadow: CHART_TOOLTIP_SHADOW,
              backdropFilter: "blur(8px)",
            }}
            itemStyle={{ color: CHART_TOOLTIP_TEXT }}
            labelStyle={{ color: CHART_TOOLTIP_LABEL }}
            cursor={{ fill: CHART_CURSOR }}
            formatter={(value) => [showBalances ? formatMoney(Number(value ?? 0), baseCurrency) : HIDDEN, "Net worth"]}
          />
          <Line
            type="monotone"
            dataKey="netWorth"
            stroke="#4f6edb"
            strokeWidth={2}
            dot={{ fill: "#4f6edb", r: 3 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

/* ------------------------------------------------------------------ */
/*  Expenses By Category (Pie)                                        */
/* ------------------------------------------------------------------ */
export function ExpensesByCategoryChart({
  transactions,
  baseCurrency,
  fx,
}: {
  transactions: Transaction[];
  baseCurrency: CurrencyCode;
  fx: FxRates;
}) {
  const { showBalances } = useBalanceVisibility();
  const base = usePathname().startsWith("/demo") ? "/demo" : "";
  const month = todayEST().slice(0, 7);
  // A ranked list reads at any number of categories; a donut's labels collide.
  const data = useMemo(() => {
    const map: Record<string, number> = {};
    for (const tx of transactions) {
      if (tx.type !== "expense" || !isIncludedInMonthlyTotals(tx) || !tx.date.startsWith(month)) continue;
      const cat = tx.category || "Other";
      map[cat] = (map[cat] || 0) + convertCurrency(monthlyAmount(tx), tx.currency, baseCurrency, fx);
    }
    return Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .filter((d) => d.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [transactions, baseCurrency, fx, month]);

  if (data.length === 0) return <EmptyChart label="No spending this month yet" />;
  const total = data.reduce((s, d) => s + d.value, 0);
  const max = data[0].value;

  return (
    <ChartCard title="Spending by category, this month">
      <ul className="space-y-1">
        {data.map((d) => (
          <li key={d.name}>
            <Link
              href={`${base}/expenses?${new URLSearchParams({ category: d.name, month })}` as never}
              className="-mx-2 block rounded-xl px-2 py-2 transition-colors hover:bg-bg-elevated"
            >
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="flex min-w-0 items-center gap-2 text-text-primary">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: getCategoryColorHex(d.name) }} aria-hidden />
                  <span className="truncate">{d.name}</span>
                </span>
                <span className="shrink-0 tabular-nums text-text-primary">
                  {showBalances ? formatMoney(d.value, baseCurrency) : HIDDEN_BALANCE}
                  <span className="ml-2 inline-block w-10 text-right text-xs text-text-secondary">{((d.value / total) * 100).toFixed(0)}%</span>
                </span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-bg-elevated">
                <div className="h-full rounded-full" style={{ width: `${(d.value / max) * 100}%`, background: getCategoryColorHex(d.name) }} />
              </div>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-3 flex justify-between border-t border-border-subtle pt-3 text-sm">
        <span className="text-text-secondary">Total</span>
        <span className="font-medium tabular-nums text-text-primary">{showBalances ? formatMoney(total, baseCurrency) : HIDDEN_BALANCE}</span>
      </p>
    </ChartCard>
  );
}

export function IncomeVsExpensesChart({
  transactions,
  baseCurrency,
  fx,
}: {
  transactions: Transaction[];
  baseCurrency: CurrencyCode;
  fx: FxRates;
}) {
  const { showBalances } = useBalanceVisibility();
  const data = useMemo(() => {
    if (transactions.length === 0) return [];
    const map: Record<string, { income: number; expenses: number }> = {};
    for (const tx of transactions) {
      if (tx.type === "transfer" || !isIncludedInMonthlyTotals(tx)) continue;
      const key = tx.date.slice(0, 7);
      if (!map[key]) map[key] = { income: 0, expenses: 0 };
      const amt = convertCurrency(monthlyAmount(tx), tx.currency, baseCurrency, fx);
      if (tx.type === "income") map[key].income += amt;
      if (tx.type === "expense") map[key].expenses += amt;
    }
    return Object.entries(map)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, values]) => ({
        month: format(parseISO(`${month}-01`), "MMM yy"),
        income: Math.round(values.income),
        expenses: Math.round(values.expenses),
      }));
  }, [transactions, baseCurrency, fx]);

  if (data.length === 0) return <EmptyChart label="No data yet" />;

  return (
    <ChartCard title="Income vs expenses">
      <ResponsiveContainer width="100%" height={280}>
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="2 8" stroke={CHART_GRID_COLOR} vertical={false} />
          <XAxis dataKey="month" tick={{ fontSize: 11, fill: CHART_AXIS_COLOR }} />
          <YAxis
            tick={{ fontSize: 11, fill: CHART_AXIS_COLOR }}
            tickFormatter={(v) => showBalances ? formatMoneyCompact(Number(v ?? 0), baseCurrency) : HIDDEN}
          />
          <Tooltip
            contentStyle={{
              background: CHART_TOOLTIP_BG,
              border: CHART_TOOLTIP_BORDER,
              borderRadius: 12,
              fontSize: 12,
              color: CHART_TOOLTIP_TEXT,
              boxShadow: CHART_TOOLTIP_SHADOW,
              backdropFilter: "blur(8px)",
            }}
            itemStyle={{ color: CHART_TOOLTIP_TEXT }}
            labelStyle={{ color: CHART_TOOLTIP_LABEL }}
            cursor={{ fill: CHART_CURSOR }}
            formatter={(value) => showBalances ? formatMoney(Number(value ?? 0), baseCurrency) : HIDDEN}
          />
          <Legend wrapperStyle={{ fontSize: 12, color: CHART_AXIS_COLOR }} />
          <Bar dataKey="income" fill="#4f6edb" radius={[8, 8, 0, 0]} name="Income" />
          <Bar dataKey="expenses" fill="#c45f5f" radius={[8, 8, 0, 0]} name="Expenses" />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

/* ------------------------------------------------------------------ */
/*  Goal Progress Bar Chart                                           */
/* ------------------------------------------------------------------ */
interface GoalChartProps {
  goals: { name: string; current: number; target: number | null }[];
  baseCurrency: CurrencyCode;
}

export function GoalProgressChart({ goals, baseCurrency }: GoalChartProps) {
  const { showBalances } = useBalanceVisibility();
  const data = goals
    .filter((g) => g.target !== null)
    .map((g) => ({
      name: g.name,
      current: Math.round(g.current),
      target: Math.round(g.target!),
      pct: g.target! > 0 ? Math.round((g.current / g.target!) * 100) : 0,
    }));

  if (data.length === 0) return <EmptyChart label="No goals with targets" />;

  return (
    <ChartCard title="Goal progress">
      <ResponsiveContainer width="100%" height={280}>
        <BarChart data={data} layout="vertical">
          <CartesianGrid strokeDasharray="2 8" stroke={CHART_GRID_COLOR} vertical={false} />
          <XAxis
            type="number"
            tick={{ fontSize: 11, fill: CHART_AXIS_COLOR }}
            tickFormatter={(v) => showBalances ? formatMoneyCompact(Number(v ?? 0), baseCurrency) : HIDDEN}
          />
          <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: CHART_AXIS_COLOR }} width={100} />
          <Tooltip
            contentStyle={{
              background: CHART_TOOLTIP_BG,
              border: CHART_TOOLTIP_BORDER,
              borderRadius: 12,
              fontSize: 12,
              color: CHART_TOOLTIP_TEXT,
              boxShadow: CHART_TOOLTIP_SHADOW,
              backdropFilter: "blur(8px)",
            }}
            itemStyle={{ color: CHART_TOOLTIP_TEXT }}
            labelStyle={{ color: CHART_TOOLTIP_LABEL }}
            cursor={{ fill: CHART_CURSOR }}
            formatter={(value, name) => [
              showBalances ? formatMoney(Number(value ?? 0), baseCurrency) : HIDDEN,
              name === "current" ? "Current" : "Target",
            ]}
          />
          <Bar dataKey="target" fill="var(--bg-elevated)" radius={[0, 8, 8, 0]} name="Target" />
          <Bar dataKey="current" fill="#4f6edb" radius={[0, 8, 8, 0]} name="Current" />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

/* ------------------------------------------------------------------ */
/*  Shared helpers                                                    */
/* ------------------------------------------------------------------ */
function ChartCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="money-surface p-6 sm:p-7">
      <h3 className="mb-6 text-base font-semibold text-text-primary">{title}</h3>
      {children}
    </div>
  );
}

function EmptyChart({ label }: { label: string }) {
  return (
    <div className="money-surface flex h-[280px] items-center justify-center border-dashed">
      <p className="text-sm text-text-secondary">{label}</p>
    </div>
  );
}
