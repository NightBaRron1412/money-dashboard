"use client";

import { RatesNotice } from "../components/rates-notice";
import { PhoneRow, RowTag, metaLine, shortDate } from "../components/phone-row";
import { confirmAction } from "../components/confirm-dialog";
import { CompanyMark } from "../components/company-mark";

import { PagedList } from "../components/paged-list";
import { TransactionEditDialog, EditField } from "../components/transaction-edit-dialog";
import { useAddIntent } from "../hooks/use-add-intent";
import { validateRefund } from "@/lib/money/refunds";
import { RefundExpensePicker } from "../components/refund-expense-picker";
import { monthlyAmount } from "@/lib/money/transaction-filters";
import { MonthlyExclusion } from "../components/monthly-exclusion";
import { OptionGroup, OptionRow, RecurringOption } from "../components/option-rows";
import { AmountField, DateField } from "../components/form-fields";

import { useEffect, useMemo, useState, useCallback } from "react";
import { MerchantInput } from "../components/merchant-input";
import { useMoneyData } from "../hooks/use-money-data";
import { useMoneyFx } from "../hooks/use-money-fx";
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
} from "../components/money-ui";
import {
  Plus,
  Wallet,
  Loader2,
  Calendar,
  Zap,
  Trash2,
  Pencil,
  Star,
  Repeat,
  ArrowRight,
  Split,
  Filter,
  ArrowUp,
  ArrowDown,
  Check,
  X,
  Copy,
} from "lucide-react";
import {
  createTransaction,
  deleteTransaction,
  updateTransaction,
} from "@/lib/money/queries";
import type {
  Account,
  CurrencyCode,
  IncomeSource,
  RecurrenceFrequency,
} from "@/lib/money/database.types";
import { convertCurrency } from "@/lib/money/fx";
import { format } from "date-fns";
import { useBalanceVisibility } from "../balance-visibility-provider";

const INCOME_SOURCES: IncomeSource[] = [
  "Paycheck",
  "Stocks",
  "Bonus",
  "Freelance",
  "Dividends",
  "Refund",
  "Gift",
  "Other",
];

const SOURCE_COLORS: Record<string, string> = {
  Paycheck: "bg-[#4f8f7e]",
  Stocks: "bg-[#6581c3]",
  Bonus: "bg-[#8072b2]",
  Freelance: "bg-[#966c98]",
  Dividends: "bg-[#478596]",
  Refund: "bg-[#d4875f]",
  Gift: "bg-[#bc7297]",
  Other: "bg-[#7d8490]",
};

const createdAtMs = (value: string) => {
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
};

const normalizeAllocationKey = (value: string) =>
  value.trim().toLowerCase().replace(/[^a-z0-9]/g, "");

const formatSplitValue = (value: number) =>
  Number.isInteger(value)
    ? value.toString()
    : value.toFixed(2).replace(/\.?0+$/, "");

const resolveAllocationAccountId = (
  rawKey: string,
  accounts: Account[]
): string | null => {
  if (accounts.some((a) => a.id === rawKey)) return rawKey;
  const normalized = normalizeAllocationKey(rawKey);

  const byName = accounts.find(
    (a) => normalizeAllocationKey(a.name) === normalized
  );
  if (byName) return byName.id;

  const bySubstring = accounts.find(
    (a) =>
      normalizeAllocationKey(a.name).includes(normalized) ||
      normalized.includes(normalizeAllocationKey(a.name))
  );
  if (bySubstring) return bySubstring.id;

  if (normalized.includes("invest")) {
    return accounts.find((a) => a.type === "investing")?.id ?? null;
  }

  return null;
};

