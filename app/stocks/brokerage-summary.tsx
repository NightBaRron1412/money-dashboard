"use client";

import { AlertTriangle, Clock } from "lucide-react";
import type { Account, CurrencyCode, Holding } from "@/lib/money/database.types";
import { SaleEstimate } from "./sale-estimate";
import { plausibleFx, convertCurrency, type FxRates } from "@/lib/money/fx";
import { getInvestmentCash } from "@/lib/money/account-balances";
import { isCashSymbol, quoteCurrency } from "@/lib/money/net-worth";
import { isQuoteStale, QUOTE_SOURCE } from "@/lib/money/quotes";
import { formatMoney, HIDDEN_BALANCE } from "../components/money-ui";

type Quote = { price: number; currency: string; asOf?: string | null; source?: string };

function formatQuoteTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** One card per brokerage, in the account's own currency. */
export function BrokerageSummary({
  accounts,
  balances,
  holdings,
  quotes,
  fx,
  showBalances,
  onSaved,
}: {
  accounts: Account[];
  balances: Record<string, number>;
  holdings: Holding[];
  quotes: Record<string, Quote | undefined>;
  fx: FxRates;
  showBalances: boolean;
  onSaved: () => Promise<void>;
}) {
  const brokers = accounts.filter((a) => a.type === "investing" && !a.archived);
  if (brokers.length === 0) return null;

  return (
    <section aria-labelledby="brokerages-heading" className="mb-6">
      <h2 id="brokerages-heading" className="mb-3 font-display text-title-2 text-text-primary">Brokerages</h2>
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {brokers.map((acct) => {
          const native = acct.currency;
          const to = (v: number, from: CurrencyCode) => convertCurrency(v, from, native, fx);
          const own = holdings.filter((h) => h.account_id === acct.id);
          let securities = 0;
          let cost = 0;
          let latest: string | null = null;
          let stale = false;
          const sources = new Set<string>();
          const missing: string[] = [];
          for (const h of own) {
            if (isCashSymbol(h.symbol)) continue;
            const q = quotes[h.symbol.toUpperCase()];
            if (!(q && q.price > 0)) {
              if (h.shares > 0) missing.push(h.symbol.toUpperCase());
              continue;
            }
            securities += h.shares * to(q.price, quoteCurrency(q.currency));
            cost += to(h.cost_basis, h.cost_currency);
            sources.add(q.source ?? QUOTE_SOURCE);
            if (q.asOf && (!latest || q.asOf > latest)) latest = q.asOf;
            if (isQuoteStale(q.asOf)) stale = true;
          }
          const cash = Object.entries(getInvestmentCash(acct, balances[acct.id] ?? 0, holdings)) as [CurrencyCode, number][];
          const cashNative = cash.reduce((s, [c, v]) => s + to(v, c), 0);
          const d = acct.balance_details;
          const total = securities + cashNative;
          const shares = own.filter(h => !isCashSymbol(h.symbol) && h.shares > 0);
          const registered = /\b(TFSA|RRSP|RRIF|FHSA|RESP|RDSP|LIRA|LIF|DPSP|RPP|CELI|REER)\b/i.test(acct.name);
          const hasFx = plausibleFx(fx);
          const saleReady = shares.every(h => {
            const q = quotes[h.symbol.toUpperCase()];
            return q && q.price > 0 && !isQuoteStale(q.asOf) &&
              (q.currency === "CAD" || (hasFx && ["USD", "EGP"].includes(q.currency)));
          });
          const proceeds = saleReady ? shares.reduce((sum, h) => {
            const q = quotes[h.symbol.toUpperCase()]!;
            return sum + convertCurrency(h.shares * q.price, quoteCurrency(q.currency), "CAD", fx);
          }, 0) : null;
          const reserved = d?.reserved?.amount ?? 0;
          const cashReady = hasFx || (cash.every(([c, v]) => !v || c === "CAD") && (!reserved || native === "CAD"));
          const availableCash = cashReady ? cash.reduce((sum, [c, v]) => sum + convertCurrency(v, c, "CAD", fx), 0)
            - convertCurrency(reserved, native, "CAD", fx) : null;
          const m = (v: number, c: CurrencyCode = native) => (showBalances ? formatMoney(v, c) : HIDDEN_BALANCE);
          const brokerDiff = d?.broker_value ? total - to(d.broker_value.amount, d.broker_value.currency) : 0;

          return (
            <article key={acct.id} className="money-surface p-5 sm:p-6" aria-label={`${acct.name} summary`}>
              <header className="flex items-baseline justify-between gap-3">
                <h3 className="text-headline text-text-primary">{acct.name}</h3>
                <span className="rounded-full bg-bg-elevated px-2 py-0.5 text-caption font-semibold tracking-wide text-text-secondary">{native}</span>
              </header>
              <p className={`mt-3 font-display font-semibold tracking-tight tabular-nums ${missing.length ? "text-title-2 text-text-tertiary" : "text-title-1 text-text-primary"}`}>
                {missing.length ? "Awaiting prices" : m(total)}
              </p>
              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-footnote">
                <dt className="text-text-secondary">Market value</dt>
                <dd className="text-right tabular-nums text-text-primary">{missing.length ? "—" : m(securities)}</dd>
                <dt className="text-text-secondary">Uninvested cash</dt>
                <dd className="text-right tabular-nums text-text-primary">
                  {cash.length ? cash.map(([c, v]) => m(v, c)).join(" + ") : "Not tracked"}
                </dd>
                {d?.reserved && d.reserved.amount > 0 && (
                  <>
                    <dt className="text-text-secondary">Held for open orders</dt>
                    <dd className="text-right tabular-nums text-text-primary">
                      {m(d.reserved.amount)}
                      <span className="block text-[10px] text-text-secondary">included in cash · {d.reserved.date}</span>
                    </dd>
                  </>
                )}
                {own.some((h) => !isCashSymbol(h.symbol)) && !missing.length && (
                  <>
                    <dt className="text-text-secondary">Gain</dt>
                    <dd className={`text-right tabular-nums ${securities - cost >= 0 ? "money-status-positive" : "money-status-negative"}`}>
                      {showBalances ? `${securities - cost >= 0 ? "+" : ""}${formatMoney(securities - cost, native)}` : HIDDEN_BALANCE}
                    </dd>
                  </>
                )}
                {d?.contributions && (
                  <>
                    <dt className="text-text-secondary">Contributions</dt>
                    <dd className="text-right tabular-nums text-text-primary">
                      {m(d.contributions.amount, d.contributions.currency)}
                      <span className="block text-[10px] text-text-secondary">as of {d.contributions.date} · not cash</span>
                    </dd>
                  </>
                )}
                {d?.broker_value && (
                  <>
                    <dt className="text-text-secondary">Broker app value</dt>
                    <dd className="text-right tabular-nums text-text-primary">
                      {m(d.broker_value.amount, d.broker_value.currency)}
                      <span className="block text-[10px] text-text-secondary">
                        {d.broker_value.date}
                        {!missing.length && Math.abs(brokerDiff) >= 0.01 && ` · dashboard ${showBalances ? formatMoney(Math.abs(brokerDiff), native) : "•••"} ${brokerDiff > 0 ? "higher" : "lower"}`}
                      </span>
                    </dd>
                  </>
                )}
              </dl>
              <p className="mt-3 flex items-center gap-1.5 text-[11px] text-text-secondary">
                {stale || missing.length ? <AlertTriangle className="h-3.5 w-3.5 money-status-warning" aria-hidden /> : <Clock className="h-3.5 w-3.5" aria-hidden />}
                {missing.length
                  ? `No price for ${missing.join(", ")}`
                  : sources.size === 0
                    ? "Cash only"
                    : `${stale ? "Stale price · " : ""}${[...sources].join(" + ")}${latest ? `, last trade ${formatQuoteTime(latest)}` : ""}`}
              </p>
              {showBalances && !registered && shares.length > 0 && (
                <SaleEstimate account={acct} securities={shares} proceeds={proceeds}
                  availableCash={availableCash} onSaved={onSaved} />
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
