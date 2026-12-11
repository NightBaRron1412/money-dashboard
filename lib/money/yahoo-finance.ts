/**
 * Shared Yahoo Finance quote fetcher.
 * Used by both the /api/stocks route and server-side helpers (server-fx.ts).
 * Keeps a single crumb/cookie cache per process to avoid duplicate auth requests.
 */

import { parseYahooChart, type PriceHistory } from "./net-worth-history";

export interface QuoteResult {
  price: number;
  previousClose: number;
  change: number;
  changePercent: number;
  name: string;
  currency: string;
  /** ISO time of the last trade the price reflects; absent for local cash symbols. */
  asOf?: string | null;
  /** Where the price came from, shown next to it. */
  source?: string;
}

/* ---------- Yahoo crumb/cookie cache ---------- */
let cachedCrumb: string | null = null;
let cachedCookie: string | null = null;
let crumbExpiresAt = 0;
const YAHOO_TIMEOUT_MS = 12_000;

async function getYahooCrumb(): Promise<{ crumb: string; cookie: string }> {
  if (cachedCrumb && cachedCookie && Date.now() < crumbExpiresAt) {
    return { crumb: cachedCrumb, cookie: cachedCookie };
  }

  const initRes = await fetch("https://fc.yahoo.com", {
    headers: { "User-Agent": "Mozilla/5.0" },
    redirect: "manual",
    signal: AbortSignal.timeout(YAHOO_TIMEOUT_MS),
  });

  const setCookies = initRes.headers.getSetCookie?.() ?? [];
  const cookieStr = setCookies.map((c) => c.split(";")[0]).join("; ");

  const crumbRes = await fetch(
    "https://query2.finance.yahoo.com/v1/test/getcrumb",
    {
      headers: { "User-Agent": "Mozilla/5.0", Cookie: cookieStr },
      signal: AbortSignal.timeout(YAHOO_TIMEOUT_MS),
    }
  );

  if (!crumbRes.ok) {
    throw new Error(`Failed to get Yahoo crumb: ${crumbRes.status}`);
  }

  const crumb = await crumbRes.text();
  cachedCrumb = crumb;
  cachedCookie = cookieStr;
  crumbExpiresAt = Date.now() + 20 * 60 * 1000;

  return { crumb, cookie: cookieStr };
}

function parseQuotes(quotes: any[], results: Record<string, QuoteResult>) {
  for (const q of quotes) {
    const sym = (q.symbol as string).toUpperCase();
    results[sym] = {
      price: q.regularMarketPrice ?? 0,
      previousClose: q.regularMarketPreviousClose ?? 0,
      change: q.regularMarketChange ?? 0,
      changePercent: q.regularMarketChangePercent ?? 0,
      name: q.shortName ?? q.longName ?? sym,
      currency: q.currency ?? "USD",
      asOf: typeof q.regularMarketTime === "number" ? new Date(q.regularMarketTime * 1000).toISOString() : null,
      source: "Yahoo Finance",
    };
  }
}

/* ---------- Public API ---------- */

const LOCAL_SYMBOLS: Record<string, QuoteResult> = {
  CASH: { price: 1, previousClose: 1, change: 0, changePercent: 0, name: "Cash (USD)", currency: "USD" },
  CASHCAD: { price: 1, previousClose: 1, change: 0, changePercent: 0, name: "Cash (CAD)", currency: "CAD" },
};

const ALIASES: Record<string, string> = {
  GOLD: "GC=F",
};

/**
 * Egyptian Exchange prices. Yahoo stopped updating EGX ("XXX.CA") in July 2024, so these
 * come from TradingView's public screener endpoint (15-minute delayed, no key).
 * shortcut: undocumented endpoint, may change; on failure Yahoo's (stale) price is used.
 */
export async function fetchEgxQuotes(symbols: string[]): Promise<Record<string, QuoteResult>> {
  const out: Record<string, QuoteResult> = {};
  if (symbols.length === 0) return out;
  try {
    const res = await fetch("https://scanner.tradingview.com/egypt/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        symbols: { tickers: symbols.map((s) => `EGX:${s.replace(/\.CA$/i, "")}`) },
        columns: ["close", "change", "change_abs", "description", "currency"],
      }),
      signal: AbortSignal.timeout(YAHOO_TIMEOUT_MS),
    });
    if (!res.ok) return out;
    const data = (await res.json()) as { data?: { s: string; d: [number, number, number, string, string] }[] };
    for (const row of data.data ?? []) {
      const [close, changePct, changeAbs, name, currency] = row.d;
      if (!(typeof close === "number" && close > 0)) continue;
      out[`${row.s.replace(/^EGX:/, "")}.CA`] = {
        price: close,
        previousClose: close - (changeAbs ?? 0),
        change: changeAbs ?? 0,
        changePercent: changePct ?? 0,
        name: name ?? row.s,
        currency: currency || "EGP",
        asOf: null,
        source: "TradingView, 15-min delayed",
      };
    }
  } catch (err) {
    console.error("EGX quote fetch error:", err);
  }
  return out;
}

