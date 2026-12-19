import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

for (const [route, label] of [
  ["accounts", "ledger entries"],
  ["expenses", "transactions"],
]) {
  test(route + " expands and collapses the full demo history", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("demo-tour-completed", "true"));
    await page.route("**/api/stocks**", (route) =>
      route.fulfill({
        json: { results: { "USDCAD=X": { price: 1.4 }, "USDEGP=X": { price: 50 } } },
      })
    );
    await page.goto("/demo/" + route);
    if (route === "accounts")
      await page.getByRole("button", { name: "Ledger", exact: true }).first().click();
    const more = page.getByRole("button", { name: "Show more " + label });
    await expect(more).toContainText("20 of");
    const total = Number((await more.innerText()).split("of ").pop());
    const rows = page.locator(
      route === "accounts" ? "#account-ledger tbody tr" : "table.money-ledger-list tbody tr"
    );
    await expect(rows).toHaveCount(20);
    for (let i = 20; i < total; i += 20) await more.click();
    await expect(rows).toHaveCount(total);
    await page.getByRole("button", { name: "Show fewer " + label }).click();
    await expect(rows).toHaveCount(20);
  });
}
