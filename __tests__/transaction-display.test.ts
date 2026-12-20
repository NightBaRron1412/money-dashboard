import { expect, it } from "vitest";
import { displayNote } from "@/lib/money/transaction-filters";

it("removes only generated prefixes for the visible card", () => {
  expect(displayNote("CC: Visa", "Visa")).toBeNull();
  expect(displayNote("CC: Visa — Train — return", "Visa")).toBe("Train — return");
  expect(displayNote("CC: Visa Gold — Trip", "Visa")).toBe("CC: Visa Gold — Trip");
  expect(displayNote("CC: Visa — Trip", null)).toBe("CC: Visa — Trip");
  expect(displayNote("Dinner on Visa", "Visa")).toBe("Dinner on Visa");
});
