import { expect, it } from "vitest";
import { allocation, symbolGains, moneyWeightedReturn } from "@/lib/money/portfolio-analysis";
import type { Account, Holding } from "@/lib/money/database.types";

const row = {
  sym: "ABC",
  account_id: "one",
  shares: 2,
  marketValue: 120,
  costInCurrency: 100,
  hasPrice: true,
};
const account = {
  id: "one",
  currency: "USD",
  type: "investing",
  balance_details: { investment_cash_source: "ledger" },
} as Account;
const cash = { account_id: "one", symbol: "CASH", shares: 99 } as Holding;
it("uses the broker's configured cash source once including ledger FX", () => {
  const rows = [row, { ...row, sym: "CASH", marketValue: 99 }];
  expect(allocation(rows, [account], [cash], { one: 20 }, (n) => n * 1.4, "")).toEqual([
    { name: "ABC", value: 120 },
    { name: "Brokerage cash", value: 28 },
  ]);
  expect(
    allocation(
      rows,
      [{ ...account, balance_details: { investment_cash_source: "holdings" } }],
      [cash],
      { one: 20 },
      (n) => n,
      "one"
    )?.[1].value
  ).toBe(99);
  expect(allocation(rows, [account], [cash], { one: -5 }, (n) => n, "one")).toBeNull();
  expect(allocation([{ ...row, hasPrice: false }], [account], [], {}, (n) => n, "")).toBeNull();
});
it("combines the same ticker with different cost bases across accounts", () => {
  const rows = [row, { ...row, account_id: "two", marketValue: 280, costInCurrency: 400 }];
  expect(symbolGains(rows, "")).toEqual([{ name: "ABC", gain: -20 }]);
  expect(symbolGains(rows, "one")).toEqual([{ name: "ABC", gain: 20 }]);
  expect(symbolGains([...rows, { ...row, costInCurrency: 0 }], "")).toEqual([]);
});
it("uses actual timing for contributions and computes annual and period returns", () => {
  const r = moneyWeightedReturn("2025-01-01", 100, "2027-01-01", 231, [
    { date: "2026-01-01", amount: 100 },
  ]);
  expect(r?.annual).toBeCloseTo(0.1, 8);
  expect(r?.period).toBeCloseTo(0.21, 8);
  expect(r?.gain).toBe(31);
});
it("includes withdrawn income and starts on the first funded date", () => {
  const r = moneyWeightedReturn("2025-01-01", 0, "2026-01-01", 90, [
    { date: "2025-06-01", amount: 100 },
    { date: "2026-01-01", amount: -5 },
  ]);
  expect(r?.start).toBe("2025-06-01");
  expect(r?.annual).toBeNull();
  expect(r?.period).toBeCloseTo(-0.05, 8);
});
it("rejects ambiguous, invalid and out-of-period flows", () => {
  const run = (date: string) =>
    moneyWeightedReturn("2024-01-01", 100, "2026-01-01", 500, [{ date, amount: 200 }]);
  expect(run("2026-02-01")).toBeNull();
  expect(run("2025-02-29")).toBeNull();
  expect(
    moneyWeightedReturn("2024-01-01", 100, "2026-01-01", 500, [
      { date: "2024-02-01", amount: -50 },
      { date: "2025-03-01", amount: 50 },
    ])
  ).toBeNull();
});
