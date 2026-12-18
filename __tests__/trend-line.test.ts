import { describe, expect, it } from "vitest";
import { softenTrend, trendPath } from "@/lib/money/trend-line";

describe("net worth display", () => {
  it("preserves dates, endpoints, highs, lows and raw balances", () => {
    const data = [10, 0, 80, 40, 100, 30];
    const drawn = softenTrend(data, 3);
    expect(drawn).toEqual([10, 0, 77, 43, 100, 30]);
    expect(data[2]).toBe(80);
    expect(softenTrend(data, 0)).toEqual(data);
  });
  it("keeps every daily interval and avoids overshoot at turns", () => {
    const points = [0, 3, 0, 0].map((y, i) => ({x: i * 3, y}));
    expect(trendPath(points, 2)).toBe("M0,0 C1,1 2,3 3,3 C4,3 5,0 6,0 C7,0 8,0 9,0");
    expect(trendPath(Array.from({ length: 366 }, (_, x) => ({ x, y: 1 }))).match(/C/g)).toHaveLength(365);
  });
});
