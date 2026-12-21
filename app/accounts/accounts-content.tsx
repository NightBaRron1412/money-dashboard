"use client";

import { RatesNotice } from "../components/rates-notice";
import { Menu } from "../components/ds/overlays";
import { DetailList, PhoneRow, RowContent, SORT_WORTH_IT, metaLine, shortDate } from "../components/phone-row";
import { confirmAction } from "../components/confirm-dialog";
import { CompanyMark } from "../components/company-mark";

import { PagedList } from "../components/paged-list";
import { EditActions, TransactionEditDialog, EditField } from "../components/transaction-edit-dialog";
import { useAddIntent } from "../hooks/use-add-intent";

import { useState, useMemo, useCallback, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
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
  Skeleton,
  useIsPhone,
} from "../components/money-ui";
import {
  PiggyBank,
  Loader2,
  Plus,
  Trash2,
  MoreHorizontal,
  Scale,
  Wallet,
  TrendingUp,
  Pencil,
  ArrowRightLeft,
  Check,
  X,
  ArrowUp,
  ArrowDown,
  BookOpen,
  RefreshCw,
} from "lucide-react";
import {
  createAccount,
  updateAccount,
  deleteAccount as deleteAccountApi,
  createTransaction,
  updateTransaction,
  deleteTransaction,
  computeCreditCardBalance,
  reorderAccounts,
} from "@/lib/money/queries";
import type { AccountType, Account, CurrencyCode, TransactionWithBalance } from "@/lib/money/database.types";
import { convertCurrency } from "@/lib/money/fx";
import { getInvestmentCash } from "@/lib/money/account-balances";
import { format } from "date-fns";
import { useBalanceVisibility } from "../balance-visibility-provider";
import { checkAliases, paymentCandidates } from "@/lib/money/account-resolution";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy } from "@dnd-kit/sortable";
import { SortableCard } from "../components/sortable-card";
import { BalanceDetailsDialog } from "./balance-details-dialog";
import { buildLedger } from "@/lib/money/ledger";
import { AmountField, DateField } from "../components/form-fields";
import { CARD_COLORS, cardColorClasses } from "../components/card-colors";
import { Badge, Button, IconButton } from "../components/ds";
import { cn } from "@/lib/utils";

const LEDGER_TYPE_LABELS: Record<string, string> = {
  income: "Income",
  expense: "Expense",
  transfer: "Transfer",
  correction: "Correction",
};

