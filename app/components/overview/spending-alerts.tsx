"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, X } from "lucide-react";
import type { CurrencyCode } from "@/lib/money/database.types";
import type { SpendingAnomaly } from "@/lib/money/forecasting";
import { CompanyMark } from "../company-mark";
import { formatMoney } from "../money-ui";
import { IconButton } from "../ds";
import { spendingHref } from "./spending-review";

export function SpendingAlerts({
  alerts,
  currency,
  month,
  base,
  visible,
}: {
  alerts: SpendingAnomaly[];
  currency: CurrencyCode;
  month: string;
  base: string;
  visible: boolean;
}) {
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [expanded, setExpanded] = useState(false);
  const active = alerts.filter((a) => !dismissed.includes(a.category));
  if (!active.length) return null;
  const money = (value: number) => formatMoney(value, currency);
  return (
    <section className="spend-watch" aria-label="Unusual spending">
      {(expanded ? active : active.slice(0, 2)).map((a) => (
        <div className="watch-row" key={a.category}>
          <Link href={spendingHref(base, month, a.category)} className="watch-link">
            <div>
              <h3 className="font-semibold">
                {a.category} <span data-level={a.severity}>{a.ratio}×</span>
              </h3>
              <p className="mt-1 text-footnote text-text-secondary">
                {visible
                  ? money(a.currentMonthSpend) + " this month · " + money(a.averageSpend)
                  : "This month vs."}{" "}
                average per active month ({a.months} of the last 3)
              </p>
            </div>
            {visible && (
              <div className="watch-driver">
                <CompanyMark name={a.largest.merchant} size={28} initial />
                <div className="min-w-0 flex-1">
                  <div className="text-caption text-text-secondary">
                    Largest purchase ·{" "}
                    {new Date(a.largest.date + "T12:00:00").toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                    })}
                  </div>
                  <div className="flex flex-wrap justify-between gap-x-2 font-medium">
                    <span>{a.largest.merchant || a.category}</span>
                    <span className="tabular-nums">{money(a.largest.amount)}</span>
                  </div>
                </div>
              </div>
            )}
            <span className="inline-flex items-center gap-1 font-semibold text-accent">
              Review {a.category} <ChevronRight size={16} aria-hidden />
            </span>
          </Link>
          <IconButton
            label={`Dismiss ${a.category} alert`}
            onClick={() => setDismissed((prev) => [...prev, a.category])}
          >
            <X />
          </IconButton>
        </div>
      ))}
      {active.length > 2 && (
        <button
          type="button"
          aria-expanded={expanded}
          className="min-h-11 text-sm font-semibold text-accent"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Show less" : `Show ${active.length - 2} more`}
        </button>
      )}
    </section>
  );
}
