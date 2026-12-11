"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Form fields: label above, 48px control, hint or error below.
 * Inputs sit on the fill color and lift to the surface color with an accent ring on focus.
 * Text is 16px on phones so iOS never zooms the page.
 */
const control =
  "block w-full min-w-0 rounded-input border border-transparent bg-bg-elevated px-3.5 text-body text-text-primary placeholder:text-text-tertiary transition-[background-color,border-color,box-shadow] duration-pop ease-out hover:border-border-subtle focus:border-accent focus:bg-bg-secondary focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--accent)_16%,transparent)] focus:outline-none disabled:opacity-50 aria-[invalid=true]:border-negative";

export function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
  className,
  optional,
}: {
  label: string;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  htmlFor?: string;
  children: React.ReactNode;
  className?: string;
  optional?: boolean;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-footnote font-medium text-text-secondary">
        {label}
        {optional ? <span className="font-normal text-text-tertiary"> (optional)</span> : null}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-footnote text-negative">
          {error}
        </p>
      ) : hint ? (
        <p className="text-footnote text-text-tertiary">{hint}</p>
      ) : null}
    </div>
  );
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => <input ref={ref} className={cn(control, "h-12", className)} {...props} />
);
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => <textarea ref={ref} className={cn(control, "min-h-[96px] resize-y py-3", className)} {...props} />
);
Textarea.displayName = "Textarea";

/** Native select, so phones get their own picker. The chevron comes from globals.css. */
export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...props }, ref) => <select ref={ref} className={cn(control, "h-12 pr-10", className)} {...props} />
);
Select.displayName = "Select";

/**
 * Large amount entry: currency code inside the field, figures right-aligned and tabular.
 * Keeps the value as the raw string the user typed; parse it where you submit.
 */
export const AmountInput = React.forwardRef<
  HTMLInputElement,
  Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> & { currency: string }
>(({ className, currency, ...props }, ref) => (
  <div className={cn("relative", className)}>
    <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-subhead font-medium text-text-tertiary">{currency}</span>
    <input
      ref={ref}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      className={cn(control, "h-16 pl-16 pr-4 text-right font-display text-title-1 tabular-nums")}
      {...props}
    />
  </div>
));
AmountInput.displayName = "AmountInput";
