"use client";

import { EditActions } from "../components/transaction-edit-dialog";
import { Button } from "../components/ds/button";
import { PhoneRow, shortDate } from "../components/phone-row";
import { confirmAction } from "../components/confirm-dialog";
import { CompanyMark } from "../components/company-mark";

import { PagedList } from "../components/paged-list";

import { useState, useMemo, useEffect, useCallback } from "react";
import { addDays, addMonths, format, parseISO } from "date-fns";
import { AmountField, DateField } from "../components/form-fields";
import { usePathname } from "next/navigation";
import { useMoneyData } from "../hooks/use-money-data";
import { useMoneyFx } from "../hooks/use-money-fx";
import { useBalanceVisibility } from "../balance-visibility-provider";
import type { DetectedSubscription } from "@/lib/money/subscription-detection";
import {
  PageHeader,
  Modal,
  formatMoney,
  HIDDEN_BALANCE,
  EmptyState,
  StatCard,
  todayEST,
  PageSkeleton,
  PageLoadError,
  useIsPhone,
} from "../components/money-ui";
import {
  CreditCard,
  Plus,
  Trash2,
  Pencil,
  Loader2,
  Pause,
  Play,
  Calendar,
  DollarSign,
  Check,
  ArrowUp,
  ArrowDown,
  X,
  Sparkles,
} from "lucide-react";
import {
  createSubscription,
  updateSubscription,
  deleteSubscription,
  createTransaction,
  createLinkedCreditCardCharge,
} from "@/lib/money/queries";
import { findCaptureMatches } from "@/lib/money/capture";
import { toast } from "sonner";
import type {
  Subscription,
  RecurrenceFrequency,
  CurrencyCode,
} from "@/lib/money/database.types";
import { CostReview } from "./cost-review";
import { convertCurrency, plausibleFx } from "@/lib/money/fx";
import { renewalDays, subscriptionMonthlyEquivalent } from "@/lib/money/subscription-costs";

/* ------------------------------------------------------------------ */
/*  Helpers                                                           */
/* ------------------------------------------------------------------ */

const CATEGORIES = [
  "Cloud",
  "Finance",
  "Fitness",
  "Food",
  "Gaming",
  "Music",
  "News",
  "Software",
  "Streaming",
  "Other",
] as const;

function frequencyLabel(freq: RecurrenceFrequency): string {
  switch (freq) {
    case "weekly":
      return "Weekly";
    case "bi-weekly":
      return "Bi-weekly";
    case "monthly":
      return "Monthly";
    case "yearly":
      return "Yearly";
  }
}

/* ------------------------------------------------------------------ */
/*  Component                                                         */
/* ------------------------------------------------------------------ */

const DEMO_DETECTED_SUBS: DetectedSubscription[] = [
  { merchant: "Uber Eats", avgAmount: 42, frequency: "monthly", occurrences: 4, lastDate: "2026-02-15", confidence: 82, currency: "CAD" },
  { merchant: "Spotify", avgAmount: 11.99, frequency: "monthly", occurrences: 6, lastDate: "2026-02-10", confidence: 95, currency: "CAD" },
];

