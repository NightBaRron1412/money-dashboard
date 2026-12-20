import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { brandAsset } from "@/lib/money/brands";

it("matches curated merchant, issuer and ticker names against local assets", () => {
  for (const [name, kind, file] of [
    ["TD Main", "account", "td.com.jpg"],
    ["QNB USD", "account", "qnb.com.png"],
    ["Wealthsimple Visa Infinite", "account", "wealthsimple.com.jpg"],
    ["Marché Adonis", "merchant", "groupeadonis.ca.png"],
    ["VISA Spotify", "merchant", "spotify.com.png"],
    ["إِنستا باي", "account", "instapay.eg.jpg"],
    ["بنك مصر", "account", "banquemisr.com.jpg"],
    ["فودافون", "merchant", "vodafone.com.eg.jpg"],
    ["ZSP.TO", "stock", "bmo.com.png"],
    ["Amazon Web Services", "merchant", "aws.amazon.com.png"],
    ["Adonis 101201 Scarborough", "merchant", "groupeadonis.ca.png"],
    ["WealthSimple TFSA", "account", "wealthsimple.com.jpg"],
    ["E*Trade ESPP", "account", "etrade.com.jpg"],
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