const normalizePlanAllocations = (
  allocations: Record<string, number>,
  accounts: Account[]
) => {
  const resolved: Record<string, number> = {};
  for (const [rawKey, rawAmount] of Object.entries(allocations ?? {})) {
    const amount = Number(rawAmount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const accountId = resolveAllocationAccountId(rawKey, accounts);
    if (!accountId) continue;
    resolved[accountId] = (resolved[accountId] ?? 0) + amount;
  }
  return resolved;
};

export function IncomeContent() {
  const { accounts, transactions, creditCardPayments, plans, settings, loading, error: loadError, refresh } =
    useMoneyData({ scope: "income" });
  const { fx, ready: fxReady } = useMoneyFx();
  const { showBalances } = useBalanceVisibility();
  const baseCurrency: CurrencyCode = settings?.base_currency ?? "CAD";
  const defaultPaycheckRecurrence: RecurrenceFrequency =
    settings?.paycheck_frequency ?? "bi-weekly";
  const m = (v: number) => showBalances ? formatMoney(v, baseCurrency) : HIDDEN_BALANCE;
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filterBankId, setFilterBankId] = useState("");

  // Form state
  const [date, setDate] = useState(todayEST());
  const [amount, setAmount] = useState(settings?.paycheck_amount?.toString() || "");
  const [refundId, setRefundId] = useState("");
  const [editRefundId, setEditRefundId] = useState("");
  const [source, setSource] = useState<IncomeSource>("Paycheck");
  const [merchant, setMerchant] = useState("");
  const [accountId, setAccountId] = useState("");
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [splits, setSplits] = useState<Record<string, string>>({});
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrence, setRecurrence] = useState<RecurrenceFrequency>(defaultPaycheckRecurrence);
  const [excludeFromMonthly, setExcludeFromMonthly] = useState(false);
  const [formError, setFormError] = useState("");

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editSource, setEditSource] = useState<IncomeSource>("Paycheck");
  const [editMerchant, setEditMerchant] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [incomeNotes, setIncomeNotes] = useState("");
  const [editAccountId, setEditAccountId] = useState("");
  const [editIsRecurring, setEditIsRecurring] = useState(false);
  const [editRecurrence, setEditRecurrence] =
    useState<RecurrenceFrequency>("bi-weekly");
  const [editExcludeFromMonthly, setEditExcludeFromMonthly] = useState(false);

  /* Sorting */
  const [sortKey, setSortKey] = useState<
    "date" | "amount" | "source" | "account" | "description"
  >("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const toggleSort = (key: typeof sortKey) => {
    if (sortKey === key) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDir(key === "date" ? "desc" : "asc"); }
  };
  const SortIcon = ({ col }: { col: typeof sortKey }) =>
    sortKey === col ? (sortDir === "asc" ? <ArrowUp className="ml-1 inline h-3 w-3" /> : <ArrowDown className="ml-1 inline h-3 w-3" />) : null;

  const incomeTransactions = transactions.filter((t) => t.type === "income");
  const transactionsById = useMemo(() => new Map(transactions.map(tx => [tx.id, tx])), [transactions]);
  const filteredIncomeTransactions = useMemo(() => {
    return incomeTransactions.filter(t => (!filterBankId || t.account_id === filterBankId) && (!search.trim() || [t.merchant, t.category, t.notes, t.date].some(value => value?.toLowerCase().includes(search.trim().toLowerCase()))));
  }, [incomeTransactions, filterBankId, search]);

  // Group by month for paycheck-only counting
  const monthCounts: Record<string, number> = {};
  for (const tx of filteredIncomeTransactions.filter((t) => (t.category || "") === "Paycheck")) {
    const key = tx.date.slice(0, 7);
    monthCounts[key] = (monthCounts[key] || 0) + 1;
  }

  const parsedAmount = parseFloat(amount) || 0;
  const splitTotal = Object.values(splits).reduce(
    (s, v) => s + (parseFloat(v) || 0),
    0
  );
  const remaining = parsedAmount - splitTotal;

  const sortedIncome = useMemo(() => {
    const sorted = [...filteredIncomeTransactions];
    sorted.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "date": cmp = a.date.localeCompare(b.date); break;
        case "amount": cmp = a.amount - b.amount; break;
        case "source": cmp = (a.category || "").localeCompare(b.category || ""); break;
        case "account":
          cmp = (accounts.find((acct) => acct.id === a.account_id)?.name || "").localeCompare(
            accounts.find((acct) => acct.id === b.account_id)?.name || ""
          );
          break;
        case "description": cmp = (a.merchant || a.notes || "").localeCompare(b.merchant || b.notes || ""); break;
      }
      if (cmp === 0) {
        cmp = a.date.localeCompare(b.date);
        if (cmp === 0) cmp = createdAtMs(a.created_at) - createdAtMs(b.created_at);
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return sorted;
  }, [filteredIncomeTransactions, sortKey, sortDir, accounts]);

  // Running balance per transaction (when filtered by account)
  const [runningBalances, setRunningBalances] = useState<Record<string, number>>({});

  const fetchRunningBalance = useCallback(async (accountId: string) => {
    try {
      const res = await fetch(`/api/running-balance?account_id=${accountId}`);
      if (!res.ok) { setRunningBalances({}); return; }
      const data = await res.json();
      const map: Record<string, number> = {};
      for (const tx of data.transactions || []) {
        map[tx.id] = tx.running_balance;
      }
      setRunningBalances(map);
    } catch { setRunningBalances({}); }
  }, []);

  useEffect(() => {
    if (filterBankId) {
      fetchRunningBalance(filterBankId);
    } else {
      setRunningBalances({});
    }
  }, [filterBankId, fetchRunningBalance, transactions]);

  const showBalance = filterBankId && Object.keys(runningBalances).length > 0;

  const activePlan = plans.find((plan) => plan.is_active) ?? null;

  useEffect(() => {
    if (plans.length === 0) {
      setSelectedPlanId("");
      return;
    }
    setSelectedPlanId((prev) => {
      if (prev && plans.some((plan) => plan.id === prev)) return prev;
      return activePlan?.id ?? plans[0].id;
    });
  }, [plans, activePlan?.id]);

  useEffect(() => {
    if (showAdd) return;
    setAmount(settings?.paycheck_amount?.toString() || "");
  }, [settings?.paycheck_amount, showAdd]);

  const applyAllocationPlan = (planId: string, depositAccountId: string) => {
    const plan = plans.find((p) => p.id === planId);
    const depositAccount = accounts.find((a) => a.id === depositAccountId);
    if (!plan || !depositAccount) return;

    const normalized = normalizePlanAllocations(plan.allocations, accounts);
    const sameCurrencyTargets = accounts.filter(
      (a) => a.id !== depositAccountId && a.currency === depositAccount.currency
    );

    const nextSplits: Record<string, string> = {};
    for (const target of sameCurrencyTargets) {
      const allocationAmount = normalized[target.id];
      if (allocationAmount && allocationAmount > 0) {
        nextSplits[target.id] = formatSplitValue(allocationAmount);
      }
    }

    const plannedTotal = Object.values(nextSplits).reduce(
      (sum, value) => sum + (parseFloat(value) || 0),
      0
    );

    setSplits(nextSplits);
    setSplitEnabled(Object.keys(nextSplits).length > 0);

    const typedAmount = parseFloat(amount) || 0;
    if (typedAmount > 0 && plannedTotal - typedAmount > 0.01) {
      setFormError(
        `${plan.name} exceeds this income amount. Adjust splits or amount.`
      );
    } else {
      setFormError("");
    }
  };

  const handleOpenAdd = () => {
    setShowAdd(true);
    setFormError("");
    setExcludeFromMonthly(false);
    setAmount(settings?.paycheck_amount?.toString() || "");
    setRecurrence(defaultPaycheckRecurrence);
    if (plans.length === 0) {
      setSelectedPlanId("");
      return;
    }
    setSelectedPlanId(activePlan?.id ?? plans[0].id);
  };
  useAddIntent("income", handleOpenAdd, !loading);


  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setSaving(true);

    try {
      const amt = parseFloat(amount);
      if (isNaN(amt) || amt <= 0) {
        setFormError("Enter a valid amount");
        setSaving(false);
        return;
      }

      if (!accountId) {
        setFormError("Select an account");
        setSaving(false);
        return;
      }

      if (source !== "Refund" && splitEnabled && remaining < -0.01) {
        setFormError("Split amounts exceed the income total");
        setSaving(false);
        return;
      }

      const depositAcct = accounts.find((a) => a.id === accountId);
      const txCurrency: CurrencyCode = depositAcct?.currency ?? baseCurrency;

      if (splitEnabled && source !== "Refund") {
        for (const [targetId, splitAmt] of Object.entries(splits)) {
          const parsed = parseFloat(splitAmt);
          if (!parsed || parsed <= 0 || targetId === accountId) continue;
          const targetAcct = accounts.find((a) => a.id === targetId);
          if (targetAcct && targetAcct.currency !== txCurrency) {
            setFormError("Split targets must use the same currency as the deposit account.");
            setSaving(false);
            return;
          }
        }
      }

      // Create income transaction on selected account
      const splitNote =
        source !== "Refund" && splitEnabled && selectedPlanId
          ? `Plan split: ${plans.find((plan) => plan.id === selectedPlanId)?.name ?? "allocation"}`
          : source !== "Refund" && splitEnabled
            ? "Custom split"
            : null;

      if (source === "Refund" && !refundId) throw new Error("Choose the expense being refunded.");
      validateRefund({ refund_of_transaction_id: source === "Refund" ? refundId : null, amount: amt, date, currency: txCurrency }, transactions, creditCardPayments);
      await createTransaction({
        type: "income",
        date,
        amount: amt,
        currency: txCurrency,
        category: source,
        account_id: accountId,
        from_account_id: null,
        to_account_id: null,
        merchant: merchant || null,
        notes: [incomeNotes.trim(), splitNote].filter(Boolean).join(" — ") || null,
        is_recurring: source !== "Refund" && isRecurring,
        recurrence: source !== "Refund" && isRecurring ? recurrence : null,
        refund_of_transaction_id: source === "Refund" ? refundId || null : null,
        exclude_from_monthly: source === "Refund" || excludeFromMonthly,
      });

      // If split is enabled, create transfer transactions
      if (splitEnabled && source !== "Refund") {
        for (const [targetId, splitAmt] of Object.entries(splits)) {
          const parsed = parseFloat(splitAmt);
          if (!parsed || parsed <= 0 || targetId === accountId) continue;
          await createTransaction({
            type: "transfer",
            date,
            amount: parsed,
            currency: txCurrency,
            category: "Allocation",
            account_id: null,
            from_account_id: accountId,
            to_account_id: targetId,
            merchant: null,
            notes: "Split from income",
            is_recurring: false,
            recurrence: null,
          });
        }
      }

      await refresh();
      setShowAdd(false);
      setDate(todayEST());
      setAmount(settings?.paycheck_amount?.toString() || "");
      setSource("Paycheck");
      setRefundId("");
      setMerchant("");
      setAccountId("");
      setSplitEnabled(false);
      setSplits({});
      setSelectedPlanId(activePlan?.id ?? plans[0]?.id ?? "");
      setIncomeNotes("");
      setIsRecurring(false);
      setRecurrence(defaultPaycheckRecurrence);
      setExcludeFromMonthly(false);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    await confirmAction({
      title: "Delete this income?",
      description: "It is removed from your totals and the account it was paid into.",
      run: async () => {
        await deleteTransaction(id);
        await refresh();
        setEditingId(null);
      },
    });
  };

  const startEdit = (tx: {
    notes: string | null;
    id: string;
    date: string;
    amount: number;
    category: string | null;
    merchant: string | null;
    account_id: string | null;
    is_recurring: boolean;
    recurrence: RecurrenceFrequency | null;
    exclude_from_monthly: boolean;
    refund_of_transaction_id?: string | null;
  }) => {
    setEditingId(tx.id);
    setEditRefundId(tx.refund_of_transaction_id || "");
    setEditDate(tx.date);
    setEditAmount(tx.amount.toString());
    setEditSource((tx.category as IncomeSource) || "Paycheck");
    setEditMerchant(tx.merchant || "");
    setEditNotes(tx.notes || "");
    setEditAccountId(tx.account_id || accounts[0]?.id || "");
    setEditIsRecurring(tx.is_recurring);
    setEditRecurrence(tx.recurrence || "bi-weekly");
    setEditExcludeFromMonthly(tx.exclude_from_monthly);
  };

  const handleSaveEdit = async (id: string) => {
    setSaving(true);
    try {
      const amt = parseFloat(editAmount);
      if (isNaN(amt) || amt <= 0) throw new Error("Enter an amount greater than zero.");
      const editAccount = accounts.find((a) => a.id === editAccountId);
      if (!editAccount) throw new Error("Choose the account it was paid into.");
      if (editSource === "Refund" && !editRefundId) throw new Error("Choose the expense being refunded.");
      validateRefund({ id, refund_of_transaction_id: editSource === "Refund" ? editRefundId : null, amount: amt, date: editDate, currency: editAccount.currency }, transactions, creditCardPayments);
      await updateTransaction(id, {
        date: editDate,
        amount: amt,
        category: editSource,
        account_id: editAccount.id,
        currency: editAccount.currency,
        merchant: editMerchant || null,
          notes: editNotes.trim() || null,
        is_recurring: editIsRecurring,
        recurrence: editIsRecurring ? editRecurrence : null,
        refund_of_transaction_id: editSource === "Refund" ? editRefundId || null : null,
        exclude_from_monthly: editSource === "Refund" || editExcludeFromMonthly,
      });
      await refresh();
      setEditingId(null);
    } finally {
      setSaving(false);
    }
  };

  if (loadError) return <PageLoadError retry={refresh} />;
  if (loading || !fxReady) {
    return (
      <PageSkeleton />
    );
  }

  const countedIncome = filteredIncomeTransactions.filter(t=>!t.exclude_from_monthly && !t.refund_of_transaction_id);
  // Earnings only: refunds and excluded deposits move cash but aren't income.
  const toBase = (t: (typeof countedIncome)[number]) => convertCurrency(monthlyAmount(t), t.currency, baseCurrency, fx);
  const sumBase = (list: typeof countedIncome) => list.reduce((s, t) => s + toBase(t), 0);
  const nowMonth = todayEST().slice(0, 7);
  const monthsBack = (n: number) => {
    const d = new Date(`${nowMonth}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - n);
    return d.toISOString().slice(0, 7);
  };
  const thisMonthBase = sumBase(countedIncome.filter((t) => t.date.startsWith(nowMonth)));
  const prior3 = [1, 2, 3].map(monthsBack);
  const prior3Income = countedIncome.filter((t) => prior3.includes(t.date.slice(0, 7)));
  // Average over months that have income, so a short history isn't divided by 3.
  const avg3Base = sumBase(prior3Income) / Math.max(1, new Set(prior3Income.map((t) => t.date.slice(0, 7))).size);
  const ytdBase = sumBase(countedIncome.filter((t) => t.date.startsWith(nowMonth.slice(0, 4))));
  const notEarningsBase = filteredIncomeTransactions
    .filter((t) => t.exclude_from_monthly || t.refund_of_transaction_id)
    .reduce((s, t) => s + convertCurrency(t.amount, t.currency, baseCurrency, fx), 0);

  // Other accounts for split (exclude the selected deposit account)
  const depositCurrency: CurrencyCode =
    accounts.find((a) => a.id === accountId)?.currency ?? baseCurrency;
  const splitTargets = accounts.filter(
    (a) => a.id !== accountId && a.currency === depositCurrency
  );

  return (
    <>
      <div data-tour="income-header">
      <PageHeader
        title="Income" quiet
        description="Paychecks and deposits. Refunds move cash but are kept out of earnings."
        action={
          <button
            data-tour="income-add"
            onClick={handleOpenAdd}
            className="inline-flex items-center gap-2 rounded-xl bg-accent-purple px-4 py-2 text-sm font-medium text-white shadow-glow transition"
          >
            <Plus className="h-4 w-4" /> Add income
          </button>
        }
      />
      <RatesNotice fx={fx} base={baseCurrency} currencies={transactions.map((x) => x.currency)} />
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard
          title="Earned this month"
          value={m(thisMonthBase)}
          subtitle={notEarningsBase > 0 ? `Excludes ${m(notEarningsBase)} refunds and excluded deposits` : filterBankId ? "Filtered" : undefined}
          icon={<Wallet className="h-5 w-5" />}
        />
        <StatCard
          title="Monthly average"
          value={m(avg3Base)}
          subtitle="Previous 3 months"
          icon={<Calendar className="h-5 w-5" />}
        />
        <StatCard
          title="Year to date"
          value={m(ytdBase)}
          icon={<Zap className="h-5 w-5" />}
        />
      </div>

      <div className="money-income-filters mb-4 flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Search income" placeholder="Search income…" value={search} onChange={event => setSearch(event.target.value)} className="money-filter-search min-w-0 max-sm:!w-auto max-sm:flex-1" />
        <button type="button" aria-label="Filters" aria-controls="income-filters" aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen(open => !open)}
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-bg-secondary px-3 font-medium text-text-primary shadow-e1 sm:hidden">
          <Filter className="h-4 w-4" /> Filters {filterBankId ? 1 : ""}
        </button>
        <div id="income-filters" className={filtersOpen ? "flex w-full flex-wrap gap-2 sm:contents" : "hidden sm:contents"}>
        <select aria-label="Sort transactions" className="rounded-xl border border-border-subtle bg-bg-elevated px-3 py-2 text-xs sm:hidden" value={`${sortKey}:${sortDir}`} onChange={event=>{const [key,dir]=event.target.value.split(":");setSortKey(key as typeof sortKey);setSortDir(dir as "asc"|"desc");}}><option value="date:desc">Newest first</option><option value="date:asc">Oldest first</option><option value="amount:desc">Largest first</option><option value="amount:asc">Smallest first</option></select>
        <Filter className="h-4 w-4 text-text-secondary max-sm:hidden" />
        <select
          aria-label="Filter by bank"
          value={filterBankId}
          onChange={(e) => setFilterBankId(e.target.value)}
          className="rounded-xl border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary outline-none focus:border-accent-purple"
        >
          <option value="">All banks</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        </div>
        {(filterBankId || search) && (
          <button
            onClick={() => { setFilterBankId(""); setSearch(""); }}
            className="text-xs text-accent-blue hover:underline"
          >
            Clear filter
          </button>
        )}
      </div>

      {filteredIncomeTransactions.length === 0 ? (
        <EmptyState
          icon={<Wallet className="h-6 w-6" />}
          title="No income recorded"
          description={
            filterBankId || search
              ? "No income entries match. Try another search or clear your filters."
              : "Add your first income entry to start tracking."
          }
          action={
            <button
              onClick={handleOpenAdd}
              className="rounded-xl bg-accent-purple px-4 py-2 text-sm font-medium text-white shadow-glow transition"
            >
              Add income
            </button>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border-subtle">
          <PagedList key={JSON.stringify(["income entries", filterBankId, search, sortKey, sortDir])} count={sortedIncome.length} label="income entries">{limit => (
          <table className="money-ledger-list transaction-history income-history w-full min-w-[700px] text-sm [&_th]:whitespace-nowrap [&_td]:whitespace-nowrap">
            <thead>
              <tr className="border-b border-border-subtle bg-bg-secondary">
                <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleSort("date")}>
                  Date<SortIcon col="date" />
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleSort("amount")}>
                  Amount<SortIcon col="amount" />
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleSort("source")}>
                  Source<SortIcon col="source" />
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleSort("account")}>
                  Account<SortIcon col="account" />
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary max-w-[180px]" onClick={() => toggleSort("description")}>
                  Description<SortIcon col="description" />
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary">
                  Month
                </th>
                {showBalance && (
                  <th className="px-4 py-3 text-right text-xs font-medium text-text-secondary">
                    Balance
                  </th>
                )}
                <th className="px-4 py-3 text-right text-xs font-medium text-text-secondary">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedIncome.slice(0, limit).map((tx) => {
                const monthKey = tx.date.slice(0, 7);
                const isTriplePaycheck = (monthCounts[monthKey] || 0) >= 3;

                return (
                  <tr
                    key={tx.id}
                    className="border-b border-border-subtle last:border-0 hover:bg-bg-elevated/50"
                  >
                    <PhoneRow
                      action="Edit income"
                      onOpen={() => startEdit(tx)}
                      mark={<CompanyMark name={tx.merchant} size={36} initial />}
                      title={tx.merchant || tx.notes || tx.category || "Income"}
                      meta={metaLine(shortDate(tx.date), tx.category || "Paycheck", accounts.find((a) => a.id === tx.account_id)?.name)}
                      recurring={tx.is_recurring && (tx.recurrence || "regularly")}
                      amount={<span className="text-positive">{showBalances ? `+${formatMoney(tx.amount, tx.currency)}` : HIDDEN_BALANCE}</span>}
                      detail={showBalance && showBalances && runningBalances[tx.id] != null && `Balance ${formatMoney(runningBalances[tx.id], tx.currency)}`}
                      tags={(tx.refund_of_transaction_id || tx.exclude_from_monthly) && <>
                        {tx.refund_of_transaction_id && <RowTag>Refund for {transactionsById.get(tx.refund_of_transaction_id)?.merchant || "linked expense"}</RowTag>}
                        {tx.exclude_from_monthly && !tx.refund_of_transaction_id && <RowTag tone="caution">Excluded</RowTag>}
                      </>}
                    />
                    <td className="px-4 py-3 text-text-primary" data-field="date">
                      {(
                        format(new Date(tx.date + "T00:00:00"), "MMM d, yyyy")
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-positive" data-field="amount">
                      {(
                        <>+{showBalances ? formatMoney(tx.amount, tx.currency) : HIDDEN_BALANCE}</>
                      )}
                    </td>
                    <td className="px-4 py-3" data-field="category">
                      {(
                        <span className="inline-flex items-center gap-1.5">
                          <span className={`h-2 w-2 rounded-full ${SOURCE_COLORS[tx.category || "Other"] || "bg-text-tertiary"}`} />
                          <span className="text-text-primary text-xs">{tx.category || "Paycheck"}</span>
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3" data-field="account">
                      {(
                        <span className="block max-w-[130px] truncate text-xs text-text-primary" title={accounts.find((a) => a.id === tx.account_id)?.name || "-"}>
                          {accounts.find((a) => a.id === tx.account_id)?.name || "-"}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-text-secondary max-w-[180px]" data-field="merchant">
                      {(
                        <span className="flex max-w-[210px] items-start gap-2">
                          <CompanyMark name={tx.merchant} size={26} initial />
                          <span className="flex min-w-0 flex-col items-start gap-1" title={tx.merchant || tx.notes || undefined}>
                            <span className="max-w-full truncate text-text-primary">{tx.merchant || tx.notes || "-"}</span>
                            {tx.is_recurring && (
                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-bg-elevated px-1.5 py-0.5 text-xs font-semibold text-text-secondary" title={tx.recurrence || "recurring"}>
                                <Repeat className="h-2.5 w-2.5" /> {tx.recurrence}
                              </span>
                            )}
                            {tx.refund_of_transaction_id && <span className="block text-xs text-accent-blue">Refund for {transactionsById.get(tx.refund_of_transaction_id)?.merchant || "linked expense"}</span>}
                            {tx.exclude_from_monthly && !tx.refund_of_transaction_id && (
                              <span className="inline-flex shrink-0 rounded bg-caution/20 px-1.5 py-0.5 text-xs font-semibold text-caution" title="Excluded from reports, summaries, and forecasts">
                                Excluded
                              </span>
                            )}
                          </span>
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3" data-field="note">
                      {tx.category !== "Paycheck" ? null : isTriplePaycheck ? (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-caution/30 bg-caution/12 px-2 py-0.5 text-xs font-medium text-caution">
                          <Star className="h-3 w-3" /> {monthCounts[monthKey]} paychecks
                        </span>
                      ) : (
                        <span className="text-text-secondary text-xs">
                          {monthCounts[monthKey]} paycheck{(monthCounts[monthKey] || 0) !== 1 ? "s" : ""}
                        </span>
                      )}
                    </td>
                    {showBalance && (
                      <td className="px-4 py-3 text-right font-semibold text-text-primary" data-field="balance">
                        {showBalances && runningBalances[tx.id] != null
                          ? formatMoney(runningBalances[tx.id], tx.currency)
                          : showBalances ? "—" : HIDDEN_BALANCE}
                      </td>
                    )}
                    <td className="px-4 py-3 text-right" data-field="actions">
                      {(
                        <div className="flex items-center justify-end gap-1">
                          <button aria-label="Edit income" onClick={() => startEdit(tx)}
                            className="rounded-lg p-1 text-text-secondary hover:bg-accent-blue/10 hover:text-accent-blue">
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button onClick={() => handleDelete(tx.id)}
                            className="rounded-lg p-1 text-text-secondary hover:bg-negative/10 hover:text-negative" aria-label="Delete" title="Delete">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          )}</PagedList>
        </div>
      )}

      {/* Add Income Modal */}
      <TransactionEditDialog open={!!editingId} title="Edit income" saving={saving} onClose={() => setEditingId(null)} onSave={async () => {if (editingId) await handleSaveEdit(editingId);}}
        deleteLabel="Delete income" onDelete={async () => {if (editingId) await handleDelete(editingId);}}>
        <div className="grid gap-5 sm:grid-cols-2"><DateField value={editDate} onChange={setEditDate} /><AmountField value={editAmount} onChange={setEditAmount} currency={(accounts.find(account => account.id === editAccountId)?.currency || baseCurrency) as CurrencyCode} /><EditField label="Category"><select aria-label="Category" value={editSource} onChange={event => setEditSource(event.target.value as IncomeSource)}>{INCOME_SOURCES.map(value => <option key={value} value={value}>{value}</option>)}</select></EditField><EditField label="Deposit to"><select aria-label="Account" required value={editAccountId} onChange={event => setEditAccountId(event.target.value)}><option value="">Select an account</option>{accounts.map(account => <option key={account.id} value={account.id}>{account.name} ({account.currency})</option>)}</select></EditField></div>
        {editSource === "Refund" && <RefundExpensePicker transactions={transactions} value={editRefundId} onChange={setEditRefundId} currency={accounts.find(a=>a.id===editAccountId)?.currency || baseCurrency} amount={Number(editAmount)} restoredAmount={transactions.find(t=>t.id===editingId)?.refund_of_transaction_id === editRefundId ? transactions.find(t=>t.id===editingId)?.amount : 0} />}
        <EditField label="Merchant"><MerchantInput value={editMerchant} onChange={setEditMerchant} records={transactions} /></EditField>
        <EditField label="Notes"><textarea aria-label="Notes" rows={2} placeholder="Add a note…" value={editNotes} onChange={event => setEditNotes(event.target.value)} /></EditField>
        {editSource !== "Refund" && (
          <OptionGroup title="Options">
            <RecurringOption checked={editIsRecurring} onChange={setEditIsRecurring} frequency={editRecurrence} onFrequencyChange={setEditRecurrence} />
            <MonthlyExclusion checked={editExcludeFromMonthly} onChange={setEditExcludeFromMonthly} />
          </OptionGroup>
        )}
      </TransactionEditDialog>
            <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add income">
        <form onSubmit={handleSubmit} className="space-y-4">
          <AmountField id="income-field-2" value={amount} onChange={setAmount} autoFocus currency={(accounts.find((a) => a.id === accountId)?.currency ?? baseCurrency) as CurrencyCode} />
          <DateField id="income-field-1" value={date} onChange={setDate} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="money-label" htmlFor="income-field-3">
                Source
              </label>
              <select
                value={source}
                onChange={(e) => {
                  const nextSource = e.target.value as IncomeSource;
                  setSource(nextSource);
                  if (nextSource === "Refund") { setSplitEnabled(false); setIsRecurring(false); }
                  if (nextSource === "Paycheck") {
                    setRecurrence(defaultPaycheckRecurrence);
                  }
                }}
                className="money-input" id="income-field-3"
              >
                {INCOME_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="money-label">
                Deposit into
              </label>
              {accounts.length === 0 ? (
                <p className="rounded-xl border border-caution/20 bg-caution/5 px-4 py-2.5 text-xs text-caution">
                  Create an account first in the Accounts page.
                </p>
              ) : (
                <select
                  value={accountId}
                  onChange={(e) => {
                    const nextAccountId = e.target.value;
                    setAccountId(nextAccountId);
                    setFormError("");
                    if (!nextAccountId) {
                      setSplitEnabled(false);
                      setSplits({});
                      return;
                    }
                    if (source !== "Refund" && selectedPlanId) {
                      applyAllocationPlan(selectedPlanId, nextAccountId);
                      return;
                    }
                    setSplits((prev) => {
                      const next = { ...prev };
                      delete next[nextAccountId];
                      return next;
                    });
                  }}
                  className="money-input"
                >
                  <option value="">Select account…</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.type}, {a.currency})
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
          <div>
            <label className="money-label">
              Merchant / description
            </label>
            <MerchantInput value={merchant} onChange={setMerchant} records={transactions} />
          </div>

          {source === "Refund" && <RefundExpensePicker transactions={transactions} value={refundId} onChange={setRefundId} currency={depositCurrency} amount={Number(amount)} />}
          <label className="block"><span className="money-label">Notes</span><textarea aria-label="Notes" rows={2} value={incomeNotes} onChange={event => setIncomeNotes(event.target.value)} placeholder="Optional" className="money-input resize-y" /></label>
          {source !== "Refund" && (
            <OptionGroup title="Options">
              <RecurringOption checked={isRecurring} onChange={setIsRecurring} frequency={recurrence} onFrequencyChange={setRecurrence} />
              <MonthlyExclusion checked={excludeFromMonthly} onChange={setExcludeFromMonthly} />
              {accounts.length > 1 && accountId && (
                <OptionRow
                  icon={<Split className="h-4 w-4" />}
                  title="Split across accounts"
                  description={splitEnabled
                    ? `${formatMoney(Math.max(remaining, 0), depositCurrency)} stays in ${accounts.find((acc) => acc.id === accountId)?.name ?? "this account"}`
                    : "Move part of this deposit to other accounts, like savings"}
                  checked={splitEnabled}
                  onChange={setSplitEnabled}
                >
                  <div className="space-y-3">
                    {plans.length > 0 && (
                      <div>
                        <span className="money-label">Allocation plan{activePlan ? ` (active: ${activePlan.name})` : ""}</span>
              <div className="flex gap-2">
                <select
                  value={selectedPlanId}
                  onChange={(e) => setSelectedPlanId(e.target.value)}
                  className="money-input flex-1 py-2"
                >
                  {plans.map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.name}
                      {plan.is_active ? " (active)" : ""}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    if (!selectedPlanId || !accountId) return;
                    applyAllocationPlan(selectedPlanId, accountId);
                  }}
                  className="money-chip"
                >
                  Apply plan
                </button>
              </div>
                      </div>
                    )}
                  {splitTargets.map((acct) => (
                    <div key={acct.id} className="flex items-center gap-2">
                      <ArrowRight className="h-3 w-3 shrink-0 text-text-secondary" />
                      <span className="min-w-0 flex-1 truncate text-xs text-text-primary">
                        {acct.name}
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={splits[acct.id] || ""}
                        onChange={(e) =>
                          setSplits((prev) => ({
                            ...prev,
                            [acct.id]: e.target.value,
                          }))
                        }
                        placeholder="0"
                        aria-label={`Amount to ${acct.name}`}
                        className="money-input w-28 shrink-0 py-1.5 text-right tabular-nums"
                      />
                    </div>
                  ))}
                  <div className="flex items-center justify-between border-t border-border-subtle pt-2 text-xs">
                    <span className="text-text-secondary">
                      Remaining in {accounts.find((a) => a.id === accountId)?.name}:
                    </span>
                    <span
                      className={`font-semibold ${
                        remaining < -0.01
                          ? "text-negative"
                          : "text-positive"
                      }`}
                    >
                      {formatMoney(Math.max(remaining, 0), depositCurrency)}
                    </span>
                  </div>
                  </div>
                </OptionRow>
              )}
            </OptionGroup>
          )}

          {formError && (
            <p className="rounded-lg bg-negative/10 px-3 py-2 text-xs text-negative">
              {formError}
            </p>
          )}

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="money-secondary-action flex-1 min-h-11 rounded-[10px] px-4 text-sm font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || accounts.length === 0}
              className="money-primary-action flex flex-1 min-h-11 items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-medium disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Add income
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
