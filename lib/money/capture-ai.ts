import type { CaptureDraftFields } from "./capture";

type ReceiptGuess = { merchant?: string | null; total?: number | string | null; currency?: string | null };

const RECEIPT_TEXT = /\b(sub ?total|total|hst|gst|pst|qst|vat|items?|qty|cashier|receipt)\b/i;

/** Receipts only, and only when the rules left the store or the total unclear. Bank SMS, email, notifications and Wallet taps never go to AI. */
export function needsReceiptHelp(text: string, draft: CaptureDraftFields): boolean {
  const receipt = draft.source === "receipt" || draft.source === "screenshot" || (draft.source === "manual" && RECEIPT_TEXT.test(text));
  return receipt && (!draft.merchant || draft.uncertain.includes("merchant") || draft.uncertain.includes("amount"));
}

const digits = (s: string) => s.replace(/[^\d.]/g, "");

/**
 * Asks the model for the store and total, then keeps only what the receipt itself
 * supports: the total must be a number printed on it, the store a name found in it.
 * Anything taken from the model stays flagged for review.
 */
export async function refineReceipt(
  text: string,
  draft: CaptureDraftFields,
  ask: (text: string) => Promise<ReceiptGuess>,
): Promise<CaptureDraftFields> {
  let guess: ReceiptGuess;
  try {
    guess = await ask(text);
  } catch {
    return draft;
  }
  const next = { ...draft, uncertain: [...draft.uncertain] };
  const lower = text.toLowerCase();

  const total = typeof guess.total === "string" ? Number(digits(guess.total)) : guess.total;
  // Grounding: the total has to appear on the receipt as written (e.g. "226.17").
  const printed = new Set((text.match(/\d{1,3}(?:[,٬]\d{3})*(?:\.\d{2})|\d+\.\d{2}/g) ?? []).map((n) => Number(n.replace(/[,٬]/g, ""))));
  if (typeof total === "number" && Number.isFinite(total) && total > 0 && printed.has(total)) {
    next.amount = total;
    next.uncertain = next.uncertain.filter((f) => f !== "amount");
  }

  const merchant = guess.merchant?.replace(/\s+/g, " ").trim();
  // A store name is short; longer phrases are slogans, addresses or item lines.
  if (merchant && merchant.length >= 2 && merchant.split(" ").length <= 4 && lower.includes(merchant.toLowerCase())) {
    next.merchant = merchant;
    if (!next.uncertain.includes("merchant")) next.uncertain.push("merchant");
  }

  const cur = guess.currency?.toUpperCase();
  if (!next.currency && (cur === "CAD" || cur === "USD" || cur === "EGP")) {
    next.currency = cur;
    if (!next.uncertain.includes("currency")) next.uncertain.push("currency");
  }
  return next;
}
