"use client";
import { useState } from "react";
import { ChevronRight, Calculator } from "lucide-react";
import type { Subscription, CurrencyCode } from "@/lib/money/database.types";
import { subscriptionYearlyEquivalent } from "@/lib/money/subscription-costs";
import { convertCurrency, type FxRates } from "@/lib/money/fx";
import { Modal, formatMoney } from "../components/money-ui";
import { Button } from "../components/ds";
import { CompanyMark } from "../components/company-mark";

export function CostReview({
  items,
  currency,
  fx,
}: {
  items: Subscription[];
  currency: CurrencyCode;
  fx: FxRates;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const rows = items
    .map((s) => ({
      ...s,
      annual: convertCurrency(
        subscriptionYearlyEquivalent(s.amount, s.frequency),
        s.currency ?? currency,
        currency,
        fx
      ),
    }))
    .sort((a, b) => b.annual - a.annual);
  const total = rows.reduce((sum, r) => sum + r.annual, 0);
  const saved = rows.reduce((sum, r) => sum + (selected.includes(r.id) ? r.annual : 0), 0);
  const money = (n: number) => formatMoney(n, currency);
  if (!rows.length) return null;
  return (
    <>
      <button
        type="button"
        className="finance-review"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Calculator aria-hidden />
        <span>
          <strong>Explore subscription savings</strong>
          <span>
            Highest yearly cost · {rows[0].name} · {money(rows[0].annual)}
          </span>
        </span>
        <ChevronRight aria-hidden />
      </button>
      <Modal open={open} title="Subscription savings" onClose={() => setOpen(false)}>
        <div className="review-form">
          <p>
            Select plans to see what you could save over a full year at current prices and exchange
            rates. This preview leaves your subscriptions unchanged.
          </p>
          <div className="review-result sticky top-0 z-10" aria-live="polite">
            <span>
              Yearly savings<strong>{money(saved)}</strong>
            </span>
            <span>
              Monthly savings<strong>{money(saved / 12)}</strong>
            </span>
            <span>
              New monthly cost<strong>{money((total - saved) / 12)}</strong>
            </span>
          </div>
          <div className="divide-y divide-border-subtle">
            {rows.map((r) => (
              <label key={r.id} className="review-plan">
                <input
                  type="checkbox"
                  checked={selected.includes(r.id)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked ? [...selected, r.id] : selected.filter((id) => id !== r.id)
                    )
                  }
                />
                <CompanyMark name={r.name} initial size={28} />
                <span>
                  {r.name}
                  <small className="block text-text-secondary">{r.frequency}</small>
                </span>
                <strong>{money(r.annual)}/yr</strong>
              </label>
            ))}
          </div>
          <div className="flex justify-between">
            <Button variant="ghost" onClick={() => setSelected([])}>
              Reset
            </Button>
            <Button variant="accent" onClick={() => setOpen(false)}>
              Done
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
