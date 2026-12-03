import type { CreditCardCharge, CurrencyCode, Transaction } from "./database.types";

/**
 * Turns a bank SMS, push alert, receipt text, OCR'd screenshot or Wallet
 * Shortcut payload into a reviewable draft. Never posts anything by itself.
 */

export type CaptureSource = "sms" | "notification" | "email" | "receipt" | "screenshot" | "wallet" | "manual";
export type CaptureKind = "expense" | "income" | "refund" | "transfer" | "card_payment";
export type CaptureField = "amount" | "currency" | "merchant" | "date" | "kind" | "card";

export interface CaptureInput {
  text?: string | null;
  source?: string | null;
  sender?: string | null;
  merchant?: string | null;
  amount?: string | number | null;
  currency?: string | null;
  card?: string | null;
  date?: string | null;
  /** Client-made id for one event. Retries reuse it; two taps never share it. Not a time. */
  event_id?: string | null;
  /** When the phone captured it, ISO 8601 with offset. Gives the local day if nothing better is known. */
  captured_at?: string | null;
  /** Who the alert should come from, when the phone can't say who it actually came from. */
  expected_sender?: string | null;
}

export interface CaptureDraftFields {
  source: CaptureSource;
  source_label: string | null;
  kind: CaptureKind;
  amount: number | null;
  currency: CurrencyCode | null;
  merchant: string | null;
  occurred_on: string;
  card_hint: string | null;
  pending: boolean;
  uncertain: CaptureField[];
  excerpt: string | null;
  /** "Available balance" stated in the alert, in `currency`, as of the alert. */
  available_balance: number | null;
}

const SOURCES: CaptureSource[] = ["sms", "notification", "email", "receipt", "screenshot", "wallet", "manual"];

const CURRENCY_TOKENS: [RegExp, CurrencyCode][] = [
  [/^(egp|le|l\.e\.?|e£|جنيه|ج\.م)$/i, "EGP"],
  [/^(cad|c\$|ca\$)$/i, "CAD"],
  [/^(usd|us\$)$/i, "USD"],
];
const CUR = String.raw`EGP|LE|L\.E\.?|E£|جنيه|ج\.م|CAD|C\$|CA\$|USD|US\$|\$`;
const NUM = String.raw`\d{1,3}(?:[,٬]\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?`;
// A currency after the number counts only for codes ("190 EGP"); "1 $" on a receipt is a quantity.
const CUR_SUFFIX = String.raw`EGP|LE|L\.E\.?|جنيه|ج\.م|CAD|USD`;
const AMOUNT_RE = new RegExp(String.raw`(?:(${CUR})\s?(${NUM}))|(?:(${NUM})\s?(${CUR_SUFFIX})\b)`, "gi");
const TOTAL_CONTEXT = /((?<!sub ?)total|amount due|payment amount|balance due|amount paid|you paid|charged|transaction of|purchase of)\W{0,24}$/i;
const RECEIPT_HINT = /\b(sub ?total|total|hst|gst|pst|qst|vat|items?|qty|cashier|receipt)\b/i;
const CANADA_HINT = /\b(gst|hst|pst|qst|ontario|toronto|quebec|canada|vancouver|calgary)\b|,\s?(on|qc|bc|ab|mb|ns)\s+[a-z]\d[a-z]/i;
const RECEIPT_STOPWORDS = new Set(["STORE", "RECEIPT", "PURCHASE", "RCHASE", "TOTAL", "SUBTOTAL", "SALE", "SALES", "ITEMS", "PURCHASED", "PAYMENT", "AMOUNT", "THANK", "YOU", "WELCOME", "CASHIER", "INVOICE", "ORDER", "DATE", "TIME", "TEL", "PHONE", "NET", "HST", "GST", "VISA", "DEBIT", "CREDIT"]);

function currencyOf(token: string | undefined): CurrencyCode | null {
  if (!token) return null;
  for (const [re, code] of CURRENCY_TOKENS) if (re.test(token.trim())) return code;
  return null; // bare "$" is ambiguous between CAD and USD
}

const toNumber = (s: string) => Number(s.replace(/[,٬]/g, ""));

/** Keep only what review needs: trimmed, card/account numbers masked to last 4. */
/** Card, account and phone numbers become "•••• 1234". */
export function maskLongNumbers(text: string): string {
  return text.replace(/\d[\d -]{7,}\d/g, (m) => "•••• " + m.replace(/\D/g, "").slice(-4));
}

export function redactExcerpt(text: string): string {
  return maskLongNumbers(text)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 280);
}

