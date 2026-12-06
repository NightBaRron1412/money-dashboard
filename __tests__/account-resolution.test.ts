import { describe, expect, it } from "vitest";
import { aliasProblem, checkAliases, choosePaymentSource, extractPaymentPhrase, resolveCaptureAccount, resolveInText, resolvePayment, type PaymentCandidate } from "@/lib/money/account-resolution";
import { parseCapture } from "@/lib/money/capture";

// Shaped like the real setup: three TD sources, two QNB accounts, two Wealthsimple ones.
const MINE: PaymentCandidate[] = [
  { value: "td-main", name: "TD Main", kind: "account", currency: "CAD" },
  { value: "td-usd", name: "TD USD", kind: "account", currency: "USD" },
  { value: "td-visa", name: "TD VISA", kind: "card", currency: "CAD" },
  { value: "qnb-egp", name: "QNB EGP", kind: "account", currency: "EGP" },
  { value: "qnb-usd", name: "QNB USD", kind: "account", currency: "USD" },
  { value: "ws-spend", name: "WealthSimple Spending", kind: "account", currency: "CAD" },
  { value: "ws-visa", name: "WealthSimple VISA IP", kind: "card", currency: "CAD" },
  { value: "thndr", name: "Thndr", kind: "account", currency: "EGP", investing: true },
];

/** What the inbox does with a capture: parse it, then resolve the parsed card hint. */
const resolveText = (text: string, candidates = MINE) => {
  const d = parseCapture({ text }, "2026-12-03");
  return { draft: d, result: resolvePayment(d.card_hint, d.currency, candidates) };
};

describe("the requested examples, end to end", () => {
  it("Spent $5.50 at Starbucks using TD Visa → the TD Visa card, not a TD account", () => {
    const { draft, result } = resolveText("Spent $5.50 at Starbucks using TD Visa");
    expect(draft).toMatchObject({ amount: 5.5, merchant: "Starbucks", card_hint: "TD Visa", kind: "expense" });
    expect(result).toMatchObject({ value: "td-visa", confidence: "high" });
  });

  it("Paid $25 at Walmart with my TD credit card → the only TD credit card", () => {
    const { draft, result } = resolveText("Paid $25 at Walmart with my TD credit card");
    expect(draft).toMatchObject({ amount: 25, merchant: "Walmart", card_hint: "TD credit card" });
    expect(result).toMatchObject({ value: "td-visa", confidence: "high" });
  });

  it("Spent $40 using TD debit → TD Main or TD USD: a bare $ can't decide, so nothing is picked", () => {
    const { draft, result } = resolveText("Spent $40 using TD debit");
    expect(draft.card_hint).toBe("TD debit");
    expect(result).toMatchObject({ value: null, explicit: true });
    expect(result.tied.sort()).toEqual(["td-main", "td-usd"]);
    // Once the currency is known (chosen in review, or "CAD 40"), it is decided.
    expect(resolvePayment("TD debit", "CAD", MINE).value).toBe("td-main");
  });

  it("Bought groceries for $100 on my Mastercard → no Mastercard exists, so nothing is guessed", () => {
    const { draft, result } = resolveText("Bought groceries for $100 on my Mastercard");
    expect(draft).toMatchObject({ amount: 100, kind: "expense", card_hint: "Mastercard" });
    expect(result).toMatchObject({ value: null, explicit: true, tied: [] });
  });

  it("Received 500 EGP in my QNB account → QNB EGP, by the account's currency", () => {
    const { draft, result } = resolveText("Received 500 EGP in my QNB account");
    expect(draft).toMatchObject({ amount: 500, currency: "EGP", kind: "income", card_hint: "QNB account" });
    expect(result).toMatchObject({ value: "qnb-egp", confidence: "high" });
  });

  it("Spent $20 in cash → cash; with no cash account nothing is picked, and no card is assumed", () => {
    const { draft, result } = resolveText("Spent $20 in cash");
    expect(draft.card_hint).toBe("cash");
    expect(result).toMatchObject({ value: null, explicit: true });
    expect(resolvePayment("cash", null, [...MINE, { value: "wallet", name: "Cash Wallet", kind: "account", currency: "CAD" }]).value).toBe("wallet");
  });

  it("دفعت ٢٠٠ جنيه بكارت QNB → 200 EGP spent with the QNB EGP account", () => {
    const { draft, result } = resolveText("دفعت ٢٠٠ جنيه بكارت QNB");
    expect(draft).toMatchObject({ amount: 200, currency: "EGP", kind: "expense", card_hint: "كارت QNB" });
    expect(result).toMatchObject({ value: "qnb-egp", confidence: "high" });
  });
});

