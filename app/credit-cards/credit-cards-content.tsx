"use client";

import { RatesNotice } from "../components/rates-notice";
import { Menu } from "../components/ds/overlays";
import { PhoneRow, RowTag, metaLine, shortDate } from "../components/phone-row";
import { confirmAction } from "../components/confirm-dialog";
import { displayNote } from "@/lib/money/transaction-filters";
import { CompanyMark } from "../components/company-mark";

import { PagedList } from "../components/paged-list";
import { checkAliases, paymentCandidates } from "@/lib/money/account-resolution";
import { TransactionEditDialog, EditField } from "../components/transaction-edit-dialog";
import { useSharedMonth } from "../hooks/use-shared-month";
import { summarizeStatement } from "@/lib/money/statement";
import { validateRefund } from "@/lib/money/refunds";
import { RefundExpensePicker } from "../components/refund-expense-picker";
import { MonthlyExclusion } from "../components/monthly-exclusion";

import { useState, useMemo, useCallback, useEffect } from "react";
import { ExpenseShare } from "../components/expense-share";
import { GoalOption, OptionGroup } from "../components/option-rows";
import { AmountField, DateField } from "../components/form-fields";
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
  CreditCard as CreditCardIcon,
  Plus,
  Loader2,
  Trash2,
  Pencil,
  DollarSign,
  ShoppingCart,
  ArrowDown,
  ArrowUp,
  Wallet,
  AlertTriangle,
  Filter,
  Check,
  X,
  Scale,
  Undo2,
  MoreHorizontal,
} from "lucide-react";
import {
  createCreditCard,
  updateCreditCard,
  deleteCreditCard,
  createLinkedCreditCardCharge,
  createCreditCardCharge,
  deleteCreditCardCharge,
  updateCreditCardCharge,
  updateTransaction,
  createCreditCardPayment,
  updateCreditCardPayment,
  deleteCreditCardPayment,
  computeCreditCardBalance,
  reorderCreditCards,
} from "@/lib/money/queries";
import type { CurrencyCode, CreditCard, CreditCardCharge } from "@/lib/money/database.types";
import { convertCurrency } from "@/lib/money/fx";
import { format } from "date-fns";
import { useBalanceVisibility } from "../balance-visibility-provider";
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
import { CARD_COLORS, cardColorHex } from "../components/card-colors";
import { Button, IconButton, Meter, Money, Surface } from "../components/ds";
import { cn } from "@/lib/utils";
import { getCreditCardPaymentSource } from "@/lib/money/credit-card-payment-source";

const PAYMENT_SOURCE_LABELS = {
  account: "Account",
  cashback: "Cashback",
  credit: "Credit or refund",
  correction: "Balance correction",
  other: "Other adjustment",
} as const;

