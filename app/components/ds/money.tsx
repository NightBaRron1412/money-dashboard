"use client";

import NumberFlow, { continuous } from "@number-flow/react";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/money/format";
import type { CurrencyCode } from "@/lib/money/database.types";
import { useBalanceVisibility } from "../../balance-visibility-provider";
import { useMotionPreference } from "../../motion-provider";

/**
 * A money figure. The signature move: digits roll when the value changes, and
 * hiding balances blurs the figure away into dots instead of swapping text.
 *
 * Labels match formatMoney (CA$, US$, EGP), so a bare "$" is never shown.
 */
export function Money({
  value,
  currency,
  className,
  signed,
  animate = true,
  private: isPrivate = true,
  approximate,
}: {
  value: number;
  currency: CurrencyCode;
  className?: string;
  /** Always show + or - (for changes and deltas). */
  signed?: boolean;
  /** False uses plain text for long lists. Instant preserves digit layout while scrubbing. */
  animate?: boolean | "instant";
  /** Follows the hide-balances toggle. Turn off for non-sensitive figures. */
  private?: boolean;
  /** Prefix with ≈ for converted or estimated totals. */
  approximate?: boolean;
}) {
  const { showBalances } = useBalanceVisibility();
  const { motionEnabled } = useMotionPreference();
  const hidden = isPrivate && !showBalances;
  const amount = Math.abs(value) < 0.005 ? 0 : value;
  const text = formatMoney(amount, currency);
  const label = (signed && amount > 0 ? "+" : "") + (approximate ? "about " : "") + text;
  // Sign and the "US" of US$ sit outside the rolling digits so the result always
  // reads like formatMoney: -US$5.00, +CA$12.40.
  const sign = amount < 0 ? "-" : signed && amount > 0 ? "+" : "";

  return (
    <span className={cn("ds-money tabular-nums", className)} data-hidden={hidden}>
      <span className="ds-money-value whitespace-nowrap" aria-hidden={hidden || undefined}>
        {animate ? (
          <span aria-label={hidden ? undefined : label} role="img">
            <span aria-hidden>
              {approximate ? <span className="mr-[0.12em] opacity-60">≈</span> : null}
              {sign}
              {currency === "USD" ? "US" : null}
              <NumberFlow
                value={Math.abs(amount)}
                locales="en-US"
                format={{ style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }}
                plugins={[continuous]}
                animated={motionEnabled && animate === true}
                respectMotionPreference={false}
              />
            </span>
          </span>
        ) : (
          <span>
            {approximate ? <span className="mr-[0.12em] opacity-60">≈</span> : null}
            {(signed && amount > 0 ? "+" : "") + text}
          </span>
        )}
      </span>
      <span className="ds-money-mask select-none" aria-hidden={!hidden || undefined}>
        {hidden ? <span className="sr-only">Hidden</span> : null}
        <span aria-hidden>••••••</span>
      </span>
    </span>
  );
}
