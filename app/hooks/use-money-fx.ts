"use client";

import { useCallback, useEffect, useState } from "react";
import type { FxRates } from "@/lib/money/fx";
import { DEFAULT_FX, plausibleFx } from "@/lib/money/fx";

const CACHE_KEY = "money:fx-rates";

const FRESH_MS = 10 * 60 * 1000;

function loadCachedRates(): { rates: FxRates; ageMs: number } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const { rates, ts } = JSON.parse(raw);
      if (plausibleFx(rates)) return { rates, ageMs: Date.now() - ts };
    }
  } catch {}
  return null;
}

function saveCachedRates(rates: FxRates) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ rates, ts: Date.now() }));
  } catch {}
}

let pendingRates: Promise<FxRates | null> | null = null;

function requestRates() {
  if (!pendingRates) {
    pendingRates = fetch("/api/stocks?symbols=USDCAD=X,USDEGP=X", { signal: AbortSignal.timeout(10000) })
      .then(response => response.json())
      .then(data => {
        const rates = {
          USDCAD: data?.results?.["USDCAD=X"]?.price,
          USDEGP: data?.results?.["USDEGP=X"]?.price,
        };
        if (!plausibleFx(rates)) return null;
        saveCachedRates(rates);
        return rates;
      })
      .finally(() => { pendingRates = null; });
  }
  return pendingRates;
}

export function useMoneyFx() {
  const [fx, setFx] = useState<FxRates>(DEFAULT_FX);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const rates = await requestRates();
      if (rates) setFx(rates);
    } catch {
      // keep current rates
    } finally {
      setLoading(false);
      setReady(true);
    }
  }, []);

  // Show final numbers once: fresh cached rates are used as-is (no refetch that would
  // nudge every total a moment later); otherwise totals wait for live rates.
  useEffect(() => {
    const cached = loadCachedRates();
    let first: ReturnType<typeof setTimeout> | undefined;
    if (cached && cached.ageMs < FRESH_MS) {
      setFx(cached.rates);
      setReady(true);
      first = setTimeout(refresh, FRESH_MS - cached.ageMs);
    } else {
      if (cached) {
        setFx(cached.rates);
        setReady(true);
      }
      refresh();
    }
    const id = setInterval(refresh, FRESH_MS);
    return () => { clearInterval(id); if (first) clearTimeout(first); };
  }, [refresh]);

  return { fx, loading, ready, refresh };
}
