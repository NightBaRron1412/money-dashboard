"use client";

import { useCallback, useEffect, useState } from "react";

const KEY = "money-period-month";
const VALID = /^(\d{4}-\d{2})?$/;

/**
 * One "YYYY-MM" period shared by Reports, Expenses and Credit Cards for the session,
 * so moving between views keeps the same month. `?month=` on arrival wins.
 * "" means all months.
 */
export function useSharedMonth(fallback = ""): [string, (month: string) => void] {
  const [month, setMonthState] = useState(fallback);
  useEffect(() => {
    try {
      const fromUrl = new URLSearchParams(window.location.search).get("month");
      const stored = fromUrl ?? sessionStorage.getItem(KEY);
      if (stored !== null && VALID.test(stored)) setMonthState(stored);
    } catch {
      /* storage unavailable: keep the fallback */
    }
  }, []);
  const setMonth = useCallback((next: string) => {
    setMonthState(next);
    try { sessionStorage.setItem(KEY, next); } catch { /* not persisted */ }
  }, []);
  return [month, setMonth];
}
