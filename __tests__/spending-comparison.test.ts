import { expect, it } from "vitest";
import { spendingComparison } from "@/lib/money/spending-comparison";

const fx = { USDCAD: 1.4, USDEGP: 50 };
const expense = (date: string, amount: number, category = "Food") =>
  ({
    date,
    amount,
    category,
    type: "expense",
    currency: "CAD",
    exclude_from_monthly: false,
  }) as const;

it("matches elapsed days across a year boundary and uses net personal spending", () => {
  const data = [
    expense("2026-12-10", 10),
    expense("2026-12-11", 100),
    {
      ...expense("2027-01-10", 50),
      currency: "USD" as const,
      refunded_amount: 10,
      personal_share_percent: 50,
    },
    { ...expense("2027-01-01", 500), exclude_from_monthly: true },
    { ...expense("2027-01-02", 200), type: "income" as const },
    expense("2027-01-11", 50),
  ];
  expect(spendingComparison(data, "2027-01-10", "current", "CAD", fx)).toMatchObject({
    days: 10,
    change: 18,
    totals: [28, 10],
    driver: { name: "Food" },
  });
});

it("uses leap days and compares full closed months", () => {
  const data = [expense("2024-02-29", 20), expense("2024-03-29", 14), expense("2024-03-30", 17)];
  expect(spendingComparison(data, "2024-03-30", "current", "CAD", fx)).toMatchObject({
    days: 29,
    change: -6,
  });
  expect(spendingComparison(data, "2024-04-03", "previous", "CAD", fx)).toMatchObject({
    days: null,
    change: 11,
  });
});

it("avoids claiming a saving without comparable records", () => {
  expect(
    spendingComparison([expense("2026-05-01", 75)], "2026-06-10", "current", "CAD", fx)
  ).toBeNull();
});
