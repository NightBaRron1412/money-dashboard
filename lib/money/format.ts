import type { CurrencyCode } from "./database.types";

// Every amount carries an unambiguous label: CA$, US$, EGP. Bare "$" is never shown.
function label(formatted: string, currency: CurrencyCode) {
  return currency === "USD" ? formatted.replace("$", "US$") : formatted;
}
const clean = (amount: number) => (Math.abs(amount) < 0.005 ? 0 : amount);

export function formatMoney(amount: number, currency: CurrencyCode = "USD"): string {
  return label(
    new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(clean(amount)),
    currency,
  );
}

export function formatMoneyCompact(amount: number, currency: CurrencyCode = "USD"): string {
  return label(
    new Intl.NumberFormat("en-US", { style: "currency", currency, notation: "compact", compactDisplay: "short", maximumFractionDigits: 1 }).format(clean(amount)),
    currency,
  );
}