describe("resolvePayment", () => {
  it("prefers last four digits", () => {
    const cards: PaymentCandidate[] = [...MINE, { value: "cib", name: "CIB Visa 4821", kind: "card", currency: "EGP" }];
    expect(resolvePayment("•4821", null, cards)).toMatchObject({ value: "cib", reason: "digits", confidence: "high" });
  });

  it("calls a whole-name match exact", () => {
    expect(resolvePayment("TD VISA", null, MINE)).toMatchObject({ value: "td-visa", reason: "exact" });
  });

  it("ignores case, punctuation and spacing", () => {
    for (const hint of ["td-visa!", "  Td   Visa ", "T.D. Visa".replace(/\./g, "")]) expect(resolvePayment(hint, null, MINE).value).toBe("td-visa");
    expect(resolvePayment("Wealth Simple Visa", null, MINE).value).toBe("ws-visa");
  });

  it("knows common abbreviations and Arabic names for networks and account types", () => {
    const withMc: PaymentCandidate[] = [...MINE, { value: "rbc-mc", name: "RBC MC", kind: "card", currency: "CAD" }];
    expect(resolvePayment("Mastercard", null, withMc).value).toBe("rbc-mc");
    expect(resolvePayment("master card", null, withMc).value).toBe("rbc-mc");
    expect(resolvePayment("فيزا TD", null, MINE).value).toBe("td-visa");
    expect(resolvePayment("حساب QNB", "EGP", MINE).value).toBe("qnb-egp");
  });

  it("uses the network and account type to separate one bank's accounts", () => {
    expect(resolvePayment("TD card", "CAD", MINE)).toMatchObject({ value: null, tied: ["td-main", "td-visa"] }); // a debit card or the Visa
    expect(resolvePayment("TD chequing", "CAD", MINE).value).toBe("td-main");
    expect(resolvePayment("TD credit", null, MINE).value).toBe("td-visa");
    expect(resolvePayment("Wealthsimple Visa", null, MINE).value).toBe("ws-visa");
    expect(resolvePayment("Wealthsimple account", null, MINE).value).toBe("ws-spend");
  });

  it("refuses contradictions instead of falling back", () => {
    expect(resolvePayment("TD Mastercard", null, MINE)).toMatchObject({ value: null, explicit: true, tied: [] });
    expect(resolvePayment("QNB credit card", null, MINE)).toMatchObject({ value: null, explicit: true }); // QNB has no card here
    expect(resolvePayment("TD Visa", "EGP", MINE)).toMatchObject({ value: null, explicit: true }); // currency disagrees
    expect(resolvePayment("CIBC", null, MINE)).toMatchObject({ value: null, explicit: true });
  });

  it("says nothing when the hint names no payment method", () => {
    expect(resolvePayment(null, null, MINE)).toMatchObject({ value: null, explicit: false });
    expect(resolvePayment("my", null, MINE).explicit).toBe(false);
  });

  it("marks a partial name match as medium confidence", () => {
    expect(resolvePayment("Wealthsimple VIP", null, MINE)).toMatchObject({ value: null, tied: ["ws-spend", "ws-visa"] }); // Wallet's card name: tied, settled by your remembered choice
    expect(resolvePayment("Thndr investing", null, MINE)).toMatchObject({ value: "thndr", confidence: "medium" });
  });
});

describe("resolveInText", () => {
  it("finds a full account name written in an alert", () => {
    expect(resolveInText("TD Visa: $5.50 at Starbucks", null, MINE)).toMatchObject({ value: "td-visa", reason: "in-text" });
  });

  it("doesn't take a bare bank name for one of several accounts at that bank", () => {
    expect(resolveInText("TD alert: $40 withdrawn", null, MINE).value).toBeNull();
    expect(resolveInText("QNB: EGP 50 withdrawn", null, MINE).value).toBeNull();
    expect(resolveInText("QNB: EGP 50 withdrawn", "EGP", MINE).value).toBe("qnb-egp");
  });
});

describe("extractPaymentPhrase", () => {
  it("reads the usual ways of saying how you paid", () => {
    const cases: [string, string | null][] = [
      ["Lunch $12 paid with TD Visa", "TD Visa"],
      ["Uber $18 via Wealthsimple card", "Wealthsimple card"],
      ["$60 gas on my TD Visa at Shell", "TD Visa"],
      ["Moved $200 from my QNB account to Thndr", "QNB account"],
      ["Coffee $4 charged to RBC MC.", "RBC MC"],
      ["Dinner with Ahmed $40", null], // "with" a person isn't a payment method
      ["Coffee $4", null],
      ["دفعت ١٥٠ جنيه نقدا", "cash"],
      ["اشتريت بـ ٣٠٠ جنيه من حساب QNB", "حساب QNB"],
    ];
    for (const [text, want] of cases) expect([text, extractPaymentPhrase(text)]).toEqual([text, want]);
  });
});

