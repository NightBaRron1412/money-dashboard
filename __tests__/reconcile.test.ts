import { describe, expect, it } from "vitest";
import type { Transaction } from "@/lib/money/database.types";
import { explainDifference } from "@/lib/money/reconcile";

const tx = (p: Partial<Transaction>): Transaction => ({
  id: "t", user_id: "o", type: "expense", date: "2026-11-20", amount: 10, currency: "EGP", category: null,
  account_id: "bank", from_account_id: null, to_account_id: null, merchant: null, notes: null,
  is_recurring: false, exclude_from_monthly: false, goal_id: null, recurrence: null, linked_charge_id: null,
  idempotency_key: null, received_amount: null, created_at: "2026-11-20", ...p,
});

describe("explainDifference", () => {
  it("explains a transfer already recorded but still pending at the bank", () => {
    const transactions = [
      tx({ id: "rent", amount: 2000, date: "2026-11-02" }),
      tx({ id: "xfer", type: "transfer", account_id: null, from_account_id: "bank", to_account_id: "broker", amount: 5000, date: "2026-11-28" }),
      tx({ id: "later", amount: 30, date: "2026-12-02" }),
    ];
    const r = explainDifference({ accountId: "bank", startingBalance: 10000, statementDate: "2026-11-29", statementBalance: 8000, transactions, payments: [] });
    expect(r.ledgerBalance).toBe(3000);
    expect(r.difference).toBe(5000);
    expect(r.likelyCauses.map((c) => c.tx.id)).toEqual(["xfer"]);
    expect(r.laterEntries.map((t) => t.id)).toEqual(["later"]);
  });

  it("spots a sign error and duplicate entries", () => {
    const transactions = [
      tx({ id: "wrong", type: "income", amount: 40, date: "2026-11-10" }),
      tx({ id: "a", amount: 12.5, merchant: "Cafe", date: "2026-11-12" }),
      tx({ id: "b", amount: 12.5, merchant: "Cafe", date: "2026-11-13" }),
    ];
    // Ledger: 100 + 40 − 12.50 − 12.50 = 115. The 40 was really an expense, so the bank shows 35.
    const r = explainDifference({ accountId: "bank", startingBalance: 100, statementDate: "2026-11-29", statementBalance: 35, transactions, payments: [] });
    expect(r.difference).toBe(-80);
    expect(r.likelyCauses.find((c) => c.tx.id === "wrong")?.why).toMatch(/wrong direction/);
    expect(r.duplicates.map(([x, y]) => [x.id, y.id])).toEqual([["a", "b"]]);
  });

  it("subtracts card payments made from the account up to the statement date", () => {
    const r = explainDifference({
      accountId: "bank", startingBalance: 500, statementDate: "2026-11-29", statementBalance: 400, transactions: [],
      payments: [
        { id: "p1", user_id: "o", card_id: "c", account_id: "bank", date: "2026-11-15", amount: 100, notes: null, created_at: "" },
        { id: "p2", user_id: "o", card_id: "c", account_id: "bank", date: "2026-12-01", amount: 50, notes: null, created_at: "" },
      ],
    });
    expect(r.ledgerBalance).toBe(400);
    expect(r.difference).toBe(0);
  });
});
