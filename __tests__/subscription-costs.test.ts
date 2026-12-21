import { describe, expect, it } from "vitest";
import {
  renewalDays,
  subscriptionMonthlyEquivalent,
  subscriptionYearlyEquivalent,
} from "@/lib/money/subscription-costs";

describe("subscription cost equivalents", () => {
  it.each([
    ["weekly", 10, 520],
    ["bi-weekly", 10, 260],
    ["monthly", 10, 120],
    ["yearly", 10, 10],
  ] as const)("annualizes a %s subscription exactly", (frequency, amount, yearly) => {
    expect(subscriptionYearlyEquivalent(amount, frequency)).toBe(yearly);
    expect(subscriptionMonthlyEquivalent(amount, frequency)).toBeCloseTo(yearly / 12);
  });
});

it("counts calendar days through DST and keeps past due dates negative", () => {
  expect(renewalDays("2026-11-02", "2026-10-26")).toBe(7);
  expect(renewalDays("2026-03-08", "2026-03-09")).toBe(-1);
  expect(renewalDays("2026-12-31", "2026-12-31")).toBe(0);
});