function isoDate(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function parseDate(text: string, today: string, preferDayFirst: boolean): { date: string | null; ambiguous: boolean } {
  let m = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) return { date: isoDate(+m[1], +m[2], +m[3]), ambiguous: false };
  m = text.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    const a = +m[1], b = +m[2];
    const dayFirst = a > 12 ? true : b > 12 ? false : preferDayFirst;
    return { date: dayFirst ? isoDate(y, b, a) : isoDate(y, a, b), ambiguous: a <= 12 && b <= 12 && a !== b };
  }
  m = text.match(/\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:\s+(\d{4}))?/i)
    ?? text.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?/i);
  if (m) {
    const monthFirst = isNaN(+m[1]);
    const mon = MONTHS.indexOf((monthFirst ? m[1] : m[2]).toLowerCase().slice(0, 3)) + 1;
    const day = +(monthFirst ? m[2] : m[1]);
    const year = m[3] ? +m[3] : +today.slice(0, 4);
    let date = isoDate(year, mon, day);
    if (date && !m[3] && date > today) date = isoDate(year - 1, mon, day); // "Dec 30" read in January
    return { date, ambiguous: false };
  }
  return { date: null, ambiguous: false };
}

const BALANCE_CONTEXT = /(avail(able)?|bal(ance)?|limit|الرصيد)\W{0,3}(is|:)?\W{0,3}$/i;

/** Declined or failed payments move no money; they must never become drafts. */
export function isDeclined(text: string): boolean {
  return /\b(declined|unsuccessful|was not (completed|approved|successful)|insufficient funds|transaction failed|payment failed)\b|مرفوض|رفض/i.test(text);
}

function detectKind(t: string): CaptureKind | null {
  if (/\b(refund|refunded|reversal|reversed|returned|credited back|chargeback)\b|استرداد/i.test(t)) return "refund";
  if (/\b(payment (received|posted)|thank you for (your )?payment|card payment)\b/i.test(t)) return "card_payment";
  if (/\b(transfer|transferred|instapay|e-?transfer|interac|sent to|received from|wire)\b|تحويل/i.test(t)) return "transfer";
  if (/\b(purchase|purchased|spent|charged|debited|paid|pos|withdrawal|transaction)\b|خصم|شراء/i.test(t)) return "expense";
  if (/\b(deposit|deposited|credited|salary|payroll|received)\b|إيداع/i.test(t)) return "income";
  return null;
}

function cleanMerchant(s: string | null | undefined): string | null {
  const v = s?.replace(/\s+/g, " ").replace(/[.,;:]+$/, "").trim();
  return v && v.length >= 2 && v.length <= 80 ? v : null;
}

