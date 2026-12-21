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
  const money = (value: number) => formatMoney(Math.round(value), currency).replace(/\.00$/, "");
  return (
    <section className="spend-watch" aria-label="Unusual spending">
      {(expanded ? active : active.slice(0, 2)).map((a) => (
        <div className="watch-row" key={a.category}>
          <Link href={spendingHref(base, month, a.category)} className="watch-link">
            <CompanyMark name={a.largest.merchant} size={36} initial />
            <div className="min-w-0 flex-1">
              <h3>
                {a.category} <span data-level={a.severity}>{a.ratio}× usual</span>
              </h3>
              <p className="text-footnote text-text-secondary">
                {visible
                  ? `${money(a.currentMonthSpend)} this month, usually ${money(a.averageSpend)}`
                  : "Higher than your last few months"}
              </p>
              {visible && a.largest.merchant && (
                <p className="text-footnote text-text-secondary">
                  Largest: {a.largest.merchant}, {money(a.largest.amount)}
                </p>
              )}
            </div>
            <span className="sr-only">Review {a.category}</span>
            <ChevronRight size={16} className="shrink-0 text-text-tertiary" aria-hidden />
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
          className="watch-more"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Show less" : `Show ${active.length - 2} more`}
        </button>
      )}
    </section>
  );
}
