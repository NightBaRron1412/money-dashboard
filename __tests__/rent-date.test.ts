import { expect, it } from "vitest";
import { nextRentDue } from "@/lib/money/budget";

it("keeps a payment due today visible all day", () => {
  expect(nextRentDue(new Date(2026, 4, 15, 22), 15)).toEqual(new Date(2026, 4, 15));
});
it("uses the last available day in a short month", () => {
  expect(nextRentDue(new Date(2026, 1, 8), 31)).toEqual(new Date(2026, 1, 28));
  expect(nextRentDue(new Date(2028, 0, 31), 30)).toEqual(new Date(2028, 1, 29));
});
it("rolls December forward to January once the day passes", () => {
  expect(nextRentDue(new Date(2026, 11, 23), 15)).toEqual(new Date(2027, 0, 15));
});
