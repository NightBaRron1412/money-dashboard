"use client";

import { PagedList } from "../components/paged-list";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { Bell, Camera, CheckCircle2, ClipboardPaste, Inbox, Link2, Loader2, Mail, MessageSquare, Smartphone } from "lucide-react";
import type { CaptureDraft, CurrencyCode, RecurrenceFrequency } from "@/lib/money/database.types";
import { findCaptureMatches, type CaptureKind } from "@/lib/money/capture";
import { aliasKey, aliasProblem, choosePaymentSource, paymentCandidates } from "@/lib/money/account-resolution";
import {
  captureText,
  createCreditCardPayment,
  createLinkedCreditCardCharge,
  createTransaction,
  getCaptureDrafts,
  resolveCaptureDraft,
  updateAccount,
  updateCreditCard,
  updateTransaction,
} from "@/lib/money/queries";
import { validateRefund } from "@/lib/money/refunds";
import { useMoneyData } from "../hooks/use-money-data";
import { Button } from "../components/ds/button";
import { CompanyMark } from "../components/company-mark";
import { metaLine, shortDate } from "../components/phone-row";
import { useAddIntent } from "../hooks/use-add-intent";
import { useBalanceVisibility } from "../balance-visibility-provider";
import { EmptyState, formatMoney, HIDDEN_BALANCE, PageHeader, Skeleton } from "../components/money-ui";
import { cn } from "@/lib/utils";
import { ExpenseShare } from "../components/expense-share";
import { MonthlyExclusion } from "../components/monthly-exclusion";
import { GoalOption, OptionGroup, RecurringOption } from "../components/option-rows";
import { AmountField, DateField } from "../components/form-fields";

const SOURCE_META: Record<CaptureDraft["source"], { label: string; icon: typeof Inbox }> = {
  sms: { label: "SMS", icon: MessageSquare },
  notification: { label: "Notification", icon: Bell },
  email: { label: "Email", icon: Mail },
  receipt: { label: "Receipt", icon: ClipboardPaste },
  screenshot: { label: "Screenshot", icon: Camera },
  wallet: { label: "Wallet tap", icon: Smartphone },
  manual: { label: "Pasted", icon: ClipboardPaste },
};
const KINDS: { value: CaptureKind; label: string }[] = [
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
  { value: "refund", label: "Refund" },
  { value: "transfer", label: "Transfer" },
  { value: "card_payment", label: "Card payment" },
];
const CURRENCIES: CurrencyCode[] = ["CAD", "USD", "EGP"];
const MEMORY_KEY = "money-capture-sources-v1";
// Words that appear in many account names and say nothing about which bank it is.

/** Remembers which account or card an alert sender / card hint maps to. */
function rememberedSource(draft: CaptureDraft): string {
  if (typeof window === "undefined") return "";
  try {
    const map = JSON.parse(localStorage.getItem(MEMORY_KEY) ?? "{}") as Record<string, string>;
    // With no sender and no card there is nothing to remember a choice by.
    if (!draft.source_label && !draft.card_hint) return "";
    return map[`${draft.source_label ?? ""}|${draft.card_hint ?? ""}`] ?? map[`${draft.source_label ?? ""}|`] ?? "";
  } catch {
    return "";
  }
}
function rememberSource(draft: CaptureDraft, value: string) {
  try {
    const map = JSON.parse(localStorage.getItem(MEMORY_KEY) ?? "{}") as Record<string, string>;
    map[`${draft.source_label ?? ""}|${draft.card_hint ?? ""}`] = value;
    if (draft.source_label) map[`${draft.source_label}|`] = value;
    localStorage.setItem(MEMORY_KEY, JSON.stringify(map));
  } catch {
    /* storage unavailable: choice simply isn't remembered */
  }
}

