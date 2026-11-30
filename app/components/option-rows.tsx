"use client";

import { useId, type ReactNode } from "react";
import { Repeat, Target } from "lucide-react";
import type { RecurrenceFrequency } from "@/lib/money/database.types";
import { cn } from "@/lib/utils";

/**
 * One setting in a grouped list: icon tile, title, a line of explanation and a switch.
 * Turning it on reveals its details inline, so every option looks and behaves the same.
 */
export function OptionRow({ icon, title, description, checked, onChange, children }: {
  icon: ReactNode;
  title: string;
  description: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="money-option">
      <label htmlFor={id} className="money-option-head">
        <span className="money-option-icon" aria-hidden>{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-text-primary">{title}</span>
          <span className="mt-0.5 block text-xs leading-snug text-text-secondary">{description}</span>
        </span>
        <input id={id} type="checkbox" role="switch" aria-checked={checked} checked={checked} onChange={(e) => onChange(e.target.checked)} className="money-switch" aria-label={title} />
      </label>
      {checked && children && <div className="money-option-body">{children}</div>}
    </div>
  );
}

/** Rows that belong together, drawn as one rounded group with hairline dividers. */
export function OptionGroup({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("space-y-2", className)}>
      {title && <h3 className="px-1 text-sm font-medium text-text-primary">{title}</h3>}
      <div className="money-option-group">{children}</div>
    </section>
  );
}

const FREQUENCIES: { value: RecurrenceFrequency; label: string }[] = [
  { value: "weekly", label: "Weekly" },
  { value: "bi-weekly", label: "Every 2 weeks" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
];

export function RecurringOption({ checked, onChange, frequency, onFrequencyChange }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  frequency: RecurrenceFrequency;
  onFrequencyChange: (f: RecurrenceFrequency) => void;
}) {
  return (
    <OptionRow
      icon={<Repeat className="h-4 w-4" />}
      title="Recurring"
      description={checked ? `Repeats ${FREQUENCIES.find((f) => f.value === frequency)?.label.toLowerCase()}; used for forecasts and reminders` : "Mark bills and income that repeat"}
      checked={checked}
      onChange={onChange}
    >
      <div role="radiogroup" aria-label="Frequency" className="flex flex-wrap gap-1.5">
        {FREQUENCIES.map((f) => (
          <button key={f.value} type="button" role="radio" aria-checked={frequency === f.value} onClick={() => onFrequencyChange(f.value)}
            className={cn("money-chip", frequency === f.value && "money-chip-on")}>
            {f.label}
          </button>
        ))}
      </div>
    </OptionRow>
  );
}

/** Goal link as a row with a picker on the right, matching the switch rows. */
export function GoalOption({ value, onChange, goals }: { value: string; onChange: (id: string) => void; goals: { id: string; name: string }[] }) {
  const id = useId();
  if (goals.length === 0) return null;
  return (
    <div className="money-option">
      <label htmlFor={id} className="money-option-head">
        <span className="money-option-icon" aria-hidden><Target className="h-4 w-4" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-text-primary">Goal</span>
          <span className="mt-0.5 block text-xs leading-snug text-text-secondary">Count this toward a savings goal</span>
        </span>
        <select id={id} aria-label="Link to goal" value={value} onChange={(e) => onChange(e.target.value)} className="money-option-select">
          <option value="">None</option>
          {goals.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      </label>
    </div>
  );
}
