import type { CurrencyCode } from "./database.types";

/**
 * Works out which of your accounts or cards a capture was paid with (or paid into),
 * from what the text says: "using TD Visa", "on my Mastercard", "بكارت QNB", a card's
 * last four digits, or a Wallet card name. Deterministic; never picks between ties.
 */

export interface PaymentCandidate {
  /** Opaque id the caller uses, e.g. "acct:…" or "card:…". */
  value: string;
  name: string;
  kind: "account" | "card";
  currency: CurrencyCode;
  investing?: boolean;
}

export interface PaymentResolution {
  value: string | null;
  confidence: "high" | "medium" | null;
  /** digits: last four matched; exact: the whole name; name: the distinctive words; in-text: a name written in the text. */
  reason: "digits" | "exact" | "name" | "in-text" | null;
  /** The text named a payment method (so weaker guesses must not override it). */
  explicit: boolean;
  /** Equally good candidates when nothing could be picked. */
  tied: string[];
}

const NONE: PaymentResolution = { value: null, confidence: null, reason: null, explicit: false, tied: [] };

// Arabic first (no \b: JS word boundaries are ASCII-only). A leading ب/ل/و is "with/for/and".
const ALIASES: [RegExp, string][] = [
  [/(?:^|\s)[بلو]?(?:ال)?ماستر ?كارد/g, " mastercard "],
  [/(?:^|\s)[بلو]?(?:ال)?فيزا/g, " visa "],
  [/(?:^|\s)[بلو]?(?:ال)?(?:كريدت|ائتمان\S*)/g, " credit "],
  [/(?:^|\s)[بلو]?(?:ال)?ديبت/g, " debit "],
  [/(?:^|\s)[بلو]?(?:ال)?حساب\S*/g, " account "],
  [/(?:^|\s)[بلو]?(?:ال)?(?:كارت|بطاق\S*)/g, " card "],
  [/(?:^|\s)[بلو]?(?:ال)?(?:كاش|نقد\S*)/g, " cash "],
  [/\bmaster ?card\b|\bmc\b/g, " mastercard "],
  [/\bamerican express\b|\bamex\b/g, " amex "],
  [/\bcredit\b|\bcc\b/g, " credit "],
  [/\bche(?:qu|ck)ing\b|\bchq\b/g, " checking "],
  [/\bacc(?:oun)?t\b/g, " account "],
  [/\bcards\b/g, " card "],
];
const NETWORKS = new Set(["visa", "mastercard", "amex"]);
const CARD_ONLY = new Set(["credit"]);
const ACCOUNT_ONLY = new Set(["debit", "checking", "savings", "account"]);
const CURRENCIES = new Set(["usd", "cad", "egp"]);
const FILLER = new Set(["my", "the", "a", "an", "our", "card", "using", "with", "via", "on", "from", "in", "into", "by", "pay", "paid", "من", "على", "في", "و"]);

export function toAsciiDigits(s: string): string {
  return s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
}

export function paymentTokens(s: string | null | undefined): string[] {
  let t = ` ${toAsciiDigits(s ?? "").toLowerCase()} `;
  for (const [re, to] of ALIASES) t = t.replace(re, to);
  return t.split(/[^a-z0-9؀-ۿ]+/).filter(Boolean);
}

const distinctive = (tokens: string[]) =>
  tokens.filter((t) => !FILLER.has(t) && !NETWORKS.has(t) && !CARD_ONLY.has(t) && !ACCOUNT_ONLY.has(t) && !CURRENCIES.has(t) && t !== "cash" && !/^\d{4}$/.test(t));

/** "wealth simple" matches "WealthSimple": also compare against the name with spaces removed. */
function nameHas(name: string[], token: string) {
  return name.includes(token) || (token.length >= 4 && name.join("").includes(token));
}

/**
 * Resolves an explicit payment phrase (a parsed card hint) against your accounts and cards.
 * Contradictions (a Visa named but only Mastercards match, "credit" but only accounts) rule
 * candidates out instead of falling back.
 */
export function resolvePayment(hint: string | null | undefined, currency: CurrencyCode | null, candidates: PaymentCandidate[]): PaymentResolution {
  if (!hint?.trim()) return NONE;
  const last4 = toAsciiDigits(hint).match(/\d{4}/)?.[0];
  if (last4) {
    const byDigits = candidates.filter((c) => c.name.includes(last4));
    if (byDigits.length === 1) return { value: byDigits[0].value, confidence: "high", reason: "digits", explicit: true, tied: [] };
  }
  const tokens = paymentTokens(hint);
  const words = distinctive(tokens);
  const network = tokens.find((t) => NETWORKS.has(t));
  const wantsCard = tokens.some((t) => CARD_ONLY.has(t)) || !!network;
  const wantsAccount = tokens.some((t) => ACCOUNT_ONLY.has(t));
  const cash = tokens.includes("cash");
  if (!words.length && !network && !wantsCard && !wantsAccount && !cash) return NONE;

  const scored = candidates.flatMap((c) => {
    const name = paymentTokens(c.name);
    if (currency && c.currency !== currency) return [];
    if (cash ? !name.includes("cash") : name.includes("cash") && !words.some((w) => nameHas(name, w))) return [];
    if (wantsCard && !wantsAccount && c.kind !== "card") return [];
    if (wantsAccount && !wantsCard && c.kind !== "account") return [];
    const cardNetwork = name.find((t) => NETWORKS.has(t));
    if (network && cardNetwork && cardNetwork !== network) return [];
    const matched = words.filter((w) => nameHas(name, w)).length;
    if (words.length && !matched) return [];
    if (!words.length && network && cardNetwork !== network) return [];
    // Exact means the whole name, currency word included: "TD" isn't exactly "TD USD".
    const named = (t: string[]) => [...new Set(t.filter((w) => !FILLER.has(w) && !CARD_ONLY.has(w) && !ACCOUNT_ONLY.has(w)))].sort().join(" ");
    const exact = named(tokens) === named(name);
    const score = matched * 2 + (network && cardNetwork === network ? 2 : 0) + (exact ? 10 : 0) - (c.investing ? 1 : 0);
    return [{ c, score, exact, complete: matched === words.length }];
  });
  if (!scored.length) return { ...NONE, explicit: true };
  const top = Math.max(...scored.map((s) => s.score));
  const best = scored.filter((s) => s.score === top);
  if (best.length > 1) return { ...NONE, explicit: true, tied: best.map((s) => s.c.value) };
  const [{ c, exact, complete }] = best;
  return { value: c.value, confidence: exact || complete ? "high" : "medium", reason: exact ? "exact" : "name", explicit: true, tied: [] };
}

