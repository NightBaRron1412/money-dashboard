import type {
  Account,
  CreditCard,
  CreditCardCharge,
  CreditCardPayment,
  CurrencyCode,
  Dividend,
  Holding,
  NetWorthSnapshot,
  Transaction,
} from "./database.types";
import { getInvestmentCash } from "./account-balances";
import { isCashSymbol, quoteCurrency } from "./net-worth";

/** Daily closes for one symbol, oldest first, dates as YYYY-MM-DD in the exchange's time zone. */
export interface PriceHistory {
  currency: string;
  closes: { date: string; close: number }[];
}

export interface HistoryPoint {
  date: string;
  value: number;
}

export interface NetWorthHistoryInput {
  /** First and last day, inclusive (YYYY-MM-DD). */
  start: string;
  end: string;
  /** Today's net worth exactly as the dashboard shows it; the line ends here. */
  current: number;
  baseCurrency: CurrencyCode;
  toBase: (amount: number, from: CurrencyCode) => number;
  accounts: Account[];
  transactions: Transaction[];
  holdings: Holding[];
  dividends: Dividend[];
  creditCards: CreditCard[];
  creditCardCharges: CreditCardCharge[];
  creditCardPayments: CreditCardPayment[];
  /** Live quotes, used for a symbol with no price history. */
  quotes: Record<string, { price: number; currency?: string } | undefined>;
  priceHistory: Record<string, PriceHistory | undefined>;
  snapshots: NetWorthSnapshot[];
  /** Converts a snapshot saved in another base currency. */
  convertSnapshot?: (amount: number, from: CurrencyCode) => number;
}

export interface NetWorthHistory {
  points: HistoryPoint[];
  /** How many saved snapshots anchor the line. */
  anchors: number;
  /** Symbols priced at today's quote for every day because no history was available. */
  heldFlat: string[];
  /** Today's official figure minus the rebuilt one, before pinning: how far the rebuild misses today. */
  gap: number;
  /** Each priced holding's value per day (same days as `points`), in base currency. */
  bySymbol: Record<string, number[]>;
}

/**
 * Snapshots saved before this day used an older net worth formula (changed in
 * "count broker cash once in net worth", Nov 29 2026) and older account data
 * (the EGP broker wallet and ESPP tracking were reconciled that day). They
 * don't line up with today's figures, so they are not used as pins.
 */
export const SNAPSHOT_FORMULA_SINCE = "2026-11-29";

const TRADE_WORDS = /\b(buy|bought|sell|sold|purchased?)\b/i;
const COST_WORDS = /\b(fees?|commissions?|interest|tax(es)?|withholding|dividends?)\b/i;

/**
 * Whether a brokerage income or expense is a trade (cash for shares and back)
 * rather than a real gain or loss. Almost everything a brokerage ledger holds
 * is a trade, and a missed trade would show as a fake cliff, so it counts as
 * one unless it plainly reads as a fee, commission, interest, tax or dividend
 * (and does not also name a buy or sell, which a trade with its commission does).
 * A transaction tagged "Investing" is always a trade.
 */
export function isBrokerageTrade(tx: Transaction): boolean {
  if (tx.type !== "income" && tx.type !== "expense") return false;
  if ((tx.category ?? "").trim().toLowerCase() === "investing") return true;
  const text = `${tx.merchant ?? ""} ${tx.notes ?? ""} ${tx.category ?? ""}`;
  // "Buy ABC, includes $5 commission" is still a trade.
  if (TRADE_WORDS.test(text)) return true;
  return !COST_WORDS.test(text);
}

/** Card balance corrections are saved as a charge or payment with this note. */
const isCorrectionNote = (notes?: string | null) => (notes ?? "").trim().toLowerCase() === "balance correction";

const DAY_MS = 86_400_000;
const toKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const toMs = (key: string) => Date.parse(`${key}T00:00:00Z`);

export function eachDay(start: string, end: string): string[] {
  const out: string[] = [];
  for (let t = toMs(start), last = toMs(end); t <= last; t += DAY_MS) out.push(toKey(t));
  return out;
}

