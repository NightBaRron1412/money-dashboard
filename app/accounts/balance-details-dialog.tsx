"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import type { Account, AccountBalanceDetails, CurrencyCode } from "@/lib/money/database.types";
import { updateAccount } from "@/lib/money/queries";
import { formatMoney, Modal } from "../components/money-ui";

const num = (v: string) => (v.trim() === "" ? null : Number(v));

/**
 * Records what the bank or broker app shows today, without touching the ledger.
 * Available balance is tied to today's posted balance so it expires on its own
 * once new activity posts.
 */
export function BalanceDetailsDialog({
  account,
  postedBalance,
  today,
  onClose,
  onSaved,
}: {
  account: Account | null;
  postedBalance: number;
  today: string;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const d = account?.balance_details ?? {};
  const [available, setAvailable] = useState("");
  const [cashSource, setCashSource] = useState<"" | "ledger" | "holdings">("");
  const [contrib, setContrib] = useState("");
  const [reserved, setReserved] = useState("");
  const [brokerValue, setBrokerValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!account) return;
    const bd = account.balance_details ?? {};
    setAvailable(bd.available?.date === today ? String(bd.available.amount) : "");
    setCashSource(bd.investment_cash_source ?? "");
    setContrib(bd.contributions ? String(bd.contributions.amount) : "");
    setReserved(bd.reserved ? String(bd.reserved.amount) : "");
    setBrokerValue(bd.broker_value ? String(bd.broker_value.amount) : "");
    setError("");
  }, [account, today]);

  if (!account) return null;
  const cur: CurrencyCode = account.currency;
  const investing = account.type === "investing";

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const values = [available, contrib, reserved, brokerValue].map(num);
    if (values.some((v) => v !== null && (!Number.isFinite(v) || v < 0))) {
      setError("Amounts must be zero or more.");
      return;
    }
    const [a, c, r, b] = values;
    const next: AccountBalanceDetails = { ...d };
    if (investing) {
      if (cashSource) next.investment_cash_source = cashSource; else delete next.investment_cash_source;
      if (c !== null) next.contributions = { amount: c, currency: cur, date: d.contributions?.amount === c ? d.contributions.date : today };
      else delete next.contributions;
      if (r !== null && r > 0) next.reserved = { amount: r, date: today }; else delete next.reserved;
      if (b !== null) next.broker_value = { amount: b, currency: cur, date: d.broker_value?.amount === b ? d.broker_value.date : today };
      else delete next.broker_value;
    } else if (a !== null) {
      next.available = { amount: a, posted_balance: Math.round(postedBalance * 100) / 100, date: today };
    } else {
      delete next.available;
    }
    setSaving(true);
    setError("");
    try {
      await updateAccount(account.id, { balance_details: next });
      await onSaved();
      toast.success("Balances updated");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save balances. Your entries are kept.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={`Update balances · ${account.name}`}>
      <form onSubmit={save} className="space-y-4">
        <p className="text-sm text-text-secondary">
          Enter what your {investing ? "broker" : "bank"}{" "}app shows today. This doesn&apos;t change any transaction.
        </p>
        {!investing && (
          <div>
            <label className="money-label" htmlFor="bd-available">Available balance today ({cur})</label>
            <input id="bd-available" inputMode="decimal" className="money-input tabular-nums" value={available} onChange={(e) => setAvailable(e.target.value)} placeholder={postedBalance.toFixed(2)} />
            <p className="mt-1 text-xs text-text-secondary">
              Posted balance in the dashboard: {formatMoney(postedBalance, cur)}. The available figure is shown until new activity changes the posted balance or the day ends.
            </p>
          </div>
        )}
        {investing && (
          <>
            <div>
              <label className="money-label" htmlFor="bd-source">Uninvested cash comes from</label>
              <select id="bd-source" className="money-input" value={cashSource} onChange={(e) => setCashSource(e.target.value as typeof cashSource)}>
                <option value="">CASH / CASHCAD holdings (if any)</option>
                <option value="holdings">CASH / CASHCAD holdings, zero if none</option>
                <option value="ledger">This account&apos;s ledger balance (wallet)</option>
              </select>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="money-label" htmlFor="bd-contrib">Total contributions ({cur})</label>
                <input id="bd-contrib" inputMode="decimal" className="money-input tabular-nums" value={contrib} onChange={(e) => setContrib(e.target.value)} />
              </div>
              <div>
                <label className="money-label" htmlFor="bd-reserved">Held for open orders ({cur})</label>
                <input id="bd-reserved" inputMode="decimal" className="money-input tabular-nums" value={reserved} onChange={(e) => setReserved(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="money-label" htmlFor="bd-broker">Total value shown in broker app ({cur})</label>
              <input id="bd-broker" inputMode="decimal" className="money-input tabular-nums" value={brokerValue} onChange={(e) => setBrokerValue(e.target.value)} />
              <p className="mt-1 text-xs text-text-secondary">Used only to compare with the dashboard&apos;s price feed. Contributions are never counted as cash.</p>
            </div>
          </>
        )}
        {error && <p role="alert" className="text-sm money-status-negative">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="money-secondary-action rounded-xl px-4 py-2.5 text-sm font-medium">Cancel</button>
          <button type="submit" disabled={saving} className="money-primary-action rounded-xl px-4 py-2.5 text-sm font-medium disabled:opacity-60">
            {saving ? "Saving…" : "Save balances"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
