import type { Account, CreditCard, CurrencyCode } from "./database.types";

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
  /** Your other names for it ("TD debit", a Wallet card name, "•1234"). */
  aliases?: string[];
}

/** Your active accounts and cards as resolution candidates. */
export function paymentCandidates(accounts: Account[], cards: CreditCard[]): PaymentCandidate[] {
  return [
    ...accounts.filter((a) => !a.archived).map((a) => ({ value: `acct:${a.id}`, name: a.name, kind: "account" as const, currency: a.currency, investing: a.type === "investing", aliases: a.aliases ?? [] })),
    ...cards.filter((c) => !c.archived).map((c) => ({ value: `card:${c.id}`, name: c.name, kind: "card" as const, currency: c.currency, aliases: c.aliases ?? [] })),
  ];
}

export interface PaymentResolution {
  value: string | null;
  confidence: "high" | "medium" | null;
  /** digits: last four in the name; alias: one of your aliases; exact: the whole name; name: the distinctive words; in-text: a name written in the text. */
  reason: "digits" | "alias" | "exact" | "name" | "in-text" | null;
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

/** Order-free comparison key: "my TD Visa card" and "visa td" are the same alias. */
export function aliasKey(s: string | null | undefined): string {
  return [...new Set(paymentTokens(s).filter((t) => !FILLER.has(t)))].sort().join(" ");
}

/** Why an alias can't be saved for `owner`, or null. Generic or clashing aliases would mislead captures. */
export function aliasProblem(alias: string, owner: string, candidates: PaymentCandidate[]): string | null {
  const key = aliasKey(alias);
  if (!key) return "Use a name that says which account or card it is";
  if (alias.trim().length > 60) return "Keep each name under 60 characters";
  if (!distinctive(key.split(" ")).length && !/^\d{4}$/.test(key) && key !== "cash") return `“${alias.trim()}” is too general: add the bank or card name`;
  const clash = candidates.find((c) => c.value !== owner && (aliasKey(c.name) === key || c.aliases?.some((a) => aliasKey(a) === key)));
  return clash ? `“${alias.trim()}” already means ${clash.name}` : null;
}

/** "TD debit, TD chequing" → ["TD debit", "TD chequing"], without repeats. */
export function parseAliases(input: string): string[] {
  const seen = new Set<string>();
  return input.split(/[,\n،]/).map((a) => a.replace(/\s+/g, " ").trim()).filter((a) => {
    const k = aliasKey(a);
    if (!a || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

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
  // Your own alias is the most explicit mapping there is. Two owners, or one in another
  // currency than the capture states, is a conflict: nothing is picked.
  const key = aliasKey(hint);
  const owners = key ? candidates.filter((c) => c.aliases?.some((a) => aliasKey(a) === key)) : [];
  if (owners.length) {
    const fits = owners.filter((c) => !currency || c.currency === currency);
    return owners.length === 1 && fits.length === 1
      ? { value: fits[0].value, confidence: "high", reason: "alias", explicit: true, tied: [] }
      : { ...NONE, explicit: true, tied: fits.map((c) => c.value) };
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

export type PaymentGuess = { value: string; why: "digits" | "alias" | "named" | "name" | "remembered" | "currency" } | { value: null; tied: string[]; named: boolean };

/**
 * The inbox's first guess for "Paid with / Deposited to", in order:
 * 1. what the capture itself names: card digits, one of your aliases, "using TD Visa", a Wallet
 *    card, a name in the text (its account's currency then fills a missing currency);
 * 2. your earlier choice for this sender and card;
 * 3. the sender's name ("QNB") within the alert's currency;
 * 4. the only everyday account in that currency.
 * A named but ambiguous or unmatched method stops there: only a remembered choice among
 * the tied candidates may settle it, never a weaker guess.
 */
export function choosePaymentSource(
  draft: { card_hint: string | null; excerpt: string | null; source_label: string | null; currency: CurrencyCode | null; uncertain?: readonly string[] },
  candidates: PaymentCandidate[],
  remembered: string | null,
): PaymentGuess {
  const known = !!remembered && candidates.some((c) => c.value === remembered);
  // A flagged currency is a guess (a bare "$", a model's reading), so it must not rule out
  // the account the capture names.
  const stated = draft.uncertain?.includes("currency") ? null : draft.currency;
  let named = resolvePayment(draft.card_hint, stated, candidates);
  if (!named.explicit) named = resolveInText(draft.excerpt, stated, candidates);
  if (named.value) return { value: named.value, why: named.reason === "digits" || named.reason === "alias" ? named.reason : named.confidence === "high" ? "named" : "name" };
  if (named.explicit) {
    return known && named.tied.includes(remembered!) ? { value: remembered!, why: "remembered" } : { value: null, tied: named.tied, named: true };
  }
  if (known) return { value: remembered!, why: "remembered" };
  const bySender = resolvePayment(draft.source_label?.replace(/\(unverified\)/i, ""), draft.currency, candidates);
  if (bySender.value) return { value: bySender.value, why: "name" };
  const byCurrency = draft.currency ? candidates.filter((c) => c.currency === draft.currency && !c.investing) : [];
  return byCurrency.length === 1 ? { value: byCurrency[0].value, why: "currency" } : { value: null, tied: [], named: false };
}

/** Reads the "other names" field of an account or card; the first problem found, if any. */
export function checkAliases(input: string, owner: string, candidates: PaymentCandidate[]): { aliases: string[]; error: string | null } {
  const aliases = parseAliases(input);
  if (aliases.length > 20) return { aliases, error: "Up to 20 other names" };
  for (const a of aliases) {
    const problem = aliasProblem(a, owner, candidates);
    if (problem) return { aliases, error: problem };
  }
  return { aliases, error: null };
}

/**
 * Server side, at capture time: the account the capture's own words point to, so the
 * notification and the stored draft already know it. Uses no browser memory. When the
 * capture identifies the account itself (card digits, your alias, its full name), it is named;
 * if the capture also states no currency, the account's currency is the capture's: a card is
 * charged in its currency.
 * Nothing is chosen for you: the inbox still asks you to confirm.
 */
export function resolveCaptureAccount<T extends { card_hint: string | null; excerpt: string | null; source_label: string | null; currency: CurrencyCode | null; uncertain: string[] }>(
  draft: T,
  candidates: PaymentCandidate[],
): { draft: T; account: PaymentCandidate | null } {
  const guess = choosePaymentSource(draft, candidates, null);
  // Only what the capture identifies (card digits, your alias, the full name). Partial or
  // sender-only matches stay inbox suggestions marked "check it's right", not notifications.
  if (guess.value === null || !(guess.why === "digits" || guess.why === "alias" || guess.why === "named")) return { draft, account: null };
  const account = candidates.find((c) => c.value === guess.value) ?? null;
  if (!account) return { draft, account: null };
  if (draft.currency && !draft.uncertain.includes("currency")) return { draft, account };
  return { draft: { ...draft, currency: account.currency, uncertain: draft.uncertain.filter((f) => f !== "currency") } as T, account };
}

