import type { Account, CurrencyCode, Holding } from "./database.types";
import { getInvestmentCash } from "./account-balances";

export interface NetWorthParts {
  cashBase: number;
  holdingsBase: number;
  dividendsBase: number;
  creditCardDebtBase: number;
}

/** Keep every dashboard, snapshot, and AI net-worth calculation identical. */
export function computeNetWorthBase(parts: NetWorthParts): number {
  return (
    parts.cashBase +
    parts.holdingsBase +
    parts.dividendsBase -
    parts.creditCardDebtBase
  );
}


/** Pseudo-holdings that represent broker cash, priced at 1 in their own currency. */
export const CASH_SYMBOL_CURRENCY: Record<string, CurrencyCode> = { CASH: "USD", CASHCAD: "CAD" };

export function isCashSymbol(symbol: string): boolean {
  return symbol.toUpperCase() in CASH_SYMBOL_CURRENCY;
}

export function quoteCurrency(raw: string | undefined): CurrencyCode {
  return raw === "CAD" || raw === "USD" || raw === "EGP" ? raw : "USD";
}

export interface InvestmentsBase {
  securitiesBase: number;
  investmentCashBase: number;
  /** securities + uninvested cash; this is the `holdingsBase` net-worth part. */
  totalBase: number;
  missingSymbols: string[];
}

/**
 * Brokerage value counted exactly once: securities at market price plus each
 * investing account's uninvested cash (ledger wallet or CASH/CASHCAD positions,
 * per `balance_details.investment_cash_source`). Contributions never count.
 */
export function computeInvestmentsBase(input: {
  accounts: Account[];
  balances: Record<string, number>;
  holdings: Holding[];
  quotes: Record<string, { price: number; currency?: string } | undefined>;
  toBase: (amount: number, from: CurrencyCode) => number;
}): InvestmentsBase {
  const { accounts, balances, holdings, quotes, toBase } = input;
  let securitiesBase = 0;
  const missing = new Set<string>();
  for (const h of holdings) {
    const sym = h.symbol.toUpperCase();
    if (isCashSymbol(sym)) continue;
    const quote = quotes[sym];
    if (!(quote && quote.price > 0)) {
      if (h.shares > 0) missing.add(sym);
      continue;
    }
    securitiesBase += h.shares * toBase(quote.price, quoteCurrency(quote.currency));
  }

  let investmentCashBase = 0;
  for (const acct of accounts) {
    if (acct.type !== "investing") continue;
    const cash = getInvestmentCash(acct, balances[acct.id] ?? 0, holdings);
    for (const [code, amount] of Object.entries(cash)) {
      investmentCashBase += toBase(amount ?? 0, code as CurrencyCode);
    }
  }

  return {
    securitiesBase,
    investmentCashBase,
    totalBase: securitiesBase + investmentCashBase,
    missingSymbols: [...missing],
  };
}
