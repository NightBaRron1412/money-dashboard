import { describe, expect, it } from "vitest";
import { parseCapture, type CaptureField } from "@/lib/money/capture";
import { needsReceiptHelp, refineReceipt } from "@/lib/money/capture-ai";

const TODAY = "2026-11-29";
const receipt = "SAMPLESHOP\n100 Main St Toronto, ON M1M 1M1\nGST/HST# 1\nItem 1 $10.00\nItem 2 $5.00\nTOTAL $16.95";

describe("receipt AI fallback", () => {
  it("never sends a bank alert to the model", () => {
    const sms = parseCapture({ text: "Your Debit Card **1234 had a Successful transaction of EGP 10.00 @SHOP" }, TODAY);
    expect(needsReceiptHelp("Your Debit Card **1234 had a Successful transaction of EGP 10.00 @SHOP", sms)).toBe(false);
  });

  it("keeps a total only if it is printed on the receipt, and a store only if it is written there", async () => {
    const draft = { ...parseCapture({ text: receipt }, TODAY), merchant: null, uncertain: ["merchant", "amount"] as CaptureField[] };
    const good = await refineReceipt(receipt, draft, async () => ({ merchant: "SampleShop", total: 16.95, currency: "CAD" }));
    expect(good).toMatchObject({ merchant: "SampleShop", amount: 16.95 });
    expect(good.uncertain).toContain("merchant"); // still for you to check
    expect(good.uncertain).not.toContain("amount");

    const slogan = await refineReceipt(receipt + "\nJoin the brand behind the flag", draft, async () => ({ merchant: "Join the brand behind the flag" }));
    expect(slogan.merchant).toBeNull();

    const invented = await refineReceipt(receipt, draft, async () => ({ merchant: "Costco", total: 99.99 }));
    expect(invented.merchant).toBeNull();
    expect(invented.amount).toBe(draft.amount);
  });

  it("falls back to the rule-based reading when the model fails", async () => {
    const draft = parseCapture({ text: receipt }, TODAY);
    expect(await refineReceipt(receipt, draft, async () => { throw new Error("503"); })).toEqual(draft);
  });
});

describe("bank alerts never reach the model", () => {
  it("skips an SMS even when it mentions a total", () => {
    const text = "QNB: Successful transaction total EGP 10.00 @SHOP";
    expect(needsReceiptHelp(text, parseCapture({ source: "sms", text }, TODAY))).toBe(false);
  });
});

describe("QNB transfer alerts never reach the model", () => {
  it("is decided by rules alone", () => {
    const text = "IPN transfer sent with amount of EGP 1800.00 from 1234 on 20/11 at 02:36 PM. Ref# a1b2c3d4. For more details call 19700";
    expect(needsReceiptHelp(text, parseCapture({ source: "sms", text }, TODAY))).toBe(false);
  });
});

