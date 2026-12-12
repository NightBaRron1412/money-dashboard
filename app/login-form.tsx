"use client";

import { useState, useCallback, useEffect } from "react";
import { useAuth } from "./auth-provider";
import { Lock, Delete, Loader2 } from "lucide-react";

const PIN_LENGTH = 6;

export function LoginForm() {
  const { signIn, setPin: setNewPin, pinExists } = useAuth();
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [shake, setShake] = useState(false);

  // Two modes: setting a new PIN (confirm step) or entering existing PIN
  const isSetupMode = pinExists === false;
  const [setupStep, setSetupStep] = useState<"enter" | "confirm">("enter");

  const triggerShake = () => {
    setShake(true);
    setTimeout(() => setShake(false), 500);
  };

  const handleDigit = useCallback(
    async (digit: string) => {
      if (loading) return;
      setError("");

      if (isSetupMode && setupStep === "confirm") {
        const next = confirmPin + digit;
        if (next.length > PIN_LENGTH) return;
        setConfirmPin(next);

        if (next.length === PIN_LENGTH) {
          if (next !== pin) {
            setError("PINs don't match. Try again.");
            setPin("");
            setConfirmPin("");
            setSetupStep("enter");
            triggerShake();
            return;
          }
          setLoading(true);
          try {
            await setNewPin(next);
          } catch (err: unknown) {
            setError(err instanceof Error ? err.message : "Failed to set PIN");
            setPin("");
            setConfirmPin("");
            setSetupStep("enter");
            triggerShake();
          } finally {
            setLoading(false);
          }
        }
        return;
      }

      // Normal mode: enter PIN
      const next = pin + digit;
      if (next.length > PIN_LENGTH) return;
      setPin(next);

      if (next.length === PIN_LENGTH) {
        if (isSetupMode) {
          // Move to confirm step
          setSetupStep("confirm");
          return;
        }

        // Verify PIN
        setLoading(true);
        try {
          await signIn(next);
        } catch (err: unknown) {
          setError(err instanceof Error ? err.message : "Invalid PIN");
          setPin("");
          triggerShake();
        } finally {
          setLoading(false);
        }
      }
    },
    [pin, confirmPin, loading, signIn, setNewPin, isSetupMode, setupStep]
  );

  const handleDelete = useCallback(() => {
    if (loading) return;
    setError("");
    if (isSetupMode && setupStep === "confirm") {
      setConfirmPin((p) => p.slice(0, -1));
    } else {
      setPin((p) => p.slice(0, -1));
    }
  }, [loading, isSetupMode, setupStep]);

  const currentPin = isSetupMode && setupStep === "confirm" ? confirmPin : pin;

  // Keyboard support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= "0" && e.key <= "9") {
        handleDigit(e.key);
      } else if (e.key === "Backspace") {
        handleDelete();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleDigit, handleDelete]);

  const title = isSetupMode ? "Secure your dashboard" : "Welcome back";
  const subtitle = isSetupMode
    ? setupStep === "confirm"
      ? "Confirm your PIN"
      : "Choose a 6-digit PIN"
    : "Enter your PIN";
  const keyClass =
    "flex h-[72px] w-[72px] items-center justify-center rounded-full bg-bg-secondary shadow-e1 dark:bg-bg-elevated dark:shadow-none font-display text-[28px] font-normal text-text-primary transition-[background-color,transform] duration-press ease-out hover:bg-text-primary/[0.09] active:scale-[0.94] active:bg-text-primary/[0.14] disabled:opacity-40 sm:h-[76px] sm:w-[76px]";

  // Still checking if PIN exists
  if (pinExists === null) {
    return (
      <div className="flex h-dvh items-center justify-center overflow-hidden bg-bg-main" role="status" aria-label="Loading">
        <Loader2 className="h-7 w-7 animate-spin text-text-tertiary" />
      </div>
    );
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-bg-main px-6 py-10">
      <div className="flex w-full max-w-[300px] flex-col items-center text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.svg" alt="" width={64} height={64} className="mb-6 h-16 w-16 rounded-[18px] shadow-e2" />
        <h1 className="font-display text-title-1 text-text-primary">{title}</h1>
        <p className="mt-1.5 text-subhead text-text-secondary" aria-live="polite">{subtitle}</p>

        <div
          className={`my-8 flex items-center gap-4 ${shake ? "animate-shake" : ""}`}
          role="img"
          aria-label={`${currentPin.length} of ${PIN_LENGTH} PIN digits entered`}
        >
          {Array.from({ length: PIN_LENGTH }).map((_, i) => (
            <span
              key={i}
              className={`h-3.5 w-3.5 rounded-full border-[1.5px] transition-[background-color,border-color,transform] duration-pop ease-out ${
                i < currentPin.length ? "scale-105 border-text-primary bg-text-primary" : "border-text-tertiary bg-transparent"
              }`}
            />
          ))}
        </div>

        <div className="mb-5 flex min-h-6 items-center justify-center text-footnote" aria-live="assertive">
          {error ? (
            <p className="font-medium text-negative">{error}</p>
          ) : loading ? (
            <p className="flex items-center gap-2 text-text-secondary"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Checking PIN…</p>
          ) : null}
        </div>

        <div className="grid grid-cols-3 gap-x-6 gap-y-4">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
            <button key={n} type="button" onClick={() => handleDigit(String(n))} disabled={loading} aria-label={`Enter ${n}`} className={keyClass}>
              {n}
            </button>
          ))}
          <div />
          <button type="button" onClick={() => handleDigit("0")} disabled={loading} aria-label="Enter 0" className={keyClass}>
            0
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={loading || currentPin.length === 0}
            aria-label="Delete last digit"
            className="flex h-[72px] w-[72px] items-center justify-center rounded-full text-text-secondary transition-[color,transform,opacity] duration-press ease-out hover:text-text-primary active:scale-[0.94] disabled:opacity-0 sm:h-[76px] sm:w-[76px]"
          >
            <Delete className="h-6 w-6" />
          </button>
        </div>

        <p className="mt-10 flex items-center gap-1.5 text-caption text-text-tertiary">
          <Lock className="h-3.5 w-3.5" aria-hidden /> {isSetupMode ? "Your PIN protects this dashboard on every device" : "Money is locked with your PIN"}
        </p>
      </div>
    </main>
  );
}
