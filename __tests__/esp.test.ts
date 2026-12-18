import { describe, expect, it } from "vitest";
import type { Account, Holding } from "@/lib/money/database.types";
import { brokerageSale, espAccount, positionKey, saleTotals } from "@/lib/money/esp";
import { DEFAULT_FX } from "@/lib/money/fx";

const stock = { id: "test", account_id: "plan", symbol: "XYZ", shares: 10, cost_basis: 800, cost_currency: "USD" } as Holding;
const account = {
  id: "plan", type: "investing", name: "Broker EESP", currency: "USD",
  balance_details: {
    investment_cash_source: "ledger", reserved: { amount: 50, date: "2026-11-10" },
    ontario_sale_2026: { income: 120000, fees: 5, acb: 1170, losses: 0, denied: 0, positions: positionKey([stock]) },
  },
} as Account;
const fx = { USDCAD: 1.4, USDEGP: 50 };
const quotes = { XYZ: { currency: "USD", price: 110 } };

describe("ESP totals", () => {
  it("selects a single active non-registered employee account", () => {
    expect(espAccount([account, { ...account, name: "ESP TFSA" }, { ...account, archived: true }])).toBe(account);
    expect(espAccount([account, { ...account, name: "ESPP" }])).toBeUndefined();
  });

  it("converts the shares at sale FX, keeps historical CAD cost, and excludes reserves only from spendable cash", () => {
    const sale = brokerageSale(account, [stock, { ...stock, account_id: "tfsa" }], 150, quotes, fx);
    expect(sale.result?.gain).toBeCloseTo(1540 - 1170 - 5);
    const totals = saleTotals(sale, 1000, 10000, "CAD", fx)!;
    expect(totals.afterTax).toBeCloseTo(10000 - totals.tax - 5);
    expect(totals.spendable).toBeCloseTo(1000 + 1540 + 140 - 5 - totals.tax);
    expect(saleTotals(sale, 0, null, "USD", fx)?.spendable).toBeCloseTo(sale.result!.spendable / 1.4);
  });

  it("blocks invalid estimates but keeps spendable cash independent of unrelated missing quotes", () => {
    expect(brokerageSale(account, [stock], 0, {}, fx).result).toBeNull();
    expect(brokerageSale(account, [stock], 0, quotes, DEFAULT_FX).result).toBeNull();
    expect(brokerageSale(account, [{ ...stock, shares: 11 }], 0, quotes, fx).result).toBeNull();
    const sale = brokerageSale(account, [stock], 0, quotes, fx);
    const totals = saleTotals(sale, 500, null, "CAD", fx);
    expect(totals?.afterTax).toBeNull();
    expect(totals?.spendable).toBeGreaterThan(500);
  });
});