describe("existing captures are unchanged", () => {
  it("still prefers card digits and Wallet card names", () => {
    expect(parseCapture({ text: "Your card ending 4821 was charged EGP 1,250.50 at CARREFOUR MAADI" }, "2026-12-03").card_hint).toBe("•4821");
    expect(parseCapture({ source: "wallet", amount: "$10.45", merchant: "Amd", card: "Wealthsimple VIP" }, "2026-12-03").card_hint).toBe("Wealthsimple VIP");
  });
});

describe("choosePaymentSource: what wins", () => {
  const manual = (text: string) => {
    const d = parseCapture({ text }, "2026-12-03");
    return { card_hint: d.card_hint, excerpt: d.excerpt, source_label: d.source_label, currency: d.currency };
  };

  it("a named card beats a remembered choice", () => {
    expect(choosePaymentSource(manual("Spent $5.50 at Starbucks using TD Visa"), MINE, "ws-visa")).toEqual({ value: "td-visa", why: "named" });
  });

  it("a remembered choice settles a tie only when it is one of the tied", () => {
    const draft = manual("Spent $40 using TD debit");
    expect(choosePaymentSource(draft, MINE, "td-usd")).toEqual({ value: "td-usd", why: "remembered" });
    expect(choosePaymentSource(draft, MINE, "ws-visa")).toEqual({ value: null, tied: ["td-main", "td-usd"], named: true });
  });

  it("an unmatched named method is never replaced by a remembered or currency guess", () => {
    expect(choosePaymentSource(manual("Bought groceries for $100 on my Mastercard"), MINE, "td-visa")).toEqual({ value: null, tied: [], named: true });
    expect(choosePaymentSource({ ...manual("Spent CAD 20 in cash"), currency: "CAD" }, MINE, null)).toMatchObject({ value: null, named: true });
  });

  it("without a named method: remembered, then the sender within its currency, then the only account", () => {
    const sms = { card_hint: "•1234", excerpt: "Successful transaction of EGP 190.00", source_label: "QNB (unverified)", currency: "EGP" as const };
    expect(choosePaymentSource(sms, MINE, "qnb-usd")).toEqual({ value: "qnb-usd", why: "remembered" });
    expect(choosePaymentSource(sms, MINE, null)).toEqual({ value: "qnb-egp", why: "name" });
    expect(choosePaymentSource({ card_hint: null, excerpt: "Coffee", source_label: null, currency: "USD" }, MINE.filter((c) => c.value !== "qnb-usd"), null)).toEqual({ value: "td-usd", why: "currency" });
    expect(choosePaymentSource({ card_hint: null, excerpt: "Coffee $4", source_label: null, currency: null }, MINE, null)).toEqual({ value: null, tied: [], named: false });
  });
});

describe("your aliases", () => {
  const withAliases: PaymentCandidate[] = MINE.map((c) =>
    c.value === "ws-visa" ? { ...c, aliases: ["Wealthsimple VIP"] }
    : c.value === "td-main" ? { ...c, aliases: ["TD debit", "•4821"] }
    : c);

  it("settles what names alone can't: a Wallet card name, a debit card, card digits", () => {
    expect(resolvePayment("Wealthsimple VIP", null, withAliases)).toMatchObject({ value: "ws-visa", reason: "alias", confidence: "high" });
    expect(resolvePayment("TD debit", null, withAliases)).toMatchObject({ value: "td-main", reason: "alias" });
    expect(resolvePayment("my td DEBIT card", null, withAliases).value).toBe("td-main"); // same words, any order or case
    expect(resolvePayment("•4821", null, withAliases)).toMatchObject({ value: "td-main", reason: "alias" });
  });

  it("never overrides a currency the capture stated", () => {
    expect(resolvePayment("TD debit", "USD", withAliases)).toMatchObject({ value: null, explicit: true, tied: [] });
  });

  it("treats one alias on two accounts as a tie, not a pick", () => {
    const clash = withAliases.map((c) => (c.value === "td-usd" ? { ...c, aliases: ["TD debit"] } : c));
    expect(resolvePayment("TD debit", null, clash)).toMatchObject({ value: null, tied: ["td-main", "td-usd"] });
  });

  it("beats a remembered choice", () => {
    const d = parseCapture({ text: "Spent $40 using TD debit" }, "2026-12-03");
    expect(choosePaymentSource({ ...d }, withAliases, "td-usd")).toEqual({ value: "td-main", why: "alias" });
  });
});

