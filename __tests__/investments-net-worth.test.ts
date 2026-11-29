import { describe, expect, it } from "vitest";
import type { Account, CurrencyCode, Holding } from "@/lib/money/database.types";
import { computeInvestmentsBase, computeNetWorthBase, valueBalances } from "@/lib/money/net-worth";

const acct = (id: string, currency: CurrencyCode, details?: Account["balance_details"]): Account => ({
  id, user_id: "o", name: id, type: "investing", currency, starting_balance: 0,
  position: null, color: null, archived: false, created_at: "2026-01-01", balance_details: details,
});
const hold = (account_id: string, symbol: string, shares: number): Holding => ({
  id: account_id + symbol, user_id: "o", account_id, symbol, shares, cost_basis: 0, cost_currency: "USD", created_at: "2026-01-01",
});
// 1 USD = 1.4 CAD, 1 EGP = 0.03 CAD (sanitized fixture rates)
const toBase = (n: number, c: CurrencyCode) => n * (c === "USD" ? 1.4 : c === "EGP" ? 0.03 : 1);

describe("computeInvestmentsBase", () => {
  const accounts = [
    // TFSA: 21,000 CAD contributed, ledger balance reflects contributions, cash held as CASHCAD/CASH positions.
    acct("tfsa", "CAD", { investment_cash_source: "holdings", contributions: { amount: 21000, currency: "CAD", date: "2026-11-01" } }),
    // ESPP: zero cash, 15 shares.
    acct("espp", "USD", { investment_cash_source: "holdings" }),
    // Thndr: EGP wallet tracked by ledger; a stray CASH row must not double count.
    acct("thndr", "EGP", { investment_cash_source: "ledger" }),
  ];
  const balances = { tfsa: 21000, espp: 0, thndr: 5000 };
  const holdings = [
    hold("tfsa", "CASHCAD", 12.5), hold("tfsa", "CASH", 3), hold("tfsa", "XEQT", 10),
    hold("espp", "AMD", 15),
    hold("thndr", "COMI.CA", 100), hold("thndr", "CASH", 999),
  ];
  const quotes = {
    XEQT: { price: 30, currency: "CAD" },
    AMD: { price: 100, currency: "USD" },
    "COMI.CA": { price: 80, currency: "EGP" },
  };

  it("counts securities plus broker cash once, never contributions", () => {
    const r = computeInvestmentsBase({ accounts, balances, holdings, quotes, toBase });
    expect(r.securitiesBase).toBeCloseTo(300 + 15 * 140 + 100 * 80 * 0.03);
    // TFSA cash 12.5 CAD + 3 USD; ESPP 0; Thndr 5000 EGP from ledger (CASH row ignored)
    expect(r.investmentCashBase).toBeCloseTo(12.5 + 4.2 + 150);
    expect(r.totalBase).toBeCloseTo(r.securitiesBase + r.investmentCashBase);
    expect(r.missingSymbols).toEqual([]);
  });

  it("reports missing quotes instead of valuing them at zero silently", () => {
    const r = computeInvestmentsBase({ accounts, balances, holdings, quotes: { XEQT: quotes.XEQT }, toBase });
    expect(r.missingSymbols.sort()).toEqual(["AMD", "COMI.CA"]);
  });

  it("feeds net worth with bank cash kept separate from brokerage cash", () => {
    const r = computeInvestmentsBase({ accounts, balances, holdings, quotes, toBase });
    const total = computeNetWorthBase({ cashBase: 1000, holdingsBase: r.totalBase, dividendsBase: 0, creditCardDebtBase: 200 });
    expect(total).toBeCloseTo(800 + r.totalBase);
  });
});

describe("valueBalances", () => {
  const conv = (n: number, from: CurrencyCode, to: CurrencyCode) => (toBase(n, from) / toBase(1, to));
  it("values investing accounts at market value plus cash in their own currency", () => {
    const tfsa = acct("tfsa", "CAD", { investment_cash_source: "holdings" });
    const bank = { ...acct("bank", "CAD"), type: "checking" as const };
    const out = valueBalances({
      accounts: [tfsa, bank],
      balances: { tfsa: 21000, bank: 500 },
      holdings: [hold("tfsa", "XEQT", 10), hold("tfsa", "CASHCAD", 5)],
      quotes: { XEQT: { price: 30, currency: "CAD" } },
      convert: conv,
    });
    expect(out).toEqual({ tfsa: 305, bank: 500 });
  });

  it("keeps the ledger figure when a price is missing", () => {
    const tfsa = acct("tfsa", "CAD", { investment_cash_source: "holdings" });
    const out = valueBalances({ accounts: [tfsa], balances: { tfsa: 21000 }, holdings: [hold("tfsa", "XEQT", 10)], quotes: {}, convert: conv });
    expect(out.tfsa).toBe(21000);
  });
});