export function InboxContent() {
  const pathname = usePathname();
  const demo = pathname.startsWith("/demo");
  const data = useMoneyData({ scope: "inbox" });
  const { loading, refresh } = data;
  const [drafts, setDrafts] = useState<CaptureDraft[] | null>(null);
  const [error, setError] = useState("");
  const [interactive, setInteractive] = useState(false);
  useEffect(() => setInteractive(true), []);
  const [paste, setPaste] = useState("");
  const [pasteSource, setPasteSource] = useState<CaptureDraft["source"]>("sms");
  const [capturing, setCapturing] = useState(false);
  const [pasting, setPasting] = useState(false);

  const load = useCallback(async () => {
    try {
      setDrafts(await getCaptureDrafts());
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the inbox");
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  useAddIntent("alert", () => document.getElementById("capture-paste")?.focus());

  const submitPaste = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paste.trim()) return;
    setCapturing(true);
    try {
      const r = await captureText(paste, pasteSource);
      toast.success(r.duplicate ? "Already in your inbox" : r.summary);
      setPaste("");
      setPasting(false);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not capture");
    } finally {
      setCapturing(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Inbox"
        description="Alerts, receipts and Wallet taps waiting for a quick check. Nothing reaches your ledger until you confirm it."
      />

      <form onSubmit={submitPaste} className="money-surface mb-6 p-4 sm:p-5" aria-label="Capture from text">
        <label htmlFor="capture-paste" className="money-label">Paste a bank alert, SMS or receipt</label>
        <textarea
          disabled={!interactive}
          id="capture-paste"
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          onFocus={() => setPasting(true)}
          rows={pasting || paste ? 3 : 1}
          placeholder="Your card ending 4821 was charged EGP 250.00 at …"
          className="money-input resize-y"
        />
        {(pasting || paste) && <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <select aria-label="Where this came from" value={pasteSource} onChange={(e) => setPasteSource(e.target.value as CaptureDraft["source"])} className="money-input w-auto py-2">
            {(["sms", "notification", "email", "receipt", "screenshot", "manual"] as const).map((s) => (
              <option key={s} value={s}>{SOURCE_META[s].label}</option>
            ))}
          </select>
          <button type="submit" disabled={capturing || !paste.trim()} className="money-primary-action inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-medium disabled:opacity-50">
            {capturing && <Loader2 className="h-4 w-4 animate-spin" />} Create draft
          </button>
        </div>}
      </form>

      {error && <p role="alert" className="mb-4 text-sm money-status-negative">{error}</p>}

      {drafts === null || loading ? (
        <div role="status" aria-label="Loading inbox" className="space-y-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="money-surface p-4 sm:p-5">
              <div className="flex gap-3"><Skeleton className="h-10 w-10" /><div className="flex-1"><Skeleton className="h-5 w-40" /><Skeleton className="mt-2 h-4 w-52 max-w-full" /><Skeleton className="mt-2 h-4 w-28" /></div><Skeleton className="h-5 w-20" /></div>
              <Skeleton className="mt-4 h-11 w-full" />
            </div>
          ))}
        </div>
      ) : drafts.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 className="h-6 w-6" />}
          title="All caught up"
          description="New drafts appear here when you paste an alert or your iPhone Shortcut sends one"
        />
      ) : (
        <PagedList key={JSON.stringify(["drafts", ])} count={drafts.length} label="drafts">{limit => (
          <ul className="space-y-3" aria-label="Drafts to review">
          {drafts.slice(0, limit).map((d) => (
            <li key={d.id}>
              <DraftCard
                draft={d}
                data={data}
                onDone={async () => {
                  setDrafts((cur) => cur?.filter((x) => x.id !== d.id) ?? null);
                  await refresh();
                }}
              />
            </li>
          ))}
        </ul>
          )}</PagedList>
      )}

      <IphoneHelp demo={demo} />
    </div>
  );
}