/**
 * Finds an account or card whose whole name is written in the text ("TD Visa: $5 at …"),
 * for alerts where no payment phrase was parsed. The longest fully present name wins.
 */
export function resolveInText(text: string | null | undefined, currency: CurrencyCode | null, candidates: PaymentCandidate[]): PaymentResolution {
  const tokens = new Set(paymentTokens(text));
  if (!tokens.size) return NONE;
  const pool = candidates.filter((c) => !currency || c.currency === currency).map((c) => {
    const name = paymentTokens(c.name);
    const network = name.find((t) => NETWORKS.has(t));
    return { c, name, own: distinctive(name), needed: [...distinctive(name), ...(network ? [network] : [])] };
  });
  // "TD USD" is just "TD" once the currency is set aside, so "TD" in the text says nothing
  // about it while "TD Main" or "TD VISA" exist: a name must be specific among yours.
  const present = pool.flatMap((p) => {
    if (!p.own.length || !p.needed.every((t) => tokens.has(t))) return [];
    const vague = pool.some((o) => o !== p && p.needed.every((t) => o.name.includes(t)));
    return vague ? [] : [{ c: p.c, size: p.needed.length }];
  });
  if (!present.length) return NONE;
  const top = Math.max(...present.map((p) => p.size));
  const best = present.filter((p) => p.size === top);
  return best.length === 1
    ? { value: best[0].c.value, confidence: "medium", reason: "in-text", explicit: true, tied: [] }
    : { ...NONE, explicit: true, tied: best.map((p) => p.c.value) };
}

/** Pulls the payment method out of free text: "using TD Visa", "on my Mastercard", "in cash", "بكارت QNB". */
export function extractPaymentPhrase(text: string): string | null {
  const t = toAsciiDigits(text);
  if (/\b(?:in|with|by|paid) cash\b|(?:^|\s)(?:كاش|نقد(?:ا|ًا|ي)?)(?:\s|$)/i.test(t)) return "cash";
  const stop = String.raw`(?=\s+(?:at|for|to|on|from|in|today|yesterday|tonight)\b|[,.;!?\n]|$)`;
  const phrase = String.raw`([\p{L}\d][\p{L}\d&'.\- ]{0,40}?)`;
  const english = new RegExp(String.raw`\b(?:using|via|paid with|pay with|paying with|charged (?:to|on)|put (?:it )?on|(?:with|on|from|in|into|by) (?:my|our))\s+(?:(?:my|the|a|an|our)\s+)?${phrase}${stop}`, "iu");
  const arabic = /(?:^|\s)(?:[بل]|من|على|في)\s?(?:ال)?((?:كارت|بطاقة|حساب|فيزا|ماستر ?كارد)(?:\s+[\p{L}\d]+){0,3})/u;
  const m = t.match(english)?.[1] ?? t.match(arabic)?.[1];
  const v = m?.replace(/\s+/g, " ").trim();
  return v && v.length >= 2 ? v.slice(0, 60) : null;
}

export type PaymentGuess = { value: string; why: "digits" | "named" | "name" | "remembered" | "currency" } | { value: null; tied: string[]; named: boolean };

/**
 * The inbox's first guess for "Paid with / Deposited to", in order:
 * 1. what the capture itself names (card digits, "using TD Visa", a Wallet card, a name in the text);
 * 2. your earlier choice for this sender and card;
 * 3. the sender's name ("QNB") within the alert's currency;
 * 4. the only everyday account in that currency.
 * A named but ambiguous or unmatched method stops there: only a remembered choice among
 * the tied candidates may settle it, never a weaker guess.
 */
export function choosePaymentSource(
  draft: { card_hint: string | null; excerpt: string | null; source_label: string | null; currency: CurrencyCode | null },
  candidates: PaymentCandidate[],
  remembered: string | null,
): PaymentGuess {
  const known = !!remembered && candidates.some((c) => c.value === remembered);
  let named = resolvePayment(draft.card_hint, draft.currency, candidates);
  if (!named.explicit) named = resolveInText(draft.excerpt, draft.currency, candidates);
  if (named.value) return { value: named.value, why: named.reason === "digits" ? "digits" : named.confidence === "high" ? "named" : "name" };
  if (named.explicit) {
    return known && named.tied.includes(remembered!) ? { value: remembered!, why: "remembered" } : { value: null, tied: named.tied, named: true };
  }
  if (known) return { value: remembered!, why: "remembered" };
  const bySender = resolvePayment(draft.source_label?.replace(/\(unverified\)/i, ""), draft.currency, candidates);
  if (bySender.value) return { value: bySender.value, why: "name" };
  const byCurrency = draft.currency ? candidates.filter((c) => c.currency === draft.currency && !c.investing) : [];
  return byCurrency.length === 1 ? { value: byCurrency[0].value, why: "currency" } : { value: null, tied: [], named: false };
}
