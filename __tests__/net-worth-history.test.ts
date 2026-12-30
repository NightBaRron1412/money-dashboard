import { describe, expect, it } from "vitest";
import { buildNetWorthHistory, eachDay, explainChange, isBrokerageTrade, parseYahooChart, type NetWorthHistoryInput } from "@/lib/money/net-worth-history";
import type { Account, CurrencyCode, Holding, NetWorthSnapshot, Transaction } from "@/lib/money/database.types";

const uid = "u";
const account = (id: string, type: Account["type"], starting_balance: number): Account => ({
  id, user_id: uid, name: id, type, currency: "CAD", starting_balance, position: null, color: null, archived: false, created_at: "",
});
let n = 0;
const tx = (o: Partial<Transaction> & Pick<Transaction, "type" | "amount" | "date">): Transaction => ({
  id: `t${++n}`, user_id: uid, currency: "CAD", category: null, account_id: null, from_account_id: null, to_account_id: null,
  merchant: null, notes: null, recurrence: null, is_recurring: false, exclude_from_monthly: false, goal_id: null,
  linked_charge_id: null, idempotency_key: null, received_amount: null, created_at: "", ...o,
});
const holding = (symbol: string, shares: number, account_id = "inv"): Holding => ({
  id: symbol, user_id: uid, account_id, symbol, shares, cost_basis: 0, cost_currency: "USD", created_at: "",
});
const snapshot = (date: string, total_base: number): NetWorthSnapshot => ({
  id: date, user_id: uid, date, cash_base: 0, holdings_base: 0, dividends_base: 0, total_base, base_currency: "CAD", created_at: "",
});

const base = (o: Partial<NetWorthHistoryInput>): NetWorthHistoryInput => ({
  start: "2026-01-01",
  end: "2026-01-05",
  current: 0,
  baseCurrency: "CAD",
  toBase: (amount: number, from: CurrencyCode) => (from === "USD" ? amount * 1.4 : amount),
  accounts: [],
  transactions: [],
  holdings: [],
  creditCards: [],
  creditCardCharges: [],
  creditCardPayments: [],
  quotes: {},
  priceHistory: {},
  snapshots: [],
  ...o,
});