function DraftCard({ draft, data, onDone }: { draft: CaptureDraft; data: ReturnType<typeof useMoneyData>; onDone: () => Promise<void> }) {
  const { accounts, creditCards, transactions, creditCardCharges, creditCardPayments, settings, goals } = data;
  const { showBalances } = useBalanceVisibility();
  const meta = SOURCE_META[draft.source];
  const Icon = meta.icon;
  const flagged = new Set(draft.uncertain);

  const [kind, setKind] = useState<CaptureKind>(draft.kind);
  const [amount, setAmount] = useState(draft.amount?.toString() ?? "");
  const [currency, setCurrency] = useState<CurrencyCode | "">(draft.currency ?? "");
  const [merchant, setMerchant] = useState(draft.merchant ?? "");
  const [date, setDate] = useState(draft.occurred_on);
  const [payFrom, setPayFrom] = useState("");
  const [toAccount, setToAccount] = useState("");
  const [category, setCategory] = useState("");
  const [categoryFrom, setCategoryFrom] = useState<"" | "history" | "ai">("");
  const [notes, setNotes] = useState("");
  const [excludeMonthly, setExcludeMonthly] = useState(false);
  const [sharePercent, setSharePercent] = useState(100);
  const [sharedWith, setSharedWith] = useState("");
  const [goalId, setGoalId] = useState("");
  const [recurring, setRecurring] = useState(false);
  const [recurrence, setRecurrence] = useState<RecurrenceFrequency>("monthly");
  const [match, setMatch] = useState<string>("");
  const [updateAmount, setUpdateAmount] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErrText] = useState("");
  // One short card until it needs a decision; then the full form, with every field as captured.
  const [open, setOpen] = useState(false);
  const setErr = (message: string) => {
    setErrText(message);
    if (message) setOpen(true);
  };

  const sources = useMemo(() => paymentCandidates(accounts, creditCards).map((c) => ({
    ...c, label: c.kind === "card" ? `${c.name} (card) · ${c.currency}` : `${c.name} · ${c.currency}`,
  })), [accounts, creditCards]);
  // First guess: see choosePaymentSource. A named but unresolved method shows why instead.
  const [guessedFrom, setGuessedFrom] = useState<"" | "remembered" | "digits" | "alias" | "named" | "currency" | "name">("");
  const [learn, setLearn] = useState(false);
  const [unresolved, setUnresolved] = useState<{ tied: string[] } | null>(null);
  useEffect(() => {
    if (payFrom || sources.length === 0) return;
    const guess = choosePaymentSource(draft, sources, rememberedSource(draft) || null);
    if (guess.value !== null) { setPayFrom(guess.value); setGuessedFrom(guess.why); setUnresolved(null); }
    else if (guess.named) setUnresolved({ tied: guess.tied });
  }, [draft, sources, payFrom]);
  const chosen = sources.find((s) => s.value === payFrom);
  // The alert's account (payFrom, remembered per sender and card) is where an incoming transfer arrived.
  const incoming = kind === "transfer" && draft.direction === "in";
  const effectiveCurrency = (currency || chosen?.currency || null) as CurrencyCode | null;
  // The capture named this account itself, so its currency settles a bare "$". A currency the
  // capture stated was already used to pick it and is never changed.
  const currencyFromNamed = !currency && !draft.currency && !!chosen && (guessedFrom === "digits" || guessedFrom === "alias" || guessedFrom === "named");
  const stillUnclear = [...flagged].filter((f) => !(f === "currency" && currencyFromNamed));
  // Offer to remember the capture's own words for an account you had to choose by hand.
  const hint = draft.card_hint ?? "";
  const canLearn = !!chosen && !guessedFrom && !!hint && !/^\W*\d{4}$/.test(hint)
    && aliasKey(hint) !== aliasKey(chosen.name) && !chosen.aliases?.some((a) => aliasKey(a) === aliasKey(hint))
    && !aliasProblem(hint, chosen.value, sources);
  const amt = Number(amount);

  const matches = useMemo(
    () => findCaptureMatches({ kind, amount: Number.isFinite(amt) && amt > 0 ? amt : null, currency: effectiveCurrency, merchant: merchant || null, occurred_on: date, pending: draft.pending, direction: draft.direction }, transactions, creditCardCharges),
    [kind, amt, effectiveCurrency, merchant, date, draft.pending, draft.direction, transactions, creditCardCharges],
  );
  const txById = useMemo(() => new Map(transactions.map((t) => [t.id, t])), [transactions]);
  // The same purchase often arrives twice (Wallet tap, then the bank SMS). An exact
  // match within a day is pre-selected so the default action links instead of adding.
  const userPickedMatch = useRef(false);
  useEffect(() => {
    if (userPickedMatch.current || kind === "refund") return;
    const top = matches[0];
    setMatch(top && !top.amountDiffers && top.days <= 1 ? top.transactionId : "");
  }, [matches, kind]);
  const selectedMatch = matches.find((m) => m.transactionId === match);
  const categories = useMemo(() => settings?.expense_categories ?? [], [settings?.expense_categories]);

  // Category: what you used last time for this merchant, else the AI suggestion.
  const pathnameIsDemo = typeof window !== "undefined" && window.location.pathname.startsWith("/demo");
  useEffect(() => {
    if (kind !== "expense" || category || !merchant.trim() || categories.length === 0) return;
    const key = merchant.trim().toLowerCase();
    const past = transactions.find((t) => t.type === "expense" && t.category && categories.includes(t.category) && t.merchant?.trim().toLowerCase() === key);
    if (past?.category) { setCategory(past.category); setCategoryFrom("history"); return; }
    if (pathnameIsDemo) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      fetch("/api/ai/categorize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ merchant: merchant.trim(), categories }),
        signal: ctrl.signal,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (d?.category && categories.includes(d.category)) { setCategory((c) => c || d.category); setCategoryFrom("ai"); } })
        .catch(() => undefined);
    }, 400);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [kind, merchant, category, categories, transactions, pathnameIsDemo]);

  const flag = (f: string) => (flagged.has(f) ? "ring-2 ring-[color:var(--status-warning)] ring-offset-1 ring-offset-[var(--card-bg)]" : "");
  const describe = (id: string) => {
    const t = txById.get(id);
    if (!t) return id;
    const label = t.merchant ?? t.notes ?? t.category ?? t.type;
    return `${t.date} · ${label} · ${showBalances ? formatMoney(t.amount, t.currency) : HIDDEN_BALANCE}`;
  };

  const dismiss = async () => {
    setBusy(true);
    try {
      await resolveCaptureDraft(draft.id, "dismissed", null);
      toast.success("Dismissed");
      await onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not dismiss");
      setBusy(false);
    }
  };

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    if (!(amt > 0)) return setErr("Enter the amount.");
    if (!effectiveCurrency) return setErr("Choose the currency.");

    // Linking never creates a new record: the alert describes one that exists.
    if (kind !== "refund" && selectedMatch) {
      setBusy(true);
      try {
        const newAmount = Math.round(amt * 100) / 100;
        const changes = selectedMatch.amountDiffers && updateAmount && !draft.pending;
        if (changes) {
          await updateTransaction(selectedMatch.transactionId, { amount: newAmount });
        }
        await resolveCaptureDraft(draft.id, "linked", selectedMatch.transactionId);
        toast.success(selectedMatch.amountDiffers && updateAmount && !draft.pending ? "Linked and amount updated" : "Linked to existing record");
        await onDone();
      } catch (e2) {
        setErr(e2 instanceof Error ? e2.message : "Could not link");
        setBusy(false);
      }
      return;
    }

    if (!chosen) return setErr(incoming ? "Choose the account the money reached." : kind === "transfer" ? "Choose the account money left." : "Choose the account or card.");
    if (chosen.currency !== effectiveCurrency && kind !== "transfer") return setErr(`${chosen.label} uses ${chosen.currency}. Change the currency or pick another account.`);
    const [srcType, srcId] = payFrom.split(":") as ["acct" | "card", string];
    const value = Math.round(amt * 100) / 100;
    const captured = `Captured from ${meta.label.toLowerCase()}${draft.source_label ? ` (${draft.source_label})` : ""}`;
    const extras = {
      exclude_from_monthly: excludeMonthly,
      personal_share_percent: kind === "expense" ? sharePercent : 100,
      shared_with: kind === "expense" && sharedWith.trim() ? sharedWith.trim() : null,
      goal_id: goalId || null,
    };
    const base = {
      date, amount: value, currency: effectiveCurrency, merchant: merchant || null, from_account_id: null, to_account_id: null,
      // Same draft confirmed twice (e.g. after a dropped connection) can't create two records.
      idempotency_key: draft.id,
      is_recurring: recurring, recurrence: recurring ? recurrence : null,
      notes: notes.trim() ? `${notes.trim()} · ${captured}` : captured,
    };

    setBusy(true);
    try {
      let txId: string | null = null;
      if (kind === "expense") {
        if (srcType === "card") {
          const card = creditCards.find((c) => c.id === srcId)!;
          const charge = await createLinkedCreditCardCharge(
            { card_id: srcId, date, amount: value, merchant: merchant || null, category: category || null, notes: base.notes },
            { currency: card.currency, cardName: card.name, ...extras, is_recurring: recurring, recurrence: recurring ? recurrence : null },
          );
          txId = charge.linked_transaction_id;
        } else {
          txId = (await createTransaction({ ...base, ...extras, type: "expense", category: category || null, account_id: srcId })).id;
        }
      } else if (kind === "income") {
        if (srcType !== "acct") throw new Error("Income goes to a bank or broker account.");
        txId = (await createTransaction({ ...base, exclude_from_monthly: excludeMonthly, goal_id: goalId || null, type: "income", category: category || "Other", account_id: srcId })).id;
      } else if (kind === "refund") {
        if (!match) throw new Error("Choose the original purchase so spending reports stay correct.");
        if (srcType === "card") {
          validateRefund({ refund_of_transaction_id: match, amount: value, currency: effectiveCurrency, date, card_id: srcId, account_id: null }, transactions, creditCardPayments, creditCardCharges);
          await createCreditCardPayment({ card_id: srcId, account_id: null, date, amount: value, notes: base.notes, refund_of_transaction_id: match });
          txId = match;
        } else {
          validateRefund({ refund_of_transaction_id: match, amount: value, currency: effectiveCurrency, date, account_id: srcId }, transactions, creditCardPayments, creditCardCharges);
          txId = (await createTransaction({ ...base, type: "income", category: "Refund", account_id: srcId, exclude_from_monthly: true, refund_of_transaction_id: match })).id;
        }
      } else if (kind === "transfer") {
        if (srcType !== "acct" || !toAccount) throw new Error("Choose both accounts.");
        if (toAccount === srcId) throw new Error("Choose two different accounts.");
        txId = (await createTransaction({ ...base, type: "transfer", account_id: null, from_account_id: incoming ? toAccount : srcId, to_account_id: incoming ? srcId : toAccount, category: null })).id;
      } else if (kind === "card_payment") {
        if (srcType !== "acct" || !toAccount) throw new Error("Choose the paying account and the card.");
        await createCreditCardPayment({ card_id: toAccount, account_id: srcId, date, amount: value, notes: base.notes });
      }
      rememberSource(draft, payFrom);
      await resolveCaptureDraft(draft.id, "confirmed", txId);
      if (learn && canLearn && chosen) {
        // Saved on the account or card itself, so every device resolves it next time.
        const aliases = [...(chosen.aliases ?? []), hint];
        await (chosen.kind === "card" ? updateCreditCard(srcId, { aliases }) : updateAccount(srcId, { aliases }))
          .then(() => toast.success(`“${hint}” now means ${chosen.name}`))
          .catch(() => toast.error("Added to your ledger, but couldn't remember the name"));
      }
      toast.success("Added to your ledger");
      await onDone();
    } catch (e2) {
      // Already added on an earlier attempt: close the draft instead of adding a copy.
      if ((e2 as { code?: string })?.code === "23505") {
        await resolveCaptureDraft(draft.id, "confirmed", null).catch(() => undefined);
        toast.success("Already in your ledger");
        await onDone();
        return;
      }
      // Keep every field as entered so the fix is one edit away.
      setErr(e2 instanceof Error ? e2.message : "Could not save");
      setBusy(false);
    }
  };

  const linkMode = kind !== "refund" && !!selectedMatch;
  const primaryLabel = linkMode ? "Link, don't add" : kind === "refund" ? "Record refund" : kind === "transfer" ? "Add transfer" : kind === "card_payment" ? "Add card payment" : kind === "income" ? "Add income" : "Add expense";

  const shownAmount = !(amt > 0) ? "—" : !showBalances ? HIDDEN_BALANCE : effectiveCurrency ? formatMoney(amt, effectiveCurrency) : `? ${amt.toFixed(2)}`;
  // What still needs a person. Empty means the short card can be confirmed as it stands.
  const needs = !(amt > 0) ? "The amount is missing."
    : !effectiveCurrency ? "Choose the currency."
    : stillUnclear.length > 0 ? `Check ${stillUnclear.join(", ")}: the source was unclear.`
    : linkMode ? selectedMatch.amountDiffers ? "The recorded amount is different." : ""
    : kind === "refund" ? "Choose the purchase this refunds."
    : !chosen ? unresolved?.tied.length ? "Two accounts could match. Choose one." : "Choose the account or card."
    : chosen.currency !== effectiveCurrency && kind !== "transfer" ? `${chosen.name} uses ${chosen.currency}.`
    : (kind === "transfer" || kind === "card_payment") && !toAccount ? kind === "transfer" ? "Choose the other account." : "Choose the card that was paid."
    : matches.length > 0 ? "This may already be recorded."
    : "";

  return (
    <form onSubmit={confirm} className="money-surface p-4 sm:p-5" aria-label={`Draft from ${meta.label}`}>
      {!open ? (
        <div className="flex items-start gap-3">
          <CompanyMark name={merchant} size={40} initial><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-tile bg-bg-elevated text-text-secondary"><Icon className="h-[18px] w-[18px]" aria-hidden /></span></CompanyMark>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="line-clamp-2 min-w-0 break-words text-headline text-text-primary">{merchant || KINDS.find((k) => k.value === kind)?.label}</h2>
              <p className="shrink-0 text-headline tabular-nums text-text-primary">{shownAmount}</p>
            </div>
            <p className="mt-0.5 text-footnote text-text-secondary">
              {metaLine(shortDate(date), kind === "expense" ? category || "Uncategorized" : KINDS.find((k) => k.value === kind)?.label, chosen?.name)}
            </p>
            <p className="mt-0.5 text-footnote text-text-tertiary">
              {metaLine(`From ${meta.label}`, draft.source_label)}{draft.pending && " · Pending"}
            </p>
            {linkMode ? (
              <p className="mt-2 text-footnote text-text-secondary">Already recorded: {describe(match)}</p>
            ) : needs && (
              <p className="mt-2 text-footnote money-status-warning">{needs}</p>
            )}
          </div>
        </div>
      ) : (<>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2 text-xs text-text-secondary">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-bg-elevated text-text-primary"><Icon className="h-4 w-4" aria-hidden /></span>
          <span className="truncate">
            {meta.label}{draft.source_label ? ` · ${draft.source_label}` : ""}{draft.card_hint ? ` · ${draft.card_hint}` : ""}
            {draft.pending && <span className="ml-2 rounded-full bg-caution/10 px-2 py-0.5 font-medium text-caution">Pending</span>}
          </span>
        </div>
        <p className="shrink-0 text-xl font-semibold tabular-nums text-text-primary">
          {shownAmount}
        </p>
      </div>

      {draft.excerpt && (
        <blockquote className="mt-3 rounded-xl bg-bg-elevated px-3 py-2 text-xs leading-relaxed text-text-secondary">
          {draft.excerpt}
        </blockquote>
      )}
      {stillUnclear.length > 0 && (
        <p className="mt-2 text-xs money-status-warning">Check {stillUnclear.join(", ")}: the source was unclear.</p>
      )}

      <div role="radiogroup" aria-label="Type" className="mt-4 flex flex-wrap gap-1.5">
        {KINDS.map((k) => (
          <button key={k.value} type="button" role="radio" aria-checked={kind === k.value} onClick={() => { setKind(k.value); setMatch(""); userPickedMatch.current = false; }}
            className={cn("min-h-9 rounded-full px-3 text-xs font-medium transition", kind === k.value ? "bg-text-primary text-bg-main" : "bg-bg-elevated text-text-secondary hover:text-text-primary", flagged.has("kind") && kind === k.value && "ring-2 ring-[color:var(--status-warning)]")}>
            {k.label}
          </button>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-6">
        <div className="col-span-2 sm:col-span-6">
          <AmountField
            id={`${draft.id}-amt`}
            value={amount}
            onChange={setAmount}
            currency={currency || (chosen?.currency ?? "")}
            onCurrencyChange={setCurrency}
            flagAmount={flagged.has("amount")}
            flagCurrency={flagged.has("currency") && !currency && !currencyFromNamed}
          />
        </div>
        <div className="col-span-2 sm:col-span-6">
          <DateField id={`${draft.id}-date`} value={date} onChange={setDate} />
        </div>
        <div className="col-span-2 sm:col-span-3">
          <label className="money-label" htmlFor={`${draft.id}-merchant`}>{kind === "transfer" ? "Description" : "Merchant"}</label>
          <input id={`${draft.id}-merchant`} value={merchant} onChange={(e) => setMerchant(e.target.value)} className={cn("money-input", flag("merchant"))} />
        </div>
        {!linkMode && (
          <div className="col-span-2 sm:col-span-3">
            <label className="money-label" htmlFor={`${draft.id}-src`}>{kind === "income" ? "Deposited to" : incoming ? "To account" : kind === "transfer" || kind === "card_payment" ? "From account" : kind === "refund" ? "Refunded to" : "Paid with"}</label>
            <select id={`${draft.id}-src`} value={payFrom} onChange={(e) => { setPayFrom(e.target.value); setGuessedFrom(""); }} className={cn("money-input", !payFrom && flag("card"))}>
              <option value="">Choose…</option>
              {sources.filter((s) => (kind === "income" || kind === "transfer" || kind === "card_payment" ? s.value.startsWith("acct:") : true)).map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
            {guessedFrom && chosen && (
              <p className="mt-1 text-caption text-text-secondary">
                {guessedFrom === "remembered" ? "Your last choice for this alert" : guessedFrom === "digits" ? `Matched card ${draft.card_hint}` : guessedFrom === "alias" ? `“${draft.card_hint}” is your name for it` : guessedFrom === "named" ? `Matched “${draft.card_hint}”` : guessedFrom === "name" ? "Matched by name. Check it's right" : `Only ${chosen.currency} account. Check it's right`}
                {currencyFromNamed && ` · ${chosen.currency}, from this ${chosen.kind}`}
              </p>
            )}
            {!payFrom && unresolved && (
              <p className="mt-1 text-caption money-status-warning">
                {unresolved.tied.length
                  ? `“${draft.card_hint ?? "This"}” could be ${unresolved.tied.map((v) => sources.find((s) => s.value === v)?.name).join(" or ")}. Choose one.`
                  : `No account or card matches “${draft.card_hint ?? "the payment method"}”. Choose one.`}
              </p>
            )}
            {canLearn && (
              <label className="mt-2 flex min-h-11 items-center gap-2 text-xs text-text-secondary">
                <input type="checkbox" checked={learn} onChange={(e) => setLearn(e.target.checked)} className="h-4 w-4" />
                Remember “{hint}” as {chosen!.name} on all your devices
              </label>
            )}
          </div>
        )}
        {!linkMode && (kind === "transfer" || kind === "card_payment") && (
          <div className="col-span-2 sm:col-span-3">
            <label className="money-label" htmlFor={`${draft.id}-to`}>{incoming ? "From account" : kind === "transfer" ? "To account" : "Card paid"}</label>
            <select id={`${draft.id}-to`} value={toAccount} onChange={(e) => setToAccount(e.target.value)} className="money-input">
              <option value="">Choose…</option>
              {kind === "transfer"
                ? accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)
                : creditCards.filter((c) => !c.archived).map((c) => <option key={c.id} value={c.id}>{c.name} · {c.currency}</option>)}
            </select>
          </div>
        )}
        {!linkMode && kind === "expense" && categories.length > 0 && (
          <div className="col-span-2 sm:col-span-3">
            <label className="money-label" htmlFor={`${draft.id}-cat`}>Category</label>
            <select id={`${draft.id}-cat`} value={category} onChange={(e) => { setCategory(e.target.value); setCategoryFrom(""); }} className="money-input">
              <option value="">Uncategorized</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            {categoryFrom && <p className="mt-1 text-caption text-text-secondary">{categoryFrom === "history" ? `Same as last time at ${merchant}` : "Suggested from the merchant"}</p>}
          </div>
        )}
        {!linkMode && (kind === "expense" || kind === "income") && (
          <div className="col-span-2 sm:col-span-6">
            <label className="money-label" htmlFor={`${draft.id}-notes`}>Notes</label>
            <input id={`${draft.id}-notes`} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" className="money-input" />
          </div>
        )}
        {!linkMode && (kind === "expense" || kind === "income") && (
          <div className="col-span-2 sm:col-span-6">
            <OptionGroup title="Options">
              <RecurringOption checked={recurring} onChange={setRecurring} frequency={recurrence} onFrequencyChange={setRecurrence} />
              {kind === "expense" && (
                <ExpenseShare percent={sharePercent} onPercentChange={setSharePercent} sharedWith={sharedWith} onSharedWithChange={setSharedWith}
                  amount={amt} currency={(effectiveCurrency ?? "CAD") as CurrencyCode} excluded={excludeMonthly} />
              )}
              <MonthlyExclusion checked={excludeMonthly} onChange={setExcludeMonthly} />
              <GoalOption value={goalId} onChange={setGoalId} goals={goals} />
            </OptionGroup>
          </div>
        )}
      </div>

      {matches.length > 0 && (
        <fieldset className="mt-4 min-w-0 rounded-2xl border border-border-subtle p-3">
          <legend className="px-1 text-xs font-semibold text-text-primary">
            {kind === "refund" ? "Original purchase" : "Already recorded?"}
          </legend>
          <div className="space-y-1.5">
            {kind !== "refund" && (
              <label className="flex min-h-10 cursor-pointer items-center gap-3 rounded-xl px-2 text-sm hover:bg-bg-elevated">
                <input type="radio" name={`${draft.id}-match`} checked={match === ""} onChange={() => { userPickedMatch.current = true; setMatch(""); }} />
                <span>No, this is new</span>
              </label>
            )}
            {matches.map((m) => (
              <label key={m.transactionId} className="flex min-h-10 cursor-pointer items-center gap-3 rounded-xl px-2 text-sm hover:bg-bg-elevated">
                <input type="radio" name={`${draft.id}-match`} checked={match === m.transactionId} onChange={() => { userPickedMatch.current = true; setMatch(m.transactionId); }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate tabular-nums text-text-primary">{describe(m.transactionId)}</span>
                  <span className="block text-caption text-text-secondary">{m.reason}</span>
                </span>
                <Link2 className="h-4 w-4 shrink-0 text-text-secondary" aria-hidden />
              </label>
            ))}
          </div>
          {selectedMatch?.amountDiffers && !draft.pending && (
            <label className="mt-2 flex items-center gap-2 px-2 text-xs text-text-secondary">
              <input type="checkbox" checked={updateAmount} onChange={(e) => setUpdateAmount(e.target.checked)} />
              Update the recorded amount to the posted {amt > 0 && effectiveCurrency ? formatMoney(amt, effectiveCurrency) : "amount"}
            </label>
          )}
          {selectedMatch && draft.pending && (
            <p className="mt-2 px-2 text-xs text-text-secondary">This alert is still pending. Linking keeps one record; you can update it when it posts.</p>
          )}
        </fieldset>
      )}

      </>)}

      {err && <p role="alert" className="mt-3 text-sm money-status-negative">{err}</p>}

      <div className="mt-4 flex gap-2">
        {!open && needs ? (
          <Button key="review" type="button" className="flex-1 sm:flex-none" onClick={() => setOpen(true)}>Review</Button>
        ) : (
          <Button key="confirm" type="submit" className="flex-1 sm:flex-none" loading={busy}>{!open && !linkMode ? "Confirm" : primaryLabel}</Button>
        )}
        {(open || !needs) && <Button type="button" variant="secondary" disabled={busy} aria-expanded={open} onClick={() => { setErrText(""); setOpen(!open); }}>{open ? "Close" : "Edit"}</Button>}
        <Button type="button" variant="ghost" disabled={busy} onClick={dismiss}>Dismiss</Button>
      </div>
    </form>
  );
}

function IphoneHelp({ demo }: { demo: boolean }) {
  const [origin, setOrigin] = useState("https://<your-domain>");
  useEffect(() => setOrigin(window.location.origin), []);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [copied, setCopied] = useState(false);
  const copyToken = async () => {
    try {
      const r = await fetch("/api/capture?reveal=1", { cache: "no-store" });
      const b = await r.json();
      if (!b.token) throw new Error();
      await navigator.clipboard.writeText(b.token);
      setCopied(true);
      setTimeout(() => setCopied(false), 8000);
    } catch {
      toast.error("Couldn't copy the token. Make sure you're signed in.");
    }
  };
  useEffect(() => {
    if (demo) return;
    fetch("/api/capture").then((r) => (r.ok ? r.json() : null)).then((b) => setConfigured(b?.configured ?? null)).catch(() => setConfigured(null));
  }, [demo]);
  return (
    <details className="money-surface mt-8 p-4 sm:p-5">
      <summary className="cursor-pointer text-sm font-semibold text-text-primary">Capture from your iPhone</summary>
      <div className="mt-3 space-y-3 text-sm text-text-secondary">
        <p>Each Shortcut sends text to the same endpoint and lands here as a draft. Nothing is added to your ledger automatically.</p>
        {configured !== null && (
          <p className={configured ? "money-status-positive" : "money-status-warning"}>
            {configured ? "Capture token is set on the server. Shortcuts can send drafts." : "MONEY_CAPTURE_TOKEN isn't set on the server yet, so Shortcuts will get 401."}
          </p>
        )}
        {configured && (
          <button type="button" onClick={copyToken} className="money-secondary-action min-h-11 rounded-xl px-4 text-sm font-medium">
            {copied ? "Token copied. Paste it after “Bearer ” in the Shortcut" : "Copy token for Shortcuts"}
          </button>
        )}
        <ol className="list-decimal space-y-2 pl-5">
          <li><span className="text-text-primary">Wallet tap:</span> Shortcuts → Automation → Wallet/Transaction → pick cards → Run Immediately. Send Merchant, Amount and Card as fields, plus a random event_id so two identical purchases stay two drafts.</li>
          <li><span className="text-text-primary">Bank SMS:</span> Automation → Message → “Message Contains” a phrase your bank always uses → Run Immediately. Send Shortcut Input.</li>
          <li><span className="text-text-primary">Receipt, email or screenshot:</span> a Share Sheet Shortcut that runs Extract Text from Image when given an image, then sends the text.</li>
        </ol>
        <p className="rounded-xl bg-bg-elevated px-3 py-2 font-mono text-xs text-text-primary break-all">
          POST {origin}/api/capture · Authorization: Bearer &lt;MONEY_CAPTURE_TOKEN&gt; · JSON {"{"}text, source, sender, merchant, amount, currency, card, date, captured_at, event_id{"}"} → status, summary
        </p>
        {demo && <p>In the demo, paste text above instead; nothing is sent anywhere.</p>}
      </div>
    </details>
  );
}
