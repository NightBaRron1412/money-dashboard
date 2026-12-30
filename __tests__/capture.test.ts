import { describe, expect, it } from "vitest";
import type { Transaction } from "@/lib/money/database.types";
import { findCaptureMatches, maskLongNumbers, parseCapture, redactExcerpt, rejectionReason } from "@/lib/money/capture";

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
      text: "Your Debit Card **1234 had a Successful transaction of EGP 175.00 @FAWRYPF*SAMPLE MARKET,your available bal.EGP3000.50 for lost/stolen card call 19700",
    }, TODAY);
    expect(d).toMatchObject({ kind: "expense", amount: 175, currency: "EGP", merchant: "FAWRYPF*SAMPLE MARKET", card_hint: "•1234", available_balance: 3000.5 });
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

describe("Wallet amounts", () => {
  it("reads comma-decimal amounts instead of multiplying them by 100", () => {
    for (const [amount, want] of [["10,45", 10.45], ["10.45", 10.45], ["1,250", 1250], ["1.250,50", 1250.5], ["1,250.50", 1250.5], ["12.5", 12.5], ["$12.25", 12.25], ["CA$1,250.00", 1250]] as const) {
      const d = parseCapture({ source: "wallet", amount, card: "Card" }, TODAY);
      expect(d.amount).toBe(want);
      expect(d.uncertain).not.toContain("amount");
    }
  });

  it("refuses to guess 1.250 (1250 or 1.25?) and shows what was sent", () => {
    for (const amount of ["1.250", "EGP 2.500.000"]) {
      const d = parseCapture({ source: "wallet", amount, card: "Card" }, TODAY);
      expect(d.amount).toBeNull();
      expect(d.uncertain).toContain("amount");
      expect(d.excerpt).toMatch(/unclear whether/);
    }
  });

  it("doesn't read 1.25 out of a comma-decimal amount in alert text", () => {
    for (const text of ["Purchase of EGP 1.250,50 at SHOP", "Purchase of EGP 1.250 at SHOP"]) {
      const d = parseCapture({ source: "sms", text }, TODAY);
      expect(d.amount).toBeNull();
      expect(d.uncertain).toContain("amount");
    }
  });

  it("keeps merchant and card from the fields of the observed Apple Pay tap", () => {
    // Sample tap: "$12.25" at "Cafe" on "Wealthsimple VIP". As sentence text the merchant and card were lost.
    const d = parseCapture({ source: "wallet", amount: "$12.25", merchant: "Cafe", card: "Wealthsimple VIP" }, TODAY);
    expect(d).toMatchObject({ source: "wallet", kind: "expense", amount: 12.25, merchant: "Cafe", card_hint: "Wealthsimple VIP", currency: null });
    expect(d.uncertain).toEqual(["currency"]); // a bare $ is CAD or USD: the inbox takes it from the chosen card
  });
});

describe("capture dates", () => {
  it("uses the phone's local day, not the server's, when nothing better is known", () => {
    // 01:30 in Cairo on Dec 4 is still Dec 3 in Toronto.
    const d = parseCapture({ source: "wallet", amount: "EGP 100.00", card: "QNB", captured_at: "2026-12-04T01:30:00+02:00" }, "2026-12-03");
    expect(d.occurred_on).toBe("2026-12-04");
  });

  it("keeps the transaction date written in the alert over the capture time", () => {
    const d = parseCapture({ source: "sms", text: "Card ending 4821 charged EGP 10.00 at SHOP on 28/11/2026", captured_at: "2026-12-04T09:00:00+02:00" }, "2026-12-04");
    expect(d.occurred_on).toBe("2026-11-28");
  });
});

describe("what may reach the model", () => {
  it("masks card and account numbers", () => {
    expect(maskLongNumbers("Card 4111 1111 1111 1234 total 12.50")).toBe("Card •••• 1234 total 12.50");
  });
});