describe("buildNetWorthHistory", () => {
  it("reads older snapshots without the dividends they added on top", () => {
    const { points } = buildNetWorthHistory(base({
      start: "2026-12-01", end: "2026-12-05", current: 1000,
      accounts: [account("chq", "checking", 1000)],
      snapshots: [
        { ...snapshot("2026-12-02", 1200), dividends_base: 200 },
        snapshot("2026-12-04", 1000),
      ],
    }));
    expect(points.map((p) => p.value)).toEqual([1000, 1000, 1000, 1000, 1000]);
  });

  it("replays the ledger day by day and ends at today's figure", () => {
    const { points } = buildNetWorthHistory(base({
      current: 1300,
      accounts: [account("chq", "checking", 1000)],
      transactions: [
        tx({ type: "income", amount: 500, date: "2025-12-20", account_id: "chq" }),
        tx({ type: "expense", amount: 200, date: "2026-01-03", account_id: "chq" }),
      ],
    }));
    expect(points.map((p) => p.value)).toEqual([1500, 1500, 1300, 1300, 1300]);
    expect(points[0].date).toBe("2026-01-01");
  });

  it("prices today's shares at each day's close and converts currency", () => {
    const { points, heldFlat } = buildNetWorthHistory(base({
      current: 1400 * 1.1,
      accounts: [account("inv", "investing", 0)],
      holdings: [holding("VOO", 1)],
      quotes: { VOO: { price: 1100, currency: "USD" } },
      priceHistory: {
        VOO: { currency: "USD", closes: [{ date: "2026-01-02", close: 1000 }, { date: "2026-01-05", close: 1100 }] },
      },
    }));
    // Before the first close uses the first close; weekend days carry the last close.
    expect(points.map((p) => Math.round(p.value))).toEqual([1400, 1400, 1400, 1400, 1540]);
    expect(heldFlat).toEqual([]);
  });

  it("leaves out a holding with no live quote, like today's total does", () => {
    const { points } = buildNetWorthHistory(base({
      current: 0,
      holdings: [holding("ABC", 10)],
      priceHistory: { ABC: { currency: "CAD", closes: [{ date: "2026-01-01", close: 80 }, { date: "2026-01-05", close: 100 }] } },
    }));
    expect(points.map((p) => p.value)).toEqual([0, 0, 0, 0, 0]);
  });

  it("keeps a transfer into a holdings-backed brokerage neutral", () => {
    const { points } = buildNetWorthHistory(base({
      current: 1000,
      accounts: [account("chq", "checking", 1000), account("inv", "investing", 0)],
      transactions: [tx({ type: "transfer", amount: 1000, date: "2026-01-03", from_account_id: "chq", to_account_id: "inv" })],
      holdings: [{ ...holding("CASHCAD", 1000) }],
    }));
    expect(points.map((p) => p.value)).toEqual([1000, 1000, 1000, 1000, 1000]);
  });

  it("keeps a share purchase recorded as a brokerage expense neutral", () => {
    const inv = { ...account("inv", "investing", 10000), balance_details: { investment_cash_source: "ledger" as const } };
    const { points } = buildNetWorthHistory(base({
      current: 10000,
      accounts: [inv],
      transactions: [tx({ type: "expense", amount: 8000, date: "2026-01-03", account_id: "inv", merchant: "ABC buy" })],
      holdings: [holding("ABC", 100)],
      quotes: { ABC: { price: 80, currency: "CAD" } },
    }));
    expect(points.map((p) => p.value)).toEqual([10000, 10000, 10000, 10000, 10000]);
  });

  it("holds a symbol without history at today's quote", () => {
    const { points, heldFlat } = buildNetWorthHistory(base({
      current: 140,
      holdings: [holding("ABC", 1)],
      quotes: { ABC: { price: 100, currency: "USD" } },
    }));
    expect(new Set(points.map((p) => Math.round(p.value)))).toEqual(new Set([140]));
    expect(heldFlat).toEqual(["ABC"]);
  });

  it("subtracts card debt as of each day", () => {
    const { points } = buildNetWorthHistory(base({
      current: 700,
      accounts: [account("chq", "checking", 1000)],
      creditCards: [{ id: "card", currency: "CAD" } as never],
      creditCardCharges: [{ card_id: "card", date: "2026-01-02", amount: 300 } as never],
      creditCardPayments: [{ card_id: "card", account_id: "chq", date: "2026-01-04", amount: 200 } as never],
    }));
    // Payment moves money from chequing to the card, so it nets to zero that day.
    expect(points.map((p) => p.value)).toEqual([1000, 700, 700, 700, 700]);
  });

  it("passes through snapshots and skips an outlier", () => {
    const { points, anchors } = buildNetWorthHistory(base({
      start: "2026-12-01",
      end: "2026-12-05",
      current: 1000,
      accounts: [account("chq", "checking", 1000)],
      snapshots: [snapshot("2026-12-02", 1100), snapshot("2026-12-03", 5)],
    }));
    expect(anchors).toBe(1);
    expect(points[0].value).toBe(1100); // before the first pin, its offset holds
    expect(points[1].value).toBe(1100);
    expect(points[2].value).toBeCloseTo(1100 - 100 / 3);
    expect(points[4].value).toBe(1000);
  });

  it("ignores snapshots saved under the old formula, so there is no cliff on Nov 29", () => {
    const { points, anchors } = buildNetWorthHistory(base({
      start: "2026-11-26",
      end: "2026-11-30",
      current: 1000,
      accounts: [account("chq", "checking", 1000)],
      // Before Nov 29 brokerage cash was counted on top of holdings: 3,000 too high.
      snapshots: [snapshot("2026-11-27", 4000), snapshot("2026-11-28", 4000), snapshot("2026-11-29", 1000)],
    }));
    expect(anchors).toBe(1);
    expect(points.map((p) => p.value)).toEqual([1000, 1000, 1000, 1000, 1000]);
  });

  it("reports how far the rebuild misses today's figure", () => {
    const { gap } = buildNetWorthHistory(base({ current: 1050, accounts: [account("chq", "checking", 1000)] }));
    expect(gap).toBe(50);
  });

  it("restates the past with a balance correction instead of dropping on its day", () => {
    const { points } = buildNetWorthHistory(base({
      current: 7000,
      accounts: [account("chq", "checking", 10000)],
      creditCards: [{ id: "card", currency: "CAD" } as never],
      creditCardCharges: [{ card_id: "card", date: "2026-01-04", amount: 500, notes: "Balance correction" } as never],
      transactions: [tx({ type: "correction", amount: 2500, date: "2026-01-03", from_account_id: "chq" })],
    }));
    expect(points.map((p) => p.value)).toEqual([7000, 7000, 7000, 7000, 7000]);
  });

  it("keeps money moved to and from an untracked place from showing as a dip", () => {
    const { points } = buildNetWorthHistory(base({
      current: 5000,
      accounts: [account("inv", "investing", 5000)].map((a) => ({ ...a, balance_details: { investment_cash_source: "ledger" as const } })),
      transactions: [
        tx({ type: "transfer", amount: 3000, date: "2026-01-02", from_account_id: "inv" }),
        tx({ type: "transfer", amount: 3000, date: "2026-01-04", to_account_id: "inv" }),
      ],
    }));
    expect(points.map((p) => p.value)).toEqual([5000, 5000, 5000, 5000, 5000]);
  });

  it("still counts a brokerage fee on the day it was charged", () => {
    const inv = { ...account("inv", "investing", 10000), balance_details: { investment_cash_source: "ledger" as const } };
    const { points } = buildNetWorthHistory(base({
      current: 9975,
      accounts: [inv],
      transactions: [tx({ type: "expense", amount: 25, date: "2026-01-03", account_id: "inv", merchant: "Account fee" })],
    }));
    expect(points.map((p) => p.value)).toEqual([10000, 10000, 9975, 9975, 9975]);
  });
});

