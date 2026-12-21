import type { CurrencyCode, Holding } from "./database.types";
import { CASH_SYMBOL_CURRENCY, isCashSymbol, quoteCurrency } from "./net-worth";
import type { QuoteResult } from "./yahoo-finance";

/** Told to the assistant so an unknown price is never read as a loss. */
export const MISSING_PRICE_RULE =
  `If something is marked "price unavailable" or "unavailable", say you don't have it right now. Never treat it as zero or a loss, and never estimate it or a total that includes it.`;

/**
 * The assistant's view of each holding, one line per holding. A holding without
 * a price says so and stays out of `valueBase`, because 0 would read as a total loss.
 */
export function describeHoldings(
  holdings: Holding[],
  quotes: Record<string, QuoteResult | undefined>,
  toBase: (amount: number, from: CurrencyCode) => number
): { lines: string[]; valueBase: number } {
  const signed = (n: number, digits: number) => `${n >= 0 ? "+" : ""}${n.toFixed(digits)}`;
  let valueBase = 0;
  const lines = holdings.map((h) => {
    const symbol = h.symbol.toUpperCase();
    const quote = quotes[symbol];
    const price = isCashSymbol(symbol) ? 1 : quote?.price ?? 0;
    const costBase = toBase(h.cost_basis, h.cost_currency);
    const label = `${h.symbol} (${quote?.name ?? h.symbol}): ${h.shares} shares`;
    if (!(price > 0)) return `${label}, price unavailable, so value and gain/loss are unknown (cost ${costBase.toFixed(0)})`;

    const currency = CASH_SYMBOL_CURRENCY[symbol] ?? quoteCurrency(quote?.currency);
    const value = toBase(h.shares * price, currency);
    const gain = value - costBase;
    const pct = costBase > 0 ? (gain / costBase) * 100 : 0;
    valueBase += value;
    return `${label} @ ${price.toFixed(2)}, value ${value.toFixed(0)}, gain/loss ${signed(gain, 0)} (${signed(pct, 1)}%), today ${signed(quote?.changePercent ?? 0, 2)}%`;
  });
  return { lines, valueBase };
}
