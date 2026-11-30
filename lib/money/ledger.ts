import type { Account, CreditCard, CreditCardPayment, Transaction, TransactionWithBalance } from "./database.types";
import { effectOn } from "./reconcile";

/**
 * Every entry that moves money in or out of an account, oldest first, with the
 * balance after each one. Card payments made from the account count as outflows.
 * Matches the ledger the server's get_running_balance returns.
 */
export function buildLedger(
  account: Account,
  transactions: Transaction[],
  payments: CreditCardPayment[],
  cards: CreditCard[],
): TransactionWithBalance[] {
  const rows: (Transaction & { signed_amount: number })[] = [];
  for (const t of transactions) {
    const signed = effectOn(account.id, t);
    if (signed !== 0) rows.push({ ...t, signed_amount: signed });
  }
  for (const p of payments) {
    if (p.account_id !== account.id) continue;
    const card = cards.find((c) => c.id === p.card_id);
    rows.push({
      id: p.id, user_id: p.user_id, type: "expense", date: p.date, amount: p.amount, currency: account.currency,
      category: "CC Payment", account_id: account.id, from_account_id: null, to_account_id: null,
      merchant: card ? `${card.name} payment` : "Card payment", notes: p.notes, recurrence: null, is_recurring: false,
      exclude_from_monthly: true, goal_id: null, linked_charge_id: null, idempotency_key: null, received_amount: null,
      created_at: p.created_at, signed_amount: -p.amount,
    });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  let balance = account.starting_balance ?? 0;
  return rows.map((r) => {
    balance = Math.round((balance + r.signed_amount) * 100) / 100;
    return { ...r, running_balance: balance };
  });
}
