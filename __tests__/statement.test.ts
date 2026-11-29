import { describe, expect, it } from "vitest";
import type { CreditCardCharge, CreditCardPayment } from "@/lib/money/database.types";
import { summarizeStatement } from "@/lib/money/statement";

const ch = (date: string, amount: number): CreditCardCharge => ({ id: date + amount, user_id: "o", card_id: "c", date, amount, merchant: null, category: null, notes: null, linked_transaction_id: null, created_at: date });
const pay = (date: string, amount: number): CreditCardPayment => ({ id: "p" + date, user_id: "o", card_id: "c", account_id: "bank", date, amount, notes: null, created_at: date });

describe("summarizeStatement", () => {
  const charges = [ch("2026-10-20", 300), ch("2026-11-03", 100), ch("2026-11-10", 50), ch("2026-11-20", 80)];

  it("splits the closed statement from new charges and applies payments", () => {
    const s = summarizeStatement({ cardId: "c", statementDay: 15, dueDay: 8, today: "2026-11-29", charges, payments: [pay("2026-10-25", 300), pay("2026-11-18", 100)] });
    expect(s).toMatchObject({ closedOn: "2026-11-15", nextCloseOn: "2026-12-15", dueOn: "2026-12-08", statementBalance: 150, paidSinceClose: 100, remainingDue: 50, newSinceClose: 80 });
  });

  it("uses last month's close before this month's statement day, and same-month due dates", () => {
    const s = summarizeStatement({ cardId: "c", statementDay: 15, dueDay: 28, today: "2026-11-10", charges, payments: [] });
    expect(s).toMatchObject({ closedOn: "2026-10-15", dueOn: "2026-10-28", statementBalance: 0, newSinceClose: 450 });
  });

  it("clamps day 31 to short months and never shows a negative amount due", () => {
    const s = summarizeStatement({ cardId: "c", statementDay: 31, dueDay: 25, today: "2026-03-01", charges: [ch("2026-02-10", 20)], payments: [pay("2026-02-27", 50)] });
    expect(s.closedOn).toBe("2026-02-28");
    expect(s.remainingDue).toBe(0);
  });
});
