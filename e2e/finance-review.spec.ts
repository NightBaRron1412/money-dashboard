import { test, expect } from "@playwright/test";
test.use({ serviceWorkers: "block" });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("demo-tour-completed", "true"));
  await page.route("**/api/stocks**", (route) =>
    route.fulfill({
      json: {
        results: {
          "USDCAD=X": { price: 1.4 },
          "USDEGP=X": { price: 50 },
          ...Object.fromEntries(
            ["AAPL", "AMD", "VOO", "XEQT.TO", "COMI.CA"].map((name) => [
              name,
              { name, price: 170, currency: "USD", change: 0, changePercent: 0 },
            ])
          ),
        },
      },
    })
  );
});
test("returns use dated cash flows and can remove a deposit", async ({ page }) => {
  await page.goto("/demo/stocks");
  await page.getByRole("button", { name: /Calculate my return/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Start date").fill("2024-01-01");
  await dialog.getByLabel("Opening value").fill("100000");
  await expect(dialog).toContainText("Annualized");
  const gain = await dialog.locator(".review-result").innerText();
  await dialog.getByRole("button", { name: /Add cash flow/ }).click();
  await dialog.getByLabel("Flow date").fill("2025-02-02");
  await dialog.getByLabel("Flow amount").fill("5000");
  await expect(dialog).toContainText("Annualized");
  await expect(dialog.locator(".review-result")).not.toHaveText(gain);
  await dialog.getByRole("button", { name: "Remove flow" }).click();
  expect(await dialog.locator(".review-result").innerText()).toBe(gain);
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("heading", { name: "Portfolio allocation" })).toBeVisible();
});
test("subscription savings can reset without modifying the active list", async ({ page }) => {
  await page.goto("/demo/subscriptions");
  await page.getByRole("button", { name: /Explore subscription savings/ }).click();
  const dialog = page.getByRole("dialog");
  const result = dialog.locator(".review-result strong").first();
  const zero = await result.innerText();
  await dialog.getByRole("checkbox").first().check();
  await expect(result).not.toHaveText(zero);
  await dialog.getByRole("button", { name: "Reset" }).click();
  await expect(result).toHaveText(zero);
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toHaveCount(0);
});