// QNB Egypt wording; every amount, account suffix and reference is made up.
const SENT = "IPN transfer sent with amount of EGP 1500.00 from 1234 on 20/11 at 02:36 PM. Ref# a1b2c3d4. For more details call 19700";
const RECEIVED = "IPN transfer received with amount of EGP 250.00 on 1234 on 02/11 at 09:39 PM. Ref# 9f8e7d6c. For more details call 19700";
const PURCHASE = "Your Debit Card **1234 had a Successful transaction of EGP 175.00 @FAWRYPF*SAMPLE MARKET,your available bal.EGP3000.50 for lost/stolen card call 19700";
const AT = "2026-12-03T10:00:00-05:00"; // captured in Toronto
const sms = (text: string, captured_at = AT) => parseCapture({ source: "sms", text, expected_sender: "QNB", captured_at }, "2026-12-03");

describe("QNB SMS formats", () => {
  it("reads an outgoing IPN transfer", () => {
    expect(sms(SENT)).toMatchObject({
      kind: "transfer", direction: "out", amount: 1500, currency: "EGP", card_hint: "•1234", reference: "a1b2c3d4",
      occurred_on: "2026-11-20", occurred_at: "2026-11-20T12:36:00.000Z", merchant: "IPN transfer · Ref a1b2c3d4", source_label: "QNB (unverified)",
    });
  });

  it("reads an incoming IPN transfer: 'on' the account, not 'from' it", () => {
    expect(sms(RECEIVED)).toMatchObject({
      kind: "transfer", direction: "in", amount: 250, currency: "EGP", card_hint: "•1234", reference: "9f8e7d6c",
      occurred_on: "2026-11-02", occurred_at: "2026-11-02T19:39:00.000Z",
    });
  });

  it("leaves whether a transfer is yours or someone else's for review, and flags nothing else", () => {
    expect(sms(SENT).uncertain).toEqual(["kind"]);
    expect(sms(RECEIVED).uncertain).toEqual(["kind"]);
  });

  it("still reads the card purchase format as before", () => {
    expect(sms(PURCHASE)).toMatchObject({ kind: "expense", amount: 175, currency: "EGP", merchant: "FAWRYPF*SAMPLE MARKET", card_hint: "•1234", available_balance: 3000.5, direction: null, reference: null, occurred_at: null });
  });

  it("never takes the hotline, account suffix or reference for the amount", () => {
    const d = sms(SENT.replace("Ref# a1b2c3d4", "Ref# 98765432"));
    expect(d.amount).toBe(1500);
    expect(d.reference).toBe("98765432");
    expect(sms("IPN transfer sent with amount of EGP 1,250.50 from 1234 on 20/11 at 02:36 PM. Ref# a1b2c3d4. For more details call 19700").amount).toBe(1250.5);
  });

  it("works without a reference, or with a malformed one", () => {
    for (const text of [SENT.replace(" Ref# a1b2c3d4.", ""), SENT.replace("Ref# a1b2c3d4", "Ref# ab")]) {
      expect(sms(text)).toMatchObject({ direction: "out", amount: 1500, reference: null, merchant: "IPN transfer" });
    }
  });

  it("puts 31/12 in last year when it arrives on 1 January, Cairo time", () => {
    const d = sms(SENT.replace("20/11 at 02:36 PM", "31/12 at 11:50 PM"), "2027-01-01T00:05:00+02:00");
    expect(d).toMatchObject({ occurred_on: "2026-12-31", occurred_at: "2026-12-31T21:50:00.000Z" });
  });

  it("puts 01/01 in the new year even while it's still 31 December in Toronto", () => {
    // 17:15 in Toronto on 31 December is 00:15 on 1 January in Cairo.
    const d = sms(SENT.replace("20/11 at 02:36 PM", "01/01 at 12:10 AM"), "2026-12-31T17:15:00-05:00");
    expect(d).toMatchObject({ occurred_on: "2027-01-01", occurred_at: "2026-12-31T22:10:00.000Z" });
  });

  it("uses Cairo time, including summer time, whatever the phone's time zone", () => {
    const july = SENT.replace("20/11 at 02:36 PM", "15/07 at 02:00 PM");
    const toronto = sms(july, "2026-07-20T08:00:00-04:00");
    const cairo = sms(july, "2026-07-20T15:00:00+03:00");
    expect(toronto).toMatchObject({ occurred_on: "2026-07-15", occurred_at: "2026-07-15T11:00:00.000Z" }); // UTC+3 in July
    expect(cairo.occurred_at).toBe(toronto.occurred_at);
  });

  it("reads 12 AM and 12 PM correctly", () => {
    expect(sms(SENT.replace("02:36 PM", "12:05 AM")).occurred_at).toBe("2026-11-19T22:05:00.000Z");
    expect(sms(SENT.replace("02:36 PM", "12:05 PM")).occurred_at).toBe("2026-11-20T10:05:00.000Z");
  });

  it("keeps the verified sender apart from the expected one", () => {
    expect(parseCapture({ source: "sms", text: SENT, sender: "QNB", expected_sender: "QNB" }, TODAY).source_label).toBe("QNB");
    expect(parseCapture({ source: "sms", text: SENT, sender: "+201000000000", expected_sender: "QNB" }, TODAY).source_label).toBe("+201000000000");
    expect(parseCapture({ source: "sms", text: SENT, expected_sender: "QNB" }, TODAY).source_label).toBe("QNB (unverified)");
  });
});