describe("which aliases can be saved", () => {
  it("refuses empty, generic and clashing names", () => {
    expect(aliasProblem("  ", "td-main", MINE)).toMatch(/says which account/);
    for (const generic of ["Visa", "credit card", "my account", "debit"]) expect(aliasProblem(generic, "td-main", MINE)).toMatch(/too general/);
    expect(aliasProblem("TD Visa", "td-main", MINE)).toMatch(/already means TD VISA/); // another card's name
    expect(aliasProblem("visa td", "td-main", MINE)).toMatch(/already means TD VISA/);
    expect(aliasProblem("Wealthsimple VIP", "td-main", [...MINE.filter((c) => c.value !== "ws-visa"), { ...MINE.find((c) => c.value === "ws-visa")!, aliases: ["Wealthsimple VIP"] }])).toMatch(/already means WealthSimple VISA IP/);
  });

  it("accepts specific names, card digits and cash", () => {
    for (const ok of ["TD debit", "Wealthsimple VIP", "•4821", "Cash"]) expect(aliasProblem(ok, "td-main", MINE)).toBeNull();
  });

  it("reads the settings field: commas, Arabic commas, repeats, and the first problem", () => {
    expect(checkAliases("TD debit,  td DEBIT ، TD chequing", "td-main", MINE)).toEqual({ aliases: ["TD debit", "TD chequing"], error: null });
    expect(checkAliases("TD debit, Visa", "td-main", MINE).error).toMatch(/too general/);
    expect(checkAliases("", "td-main", MINE)).toEqual({ aliases: [], error: null });
  });
});

describe("currency from a named account", () => {
  it("a bare $ plus a uniquely named card resolves; a stated currency that disagrees picks nothing", () => {
    const d = parseCapture({ text: "Spent $5.50 at Starbucks using TD Visa" }, "2026-12-03");
    expect(d.currency).toBeNull();
    expect(resolvePayment(d.card_hint, d.currency, MINE).value).toBe("td-visa"); // the inbox then shows CAD from the card
    expect(resolvePayment("TD Visa", "USD", MINE).value).toBeNull();
  });
});

describe("bank SMS and Wallet keep their own card identification", () => {
  it("doesn't read payment words from SMS or Wallet text", () => {
    expect(parseCapture({ source: "sms", text: "Transfer of EGP 500.00 to THNDR via InstaPay" }, "2026-12-03").card_hint).toBeNull();
    expect(parseCapture({ source: "screenshot", text: "Total $12.00 paid using TD Visa" }, "2026-12-03").card_hint).toBe("TD Visa");
  });
});

describe("resolveCaptureAccount (server, at capture time)", () => {
  const withVip = MINE.map((c) => (c.value === "ws-visa" ? { ...c, aliases: ["Wealthsimple VIP"] } : c));
  // Exactly what the three real Apple Pay drafts of 2026-12-05 stored.
  const realTap = { card_hint: "Wealthsimple VIP", excerpt: null, source_label: null, currency: null, uncertain: ["currency"] };

  it("resolves the real Wallet drafts through the saved alias and takes the card's currency", () => {
    const { draft, account } = resolveCaptureAccount(realTap, withVip);
    expect(account?.value).toBe("ws-visa");
    expect(draft).toMatchObject({ currency: "CAD", uncertain: [] });
  });

  it("leaves them open when the alias isn't saved (the name ties two Wealthsimple sources)", () => {
    const { draft, account } = resolveCaptureAccount(realTap, MINE);
    expect(account).toBeNull();
    expect(draft).toBe(realTap);
  });

  it("replaces a flagged guess, never a stated currency", () => {
    const guessed = { ...realTap, card_hint: "TD Visa", currency: "USD" as const, uncertain: ["currency", "merchant"] };
    expect(resolveCaptureAccount(guessed, MINE).draft).toMatchObject({ currency: "CAD", uncertain: ["merchant"] });
    const stated = { ...guessed, uncertain: ["merchant"] };
    expect(resolveCaptureAccount(stated, MINE)).toMatchObject({ account: null, draft: { currency: "USD" } });
  });

  it("doesn't name or take a currency from weaker matches", () => {
    const partial = resolveCaptureAccount({ ...realTap, card_hint: "Thndr investing" }, MINE);
    expect(partial).toMatchObject({ account: null, draft: { currency: null } }); // partial name: an inbox suggestion only
    const sms = { card_hint: "•1234", excerpt: null, source_label: "QNB EGYPT", currency: "EGP" as const, uncertain: [] };
    expect(resolveCaptureAccount(sms, MINE).account).toBeNull(); // sender name alone
    // Saving the card digits as an alias makes it identified.
    const withDigits = MINE.map((c) => (c.value === "qnb-egp" ? { ...c, aliases: ["•1234"] } : c));
    expect(resolveCaptureAccount(sms, withDigits)).toMatchObject({ account: { value: "qnb-egp" }, draft: { currency: "EGP" } });
  });

  it("ignores archived accounts and browser memory", () => {
    const archivedOwner: PaymentCandidate[] = MINE.filter((c) => c.value !== "ws-visa");
    expect(resolveCaptureAccount(realTap, archivedOwner).account).toBeNull();
  });
});

