"use client";

import { useEffect, useRef } from "react";

export type AddKind = "expense" | "income" | "transfer" | "alert";
const EVENT = "money:add";

/**
 * Opens a page's add form when asked from anywhere: `?add=<kind>` on arrival,
 * or an in-page event when the page is already open (same-route pushes don't remount).
 */
export function useAddIntent(kind: AddKind, open: () => void, ready = true) {
  const openRef = useRef(open);
  useEffect(() => { openRef.current = open; });
  useEffect(() => {
    if (!ready) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("add") === kind) {
      params.delete("add");
      const qs = params.toString();
      window.history.replaceState(window.history.state, "", window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash);
      openRef.current();
    }
    const onAdd = (e: Event) => { if ((e as CustomEvent<AddKind>).detail === kind) openRef.current(); };
    window.addEventListener(EVENT, onAdd);
    return () => window.removeEventListener(EVENT, onAdd);
  }, [kind, ready]);
}

export function requestAdd(kind: AddKind, path: string, push: (href: string) => void) {
  if (window.location.pathname === path) window.dispatchEvent(new CustomEvent(EVENT, { detail: kind }));
  else push(`${path}?add=${kind}`);
}
