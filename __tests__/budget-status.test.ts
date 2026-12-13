import { describe, expect, it } from "vitest";
import { computeBudgetStatus } from "@/lib/money/budget";

describe("computeBudgetStatus", () => {
  it("reserves unpaid rent, so day-to-day overspend shows before rent is paid", () => {
    // 3000 budget, 2100 rent not yet paid, 1000 spent: under the full budget but over the 900 left after rent.
    const s = computeBudgetStatus({ budget: 3000, rent: 2100, expenses: 1000, rentExpenses: 0 });
    expect(s).toEqual({ budgetExRent: 900, spentExRent: 1000, isOverBudget: true });
  });

  it("does not count rent twice once it is paid", () => {
    const s = computeBudgetStatus({ budget: 3000, rent: 2100, expenses: 2900, rentExpenses: 2100 });
    expect(s).toEqual({ budgetExRent: 900, spentExRent: 800, isOverBudget: false });
  });

  it("is never over budget when no budget is set", () => {
    expect(computeBudgetStatus({ budget: 0, rent: 2100, expenses: 5000, rentExpenses: 0 }).isOverBudget).toBe(false);
  });
});