/**
 * Fetch quotes for an array of ticker symbols directly from Yahoo Finance.
 * Handles CASH/CASHCAD locally, resolves GOLD→GC=F alias, and does
 * crumb/cookie authentication automatically.
 */
export async function fetchYahooQuotes(
  symbols: string[]
): Promise<Record<string, QuoteResult>> {
  if (symbols.length === 0) return {};

  const requested = symbols.map((s) => s.toUpperCase().trim()).filter(Boolean);
  const results: Record<string, QuoteResult> = {};

  for (const sym of requested) {
    if (LOCAL_SYMBOLS[sym]) results[sym] = LOCAL_SYMBOLS[sym];
  }

  // Egyptian listings first; anything TradingView misses falls through to Yahoo.
  Object.assign(results, await fetchEgxQuotes(requested.filter((s) => s.endsWith(".CA"))));

  const tickers = [
    ...new Set(
      requested
        .filter((s) => !LOCAL_SYMBOLS[s] && !results[s])
        .map((s) => (ALIASES[s] ?? s).toUpperCase())
    ),
  ];

  if (tickers.length > 0) {
    try {
      const { crumb, cookie } = await getYahooCrumb();
      const encodedTickers = tickers.map(encodeURIComponent).join(",");
      const url = `https://query2.finance.yahoo.com/v7/finance/quote?symbols=${encodedTickers}&crumb=${encodeURIComponent(crumb)}`;

      let res = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0", Cookie: cookie },
        signal: AbortSignal.timeout(YAHOO_TIMEOUT_MS),
      });

      if (!res.ok) {
        cachedCrumb = null;
        const retry = await getYahooCrumb();
        const retryUrl = `https://query2.finance.yahoo.com/v7/finance/quote?symbols=${encodedTickers}&crumb=${encodeURIComponent(retry.crumb)}`;
        res = await fetch(retryUrl, {
          headers: { "User-Agent": "Mozilla/5.0", Cookie: retry.cookie },
          signal: AbortSignal.timeout(YAHOO_TIMEOUT_MS),
        });
      }

      if (res.ok) {
        const data = await res.json();
        parseQuotes(data?.quoteResponse?.result ?? [], results);
      }
    } catch (err) {
      console.error("Yahoo Finance fetch error:", err);
    }

    for (const t of tickers) {
      if (!results[t]) {
        results[t] = { price: 0, previousClose: 0, change: 0, changePercent: 0, name: t, currency: "USD" };
      }
    }

    for (const [reqSym, actualSym] of Object.entries(ALIASES)) {
      if (!requested.includes(reqSym)) continue;
      const actualKey = actualSym.toUpperCase();
      const q = results[actualKey];
      results[reqSym] = q
        ? reqSym === "GOLD" ? { ...q, name: "Gold (oz)", currency: "USD" } : q
        : { price: 0, previousClose: 0, change: 0, changePercent: 0, name: reqSym, currency: "USD" };
      if (!requested.includes(actualKey)) delete results[actualKey];
    }
  }

  return results;
}

/* ---------- Daily price history ---------- */

const historyCache = new Map<string, { value: PriceHistory | null; expiresAt: number }>();
const HISTORY_TTL_MS = 60 * 60 * 1000;
export const HISTORY_RANGES = ["3mo", "6mo", "1y", "2y"] as const;
export type HistoryRange = (typeof HISTORY_RANGES)[number];

/**
 * Daily closes per symbol from Yahoo's chart endpoint, which needs no crumb.
 * Cash symbols are skipped; a symbol Yahoo can't price comes back missing, and
 * the caller holds it at today's quote.
 */
export async function fetchYahooHistory(
  symbols: string[],
  range: HistoryRange = "1y"
): Promise<Record<string, PriceHistory>> {
  const requested = [...new Set(symbols.map((s) => s.toUpperCase().trim()).filter((s) => s && !LOCAL_SYMBOLS[s]))];
  const out: Record<string, PriceHistory> = {};
  await Promise.all(
    requested.map(async (sym) => {
      const key = `${sym}:${range}`;
      const hit = historyCache.get(key);
      if (hit && Date.now() < hit.expiresAt) {
        if (hit.value) out[sym] = hit.value;
        return;
      }
      const ticker = ALIASES[sym] ?? sym;
      try {
        const res = await fetch(
          `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=${range}&interval=1d`,
          { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(YAHOO_TIMEOUT_MS) }
        );
        const value = res.ok ? parseYahooChart(await res.json()) : null;
        if (value && sym === "GOLD") value.currency = "USD";
        historyCache.set(key, { value, expiresAt: Date.now() + (value ? HISTORY_TTL_MS : 5 * 60 * 1000) });
        if (value) out[sym] = value;
      } catch (err) {
        console.error(`Yahoo history fetch error for ${sym}:`, err);
      }
    })
  );
  return out;
}