describe("isBrokerageTrade", () => {
  it("treats brokerage cash flows as trades unless they read as a cost or income", () => {
    const t = (o: Partial<Transaction>) => isBrokerageTrade(tx({ type: "expense", amount: 1, date: "2026-01-01", ...o }));
    expect(t({ category: "Investing" })).toBe(true);
    expect(t({ merchant: "COMI.CA" })).toBe(true);
    expect(t({ type: "income", notes: "Sold 10 VFV" })).toBe(true);
    expect(t({ merchant: null, notes: null })).toBe(true);
    expect(t({ merchant: "Order fee" })).toBe(false);
    expect(t({ merchant: "Buy ABC", notes: "Includes $5 commission" })).toBe(true);
    expect(t({ type: "income", merchant: "Cash interest" })).toBe(false);
    expect(t({ type: "income", notes: "VFV dividend" })).toBe(false);
    expect(t({ type: "transfer", category: "Investing" })).toBe(false);
  });
});

describe("eachDay", () => {
  it("lists every day inclusive", () => {
    expect(eachDay("2026-02-27", "2026-03-01")).toEqual(["2026-02-27", "2026-02-28", "2026-03-01"]);
  });
});

describe("parseYahooChart", () => {
  it("reads closes in the exchange's time zone and drops gaps", () => {
    const parsed = parseYahooChart({
      chart: {
        result: [{
          meta: { currency: "USD", gmtoffset: -18000 },
          timestamp: [1767364200, 1767623400, 1767709800],
          indicators: { quote: [{ close: [100.5, null, 102] }] },
        }],
      },
    });
    expect(parsed).toEqual({ currency: "USD", closes: [{ date: "2026-01-02", close: 100.5 }, { date: "2026-01-06", close: 102 }] });
  });

  it("returns null for an error payload", () => {
    expect(parseYahooChart({ chart: { result: null, error: { code: "Not Found" } } })).toBeNull();
  });
});

describe("explainChange", () => {
  it("lists ledger movements and leaves the rest to prices", () => {
    const { drivers, other } = explainChange({
      from: "2026-11-28",
      to: "2026-11-29",
      change: -2300,
      toBase: (a) => a,
      transactions: [
        tx({ type: "expense", amount: 2000, date: "2026-11-29", account_id: "chq", merchant: "Rent" }),
        tx({ type: "transfer", amount: 500, date: "2026-11-29", from_account_id: "chq", to_account_id: "inv" }),
        tx({ type: "expense", amount: 50, date: "2026-11-28", account_id: "chq", merchant: "Earlier" }),
      ],
      creditCardCharges: [{ card_id: "card", date: "2026-11-29", amount: 100, merchant: "Shop" } as never],
      creditCards: [{ id: "card", currency: "CAD" } as never],
    });
    expect(drivers).toEqual([{ label: "Rent", amount: -2000 }, { label: "Shop", amount: -100 }]);
    expect(other).toBe(-200);
  });

  it("keeps brokerage fees as drivers but leaves trades out", () => {
    const { drivers } = explainChange({
      from: "2026-11-28",
      to: "2026-11-29",
      change: -25,
      toBase: (a) => a,
      transactions: [
        tx({ type: "expense", amount: 8000, date: "2026-11-29", account_id: "inv", merchant: "ABC buy" }),
        tx({ type: "expense", amount: 25, date: "2026-11-29", account_id: "inv", merchant: "Account fee" }),
      ],
      creditCardCharges: [],
      creditCards: [],
      investingAccountIds: new Set(["inv"]),
    });
    expect(drivers).toEqual([{ label: "Account fee", amount: -25 }]);
  });

  it("names the holdings whose price moved", () => {
    const { drivers, other } = explainChange({
      from: "2026-11-12",
      to: "2026-11-13",
      change: -900,
      toBase: (a) => a,
      transactions: [],
      creditCardCharges: [],
      creditCards: [],
      holdings: {
        days: ["2026-11-11", "2026-11-12", "2026-11-13"],
        bySymbol: { AAA: [4000, 4100, 3400], BBB: [1000, 1000, 1000.2], CCC: [300, 310, 290] },
      },
    });
    expect(drivers).toEqual([
      { label: "AAA shares", amount: -700, kind: "price" },
      { label: "CCC shares", amount: -20, kind: "price" },
    ]);
    expect(other).toBeCloseTo(-180);
  });
});
