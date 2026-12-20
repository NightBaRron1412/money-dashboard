import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { detectSpendingAnomalies, forecastCashFlow } from "@/lib/money/forecasting";
import type { Settings, Transaction } from "@/lib/money/database.types";

const settings = {
  rent_amount: 0,
} as Settings;

function transaction(
  id: string,
  type: "income" | "expense",
  amount: number,
  excludeFromMonthly = false
): Transaction {
  return {
    id,
    user_id: "user-1",
    type,
    date: "2026-08-01",
    amount,
    currency: "CAD",
    category: null,
    account_id: null,
    from_account_id: null,
    to_account_id: null,
    merchant: null,
    notes: null,
    recurrence: null,
    is_recurring: false,
    exclude_from_monthly: excludeFromMonthly,
    goal_id: null,
    linked_charge_id: null,
    idempotency_key: null,
    received_amount: null,
    created_at: "2026-08-01T12:00:00.000Z",
  };
}

describe("forecastCashFlow exclusions", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-04T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("uses the personal share once when forecasting shared expenses", () => {
    const income = transaction("income", "income", 3000);
    const shared = { ...transaction("shared", "expense", 100), personal_share_percent: 60 };
    const expected = forecastCashFlow([income, transaction("personal", "expense", 60)], [], settings, 5000);
    expect(forecastCashFlow([income, shared], [], settings, 5000)).toEqual(expected);
    expect(shared.amount).toBe(100);
  });

  it("produces the same totals as if excluded income and expenses were absent", () => {
    const included = [
      transaction("income-included", "income", 3_000),
      transaction("expense-included", "expense", 1_000),
    ];
    const withExcluded = [
      ...included,
      transaction("income-excluded", "income", 30_000, true),
      transaction("expense-excluded", "expense", 10_000, true),
    ];

    const expected = forecastCashFlow(included, [], settings, 5_000);
    const actual = forecastCashFlow(withExcluded, [], settings, 5_000);

    expect(actual).toEqual(expected);
  });
});

it("shows exact cumulative checkpoints and ignores entries outside the Toronto window", () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2026-03-01T01:00:00Z")); // Still February in Toronto.
    const data = [
      { ...transaction("pay", "income", 900), date: "2025-12-01" },
      { ...transaction("expense", "expense", 450), date: "2026-02-28" },
      { ...transaction("old", "expense", 3000), date: "2025-11-30" },
      { ...transaction("later", "income", 2000), date: "2026-03-01" },
    ];
    const { points } = forecastCashFlow(data, [], settings, 100);
    expect(points[0].date).toBe("2026-02-28");
    expect(points.filter(p => p.label)).toEqual([
      {label:"30d", date:"2026-03-30", income:300, spending:150, balance:250},
      {label:"60d", date:"2026-04-29", income:600, spending:300, balance:400},
      {label:"90d", date:"2026-05-29", income:900, spending:450, balance:550},
    ]);
    expect(points.at(-1)?.label).toBe("90d");
  } finally { vi.useRealTimers(); }
});

describe("unusual spending", () => {
  const food = (date: string, amount: number) => ({
    ...transaction(date, "expense", amount), date, category: "Food", merchant: "Metro",
  });

  it("limits the baseline to active months and excludes future purchases in Toronto", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-03-01T01:00:00Z"));
      const alerts = detectSpendingAnomalies([
        food("2025-10-31", 999),
        food("2025-11-01", 40),
        { ...food("2025-12-22", 300), refunded_amount: 300 },
        food("2026-01-01", 20),
        food("2026-01-02", 40),
        food("2026-02-01", 20),
        { ...food("2026-02-28", 100), personal_share_percent: 50, refunded_amount: 20, currency: "USD" },
        { ...food("2026-02-28", 999), exclude_from_monthly: true },
        food("2026-03-01", 999),
      ], (n, c) => c === "USD" ? n * 1.5 : n);
      expect(alerts).toMatchObject([{
        months: 2, averageSpend: 50, currentMonthSpend: 80, ratio: 1.6,
        largest: { merchant: "Metro", amount: 60 }, severity: "warning",
      }]);
    } finally { vi.useRealTimers(); }
  });

  it("ranks dollar differences and skips future expenses in the same month", () => {
    const pair = (category: string, before: number, now: number) =>
      [food("2026-02-28", before), food("2026-03-04", now)].map(t => ({ ...t, category }));
    const rows = detectSpendingAnomalies([
      ...pair("Food", 50, 300), ...pair("Travel", 900, 1400), ...pair("Other", 100, 110),
      { ...food("2026-03-15", 500), category: "Other" },
    ], undefined, "2026-03-10");
    expect(rows.map(a => a.category)).toEqual(["Travel", "Food"]);
  });
});
