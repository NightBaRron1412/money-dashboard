"use client";

import { RatesNotice } from "../components/rates-notice";
import { PhoneRow, RowTag, metaLine, shortDate } from "../components/phone-row";
import { confirmAction } from "../components/confirm-dialog";
import { CompanyMark } from "../components/company-mark";

import { PagedList } from "../components/paged-list";
import { TransactionEditDialog, EditField } from "../components/transaction-edit-dialog";
import { useAddIntent } from "../hooks/use-add-intent";
import { useSharedMonth } from "../hooks/use-shared-month";
import { toast } from "sonner";
import { MonthlyExclusion } from "../components/monthly-exclusion";

import { useEffect, useMemo, useState, useCallback } from "react";
import { displayNote, monthlyAmount } from "@/lib/money/transaction-filters";
import { ExpenseShare } from "../components/expense-share";
import { GoalOption, OptionGroup, RecurringOption } from "../components/option-rows";
import { AmountField, DateField, FormFooter } from "../components/form-fields";
import { MerchantInput } from "../components/merchant-input";
import { useMoneyData, useWorkspaceScroll, useWorkspaceState } from "../hooks/use-money-data";
import { useMoneyFx } from "../hooks/use-money-fx";
import {
  PageHeader,
  Modal,
  formatMoney,
  HIDDEN_BALANCE,
  EmptyState,
  StatCard,
  todayEST,
  getCategoryColorTw,
  PageSkeleton,
} from "../components/money-ui";
import {
  Plus,
  ArrowDownUp,
  Loader2,
  Trash2,
  Pencil,
  Filter,
  ShoppingCart,
  Repeat,
  ArrowUp,
  ArrowDown,
  Copy,
  Check,
  X,
} from "lucide-react";
import { createTransaction, deleteTransaction, updateTransaction, createLinkedCreditCardCharge } from "@/lib/money/queries";
import type { CurrencyCode, RecurrenceFrequency } from "@/lib/money/database.types";
import { convertCurrency } from "@/lib/money/fx";
import { format } from "date-fns";
import { useBalanceVisibility } from "../balance-visibility-provider";

const DEFAULT_CATEGORIES = [
  "Bills",
  "Food",
  "Fun",
  "Health",
  "Personal Care",
  "Rent",
  "Transport",
  "Other",
];

const normalizeCategories = (raw: string[]) => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    const value = entry.trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
};

const createdAtMs = (value: string) => {
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
};

function ExpensePreview() {
  const { recentExpenses } = useMoneyData({ scope: "preview" });
  const { showBalances } = useBalanceVisibility();
  if (!recentExpenses.length) return <PageSkeleton />;
  return (
    <>
      <PageHeader title="Expenses" />
      <p className="mb-3 text-subhead text-text-secondary" role="status">Recent expenses · Loading totals and filters…</p>
      <ul className="money-surface divide-y divide-border-subtle">
        {recentExpenses.map(tx => (
          <li key={tx.id} className="flex min-h-[60px] items-center justify-between gap-4 px-4 py-3">
            <div><p className="font-medium">{tx.merchant || tx.category || "Expense"}</p><p className="text-footnote text-text-secondary">{tx.date}</p></div>
            <strong className="tabular-nums">{showBalances ? formatMoney(tx.amount, tx.currency) : HIDDEN_BALANCE}</strong>
          </li>
        ))}
      </ul>
    </>
  );
}

