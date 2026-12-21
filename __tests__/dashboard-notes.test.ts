import { beforeEach, expect, it, vi } from "vitest";
import { GET as insights } from "../app/api/ai/insights/route";
import { GET as greeting } from "../app/api/ai/greeting/route";

const generate = vi.hoisted(() => vi.fn(async (_prompt: string, _context: string) => "Sample response"));
vi.mock("@/lib/money/ai", () => ({ isGeminiConfigured: () => true, generateText: generate }));
vi.mock("@/lib/money/server-fx", () => ({
  fetchServerFxRates: async () => ({ USDCAD: 1.4, USDEGP: 50 }),
  convertToBase: (v: number) => v,
  getStockQuotes: async () => ({}),
}));
const rows: Record<string, object[]> = {};
vi.mock("@/lib/supabase-server", () => ({
  requireAuth: async () => null,
  getServerSupabase: () => ({
    from: (table: string) => {
      const data = rows[table] ?? [];
      const q = {
        data, select: () => q, eq: () => q, order: () => q,
        range: (start: number) => ({ data: data.slice(start) }),
        single: () => ({ data: { base_currency: "CAD" } }),
      };
      return q;
    },
  }),
}));

beforeEach(() => {
  generate.mockClear();
  rows.money_accounts = [
    { id: "bank", type: "checking", currency: "CAD", starting_balance: 1000 },
    { id: "broker", type: "investing", currency: "CAD", starting_balance: 250,
      balance_details: { investment_cash_source: "ledger" } },
  ];
  rows.money_holdings = [];
  rows.money_dividends = [
    { date: "2020-02-01", amount: 80, currency: "CAD", reinvested: false },
    { date: "2020-03-01", amount: 50, currency: "CAD", reinvested: true },
  ];
  rows.money_credit_cards = [{ id: "card", currency: "CAD" }];
  rows.money_credit_card_charges = [{ card_id: "card", amount: 100 }];
});

for (const [name, get] of Object.entries({ insights, greeting })) {
  it(name + " counts brokerage cash once and never adds the dividend log on top", async () => {
    await get();
    const context = generate.mock.calls[0][1];
    expect(context).toContain("Net worth: 1150.00");
    expect(context).toContain("brokerage cash: 250.00");
    expect(context).toContain("payment status are unknown");
  });
  it(name + " withholds partial valuations when a quote is missing", async () => {
    rows.money_holdings = [{ account_id: "broker", symbol: "ABC", shares: 3 }];
    await get();
    const context = generate.mock.calls[0][1];
    expect(context).toContain("unavailable due to missing prices");
    expect(context).not.toContain("1150.00");
  });
}