describe("which SMS are refused", () => {
  const why = (text: string, source = "sms") => rejectionReason({ source, text }, parseCapture({ source, text }, TODAY));

  it("accepts the three genuine formats", () => {
    for (const text of [SENT, RECEIVED, PURCHASE]) expect(why(text)).toBeNull();
  });

  it("refuses messages that mention IPN but aren't a transfer alert", () => {
    expect(why("Try IPN transfer now! Send up to EGP 100,000 instantly from the QNB app")).toMatch(/isn't a QNB transfer/);
    expect(why("IPN transfer sent with amount of EGP 1500.00 on 1234 on 20/11 at 02:36 PM")).toMatch(/isn't a QNB transfer/); // sent must say "from"
    expect(why("Your OTP for IPN transfer of EGP 500.00 is 482913. Do not share it")).toMatch(/one-time code/);
  });

  it("refuses failed, declined and amount-less alerts", () => {
    expect(why("Your IPN transfer failed. EGP 1500.00 was not deducted")).toMatch(/declined or failed/);
    expect(why("IPN transfer of EGP 1500.00 from 1234 failed. Ref# a1b2c3d4")).not.toBeNull(); // not the alert wording either way
    expect(why("QNB: Your e-statement for November is ready")).toMatch(/no transaction amount/);
  });

  it("leaves typed or shared text to the inbox", () => {
    expect(why("Paid Ahmed EGP 300 by IPN transfer", "manual")).toBeNull();
  });
});

describe("matching transfer alerts to what you recorded", () => {
  const rec = (over: Partial<Transaction>) => tx({ currency: "EGP", date: "2026-11-02", ...over });

  it("finds the other half of an internal transfer, or a recorded income, for money received", () => {
    const existing = [
      rec({ id: "xfer", type: "transfer", amount: 250, account_id: null, from_account_id: "thndr", to_account_id: "qnb" }),
      rec({ id: "inc", type: "income", amount: 250 }),
      rec({ id: "exp", type: "expense", amount: 250 }),
    ];
    const ids = findCaptureMatches({ ...sms(RECEIVED), merchant: null }, existing).map((m) => m.transactionId);
    expect(ids).toContain("xfer");
    expect(ids).toContain("inc");
    expect(ids).not.toContain("exp");
  });

  it("finds a transfer or a recorded expense for money sent, never income", () => {
    const existing = [
      rec({ id: "xfer", type: "transfer", amount: 1500, date: "2026-11-20", account_id: null, from_account_id: "qnb", to_account_id: "thndr" }),
      rec({ id: "exp", type: "expense", amount: 1500, date: "2026-11-20" }),
      rec({ id: "inc", type: "income", amount: 1500, date: "2026-11-20" }),
    ];
    const ids = findCaptureMatches({ ...sms(SENT), merchant: null }, existing).map((m) => m.transactionId);
    expect(ids.sort()).toEqual(["exp", "xfer"]);
  });
});

