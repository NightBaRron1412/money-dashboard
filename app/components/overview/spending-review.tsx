"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { CurrencyCode, Transaction } from "@/lib/money/database.types";
import type { FxRates } from "@/lib/money/fx";
import { spendingComparison } from "@/lib/money/spending-comparison";
import { Modal, formatMoney } from "../money-ui";

export function spendingHref(base: string, month: string, category = "") {
  return `${base}/expenses?${new URLSearchParams({ month, category })}` as never;
}

export function SpendingReview({
  entries,
  today,
  period,
  currency,
  fx,
  base,
}: {
  entries: Transaction[];
  today: string;
  period: "current" | "previous";
  currency: CurrencyCode;
  fx: FxRates;
  base: string;
}) {
  const [open, setOpen] = useState(false);
  const result = useMemo(
    () => spendingComparison(entries, today, period, currency, fx),
    [entries, today, period, currency, fx]
  );
  if (!result) return null;
  const { keys, totals, change, rows, driver, days } = result;
  const names = keys.map((key) =>
    new Date(key + "-01T00:00:00").toLocaleDateString("en-US", { month: "short" })
  );
  const money = (value: number) => formatMoney(value, currency);
  const headline =
    change === 0
      ? "Spending unchanged"
      : `${money(Math.abs(change))} ${change > 0 ? "more" : "less"} in spending`;
  const dates = days ? (days === 1 ? "Day 1" : "Days 1–" + days) : "Full months";
  const peak = Math.max(...totals);

  return (
    <>
      <button
        className="spending-review"
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
      >
        <span className="review-glyph" aria-hidden>
          {totals.map((value, i) => (
            <span key={i} style={{ width: `${(100 * value) / peak}%` }} />
          ))}
        </span>
        <span className="min-w-0">
          <strong className="block text-subhead font-semibold">{headline}</strong>
          <span className="block text-caption text-text-secondary">
            {names.join(" vs ")} · {dates}
          </span>
        </span>
        <ChevronRight size={17} className="ml-auto shrink-0 text-text-secondary" aria-hidden />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Spending comparison">
        <div className="review-detail">
          <div className="grid gap-3">
            {totals.map((value, i) => (
              <div key={i}>
                <div className="flex flex-wrap justify-between gap-2 text-sm">
                  <span>
                    {names[i]}
                    {days ? (days === 1 ? " 1" : " 1–" + days) : ""}
                  </span>
                  <strong className="tabular-nums">{money(value)}</strong>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-bg-elevated">
                  <div
                    className={`review-bar ${i ? "bg-text-secondary" : "bg-accent"}`}
                    style={{ width: `${(100 * value) / peak}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          <p className="my-5 rounded-2xl bg-bg-elevated p-4 text-sm leading-relaxed">
            <strong>{headline}.</strong>{" "}
            {driver && !driver.now ? (
              <>
                No {driver.name} spending was recorded for this period. Check whether a payment is
                still due or missing.
              </>
            ) : driver ? (
              <>
                {driver.name} had the biggest {change > 0 ? "increase" : "decrease"} (
                {money(Math.abs(driver.delta))}).
              </>
            ) : null}
          </p>
          <h3 className="text-sm font-semibold">Changes by category</h3>
          <p className="mt-1 text-footnote text-text-secondary">
            Select a category to review the full month. Totals use your share after refunds and
            exclusions.
          </p>
          <ul className="mt-2 divide-y divide-border-subtle">
            {rows.map(({ name, now, before, delta }) => (
              <li key={name}>
                <Link
                  href={spendingHref(base, keys[now ? 0 : 1], name)}
                  className="flex items-center gap-2 py-3 text-sm"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{name}</span>
                    <span className="text-caption text-text-secondary">
                      <span className="inline-block">
                        {names[1]} {money(before)}
                      </span>
                      {" → "}
                      <span className="inline-block">
                        {names[0]} {money(now)}
                      </span>
                    </span>
                  </span>
                  <span className="font-semibold tabular-nums">
                    {delta > 0 ? "+" : ""}
                    {money(delta)}
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-text-secondary" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </Modal>
    </>
  );
}
