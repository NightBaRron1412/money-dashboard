import type { CurrencyCode } from "./database.types";
import { convertCurrency, type FxRates } from "./fx";
import { isCashSymbol } from "./net-worth";

// Contributions are a dated reference, not a cash flow history or a rate of return.
export function contributionDifference(total: number, native: CurrencyCode,
  contributions: { amount: number; currency: CurrencyCode }, fx: FxRates) {
  const value = convertCurrency(total, native, contributions.currency, fx);
  return (Math.round(value * 100) - Math.round(contributions.amount * 100)) / 100;
}

export function holdingsPerformance(rows: readonly {
  symbol: string; marketValue: number; costInCurrency: number;
}[]) {
  let cost = 0;
  let value = 0;
  for (const row of rows) {
    if (isCashSymbol(row.symbol)) continue;
    cost += row.costInCurrency;
    value += row.marketValue;
  }
  return { cost, gain: value - cost };
}
