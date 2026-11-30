import { describe, expect, it } from "vitest";
import type { Transaction } from "@/lib/money/database.types";
import { findCaptureMatches, parseCapture, redactExcerpt } from "@/lib/money/capture";

const TODAY = "2026-11-29";

// Sanitized sample alerts; not real messages.
describe("parseCapture", () => {
  it("reads an EGP card purchase SMS with a balance it must ignore", () => {
    const d = parseCapture({
      source: "sms",
      sender: "QNB",
      text: "Your card ending 4821 was charged EGP 1,250.50 at CARREFOUR MAADI on 28/11/2026. Available balance EGP 9,400.00",
    }, TODAY);
    expect(d).toMatchObject({ kind: "expense", amount: 1250.5, currency: "EGP", merchant: "CARREFOUR MAADI", occurred_on: "2026-11-28", card_hint: "•4821", source_label: "QNB", pending: false });
    expect(d.uncertain).toEqual([]);
  });

  it("flags a bare dollar sign and an ambiguous date for review", () => {
    const d = parseCapture({ source: "screenshot", text: "Purchase $42.10 at Corner Cafe 03/04/2026" }, TODAY);
    expect(d.amount).toBe(42.1);
    expect(d.currency).toBeNull();
    expect(d.uncertain).toEqual(expect.arrayContaining(["currency", "date", "card"]));
  });

  it("uses structured Wallet fields and marks pending authorizations", () => {
    const d = parseCapture({ source: "wallet", merchant: "Metro", amount: "CA$18.37", card: "Visa Infinite", text: "Pending authorization" }, TODAY);
    expect(d).toMatchObject({ kind: "expense", amount: 18.37, currency: "CAD", merchant: "Metro", card_hint: "Visa Infinite", pending: true });
  });

  it("recognizes refunds and transfers", () => {
    expect(parseCapture({ text: "Refund of CAD 20.00 from Best Buy credited to card 1111" }, TODAY).kind).toBe("refund");
    expect(parseCapture({ text: "InstaPay transfer of EGP 5,000 to THNDR is pending" }, TODAY)).toMatchObject({ kind: "transfer", pending: true, amount: 5000 });
  });

  it("redacts long account numbers and caps length", () => {
    const r = redactExcerpt("Acct 1234567890123456 debited " + "x".repeat(400));
    expect(r).toContain("•••• 3456");
    expect(r).not.toContain("1234567890");
    expect(r.length).toBeLessThanOrEqual(280);
  });
});

const tx = (p: Partial<Transaction>): Transaction => ({
  id: "t", user_id: "o", type: "expense", date: "2026-11-27", amount: 10, currency: "EGP", category: null,
  account_id: "qnb", from_account_id: null, to_account_id: null, merchant: null, notes: null,
  is_recurring: false, exclude_from_monthly: false, personal_share_percent: 100, shared_with: null,
  goal_id: null, recurrence: null, linked_charge_id: null, idempotency_key: null, received_amount: null,
  created_at: "2026-11-27", refund_of_transaction_id: null, refunded_amount: 0, ...p,
} as Transaction);

describe("findCaptureMatches", () => {
  it("links a posted charge to its earlier pending entry despite a tip", () => {
    const existing = [tx({ id: "pending", amount: 50, currency: "CAD", merchant: "Corner Cafe", date: "2026-11-26" })];
    const [m] = findCaptureMatches({ kind: "expense", amount: 57.5, currency: "CAD", merchant: "CORNER CAFE", occurred_on: "2026-11-28", pending: false }, existing);
    expect(m).toMatchObject({ transactionId: "pending", amountDiffers: true });
  });

  it("matches a QNB debit to a transfer that was already recorded at Thndr", () => {
    const existing = [tx({ id: "xfer", type: "transfer", amount: 5000, from_account_id: "qnb", to_account_id: "thndr", account_id: null, notes: "To Thndr" })];
    const [m] = findCaptureMatches({ kind: "transfer", amount: 5000, currency: "EGP", merchant: "THNDR", occurred_on: "2026-11-29", pending: false }, existing);
    expect(m).toMatchObject({ transactionId: "xfer", amountDiffers: false });
  });

  it("offers the original purchase for a refund only while refundable amount remains", () => {
    const existing = [
      tx({ id: "buy", amount: 80, currency: "CAD", merchant: "Best Buy", date: "2026-11-01", refunded_amount: 0 }),
      tx({ id: "done", amount: 20, currency: "CAD", merchant: "Best Buy", date: "2026-11-02", refunded_amount: 20 }),
    ];
    const matches = findCaptureMatches({ kind: "refund", amount: 20, currency: "CAD", merchant: "Best Buy", occurred_on: TODAY, pending: false }, existing);
    expect(matches.map((m) => m.transactionId)).toEqual(["buy"]);
  });

  it("ignores different currencies and unrelated amounts", () => {
    const existing = [tx({ id: "a", amount: 100, currency: "USD" }), tx({ id: "b", amount: 300, currency: "EGP" })];
    expect(findCaptureMatches({ kind: "expense", amount: 100, currency: "EGP", merchant: null, occurred_on: "2026-11-27", pending: false }, existing)).toEqual([]);
  });
});

