import type { CurrencyCode } from "./database.types";

// Every amount carries an unambiguous label: CA$, US$, EGP. Bare "$" is never shown.
function label(formatted: string, currency: CurrencyCode) {
  return currency === "USD" ? formatted.replace("$", "US$") : formatted;
}
const clean = (amount: number) => (Math.abs(amount) < 0.005 ? 0 : amount);

const standard = new Map<CurrencyCode, Intl.NumberFormat>();
const compact = new Map<CurrencyCode, Intl.NumberFormat>();

function formatter(currency: CurrencyCode, abbreviated: boolean) {
  const cache = abbreviated ? compact : standard;
  let format = cache.get(currency);
  if (!format) {
    format = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      ...(abbreviated
        ? { notation: "compact", compactDisplay: "short", maximumFractionDigits: 1 } as const
        : { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    });
    cache.set(currency, format);
  }
  return format;
}

export function formatMoney(amount: number, currency: CurrencyCode): string {
  return label(formatter(currency, false).format(clean(amount)), currency);
}

export function formatMoneyCompact(amount: number, currency: CurrencyCode): string {
  return label(formatter(currency, true).format(clean(amount)), currency);
}
