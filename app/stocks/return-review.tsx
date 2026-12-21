"use client";
import { useState } from "react";
import { TrendingUp, ChevronRight, Trash2 } from "lucide-react";
import type { CurrencyCode } from "@/lib/money/database.types";
import { moneyWeightedReturn } from "@/lib/money/portfolio-analysis";
import { Modal, formatMoney, todayEST } from "../components/money-ui";
import { Button, IconButton } from "../components/ds";

type Flow = { date: string; amount: string; kind: string };

export function ReturnReview({ total, currency }: { total: number; currency: CurrencyCode }) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState("");
  const [opening, setOpening] = useState("");
  const [flows, setFlows] = useState<Flow[]>([]);
  const today = todayEST();
  const money = (v: number) => formatMoney(v, currency);
  const result =
    opening.trim() && flows.every((f) => Number(f.amount) > 0)
      ? moneyWeightedReturn(
          start,
          Number(opening),
          today,
          total,
          flows.map((f) => ({
            date: f.date,
            amount: Number(f.amount) * (f.kind === "Deposit" ? 1 : -1),
          }))
        )
      : null;
  const pct = (n: number) =>
    n.toLocaleString("en-CA", {
      style: "percent",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  function update(i: number, patch: Partial<Flow>) {
    setFlows((rows) => rows.map((row, j) => (i === j ? { ...row, ...patch } : row)));
  }
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        className="finance-review"
        onClick={() => setOpen(true)}
      >
        <TrendingUp aria-hidden />
        <span>
          <strong>Calculate my return</strong>
          <span>All brokerages · Include deposits and withdrawals</span>
        </span>
        <ChevronRight aria-hidden />
      </button>
      <Modal open={open} title="Money-weighted return" onClose={() => setOpen(false)}>
        <div className="review-form">
          <p>
            Use all brokerage accounts in {currency}. Enter the opening value including cash, then
            every deposit and withdrawal at its value on that date. Use zero if starting with your
            first deposit.
          </p>
          <div className="review-pair">
            <label>
              Start date
              <input
                className="money-input"
                type="date"
                max={today}
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
            <label>
              Opening value
              <input
                className="money-input"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={opening}
                onChange={(e) => setOpening(e.target.value)}
              />
            </label>
          </div>
          <p>
            Skip trades, transfers between brokerages and dividends kept in the portfolio. Count
            paid-out dividends as withdrawals.
          </p>
          {flows.map((f, i) => (
            <fieldset key={i} className="review-pair">
              <legend className="sr-only">Cash flow {i + 1}</legend>
              <select
                className="money-input"
                aria-label="Flow type"
                value={f.kind}
                onChange={(e) => update(i, { kind: e.target.value })}
              >
                <option>Deposit</option>
                <option>Withdrawal</option>
              </select>
              <input
                className="money-input"
                aria-label="Flow date"
                type="date"
                min={start}
                max={today}
                value={f.date}
                onChange={(e) => update(i, { date: e.target.value })}
              />
              <input
                aria-label="Flow amount"
                type="number"
                placeholder="Amount"
                className="money-input"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={f.amount}
                onChange={(e) => update(i, { amount: e.target.value })}
              />
              <IconButton
                label="Remove flow"
                onClick={() => setFlows((rows) => rows.filter((_, j) => i !== j))}
              >
                <Trash2 />
              </IconButton>
            </fieldset>
          ))}
          <Button
            variant="ghost"
            onClick={() => setFlows((rows) => [...rows, { date: "", amount: "", kind: "Deposit" }])}
          >
            + Add cash flow
          </Button>
          <div className="review-result" aria-live="polite">
            <span>
              Current portfolio<strong>{money(total)}</strong>
            </span>
            {result ? (
              <>
                <span>
                  Gain or loss<strong>{money(result.gain)}</strong>
                </span>
                <span>
                  Return since {result.start}
                  <strong>{pct(result.period)}</strong>
                </span>
                {result.annual !== null && (
                  <span>
                    Annualized (XIRR)<strong>{pct(result.annual)}</strong>
                  </span>
                )}
              </>
            ) : (
              <p>
                {!opening || !start
                  ? "Enter your starting details to see your return."
                  : "Check dates and amounts. Multiple changes in cash flow direction can make the return ambiguous."}
              </p>
            )}
          </div>
          <p>
            Based on your entries and latest available prices, before estimated sale taxes.
            Annualized after 365 days. Entries clear when you leave this page.
          </p>
          <Button variant="accent" onClick={() => setOpen(false)}>
            Done
          </Button>
        </div>
      </Modal>
    </>
  );
}