export function SubscriptionsContent() {
  const pathname = usePathname();
  const isDemoMode = pathname.startsWith("/demo");
  const { subscriptions, accounts, creditCards, transactions, creditCardCharges, settings, loading, error: loadError, refresh } = useMoneyData({ scope: "subscriptions" });
  const { fx, ready: fxReady } = useMoneyFx();
  const { showBalances } = useBalanceVisibility();
  const baseCurrency: CurrencyCode = settings?.base_currency ?? "CAD";
  const m = (v: number) => (showBalances ? formatMoney(v, baseCurrency) : HIDDEN_BALANCE);

  /* Form state */
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Subscription | null>(null);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>(baseCurrency);
  const [frequency, setFrequency] = useState<RecurrenceFrequency>("monthly");
  const [category, setCategory] = useState("Other");
  const [nextBilling, setNextBilling] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [notes, setNotes] = useState("");
  const [defaultPaymentAccountId, setDefaultPaymentAccountId] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  /* Payment modal state */
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paidOn, setPaidOn] = useState("");
  const [matchedTxId, setMatchedTxId] = useState("");
  const [payingSub, setPayingSub] = useState<Subscription | null>(null);
  const [paymentAccountId, setPaymentAccountId] = useState("");
  const [paymentError, setPaymentError] = useState("");

  /* Inline edit state */
  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  const [editSubName, setEditSubName] = useState("");
  const [editSubAmount, setEditSubAmount] = useState("");
  const [editSubCurrency, setEditSubCurrency] = useState<CurrencyCode>("CAD");
  const [editSubFrequency, setEditSubFrequency] = useState<RecurrenceFrequency>("monthly");
  const [editSubNextBilling, setEditSubNextBilling] = useState("");

  // Detected subscriptions (AI feature)
  const [detectedSubs, setDetectedSubs] = useState<DetectedSubscription[]>([]);
  const [detectLoading, setDetectLoading] = useState(false);

  const fetchDetectedSubs = useCallback(async () => {
    setDetectLoading(true);
    try {
      const res = await fetch("/api/ai/detect-subscriptions");
      if (!res.ok) { setDetectLoading(false); return; }
      const data = await res.json();
      setDetectedSubs(data.detected ?? []);
    } catch { /* silent */ } finally {
      setDetectLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isDemoMode) {
      setDetectedSubs(DEMO_DETECTED_SUBS);
      return;
    }
    fetchDetectedSubs();
  }, [fetchDetectedSubs, isDemoMode]);

  const handleAddDetected = async (d: DetectedSubscription) => {
    setSaving(true);
    try {
      await createSubscription({
        name: d.merchant,
        amount: d.avgAmount,
        currency: d.currency as CurrencyCode,
        frequency: d.frequency,
        category: "Other",
        next_billing: d.lastDate,
        is_active: true,
        notes: "Auto-detected",
        payment_account_id: null,
      });
      setDetectedSubs((prev) => prev.filter((s) => s.merchant !== d.merchant));
      await refresh();
    } catch { /* ignore */ } finally {
      setSaving(false);
    }
  };

  const startInlineEdit = (sub: Subscription) => {
    setInlineEditId(sub.id);
    setEditSubName(sub.name);
    setEditSubAmount(sub.amount.toString());
    setEditSubCurrency(sub.currency ?? baseCurrency);
    setEditSubFrequency(sub.frequency);
    setEditSubNextBilling(sub.next_billing);
  };

  const handleInlineSave = async (id: string) => {
    const amt = parseFloat(editSubAmount);
    if (isNaN(amt) || amt <= 0 || !editSubName.trim()) return;
    setSaving(true);
    try {
      await updateSubscription(id, {
        name: editSubName.trim(),
        amount: amt,
        currency: editSubCurrency,
        frequency: editSubFrequency,
        next_billing: editSubNextBilling,
      });
      await refresh();
      setInlineEditId(null);
    } catch { /* ignore */ } finally { setSaving(false); }
  };

  /* Sorting */
  const [sortKey, setSortKey] = useState<"name" | "amount" | "monthly" | "next">("next");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const toggleSort = (key: typeof sortKey) => {
    if (sortKey === key) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDir(key === "next" ? "asc" : "asc"); }
  };
  const SortIcon = ({ col }: { col: typeof sortKey }) =>
    sortKey === col ? (sortDir === "asc" ? <ArrowUp className="ml-1 inline h-3 w-3" /> : <ArrowDown className="ml-1 inline h-3 w-3" />) : null;

  const sortSubs = (list: Subscription[]) => {
    const sorted = [...list];
    sorted.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "name": cmp = a.name.localeCompare(b.name); break;
        case "amount": cmp = a.amount - b.amount; break;
        case "monthly": cmp = convertCurrency(subscriptionMonthlyEquivalent(a.amount, a.frequency), a.currency ?? baseCurrency, baseCurrency, fx) - convertCurrency(subscriptionMonthlyEquivalent(b.amount, b.frequency), b.currency ?? baseCurrency, baseCurrency, fx); break;
        case "next": cmp = a.next_billing.localeCompare(b.next_billing); break;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return sorted;
  };

  /* Computed */
  const activeSubs = useMemo(
    () => subscriptions.filter((s) => s.is_active),
    [subscriptions]
  );
  const inactiveSubs = useMemo(
    () => subscriptions.filter((s) => !s.is_active),
    [subscriptions]
  );

  const totalMonthly = useMemo(
    () =>
      activeSubs.reduce(
        (sum, s) => {
          const monthly = subscriptionMonthlyEquivalent(s.amount, s.frequency);
          return sum + convertCurrency(monthly, s.currency ?? baseCurrency, baseCurrency, fx);
        },
        0
      ),
    [activeSubs, fx, baseCurrency]
  );
  const totalYearly = useMemo(() => totalMonthly * 12, [totalMonthly]);

  const today = todayEST();
  const phone = useIsPhone();
  const ratesMissing = !plausibleFx(fx) && activeSubs.some(s => s.currency !== baseCurrency);
  const dueDays = activeSubs.map(s => renewalDays(s.next_billing, today));
  const upcomingCount = dueDays.filter(days => days >= 0 && days <= 7).length;
  const overdue = dueDays.filter(days => days < 0).length;

  const byCategory = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of activeSubs) {
      const cat = s.category || "Other";
      const monthly = subscriptionMonthlyEquivalent(s.amount, s.frequency);
      map[cat] = (map[cat] || 0) + convertCurrency(monthly, s.currency ?? baseCurrency, baseCurrency, fx);
    }
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [activeSubs, fx, baseCurrency]);

  /* Form handlers */
  const resetForm = () => {
    setName("");
    setAmount("");
    setCurrency(baseCurrency);
    setFrequency("monthly");
    setCategory("Other");
    setNextBilling("");
    setIsActive(true);
    setNotes("");
    setDefaultPaymentAccountId("");
    setFormError("");
  };

  const openAdd = () => {
    resetForm();
    setShowModal(true);
    setEditing(null);
  };

  const openEdit = (sub: Subscription) => {
    setEditing(sub);
    setName(sub.name);
    setAmount(sub.amount.toString());
    setCurrency(sub.currency ?? baseCurrency);
    setFrequency(sub.frequency);
    setCategory(sub.category || "Other");
    setNextBilling(sub.next_billing);
    setIsActive(sub.is_active);
    setNotes(sub.notes || "");
    setDefaultPaymentAccountId(sub.payment_account_id ?? "");
    setFormError("");
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    if (!name.trim()) {
      setFormError("Name is required");
      return;
    }
    const amt = parseFloat(amount);
    if (isNaN(amt) || amt <= 0) {
      setFormError("Enter a valid amount");
      return;
    }
    if (!nextBilling) {
      setFormError("Next billing date is required");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        amount: amt,
        currency,
        frequency,
        category,
        next_billing: nextBilling,
        is_active: isActive,
        notes: notes.trim() || null,
        payment_account_id: defaultPaymentAccountId || null,
      };
      if (editing) {
        await updateSubscription(editing.id, payload);
      } else {
        await createSubscription(payload);
      }
      await refresh();
      setShowModal(false);
      resetForm();
      setEditing(null);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (sub: Subscription) => {
    await updateSubscription(sub.id, { is_active: !sub.is_active });
    await refresh();
  };

  const handleDelete = async (sub: Subscription) => {
    await confirmAction({
      title: `Delete ${sub.name}?`,
      description: "Payments you already logged stay in Expenses.",
      confirmLabel: "Delete subscription",
      run: async () => {
        await deleteSubscription(sub.id);
        await refresh();
        setShowModal(false);
        setEditing(null);
      },
    });
  };

  const advanceNextBilling = (currentDate: string, freq: RecurrenceFrequency): string => {
    // The billing schedule stays anchored to the renewal, even for late payments.
    const date = parseISO(currentDate);
    const next = freq === "weekly" || freq === "bi-weekly"
      ? addDays(date, freq === "weekly" ? 7 : 14)
      : addMonths(date, freq === "yearly" ? 12 : 1);
    return format(next, "yyyy-MM-dd");
  };

  const openPaymentModal = (sub: Subscription) => {
    setPayingSub(sub);
    setPaidOn(todayEST());
    setPaymentAccountId(sub.payment_account_id ?? "");
    setPaymentError("");
    setMatchedTxId("");
    setShowPaymentModal(true);
  };

  // Charges that are probably this renewal, so it can be matched instead of entered twice.
  const renewalMatches = payingSub
    ? findCaptureMatches(
        { kind: "expense", amount: payingSub.amount, currency: payingSub.currency ?? baseCurrency, merchant: payingSub.name, occurred_on: payingSub.next_billing, pending: false },
        transactions,
        creditCardCharges,
      )
    : [];

  const handleMarkAsPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingSub || saving) return;
    setPaymentError("");

    if (matchedTxId) {
      setSaving(true);
      try {
        await updateSubscription(payingSub.id, { next_billing: advanceNextBilling(payingSub.next_billing, payingSub.frequency) });
        await refresh();
        toast.success("Renewal matched to the existing charge");
        setShowPaymentModal(false);
        setPayingSub(null);
        setMatchedTxId("");
      } catch (err: unknown) {
        setPaymentError(err instanceof Error ? err.message : "Failed to update renewal");
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!paidOn || paidOn > todayEST()) {
      setPaymentError("Choose today or an earlier payment date.");
      return;
    }
    if (!paymentAccountId) {
      setPaymentError("Please select an account or credit card");
      return;
    }

    const isCC = paymentAccountId.startsWith("cc:");

    setSaving(true);
    try {
      const subCurrency = payingSub.currency ?? baseCurrency;

      if (isCC) {
        const cardId = paymentAccountId.slice(3);
        const card = creditCards.find((c) => c.id === cardId);
        const cardCurrency = card?.currency ?? baseCurrency;
        const convertedAmount = subCurrency !== cardCurrency
          ? convertCurrency(payingSub.amount, subCurrency, cardCurrency, fx)
          : payingSub.amount;

        await createLinkedCreditCardCharge(
          {
            card_id: cardId,
            date: paidOn,
            amount: Math.round(convertedAmount * 100) / 100,
            merchant: payingSub.name,
            category: "Bills",
            notes: subCurrency !== cardCurrency
              ? `Subscription payment (${frequencyLabel(payingSub.frequency).toLowerCase()}) — ${formatMoney(payingSub.amount, subCurrency)} converted`
              : `Subscription payment (${frequencyLabel(payingSub.frequency).toLowerCase()})`,
          },
          {
            currency: cardCurrency,
            cardName: card?.name ?? "Credit Card",
            is_recurring: true,
            recurrence: payingSub.frequency,
          }
        );
      } else {
        const account = accounts.find((a) => a.id === paymentAccountId);
        if (!account) {
          setPaymentError("Invalid account");
          setSaving(false);
          return;
        }
        const acctCurrency = account.currency;
        const convertedAmount = subCurrency !== acctCurrency
          ? convertCurrency(payingSub.amount, subCurrency, acctCurrency, fx)
          : payingSub.amount;

        await createTransaction({
          type: "expense",
          date: paidOn,
          amount: Math.round(convertedAmount * 100) / 100,
          currency: acctCurrency,
          category: "Bills",
          account_id: paymentAccountId,
          from_account_id: null,
          to_account_id: null,
          merchant: payingSub.name,
          notes: subCurrency !== acctCurrency
            ? `Subscription payment (${frequencyLabel(payingSub.frequency).toLowerCase()}) — ${formatMoney(payingSub.amount, subCurrency)} converted`
            : `Subscription payment (${frequencyLabel(payingSub.frequency).toLowerCase()})`,
          is_recurring: true,
          recurrence: payingSub.frequency,
        });
      }

      // Advance next billing date
      const newNextBilling = advanceNextBilling(payingSub.next_billing, payingSub.frequency);
      await updateSubscription(payingSub.id, { next_billing: newNextBilling });
      toast.success(`Payment logged for ${format(parseISO(paidOn), "MMM d, yyyy")}`);

      await refresh();
      setShowPaymentModal(false);
      setPayingSub(null);
    } catch (err: unknown) {
      setPaymentError(err instanceof Error ? err.message : "Failed to process payment");
    } finally {
      setSaving(false);
    }
  };

  /* Render */
  if (loadError) return <PageLoadError retry={refresh} />;
  if (loading || !fxReady) {
    return (
      <PageSkeleton />
    );
  }

  const renderSubRow = (sub: Subscription) => {
    const days = renewalDays(sub.next_billing, today);
    const isOverdue = days < 0;
    const isSoon = days >= 0 && days <= 7;

    return (
      <tr
        key={sub.id}
        className="border-b border-border-subtle last:border-0 hover:bg-bg-elevated/50"
      >
        <PhoneRow
          action="Edit subscription"
          onOpen={() => openEdit(sub)}
          mark={<CompanyMark name={sub.name} size={36} initial />}
          title={sub.name}
          meta={<span className={isOverdue ? "text-negative" : undefined}>
            {!sub.is_active ? "Paused" : isOverdue ? `${Math.abs(days)} day${days === -1 ? "" : "s"} overdue` : days === 0 ? "Due today" : isSoon ? `Due in ${days} day${days === 1 ? "" : "s"}` : shortDate(sub.next_billing)}
          </span>}
          amount={showBalances ? formatMoney(sub.amount, sub.currency ?? baseCurrency) : HIDDEN_BALANCE}
          detail={frequencyLabel(sub.frequency)}
          trailing={sub.is_active && (isOverdue || isSoon) && <Button size="sm" variant="secondary" aria-label={`Mark ${sub.name} paid`} onClick={() => openPaymentModal(sub)}>Paid</Button>}
        />
        <td className="px-4 py-3" data-field="merchant">
          {(
            <div className="flex max-w-[240px] flex-wrap items-center gap-1.5">
              <span className="inline-flex min-w-0 items-center gap-2 font-medium text-text-primary" title={sub.name}><CompanyMark name={sub.name} size={26} initial /><span className="min-w-0 break-words">{sub.name}</span></span>
              {sub.category && (
                <span className="shrink-0 rounded-full bg-bg-elevated px-2 py-0.5 text-xs font-medium text-text-secondary">
                  {sub.category}
                </span>
              )}
            </div>
          )}
        </td>
        <td className="px-4 py-3 text-right text-text-primary font-semibold" data-field="amount">
          {(
            <>
              {showBalances ? formatMoney(sub.amount, sub.currency ?? baseCurrency) : HIDDEN_BALANCE}
              <span className="ml-1 text-xs font-normal text-text-secondary">
                /{frequencyLabel(sub.frequency).toLowerCase()}
              </span>
            </>
          )}
        </td>
        <td className="px-4 py-3 text-right text-text-secondary" data-field="note">
          {(
            <>
              {showBalances
                ? !plausibleFx(fx) && sub.currency !== baseCurrency ? "—" : formatMoney(convertCurrency(subscriptionMonthlyEquivalent(sub.amount, sub.frequency), sub.currency ?? baseCurrency, baseCurrency, fx), baseCurrency)
                : HIDDEN_BALANCE}
              <span className="text-xs">/mo</span>
            </>
          )}
        </td>
        <td className="px-4 py-3 text-right" data-field="date">
          {(
            <span
              className={
                isOverdue
                  ? "text-negative"
                  : isSoon
                    ? "text-caution"
                    : "text-text-secondary"
              }
            >
              {new Date(sub.next_billing + "T00:00:00").toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
              })}
              {isOverdue && (
                <span className="ml-1 text-xs">({Math.abs(days)}d overdue)</span>
              )}
              {isSoon && !isOverdue && (
                <span className="ml-1 text-xs">
                  ({days === 0 ? "today" : `in ${days}d`})
                </span>
              )}
            </span>
          )}
        </td>
        <td className="px-4 py-3 text-right" data-field="actions">
          {(
            <div className="flex items-center justify-end gap-1">
              {sub.is_active && (
                <button
                  onClick={() => openPaymentModal(sub)}
                  className="rounded-lg p-1 text-text-secondary hover:bg-positive/10 hover:text-positive"
                  aria-label="Mark as paid" title="Mark as paid"
                >
                  <Check className="h-4 w-4" />
                </button>
              )}
              <button
                onClick={() => handleToggleActive(sub)}
                className={`rounded-lg p-1 transition ${
                  sub.is_active
                    ? "text-positive hover:bg-positive/10"
                    : "text-text-secondary hover:bg-accent-purple/10 hover:text-accent-purple"
                }`}
                title={sub.is_active ? "Pause" : "Resume"}
              >
                {sub.is_active ? (
                  <Pause className="h-4 w-4" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
              </button>
              <button
                aria-label="Edit subscription" onClick={() => openEdit(sub)}
                className="rounded-lg p-1 text-text-secondary hover:bg-accent-blue/10 hover:text-accent-blue"
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                onClick={() => handleDelete(sub)}
                className="rounded-lg p-1 text-text-secondary hover:bg-negative/10 hover:text-negative"
               aria-label="Delete" title="Delete">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          )}
        </td>
      </tr>
    );
  };

  return (
    <>
      <div data-tour="subscriptions-header">
      <PageHeader
        title="Subscriptions" quiet
        description="Upcoming renewals, what recurring bills cost, and which ones need a payment matched"
        action={
          <button
            onClick={openAdd}
            className="inline-flex items-center gap-2 rounded-xl bg-accent-purple px-4 py-2 text-sm font-medium text-white shadow-glow transition"
          >
            <Plus className="h-4 w-4" /> <span>Add<span className="max-[409px]:sr-only"> subscription</span></span>
          </button>
        }
      />
      </div>

      {/* Summary stats */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Monthly cost"
          value={ratesMissing ? "Awaiting rates" : m(totalMonthly)}
          icon={<DollarSign className="h-5 w-5" />}
        />
        <StatCard
          title="Yearly cost"
          value={ratesMissing ? "Awaiting rates" : m(totalYearly)}
          icon={<CreditCard className="h-5 w-5" />}
        />
        {/* On a phone the list itself is in view and says both. */}
        {!phone && <>
        <StatCard
          title="Active subs"
          value={activeSubs.length.toString()}
          subtitle={
            inactiveSubs.length > 0
              ? `${inactiveSubs.length} paused`
              : undefined
          }
          icon={<Play className="h-5 w-5" />}
        />
        <StatCard
          title="Due soon"
          value={upcomingCount.toString()}
          subtitle={overdue ? "Within 7 days · " + overdue + " past due" : "Within 7 days"}
          icon={<Calendar className="h-5 w-5" />}
        />
        </>}
      </div>

      {subscriptions.length === 0 ? (
        <EmptyState
          icon={<CreditCard className="h-6 w-6" />}
          title="No subscriptions yet"
          description="Add recurring subscriptions to track your monthly commitments"
          action={
            <button
              onClick={openAdd}
              className="rounded-xl bg-accent-purple px-4 py-2 text-sm font-medium text-white shadow-glow transition"
            >
              Add subscription
            </button>
          }
        />
      ) : (
        <>
          {/* Active subscriptions */}
          {activeSubs.length > 0 && (
            <div className="mb-6">
              <h2 className="mb-3 text-base font-semibold text-text-primary">
                Active ({activeSubs.length})
              </h2>
              <div className="overflow-x-auto rounded-2xl border border-border-subtle">
                <PagedList key={JSON.stringify(["subscriptions", sortKey, sortDir])} count={activeSubs.length} label="subscriptions">{limit => (
          <table className="money-ledger-list money-subscription-list w-full min-w-[500px] text-sm [&_th]:whitespace-nowrap [&_td]:whitespace-nowrap">
                  <thead>
                    <tr className="border-b border-border-subtle bg-bg-secondary">
                      <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleSort("name")}>
                        Subscription<SortIcon col="name" />
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleSort("amount")}>
                        Amount<SortIcon col="amount" />
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleSort("monthly")}>
                        Monthly Eq.<SortIcon col="monthly" />
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleSort("next")}>
                        Next Billing<SortIcon col="next" />
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-text-secondary">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>{sortSubs(activeSubs).slice(0, limit).map(renderSubRow)}</tbody>
                </table>
          )}</PagedList>
              </div>
            </div>
          )}

          {/* Inactive subscriptions */}
          {inactiveSubs.length > 0 && (
            <div className="mb-6">
              <h2 className="mb-3 text-base font-semibold text-text-secondary">
                Paused ({inactiveSubs.length})
              </h2>
              <div className="overflow-x-auto rounded-2xl border border-border-subtle">
                <PagedList key={JSON.stringify(["inactive subscriptions", sortKey, sortDir])} count={inactiveSubs.length} label="inactive subscriptions">{limit => (
          <table className="money-ledger-list money-subscription-list w-full min-w-[500px] text-sm [&_th]:whitespace-nowrap [&_td]:whitespace-nowrap">
                  <thead>
                    <tr className="border-b border-border-subtle bg-bg-secondary">
                      <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleSort("name")}>
                        Subscription<SortIcon col="name" />
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleSort("amount")}>
                        Amount<SortIcon col="amount" />
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleSort("monthly")}>
                        Monthly Eq.<SortIcon col="monthly" />
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleSort("next")}>
                        Next Billing<SortIcon col="next" />
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-text-secondary">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>{sortSubs(inactiveSubs).slice(0, limit).map(renderSubRow)}</tbody>
                </table>
          )}</PagedList>
              </div>
            </div>
          )}
        </>
      )}

      {showBalances && !ratesMissing && <CostReview items={activeSubs} currency={baseCurrency} fx={fx} />}
      {/* Category breakdown */}
      {!ratesMissing && byCategory.length > 0 && showBalances && (
        <div className="mb-6 rounded-2xl border border-border-subtle bg-bg-secondary p-5">
          <h3 className="mb-3 text-sm font-semibold text-text-primary">
            Monthly by category
          </h3>
          <div className="flex flex-wrap gap-2">
            {byCategory.map(([cat, amt]) => (
              <div
                key={cat}
                className="rounded-full bg-bg-elevated px-3 py-1.5 text-footnote"
              >
                <span className="text-text-secondary">{cat}</span>
                <span className="ml-2 font-semibold text-text-primary">
                  {formatMoney(amt, baseCurrency)}/mo
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Detected subscriptions (AI) */}
      {detectedSubs.length > 0 && (
        <div className="money-surface mb-6 p-5 sm:p-6">
          <h3 className="mb-1 flex items-center gap-3 font-display text-headline text-text-primary">
            <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-accent/10 text-accent"><Sparkles className="h-4 w-4" /></span>
            Detected recurring charges
          </h3>
          <p className="mb-4 text-subhead text-text-secondary">
            These look like subscriptions based on your transaction history.
          </p>
          <div className="space-y-2">
            {detectedSubs.map((d) => (
              <div
                key={d.merchant}
                className="detected-bill flex items-center justify-between gap-3 rounded-tile bg-bg-elevated px-4 py-3"
              >
                <div>
                  <p className="flex items-center gap-2 text-sm font-medium text-text-primary"><CompanyMark name={d.merchant} size={26} initial /> {d.merchant}</p>
                  <p className="text-xs text-text-secondary">
                    {showBalances ? "≈" + formatMoney(d.avgAmount, d.currency as CurrencyCode) : HIDDEN_BALANCE} / {d.frequency} &middot; {d.occurrences} occurrences &middot; {d.confidence}% confidence
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleAddDetected(d)}
                    disabled={saving}
                    className="inline-flex h-8 items-center rounded-full bg-bg-secondary px-3.5 text-footnote font-semibold text-text-primary transition-[transform,opacity] duration-press hover:opacity-90 active:scale-[0.97] disabled:opacity-60"
                  >
                    <Plus className="mr-1 inline h-3 w-3" />
                    Add
                  </button>
                  <button
                    onClick={async () => {
                      setDetectedSubs((prev) => prev.filter((s) => s.merchant !== d.merchant));
                      try {
                        await fetch("/api/ai/dismiss-merchant", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ merchant: d.merchant }),
                        });
                      } catch { /* silent */ }
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-full text-text-secondary hover:bg-text-primary/[0.06] hover:text-text-primary"
                    aria-label={`Dismiss ${d.merchant}`}
                    title="Dismiss and stop suggesting"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add / Edit Modal */}
      <Modal
        open={showModal}
        onClose={() => {
          setShowModal(false);
          setEditing(null);
          resetForm();
        }}
        title={editing ? "Edit subscription" : "Add subscription"}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="money-label" htmlFor="subscriptions-field-1">
                Name
              </label>
              <input
                type="text"
                aria-label="Name" value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Netflix, Spotify…"
                className="money-input" id="subscriptions-field-1"
              />
            </div>
            <div>
              <label className="money-label" htmlFor="subscriptions-field-2">
                Category
              </label>
              <select
                aria-label="Category" value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="money-input" id="subscriptions-field-2"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <AmountField id="subscriptions-field-3" value={amount} onChange={setAmount} currency={currency} onCurrencyChange={setCurrency} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="money-label" htmlFor="subscriptions-field-5">
                Frequency
              </label>
              <select
                aria-label="Frequency" value={frequency}
                onChange={(e) =>
                  setFrequency(e.target.value as RecurrenceFrequency)
                }
                className="money-input" id="subscriptions-field-5"
              >
                <option value="weekly">Weekly</option>
                <option value="bi-weekly">Bi-weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="money-label" htmlFor="subscriptions-field-6">
                Next billing date
              </label>
              <input
                type="date"
                aria-label="Next billing date" value={nextBilling}
                onChange={(e) => setNextBilling(e.target.value)}
                className="money-input" id="subscriptions-field-6"
              />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 text-sm text-text-secondary pb-2">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-border-subtle accent-accent-purple"
                />
                Active
              </label>
            </div>
          </div>
          <div>
            <label className="money-label" htmlFor="subscriptions-field-7">
              Notes (optional)
            </label>
            <input
              type="text"
              aria-label="Notes" value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Shared with family, annual plan…"
              className="money-input" id="subscriptions-field-7"
            />
          </div>
          <div>
            <label className="money-label" htmlFor="subscriptions-field-8">
              Default pay from (account or card)
            </label>
            <p className="mb-2 text-xs text-text-secondary">
              Link this subscription to an account or credit card. When you mark as paid, this will be pre-selected (you can still change it).
            </p>
            <select
              aria-label="Default pay from" value={defaultPaymentAccountId}
              onChange={(e) => setDefaultPaymentAccountId(e.target.value)}
              className="money-input" id="subscriptions-field-8"
            >
              <option value="">None — choose each time</option>
              {accounts.length > 0 && (
                <optgroup label="Accounts">
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.type}, {a.currency})
                    </option>
                  ))}
                </optgroup>
              )}
              {creditCards.length > 0 && (
                <optgroup label="Credit cards">
                  {creditCards.map((cc) => (
                    <option key={cc.id} value={`cc:${cc.id}`}>
                      {cc.name} ({cc.currency})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
          {formError && (
            <p className="rounded-lg bg-negative/10 px-3 py-2 text-xs text-negative">
              {formError}
            </p>
          )}
          {editing && <EditActions disabled={saving} actions={[
            ...(editing.is_active ? [{ label: "Mark as paid", icon: <Check aria-hidden />, onSelect: () => { setShowModal(false); openPaymentModal(editing); setEditing(null); } }] : []),
            { label: "Delete subscription", icon: <Trash2 aria-hidden />, destructive: true, onSelect: () => handleDelete(editing) },
          ]} />}
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setShowModal(false);
                setEditing(null);
                resetForm();
              }}
              className="money-secondary-action flex-1 min-h-11 rounded-[10px] px-4 text-sm font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="money-primary-action flex flex-1 min-h-11 items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-medium disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? "Save changes" : "Add subscription"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Payment Modal */}
      <Modal
        open={showPaymentModal}
        onClose={() => {
          setShowPaymentModal(false);
          setPayingSub(null);
          setPaymentAccountId("");
          setPaymentError("");
        }}
        title="Mark as paid"
      >
        {payingSub && (
          <form onSubmit={handleMarkAsPaid} className="space-y-4">
            <div className="rounded-lg border border-border-subtle bg-bg-elevated p-4">
              <div className="text-sm text-text-secondary mb-1">Subscription</div>
              <div className="text-lg font-semibold text-text-primary">{payingSub.name}</div>
              <div className="mt-2 text-sm text-text-secondary">
                Amount: <span className="font-semibold text-text-primary">{formatMoney(payingSub.amount, payingSub.currency ?? baseCurrency)}</span>
              </div>
              {(() => {
                const isCC = paymentAccountId.startsWith("cc:");
                const subCur = payingSub.currency ?? baseCurrency;
                if (isCC) {
                  const card = creditCards.find(c => c.id === paymentAccountId.slice(3));
                  if (card && card.currency !== subCur) {
                    const converted = convertCurrency(payingSub.amount, subCur, card.currency, fx);
                    return (
                      <div className="mt-1 text-sm text-caution">
                        ≈ {formatMoney(Math.round(converted * 100) / 100, card.currency)} will be charged
                      </div>
                    );
                  }
                } else {
                  const selectedAcct = accounts.find(a => a.id === paymentAccountId);
                  if (selectedAcct && selectedAcct.currency !== subCur) {
                    const converted = convertCurrency(payingSub.amount, subCur, selectedAcct.currency, fx);
                    return (
                      <div className="mt-1 text-sm text-caution">
                        ≈ {formatMoney(Math.round(converted * 100) / 100, selectedAcct.currency)} will be deducted
                      </div>
                    );
                  }
                }
                return null;
              })()}
            </div>

            {!matchedTxId && (
              <DateField label="Payment date" value={paidOn} onChange={setPaidOn} pastOnly />
            )}

            {renewalMatches.length > 0 && (
              <fieldset className="min-w-0 rounded-xl border border-border-subtle p-3">
                <legend className="px-1 text-xs font-semibold text-text-primary">Already charged?</legend>
                <label className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-2 text-sm hover:bg-bg-elevated">
                  <input type="radio" name="renewal-match" checked={matchedTxId === ""} onChange={() => setMatchedTxId("")} />
                  <span>No, record a new payment</span>
                </label>
                {renewalMatches.map((match) => {
                  const t = transactions.find((x) => x.id === match.transactionId);
                  if (!t) return null;
                  return (
                    <label key={t.id} className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-2 text-sm hover:bg-bg-elevated">
                      <input type="radio" name="renewal-match" checked={matchedTxId === t.id} onChange={() => setMatchedTxId(t.id)} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate tabular-nums text-text-primary">{t.date} · {t.merchant ?? t.notes} · {formatMoney(t.amount, t.currency)}</span>
                        <span className="block text-xs text-text-secondary">{match.reason}</span>
                      </span>
                    </label>
                  );
                })}
              </fieldset>
            )}

            {!matchedTxId && (
            <div>
              <label htmlFor="payment-account" className="money-label">
                Pay from {payingSub.payment_account_id ? "(change if needed)" : ""}
              </label>
              {accounts.length === 0 && creditCards.length === 0 ? (
                <p className="rounded-xl border border-caution/20 bg-caution/5 px-4 py-2.5 text-xs text-caution">
                  Create an account or credit card first.
                </p>
              ) : (
                <select
                  id="payment-account"
                  value={paymentAccountId}
                  onChange={(e) => setPaymentAccountId(e.target.value)}
                  className="money-input"
                >
                  <option value="">Select account or card…</option>
                  {accounts.length > 0 && (
                    <optgroup label="Accounts">
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.type}, {a.currency})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {creditCards.length > 0 && (
                    <optgroup label="Credit cards">
                      {creditCards.map((cc) => (
                        <option key={cc.id} value={`cc:${cc.id}`}>
                          {cc.name} ({cc.currency})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              )}
            </div>
            )}

            {paymentError && (
              <p className="rounded-lg bg-negative/10 px-3 py-2 text-xs text-negative">
                {paymentError}
              </p>
            )}

            <div className="rounded-lg border border-accent-blue/20 bg-accent-blue/5 px-4 py-2.5 text-xs text-text-secondary">
              This will {matchedTxId ? "keep the existing charge (no new transaction)" : paymentAccountId.startsWith("cc:") ? "add a credit card charge" : "create an expense transaction"} and advance the next billing date to{" "}
              <span className="font-semibold text-text-primary">
                {new Date(advanceNextBilling(payingSub.next_billing, payingSub.frequency) + "T00:00:00").toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </span>
              .
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowPaymentModal(false);
                  setPayingSub(null);
                  setPaymentAccountId("");
                  setPaymentError("");
                }}
                className="money-secondary-action flex-1 min-h-11 rounded-[10px] px-4 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || (!matchedTxId && (!paidOn || (accounts.length === 0 && creditCards.length === 0)))}
                className="money-primary-action flex flex-1 min-h-11 items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-medium disabled:opacity-60"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {matchedTxId ? "Match renewal" : "Mark as paid"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
