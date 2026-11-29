import type { Account, CurrencyCode, Holding } from "./database.types";

export type InvestmentCash = Partial<Record<CurrencyCode, number>>;

export function getCurrentAvailableBalance(account: Account, postedBalance: number, date: string) {
  const available = account.balance_details?.available;
  if (available?.date === date && Math.abs(available.posted_balance - postedBalance) < 0.005) {
    return available.amount;
  }
  return null;
}

export function getInvestmentCash(
  account: Account,
  ledgerBalance: number,
  holdings: Holding[],
): InvestmentCash {
  if (account.balance_details?.investment_cash_source === "ledger") {
    return { [account.currency]: ledgerBalance };
  }

  const cash: InvestmentCash = {};
  for (const holding of holdings) {
    if (holding.account_id !== account.id) continue;

    const symbol = holding.symbol.toUpperCase();
    const currency = symbol === "CASHCAD" ? "CAD" : symbol === "CASH" ? "USD" : null;
    if (currency) cash[currency] = (cash[currency] ?? 0) + holding.shares;
  }
  if (account.balance_details?.investment_cash_source === "holdings" && Object.keys(cash).length === 0) {
    cash[account.currency] = 0;
  }
  return cash;
}
