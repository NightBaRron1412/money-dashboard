import { describe, expect, it } from "vitest";
import type { Account, Holding } from "../lib/money/database.types";
import { getInvestmentCash } from "../lib/money/account-balances";

const account: Account = {
  id: "broker",
  user_id: "owner",
  name: "Brokerage",
  type: "investing",
  currency: "CAD",
  starting_balance: 0,
  position: null,
  color: null,
  archived: false,
  created_at: "2026-01-01",
};

function holding(symbol: string, shares: number, accountId = account.id): Holding {
  return {
    id: symbol + accountId,
    user_id: account.user_id,
    account_id: accountId,
    symbol,
    shares,
    cost_basis: 0,
    cost_currency: "CAD",
    created_at: "2026-11-29",
  };
}

describe("investment cash", () => {
  it("reads cash positions in their native currencies independently of funding", () => {
    expect(getInvestmentCash(account, 10000, [
      holding("CASHCAD", 12.34),
      holding("CASH", 56.78),
      holding("XYZ", 15),
      holding("CASH", 100, "different-broker"),
    ])).toEqual({ CAD: 12.34, USD: 56.78 });
  });

  it("reads cash directly from a broker ledger when configured", () => {
    expect(getInvestmentCash({
      ...account,
      currency: "EGP",
      balance_details: { investment_cash_source: "ledger" },
    }, 2345.67, [])).toEqual({ EGP: 2345.67 });
  });

  it("distinguishes explicitly tracked zero cash from an untracked balance", () => {
    expect(getInvestmentCash(account, 5000, [])).toEqual({});
    expect(getInvestmentCash({
      ...account,
      balance_details: { investment_cash_source: "holdings" },
    }, 5000, [])).toEqual({ CAD: 0 });
  });
});
