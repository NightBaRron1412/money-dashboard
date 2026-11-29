import type { CreditCardPayment, Transaction } from "./database.types";
import { computeAccountBalance } from "./queries";

/** Signed effect of one record on an account (positive = money in). */
export function effectOn(accountId: string, t: Transaction): number {
  if (t.type === "income" && t.account_id === accountId) return t.amount;
  if (t.type === "expense" && t.account_id === accountId) return -t.amount;
  if (t.type === "transfer" || t.type === "correction") {
    let v = 0;
    if (t.from_account_id === accountId) v -= t.amount;
    if (t.to_account_id === accountId) v += t.type === "transfer" ? t.received_amount ?? t.amount : t.amount;
    return v;
  }
  return 0;
}

export interface ReconcileExplanation {
  ledgerBalance: number;
  /** statement − ledger: positive means the bank shows more money than the dashboard. */
  difference: number;
  /** Entries dated after the statement; they are excluded from the ledger figure. */
  laterEntries: Transaction[];
  /** One entry that alone explains the gap (missing at the bank, or entered with the wrong sign). */
  likelyCauses: { tx: Transaction; why: string }[];
  duplicates: [Transaction, Transaction][];
}

const cents = (n: number) => Math.round(n * 100);

/**
 * Walks from a statement balance to the exact difference and the records most
 * likely to explain it. Pure: callers decide what to change.
 */
export function explainDifference(input: {
  accountId: string;
  startingBalance: number;
  statementDate: string;
  statementBalance: number;
  transactions: Transaction[];
  payments: CreditCardPayment[];
  windowDays?: number;
}): ReconcileExplanation {
  const { accountId, statementDate, statementBalance, windowDays = 45 } = input;
  const upTo = input.transactions.filter((t) => t.date <= statementDate);
  const ledgerBalance = computeAccountBalance(
    accountId,
    upTo,
    input.startingBalance,
    input.payments.filter((p) => p.date <= statementDate),
  );
  const difference = Math.round((statementBalance - ledgerBalance) * 100) / 100;

  const touches = (t: Transaction) => effectOn(accountId, t) !== 0;
  const laterEntries = input.transactions.filter((t) => t.date > statementDate && touches(t));
  const since = new Date(Date.parse(statementDate + "T00:00:00Z") - windowDays * 86_400_000).toISOString().slice(0, 10);
  const recent = upTo.filter((t) => t.date >= since && touches(t));

  const likelyCauses: ReconcileExplanation["likelyCauses"] = [];
  if (cents(difference) !== 0) {
    for (const t of recent) {
      const e = effectOn(accountId, t);
      if (cents(-e) === cents(difference)) likelyCauses.push({ tx: t, why: "Recorded here but not on the statement yet (pending or missing at the bank)" });
      else if (cents(-2 * e) === cents(difference)) likelyCauses.push({ tx: t, why: "Entered in the wrong direction (counts twice)" });
    }
  }

  const duplicates: [Transaction, Transaction][] = [];
  const sorted = [...recent].sort((a, b) => a.date.localeCompare(b.date));
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i], b = sorted[j];
      if ((Date.parse(b.date) - Date.parse(a.date)) / 86_400_000 > 3) break;
      if (cents(effectOn(accountId, a)) !== cents(effectOn(accountId, b))) continue;
      const ma = (a.merchant ?? "").trim().toLowerCase(), mb = (b.merchant ?? "").trim().toLowerCase();
      if (ma && mb && ma !== mb) continue;
      if (a.linked_charge_id && a.linked_charge_id === b.linked_charge_id) continue;
      duplicates.push([a, b]);
    }
  }

  return { ledgerBalance, difference, laterEntries, likelyCauses, duplicates };
}
