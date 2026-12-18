import { describe, expect, it } from "vitest";
import { estimateOntarioSale } from "@/lib/money/ontario-sale";

const plan = { income: 135000, acb: 20000, fees: 50, positions: "", losses: 0, denied: 0 };
describe("Ontario share sales in CAD", () => {
  it("taxes half the net gain, not proceeds or existing cash", () => {
    const r = estimateOntarioSale(plan, 30050, 2000)!;
    expect(r.taxable).toBe(5000);
    expect(r.tax).toBeCloseTo(5000 * (.26 + .1116 * 1.56));
    expect(r.spendable).toBeCloseTo(32000 - r.tax);
  });
  it("splits taxable gains across brackets", () => {
    const r = estimateOntarioSale({ ...plan, income: 149000 }, 24050, 0)!;
    expect(r.ontario).toBeCloseTo(1000 * (.1116 + .1216) * 1.56);
  });
  it("does not turn losses into immediate spendable refunds", () => {
    expect(estimateOntarioSale(plan, 5000, -100)?.spendable).toBe(4850);
    expect(estimateOntarioSale({ ...plan, losses: 50000 }, 30050, 0)?.tax).toBe(0);
  });
  it("adds denied losses back and deducts only usable offsets", () => {
    expect(estimateOntarioSale({ ...plan, denied: 4000, losses: 500 }, 19050, 200)?.taxable).toBe(1250);
  });
  it("includes the Ontario health premium and federal amount phase-out", () => {
    const r = estimateOntarioSale({ ...plan, income: 200000 }, 22050, 0)!;
    expect(r.ontario).toBeCloseTo(1000 * .1216 * 1.56 + 150);
    expect(r.federal).toBeCloseTo(290 + 140 * 1623 / 77042);
  });
  it("rejects invalid input", () => {
    expect(estimateOntarioSale(plan, NaN, 0)).toBeNull();
    expect(estimateOntarioSale({ ...plan, fees: -25 }, 30000, 0)).toBeNull();
  });
});
