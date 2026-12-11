"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/** A placeholder shaped like the content it stands for, with a soft sweep. */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn("ds-skeleton block rounded-chip", className)} />;
}

/** One line of guidance and a single action. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center px-6 py-14 text-center", className)}>
      {icon ? (
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-bg-elevated text-text-secondary [&_svg]:h-6 [&_svg]:w-6">
          {icon}
        </div>
      ) : null}
      <h3 className="font-display text-headline text-text-primary">{title}</h3>
      {description ? <p className="mt-1.5 max-w-sm text-subhead text-text-secondary">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

/** A calm inline notice for states such as "prices unavailable". Not for errors that block. */
export function Notice({
  tone = "neutral",
  icon,
  children,
  className,
}: {
  tone?: "neutral" | "caution" | "negative";
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "negative" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-3 rounded-tile px-4 py-3 text-subhead [&_svg]:mt-0.5 [&_svg]:h-[18px] [&_svg]:w-[18px] [&_svg]:shrink-0",
        tone === "neutral" && "bg-bg-elevated text-text-secondary",
        tone === "caution" && "bg-caution/10 text-text-primary [&_svg]:text-caution",
        tone === "negative" && "bg-negative/[0.08] text-text-primary [&_svg]:text-negative",
        className
      )}
    >
      {icon}
      <div className="min-w-0">{children}</div>
    </div>
  );
}