const DEFAULT_CATEGORIES = [
  "Bills",
  "Food",
  "Fun",
  "Health",
  "Shopping",
  "Transport",
  "Travel",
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

export function CreditCardsContent() {
  const {
    transactions,
    goals,
    accounts,
    creditCards,
    creditCardCharges,
    creditCardPayments,
    settings,
    balances,
    loading,
    error: loadError,
    refresh,
  } = useMoneyData({ scope: "cards" });
  // Keep the first matching transaction, including records linked in only one direction.
  const transactionForCharge = useMemo(() => {
    const byId = new Map(transactions.map((tx, index) => [tx.id, index]));
    const byCharge = new Map<string, number>();
    transactions.forEach((tx, index) => {
      if (tx.linked_charge_id && !byCharge.has(tx.linked_charge_id)) byCharge.set(tx.linked_charge_id, index);
    });
    return (charge: (typeof creditCardCharges)[number]) => {
      const direct = byId.get(charge.linked_transaction_id ?? "") ?? Infinity;
      const reverse = byCharge.get(charge.id) ?? Infinity;
      return transactions[Math.min(direct, reverse)];
    };
  }, [transactions]);
  const merchantHistory = useMemo(() => {
    const linkedChargeIds = new Set(transactions.map(t => t.linked_charge_id).filter(Boolean));
    const transactionIds = new Set(transactions.map(t => t.id));
    return [...transactions.filter(t => t.type === "expense"), ...creditCardCharges.filter(charge => !linkedChargeIds.has(charge.id) && !transactionIds.has(charge.linked_transaction_id || ""))];
  }, [transactions, creditCardCharges]);
  const { fx, ready: fxReady } = useMoneyFx();
  const { showBalances } = useBalanceVisibility();
  const baseCurrency: CurrencyCode = settings?.base_currency ?? "CAD";
  const m = (v: number) =>
    showBalances ? formatMoney(v, baseCurrency) : HIDDEN_BALANCE;

  const categories = useMemo(() => {
    const loaded = normalizeCategories(settings?.expense_categories ?? []);
    const list = loaded.length > 0 ? loaded : DEFAULT_CATEGORIES;
    return [...list].sort((a, b) => {
      if (a === "Other") return 1;
      if (b === "Other") return -1;
      return a.localeCompare(b);
    });
  }, [settings?.expense_categories]);

  // Add card modal
  const [showAddCard, setShowAddCard] = useState(false);
  const [cardName, setCardName] = useState("");
  const [cardCurrency, setCardCurrency] = useState<CurrencyCode>("CAD");
  const [cardLimit, setCardLimit] = useState("");
  const [cardStatementDay, setCardStatementDay] = useState("");
  const [cardDueDay, setCardDueDay] = useState("");
  const [cardLinkedAccount, setCardLinkedAccount] = useState("");
  const [cardError, setCardError] = useState("");

  // Edit card modal
  const [editCard, setEditCard] = useState<CreditCard | null>(null);
  const [editCardName, setEditCardName] = useState("");
  const [editCardCurrency, setEditCardCurrency] = useState<CurrencyCode>("CAD");
  const [editCardLimit, setEditCardLimit] = useState("");
  const [editStatementDay, setEditStatementDay] = useState("");
  const [editDueDay, setEditDueDay] = useState("");
  const [editCardLinkedAccount, setEditCardLinkedAccount] = useState("");
  const [editCardColor, setEditCardColor] = useState<string | null>(null);
  const [editCardArchived, setEditCardArchived] = useState(false);
  const [editCardAliases, setEditCardAliases] = useState("");
  const [editCardError, setEditCardError] = useState("");
  const [orderedCards, setOrderedCards] = useState<CreditCard[]>([]);
  useEffect(() => { setOrderedCards(creditCards); }, [creditCards]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = orderedCards.findIndex((c) => c.id === active.id);
    const newIdx = orderedCards.findIndex((c) => c.id === over.id);
    if (oldIdx < 0 || newIdx < 0) return;
    if (orderedCards[oldIdx].archived !== orderedCards[newIdx].archived) return;
    const next = arrayMove(orderedCards, oldIdx, newIdx);
    setOrderedCards(next);
    try {
      const activeIds = next.filter((c) => !c.archived).map((c) => c.id);
      const archivedIds = next.filter((c) => c.archived).map((c) => c.id);
      await Promise.all([
        reorderCreditCards(activeIds),
        reorderCreditCards(archivedIds),
      ]);
    } catch {
      await refresh();
    }
  };

  // Add charge modal
  const [showAddCharge, setShowAddCharge] = useState(false);
  const [chargeCardId, setChargeCardId] = useState("");
  const [chargeDate, setChargeDate] = useState(todayEST());
  const [chargeAmount, setChargeAmount] = useState("");
  const [chargeMerchant, setChargeMerchant] = useState("");
  const [chargeCategory, setChargeCategory] = useState("Other");
  const [sharePercent, setSharePercent] = useState(100);
  const [sharedWith, setSharedWith] = useState("");
  const [editSharePercent, setEditSharePercent] = useState(100);
  const [editSharedWith, setEditSharedWith] = useState("");
  const [chargeExcluded, setChargeExcluded] = useState(false);
  const [chargeGoalId, setChargeGoalId] = useState("");
  const [editChargeGoalId, setEditChargeGoalId] = useState("");
  const [editChargeExcluded, setEditChargeExcluded] = useState(false);

  const [chargeNotes, setChargeNotes] = useState("");
  const [chargeError, setChargeError] = useState("");
  const [autoCategorizePending, setAutoCategorizePending] = useState(false);

  const autoCategorize = useCallback(async (merchantName: string, notesText?: string) => {
    if (!merchantName.trim() && !(notesText?.trim())) return;
    if ((merchantName + (notesText || "")).trim().length < 2) return;
    setAutoCategorizePending(true);
    try {
      const res = await fetch("/api/ai/categorize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ merchant: merchantName.trim(), notes: notesText?.trim() || undefined, categories }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.category) setChargeCategory(data.category);
    } catch { /* silent */ } finally {
      setAutoCategorizePending(false);
    }
  }, [categories]);

  // Inline edit charge state
  const [editingChargeId, setEditingChargeId] = useState<string | null>(null);
  const [editChargeDate, setEditChargeDate] = useState("");
  const [editChargeAmount, setEditChargeAmount] = useState("");
  const [editChargeMerchant, setEditChargeMerchant] = useState("");
  const [editChargeCategory, setEditChargeCategory] = useState("Other");
  const [editChargeNotes, setEditChargeNotes] = useState("");

  // CC balance correction
  const [showCCCorrection, setShowCCCorrection] = useState(false);
  const [ccCorrectionCardId, setCcCorrectionCardId] = useState("");
  const [ccCorrectionAmount, setCcCorrectionAmount] = useState("");
  const [ccCorrectionShowInExpenses, setCcCorrectionShowInExpenses] = useState(false);

  // Pay card modal
  const [showPay, setShowPay] = useState(false);
  const [payCardId, setPayCardId] = useState("");
  const [payRefundId, setPayRefundId] = useState("");
  const [editPayRefundId, setEditPayRefundId] = useState("");
  const [paySource, setPaySource] = useState<"account" | "cashback" | "credit">("account");
  const [payAccountId, setPayAccountId] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payDate, setPayDate] = useState(todayEST());
  const [payMode, setPayMode] = useState<"full" | "statement" | "custom">("full");
  const [payError, setPayError] = useState("");

  // Payment inline edit
  const [editingPayId, setEditingPayId] = useState<string | null>(null);
  const [editPayDate, setEditPayDate] = useState("");
  const [editPayAmount, setEditPayAmount] = useState("");
  const [editPayAccountId, setEditPayAccountId] = useState("");

  const [saving, setSaving] = useState(false);

  // Charge filters
  const [filterChargeCard, setFilterChargeCard] = useState("");
  const [filterChargeCategory, setFilterChargeCategory] = useState("");
  const [filterChargeMonth, setFilterChargeMonth] = useSharedMonth();

  // Payment filters
  const [filterPayCard, setFilterPayCard] = useState("");
  const [filterPayAccount, setFilterPayAccount] = useState("");
  const [filterPayMonth, setFilterPayMonth] = useState("");

  // Sorting for charges
  const [sortKey, setSortKey] = useState<"date" | "amount" | "card" | "merchant">("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const toggleSort = (key: typeof sortKey) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir(key === "date" ? "desc" : "asc");
    }
  };
  const SortIcon = ({ col }: { col: typeof sortKey }) =>
    sortKey === col ? (
      sortDir === "asc" ? (
        <ArrowUp className="ml-1 inline h-3 w-3" />
      ) : (
        <ArrowDown className="ml-1 inline h-3 w-3" />
      )
    ) : null;

  // Computed values
  const cardBalances = useMemo(() => {
    const map: Record<string, number> = {};
    for (const card of creditCards) {
      map[card.id] = computeCreditCardBalance(
        card.id,
        creditCardCharges,
        creditCardPayments
      );
    }
    return map;
  }, [creditCards, creditCardCharges, creditCardPayments]);

  const totalCCDebtBase = useMemo(
    () =>
      creditCards.reduce((sum, card) => {
        const bal = cardBalances[card.id] || 0;
        return (
          sum +
          (bal > 0
            ? convertCurrency(bal, card.currency, baseCurrency, fx)
            : 0)
        );
      }, 0),
    [creditCards, cardBalances, baseCurrency, fx]
  );

  const monthPrefix = todayEST().slice(0, 7);
  // Money actually sent from a bank account; cashback and refund credits are separate.
  const paidThisMonthBase = creditCardPayments
    .filter((p) => p.account_id && p.date.startsWith(monthPrefix))
    .reduce((sum, p) => {
      const card = creditCards.find((c) => c.id === p.card_id);
      return sum + (card ? convertCurrency(p.amount, card.currency, baseCurrency, fx) : 0);
    }, 0);
  const availableCreditBase = creditCards
    .filter((c) => !c.archived && c.credit_limit > 0)
    .reduce((sum, c) => sum + convertCurrency(Math.max(0, c.credit_limit - (cardBalances[c.id] || 0)), c.currency, baseCurrency, fx), 0);

  // Available months for charges
  const chargeMonths = useMemo(() => {
    const set = new Set<string>();
    for (const c of creditCardCharges) set.add(c.date.slice(0, 7));
    return Array.from(set).sort().reverse();
  }, [creditCardCharges]);

  // Available months for payments
  const paymentMonths = useMemo(() => {
    const set = new Set<string>();
    for (const p of creditCardPayments) set.add(p.date.slice(0, 7));
    return Array.from(set).sort().reverse();
  }, [creditCardPayments]);

  // Filter categories: settings list + any legacy categories still present in charges
  const chargeCategories = useMemo(() => {
    const set = new Set<string>(categories);
    for (const c of creditCardCharges) if (c.category) set.add(c.category);
    return Array.from(set).sort((a, b) => {
      if (a === "Other") return 1;
      if (b === "Other") return -1;
      return a.localeCompare(b);
    });
  }, [creditCardCharges, categories]);

  const filteredCharges = useMemo(() => {
    let list = creditCardCharges;
    if (filterChargeCard) list = list.filter((c) => c.card_id === filterChargeCard);
    if (filterChargeCategory) list = list.filter((c) => c.category === filterChargeCategory);
    if (filterChargeMonth) list = list.filter((c) => c.date.startsWith(filterChargeMonth));
    return list;
  }, [creditCardCharges, filterChargeCard, filterChargeCategory, filterChargeMonth]);

  const filteredPayments = useMemo(() => {
    let list = creditCardPayments;
    if (filterPayCard) list = list.filter((p) => p.card_id === filterPayCard);
    if (filterPayAccount) {
      if (filterPayAccount === "cashback") {
        list = list.filter((p) => getCreditCardPaymentSource(p) === "cashback");
      } else if (filterPayAccount === "credit") {
        list = list.filter((p) => getCreditCardPaymentSource(p) === "credit");
      } else if (filterPayAccount === "correction") {
        list = list.filter((p) => getCreditCardPaymentSource(p) === "correction");
      } else if (filterPayAccount === "other") {
        list = list.filter((p) => getCreditCardPaymentSource(p) === "other");
      } else {
        list = list.filter((p) => p.account_id === filterPayAccount);
      }
    }
    if (filterPayMonth) list = list.filter((p) => p.date.startsWith(filterPayMonth));
    return [...list].sort((a, b) => b.date.localeCompare(a.date));
  }, [creditCardPayments, filterPayCard, filterPayAccount, filterPayMonth]);

  const sortedCharges = useMemo(() => {
    const sorted = [...filteredCharges];
    sorted.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "date":
          cmp = a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
          break;
        case "amount":
          cmp = a.amount - b.amount;
          break;
        case "card":
          cmp = (a.card_id || "").localeCompare(b.card_id || "");
          break;
        case "merchant":
          cmp = (a.merchant || "").localeCompare(b.merchant || "");
          break;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return sorted;
  }, [filteredCharges, sortKey, sortDir]);

  // Running balance for credit card charges when filtered by a single card
  const ccRunningBalances = useMemo(() => {
    if (!filterChargeCard) return {};
    const events: { date: string; created_at: string; id: string; signed: number }[] = [];
    for (const c of creditCardCharges.filter((ch) => ch.card_id === filterChargeCard)) {
      events.push({ date: c.date, created_at: c.created_at, id: c.id, signed: c.amount });
    }
    for (const p of creditCardPayments.filter((py) => py.card_id === filterChargeCard)) {
      events.push({ date: p.date, created_at: p.created_at, id: p.id, signed: -p.amount });
    }
    events.sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
    const map: Record<string, number> = {};
    let bal = 0;
    for (const e of events) {
      bal += e.signed;
      map[e.id] = bal;
    }
    return map;
  }, [filterChargeCard, creditCardCharges, creditCardPayments]);

  const showCCBalance = !!filterChargeCard && Object.keys(ccRunningBalances).length > 0;

  // Running balance for payment history when filtered by a single card
  const payRunningBalances = useMemo(() => {
    if (!filterPayCard) return {};
    const events: { date: string; created_at: string; id: string; signed: number }[] = [];
    for (const c of creditCardCharges.filter((ch) => ch.card_id === filterPayCard)) {
      events.push({ date: c.date, created_at: c.created_at, id: c.id, signed: c.amount });
    }
    for (const p of creditCardPayments.filter((py) => py.card_id === filterPayCard)) {
      events.push({ date: p.date, created_at: p.created_at, id: p.id, signed: -p.amount });
    }
    events.sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
    const map: Record<string, number> = {};
    let bal = 0;
    for (const e of events) {
      bal += e.signed;
      map[e.id] = bal;
    }
    return map;
  }, [filterPayCard, creditCardCharges, creditCardPayments]);

  const showPayBalance = !!filterPayCard && Object.keys(payRunningBalances).length > 0;

  // Handlers
  const handleAddCard = async (e: React.FormEvent) => {
    e.preventDefault();
    setCardError("");
    if (!cardName.trim()) {
      setCardError("Name is required");
      return;
    }
    setSaving(true);
    try {
      await createCreditCard({
        name: cardName.trim(),
        currency: cardCurrency,
        credit_limit: parseFloat(cardLimit) || 0,
        linked_account_id: cardLinkedAccount || null,
        statement_day: dayOrNull(cardStatementDay),
        due_day: dayOrNull(cardDueDay),
      });
      await refresh();
      setShowAddCard(false);
      setCardName("");
      setCardLimit("");
      setCardStatementDay("");
      setCardDueDay("");
      setCardLinkedAccount("");
    } catch (err: unknown) {
      setCardError(err instanceof Error ? err.message : "Failed to create");
    } finally {
      setSaving(false);
    }
  };

  const openEditCard = (card: CreditCard) => {
    setEditCard(card);
    setEditCardName(card.name);
    setEditCardCurrency(card.currency);
    setEditCardLimit(card.credit_limit.toString());
    setEditStatementDay(card.statement_day?.toString() ?? "");
    setEditDueDay(card.due_day?.toString() ?? "");
    setEditCardLinkedAccount(card.linked_account_id || "");
    setEditCardColor(card.color ?? null);
    setEditCardArchived(card.archived ?? false);
    setEditCardAliases((card.aliases ?? []).join(", "));
    setEditCardError("");
  };

  const handleEditCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editCard) return;
    setEditCardError("");
    if (!editCardName.trim()) {
      setEditCardError("Name is required");
      return;
    }
    const { aliases, error: aliasError } = checkAliases(editCardAliases, `card:${editCard.id}`, paymentCandidates(accounts, creditCards));
    if (aliasError) {
      setEditCardError(aliasError);
      return;
    }
    setSaving(true);
    try {
      await updateCreditCard(editCard.id, {
        aliases,
        name: editCardName.trim(),
        currency: editCardCurrency,
        credit_limit: parseFloat(editCardLimit) || 0,
        linked_account_id: editCardLinkedAccount || null,
        statement_day: dayOrNull(editStatementDay),
        due_day: dayOrNull(editDueDay),
        color: editCardColor,
        archived: editCardArchived,
      });
      await refresh();
      setEditCard(null);
    } catch (err: unknown) {
      setEditCardError(err instanceof Error ? err.message : "Failed to update");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCard = async (id: string, name: string) => {
    const chargeCount = creditCardCharges.filter(
      (c) => c.card_id === id
    ).length;
    await confirmAction({
      title: `Delete ${name}?`,
      description: chargeCount ? `Its ${chargeCount} charge${chargeCount === 1 ? "" : "s"} and all payments are deleted too. This can’t be undone.` : "This can’t be undone.",
      confirmLabel: "Delete card",
      run: async () => {
        await deleteCreditCard(id);
        await refresh();
      },
    });
  };

  const handleAddCharge = async (e: React.FormEvent) => {
    e.preventDefault();
    setChargeError("");
    const amt = parseFloat(chargeAmount);
    if (isNaN(amt) || amt <= 0) {
      setChargeError("Enter a valid amount");
      return;
    }
    if (!chargeCardId) {
      setChargeError("Select a card");
      return;
    }
    setSaving(true);
    try {
      const card = creditCards.find((c) => c.id === chargeCardId);
      const chargeCurrency: CurrencyCode = card?.currency ?? baseCurrency;
      await createLinkedCreditCardCharge(
        {
          card_id: chargeCardId,
          date: chargeDate,
          amount: amt,
          merchant: chargeMerchant || null,
          category: chargeCategory,
          notes: chargeNotes || null,
        },
        { currency: chargeCurrency, cardName: card?.name ?? "Credit Card", goal_id: chargeGoalId || null, exclude_from_monthly: chargeExcluded, personal_share_percent: sharePercent, shared_with: sharedWith.trim() || null }
      );
      await refresh();
      setShowAddCharge(false);
      setChargeAmount("");
      setChargeGoalId("");
      setChargeMerchant("");
      setChargeNotes("");
      setChargeExcluded(false);
      setSharePercent(100);
      setSharedWith("");
    } catch (err: unknown) {
      setChargeError(err instanceof Error ? err.message : "Failed to add charge");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCharge = async (id: string) => {
    await confirmAction({
      title: "Delete this charge?",
      description: "It is removed from the card balance and your spending.",
      run: async () => {
        await deleteCreditCardCharge(id);
        await refresh();
        setEditingChargeId(null);
      },
    });
  };

  const canRefund = (charge: CreditCardCharge) => {
    const linked = transactionForCharge(charge);
    return !!linked && (linked.refunded_amount ?? 0) < linked.amount;
  };
  const editingCharge = editingChargeId ? creditCardCharges.find((charge) => charge.id === editingChargeId) : undefined;
  const refundableCharge = editingCharge && canRefund(editingCharge) ? editingCharge : undefined;
  const startRefund = (charge: CreditCardCharge) => {
    const linked = transactionForCharge(charge);
    if (!linked) return;
    openPayModal(charge.card_id);
    setPaySource("credit");
    setPayRefundId(linked.id);
    setPayMode("custom");
    setPayAmount(String(linked.amount - (linked.refunded_amount ?? 0)));
  };

  const startEditCharge = (charge: CreditCardCharge) => {
    setEditingChargeId(charge.id);
    const linked = transactionForCharge(charge);
    setEditChargeExcluded(linked?.exclude_from_monthly ?? false);
    setEditChargeGoalId(linked?.goal_id || "");
    setEditSharePercent(linked?.personal_share_percent ?? 100);
    setEditSharedWith(linked?.shared_with ?? "");
    setEditChargeDate(charge.date);
    setEditChargeAmount(charge.amount.toString());
    setEditChargeMerchant(charge.merchant || "");
    setEditChargeCategory(charge.category || "Other");
    setEditChargeNotes(charge.notes || "");
  };

  const handleSaveEditCharge = async (id: string) => {
    setSaving(true);
    try {
      const amt = parseFloat(editChargeAmount);
      if (isNaN(amt) || amt <= 0) throw new Error("Enter an amount greater than zero.");
      await updateCreditCardCharge(id, {
        date: editChargeDate,
        amount: amt,
        merchant: editChargeMerchant || null,
        category: editChargeCategory,
        notes: editChargeNotes || null,
      });
      const linked = transactions.find(t => t.linked_charge_id === id || t.id === creditCardCharges.find(c => c.id === id)?.linked_transaction_id);
      if (linked) await updateTransaction(linked.id, { goal_id: editChargeGoalId || null, exclude_from_monthly: editChargeExcluded, personal_share_percent: editSharePercent, shared_with: editSharedWith.trim() || null });
      await refresh();
      setEditingChargeId(null);
    } finally {
      setSaving(false);
    }
  };

  const openPayModal = (cardId: string) => {
    setPayCardId(cardId);
    const card = creditCards.find((c) => c.id === cardId);
    setPaySource("account");
    setPayAccountId(card?.linked_account_id || "");
    const bal = cardBalances[cardId] || 0;
    setPayAmount(bal > 0 ? bal.toString() : "");
    setPayMode("full");
    setPayDate(todayEST());
    setPayRefundId("");
    setPayError("");
    setShowPay(true);
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setPayError("");
    const amt = parseFloat(payAmount);
    if (isNaN(amt) || amt <= 0) {
      setPayError("Enter a valid amount");
      return;
    }
    if (paySource === "account" && !payAccountId) {
      setPayError("Select an account to pay from");
      return;
    }
    if (!payCardId) {
      setPayError("No card selected");
      return;
    }
    setSaving(true);
    try {
      validateRefund({ refund_of_transaction_id: paySource === "credit" ? payRefundId : null, amount: amt, date: payDate, card_id: payCardId }, transactions, creditCardPayments, creditCardCharges);
      await createCreditCardPayment({
        card_id: payCardId,
        account_id: paySource === "account" ? payAccountId : null,
        date: payDate,
        amount: amt,
        refund_of_transaction_id: paySource === "credit" ? payRefundId || null : null,
        notes: paySource === "cashback" ? "Cashback redemption" : paySource === "credit" ? "Credit / Refund" : null,
      });
      await refresh();
      setShowPay(false);
    } catch (err: unknown) {
      setPayError(err instanceof Error ? err.message : "Payment failed");
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePayment = async (id: string) => {
    await confirmAction({
      title: "Delete this payment?",
      description: "The card balance goes back up by this amount.",
      run: async () => {
        await deleteCreditCardPayment(id);
        await refresh();
        setEditingPayId(null);
      },
    });
  };

  const handleCCCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    const card = creditCards.find((c) => c.id === ccCorrectionCardId);
    if (!card) return;
    const target = parseFloat(ccCorrectionAmount);
    if (isNaN(target) || target < 0) return;
    const current = cardBalances[card.id] || 0;
    const diff = Math.round((target - current) * 100) / 100;
    if (diff === 0) { setShowCCCorrection(false); return; }

    setSaving(true);
    try {
      if (diff > 0) {
        if (ccCorrectionShowInExpenses) {
          await createLinkedCreditCardCharge(
            { card_id: card.id, date: todayEST(), amount: Math.abs(diff), merchant: null, category: "Other", notes: "Balance correction" },
            { currency: card.currency, cardName: card.name }
          );
        } else {
          await createCreditCardCharge({ card_id: card.id, date: todayEST(), amount: Math.abs(diff), merchant: null, category: null, notes: "Balance correction", linked_transaction_id: null });
        }
      } else {
        await createCreditCardPayment({ card_id: card.id, account_id: null, date: todayEST(), amount: Math.abs(diff), notes: "Balance correction" });
      }
      await refresh();
      setShowCCCorrection(false);
    } finally {
      setSaving(false);
    }
  };

  const startEditPayment = (p: { id: string; date: string; amount: number; account_id: string | null }) => {
    setEditingPayId(p.id);
    setEditPayRefundId(creditCardPayments.find(payment=>payment.id===p.id)?.refund_of_transaction_id || "");
    setEditPayDate(p.date);
    setEditPayAmount(p.amount.toString());
    setEditPayAccountId(p.account_id || "");
  };

  const handleSavePaymentEdit = async (id: string) => {
    setSaving(true);
    try {
      const amt = parseFloat(editPayAmount);
      if (isNaN(amt) || amt <= 0) throw new Error("Enter an amount greater than zero.");
      validateRefund({ id, refund_of_transaction_id: !editPayAccountId ? editPayRefundId : null, amount: amt, date: editPayDate, card_id: creditCardPayments.find(p=>p.id===id)?.card_id }, transactions, creditCardPayments, creditCardCharges);
      await updateCreditCardPayment(id, {
        date: editPayDate,
        amount: amt,
        account_id: editPayAccountId || null,
        refund_of_transaction_id: !editPayAccountId ? editPayRefundId || null : null,
      });
      await refresh();
      setEditingPayId(null);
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

  return (
    <>
      <div data-tour="credit-cards-header">
      <PageHeader
        title="Credit cards" quiet
        description="What you owe on each card, plus purchases, payments, refunds and credits"
        action={
          <div className="flex items-center gap-2">
            {creditCards.length > 0 && (
              <button
                onClick={() => setShowAddCharge(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-border-subtle bg-bg-secondary px-4 py-2 text-sm font-medium text-text-primary transition hover:border-accent-blue/40"
              >
                <ShoppingCart className="h-4 w-4" /> Add charge
              </button>
            )}
            <button
              onClick={() => setShowAddCard(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-accent-purple px-4 py-2 text-sm font-medium text-white shadow-glow transition"
            >
              <Plus className="h-4 w-4" /> Add card
            </button>
          </div>
        }
      />
      <RatesNotice fx={fx} base={baseCurrency} currencies={creditCards.map((x) => x.currency)} />
      </div>

      {/* Stats */}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard
          title={`Owed on cards (≈ ${baseCurrency})`}
          value={m(totalCCDebtBase)}
          subtitle={`${creditCards.filter((c) => !c.archived).length} active cards`}
          icon={<CreditCardIcon className="h-5 w-5" />}
        />
        <StatCard
          title="Paid this month"
          value={m(paidThisMonthBase)}
          subtitle="From bank accounts"
          icon={<Wallet className="h-5 w-5" />}
        />
        <StatCard
          title="Available credit"
          value={m(availableCreditBase)}
          icon={<ShoppingCart className="h-5 w-5" />}
        />
      </div>

      {/* Cards grid */}
      {creditCards.length === 0 ? (
        <EmptyState
          icon={<CreditCardIcon className="h-6 w-6" />}
          title="No credit cards"
          description="Add a credit card to start tracking charges and payments"
          action={
            <button
              onClick={() => setShowAddCard(true)}
              className="rounded-xl bg-accent-purple px-4 py-2 text-sm font-medium text-white shadow-glow transition"
            >
              Add card
            </button>
          }
        />
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={orderedCards.map((c) => c.id)} strategy={rectSortingStrategy}>
        <div className="credit-card-grid mt-8 grid gap-4">
          {orderedCards.map((card) => {
            const bal = cardBalances[card.id] || 0;
            const linkedAcct = accounts.find(
              (a) => a.id === card.linked_account_id
            );
            const utilization =
              card.credit_limit > 0 ? (bal / card.credit_limit) * 100 : 0;
            const isHighUtil = utilization > 75;
            const faceColor = cardColorHex(card.color) ?? "#3a3a3c";
            return (
              <SortableCard key={card.id} id={card.id}>
                {({ Handle }) => (
              <Surface padding="sm" className={cn("flex h-full flex-col", card.archived && "opacity-60")}>
                <div
                  className="card-face relative flex min-h-[148px] gap-4 w-full flex-col justify-between overflow-hidden rounded-[16px] p-4 text-white shadow-e2"
                  style={{
                    backgroundColor: faceColor,
                    backgroundImage: `radial-gradient(100% 120% at 100% 0%, rgba(255,255,255,0.16), transparent 65%), linear-gradient(125deg, color-mix(in srgb, ${faceColor} 66%, black), color-mix(in srgb, ${faceColor} 88%, black) 60%, color-mix(in srgb, ${faceColor} 50%, black))`,
                  }}
                >
                  <div className="flex items-center gap-3">
                    <CompanyMark name={card.name} kind="account" size={32} initial />
                    <div className="min-w-0 flex-1">
                      <h3 className="min-w-0 text-headline font-semibold [overflow-wrap:anywhere]">
                        {card.name}
                      </h3>
                    </div>
                  </div>
                  <div className="flex items-end justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-caption font-medium uppercase tracking-[0.08em] text-white/70">Balance</p>
                      <p className="truncate font-display text-title-2 sm:text-title-1 font-semibold tracking-tight">
                        <Money value={bal} currency={card.currency} />
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      {card.archived ? <span className="rounded-full bg-white/20 px-2 py-0.5 text-caption font-medium">Archived</span> : null}
                      <span className="text-caption font-semibold tracking-[0.08em] text-white/80">{card.currency}</span>
                    </div>
                  </div>
                </div>

                <div className="card-tools mt-2 flex items-center justify-between gap-2 px-1">
                  <p className="min-w-0 text-footnote text-text-secondary [overflow-wrap:anywhere]">
                    {linkedAcct ? `Pays from ${linkedAcct.name}` : "No linked account"}
                  </p>
                  <div className="-mr-1 flex shrink-0 items-center gap-1">
                    <Handle />
                    <Menu
                      trigger={<IconButton size="sm" label={`More for ${card.name}`}><MoreHorizontal /></IconButton>}
                      groups={[
                        [{ label: "Edit card", icon: <Pencil />, onSelect: () => openEditCard(card) }],
                        [{ label: "Delete card", icon: <Trash2 />, destructive: true, onSelect: () => handleDeleteCard(card.id, card.name) }],
                      ]}
                    />
                  </div>
                </div>
                <div className="mt-2 flex-1 px-1">
                  {card.credit_limit > 0 && (
                    <div>
                      <div className="mb-1.5 flex items-center justify-between text-footnote">
                        <span className="text-text-secondary">
                          {utilization.toFixed(0)}% of{" "}
                          {showBalances ? formatMoney(card.credit_limit, card.currency) : HIDDEN_BALANCE} limit
                        </span>
                        {isHighUtil && (
                          <span className="inline-flex items-center gap-1 font-medium text-negative">
                            <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> High
                          </span>
                        )}
                      </div>
                      <Meter value={utilization / 100} tone={isHighUtil ? "negative" : utilization > 30 ? "caution" : "accent"} label={`${utilization.toFixed(0)}% of limit used`} />
                    </div>
                  )}
                  {card.statement_day && card.due_day ? (() => {
                    const st = summarizeStatement({ cardId: card.id, statementDay: card.statement_day, dueDay: card.due_day, today: todayEST(), charges: creditCardCharges, payments: creditCardPayments });
                    const fmt = (d: string) => new Date(d + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });
                    const overdue = st.remainingDue > 0 && st.dueOn < todayEST();
                    return (
                      <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 rounded-tile bg-bg-elevated px-3.5 py-3 text-footnote">
                        <dt className="text-text-secondary">{st.remainingDue > 0 ? `Due ${fmt(st.dueOn)}` : "Statement paid"}</dt>
                        <dd className={`text-right font-semibold tabular-nums ${overdue ? "money-status-negative" : "text-text-primary"}`}>
                          {st.remainingDue > 0 ? (showBalances ? formatMoney(st.remainingDue, card.currency) : HIDDEN_BALANCE) : "✓"}
                          {overdue && " · overdue"}
                        </dd>
                        <dt className="text-text-secondary">Statement {fmt(st.closedOn)}</dt>
                        <dd className="text-right tabular-nums text-text-primary">{showBalances ? formatMoney(st.statementBalance, card.currency) : HIDDEN_BALANCE}</dd>
                        <dt className="text-text-secondary">Next, closes {fmt(st.nextCloseOn)}</dt>
                        <dd className="text-right tabular-nums text-text-primary">{showBalances ? formatMoney(st.newSinceClose, card.currency) : HIDDEN_BALANCE}</dd>
                      </dl>
                    );
                  })() : (
                    <Button variant="link" size="sm" onClick={() => openEditCard(card)} className="mt-3">
                      Add statement and due dates
                    </Button>
                  )}
                </div>

                <div className="mt-4 flex gap-2 px-1 pb-1">
                  <Button variant="accent" size="sm" className="flex-1" onClick={() => openPayModal(card.id)} disabled={bal <= 0}>
                    <DollarSign /> Pay
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="flex-1"
                    onClick={() => {
                      setChargeCardId(card.id);
                      setShowAddCharge(true);
                    }}
                  >
                    <ShoppingCart /> Charge
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-text-secondary"
                    onClick={() => {
                      setCcCorrectionCardId(card.id);
                      setCcCorrectionAmount(bal.toFixed(2));
                      setCcCorrectionShowInExpenses(false);
                      setShowCCCorrection(true);
                    }}
                  >
                    <Scale /> Correct
                  </Button>
                </div>
              </Surface>
                )}
              </SortableCard>
            );
          })}
        </div>
          </SortableContext>
        </DndContext>
      )}

      {/* Recent charges table */}
      {creditCardCharges.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-text-primary">
            <ShoppingCart className="h-4 w-4 text-text-tertiary" />
            Recent charges
          </h2>
          <div className="activity-filters mb-3 flex flex-wrap items-center gap-3">
            <Filter className="h-4 w-4 text-text-secondary" />
            <select
              aria-label="Filter purchases by card"
              value={filterChargeCard}
              onChange={(e) => setFilterChargeCard(e.target.value)}
              className="rounded-xl border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary outline-none focus:border-accent-purple"
            >
              <option value="">All cards</option>
              {creditCards.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select
              aria-label="Filter purchases by category"
              value={filterChargeCategory}
              onChange={(e) => setFilterChargeCategory(e.target.value)}
              className="rounded-xl border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary outline-none focus:border-accent-purple"
            >
              <option value="">All categories</option>
              {chargeCategories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              aria-label="Filter by month"
              value={filterChargeMonth}
              onChange={(e) => setFilterChargeMonth(e.target.value)}
              className="rounded-xl border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary outline-none focus:border-accent-purple"
            >
              <option value="">All months</option>
              {chargeMonths.map((m) => (
                <option key={m} value={m}>{format(new Date(m + "-01T00:00:00"), "MMMM yyyy")}</option>
              ))}
            </select>
            {(filterChargeCard || filterChargeCategory || filterChargeMonth) && (
              <button
                onClick={() => { setFilterChargeCard(""); setFilterChargeCategory(""); setFilterChargeMonth(""); }}
                className="text-xs text-accent-blue hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>

          {sortedCharges.length === 0 ? (
            <p className="rounded-2xl border border-border-subtle bg-bg-secondary px-6 py-8 text-center text-sm text-text-secondary">
              No charges match the selected filters.
            </p>
          ) : (
          <div className="overflow-x-auto rounded-2xl border border-border-subtle">
            <PagedList key={JSON.stringify(["purchases", filterChargeCard, filterChargeCategory, filterChargeMonth, sortKey, sortDir])} count={sortedCharges.length} label="purchases">{limit => (
          <table className="money-ledger-list card-activity w-full min-w-[500px] text-sm [&_th]:whitespace-nowrap [&_td]:whitespace-nowrap">
              <thead>
                <tr className="border-b border-border-subtle bg-bg-secondary">
                  <th
                    className="cursor-pointer select-none px-4 py-3 text-left text-xs font-medium text-text-secondary hover:text-text-primary max-w-[180px]"
                    onClick={() => toggleSort("merchant")}
                  >
                    Merchant
                    <SortIcon col="merchant" />
                  </th>
                  <th
                    className="cursor-pointer select-none px-4 py-3 text-left text-xs font-medium text-text-secondary hover:text-text-primary"
                    onClick={() => toggleSort("date")}
                  >
                    Date
                    <SortIcon col="date" />
                  </th>
                  <th
                    className="cursor-pointer select-none px-4 py-3 text-left text-xs font-medium text-text-secondary hover:text-text-primary"
                    onClick={() => toggleSort("card")}
                  >
                    Card
                    <SortIcon col="card" />
                  </th>

                  <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary">
                    Category
                  </th>
                  <th
                    className="cursor-pointer select-none px-4 py-3 text-right text-xs font-medium text-text-secondary hover:text-text-primary"
                    onClick={() => toggleSort("amount")}
                  >
                    Amount
                    <SortIcon col="amount" />
                  </th>
                  {showCCBalance && (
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
                {sortedCharges.slice(0, limit).map((charge) => {
                  const card = creditCards.find(
                    (c) => c.id === charge.card_id
                  );
                  const linkedTransaction = transactionForCharge(charge);
                  const note = displayNote(charge.notes, card?.name);

                  return (
                    <tr
                      key={charge.id}
                      className="border-b border-border-subtle last:border-0 hover:bg-bg-elevated/50"
                    >
                      <PhoneRow
                        action="Edit charge"
                        onOpen={() => startEditCharge(charge)}
                        mark={<CompanyMark name={charge.merchant} size={36} initial />}
                        title={charge.merchant || charge.category || "Charge"}
                        meta={metaLine(shortDate(charge.date), charge.category, card?.name, note)}
                        amount={showBalances ? formatMoney(charge.amount, card?.currency ?? baseCurrency) : HIDDEN_BALANCE}
                        detail={showCCBalance && showBalances && ccRunningBalances[charge.id] != null && `Balance ${formatMoney(ccRunningBalances[charge.id], card?.currency ?? baseCurrency)}`}
                        tags={(linkedTransaction?.exclude_from_monthly || (linkedTransaction?.refunded_amount ?? 0) > 0 || (linkedTransaction?.personal_share_percent ?? 100) < 100) && <>
                          {linkedTransaction?.exclude_from_monthly && <RowTag tone="caution">Excluded</RowTag>}
                          {(linkedTransaction?.refunded_amount ?? 0) > 0 && <RowTag>Refunded {showBalances ? formatMoney(linkedTransaction!.refunded_amount!, linkedTransaction!.currency) : HIDDEN_BALANCE}</RowTag>}
                          {(linkedTransaction?.personal_share_percent ?? 100) < 100 && <RowTag>Shared{linkedTransaction!.shared_with ? ` with ${linkedTransaction!.shared_with}` : ""} · {linkedTransaction!.personal_share_percent}% yours</RowTag>}
                        </>}
                      />
                      <td className="px-4 py-3 text-text-secondary" data-field="merchant">
                        {(
                          <div className="flex max-w-[210px] items-start gap-2">
                            <CompanyMark name={charge.merchant} size={26} initial />
                            <span className="block min-w-0 flex-1">
                              <span className="block truncate text-text-primary" title={charge.merchant || undefined}>{charge.merchant || "—"}</span>
                              {note && <span className="block truncate text-xs text-text-secondary" title={note}>{note}</span>}
                              {linkedTransaction && (linkedTransaction.personal_share_percent ?? 100) < 100 && <span className="mt-1 block whitespace-normal text-xs text-text-secondary">Shared{linkedTransaction.shared_with ? ` with ${linkedTransaction.shared_with}` : ""} · {linkedTransaction.personal_share_percent}% yours</span>}
                              {(linkedTransaction?.refunded_amount ?? 0) > 0 && <span className="mt-1 block text-xs text-text-secondary">Refunded {formatMoney(linkedTransaction!.refunded_amount!, linkedTransaction!.currency)}</span>}
                              {linkedTransaction?.exclude_from_monthly && <span className="inline-flex rounded bg-caution/20 px-1.5 py-0.5 text-xs font-semibold text-caution">Excluded</span>}

                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-text-primary" data-field="date">
                        {(
                          format(new Date(charge.date + "T00:00:00"), "MMM d, yyyy")
                        )}
                      </td>
                      <td className="px-4 py-3 text-text-primary" data-field="account">
                        <span className="block max-w-[130px] truncate" title={card?.name || undefined}>{card?.name || "—"}</span>
                      </td>

                      <td className="px-4 py-3 text-text-secondary" data-field="category">
                        {(
                          charge.category || "—"
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-text-primary" data-field="amount">
                        {(
                          showBalances
                            ? formatMoney(charge.amount, card?.currency ?? baseCurrency)
                            : HIDDEN_BALANCE
                        )}
                      </td>
                      {showCCBalance && (
                        <td className="px-4 py-3 text-right font-semibold text-text-primary" data-field="balance">
                          {showBalances && ccRunningBalances[charge.id] != null
                            ? formatMoney(ccRunningBalances[charge.id], card?.currency ?? baseCurrency)
                            : showBalances ? "—" : HIDDEN_BALANCE}
                        </td>
                      )}
                      <td className="px-4 py-3 text-right" data-field="actions">
                        {(
                          <div className="flex items-center justify-end gap-1">
                            {canRefund(charge) && <button aria-label="Refund charge" onClick={() => startRefund(charge)} className="rounded-lg px-2 py-1 text-xs font-medium text-accent-blue hover:bg-accent-blue/10">Refund</button>}
                            <button
                              aria-label="Edit charge"
                              onClick={() => startEditCharge(charge)}
                              className="rounded-lg p-1 text-text-secondary hover:bg-accent-blue/10 hover:text-accent-blue"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              aria-label="Delete charge"
                              onClick={() => handleDeleteCharge(charge.id)}
                              className="rounded-lg p-1 text-text-secondary hover:bg-negative/10 hover:text-negative"
                            >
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
        </section>
      )}

      {/* Recent payments table */}
      {creditCardPayments.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-text-primary">
            <DollarSign className="h-4 w-4 text-text-tertiary" />
            Payment history
          </h2>
          <div className="activity-filters mb-3 flex flex-wrap items-center gap-3">
            <Filter className="h-4 w-4 text-text-secondary" />
            <select
              aria-label="Filter payments by card"
              value={filterPayCard}
              onChange={(e) => setFilterPayCard(e.target.value)}
              className="rounded-xl border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary outline-none focus:border-accent-purple"
            >
              <option value="">All cards</option>
              {creditCards.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select
              aria-label="Filter payments by source"
              value={filterPayAccount}
              onChange={(e) => setFilterPayAccount(e.target.value)}
              className="rounded-xl border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary outline-none focus:border-accent-purple"
            >
              <option value="">All sources</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
              <option value="cashback">Cashback</option>
              <option value="credit">Credit / Refund</option>
              <option value="correction">Balance correction</option>
              <option value="other">Other adjustment</option>
            </select>
            <select
              aria-label="Filter payments by month"
              value={filterPayMonth}
              onChange={(e) => setFilterPayMonth(e.target.value)}
              className="rounded-xl border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary outline-none focus:border-accent-purple"
            >
              <option value="">All months</option>
              {paymentMonths.map((m) => (
                <option key={m} value={m}>{format(new Date(m + "-01T00:00:00"), "MMMM yyyy")}</option>
              ))}
            </select>
            {(filterPayCard || filterPayAccount || filterPayMonth) && (
              <button
                onClick={() => { setFilterPayCard(""); setFilterPayAccount(""); setFilterPayMonth(""); }}
                className="text-xs text-accent-blue hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>
          {filteredPayments.length === 0 ? (
            <p className="rounded-2xl border border-border-subtle bg-bg-secondary px-6 py-8 text-center text-sm text-text-secondary">
              No payments match the selected filters.
            </p>
          ) : (
          <div className="overflow-x-auto rounded-2xl border border-border-subtle">
            <PagedList key={JSON.stringify(["payments", filterPayCard, filterPayAccount, filterPayMonth])} count={filteredPayments.length} label="payments">{limit => (
          <table className="money-ledger-list card-activity w-full min-w-[500px] text-sm [&_th]:whitespace-nowrap [&_td]:whitespace-nowrap">
              <thead>
                <tr className="border-b border-border-subtle bg-bg-secondary">
                  <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary">
                    Date
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary">
                    Card
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary">
                    Paid From
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-text-secondary">
                    Amount
                  </th>
                  {showPayBalance && (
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
                {filteredPayments.slice(0, limit).map((payment) => {
                  const card = creditCards.find(
                    (c) => c.id === payment.card_id
                  );
                  const acct = accounts.find(
                    (a) => a.id === payment.account_id
                  );
                  const paymentSource = getCreditCardPaymentSource(payment);

                  return (
                    <tr
                      key={payment.id}
                      className="border-b border-border-subtle last:border-0 hover:bg-bg-elevated/50"
                    >
                      <PhoneRow
                        action="Edit payment"
                        onOpen={() => startEditPayment(payment)}
                        mark={<CompanyMark name={card?.name} kind="account" size={36} initial />}
                        title={card?.name || "Card payment"}
                        meta={metaLine(shortDate(payment.date), payment.account_id ? `From ${acct?.name ?? "an account"}` : PAYMENT_SOURCE_LABELS[paymentSource])}
                        amount={showBalances ? formatMoney(payment.amount, card?.currency ?? baseCurrency) : HIDDEN_BALANCE}
                        detail={showPayBalance && showBalances && payRunningBalances[payment.id] != null && `Balance ${formatMoney(payRunningBalances[payment.id], card?.currency ?? baseCurrency)}`}
                      />
                      <td className="px-4 py-3 text-text-primary" data-field="date">
                        {format(new Date(payment.date + "T00:00:00"), "MMM d, yyyy")}
                      </td>
                      <td className="px-4 py-3 text-text-primary" data-field="merchant">
                        <span className="flex max-w-[180px] items-start gap-2">
                          <CompanyMark name={card?.name} kind="account" size={26} initial />
                          <span className="min-w-0 truncate" title={card?.name || undefined}>{card?.name || "—"}</span>
                        </span>
                      </td>
                      <td className="px-4 py-3 text-text-secondary" data-field="account">
                        {payment.account_id ? (
                          <span className="block max-w-[130px] truncate" title={acct?.name || undefined}>{acct?.name || "—"}</span>
                        ) : (
                          <span className="inline-flex rounded-full bg-bg-elevated px-2 py-0.5 text-xs font-medium text-text-secondary">{PAYMENT_SOURCE_LABELS[paymentSource]}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-text-primary" data-field="amount">
                        {showBalances
                          ? formatMoney(payment.amount, card?.currency ?? baseCurrency)
                          : HIDDEN_BALANCE}
                      </td>
                      {showPayBalance && (
                        <td className="px-4 py-3 text-right font-semibold text-text-primary" data-field="balance">
                          {showBalances && payRunningBalances[payment.id] != null
                            ? formatMoney(payRunningBalances[payment.id], card?.currency ?? baseCurrency)
                            : showBalances ? "—" : HIDDEN_BALANCE}
                        </td>
                      )}
                      <td className="px-4 py-3 text-right" data-field="actions">
                        {(
                          <div className="flex items-center justify-end gap-1">
                            <button aria-label="Edit payment" onClick={() => startEditPayment(payment)}
                              className="rounded-lg p-1 text-text-secondary hover:bg-accent-blue/10 hover:text-accent-blue"><Pencil className="h-4 w-4" /></button>
                            <button onClick={() => handleDeletePayment(payment.id)}
                              className="rounded-lg p-1 text-text-secondary hover:bg-negative/10 hover:text-negative" aria-label="Delete" title="Delete"><Trash2 className="h-4 w-4" /></button>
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
        </section>
      )}

      {/* Add Card Modal */}
      <TransactionEditDialog open={!!editingChargeId} title="Edit charge" saving={saving} onClose={() => setEditingChargeId(null)} onSave={async () => {if (editingChargeId) await handleSaveEditCharge(editingChargeId);}}
        deleteLabel="Delete charge"
        onDelete={async () => {if (editingChargeId) await handleDeleteCharge(editingChargeId);}}
        actions={refundableCharge ? [{ label: "Record a refund", icon: <Undo2 aria-hidden />, onSelect: () => { setEditingChargeId(null); startRefund(refundableCharge); } }] : []}>
        <div className="grid gap-5 sm:grid-cols-2"><DateField value={editChargeDate} onChange={setEditChargeDate} /><AmountField value={editChargeAmount} onChange={setEditChargeAmount} currency={(creditCards.find(card => card.id === creditCardCharges.find(charge => charge.id === editingChargeId)?.card_id)?.currency || baseCurrency) as CurrencyCode} /><EditField label="Category"><select aria-label="Category" value={editChargeCategory} onChange={event => setEditChargeCategory(event.target.value)}>{!chargeCategories.includes(editChargeCategory) && <option value={editChargeCategory}>{editChargeCategory}</option>}{chargeCategories.map(value => <option key={value} value={value}>{value}</option>)}</select></EditField><EditField label="Card"><div className="money-input flex items-center text-text-secondary" aria-readonly="true">{creditCards.find(card => card.id === creditCardCharges.find(charge => charge.id === editingChargeId)?.card_id)?.name || "Credit card"}</div></EditField></div>
        <EditField label="Merchant"><MerchantInput value={editChargeMerchant} onChange={setEditChargeMerchant} records={merchantHistory} /></EditField>
        <EditField label="Notes"><textarea aria-label="Notes" rows={2} placeholder="Add a note…" value={editChargeNotes} onChange={event => setEditChargeNotes(event.target.value)} /></EditField>
        {transactions.some(tx => tx.linked_charge_id === editingChargeId || tx.id === creditCardCharges.find(charge => charge.id === editingChargeId)?.linked_transaction_id) && <OptionGroup title="Options">
          <ExpenseShare percent={editSharePercent} onPercentChange={setEditSharePercent} sharedWith={editSharedWith} onSharedWithChange={setEditSharedWith} amount={Number(editChargeAmount)} currency={creditCards.find(card => card.id === creditCardCharges.find(charge => charge.id === editingChargeId)?.card_id)?.currency || baseCurrency} excluded={editChargeExcluded} />
          <MonthlyExclusion checked={editChargeExcluded} onChange={setEditChargeExcluded} />
          <GoalOption value={editChargeGoalId} onChange={setEditChargeGoalId} goals={goals} />
        </OptionGroup>}
      </TransactionEditDialog>
      <TransactionEditDialog open={!!editingPayId} title="Edit payment" saving={saving} onClose={()=>setEditingPayId(null)} onSave={async()=>{if(editingPayId) await handleSavePaymentEdit(editingPayId);}}
        deleteLabel="Delete payment"
        onDelete={async()=>{if(editingPayId) await handleDeletePayment(editingPayId);}}>
<div className="grid gap-5 sm:grid-cols-2">
<DateField value={editPayDate} onChange={setEditPayDate} />
<EditField label="Amount"><input aria-label="Amount" required type="number" min="0.01" step="0.01" value={editPayAmount} onChange={event=>setEditPayAmount(event.target.value)} /></EditField>
</div><EditField label="Paid from"><select aria-label="Paid from" value={editPayAccountId} onChange={event=>setEditPayAccountId(event.target.value)}><option value="">Credit / refund</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}</select></EditField>
{!editPayAccountId && <RefundExpensePicker required={false} transactions={transactions.filter(t=>creditCardCharges.some(c=>c.card_id===creditCardPayments.find(p=>p.id===editingPayId)?.card_id && (c.id===t.linked_charge_id || c.linked_transaction_id===t.id)))} value={editPayRefundId} onChange={setEditPayRefundId} currency={creditCards.find(c=>c.id===creditCardPayments.find(p=>p.id===editingPayId)?.card_id)?.currency || baseCurrency} amount={Number(editPayAmount)} restoredAmount={creditCardPayments.find(p=>p.id===editingPayId)?.refund_of_transaction_id === editPayRefundId ? creditCardPayments.find(p=>p.id===editingPayId)?.amount : 0} />}
</TransactionEditDialog>
      <Modal
        open={showAddCard}
        onClose={() => setShowAddCard(false)}
        title="Add credit card"
      >
        <form onSubmit={handleAddCard} className="space-y-4">
          <div>
            <label className="money-label" htmlFor="credit-cards-field-1">
              Card name
            </label>
            <input
              type="text"
              value={cardName}
              onChange={(e) => setCardName(e.target.value)}
              placeholder="e.g., Visa Gold"
              className="money-input" id="credit-cards-field-1"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="money-label" htmlFor="credit-cards-field-2">
                Currency
              </label>
              <select
                value={cardCurrency}
                onChange={(e) =>
                  setCardCurrency(e.target.value as CurrencyCode)
                }
                className="money-input" id="credit-cards-field-2"
              >
                <option value="CAD">CAD</option>
                <option value="USD">USD</option>
                <option value="EGP">EGP</option>
              </select>
            </div>
            <div>
              <label className="money-label" htmlFor="credit-cards-field-3">
                Credit limit
              </label>
              <input
                type="number"
                step="0.01"
                value={cardLimit}
                onChange={(e) => setCardLimit(e.target.value)}
                placeholder="0.00"
                className="money-input" id="credit-cards-field-3"
              />
            </div>
          </div>
          <CycleFields idPrefix="new-card" statementDay={cardStatementDay} dueDay={cardDueDay} onStatementDay={setCardStatementDay} onDueDay={setCardDueDay} />
          <div>
            <label className="money-label" htmlFor="credit-cards-field-4">
              Linked Account (payments come from here)
            </label>
            <select
              value={cardLinkedAccount}
              onChange={(e) => setCardLinkedAccount(e.target.value)}
              className="money-input" id="credit-cards-field-4"
            >
              <option value="">None</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
                </option>
              ))}
            </select>
          </div>
          {cardError && (
            <p className="rounded-lg bg-negative/10 px-3 py-2 text-xs text-negative">
              {cardError}
            </p>
          )}
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowAddCard(false)}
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

      {/* Edit Card Modal */}
      <Modal
        open={editCard !== null}
        onClose={() => setEditCard(null)}
        title="Edit credit card"
      >
        <form onSubmit={handleEditCard} className="space-y-4">
          <div>
            <label className="money-label" htmlFor="credit-cards-field-5">
              Card name
            </label>
            <input
              type="text"
              value={editCardName}
              onChange={(e) => setEditCardName(e.target.value)}
              className="money-input" id="credit-cards-field-5"
            />
          </div>
          <div>
            <label className="money-label" htmlFor="credit-cards-field-aliases">Other names in captures</label>
            <input
              type="text"
              value={editCardAliases}
              onChange={(e) => setEditCardAliases(e.target.value)}
              placeholder="e.g. TD debit, Wealthsimple VIP"
              className="money-input" id="credit-cards-field-aliases"
            />
            <p className="mt-1 text-xs text-text-secondary">Separate with commas. A capture that says one of these picks this one.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="money-label" htmlFor="credit-cards-field-6">
                Currency
              </label>
              <select
                value={editCardCurrency}
                onChange={(e) =>
                  setEditCardCurrency(e.target.value as CurrencyCode)
                }
                className="money-input" id="credit-cards-field-6"
              >
                <option value="CAD">CAD</option>
                <option value="USD">USD</option>
                <option value="EGP">EGP</option>
              </select>
            </div>
            <div>
              <label className="money-label" htmlFor="credit-cards-field-7">
                Credit limit
              </label>
              <input
                type="number"
                step="0.01"
                value={editCardLimit}
                onChange={(e) => setEditCardLimit(e.target.value)}
                className="money-input" id="credit-cards-field-7"
              />
            </div>
          </div>
          <CycleFields idPrefix="edit-card" statementDay={editStatementDay} dueDay={editDueDay} onStatementDay={setEditStatementDay} onDueDay={setEditDueDay} />
          <div>
            <label className="money-label" htmlFor="credit-cards-field-8">
              Linked account
            </label>
            <select
              value={editCardLinkedAccount}
              onChange={(e) => setEditCardLinkedAccount(e.target.value)}
              className="money-input" id="credit-cards-field-8"
            >
              <option value="">None</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="money-label">
              Color
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setEditCardColor(null)}
                aria-label="Default color"
                className={`h-7 w-7 rounded-full border border-border-subtle bg-bg-elevated text-xs text-text-secondary transition hover:border-accent-purple ${editCardColor === null ? "ring-2 ring-accent-purple ring-offset-2 ring-offset-bg-secondary" : ""}`}
              >
                –
              </button>
              {CARD_COLORS.map((c) => (
                <button
                  key={c.slug}
                  type="button"
                  onClick={() => setEditCardColor(c.slug)}
                  aria-label={c.slug}
                  className={`h-7 w-7 rounded-full ${c.swatch} transition ${editCardColor === c.slug ? "ring-2 ring-accent-purple ring-offset-2 ring-offset-bg-secondary" : ""}`}
                />
              ))}
            </div>
          </div>
          <label className="flex items-center gap-3 cursor-pointer">
            <label className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center"><input type="checkbox" aria-label="Archived" checked={editCardArchived} onChange={event => setEditCardArchived(event.target.checked)} className="h-4 w-4 accent-[var(--accent-blue)]" /></label>
            <span className="text-sm text-text-primary">Archive (sort to bottom)</span>
          </label>
          {editCardError && (
            <p className="rounded-lg bg-negative/10 px-3 py-2 text-xs text-negative">
              {editCardError}
            </p>
          )}
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => setEditCard(null)}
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

      {/* Add Charge Modal */}
      <Modal
        open={showAddCharge}
        onClose={() => setShowAddCharge(false)}
        title="Add charge"
      >
        <form onSubmit={handleAddCharge} className="space-y-4">
          <AmountField id="credit-cards-field-11" value={chargeAmount} onChange={setChargeAmount} currency={(creditCards.find((c) => c.id === chargeCardId)?.currency ?? baseCurrency) as CurrencyCode} />
          <DateField id="credit-cards-field-9" value={chargeDate} onChange={setChargeDate} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="money-label" htmlFor="credit-cards-field-10">
                Card
              </label>
              <select
                value={chargeCardId}
                onChange={(e) => setChargeCardId(e.target.value)}
                className="money-input" id="credit-cards-field-10"
              >
                <option value="">Select card…</option>
                {creditCards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.currency})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="money-label" htmlFor="credit-cards-field-12">
                Category
              </label>
              <select
                value={chargeCategory}
                onChange={(e) => setChargeCategory(e.target.value)}
                className="money-input" id="credit-cards-field-12"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="money-label">
              Merchant
            </label>
            <MerchantInput id="charge-merchant" value={chargeMerchant} onChange={setChargeMerchant} records={merchantHistory} onSelectCategory={value => { if (categories.includes(value)) setChargeCategory(value); }} onNewMerchant={value => autoCategorize(value, chargeNotes)} />
            <p aria-live="polite" className="mt-1 min-h-4 text-xs text-accent-purple">{autoCategorizePending ? "Suggesting category…" : ""}</p>
          </div>
          <div>
            <label className="money-label">
              Notes <span className="text-text-secondary/50">(optional)</span>
            </label>
            <input
              id="charge-notes"
              aria-label="Notes"
              type="text"
              value={chargeNotes}
              onChange={(e) => setChargeNotes(e.target.value)}
              onBlur={(e) => {
                const merchantEl = document.getElementById("charge-merchant") as HTMLInputElement | null;
                autoCategorize(merchantEl?.value || "", e.target.value);
              }}
              placeholder="Add a note..."
              className="money-input"
            />
          </div>
          <OptionGroup title="Options">
            <ExpenseShare percent={sharePercent} onPercentChange={setSharePercent} sharedWith={sharedWith} onSharedWithChange={setSharedWith} amount={Number(chargeAmount)} currency={creditCards.find(card => card.id === chargeCardId)?.currency || baseCurrency} excluded={chargeExcluded} />
            <MonthlyExclusion checked={chargeExcluded} onChange={setChargeExcluded} />
            <GoalOption value={chargeGoalId} onChange={setChargeGoalId} goals={goals} />
          </OptionGroup>
          {chargeError && (
            <p className="rounded-lg bg-negative/10 px-3 py-2 text-xs text-negative">
              {chargeError}
            </p>
          )}
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowAddCharge(false)}
              className="money-secondary-action flex-1 min-h-11 rounded-[10px] px-4 text-sm font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || creditCards.length === 0}
              className="money-primary-action flex flex-1 min-h-11 items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-medium disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Add charge
            </button>
          </div>
        </form>
      </Modal>

      {/* Pay Card Modal */}
      <Modal
        open={showPay}
        onClose={() => setShowPay(false)}
        title={paySource === "credit" ? "Credit Card Credit / Refund" : "Pay credit card"}
      >
        <form onSubmit={handlePay} className="space-y-4">
          {(() => {
            const card = creditCards.find((c) => c.id === payCardId);
            const bal = cardBalances[payCardId] || 0;
            return (
              <>
                <div className="rounded-xl border border-border-subtle bg-bg-elevated p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-text-secondary">
                      {card?.name || "Card"}
                    </span>
                    <span className="text-lg font-semibold text-text-primary">
                      {showBalances
                        ? formatMoney(bal, card?.currency ?? baseCurrency)
                        : HIDDEN_BALANCE}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-text-secondary">
                    Current balance
                  </p>
                </div>

                <div className="min-w-0">
                  <label className="money-label" htmlFor="credit-cards-field-13">
                    Date
                  </label>
                  <input
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full max-w-full rounded-xl border border-border-subtle bg-bg-elevated px-4 py-2.5 text-sm text-text-primary outline-none focus:border-accent-purple [&::-webkit-datetime-edit]:min-w-0" id="credit-cards-field-13"
                  />
                </div>

                <div>
                  <label className="money-label">
                    Pay from
                  </label>
                  <div className="flex gap-2 mb-2">
                    <button
                      type="button"
                      onClick={() => setPaySource("account")}
                      className={`flex-1 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                        paySource === "account"
                          ? "border-accent-purple bg-accent-purple/10 text-accent-purple"
                          : "border-border-subtle text-text-secondary hover:border-accent-blue/40"
                      }`}
                    >
                      Account
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaySource("cashback")}
                      className={`flex-1 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                        paySource === "cashback"
                          ? "border-accent-purple bg-accent-purple/10 text-accent-purple"
                          : "border-border-subtle text-text-secondary hover:border-accent-blue/40"
                      }`}
                    >
                      Cashback
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaySource("credit")}
                      className={`flex-1 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                        paySource === "credit"
                          ? "border-accent-purple bg-accent-purple/10 text-accent-purple"
                          : "border-border-subtle text-text-secondary hover:border-accent-blue/40"
                      }`}
                    >
                      Credit / Refund
                    </button>
                  </div>
                  {paySource === "credit" && <RefundExpensePicker required={false} transactions={transactions.filter(t=>creditCardCharges.some(c=>c.card_id===payCardId && (c.id===t.linked_charge_id || c.linked_transaction_id===t.id)))} value={payRefundId} onChange={id=>{setPayRefundId(id); if(id) {const tx=transactions.find(t=>t.id===id)!; setPayAmount(String(Math.max(0,tx.amount-(tx.refunded_amount??0)))); setPayMode("custom");}}} currency={creditCards.find(c=>c.id===payCardId)?.currency || baseCurrency} amount={Number(payAmount)} />}
                  {paySource === "account" && (
                    <select
                      value={payAccountId}
                      onChange={(e) => setPayAccountId(e.target.value)}
                      className="money-input"
                    >
                      <option value="">Select account…</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.currency}) —{" "}
                          {showBalances
                            ? formatMoney(balances[a.id] || 0, a.currency)
                            : HIDDEN_BALANCE}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label className="money-label">
                    Payment amount
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPayMode("full");
                        setPayAmount(bal.toString());
                      }}
                      className={`flex-1 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                        payMode === "full"
                          ? "border-accent-purple bg-accent-purple/10 text-accent-purple"
                          : "border-border-subtle text-text-secondary hover:border-accent-blue/40"
                      }`}
                    >
                      Full balance
                    </button>
                    {(() => {
                      const pc = creditCards.find((c) => c.id === payCardId);
                      if (!pc?.statement_day || !pc.due_day) return null;
                      const due = summarizeStatement({ cardId: pc.id, statementDay: pc.statement_day, dueDay: pc.due_day, today: todayEST(), charges: creditCardCharges, payments: creditCardPayments }).remainingDue;
                      if (due <= 0) return null;
                      return (
                        <button
                          type="button"
                          onClick={() => { setPayMode("statement"); setPayAmount(due.toString()); }}
                          className={`flex-1 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                            payMode === "statement"
                              ? "border-accent-purple bg-accent-purple/10 text-accent-purple"
                              : "border-border-subtle text-text-secondary hover:border-accent-blue/40"
                          }`}
                        >
                          Statement {formatMoney(due, pc.currency)}
                        </button>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => {
                        setPayMode("custom");
                        setPayAmount("");
                      }}
                      className={`flex-1 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                        payMode === "custom"
                          ? "border-accent-purple bg-accent-purple/10 text-accent-purple"
                          : "border-border-subtle text-text-secondary hover:border-accent-blue/40"
                      }`}
                    >
                      Custom amount
                    </button>
                  </div>
                  {payMode === "custom" && (
                    <input
                      type="number"
                      step="0.01"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      placeholder="0.00"
                      className="mt-2 w-full rounded-xl border border-border-subtle bg-bg-elevated px-4 py-2.5 text-sm text-text-primary outline-none focus:border-accent-purple"
                    />
                  )}
                </div>
              </>
            );
          })()}
          {payError && (
            <p className="rounded-lg bg-negative/10 px-3 py-2 text-xs text-negative">
              {payError}
            </p>
          )}
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowPay(false)}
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
              {paySource === "credit" ? "Save credit / refund" : "Pay"}
            </button>
          </div>
        </form>
      </Modal>

      {/* CC Balance Correction Modal */}
      <Modal open={showCCCorrection} onClose={() => setShowCCCorrection(false)} title="Correct card balance">
        <form onSubmit={handleCCCorrection} className="space-y-4">
          {(() => {
            const card = creditCards.find((c) => c.id === ccCorrectionCardId);
            if (!card) return null;
            const current = cardBalances[card.id] || 0;
            const target = parseFloat(ccCorrectionAmount);
            const diff = !isNaN(target) ? Math.round((target - current) * 100) / 100 : 0;
            return (
              <>
                <div className="rounded-xl border border-border-subtle bg-bg-elevated p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-text-secondary">{card.name}</span>
                    <span className="text-lg font-semibold text-text-primary">{showBalances ? formatMoney(current, card.currency) : HIDDEN_BALANCE}</span>
                  </div>
                  <p className="mt-1 text-xs text-text-secondary">Current computed balance</p>
                </div>
                <div>
                  <label className="money-label" htmlFor="credit-cards-field-14">Actual balance ({card.currency})</label>
                  <input type="number" step="0.01" min="0" value={ccCorrectionAmount} onChange={(e) => setCcCorrectionAmount(e.target.value)} placeholder={current.toFixed(2)}
                    className="money-input" id="credit-cards-field-14" />
                </div>
                {ccCorrectionAmount && !isNaN(target) && diff !== 0 && (
                  <>
                    <div className={`rounded-xl border px-3 py-2 text-xs ${diff > 0 ? "border-negative/30 bg-negative/5 text-negative" : "border-positive/30 bg-positive/5 text-positive"}`}>
                      Adjustment: {diff > 0 ? "+" : ""}{formatMoney(diff, card.currency)} {diff > 0 ? "(adds charge)" : "(adds credit)"}
                    </div>
                    {diff > 0 && (
                      <label className="flex items-center gap-2 text-xs text-text-secondary">
                        <input type="checkbox" checked={ccCorrectionShowInExpenses} onChange={(e) => setCcCorrectionShowInExpenses(e.target.checked)} className="rounded border-border-subtle accent-accent-purple" />
                        Show in expenses
                      </label>
                    )}
                  </>
                )}
              </>
            );
          })()}
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={() => setShowCCCorrection(false)} className="money-secondary-action flex-1 min-h-11 rounded-[10px] px-4 text-sm font-medium">Cancel</button>
            <button type="submit" disabled={saving} className="money-primary-action flex flex-1 min-h-11 items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-medium disabled:opacity-60">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Correct
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}

const dayOrNull = (v: string) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : null;
};

function CycleFields({ idPrefix, statementDay, dueDay, onStatementDay, onDueDay }: {
  idPrefix: string;
  statementDay: string;
  dueDay: string;
  onStatementDay: (v: string) => void;
  onDueDay: (v: string) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <label className="money-label" htmlFor={`${idPrefix}-statement`}>Statement closes on day</label>
        <input id={`${idPrefix}-statement`} type="number" min={1} max={31} inputMode="numeric" value={statementDay} onChange={(e) => onStatementDay(e.target.value)} placeholder="e.g. 15" className="money-input" />
      </div>
      <div>
        <label className="money-label" htmlFor={`${idPrefix}-due`}>Payment due on day</label>
        <input id={`${idPrefix}-due`} type="number" min={1} max={31} inputMode="numeric" value={dueDay} onChange={(e) => onDueDay(e.target.value)} placeholder="e.g. 8" className="money-input" />
      </div>
      <p className="text-xs text-text-secondary sm:col-span-2">Optional. Shows what&apos;s due on the last statement and when.</p>
    </div>
  );
}
