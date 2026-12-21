"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { CompanyMark } from "../components/company-mark";
import { HIDDEN_BALANCE, Modal } from "../components/money-ui";

type Gain = { name: string; gain: number };

function GainRows({ rows, visible }: { rows: Gain[]; visible: boolean }) {
  const peak = Math.max(...rows.map((row) => Math.abs(row.gain))) || 1;
  return (
    <ul className="gain-rows">
      {rows.map(({ name, gain }) => {
        const rounded = Number(gain.toFixed(2));
        return (
          <li key={name}>
            <span className="gain-symbol">
              <CompanyMark name={name} kind="stock" size={24} initial />
              <span>{name}</span>
            </span>
            <span className="gain-axis" aria-hidden>
              {visible && (
                <span
                  className="gain-fill"
                  data-loss={gain < 0}
                  style={{ width: (Math.abs(gain) / peak) * 50 + "%" }}
                />
              )}
            </span>
            <strong
              className={
                !visible || !rounded
                  ? "text-text-secondary"
                  : rounded > 0
                    ? "text-positive"
                    : "text-negative"
              }
            >
              {visible ? (rounded > 0 ? "+" : "") + rounded.toFixed(2) + "%" : HIDDEN_BALANCE}
            </strong>
          </li>
        );
      })}
    </ul>
  );
}

export function GainChart({ rows, visible }: { rows: Gain[]; visible: boolean }) {
  const [open, setOpen] = useState(false);
  const preview =
    rows.length > 6
      ? [...rows]
          .sort((a, b) => Math.abs(b.gain) - Math.abs(a.gain))
          .slice(0, 6)
          .sort((a, b) => b.gain - a.gain)
      : rows;
  if (!rows.length)
    return (
      <p className="py-8 text-sm text-text-secondary">
        No holdings with a price and a positive cost basis.
      </p>
    );
  return (
    <>
      <GainRows rows={preview} visible={visible} />
      <button
        className="portfolio-details"
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <span>{rows.length > 6 ? "Largest moves" : "By symbol"}</span>
        <strong>
          {rows.length > 6 ? `View all ${rows.length}` : "Details"} <ChevronRight size={16} />
        </strong>
      </button>
      <Modal open={open} title="Unrealized gain/loss" onClose={() => setOpen(false)}>
        <p className="mb-4 text-sm text-text-secondary">
          Percent change from the cost of shares you still own. Positions in the same symbol are
          combined by cost. Only symbols with prices and positive costs are included.
        </p>
        <GainRows rows={rows} visible={visible} />
      </Modal>
    </>
  );
}
