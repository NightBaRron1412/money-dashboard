import type { CreditCardCharge, CreditCardPayment } from "./database.types";

export interface StatementSummary {
  /** Last statement closing date (YYYY-MM-DD), on or before today. */
  closedOn: string;
  /** Next closing date. */
  nextCloseOn: string;
  /** Payment due date for the last statement. */
  dueOn: string;
  /** Balance owed when the last statement closed. */
  statementBalance: number;
  /** Payments and credits since that close, applied to the statement first. */
  paidSinceClose: number;
  /** What's still due on the last statement (never negative). */
  remainingDue: number;
  /** Charges in the current cycle (they'll appear on the next statement). */
  newSinceClose: number;
}

function iso(y: number, m: number, d: number) {
  // Clamp to the month's last day so a 31st statement day works in short months.
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10);
}

/**
 * Statement view for a card that closes on `statementDay` each month and is due
 * on `dueDay` (the following month when dueDay ≤ statementDay).
 * Balances use the same ledger as the card total: charges minus payments/credits.
 */
export function summarizeStatement(input: {
  cardId: string;
  statementDay: number;
  dueDay: number;
  today: string;
  charges: CreditCardCharge[];
  payments: CreditCardPayment[];
}): StatementSummary {
  const { cardId, statementDay, dueDay, today } = input;
  const [y, m] = today.split("-").map(Number);
  const closeThisMonth = iso(y, m - 1, statementDay);
  const closedOn = closeThisMonth <= today ? closeThisMonth : iso(y, m - 2, statementDay);
  const [cy, cm] = closedOn.split("-").map(Number);
  const nextCloseOn = iso(cy, cm, statementDay);
  const dueOn = dueDay > statementDay ? iso(cy, cm - 1, dueDay) : iso(cy, cm, dueDay);

  const charges = input.charges.filter((c) => c.card_id === cardId);
  const payments = input.payments.filter((p) => p.card_id === cardId);
  const sum = (xs: { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0);
  const round = (n: number) => Math.round(n * 100) / 100;

  const statementBalance = round(sum(charges.filter((c) => c.date <= closedOn)) - sum(payments.filter((p) => p.date <= closedOn)));
  const paidSinceClose = round(sum(payments.filter((p) => p.date > closedOn)));
  const newSinceClose = round(sum(charges.filter((c) => c.date > closedOn && c.date <= nextCloseOn)));
  return {
    closedOn,
    nextCloseOn,
    dueOn,
    statementBalance,
    paidSinceClose,
    remainingDue: round(Math.max(0, statementBalance - paidSinceClose)),
    newSinceClose,
  };
}
