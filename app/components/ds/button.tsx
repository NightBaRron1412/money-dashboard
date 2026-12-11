"use client";

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/**
 * Buttons. Press feedback is a 0.97 scale on the press token; hover only darkens.
 * primary: ink pill (the main action on a screen, at most one)
 * accent: blue fill (confirming inside a sheet or dialog)
 * secondary: neutral fill
 * ghost: no fill until hover
 * destructive: soft red; use for delete and sign out
 */
export const buttonStyles = cva(
  "relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold transition-[transform,background-color,color,opacity,box-shadow] duration-press ease-out active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-text-primary text-bg-main hover:opacity-[0.88]",
        accent: "bg-accent-fill text-white hover:bg-accent-fill/90",
        secondary: "bg-bg-elevated text-text-primary hover:bg-text-primary/[0.09]",
        ghost: "text-text-primary hover:bg-bg-elevated",
        destructive: "bg-negative/10 text-negative hover:bg-negative/[0.16]",
        link: "h-auto rounded-md px-0 text-accent hover:underline active:scale-100",
      },
      size: {
        sm: "h-9 px-3.5 text-footnote [&_svg]:h-4 [&_svg]:w-4",
        md: "h-11 px-5 text-subhead [&_svg]:h-[18px] [&_svg]:w-[18px]",
        lg: "h-[52px] px-6 text-body [&_svg]:h-5 [&_svg]:w-5",
      },
      block: { true: "w-full" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonStyles> {
  asChild?: boolean;
  /** Shows a spinner in place of the leading icon and blocks presses. */
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, block, asChild, loading, disabled, children, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        ref={ref}
        className={cn(buttonStyles({ variant, size, block }), className)}
        disabled={asChild ? undefined : disabled || loading}
        aria-busy={loading || undefined}
        {...props}
      >
        {asChild ? (
          children
        ) : (
          <>
            {loading ? <Spinner /> : null}
            {children}
          </>
        )}
      </Comp>
    );
  }
);
Button.displayName = "Button";

export interface IconButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "aria-label">,
    Pick<VariantProps<typeof buttonStyles>, "variant"> {
  /** Required: icon-only buttons need a name. */
  label: string;
  size?: "sm" | "md";
}

/** A round icon button. 44px hit area at md, 36px at sm (only inside dense rows). */
export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ className, variant = "ghost", size = "md", label, title, ...props }, ref) => (
    <button
      ref={ref}
      aria-label={label}
      title={title ?? label}
      className={cn(
        buttonStyles({ variant }),
        "px-0",
        variant === "ghost" && "text-text-secondary hover:text-text-primary",
        size === "md" ? "h-11 w-11 [&_svg]:h-[18px] [&_svg]:w-[18px]" : "h-9 w-9 [&_svg]:h-4 [&_svg]:w-4",
        className
      )}
      {...props}
    />
  )
);
IconButton.displayName = "IconButton";

export function Spinner({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn("h-4 w-4 animate-spin", className)}>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
