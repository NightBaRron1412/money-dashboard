import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchEgxQuotes } from "@/lib/money/yahoo-finance";

afterEach(() => { vi.unstubAllGlobals(); });

describe("fetchEgxQuotes", () => {
  it("maps EGX screener rows back to .CA symbols with the delayed-source label", async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      expect(JSON.parse(String(init.body)).symbols.tickers).toEqual(["EGX:ETEL", "EGX:NOPE"]);
      return new Response(JSON.stringify({ data: [{ s: "EGX:ETEL", d: [137, 0.81, 1.1, "Telecom Egypt", "EGP"] }] }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const q = await fetchEgxQuotes(["ETEL.CA", "NOPE.CA"]);
    expect(Object.keys(q)).toEqual(["ETEL.CA"]); // missing symbol falls through to Yahoo
    expect(q["ETEL.CA"]).toMatchObject({ price: 137, change: 1.1, previousClose: 135.9, currency: "EGP", source: "TradingView, 15-min delayed" });
  });

  it("returns nothing (so Yahoo is used) when the screener fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network"); }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await fetchEgxQuotes(["ETEL.CA"])).toEqual({});
  });
});
