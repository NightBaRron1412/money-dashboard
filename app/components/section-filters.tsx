"use client";

import { useState, type ReactNode } from "react";
import { Filter } from "lucide-react";
import { cn } from "@/lib/utils";
import { SORT_WORTH_IT } from "./phone-row";

/**
 * A list's heading with its filters. Phones fold the filters behind a button, and
 * leave the button out while the list is too short to need narrowing.
 */
export function SectionFilters({ title, icon, label, active, count, children }: {
  title: string;
  icon?: ReactNode;
  /** Names the button, such as "Filter charges". */
  label: string;
  /** How many filters are set. */
  active: number;
  /** Rows before filtering. */
  count: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const worthIt = count >= SORT_WORTH_IT || active > 0;
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-semibold text-text-primary">{icon}{title}</h2>
        {worthIt && (
          <button type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen((v) => !v)}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-bg-secondary px-3 text-subhead font-medium text-text-primary shadow-e1 sm:hidden">
            <Filter className="h-4 w-4" aria-hidden /> Filters {active || ""}
          </button>
        )}
      </div>
      <div className={cn("activity-filters mb-3 flex flex-wrap items-center gap-3", !(open && worthIt) && "max-sm:hidden")}>
        <Filter className="h-4 w-4 text-text-secondary max-sm:hidden" aria-hidden />
        {children}
      </div>
    </>
  );
}
