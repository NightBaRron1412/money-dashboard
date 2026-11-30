"use client";

import { useCallback, useEffect, useState } from "react";
import type { FxRates } from "@/lib/money/fx";
import { DEFAULT_FX } from "@/lib/money/fx";

const CACHE_KEY = "money:fx-rates";

const FRESH_MS = 10 * 60 * 1000;

function loadCachedRates(): { rates: FxRates; ageMs: number } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const { rates, ts } = JSON.parse(raw);
      if (rates?.USDCAD > 0 && rates?.USDEGP > 0) return { rates, ageMs: Date.now() - ts };
    }
  } catch {}
  return null;
}

function saveCachedRates(rates: FxRates) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ rates, ts: Date.now() }));
  } catch {}
}

export function useMoneyFx() {
  const [fx, setFx] = useState<FxRates>(DEFAULT_FX);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/stocks?symbols=USDCAD=X,USDEGP=X");
      const data = await res.json();
      const USDCAD = data?.results?.["USDCAD=X"]?.price;
      const USDEGP = data?.results?.["USDEGP=X"]?.price;
      if (Number.isFinite(USDCAD) && USDCAD > 0 && Number.isFinite(USDEGP) && USDEGP > 0) {
        const rates = { USDCAD, USDEGP };
        setFx(rates);
        saveCachedRates(rates);
      }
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
      if (cached) setFx(cached.rates); // fallback if the live fetch fails
      refresh();
    }
    const id = setInterval(refresh, FRESH_MS);
    return () => { clearInterval(id); if (first) clearTimeout(first); };
  }, [refresh]);

  return { fx, loading, ready, refresh };
}
