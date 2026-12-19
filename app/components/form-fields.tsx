"use client";

import { useId } from "react";
import type { CurrencyCode } from "@/lib/money/database.types";
import { todayEST } from "./money-ui";
import { cn } from "@/lib/utils";

const CURRENCIES: CurrencyCode[] = ["CAD", "USD", "EGP"];

/** The figure people type most: large, first, decimal keypad, currency attached. */
export function AmountField({ label = "Amount", value, onChange, currency, onCurrencyChange, autoFocus, id, error, flagAmount, flagCurrency }: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  /** "" means unknown: the picker shows a placeholder until one is chosen. */
  currency?: CurrencyCode | "";
  onCurrencyChange?: (c: CurrencyCode) => void;
  autoFocus?: boolean;
  id?: string;
  error?: string;
  /** Highlight the amount or the currency when the source was unclear. */
  flagAmount?: boolean;
  flagCurrency?: boolean;
}) {
  const auto = useId();
  const inputId = id ?? `${auto}-amount`;
  return (
    <div className="money-field-wide">
      <label className="money-label" htmlFor={inputId}>{label}</label>
      <div className={cn("money-amount", error && "money-amount-error", (flagAmount || flagCurrency) && !error && "money-amount-flag")}>
        <input
          id={inputId}
          type="number"
          step="0.01"
          min="0"
          inputMode="decimal"
          autoFocus={autoFocus}
          data-autofocus={autoFocus ? "" : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="0.00"
          aria-invalid={!!error}
          className="money-amount-input"
        />
        {onCurrencyChange ? (
          <select aria-label="Currency" value={currency ?? ""} onChange={(e) => onCurrencyChange(e.target.value as CurrencyCode)} className={cn("money-amount-currency", flagCurrency && "money-status-warning")}>
            {currency === "" && <option value="">Currency?</option>}
            {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        ) : currency ? (
          <span className="money-amount-currency" aria-label={`Currency ${currency}`}>{currency}</span>
        ) : null}
      </div>
      {error && <p role="alert" className="mt-1 text-xs money-status-negative">{error}</p>}
    </div>
  );
}

function shift(days: number) {
  const d = new Date(`${todayEST()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Today and Yesterday cover most entries; the picker stays for anything else. */
export function DateField({ label = "Date", value, onChange, id, pastOnly = false }: { label?: string; value: string; onChange: (v: string) => void; id?: string; pastOnly?: boolean }) {
  const auto = useId();
  const inputId = id ?? `${auto}-date`;
  const today = todayEST();
  const yesterday = shift(-1);
  return (
    <div className="money-field-wide">
      <label className="money-label" htmlFor={inputId}>{label}</label>
      {/* The date box keeps room for a full date; on narrow screens it wraps below the chips. */}
      <div className="money-date-row">
        <button type="button" onClick={() => onChange(today)} aria-pressed={value === today} className={cn("money-chip", value === today && "money-chip-on")}>Today</button>
        <button type="button" onClick={() => onChange(yesterday)} aria-pressed={value === yesterday} className={cn("money-chip", value === yesterday && "money-chip-on")}>Yesterday</button>
        <input id={inputId} type="date" value={value} required={pastOnly} max={pastOnly ? today : shift(366)} onChange={(e) => onChange(e.target.value)} className="money-input" />
      </div>
    </div>
  );
}

/** Sticky actions with a plain-language preview of what Save will do. */
export function FormFooter({ summary, onCancel, saving, submitLabel, disabled }: {
  summary?: string;
  onCancel: () => void;
  saving?: boolean;
  submitLabel: string;
  disabled?: boolean;
}) {
  return (
    <div className="money-form-footer">
      {summary && <p className="mb-3 text-xs text-text-secondary tabular-nums" aria-live="polite">{summary}</p>}
      <div className="flex gap-3">
        <button type="button" onClick={onCancel} className="money-secondary-action min-h-11 flex-1 rounded-[10px] px-4 text-sm font-medium">Cancel</button>
        <button type="submit" disabled={saving || disabled} className="money-primary-action flex min-h-11 flex-1 items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-medium disabled:opacity-60">
          {saving ? "Saving…" : submitLabel}
        </button>
      </div>
    </div>
  );
}
