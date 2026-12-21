import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { POST as chat } from "../app/api/ai/chat/route";
import { POST as demoChat } from "../app/api/ai/demo-chat/route";
import { getDemoMoneyData } from "../app/hooks/demo-data";

const generate = vi.hoisted(() => vi.fn(async (_prompt: string, _context: string) => "Sample response"));
const state = vi.hoisted(() => ({ missing: [] as string[], rows: {} as Record<string, object[]> }));
vi.mock("@/lib/money/ai", () => ({ isGeminiConfigured: () => true, generateText: generate }));
vi.mock("@/lib/money/server-fx", async (original) => ({
  ...(await original<typeof import("../lib/money/server-fx")>()),
  fetchServerFxRates: async () => ({ USDCAD: 1.4, USDEGP: 50 }),
  // Like the real one: upper-case keys, and a failed symbol comes back priced at 0.
  getStockQuotes: async (symbols: string[]) =>
    Object.fromEntries(symbols.map((s) => s.toUpperCase()).filter((s) => !s.startsWith("CASH")).map((s) =>
      [s, { price: state.missing.includes(s) ? 0 : 100, change: 0, changePercent: 0, name: s, currency: "USD" }])),
}));
vi.mock("@/lib/supabase-server", () => ({
  requireAuth: async () => null,
  getServerSupabase: () => ({
    from: (table: string) => {
      const data = state.rows[table] ?? [];
      const q = {
        data, select: () => q, eq: () => q, gte: () => q, order: () => q, limit: () => q,
        range: (start: number) => ({ data: data.slice(start) }),
        single: () => ({ data: { base_currency: "CAD" } }),
      };
      return q;
    },
  }),
}));

const ask = () =>
  ({
    headers: new Headers({ "x-forwarded-for": "test" }),
    json: async () => ({ message: "How are my investments?" }),
  }) as unknown as NextRequest;
const sent = () => ({ prompt: generate.mock.calls[0][0], context: generate.mock.calls[0][1] });
const line = (start: string) => sent().context.split("\n").find((l) => l.startsWith(start)) ?? "";

beforeEach(() => {
  generate.mockClear();
  state.missing = [];
  state.rows = {
    money_accounts: [
      { id: "bank", name: "Chequing", type: "checking", currency: "CAD", starting_balance: 1000 },
      { id: "broker", name: "Broker", type: "investing", currency: "USD", starting_balance: 0 },
    ],
    money_holdings: [
      { account_id: "broker", symbol: "AAA", shares: 10, cost_basis: 500, cost_currency: "USD" },
      { account_id: "broker", symbol: "BBB", shares: 5, cost_basis: 400, cost_currency: "USD" },
    ],
    money_goals: [{ id: "goal", name: "House", target_amount: 10000 }],
    money_goal_accounts: [{ goal_id: "goal", account_id: "broker", allocated_amount: null }],
  };
});

describe("AI chat with a missing stock price", () => {
  beforeEach(() => { state.missing = ["BBB"]; });

  it("withholds the totals that need the price and names the holding", async () => {
    await chat(ask());
    expect(line("=== NET WORTH")).toContain("unavailable");
    expect(line("=== NET WORTH")).toContain("BBB");
    expect(line("Investment portfolio")).toContain("unavailable");
    expect(sent().context).not.toContain("House: ");
  });

  it("never shows the holding as worthless or as a total loss", async () => {
    await chat(ask());
    expect(line("BBB")).toContain("price unavailable");
    expect(line("BBB")).toContain("5 shares");
    expect(line("BBB")).not.toMatch(/value 0|-100/);
    expect(sent().prompt).toContain("price unavailable");
  });

  it("still gives the holdings and cash it does know", async () => {
    await chat(ask());
    expect(line("AAA")).toContain("value 1400");
    expect(line("Cash/Bank accounts")).toContain("1000");
  });
});

it("gives every total when all prices are known", async () => {
  await chat(ask());
  expect(line("=== NET WORTH")).toContain("3100 CAD");
  expect(line("Investment portfolio")).toContain("2100");
  expect(line("House")).toContain("2100 / 10000 (21%)");
});

it("prices a holding saved in lower case, and broker cash without a quote", async () => {
  state.rows.money_holdings = [
    { account_id: "broker", symbol: "aaa", shares: 10, cost_basis: 500, cost_currency: "USD" },
    { account_id: "broker", symbol: "CASHCAD", shares: 50, cost_basis: 50, cost_currency: "CAD" },
  ];
  await chat(ask());
  expect(line("aaa")).toContain("value 1400");
  expect(line("CASHCAD")).toContain("value 50");
  expect(line("=== NET WORTH")).not.toContain("unavailable");
});

it("the demo assistant withholds totals too", async () => {
  const symbol = getDemoMoneyData().holdings.find((h) => !h.symbol.startsWith("CASH"))!.symbol;
  state.missing = [symbol];
  await demoChat(ask());
  expect(line("=== NET WORTH")).toContain("unavailable");
  expect(line(symbol)).toContain("price unavailable");
});
