"use client";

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
  return (
    <>
      <div ref={start} className="scroll-mt-24" />
      {children(limit)}
      {count > STEP && (
        <div className="flex items-center border-t border-border-subtle">
          {limit > STEP && limit < count && (
            <button
              type="button"
              className="min-h-11 shrink-0 pl-4 text-sm text-text-secondary"
              onClick={() => {
                setLimit(STEP);
                start.current?.scrollIntoView({ block: "start" });
              }}
            >
              Show less
            </button>
          )}
          <button
            type="button"
            className="money-more-rows gap-2 text-left text-sm"
            aria-label={limit < count ? `Show more ${label}` : `Show fewer ${label}`}
            onClick={() => {
              if (limit < count) setLimit(limit + STEP);
              else {
                setLimit(STEP);
                start.current?.scrollIntoView({ block: "start" });
              }
            }}
          >
            {limit < count ? "Show more" : "Show less"}
            <span aria-live="polite">
              {Math.min(count, limit)} of {count}
            </span>
          </button>
        </div>
      )}
    </>
  );
}
