"use client";
import { EyeOff } from "lucide-react";
import { OptionRow } from "./option-rows";

export function MonthlyExclusion({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <OptionRow
      icon={<EyeOff className="h-4 w-4" />}
      title="Exclude from monthly totals"
      description={checked ? "Left out of spending, budgets and reports; still in your balance" : "For one-offs like reimbursed work costs or moving money"}
      checked={checked}
      onChange={onChange}
    />
  );
}