export function AccountsContent() {
  const pathname = usePathname();
  const stocksHref = pathname.startsWith("/demo") ? "/demo/stocks" : "/stocks";
  const { accounts, transactions, balances, holdings, creditCards, creditCardCharges, creditCardPayments, settings, loading, error: loadError, refresh } = useMoneyData({ scope: "accounts" });
  // Mirror server-provided order locally so drag-end can update optimistically.
  useEffect(() => { setOrderedAccounts(accounts); }, [accounts]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    await moveAccount(
      orderedAccounts.findIndex((a) => a.id === active.id),
      orderedAccounts.findIndex((a) => a.id === over.id)
    );
  };
  const moveAccount = async (oldIdx: number, newIdx: number) => {
    if (oldIdx < 0 || newIdx < 0) return;
    // Only allow reorder within the same archived group (active or archived)
    if (orderedAccounts[oldIdx].archived !== orderedAccounts[newIdx].archived) return;
    const next = arrayMove(orderedAccounts, oldIdx, newIdx);
    setOrderedAccounts(next);
    try {
      // Persist positions for each archive group independently so the seeded
      // positions stay contiguous when items are added/archived later.
      const activeIds = next.filter((a) => !a.archived).map((a) => a.id);
      const archivedIds = next.filter((a) => a.archived).map((a) => a.id);
      await Promise.all([
        reorderAccounts(activeIds),
        reorderAccounts(archivedIds),
      ]);
    } catch {
      await refresh();
    }
  };
  const { fx, ready: fxReady } = useMoneyFx();
  const { showBalances } = useBalanceVisibility();
  const baseCurrency: CurrencyCode = settings?.base_currency ?? "CAD";
  const m = (v: number) => showBalances ? formatMoney(v, baseCurrency) : HIDDEN_BALANCE;
  const balanceDate = todayEST();
  const [balanceAccount, setBalanceAccount] = useState<Account | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("checking");
  const [currency, setCurrency] = useState<CurrencyCode>("CAD");
  const [startingBalance, setStartingBalance] = useState("");
  const [formError, setFormError] = useState("");

  // Edit state
  const [editing, setEditing] = useState<Account | null>(null);
  const [editName, setEditName] = useState("");
  const [editType, setEditType] = useState<AccountType>("checking");
  const [editCurrency, setEditCurrency] = useState<CurrencyCode>("CAD");
  const [editStarting, setEditStarting] = useState("");
  const [editColor, setEditColor] = useState<string | null>(null);
  const [editArchived, setEditArchived] = useState(false);
  const [editAliases, setEditAliases] = useState("");
  const [editError, setEditError] = useState("");
  const [orderedAccounts, setOrderedAccounts] = useState<Account[]>([]);

  // Transfer state
  const [showTransfer, setShowTransfer] = useState(false);
  useAddIntent("transfer", () => setShowTransfer(true), !loading);
  const [transferFrom, setTransferFrom] = useState("");
  const [transferTo, setTransferTo] = useState("");
  const [transferAmount, setTransferAmount] = useState("");
  const [transferReceivedAmount, setTransferReceivedAmount] = useState("");
  const [transferRate, setTransferRate] = useState("");
  const [transferNote, setTransferNote] = useState("");
  const [transferError, setTransferError] = useState("");
  const [transferDate, setTransferDate] = useState(todayEST());

  // Balance correction state
  const [showCorrection, setShowCorrection] = useState(false);
  const [correctionAccountId, setCorrectionAccountId] = useState("");
  const [correctionAmount, setCorrectionAmount] = useState("");
  const [correctionError, setCorrectionError] = useState("");

  // Inline transfer edit state
  const [editingTransferId, setEditingTransferId] = useState<string | null>(null);
  const [editTxDate, setEditTxDate] = useState("");
  const [editTxFrom, setEditTxFrom] = useState("");
  const [editTxTo, setEditTxTo] = useState("");
  const [editTxAmount, setEditTxAmount] = useState("");
  const [editTxReceivedAmount, setEditTxReceivedAmount] = useState("");
  const [editTxNote, setEditTxNote] = useState("");

  // Transfer sorting
  // Running balance ledger state
  const [ledgerAccountId, setLedgerAccountId] = useState<string>("");
  // Built from the loaded data: works in the demo, and updates as soon as an entry changes.
  const ledgerTxs = useMemo<TransactionWithBalance[]>(() => {
    const acct = accounts.find((x) => x.id === ledgerAccountId);
    return acct ? buildLedger(acct, transactions, creditCardPayments, creditCards) : [];
  }, [ledgerAccountId, accounts, transactions, creditCardPayments, creditCards]);
  const ledgerLoading = false;
  // Phones list one row per account; its sheet holds the details and actions.
  const phone = useIsPhone();
  const [openAccountId, setOpenAccountId] = useState<string | null>(null);
  const loadLedger = useCallback((accountId: string) => { if (accountId) setLedgerAccountId(accountId); }, []);
  // The ledger renders below the cards: bring it into view once it's on the page.
  useEffect(() => {
    if (!ledgerAccountId) return;
    const el = document.getElementById("account-ledger");
    el?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    el?.focus({ preventScroll: true });
  }, [ledgerAccountId]);

  const [txSortKey, setTxSortKey] = useState<"date" | "from" | "to" | "amount">("date");
  const [txSortDir, setTxSortDir] = useState<"asc" | "desc">("desc");
  const toggleTxSort = (key: typeof txSortKey) => {
    if (txSortKey === key) setTxSortDir(d => d === "asc" ? "desc" : "asc");
    else { setTxSortKey(key); setTxSortDir(key === "date" ? "desc" : "asc"); }
  };
  const TxSortIcon = ({ col }: { col: typeof txSortKey }) =>
    txSortKey === col ? (txSortDir === "asc" ? <ArrowUp className="ml-1 inline h-3 w-3" /> : <ArrowDown className="ml-1 inline h-3 w-3" />) : null;

  // Ledger sorting
  const [ledgerSortKey, setLedgerSortKey] = useState<"date" | "type" | "description" | "amount" | "balance">("date");
  const [ledgerSortDir, setLedgerSortDir] = useState<"asc" | "desc">("desc");
  const toggleLedgerSort = (key: typeof ledgerSortKey) => {
    if (ledgerSortKey === key) setLedgerSortDir(d => d === "asc" ? "desc" : "asc");
    else { setLedgerSortKey(key); setLedgerSortDir(key === "date" ? "desc" : "asc"); }
  };
  const LedgerSortIcon = ({ col }: { col: typeof ledgerSortKey }) =>
    ledgerSortKey === col ? (ledgerSortDir === "asc" ? <ArrowUp className="ml-1 inline h-3 w-3" /> : <ArrowDown className="ml-1 inline h-3 w-3" />) : null;

  const sortedLedgerTxs = useMemo(() => {
    const sorted = [...ledgerTxs];
    sorted.sort((a, b) => {
      let cmp = 0;
      switch (ledgerSortKey) {
        case "date": cmp = a.date.localeCompare(b.date); break;
        case "type": cmp = a.type.localeCompare(b.type); break;
        case "description": cmp = (a.merchant || a.category || a.notes || "").localeCompare(b.merchant || b.category || b.notes || ""); break;
        case "amount": cmp = a.signed_amount - b.signed_amount; break;
        case "balance": cmp = a.running_balance - b.running_balance; break;
      }
      if (cmp === 0) {
        cmp = a.date.localeCompare(b.date);
        if (cmp === 0) cmp = (a.created_at || "").localeCompare(b.created_at || "");
      }
      return ledgerSortDir === "asc" ? cmp : -cmp;
    });
    return sorted;
  }, [ledgerTxs, ledgerSortKey, ledgerSortDir]);

  const startEditTransfer = (tx: { id: string; date: string; from_account_id: string | null; to_account_id: string | null; amount: number; received_amount: number | null; notes: string | null }) => {
    setEditingTransferId(tx.id);
    setEditTxDate(tx.date);
    setEditTxFrom(tx.from_account_id || "");
    setEditTxTo(tx.to_account_id || "");
    setEditTxAmount(tx.amount.toString());
    setEditTxReceivedAmount(tx.received_amount?.toString() || "");
    setEditTxNote(tx.notes || "");
  };

  const handleSaveTransfer = async (id: string) => {
    const amt = parseFloat(editTxAmount);
    if (isNaN(amt) || amt <= 0) return;
    if (!editTxFrom || !editTxTo || editTxFrom === editTxTo) throw new Error("Choose two different accounts.");
    const fromA = accounts.find((a) => a.id === editTxFrom);
    const toA = accounts.find((a) => a.id === editTxTo);
    const isCross = fromA && toA && fromA.currency !== toA.currency;
    const recv = isCross ? parseFloat(editTxReceivedAmount) : null;
    if (isCross && (!recv || recv <= 0)) throw new Error("Enter the amount received in the destination currency.");
    setSaving(true);
    try {
      await updateTransaction(id, {
        date: editTxDate,
        amount: amt,
        from_account_id: editTxFrom,
        to_account_id: editTxTo,
        notes: editTxNote.trim() || null,
        received_amount: recv,
      });
      await refresh();
      setEditingTransferId(null);
    } finally { setSaving(false); }
  };

  const cashTotalBase = accounts
    .filter((a) => a.type === "checking")
    .reduce((sum, a) => {
      const bal = balances[a.id] || 0;
      return sum + convertCurrency(bal, a.currency, baseCurrency, fx);
    }, 0);
  const investmentCashByAccount = new Map(accounts
    .filter((a) => a.type === "investing")
    .map((a) => [a.id, Object.entries(getInvestmentCash(a, balances[a.id] ?? 0, holdings))]));
  let investmentCashTotal = 0;
  for (const cash of investmentCashByAccount.values()) {
    for (const [currency, amount] of cash) {
      investmentCashTotal += convertCurrency(amount, currency as CurrencyCode, baseCurrency, fx);
    }
  }

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    if (!name.trim()) {
      setFormError("Name is required");
      return;
    }
    setSaving(true);
    try {
      const sb = parseFloat(startingBalance) || 0;
      await createAccount({ name: name.trim(), type, currency, starting_balance: sb });
      await refresh();
      setShowAdd(false);
      setName("");
      setStartingBalance("");
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Failed to create");
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (acct: Account) => {
    setEditing(acct);
    setEditName(acct.name);
    setEditType(acct.type);
    setEditCurrency(acct.currency);
    setEditStarting((acct.starting_balance ?? 0).toString());
    setEditColor(acct.color ?? null);
    setEditArchived(acct.archived ?? false);
    setEditAliases((acct.aliases ?? []).join(", "));
    setEditError("");
  };

  const fromAcct = accounts.find((a) => a.id === transferFrom);
  const toAcct = accounts.find((a) => a.id === transferTo);
  const isCrossCurrency = !!(fromAcct && toAcct && fromAcct.currency !== toAcct.currency);

  const computeDefaultRate = useCallback(() => {
    if (!fromAcct || !toAcct || fromAcct.currency === toAcct.currency) return "";
    return convertCurrency(1, fromAcct.currency, toAcct.currency, fx).toFixed(4);
  }, [fromAcct, toAcct, fx]);

  useEffect(() => {
    if (isCrossCurrency) {
      const r = computeDefaultRate();
      if (r) {
        setTransferRate(r);
        const amt = parseFloat(transferAmount);
        if (amt > 0) setTransferReceivedAmount((amt * parseFloat(r)).toFixed(2));
      }
    } else {
      setTransferRate("");
      setTransferReceivedAmount("");
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transferFrom, transferTo, isCrossCurrency, computeDefaultRate]);

  const handleFromAmountChange = (val: string) => {
    setTransferAmount(val);
    const amt = parseFloat(val);
    const rate = parseFloat(transferRate);
    if (amt > 0 && rate > 0) setTransferReceivedAmount((amt * rate).toFixed(2));
  };

  const handleReceivedAmountChange = (val: string) => {
    setTransferReceivedAmount(val);
    const recv = parseFloat(val);
    const rate = parseFloat(transferRate);
    if (recv > 0 && rate > 0) setTransferAmount((recv / rate).toFixed(2));
  };

  const handleRateChange = (val: string) => {
    setTransferRate(val);
    const rate = parseFloat(val);
    const amt = parseFloat(transferAmount);
    if (rate > 0 && amt > 0) setTransferReceivedAmount((amt * rate).toFixed(2));
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setTransferError("");
    if (!transferFrom) { setTransferError("Select source account"); return; }
    if (!transferTo) { setTransferError("Select destination account"); return; }
    if (transferFrom === transferTo) { setTransferError("Pick two different accounts"); return; }
    const amt = parseFloat(transferAmount);
    if (!amt || amt <= 0) { setTransferError("Enter a valid amount"); return; }
    if (!fromAcct || !toAcct) { setTransferError("Invalid account selection"); return; }

    let receivedAmount: number | null = null;
    if (isCrossCurrency) {
      receivedAmount = parseFloat(transferReceivedAmount);
      if (!receivedAmount || receivedAmount <= 0) { setTransferError("Enter the received amount"); return; }
    }

    setSaving(true);
    try {
      await createTransaction({
        type: "transfer",
        date: transferDate,
        amount: amt,
        currency: fromAcct.currency,
        category: "Transfer",
        account_id: null,
        from_account_id: transferFrom,
        to_account_id: transferTo,
        merchant: null,
        notes: transferNote.trim() || null,
        is_recurring: false,
        recurrence: null,
        received_amount: receivedAmount,
      });
      await refresh();
      setShowTransfer(false);
      setTransferFrom("");
      setTransferTo("");
      setTransferAmount("");
      setTransferReceivedAmount("");
      setTransferRate("");
      setTransferNote("");
      setTransferDate(todayEST());
    } catch (err: unknown) {
      setTransferError(err instanceof Error ? err.message : "Transfer failed");
    } finally {
      setSaving(false);
    }
  };

  const handleCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    setCorrectionError("");
    const acct = accounts.find((a) => a.id === correctionAccountId);
    if (!acct) { setCorrectionError("Invalid account"); return; }
    const target = parseFloat(correctionAmount);
    if (isNaN(target)) { setCorrectionError("Enter a valid amount"); return; }
    const current = balances[acct.id] || 0;
    const diff = Math.round((target - current) * 100) / 100;
    if (diff === 0) { setCorrectionError("Balance already matches"); return; }

    setSaving(true);
    try {
      await createTransaction({
        type: "correction",
        date: todayEST(),
        amount: Math.abs(diff),
        currency: acct.currency,
        category: "Balance Correction",
        account_id: null,
        from_account_id: diff < 0 ? acct.id : null,
        to_account_id: diff > 0 ? acct.id : null,
        merchant: null,
        notes: `Corrected from ${formatMoney(current, acct.currency)} to ${formatMoney(target, acct.currency)}`,
        is_recurring: false,
        recurrence: null,
      });
      await refresh();
      setShowCorrection(false);
    } catch (err: unknown) {
      setCorrectionError(err instanceof Error ? err.message : "Correction failed");
    } finally {
      setSaving(false);
    }
  };

  const openCorrection = (acctId: string) => {
    setCorrectionAccountId(acctId);
    setCorrectionAmount("");
    setCorrectionError("");
    setShowCorrection(true);
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setEditError("");
    if (!editName.trim()) {
      setEditError("Name is required");
      return;
    }
    const { aliases, error: aliasError } = checkAliases(editAliases, `acct:${editing.id}`, paymentCandidates(accounts, creditCards));
    if (aliasError) {
      setEditError(aliasError);
      return;
    }
    setSaving(true);
    try {
      await updateAccount(editing.id, {
        aliases,
        name: editName.trim(),
        type: editType,
        currency: editCurrency,
        starting_balance: parseFloat(editStarting) || 0,
        color: editColor,
        archived: editArchived,
      });
      await refresh();
      setEditing(null);
    } catch (err: unknown) {
      setEditError(err instanceof Error ? err.message : "Failed to update");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTransfer = (id: string) => confirmAction({
    title: "Delete this transfer?",
    description: "Both account balances go back to what they were without it.",
    run: async () => {
      await deleteTransaction(id);
      await refresh();
      setEditingTransferId(null);
    },
  });

  const handleDelete = async (id: string, accountName: string) => {
    const linkedTxs = transactions.filter(
      (t) =>
        t.account_id === id ||
        t.from_account_id === id ||
        t.to_account_id === id
    );
    await confirmAction({
      title: `Delete ${accountName}?`,
      description: linkedTxs.length > 0
        ? `${linkedTxs.length} transaction${linkedTxs.length === 1 ? "" : "s"} will stay but no longer belong to an account. This can’t be undone.`
        : "This can’t be undone.",
      confirmLabel: "Delete account",
      run: async () => {
        await deleteAccountApi(id);
        await refresh();
      },
    });
  };

  /** What the cards paid from this account still owe. */
  const pendingCardPayments = (id: string) => creditCards
    .filter((c) => c.linked_account_id === id)
    .reduce((sum, c) => sum + Math.max(0, computeCreditCardBalance(c.id, creditCardCharges, creditCardPayments)), 0);
  const openAccount = orderedAccounts.find((a) => a.id === openAccountId);

  if (loadError) return <PageLoadError retry={refresh} />;
  if (loading || !fxReady) {
    return (
      <PageSkeleton />
    );
  }

  return (
    <>
      <PageHeader
        title="Accounts" quiet
        description="Balances in each account's currency, transfers, and what your bank or broker shows today"
        action={
          <div className="flex items-center gap-2">
            {accounts.length >= 2 && (
              <button
                onClick={() => setShowTransfer(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-border-subtle bg-bg-secondary px-4 py-2 text-sm font-medium text-text-primary transition hover:border-accent-blue/40"
              >
                <ArrowRightLeft className="h-4 w-4" /> Transfer
              </button>
            )}
            <button
              onClick={() => setShowAdd(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-accent-purple px-4 py-2 text-sm font-medium text-white shadow-glow transition"
            >
              <Plus className="h-4 w-4" /> Add account
            </button>
          </div>
        }
      />
      <RatesNotice fx={fx} base={baseCurrency} currencies={accounts.map((x) => x.currency)} />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard
          title={`${phone ? "Bank cash" : "Cash in bank accounts"} (${baseCurrency})`}
          value={m(cashTotalBase)}
          icon={<Wallet className="h-5 w-5" />}
        />
        <StatCard
          title={`Uninvested cash (${baseCurrency})`}
          value={m(investmentCashTotal)}
          icon={<TrendingUp className="h-5 w-5" />}
        />
        {!phone && <StatCard
          title="Accounts"
          value={accounts.length.toString()}
          icon={<PiggyBank className="h-5 w-5" />}
        />}
      </div>

      {accounts.length === 0 ? (
        <EmptyState
          icon={<PiggyBank className="h-6 w-6" />}
          title="No accounts"
          description="Create your first account to start tracking"
        />
      ) : phone ? (
        <ul aria-label="Accounts" className="money-surface divide-y divide-[color:var(--border-subtle)] overflow-hidden">
          {orderedAccounts.map((acct) => {
            const cash = investmentCashByAccount.get(acct.id);
            const owed = cash ? 0 : pendingCardPayments(acct.id);
            const [first, ...rest] = (cash ?? []).map(([currency, amount]) => formatMoney(amount, currency as CurrencyCode));
            return (
              <li key={acct.id} id={`account-card-${acct.id}`} className={acct.archived ? "opacity-60" : undefined}>
                <RowContent
                  onOpen={() => setOpenAccountId(acct.id)}
                  mark={<CompanyMark name={acct.name} kind="account" size={36} initial />}
                  title={acct.name}
                  meta={metaLine(cash ? "Uninvested cash" : "Checking", acct.archived && "Archived")}
                  amount={cash && !first ? "—" : !showBalances ? HIDDEN_BALANCE : cash ? first : formatMoney(balances[acct.id] || 0, acct.currency)}
                  detail={showBalances && (rest.length > 0
                    ? `+ ${rest.join(" + ")}`
                    : owed > 0 && `After cards ${formatMoney((balances[acct.id] || 0) - owed, acct.currency)}`)}
                />
              </li>
            );
          })}
        </ul>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={orderedAccounts.map((a) => a.id)} strategy={rectSortingStrategy}>
        <div className="grid gap-2.5 sm:gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {orderedAccounts.map((acct) => {
            const bal = balances[acct.id] || 0;
            const cash = investmentCashByAccount.get(acct.id);
            const contributions = acct.balance_details?.contributions;
            const txCount = transactions.filter(
              (t) =>
                t.account_id === acct.id ||
                t.from_account_id === acct.id ||
                t.to_account_id === acct.id
            ).length;
            const fallbackClasses = { icon: "bg-bg-elevated text-text-secondary", bar: "bg-text-secondary" };
            const colorClasses = cardColorClasses(acct.color, fallbackClasses);
            return (
              <SortableCard key={acct.id} id={acct.id}>
                {({ Handle }) => (
              <div
                id={`account-card-${acct.id}`}
                className={cn(
                  "flex h-full flex-col rounded-card bg-bg-secondary p-4 shadow-e1 transition-shadow duration-pop ease-out sm:p-6",
                  ledgerAccountId === acct.id && "ring-2 ring-accent",
                  acct.archived && "opacity-60"
                )}
              >
                <div className="money-account-heading flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <CompanyMark name={acct.name} kind="account" size={40}><div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-tile ${colorClasses.icon}`}>
                      {acct.type === "investing" ? (
                        <TrendingUp className="h-5 w-5" />
                      ) : (
                        <Wallet className="h-5 w-5" />
                      )}
                    </div></CompanyMark>
                    <div className="min-w-0">
                      <h3 className="flex items-center gap-2 text-headline text-text-primary">
                        <span className="min-w-0 break-words">{acct.name}</span>
                        {acct.archived && <Badge>Archived</Badge>}
                      </h3>
                      <p className="text-footnote text-text-secondary">
                        {acct.type === "investing" ? "Investing" : "Checking"} · {acct.currency}
                      </p>
                    </div>
                  </div>
                  <div className="-mr-2 -mt-2 flex shrink-0 items-center">
                    <Handle />
                    <Menu
                      trigger={<IconButton size="sm" label={`More for ${acct.name}`}><MoreHorizontal /></IconButton>}
                      groups={[
                        [
                          { label: "Edit account", icon: <Pencil />, onSelect: () => openEdit(acct) },
                          { label: "Correct balance", icon: <Scale />, onSelect: () => openCorrection(acct.id) },
                        ],
                        [{ label: "Delete account", icon: <Trash2 />, destructive: true, onSelect: () => handleDelete(acct.id, acct.name) }],
                      ]}
                    />
                  </div>
                </div>
                <div className="mt-1.5 flex flex-1 flex-col sm:mt-5">
                  {cash ? (
                    <>
                      <p className="text-footnote text-text-secondary">Uninvested cash</p>
                      <p className="font-display text-headline font-semibold sm:mt-0.5 sm:text-title-2 tracking-tight text-text-primary">
                        {cash.length
                          ? showBalances ? cash.map(([currency, amount]) => (
                            formatMoney(amount, currency as CurrencyCode)
                          )).join(" + ") : HIDDEN_BALANCE
                          : "Not tracked"}
                      </p>
                      {contributions && (
                        <p className="mt-1 text-footnote text-text-secondary">
                          Contributions as of {shortDate(contributions.date)}{" "}
                          <span className="font-semibold text-text-primary">
                            {showBalances ? formatMoney(contributions.amount, contributions.currency) : HIDDEN_BALANCE}
                          </span>
                        </p>
                      )}
                      <Link href={stocksHref} className="mt-1 inline-block text-footnote font-medium text-accent hover:underline max-sm:hidden">
                        View market value in Investments
                      </Link>
                    </>
                  ) : (
                    <>
                      <p className="text-footnote text-text-secondary max-sm:sr-only">Balance</p>
                      <p className="font-display text-title-2 font-semibold sm:mt-0.5 sm:text-title-1 font-semibold tracking-tight text-text-primary">
                        {showBalances ? formatMoney(bal, acct.currency) : HIDDEN_BALANCE}
                      </p>
                    </>
                  )}
                  {(() => {
                    const pendingCC = pendingCardPayments(acct.id);
                    const afterCC = bal - pendingCC;
                    return showBalances && pendingCC > 0 ? (
                      <div className="mt-3 flex items-center justify-between rounded-tile bg-bg-elevated px-3.5 py-2.5 text-footnote">
                        <span className="text-text-secondary">After card payments</span>
                        <span className="font-semibold tabular-nums text-text-primary">
                          {formatMoney(afterCC, acct.currency)}
                        </span>
                      </div>
                    ) : null;
                  })()}
                  <div className="mt-auto hidden items-center justify-between pt-3 text-footnote text-text-tertiary sm:flex">
                    <p>
                      {txCount} transaction{txCount !== 1 ? "s" : ""}
                    </p>
                    {acct.type === "checking" && (acct.starting_balance ?? 0) > 0 && (
                      <p>
                        Starting: {showBalances ? formatMoney(acct.starting_balance ?? 0, acct.currency) : HIDDEN_BALANCE}
                      </p>
                    )}
                  </div>
                  <div className="money-account-actions mt-3 flex gap-2 sm:mt-4">
                    <Button
                      size="sm"
                      variant={ledgerAccountId === acct.id ? "primary" : "secondary"}
                      className="flex-1"
                      onClick={() => loadLedger(acct.id)}
                      aria-pressed={ledgerAccountId === acct.id}
                      aria-controls="account-ledger"
                    >
                      <BookOpen /> {ledgerAccountId === acct.id ? "Viewing ledger" : "Ledger"}
                    </Button>
                    {acct.type === "investing" && (
                      <Button size="sm" variant="secondary" className="flex-1" onClick={() => setBalanceAccount(acct)} aria-label={`Update balances for ${acct.name}`}>
                        <RefreshCw /> Update
                      </Button>
                    )}
                  </div>
                </div>
              </div>
                )}
              </SortableCard>
            );
          })}
        </div>
          </SortableContext>
        </DndContext>
      )}

      {/* Transfer History */}
      {(() => {
        const transfers = transactions
          .filter((t) => t.type === "transfer");
        if (transfers.length === 0) return null;
        const accountName = (id: string | null) =>
          accounts.find((a) => a.id === id)?.name ?? "—";
        const sortedTransfers = [...transfers].sort((a, b) => {
          let cmp = 0;
          switch (txSortKey) {
            case "date": cmp = a.date.localeCompare(b.date); break;
            case "amount": cmp = a.amount - b.amount; break;
            case "from": cmp = (accountName(a.from_account_id)).localeCompare(accountName(b.from_account_id)); break;
            case "to": cmp = (accountName(a.to_account_id)).localeCompare(accountName(b.to_account_id)); break;
          }
          return txSortDir === "asc" ? cmp : -cmp;
        });
        return (
          <section className="mt-8">
            <h2 className="mb-3 text-base font-semibold text-text-primary flex items-center gap-2">
              <ArrowRightLeft className="h-4 w-4 text-text-tertiary" />
              Transfer history
            </h2>
            <div className="ledger-frame overflow-x-auto rounded-2xl border border-border-subtle">
              <div className="ledger-order" hidden={sortedTransfers.length < SORT_WORTH_IT}>
                <label htmlFor="transfers-order">Sort by</label>
                <select id="transfers-order" value={txSortKey} onChange={e => toggleTxSort(e.target.value as typeof txSortKey)}>
                  {["date", "from", "to", "amount"].map(key => <option key={key} value={key}>{key.charAt(0).toUpperCase() + key.slice(1)}</option>)}
                </select>
                <button type="button" aria-label={`Sort transfers ${txSortDir === "asc" ? "descending" : "ascending"}`}
                  onClick={() => toggleTxSort(txSortKey)}>
                  {txSortDir === "asc" ? <ArrowUp size={16} /> : <ArrowDown size={16} />}
                </button>
              </div>
              <PagedList key={JSON.stringify(["transfers", txSortKey, txSortDir])} count={sortedTransfers.length} label="transfers">{limit => (
          <table className="compact-table transfers-table w-full min-w-[500px] text-sm [&_th]:whitespace-nowrap [&_td]:whitespace-nowrap">
                <thead>
                  <tr className="border-b border-border-subtle bg-bg-secondary">
                    <th className="px-3 py-3 text-left text-xs font-medium text-text-secondary sm:px-4 cursor-pointer select-none hover:text-text-primary" onClick={() => toggleTxSort("date")}>Date<TxSortIcon col="date" /></th>
                    <th className="px-3 py-3 text-left text-xs font-medium text-text-secondary sm:px-4 cursor-pointer select-none hover:text-text-primary" onClick={() => toggleTxSort("from")}>From<TxSortIcon col="from" /></th>
                    <th className="px-3 py-3 text-left text-xs font-medium text-text-secondary sm:px-4 cursor-pointer select-none hover:text-text-primary" onClick={() => toggleTxSort("to")}>To<TxSortIcon col="to" /></th>
                    <th className="px-3 py-3 text-right text-xs font-medium text-text-secondary sm:px-4 cursor-pointer select-none hover:text-text-primary" onClick={() => toggleTxSort("amount")}>Amount<TxSortIcon col="amount" /></th>
                    <th className="hidden sm:table-cell px-4 py-3 text-left text-xs font-medium text-text-secondary">Note</th>
                    <th className="px-3 py-3 text-right text-xs font-medium text-text-secondary sm:px-4">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedTransfers.slice(0, limit).map((tx) => {

                    return (
                    <tr
                      key={tx.id}
                      className="border-b border-border-subtle last:border-0 hover:bg-bg-elevated/50"
                    >
                      <PhoneRow
                        action="Edit transfer"
                        onOpen={() => startEditTransfer(tx)}
                        title={<>{accountName(tx.from_account_id)} <span className="text-text-tertiary" aria-label="to">→</span> {accountName(tx.to_account_id)}</>}
                        meta={metaLine(shortDate(tx.date), tx.notes)}
                        amount={showBalances ? formatMoney(tx.amount, tx.currency) : HIDDEN_BALANCE}
                        detail={showBalances && tx.received_amount != null && tx.received_amount !== tx.amount && `Arrived as ${formatMoney(tx.received_amount, accounts.find((a) => a.id === tx.to_account_id)?.currency ?? tx.currency)}`}
                      />
                      <td data-label="Date" className="whitespace-nowrap px-3 py-3 text-text-primary sm:px-4">
                        {(
                          format(new Date(tx.date + "T00:00:00"), "MMM d, yyyy")
                        )}
                      </td>
                      <td data-label="From" className="px-3 py-3 text-text-primary sm:px-4">
                        {(
                          <span className="block max-w-[130px] truncate" title={accountName(tx.from_account_id)}>{accountName(tx.from_account_id)}</span>
                        )}
                      </td>
                      <td data-label="To" className="px-3 py-3 text-text-primary sm:px-4">
                        {(
                          <span className="block max-w-[130px] truncate" title={accountName(tx.to_account_id)}>{accountName(tx.to_account_id)}</span>
                        )}
                      </td>
                      <td data-label="Amount" className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums text-text-primary sm:px-4">
                        {showBalances ? (
                          <span>
                            {formatMoney(tx.amount, tx.currency)}
                            {tx.received_amount != null && tx.received_amount !== tx.amount && (() => {
                              const destAcct = accounts.find((a) => a.id === tx.to_account_id);
                              return <span className="block text-xs font-normal text-text-secondary">{"→"} {formatMoney(tx.received_amount, destAcct?.currency ?? tx.currency)}</span>;
                            })()}
                          </span>
                        ) : HIDDEN_BALANCE}
                      </td>
                      <td data-label="Note" className="hidden sm:table-cell px-4 py-3 text-text-secondary">
                        {(
                          <span className="block max-w-[160px] truncate" title={tx.notes || undefined}>{tx.notes || "—"}</span>
                        )}
                      </td>
                      <td data-label="Actions" className="px-3 py-3 text-right sm:px-4">
                        {(
                          <span className="inline-flex gap-1">
                            <button aria-label="Edit transfer" onClick={() => startEditTransfer(tx)} className="rounded-lg p-1 text-text-secondary hover:bg-accent-blue/10 hover:text-accent-blue"><Pencil className="h-3.5 w-3.5" /></button>
                            <button
                              onClick={() => handleDeleteTransfer(tx.id)}
                              className="rounded-lg p-1 text-text-secondary hover:bg-negative/10 hover:text-negative"
                             aria-label="Delete" title="Delete">
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </span>
                        )}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
          )}</PagedList>
            </div>
          </section>
        );
      })()}

      {/* Running Balance Ledger */}
      {ledgerAccountId && (() => {
        const acct = accounts.find((a) => a.id === ledgerAccountId);
        if (!acct) return null;
        return (
          <section id="account-ledger" tabIndex={-1} aria-labelledby="account-ledger-title" className="mt-8 scroll-mt-4 outline-none">
            <div className="sticky top-[57px] z-10 sm:top-[65px] -mx-1 mb-3 flex items-center justify-between gap-3 rounded-xl bg-bg-main/95 px-1 py-2 backdrop-blur">
              <div className="min-w-0">
                <h2 id="account-ledger-title" className="flex items-center gap-2 text-base font-semibold text-text-primary">
                  <BookOpen className="h-4 w-4 text-text-secondary" aria-hidden />
                  <span className="truncate">Ledger · {acct.name}</span>
                </h2>
                <p className="mt-0.5 text-xs text-text-secondary">{acct.currency} · every entry with the running balance after it</p>
              </div>
              <button
                onClick={() => {
                  setLedgerAccountId("");
                  document.getElementById(`account-card-${acct.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
                }}
                className="money-secondary-action inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-[10px] px-3 text-xs font-medium"
              >
                <X className="h-3.5 w-3.5" aria-hidden /> Back to accounts
              </button>
            </div>
            {ledgerLoading ? (
              <div role="status" aria-label="Loading ledger" className="money-surface divide-y divide-[color:var(--border-subtle)]">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className="flex items-center justify-between gap-4 px-4 py-4">
                    <div className="min-w-0 flex-1"><Skeleton className="h-4 w-40 max-w-full" /><Skeleton className="mt-2 h-3 w-24" /></div>
                    <Skeleton className="h-4 w-20" />
                  </div>
                ))}
              </div>
            ) : ledgerTxs.length === 0 ? (
              <p className="rounded-2xl border border-border-subtle bg-bg-secondary p-6 text-center text-sm text-text-secondary">
                No transactions for this account.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-border-subtle">
                <PagedList key={JSON.stringify(["ledger entries", ledgerAccountId, ledgerSortKey, ledgerSortDir])} count={sortedLedgerTxs.length} label="ledger entries">{limit => (
          <table className="money-ledger-list w-full min-w-[600px] text-sm [&_th]:whitespace-nowrap [&_td]:whitespace-nowrap">
                  <thead>
                    <tr className="border-b border-border-subtle bg-bg-secondary">
                      <th className="px-3 py-3 text-left text-xs font-medium text-text-secondary sm:px-4 cursor-pointer select-none hover:text-text-primary" onClick={() => toggleLedgerSort("date")}>Date<LedgerSortIcon col="date" /></th>
                      <th className="px-3 py-3 text-left text-xs font-medium text-text-secondary sm:px-4 cursor-pointer select-none hover:text-text-primary" onClick={() => toggleLedgerSort("type")}>Type<LedgerSortIcon col="type" /></th>
                      <th className="px-3 py-3 text-left text-xs font-medium text-text-secondary sm:px-4 cursor-pointer select-none hover:text-text-primary" onClick={() => toggleLedgerSort("description")}>Description<LedgerSortIcon col="description" /></th>
                      <th className="px-3 py-3 text-right text-xs font-medium text-text-secondary sm:px-4 cursor-pointer select-none hover:text-text-primary" onClick={() => toggleLedgerSort("amount")}>Amount<LedgerSortIcon col="amount" /></th>
                      <th className="px-3 py-3 text-right text-xs font-medium text-text-secondary sm:px-4 cursor-pointer select-none hover:text-text-primary" onClick={() => toggleLedgerSort("balance")}>{acct.type === "investing" && acct.balance_details?.investment_cash_source !== "ledger" ? "Ledger total" : "Balance"}<LedgerSortIcon col="balance" /></th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedLedgerTxs.slice(0, limit).map((tx) => {
                      const isPositive = tx.signed_amount >= 0;
                      return (
                        <tr
                          key={tx.id}
                          className="border-b border-border-subtle last:border-0 hover:bg-bg-elevated/50"
                        >
                          <PhoneRow
                            mark={<CompanyMark name={tx.merchant} size={36} initial />}
                            title={tx.merchant || tx.category || tx.notes || LEDGER_TYPE_LABELS[tx.type] || "Entry"}
                            meta={metaLine(shortDate(tx.date), tx.category === "CC Payment" ? "Card payment" : LEDGER_TYPE_LABELS[tx.type])}
                            amount={showBalances ? <span className={tx.type === "income" ? "text-positive" : undefined}>{isPositive ? "+" : ""}{formatMoney(tx.signed_amount, acct.currency)}</span> : HIDDEN_BALANCE}
                            detail={showBalances && `Balance ${formatMoney(tx.running_balance, acct.currency)}`}
                          />
                          <td data-field="date" className="px-3 py-2.5 text-text-secondary sm:px-4">
                            {format(new Date(tx.date + "T00:00:00"), "MMM d, yyyy")}
                          </td>
                          <td data-field="category" className="px-3 py-2.5 sm:px-4">
                            <span className="inline-flex rounded-full bg-bg-elevated px-2 py-0.5 text-xs font-medium text-text-secondary">
                              {tx.category === "CC Payment" ? "Card payment" : LEDGER_TYPE_LABELS[tx.type] ?? tx.type}
                            </span>
                          </td>
                          <td data-field="merchant" className="px-3 py-2.5 text-text-primary sm:px-4">
                            <span className="block max-w-[200px] truncate" title={tx.merchant || tx.category || tx.notes || undefined}><CompanyMark name={tx.merchant} size={20} />{tx.merchant || tx.category || tx.notes || "—"}</span>
                          </td>
                          <td data-field="amount" className={`px-3 py-2.5 text-right font-medium tabular-nums sm:px-4 ${
                            tx.type === "income" ? "text-positive" : "text-text-primary"
                          }`}>
                            {showBalances ? (
                              <span>
                                {isPositive ? "+" : ""}{formatMoney(tx.signed_amount, acct.currency)}
                                {tx.currency !== acct.currency && (
                                  <span className="block text-xs font-normal text-text-secondary">{formatMoney(tx.amount, tx.currency)}</span>
                                )}
                              </span>
                            ) : HIDDEN_BALANCE}
                          </td>
                          <td data-field="balance" className="px-3 py-2.5 text-right font-semibold text-text-primary sm:px-4">
                            {showBalances
                              ? formatMoney(tx.running_balance, acct.currency)
                              : HIDDEN_BALANCE
                            }
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
          )}</PagedList>
              </div>
            )}
          </section>
        );
      })()}

      <Modal open={!!openAccount} onClose={() => setOpenAccountId(null)} title={openAccount?.name ?? "Account"}>
        {openAccount && (() => {
          const acct = openAccount;
          const cash = investmentCashByAccount.get(acct.id);
          const contributions = acct.balance_details?.contributions;
          const balance = balances[acct.id] || 0;
          const owed = cash ? 0 : pendingCardPayments(acct.id);
          const show = (amount: number, currency: CurrencyCode) => showBalances ? formatMoney(amount, currency) : HIDDEN_BALANCE;
          const index = orderedAccounts.indexOf(acct);
          const canMove = (to: number) => orderedAccounts[to] !== undefined && orderedAccounts[to].archived === acct.archived;
          const leave = (then: () => void) => () => { setOpenAccountId(null); then(); };
          const rows: [string, React.ReactNode][] = [
            ["Type", `${cash ? "Investing" : "Checking"} · ${acct.currency}${acct.archived ? " · Archived" : ""}`],
            cash
              ? ["Uninvested cash", !cash.length ? "Not tracked" : !showBalances ? HIDDEN_BALANCE : cash.map(([currency, amount]) => formatMoney(amount, currency as CurrencyCode)).join(" + ")]
              : ["Balance", show(balance, acct.currency)],
          ];
          if (owed > 0) rows.push(["After card payments", show(balance - owed, acct.currency)]);
          if (contributions) rows.push([`Contributions as of ${shortDate(contributions.date)}`, show(contributions.amount, contributions.currency)]);
          return (
            <div className="space-y-5">
              <DetailList rows={rows} />
              <EditActions actions={[
                { label: "View ledger", icon: <BookOpen aria-hidden />, onSelect: leave(() => loadLedger(acct.id)) },
                ...(acct.type === "investing" ? [{ label: "Update balances", icon: <RefreshCw aria-hidden />, onSelect: leave(() => setBalanceAccount(acct)) }] : []),
                { label: "Correct balance", icon: <Scale aria-hidden />, onSelect: leave(() => openCorrection(acct.id)) },
                { label: "Edit account", icon: <Pencil aria-hidden />, onSelect: leave(() => openEdit(acct)) },
              ]} />
              <EditActions actions={[
                ...(canMove(index - 1) ? [{ label: "Move up", icon: <ArrowUp aria-hidden />, onSelect: () => moveAccount(index, index - 1) }] : []),
                ...(canMove(index + 1) ? [{ label: "Move down", icon: <ArrowDown aria-hidden />, onSelect: () => moveAccount(index, index + 1) }] : []),
                { label: "Delete account", icon: <Trash2 aria-hidden />, destructive: true, onSelect: () => handleDelete(acct.id, acct.name) },
              ]} />
            </div>
          );
        })()}
      </Modal>

      <BalanceDetailsDialog
        account={balanceAccount}
        today={balanceDate}
        onClose={() => setBalanceAccount(null)}
        onSaved={refresh}
      />

      {/* Add Account Modal */}
<TransactionEditDialog open={!!editingTransferId} title="Edit transfer" saving={saving} onClose={() => setEditingTransferId(null)} onSave={async () => {if(editingTransferId) await handleSaveTransfer(editingTransferId);}}
        deleteLabel="Delete transfer" onDelete={async () => {if(editingTransferId) await handleDeleteTransfer(editingTransferId);}}>
<div className="grid gap-5 sm:grid-cols-2">
<DateField value={editTxDate} onChange={setEditTxDate} />
<EditField label="Amount sent"><input aria-label="Amount sent" type="number" required min="0.01" step="0.01" value={editTxAmount} onChange={event=>setEditTxAmount(event.target.value)} /></EditField>
<EditField label="From"><select aria-label="From" required value={editTxFrom} onChange={event=>setEditTxFrom(event.target.value)}>{accounts.map(a=><option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}</select></EditField>
<EditField label="To"><select aria-label="To" required value={editTxTo} onChange={event=>setEditTxTo(event.target.value)}>{accounts.map(a=><option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}</select></EditField>
</div>
{accounts.find(a=>a.id===editTxFrom)?.currency !== accounts.find(a=>a.id===editTxTo)?.currency && <EditField label="Amount received"><input aria-label="Amount received" type="number" required min="0.01" step="0.01" value={editTxReceivedAmount} onChange={event=>setEditTxReceivedAmount(event.target.value)} /></EditField>}
<EditField label="Notes"><textarea aria-label="Notes" rows={2} value={editTxNote} onChange={event=>setEditTxNote(event.target.value)} /></EditField>
</TransactionEditDialog>
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add account">
        <form onSubmit={handleAdd} className="space-y-4">
          <div>
            <label className="money-label" htmlFor="accounts-field-1">
              Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Savings"
              className="money-input" id="accounts-field-1"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="money-label" htmlFor="accounts-field-2">
                Type
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as AccountType)}
                className="money-input" id="accounts-field-2"
              >
                <option value="checking">Checking</option>
                <option value="investing">Investing</option>
              </select>
            </div>
            <div>
              <label className="money-label" htmlFor="accounts-field-3">
                Currency
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="money-input" id="accounts-field-3"
              >
                <option value="CAD">CAD</option>
                <option value="USD">USD</option>
                <option value="EGP">EGP</option>
              </select>
            </div>
            <div>
              <label className="money-label" htmlFor="accounts-field-4">
                Starting balance
              </label>
              <input
                type="number"
                step="0.01"
                value={startingBalance}
                onChange={(e) => setStartingBalance(e.target.value)}
                placeholder="0.00"
                className="money-input" id="accounts-field-4"
              />
            </div>
          </div>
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
              disabled={saving}
              className="money-primary-action flex flex-1 min-h-11 items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-medium disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Create
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Account Modal */}
      <Modal open={editing !== null} onClose={() => setEditing(null)} title="Edit account">
        <form onSubmit={handleEdit} className="space-y-4">
          <div>
            <label className="money-label" htmlFor="accounts-field-5">
              Name
            </label>
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="money-input" id="accounts-field-5"
            />
          </div>
          <div>
            <label className="money-label" htmlFor="accounts-field-aliases">Other names in captures</label>
            <input
              type="text"
              value={editAliases}
              onChange={(e) => setEditAliases(e.target.value)}
              placeholder="e.g. TD debit, Wealthsimple VIP"
              className="money-input" id="accounts-field-aliases"
            />
            <p className="mt-1 text-xs text-text-secondary">Separate with commas. A capture that says one of these picks this one.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="money-label" htmlFor="accounts-field-6">
                Type
              </label>
              <select
                value={editType}
                onChange={(e) => setEditType(e.target.value as AccountType)}
                className="money-input" id="accounts-field-6"
              >
                <option value="checking">Checking</option>
                <option value="investing">Investing</option>
              </select>
            </div>
            <div>
              <label className="money-label" htmlFor="accounts-field-7">
                Currency
              </label>
              <select
                value={editCurrency}
                onChange={(e) => setEditCurrency(e.target.value as CurrencyCode)}
                className="money-input" id="accounts-field-7"
              >
                <option value="CAD">CAD</option>
                <option value="USD">USD</option>
                <option value="EGP">EGP</option>
              </select>
            </div>
            <div>
              <label className="money-label" htmlFor="accounts-field-8">
                Starting balance
              </label>
              <input
                type="number"
                step="0.01"
                value={editStarting}
                onChange={(e) => setEditStarting(e.target.value)}
                className="money-input" id="accounts-field-8"
              />
            </div>
          </div>
          <div>
            <label className="money-label">
              Color
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setEditColor(null)}
                aria-label="Default color"
                className={`h-7 w-7 rounded-full border border-border-subtle bg-bg-elevated text-xs text-text-secondary transition hover:border-accent-purple ${editColor === null ? "ring-2 ring-accent-purple ring-offset-2 ring-offset-bg-secondary" : ""}`}
              >
                –
              </button>
              {CARD_COLORS.map((c) => (
                <button
                  key={c.slug}
                  type="button"
                  onClick={() => setEditColor(c.slug)}
                  aria-label={c.slug}
                  className={`h-7 w-7 rounded-full ${c.swatch} transition ${editColor === c.slug ? "ring-2 ring-accent-purple ring-offset-2 ring-offset-bg-secondary" : ""}`}
                />
              ))}
            </div>
          </div>
          <label className="flex items-center gap-3 cursor-pointer">
            <label className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center"><input type="checkbox" aria-label="Archived" checked={editArchived} onChange={event => setEditArchived(event.target.checked)} className="h-4 w-4 accent-[var(--accent-blue)]" /></label>
            <span className="text-sm text-text-primary">Archive (sort to bottom)</span>
          </label>
          {editError && (
            <p className="rounded-lg bg-negative/10 px-3 py-2 text-xs text-negative">
              {editError}
            </p>
          )}
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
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
              Save changes
            </button>
          </div>
        </form>
      </Modal>

      {/* Transfer Modal */}
      <Modal open={showTransfer} onClose={() => setShowTransfer(false)} title="Transfer between accounts">
        <form onSubmit={handleTransfer} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="money-label" htmlFor="accounts-field-9">From</label>
              <select
                value={transferFrom}
                onChange={(e) => { setTransferFrom(e.target.value); }}
                className="money-input" id="accounts-field-9"
              >
                <option value="">Select account…</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name} ({a.currency}) — {showBalances ? formatMoney(balances[a.id] || 0, a.currency) : HIDDEN_BALANCE}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="money-label" htmlFor="accounts-field-10">To</label>
              <select
                value={transferTo}
                onChange={(e) => { setTransferTo(e.target.value); }}
                className="money-input" id="accounts-field-10"
              >
                <option value="">Select account…</option>
                {accounts.filter((a) => a.id !== transferFrom).map((a) => (
                  <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
                ))}
              </select>
            </div>
          </div>

          <DateField id="accounts-field-11" value={transferDate} onChange={setTransferDate} />

          <AmountField id="accounts-field-12" label="Amount sent" value={transferAmount} onChange={handleFromAmountChange} currency={(fromAcct?.currency ?? baseCurrency) as CurrencyCode} />

          {isCrossCurrency && (
            <>
              <div className="flex items-center gap-2 rounded-xl border border-border-subtle bg-bg-elevated px-3 py-2">
                <span className="whitespace-nowrap text-xs text-text-secondary">1 {fromAcct?.currency} =</span>
                <input type="number" step="0.0001" value={transferRate} onChange={(e) => handleRateChange(e.target.value)} className="w-24 rounded-lg border border-border-subtle bg-bg-elevated px-2 py-1 text-center text-sm text-text-primary outline-none focus:border-accent-purple" />
                <span className="whitespace-nowrap text-xs text-text-secondary">{toAcct?.currency}</span>
                <button type="button" onClick={() => { const r = computeDefaultRate(); setTransferRate(r); const a = parseFloat(transferAmount); if (a > 0 && parseFloat(r) > 0) setTransferReceivedAmount((a * parseFloat(r)).toFixed(2)); }} className="ml-auto whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium text-accent-blue hover:bg-accent-blue/10">Use live rate</button>
              </div>
              <div>
                <label className="money-label" htmlFor="accounts-field-13">
                  Received ({toAcct?.currency})
                </label>
                <input type="number" min="0.01" step="0.01" value={transferReceivedAmount} onChange={(e) => handleReceivedAmountChange(e.target.value)} placeholder="0.00" className="money-input" id="accounts-field-13" />
              </div>
            </>
          )}

          <div>
            <label className="money-label" htmlFor="accounts-field-14">Note (optional)</label>
            <input type="text" value={transferNote} onChange={(e) => setTransferNote(e.target.value)} placeholder="e.g., Moving to savings" className="money-input" id="accounts-field-14" />
          </div>
          {transferError && (
            <p className="rounded-lg bg-negative/10 px-3 py-2 text-xs text-negative">{transferError}</p>
          )}
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={() => setShowTransfer(false)} className="money-secondary-action flex-1 min-h-11 rounded-[10px] px-4 text-sm font-medium">Cancel</button>
            <button type="submit" disabled={saving} className="money-primary-action flex flex-1 min-h-11 items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-medium disabled:opacity-60">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Transfer
            </button>
          </div>
        </form>
      </Modal>

      {/* Balance Correction Modal */}
      <Modal open={showCorrection} onClose={() => setShowCorrection(false)} title="Correct balance">
        <form onSubmit={handleCorrection} className="space-y-4">
          {(() => {
            const acct = accounts.find((a) => a.id === correctionAccountId);
            if (!acct) return null;
            const current = balances[acct.id] || 0;
            return (
              <>
                <div className="rounded-xl border border-border-subtle bg-bg-elevated p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-text-secondary">{acct.name}</span>
                    <span className="text-lg font-semibold text-text-primary">{showBalances ? formatMoney(current, acct.currency) : HIDDEN_BALANCE}</span>
                  </div>
                  <p className="mt-1 text-xs text-text-secondary">Current computed balance</p>
                </div>
                <div>
                  <label className="money-label" htmlFor="accounts-field-15">Correct balance ({acct.currency})</label>
                  <input type="number" step="0.01" value={correctionAmount} onChange={(e) => setCorrectionAmount(e.target.value)} placeholder={current.toFixed(2)} className="money-input" id="accounts-field-15" />
                </div>
                {correctionAmount && !isNaN(parseFloat(correctionAmount)) && parseFloat(correctionAmount) !== current && (
                  <div className={`rounded-xl border px-3 py-2 text-xs ${parseFloat(correctionAmount) > current ? "border-positive/30 bg-positive/5 text-positive" : "border-negative/30 bg-negative/5 text-negative"}`}>
                    Adjustment: {parseFloat(correctionAmount) > current ? "+" : ""}{formatMoney(Math.round((parseFloat(correctionAmount) - current) * 100) / 100, acct.currency)}
                  </div>
                )}
              </>
            );
          })()}
          {correctionError && (
            <p className="rounded-lg bg-negative/10 px-3 py-2 text-xs text-negative">{correctionError}</p>
          )}
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={() => setShowCorrection(false)} className="money-secondary-action flex-1 min-h-11 rounded-[10px] px-4 text-sm font-medium">Cancel</button>
            <button type="submit" disabled={saving} className="money-primary-action flex flex-1 min-h-11 items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-medium disabled:opacity-60">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Apply Correction
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
