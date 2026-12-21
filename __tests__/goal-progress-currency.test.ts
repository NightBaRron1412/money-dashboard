import { describe, expect, it } from "vitest";
import { computeGoalProgress } from "@/lib/money/goal-allocation";
import type { Account, Goal, GoalAccount } from "@/lib/money/database.types";

describe("goal progress in the base currency", () => {
  it("converts a goal in a foreign account exactly once", () => {
    const accounts = [{ id: "usd", currency: "USD", type: "checking" }] as Account[];
    const goals = [{ id: "trip", target_amount: 5000 }] as Goal[];
    const links = [{ id: "l", goal_id: "trip", account_id: "usd" }] as unknown as GoalAccount[];
    const progress = computeGoalProgress(goals, links, { usd: 1000 }, accounts, "CAD", { USDCAD: 1.4, USDEGP: 50 } as never);
    expect(progress.goalCurrentById.trip).toBeCloseTo(1400);
    // Per-account shares are already converted too: summing them must not convert again.
    expect(Object.values(progress.goalAccountCurrentByGoalId.trip).reduce((a, b) => a + b, 0)).toBeCloseTo(1400);
  });
});
