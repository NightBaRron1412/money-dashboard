"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import { useWorkspaceState } from "../hooks/use-money-data";

const STEP = 20;

/** Limit rendering only. Callers filter, calculate balances and sort the full list. */
export function PagedList({
  count,
  label,
  children,
  remember,
}: {
  count: number;
  label: string;
  remember?: string;
  children: (limit: number) => ReactNode;
}) {
  const [saved, save] = useWorkspaceState("list." + label, { key: "", limit: STEP });
  const [local, setLocal] = useState(STEP);
  const limit = remember ? (saved.key === remember ? saved.limit : STEP) : local;
  const setLimit = (next: number) =>
    remember ? save({ key: remember, limit: next }) : setLocal(next);
  const start = useRef<HTMLDivElement>(null);
  const visible = Math.min(limit, count);
  const more = visible < count;
  const collapse = () => {
    setLimit(STEP);
    start.current?.focus({ preventScroll: true });
    start.current?.scrollIntoView({ block: "start" });
  };

  return (
    <>
      <div ref={start} tabIndex={-1} className="scroll-mt-24 outline-none" />
      {children(limit)}
      {count > STEP && (
        <div className="history-footer">
          <div aria-hidden="true" className="history-progress">
            <div style={{ transform: `scaleX(${visible / count})` }} />
          </div>
          {limit > STEP && more && (
            <button
              type="button"
              className="history-collapse"
              aria-label={`Show fewer ${label}`}
              onClick={collapse}
            >
              <ChevronUp size={18} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className="money-more-rows gap-2 text-left text-sm"
            aria-label={more ? `Show more ${label}` : `Show fewer ${label}`}
            onClick={() => (more ? setLimit(limit + STEP) : collapse())}
          >
            <span className="inline-flex items-center gap-1">
              {more ? "Show more" : "Show less"}
              {more ? (
                <ChevronDown size={16} aria-hidden="true" />
              ) : (
                <ChevronUp size={16} aria-hidden="true" />
              )}
            </span>
            <span className="row-count tabular-nums" aria-live="polite" aria-atomic="true">
              {visible} of {count}
            </span>
          </button>
        </div>
      )}
    </>
  );
}
