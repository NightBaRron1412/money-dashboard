import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { brandAsset } from "@/lib/money/brands";

it("matches curated merchant, issuer and ticker names against local assets", () => {
  for (const [name, kind, file] of [
    ["TD Main", "account", "td.com.png"],
    ["WealthSimple TFSA", "account", "wealthsimple.com.png"],
    ["E*Trade ESPP", "account", "etrade.com.png"],
    ["Amazon Prime CA", "merchant", "amazon.ca.png"],
    ["Bell Internet", "merchant", "bell.ca.jpg"],
    ["Uber Eats", "merchant", "ubereats.com.png"],
    ["AMD", "stock", "amd.com.png"],
    ["SMH", "stock", "vaneck.com.png"],
    ["XEQT.TO", "stock", "ishares.com.png"],
    ["COMI.CA", "stock", "cibeg.com.png"],
  ] as const) {
    const url = brandAsset(name, kind);
    expect(url).toBe("/brands/" + file);
    expect(existsSync("public" + url)).toBe(true);
  }
});
it("keeps unknown names and ambiguous symbols out of asset paths", () => {
  expect(brandAsset("My savings", "account")).toBeNull();
  expect(brandAsset("Small shop Ltd", "merchant")).toBeNull();
  expect(brandAsset("AMD.X", "stock")).toBeNull();
  expect(brandAsset("https://example.org", "merchant")).toBeNull();
});
