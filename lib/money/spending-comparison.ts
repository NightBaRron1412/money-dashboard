import type { CurrencyCode, Transaction } from "./database.types";
import { convertCurrency, type FxRates } from "./fx";
import { monthlyAmount } from "./transaction-filters";

type Entry = Pick<
  Transaction,
  | "date"
  | "type"
  | "category"
  | "amount"
  | "currency"
  | "exclude_from_monthly"
  | "personal_share_percent"
  | "refunded_amount"
  | "refund_of_transaction_id"
>;

// Compare equal elapsed days for an open month. Completed months use their actual lengths.
export function spendingComparison(
  entries: Entry[],
  today: string,
  period: "current" | "previous",
  currency: CurrencyCode,
  fx: FxRates
) {
  const [year, month, day] = today.split("-").map(Number);
  const offset = period === "current" ? 0 : 1;
  const end = (back: number) =>
    new Date(Date.UTC(year, month - offset - back, 0)).toISOString().slice(0, 10);
  const current = end(0);
  const prior = end(1);
  const closed = offset === 1 || current === today;
  const limit = closed ? 31 : Math.min(day, Number(prior.slice(-2)));
  const groups = new Map<string, [number, number]>();
  const totals = [0, 0];
  const keys = [current.slice(0, 7), prior.slice(0, 7)];
  for (const entry of entries) {
    if (
      entry.type !== "expense" ||
      entry.exclude_from_monthly ||
      Number(entry.date.slice(-2)) > limit
    )
      continue;
    const side = keys.indexOf(entry.date.slice(0, 7));
    if (side < 0) continue;
    const amount = convertCurrency(monthlyAmount(entry), entry.currency, currency, fx);
    if (amount <= 0) continue;
    const category = entry.category || "Other";
    const pair = groups.get(category) ?? [0, 0];
    pair[side] += amount;
    totals[side] += amount;
    groups.set(category, pair);
  }
  if (!totals[0] || !totals[1]) return null;
  const cents = (v: number) => Math.round(v * 100) / 100;
  const change = cents(totals[0] - totals[1]);
  const rows = Array.from(groups, ([name, [now, before]]) => ({
    name,
    now,
    before,
    delta: cents(now - before),
  })).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  const driver = rows.find((row) => row.delta * change > 0);
  return { keys, totals, change, rows, driver, days: closed ? null : limit };
}
