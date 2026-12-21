"use client";

import { cn } from "@/lib/utils";
import type { CurrencyCode } from "@/lib/money/database.types";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { ChevronDown, CloudOff, RotateCw, X } from "lucide-react";

/* ------------------------------------------------------------------ */
/*  Stat Card                                                         */
/* ------------------------------------------------------------------ */
interface StatCardProps {
  title: string;
  value: ReactNode;
  subtitle?: string;
  icon?: ReactNode;
  trend?: { value: number; label: string };
  className?: string;
}

// Stat cards are numbers: label, figure, context. `icon` is accepted but not drawn.
export function StatCard({ title, value, subtitle, trend, className }: StatCardProps) {
  return (
    <div className={cn("money-surface money-stat p-5 sm:p-6", className)}>
      <p className="money-stat-label">{title}</p>
      <p className="money-stat-value">{value}</p>
      {subtitle && <p className="mt-1.5 text-xs leading-snug text-text-secondary">{subtitle}</p>}
      {trend && (
        <p className={cn("mt-1 text-xs font-medium", trend.value >= 0 ? "money-status-positive" : "money-status-negative")}>
          {trend.value >= 0 ? "+" : ""}
          {trend.value.toFixed(1)}% {trend.label}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Progress Bar                                                      */
/* ------------------------------------------------------------------ */
interface ProgressBarProps {
  value: number;
  max: number;
  label?: string;
  showPercentage?: boolean;
  color?: string;
  className?: string;
}

export function ProgressBar({
  value,
  max,
  label,
  showPercentage = true,
  color = "bg-accent",
  className,
}: ProgressBarProps) {
  const pct = max > 0 ? Math.max(0, Math.min((value / max) * 100, 100)) : 0;
  return (
    <div className={cn("space-y-1", className)}>
      {(label || showPercentage) && (
        <div className="flex items-center justify-between text-xs">
          {label && <span className="text-text-secondary">{label}</span>}
          {showPercentage && (
            <span className="font-medium text-text-primary">{pct.toFixed(0)}%</span>
          )}
        </div>
      )}
      <div role="progressbar" aria-label={label || "Progress"} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-bg-elevated">
        <div
          className={cn("h-full rounded-full transition-colors duration-500", color)}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Page Header                                                       */
/* ------------------------------------------------------------------ */
interface PageHeaderProps {
  title: string;
  description?: string;
  /** The page explains itself: leave the description off phones. */
  quiet?: boolean;
  action?: ReactNode;
}

export function PageHeader({ title, description, quiet, action }: PageHeaderProps) {
  return (
    <div className="money-page-header mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between lg:mb-8">
      <div>
        <h1 className="text-3xl font-semibold tracking-[-0.045em] text-text-primary sm:text-4xl">{title}</h1>
        {description && (
          <p className={cn("mt-2 text-sm text-text-secondary", quiet && "max-sm:hidden")}>{description}</p>
        )}
      </div>
      {action && <div className="money-page-actions w-full flex-shrink-0 sm:w-auto">{action}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Empty State                                                       */
/* ------------------------------------------------------------------ */
interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="money-surface flex flex-col items-center justify-center px-6 py-16 text-center sm:py-20">
      {icon && (
        <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-[16px] bg-accent/10 text-accent [&_svg]:h-6 [&_svg]:w-6">
          {icon}
        </div>
      )}
      <h3 className="font-display text-title-2 text-text-primary">{title}</h3>
      <p className="mt-1.5 max-w-sm text-subhead text-text-secondary">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Modal / Dialog wrapper                                            */
/* ------------------------------------------------------------------ */
interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  className?: string;
}

export function Modal({ open, onClose, title, children, className }: ModalProps) {
  const returnFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (open) return;
    // Safari does not focus buttons on touch. Remember the opener explicitly.
    const rememberOpener = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>("button, a, [role=button]") : null;
      if (target) returnFocus.current = target;
    };
    document.addEventListener("pointerdown", rememberOpener, true);
    return () => document.removeEventListener("pointerdown", rememberOpener, true);
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent aria-describedby={undefined} onOpenAutoFocus={(event) => {
          if (!returnFocus.current && document.activeElement instanceof HTMLElement && document.activeElement !== document.body) returnFocus.current = document.activeElement;
          // On touch screens, focusing the first field pops a picker or keyboard over the sheet
          // before anything can be read. Only an explicit autoFocus field (an amount) gets focus.
          if (window.matchMedia("(pointer: coarse)").matches) {
            event.preventDefault();
            const target = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
            const intended = target?.querySelector<HTMLElement>("input[data-autofocus]");
            (intended ?? target)?.focus({ preventScroll: true });
          }
        }} onCloseAutoFocus={event => { if (returnFocus.current?.isConnected) { event.preventDefault(); returnFocus.current.focus(); } }} className={cn("money-form-dialog max-w-lg", className)}>
        <DialogTitle className="mb-6 pr-10">{title}</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/*  Money formatter                                                   */
/* ------------------------------------------------------------------ */
export { formatMoney, formatMoneyCompact } from "@/lib/money/format";

export const HIDDEN_BALANCE = "••••••";

/* ------------------------------------------------------------------ */
/*  EST timezone helpers                                               */
/* ------------------------------------------------------------------ */
const TZ = "America/New_York";

/** Current date/time in EST */
export function nowEST(): Date {
  return new Date(
    new Date().toLocaleString("en-US", { timeZone: TZ })
  );
}

/** Today's date string in EST as YYYY-MM-DD */
export function todayEST(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

/* ------------------------------------------------------------------ */
/*  Category colors                                                    */
/* ------------------------------------------------------------------ */

const CATEGORY_COLOR_MAP: Record<string, { tw: string; hex: string }> = {
  Food:            { tw: "bg-[#d4875f]", hex: "#d4875f" },
  Transport:       { tw: "bg-[#6581c3]", hex: "#6581c3" },
  Bills:           { tw: "bg-[#8072b2]", hex: "#8072b2" },
  Rent:            { tw: "bg-[#c45f5f]", hex: "#c45f5f" },
  Fun:             { tw: "bg-[#bc7297]", hex: "#bc7297" },
  Health:          { tw: "bg-[#4f8f7e]", hex: "#4f8f7e" },
  "Personal Care": { tw: "bg-[#966c98]", hex: "#966c98" },
  Education:       { tw: "bg-[#6879ad]", hex: "#6879ad" },
  Shopping:        { tw: "bg-[#b66f7f]", hex: "#b66f7f" },
  Groceries:       { tw: "bg-[#789461]", hex: "#789461" },
  Entertainment:  { tw: "bg-[#ac6878]", hex: "#ac6878" },
  Savings:         { tw: "bg-[#478596]", hex: "#478596" },
  Travel:          { tw: "bg-[#568ba1]", hex: "#568ba1" },
  Insurance:       { tw: "bg-[#607a96]", hex: "#607a96" },
  Subscriptions:   { tw: "bg-[#756baa]", hex: "#756baa" },
  Other:           { tw: "bg-[#7d8490]", hex: "#7d8490" },
};

const FALLBACK_COLORS = [
  { tw: "bg-[#4f8f7e]", hex: "#4f8f7e" },
  { tw: "bg-[#568ba1]", hex: "#568ba1" },
  { tw: "bg-[#6879ad]", hex: "#6879ad" },
  { tw: "bg-[#d4875f]", hex: "#d4875f" },
  { tw: "bg-[#ac6878]", hex: "#ac6878" },
  { tw: "bg-[#789461]", hex: "#789461" },
  { tw: "bg-[#607a96]", hex: "#607a96" },
  { tw: "bg-[#b66f7f]", hex: "#b66f7f" },
  { tw: "bg-[#c45f5f]", hex: "#c45f5f" },
  { tw: "bg-[#756baa]", hex: "#756baa" },
];

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function getCategoryColorTw(category: string): string {
  const entry = CATEGORY_COLOR_MAP[category];
  if (entry) return entry.tw;
  return FALLBACK_COLORS[hashStr(category) % FALLBACK_COLORS.length].tw;
}

export function getCategoryColorHex(category: string): string {
  const entry = CATEGORY_COLOR_MAP[category];
  if (entry) return entry.hex;
  return FALLBACK_COLORS[hashStr(category) % FALLBACK_COLORS.length].hex;
}

/* ------------------------------------------------------------------ */
/*  Phone collapse: summary row on phones, full content on larger     */
/* ------------------------------------------------------------------ */
export function useIsPhone() {
  const [phone, setPhone] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const on = () => setPhone(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return phone;
}

/** Progressive disclosure for long pages: phones see a one-line summary that expands. */
export function PhoneCollapse({ title, summary, tour, children }: { title: string; summary?: ReactNode; tour?: string; children: ReactNode }) {
  const phone = useIsPhone();
  const [open, setOpen] = useState(false);
  if (!phone) return <>{children}</>;
  return (
    <section className="phone-collapse mt-2.5" data-tour={open ? undefined : tour}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="money-surface flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <span className="text-subhead font-semibold text-text-primary">{title}</span>
        <span className="flex items-center gap-2 text-subhead tabular-nums text-text-secondary">
          {summary}
          <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden />
        </span>
      </button>
      {open && <div className="phone-collapse-body">{children}</div>}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Skeletons: hold the layout while data loads, so nothing jumps      */
/* ------------------------------------------------------------------ */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn("ds-skeleton block rounded-lg", className)} />;
}

export function PageLoadError({ retry }: { retry: () => Promise<void> }) {
  const [pending, setPending] = useState(false);
  return (
    <div role="alert" aria-busy={pending}>
      <EmptyState
        icon={<CloudOff className="h-6 w-6" aria-hidden />}
        title="Couldn’t load your data"
        description="Check your connection and try again."
        action={
          <button
            className="money-primary-action inline-flex min-h-11 items-center gap-2 rounded-full px-5"
            disabled={pending}
            onClick={async () => {
              setPending(true);
              try { await retry(); } finally { setPending(false); }
            }}
          >
            <RotateCw className={cn("h-4 w-4", pending && "animate-spin")} aria-hidden />
            {pending ? "Retrying…" : "Try again"}
          </button>
        }
      />
    </div>
  );
}

/** Page placeholder shaped like the real page: title, figures, then rows. */
export function PageSkeleton({ stats = 3, rows = 6 }: { stats?: number; rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="animate-in fade-in duration-300">
      <Skeleton className="h-9 w-48 sm:h-10" />
      <Skeleton className="mt-3 h-4 w-72 max-w-full" />
      <div className={cn("mt-8 grid gap-3 sm:gap-4", stats >= 3 ? "grid-cols-2 lg:grid-cols-3" : "grid-cols-2")}>
        {Array.from({ length: stats }, (_, i) => (
          <div key={i} className={cn("money-surface p-5 sm:p-6", stats === 3 && i === 0 && "col-span-2 lg:col-span-1")}>
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="mt-4 h-7 w-36 max-w-full" />
          </div>
        ))}
      </div>
      <div className="money-surface mt-6 divide-y divide-[color:var(--border-subtle)]">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center justify-between gap-4 px-4 py-4 sm:px-5">
            <div className="min-w-0 flex-1">
              <Skeleton className="h-4 w-40 max-w-full" />
              <Skeleton className="mt-2 h-3 w-56 max-w-full" />
            </div>
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </div>
      <span className="sr-only">Loading</span>
    </div>
  );
}
