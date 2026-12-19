import { describe, expect, it } from "vitest";
import { contributionDifference, holdingsPerformance } from "@/lib/money/investment-comparison";

const fx = { USDCAD: 1.4, USDEGP: 50 };
describe("brokerage comparisons", () => {
  it("distinguishes account value including cash from open holdings", () => {
    const holdings = [{ symbol: "ETF", marketValue: 20760.25, costInCurrency: 21989.21 }];
    expect(contributionDifference(20760.25 + 94.35, "CAD", { currency: "CAD", amount: 21000 }, fx)).toBe(-145.4);
    expect(holdingsPerformance(holdings).gain).toBeCloseTo(-1228.96);
    expect(holdingsPerformance([...holdings,
      { symbol: "CASH", marketValue: 94.35, costInCurrency: 94.35 },
    ])).toEqual(holdingsPerformance(holdings));
  });

  it("compares in the recorded contribution currency, without converting historical deposits", () => {
    expect(contributionDifference(1000, "USD", { currency: "CAD", amount: 1300 }, fx)).toBe(100);
  });

  it("does not treat cash as invested cost or profit", () => {
    expect(holdingsPerformance([{ symbol: "CASHCAD", marketValue: 200, costInCurrency: 0 }])).toEqual({ cost: 0, gain: 0 });
  });
});
