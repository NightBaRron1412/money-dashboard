import { AlertTriangle } from "lucide-react";
import type { CurrencyCode } from "@/lib/money/database.types";
import { plausibleFx, type FxRates } from "@/lib/money/fx";
import { Notice } from "./ds";

/** Says when totals mix currencies without real exchange rates. */
export function RatesNotice({ fx, base, currencies }: { fx: FxRates; base: CurrencyCode; currencies: CurrencyCode[] }) {
  if (plausibleFx(fx) || currencies.every((c) => c === base)) return null;
  return (
    <Notice tone="caution" icon={<AlertTriangle />} className="mb-4">
      Exchange rates are unavailable. Totals that combine currencies may be inaccurate.
    </Notice>
  );
}
