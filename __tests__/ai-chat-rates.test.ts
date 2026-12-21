import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const generate = vi.hoisted(() => vi.fn(async (_prompt: string, _context: string) => "Sample response"));
const quotes = vi.hoisted(() => vi.fn());
vi.mock("@/lib/money/ai", () => ({ isGeminiConfigured: () => true, generateText: generate }));
vi.mock("@/lib/money/yahoo-finance", () => ({ fetchYahooQuotes: quotes }));
const rows: Record<string, object[]> = {
  money_accounts: [
    { id: "cad", name: "Chequing", type: "checking", currency: "CAD", starting_balance: 1000 },
    { id: "usd", name: "US cash", type: "checking", currency: "USD", starting_balance: 1000 },
  ],
};
vi.mock("@/lib/supabase-server", () => ({
  requireAuth: async () => null,
  getServerSupabase: () => ({
    from: (table: string) => {
      const data = rows[table] ?? [];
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
    json: async () => ({ message: "What is my net worth?" }),
  }) as unknown as NextRequest;

function yahooRates(cad: number, egp: number) {
  quotes.mockImplementation(async (symbols: string[]) =>
    Object.fromEntries(symbols.map((s) => [s, { price: s === "USDCAD=X" ? cad : s === "USDEGP=X" ? egp : 100, currency: "USD" }]))
  );
}

/** Fresh modules each time, so no last good rate is remembered between cases. */
async function load(route: "chat" | "demo-chat") {
  return route === "chat"
    ? (await import("../app/api/ai/chat/route")).POST
    : (await import("../app/api/ai/demo-chat/route")).POST;
}

beforeEach(() => {
  vi.resetModules();
  vi.restoreAllMocks();
  generate.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe.each(["chat", "demo-chat"] as const)("AI %s exchange rates", (route) => {
  it("says rates are unavailable instead of answering with made-up ones", async () => {
    yahooRates(1.437, 0);
    const POST = await load(route);
    const res = await POST(ask());
    expect(res.status).toBe(200);
    expect((await res.json()).reply).toContain("exchange rates");
    expect(generate).not.toHaveBeenCalled();
  });

  it("answers with the real rates when Yahoo returns them", async () => {
    yahooRates(1.4, 50);
    const POST = await load(route);
    expect((await (await POST(ask())).json()).reply).toBe("Sample response");
    expect(generate.mock.calls[0][1]).toContain("USD/CAD: 1.4000");
  });

  it("uses the last good rates when a later lookup fails", async () => {
    const POST = await load(route);
    yahooRates(1.4, 50);
    await POST(ask());
    const later = Date.now() + 60 * 60 * 1000;
    vi.spyOn(Date, "now").mockReturnValue(later);
    yahooRates(1.437, 0);
    await POST(ask());
    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate.mock.calls[1][1]).toContain("USD/CAD: 1.4000");
  });
});

it("converts a US account at the real rate", async () => {
  yahooRates(1.4, 50);
  const POST = await load("chat");
  await POST(ask());
  expect(generate.mock.calls[0][1]).toContain("NET WORTH: 2400 CAD");
});
