import type { Account, CurrencyCode, Holding } from "./database.types";
import { getInvestmentCash } from "./account-balances";
import { convertCurrency, plausibleFx, type FxRates } from "./fx";
import { isCashSymbol, quoteCurrency } from "./net-worth";
import { isQuoteStale } from "./quotes";
import { estimateOntarioSale } from "./ontario-sale";

type Quotes = Record<string, { price: number; currency: string; asOf?: string | null } | undefined>;

export function espAccount(accounts: Account[]) {
  const eligible = accounts.filter(a => a.type === "investing" && !a.archived && !registered(a));
  const configured = eligible.filter(a => a.balance_details?.ontario_sale_2026?.employment);
  const matches = configured.length ? configured : eligible.filter(a => /\b(?:E?ESPP?|employee stock purchase)\b/i.test(a.name));
  return matches.length === 1 ? matches[0] : undefined;
}

export function registered(account: Account) {
  return /\b(TFSA|RRSP|RRIF|FHSA|RESP|RDSP|LIRA|LIF|DPSP|RPP|CELI|REER)\b/i.test(account.name);
}

export function positionKey(shares: Holding[]) {
  return JSON.stringify(shares.map(h => [h.id, h.symbol, h.shares, h.cost_basis, h.cost_currency])
    .sort(([a], [b]) => String(a).localeCompare(String(b))));
}

// Use current FX for proceeds only. The saved ACB is already in historical CAD.
export function brokerageSale(account: Account, holdings: Holding[], balance: number, quotes: Quotes, fx: FxRates) {
  const securities = holdings.filter(h => h.account_id === account.id && !isCashSymbol(h.symbol) && h.shares > 0);
  const hasFx = plausibleFx(fx);
  const ready = securities.every(h => {
    const q = quotes[h.symbol.toUpperCase()];
    return q && Number.isFinite(q.price) && q.price > 0 && !isQuoteStale(q.asOf) &&
      (q.currency === "CAD" || (hasFx && ["USD", "EGP"].includes(q.currency)));
  });
  const proceeds = ready ? securities.reduce((sum, h) => {
    const q = quotes[h.symbol.toUpperCase()]!;
    return sum + convertCurrency(h.shares * q.price, quoteCurrency(q.currency), "CAD", fx);
  }, 0) : null;
  const cash = Object.entries(getInvestmentCash(account, balance, holdings)) as [CurrencyCode, number][];
  const reserved = account.balance_details?.reserved?.amount ?? 0;
  const cashReady = hasFx || (cash.every(([c, v]) => !v || c === "CAD") && (!reserved || account.currency === "CAD"));
  const availableCash = cashReady ? cash.reduce((sum, [c, v]) => sum + convertCurrency(v, c, "CAD", fx), 0)
    - convertCurrency(reserved, account.currency, "CAD", fx) : null;
  const saved = account.balance_details?.ontario_sale_2026;
  const positions = positionKey(securities);
  const changed = !!saved && saved.positions !== positions;
  const result = saved && !changed && proceeds !== null && availableCash !== null
    ? estimateOntarioSale(saved, proceeds, availableCash) : null;
  return { securities, proceeds, availableCash, result, positions, changed };
}

export function saleTotals(sale: ReturnType<typeof brokerageSale>, checking: number, netWorth: number | null,
  base: CurrencyCode, fx: FxRates) {
  if (!sale.result || !plausibleFx(fx)) return null;
  const { spendable, tax, proceeds, availableCash } = sale.result;
  const convert = (v: number) => convertCurrency(v, "CAD", base, fx);
  return {
    afterTax: netWorth === null ? null : netWorth - convert(proceeds + availableCash - spendable),
    spendable: checking + convert(spendable),
    tax: convert(tax),
  };
}
