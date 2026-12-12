"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Inbox, Loader2, Scale, Trash2 } from "lucide-react";
import type { CaptureDraft, CurrencyCode, Transaction } from "@/lib/money/database.types";
import { createTransaction, deleteTransaction, getCaptureDrafts } from "@/lib/money/queries";
import { effectOn, explainDifference } from "@/lib/money/reconcile";
import { getCurrentAvailableBalance } from "@/lib/money/account-balances";
import { useMoneyData } from "../hooks/use-money-data";
import { useBalanceVisibility } from "../balance-visibility-provider";
import { formatMoney, HIDDEN_BALANCE, PageHeader, todayEST,
  PageSkeleton,
} from "../components/money-ui";

const REASONS = ["Bank fee", "Interest earned", "Unrecorded cash", "FX or rounding", "Opening balance fix", "Other"];

export function ReconcileContent() {
  const pathname = usePathname();
  const base = pathname.startsWith("/demo") ? "/demo" : "";
  const { accounts, transactions, creditCardPayments, balances, loading, refresh } = useMoneyData();
  const { showBalances } = useBalanceVisibility();
  const today = todayEST();

  const [accountId, setAccountId] = useState("");
  const [statementDate, setStatementDate] = useState(today);
  const [statementBalance, setStatementBalance] = useState("");
  const [drafts, setDrafts] = useState<CaptureDraft[]>([]);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [confirmDelete, setConfirmDelete] = useState("");

  useEffect(() => { getCaptureDrafts().then(setDrafts).catch(() => setDrafts([])); }, []);

  const acct = accounts.find((a) => a.id === accountId);
  const currency: CurrencyCode = acct?.currency ?? "CAD";
  const m = (v: number) => (showBalances ? formatMoney(v, currency) : HIDDEN_BALANCE);
  const statement = statementBalance.trim() === "" ? null : Number(statementBalance);
  const valid = !!acct && statement !== null && Number.isFinite(statement);

  const result = useMemo(() => valid && acct ? explainDifference({
    accountId: acct.id,
    startingBalance: acct.starting_balance ?? 0,
    statementDate,
    statementBalance: statement!,
    transactions,
    payments: creditCardPayments,
  }) : null, [valid, acct, statementDate, statement, transactions, creditCardPayments]);

  // Inbox drafts are alerts not yet in the ledger: the usual source of a missing entry.
  const draftCandidates = result && result.difference !== 0
    ? drafts.filter((d) => d.amount !== null && (d.currency === null || d.currency === currency) && d.occurred_on <= statementDate &&
        Math.abs(Math.abs(result.difference) - d.amount) < 0.005)
    : [];
  const available = acct ? getCurrentAvailableBalance(acct, balances[acct.id] ?? 0, today) : null;

  const describe = (t: Transaction) => `${t.date} · ${t.merchant ?? t.notes ?? t.category ?? t.type}`;

  const remove = async (t: Transaction) => {
    if (confirmDelete !== t.id) { setConfirmDelete(t.id); return; }
    setBusy(t.id);
    try {
      await deleteTransaction(t.id);
      await refresh();
      toast.success("Duplicate removed");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete");
    } finally {
      setBusy(""); setConfirmDelete("");
    }
  };

  const adjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acct || !result || !reason) return;
    const d = result.difference;
    setBusy("adjust");
    try {
      await createTransaction({
        type: "correction",
        date: statementDate,
        amount: Math.abs(d),
        currency: acct.currency,
        category: "Reconciliation",
        account_id: null,
        from_account_id: d < 0 ? acct.id : null,
        to_account_id: d > 0 ? acct.id : null,
        merchant: null,
        notes: `Reconciled to statement ${statementDate} (${formatMoney(statement!, acct.currency)}): ${reason}${note.trim() ? ` — ${note.trim()}` : ""}`,
        is_recurring: false,
        recurrence: null,
      });
      await refresh();
      setReason(""); setNote("");
      toast.success("Adjustment recorded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not record adjustment");
    } finally {
      setBusy("");
    }
  };

  if (loading) {
    return <PageSkeleton />;
  }

  const balanced = result && Math.round(result.difference * 100) === 0;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Reconcile" description="Enter the balance on your statement or bank app. We'll find the exact difference and what probably caused it before anything changes." />

      <section className="money-surface p-4 sm:p-5" aria-label="Statement">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="money-label" htmlFor="rec-account">Account</label>
            <select id="rec-account" className="money-input" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              <option value="">Choose…</option>
              {accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}
            </select>
          </div>
          <div>
            <label className="money-label" htmlFor="rec-date">Statement date</label>
            <input id="rec-date" type="date" className="money-input" value={statementDate} max={today} onChange={(e) => setStatementDate(e.target.value)} />
          </div>
          <div>
            <label className="money-label" htmlFor="rec-balance">Statement balance{acct ? ` (${acct.currency})` : ""}</label>
            <input id="rec-balance" inputMode="decimal" className="money-input" value={statementBalance} onChange={(e) => setStatementBalance(e.target.value)} placeholder="0.00" />
          </div>
        </div>
        {acct && available !== null && (
          <p className="mt-2 text-xs text-text-secondary">
            Today&apos;s available balance (recorded {acct.balance_details?.available?.date}) is {m(available)}. Use the <em>posted</em> or statement figure here; pending items are what separate the two.
          </p>
        )}
      </section>

      {!result && (
        <ol className="mt-6 grid gap-3 sm:grid-cols-3" aria-label="How reconciling works">
          {[
            ["Pick the account", "Use the posted balance from your statement or bank app, not the available one."],
            ["See the difference", "The dashboard balance on that date is compared to the cent."],
            ["Fix the cause", "Pending items, duplicates and inbox drafts are checked before you add an adjustment."],
          ].map(([title, body], i) => (
            <li key={title} className="rounded-tile bg-bg-secondary/60 p-4">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent/10 text-caption font-semibold text-accent" aria-hidden>{i + 1}</span>
              <p className="mt-3 text-subhead font-medium text-text-primary">{title}</p>
              <p className="mt-1 text-footnote text-text-secondary">{body}</p>
            </li>
          ))}
        </ol>
      )}

      {result && (
        <>
          <section className="money-surface mt-4 p-4 sm:p-5" aria-live="polite" aria-label="Difference">
            <dl className="grid grid-cols-3 gap-2 text-center">
              <div><dt className="text-xs text-text-secondary">Statement</dt><dd className="mt-1 font-semibold text-text-primary">{m(statement!)}</dd></div>
              <div><dt className="text-xs text-text-secondary">Dashboard on {statementDate}</dt><dd className="mt-1 font-semibold text-text-primary">{m(result.ledgerBalance)}</dd></div>
              <div><dt className="text-xs text-text-secondary">Difference</dt><dd className={`mt-1 text-lg font-semibold ${balanced ? "money-status-positive" : "money-status-warning"}`}>{balanced ? "None" : `${result.difference > 0 ? "+" : ""}${m(result.difference)}`}</dd></div>
            </dl>
            {balanced ? (
              <p className="mt-4 flex items-center justify-center gap-2 text-sm money-status-positive"><CheckCircle2 className="h-4 w-4" aria-hidden /> Balanced. Nothing to change.</p>
            ) : (
              <p className="mt-4 text-center text-xs text-text-secondary">
                {result.difference > 0 ? "The bank shows more than the dashboard." : "The dashboard shows more than the bank."}{" "}
                {result.laterEntries.length > 0 && `${result.laterEntries.length} entr${result.laterEntries.length === 1 ? "y is" : "ies are"} dated after the statement and not included.`}
              </p>
            )}
          </section>

          {!balanced && (result.likelyCauses.length > 0 || draftCandidates.length > 0) && (
            <section className="money-surface mt-4 p-4 sm:p-5" aria-labelledby="rec-causes">
              <h2 id="rec-causes" className="text-sm font-semibold text-text-primary">Likely causes</h2>
              <ul className="mt-3 space-y-2">
                {result.likelyCauses.map(({ tx, why }) => (
                  <li key={tx.id} className="flex items-start gap-3 rounded-xl bg-bg-elevated p-3 text-sm">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 money-status-warning" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-text-primary">{describe(tx)} · <span className="tabular-nums">{m(effectOn(acct!.id, tx))}</span></p>
                      <p className="text-xs text-text-secondary">{why}. If it&apos;s pending, leave it; the difference clears when it posts.</p>
                    </div>
                  </li>
                ))}
                {draftCandidates.map((d) => (
                  <li key={d.id} className="flex items-start gap-3 rounded-xl bg-bg-elevated p-3 text-sm">
                    <Inbox className="mt-0.5 h-4 w-4 shrink-0 text-text-secondary" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-text-primary">Inbox draft: {d.merchant ?? d.source_label ?? d.source} · {d.occurred_on}</p>
                      <p className="text-xs text-text-secondary">Matches the difference and isn&apos;t in the ledger yet. <Link className="text-accent-blue underline" href={`${base}/inbox` as never}>Review in inbox</Link></p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {result.duplicates.length > 0 && (
            <section className="money-surface mt-4 p-4 sm:p-5" aria-labelledby="rec-dups">
              <h2 id="rec-dups" className="text-sm font-semibold text-text-primary">Possible duplicates</h2>
              <p className="mt-1 text-xs text-text-secondary">Same amount within three days. Remove a copy only if the bank shows it once.</p>
              <ul className="mt-3 space-y-2">
                {result.duplicates.map(([a, b]) => (
                  <li key={a.id + b.id} className="rounded-xl bg-bg-elevated p-3 text-sm">
                    {[a, b].map((t) => (
                      <div key={t.id} className="flex items-center justify-between gap-3 py-1">
                        <span className="min-w-0 truncate text-text-primary">{describe(t)} · <span className="tabular-nums">{m(effectOn(acct!.id, t))}</span></span>
                        <button type="button" onClick={() => remove(t)} disabled={!!busy}
                          className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-medium money-status-negative hover:bg-negative/10">
                          {busy === t.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" aria-hidden />}
                          {confirmDelete === t.id ? "Confirm delete" : "Delete this copy"}
                        </button>
                      </div>
                    ))}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {!balanced && (
            <form onSubmit={adjust} className="money-surface mt-4 p-4 sm:p-5" aria-labelledby="rec-adjust">
              <h2 id="rec-adjust" className="flex items-center gap-2 text-sm font-semibold text-text-primary"><Scale className="h-4 w-4" aria-hidden /> Record an adjustment</h2>
              <p className="mt-1 text-xs text-text-secondary">Use this only once the causes above are ruled out. It adds one dated correction; the reason stays visible in the ledger.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="money-label" htmlFor="rec-reason">Reason</label>
                  <select id="rec-reason" required className="money-input" value={reason} onChange={(e) => setReason(e.target.value)}>
                    <option value="">Choose…</option>
                    {REASONS.map((r) => <option key={r}>{r}</option>)}
                  </select>
                </div>
                <div>
                  <label className="money-label" htmlFor="rec-note">Note (optional)</label>
                  <input id="rec-note" className="money-input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} />
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-text-secondary tabular-nums">
                  Adds {result.difference > 0 ? "+" : ""}{m(result.difference)} to {acct!.name} on {statementDate}
                </p>
                <button type="submit" disabled={!reason || !!busy} className="money-primary-action inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-medium disabled:opacity-50">
                  {busy === "adjust" && <Loader2 className="h-4 w-4 animate-spin" />} Record adjustment
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </div>
  );
}
