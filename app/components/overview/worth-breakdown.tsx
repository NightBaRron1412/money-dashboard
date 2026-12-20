"use client";

import { useState } from "react";
import type { CurrencyCode } from "@/lib/money/database.types";
import type { DayDriver } from "@/lib/money/net-worth-history";
import { Modal } from "../money-ui";
import { Money } from "../ds";
import { CompanyMark } from "../company-mark";

type Breakdown = {
  start: string;
  end: string;
  change: number;
  drivers: DayDriver[];
  other: number;
};

export function WorthBreakdown({
  data,
  currency,
  close,
}: {
  data: Breakdown;
  currency: CurrencyCode;
  close: () => void;
}) {
  const [limit, setLimit] = useState(6);
  const groups = new Map<string, DayDriver>();
  let income = 0,
    spending = 0,
    market = 0;
  for (const item of data.drivers) {
    if (item.kind === "price") market += item.amount;
    else if (item.amount > 0) income += item.amount;
    else spending += item.amount;
    const key = (item.kind || (item.amount > 0 ? "in" : "out")) + ":" + item.label;
    groups.set(key, { ...item, amount: item.amount + (groups.get(key)?.amount ?? 0) });
  }
  const rows = [...groups.values()].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  const totals = [
    ["Income", income],
    ["Expenses & card charges", spending],
    ["Investment price changes", market],
    ["Other adjustments", data.other],
  ] as const;
  const max = Math.max(1, ...totals.map(([, amount]) => Math.abs(amount)));
  return (
    <Modal open title="Net worth change" onClose={close}>
      <div className="worth-breakdown">
        <p className="text-footnote text-text-secondary">
          {data.start} – {data.end}
        </p>
        <Money
          value={data.change}
          currency={currency}
          signed
          className="mt-1 font-display text-title-1 font-semibold"
        />
        <dl className="my-5 grid gap-4">
          {totals.map(([label, value]) => (
            <div key={label}>
              <div className="flex flex-wrap justify-between gap-x-2 text-sm">
                <dt>{label}</dt>
                <dd className="font-semibold">
                  <Money value={value} signed currency={currency} animate={false} />
                </dd>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-bg-elevated" aria-hidden>
                <div
                  className={value < 0 ? "review-bar bg-negative" : "review-bar bg-accent"}
                  style={{ width: (Math.abs(value) / max) * 100 + "%" }}
                />
              </div>
            </div>
          ))}
        </dl>
        <p className="text-footnote text-text-secondary">
          From the close of the first day to the close of the last. Charges count in full, including
          shared purchases. Price changes use current holdings. Other adjustments include snapshot
          differences and any unexplained change.
        </p>
        {rows.length > 0 && (
          <>
            <h3 className="mb-1 mt-5 font-semibold">Largest changes</h3>
            <ul className="divide-y divide-border-subtle">
              {rows.slice(0, limit).map((item, i) => (
                <li key={i} className="flex items-center gap-2 py-3 text-sm">
                  <CompanyMark
                    initial
                    name={item.kind ? item.label.replace(/ shares$/, "") : item.label}
                    kind={item.kind ? "stock" : "merchant"}
                    size={26}
                  />
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{item.label}</span>
                  <Money
                    value={item.amount}
                    currency={currency}
                    signed
                    animate={false}
                    className="font-semibold"
                  />
                </li>
              ))}
            </ul>
            {rows.length > limit && (
              <button
                type="button"
                className="quick-expense w-full"
                onClick={() => setLimit(limit + 10)}
              >
                Show more ({rows.length - limit} left)
              </button>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
