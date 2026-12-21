"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Surface: the one card. Solid (never glass), elevation 1, 22px corners.
 * Never put a Surface inside a Surface: group inside it with `bg-bg-elevated`.
 */
export function Surface({
  as: Comp = "div",
  padding = "md",
  interactive,
  className,
  ...props
}: React.HTMLAttributes<HTMLElement> & {
  as?: "div" | "section" | "article" | "li";
  padding?: "none" | "sm" | "md" | "lg";
  /** Deepens the shadow on hover. Never moves. */
  interactive?: boolean;
}) {
  return (
    <Comp
      className={cn(
        "min-w-0 rounded-card bg-bg-secondary shadow-e1",
        padding === "sm" && "p-4",
        padding === "md" && "p-5 sm:p-6",
        padding === "lg" && "p-6 sm:p-7",
        interactive && "ds-hover-lift transition-shadow duration-pop ease-out",
        className
      )}
      {...props}
    />
  );
}

/** Section title with an optional description and a trailing action. */
export function SectionHeader({
  title,
  description,
  action,
  as: Heading = "h2",
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  as?: "h2" | "h3";
  className?: string;
}) {
  return (
    <div className={cn("mb-3 flex items-end justify-between gap-4 sm:mb-4", className)}>
      <div className="min-w-0">
        <Heading className="font-display text-title-2 text-text-primary">{title}</Heading>
        {description ? <p className="mt-1 text-subhead text-text-secondary">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/**
 * A list row, iOS style: leading icon, title and subtitle, trailing value.
 * Give it `href` or `onClick` to make the whole row a target with a chevron.
 * Use inside a <List>, which draws the inset hairlines between rows.
 */
export function ListRow({
  leading,
  title,
  subtitle,
  trailing,
  trailingSub,
  href,
  onClick,
  chevron,
  className,
}: {
  leading?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  trailing?: React.ReactNode;
  trailingSub?: React.ReactNode;
  href?: string;
  onClick?: () => void;
  chevron?: boolean;
  className?: string;
}) {
  const body = (
    <>
      {leading ? <span className="flex shrink-0 items-center">{leading}</span> : null}
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 break-words text-body font-medium text-text-primary">{title}</span>
        {subtitle ? <span className="mt-0.5 block truncate text-footnote text-text-secondary">{subtitle}</span> : null}
      </span>
      {trailing || trailingSub ? (
        <span className="shrink-0 text-right">
          {trailing ? <span className="block text-body font-medium tabular-nums text-text-primary">{trailing}</span> : null}
          {trailingSub ? <span className="mt-0.5 block text-footnote tabular-nums text-text-tertiary">{trailingSub}</span> : null}
        </span>
      ) : null}
      {(href || onClick) && chevron !== false ? <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-text-tertiary" /> : null}
    </>
  );
  const rowClass = cn(
    "ds-row relative flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left sm:px-5",
    (href || onClick) && "transition-colors duration-pop ease-out hover:bg-text-primary/[0.035] active:bg-text-primary/[0.06]",
    className
  );
  if (href) return <Link href={href as never} className={rowClass}>{body}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={rowClass}>{body}</button>;
  return <div className={rowClass}>{body}</div>;
}

/** Groups ListRows on one surface with inset separators. */
export function List({ className, children, inset = true }: { className?: string; children: React.ReactNode; inset?: boolean }) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-card bg-bg-secondary shadow-e1",
        inset
          ? "[&>.ds-row+.ds-row]:before:absolute [&>.ds-row+.ds-row]:before:left-4 [&>.ds-row+.ds-row]:before:right-0 [&>.ds-row+.ds-row]:before:top-0 [&>.ds-row+.ds-row]:before:h-px [&>.ds-row+.ds-row]:before:bg-border-subtle [&>.ds-row+.ds-row]:before:content-[''] sm:[&>.ds-row+.ds-row]:before:left-5"
          : "divide-y divide-border-subtle",
        className
      )}
    >
      {children}
    </div>
  );
}

/** A labeled figure: label, value, then one line of context. */
export function StatTile({
  label,
  value,
  detail,
  tone,
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  detail?: React.ReactNode;
  tone?: "positive" | "caution" | "negative";
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 rounded-tile bg-bg-secondary p-4 shadow-e1 sm:p-5", className)}>
      <p className="text-footnote text-text-secondary">{label}</p>
      <p
        className={cn(
          "mt-1.5 font-display text-title-2 tabular-nums text-text-primary",
          tone === "positive" && "text-positive",
          tone === "caution" && "text-caution",
          tone === "negative" && "text-negative"
        )}
      >
        {value}
      </p>
      {detail ? <p className="mt-1 text-footnote text-text-tertiary">{detail}</p> : null}
    </div>
  );
}
