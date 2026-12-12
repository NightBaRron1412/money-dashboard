import type { CurrencyCode } from "./database.types";
import { fetchYahooQuotes, type QuoteResult } from "./yahoo-finance";
import { plausibleFx } from "./fx";

export type FxRates = { USDCAD: number; USDEGP: number };
export type { QuoteResult as StockQuote };

let cachedFx: { rates: FxRates; fetchedAt: number } | null = null;
let cachedStocks: { quotes: Record<string, QuoteResult>; expiresAt: number } | null = null;

const FX_FRESH_MS = 30 * 60 * 1000;
/** A last good rate is still better than none for this long. */
const FX_STALE_OK_MS = 24 * 60 * 60 * 1000;

/**
 * Live USD/CAD and USD/EGP, or the last good pair from the past day, or null.
 * Never a made-up 1:1 rate: that once priced EGP like USD and USD like CAD,
 * which is what made saved net worth swing by tens of thousands a day.
 */
export async function fetchServerFxRates(): Promise<FxRates | null> {
  if (cachedFx && Date.now() - cachedFx.fetchedAt < FX_FRESH_MS) return cachedFx.rates;
  try {
    const data = await fetchYahooQuotes(["USDCAD=X", "USDEGP=X"]);
    const rates = { USDCAD: data["USDCAD=X"]?.price, USDEGP: data["USDEGP=X"]?.price };
    if (plausibleFx(rates)) {
      cachedFx = { rates, fetchedAt: Date.now() };
      return rates;
    }
    console.error("Implausible or missing FX rates from Yahoo:", rates);
  } catch (err) {
    console.error("Failed to fetch FX rates from Yahoo:", err);
  }
  if (cachedFx && Date.now() - cachedFx.fetchedAt < FX_STALE_OK_MS) return cachedFx.rates;
  return null;
}

/**
 * Rates for text answers (AI routes) that must not fail outright. Prefer
 * fetchServerFxRates wherever a wrong rate would be saved or shown as fact.
 */
export async function getServerFxRates(): Promise<FxRates> {
  return (await fetchServerFxRates()) ?? { USDCAD: 1, USDEGP: 1 };
}

export async function getStockQuotes(symbols: string[]): Promise<Record<string, QuoteResult>> {
  if (symbols.length === 0) return {};

  const key = [...symbols].sort().join(",");
  if (cachedStocks && Date.now() < cachedStocks.expiresAt) {
    if (symbols.every((s) => s in cachedStocks!.quotes)) return cachedStocks.quotes;
  }

  try {
    const quotes = await fetchYahooQuotes(symbols);
    // Only cache a complete answer; a failed symbol comes back priced at 0.
    if (Object.values(quotes).every((q) => q.price > 0)) {
      cachedStocks = { quotes, expiresAt: Date.now() + 15 * 60 * 1000 };
    }
    return quotes;
  } catch (err) {
    console.error("Failed to fetch stock quotes from Yahoo:", err);
  }

  return {};
}

function safeRate(n: number): number {
  return Number.isFinite(n) && n > 0 ? n : 1;
}

export function convertToBase(
  amount: number,
  from: CurrencyCode,
  baseCurrency: CurrencyCode,
  fx: FxRates
): number {
  if (!Number.isFinite(amount)) return 0;
  if (from === baseCurrency) return amount;

  const USDCAD = safeRate(fx.USDCAD);
  const USDEGP = safeRate(fx.USDEGP);

  const usd =
    from === "USD" ? amount : from === "CAD" ? amount / USDCAD : amount / USDEGP;

  return baseCurrency === "USD" ? usd : baseCurrency === "CAD" ? usd * USDCAD : usd * USDEGP;
}