/** Signed effect of one transaction on one account's ledger, matching computeAccountBalance. */
function ledgerDelta(tx: Transaction, accountId: string): number {
  if (tx.type === "income") return tx.account_id === accountId ? tx.amount : 0;
  if (tx.type === "expense") return tx.account_id === accountId ? -tx.amount : 0;
  let delta = 0;
  if (tx.type === "transfer") {
    if (tx.from_account_id === accountId) delta -= tx.amount;
    if (tx.to_account_id === accountId) delta += tx.received_amount ?? tx.amount;
  } else if (tx.type === "correction") {
    if (tx.to_account_id === accountId) delta += tx.amount;
    if (tx.from_account_id === accountId) delta -= tx.amount;
  }
  return delta;
}

/** Latest close on or before each day; before the first close, the first close. */
function priceSeries(days: string[], history: PriceHistory): number[] {
  const closes = history.closes;
  const out: number[] = [];
  let i = 0;
  for (const day of days) {
    while (i + 1 < closes.length && closes[i + 1].date <= day) i++;
    out.push(closes[i].close);
  }
  return out;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Daily net worth, back-calculated: every account's ledger, card balance and
 * dividend replayed to each day, plus today's holdings at each day's close.
 * The result is then pinned to real data: it ends exactly at `current`, and it
 * passes through each saved snapshot (skipping ones far out of line with the
 * rest, such as a day captured mid-setup), with the gap between pins spread
 * linearly so the line never jumps.
 */
export function buildNetWorthHistory(input: NetWorthHistoryInput): NetWorthHistory {
  const { start, end, toBase, accounts, transactions, holdings, quotes, priceHistory } = input;
  const days = eachDay(start, end);
  if (days.length === 0) return { points: [], anchors: 0, heldFlat: [], gap: 0, bySymbol: {} };

  // 1. Ledger balance of every account at the end of each day, in its own currency.
  const ledger = new Map<string, number[]>();
  for (const acct of accounts) {
    const deltas = new Map<string, number>();
    let opening = acct.starting_balance ?? 0;
    const add = (date: string, amount: number) => {
      if (!amount) return;
      if (date < start) opening += amount;
      else if (date <= end) deltas.set(date, (deltas.get(date) ?? 0) + amount);
    };
    for (const tx of transactions) {
      const delta = ledgerDelta(tx, acct.id);
      // A balance correction fixes a ledger that had drifted from the real
      // balance: the gap built up over time, not on the day it was noticed.
      // Restate the past with it (count it as if it always happened) so it
      // never shows as a one-day loss or gain.
      // A brokerage trade swaps cash for shares (or back). Shares are held at
      // today's count for every day, so a trade must not move the line either.
      // Fees, interest and transfers are real changes and move it on their day.
      // A transfer with only one side recorded moved money to or from a place
      // the app doesn't track; it is still yours, so it restates the past too
      // instead of showing as a dip (or jump) between the two dates.
      const oneSided = tx.type === "transfer" && (!tx.from_account_id || !tx.to_account_id);
      if (tx.type === "correction" || oneSided || (acct.type === "investing" && isBrokerageTrade(tx))) {
        if (delta && tx.date <= end) opening += delta;
      } else add(tx.date, delta);
    }
    for (const p of input.creditCardPayments) if (p.account_id === acct.id) add(p.date, -p.amount);
    let running = opening;
    ledger.set(acct.id, days.map((day) => (running += deltas.get(day) ?? 0)));
  }

  // 2. Everything that is not a security, in base currency per day.
  const other = new Array<number>(days.length).fill(0);
  const addSeries = (deltaByDay: Map<string, number>, opening: number, sign: 1 | -1) => {
    let running = opening;
    days.forEach((day, i) => {
      running += deltaByDay.get(day) ?? 0;
      other[i] += sign * running;
    });
  };

  for (const acct of accounts) {
    const series = ledger.get(acct.id)!;
    if (acct.type === "checking") {
      series.forEach((bal, i) => (other[i] += toBase(bal, acct.currency)));
    } else if (acct.type === "investing") {
      if (acct.balance_details?.investment_cash_source === "ledger") {
        series.forEach((bal, i) => (other[i] += toBase(bal, acct.currency)));
      } else {
        // Cash comes from today's CASH/CASHCAD positions, which have no past.
        // Walk them back with the ledger's own movements (transfers in and
        // out, deposits), so moving money between accounts stays neutral.
        const last = series.length - 1;
        let todayCash = 0;
        for (const [code, amount] of Object.entries(getInvestmentCash(acct, series[last], holdings))) {
          todayCash += toBase(amount ?? 0, code as CurrencyCode);
        }
        series.forEach((bal, i) => (other[i] += todayCash + toBase(bal - series[last], acct.currency)));
      }
    }
  }

  const dividendDeltas = new Map<string, number>();
  let dividendOpening = 0;
  for (const d of input.dividends) {
    if (d.reinvested || d.date > end) continue;
    const amount = toBase(d.amount, d.currency);
    if (d.date < start) dividendOpening += amount;
    else dividendDeltas.set(d.date, (dividendDeltas.get(d.date) ?? 0) + amount);
  }
  addSeries(dividendDeltas, dividendOpening, 1);

  const cardCurrency = new Map(input.creditCards.map((c) => [c.id, c.currency as CurrencyCode]));
  const debtDeltas = new Map<string, number>();
  let debtOpening = 0;
  const addDebt = (cardId: string, date: string, amount: number, notes?: string | null) => {
    const currency = cardCurrency.get(cardId);
    if (!currency || date > end) return;
    const base = toBase(amount, currency);
    // A card balance correction restates the past, like an account correction.
    if (date < start || isCorrectionNote(notes)) debtOpening += base;
    else debtDeltas.set(date, (debtDeltas.get(date) ?? 0) + base);
  };
  for (const c of input.creditCardCharges) addDebt(c.card_id, c.date, c.amount, c.notes);
  for (const p of input.creditCardPayments) addDebt(p.card_id, p.date, -p.amount, p.notes);
  addSeries(debtDeltas, debtOpening, -1);

  // 3. Securities: today's shares at each day's close.
  const heldFlat = new Set<string>();
  const securities = new Array<number>(days.length).fill(0);
  const bySymbol: Record<string, number[]> = {};
  const addHolding = (sym: string, i: number, value: number) => {
    securities[i] += value;
    (bySymbol[sym] ??= new Array<number>(days.length).fill(0))[i] += value;
  };
  for (const h of holdings) {
    const sym = h.symbol.toUpperCase();
    if (isCashSymbol(sym) || !(h.shares > 0)) continue;
    // Same inclusion rule as computeInvestmentsBase: no live quote means the
    // current total leaves this holding out, so every past day must too, or
    // pinning to today would turn its whole value into a fake loss.
    const quote = quotes[sym];
    if (!(quote && quote.price > 0)) continue;
    const history = priceHistory[sym];
    if (history && Array.isArray(history.closes) && history.closes.length > 0) {
      const currency = quoteCurrency(history.currency);
      priceSeries(days, history).forEach((price, i) => addHolding(sym, i, h.shares * toBase(price, currency)));
    } else {
      heldFlat.add(sym);
      const value = h.shares * toBase(quote.price, quoteCurrency(quote.currency));
      for (let i = 0; i < days.length; i++) addHolding(sym, i, value);
    }
  }

  const raw = days.map((_, i) => other[i] + securities[i]);

  // 4. Pin to real data. Offsets are measured where we know the true value.
  const convertSnapshot = input.convertSnapshot ?? ((amount: number) => amount);
  const index = new Map(days.map((d, i) => [d, i]));
  const pins: { i: number; offset: number }[] = [];
  for (const s of input.snapshots) {
    if (s.date < SNAPSHOT_FORMULA_SINCE) continue;
    const i = index.get(s.date);
    if (i == null || i === days.length - 1) continue;
    pins.push({ i, offset: convertSnapshot(s.total_base, s.base_currency) - raw[i] });
  }
  const last = days.length - 1;
  const todayOffset = input.current - raw[last];
  let anchors = 0;
  if (pins.length > 0) {
    const mid = median([...pins.map((p) => p.offset), todayOffset]);
    const tolerance = Math.max(250, Math.abs(input.current) * 0.1);
    const kept = pins.filter((p) => Math.abs(p.offset - mid) <= tolerance).sort((a, b) => a.i - b.i);
    anchors = kept.length;
    pins.length = 0;
    pins.push(...kept);
  }
  pins.push({ i: last, offset: todayOffset });

  const points: HistoryPoint[] = days.map((date, i) => {
    let offset: number;
    const next = pins.findIndex((p) => p.i >= i);
    if (next <= 0) offset = pins[Math.max(next, 0)].offset;
    else {
      const a = pins[next - 1];
      const b = pins[next];
      offset = a.offset + ((b.offset - a.offset) * (i - a.i)) / (b.i - a.i);
    }
    return { date, value: raw[i] + offset };
  });
  points[last] = { date: days[last], value: input.current };

  return { points, anchors, heldFlat: [...heldFlat], gap: todayOffset, bySymbol };
}

/** Parse a Yahoo v8 chart response into daily closes. */
export function parseYahooChart(json: unknown): PriceHistory | null {
  const result = (json as { chart?: { result?: unknown[] } })?.chart?.result?.[0] as
    | {
        meta?: { currency?: string; gmtoffset?: number };
        timestamp?: number[];
        indicators?: { quote?: { close?: (number | null)[] }[] };
      }
    | undefined;
  const stamps = result?.timestamp;
  const closes = result?.indicators?.quote?.[0]?.close;
  if (!stamps || !closes) return null;
  const offset = result?.meta?.gmtoffset ?? 0;
  const byDate = new Map<string, number>();
  stamps.forEach((t, i) => {
    const close = closes[i];
    if (typeof close === "number" && Number.isFinite(close) && close > 0) {
      byDate.set(toKey((t + offset) * 1000), close);
    }
  });
  const sorted = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, close]) => ({ date, close }));
  return sorted.length ? { currency: result?.meta?.currency ?? "USD", closes: sorted } : null;
}

