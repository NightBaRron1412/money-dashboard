"use client";
import { Users } from "lucide-react";
import { formatMoney } from "./money-ui";
import { OptionRow } from "./option-rows";
import { monthlyAmount } from "@/lib/money/transaction-filters";
import type { CurrencyCode } from "@/lib/money/database.types";
import { cn } from "@/lib/utils";

const QUICK_SHARES = [50, 33.33, 25];

export function ExpenseShare({ percent, onPercentChange, sharedWith, onSharedWithChange, amount, currency, excluded = false }: {
  percent: number; onPercentChange: (value: number) => void;
  sharedWith: string; onSharedWithChange: (value: string) => void;
  amount: number; currency: CurrencyCode; excluded?: boolean;
}) {
  const shared = percent < 100 || !!sharedWith;
  const personal = monthlyAmount({ amount: Number.isFinite(amount) ? amount : 0, type: "expense", personal_share_percent: percent, exclude_from_monthly: excluded });
  return (
    <OptionRow
      icon={<Users className="h-4 w-4" />}
      title="Shared expense"
      description={shared
        ? excluded ? "Excluded from spending, so no share counts" : <><span className="tabular-nums text-text-primary">{formatMoney(personal, currency)}</span> counts as your spending; the full amount stays in the balance</>
        : "Split with someone so only your share counts as spending"}
      checked={shared}
      onChange={(on) => { onPercentChange(on ? 50 : 100); if (!on) onSharedWithChange(""); }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="money-label">Shared with</span>
          <input aria-label="Shared with" maxLength={100} value={sharedWith} onChange={(e) => onSharedWithChange(e.target.value)} placeholder="Optional" className="money-input" />
        </label>
        <div>
          <label className="block">
            <span className="money-label">Your share (%)</span>
            <input aria-label="Your share (%)" type="number" inputMode="decimal" min={0} max={100} step="0.01" required value={percent}
              onChange={(e) => onPercentChange(Math.max(0, Math.min(100, Number(e.target.value))))} className="money-input tabular-nums" />
          </label>
          <div className="mt-2 flex gap-1.5">
            {QUICK_SHARES.map((q) => (
              <button key={q} type="button" onClick={() => onPercentChange(q)} className={cn("money-chip", Math.abs(percent - q) < 0.01 && "money-chip-on")}>
                {q === 50 ? "Split 50/50" : q === 33.33 ? "1/3" : "1/4"}
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-text-secondary">This is for reporting only and doesn&apos;t track repayments.</p>
    </OptionRow>
  );
}