export function parseCapture(input: CaptureInput, today: string): CaptureDraftFields {
  const text = (input.text ?? "").slice(0, 4000);
  const source = SOURCES.includes(input.source as CaptureSource) ? (input.source as CaptureSource) : "manual";
  const uncertain = new Set<CaptureField>();

  // Amount: structured value wins; else first currency-tagged amount not describing a balance.
  let amount: number | null = null;
  let amountNote: string | null = null;
  let currency: CurrencyCode | null = currencyOf(input.currency ?? undefined);
  if (input.amount !== undefined && input.amount !== null && String(input.amount).trim() !== "") {
    const raw = String(input.amount);
    const digits = raw.replace(/[^\d.,]/g, "");
    // "10,45" and "1.250,50" are comma-decimal; "1,250" and "1,250.50" are this phone's own format.
    // "1.250" is 1250 in a comma-decimal locale but 1.25 here: refuse to guess, ask in the inbox.
    const ambiguous = /^\d{1,3}(\.\d{3})+$/.test(digits);
    const n = ambiguous ? NaN
      : /^[\d.]*,\d{1,2}$/.test(digits) ? Number(digits.replace(/\./g, "").replace(",", "."))
      : toNumber(digits);
    if (Number.isFinite(n) && n > 0) amount = n;
    if (ambiguous) amountNote = `Amount sent as "${raw.trim().slice(0, 40)}", unclear whether that is ${digits.replace(/\./g, "")} or ${digits}`;
    currency ??= currencyOf(raw.replace(/[\d.,\s]/g, "")) ?? null;
  }
  let available_balance: number | null = null;
  if (text) {
    const av = text.match(new RegExp(String.raw`(?:avail(?:able)?\.?\s*bal(?:ance)?\.?|الرصيد المتاح)\W{0,4}(?:is\W{0,2})?(?:(${CUR})\s?(${NUM})|(${NUM})\s?(${CUR}))`, "i"));
    if (av) available_balance = toNumber(av[2] ?? av[3]);
  }
  if (amount === null && text) {
    const found: { amount: number; currency: string; index: number }[] = [];
    for (const m of text.matchAll(AMOUNT_RE)) {
      const before = text.slice(Math.max(0, (m.index ?? 0) - 24), m.index);
      if (BALANCE_CONTEXT.test(before)) continue;
      // "EGP 1.250,50" or "EGP 1.250": the match stops mid-number, so it would read 1.25.
      if (/^(\d|[.,]\d)/.test(text.slice((m.index ?? 0) + m[0].length))) { uncertain.add("amount"); continue; }
      found.push({ amount: toNumber(m[2] ?? m[3]), currency: m[1] ?? m[4], index: m.index ?? 0 });
    }
    const receipt = source === "receipt" || source === "screenshot" || RECEIPT_HINT.test(text);
    const positive = found.filter((f) => f.amount > 0);
    // Receipts: the amount labelled as the total, else the largest. Alerts: the first.
    const labelled = positive.filter((f) => TOTAL_CONTEXT.test(text.slice(Math.max(0, f.index - 40), f.index))).at(-1);
    const pick = labelled ?? (receipt ? positive.reduce<typeof positive[number] | undefined>((a, f) => (!a || f.amount > a.amount ? f : a), undefined) : positive[0]);
    if (pick) {
      amount = pick.amount;
      currency ??= currencyOf(pick.currency);
      if (currency === null && pick.currency === "$") {
        currency = CANADA_HINT.test(text) ? "CAD" : null;
        if (!currency) uncertain.add("currency");
      }
      if (!labelled && new Set(positive.map((f) => f.amount)).size > 1) uncertain.add("amount");
    }
  }
  if (amount === null) uncertain.add("amount");
  if (currency === null) uncertain.add("currency");

  // Merchant. Receipts skip the alert rule ("to X", "at X"): on receipts it catches slogans.
  const receiptLike = source === "receipt" || source === "screenshot" || RECEIPT_HINT.test(text);
  let merchant = cleanMerchant(input.merchant);
  if (!merchant && text && !receiptLike) {
    // "@MERCHANT" often has no space after the @ in Egyptian bank alerts.
    const m = text.match(/(?:\b(?:at|from|to|merchant:?)\s+|@\s*)([A-Z0-9][\w&'*.\- ]{1,60}?)(?=\s+(?:on|for|with|using|via|ref|card|at)\b|[,.;\n]|\s+\d|$)/i);
    merchant = cleanMerchant(m?.[1]);
    if (merchant && /^(your|the|card|account)\b/i.test(merchant)) merchant = null;
  }
  if (!merchant && text && (source === "receipt" || source === "screenshot" || RECEIPT_HINT.test(text))) {
    // Receipts name the store near the top: first capitalised word that isn't boilerplate.
    // Store names sit in the first lines; deeper text is items and totals ("PAYMENT AMOUNT").
    const head = text.split("\n").slice(0, 5).join("\n");
    const word = [...head.matchAll(/\b[A-Z][A-Z&'.-]{2,}(?:[ \t][A-Z][A-Za-z&'.-]{2,})?\b/g)]
      // Skip boilerplate and register/terminal codes like "CRU #Y002" or "POS 0042".
      .find((m) => !RECEIPT_STOPWORDS.has(m[0].split(/\s/)[0]) && !/^\s*(#|\d)/.test(head.slice(m.index! + m[0].length)))?.[0];
    if (word) { merchant = cleanMerchant(word); uncertain.add("merchant"); }
  }
  if (!merchant) uncertain.add("merchant");

  // Date
  const preferDayFirst = currency !== "USD";
  let occurred_on = today;
  // The transaction's own date (given, or written in the alert) beats the capture time,
  // which beats the server's day: the phone's local day is right wherever you are.
  const rawDate = input.date?.trim();
  let parsed = rawDate ? parseDate(rawDate, today, preferDayFirst) : text ? parseDate(text, today, preferDayFirst) : { date: null, ambiguous: false };
  const capturedDay = input.captured_at?.trim().match(/^(\d{4})-(\d{2})-(\d{2})T/);
  if (!parsed.date && capturedDay) parsed = { date: isoDate(+capturedDay[1], +capturedDay[2], +capturedDay[3]), ambiguous: false };
  if (parsed.date) occurred_on = parsed.date;
  if (parsed.ambiguous) uncertain.add("date");

  // Card: last four digits or a Wallet card name.
  const last4 = text.match(/(?:card|ending(?: in)?|ends with|acct|account|[*x•]{2,})\s*(?:no\.?\s*)?[*x•]*\s*(\d{4})\b/i)?.[1];
  const card_hint = cleanMerchant(input.card) ?? (last4 ? `•${last4}` : null);
  if (!card_hint) uncertain.add("card");

  const kind = detectKind(text) ?? (source === "wallet" ? "expense" : null);
  if (!kind) uncertain.add("kind");

  return {
    source,
    source_label: cleanMerchant(input.sender) ?? (cleanMerchant(input.expected_sender) ? `${cleanMerchant(input.expected_sender)} (unverified)` : null),
    kind: kind ?? "expense",
    amount,
    currency,
    merchant,
    occurred_on,
    card_hint,
    pending: /\b(pending|authori[sz]ation|authori[sz]ed|on hold|hold)\b|معلق/i.test(text),
    uncertain: [...uncertain],
    excerpt: text ? redactExcerpt(text) : amountNote,
    available_balance,
  };
}

/* ------------------------------------------------------------------ */
/*  Matching a draft to records that already exist                      */
/* ------------------------------------------------------------------ */

export interface CaptureMatch {
  transactionId: string;
  score: number;
  amountDiffers: boolean;
  /** Days between the draft and the record. */
  days: number;
  reason: string;
}

const words = (s: string | null | undefined) =>
  new Set((s ?? "").toLowerCase().split(/[^a-z0-9؀-ۿ]+/).filter((w) => w.length > 2));

function dayDiff(a: string, b: string) {
  return Math.abs(Date.parse(a + "T00:00:00Z") - Date.parse(b + "T00:00:00Z")) / 86_400_000;
}

/**
 * Finds records the draft probably duplicates: same currency, close date,
 * same or (for pending → posted) nearby amount, optional merchant overlap.
 * Refund drafts match the original purchase instead.
 */
export function findCaptureMatches(
  draft: Pick<CaptureDraftFields, "kind" | "amount" | "currency" | "merchant" | "occurred_on" | "pending">,
  transactions: Transaction[],
  charges: CreditCardCharge[] = [],
  limit = 3,
): CaptureMatch[] {
  if (draft.amount === null) return [];
  const amt = draft.amount;
  const mWords = words(draft.merchant);
  const out: CaptureMatch[] = [];

  for (const t of transactions) {
    if (draft.currency && t.currency !== draft.currency) continue;
    if (draft.kind === "refund") {
      if (t.type !== "expense" || t.date > draft.occurred_on || dayDiff(t.date, draft.occurred_on) > 120) continue;
      const remaining = t.amount - (t.refunded_amount ?? 0);
      if (remaining + 0.005 < amt) continue;
      const overlap = [...words(t.merchant)].filter((w) => mWords.has(w)).length;
      if (!overlap && Math.abs(t.amount - amt) > 0.005) continue;
      out.push({
        transactionId: t.id,
        score: overlap * 3 + (Math.abs(t.amount - amt) < 0.005 ? 2 : 0) - dayDiff(t.date, draft.occurred_on) / 30,
        amountDiffers: false,
        days: dayDiff(t.date, draft.occurred_on),
        reason: overlap ? "Same merchant, refundable amount left" : "Same amount",
      });
      continue;
    }
    const wantType = draft.kind === "income" ? "income" : draft.kind === "transfer" ? "transfer" : "expense";
    if (t.type !== wantType && !(draft.kind === "transfer" && t.type === "expense")) continue;
    const days = dayDiff(t.date, draft.occurred_on);
    if (days > 7) continue;
    const diff = Math.abs(t.amount - amt);
    const exact = diff < 0.005;
    // A posted charge can differ from its authorization (tips, FX, partial captures).
    if (!exact && diff > Math.max(1, amt * 0.2)) continue;
    const overlap = [...words(t.merchant ?? t.notes)].filter((w) => mWords.has(w)).length;
    if (!exact && !overlap) continue;
    const linkedCharge = t.linked_charge_id ? charges.find((c) => c.id === t.linked_charge_id) : undefined;
    out.push({
      transactionId: t.id,
      score: (exact ? 5 : 2) + overlap * 2 - days * 0.5,
      amountDiffers: !exact,
      days,
      reason: [exact ? "Same amount" : "Similar amount", overlap ? "same merchant" : null, days < 1 ? "same day" : `${Math.round(days)}d apart`, linkedCharge ? "card charge" : null]
        .filter(Boolean)
        .join(", "),
    });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}
