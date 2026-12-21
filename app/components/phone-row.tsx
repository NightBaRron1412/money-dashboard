"use client";

import { Repeat } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The narrow-screen version of a table row: name and amount, then one quiet line.
 * It is a cell of the same row; globals.css shows either this cell or the columns,
 * never both. The whole row opens the record, so actions live in its dialog.
 */
type RowProps = {
  /** Read before the title by screen readers, such as "Edit expense". */
  action?: string;
  mark?: ReactNode;
  title: ReactNode;
  /** How often it repeats; drawn as a small glyph after the name. */
  recurring?: string | null | false;
  meta?: ReactNode;
  amount: ReactNode;
  /** Quiet line under the amount: a converted value, a balance, a gain. */
  detail?: ReactNode;
  tags?: ReactNode;
  /** A second target beside the row, such as "Mark paid". */
  trailing?: ReactNode;
  onOpen?: () => void;
};

export function PhoneRow(props: RowProps) {
  return <td className="phone-row"><RowContent {...props} /></td>;
}

/** The same row in a plain list, for records that are not a table on larger screens. */
export function RowContent({ action, mark, title, recurring, meta, amount, detail, tags, trailing, onOpen }: RowProps) {
  const body = (
    <>
      {mark && <span className="phone-row-mark">{mark}</span>}
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className="line-clamp-2 min-w-0 break-words text-body font-medium text-text-primary">{action && <span className="sr-only">{action} </span>}{title}{recurring && <span className="whitespace-nowrap">{"\u2060"}<Repeat aria-label={`Repeats ${recurring}`} className="ml-1.5 inline h-3.5 w-3.5 align-[-2px] text-text-tertiary" /></span>}</span>
          <span className="shrink-0 whitespace-nowrap text-body font-semibold tabular-nums text-text-primary">{amount}</span>
        </span>
        {(meta || detail) && (
          <span className="mt-0.5 flex items-baseline justify-between gap-3 text-footnote text-text-secondary">
            <span className="min-w-0 truncate">{meta}</span>
            {detail && <span className="shrink-0 whitespace-nowrap tabular-nums">{detail}</span>}
          </span>
        )}
        {tags && <span className="mt-1.5 flex flex-wrap gap-1.5 empty:hidden">{tags}</span>}
      </span>
    </>
  );
  return (
    <div className="flex items-center">
      {onOpen
        ? <button type="button" onClick={onOpen} className="phone-row-main">{body}</button>
        : <div className="phone-row-main">{body}</div>}
      {trailing && <div className="shrink-0 pr-4">{trailing}</div>}
    </div>
  );
}

export function RowTag({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "caution" }) {
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-caption font-medium", tone === "caution" ? "bg-caution/[0.12] text-caution" : "bg-bg-elevated text-text-secondary")}>
      {children}
    </span>
  );
}

/** Label and value pairs at the top of a record's sheet. */
export function DetailList({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-border-subtle">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-4 py-3 text-subhead">
          <dt className="text-text-secondary">{label}</dt>
          <dd className="text-right font-medium tabular-nums text-text-primary">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** "Dec 19", or "Dec 19, 2025" when it is not this year. */
export function shortDate(iso: string): string {
  const date = new Date(iso + "T00:00:00");
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) });
}

/** Joins the parts of a row's second line, skipping empty ones. */
export function metaLine(...parts: (string | null | undefined | false)[]): string {
  return parts.filter(Boolean).join(" · ");
}

/** Below this many rows, a sort control on a narrow screen is only clutter. */
export const SORT_WORTH_IT = 6;
