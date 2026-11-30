import { describe, expect, it } from "vitest";
import type { Account, Transaction } from "@/lib/money/database.types";
import { buildLedger } from "@/lib/money/ledger";
import { computeAccountBalance } from "@/lib/money/queries";

const acct = { id: "bank", user_id: "o", name: "Bank", type: "checking", currency: "CAD", starting_balance: 100, position: null, color: null, archived: false, created_at: "" } as Account;
const tx = (p: Partial<Transaction>): Transaction => ({ id: Math.random().toString(), user_id: "o", type: "expense", date: "2026-11-01", amount: 10, currency: "CAD", category: null, account_id: "bank", from_account_id: null, to_account_id: null, merchant: null, notes: null, recurrence: null, is_recurring: false, exclude_from_monthly: false, goal_id: null, linked_charge_id: null, idempotency_key: null, received_amount: null, created_at: "2026-11-01T00:00:00Z", ...p });

describe("buildLedger", () => {
  it("runs the balance through income, expenses, transfers and card payments, ending at the account balance", () => {
    const txs = [
      tx({ type: "income", amount: 50, date: "2026-11-02" }),
      tx({ amount: 20, date: "2026-11-03" }),
      tx({ type: "transfer", account_id: null, from_account_id: "bank", to_account_id: "save", amount: 30, date: "2026-11-04" }),
      tx({ type: "transfer", account_id: null, from_account_id: "usd", to_account_id: "bank", amount: 10, received_amount: 14, date: "2026-11-05" }),
      tx({ account_id: "other", amount: 999 }),
    ];
    const payments = [{ id: "p", user_id: "o", card_id: "c", account_id: "bank", date: "2026-11-06", amount: 5, notes: null, created_at: "2026-11-06" }];
    const rows = buildLedger(acct, txs, payments, [{ id: "c", name: "Visa" } as never]);
    expect(rows.map((r) => r.running_balance)).toEqual([150, 130, 100, 114, 109]);
    expect(rows.at(-1)?.merchant).toBe("Visa payment");
    expect(rows.at(-1)?.running_balance).toBe(computeAccountBalance("bank", txs, 100, payments));
  });
});
