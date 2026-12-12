import { describe, expect, it } from "vitest";
import { plausibleFx } from "@/lib/money/fx";

describe("plausibleFx", () => {
  it("accepts real rates and rejects failed or garbled ones", () => {
    expect(plausibleFx({ USDCAD: 1.38, USDEGP: 48.5 })).toBe(true);
    expect(plausibleFx({ USDCAD: 1, USDEGP: 1 })).toBe(false); // the old failure fallback
    expect(plausibleFx({ USDCAD: 0, USDEGP: 48 })).toBe(false);
    expect(plausibleFx({ USDCAD: 1.38 })).toBe(false);
    expect(plausibleFx(null)).toBe(false);
  });
});