export interface DayDriver {
  label: string;
  amount: number;
  /** "price" for a holding's price move; otherwise a ledger entry. */
  kind?: "price";
}

/**
 * What moved net worth between two days (after `from`, up to and including `to`):
 * income, spending and card charges from the ledger, in
 * base currency. Transfers between your own accounts cancel out and are left
 * out. With `holdings`, each holding's price move is a driver too. Whatever
 * is left is returned as `other` (prices, when `holdings` is not given, and the
 * line being pinned to saved snapshots).
 */
export function explainChange(input: {
  from: string;
  to: string;
  change: number;
  toBase: (amount: number, from: CurrencyCode) => number;
  transactions: Transaction[];
  creditCardCharges: CreditCardCharge[];
  creditCards: CreditCard[];
  /** Brokerage trades are kept neutral in the history, so they are left out here too. */
  investingAccountIds?: Set<string>;
  /** Value per day of each holding, from buildNetWorthHistory's `bySymbol`, with its days. */
  holdings?: { days: string[]; bySymbol: Record<string, number[]> };
}): { drivers: DayDriver[]; other: number } {
  const { from, to, toBase } = input;
  const investing = input.investingAccountIds ?? new Set<string>();
  const inWindow = (date: string) => date > from && date <= to;
  const drivers: DayDriver[] = [];
  for (const tx of input.transactions) {
    if (!inWindow(tx.date)) continue;
    if (tx.account_id && investing.has(tx.account_id) && isBrokerageTrade(tx)) continue;
    const amount = toBase(tx.amount, tx.currency);
    if (tx.type === "income" && tx.account_id) drivers.push({ label: tx.merchant || tx.category || "Income", amount });
    else if (tx.type === "expense" && tx.account_id) drivers.push({ label: tx.merchant || tx.category || "Expense", amount: -amount });
    // Corrections restate the whole history (see buildNetWorthHistory), so
    // they never move a single day and are not drivers.
  }
  const currency = new Map(input.creditCards.map((c) => [c.id, c.currency as CurrencyCode]));
  for (const c of input.creditCardCharges) {
    const code = currency.get(c.card_id);
    if (!code || !inWindow(c.date) || isCorrectionNote(c.notes)) continue;
    drivers.push({ label: c.merchant || c.category || "Card charge", amount: -toBase(c.amount, code) });
  }
  // Price moves of each holding over the window, so a market day names the
  // stock that moved instead of hiding it in "other".
  if (input.holdings) {
    const { days, bySymbol } = input.holdings;
    const at = (date: string) => {
      // Last day on or before `date`.
      let i = -1;
      for (let k = 0; k < days.length && days[k] <= date; k++) i = k;
      return i;
    };
    const a = at(from);
    const b = at(to);
    if (a >= 0 && b > a) {
      for (const [sym, series] of Object.entries(bySymbol)) {
        const move = series[b] - series[a];
        if (Math.abs(move) >= 0.5) drivers.push({ label: `${sym} shares`, amount: move, kind: "price" });
      }
    }
  }
  drivers.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  const explained = drivers.reduce((s, d) => s + d.amount, 0);
  return { drivers, other: input.change - explained };
}
