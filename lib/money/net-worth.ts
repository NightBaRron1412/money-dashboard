import type { Account, CurrencyCode, Holding } from "./database.types";
import { getInvestmentCash } from "./account-balances";

export interface NetWorthParts {
  cashBase: number;
  holdingsBase: number;
  creditCardDebtBase: number;
}

/**
 * Keep every dashboard, snapshot, and AI net-worth calculation identical.
 * Dividends are not a part: a paid dividend is already in the broker cash
 * inside `holdingsBase`, so adding the dividend log would count it twice.
 */
export function computeNetWorthBase(parts: NetWorthParts): number {
  return (
    parts.cashBase +
    parts.holdingsBase -
    parts.creditCardDebtBase
  );
}

/**
 * A saved day's total under today's rule. Older snapshots added the dividend
 * log on top and recorded how much in `dividends_base`; newer ones save 0.
 */
export function snapshotTotal(snapshot: { total_base: number; dividends_base: number }): number {
  return snapshot.total_base - (snapshot.dividends_base ?? 0);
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

/**
 * Balances for goal progress: investing accounts count what they're worth
 * (securities + uninvested cash, in the account's currency), never contributions.
 * Falls back to the ledger for an account with a missing price rather than undercounting.
 */
export function valueBalances(input: {
  accounts: Account[];
  balances: Record<string, number>;
  holdings: Holding[];
  quotes: Record<string, { price: number; currency?: string } | undefined>;
  convert: (amount: number, from: CurrencyCode, to: CurrencyCode) => number;
}): Record<string, number> {
  const out = { ...input.balances };
  for (const acct of input.accounts) {
    if (acct.type !== "investing") continue;
    const own = input.holdings.filter((h) => h.account_id === acct.id);
    const r = computeInvestmentsBase({
      accounts: [acct],
      balances: input.balances,
      holdings: own,
      quotes: input.quotes,
      toBase: (amount, from) => input.convert(amount, from, acct.currency),
    });
    if (r.missingSymbols.length === 0 && (own.length > 0 || acct.balance_details?.investment_cash_source)) out[acct.id] = r.totalBase;
  }
  return out;
}