export function ExpensesContent() {
  const { accounts, creditCards, creditCardCharges, expenseHistory: transactions, settings, goals, loading, error, refresh } = useMoneyData({ scope: "expenses" });
  const chargesById = useMemo(() => new Map(creditCardCharges.map(c => [c.id, c])), [creditCardCharges]);
  const merchantHistory = useMemo(() => {
    const linkedChargeIds = new Set(transactions.map(t => t.linked_charge_id).filter(Boolean));
    const transactionIds = new Set(transactions.map(t => t.id));
    return [...transactions.filter(t => t.type === "expense"), ...creditCardCharges.filter(charge => !linkedChargeIds.has(charge.id) && !transactionIds.has(charge.linked_transaction_id || ""))];
  }, [transactions, creditCardCharges]);
  const { fx, ready: fxReady } = useMoneyFx();
  const { showBalances } = useBalanceVisibility();
  const baseCurrency: CurrencyCode = settings?.base_currency ?? "CAD";
  const m = (v: number) => showBalances ? formatMoney(v, baseCurrency) : HIDDEN_BALANCE;
  const [sharePercent, setSharePercent] = useState(100);
  const [sharedWith, setSharedWith] = useState("");
  const [editSharePercent, setEditSharePercent] = useState(100);
  const [editSharedWith, setEditSharedWith] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  useAddIntent("expense", () => setShowAdd(true), !loading);
  // Pre-fill the account/card and category you used last; keep anything already chosen.
  useEffect(() => {
    if (!showAdd) return;
    try {
      const last = JSON.parse(localStorage.getItem("money-last-expense") ?? "{}") as { accountId?: string; category?: string };
      if (last.accountId) setAccountId((cur) => cur || last.accountId!);
      if (last.category) setCategory((cur) => (cur === "Food" ? last.category! : cur));
    } catch { /* nothing remembered */ }
  }, [showAdd]);
  const [saving, setSaving] = useState(false);
  const [filterCategory, setFilterCategory] = useWorkspaceState("expenses.filterCategory", "");
  const [filterMonth, setFilterMonth] = useSharedMonth();
  const [search, setSearch] = useWorkspaceState("expenses.search", "");
  const [filterBankId, setFilterBankId] = useWorkspaceState("expenses.filterBankId", "");

  // A category drill-down must not inherit unrelated search or account filters.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.has("category")) return;
    setFilterCategory(params.get("category") || "");
    setSearch("");
    setFilterBankId("");
  }, [setFilterCategory, setSearch, setFilterBankId]);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editCategory, setEditCategory] = useState("Food");
  const [editMerchant, setEditMerchant] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editIsRecurring, setEditIsRecurring] = useState(false);
  const [editRecurrence, setEditRecurrence] = useState<RecurrenceFrequency>("monthly");
  const [editAccountId, setEditAccountId] = useState("");

  // Form
  const [date, setDate] = useState(todayEST());
  const [amount, setAmount] = useState("");
  const [expenseCurrency, setExpenseCurrency] = useState<CurrencyCode | "">("");
  const [category, setCategory] = useState("Food");
  const [merchant, setMerchant] = useState("");
  const [expenseNotes, setExpenseNotes] = useState("");
  const [autoCategorizePending, setAutoCategorizePending] = useState(false);
  const [accountId, setAccountId] = useState("");
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrence, setRecurrence] = useState<RecurrenceFrequency>("monthly");
  const [excludeFromMonthly, setExcludeFromMonthly] = useState(false);
  const [editExcludeFromMonthly, setEditExcludeFromMonthly] = useState(false);
  const [goalId, setGoalId] = useState<string>("");
  const [editGoalId, setEditGoalId] = useState<string>("");
  const [formError, setFormError] = useState("");

  const autoCategorize = useCallback(async (merchantName: string, notesText?: string) => {
    if (!merchantName.trim() && !(notesText?.trim())) return;
    if ((merchantName + (notesText || "")).trim().length < 2) return;
    setAutoCategorizePending(true);
    try {
      const cats = settings?.expense_categories ?? [];
      const res = await fetch("/api/ai/categorize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ merchant: merchantName.trim(), notes: notesText?.trim() || undefined, categories: cats }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.category) setCategory(data.category);
    } catch { /* silent */ } finally {
      setAutoCategorizePending(false);
    }
  }, [settings?.expense_categories]);

  /* Sorting */
  const [sortKey, setSortKey] = useState<"date" | "amount" | "category" | "merchant" | "account">("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const toggleSort = (key: typeof sortKey) => {
    if (sortKey === key) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDir(key === "date" ? "desc" : "asc"); }
  };
  const SortIcon = ({ col }: { col: typeof sortKey }) =>
    sortKey === col ? (sortDir === "asc" ? <ArrowUp className="ml-1 inline h-3 w-3" /> : <ArrowDown className="ml-1 inline h-3 w-3" />) : null;

  // One account/card filter feeds both the list and the month options, so they always agree.
  const accountExpenses = useMemo(() => {
    const txs = transactions.filter((t) => t.type === "expense");
    if (!filterBankId) return txs;
    if (filterBankId.startsWith("cc:")) {
      const cardId = filterBankId.slice(3);
      const chargeIds = new Set(creditCardCharges.filter((c) => c.card_id === cardId).map((c) => c.id));
      return txs.filter((t) => t.linked_charge_id && chargeIds.has(t.linked_charge_id));
    }
    return txs.filter((t) => t.account_id === filterBankId);
  }, [transactions, creditCardCharges, filterBankId]);

  const expenseTransactions = useMemo(() => {
    let txs = accountExpenses;
    if (filterCategory) txs = txs.filter((t) => (t.category || "Other") === filterCategory);
    if (filterMonth) txs = txs.filter((t) => t.date.startsWith(filterMonth));
    const query = search.trim().toLowerCase();
    if (query) txs = txs.filter(t => [t.merchant, t.category, t.notes, t.date].some(value => value?.toLowerCase().includes(query)));
    return txs;
  }, [accountExpenses, filterCategory, filterMonth, search]);

  const categories = useMemo(() => {
    const loaded = normalizeCategories(settings?.expense_categories ?? []);
    const list = loaded.length > 0 ? loaded : DEFAULT_CATEGORIES;
    return [...list].sort((a, b) => {
      if (a === "Other") return 1;
      if (b === "Other") return -1;
      return a.localeCompare(b);
    });
  }, [settings?.expense_categories]);

  useEffect(() => {
    if (!categories.includes(category)) {
      setCategory(categories[0] || "Other");
    }
    if (!categories.includes(editCategory)) {
      setEditCategory(categories[0] || "Other");
    }
  }, [categories, category, editCategory]);

  const [filtersOpen, setFiltersOpen] = useState(false);
  useWorkspaceScroll("expenses.scroll", !loading && fxReady && !error);
  const sortedExpenses = useMemo(() => {
    const sorted = [...expenseTransactions];
    sorted.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "date": cmp = a.date.localeCompare(b.date); break;
        case "amount": cmp = a.amount - b.amount; break;
        case "category": cmp = (a.category || "").localeCompare(b.category || ""); break;
        case "merchant": cmp = (a.merchant || "").localeCompare(b.merchant || ""); break;
        case "account": cmp = (a.account_id || "").localeCompare(b.account_id || ""); break;
      }
      if (cmp === 0) {
        cmp = a.date.localeCompare(b.date);
        if (cmp === 0) cmp = createdAtMs(a.created_at) - createdAtMs(b.created_at);
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return sorted;
  }, [expenseTransactions, sortKey, sortDir]);

  // Running balance per transaction (when filtered by a bank account, not CC)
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
    if (filterBankId && !filterBankId.startsWith("cc:")) {
      fetchRunningBalance(filterBankId);
    } else {
      setRunningBalances({});
    }
  }, [filterBankId, fetchRunningBalance, transactions]);

  const showBalance = filterBankId && !filterBankId.startsWith("cc:") && Object.keys(runningBalances).length > 0;

  const totalExpensesBase = expenseTransactions.reduce(
    (s, t) => s + convertCurrency(t.amount, t.currency, baseCurrency, fx),
    0
  );

  // Category breakdown
  const categoryBreakdown = useMemo(() => {
    const map: Record<string, number> = {};
    for (const tx of expenseTransactions) {
      const cat = tx.category || "Other";
      map[cat] = (map[cat] || 0) + convertCurrency(monthlyAmount(tx), tx.currency, baseCurrency, fx);
    }
    return Object.entries(map)
      .sort(([, a], [, b]) => b - a)
      .map(([name, amount]) => ({ name, amount }));
  }, [expenseTransactions, baseCurrency, fx]);

  // Available months
  const months = useMemo(() => {
    const set = new Set(accountExpenses.map((tx) => tx.date.slice(0, 7)));
    if (filterMonth) set.add(filterMonth); // a month carried over from another view stays selectable
    return Array.from(set).sort().reverse();
  }, [accountExpenses, filterMonth]);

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
        setFormError("Select an account or credit card");
        setSaving(false);
        return;
      }

      const isCC = accountId.startsWith("cc:");
      if (isCC) {
        const cardId = accountId.slice(3);
        const card = creditCards.find((c) => c.id === cardId);
        const txCurrency: CurrencyCode = expenseCurrency || card?.currency || baseCurrency;
        const cardCurrency = card?.currency || baseCurrency;
        const chargeAmt = txCurrency !== cardCurrency ? convertCurrency(amt, txCurrency, cardCurrency, fx) : amt;
        await createLinkedCreditCardCharge(
          {
            card_id: cardId,
            date,
            amount: chargeAmt,
            merchant: merchant || null,
            category,
            notes: txCurrency !== cardCurrency ? `${expenseNotes ? expenseNotes + " — " : ""}${amt} ${txCurrency} converted` : (expenseNotes || null),
          },
          { currency: cardCurrency, cardName: card?.name ?? "Credit Card", goal_id: goalId || null, exclude_from_monthly: excludeFromMonthly, personal_share_percent: sharePercent, shared_with: sharedWith.trim() || null, is_recurring: isRecurring, recurrence: isRecurring ? recurrence : null }
        );
      } else {
        const acct = accounts.find((a) => a.id === accountId);
        const txCurrency: CurrencyCode = expenseCurrency || acct?.currency || baseCurrency;
        await createTransaction({
          type: "expense",
          date,
          amount: amt,
          currency: txCurrency,
          category,
          account_id: accountId,
          from_account_id: null,
          to_account_id: null,
          merchant: merchant || null,
          notes: expenseNotes || null,
          is_recurring: isRecurring,
          recurrence: isRecurring ? recurrence : null,
          exclude_from_monthly: excludeFromMonthly, personal_share_percent: sharePercent, shared_with: sharedWith.trim() || null,
          goal_id: goalId || null,
        });
      }
      try { localStorage.setItem("money-last-expense", JSON.stringify({ accountId, category })); } catch { /* not remembered */ }
      void refresh(["transactions", "expenseHistory", "recentExpenses", "creditCardCharges"]);
      setShowAdd(false);
      toast.success("Expense added");
      setSharePercent(100);
      setSharedWith("");
      setAmount("");
      setMerchant("");
      setExpenseNotes("");
      setExpenseCurrency("");
      setIsRecurring(false);
      setExcludeFromMonthly(false);
      setGoalId("");
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    await confirmAction({
      title: "Delete this expense?",
      description: "It is removed from your totals and the account it was paid from.",
      run: async () => {
        await deleteTransaction(id);
        await refresh(["transactions", "expenseHistory", "recentExpenses", "creditCardCharges"]);
        setEditingId(null);
      },
    });
  };

  const handleDuplicate = async (tx: { date: string; amount: number; currency: CurrencyCode; category: string | null; account_id: string | null; merchant: string | null; is_recurring: boolean; recurrence: RecurrenceFrequency | null; linked_charge_id: string | null; exclude_from_monthly: boolean; personal_share_percent?: number; shared_with?: string | null; goal_id: string | null }) => {
    setSaving(true);
    try {
      if (tx.linked_charge_id) {
        // Find the original charge to get card info
        const charge = chargesById.get(tx.linked_charge_id);
        const card = charge ? creditCards.find((c) => c.id === charge.card_id) : null;
        if (charge && card) {
          await createLinkedCreditCardCharge(
            {
              card_id: charge.card_id,
              date: todayEST(),
              amount: tx.amount,
              merchant: tx.merchant ?? null,
              category: tx.category ?? null,
              notes: null,
            },
            {
              currency: card.currency,
              cardName: card.name,
              goal_id: tx.goal_id, exclude_from_monthly: tx.exclude_from_monthly, personal_share_percent: tx.personal_share_percent ?? 100, shared_with: tx.shared_with ?? null,
              is_recurring: tx.is_recurring,
              recurrence: tx.recurrence,
            }
          );
        }
      } else {
        await createTransaction({
          type: "expense",
          date: todayEST(),
          amount: tx.amount,
          currency: tx.currency,
          category: tx.category,
          account_id: tx.account_id,
          from_account_id: null,
          to_account_id: null,
          merchant: tx.merchant,
          notes: null,
          is_recurring: tx.is_recurring,
          recurrence: tx.recurrence,
          exclude_from_monthly: tx.exclude_from_monthly, personal_share_percent: tx.personal_share_percent ?? 100, shared_with: tx.shared_with ?? null,
          goal_id: tx.goal_id,
        });
      }
      await refresh(["transactions", "expenseHistory", "recentExpenses", "creditCardCharges"]);
    } finally {
      setSaving(false);
    }
  };

  const editingTx = editingId ? transactions.find((tx) => tx.id === editingId) : undefined;

  const startEdit = (tx: { notes: string | null; id: string; date: string; amount: number; category: string | null; merchant: string | null; is_recurring: boolean; recurrence: RecurrenceFrequency | null; account_id: string | null; exclude_from_monthly: boolean; personal_share_percent?: number; shared_with?: string | null; goal_id: string | null; linked_charge_id: string | null }) => {
    setEditingId(tx.id);
    setEditDate(tx.date);
    setEditAmount(tx.amount.toString());
    setEditCategory(tx.category || categories[0] || "Other");
    setEditMerchant(tx.merchant || "");
    setEditNotes(tx.notes || "");
    setEditIsRecurring(tx.is_recurring);
    setEditRecurrence(tx.recurrence || "monthly");
    setEditExcludeFromMonthly(tx.exclude_from_monthly);
    setEditSharePercent(tx.personal_share_percent ?? 100);
    setEditSharedWith(tx.shared_with ?? "");
    setEditGoalId(tx.goal_id || "");
    // Pre-select the source: real account or `cc:<cardId>` if it's a linked CC charge
    if (tx.linked_charge_id) {
      const charge = chargesById.get(tx.linked_charge_id);
      setEditAccountId(charge ? `cc:${charge.card_id}` : "");
    } else {
      setEditAccountId(tx.account_id || "");
    }
  };

  const handleSaveEdit = async (id: string) => {
    setSaving(true);
    try {
      const amt = parseFloat(editAmount);
      if (isNaN(amt) || amt <= 0) throw new Error("Enter an amount greater than zero.");
      const tx = transactions.find((t) => t.id === id);
      if (!tx) return;

      // Detect whether the chosen source matches the current source
      const isCCNow = editAccountId.startsWith("cc:");
      const newCardId = isCCNow ? editAccountId.slice(3) : null;
      const currentCharge = tx.linked_charge_id
        ? chargesById.get(tx.linked_charge_id)
        : null;
      const currentCardId = currentCharge?.card_id ?? null;
      const sameSource = isCCNow
        ? currentCardId === newCardId
        : !tx.linked_charge_id && (tx.account_id ?? "") === (editAccountId || "");

      // Account changed enough to require deleting + recreating (e.g., regular ↔ CC, or CC → different CC)
      if (!sameSource) {
        await deleteTransaction(id);
        if (isCCNow && newCardId) {
          const card = creditCards.find((c) => c.id === newCardId);
          const cardCurrency: CurrencyCode = card?.currency || baseCurrency;
          await createLinkedCreditCardCharge(
            {
              card_id: newCardId,
              date: editDate,
              amount: amt,
              merchant: editMerchant || null,
              category: editCategory,
              notes: editNotes.trim() || null,
            },
            {
              currency: cardCurrency,
              cardName: card?.name ?? "Credit Card",
              goal_id: editGoalId || null, exclude_from_monthly: editExcludeFromMonthly, personal_share_percent: editSharePercent, shared_with: editSharedWith.trim() || null,
              is_recurring: editIsRecurring,
              recurrence: editIsRecurring ? editRecurrence : null,
            }
          );
        } else {
          const acct = accounts.find((a) => a.id === editAccountId);
          const txCurrency: CurrencyCode = acct?.currency || baseCurrency;
          await createTransaction({
            type: "expense",
            date: editDate,
            amount: amt,
            currency: txCurrency,
            category: editCategory,
            account_id: editAccountId || null,
            from_account_id: null,
            to_account_id: null,
            merchant: editMerchant || null,
            notes: editNotes.trim() || null,
            is_recurring: editIsRecurring,
            recurrence: editIsRecurring ? editRecurrence : null,
            exclude_from_monthly: editExcludeFromMonthly, personal_share_percent: editSharePercent, shared_with: editSharedWith.trim() || null,
            goal_id: editGoalId || null,
          });
        }
      } else {
        // Source unchanged: regular field-only update (also syncs to linked CC charge inside updateTransaction)
        const updates: Record<string, unknown> = {
          date: editDate,
          amount: amt,
          category: editCategory,
          merchant: editMerchant || null,
          notes: editNotes.trim() || null,
          is_recurring: editIsRecurring,
          recurrence: editIsRecurring ? editRecurrence : null,
          exclude_from_monthly: editExcludeFromMonthly, personal_share_percent: editSharePercent, shared_with: editSharedWith.trim() || null,
          goal_id: editGoalId || null,
        };
        if (!tx.linked_charge_id) {
          updates.account_id = editAccountId || null;
        }
        await updateTransaction(id, updates);
      }

      await refresh(["transactions", "expenseHistory", "recentExpenses", "creditCardCharges"]);
      setEditingId(null);
    } finally {
      setSaving(false);
    }
  };

  if (error) return <EmptyState title="Expenses could not refresh" description={error} action={<button className="money-primary-action rounded-full px-5 py-2" onClick={() => void refresh()}>Try again</button>} />;
  if (loading || !fxReady) return <ExpensePreview />;

  return (
    <>
      <div data-tour="expenses-header">
      <PageHeader
        title="Expenses"
        action={
          <button
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-accent-purple px-4 py-2 text-sm font-medium text-white shadow-glow transition"
          >
            <Plus className="h-4 w-4" /> Add expense
          </button>
        }
      />
      <RatesNotice fx={fx} base={baseCurrency} currencies={transactions.map((x) => x.currency)} />
      </div>

      <div className="money-expense-summary mb-5 grid gap-3 sm:grid-cols-2">
        <StatCard title="Total paid" value={m(totalExpensesBase)} subtitle={`${expenseTransactions.length} transactions`} />
        <div className="money-surface money-stat p-5 sm:p-6"><p className="money-stat-label">Your spending</p><strong data-testid="personal-spending" className="money-stat-value block">{m(expenseTransactions.reduce((sum, tx) => sum + convertCurrency(monthlyAmount(tx), tx.currency, baseCurrency, fx), 0))}</strong><p className="mt-1.5 text-xs leading-snug text-text-secondary">After refunds, shared and excluded amounts</p></div>
      </div>
      {(filterMonth || filterCategory) && (
        <div className="active-expense-filters" aria-label="Active filters" role="group">
          {filterMonth && <button type="button" onClick={() => setFilterMonth("")} aria-label="Clear month filter">
            {format(new Date(filterMonth + "-01T00:00:00"), "MMM yyyy")} <X size={14} aria-hidden />
          </button>}
          {filterCategory && <button type="button" onClick={() => setFilterCategory("")} aria-label="Clear category filter">
            {filterCategory} <X size={14} aria-hidden />
          </button>}
        </div>
      )}
      {/* Filters */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Search expenses" placeholder="Search expenses…" value={search} onChange={event => setSearch(event.target.value)} className="money-filter-search min-w-0 flex-1" />
        <button type="button" aria-label="Filters" aria-controls="expense-filters" aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen(open => !open)}
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-bg-secondary px-3 font-medium text-text-primary shadow-e1 sm:hidden">
          <Filter className="h-4 w-4" /> Filters
          {[filterMonth, filterCategory, filterBankId].filter(Boolean).length || ""}
        </button>
        <div id="expense-filters" className={filtersOpen ? "flex w-full flex-wrap gap-2 sm:contents" : "hidden sm:contents"}>
        <select aria-label="Sort transactions" className="rounded-xl border border-border-subtle bg-bg-elevated px-3 py-2 text-xs sm:hidden" value={`${sortKey}:${sortDir}`} onChange={event=>{const [key,dir]=event.target.value.split(":");setSortKey(key as typeof sortKey);setSortDir(dir as "asc"|"desc");}}><option value="date:desc">Newest first</option><option value="date:asc">Oldest first</option><option value="amount:desc">Largest first</option><option value="amount:asc">Smallest first</option></select>

        <select
          aria-label="Filter by account or card"
          value={filterBankId}
          onChange={(e) => setFilterBankId(e.target.value)}
          className="rounded-xl border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary outline-none focus:border-accent-purple"
        >
          <option value="">All accounts</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
          {creditCards.length > 0 && (
            <optgroup label="Credit cards">
              {creditCards.map((cc) => (
                <option key={cc.id} value={`cc:${cc.id}`}>
                  {cc.name} (card)
                </option>
              ))}
            </optgroup>
          )}
        </select>
        <select
          aria-label="Filter by category"
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
          className="rounded-xl border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary outline-none focus:border-accent-purple"
        >
          <option value="">All categories</option>
          {filterCategory && !categories.includes(filterCategory) && <option value={filterCategory}>{filterCategory}</option>}
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by month"
          value={filterMonth}
          onChange={(e) => setFilterMonth(e.target.value)}
          className="rounded-xl border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary outline-none focus:border-accent-purple"
        >
          <option value="">All months</option>
          {months.map((m) => (
            <option key={m} value={m}>
              {format(new Date(m + "-01T00:00:00"), "MMMM yyyy")}
            </option>
          ))}
        </select>
        {(filterCategory || filterMonth || filterBankId || search) && (
          <button
            onClick={() => {
              setSearch("");
              setFilterBankId("");
              setFilterCategory("");
              setFilterMonth("");
            }}
            className="text-xs text-accent-blue hover:underline"
          >
            Clear filters
          </button>
        )}
        </div>
      </div>

      {/* Table */}
      {expenseTransactions.length === 0 ? (
        <EmptyState
          icon={<ArrowDownUp className="h-6 w-6" />}
          title="No expenses found"
          description={
            filterCategory || filterMonth || filterBankId || search
              ? "Try adjusting your filters."
              : "Add your first expense to start tracking spending."
          }
          action={
            !filterCategory && !filterMonth && !filterBankId && !search ? (
              <button
                onClick={() => setShowAdd(true)}
                className="rounded-xl bg-accent-purple px-4 py-2 text-sm font-medium text-white shadow-glow transition"
              >
                Add expense
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border-subtle">
          <PagedList remember={JSON.stringify(["transactions", filterBankId, filterMonth, filterCategory, search, sortKey, sortDir])} count={sortedExpenses.length} label="transactions">{limit => (
          <table className="money-ledger-list expense-history transaction-history w-full min-w-[600px] text-sm [&_th]:whitespace-nowrap [&_td]:whitespace-nowrap">
            <thead>
              <tr className="border-b border-border-subtle bg-bg-secondary">
                <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleSort("date")}>
                  Date<SortIcon col="date" />
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleSort("amount")}>
                  Amount<SortIcon col="amount" />
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleSort("category")}>
                  Category<SortIcon col="category" />
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary max-w-[180px]" onClick={() => toggleSort("merchant")}>
                  Merchant<SortIcon col="merchant" />
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary cursor-pointer select-none hover:text-text-primary" onClick={() => toggleSort("account")}>
                  Account<SortIcon col="account" />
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
              {sortedExpenses.slice(0, limit).map((tx) => {
                const acct = accounts.find((a) => a.id === tx.account_id);
                // Resolve credit card name for CC-linked transactions
                const linkedCharge = tx.linked_charge_id
                  ? chargesById.get(tx.linked_charge_id)
                  : null;
                const linkedCard = linkedCharge
                  ? creditCards.find((c) => c.id === linkedCharge.card_id)
                  : null;
                const note = displayNote(tx.notes, !acct ? linkedCard?.name : null);
                const goal = tx.goal_id ? goals.find((g) => g.id === tx.goal_id) : null;
                const paymentCurrency = acct?.currency ?? linkedCard?.currency;
                const accountDisplay = acct?.name || (linkedCard ? `${linkedCard.name} (card)` : null) || "—";

                return (
                  <tr
                    key={tx.id}
                    className="border-b border-border-subtle last:border-0 hover:bg-bg-elevated/50"
                  >
                    <PhoneRow
                      action="Edit expense"
                      onOpen={() => startEdit(tx)}
                      mark={<CompanyMark name={tx.merchant} size={36} initial />}
                      title={tx.merchant || tx.category || "Expense"}
                      meta={metaLine(shortDate(tx.date), tx.category || "Other", accountDisplay !== "—" && accountDisplay, note)}
                      recurring={tx.is_recurring && (tx.recurrence || "regularly")}
                      amount={showBalances ? formatMoney(tx.amount, tx.currency) : HIDDEN_BALANCE}
                      detail={showBalances && (showBalance
                        ? runningBalances[tx.id] != null && `Balance ${formatMoney(runningBalances[tx.id], tx.currency)}`
                        : paymentCurrency && paymentCurrency !== tx.currency && formatMoney(convertCurrency(tx.amount, tx.currency, paymentCurrency, fx), paymentCurrency))}
                      tags={((tx.refunded_amount ?? 0) > 0 || (tx.personal_share_percent ?? 100) < 100 || tx.exclude_from_monthly || goal) && <>
                        {tx.exclude_from_monthly && <RowTag tone="caution">Excluded</RowTag>}
                        {(tx.refunded_amount ?? 0) > 0 && <RowTag>Refunded {showBalances ? formatMoney(tx.refunded_amount!, tx.currency) : HIDDEN_BALANCE}</RowTag>}
                        {(tx.personal_share_percent ?? 100) < 100 && <RowTag>Shared{tx.shared_with ? ` with ${tx.shared_with}` : ""} · {tx.personal_share_percent}% yours</RowTag>}
                        {goal && <RowTag>Goal: {goal.name}</RowTag>}
                      </>}
                    />
                    <td className="px-4 py-3 text-text-primary" data-field="date">
                      {(
                        format(new Date(tx.date + "T00:00:00"), "MMM d, yyyy")
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums text-text-primary" data-field="amount">
                      {showBalances ? (
                        <span>
                          -{formatMoney(tx.amount, tx.currency)}
                          {(() => {
                            if (paymentCurrency && paymentCurrency !== tx.currency) {
                              const converted = convertCurrency(tx.amount, tx.currency, paymentCurrency, fx);
                              return <span className="block text-xs font-normal text-text-secondary">{formatMoney(converted, paymentCurrency)}</span>;
                            }
                            return null;
                          })()}
                        </span>
                      ) : HIDDEN_BALANCE}
                    </td>
                    <td className="px-4 py-3" data-field="category">
                      {(
                        <span className="inline-flex items-center gap-1.5">
                          <span className={`h-2 w-2 rounded-full ${getCategoryColorTw(tx.category || "Other")}`} />
                          <span className="text-text-primary">{tx.category || "Other"}</span>
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-text-secondary max-w-[180px]" data-field="merchant">
                      {(
                        <div className="flex max-w-[210px] items-start gap-2">
                          <CompanyMark name={tx.merchant} size={26} initial />
                          <div className="min-w-0 flex-1">
                            <span className="block truncate text-text-primary" title={tx.merchant || undefined}>{tx.merchant || "—"}</span>
                            {note && (
                              <span className="mt-0.5 block truncate text-xs text-text-secondary" title={tx.notes ?? undefined}>{note}</span>
                            )}
                            {tx.is_recurring && (
                              <span className="mt-0.5 inline-flex items-center gap-0.5 rounded bg-bg-elevated px-1.5 py-0.5 text-caption font-medium text-text-secondary brightness-125" title={tx.recurrence || "recurring"}>
                                <Repeat className="h-2.5 w-2.5" /> {tx.recurrence}
                              </span>
                            )}
                            {(tx.refunded_amount ?? 0) > 0 && <span className="mt-1 block text-xs text-text-secondary">Refunded {formatMoney(tx.refunded_amount!, tx.currency)} · Net {formatMoney(tx.amount - tx.refunded_amount!, tx.currency)}</span>}
                            {(tx.personal_share_percent ?? 100) < 100 && <span className="mt-1 block whitespace-normal text-xs text-text-secondary">Shared{tx.shared_with ? ` with ${tx.shared_with}` : ""} · {tx.personal_share_percent}% yours</span>}
                            {tx.exclude_from_monthly && (
                              <span className="mt-0.5 inline-flex items-center gap-0.5 rounded bg-caution/20 px-1.5 py-0.5 text-xs font-semibold text-caution" title="Excluded from monthly totals">
                                Excluded
                              </span>
                            )}
                            {goal && (
                              <span className="mt-0.5 inline-flex max-w-full items-center rounded bg-bg-elevated px-1.5 py-0.5 text-xs font-medium text-text-secondary" title={`Counted against goal: ${goal.name}`}>
                                Goal: {goal.name}
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-text-secondary" data-field="account">
                      {(
                        <span className="block max-w-[140px] truncate" title={accountDisplay}>{accountDisplay}</span>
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
                          {tx.is_recurring && (
                            <button onClick={() => handleDuplicate(tx)} disabled={saving}
                              title="Duplicate this recurring transaction"
                              className="rounded-lg p-1 text-text-secondary hover:bg-accent-purple/10 hover:text-accent-purple">
                              <Copy className="h-4 w-4" />
                            </button>
                          )}
                          <button aria-label="Edit expense" onClick={() => startEdit(tx)}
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

      {/* Category breakdown */}
      {categoryBreakdown.length > 0 && (
        <details data-tour="category-breakdown" className="money-disclosure expense-breakdown">
          <summary>
            Your spending by category
          </summary>
          <div className="flex flex-wrap gap-2">
            {categoryBreakdown.map(({ name, amount }) => (
              <div
                key={name}
                className="flex items-center gap-2 rounded-xl border border-border-subtle bg-bg-secondary px-3 py-2"
              >
                <div
                  className={`h-2.5 w-2.5 rounded-full ${getCategoryColorTw(name)}`}
                />
                <span className="text-xs text-text-secondary">{name}</span>
                <span className="text-xs font-semibold text-text-primary">
                  {m(amount)}
                </span>
              </div>
            ))}
          </div>
        </details>
      )}

      {/* Add Modal */}
      <TransactionEditDialog open={!!editingId} title="Edit expense" saving={saving} onClose={() => setEditingId(null)} onSave={async () => {if (editingId) await handleSaveEdit(editingId);}}
        deleteLabel="Delete expense"
        onDelete={async () => {if (editingId) await handleDelete(editingId);}}
        actions={editingTx?.is_recurring ? [{ label: "Log it again today", icon: <Copy aria-hidden />, onSelect: async () => { await handleDuplicate(editingTx); setEditingId(null); toast.success("Logged again for today"); } }] : []}>
        <div className="grid gap-5 sm:grid-cols-2"><DateField value={editDate} onChange={setEditDate} /><AmountField value={editAmount} onChange={setEditAmount} currency={(transactions.find(tx => tx.id === editingId)?.currency || baseCurrency) as CurrencyCode} /><EditField label="Category"><select aria-label="Category" value={editCategory} onChange={event => setEditCategory(event.target.value)}>{!categories.includes(editCategory) && <option value={editCategory}>{editCategory}</option>}{categories.map(value => <option key={value} value={value}>{value}</option>)}</select></EditField><EditField label="Pay from"><select aria-label="Account" required value={editAccountId} onChange={event => setEditAccountId(event.target.value)}><option value="">Select an account</option>{accounts.map(account => <option key={account.id} value={account.id}>{account.name} ({account.currency})</option>)}{creditCards.map(card => <option key={card.id} value={`cc:${card.id}`}>{card.name} ({card.currency})</option>)}</select></EditField></div>
        <EditField label="Merchant"><MerchantInput value={editMerchant} onChange={setEditMerchant} records={merchantHistory} /></EditField>
        <EditField label="Notes"><textarea aria-label="Notes" rows={2} placeholder="Add a note…" value={editNotes} onChange={event => setEditNotes(event.target.value)} /></EditField>
        <OptionGroup title="Options">
          <RecurringOption checked={editIsRecurring} onChange={setEditIsRecurring} frequency={editRecurrence} onFrequencyChange={setEditRecurrence} />
          <ExpenseShare percent={editSharePercent} onPercentChange={setEditSharePercent} sharedWith={editSharedWith} onSharedWithChange={setEditSharedWith} amount={Number(editAmount)} currency={transactions.find(tx => tx.id === editingId)?.currency || baseCurrency} excluded={editExcludeFromMonthly} />
          <MonthlyExclusion checked={editExcludeFromMonthly} onChange={setEditExcludeFromMonthly} />
          <GoalOption value={editGoalId} onChange={setEditGoalId} goals={goals} />
        </OptionGroup>
      </TransactionEditDialog>
            <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add expense">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-4">
            <div>
              <AmountField
                id="expenses-amount"
                value={amount}
                onChange={setAmount}
                autoFocus
                currency={(expenseCurrency || (accountId.startsWith("cc:") ? creditCards.find((c) => c.id === accountId.slice(3))?.currency ?? baseCurrency : accounts.find((a) => a.id === accountId)?.currency ?? baseCurrency)) as CurrencyCode}
                onCurrencyChange={setExpenseCurrency}
              />
              {(() => {
                const amt = parseFloat(amount);
                if (!amt || amt <= 0) return null;
                const selectedCurrency = expenseCurrency || (accountId.startsWith("cc:") ? creditCards.find((c) => c.id === accountId.slice(3))?.currency : accounts.find((a) => a.id === accountId)?.currency) || baseCurrency;
                const acctCurrency = accountId.startsWith("cc:")
                  ? creditCards.find((c) => c.id === accountId.slice(3))?.currency
                  : accounts.find((a) => a.id === accountId)?.currency;
                if (!acctCurrency || acctCurrency === selectedCurrency) return null;
                const converted = convertCurrency(amt, selectedCurrency as CurrencyCode, acctCurrency, fx);
                return (
                  <p className="text-xs text-text-secondary mt-1">
                    ≈ {formatMoney(converted, acctCurrency)} in account currency
                  </p>
                );
              })()}
            </div>
            <DateField id="expenses-field-1" value={date} onChange={setDate} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="money-label" htmlFor="expenses-field-2">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="money-input" id="expenses-field-2"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="money-label">
                Pay from
              </label>
              {accounts.length === 0 && creditCards.length === 0 ? (
                <p className="rounded-xl border border-caution/20 bg-caution/5 px-4 py-2.5 text-xs text-caution">
                  Create an account or credit card first.
                </p>
              ) : (
                <select
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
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
          </div>
          <div>
            <label className="money-label">
              Merchant
            </label>
            <MerchantInput id="expense-merchant" value={merchant} onChange={setMerchant} records={merchantHistory} onSelectCategory={value => { if (categories.includes(value)) setCategory(value); }} onNewMerchant={value => autoCategorize(value, expenseNotes)} />
            <p aria-live="polite" className="mt-1 min-h-4 text-xs text-accent-purple">{autoCategorizePending ? "Suggesting category…" : ""}</p>
          </div>
          <div>
            <label className="money-label">
              Notes <span className="text-text-secondary/50">(optional)</span>
            </label>
            <input
              id="expense-notes"
              type="text"
              value={expenseNotes}
              onChange={(e) => setExpenseNotes(e.target.value)}
              onBlur={(e) => {
                const merchantEl = document.getElementById("expense-merchant") as HTMLInputElement | null;
                autoCategorize(merchantEl?.value || "", e.target.value);
              }}
              placeholder="Add a note..."
              className="money-input"
            />
          </div>
          <OptionGroup title="Options">
            <RecurringOption checked={isRecurring} onChange={setIsRecurring} frequency={recurrence} onFrequencyChange={setRecurrence} />
            <ExpenseShare percent={sharePercent} onPercentChange={setSharePercent} sharedWith={sharedWith} onSharedWithChange={setSharedWith} amount={Number(amount)} currency={expenseCurrency || (accountId.startsWith("cc:") ? creditCards.find((c) => c.id === accountId.slice(3))?.currency : accounts.find((a) => a.id === accountId)?.currency) || baseCurrency} excluded={excludeFromMonthly} />
            <MonthlyExclusion checked={excludeFromMonthly} onChange={setExcludeFromMonthly} />
            <GoalOption value={goalId} onChange={setGoalId} goals={goals} />
          </OptionGroup>
          {formError && (
            <p className="rounded-lg bg-negative/10 px-3 py-2 text-xs text-negative">
              {formError}
            </p>
          )}
          <FormFooter
            onCancel={() => setShowAdd(false)}
            saving={saving}
            disabled={accounts.length === 0 && creditCards.length === 0}
            submitLabel="Add expense"
            summary={(() => {
              const n = parseFloat(amount);
              if (!(n > 0)) return undefined;
              const cur = (expenseCurrency || (accountId.startsWith("cc:") ? creditCards.find((c) => c.id === accountId.slice(3))?.currency : accounts.find((a) => a.id === accountId)?.currency) || baseCurrency) as CurrencyCode;
              const src = accountId.startsWith("cc:") ? creditCards.find((c) => c.id === accountId.slice(3))?.name : accounts.find((a) => a.id === accountId)?.name;
              return `Adds ${formatMoney(n, cur)} ${category ? `${category} ` : ""}expense${src ? ` · ${src}` : ""}${merchant ? ` · ${merchant}` : ""}`;
            })()}
          />
        </form>
      </Modal>
    </>
  );
}
