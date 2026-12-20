"use client";

import { useState } from "react";
import type { CurrencyCode } from "@/lib/money/database.types";
import type { CashFlowForecast } from "@/lib/money/forecasting";
import { useBalanceVisibility } from "../../balance-visibility-provider";
import { Money, SegmentedControl, Surface } from "../ds";

export function ForecastPanel({
  forecast,
  currency,
  fxMissing,
}: {
  forecast: CashFlowForecast;
  currency: CurrencyCode;
  fxMissing: boolean;
}) {
  const { showBalances } = useBalanceVisibility();
  const [range, setRange] = useState<"30d" | "60d" | "90d">("90d");
  const point = forecast.points.find((item) => item.label === range);
  if (!point || fxMissing)
    return (
      <p className="money-surface mt-10 p-5">Forecast unavailable until exchange rates refresh.</p>
    );
  const date = new Date(point.date + "T00:00:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const net = point.income - point.spending;

  return (
    <section className="forecast-panel mt-10" aria-label="Cash forecast">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-title-2 font-semibold">Cash forecast</h2>
        <SegmentedControl
          label="Forecast horizon"
          size="sm"
          value={range}
          onChange={setRange}
          options={[
            { value: "30d", label: "30 days" },
            { value: "60d", label: "60 days" },
            { value: "90d", label: "90 days" },
          ]}
        />
      </div>
      <Surface key={range} className="forecast-grid">
        <div>
          <p className="text-sm text-text-secondary">Estimated checking balance on {date}</p>
          <p className="my-2 font-display font-semibold tracking-tight">
            <Money value={point.balance} currency={currency} />
          </p>
          {showBalances && (
            <p className={point.balance < 0 ? "text-negative" : "text-text-secondary"}>
              {point.balance < 0 ? "Projected shortfall" : "Net change"} ·{" "}
              <Money
                value={point.balance < 0 ? Math.abs(point.balance) : net}
                signed={point.balance >= 0}
                currency={currency}
              />
            </p>
          )}
        </div>
        <dl>
          {(
            [
              ["Starting balance", forecast.points[0].balance],
              ["Expected income", point.income],
              ["Expected spending", -point.spending],
            ] as const
          ).map(([label, value]) => (
            <div
              key={label}
              className="flex flex-wrap items-baseline justify-between gap-x-2 py-1.5 text-sm"
            >
              <dt className="text-text-secondary">{label}</dt>
              <dd className="font-semibold">
                <Money value={value} signed={label === "Expected income"} currency={currency} />
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-footnote text-text-secondary">
          Based on the last 90 days of recorded income and personal spending. Spending is at least
          your rent plus active subscriptions. Actual payment dates and transfers can change your
          balance.
        </p>
      </Surface>
    </section>
  );
}