describe("Egyptian debit alert format (sanitized)", () => {
  it("reads @MERCHANT without a space and the stated available balance", () => {
    const d = parseCapture({
      source: "sms",
      text: "Your Debit Card **1234 had a Successful transaction of EGP 190.00 @FAWRYPF*SAMPLE MARKET,your available bal.EGP2000.50 for lost/stolen card call 19700",
    }, TODAY);
    expect(d).toMatchObject({ kind: "expense", amount: 190, currency: "EGP", merchant: "FAWRYPF*SAMPLE MARKET", card_hint: "•1234", available_balance: 2000.5 });
    expect(d.uncertain).not.toContain("merchant");
  });
});

describe("receipt text from a screenshot (sanitized)", () => {
  const receipt = [
    "8:38 PURCHASE",
    "STORE: 0042 SAMPLESHOP Example Mall",
    "100 Main St Toronto, ON M1M 1M1",
    "GST/HST# 123456789RT0001",
    "PURCHASED ITEMS:",
    "Winter jacket 1 $149.90H",
    "Paper Bag 1 $0.25H",
    "Subtotal $150.15",
    "HST 13% $19.52",
    "TOTAL $169.67",
  ].join("\n");

  it("takes the total, infers CAD from Canadian tax markers, and suggests the store", () => {
    const d = parseCapture({ text: receipt }, TODAY);
    expect(d).toMatchObject({ kind: "expense", amount: 169.67, currency: "CAD" });
    expect(d.merchant).toMatch(/^SAMPLESHOP/);
    expect(d.uncertain).toContain("merchant"); // a guess from the header, so it's flagged
    expect(d.uncertain).not.toContain("amount");
    expect(d.uncertain).not.toContain("currency");
  });

  it("leaves the store empty rather than guessing from deep in the receipt", () => {
    const lines = ["8:38", "100 Main St CRU #Y002", "Toronto, ON M1M 1M1", "GST/HST# 1", "Item 1 $10.00", "PAYMENT AMOUNT: Subtotal $10.00", "TOTAL $11.30"];
    const d = parseCapture({ text: lines.join("\n") }, TODAY);
    expect(d.merchant).toBeNull();
    expect(d.uncertain).toContain("merchant");
    expect(d.amount).toBe(11.3);
  });

  it("never takes a printed slogan as the store", () => {
    const d = parseCapture({ text: "STORE RECEIPT\nExample Mall\nSALE TRANSACTION\nItems Total in Transaction: 1 $48.01\nJoin the brand behind the flag" }, TODAY);
    expect(d.merchant).not.toBe("Join the brand behind the flag");
    expect(d.uncertain).toContain("merchant");
    expect(d.amount).toBe(48.01);
  });

  it("doesn't take a register code as the store name", () => {
    const d = parseCapture({ text: "100 Main St CRU #Y002 Toronto, ON M1M 1M1\nGST/HST# 1\nTOTAL $20.00" }, TODAY);
    expect(d.merchant).not.toBe("CRU");
    expect(d).toMatchObject({ amount: 20, currency: "CAD" });
  });

  it("never reads a quantity before a dollar sign as the amount", () => {
    const d = parseCapture({ text: "Paper Bag 1 $0.25\nItem 2 $10.00" }, TODAY);
    expect(d.amount).toBe(10);
  });
});
