import type { Account, Holding, CurrencyCode } from "./database.types";
import { getInvestmentCash } from "./account-balances";
import { isCashSymbol } from "./net-worth";

type Row = {
  account_id: string;
  sym: string;
  marketValue: number;
  costInCurrency: number;
  hasPrice: boolean;
  shares: number;
};

export function allocation(
  rows: Row[],
  accounts: Account[],
  holdings: Holding[],
  balances: Record<string, number>,
  convert: (amount: number, currency: CurrencyCode) => number,
  filter: string
) {
  const totals = new Map<string, number>();
  for (const row of rows) {
    if ((filter && row.account_id !== filter) || isCashSymbol(row.sym) || !row.shares) continue;
    if (!row.hasPrice || !Number.isFinite(row.marketValue) || row.marketValue < 0) return null;
    totals.set(row.sym, (totals.get(row.sym) ?? 0) + row.marketValue);
  }
  let cash = 0;
  for (const account of accounts) {
    if (account.type !== "investing" || (filter && account.id !== filter)) continue;
    const wallet = getInvestmentCash(account, balances[account.id] ?? 0, holdings);
    for (const [currency, value] of Object.entries(wallet))
      cash += convert(value, currency as CurrencyCode);
  }
  if (cash < 0 || !Number.isFinite(cash)) return null;
  if (cash) totals.set("Brokerage cash", cash);
  return [...totals].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}

export function symbolGains(rows: Row[], filter: string) {
  const grouped = new Map<string, { cost: number; value: number; missing: boolean }>();
  for (const row of rows) {
    if ((filter && row.account_id !== filter) || isCashSymbol(row.sym) || !row.shares) continue;
    const entry = grouped.get(row.sym) ?? { cost: 0, value: 0, missing: false };
    entry.cost += row.costInCurrency;
    entry.value += row.marketValue;
    entry.missing ||= !row.hasPrice || row.costInCurrency <= 0;
    grouped.set(row.sym, entry);
  }
  return [...grouped]
    .flatMap(([name, g]) =>
      g.missing ? [] : [{ name, gain: (100 * (g.value - g.cost)) / g.cost }]
    )
    .sort((a, b) => b.gain - a.gain);
}

// Compound each external flow to the valuation date. Restrict to one
// sign change after netting same-day flows, so the root is unique.
export function moneyWeightedReturn(
  start: string,
  opening: number,
  end: string,
  closing: number,
  flows: { date: string; amount: number }[]
) {
  const valid = (d: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    Number.isFinite(Date.parse(d)) &&
    new Date(d).toISOString().slice(0, 10) === d;
  if (
    !valid(start) ||
    !valid(end) ||
    start >= end ||
    ![opening, closing].every((v) => Number.isFinite(v) && v >= 0)
  )
    return null;
  const amounts = new Map([
    [start, opening],
    [end, -closing],
  ]);
  for (const { date, amount } of flows) {
    if (!valid(date) || date < start || date > end || !Number.isFinite(amount) || amount === 0)
      return null;
    amounts.set(date, (amounts.get(date) ?? 0) + amount);
  }
  const entries = [...amounts]
    .filter(([, amount]) => amount !== 0)
    .sort(([a], [b]) => a.localeCompare(b));
  if (!entries.length || entries[0][1] <= 0 || entries.at(-1)![1] >= 0) return null;
  const firstOut = entries.findIndex(([, amount]) => amount < 0);
  if (entries.slice(firstOut).some(([, amount]) => amount > 0)) return null;
  const days = (Date.parse(end) - Date.parse(entries[0][0])) / 86400000;
  const weights = entries.map(([date, amount]) => ({
    amount,
    weight: (Date.parse(end) - Date.parse(date)) / 86400000 / days,
  }));
  const net = (logGrowth: number) =>
    weights.reduce((s, f) => s + f.amount * Math.exp(logGrowth * f.weight), 0);
  let lo = -32,
    hi = 32;
  if (!(net(lo) < 0 && net(hi) > 0)) return null;
  for (let i = 0; i < 90; i++) {
    const mid = (lo + hi) / 2;
    if (net(mid) > 0) hi = mid;
    else lo = mid;
  }
  const growth = Math.abs(lo + hi) < 1e-12 ? 0 : (lo + hi) / 2;
  return {
    start: entries[0][0],
    days,
    period: Math.expm1(growth),
    annual: days >= 365 ? Math.expm1((growth * 365) / days) : null,
    gain: closing - opening - flows.reduce((s, f) => s + f.amount, 0),
  };
}
